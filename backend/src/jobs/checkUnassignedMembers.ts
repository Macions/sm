import { PrismaClient } from "@prisma/client";
import { logger } from "../utils/logger";

const prisma = new PrismaClient();

// Zgodne z CHECK constraint (np. notifications_chk_1) oraz NotificationType w Header.tsx
const ALERT_TYPE = "warning";
const ALERT_TITLE_PREFIX = "Brak zespołu/filaru";
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
// 1 -> admin, 2 -> board (zgodnie z mapRoleId w server.ts)
const BOARD_ROLE_IDS = [1, 2];

export async function checkUnassignedMembers(options?: { force?: boolean }) {
	const force = options?.force === true;

	try {
		// 1. Pobierz aktywnych użytkowników, którzy nie mają żadnego wpisu w team_members
		const unassignedUsers = await prisma.user.findMany({
			where: {
				is_active: true,
				team_members: {
					none: {},
				},
			},
			select: {
				id: true,
				first_name: true,
				last_name: true,
				email: true,
			},
			orderBy: [{ last_name: "asc" }, { first_name: "asc" }],
		});

		if (unassignedUsers.length === 0) {
			logger.debug(
				"[UnassignedMembersJob] Wszyscy aktywni użytkownicy są w team_members.",
			);
			return;
		}

		// 2. Pobierz aktywnych użytkowników z zarządu / administracji
		const boardUsers = await prisma.user.findMany({
			where: {
				is_active: true,
				role_id: {
					in: BOARD_ROLE_IDS,
				},
			},
			select: {
				id: true,
			},
		});

		if (boardUsers.length === 0) {
			logger.warn(
				"[UnassignedMembersJob] Brak aktywnych użytkowników z rolą zarządu.",
			);
			return;
		}

		// Zbiorcza lista samych imion i nazwisk (bez e-maili)
		const formattedMembers = unassignedUsers.map((u) => {
			const fullName = `${u.first_name || ""} ${u.last_name || ""}`.trim();
			return fullName || u.email;
		});

		const title = `${ALERT_TITLE_PREFIX} (${unassignedUsers.length})`;
		const message = `Bez zespołu/filaru (${unassignedUsers.length}): ${formattedMembers.join(", ")}`;

		const now = Date.now();
		let createdCount = 0;

		// 3. Dla każdego członka zarządu tworzymy alert (chyba że był w ciągu 7 dni i nie wymuszono `force: true`)
		for (const boardUser of boardUsers) {
			if (!force) {
				const lastAlert = await prisma.notification.findFirst({
					where: {
						user_id: boardUser.id,
						type: ALERT_TYPE,
						title: {
							startsWith: ALERT_TITLE_PREFIX,
						},
					},
					orderBy: {
						created_at: "desc",
					},
				});

				const shouldCreate =
					!lastAlert ||
					now - new Date(lastAlert.created_at).getTime() >= SEVEN_DAYS_MS;

				if (!shouldCreate) {
					continue;
				}
			}

			await prisma.notification.create({
				data: {
					user_id: boardUser.id,
					type: ALERT_TYPE,
					title,
					message,
					read: false,
				},
			});

			createdCount += 1;
		}

		logger.info(
			`[UnassignedMembersJob] Utworzono ${createdCount} zbiorczych alertów (osób bez team_members: ${unassignedUsers.length}, force=${force}).`,
		);
	} catch (error) {
		logger.error(
			"[UnassignedMembersJob] Błąd sprawdzania osób bez zespołu:",
			error,
		);
	}
}