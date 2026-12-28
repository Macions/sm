import { PrismaClient } from "@prisma/client";
import mysql from "mysql2/promise";
import { logger } from "../utils/logger";

const prisma = new PrismaClient();

const CONTRIBUTIONS_DB_CONFIG = {
	host: process.env.CONTRIBUTIONS_DB_HOST || "127.0.0.1",
	user: process.env.CONTRIBUTIONS_DB_USER || "",
	password: process.env.CONTRIBUTIONS_DB_PASSWORD || "",
	database: process.env.CONTRIBUTIONS_DB_NAME || "SM",
	port: parseInt(process.env.CONTRIBUTIONS_DB_PORT || "3306", 10),
};

type PaymentRow = {
	member_legitymacja: number;
	amount: number | string;
	payment_date: Date | string;
	assigned_months: number | null;
};

type MemberRow = {
	Legitymacja: number;
	full_name: string;
	email: string;
	pay_from: Date | string | null;
	suspended_until: Date | string | null;
};

function toMonthKey(year: number, month: number): number {
	return year * 12 + (month - 1);
}

function addMonthsToYearMonth(
	year: number,
	month: number,
	delta: number,
): { year: number; month: number } {
	const total = toMonthKey(year, month) + delta;
	const nextYear = Math.floor(total / 12);
	const nextMonth = (total % 12) + 1;
	return { year: nextYear, month: nextMonth };
}

export async function syncContributions(options?: {
	disconnectPrisma?: boolean;
}) {
	logger.info("[CONTRIBUTIONS] Rozpoczynam synchronizację składek...");
	const startTime = Date.now();

	let connection: mysql.Connection | null = null;

	try {
		connection = await mysql.createConnection(CONTRIBUTIONS_DB_CONFIG);

		const now = new Date();
		const currentYear = now.getUTCFullYear();
		const currentMonth = now.getUTCMonth() + 1;
		const currentKey = toMonthKey(currentYear, currentMonth);

		const [membersRaw] = await connection.execute(`
			SELECT
				m.Legitymacja,
				m.full_name,
				m.email,
				m.pay_from,
				m.suspended_until
			FROM members m
			WHERE m.Legitymacja IS NOT NULL
				AND m.email IS NOT NULL
				AND TRIM(m.email) != ''
		`);

		const membersData = (membersRaw as MemberRow[]) || [];

		const [paymentsRaw] = await connection.execute(`
			SELECT
				p.member_legitymacja,
				p.amount,
				p.payment_date,
				p.assigned_months
			FROM payments p
			WHERE p.blacklisted = 0
				AND p.amount > 0
				AND p.payment_date IS NOT NULL
				AND p.payment_date >= DATE_SUB(CURDATE(), INTERVAL 24 MONTH)
			ORDER BY p.payment_date ASC
		`);

		const paymentsByLeg = new Map<number, PaymentRow[]>();
		for (const p of (paymentsRaw as PaymentRow[]) || []) {
			const leg = Number(p.member_legitymacja);
			if (!paymentsByLeg.has(leg)) paymentsByLeg.set(leg, []);
			paymentsByLeg.get(leg)!.push(p);
		}

		// Załaduj użytkowników raz, żeby nie robić N+1 i obsłużyć wielkość liter
		const allUsers = await prisma.user.findMany({
			select: { id: true, email: true, first_name: true, last_name: true },
		});
		const userByEmail = new Map<string, (typeof allUsers)[number]>();
		for (const u of allUsers) {
			if (u.email) userByEmail.set(u.email.trim().toLowerCase(), u);
		}

		let paidCount = 0;
		let pendingCount = 0;
		let skippedCount = 0;
		let errorCount = 0;

		for (const member of membersData) {
			try {
				const emailKey = member.email.trim().toLowerCase();
				const user = userByEmail.get(emailKey);
				if (!user) {
					skippedCount++;
					continue;
				}

				const isSuspended =
					member.suspended_until &&
					new Date(member.suspended_until).getTime() >= now.getTime();

				const memberPayments =
					paymentsByLeg.get(Number(member.Legitymacja)) || [];

				// Mapa pokrytych miesięcy: key -> { amount, paidAt }
				const coveredMonths = new Map<
					number,
					{ amount: number; paidAt: Date }
				>();

				for (const pay of memberPayments) {
					const paidAt = new Date(pay.payment_date);
					if (Number.isNaN(paidAt.getTime())) continue;

					const monthsCount = Math.max(
						1,
						Math.min(24, Number(pay.assigned_months) || 1),
					);
					const amountTotal = Number(pay.amount) || 0;
					const perMonth = Number((amountTotal / monthsCount).toFixed(2));

					const startYear = paidAt.getUTCFullYear();
					const startMonth = paidAt.getUTCMonth() + 1;

					for (let i = 0; i < monthsCount; i++) {
						const { year: y, month: m } = addMonthsToYearMonth(
							startYear,
							startMonth,
							i,
						);
						const key = toMonthKey(y, m);
						const existing = coveredMonths.get(key);
						if (!existing || paidAt >= existing.paidAt) {
							coveredMonths.set(key, { amount: perMonth, paidAt });
						}
					}
				}

				const currentCoverage = coveredMonths.get(currentKey);
				const isPaidCurrent = Boolean(currentCoverage);

				// Policz zaległe miesiące w oknie ostatnich 12 miesięcy (od pay_from, jeśli jest)
				const payFromDate = member.pay_from ? new Date(member.pay_from) : null;
				const minKey =
					payFromDate && !Number.isNaN(payFromDate.getTime())
						? Math.max(
								currentKey - 11,
								toMonthKey(
									payFromDate.getUTCFullYear(),
									payFromDate.getUTCMonth() + 1,
								),
							)
						: currentKey - 11;

				let overdueMonths = 0;
				if (!isSuspended) {
					for (let k = minKey; k <= currentKey; k++) {
						if (!coveredMonths.has(k)) overdueMonths++;
					}
				}

				// Synchronizuj bieżący miesiąc w Prisma
				const existingContrib = await prisma.contribution.findFirst({
					where: {
						userId: user.id,
						month: currentMonth,
						year: currentYear,
					},
				});

				if (existingContrib) {
					await prisma.contribution.update({
						where: { id: existingContrib.id },
						data: {
							status: isPaidCurrent ? "PAID" : "PENDING",
							amount: isPaidCurrent ? currentCoverage!.amount : 0,
							paidAt: isPaidCurrent ? currentCoverage!.paidAt : null,
							monthsPaid: isPaidCurrent ? 1 : 0,
							updatedAt: new Date(),
						},
					});
				} else {
					await prisma.contribution.create({
						data: {
							userId: user.id,
							month: currentMonth,
							year: currentYear,
							status: isPaidCurrent ? "PAID" : "PENDING",
							amount: isPaidCurrent ? currentCoverage!.amount : 0,
							paidAt: isPaidCurrent ? currentCoverage!.paidAt : null,
							monthsPaid: isPaidCurrent ? 1 : 0,
						},
					});
				}

				const lastPayment =
					memberPayments.length > 0
						? new Date(memberPayments[memberPayments.length - 1].payment_date)
						: null;

				await prisma.user.update({
					where: { id: user.id },
					data: {
						contributionStatus: isPaidCurrent ? "PAID" : "PENDING",
						contributionOverdueMonths: overdueMonths,
						...(lastPayment && !Number.isNaN(lastPayment.getTime())
							? { lastContributionPaidAt: lastPayment }
							: {}),
					},
				});

				if (isPaidCurrent) {
					paidCount++;
				} else {
					pendingCount++;
					if (!isSuspended) {
						await checkAndSendNotification(
							user.id,
							member.full_name || `${user.first_name} ${user.last_name}`,
							currentMonth,
							currentYear,
						);
					}
				}
			} catch (err) {
				errorCount++;
				logger.error(
					`[CONTRIBUTIONS] Błąd dla ${member.email || member.Legitymacja}:`,
					err,
				);
			}
		}

		const duration = Date.now() - startTime;
		logger.info(
			`[CONTRIBUTIONS] Zakończono w ${duration}ms | PAID: ${paidCount}, PENDING: ${pendingCount}, SKIPPED: ${skippedCount}, ERRORS: ${errorCount}`,
		);
	} catch (error) {
		logger.error("[CONTRIBUTIONS] Błąd synchronizacji:", error);
		throw error;
	} finally {
		if (connection) {
			await connection.end().catch(() => {});
		}
		if (options?.disconnectPrisma) {
			await prisma.$disconnect().catch(() => {});
		}
	}
}

