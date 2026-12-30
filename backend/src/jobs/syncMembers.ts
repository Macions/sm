import dotenv from "dotenv";
dotenv.config();
import { logger } from "../utils/logger";
import { PrismaClient } from "@prisma/client";
import mysql from "mysql2/promise";

const prisma = new PrismaClient();

logger.debug(" [SYNC] Ładowanie konfiguracji z .env...");
logger.debug(" [SYNC] EWIDENCJA_DB_HOST:", process.env.EWIDENCJA_DB_HOST);
logger.debug(" [SYNC] EWIDENCJA_DB_USER:", process.env.EWIDENCJA_DB_USER);

const ALLOWED_PILLARS = [
	"Konferencyjny",
	"Rzeczniczy",
	"Symulacyjny",
	"Projektowy",
];

const externalDb = mysql.createPool({
	host: process.env.EWIDENCJA_DB_HOST || "57.128.253.89",
	port: Number(process.env.EWIDENCJA_DB_PORT) || 3306, // <-- DODAJ
	user: process.env.EWIDENCJA_DB_USER || "czarnecki",
	password: process.env.EWIDENCJA_DB_PASSWORD || "N7#vQ4!xLp9@Tw2K",
	database: process.env.EWIDENCJA_DB_NAME || "SM_Ewidencja",
});

const frekwencjaDb = mysql.createPool({
	host: process.env.FREKWENCJA_DB_HOST || "57.128.253.89",
	port: Number(process.env.FREKWENCJA_DB_PORT) || 3306, // <-- DODAJ
	user: process.env.FREKWENCJA_DB_USER || "czarnecki",
	password: process.env.FREKWENCJA_DB_PASSWORD || "N7#vQ4!xLp9@Tw2K",
	database: process.env.FREKWENCJA_DB_NAME || "SM_Frekwencja",
});

