// backend/src/routes/newsletter.routes.ts
import express from "express";
import { authMiddleware } from "../middleware/auth.middleware";

import {
	subscribe,
	confirm,
	unsubscribe,
	unsubscribeOneClick,
	listSubscribers,
	listCampaigns,
	createCampaign,
	sendCampaign,
} from "../controllers/newsletter.controller";

const router = express.Router();

// DEBUG — usuń po diagnozie
router.get("/__ping", (_req, res) => {
	res.json({ ok: true, file: "newsletter.routes.ts" });
});

// Publiczne (bez auth)
router.post("/subscribe", subscribe);
router.get("/confirm/:token", confirm);
router.get("/unsubscribe/:token", unsubscribe);
router.post("/unsubscribe", unsubscribeOneClick);

// Panel (wymaga auth)
router.get("/subscribers", authMiddleware, listSubscribers);
router.get("/campaigns", authMiddleware, listCampaigns);
router.post("/campaigns", authMiddleware, createCampaign);
router.post("/campaigns/:id/send", authMiddleware, sendCampaign);

export default router;
