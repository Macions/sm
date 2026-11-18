// src/api/newsletter.api.ts
import axios from "axios";

function getBaseUrl() {
	const raw = import.meta.env.VITE_API_URL || "http://localhost:3000/api";
	return raw.replace(/\/+$/, "").endsWith("/api")
		? raw.replace(/\/+$/, "")
		: `${raw.replace(/\/+$/, "")}/api`;
}

const API_URL = getBaseUrl();

function authHeaders() {
	const token = localStorage.getItem("accessToken");
	return token ? { Authorization: `Bearer ${token}` } : {};
}

export interface Campaign {
	id: number;
	name: string;
	subject: string;
	preheader: string | null;
	html_content: string;
	status: "draft" | "sending" | "sent" | "failed";
	brevo_campaign_id: number | null;
	sent_at: string | null;
	sent_count: number;
	created_at: string;
	updated_at?: string;
	created_by?: number | null;
}

export interface Subscriber {
	id: number;
	email: string;
	status: "pending" | "active" | "unsubscribed";
	created_at: string;
	confirmed_at?: string | null;
	unsubscribed_at?: string | null;
}

export interface CreateCampaignInput {
	name: string;
	subject: string;
	preheader?: string;
	html_content: string;
}

export async function listCampaigns(): Promise<Campaign[]> {
	const { data } = await axios.get(`${API_URL}/newsletter/campaigns`, {
		headers: authHeaders(),
	});
	return data;
}

export async function createCampaign(
	input: CreateCampaignInput,
): Promise<Campaign> {
	const { data } = await axios.post(`${API_URL}/newsletter/campaigns`, input, {
		headers: authHeaders(),
	});
	return data;
}

export async function sendCampaign(id: number) {
	const { data } = await axios.post(
		`${API_URL}/newsletter/campaigns/${id}/send`,
		{},
		{ headers: authHeaders() },
	);
	return data;
}

export async function deleteCampaign(id: number) {
	await axios.delete(`${API_URL}/newsletter/campaigns/${id}`, {
		headers: authHeaders(),
	});
}

export async function listSubscribers(status?: string): Promise<Subscriber[]> {
	const { data } = await axios.get(`${API_URL}/newsletter/subscribers`, {
		headers: authHeaders(),
		params: status ? { status } : undefined,
	});
	return data;
}

export async function addSubscriber(email: string): Promise<Subscriber> {
	const { data } = await axios.post(
		`${API_URL}/newsletter/subscribers`,
		{ email },
		{ headers: authHeaders() },
	);
	return data;
}

export async function removeSubscriber(id: number) {
	await axios.delete(`${API_URL}/newsletter/subscribers/${id}`, {
		headers: authHeaders(),
	});
}

export async function importSubscribersCsv(file: File) {
	const formData = new FormData();
	formData.append("file", file);
	const { data } = await axios.post(
		`${API_URL}/newsletter/subscribers/import`,
		formData,
		{
			headers: {
				...authHeaders(),
				"Content-Type": "multipart/form-data",
			},
		},
	);
	return data;
}

export async function subscribe(email: string) {
	const { data } = await axios.post(`${API_URL}/newsletter/subscribe`, {
		email,
	});
	return data;
}

export async function confirmSubscription(token: string) {
	const { data } = await axios.get(`${API_URL}/newsletter/confirm/${token}`);
	return data;
}

export async function unsubscribe(token: string) {
	const { data } = await axios.get(
		`${API_URL}/newsletter/unsubscribe/${token}`,
	);
	return data;
}
