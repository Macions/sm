import cron from "node-cron";
import { prisma } from "../config/db";
import { sendMail } from "../lib/sendMail";
import { logger } from "../utils/logger";
import {
	buildBoardContributionDebtEmail,
	type BoardDebtItem,
} from "../emails/contributionDebtBoardTemplate";

const DEBT_THRESHOLD = 30;
const BOARD_EMAIL = process.env.BOARD_EMAIL || "zarzad@silamlodych.pl";

async function getDebtorsAboveThreshold(): Promise<BoardDebtItem[]> {
	// TODO: Podmień na faktyczne wyliczenie zaległości z Twoich modeli w Prismie
	// Przykład: pobierz użytkowników z otwartymi/nieopłaconymi składkami i zsumuj kwoty.
	const users = await prisma.user.findMany({
		select: {
			id: true,
			first_name: true,
			last_name: true,
			email: true,
		},
	});

	const result: BoardDebtItem[] = [];

	for (const u of users) {
		const debtAmount = 0; // <-- podstaw tu wyliczoną zaległość użytkownika w zł
		if (debtAmount >= DEBT_THRESHOLD) {
			result.push({
				userId: u.id,
				fullName:
					`${u.first_name || ""} ${u.last_name || ""}`.trim() ||
					u.email ||
					`Użytkownik #${u.id}`,
				email: u.email,
				debtAmount,
			});
		}
	}

	return result;
}

export async function runBoardContributionDebtCheck(): Promise<void> {
	const debtors = await getDebtorsAboveThreshold();
	if (debtors.length === 0) {
		logger.info("[Cron składek] Brak osób z zaległością >= 30 zł.");
		return;
	}

	const now = new Date();
	const monthLabel = now.toLocaleDateString("pl-PL", {
		month: "long",
		year: "numeric",
	});

	const { subject, html, text } = buildBoardContributionDebtEmail({
		threshold: DEBT_THRESHOLD,
		monthLabel,
		items: debtors,
	});

	await sendMail({
		to: BOARD_EMAIL,
		subject,
		html,
		text,
	});

	logger.info(
		`[Cron składek] Wysłano zestawienie do zarządu (${BOARD_EMAIL}) dla ${debtors.length} osób.`,
	);
}

// 1. dzień każdego miesiąca o 08:00 (czas polski)
export function startBoardContributionDebtJob(): void {
	cron.schedule(
		"0 8 1 * *",
		async () => {
			try {
				await runBoardContributionDebtCheck();
			} catch (err) {
				logger.error(
					"[Cron składek] Błąd podczas sprawdzania zaległości:",
					err,
				);
			}
		},
		{
			timezone: "Europe/Warsaw",
		},
	);
}
