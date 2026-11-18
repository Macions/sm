// src/lib/brevo.ts
import { logger } from "../utils/logger";

const BREVO_API = "https://api.brevo.com/v3";

function headers() {
	const key = process.env.BREVO_API_KEY;
	if (!key) throw new Error("Brak BREVO_API_KEY w env");
	return {
		"api-key": key,
		"Content-Type": "application/json",
		Accept: "application/json",
	};
}

async function call(path: string, method: string, body?: any) {
	const res = await fetch(`${BREVO_API}${path}`, {
		method,
		headers: headers(),
		body: body ? JSON.stringify(body) : undefined,
	});
	const text = await res.text();
	let data: any = null;
	try {
		data = text ? JSON.parse(text) : null;
	} catch {
		data = text;
	}
	if (!res.ok) {
		logger.error(`Brevo ${method} ${path} → ${res.status}`, data);
		throw new Error(
			`Brevo ${method} ${path} failed: ${res.status} ${JSON.stringify(data)}`,
		);
	}
	return data;
}

/** Dodaje/aktualizuje kontakt na liście Brevo (upsert). */
export async function upsertContact(
	email: string,
	unsubToken: string,
	attributes: Record<string, any> = {},
) {
	return call("/contacts", "POST", {
		email,
		attributes: { ...attributes, UNSUB_TOKEN: unsubToken },
		listIds: [Number(process.env.BREVO_LIST_ID || 2)],
		updateEnabled: true,
	});
}

/** Usuwa kontakt z listy Brevo (przy wypisie). */
export async function deleteContact(email: string) {
	return call(`/contacts/${encodeURIComponent(email)}`, "DELETE");
}

/** Tworzy kampanię + wysyła ją od razu. Zwraca ID kampanii w Brevo. */
export async function createAndSendCampaign(params: {
	name: string;
	subject: string;
	preheader: string;
	htmlContent: string;
	listId: number;
	senderEmail: string;
	senderName: string;
}): Promise<number> {
	// 1. utwórz kampanię
	const created = await call("/emailCampaigns", "POST", {
		name: params.name,
		subject: params.subject,
		previewText: params.preheader,
		htmlContent: params.htmlContent,
		sender: { email: params.senderEmail, name: params.senderName },
		recipients: { listIds: [params.listId] },
	});
	const campaignId = created?.id;
	if (!campaignId) throw new Error("Brevo nie zwróciło ID kampanii");

	// 2. wyślij ją
	await call(`/emailCampaigns/${campaignId}/sendNow`, "POST", {});
	return campaignId;
}