function generateEmail(firstname: string, lastname: string): string {
	let firstName = firstname?.trim() || "";
	if (firstName.includes(" ")) {
		firstName = firstName.split(" ")[0];
	}

	const lastName = lastname?.trim() || "";

	const first = firstName.toLowerCase();
	const last = lastName.toLowerCase();

	const polishMap: Record<string, string> = {
		ą: "a",
		ć: "c",
		ę: "e",
		ł: "l",
		ń: "n",
		ó: "o",
		ś: "s",
		ź: "z",
		ż: "z",
		Ą: "a",
		Ć: "c",
		Ę: "e",
		Ł: "l",
		Ń: "n",
		Ó: "o",
		Ś: "s",
		Ź: "z",
		Ż: "z",
	};

	const removePolish = (text: string) => {
		return text.replace(
			/[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/g,
			(match) => polishMap[match] || match,
		);
	};

	const cleanFirst = removePolish(first);
	const cleanLast = removePolish(last);

	let email = `${cleanFirst}.${cleanLast}@silamlodych.pl`;

	email = email.replace(/[^a-z0-9.@_-]/g, "");

	return email;
}

function mapStatus(statusText: string): {
	status: string;
	isTrial: boolean;
	isActive: boolean;
	shouldSkip: boolean;
} {
	const normalized = statusText?.toLowerCase().trim() || "";

	if (normalized.includes("rezygnacja")) {
		return { status: "", isTrial: false, isActive: false, shouldSkip: true };
	}

	if (
		normalized.includes("członek zwyczajny") ||
		normalized.includes("czlonek zwyczajny")
	) {
		return {
			status: "active",
			isTrial: false,
			isActive: true,
			shouldSkip: false,
		};
	}

	if (normalized.includes("pozytywnie po okresie")) {
		return {
			status: "active",
			isTrial: false,
			isActive: true,
			shouldSkip: false,
		};
	}

	if (
		normalized.includes("okres wstępny") ||
		normalized.includes("okres wstepny")
	) {
		return {
			status: "trial",
			isTrial: true,
			isActive: true,
			shouldSkip: false,
		};
	}

	if (normalized.includes("nie po okresie")) {
		return {
			status: "trial",
			isTrial: true,
			isActive: true,
			shouldSkip: false,
		};
	}

	logger.debug(
		` [SYNC] Nieznany status: "${statusText}" - traktuję jako trial`,
	);
	return { status: "trial", isTrial: true, isActive: true, shouldSkip: false };
}

export async function syncMembers() {
	logger.debug(" [SYNC] Rozpoczynam synchronizację członków...");
	const startTime = Date.now();
	let birthdaysUpdated = 0;
	let birthdaysSkipped = 0;
	try {
		const [rows] = (await externalDb.query(`
            SELECT 
                id,
                firstname,
                lastname,
                email,
                phone,
                status,
                birthdate,
                created_at,
                updated_at
            FROM members
            WHERE firstname IS NOT NULL 
              AND firstname != ''
              AND lastname IS NOT NULL 
              AND lastname != ''
        `)) as any[];

		logger.debug(` [SYNC] Pobrano ${rows.length} rekordów z zewnętrznej bazy`);

		if (rows.length === 0) {
			logger.debug(" [SYNC] Brak danych do synchronizacji");
			return;
		}

		const [resignedMembers] = (await externalDb.query(`
			SELECT 
				id,
				firstname,
				lastname,
				email,
				status
			FROM members
			WHERE LOWER(status) LIKE '%rezygnacja%'
		`)) as any[];

		if (resignedMembers.length > 0) {
			logger.debug(
				` [SYNC] Znaleziono ${resignedMembers.length} użytkowników z rezygnacją do dezaktywacji`,
			);

			let deactivatedCount = 0;
			for (const resigned of resignedMembers) {
				const email = generateEmail(resigned.firstname, resigned.lastname);

				const existingUser = await prisma.user.findUnique({
					where: { email: email },
				});

				if (existingUser) {
					try {
						await prisma.user.update({
							where: { id: existingUser.id },
							data: {
								is_active: false,
								status: "vacation", // <-- ZMIANA
								pillars: null,
							},
						});
						deactivatedCount++;
						// logger.debug(
						// 	` [SYNC] Dezaktywowano użytkownika z rezygnacją: ${email}`,
						// );
					} catch (deleteError) {
						logger.error(` [SYNC] Błąd dezaktywacji ${email}:`, deleteError);
					}
				}
			}
			logger.debug(
				` [SYNC] Dezaktywowano ${deactivatedCount} użytkowników z rezygnacją`,
			);
		}

		logger.debug(" [SYNC] Pobieranie filarów z SM_Frekwencja...");

		const [memberPillars] = (await frekwencjaDb.query(`
            SELECT 
                mp.member_id,
                p.name as pillar_name
            FROM att_member_pillars mp
            INNER JOIN att_pillars p ON p.id = mp.pillar_id
        `)) as any[];

		const pillarMap = new Map<number, string[]>();
		for (const row of memberPillars) {
			if (ALLOWED_PILLARS.includes(row.pillar_name)) {
				if (!pillarMap.has(row.member_id)) {
					pillarMap.set(row.member_id, []);
				}
				pillarMap.get(row.member_id)!.push(row.pillar_name);
			}
		}

		const [attMembers] = (await frekwencjaDb.query(`
            SELECT id, email FROM att_members
        `)) as any[];

		const emailToMemberId = new Map<string, number>();
		for (const m of attMembers) {
			if (m.email) {
				emailToMemberId.set(m.email, m.id);
			}
		}

		logger.debug(
			` [SYNC] Pobrano filary dla ${pillarMap.size} członków z SM_Frekwencja`,
		);

		const teams = await prisma.team.findMany({
			where: {
				name: {
					in: ALLOWED_PILLARS.map((p) => `Filar ${p}`),
				},
			},
			select: {
				id: true,
				name: true,
			},
		});

		const teamMap = new Map<string, number>();
		for (const team of teams) {
			teamMap.set(team.name, team.id);
		}

		const statusStats: Record<string, number> = {};
		for (const member of rows) {
			const status = member.status || "unknown";
			statusStats[status] = (statusStats[status] || 0) + 1;
		}
		logger.debug(" [SYNC] Statystyki statusów w SM_Ewidencja:");
		Object.entries(statusStats).forEach(([status, count]) => {
			logger.debug(`   ${status}: ${count}`);
		});

		const existingUsers = await prisma.user.findMany({
			where: {
				email: {
					not: null,
				},
			},
			select: {
				id: true,
				email: true,
				first_name: true,
				last_name: true,
				status: true,
				phone: true,
				is_trial: true,
				pillars: true,
				team: true,
				functional_role: true,
				role_id: true,
				birthday: true,
			},
		});

		const existingEmails = new Map(
			existingUsers.filter((u) => u.email).map((u) => [u.email as string, u]),
		);

		logger.debug(
			` [SYNC] W głównej bazie: ${existingUsers.length} użytkowników`,
		);

		let added = 0;
		let updated = 0;
		let skipped = 0;
		let skippedRezygnacja = 0;
		let duplicateEmails = 0;
		let teamMembersAdded = 0;
		const teamMembersUpdated = 0;
		let pillarsPreserved = 0;

		const usedEmails = new Set<string>();

		for (const member of rows) {
			try {
				const generatedEmail = generateEmail(member.firstname, member.lastname);

				if (usedEmails.has(generatedEmail)) {
					duplicateEmails++;
					logger.debug(
						` [SYNC] Duplikat emaila: ${generatedEmail} (${member.firstname} ${member.lastname}) - pomijam`,
					);
					continue;
				}
				usedEmails.add(generatedEmail);

				const mapped = mapStatus(member.status || "");

				if (mapped.shouldSkip) {
					const existing = await prisma.user.findUnique({
						where: { email: generatedEmail },
					});

					if (existing) {
						await prisma.user.update({
							where: { id: existing.id },
							data: {
								is_active: false,
								status: "vacation",
							},
						});
						updated++;
						// logger.debug(` [SYNC] Dezaktywowano w pętli: ${generatedEmail}`);
					}
					skippedRezygnacja++;
					continue;
				}

				const existing = await prisma.user.findUnique({
					where: { email: generatedEmail },
				});

				const memberId = emailToMemberId.get(generatedEmail);
				let pillarNames: string[] = [];

				if (memberId && pillarMap.has(memberId)) {
					pillarNames = pillarMap.get(memberId) || [];
				}

				const pillarString =
					pillarNames.length > 0 ? pillarNames.join(", ") : null;
				let birthdayDate = null;
				if (member.birthdate) {
					try {
						if (typeof member.birthdate === "string") {
							birthdayDate = new Date(member.birthdate);
						} else if (member.birthdate instanceof Date) {
							birthdayDate = member.birthdate;
						} else if (
							typeof member.birthdate === "object" &&
							member.birthdate !== null
						) {
							birthdayDate = new Date(member.birthdate);
						}

						if (birthdayDate && isNaN(birthdayDate.getTime())) {
							birthdayDate = null;
							logger.debug(
								` [SYNC] Niepoprawny format daty urodzenia dla ${generatedEmail}: ${member.birthdate}`,
							);
						}
					} catch (error) {
						birthdayDate = null;
						logger.debug(
							` [SYNC] Błąd konwersji daty urodzenia dla ${generatedEmail}: ${member.birthdate}`,
						);
					}
				}
				const userData = {
					username: generatedEmail.split("@")[0] || generatedEmail,
					email: generatedEmail,
					first_name: member.firstname?.trim() || "",
					last_name: member.lastname?.trim() || "",
					phone: member.phone?.trim() || null,
					status: mapped.status,
					is_active: mapped.isActive,
					is_trial: mapped.isTrial,
					role_id: 4,
					join_date: member.created_at ? new Date(member.created_at) : null,
					password_hash: "$2b$10$abcdefghijklmnopqrstuvwxyz1234567890",
					functional_role: "Członek",
					pillars: pillarString,
					team: null,
					birthday: birthdayDate,
				};

				let userId: number;

				if (existing) {
					const hasExistingStatus = existing.status && existing.status !== "";
					const hasExistingPillars =
						existing.pillars &&
						existing.pillars !== "" &&
						existing.pillars !== null;
					const hasExistingFunctionalRole =
						existing.functional_role && existing.functional_role !== "";
					const hasExistingBirthday =
						existing.birthday !== null && existing.birthday !== undefined;

					const dataToUpdate: any = {
						first_name: userData.first_name,
						last_name: userData.last_name,
						phone: userData.phone,
						is_active: userData.is_active,
						team: userData.team,
						birthday: existing.birthday ?? null,
					};

					const hasExistingRole = existing.role_id && existing.role_id !== 4;

					if (hasExistingRole) {
						dataToUpdate.role_id = existing.role_id;
					} else {
						dataToUpdate.role_id = userData.role_id;
					}

					if (hasExistingFunctionalRole) {
						dataToUpdate.functional_role = existing.functional_role;
					} else {
						dataToUpdate.functional_role = userData.functional_role;
					}

					if (existing.pillars !== undefined) {
						dataToUpdate.pillars = existing.pillars;
						if (existing.pillars && existing.pillars !== "") {
							pillarsPreserved++;
							// logger.debug(
							// 	` [SYNC] Zachowano istniejące filary użytkownika ${generatedEmail}: ${existing.pillars}`,
							// );
						} else {
							// logger.debug(
							// 	`⏭ [SYNC] Użytkownik ${generatedEmail} nie ma filarów - pozostawiam puste`,
							// );
						}
					} else {
						dataToUpdate.pillars = userData.pillars;
					}

					if (!hasExistingStatus) {
						dataToUpdate.status = userData.status;
						dataToUpdate.is_trial = userData.is_trial;
					} else {
						dataToUpdate.status = existing.status;
						dataToUpdate.is_trial = existing.is_trial;
					}

					if (userData.birthday) {
						const existingBirthday = existing.birthday;
						const newBirthday = userData.birthday;

						const isSameBirthday =
							existingBirthday &&
							newBirthday &&
							existingBirthday.getFullYear() === newBirthday.getFullYear() &&
							existingBirthday.getMonth() === newBirthday.getMonth() &&
							existingBirthday.getDate() === newBirthday.getDate();

						if (!isSameBirthday) {
							dataToUpdate.birthday = newBirthday;
							birthdaysUpdated++;
							// logger.debug(
							// 	` [SYNC] Aktualizacja daty urodzenia dla ${generatedEmail}: ${newBirthday.toISOString().split("T")[0]}`,
							// );
						} else {
							birthdaysSkipped++;
							// logger.debug(
							// 	`⏭ [SYNC] Data urodzenia bez zmian dla ${generatedEmail}: ${newBirthday.toISOString().split("T")[0]}`,
							// );
						}
					} else {
						if (!hasExistingBirthday) {
							dataToUpdate.birthday = null;
						} else {
							dataToUpdate.birthday = existing.birthday; // <-- ZACHOWAJ istniejącą datę
						}
					}

					const normalize = (v: any) =>
						v === "" || v === undefined ? null : v;

					const hasChanges =
						existing.first_name !== dataToUpdate.first_name ||
						existing.last_name !== dataToUpdate.last_name ||
						normalize(existing.phone) !== normalize(dataToUpdate.phone) ||
						(hasExistingFunctionalRole
							? existing.functional_role !== dataToUpdate.functional_role
							: false) ||
						(!hasExistingPillars &&
							normalize(existing.pillars) !==
								normalize(dataToUpdate.pillars)) ||
						(!hasExistingStatus && existing.status !== dataToUpdate.status) ||
						(!hasExistingStatus &&
							existing.is_trial !== dataToUpdate.is_trial) ||
						(existing.birthday?.getTime() ?? null) !==
							(dataToUpdate.birthday?.getTime() ?? null);

					if (hasChanges) {
						const updatedUser = await prisma.user.update({
							where: { id: existing.id },
							data: dataToUpdate,
						});
						userId = updatedUser.id;
						updated++;

						const statusMsg = hasExistingStatus
							? `⏭ status niezmieniony (zachowano: ${existing.status})`
							: `status: ${member.status} -> ${userData.status}`;

						const pillarsMsg = hasExistingPillars
							? ` filary zachowane: ${existing.pillars}`
							: `filary: ${userData.pillars || "brak"}`;

						const functionalRoleMsg = hasExistingFunctionalRole
							? ` funkcjonalna rola zachowana: ${existing.functional_role}`
							: `funkcjonalna rola: ${userData.functional_role}`;

						const birthdayMsg = dataToUpdate.birthday
							? ` data urodzenia: ${dataToUpdate.birthday.toISOString().split("T")[0]}`
							: `data urodzenia: brak`;

						// logger.debug(
						// 	` [SYNC] Zaktualizowano: ${generatedEmail} | ${statusMsg} | ${pillarsMsg} | ${functionalRoleMsg} | ${birthdayMsg}`,
						// );
					} else {
						userId = existing.id;
						skipped++;
					}
				} else {
					let baseUsername = generatedEmail.split("@")[0] || generatedEmail;
					let username = baseUsername;
					let counter = 1;

					let existingUserByUsername = await prisma.user.findUnique({
						where: { username: username },
					});

					while (existingUserByUsername) {
						username = `${baseUsername}${counter}`;
						existingUserByUsername = await prisma.user.findUnique({
							where: { username: username },
						});
						counter++;
					}

					if (username !== baseUsername) {
						// logger.debug(
						// 	` [SYNC] Username ${baseUsername} już istnieje, używam: ${username}`,
						// );
					}

					const newUser = await prisma.user.create({
						data: {
							...userData,
							username: username,
						},
					});
					userId = newUser.id;
					added++;

					const birthdayMsg = userData.birthday
						? ` data urodzenia: ${userData.birthday.toISOString().split("T")[0]}`
						: `data urodzenia: brak`;

					// logger.debug(
					// 	` [SYNC] Dodano: ${generatedEmail} (${userData.first_name} ${userData.last_name}) | status: ${userData.status} | filary: ${userData.pillars || "brak"} | ${birthdayMsg}`,
					// );
				}

				if (pillarNames.length > 0) {
					const existingTeamMembers = await prisma.teamMember.findMany({
						where: {
							user_id: userId,
							team: {
								name: {
									in: ALLOWED_PILLARS.map((p) => `Filar ${p}`),
								},
							},
						},
						include: {
							team: true,
						},
					});

					const existingTeamIds = new Set(
						existingTeamMembers.map((tm: any) => tm.team_id),
					);

					for (const pillarName of pillarNames) {
						const teamName = `Filar ${pillarName}`;
						const teamId = teamMap.get(teamName);

						if (!teamId) {
							logger.warn(
								` [SYNC] Nie znaleziono zespołu dla filaru: ${teamName}`,
							);
							continue;
						}

						const existingMember = existingTeamMembers.find(
							(tm: any) => tm.team_id === teamId,
						);

						if (existingMember) {
							existingTeamIds.delete(teamId);
						} else {
							await prisma.teamMember.create({
								data: {
									user_id: userId,
									team_id: teamId,
									role: "Członek",
									is_leader: false,
								},
							});

							teamMembersAdded++;
							logger.debug(
								` [TEAM] Dodano członkostwo: ${generatedEmail} -> ${teamName}`,
							);
						}
					}

					for (const teamId of existingTeamIds) {
						await prisma.teamMember.deleteMany({
							where: {
								user_id: userId,
								team_id: teamId,
							},
						});
						logger.debug(
							` [TEAM] Usunięto członkostwo: ${generatedEmail} z filaru ID: ${teamId}`,
						);
					}
				} else {
					await prisma.teamMember.deleteMany({
						where: {
							user_id: userId,
							team: {
								name: {
									in: ALLOWED_PILLARS.map((p) => `Filar ${p}`),
								},
							},
						},
					});
				}
			} catch (error) {
				logger.error(
					` [SYNC] Błąd przetwarzania ${member.firstname} ${member.lastname}:`,
					error,
				);
			}
		}

		const duration = Date.now() - startTime;
		logger.debug(` [SYNC] Zakończono w ${duration}ms`);
		logger.debug(` [SYNC] Podsumowanie:`);
		logger.debug(`   +${added} dodanych`);
		logger.debug(`   ${updated} zaktualizowanych`);
		logger.debug(`   ⏭${skipped} bez zmian`);
		logger.debug(`   ⏭${skippedRezygnacja} pominiętych (rezygnacja)`);
		logger.debug(`   ${teamMembersAdded} dodanych członkostw w filarach`);
		logger.debug(`   ${pillarsPreserved} zachowanych filarów (nie nadpisano)`);
		logger.debug(`   ${birthdaysUpdated} zaktualizowanych dat urodzenia`);
		logger.debug(`   ⏭${birthdaysSkipped} dat urodzenia bez zmian`);
		if (duplicateEmails > 0) {
			logger.debug(`   ${duplicateEmails} pominiętych (duplikaty emaili)`);
		}

		try {
			await prisma.systemLog.create({
				data: {
					user_id: 0,
					user_name: "Synchronizacja członków",
					user_role: "system",
					action_type: "UPDATE",
					category: "USER",
					endpoint: "/api/admin/sync-members",
					method: "SYNC",
					entity_name: `Synchronizacja członków: +${added} dodanych, ${updated} zaktualizowanych, ${skipped} bez zmian, ${skippedRezygnacja} pominiętych, ${pillarsPreserved} zachowanych filarów`,
					changes: JSON.stringify({
						added,
						updated,
						skipped,
						skippedRezygnacja,
						duplicateEmails,
						teamMembersAdded,
						teamMembersUpdated,
						pillarsPreserved,
						birthdaysUpdated,
						birthdaysSkipped,
						duration,
						timestamp: new Date().toISOString(),
					}),
					status: "success",
				},
			});
		} catch (logError) {
			logger.error(" [SYNC] Błąd zapisu logu:", logError);
		}
	} catch (error) {
		logger.error(" [SYNC] Błąd synchronizacji:", error);
	}
}
export async function runSync() {
	try {
		await syncMembers();
		logger.debug(" [SYNC] Synchronizacja zakończona pomyślnie");
	} catch (error) {
		logger.error(" [SYNC] Krytyczny błąd synchronizacji:", error);
	}
}

if (require.main === module) {
	runSync()
		.then(() => process.exit(0))
		.catch((error) => {
			logger.error(error);
			process.exit(1);
		});
}
