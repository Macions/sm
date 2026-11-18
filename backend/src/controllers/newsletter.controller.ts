// src/controllers/newsletter.controller.ts
import { Request, Response } from "express";
import { logger } from "../utils/logger";
import { AuthRequest } from "../middleware/auth.middleware";
import * as svc from "../services/newsletter.service";

function isAdmin(req: AuthRequest) {
	const role = req.user?.role;
	const email = req.user?.email?.toLowerCase().trim();
	return role === "admin" || email === "admin@silamlodych.pl";
}
// ---------- PUBLIC ----------

export const subscribe = async (req: Request, res: Response) => {
	try {
		const { email } = req.body ?? {};
		if (!email || typeof email !== "string" || !email.includes("@")) {
			return res.status(400).json({ error: "Nieprawidłowy adres e-mail" });
		}
		const result = await svc.subscribe(email, req.ip);
		return res.status(200).json({
			message:
				result.status === "already_active"
					? "Ten adres jest już zapisany do newslettera."
					: "Sprawdź skrzynkę i potwierdź zapis.",
			status: result.status,
		});
	} catch (error) {
		logger.error("Błąd zapisu do newslettera:", error);
		return res.status(500).json({ error: "Błąd zapisu do newslettera" });
	}
};

export const confirm = async (req: Request, res: Response) => {
	try {
		const token = String(req.params.token);
		const result = await svc.confirm(token, req.ip);
		if (!result.ok) {
			return res.status(400).json({ error: "Nieprawidłowy lub wygasły link" });
		}
		return res.json({
			message: "Adres potwierdzony. Dziękujemy!",
			already: !!result.already,
		});
	} catch (error) {
		logger.error("Błąd potwierdzania:", error);
		return res.status(500).json({ error: "Błąd potwierdzania" });
	}
};

export const unsubscribe = async (req: Request, res: Response) => {
	try {
		const token = (req.params.token || req.query.token) as string;
		if (!token) return res.status(400).json({ error: "Brak tokenu" });
		const result = await svc.unsubscribe(token);
		if (!result.ok) {
			return res.status(400).json({ error: "Nieprawidłowy token" });
		}
		return res.json({ message: "Wypisano z newslettera." });
	} catch (error) {
		logger.error("Błąd wypisu:", error);
		return res.status(500).json({ error: "Błąd wypisu" });
	}
};

// RFC 8058 — one-click unsubscribe (POST)
export const unsubscribeOneClick = async (req: Request, res: Response) => {
	try {
		const token = req.query.token as string;
		if (!token) return res.status(400).end();
		await svc.unsubscribe(token);
		return res.status(200).end();
	} catch (error) {
		logger.error("Błąd one-click unsubscribe:", error);
		return res.status(500).end();
	}
};
export const deleteCampaign = async (req: AuthRequest, res: Response) => {
	try {
		if (!isAdmin(req)) return res.status(403).json({ error: "Brak uprawnień" });
		const id = Number(req.params.id);
		if (!Number.isFinite(id)) {
			return res.status(400).json({ error: "Nieprawidłowe ID" });
		}
		const campaign = await svc.getCampaignById(id);
		if (!campaign)
			return res.status(404).json({ error: "Kampania nie istnieje" });
		if (campaign.status === "sent") {
			return res
				.status(409)
				.json({ error: "Nie można usunąć wysłanej kampanii" });
		}
		await svc.deleteCampaign(id);
		return res.status(204).end();
	} catch (error) {
		logger.error("Błąd usuwania kampanii:", error);
		return res.status(500).json({ error: "Błąd usuwania kampanii" });
	}
};
1;
// ---------- PANEL (admin) ----------
export const addSubscriber = async (req: AuthRequest, res: Response) => {
	try {
		if (!isAdmin(req)) return res.status(403).json({ error: "Brak uprawnień" });
		const { email } = req.body ?? {};
		if (!email || typeof email !== "string" || !email.includes("@")) {
			return res.status(400).json({ error: "Nieprawidłowy adres e-mail" });
		}
		const result = await svc.addSubscriberManually(email);
		return res.status(201).json(result);
	} catch (error) {
		logger.error("Błąd dodawania subskrybenta:", error);
		return res.status(500).json({ error: "Błąd dodawania subskrybenta" });
	}
};

export const removeSubscriber = async (req: AuthRequest, res: Response) => {
	try {
		if (!isAdmin(req)) return res.status(403).json({ error: "Brak uprawnień" });
		const id = Number(req.params.id);
		if (!Number.isFinite(id)) {
			return res.status(400).json({ error: "Nieprawidłowe ID" });
		}
		await svc.removeSubscriber(id);
		return res.status(204).end();
	} catch (error) {
		logger.error("Błąd usuwania subskrybenta:", error);
		return res.status(500).json({ error: "Błąd usuwania subskrybenta" });
	}
};
export const listSubscribers = async (req: AuthRequest, res: Response) => {
	try {
		console.log("[listSubscribers] req.user =", req.user);
		console.log("[listSubscribers] isAdmin =", isAdmin(req));
		if (!isAdmin(req)) return res.status(403).json({ error: "Brak uprawnień" });
		const status = req.query.status as string | undefined;
		const data = await svc.listSubscribers(status);
		return res.json(data);
	} catch (error) {
		logger.error("Błąd listy subskrybentów:", error);
		return res.status(500).json({ error: "Błąd listy subskrybentów" });
	}
};

export const listCampaigns = async (req: AuthRequest, res: Response) => {
	try {
		if (!isAdmin(req)) return res.status(403).json({ error: "Brak uprawnień" });
		const data = await svc.listCampaigns();
		return res.json(data);
	} catch (error) {
		logger.error("Błąd listy kampanii:", error);
		return res.status(500).json({ error: "Błąd listy kampanii" });
	}
};

export const createCampaign = async (req: AuthRequest, res: Response) => {
	try {
		if (!isAdmin(req)) return res.status(403).json({ error: "Brak uprawnień" });
		const { name, subject, preheader, html_content } = req.body ?? {};
		if (!name || !subject || !html_content) {
			return res
				.status(400)
				.json({ error: "Nazwa, temat i treść są wymagane" });
		}
		const campaign = await svc.createCampaign({
			name,
			subject,
			preheader,
			html_content,
			created_by: req.user?.id,
		});
		return res.status(201).json(campaign);
	} catch (error) {
		logger.error("Błąd tworzenia kampanii:", error);
		return res.status(500).json({ error: "Błąd tworzenia kampanii" });
	}
};

export const sendCampaign = async (req: AuthRequest, res: Response) => {
	try {
		if (!isAdmin(req)) return res.status(403).json({ error: "Brak uprawnień" });
		const id = Number(req.params.id);
		if (!Number.isFinite(id)) {
			return res.status(400).json({ error: "Nieprawidłowe ID" });
		}
		const result = await svc.sendCampaign(id);
		if (!result.ok) {
			if (result.reason === "not_found") {
				return res.status(404).json({ error: "Kampania nie istnieje" });
			}
			if (result.reason === "bad_status") {
				return res
					.status(409)
					.json({ error: `Kampania ma status "${result.status}"` });
			}
		}
		return res.json({
			message: "Kampania wysłana",
			brevoCampaignId: (result as any).brevoCampaignId,
			recipients: (result as any).recipients,
		});
	} catch (error) {
		logger.error("Błąd wysyłki kampanii:", error);
		return res.status(500).json({ error: "Błąd wysyłki kampanii" });
	}
};
