// src/services/newsletter.service.ts
import { PrismaClient } from "@prisma/client";
import crypto from "crypto";
import { logger } from "../utils/logger";
import { enqueueMail } from "../lib/mailQueue";
import { newsletterTemplate } from "../emails/newsletterTemplate";
import { newsletterConfirmTemplate } from "../emails/newsletterConfirmTemplate";
import {
	upsertContact,
	deleteContact,
	createAndSendCampaign,
} from "../lib/brevo";

const prisma = new PrismaClient();

const APP_URL = process.env.APP_URL || "https://silamlodych.pl";
const SENDER_EMAIL =
	process.env.BREVO_SENDER_EMAIL || "newsletter@silamlodych.pl";
const SENDER_NAME = process.env.BREVO_SENDER_NAME || "Siła Młodych";
const LIST_ID = Number(process.env.BREVO_LIST_ID || 2);

function token() {
	return crypto.randomBytes(24).toString("hex"); // 48 znaków, mieści się w 64
}

/** Zapisuje subskrybenta jako pending i wysyła mail double opt-in. */
export async function subscribe(email: string, ip?: string) {
	const normalized = email.trim().toLowerCase();

	const existing = await prisma.newsletterSubscriber.findUnique({
		where: { email: normalized },
	});

	// Jeśli już aktywny — nie zmieniamy nic, tylko informujemy.
	if (existing?.status === "active") {
		return { status: "already_active" as const };
	}

	// Jeśli wcześniej się wypisał — wymagamy nowej zgody (nowy token).
	// Jeśli pending — odświeżamy token, żeby link nie wygasł.
	const confirmToken = token();
	const unsubToken = existing?.unsub_token || token();

	const sub = await prisma.newsletterSubscriber.upsert({
		where: { email: normalized },
		create: {
			email: normalized,
			status: "pending",
			confirm_token: confirmToken,
			unsub_token: unsubToken,
			consent_ip: ip ?? null,
		},
		update: {
			status: "pending",
			confirm_token: confirmToken,
			consent_ip: ip ?? null,
			// unsub_token zostaje — nie zmieniamy go przy ponownym zapisie
		},
	});

	const confirmUrl = `${APP_URL}/newsletter/confirm/${sub.confirm_token}`;
	const html = newsletterConfirmTemplate({ confirmUrl, appUrl: APP_URL });

	enqueueMail({
		to: normalized,
		subject: "Potwierdź zapis do newslettera Siły Młodych",
		html,
	});

	return { status: "pending" as const, email: normalized };
}

/** Potwierdza subskrypcję po kliknięciu linku. */
export async function confirm(token: string, ip?: string) {
	const sub = await prisma.newsletterSubscriber.findUnique({
		where: { confirm_token: token },
	});
	if (!sub) return { ok: false as const, reason: "invalid_token" as const };

	if (sub.status === "active") return { ok: true as const, already: true };

	const updated = await prisma.newsletterSubscriber.update({
		where: { id: sub.id },
		data: {
			status: "active",
			confirm_token: null, // jednorazowy
			consent_at: new Date(),
			consent_ip: ip ?? sub.consent_ip,
		},
	});

	// Synchronizacja do Brevo — asynchronicznie, błąd nie psuje UX
	upsertContact(updated.email, updated.unsub_token).catch((e) =>
		logger.error("Brevo upsertContact (confirm) błąd:", e),
	);

	return { ok: true as const, email: updated.email };
}