async function checkAndSendNotification(
	userId: number,
	fullName: string,
	month: number,
	year: number,
) {
	try {
		const monthName = getMonthName(month, "genitive");
		const monthStartUtc = new Date(Date.UTC(year, month - 1, 1));

		const existingNotification = await prisma.notification.findFirst({
			where: {
				user_id: userId,
				message: { contains: `zaległą składkę za ${monthName}` },
				created_at: { gte: monthStartUtc },
			},
		});

		if (!existingNotification) {
			await prisma.notification.create({
				data: {
					user_id: userId,
					type: "warning",
					title: "Zaległa składka",
					message: `Masz zaległą składkę za ${monthName} ${year}. Opłać ją jak najszybciej.`,
					read: false,
					link: "/profile",
					target: "user",
				},
			});
			logger.debug(`[CONTRIBUTIONS] Wysłano powiadomienie dla ${fullName}`);
		}
	} catch (error) {
		logger.error("[CONTRIBUTIONS] Błąd wysyłania powiadomienia:", error);
	}
}

function getMonthName(
	month: number,
	form: "nominative" | "genitive" = "genitive",
): string {
	const months = {
		nominative: [
			"styczeń",
			"luty",
			"marzec",
			"kwiecień",
			"maj",
			"czerwiec",
			"lipiec",
			"sierpień",
			"wrzesień",
			"październik",
			"listopad",
			"grudzień",
		],
		genitive: [
			"stycznia",
			"lutego",
			"marca",
			"kwietnia",
			"maja",
			"czerwca",
			"lipca",
			"sierpnia",
			"września",
			"października",
			"listopada",
			"grudnia",
		],
	};
	return months[form][month - 1] || String(month);
}

if (require.main === module) {
	syncContributions({ disconnectPrisma: true })
		.then(() => process.exit(0))
		.catch((error) => {
			logger.error("[DIRECT] Błąd synchronizacji:", error);
			process.exit(1);
		});
}