/** Wypisuje subskrybenta (przez stały unsub_token). */
export async function unsubscribe(token: string) {
	const sub = await prisma.newsletterSubscriber.findUnique({
		where: { unsub_token: token },
	});
	if (!sub) return { ok: false as const, reason: "invalid_token" as const };

	if (sub.status === "unsubscribed") return { ok: true as const };

	await prisma.newsletterSubscriber.update({
		where: { id: sub.id },
		data: { status: "unsubscribed" },
	});

	deleteContact(sub.email).catch((e) =>
		logger.error("Brevo deleteContact (unsub) błąd:", e),
	);

	return { ok: true as const, email: sub.email };
}
export async function getCampaignById(id: number) {
	return prisma.newsletterCampaign.findUnique({ where: { id } });
}
export async function addSubscriberManually(email: string) {
	const normalized = email.trim().toLowerCase();

	const existing = await prisma.newsletterSubscriber.findUnique({
		where: { email: normalized },
	});

	if (existing) {
		if (existing.status === "active") return existing;
		return prisma.newsletterSubscriber.update({
			where: { email: normalized },
			data: {
				status: "active",
				confirmed_at: new Date(),
				unsubscribed_at: null,
			},
		});
	}

	return prisma.newsletterSubscriber.create({
		data: {
			email: normalized,
			status: "active",
			confirmed_at: new Date(),
			unsub_token: token(), // ← użyj istniejącej funkcji "token()" z góry pliku
		},
	});
}

export async function removeSubscriber(id: number) {
	return prisma.newsletterSubscriber.delete({ where: { id } });
}
export async function deleteCampaign(id: number) {
	return prisma.newsletterCampaign.delete({ where: { id } });
}
/** Lista subskrybentów do panelu. */
export async function listSubscribers(status?: string) {
	return prisma.newsletterSubscriber.findMany({
		where: status ? { status } : undefined,
		orderBy: { created_at: "desc" },
		select: {
			id: true,
			email: true,
			status: true,
			consent_at: true,
			confirmed_at: true, // ← dodaj, bo frontend używa
			created_at: true,
		},
	});
}
/** Lista kampanii do panelu. */
export async function listCampaigns() {
	return prisma.newsletterCampaign.findMany({
		orderBy: { created_at: "desc" },
	});
}

/** Tworzy szkic kampanii. */
export async function createCampaign(input: {
	name: string;
	subject: string;
	preheader?: string;
	html_content: string;
	created_by?: number;
}) {
	return prisma.newsletterCampaign.create({
		data: {
			name: input.name,
			subject: input.subject,
			preheader: input.preheader ?? null,
			html_content: input.html_content,
			status: "draft",
			created_by: input.created_by ?? null,
		},
	});
}

/** Wysyła kampanię przez Brevo. */
export async function sendCampaign(id: number) {
	const campaign = await prisma.newsletterCampaign.findUnique({
		where: { id },
	});
	if (!campaign) return { ok: false as const, reason: "not_found" as const };
	if (campaign.status !== "draft") {
		return {
			ok: false as const,
			reason: "bad_status" as const,
			status: campaign.status,
		};
	}

	// Zabezpieczenie przed podwójnym kliknięciem
	await prisma.newsletterCampaign.update({
		where: { id },
		data: { status: "sending" },
	});

	try {
		// 1. upewnij się, że wszyscy aktywni są w Brevo (idempotentny upsert)
		const active = await prisma.newsletterSubscriber.findMany({
			where: { status: "active" },
			select: { email: true, unsub_token: true },
		});

		for (const s of active) {
			try {
				await upsertContact(s.email, s.unsub_token);
			} catch (e) {
				logger.error(`Brevo upsert ${s.email} błąd:`, e);
			}
		}

		// 2. utwórz i wyślij kampanię
		// 2. owiń treść w szablon
		const html = newsletterTemplate({
			content: campaign.html_content,
			unsubscribeUrl: "{{ unsubscribe }}", // Brevo wstawi własny link unsubscribe
			appUrl: APP_URL,
		});

		// 3. utwórz i wyślij kampanię
		const brevoCampaignId = await createAndSendCampaign({
			name: campaign.name,
			subject: campaign.subject,
			preheader: campaign.preheader ?? "",
			htmlContent: html,
			listId: LIST_ID,
			senderEmail: SENDER_EMAIL,
			senderName: SENDER_NAME,
		});

		// 3. zapisz wynik
		await prisma.newsletterCampaign.update({
			where: { id },
			data: {
				status: "sent",
				sent_at: new Date(),
				brevo_campaign_id: brevoCampaignId,
				sent_count: active.length,
			},
		});

		return {
			ok: true as const,
			brevoCampaignId,
			recipients: active.length,
		};
	} catch (e) {
		await prisma.newsletterCampaign.update({
			where: { id },
			data: { status: "failed" },
		});
		throw e;
	}
}
