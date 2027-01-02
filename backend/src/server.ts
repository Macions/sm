import revenueRoutes from "./routes/revenue.routes";
import express from "express";
import cors from "cors";
import { OAuth2Client } from "google-auth-library";
import { PrismaClient } from "@prisma/client";
import { ProjectController } from "./controllers/project.controller";
import { UserController } from "./controllers/user.controller";
import { authMiddleware } from "./middleware/auth.middleware";
import mysql from "mysql2/promise";
import memberRoutes from "./routes/member.routes";
import contributionRoutes from "./routes/contribution.routes";
import calendarRoutes from "./routes/calendar.routes";
import { syncContributions } from "./jobs/syncContributions";
import { runBoardContributionDebtCheck } from "./jobs/notifyBoardContributionDebt";
import cookieParser from "cookie-parser";
import { checkAndSendOverdueTaskEmails } from "./jobs/checkOverdueTasks";
import { syncAttendance } from "./jobs/syncAttendance";
import crypto from "crypto";
import { inactiveReminderTemplate } from "./emails/inactiveReminderTemplate";
import { sendMail } from "./lib/sendMail";
import cron from "node-cron";
import dashboardRoutes from "./routes/dashboard.routes";
import { updateLeaveStatus } from "./jobs/updateLeaveStatus";
import { checkMonthlyMeetings } from "./jobs/checkMonthlyMeetings";
import bcrypt from "bcrypt";
import systemIdeaRoutes from "./routes/systemIdeas.routes";
import jwt from "jsonwebtoken";
import path from "path";
// src/server.ts — dopisz do istniejących importów
import { verifyMailer } from "./lib/mailer";
import { enqueueMail } from "./lib/mailQueue";
import { notifyInactiveUsers } from "./jobs/notifyInactiveUsers";
import grantRoutes from "./routes/grants.routes";
import { checkUnassignedMembers } from "./jobs/checkUnassignedMembers";
import { taskReminderTemplate } from "./emails/taskReminderTemplate";
import {
	newTaskEmail,
	leaveDecisionEmail,
	overdueTaskReminderEmail,
	attendanceReminderEmail,
} from "./emails/templates";
import fs from "fs";
import multer from "multer";
import { checkProjectsWithoutTasks } from "./jobs/checkProjectsWithoutTasks";
import { logger } from "./utils/logger";
import { syncMembers } from "./jobs/syncMembers";
import dotenv from "dotenv";
import {
	subscribe,
	confirm,
	unsubscribe,
	unsubscribeOneClick,
	listSubscribers,
	listCampaigns,
	createCampaign,
	sendCampaign,
	deleteCampaign,
	addSubscriber,
	removeSubscriber,
} from "./controllers/newsletter.controller";
dotenv.config();

/* ═══════════════════════════════════════════════════════════
   FREKWENCJA — helpery (definicje muszą być PRZED użyciem)
   ═══════════════════════════════════════════════════════════ */
function hashEmergencyCode(code: string): string {
	const pepper = process.env.EMERGENCY_CODE_PEPPER || "";
	return crypto
		.createHash("sha256")
		.update(`${pepper}:${code.trim()}`)
		.digest("hex");
}
const PILLAR_LABEL_MAP: Record<string, string> = {
	Projektowy: "Filar Projektowy",
	Konferencyjny: "Filar Konferencyjny",
	Rzeczniczy: "Filar Rzeczniczy",
	Symulacyjny: "Filar Symulacyjny",
	OSOM: "Projekt OSOM",
	"Forum Młodych": "Projekt Forum Młodych",
};

function pillarLabel(name: string): string {
	return PILLAR_LABEL_MAP[name] ?? name;
}

async function getFrekwencjaConnection() {
	return mysql.createConnection({
		host: process.env.FREKWENCJA_DB_HOST || "57.128.253.89",
		user: process.env.FREKWENCJA_DB_USER || "czarnecki",
		password: process.env.FREKWENCJA_DB_PASSWORD || "",
		database: process.env.FREKWENCJA_DB_NAME || "SM_Frekwencja",
		port: parseInt(process.env.FREKWENCJA_DB_PORT || "3306"),
	});
}

async function getEwidencjaConnection() {
	return mysql.createConnection({
		host: process.env.EWIDENCJA_DB_HOST || "127.0.0.1",
		port: parseInt(process.env.EWIDENCJA_DB_PORT || "13307"),
		user: process.env.EWIDENCJA_DB_USER || "maciej_legacy_ro",
		password: process.env.EWIDENCJA_DB_PASSWORD || "",
		database: process.env.EWIDENCJA_DB_NAME || "SM_Ewidencja",
	});
}

/* ═══════════════════════════════════════════════════════════ */
updateLeaveStatus();
// cron.schedule("0 9 */5 * *", async () => {
// 	try {
// 		logger.info("[CRON] Start notifyInactiveUsers");
// 		const result = await notifyInactiveUsers();
// 		logger.info(
// 			`[CRON] notifyInactiveUsers: wysłano ${result.sent}, błędy ${result.failed}, pominięto ${result.skippedRecent}`,
// 		);
// 	} catch (error) {
// 		logger.error("[CRON] Błąd notifyInactiveUsers:", error);
// 	}
// });
cron.schedule("0 7,14,21 * * *", async () => {
	try {
		await syncAttendance();
	} catch (error) {}
});
cron.schedule("0 8 * * *", async () => {
	try {
		await checkUnassignedMembers();
	} catch (error) {
		logger.error("[CRON] Błąd checkUnassignedMembers:", error);
	}
});

cron.schedule("15 8 * * *", async () => {
	try {
		await checkProjectsWithoutTasks();
	} catch (error) {
		logger.error("[CRON] Błąd checkProjectsWithoutTasks:", error);
	}
});

cron.schedule("1 0 * * *", async () => {
	await updateLeaveStatus();
});
// 19. dnia każdego miesiąca o 2:00
cron.schedule("0 2 19 * *", async () => {
	try {
		await checkMonthlyMeetings();
	} catch (error) {
		logger.error("[CRON] Błąd checkMonthlyMeetings:", error);
	}
});
const googleClient = new OAuth2Client(process.env.VITE_GOOGLE_CLIENT_ID);
cron.schedule("0 3 */2 * *", async () => {
	await syncMembers();
});
// setTimeout(async () => {
// 	try {
// 		await checkMonthlyMeetings();
// 	} catch (error) {}
// }, 20000);
const PUBLIC_ENDPOINTS = [
	"/api/auth/login",
	"/api/auth/google",
	"/api/auth/google-token",
	"/api/auth/register",
	"/api/auth/refresh-token",
	"/api/auth/forgot-password",
	"/api/auth/reset-password",
	"/api/health",
	"/api/status",
	"/uploads",
	"/api/calendar/callback",
];
const tasksUploadDir = path.join(__dirname, "uploads/tasks");
if (!fs.existsSync(tasksUploadDir)) {
	fs.mkdirSync(tasksUploadDir, { recursive: true });
}

const tasksStorage = multer.diskStorage({
	destination: (req, file, cb) => {
		cb(null, tasksUploadDir);
	},
	filename: (req, file, cb) => {
		const ext = path.extname(file.originalname);
		const uniqueName = `${generateId()}${ext}`;
		cb(null, uniqueName);
	},
});

const tasksUpload = multer({
	storage: tasksStorage,
	limits: {
		fileSize: 10 * 1024 * 1024,
	},
});
type LogActionType =
	| "CREATE"
	| "UPDATE"
	| "DELETE"
	| "LOGIN"
	| "LOGOUT"
	| "APPROVE"
	| "REJECT";
type LogCategory =
	| "USER"
	| "TEAM"
	| "LEAVE"
	| "PROJECT"
	| "VACANCY"
	| "TUTORIAL"
	| "SOCIAL_MEDIA"
	| "PERMISSION"
	| "STRUCTURE"
	| "NOTIFICATION"
	| "AUTH";

function generateId(): string {
	return Date.now().toString(36) + Math.random().toString(36).substring(2, 9);
}
const app = express();
const port = process.env.PORT || 3000;
const JWT_SECRET =
	process.env.JWT_SECRET || "your-secret-key-here-change-in-production";

const prisma = new PrismaClient();
const runOverdueTaskCheck = () =>
	checkAndSendOverdueTaskEmails(prisma, async ({ to, subject, html }) => {
		await sendMail({ to, subject, html });
	});
cron.schedule(
	"0 8 1 * *",
	async () => {
		try {
			await runBoardContributionDebtCheck();
		} catch (error) {
			logger.error("[CRON] Błąd runBoardContributionDebtCheck:", error);
		}
	},
	{
		timezone: "Europe/Warsaw",
	},
);

cron.schedule("30 8 * * *", async () => {
	try {
		await runOverdueTaskCheck();
	} catch (error) {
		logger.error("[CRON] Błąd checkAndSendOverdueTaskEmails:", error);
	}
});

// ⬇️⬇️⬇️ DODAJ TO — publiczny endpoint stanu maintenance ⬇️⬇️⬇️
app.get("/api/status/maintenance", async (_req, res) => {
	try {
		const setting = await prisma.appSetting.findUnique({
			where: { key: "maintenance" },
		});
		res.json({ enabled: setting?.value === "true" });
	} catch {
		res.json({ enabled: false });
	}
});
// ⬆️⬆️⬆️ KONIEC DODANEGO ⬆️⬆️⬆️

app.get("/api/health", (req, res) => {
	res.status(200).json({
		status: "ok",
		timestamp: new Date().toISOString(),
		uptime: process.uptime(),
	});
});

app.use(
	cors({
		origin: "*",
		methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
		allowedHeaders: ["Content-Type", "Authorization"],
		maxAge: 3600,
	}),
);

// app.use((req, res, next) => {
// 	const isHttps = req.headers["x-forwarded-proto"] === "https";
// 	const isLocalhost =
// 		req.hostname === "localhost" || req.hostname === "127.0.0.1";

// 	if (!isHttps && !isLocalhost) {
// 		const httpsUrl = `https://${req.headers.host}${req.url}`;
// 		return res.redirect(301, httpsUrl);
// 	}

// 	res.setHeader(
// 		"Strict-Transport-Security",
// 		"max-age=31536000; includeSubDomains; preload",
// 	);
// 	res.setHeader("X-Content-Type-Options", "nosniff");
// 	res.setHeader("X-Frame-Options", "DENY");
// 	res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");

// 	next();
// });

app.use(cookieParser());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.post("/api/newsletter/subscribe", subscribe);
app.get("/api/newsletter/confirm/:token", confirm);
app.get("/api/newsletter/unsubscribe/:token", unsubscribe);
app.post("/api/newsletter/unsubscribe", unsubscribeOneClick);
app.get("/api/newsletter/subscribers", authMiddleware, listSubscribers);
app.get("/api/newsletter/campaigns", authMiddleware, listCampaigns);
app.post("/api/newsletter/campaigns", authMiddleware, createCampaign);
app.post("/api/newsletter/campaigns/:id/send", authMiddleware, sendCampaign);
// app.use("/api", newsletterRoutes);
app.get("/api/__ping-server", (_req, res) =>
	res.json({ ok: true, v: "server.ts" }),
);
app.post("/api/auth/google", async (req, res) => {
	try {
		const { credential } = req.body;

		if (!credential) {
			return res.status(401).json({
				error: "Brak tokenu autoryzacyjnego",
			});
		}

		const ticket = await googleClient.verifyIdToken({
			idToken: credential,
			audience: process.env.VITE_GOOGLE_CLIENT_ID,
		});

		const payload = ticket.getPayload();

		if (!payload?.email) {
			return res.status(400).json({
				error: "Nie udało się pobrać danych Google",
			});
		}

		const user = await prisma.user.findUnique({
			where: { email: payload.email },
		});

		if (!user || !user.is_active) {
			try {
				await prisma.systemLog.create({
					data: {
						user_id: user?.id || 0,
						user_name: payload.email || "Nieznany",
						user_role: "unknown",
						action_type: "LOGIN",
						category: "AUTH",
						endpoint: "/api/auth/google",
						method: "POST",
						entity_name: user
							? `Nieudane logowanie (konto nieaktywne): ${payload.email}`
							: `Nieudane logowanie przez Google: ${payload.email}`,
						changes: JSON.stringify({
							email: payload.email,
							success: false,
							reason: user ? "inactive" : "not_found",
						}),
						status: "error",
						error_message: user
							? "Konto zostało dezaktywowane"
							: "Użytkownik nie istnieje w systemie",
					},
				});
			} catch (logError) {
				logger.error("Błąd zapisu logu:", logError);
			}

			return res.status(403).json({
				error: user
					? "Twoje konto zostało dezaktywowane. Skontaktuj się z zarządem."
					: "To konto Google nie jest zarejestrowane w systemie Siły Młodych. Użyj innego.",
			});
		}

		try {
			await prisma.systemLog.create({
				data: {
					user_id: user.id,
					user_name: user.email || "Nieznany",
					user_role: mapRoleId(user.role_id),
					action_type: "LOGIN",
					category: "AUTH",
					endpoint: "/api/auth/google",
					method: "POST",
					entity_name: `Logowanie przez Google: ${user.email}`,
					changes: JSON.stringify({
						email: user.email,
						success: true,
						role: mapRoleId(user.role_id),
					}),
					status: "success",
				},
			});
		} catch (logError) {
			logger.error("âťŚ Błąd zapisu logu:", logError);
		}

		const token = jwt.sign(
			{
				id: user.id,
				email: user.email,
				role: mapRoleId(user.role_id),
				first_name: user.first_name,
				last_name: user.last_name,
			},
			JWT_SECRET,
			{ expiresIn: "30m" },
		);

		const refreshToken = jwt.sign({ id: user.id }, JWT_SECRET, {
			expiresIn: "7d",
		});

		res.cookie("accessToken", token, {
			httpOnly: true,
			secure: process.env.NODE_ENV === "production",
			sameSite: "strict",
			maxAge: 15 * 60 * 1000,
		});

		res.cookie("refreshToken", refreshToken, {
			httpOnly: true,
			secure: process.env.NODE_ENV === "production",
			sameSite: "strict",
			maxAge: 7 * 24 * 60 * 60 * 1000,
		});

		res.json({
			success: true,
			accessToken: token,
			refreshToken: refreshToken,
			user: {
				id: user.id,
				email: user.email,
				first_name: user.first_name,
				last_name: user.last_name,
				role: mapRoleId(user.role_id),
				team: user.team,
				status: user.status,
			},
			onboardingCompleted: true,
		});
	} catch (error) {
		res.status(500).json({
			error: "Błąd logowania Google",
		});
	}
});

const uploadDir = path.join(__dirname, "uploads/tutorials");
if (!fs.existsSync(uploadDir)) {
	fs.mkdirSync(uploadDir, { recursive: true });
}
const isOnboardingAdmin = (role?: string) =>
	["admin", "board", "Prezes", "Wiceprezes"].includes(role || "");

const parseOnboardingArray = (raw: string | null): string[] => {
	if (!raw) return [];
	try {
		const parsed = JSON.parse(raw);
		return Array.isArray(parsed) ? parsed.map(String) : [];
	} catch {
		return [];
	}
};
app.post("/api/auth/emergency-check", async (req, res) => {
	try {
		const rawCode =
			typeof req.body?.code === "string" ? req.body.code.trim() : "";
		if (!rawCode) {
			return res.status(400).json({ error: "Brak kodu awaryjnego" });
		}

		const codeHash = hashEmergencyCode(rawCode);
		const now = new Date();

		const record = await prisma.emergencyAccessCode.findUnique({
			where: { code_hash: codeHash },
		});

		const isExpired = record?.expires_at ? record.expires_at <= now : false;
		const isUsed = Boolean(record?.used_at);

		if (!record || !record.is_active || isExpired || isUsed) {
			try {
				await prisma.systemLog.create({
					data: {
						user_id: 0,
						user_name: "emergency-unlock",
						user_role: "unknown",
						action_type: "LOGIN",
						category: "AUTH",
						endpoint: "/api/auth/emergency-check",
						method: "POST",
						entity_name: "Nieudane odblokowanie formularza awaryjnego",
						changes: JSON.stringify({
							reason: !record
								? "not_found"
								: !record.is_active
									? "inactive"
									: isExpired
										? "expired"
										: "used",
						}),
						ip_address:
							(req.headers["x-forwarded-for"] as string) ||
							req.socket?.remoteAddress ||
							null,
						user_agent: req.headers["user-agent"] || null,
						status: "error",
						error_message: "Nieprawidłowy lub nieaktywny kod awaryjny",
					},
				});
			} catch (logError) {
				logger.error("Błąd zapisu logu:", logError);
			}

			return res.status(401).json({ error: "Nieprawidłowy kod awaryjny" });
		}

		try {
			await prisma.systemLog.create({
				data: {
					user_id: 0,
					user_name: record.label || "emergency-unlock",
					user_role: "system",
					action_type: "LOGIN",
					category: "AUTH",
					endpoint: "/api/auth/emergency-check",
					method: "POST",
					entity_id: String(record.id),
					entity_name: `Odblokowano formularz awaryjny (${record.label || record.id})`,
					ip_address:
						(req.headers["x-forwarded-for"] as string) ||
						req.socket?.remoteAddress ||
						null,
					user_agent: req.headers["user-agent"] || null,
					status: "success",
				},
			});
		} catch (logError) {
			logger.error("Błąd zapisu logu:", logError);
		}

		return res.json({ ok: true });
	} catch (error) {
		logger.error("[EMERGENCY CHECK] Błąd:", error);
		return res.status(500).json({ error: "Błąd weryfikacji kodu awaryjnego" });
	}
});

// 1. Pobierz serię aktywnych pytań uzupełniających dla zalogowanego usera
app.get(
	"/api/followup-questions/pending",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userId = Number(req.user?.id);
			if (!userId || Number.isNaN(userId)) {
				return res.status(401).json({ error: "Brak autoryzacji" });
			}

			const dbUser = await prisma.user.findUnique({
				where: { id: userId },
				select: {
					id: true,
					role_id: true,
					team: true,
					pillars: true,
					roles: { select: { name: true } },
				},
			});

			if (!dbUser) {
				return res.status(404).json({ error: "Nie znaleziono użytkownika" });
			}

			const now = new Date();
			const userPillars = (dbUser.pillars || "")
				.split(",")
				.map((p) => p.trim())
				.filter(Boolean);
			const roleName = dbUser.roles?.name || "";

			const questions = await prisma.followUpQuestion.findMany({
				where: {
					is_active: true,
					OR: [{ expires_at: null }, { expires_at: { gt: now } }],
					responses: {
						none: {
							user_id: userId,
							OR: [
								{ status: "ANSWERED" },
								{ answered_at: { not: null } },
								{ snoozed_until: { gt: now } },
							],
						},
					},
				},
				orderBy: [{ batch_key: "asc" }, { batch_order: "asc" }, { id: "asc" }],
				include: {
					created_by: {
						select: {
							id: true,
							first_name: true,
							last_name: true,
							email: true,
						},
					},
				},
			});

			const targeted = questions.filter((q) => {
				const val = (q.audience_value || "").trim();
				switch (q.audience_type) {
					case "ALL":
						return true;
					case "USER":
						return Number(val) === userId;
					case "TEAM":
						return Boolean(dbUser.team && dbUser.team === val);
					case "ROLE":
						return (
							val === String(dbUser.role_id || "") ||
							(roleName && roleName.toLowerCase() === val.toLowerCase())
						);
					case "PILLAR":
						return userPillars.some(
							(p) => p.toLowerCase() === val.toLowerCase(),
						);
					default:
						return false;
				}
			});

			const formatted = targeted.map((q) => {
				let options: string[] = [];
				if (q.options_json) {
					try {
						const parsed = JSON.parse(q.options_json);
						if (Array.isArray(parsed)) options = parsed.map(String);
					} catch {
						options = [];
					}
				}

				return {
					id: q.id,
					title: q.title,
					body: q.body,
					answer_type: q.answer_type,
					options,
					batch_key: q.batch_key,
					batch_order: q.batch_order,
					is_required: q.is_required,
					snooze_minutes: q.snooze_minutes || 20,
					author: {
						id: q.created_by.id,
						firstName: q.created_by.first_name,
						lastName: q.created_by.last_name,
						email: q.created_by.email,
					},
				};
			});

			return res.json({ questions: formatted });
		} catch (error) {
			logger.error("[FOLLOWUP] Błąd pobierania pytań:", error);
			return res
				.status(500)
				.json({ error: "Błąd pobierania pytań uzupełniających" });
		}
	},
);
app.get("/api/followup-questions/admin/_ping", (_req, res) => {
	res.json({ ok: true, file: "server.ts" });
});

// 2. Zapisz odpowiedź (pojedynczą lub serię pytań)
app.post(
	"/api/followup-questions/answer",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userId = Number(req.user?.id);
			if (!userId || Number.isNaN(userId)) {
				return res.status(401).json({ error: "Brak autoryzacji" });
			}

			const answersInput = Array.isArray(req.body?.answers)
				? req.body.answers
				: req.body?.questionId
					? [{ questionId: req.body.questionId, answer: req.body.answer }]
					: [];

			if (!answersInput.length) {
				return res.status(400).json({ error: "Brak odpowiedzi do zapisania" });
			}

			const now = new Date();

			await prisma.$transaction(
				answersInput.map((item: any) => {
					const questionId = Number(item.questionId);
					const serializedAnswer =
						typeof item.answer === "string"
							? item.answer.trim()
							: JSON.stringify(item.answer ?? "");

					return prisma.followUpQuestionResponse.upsert({
						where: {
							question_id_user_id: {
								question_id: questionId,
								user_id: userId,
							},
						},
						create: {
							question_id: questionId,
							user_id: userId,
							status: "ANSWERED",
							answer_text: serializedAnswer,
							answered_at: now,
							snoozed_until: null,
							last_seen_at: now,
						},
						update: {
							status: "ANSWERED",
							answer_text: serializedAnswer,
							answered_at: now,
							snoozed_until: null,
							last_seen_at: now,
						},
					});
				}),
			);

			return res.json({ success: true });
		} catch (error) {
			logger.error("[FOLLOWUP] Błąd zapisu odpowiedzi:", error);
			return res.status(500).json({ error: "Błąd zapisu odpowiedzi" });
		}
	},
);

// 3. Pomiń pytanie / serię na 20 minut (lub snooze_minutes pytania) i zapisz w bazie
app.post(
	"/api/followup-questions/snooze",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userId = Number(req.user?.id);
			if (!userId || Number.isNaN(userId)) {
				return res.status(401).json({ error: "Brak autoryzacji" });
			}

			const questionIds: number[] = Array.isArray(req.body?.questionIds)
				? req.body.questionIds
						.map(Number)
						.filter((n: number) => !Number.isNaN(n))
				: req.body?.questionId
					? [Number(req.body.questionId)]
					: [];

			if (!questionIds.length) {
				return res.status(400).json({ error: "Brak ID pytania" });
			}

			const questions = await prisma.followUpQuestion.findMany({
				where: { id: { in: questionIds } },
				select: { id: true, snooze_minutes: true },
			});

			const now = new Date();

			await prisma.$transaction(
				questions.map((q) => {
					const minutes =
						q.snooze_minutes && q.snooze_minutes > 0 ? q.snooze_minutes : 20;
					const snoozedUntil = new Date(now.getTime() + minutes * 60 * 1000);

					return prisma.followUpQuestionResponse.upsert({
						where: {
							question_id_user_id: {
								question_id: q.id,
								user_id: userId,
							},
						},
						create: {
							question_id: q.id,
							user_id: userId,
							status: "SNOOZED",
							answered_at: null,
							snoozed_until: snoozedUntil,
							skip_count: 1,
							last_seen_at: now,
						},
						update: {
							status: "SNOOZED",
							snoozed_until: snoozedUntil,
							skip_count: { increment: 1 },
							last_seen_at: now,
						},
					});
				}),
			);

			return res.json({ success: true, snoozeMinutes: 20 });
		} catch (error) {
			logger.error("[FOLLOWUP] Błąd odkładania pytania:", error);
			return res.status(500).json({ error: "Błąd zapisu pominięcia" });
		}
	},
);
const isFollowupAdmin = (role?: string) =>
	["admin", "board", "zarząd", "Prezes", "Wiceprezes"].includes(role || "");

const isPlenipotentiaryManager = (role?: string) =>
	["admin", "board", "coordinator", "zarząd", "Prezes", "Wiceprezes"].includes(
		role || "",
	);

const parseFollowupOptions = (raw: string | null): string[] => {
	if (!raw) return [];
	try {
		const parsed = JSON.parse(raw);
		return Array.isArray(parsed) ? parsed.map(String) : [];
	} catch {
		return [];
	}
};
async function resolveTaskRecipients(params: {
	assignedType?: string;
	assignedGroup?: string | null;
	projectId?: string | number | null;
	assignedUsers?: Array<string | number>;
	assignedTo?: string | number | null;
}): Promise<{ userIds: number[]; coordinatorId: number | null }> {
	const type = params.assignedType || "user";
	const ids = new Set<number>();
	let coordinatorId: number | null = null;

	if (type === "team" && params.assignedGroup) {
		const team = await prisma.team.findFirst({
			where: { name: String(params.assignedGroup) },
			select: { id: true },
		});
		if (team) {
			const members = await prisma.teamMember.findMany({
				where: { team_id: team.id },
				select: { user_id: true, is_leader: true },
			});
			for (const m of members) {
				ids.add(Number(m.user_id));
				if (m.is_leader && coordinatorId === null) {
					coordinatorId = Number(m.user_id);
				}
			}
		}
	} else if (type === "project" && params.projectId) {
		const projectIdNum = Number(params.projectId);
		if (!Number.isNaN(projectIdNum)) {
			// Dopasuj model relacji projektu do swojego schema.prisma (np. projectMember / project)
			const project = await prisma.project
				.findUnique({
					where: { id: projectIdNum },
					select: { coordinator_id: true },
				})
				.catch(() => null);
			if (project?.coordinator_id) {
				coordinatorId = Number(project.coordinator_id);
			}

			const members = await (prisma as any).projectMember
				?.findMany?.({
					where: { project_id: projectIdNum },
					select: { user_id: true },
				})
				.catch(() => []);
			for (const m of members || []) ids.add(Number(m.user_id));
		}
	} else if (type === "pillar" && params.assignedGroup) {
		const users = await prisma.user.findMany({
			where: {
				is_active: true,
				pillars: { contains: String(params.assignedGroup) },
			},
			select: { id: true },
		});
		for (const u of users) ids.add(Number(u.id));
	} else if (type === "role" && params.assignedGroup) {
		const users = await prisma.user.findMany({
			where: {
				is_active: true,
				roles: { name: String(params.assignedGroup) },
			},
			select: { id: true },
		});
		for (const u of users) ids.add(Number(u.id));
	}

	for (const u of params.assignedUsers || []) {
		const n = Number(u);
		if (!Number.isNaN(n) && n > 0) ids.add(n);
	}
	if (params.assignedTo) {
		const n = Number(params.assignedTo);
		if (!Number.isNaN(n) && n > 0) ids.add(n);
	}

	return { userIds: Array.from(ids), coordinatorId };
}

app.post(
	"/api/tasks/:id/remind-coordinator",
	authMiddleware,
	async (req: any, res) => {
		try {
			const role = String(req.user?.role || "").toLowerCase();
			if (
				!["admin", "board", "zarząd", "prezes", "wiceprezes"].includes(role)
			) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const taskIdNum = Number(req.params.id);
			const senderId = Number(req.user?.id);

			const task = await (prisma as any).task.findUnique({
				where: { id: Number.isNaN(taskIdNum) ? req.params.id : taskIdNum },
				include: { assignees: true },
			});
			if (!task) {
				return res.status(404).json({ error: "Nie znaleziono zadania" });
			}

			// 1. Ustal ID osób, które NIE ukończyły zadania
			const assigneeRows = Array.isArray(task.assignees) ? task.assignees : [];
			const pendingUserIds = new Set<number>();

			if (assigneeRows.length > 0) {
				for (const row of assigneeRows) {
					if (String(row.status) !== "done") {
						const uid = Number(row.user_id ?? row.userId);
						if (!Number.isNaN(uid) && uid > 0) pendingUserIds.add(uid);
					}
				}
			} else if (String(task.status) !== "done") {
				const primaryId = Number(task.assigned_to);
				if (!Number.isNaN(primaryId) && primaryId > 0) {
					pendingUserIds.add(primaryId);
				}
			}

			const targetUserIds = Array.from(pendingUserIds);

			// 2. Zaktualizuj licznik przypomnień na zadaniu
			const now = new Date();
			const updated = await (prisma as any).task
				.update({
					where: { id: task.id },
					data: {
						reminders_count: { increment: 1 },
						last_reminded_at: now,
					},
				})
				.catch(() => task);

			// 3. Wyślij maile do osób, które nie zrobiły (w tle, jak w POST /api/tasks)
			let sentCount = 0;
			if (targetUserIds.length > 0) {
				try {
					const recipients = await prisma.user.findMany({
						where: { id: { in: targetUserIds } },
						select: { id: true, first_name: true, email: true },
					});

					const validPriorities = ["low", "medium", "high", "urgent"] as const;
					type TaskPriority = (typeof validPriorities)[number];
					const normalizedPriority: TaskPriority = validPriorities.includes(
						String(task.priority || "").toLowerCase() as TaskPriority,
					)
						? (String(task.priority).toLowerCase() as TaskPriority)
						: "medium";

					const creatorId = Number(task.created_by ?? task.coordinator_id);
					const creator =
						!Number.isNaN(creatorId) && creatorId > 0
							? await prisma.user
									.findUnique({
										where: { id: creatorId },
										select: { first_name: true, last_name: true },
									})
									.catch(() => null)
							: null;

					const creatorName = creator
						? [creator.first_name, creator.last_name]
								.filter(Boolean)
								.join(" ") || null
						: null;

					const dueDateIso = task.due_date
						? new Date(task.due_date).toISOString()
						: null;
					const dueDateObj = task.due_date ? new Date(task.due_date) : now;
					const daysOverdue = Math.max(
						1,
						Math.ceil((now.getTime() - dueDateObj.getTime()) / 86400000),
					);
					const taskUrl = `${process.env.APP_URL || "https://panel.silamlodych.pl"}/tasks/${task.id}`;
					const customMessage =
						typeof req.body?.message === "string" && req.body.message.trim()
							? req.body.message.trim()
							: `Zadanie jest po terminie już +${daysOverdue} dni. Prosimy o pilne uzupełnienie.`;

					for (const recipient of recipients) {
						if (!recipient.email) continue;

						const subject = `Przypomnienie: zaległe zadanie „${task.title}” (+${daysOverdue} dni)`;
						const html = taskReminderTemplate({
							userName: recipient.first_name || "Członku",
							taskTitle: task.title,
							taskDescription: task.description ?? null,
							dueDate: dueDateIso,
							priority: normalizedPriority,
							creatorName,
							message: customMessage,
							taskUrl,
						});

						enqueueMail({ to: recipient.email, subject, html });
						sentCount += 1;
					}
				} catch (mailError) {
					logger.error("[TASK REMIND] Błąd przygotowania maila:", mailError);
				}
			}

			// 4. Komentarz w historii zadania
			await (prisma as any).taskComment
				?.create?.({
					data: {
						task_id: task.id,
						user_id: senderId,
						content: `Wysłano przypomnienie o zaległym zadaniu do ${sentCount} nieukończonych wykonawców.`,
					},
				})
				.catch(() => {});

			return res.json({
				ok: true,
				remindedUserIds: targetUserIds,
				sentCount,
				remindersCount:
					updated.reminders_count ?? (task.reminders_count || 0) + 1,
				lastRemindedAt: updated.last_reminded_at ?? now.toISOString(),
			});
		} catch (error) {
			logger.error("[TASK REMIND] Błąd:", error);
			return res
				.status(500)
				.json({ error: "Nie udało się wysłać przypomnienia" });
		}
	},
);
// 1. Admin: lista pytań + statystyki zbiorcze
app.get(
	"/api/followup-questions/admin",
	authMiddleware,
	async (req: any, res) => {
		try {
			if (!isFollowupAdmin(req.user?.role)) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const [questions, activeUsers] = await Promise.all([
				prisma.followUpQuestion.findMany({
					orderBy: [{ created_at: "desc" }, { id: "desc" }],
					include: {
						responses: {
							select: {
								user_id: true,
								status: true,
								answered_at: true,
								snoozed_until: true,
							},
						},
					},
				}),
				prisma.user.findMany({
					where: { is_active: true },
					select: { id: true, team: true },
				}),
			]);

			const now = new Date();
			const formatted = questions.map((q) => {
				const audienceUsers =
					q.audience_type === "USER"
						? activeUsers.filter(
								(u) => String(u.id) === String(q.audience_value),
							)
						: q.audience_type === "TEAM"
							? activeUsers.filter(
									(u) => String(u.team) === String(q.audience_value),
								)
							: activeUsers;

				const audienceIds = new Set(audienceUsers.map((u) => u.id));
				const relevantResponses = q.responses.filter((r) =>
					audienceIds.has(r.user_id),
				);

				const answeredCount = relevantResponses.filter(
					(r) => r.status === "ANSWERED" || Boolean(r.answered_at),
				).length;

				const snoozedCount = relevantResponses.filter(
					(r) =>
						r.status !== "ANSWERED" &&
						!r.answered_at &&
						r.snoozed_until &&
						new Date(r.snoozed_until) > now,
				).length;

				const audienceTotal = audienceUsers.length;
				const pendingCount = Math.max(
					0,
					audienceTotal - answeredCount - snoozedCount,
				);

				return {
					id: q.id,
					title: q.title,
					body: q.body,
					answer_type: q.answer_type,
					options: parseFollowupOptions(q.options_json),
					audience_type: q.audience_type,
					audience_value: q.audience_value,
					batch_key: q.batch_key,
					batch_order: q.batch_order,
					is_required: q.is_required,
					is_active: q.is_active,
					snooze_minutes: q.snooze_minutes,
					expires_at: q.expires_at,
					created_at: q.created_at,
					stats: {
						answeredCount,
						snoozedCount,
						pendingCount,
						audienceTotal,
					},
				};
			});

			return res.json({ questions: formatted });
		} catch (error) {
			logger.error("[FOLLOWUP ADMIN] Błąd listy pytań:", error);
			return res.status(500).json({ error: "Błąd pobierania pytań" });
		}
	},
);

// 2. Admin: utworzenie pytania
app.post(
	"/api/followup-questions/admin",
	authMiddleware,
	async (req: any, res) => {
		try {
			if (!isFollowupAdmin(req.user?.role)) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const userId = Number(req.user?.id);
			const {
				title,
				body,
				answer_type,
				options,
				audience_type,
				audience_value,
				batch_key,
				batch_order,
				is_required,
				is_active,
				snooze_minutes,
				expires_at,
			} = req.body;

			if (!title || !body) {
				return res.status(400).json({ error: "Tytuł i treść są wymagane" });
			}

			const created = await prisma.followUpQuestion.create({
				data: {
					created_by_id: userId,
					title: String(title).trim(),
					body: String(body).trim(),
					answer_type: answer_type || "TEXT",
					options_json:
						Array.isArray(options) && options.length > 0
							? JSON.stringify(options.map(String))
							: null,
					audience_type: audience_type || "ALL",
					audience_value: audience_value ? String(audience_value) : null,
					batch_key: batch_key ? String(batch_key).trim() : null,
					batch_order: Number(batch_order ?? 0),
					is_required: is_required ?? true,
					is_active: is_active ?? true,
					snooze_minutes: Number(snooze_minutes ?? 20),
					expires_at: expires_at ? new Date(expires_at) : null,
				},
			});

			return res.status(201).json({ question: created });
		} catch (error) {
			logger.error("[FOLLOWUP ADMIN] Błąd tworzenia pytania:", error);
			return res.status(500).json({ error: "Błąd tworzenia pytania" });
		}
	},
);

// 3. Admin: edycja pytania
app.patch(
	"/api/followup-questions/admin/:id",
	authMiddleware,
	async (req: any, res) => {
		try {
			if (!isFollowupAdmin(req.user?.role)) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const id = Number(req.params.id);
			if (!id || Number.isNaN(id)) {
				return res.status(400).json({ error: "Nieprawidłowe ID" });
			}

			const {
				title,
				body,
				answer_type,
				options,
				audience_type,
				audience_value,
				batch_key,
				batch_order,
				is_required,
				is_active,
				snooze_minutes,
				expires_at,
			} = req.body;

			const data: any = {};
			if (title !== undefined) data.title = String(title).trim();
			if (body !== undefined) data.body = String(body).trim();
			if (answer_type !== undefined) data.answer_type = answer_type;
			if (options !== undefined) {
				data.options_json =
					Array.isArray(options) && options.length > 0
						? JSON.stringify(options.map(String))
						: null;
			}
			if (audience_type !== undefined) data.audience_type = audience_type;
			if (audience_value !== undefined) {
				data.audience_value = audience_value ? String(audience_value) : null;
			}
			if (batch_key !== undefined) {
				data.batch_key = batch_key ? String(batch_key).trim() : null;
			}
			if (batch_order !== undefined)
				data.batch_order = Number(batch_order) || 0;
			if (is_required !== undefined) data.is_required = Boolean(is_required);
			if (is_active !== undefined) data.is_active = Boolean(is_active);
			if (snooze_minutes !== undefined) {
				data.snooze_minutes = Number(snooze_minutes) || 20;
			}
			if (expires_at !== undefined) {
				data.expires_at = expires_at ? new Date(expires_at) : null;
			}

			const updated = await prisma.followUpQuestion.update({
				where: { id },
				data,
			});

			return res.json({ question: updated });
		} catch (error) {
			logger.error("[FOLLOWUP ADMIN] Błąd edycji pytania:", error);
			return res.status(500).json({ error: "Błąd aktualizacji pytania" });
		}
	},
);

// 4. Admin: usunięcie pytania
app.delete(
	"/api/followup-questions/admin/:id",
	authMiddleware,
	async (req: any, res) => {
		try {
			if (!isFollowupAdmin(req.user?.role)) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const id = Number(req.params.id);
			if (!id || Number.isNaN(id)) {
				return res.status(400).json({ error: "Nieprawidłowe ID" });
			}

			await prisma.followUpQuestionResponse.deleteMany({
				where: { question_id: id },
			});
			await prisma.followUpQuestion.delete({ where: { id } });

			return res.json({ success: true });
		} catch (error) {
			logger.error("[FOLLOWUP ADMIN] Błąd usuwania pytania:", error);
			return res.status(500).json({ error: "Błąd usuwania pytania" });
		}
	},
);

// 5. Admin: stronicowany podgląd odpowiedzi i statusów
app.get(
	"/api/followup-questions/admin/:id/responses",
	authMiddleware,
	async (req: any, res) => {
		try {
			if (!isFollowupAdmin(req.user?.role)) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const id = Number(req.params.id);
			const page = Math.max(1, Number(req.query.page || 1));
			const limit = Math.min(100, Math.max(1, Number(req.query.limit || 20)));
			const statusFilter = String(req.query.status || "ALL").toUpperCase();
			const search = String(req.query.search || "")
				.trim()
				.toLowerCase();

			const question = await prisma.followUpQuestion.findUnique({
				where: { id },
			});
			if (!question) {
				return res.status(404).json({ error: "Nie znaleziono pytania" });
			}

			const [users, responses] = await Promise.all([
				prisma.user.findMany({
					where: { is_active: true },
					select: {
						id: true,
						first_name: true,
						last_name: true,
						email: true,
						team: true,
					},
				}),
				prisma.followUpQuestionResponse.findMany({
					where: { question_id: id },
				}),
			]);

			const audienceUsers =
				question.audience_type === "USER"
					? users.filter(
							(u) => String(u.id) === String(question.audience_value),
						)
					: question.audience_type === "TEAM"
						? users.filter(
								(u) => String(u.team) === String(question.audience_value),
							)
						: users;

			const responseMap = new Map(responses.map((r) => [r.user_id, r]));
			const now = new Date();

			const merged = audienceUsers.map((u) => {
				const r = responseMap.get(u.id);
				const isAnswered = Boolean(
					r && (r.status === "ANSWERED" || r.answered_at),
				);
				const isSnoozed = Boolean(
					!isAnswered &&
					r &&
					r.snoozed_until &&
					new Date(r.snoozed_until) > now,
				);
				const status: "ANSWERED" | "SNOOZED" | "PENDING" = isAnswered
					? "ANSWERED"
					: isSnoozed
						? "SNOOZED"
						: "PENDING";

				return {
					id: r?.id ?? u.id,
					userId: u.id,
					fullName:
						`${u.first_name || ""} ${u.last_name || ""}`.trim() || u.email,
					email: u.email,
					status,
					answerText: r?.answer_text ?? null,
					answeredAt: r?.answered_at ?? null,
					snoozedUntil: r?.snoozed_until ?? null,
					skipCount: r?.skip_count ?? 0,
				};
			});

			const summary = {
				audienceTotal: merged.length,
				answeredCount: merged.filter((x) => x.status === "ANSWERED").length,
				snoozedCount: merged.filter((x) => x.status === "SNOOZED").length,
				pendingCount: merged.filter((x) => x.status === "PENDING").length,
			};

			const filtered = merged.filter((row) => {
				if (statusFilter !== "ALL" && row.status !== statusFilter) return false;
				if (!search) return true;
				return `${row.fullName} ${row.email}`.toLowerCase().includes(search);
			});

			const total = filtered.length;
			const totalPages = Math.max(1, Math.ceil(total / limit));
			const start = (page - 1) * limit;
			const items = filtered.slice(start, start + limit);

			return res.json({
				summary,
				items,
				total,
				page,
				totalPages,
			});
		} catch (error) {
			logger.error("[FOLLOWUP ADMIN] Błąd pobierania odpowiedzi:", error);
			return res.status(500).json({ error: "Błąd pobierania odpowiedzi" });
		}
	},
);

// 6. Admin: cofnięcie snooze dla użytkownika
app.post(
	"/api/followup-questions/admin/:id/responses/:userId/reset-snooze",
	authMiddleware,
	async (req: any, res) => {
		try {
			if (!isFollowupAdmin(req.user?.role)) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const questionId = Number(req.params.id);
			const userId = Number(req.params.userId);

			await prisma.followUpQuestionResponse.updateMany({
				where: {
					question_id: questionId,
					user_id: userId,
					answered_at: null,
				},
				data: {
					status: "SNOOZED",
					snoozed_until: null,
				},
			});

			return res.json({ success: true });
		} catch (error) {
			logger.error("[FOLLOWUP ADMIN] Błąd resetowania snooze:", error);
			return res.status(500).json({ error: "Błąd resetowania odłożenia" });
		}
	},
);

// 1. Pobierz aktywne sekcje, pytania, opcje oraz zapisane odpowiedzi zalogowanego użytkownika
app.get("/api/onboarding/form", authMiddleware, async (req: any, res) => {
	try {
		const userId = Number(req.user?.id);
		if (!userId || Number.isNaN(userId)) {
			return res.status(401).json({ error: "Brak autoryzacji" });
		}

		const sections = await prisma.onboardingSection.findMany({
			where: { isActive: true },
			orderBy: { orderIndex: "asc" },
			include: {
				questions: {
					where: { isActive: true },
					orderBy: { orderIndex: "asc" },
					include: {
						options: {
							where: { isActive: true },
							orderBy: { orderIndex: "asc" },
						},
					},
				},
			},
		});

		const rawAnswers = await prisma.onboardingAnswer.findMany({
			where: { userId },
		});

		const answers = rawAnswers.map((a) => ({
			questionId: a.questionId,
			textValue: a.textValue,
			numValue: a.numValue,
			boolValue: a.boolValue,
			jsonValues: parseOnboardingArray(a.jsonValues),
		}));

		return res.json({ sections, answers });
	} catch (error) {
		logger.error("Błąd pobierania formularza onboardingu:", error);
		return res.status(500).json({ error: "Błąd pobierania formularza" });
	}
});

// 3. Panel graficzny / admin: pełna konfiguracja sekcji, pytań i opcji
app.get(
	"/api/onboarding/admin/config",
	authMiddleware,
	async (req: any, res) => {
		if (!isOnboardingAdmin(req.user?.role)) {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const sections = await prisma.onboardingSection.findMany({
			orderBy: { orderIndex: "asc" },
			include: {
				questions: {
					orderBy: { orderIndex: "asc" },
					include: {
						options: { orderBy: { orderIndex: "asc" } },
					},
				},
			},
		});

		return res.json({ sections });
	},
);

// 4. Panel graficzny / admin: dodawanie sekcji
app.post(
	"/api/onboarding/admin/sections",
	authMiddleware,
	async (req: any, res) => {
		if (!isOnboardingAdmin(req.user?.role)) {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const { key, title, description, icon, orderIndex, isActive } = req.body;
		if (!key || !title) {
			return res
				.status(400)
				.json({ error: "Klucz i nazwa sekcji są wymagane" });
		}

		const section = await prisma.onboardingSection.create({
			data: {
				key: String(key).trim(),
				title: String(title).trim(),
				description: description ? String(description) : null,
				icon: icon ? String(icon) : null,
				orderIndex: Number(orderIndex ?? 0),
				isActive: isActive ?? true,
			},
		});

		return res.status(201).json(section);
	},
);

// 5. Panel graficzny / admin: edycja / usuwanie sekcji
app.patch(
	"/api/onboarding/admin/sections/:id",
	authMiddleware,
	async (req: any, res) => {
		if (!isOnboardingAdmin(req.user?.role)) {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const id = Number(req.params.id);
		const updated = await prisma.onboardingSection.update({
			where: { id },
			data: req.body,
		});

		return res.json(updated);
	},
);

app.delete(
	"/api/onboarding/admin/sections/:id",
	authMiddleware,
	async (req: any, res) => {
		if (!isOnboardingAdmin(req.user?.role)) {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const id = Number(req.params.id);
		await prisma.onboardingSection.delete({ where: { id } });
		return res.json({ success: true });
	},
);
async function canAccessFollowupTeam(
	req: any,
	teamId: number,
): Promise<boolean> {
	if (isFollowupAdmin(req.user?.role)) return true;
	const userId = Number(req.user?.id);
	if (!userId || Number.isNaN(userId) || !teamId || Number.isNaN(teamId)) {
		return false;
	}
	const membership = await prisma.teamMember.findFirst({
		where: { team_id: teamId, user_id: userId },
		select: { is_leader: true },
	});
	const isCoordinatorRole =
		String(req.user?.role || "").toLowerCase() === "coordinator";
	return Boolean(membership?.is_leader || isCoordinatorRole);
}

async function getTeamMemberIds(
	teamId: number,
): Promise<{ teamName: string | null; memberIds: Set<number> }> {
	const [team, members] = await Promise.all([
		prisma.team.findUnique({ where: { id: teamId }, select: { name: true } }),
		prisma.teamMember.findMany({
			where: { team_id: teamId },
			select: { user_id: true },
		}),
	]);
	return {
		teamName: team?.name ?? null,
		memberIds: new Set(members.map((m) => Number(m.user_id))),
	};
}

// 1. Koordynator / Admin: lista pytań dla zespołu
app.get(
	"/api/followup-questions/coordinator",
	authMiddleware,
	async (req: any, res) => {
		try {
			const teamId = Number(req.query.teamId);
			if (!teamId || Number.isNaN(teamId)) {
				return res.status(400).json({ error: "Brak lub nieprawidłowe teamId" });
			}
			if (!(await canAccessFollowupTeam(req, teamId))) {
				return res
					.status(403)
					.json({ error: "Brak uprawnień do tego zespołu" });
			}

			const { teamName, memberIds } = await getTeamMemberIds(teamId);
			const [questions, users] = await Promise.all([
				prisma.followUpQuestion.findMany({
					orderBy: [{ created_at: "desc" }, { id: "desc" }],
					include: {
						responses: {
							select: {
								user_id: true,
								status: true,
								answered_at: true,
								snoozed_until: true,
							},
						},
					},
				}),
				prisma.user.findMany({
					where: { is_active: true, id: { in: Array.from(memberIds) } },
					select: { id: true, team: true },
				}),
			]);

			const now = new Date();
			const teamQuestions = questions.filter((q) => {
				if (q.audience_type === "TEAM") {
					return Boolean(teamName && String(q.audience_value) === teamName);
				}
				if (q.audience_type === "USER") {
					return memberIds.has(Number(q.audience_value));
				}
				return false;
			});

			const formatted = teamQuestions.map((q) => {
				const audienceUsers =
					q.audience_type === "USER"
						? users.filter((u) => String(u.id) === String(q.audience_value))
						: users;
				const audienceIds = new Set(audienceUsers.map((u) => u.id));
				const relevant = q.responses.filter((r) => audienceIds.has(r.user_id));

				const answeredCount = relevant.filter(
					(r) => r.status === "ANSWERED" || Boolean(r.answered_at),
				).length;
				const snoozedCount = relevant.filter(
					(r) =>
						r.status !== "ANSWERED" &&
						!r.answered_at &&
						r.snoozed_until &&
						new Date(r.snoozed_until) > now,
				).length;
				const audienceTotal = audienceUsers.length;

				return {
					id: q.id,
					team_id: teamId,
					title: q.title,
					body: q.body,
					answer_type: q.answer_type,
					options: parseFollowupOptions(q.options_json),
					audience_type: q.audience_type === "USER" ? "USER" : "ALL",
					audience_value:
						q.audience_type === "USER" ? q.audience_value : String(teamId),
					batch_key: q.batch_key,
					batch_order: q.batch_order,
					is_required: q.is_required,
					is_active: q.is_active,
					snooze_minutes: q.snooze_minutes,
					expires_at: q.expires_at,
					stats: {
						answeredCount,
						snoozedCount,
						pendingCount: Math.max(
							0,
							audienceTotal - answeredCount - snoozedCount,
						),
						audienceTotal,
					},
				};
			});

			return res.json({ questions: formatted });
		} catch (error) {
			logger.error("[FOLLOWUP COORD] Błąd listy pytań:", error);
			return res.status(500).json({ error: "Błąd pobierania pytań zespołu" });
		}
	},
);

// 2. Koordynator / Admin: utworzenie pytania (ALL w zespole lub USER z zespołu)
app.post(
	"/api/followup-questions/coordinator",
	authMiddleware,
	async (req: any, res) => {
		try {
			const teamId = Number(req.body?.teamId ?? req.body?.team_id);
			if (!teamId || Number.isNaN(teamId)) {
				return res.status(400).json({ error: "Brak lub nieprawidłowe teamId" });
			}
			if (!(await canAccessFollowupTeam(req, teamId))) {
				return res
					.status(403)
					.json({ error: "Brak uprawnień do tego zespołu" });
			}

			const {
				title,
				body,
				answer_type,
				options,
				audience_type,
				audience_value,
				batch_key,
				batch_order,
				is_required,
				is_active,
				snooze_minutes,
				expires_at,
			} = req.body;
			if (!title || !body) {
				return res.status(400).json({ error: "Tytuł i treść są wymagane" });
			}

			const { teamName, memberIds } = await getTeamMemberIds(teamId);
			let dbAudienceType: "TEAM" | "USER" = "TEAM";
			let dbAudienceValue: string | null = teamName;

			if (audience_type === "USER") {
				const targetUserId = Number(audience_value);
				if (!targetUserId || !memberIds.has(targetUserId)) {
					return res
						.status(400)
						.json({ error: "Wybrany użytkownik nie należy do zespołu" });
				}
				dbAudienceType = "USER";
				dbAudienceValue = String(targetUserId);
			} else if (!teamName) {
				return res.status(400).json({ error: "Nie znaleziono nazwy zespołu" });
			}

			const created = await prisma.followUpQuestion.create({
				data: {
					created_by_id: Number(req.user.id),
					title: String(title).trim(),
					body: String(body).trim(),
					answer_type: answer_type || "TEXT",
					options_json:
						Array.isArray(options) && options.length > 0
							? JSON.stringify(options.map(String))
							: null,
					audience_type: dbAudienceType,
					audience_value: dbAudienceValue,
					batch_key: batch_key ? String(batch_key).trim() : null,
					batch_order: Number(batch_order ?? 0),
					is_required: is_required ?? true,
					is_active: is_active ?? true,
					snooze_minutes: Number(snooze_minutes ?? 20),
					expires_at: expires_at ? new Date(expires_at) : null,
				},
			});

			return res.status(201).json({ question: created });
		} catch (error) {
			logger.error("[FOLLOWUP COORD] Błąd tworzenia pytania:", error);
			return res.status(500).json({ error: "Błąd tworzenia pytania" });
		}
	},
);

// 3. Koordynator / Admin: edycja pytania
app.patch(
	"/api/followup-questions/coordinator/:id",
	authMiddleware,
	async (req: any, res) => {
		try {
			const id = Number(req.params.id);
			const teamId = Number(
				req.body?.teamId ?? req.body?.team_id ?? req.query.teamId,
			);
			if (!id || Number.isNaN(id) || !teamId || Number.isNaN(teamId)) {
				return res.status(400).json({ error: "Nieprawidłowe ID lub teamId" });
			}
			if (!(await canAccessFollowupTeam(req, teamId))) {
				return res
					.status(403)
					.json({ error: "Brak uprawnień do tego zespołu" });
			}

			const { teamName, memberIds } = await getTeamMemberIds(teamId);
			const data: any = {};
			if (req.body.title !== undefined)
				data.title = String(req.body.title).trim();
			if (req.body.body !== undefined) data.body = String(req.body.body).trim();
			if (req.body.answer_type !== undefined)
				data.answer_type = req.body.answer_type;
			if (req.body.options !== undefined) {
				data.options_json =
					Array.isArray(req.body.options) && req.body.options.length > 0
						? JSON.stringify(req.body.options.map(String))
						: null;
			}
			if (req.body.audience_type !== undefined) {
				if (req.body.audience_type === "USER") {
					const targetUserId = Number(req.body.audience_value);
					if (!targetUserId || !memberIds.has(targetUserId)) {
						return res
							.status(400)
							.json({ error: "Wybrany użytkownik nie należy do zespołu" });
					}
					data.audience_type = "USER";
					data.audience_value = String(targetUserId);
				} else if (teamName) {
					data.audience_type = "TEAM";
					data.audience_value = teamName;
				}
			}
			if (req.body.batch_key !== undefined)
				data.batch_key = req.body.batch_key
					? String(req.body.batch_key).trim()
					: null;
			if (req.body.batch_order !== undefined)
				data.batch_order = Number(req.body.batch_order) || 0;
			if (req.body.is_required !== undefined)
				data.is_required = Boolean(req.body.is_required);
			if (req.body.is_active !== undefined)
				data.is_active = Boolean(req.body.is_active);
			if (req.body.snooze_minutes !== undefined)
				data.snooze_minutes = Number(req.body.snooze_minutes) || 20;
			if (req.body.expires_at !== undefined)
				data.expires_at = req.body.expires_at
					? new Date(req.body.expires_at)
					: null;

			const updated = await prisma.followUpQuestion.update({
				where: { id },
				data,
			});
			return res.json({ question: updated });
		} catch (error) {
			logger.error("[FOLLOWUP COORD] Błąd edycji pytania:", error);
			return res.status(500).json({ error: "Błąd aktualizacji pytania" });
		}
	},
);

// 4. Koordynator / Admin: usunięcie pytania
app.delete(
	"/api/followup-questions/coordinator/:id",
	authMiddleware,
	async (req: any, res) => {
		try {
			const id = Number(req.params.id);
			const teamId = Number(req.query.teamId);
			if (!id || Number.isNaN(id) || !teamId || Number.isNaN(teamId)) {
				return res.status(400).json({ error: "Nieprawidłowe ID lub teamId" });
			}
			if (!(await canAccessFollowupTeam(req, teamId))) {
				return res
					.status(403)
					.json({ error: "Brak uprawnień do tego zespołu" });
			}

			await prisma.followUpQuestionResponse.deleteMany({
				where: { question_id: id },
			});
			await prisma.followUpQuestion.delete({ where: { id } });
			return res.json({ success: true });
		} catch (error) {
			logger.error("[FOLLOWUP COORD] Błąd usuwania pytania:", error);
			return res.status(500).json({ error: "Błąd usuwania pytania" });
		}
	},
);

// 5. Koordynator / Admin: odpowiedzi i statusy w zespole
app.get(
	"/api/followup-questions/coordinator/:id/responses",
	authMiddleware,
	async (req: any, res) => {
		try {
			const id = Number(req.params.id);
			const teamId = Number(req.query.teamId);
			if (!id || Number.isNaN(id) || !teamId || Number.isNaN(teamId)) {
				return res.status(400).json({ error: "Nieprawidłowe ID lub teamId" });
			}
			if (!(await canAccessFollowupTeam(req, teamId))) {
				return res
					.status(403)
					.json({ error: "Brak uprawnień do tego zespołu" });
			}

			const page = Math.max(1, Number(req.query.page || 1));
			const limit = Math.min(100, Math.max(1, Number(req.query.limit || 20)));
			const statusFilter = String(req.query.status || "ALL").toUpperCase();
			const search = String(req.query.search || "")
				.trim()
				.toLowerCase();

			const question = await prisma.followUpQuestion.findUnique({
				where: { id },
			});
			if (!question)
				return res.status(404).json({ error: "Nie znaleziono pytania" });

			const { memberIds } = await getTeamMemberIds(teamId);
			const [users, responses] = await Promise.all([
				prisma.user.findMany({
					where: { is_active: true, id: { in: Array.from(memberIds) } },
					select: { id: true, first_name: true, last_name: true, email: true },
				}),
				prisma.followUpQuestionResponse.findMany({
					where: { question_id: id },
				}),
			]);

			const audienceUsers =
				question.audience_type === "USER"
					? users.filter(
							(u) => String(u.id) === String(question.audience_value),
						)
					: users;
			const responseMap = new Map(responses.map((r) => [r.user_id, r]));
			const now = new Date();

			const merged = audienceUsers.map((u) => {
				const r = responseMap.get(u.id);
				const isAnswered = Boolean(
					r && (r.status === "ANSWERED" || r.answered_at),
				);
				const isSnoozed = Boolean(
					!isAnswered &&
					r &&
					r.snoozed_until &&
					new Date(r.snoozed_until) > now,
				);
				const status: "ANSWERED" | "SNOOZED" | "PENDING" = isAnswered
					? "ANSWERED"
					: isSnoozed
						? "SNOOZED"
						: "PENDING";
				return {
					id: r?.id ?? u.id,
					userId: u.id,
					fullName:
						`${u.first_name || ""} ${u.last_name || ""}`.trim() || u.email,
					email: u.email,
					status,
					answerText: r?.answer_text ?? null,
					skipCount: r?.skip_count ?? 0,
				};
			});

			const summary = {
				audienceTotal: merged.length,
				answeredCount: merged.filter((x) => x.status === "ANSWERED").length,
				snoozedCount: merged.filter((x) => x.status === "SNOOZED").length,
				pendingCount: merged.filter((x) => x.status === "PENDING").length,
			};

			const filtered = merged.filter((row) => {
				if (statusFilter !== "ALL" && row.status !== statusFilter) return false;
				if (!search) return true;
				return `${row.fullName} ${row.email}`.toLowerCase().includes(search);
			});

			const total = filtered.length;
			const totalPages = Math.max(1, Math.ceil(total / limit));
			const start = (page - 1) * limit;

			return res.json({
				summary,
				items: filtered.slice(start, start + limit),
				total,
				page,
				totalPages,
			});
		} catch (error) {
			logger.error("[FOLLOWUP COORD] Błąd odpowiedzi:", error);
			return res.status(500).json({ error: "Błąd pobierania odpowiedzi" });
		}
	},
);

// 6. Koordynator / Admin: reset snooze dla członka zespołu
app.post(
	"/api/followup-questions/coordinator/:id/responses/:userId/reset-snooze",
	authMiddleware,
	async (req: any, res) => {
		try {
			const questionId = Number(req.params.id);
			const userId = Number(req.params.userId);
			const teamId = Number(req.body?.teamId ?? req.query.teamId);
			if (
				!teamId ||
				Number.isNaN(teamId) ||
				!(await canAccessFollowupTeam(req, teamId))
			) {
				return res
					.status(403)
					.json({ error: "Brak uprawnień do tego zespołu" });
			}

			await prisma.followUpQuestionResponse.updateMany({
				where: { question_id: questionId, user_id: userId, answered_at: null },
				data: { status: "SNOOZED", snoozed_until: null },
			});
			return res.json({ success: true });
		} catch (error) {
			logger.error("[FOLLOWUP COORD] Błąd resetowania snooze:", error);
			return res.status(500).json({ error: "Błąd resetowania odłożenia" });
		}
	},
);
// 6. Panel graficzny / admin: dodawanie pytania z opcjami
app.post(
	"/api/onboarding/admin/questions",
	authMiddleware,
	async (req: any, res) => {
		if (!isOnboardingAdmin(req.user?.role)) {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const {
			sectionId,
			key,
			label,
			placeholder,
			helpText,
			type,
			isRequired,
			maxSelect,
			orderIndex,
			isActive,
			options,
		} = req.body;

		if (!sectionId || !key || !label || !type) {
			return res
				.status(400)
				.json({ error: "Sekcja, klucz, etykieta i typ pytania są wymagane" });
		}

		const question = await prisma.onboardingQuestion.create({
			data: {
				sectionId: Number(sectionId),
				key: String(key).trim(),
				label: String(label).trim(),
				placeholder: placeholder ? String(placeholder) : null,
				helpText: helpText ? String(helpText) : null,
				type,
				isRequired: Boolean(isRequired),
				maxSelect: maxSelect ? Number(maxSelect) : null,
				orderIndex: Number(orderIndex ?? 0),
				isActive: isActive ?? true,
				options: Array.isArray(options)
					? {
							create: options.map((opt: any, idx: number) => ({
								value: String(opt.value),
								label: String(opt.label),
								icon: opt.icon ? String(opt.icon) : null,
								orderIndex: Number(opt.orderIndex ?? idx),
								isActive: opt.isActive ?? true,
							})),
						}
					: undefined,
			},
			include: { options: true },
		});

		return res.status(201).json(question);
	},
);

// 7. Panel graficzny / admin: edycja / usuwanie pytania
app.patch(
	"/api/onboarding/admin/questions/:id",
	authMiddleware,
	async (req: any, res) => {
		if (!isOnboardingAdmin(req.user?.role)) {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const id = Number(req.params.id);
		const updated = await prisma.onboardingQuestion.update({
			where: { id },
			data: req.body,
		});

		return res.json(updated);
	},
);

app.delete(
	"/api/onboarding/admin/questions/:id",
	authMiddleware,
	async (req: any, res) => {
		if (!isOnboardingAdmin(req.user?.role)) {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const id = Number(req.params.id);
		await prisma.onboardingQuestion.delete({ where: { id } });
		return res.json({ success: true });
	},
);

function getEntityName(body: any): string | null {
	if (!body) return null;

	if (body.id && body.success) {
		return `Usunięto ${body.id}`;
	}
	if (body.id && body.message && body.message.includes("usunięty")) {
		return body.message;
	}

	if (body.name) return body.name;
	if (body.title) return body.title;
	if (body.first_name && body.last_name)
		return `${body.first_name} ${body.last_name}`;
	if (body.userName) return body.userName;
	if (body.email) return body.email;
	if (body.message) {
		const match = body.message.match(/Urlop (.*?) \(/);
		if (match) return match[1];
		return body.message;
	}

	return null;
}

function getEntityId(body: any): string | null {
	if (!body) return null;
	if (body.id) return body.id.toString();
	if (body.data?.id) return body.data.id.toString();
	if (body.leave?.id) return body.leave.id.toString();
	if (body.user?.id) return body.user.id.toString();
	if (body.team?.id) return body.team.id.toString();
	return null;
}

function getCategoryFromUrl(url: string): LogCategory {
	if (url.includes("/api/admin/teams")) return "TEAM";
	if (url.includes("/api/admin/roles")) return "PERMISSION";
	if (url.includes("/api/admin/team-members")) return "TEAM";
	if (url.includes("/api/leaves")) return "LEAVE";
	if (url.includes("/api/tutorials")) return "TUTORIAL";
	if (url.includes("/api/social")) return "SOCIAL_MEDIA";
	if (url.includes("/api/vacancies")) return "VACANCY";
	if (url.includes("/api/projects")) return "PROJECT";
	if (url.includes("/api/profile")) return "USER";
	if (url.includes("/api/auth/login")) return "AUTH";
	if (url.includes("/api/auth/register")) return "AUTH";
	if (url.includes("/api/ideas")) return "PROJECT";
	return "STRUCTURE";
}

async function logAction(
	req: any,
	actionType: LogActionType,
	category: LogCategory,
	entityId: string | null = null,
	entityName: string | null = null,
	changes: any = null,
	status: string = "success",
	errorMessage: string | null = null,
) {
	try {
		const userId = req.user?.id || 0;
		const userName =
			req.user?.email ||
			(req.user?.first_name && req.user?.last_name
				? `${req.user.first_name} ${req.user.last_name}`
				: "System");
		const userRole = req.user?.role || "unknown";

		const ipAddress =
			req.headers["x-forwarded-for"] || req.socket?.remoteAddress || null;
		const userAgent = req.headers["user-agent"] || null;

		let detailedEntityName = entityName || "unknown";

		if (category === "LEAVE" && changes) {
			if (changes.startDate && changes.endDate) {
				detailedEntityName = `Urlop: ${changes.startDate} - ${changes.endDate}`;
			}
			if (changes.status) {
				detailedEntityName += ` (${changes.status})`;
			}
		}

		if (category === "PROJECT" && changes?.title) {
			detailedEntityName = `Zadanie: ${changes.title}`;
		}

		const data = {
			user_id: userId,
			user_name: userName,
			user_role: userRole,
			action_type: actionType,
			category: category,
			endpoint: req.originalUrl || req.url || "/",
			method: req.method || "UNKNOWN",
			entity_id: entityId,
			entity_name: detailedEntityName,
			changes: changes ? JSON.stringify(changes) : null,
			ip_address: typeof ipAddress === "string" ? ipAddress : null,
			user_agent: userAgent,
			status: status,
			error_message: errorMessage,
		};

		await prisma.systemLog.create({ data });
	} catch (error) {
		logger.error("âťŚ Błąd zapisu loga:", error);
	}
}

const storage = multer.diskStorage({
	destination: (req, file, cb) => {
		cb(null, uploadDir);
	},
	filename: (req, file, cb) => {
		const ext = path.extname(file.originalname);
		const uniqueName = `${generateId()}${ext}`;
		cb(null, uniqueName);
	},
});

const fileFilter = (req: any, file: any, cb: any) => {
	const allowedTypes = [
		"application/pdf",
		"application/msword",
		"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
		"application/vnd.ms-excel",
		"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
		"application/vnd.ms-powerpoint",
		"application/vnd.openxmlformats-officedocument.presentationml.presentation",
		"image/jpeg",
		"image/png",
		"image/gif",
		"image/webp",
		"text/plain",
		"text/csv",
		"application/zip",
	];

	if (allowedTypes.includes(file.mimetype)) {
		cb(null, true);
	} else {
		cb(new Error(`Niedozwolony typ pliku: ${file.mimetype}`), false);
	}
};

const upload = multer({
	storage: storage,
	limits: {
		fileSize: 10 * 1024 * 1024,
		files: 5,
	},
	fileFilter: fileFilter,
});

app.use("/uploads", express.static(path.join(__dirname, "uploads")));
app.use(
	"/uploads/tasks",
	express.static(path.join(__dirname, "uploads/tasks")),
);

app.post("/api/auth/google-token", async (req: any, res: any) => {
	try {
		const { accessToken } = req.body;

		if (!accessToken) {
			return res.status(400).json({ error: "Brak tokena dostępu" });
		}

		const userInfoRes = await fetch(
			"https://www.googleapis.com/oauth2/v3/userinfo",
			{
				headers: {
					Authorization: `Bearer ${accessToken}`,
				},
			},
		);

		if (!userInfoRes.ok) {
			return res.status(400).json({ error: "Nieprawidłowy token Google" });
		}

		const userInfo = await userInfoRes.json();

		if (!userInfo.email) {
			return res.status(400).json({ error: "Brak email w profilu Google" });
		}

		const user = await prisma.user.findUnique({
			where: { email: userInfo.email },
		});

		if (!user || !user.is_active) {
			try {
				await prisma.systemLog.create({
					data: {
						user_id: user?.id || 0,
						user_name: userInfo.email || "Nieznany",
						user_role: "unknown",
						action_type: "LOGIN",
						category: "AUTH",
						endpoint: "/api/auth/google-token",
						method: "POST",
						entity_name: user
							? `Nieudane logowanie (konto nieaktywne): ${userInfo.email}`
							: `Nieudane logowanie przez Google: ${userInfo.email}`,
						changes: JSON.stringify({
							email: userInfo.email,
							success: false,
							reason: user ? "inactive" : "not_found",
						}),
						ip_address:
							req.headers["x-forwarded-for"]?.split(",")[0]?.trim() ||
							req.socket?.remoteAddress ||
							null,
						user_agent: req.headers["user-agent"] || null,
						status: "error",
						error_message: user
							? "Konto zostało dezaktywowane"
							: "Użytkownik nie istnieje w systemie",
					},
				});
			} catch (logError) {
				console.error(" [GOOGLE-TOKEN] Błąd zapisu logu:", logError);
			}

			return res.status(403).json({
				error: user
					? "Twoje konto zostało dezaktywowane. Skontaktuj się z zarządem."
					: "Użytkownik nie istnieje w systemie",
			});
		}
		try {
			await prisma.user.update({
				where: { id: user.id },
				data: {
					google_calendar_token: JSON.stringify({
						access_token: accessToken,
						token_type: "Bearer",
						// access_token z implicit flow żyje ~1h
						expiry_date: Date.now() + 3600 * 1000,
					}),
				},
			});
			console.log(` [GOOGLE-TOKEN] Token Google zapisany dla user ${user.id}`);
		} catch (saveError) {
			console.error(" [GOOGLE-TOKEN] Błąd zapisu tokenu Google:", saveError);
		}

		const token = jwt.sign(
			{
				id: user.id,
				email: user.email,
				role: mapRoleId(user.role_id),
				first_name: user.first_name,
				last_name: user.last_name,
			},
			JWT_SECRET,
			{ expiresIn: "30m" },
		);

		const refreshToken = jwt.sign({ id: user.id }, JWT_SECRET, {
			expiresIn: "7d",
		});

		try {
			await prisma.systemLog.create({
				data: {
					user_id: user.id,
					user_name: user.email || "Nieznany",
					user_role: mapRoleId(user.role_id),
					action_type: "LOGIN",
					category: "AUTH",
					endpoint: "/api/auth/google-token",
					method: "POST",
					entity_name: `Logowanie przez Google: ${user.email}`,
					changes: JSON.stringify({
						email: user.email,
						success: true,
						role: mapRoleId(user.role_id),
					}),
					ip_address:
						req.headers["x-forwarded-for"]?.split(",")[0]?.trim() ||
						req.socket?.remoteAddress ||
						null,
					user_agent: req.headers["user-agent"] || null,
					status: "success",
				},
			});
		} catch (logError) {
			console.error(" [GOOGLE-TOKEN] Błąd zapisu logu:", logError);
		}

		res.cookie("accessToken", token, {
			httpOnly: true,
			secure: process.env.NODE_ENV === "production",
			sameSite: "strict",
			maxAge: 15 * 60 * 1000,
		});

		res.cookie("refreshToken", refreshToken, {
			httpOnly: true,
			secure: process.env.NODE_ENV === "production",
			sameSite: "strict",
			maxAge: 7 * 24 * 60 * 60 * 1000,
		});
		res.json({
			success: true,
			accessToken: token,
			refreshToken: refreshToken,
			user: {
				id: user.id,
				email: user.email,
				first_name: user.first_name,
				last_name: user.last_name,
				role: mapRoleId(user.role_id),
				team: user.team,
				status: user.status,
			},
			onboardingCompleted: true,
		});
	} catch (error) {
		console.error(" [GOOGLE-TOKEN] Błąd logowania:", error);

		try {
			await prisma.systemLog.create({
				data: {
					user_id: 0,
					user_name: "Nieznany",
					user_role: "unknown",
					action_type: "LOGIN",
					category: "AUTH",
					endpoint: "/api/auth/google-token",
					method: "POST",
					entity_name: "Błąd logowania przez Google",
					changes: JSON.stringify({
						error: error instanceof Error ? error.message : "Unknown error",
					}),
					ip_address:
						req.headers["x-forwarded-for"]?.split(",")[0]?.trim() ||
						req.socket?.remoteAddress ||
						null,
					user_agent: req.headers["user-agent"] || null,
					status: "error",
					error_message:
						error instanceof Error ? error.message : "Błąd serwera",
				},
			});
		} catch (logError) {
			console.error(" [GOOGLE-TOKEN] Błąd zapisu logu błędu:", logError);
		}

		res.status(500).json({ error: "Błąd logowania" });
	}
});
app.use(async (req: any, res: any, next: any) => {
	const publicPaths = [
		"/api/auth/google",
		"/api/auth/login",
		"/api/auth/google-token",
		"/api/auth/register",
		"/api/auth/refresh-token",
		"/api/calendar/callback",
	];
	if (publicPaths.some((p) => req.path === p || req.path.startsWith(p))) {
		return next();
	}

	const originalJson = res.json;
	const originalStatus = res.status;
	const originalSend = res.send;

	let statusCode = 200;
	let responseBody: any = null;
	let hasLogged = false;
	let responseSent = false;

	res.status = function (code: number) {
		statusCode = code;
		return originalStatus.call(this, code);
	};

	res.json = function (body: any) {
		responseBody = body;
		responseSent = true;

		const method = req.method;
		const isWriteOperation = ["POST", "PUT", "DELETE", "PATCH"].includes(
			method,
		);

		if (isWriteOperation && !hasLogged) {
			hasLogged = true;

			let actionType: LogActionType = "CREATE";
			if (method === "PUT" || method === "PATCH") actionType = "UPDATE";
			if (method === "DELETE") actionType = "DELETE";

			const category = getCategoryFromUrl(req.originalUrl || req.url || "");
			const entityId = getEntityId(responseBody);
			const entityName = getEntityName(responseBody);

			let changes = null;
			if (method === "POST" || method === "PUT" || method === "PATCH") {
				changes = { ...req.body };
				delete changes.password;
				delete changes.password_hash;
				delete changes.token;
			}

			const logStatus = statusCode < 400 ? "success" : "error";
			const errorMessage = statusCode >= 400 ? `Status ${statusCode}` : null;

			logAction(
				req,
				actionType,
				category,
				entityId || null,
				entityName || "unknown",
				changes,
				logStatus,
				errorMessage,
			).catch((err) => logger.error("âťŚ [MIDDLEWARE] Błąd logowania:", err));
		}

		return originalJson.call(this, body);
	};

	res.send = function (body: any) {
		if (!responseSent) {
			responseBody = body;
			responseSent = true;
		}
		return originalSend.call(this, body);
	};

	next();
});

function mapRoleId(roleId: number | null): string {
	const roleMap: Record<number, string> = {
		1: "admin",
		2: "board",
		3: "coordinator",
		4: "member",
	};
	return roleMap[roleId || 4] || "member";
}

function formatTimeAgo(date: Date): string {
	const now = new Date();
	const diffMs = now.getTime() - date.getTime();
	const diffMin = Math.floor(diffMs / 60000);
	const diffHour = Math.floor(diffMin / 60);
	const diffDay = Math.floor(diffHour / 24);

	if (diffMin < 1) return "przed chwilą";
	if (diffMin < 60) return `${diffMin} min temu`;
	if (diffHour < 24) return `${diffHour} godz. temu`;
	if (diffDay === 1) return "1 dzień temu";
	if (diffDay < 7) return `${diffDay} dni temu`;
	return date.toLocaleDateString("pl-PL");
}

function getIconForTeam(name: string): string {
	const iconMap: Record<string, string> = {
		Zarząd: "UserCog",
		"Filar Projektowy": "Briefcase",
		"Filar Konferencyjny": "Megaphone",
		"Filar Rzeczniczy": "Megaphone",
		"Filar Symulacyjny": "GraduationCap",
		"Komisja Rewizyjna": "Building2",
		"Sąd Koleżeński": "Building2",
	};
	return iconMap[name] || "Users";
}

const projectController = new ProjectController();
const userController = new UserController();

app.post("/api/auth/login", async (req, res) => {
	try {
		const { email, password } = req.body;

		if (!email || !password) {
			return res.status(400).json({ error: "Email i hasło są wymagane" });
		}

		const user = await prisma.user.findUnique({
			where: { email: email },
		});

		if (!user) {
			return res.status(401).json({ error: "Nieprawidłowy email lub hasło" });
		}

		const isPasswordValid = await bcrypt.compare(password, user.password_hash);
		if (!isPasswordValid) {
			return res.status(401).json({ error: "Nieprawidłowy email lub hasło" });
		}

		if (!user.is_active) {
			try {
				await prisma.systemLog.create({
					data: {
						user_id: user.id,
						user_name: user.email || "Nieznany",
						user_role: mapRoleId(user.role_id),
						action_type: "LOGIN",
						category: "AUTH",
						endpoint: "/api/auth/login",
						method: "POST",
						entity_name: `Nieudane logowanie (konto nieaktywne): ${user.email}`,
						changes: JSON.stringify({
							email: user.email,
							success: false,
							reason: "inactive",
						}),
						status: "error",
						error_message: "Konto zostało dezaktywowane",
					},
				});
			} catch (logError) {
				logger.error("Błąd zapisu logu:", logError);
			}

			return res.status(403).json({
				error: "Twoje konto zostało dezaktywowane. Skontaktuj się z zarządem.",
			});
		}

		const token = jwt.sign(
			{
				id: user.id,
				email: user.email,
				role: mapRoleId(user.role_id),
				first_name: user.first_name,
				last_name: user.last_name,
			},
			JWT_SECRET,
			{ expiresIn: "30m" },
		);

		const refreshToken = jwt.sign({ id: user.id }, JWT_SECRET, {
			expiresIn: "7d",
		});

		res.cookie("accessToken", token, {
			httpOnly: true,
			secure: process.env.NODE_ENV === "production",
			sameSite: "strict",
			maxAge: 15 * 60 * 1000,
		});

		res.cookie("refreshToken", refreshToken, {
			httpOnly: true,
			secure: process.env.NODE_ENV === "production",
			sameSite: "strict",
			maxAge: 7 * 24 * 60 * 60 * 1000,
		});

		res.json({
			success: true,
			accessToken: token,
			refreshToken: refreshToken,
			user: {
				id: user.id,
				email: user.email,
				first_name: user.first_name,
				last_name: user.last_name,
				role: mapRoleId(user.role_id),
				team: user.team,
				status: user.status,
			},
			onboardingCompleted: true,
		});
	} catch (error) {
		logger.error(" Błąd logowania:", error);
		res.status(500).json({ error: "Wystąpił błąd podczas logowania" });
	}
});

app.post("/api/auth/register", async (req, res) => {
	try {
		const { email, password, first_name, last_name, username } = req.body;

		if (!email || !password || !first_name || !last_name) {
			return res.status(400).json({ error: "Wszystkie pola są wymagane" });
		}

		const existingUser = await prisma.user.findFirst({
			where: {
				OR: [{ email: email }, { username: username }],
			},
		});

		if (existingUser) {
			return res
				.status(400)
				.json({ error: "Użytkownik o podanym email lub nazwie już istnieje" });
		}

		const hashedPassword = await bcrypt.hash(password, 10);

		const user = await prisma.user.create({
			data: {
				username: username || email.split("@")[0],
				email: email,
				password_hash: hashedPassword,
				first_name: first_name,
				last_name: last_name,
				role_id: 4,
				status: "active",
				is_active: true,
			},
		});

		res.status(201).json({
			message: "Użytkownik utworzony pomyślnie",
			user: {
				id: user.id,
				email: user.email,
				first_name: user.first_name,
				last_name: user.last_name,
				role: mapRoleId(user.role_id),
			},
		});
	} catch (error) {
		res.status(500).json({ error: "Wystąpił błąd podczas rejestracji" });
	}
});

app.get(
	"/api/auth/onboarding-status",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userId = req.user?.id;
			if (!userId) {
				return res.status(401).json({ error: "Brak autoryzacji" });
			}

			if (req.user?.role === "admin") {
				return res.json({ completed: true });
			}

			const onboarding = await prisma.onboarding_data.findFirst({
				where: { user_id: userId },
				orderBy: { created_at: "desc" },
			});

			if (!onboarding) {
				return res.json({ completed: false });
			}

			const isCompleted = !!onboarding.completed;

			res.json({ completed: isCompleted });
		} catch (error) {
			res.json({ completed: false });
		}
	},
);

app.get("/api/ideas", authMiddleware, async (req: any, res) => {
	try {
		const userId = req.user?.id;

		const ideas = await prisma.idea.findMany({
			where: { is_active: true },
			include: {
				votes: true,
			},
			orderBy: { created_at: "desc" },
		});

		const mappedIdeas = ideas.map((idea: any) => {
			const upvotes = idea.votes.filter(
				(v: any) => v.vote_type === "up",
			).length;
			const downvotes = idea.votes.filter(
				(v: any) => v.vote_type === "down",
			).length;

			const userVote = userId
				? idea.votes.find((v: any) => v.user_id === userId)
				: null;

			return {
				id: idea.id.toString(),
				title: idea.title,
				description: idea.description,
				pillar: idea.pillar,
				author_id: idea.author_id,
				author_name: idea.author_name,
				status: idea.status,
				upvotes: upvotes,
				downvotes: downvotes,
				votes: upvotes - downvotes,
				created_at: idea.created_at,
				updated_at: idea.updated_at,
				user_vote: userVote ? userVote.vote_type : null,
			};
		});

		res.json(mappedIdeas);
	} catch (error) {
		res.status(500).json({ error: "Nie udało się pobrać pomysłów" });
	}
});

app.post("/api/ideas", authMiddleware, async (req: any, res) => {
	try {
		const { title, description, pillar, authorId, authorName } = req.body;
		const userId = req.user?.id;

		if (!title || !description || !pillar) {
			return res.status(400).json({ error: "Wszystkie pola są wymagane" });
		}

		const idea = await prisma.idea.create({
			data: {
				title,
				description,
				pillar,
				author_id: parseInt(authorId) || userId,
				author_name:
					authorName ||
					req.user?.first_name + " " + req.user?.last_name ||
					"Nieznany",
				status: "pending",
				is_active: true,
			},
		});

		try {
			await prisma.ideaVote.create({
				data: {
					idea_id: idea.id,
					user_id: parseInt(authorId) || userId,
					vote_type: "up",
				},
			});
		} catch (voteError) {}

		const voteCounts = await getVoteCounts(idea.id);

		res.status(201).json({
			id: idea.id.toString(),
			title: idea.title,
			description: idea.description,
			pillar: idea.pillar,
			author_id: idea.author_id,
			author_name: idea.author_name,
			status: idea.status,
			votes: voteCounts.total || 0,
			upvotes: voteCounts.upvotes || 0,
			downvotes: voteCounts.downvotes || 0,
			created_at: idea.created_at,
			updated_at: idea.updated_at,
			user_vote: "up",
		});
	} catch (error) {
		res.status(500).json({
			error: "Nie udało się dodać pomysłu",
			details: error instanceof Error ? error.message : "Nieznany błąd",
		});
	}
});

app.get("/uploads/tasks/:filename", authMiddleware, async (req: any, res) => {
	try {
		const filename = decodeURIComponent(req.params.filename);
		const filePath = path.join(__dirname, "uploads/tasks", filename);

		if (!fs.existsSync(filePath)) {
			const cleanFilename = filename
				.normalize("NFD")
				.replace(/[\u0300-\u036f]/g, "");
			const cleanPath = path.join(__dirname, "uploads/tasks", cleanFilename);

			if (fs.existsSync(cleanPath)) {
				return res.sendFile(cleanPath);
			}

			return res.status(404).json({ error: "Nie znaleziono pliku" });
		}

		const mimeType = getMimeType(filename);

		res.setHeader("Content-Type", mimeType);
		res.setHeader(
			"Content-Disposition",
			`attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
		);

		res.sendFile(filePath);
	} catch (error) {
		console.error("âťŚ [DOWNLOAD] Błąd:", error);
		res.status(500).json({ error: "Nie udało się pobrać pliku" });
	}
});

app.get(
	"/api/uploads/tasks/:filename",
	authMiddleware,
	async (req: any, res) => {
		try {
			const filename = decodeURIComponent(req.params.filename);
			const filePath = path.join(__dirname, "uploads/tasks", filename);

			if (!fs.existsSync(filePath)) {
				const cleanFilename = filename
					.normalize("NFD")
					.replace(/[\u0300-\u036f]/g, "");
				const cleanPath = path.join(__dirname, "uploads/tasks", cleanFilename);

				if (fs.existsSync(cleanPath)) {
					return res.sendFile(cleanPath);
				}

				return res.status(404).json({ error: "Nie znaleziono pliku" });
			}

			const mimeType = getMimeType(filename);
			res.setHeader("Content-Type", mimeType);
			res.setHeader(
				"Content-Disposition",
				`attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
			);

			res.sendFile(filePath);
		} catch (error) {
			console.error("âťŚ [DOWNLOAD] Błąd:", error);
			res.status(500).json({ error: "Nie udało się pobrać pliku" });
		}
	},
);
app.post("/api/ideas/:id/vote", authMiddleware, async (req: any, res) => {
	try {
		const { id } = req.params;
		const userId = req.user?.id;
		const { type } = req.body;

		if (!userId) {
			return res.status(401).json({ error: "Brak autoryzacji" });
		}

		const idea = await prisma.idea.findUnique({
			where: { id: parseInt(id) },
		});

		if (!idea) {
			return res.status(404).json({ error: "Nie znaleziono pomysłu" });
		}

		if (idea.author_id === userId) {
			return res.status(403).json({
				error: "Nie możesz głosować na swój własny pomysł",
				votes: await getVoteCounts(parseInt(id)),
			});
		}

		const existingVote = await prisma.ideaVote.findUnique({
			where: {
				idea_id_user_id: {
					idea_id: parseInt(id),
					user_id: userId,
				},
			},
		});

		if (existingVote && existingVote.vote_type === type) {
			return res.json({
				message: "Już zagłosowałeś w ten sposób",
				votes: await getVoteCounts(parseInt(id)),
			});
		}

		if (existingVote) {
			await prisma.ideaVote.delete({
				where: {
					idea_id_user_id: {
						idea_id: parseInt(id),
						user_id: userId,
					},
				},
			});
		}

		await prisma.ideaVote.create({
			data: {
				idea_id: parseInt(id),
				user_id: userId,
				vote_type: type,
			},
		});

		const voteCounts = await getVoteCounts(parseInt(id));

		res.json({
			id: idea.id.toString(),
			votes: voteCounts,
		});
	} catch (error) {
		res.status(500).json({
			error: "Nie udało się zagłosować",
			details: error instanceof Error ? error.message : "Nieznany błąd",
		});
	}
});

async function getVoteCounts(ideaId: number) {
	const votes = await prisma.ideaVote.findMany({
		where: { idea_id: ideaId },
	});

	const upvotes = votes.filter((v: any) => v.vote_type === "up").length;
	const downvotes = votes.filter((v: any) => v.vote_type === "down").length;

	return {
		upvotes: upvotes,
		downvotes: downvotes,
		total: upvotes - downvotes,
	};
}

app.put("/api/ideas/:id/status", authMiddleware, async (req: any, res) => {
	try {
		const { id } = req.params;
		const { status } = req.body;
		const userRole = req.user?.role;

		if (userRole !== "admin" && userRole !== "coordinator") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const idea = await prisma.idea.update({
			where: { id: parseInt(id) },
			data: { status },
		});

		res.json(idea);
	} catch (error) {
		res.status(500).json({ error: "Nie udało się zmienić statusu" });
	}
});

app.get("/api/ideas/:id", authMiddleware, async (req: any, res) => {
	try {
		const { id } = req.params;

		const idea = await prisma.idea.findUnique({
			where: { id: parseInt(id) },
			include: {
				votes: true,
			},
		});

		if (!idea) {
			return res.status(404).json({ error: "Nie znaleziono pomysłu" });
		}

		const upvotes = idea.votes.filter((v: any) => v.vote_type === "up").length;
		const downvotes = idea.votes.filter(
			(v: any) => v.vote_type === "down",
		).length;

		res.json({
			id: idea.id.toString(),
			title: idea.title,
			description: idea.description,
			pillar: idea.pillar,
			author_id: idea.author_id,
			author_name: idea.author_name,
			status: idea.status,
			upvotes: upvotes,
			downvotes: downvotes,
			votes: upvotes - downvotes,
			created_at: idea.created_at,
		});
	} catch (error) {
		res.status(500).json({ error: "Nie udało się pobrać pomysłu" });
	}
});
app.get("/api/members/badges-counts", authMiddleware, async (req: any, res) => {
	try {
		const grouped = await prisma.memberBadge.groupBy({
			by: ["user_id"],
			_count: { _all: true },
		});
		const counts: Record<string, number> = {};
		grouped.forEach((g: any) => {
			counts[g.user_id.toString()] = g._count._all;
		});
		res.json({ counts });
	} catch (error) {
		logger.error("[BADGES] Błąd zbiorczych liczników:", error);
		res.status(500).json({ error: "Nie udało się pobrać liczników" });
	}
});

app.get("/api/members", authMiddleware, async (req: any, res) => {
	try {
		const users = await prisma.user.findMany({
			where: { is_active: true },
			select: {
				id: true,
				first_name: true,
				last_name: true,
				email: true,
				phone: true,
				functional_role: true,
				team: true,
				province: true,
				status: true,
				join_date: true,
				created_at: true,
				pillars: true,
				team_members: {
					include: {
						team: true,
					},
				},
			},
		});

		const members = users.map((user: any) => {
			const isMentor = user.team_members?.some(
				(tm: any) => tm.team?.name === "Mentorzy",
			);
			const status = isMentor ? "mentor" : user.status;

			const teamNames =
				user.team_members?.map((tm: any) => tm.team?.name).filter(Boolean) ||
				[];

			if (user.team && user.team !== "Brak zespołu") {
				const existingTeams = teamNames || [];

				const teamList = user.team.split(", ");
				teamList.forEach((t: string) => {
					if (!existingTeams.includes(t) && t !== "Brak zespołu") {
						existingTeams.push(t);
					}
				});
			}

			const filteredTeams = teamNames
				.filter((t: string) => t !== "Mentorzy")
				.filter((t: string) => t !== "Brak zespołu");

			const teamString =
				filteredTeams.length > 0 ? filteredTeams.join(", ") : "Brak zespołu";

			return {
				id: user.id,
				first_name: user.first_name,
				last_name: user.last_name,
				email: user.email,
				phone: user.phone,
				functional_role: user.functional_role,
				team: teamString,
				province: user.province,
				status: status,
				join_date: user.join_date,
				created_at: user.created_at,
				pillars: user.pillars,
			};
		});

		res.json(members);
	} catch (error) {
		console.error(" Błąd:", error);
		res.status(500).json({
			error: "Błąd pobierania członków",
			details: error instanceof Error ? error.message : "Unknown error",
		});
	}
});
app.get("/api/mentors", authMiddleware, async (req: any, res) => {
	try {
		const mentorTeam = await prisma.team.findFirst({
			where: { name: "Mentorzy" },
			include: {
				members: {
					include: {
						user: {
							select: {
								id: true,
								email: true,
								first_name: true,
								last_name: true,
								status: true,
								functional_role: true,
								province: true,
							},
						},
					},
				},
			},
		});

		if (!mentorTeam) {
			return res.json([]);
		}

		const mentors = mentorTeam.members.map((m: any) => ({
			id: m.user.id,
			email: m.user.email,
			first_name: m.user.first_name,
			last_name: m.user.last_name,
			status: m.user.status,
			functional_role: m.user.functional_role,
			province: m.user.province,
			role_in_team: m.role_in_team,
			is_leader: m.is_leader,
		}));

		res.json(mentors);
	} catch (error) {
		console.error(" Błąd:", error);
		res.status(500).json({ error: "Błąd pobierania mentorów" });
	}
});
app.get("/api/projects", authMiddleware, projectController.getAllProjects);
app.get("/api/projects/:id", authMiddleware, projectController.getProjectById);
app.post("/api/projects", authMiddleware, projectController.createProject);
app.put("/api/projects/:id", authMiddleware, projectController.updateProject);
app.delete(
	"/api/projects/:id",
	authMiddleware,
	projectController.deleteProject,
);
const isExemptionManager = (req: any): boolean => {
	const role = String(req.user?.role || "").toLowerCase();
	if (["admin", "board", "zarząd", "prezes", "wiceprezes"].includes(role)) {
		return true;
	}
	return req.user?.role_id === 1 || req.user?.role_id === 2;
};

const exemptionIncludeUsers = {
	user: {
		select: {
			id: true,
			first_name: true,
			last_name: true,
			email: true,
			team: true,
		},
	},
	reviewer: {
		select: {
			id: true,
			first_name: true,
			last_name: true,
		},
	},
};

function mapExemptionRequest(row: any) {
	return {
		id: row.id,
		user: {
			id: row.user.id,
			first_name: row.user.first_name,
			last_name: row.user.last_name,
			email: row.user.email || "",
			team: row.user.team || null,
		},
		periodType: row.period_type as "single" | "range",
		startYear: row.start_year,
		startMonth: row.start_month,
		endYear: row.end_year,
		endMonth: row.end_month,
		reason: row.reason,
		status: row.status as "pending" | "approved" | "rejected" | "cancelled",
		reviewer: row.reviewer
			? {
					id: row.reviewer.id,
					first_name: row.reviewer.first_name,
					last_name: row.reviewer.last_name,
				}
			: null,
		reviewed_at: row.reviewed_at,
		review_comment: row.review_comment,
		created_at: row.created_at,
	};
}

// 1. Lista wniosków o zwolnienie ze składek
app.get(
	"/api/contribution-exemption-requests",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userId = Number(req.user?.id);
			if (!userId || Number.isNaN(userId)) {
				return res.status(401).json({ error: "Brak autoryzacji" });
			}

			const privileged = isExemptionManager(req);
			const rows = await prisma.contributionExemptionRequest.findMany({
				where: privileged ? undefined : { user_id: userId },
				include: exemptionIncludeUsers,
				orderBy: { created_at: "desc" },
			});

			return res.json(rows.map(mapExemptionRequest));
		} catch (error) {
			logger.error("[EXEMPTION] Błąd pobierania wniosków:", error);
			return res.status(500).json({ error: "Nie udało się pobrać wniosków" });
		}
	},
);

// 2. Złożenie nowego wniosku
app.post(
	"/api/contribution-exemption-requests",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userId = Number(req.user?.id);
			if (!userId || Number.isNaN(userId)) {
				return res.status(401).json({ error: "Brak autoryzacji" });
			}

			const {
				periodType = "single",
				startYear,
				startMonth,
				endYear,
				endMonth,
				reason,
			} = req.body || {};

			const sy = Number(startYear);
			const sm = Number(startMonth);
			const ey = periodType === "single" ? sy : Number(endYear);
			const em = periodType === "single" ? sm : Number(endMonth);

			if (
				![sy, sm, ey, em].every(Number.isInteger) ||
				sm < 1 ||
				sm > 12 ||
				em < 1 ||
				em > 12 ||
				ey * 12 + em < sy * 12 + sm
			) {
				return res
					.status(400)
					.json({ error: "Nieprawidłowy okres zwolnienia" });
			}

			const existingPending =
				await prisma.contributionExemptionRequest.findFirst({
					where: { user_id: userId, status: "pending" },
					select: { id: true },
				});

			if (existingPending) {
				return res.status(409).json({
					error: "Masz już oczekujący wniosek o zwolnienie ze składek",
				});
			}

			const created = await prisma.contributionExemptionRequest.create({
				data: {
					user_id: userId,
					period_type: periodType === "range" ? "range" : "single",
					start_year: sy,
					start_month: sm,
					end_year: ey,
					end_month: em,
					reason: reason ? String(reason).trim() : null,
				},
				include: exemptionIncludeUsers,
			});

			return res.status(201).json(mapExemptionRequest(created));
		} catch (error) {
			logger.error("[EXEMPTION] Błąd tworzenia wniosku:", error);
			return res.status(500).json({ error: "Nie udało się złożyć wniosku" });
		}
	},
);

// 3. Rozpatrzenie (approved / rejected) lub anulowanie (cancelled)
app.put(
	"/api/contribution-exemption-requests/:id",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userId = Number(req.user?.id);
			if (!userId || Number.isNaN(userId)) {
				return res.status(401).json({ error: "Brak autoryzacji" });
			}

			const id = Number(req.params.id);
			if (!id || Number.isNaN(id)) {
				return res.status(400).json({ error: "Nieprawidłowe ID wniosku" });
			}

			const { status, comment } = req.body || {};
			const existing = await prisma.contributionExemptionRequest.findUnique({
				where: { id },
			});

			if (!existing) {
				return res.status(404).json({ error: "Nie znaleziono wniosku" });
			}

			const privileged = isExemptionManager(req);

			if (status === "cancelled") {
				if (!privileged && existing.user_id !== userId) {
					return res.status(403).json({ error: "Brak uprawnień" });
				}
				if (existing.status !== "pending") {
					return res
						.status(400)
						.json({ error: "Można anulować tylko oczekujący wniosek" });
				}

				const updated = await prisma.contributionExemptionRequest.update({
					where: { id },
					data: { status: "cancelled" },
					include: exemptionIncludeUsers,
				});

				return res.json(mapExemptionRequest(updated));
			}

			if (status === "approved" || status === "rejected") {
				if (!privileged) {
					return res.status(403).json({ error: "Brak uprawnień zarządu" });
				}

				const updated = await prisma.contributionExemptionRequest.update({
					where: { id },
					data: {
						status,
						reviewed_by: userId,
						reviewed_at: new Date(),
						review_comment: comment ? String(comment).trim() : null,
					},
					include: exemptionIncludeUsers,
				});

				return res.json(mapExemptionRequest(updated));
			}

			return res.status(400).json({ error: "Nieprawidłowy status" });
		} catch (error) {
			logger.error("[EXEMPTION] Błąd aktualizacji wniosku:", error);
			return res
				.status(500)
				.json({ error: "Nie udało się zaktualizować wniosku" });
		}
	},
);

app.get("/api/users", authMiddleware, userController.getAllUsers);

app.get("/api/teams", authMiddleware, async (req: any, res) => {
	try {
		const teams = await prisma.team.findMany({
			where: {
				status: "active",
			},
			select: {
				id: true,
				name: true,
				members: {
					where: {
						is_leader: true,
					},
					select: {
						user_id: true,
						user: {
							select: {
								id: true,
								first_name: true,
								last_name: true,
							},
						},
					},
				},
			},
			orderBy: {
				name: "asc",
			},
		});

		const result = teams.map((team: any) => {
			const leaderMember = team.members?.[0];
			const leaderUser = leaderMember?.user;
			const coordinatorId = leaderUser?.id ?? leaderMember?.user_id ?? null;
			const coordinatorName = leaderUser
				? `${leaderUser.first_name || ""} ${leaderUser.last_name || ""}`.trim() ||
					null
				: null;

			return {
				id: team.id,
				name: team.name,
				coordinator_id: coordinatorId,
				coordinator_name: coordinatorName,
			};
		});

		res.json(result);
	} catch (error) {
		res.status(500).json({ error: "Nie udało się pobrać zespołów" });
	}
});

app.post("/api/teams", authMiddleware, async (req: any, res) => {
	try {
		const { name, role, description, icon, status, parent_id, email } =
			req.body;

		if (!name) {
			return res.status(400).json({ error: "Nazwa zespołu jest wymagana" });
		}

		const team = await prisma.team.create({
			data: {
				name: name,
				role: role || "Zespół",
				description: description || null,
				icon: icon || "Users",
				status: status || "active",
				parent_id: parent_id ? parseInt(parent_id) : null,
				email: email || null,
			},
		});

		res.status(201).json(team);
	} catch (error) {
		res.status(500).json({ error: "Nie udało się utworzyć zespołu" });
	}
});

app.get("/api/dashboard/birthdays", authMiddleware, async (req: any, res) => {
	try {
		const today = new Date();
		const day = today.getDate();
		const month = today.getMonth() + 1;

		const users = await prisma.user.findMany({
			where: {
				birthday: {
					not: null,
				},
				is_active: true,
			},
			select: {
				id: true,
				first_name: true,
				last_name: true,
				email: true,
				birthday: true,
			},
		});

		const todayBirthdays = users.filter((user) => {
			if (!user.birthday) return false;
			const birthDate = new Date(user.birthday);
			return birthDate.getDate() === day && birthDate.getMonth() + 1 === month;
		});

		res.json(todayBirthdays);
	} catch (error) {
		logger.error(" Błąd pobierania urodzin:", error);
		res.status(500).json({ error: "Nie udało się pobrać urodzin" });
	}
});
app.get("/api/dashboard/stats", authMiddleware, async (req: any, res) => {
	try {
		const userId = req.user?.id;
		const userEmail = req.user?.email;

		const totalMembers = await prisma.user.count({
			where: { is_active: true },
		});

		const totalProjects = await prisma.project.count({
			where: { is_active: 1 },
		});

		const sevenDaysAgo = new Date();
		sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

		const newGuides = await prisma.guide.count({
			where: {
				is_published: 1,
				created_at: { gte: sevenDaysAgo },
			},
		});

		const thirtyDaysAgo = new Date();
		thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

		const announcements = await prisma.notification.count({
			where: {
				created_at: { gte: thirtyDaysAgo },
			},
		});

		let attendance = "0%";
		if (userEmail) {
			try {
				const connection = await mysql.createConnection({
					host: process.env.FREKWENCJA_DB_HOST || "57.128.253.89",
					user: process.env.FREKWENCJA_DB_USER || "czarnecki",
					password: process.env.FREKWENCJA_DB_PASSWORD || "",
					database: process.env.FREKWENCJA_DB_NAME || "SM_Frekwencja",
					port: parseInt(process.env.FREKWENCJA_DB_PORT || "3306"),
				});

				const [rows] = await connection.execute(
					`
					SELECT
						ROUND(
							SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END)
							/
							COUNT(a.id)
							* 100,
							2
						) AS attendance_percentage
					FROM att_members m
					LEFT JOIN att_attendance a ON a.member_id = m.id
					WHERE m.email = ?
					GROUP BY m.id, m.email
					`,
					[userEmail],
				);

				await connection.end();

				const result = rows as Array<{ attendance_percentage: number }>;
				if (result.length > 0 && result[0].attendance_percentage !== null) {
					const value = Number(result[0].attendance_percentage);
					if (!isNaN(value)) {
						attendance = `${value.toFixed(1)}%`;
					}
				}
			} catch (dbError) {
				try {
					const user = await prisma.user.findUnique({
						where: { id: parseInt(userId) },
						select: { attendance_percentage: true },
					});
					if (
						user?.attendance_percentage !== null &&
						user?.attendance_percentage !== undefined
					) {
						attendance = `${Number(user.attendance_percentage).toFixed(1)}%`;
					}
				} catch (fallbackError) {}
			}
		}

		res.json({
			members: totalMembers,
			projects: totalProjects,
			attendance: attendance,
			announcements: announcements,
			newGuides: newGuides,
		});
	} catch (error) {
		res.status(500).json({ error: "Nie udało się pobrać statystyk" });
	}
});
app.get(
	"/api/dashboard/notifications/unread-count",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userId = req.user?.id;
			if (!userId) {
				return res.status(401).json({ error: "Brak autoryzacji" });
			}

			const count = await prisma.notification.count({
				where: {
					user_id: userId,
					read: false,
				},
			});

			res.json({ count });
		} catch (error) {
			res.status(500).json({ error: "Nie udało się pobrać liczby" });
		}
	},
);
app.get(
	"/api/dashboard/notifications",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userId = req.user?.id;

			if (!userId) {
				return res.status(401).json({ error: "Brak autoryzacji" });
			}

			const limit = parseInt(req.query.limit as string) || 20;

			const notifications = await prisma.notification.findMany({
				where: { user_id: userId },
				orderBy: { created_at: "desc" },
				take: limit,
			});

			const mappedNotifications = notifications.map((n: any) => ({
				id: n.id.toString(),
				message: n.message,
				type: n.type as "success" | "info" | "warning",
				time: formatTimeAgo(n.created_at),
				title: n.title,
				read: n.read || false,
				link: n.link,
				createdAt: n.created_at,
			}));

			res.json(mappedNotifications);
		} catch (error) {
			res.status(500).json({
				error: "Nie udało się pobrać powiadomień",
				details: error instanceof Error ? error.message : "Unknown error",
			});
		}
	},
);

app.put(
	"/api/dashboard/notifications/:id/read",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userId = req.user?.id;
			const id = parseInt(req.params.id);

			if (!userId) {
				return res.status(401).json({ error: "Brak autoryzacji" });
			}

			const notification = await prisma.notification.findFirst({
				where: {
					id: id,
					user_id: userId,
				},
			});

			if (!notification) {
				return res.status(404).json({
					error: "Nie znaleziono powiadomienia",
					details: `Powiadomienie ${id} nie istnieje lub nie należy do Ciebie`,
				});
			}

			const updated = await prisma.notification.update({
				where: { id: id },
				data: {
					read: true,
					updated_at: new Date(),
				},
			});

			res.status(200).json({
				success: true,
				message: "Oznaczono jako przeczytane",
				notification: {
					id: updated.id.toString(),
					read: updated.read,
				},
			});
		} catch (error) {
			res.status(500).json({
				error: "Nie udało się oznaczyć",
				details: error instanceof Error ? error.message : "Unknown error",
			});
		}
	},
);

app.put(
	"/api/dashboard/notifications/read-all",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userId = req.user?.id;
			if (!userId) {
				return res.status(401).json({ error: "Brak autoryzacji" });
			}

			const result = await prisma.notification.updateMany({
				where: {
					user_id: userId,
					read: false,
				},
				data: { read: true },
			});

			res.status(200).json({
				success: true,
				message: "Wszystkie oznaczone jako przeczytane",
				count: result.count,
			});
		} catch (error) {
			res.status(500).json({
				error: "Nie udało się oznaczyć wszystkich",
				details: error instanceof Error ? error.message : "Unknown error",
			});
		}
	},
);

app.get("/api/tutorials", authMiddleware, async (req: any, res) => {
	try {
		const tutorials = await prisma.guide.findMany({
			where: { is_published: 1 },
			orderBy: { created_at: "desc" },
		});

		const mappedTutorials = tutorials.map((t: any) => {
			let attachments = [];
			let functionalRoles = [];

			try {
				if (t.attachments && typeof t.attachments === "string") {
					attachments = JSON.parse(t.attachments);
				} else if (t.attachments && typeof t.attachments === "object") {
					attachments = t.attachments;
				}
			} catch (e) {
				attachments = [];
			}

			try {
				if (t.functional_roles && typeof t.functional_roles === "string") {
					functionalRoles = JSON.parse(t.functional_roles);
				} else if (
					t.functional_roles &&
					typeof t.functional_roles === "object"
				) {
					functionalRoles = t.functional_roles;
				}
			} catch (e) {
				functionalRoles = [];
			}

			return {
				id: t.id.toString(),
				title: t.title,
				description: t.description,
				category: t.category || "new_member",
				access: t.access || "all",

				author: t.author || "Nieznany",
				createdAt: t.created_at.toISOString().split("T")[0],
				updatedAt: t.updated_at.toISOString().split("T")[0],
				content: t.content || "",
				attachments: attachments,
				functionalRoles: functionalRoles,
				isNew: false,
				isUpdated: false,
			};
		});

		res.json(mappedTutorials);
	} catch (error) {
		logger.error("âťŚ Błąd pobierania poradników:", error);
		res.status(500).json({ error: "Nie udało się pobrać poradników" });
	}
});

app.get("/api/tasks", authMiddleware, async (req: any, res) => {
	try {
		const userId = req.user?.id;
		const userRole = req.user?.role;
		const parsedUserId = parseInt(userId, 10);

		const allTeamLeaders = await prisma.teamMember.findMany({
			where: { is_leader: true },
			include: {
				team: true,
				user: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
					},
				},
			},
		});

		const teamCoordinatorByName = new Map<
			string,
			{ coordinatorId: string; coordinatorName: string }
		>();
		for (const tm of allTeamLeaders as any[]) {
			const teamName = tm.team?.name?.trim();
			if (!teamName || !tm.user) continue;
			const key = teamName.toLowerCase();
			if (!teamCoordinatorByName.has(key)) {
				teamCoordinatorByName.set(key, {
					coordinatorId: String(tm.user.id),
					coordinatorName:
						`${tm.user.first_name || ""} ${tm.user.last_name || ""}`.trim() ||
						"Koordynator",
				});
			}
		}

		let whereCondition: any = {};

		if (userRole === "admin" || userRole === "board") {
			whereCondition = {};
		} else {
			const userTeams = await prisma.teamMember.findMany({
				where: { user_id: parsedUserId },
				include: { team: true },
			});

			const userTeamNames = Array.from(
				new Set(
					userTeams.map((tm: any) => tm.team?.name?.trim()).filter(Boolean),
				),
			);

			const leaderTeamNames = Array.from(
				new Set(
					userTeams
						.filter((tm: any) => tm.is_leader === true)
						.map((tm: any) => tm.team?.name?.trim())
						.filter(Boolean),
				),
			);

			const pillarNames = leaderTeamNames
				.filter((name) => name.includes("Filar"))
				.map((name) => name.replace("Filar ", "").trim())
				.filter(Boolean);

			const teamTaskFilter =
				userTeamNames.length > 0
					? [
							{
								assigned_type: "team",
								assigned_group: { in: userTeamNames },
							},
						]
					: [];

			const leaderTeamFilter =
				leaderTeamNames.length > 0
					? [
							{
								assigned_type: "team",
								assigned_group: { in: leaderTeamNames },
							},
						]
					: [];

			const pillarFilter =
				pillarNames.length > 0
					? [
							...pillarNames.map((name) => ({
								pillar: { contains: name },
							})),
							{
								assigned_type: "pillar",
								assigned_group: { in: pillarNames },
							},
						]
					: [];

			whereCondition = {
				OR: [
					...pillarFilter,
					...teamTaskFilter,
					...leaderTeamFilter,
					{ assigned_to: parsedUserId },
					{ assigned_users: { contains: `"${userId}"` } },
					{ assigned_users: { contains: `${userId}` } },
					{ created_by: parsedUserId },
				],
			};
		}

		if (userRole !== "admin" && userRole !== "board") {
			if (req.query.leaderId) {
				const leaderId = parseInt(req.query.leaderId as string, 10);
				const leaderTeams = await prisma.teamMember.findMany({
					where: { user_id: leaderId, is_leader: true },
					include: { team: true },
				});

				const leaderTeamNames = leaderTeams
					.map((tm: any) => tm.team?.name?.trim())
					.filter(Boolean);

				const pillarNames = leaderTeamNames
					.filter((name: string) => name.includes("Filar"))
					.map((name: string) => name.replace("Filar ", "").trim())
					.filter(Boolean);

				const orConditions: any[] = [{ assigned_to: leaderId }];
				if (pillarNames.length > 0) {
					orConditions.push({
						assigned_type: "pillar",
						assigned_group: { in: pillarNames },
					});
				}
				if (leaderTeamNames.length > 0) {
					orConditions.push({
						assigned_type: "team",
						assigned_group: { in: leaderTeamNames },
					});
				}
				whereCondition = { OR: orConditions };
			}

			if (req.query.userId && !req.query.leaderId) {
				const targetUserId = parseInt(req.query.userId as string, 10);
				whereCondition = {
					OR: [
						{ assigned_to: targetUserId },
						{ assigned_users: { contains: `"${targetUserId}"` } },
					],
				};
			}
		}

		const tasks = await prisma.task.findMany({
			where: whereCondition,
			include: {
				assignedTo: {
					select: { id: true, first_name: true, last_name: true, email: true },
				},
				createdBy: {
					select: { id: true, first_name: true, last_name: true, email: true },
				},
				project: { select: { id: true, name: true, pillar: true } },
				comments: {
					include: {
						user: { select: { id: true, first_name: true, last_name: true } },
					},
				},
				ratedBy: {
					select: { id: true, first_name: true, last_name: true },
				},
				assignees: {
					include: {
						user: {
							select: {
								id: true,
								first_name: true,
								last_name: true,
								email: true,
							},
						},
					},
				},
			},
			orderBy: { created_at: "desc" },
		});

		const mappedTasks = tasks.map((task: any) => {
			const groupKey = task.assigned_group?.trim()?.toLowerCase();
			const teamCoord =
				task.assigned_type === "team" && groupKey
					? teamCoordinatorByName.get(groupKey)
					: undefined;

			return {
				id: task.id.toString(),
				title: task.title,
				description: task.description,
				status: task.status || "todo",
				priority: task.priority || "medium",
				assignedTo: task.assigned_to?.toString() || "",
				assignedToName: task.assignedTo
					? `${task.assignedTo.first_name || ""} ${task.assignedTo.last_name || ""}`.trim()
					: "Nieprzypisany",
				assignedUsers: task.assigned_users
					? JSON.parse(task.assigned_users)
					: [],
				createdBy: task.created_by?.toString() || "",
				createdByName: task.createdBy
					? `${task.createdBy.first_name || ""} ${task.createdBy.last_name || ""}`.trim()
					: "Nieznany",
				projectId: task.project_id?.toString() || null,
				projectName: task.project?.name || null,
				projectPillar: task.project?.pillar || null,
				pillar: task.pillar || null,
				assignedType: task.assigned_type || "user",
				assignedGroup: task.assigned_group || null,
				coordinatorId: teamCoord?.coordinatorId || null,
				coordinatorName: teamCoord?.coordinatorName || null,
				dueDate: task.due_date?.toISOString() || "",
				createdAt: task.created_at.toISOString(),
				updatedAt: task.updated_at.toISOString(),
				tags: task.tags ? JSON.parse(task.tags) : [],
				requiresFeedback: task.requires_feedback || false,
				feedbackType: task.feedback_type || "text",
				feedbackText: task.feedback_text || null,
				feedbackFile: task.feedback_file || null,
				feedbackFileName: task.feedback_file_name || null,
				feedbackFileSize: task.feedback_file_size || null,
				feedbackFileType: task.feedback_file_type || null,
				feedbackSubmittedAt: task.feedback_submitted_at?.toISOString() || null,
				attachments: task.attachments ? JSON.parse(task.attachments) : [],
				comments:
					task.comments?.map((c: any) => ({
						id: c.id.toString(),
						userId: c.user_id.toString(),
						userName: c.user
							? `${c.user.first_name || ""} ${c.user.last_name || ""}`.trim()
							: "Nieznany",
						content: c.content,
						createdAt: c.created_at.toISOString(),
					})) || [],
				rating: task.rating ?? null,
				rating_comment: task.rating_comment ?? null,
				rated_at: task.rated_at?.toISOString() ?? null,
				rated_by: task.rated_by?.toString() ?? null,
				rated_by_name: task.ratedBy
					? `${task.ratedBy.first_name || ""} ${task.ratedBy.last_name || ""}`.trim()
					: null,
				assignees:
					task.assignees?.map((a: any) => ({
						id: a.id.toString(),
						userId: a.user_id.toString(),
						userName: a.user
							? `${a.user.first_name || ""} ${a.user.last_name || ""}`.trim()
							: "Nieznany",
						status: a.status,
						startedAt: a.started_at?.toISOString() || null,
						completedAt: a.completed_at?.toISOString() || null,
					})) || [],
			};
		});

		res.json(mappedTasks);
	} catch (error) {
		logger.error(" Błąd pobierania zadań:", error);
		res.status(500).json({ error: "Nie udało się pobrać zadań" });
	}
});

app.get(
	"/api/tasks/:taskId/assignees",
	authMiddleware,
	async (req: any, res) => {
		try {
			const taskId = parseInt(req.params.taskId);

			const assignees = await prisma.taskAssignee.findMany({
				where: { task_id: taskId },
				include: {
					user: {
						select: {
							id: true,
							first_name: true,
							last_name: true,
							email: true,
						},
					},
				},
				orderBy: { user_id: "asc" },
			});

			res.json(
				assignees.map((a: any) => ({
					id: a.id.toString(),
					taskId: a.task_id.toString(),
					userId: a.user_id.toString(),
					userName: a.user
						? `${a.user.first_name || ""} ${a.user.last_name || ""}`.trim()
						: "Nieznany",
					userEmail: a.user?.email || "",
					status: a.status,
					startedAt: a.started_at?.toISOString() || null,
					completedAt: a.completed_at?.toISOString() || null,
					createdAt: a.created_at.toISOString(),
					updatedAt: a.updated_at.toISOString(),
				})),
			);
		} catch (error) {
			console.error(" Błąd pobierania przypisanych:", error);
			res.status(500).json({ error: "Nie udało się pobrać przypisanych" });
		}
	},
);

app.put(
	"/api/tasks/:taskId/assignees/:userId/status",
	authMiddleware,
	async (req: any, res) => {
		try {
			const taskId = parseInt(req.params.taskId);
			const userId = parseInt(req.params.userId);
			const { status } = req.body;
			const currentUserId = req.user?.id;
			const userRole = req.user?.role;

			if (userId !== currentUserId) {
				if (
					userRole !== "admin" &&
					userRole !== "board" &&
					userRole !== "coordinator"
				) {
					return res.status(403).json({ error: "Brak uprawnień" });
				}
			}

			const task = await prisma.task.findUnique({
				where: { id: taskId },
			});

			if (!task) {
				return res.status(404).json({ error: "Zadanie nie istnieje" });
			}

			let assignee = await prisma.taskAssignee.findUnique({
				where: {
					task_id_user_id: {
						task_id: taskId,
						user_id: userId,
					},
				},
			});

			if (!assignee) {
				const assignedUsers = task.assigned_users
					? JSON.parse(task.assigned_users)
					: [];
				if (!assignedUsers.includes(userId)) {
					return res
						.status(404)
						.json({ error: "Użytkownik nie jest przypisany do tego zadania" });
				}

				assignee = await prisma.taskAssignee.create({
					data: {
						task_id: taskId,
						user_id: userId,
						status: status,
						started_at: status === "in_progress" ? new Date() : null,
						completed_at: status === "done" ? new Date() : null,
					},
				});
			}

			const updatedAssignee = await prisma.taskAssignee.update({
				where: {
					task_id_user_id: {
						task_id: taskId,
						user_id: userId,
					},
				},
				data: {
					status: status,
					started_at:
						status === "in_progress" && !assignee.started_at
							? new Date()
							: assignee.started_at,
					completed_at: status === "done" ? new Date() : null,
					updated_at: new Date(),
				},
				include: {
					user: {
						select: {
							id: true,
							first_name: true,
							last_name: true,
							email: true,
						},
					},
				},
			});

			if (status === "done") {
				const allAssignees = await prisma.taskAssignee.findMany({
					where: { task_id: taskId },
				});

				const assignedUsers = task.assigned_users
					? JSON.parse(task.assigned_users)
					: [];
				const allDone = assignedUsers.every((uid: number) => {
					const a = allAssignees.find((ass) => ass.user_id === uid);
					return a && a.status === "done";
				});

				if (allDone && assignedUsers.length > 0) {
					await prisma.task.update({
						where: { id: taskId },
						data: {
							status: "done",
							updated_at: new Date(),
						},
					});

					await prisma.notification.create({
						data: {
							user_id: task.created_by,
							title: " Wszyscy ukończyli zadanie",
							message: `Wszyscy przypisani ukończyli zadanie: "${task.title}"`,
							type: "success",
							read: false,
							link: `/tasks/${taskId}`,
							target: "all",
							created_at: new Date(),
						},
					});
				}
			}

			res.json({
				id: updatedAssignee.id.toString(),
				taskId: updatedAssignee.task_id.toString(),
				userId: updatedAssignee.user_id.toString(),
				userName: updatedAssignee.user
					? `${updatedAssignee.user.first_name || ""} ${updatedAssignee.user.last_name || ""}`.trim()
					: "Nieznany",
				status: updatedAssignee.status,
				startedAt: updatedAssignee.started_at?.toISOString() || null,
				completedAt: updatedAssignee.completed_at?.toISOString() || null,
			});
		} catch (error) {
			console.error(" Błąd aktualizacji statusu:", error);
			res.status(500).json({ error: "Nie udało się zaktualizować statusu" });
		}
	},
);

app.post(
	"/api/tasks/:taskId/assignees",
	authMiddleware,
	async (req: any, res) => {
		try {
			const taskId = parseInt(req.params.taskId);
			const { userId } = req.body;
			const userRole = req.user?.role;

			if (
				userRole !== "admin" &&
				userRole !== "board" &&
				userRole !== "coordinator"
			) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const task = await prisma.task.findUnique({
				where: { id: taskId },
			});

			if (!task) {
				return res.status(404).json({ error: "Zadanie nie istnieje" });
			}

			const existing = await prisma.taskAssignee.findUnique({
				where: {
					task_id_user_id: {
						task_id: taskId,
						user_id: parseInt(userId),
					},
				},
			});

			if (existing) {
				return res
					.status(400)
					.json({ error: "Użytkownik już jest przypisany" });
			}

			const assignedUsers = task.assigned_users
				? JSON.parse(task.assigned_users)
				: [];
			if (!assignedUsers.includes(parseInt(userId))) {
				assignedUsers.push(parseInt(userId));
				await prisma.task.update({
					where: { id: taskId },
					data: {
						assigned_users: JSON.stringify(assignedUsers),
					},
				});
			}

			const assignee = await prisma.taskAssignee.create({
				data: {
					task_id: taskId,
					user_id: parseInt(userId),
					status: "todo",
				},
				include: {
					user: {
						select: {
							id: true,
							first_name: true,
							last_name: true,
							email: true,
						},
					},
				},
			});

			res.status(201).json({
				id: assignee.id.toString(),
				taskId: assignee.task_id.toString(),
				userId: assignee.user_id.toString(),
				userName: assignee.user
					? `${assignee.user.first_name || ""} ${assignee.user.last_name || ""}`.trim()
					: "Nieznany",
				status: assignee.status,
				startedAt: assignee.started_at?.toISOString() || null,
				completedAt: assignee.completed_at?.toISOString() || null,
			});
		} catch (error) {
			console.error(" Błąd dodawania assignee:", error);
			res.status(500).json({ error: "Nie udało się dodać użytkownika" });
		}
	},
);

app.delete(
	"/api/tasks/:taskId/assignees/:userId",
	authMiddleware,
	async (req: any, res) => {
		try {
			const taskId = parseInt(req.params.taskId);
			const userId = parseInt(req.params.userId);
			const userRole = req.user?.role;

			if (
				userRole !== "admin" &&
				userRole !== "board" &&
				userRole !== "coordinator"
			) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const task = await prisma.task.findUnique({
				where: { id: taskId },
			});

			if (!task) {
				return res.status(404).json({ error: "Zadanie nie istnieje" });
			}

			await prisma.taskAssignee.delete({
				where: {
					task_id_user_id: {
						task_id: taskId,
						user_id: userId,
					},
				},
			});

			const assignedUsers = task.assigned_users
				? JSON.parse(task.assigned_users)
				: [];
			const updatedUsers = assignedUsers.filter((id: number) => id !== userId);
			await prisma.task.update({
				where: { id: taskId },
				data: {
					assigned_users: JSON.stringify(updatedUsers),
				},
			});

			res.json({ success: true, message: "Użytkownik usunięty z zadania" });
		} catch (error) {
			console.error(" Błąd usuwania assignee:", error);
			res.status(500).json({ error: "Nie udało się usunąć użytkownika" });
		}
	},
);

app.post(
	"/api/tasks/migrate-assignees",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userRole = req.user?.role;

			if (userRole !== "admin" && userRole !== "board") {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const tasks = await prisma.task.findMany({
				where: {
					assigned_users: { not: null },
				},
				select: {
					id: true,
					assigned_users: true,
					status: true,
					created_at: true,
					updated_at: true,
				},
			});

			let created = 0;
			let skipped = 0;

			for (const task of tasks) {
				const userIds = task.assigned_users
					? JSON.parse(task.assigned_users)
					: [];

				if (userIds.length <= 1) {
					skipped++;
					continue;
				}

				for (const userId of userIds) {
					const userIdInt = parseInt(userId);
					if (isNaN(userIdInt)) continue;

					const existing = await prisma.taskAssignee.findUnique({
						where: {
							task_id_user_id: {
								task_id: task.id,
								user_id: userIdInt,
							},
						},
					});

					if (!existing) {
						await prisma.taskAssignee.create({
							data: {
								task_id: task.id,
								user_id: userIdInt,
								status: "todo",
								started_at:
									task.status === "in_progress" ? task.updated_at : null,
								completed_at: task.status === "done" ? task.updated_at : null,
							},
						});
						created++;
					}
				}
			}

			res.json({
				success: true,
				message: `Utworzono ${created} rekordów, pominięto ${skipped} zadań`,
				created,
				skipped,
				total: tasks.length,
			});
		} catch (error) {
			console.error(" Błąd migracji:", error);
			res.status(500).json({ error: "Nie udało się przeprowadzić migracji" });
		}
	},
);

app.post("/api/tasks/:id/rate", authMiddleware, async (req: any, res) => {
	try {
		const { id } = req.params;
		const userId = req.user?.id;
		const { rating, comment } = req.body;

		const taskId = parseInt(id);
		if (isNaN(taskId)) {
			return res.status(400).json({ error: "Nieprawidłowe ID zadania" });
		}

		const task = await prisma.task.findUnique({
			where: { id: taskId },
		});

		if (!task) {
			return res.status(404).json({ error: "Nie znaleziono zadania" });
		}

		if (task.assigned_to !== parseInt(userId)) {
			return res.status(403).json({
				error: "Tylko osoba przypisana może ocenić zadanie",
			});
		}

		if (task.status !== "done") {
			return res.status(400).json({
				error: "Zadanie musi być zakończone przed oceną",
			});
		}

		if (task.rated_at !== null) {
			return res.status(400).json({
				error: "To zadanie zostało już ocenione",
			});
		}

		const updatedTask = await prisma.task.update({
			where: { id: taskId },
			data: {
				rating: rating,
				rating_comment: comment || null,
				rated_at: new Date(),
				rated_by: parseInt(userId),
			},
		});

		res.json({
			success: true,
			message: "Ocena została zapisana",
			rating: updatedTask.rating,
			rating_comment: updatedTask.rating_comment,
			rated_at: updatedTask.rated_at,
		});
	} catch (error) {
		console.error("âťŚ Błąd zapisu oceny:", error);
		res.status(500).json({
			error: "Nie udało się zapisać oceny",
			details: error instanceof Error ? error.message : "Unknown error",
		});
	}
});
app.post(
	"/api/tutorials",
	authMiddleware,
	upload.array("files", 5),
	async (req: any, res) => {
		try {
			let tutorialData;
			try {
				tutorialData = JSON.parse(req.body.data);
			} catch (e) {
				tutorialData = req.body;
			}

			const {
				title,
				description,
				category,
				access,
				content,
				functionalRoles,
				author,
			} = tutorialData;

			if (!title) {
				return res.status(400).json({ error: "Tytuł jest wymagany" });
			}

			const attachments: any[] = [];
			const files = req.files as Express.Multer.File[];
			if (files && files.length > 0) {
				for (const file of files) {
					attachments.push({
						id: generateId(),
						name: Buffer.from(file.originalname, "latin1").toString("utf8"),
						url: `/uploads/tutorials/${file.filename}`,
						size: `${(file.size / (1024 * 1024)).toFixed(1)} MB`,
						mimeType: file.mimetype,
					});
				}
			}

			const tutorial = await prisma.guide.create({
				data: {
					title: title,
					description: description || null,
					category: category || "new_member",
					access: access || "all",

					author: author || "Nieznany",
					author_id: req.user?.id ? parseInt(req.user.id) : null,
					content: content || null,
					attachments:
						attachments.length > 0 ? JSON.stringify(attachments) : null,
					functional_roles: functionalRoles
						? JSON.stringify(functionalRoles)
						: null,
					is_published: 1,
				},
			});

			res.status(201).json({
				id: tutorial.id.toString(),
				title: tutorial.title,
				description: tutorial.description,
				category: tutorial.category || "new_member",
				access: tutorial.access || "all",

				author: tutorial.author || "Nieznany",
				createdAt: tutorial.created_at.toISOString().split("T")[0],
				updatedAt: tutorial.updated_at.toISOString().split("T")[0],
				content: tutorial.content || "",
				attachments: attachments,
				functionalRoles: functionalRoles || [],
				isNew: true,
				isUpdated: false,
			});
		} catch (error) {
			logger.error("âťŚ Błąd tworzenia poradnika:", error);

			const files = req.files as Express.Multer.File[];
			if (files) {
				for (const file of files) {
					const filePath = path.join(uploadDir, file.filename);
					if (fs.existsSync(filePath)) {
						fs.unlinkSync(filePath);
					}
				}
			}

			res.status(500).json({ error: "Nie udało się utworzyć poradnika" });
		}
	},
);

app.get("/api/applications", authMiddleware, async (req: any, res) => {
	try {
		const userId = req.user?.id;
		const userRole = req.user?.role;

		let whereCondition = {};
		if (userRole === "admin" || userRole === "coordinator") {
			whereCondition = {};
		} else {
			whereCondition = { user_id: userId };
		}

		const applications = await prisma.vacancyApplication.findMany({
			where: whereCondition,
			include: {
				user: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
						email: true,
					},
				},
				vacancy: {
					select: {
						id: true,
						title: true,
						team: true,
					},
				},
				answers: {
					include: {
						question: {
							select: {
								id: true,
								question: true,
								type: true,
							},
						},
					},
				},
			},
			orderBy: {
				created_at: "desc",
			},
		});

		const mappedApplications = applications.map((app: any) => {
			const answers: Record<string, string> = {};

			if (app.answers && Array.isArray(app.answers)) {
				app.answers.forEach((answer: any) => {
					const questionId = answer.question_id?.toString();
					if (questionId) {
						answers[questionId] = answer.answer || "";
					}
				});
			}

			return {
				id: app.id.toString(),
				vacancyId: app.vacancy_id.toString(),
				userId: app.user_id.toString(),
				userName: app.user
					? `${app.user.first_name || ""} ${app.user.last_name || ""}`.trim() ||
						"Nieznany"
					: "Nieznany",
				userEmail: app.user?.email || "",
				message: app.message || "",
				appliedAt: app.created_at
					? new Date(app.created_at).toISOString().split("T")[0]
					: new Date().toISOString().split("T")[0],
				status: app.status || "pending",
				answers: answers,
				vacancyTitle: app.vacancy?.title,
				vacancyTeam: app.vacancy?.team,
			};
		});

		res.json(mappedApplications);
	} catch (error) {
		res.status(500).json({
			error: "Nie udało się pobrać zgłoszeń",
			details: error instanceof Error ? error.message : "Nieznany błąd",
		});
	}
});

app.post("/api/vacancies/:id/notify", authMiddleware, async (req: any, res) => {
	try {
		const { id } = req.params;
		const { applicantName, applicantEmail } = req.body;

		const vacancy = await prisma.vacancy.findUnique({
			where: { id: parseInt(id) },
			include: {
				contact_person: {
					select: {
						email: true,
						first_name: true,
						last_name: true,
					},
				},
			},
		});

		if (!vacancy) {
			return res.status(404).json({ error: "Nie znaleziono wakatu" });
		}

		const contactEmail = vacancy.contact_person?.email;
		if (!contactEmail) {
			return res.json({ message: "Brak emaila kontaktowego" });
		}

		res.json({ message: "Powiadomienie wysłane" });
	} catch (error) {
		res.status(500).json({ error: "Nie udało się wysłać powiadomienia" });
	}
});

app.get(
	"/api/vacancies/:id/applications",
	authMiddleware,
	async (req: any, res) => {
		try {
			const { id } = req.params;
			const userRole = req.user?.role;

			if (userRole !== "admin" && userRole !== "coordinator") {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const applications = await prisma.vacancyApplication.findMany({
				where: {
					vacancy_id: parseInt(id),
				},
				include: {
					user: {
						select: {
							id: true,
							first_name: true,
							last_name: true,
							email: true,
						},
					},
					answers: {
						include: {
							question: true,
						},
					},
				},
				orderBy: {
					created_at: "desc",
				},
			});

			const mappedApplications = applications.map((app: any) => {
				const answers: Record<string, string> = {};

				if (app.answers && app.answers.length > 0) {
					app.answers.forEach((answer: any) => {
						const questionId =
							answer.question_id?.toString() || answer.id?.toString();
						if (questionId) {
							answers[questionId] = answer.answer || "";
						}
					});
				}

				return {
					id: app.id.toString(),
					vacancyId: app.vacancy_id.toString(),
					userId: app.user_id.toString(),
					userName: app.user
						? `${app.user.first_name || ""} ${app.user.last_name || ""}`.trim() ||
							"Nieznany"
						: "Nieznany",
					userEmail: app.user?.email || "",
					message: app.message || "",
					appliedAt: app.applied_at
						? new Date(app.applied_at).toISOString().split("T")[0]
						: new Date().toISOString().split("T")[0],
					status: app.status || "pending",
					answers: answers,
				};
			});

			res.json(mappedApplications);
		} catch (error) {
			res.status(500).json({ error: "Nie udało się pobrać zgłoszeń" });
		}
	},
);

app.put(
	"/api/applications/:id/status",
	authMiddleware,
	async (req: any, res) => {
		try {
			const { id } = req.params;
			const { status } = req.body;
			const userRole = req.user?.role;

			if (userRole !== "admin" && userRole !== "coordinator") {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			if (!["pending", "reviewed", "accepted", "rejected"].includes(status)) {
				return res.status(400).json({ error: "Nieprawidłowy status" });
			}

			const application = await prisma.vacancyApplication.update({
				where: { id: parseInt(id) },
				data: {
					status: status,
				},
			});

			res.json({
				id: application.id.toString(),
				status: application.status,
			});
		} catch (error) {
			res.status(500).json({ error: "Nie udało się zaktualizować statusu" });
		}
	},
);

app.put(
	"/api/tutorials/:id",
	authMiddleware,
	upload.array("files", 5),
	async (req: any, res) => {
		try {
			const id = parseInt(req.params.id);

			let tutorialData;
			try {
				tutorialData = JSON.parse(req.body.data);
			} catch (e) {
				tutorialData = req.body;
			}

			const {
				title,
				description,
				category,
				access,
				content,
				attachments: existingAttachments,
				functionalRoles,
				author,
			} = tutorialData;

			const newAttachments: any[] = [];
			const files = req.files as Express.Multer.File[];
			if (files && files.length > 0) {
				for (const file of files) {
					newAttachments.push({
						id: generateId(),
						name: Buffer.from(file.originalname, "latin1").toString("utf8"),
						url: `/uploads/tutorials/${file.filename}`,
						size: `${(file.size / (1024 * 1024)).toFixed(1)} MB`,
						mimeType: file.mimetype,
					});
				}
			}

			const allAttachments = [
				...(existingAttachments || []),
				...newAttachments,
			];

			const tutorial = await prisma.guide.update({
				where: { id },
				data: {
					title: title || "Bez tytułu",
					description: description || null,
					category: category || "new_member",
					access: access || "all",

					author: author || undefined,
					content: content || null,
					attachments:
						allAttachments.length > 0 ? JSON.stringify(allAttachments) : null,
					functional_roles: functionalRoles
						? JSON.stringify(functionalRoles)
						: null,
					updated_at: new Date(),
				},
			});

			res.json({
				id: tutorial.id.toString(),
				title: tutorial.title,
				description: tutorial.description,
				category: tutorial.category || "new_member",
				access: tutorial.access || "all",

				author: tutorial.author || "Nieznany",
				createdAt: tutorial.created_at.toISOString().split("T")[0],
				updatedAt: tutorial.updated_at.toISOString().split("T")[0],
				content: tutorial.content || "",
				attachments: allAttachments,
				functionalRoles: functionalRoles || [],
				isNew: false,
				isUpdated: true,
			});
		} catch (error) {
			logger.error("âťŚ Błąd aktualizacji poradnika:", error);

			const files = req.files as Express.Multer.File[];
			if (files) {
				for (const file of files) {
					const filePath = path.join(uploadDir, file.filename);
					if (fs.existsSync(filePath)) {
						fs.unlinkSync(filePath);
					}
				}
			}

			res.status(500).json({ error: "Nie udało się zaktualizować poradnika" });
		}
	},
);

app.delete("/api/tutorials/:id", authMiddleware, async (req: any, res) => {
	try {
		const id = parseInt(req.params.id);

		const tutorial = await prisma.guide.findUnique({
			where: { id },
		});

		if (tutorial && tutorial.attachments) {
			const attachments = JSON.parse(tutorial.attachments);
			for (const att of attachments) {
				const filePath = path.join(__dirname, att.url);
				if (fs.existsSync(filePath)) {
					fs.unlinkSync(filePath);
				}
			}
		}

		await prisma.guide.update({
			where: { id },
			data: { is_published: 0 },
		});

		res.status(204).send();
	} catch (error) {
		res.status(500).json({ error: "Nie udało się usunąć poradnika" });
	}
});

app.delete(
	"/api/tutorials/attachments/:id",
	authMiddleware,
	async (req: any, res) => {
		try {
			const { id } = req.params;
			const tutorialId = parseInt(req.query.tutorialId as string);

			const tutorial = await prisma.guide.findUnique({
				where: { id: tutorialId },
			});

			if (!tutorial || !tutorial.attachments) {
				return res
					.status(404)
					.json({ error: "Nie znaleziono poradnika lub załączników" });
			}

			let attachments = JSON.parse(tutorial.attachments);
			const attachmentToRemove = attachments.find((a: any) => a.id === id);

			if (attachmentToRemove) {
				const filePath = path.join(__dirname, attachmentToRemove.url);
				if (fs.existsSync(filePath)) {
					fs.unlinkSync(filePath);
				}

				attachments = attachments.filter((a: any) => a.id !== id);

				await prisma.guide.update({
					where: { id: tutorialId },
					data: {
						attachments:
							attachments.length > 0 ? JSON.stringify(attachments) : null,
					},
				});
			}

			res.json({ success: true });
		} catch (error) {
			res.status(500).json({ error: "Nie udało się usunąć załącznika" });
		}
	},
);

app.get("/api/uploads/tutorials/:filename", async (req: any, res) => {
	try {
		const safeName = path.basename(String(req.params.filename || ""));
		if (!safeName || safeName === "." || safeName === "..") {
			return res.status(400).json({ error: "Nieprawidłowa nazwa pliku" });
		}

		const resolvedUploadDir = path.resolve(uploadDir);
		const tutorialsDir =
			path.basename(resolvedUploadDir).toLowerCase() === "tutorials"
				? resolvedUploadDir
				: path.resolve(resolvedUploadDir, "tutorials");

		const filePath = path.resolve(tutorialsDir, safeName);

		if (!filePath.startsWith(tutorialsDir + path.sep)) {
			return res.status(400).json({ error: "Nieprawidłowa ścieżka pliku" });
		}

		if (!fs.existsSync(filePath)) {
			return res.status(404).json({ error: "Nie znaleziono pliku" });
		}

		const mimeType = getMimeType(safeName);
		const encodedFileName = encodeURIComponent(safeName);

		res.setHeader("Content-Type", mimeType);
		res.setHeader(
			"Content-Disposition",
			`attachment; filename*=UTF-8''${encodedFileName}`,
		);

		return res.sendFile(filePath, (err) => {
			if (err && !res.headersSent) {
				res.status(500).json({ error: "Nie udało się pobrać pliku" });
			}
		});
	} catch (error) {
		if (!res.headersSent) {
			return res.status(500).json({ error: "Nie udało się pobrać pliku" });
		}
	}
});

function getMimeType(filename: string): string {
	const ext = path.extname(filename).toLowerCase();
	const mimeTypes: Record<string, string> = {
		".pdf": "application/pdf",
		".doc": "application/msword",
		".docx":
			"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
		".xls": "application/vnd.ms-excel",
		".xlsx":
			"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
		".ppt": "application/vnd.ms-powerpoint",
		".pptx":
			"application/vnd.openxmlformats-officedocument.presentationml.presentation",
		".jpg": "image/jpeg",
		".jpeg": "image/jpeg",
		".png": "image/png",
		".gif": "image/gif",
		".webp": "image/webp",
		".txt": "text/plain",
		".csv": "text/csv",
		".zip": "application/zip",
		".rar": "application/x-rar-compressed",
	};
	return mimeTypes[ext] || "application/octet-stream";
}

app.get("/api/vacancies", authMiddleware, async (req: any, res) => {
	try {
		const vacancies = await prisma.vacancy.findMany({
			where: {
				is_active: true,
			},
			include: {
				contact_person: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
						email: true,
						phone: true,
					},
				},
				attachments: true,
				questions: true,
				applications: {
					include: {
						user: {
							select: {
								id: true,
								first_name: true,
								last_name: true,
								email: true,
							},
						},
						answers: true,
					},
				},
			},
			orderBy: {
				created_at: "desc",
			},
		});

		res.json(vacancies);
	} catch (error) {
		res.status(500).json({ error: "Nie udało się pobrać wakatów" });
	}
});

app.post("/api/vacancies", authMiddleware, async (req: any, res) => {
	try {
		const {
			title,
			icon,
			description,
			responsibilities,
			requirements,
			nice_to_have,
			team,
			team_id,
			pillar,
			contact_person_id,
			status,
			recruitment_type,
			recruitment_deadline,
			recruitment_form_url,
			recruitment_messenger_contact,
			questions,
		} = req.body;

		if (!title || !description) {
			return res.status(400).json({
				error: "Tytuł i opis są wymagane",
			});
		}

		const vacancy = await prisma.vacancy.create({
			data: {
				title,
				icon: icon || "Briefcase",
				description,
				responsibilities: JSON.stringify(responsibilities || []),
				requirements: JSON.stringify(requirements || []),
				nice_to_have: JSON.stringify(nice_to_have || []),
				team,
				team_id: team_id || "",
				pillar: pillar || "",
				contact_person_id: contact_person_id || null,
				status: status || "active",
				recruitment_type: recruitment_type || "internal",
				recruitment_deadline: recruitment_deadline
					? new Date(recruitment_deadline)
					: null,
				recruitment_form_url: recruitment_form_url || null,
				recruitment_messenger_contact: recruitment_messenger_contact || null,
				is_active: true,
			},
		});

		if (questions && questions.length > 0) {
			await prisma.vacancyQuestion.createMany({
				data: questions.map((q: any) => ({
					vacancy_id: vacancy.id,
					question: q.question,
					type: q.type || "text",
					required: q.required || false,
					options: q.options ? JSON.stringify(q.options) : null,
					order: q.order || 0,
				})),
			});
		}

		res.status(201).json(vacancy);
	} catch (error) {
		res.status(500).json({ error: "Nie udało się utworzyć wakatu" });
	}
});
type RemovalTicketScope = "PILLAR_EXIT" | "ORGANIZATION_EXIT";

const isRemovalBoardOrAdmin = (role?: string) =>
	["admin", "board", "zarząd", "prezes", "wiceprezes"].includes(
		String(role || "")
			.trim()
			.toLowerCase(),
	);

const isRemovalItOrAdmin = (role?: string) =>
	["admin", "it"].includes(
		String(role || "")
			.trim()
			.toLowerCase(),
	);

function buildRemovalTicketNumber(): string {
	const year = new Date().getFullYear();
	const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
	return `REM-${year}-${suffix}`;
}

function buildRemovalItEmail(params: {
	ticketNumber: string;
	scope: RemovalTicketScope;
	reporterName: string;
	reporterRole: string;
	teamName: string | null;
	reason: string | null;
	users: Array<{ id: number; name: string; email: string | null }>;
}) {
	const isOrg = params.scope === "ORGANIZATION_EXIT";
	const checklist = isOrg
		? [
				"Workspace (Google Workspace / konta grupowe)",
				"System (dezaktywacja / usunięcie konta w panelu)",
				"Składki (rozliczenie / zamknięcie naliczeń)",
				"Frekwencja (usunięcie z list obecności / archiwizacja)",
			]
		: [
				"Wypięcie z filaru / zespołu w systemie",
				"Jeśli osoba jest usuwana z dostępu — pamiętaj o usunięciu z: systemu, workspace oraz frekwencji",
			];

	const rowsHtml = params.users
		.map(
			(u) =>
				`<li><strong>${u.name}</strong> (${u.email || "brak e-maila"}, ID: ${u.id})</li>`,
		)
		.join("");

	const checklistHtml = checklist.map((item) => `<li>${item}</li>`).join("");

	const subject = isOrg
		? `[TICKET ${params.ticketNumber}] Wykreślenie ze stowarzyszenia (${params.users.length} os.)`
		: `[TICKET ${params.ticketNumber}] Odejście z filaru/zespołu (${params.users.length} os.)`;

	const html = `
		<p>Zgłoszono nowy ticket: <strong>${params.ticketNumber}</strong></p>
		<p><strong>Typ:</strong> ${isOrg ? "Wykreślenie z całego stowarzyszenia" : "Odejście z filaru / zespołu"}</p>
		<p><strong>Zgłaszający:</strong> ${params.reporterName} (${params.reporterRole})</p>
		<p><strong>Filar / zespół:</strong> ${params.teamName || "-"}</p>
		${params.reason ? `<p><strong>Powód / komentarz:</strong> ${params.reason}</p>` : ""}
		<p><strong>Osoby objęte zgłoszeniem:</strong></p>
		<ul>${rowsHtml}</ul>
		<p><strong>Checklista dla IT:</strong></p>
		<ul>${checklistHtml}</ul>
	`;

	return { subject, html };
}

// POST /api/my-team/removal-tickets
app.post(
	"/api/my-team/removal-tickets",
	authMiddleware,
	async (req: any, res) => {
		try {
			const reporterId = Number(req.user?.id);
			if (!reporterId || Number.isNaN(reporterId)) {
				return res.status(401).json({ error: "Brak autoryzacji" });
			}

			const userIds = Array.isArray(req.body?.userIds)
				? Array.from(
						new Set(
							req.body.userIds
								.map(Number)
								.filter((id: number) => !Number.isNaN(id) && id > 0),
						),
					)
				: [];

			if (userIds.length === 0) {
				return res
					.status(400)
					.json({ error: "Wybierz co najmniej jedną osobę" });
			}

			const boardOrAdmin = isRemovalBoardOrAdmin(req.user?.role);
			const requestedScope: RemovalTicketScope =
				req.body?.scope === "ORGANIZATION_EXIT"
					? "ORGANIZATION_EXIT"
					: "PILLAR_EXIT";
			const scope: RemovalTicketScope = boardOrAdmin
				? requestedScope
				: "PILLAR_EXIT";

			const teamId =
				req.body?.teamId !== undefined && req.body?.teamId !== null
					? Number(req.body.teamId)
					: null;

			const safeReporterId =
				typeof reporterId === "number" && Number.isInteger(reporterId)
					? reporterId
					: null;
			const safeTeamId =
				typeof teamId === "number" && Number.isInteger(teamId) ? teamId : null;
			const safeUserIds = Array.isArray(userIds)
				? userIds.filter(
						(id): id is number =>
							typeof id === "number" && Number.isInteger(id),
					)
				: [];

			const [reporter, team, targetUsers] = await Promise.all([
				safeReporterId !== null
					? prisma.user.findUnique({
							where: { id: safeReporterId },
							select: {
								id: true,
								first_name: true,
								last_name: true,
								email: true,
							},
						})
					: Promise.resolve(null),
				safeTeamId !== null
					? prisma.team.findUnique({
							where: { id: safeTeamId },
							select: { id: true, name: true },
						})
					: Promise.resolve(null),
				safeUserIds.length > 0
					? prisma.user.findMany({
							where: { id: { in: safeUserIds } },
							select: {
								id: true,
								first_name: true,
								last_name: true,
								email: true,
							},
						})
					: Promise.resolve([]),
			]);

			if (!reporter) {
				return res.status(404).json({ error: "Nie znaleziono zgłaszającego" });
			}
			if (targetUsers.length === 0) {
				return res
					.status(404)
					.json({ error: "Nie znaleziono wskazanych osób" });
			}

			const reason =
				typeof req.body?.reason === "string" && req.body.reason.trim()
					? req.body.reason.trim()
					: null;
			const pillarName =
				typeof req.body?.pillarName === "string" && req.body.pillarName.trim()
					? req.body.pillarName.trim()
					: team?.name || null;

			const ticketNumber = buildRemovalTicketNumber();
			const normalizedRole = String(req.user?.role || "")
				.trim()
				.toLowerCase();
			const reporterRole = boardOrAdmin
				? normalizedRole === "admin"
					? "admin"
					: "board"
				: "coordinator";

			const ticket = await prisma.$transaction(async (tx) =>
				tx.membershipRemovalTicket.create({
					data: {
						ticket_number: ticketNumber,
						scope,
						status: "open",
						reporter_role: reporterRole,
						reported_by_id: reporterId,
						team_id: team?.id ?? null,
						pillar_name: pillarName,
						reason,
						items: {
							create: targetUsers.map((u) => ({
								user_id: u.id,
								user_email_snapshot: u.email,
								user_name_snapshot:
									`${u.first_name || ""} ${u.last_name || ""}`.trim() ||
									`Użytkownik #${u.id}`,
								item_status: "pending",
							})),
						},
					},
					include: { items: true },
				}),
			);

			const itEmail = process.env.IT_TICKET_EMAIL || process.env.IT_EMAIL;
			let emailQueued = false;

			if (itEmail) {
				const reporterName =
					`${reporter.first_name || ""} ${reporter.last_name || ""}`.trim() ||
					reporter.email ||
					`ID ${reporter.id}`;

				const { subject, html } = buildRemovalItEmail({
					ticketNumber,
					scope,
					reporterName,
					reporterRole,
					teamName: pillarName,
					reason,
					users: targetUsers.map((u) => ({
						id: u.id,
						name:
							`${u.first_name || ""} ${u.last_name || ""}`.trim() || `#${u.id}`,
						email: u.email,
					})),
				});

				try {
					enqueueMail({ to: itEmail, subject, html });
					emailQueued = true;
					await prisma.membershipRemovalTicket.update({
						where: { id: ticket.id },
						data: { it_email_sent_at: new Date(), it_email_error: null },
					});
				} catch (mailErr: any) {
					logger.error(
						"[REMOVAL TICKET] Błąd kolejkowania maila do IT:",
						mailErr,
					);
					await prisma.membershipRemovalTicket.update({
						where: { id: ticket.id },
						data: { it_email_error: String(mailErr?.message || mailErr) },
					});
				}
			} else {
				logger.warn(
					"[REMOVAL TICKET] Brak IT_TICKET_EMAIL / IT_EMAIL w env — pominięto wysyłkę",
				);
			}

			return res.status(201).json({
				id: ticket.id,
				ticketNumber: ticket.ticket_number,
				scope: ticket.scope,
				status: ticket.status,
				emailQueued,
				itemsCount: ticket.items.length,
			});
		} catch (error) {
			logger.error("[REMOVAL TICKET POST] Błąd:", error);
			return res.status(500).json({ error: "Nie udało się utworzyć ticketa" });
		}
	},
);

// GET /api/my-team/removal-tickets
app.get(
	"/api/my-team/removal-tickets",
	authMiddleware,
	async (req: any, res) => {
		try {
			const reporterId = Number(req.user?.id);
			const privileged =
				isRemovalBoardOrAdmin(req.user?.role) ||
				isRemovalItOrAdmin(req.user?.role);

			const teamIdParam = req.query?.teamId ? Number(req.query.teamId) : null;
			const statusParam =
				typeof req.query?.status === "string" && req.query.status.trim()
					? req.query.status.trim()
					: null;

			const where: any = {};
			if (!privileged) where.reported_by_id = reporterId;
			if (teamIdParam && !Number.isNaN(teamIdParam))
				where.team_id = teamIdParam;
			if (statusParam) where.status = statusParam;

			const tickets = await prisma.membershipRemovalTicket.findMany({
				where,
				orderBy: { created_at: "desc" },
				take: 100,
				include: {
					items: true,
					team: { select: { id: true, name: true } },
					reported_by: {
						select: {
							id: true,
							first_name: true,
							last_name: true,
							email: true,
						},
					},
				},
			});

			return res.json({ tickets });
		} catch (error) {
			logger.error("[REMOVAL TICKET GET] Błąd:", error);
			return res.status(500).json({ error: "Nie udało się pobrać ticketów" });
		}
	},
);
app.post(
	"/api/my-team/attendance/remind",
	authMiddleware,
	async (req: any, res) => {
		try {
			const authUser = req.user;
			if (!authUser?.id) {
				return res.status(401).json({ error: "Brak autoryzacji" });
			}

			const teamId = Number(req.body?.teamId);
			const rawUserIds: unknown[] = Array.isArray(req.body?.userIds)
				? req.body.userIds
				: [];
			const userIds = Array.from(
				new Set(
					rawUserIds
						.map((id) => Number(id))
						.filter((id) => Number.isInteger(id) && id > 0),
				),
			);

			if (!Number.isInteger(teamId) || teamId <= 0 || userIds.length === 0) {
				return res.status(400).json({
					error: "Podaj poprawny teamId oraz niepustą tablicę userIds",
				});
			}

			const now = new Date();
			const rawYear = req.body?.year;
			const rawMonth = req.body?.month;

			const periodYear =
				rawYear !== undefined && rawYear !== null && rawYear !== ""
					? Number(rawYear)
					: now.getUTCFullYear();
			const periodMonth =
				rawMonth !== undefined && rawMonth !== null && rawMonth !== ""
					? Number(rawMonth)
					: now.getUTCMonth() + 1;

			if (
				!Number.isInteger(periodYear) ||
				periodYear < 2000 ||
				periodYear > 2100 ||
				!Number.isInteger(periodMonth) ||
				periodMonth < 1 ||
				periodMonth > 12
			) {
				return res.status(400).json({
					error: "Nieprawidłowy rok lub miesiąc okresu upomnienia",
				});
			}

			const [team, recipients] = await Promise.all([
				prisma.team.findUnique({
					where: { id: teamId },
					select: { id: true, name: true },
				}),
				prisma.user.findMany({
					where: { id: { in: userIds } },
					select: {
						id: true,
						email: true,
						first_name: true,
						last_name: true,
						attendance_percentage: true,
					},
				}),
			]);

			if (!team) {
				return res.status(404).json({ error: "Nie znaleziono zespołu" });
			}

			const roleLower = String(authUser.role || "").toLowerCase();
			const isPrivileged = roleLower === "admin" || roleLower === "board";
			if (!isPrivileged) {
				const membership = await prisma.teamMember.findFirst({
					where: {
						team_id: teamId,
						user_id: Number(authUser.id),
						is_leader: true,
					},
					select: { id: true },
				});
				if (!membership && roleLower !== "coordinator") {
					return res.status(403).json({ error: "Brak uprawnień" });
				}
			}

			const remindedById = Number(authUser.id);
			const insertedAt = new Date();

			await prisma.attendanceReminder.createMany({
				data: userIds.map((userId) => ({
					team_id: teamId,
					user_id: userId,
					period_year: periodYear,
					period_month: periodMonth,
					reminded_at: insertedAt,
					reminded_by: remindedById,
				})),
			});

			const grouped = await prisma.attendanceReminder.groupBy({
				by: ["user_id"],
				where: {
					team_id: teamId,
					period_year: periodYear,
					period_month: periodMonth,
					user_id: { in: userIds },
				},
				_count: { id: true },
				_max: { reminded_at: true },
			});

			const statsMap = new Map(
				grouped.map((row) => [
					row.user_id,
					{
						reminders_count: row._count.id,
						last_reminded_at: row._max.reminded_at
							? row._max.reminded_at.toISOString()
							: insertedAt.toISOString(),
					},
				]),
			);

			const periodLabel = `${String(periodMonth).padStart(2, "0")}.${periodYear}`;
			const teamName = team.name || `Zespół #${teamId}`;
			const panelUrl = `${process.env.APP_URL || "https://panel.silamlodych.pl"}/my-team`;

			let emailedCount = 0;
			let skippedNoEmail = 0;

			for (const recipient of recipients) {
				if (!recipient.email) {
					skippedNoEmail += 1;
					continue;
				}

				const memberName =
					[recipient.first_name, recipient.last_name]
						.filter(Boolean)
						.join(" ") || "Członku zespołu";
				const stat = statsMap.get(recipient.id);
				const attendancePercentage =
					recipient.attendance_percentage !== null &&
					recipient.attendance_percentage !== undefined
						? Number(recipient.attendance_percentage)
						: null;

				const mail = attendanceReminderEmail({
					memberName,
					teamName,
					periodLabel,
					remindersCount: stat?.reminders_count ?? 1,
					attendancePercentage:
						attendancePercentage !== null &&
						Number.isFinite(attendancePercentage)
							? attendancePercentage
							: null,
					panelUrl,
				});

				try {
					enqueueMail({
						to: recipient.email,
						subject: mail.subject,
						html: mail.html,
					});
					emailedCount += 1;
				} catch (mailError) {
					logger.error(
						"[ATTENDANCE REMIND] Błąd kolejkowania maila:",
						mailError,
					);
				}
			}

			const updated = userIds.map((userId) => {
				const stat = statsMap.get(userId);
				return {
					userId,
					reminders_count: stat?.reminders_count ?? 1,
					last_reminded_at: stat?.last_reminded_at ?? insertedAt.toISOString(),
				};
			});

			return res.json({
				ok: true,
				period: { year: periodYear, month: periodMonth },
				emailedCount,
				skippedNoEmail,
				updated,
			});
		} catch (error) {
			logger.error("[ATTENDANCE REMIND] Błąd:", error);
			return res.status(500).json({ error: "Nie udało się zapisać upomnień" });
		}
	},
);
// PATCH /api/my-team/removal-tickets/:id/items/:itemId
app.patch(
	"/api/my-team/removal-tickets/:id/items/:itemId",
	authMiddleware,
	async (req: any, res) => {
		try {
			if (
				!isRemovalBoardOrAdmin(req.user?.role) &&
				!isRemovalItOrAdmin(req.user?.role)
			) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const ticketId = Number(req.params.id);
			const itemId = Number(req.params.itemId);
			const actorId = Number(req.user?.id);

			const existing = await prisma.membershipRemovalTicketItem.findFirst({
				where: { id: itemId, ticket_id: ticketId },
			});
			if (!existing) {
				return res
					.status(404)
					.json({ error: "Nie znaleziono pozycji ticketa" });
			}

			const boolOrKeep = (v: unknown, fallback: boolean) =>
				typeof v === "boolean" ? v : fallback;

			const updatedItem = await prisma.membershipRemovalTicketItem.update({
				where: { id: itemId },
				data: {
					item_status:
						typeof req.body?.item_status === "string"
							? req.body.item_status
							: existing.item_status,
					removed_from_pillar: boolOrKeep(
						req.body?.removed_from_pillar,
						existing.removed_from_pillar,
					),
					removed_from_system: boolOrKeep(
						req.body?.removed_from_system,
						existing.removed_from_system,
					),
					removed_from_workspace: boolOrKeep(
						req.body?.removed_from_workspace,
						existing.removed_from_workspace,
					),
					removed_from_dues: boolOrKeep(
						req.body?.removed_from_dues,
						existing.removed_from_dues,
					),
					removed_from_attendance: boolOrKeep(
						req.body?.removed_from_attendance,
						existing.removed_from_attendance,
					),
					completed_by_id:
						req.body?.item_status === "done"
							? actorId
							: existing.completed_by_id,
					completed_at:
						req.body?.item_status === "done"
							? new Date()
							: existing.completed_at,
				},
			});

			const siblings = await prisma.membershipRemovalTicketItem.findMany({
				where: { ticket_id: ticketId },
				select: { item_status: true },
			});

			const allDone =
				siblings.length > 0 &&
				siblings.every(
					(s) => s.item_status === "done" || s.item_status === "skipped",
				);
			const anyProgress = siblings.some(
				(s) => s.item_status === "done" || s.item_status === "in_progress",
			);

			const nextTicketStatus = allDone
				? "resolved"
				: anyProgress
					? "in_progress"
					: "open";

			await prisma.membershipRemovalTicket.update({
				where: { id: ticketId },
				data: {
					status: nextTicketStatus,
					reviewed_by_id: actorId,
					resolved_at: allDone ? new Date() : null,
					it_notes:
						typeof req.body?.it_notes === "string"
							? req.body.it_notes
							: undefined,
				},
			});

			return res.json({ item: updatedItem, ticketStatus: nextTicketStatus });
		} catch (error) {
			logger.error("[REMOVAL TICKET PATCH] Błąd:", error);
			return res
				.status(500)
				.json({ error: "Nie udało się zaktualizować pozycji" });
		}
	},
);
app.put("/api/vacancies/:id", authMiddleware, async (req: any, res) => {
	try {
		const { id } = req.params;
		const {
			title,
			icon,
			description,
			responsibilities,
			requirements,
			nice_to_have,
			team,
			team_id,
			pillar,
			contact_person_id,
			status,
			recruitment_type,
			recruitment_deadline,
			recruitment_form_url,
			recruitment_messenger_contact,
			questions,
		} = req.body;

		const vacancy = await prisma.vacancy.update({
			where: { id: parseInt(id) },
			data: {
				title,
				icon,
				description,
				responsibilities: JSON.stringify(responsibilities || []),
				requirements: JSON.stringify(requirements || []),
				nice_to_have: JSON.stringify(nice_to_have || []),
				team,
				team_id,
				pillar,
				contact_person_id,
				status,
				recruitment_type,
				recruitment_deadline: recruitment_deadline
					? new Date(recruitment_deadline)
					: null,
				recruitment_form_url,
				recruitment_messenger_contact,
				updated_at: new Date(),
			},
		});

		if (questions) {
			await prisma.vacancyQuestion.deleteMany({
				where: { vacancy_id: parseInt(id) },
			});
			await prisma.vacancyQuestion.createMany({
				data: questions.map((q: any) => ({
					vacancy_id: parseInt(id),
					question: q.question,
					type: q.type || "text",
					required: q.required || false,
					options: q.options ? JSON.stringify(q.options) : null,
					order: q.order || 0,
				})),
			});
		}

		res.json(vacancy);
	} catch (error) {
		res.status(500).json({ error: "Nie udało się zaktualizować wakatu" });
	}
});

app.delete("/api/vacancies/:id", authMiddleware, async (req: any, res) => {
	try {
		const { id } = req.params;

		await prisma.vacancy.update({
			where: { id: parseInt(id) },
			data: { is_active: false },
		});

		res.status(204).send();
	} catch (error) {
		res.status(500).json({ error: "Nie udało się usunąć wakatu" });
	}
});

app.post("/api/vacancies/:id/apply", authMiddleware, async (req: any, res) => {
	try {
		const { id } = req.params;
		const userId = req.user?.id;
		const { message, answers } = req.body;

		if (!userId) {
			return res.status(401).json({ error: "Brak autoryzacji" });
		}

		const vacancy = await prisma.vacancy.findUnique({
			where: {
				id: parseInt(id),
				is_active: true,
			},
		});

		if (!vacancy) {
			return res.status(404).json({ error: "Nie znaleziono wakatu" });
		}

		const existingApplication = await prisma.vacancyApplication.findFirst({
			where: {
				vacancy_id: parseInt(id),
				user_id: userId,
			},
		});

		if (existingApplication) {
			return res.status(400).json({
				error: "Już zgłosiłeś się na to stanowisko",
			});
		}

		const application = await prisma.vacancyApplication.create({
			data: {
				vacancy_id: parseInt(id),
				user_id: userId,
				message: message || null,
				status: "pending",
			},
		});

		if (answers && Object.keys(answers).length > 0) {
			const questions = await prisma.vacancyQuestion.findMany({
				where: {
					vacancy_id: parseInt(id),
				},
				select: {
					id: true,
				},
			});

			const questionIds = questions.map((q: { id: number }) => q.id);

			const validAnswers = Object.entries(answers)
				.filter(([questionId]) => questionIds.includes(parseInt(questionId)))
				.map(([questionId, answer]) => ({
					application_id: application.id,
					question_id: parseInt(questionId),
					answer: answer as string,
				}));

			if (validAnswers.length > 0) {
				await prisma.vacancyAnswer.createMany({
					data: validAnswers,
				});
			}
		}

		res.status(201).json({
			id: application.id.toString(),
			vacancyId: application.vacancy_id.toString(),
			userId: application.user_id.toString(),
			message: application.message,
			status: application.status,
			appliedAt: new Date().toISOString().split("T")[0],
		});
	} catch (error) {
		res.status(500).json({
			error: "Nie udało się zgłosić na wakat",
			details: error instanceof Error ? error.message : "Nieznany błąd",
		});
	}
});

app.get(
	"/api/vacancies/:id/check-application",
	authMiddleware,
	async (req: any, res) => {
		try {
			const { id } = req.params;
			const userId = req.user?.id;

			if (!userId) {
				return res.status(401).json({ error: "Brak autoryzacji" });
			}

			const application = await prisma.vacancyApplication.findFirst({
				where: {
					vacancy_id: parseInt(id),
					user_id: userId,
				},
			});

			res.json({
				hasApplied: !!application,
				applicationId: application?.id?.toString() || null,
			});
		} catch (error) {
			res.status(500).json({ error: "Nie udało się sprawdzić zgłoszenia" });
		}
	},
);

app.delete(
	"/api/dashboard/notifications/:id",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userId = req.user?.id;
			const id = parseInt(req.params.id);

			if (!userId) {
				return res.status(401).json({ error: "Brak autoryzacji" });
			}

			const result = await prisma.notification.deleteMany({
				where: { id: id, user_id: userId },
			});

			if (result.count === 0) {
				return res.status(404).json({ error: "Nie znaleziono powiadomienia" });
			}

			res.status(200).json({ message: "Usunięto powiadomienie" });
		} catch (error) {
			res.status(500).json({ error: "Nie udało się usunąć" });
		}
	},
);

app.get("/api/structure", authMiddleware, async (req: any, res) => {
	try {
		const teams = await prisma.team.findMany({
			select: {
				id: true,
				name: true,
				description: true,
				parent_id: true,
				email: true,
			},
		});

		const teamMembers = await prisma.teamMember.findMany({
			select: {
				id: true,
				team_id: true,
				user_id: true,
				role: true,
				is_leader: true,
				created_at: true,
				team: { select: { id: true, name: true } },
				user: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
						email: true,
						phone: true,
						province: true,
						functional_role: true,
						boardMember: {
							select: {
								role_title: true,
								responsibilities: true,
							},
						},
					},
				},
			},
		});

		const FILAR_NAMES = [
			"Filar Projektowy",
			"Filar Konferencyjny",
			"Filar Rzeczniczy",
			"Filar Symulacyjny",
		];

		const ALL_MEMBERS_TEAMS = [
			"Zarząd",
			"Siła Młodych",
			"Komisja Rewizyjna",
			"Sąd Koleżeński",
			"Social Media",
		];

		const peopleByTeam: Record<number, any[]> = {};

		teamMembers.forEach((tm: any) => {
			if (!peopleByTeam[tm.team_id]) {
				peopleByTeam[tm.team_id] = [];
			}

			const teamName = tm.team?.name || "";

			let shouldShow = true;

			if (ALL_MEMBERS_TEAMS.includes(teamName)) {
				shouldShow = true;
			} else if (FILAR_NAMES.includes(teamName)) {
				shouldShow = tm.is_leader === true;
			}

			if (shouldShow) {
				peopleByTeam[tm.team_id].push({
					id: tm.user.id.toString(),
					firstName: tm.user.first_name,
					lastName: tm.user.last_name,
					role: tm.role || tm.user.functional_role || "Członek",
					email: tm.user.email || "",
					phone: tm.user.phone || undefined,
					province: tm.user.province || undefined,
					is_leader: tm.is_leader || false,
					responsibilities: tm.user.boardMember?.responsibilities || null,
					boardRoleTitle: tm.user.boardMember?.role_title || null,
				});
			}
		});

		const teamMap: Record<number, any> = {};
		teams.forEach((team: any) => {
			const sortedPeople = (peopleByTeam[team.id] || []).sort(
				(a: any, b: any) => {
					if (a.is_leader && !b.is_leader) return -1;
					if (!a.is_leader && b.is_leader) return 1;
					return a.lastName.localeCompare(b.lastName);
				},
			);

			teamMap[team.id] = {
				id: `team-${team.id}`,
				name: team.name,
				role:
					team.name === "Siła Młodych" ? "Struktura organizacyjna" : "Zespół",
				icon: getIconForTeam(team.name),
				description: team.description || "",
				status: "active",
				email: team.email || null,
				children: [],
				people: sortedPeople,
			};
		});

		const rootTeams: any[] = [];
		teams.forEach((team: any) => {
			const node = teamMap[team.id];
			if (team.parent_id && teamMap[team.parent_id]) {
				teamMap[team.parent_id].children.push(node);
			} else {
				rootTeams.push(node);
			}
		});

		const mainTeam = rootTeams.find((t) => t.name === "Siła Młodych");

		let structure;
		if (mainTeam) {
			structure = mainTeam;
		} else {
			structure = {
				id: "organization",
				name: "Siła Młodych",
				role: "Struktura organizacyjna",
				icon: "Users",
				description: "Organizacja młodzieżowa",
				status: "active",
				children: rootTeams,
				people: [],
			};
		}

		res.json(structure);
	} catch (error) {
		res.status(500).json({ error: "Nie udało się pobrać struktury" });
	}
});
app.use("/api", memberRoutes);
app.use("/api/contributions", contributionRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api", systemIdeaRoutes);
app.use("/api", grantRoutes);
app.get("/api/profile", authMiddleware, async (req: any, res) => {
	try {
		const userId = req.user?.id;

		if (!userId) {
			return res.status(401).json({ error: "Brak autoryzacji" });
		}

		const user = await prisma.user.findUnique({
			where: { id: parseInt(userId, 10) },
			include: {
				roles: true,
				team_members: {
					include: { team: true },
				},
				onboarding_data: { orderBy: { created_at: "desc" }, take: 1 },
			},
		});

		if (!user) {
			return res.status(404).json({ error: "Użytkownik nie znaleziony" });
		}

		const isLeader = user.team_members.some((tm: any) => tm.is_leader === true);

		const leaderTeam = user.team_members.find(
			(tm: any) => tm.is_leader === true,
		);
		const primaryMembership = leaderTeam || user.team_members?.[0] || null;
		const teamName = primaryMembership?.team?.name || null;
		const teamId = primaryMembership?.team_id?.toString() || null;

		const teamIds = Array.from(
			new Set(
				user.team_members
					.map((tm: any) => tm.team_id)
					.filter((id: any) => id !== null && id !== undefined)
					.map((id: any) => String(id)),
			),
		);

		let pillarName = null;
		let pillarId = null;

		if (leaderTeam?.team?.name?.includes("Filar")) {
			pillarName = leaderTeam.team.name.replace("Filar ", "").trim();
			pillarId = leaderTeam.team_id?.toString() || null;
		}

		const pillarList = user.pillars
			? user.pillars.split(", ").filter(Boolean)
			: [];
		const pillar = pillarList.length > 0 ? pillarList[0] : null;

		const coordinatorPillars = user.team_members
			.filter(
				(tm: any) => tm.is_leader === true && tm.team?.name?.includes("Filar"),
			)
			.map((tm: any) => tm.team?.name?.replace("Filar ", ""))
			.filter(Boolean);

		const teams = user.team_members
			.map((tm: any) => tm.team?.name)
			.filter(Boolean);
		const teamString =
			teams.length > 0 ? teams.join(", ") : user.team || "Brak zespołu";

		const onboarding = user.onboarding_data?.[0] || {};

		const profile = {
			id: user.id.toString(),
			firstName: user.first_name,
			lastName: user.last_name,
			role: mapRoleId(user.role_id),
			function: user.functional_role || "Członek",
			team: teamString,
			teams,
			teamIds,
			pillar: pillar,
			pillars: pillarList,
			coordinatorPillars: coordinatorPillars,
			province: user.province || "Brak danych",
			status: user.status || "active",
			email: user.email || "",
			phone: user.phone || undefined,
			joinDate:
				user.join_date?.toISOString().split("T")[0] ||
				user.created_at.toISOString().split("T")[0],
			isTrial: !!user.is_trial,
			currentTasks: [],
			projects: [],
			developmentAreas: onboarding.development_areas
				? JSON.parse(onboarding.development_areas)
				: [],
			skills: onboarding.skills ? JSON.parse(onboarding.skills) : [],
			availability: onboarding.availability || "Nie ustawiono",
			description: onboarding.description || "",
			contacts: {
				salaContacts: onboarding.sala_contacts
					? JSON.parse(onboarding.sala_contacts)
					: [],
				mpContacts: onboarding.mp_contacts
					? JSON.parse(onboarding.mp_contacts)
					: [],
				institutionContacts: onboarding.institution_contacts
					? JSON.parse(onboarding.institution_contacts)
					: [],
				otherContacts: onboarding.other_contacts
					? JSON.parse(onboarding.other_contacts)
					: [],
			},
			contributionInfo: { arrears: 0, status: "paid" },
			leave: { isOnLeave: false, history: [] },

			isLeader: isLeader,
			isTeamCoordinator: isLeader,
			isPillarCoordinator: isLeader,
			teamName: teamName,
			pillarName: pillarName,
			teamId: teamId,
			pillarId: pillarId,
		};

		res.json(profile);
	} catch (error) {
		res.status(500).json({ error: "Nie udało się pobrać profilu" });
	}
});

app.get("/api/leaves", authMiddleware, async (req: any, res) => {
	try {
		const userId = req.user?.id;
		const userRole = req.user?.role;
		const userTeam = req.user?.team;

		const leaves = await prisma.leave.findMany({
			include: {
				user: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
						email: true,
						team: true,
						team_members: {
							include: {
								team: true,
							},
						},
					},
				},
				comments: {
					include: {
						author: {
							select: {
								id: true,
								first_name: true,
								last_name: true,
							},
						},
					},
				},
			},
			orderBy: {
				created_at: "desc",
			},
		});

		const mappedLeaves = leaves
			.map((leave: any) => {
				const user = leave.user;
				const userName = user
					? `${user.first_name || ""} ${user.last_name || ""}`.trim()
					: "Nieznany";

				let canView = false;
				if (userRole === "board" || userRole === "admin") {
					canView = true;
				} else if (userRole === "coordinator") {
					canView =
						user?.team === userTeam ||
						leave.affected_teams?.includes(userTeam) ||
						userId === leave.user_id;
				} else {
					canView = userId === leave.user_id;
				}

				if (!canView) return null;

				const teams =
					user?.team_members?.map((tm: any) => tm.team?.name).filter(Boolean) ||
					[];

				const userTeamName =
					teams.length > 0 ? teams.join(", ") : user?.team || "Brak zespołu";

				return {
					id: leave.id.toString(),
					userId: leave.user_id.toString(),
					userName: userName,
					userTeam: userTeamName,
					type: leave.type || "vacation",
					scope: leave.scope || "all",
					affectedTeams: leave.affected_teams
						? JSON.parse(leave.affected_teams)
						: [],
					startDate: leave.start_date.toISOString().split("T")[0],
					endDate: leave.end_date.toISOString().split("T")[0],
					reason: leave.reason || "",
					reasonVisibility: leave.reason_visibility || "private",
					status: leave.status || "pending",
					createdAt: leave.created_at.toISOString(),
					approvedBy: leave.approved_by || undefined,
					approvedAt: leave.approved_at?.toISOString(),
					attachments: leave.attachments ? JSON.parse(leave.attachments) : [],
					comments:
						leave.comments?.map((c: any) => ({
							id: c.id.toString(),
							author: c.author
								? `${c.author.first_name || ""} ${c.author.last_name || ""}`.trim()
								: "Nieznany",
							content: c.content,
							createdAt: c.created_at.toISOString(),
						})) || [],
				};
			})
			.filter(Boolean);

		res.json(mappedLeaves);
	} catch (error) {
		res.status(500).json({ error: "Nie udało się pobrać urlopów" });
	}
});

app.post("/api/leaves", authMiddleware, async (req: any, res) => {
	try {
		const userId = req.user?.id;
		if (!userId) return res.status(401).json({ error: "Brak autoryzacji" });

		const {
			type,
			scope,
			affectedTeams,
			startDate,
			endDate,
			reason,
			reasonVisibility,
			attachments,
		} = req.body;

		if (!startDate || !endDate) {
			return res
				.status(400)
				.json({ error: "Data rozpoczęcia i zakończenia są wymagane" });
		}

		const user = await prisma.user.findUnique({
			where: { id: userId },
			select: {
				first_name: true,
				last_name: true,
				team: true,
				team_members: {
					include: {
						team: true,
					},
				},
			},
		});

		const teams =
			user?.team_members?.map((tm: any) => tm.team?.name).filter(Boolean) || [];
		const userTeam =
			teams.length > 0 ? teams.join(", ") : user?.team || "Brak zespołu";

		const leave = await prisma.leave.create({
			data: {
				user_id: userId,
				type: type || "vacation",
				scope: scope || "all",
				affected_teams: affectedTeams ? JSON.stringify(affectedTeams) : null,
				start_date: new Date(startDate),
				end_date: new Date(endDate),
				reason: reason || "",
				reason_visibility: reasonVisibility || "private",
				status: "pending",
				attachments: attachments ? JSON.stringify(attachments) : null,
			},
		});

		const userName = user
			? `${user.first_name || ""} ${user.last_name || ""}`.trim()
			: "Nieznany";

		const boardMember = await prisma.user.findFirst({
			where: {
				role_id: 2,
			},
			select: { id: true },
			orderBy: { id: "asc" },
		});

		if (boardMember) {
			const existing = await prisma.notification.findFirst({
				where: {
					user_id: boardMember.id,
					message: `Użytkownik ${userName} zgłosił urlop od ${new Date(startDate).toLocaleDateString("pl-PL")} do ${new Date(endDate).toLocaleDateString("pl-PL")}`,
					created_at: {
						gte: new Date(Date.now() - 60000),
					},
				},
			});

			if (!existing) {
				await prisma.notification.create({
					data: {
						user_id: boardMember.id,
						title: "Nowy wniosek urlopowy",
						message: `Użytkownik ${userName} zgłosił urlop od ${new Date(startDate).toLocaleDateString("pl-PL")} do ${new Date(endDate).toLocaleDateString("pl-PL")}`,
						type: "info",
						read: false,
						link: `/leave`,
						target: "board",
						created_at: new Date(),
					},
				});
			}
		}

		res.status(201).json({
			id: leave.id.toString(),
			userId: leave.user_id.toString(),
			userName: userName,
			userTeam: userTeam,
			type: leave.type,
			scope: leave.scope,
			affectedTeams: leave.affected_teams
				? JSON.parse(leave.affected_teams)
				: [],
			startDate: leave.start_date.toISOString().split("T")[0],
			endDate: leave.end_date.toISOString().split("T")[0],
			reason: leave.reason || "",
			reasonVisibility: leave.reason_visibility,
			status: leave.status,
			createdAt: leave.created_at.toISOString(),
			approvedBy: leave.approved_by || undefined,
			approvedAt: leave.approved_at?.toISOString(),
			attachments: leave.attachments ? JSON.parse(leave.attachments) : [],
			comments: [],
		});
	} catch (error) {
		res.status(500).json({ error: "Nie udało się utworzyć wniosku" });
	}
});

app.put("/api/leaves/:id", authMiddleware, async (req: any, res) => {
	try {
		const userId = req.user?.id;
		const userRole = req.user?.role;
		const leaveId = parseInt(req.params.id);

		if (!userId) return res.status(401).json({ error: "Brak autoryzacji" });

		const existingLeave = await prisma.leave.findUnique({
			where: { id: leaveId },
			include: { user: true },
		});

		if (!existingLeave) {
			return res.status(404).json({ error: "Nie znaleziono wniosku" });
		}

		const canApprove =
			userRole === "admin" || userRole === "board" || userRole === "Zarząd";

		if (!canApprove) {
			return res.status(403).json({
				error:
					"Tylko Admin lub Zarząd może zatwierdzać lub odrzucać wnioski urlopowe",
			});
		}

		const currentUser = await prisma.user.findUnique({
			where: { id: userId },
			select: {
				first_name: true,
				last_name: true,
			},
		});

		const {
			type,
			scope,
			affectedTeams,
			startDate,
			endDate,
			reason,
			reasonVisibility,
			attachments,
			status,
		} = req.body;

		if (
			status &&
			(status === "approved" || status === "rejected" || status === "cancelled")
		) {
			if (!canApprove) {
				return res.status(403).json({
					error:
						"Tylko Admin lub Zarząd może zatwierdzać, odrzucać lub anulować wnioski",
				});
			}
		}

		const leave = await prisma.leave.update({
			where: { id: leaveId },
			data: {
				type: type || existingLeave.type,
				scope: scope || existingLeave.scope,
				affected_teams: affectedTeams
					? JSON.stringify(affectedTeams)
					: existingLeave.affected_teams,
				start_date: startDate ? new Date(startDate) : existingLeave.start_date,
				end_date: endDate ? new Date(endDate) : existingLeave.end_date,
				reason: reason !== undefined ? reason : existingLeave.reason,
				reason_visibility: reasonVisibility || existingLeave.reason_visibility,
				attachments: attachments
					? JSON.stringify(attachments)
					: existingLeave.attachments,
				status: status || existingLeave.status,
				...(status === "approved" ||
				status === "rejected" ||
				status === "cancelled"
					? {
							approved_by:
								`${currentUser?.first_name || ""} ${currentUser?.last_name || ""}`.trim() ||
								"Nieznany",
							approved_at: new Date(),
						}
					: {}),
			},
			include: { user: true },
		});

		if (status === "cancelled") {
			const userName =
				`${currentUser?.first_name || ""} ${currentUser?.last_name || ""}`.trim() ||
				"Nieznany";

			await prisma.notification.create({
				data: {
					user_id: existingLeave.user_id,
					title: "Urlop anulowany",
					message: `Twój urlop (${new Date(existingLeave.start_date).toLocaleDateString("pl-PL")} - ${new Date(existingLeave.end_date).toLocaleDateString("pl-PL")}) został anulowany przez ${userName}`,
					type: "warning",
					read: false,
					link: `/leave`,
					target: "all",
					created_at: new Date(),
				},
			});
		} else if (status === "approved" || status === "rejected") {
			const statusText = status === "approved" ? "zaakceptowany" : "odrzucony";
			const userName =
				`${currentUser?.first_name || ""} ${currentUser?.last_name || ""}`.trim() ||
				"Nieznany";

			await prisma.notification.create({
				data: {
					user_id: existingLeave.user_id,
					title:
						status === "approved"
							? "Wniosek zaakceptowany"
							: "Wniosek odrzucony",
					message: `Twój wniosek urlopowy został ${statusText} przez ${userName}`,
					type: status === "approved" ? "success" : "warning",
					read: false,
					link: `/leave`,
					target: "all",
					created_at: new Date(),
				},
			});
		}

		// 📧 Mail do właściciela wniosku o decyzji
		try {
			if (
				(status === "approved" ||
					status === "rejected" ||
					status === "cancelled") &&
				existingLeave.user?.email
			) {
				const { subject, html } = leaveDecisionEmail({
					memberName: existingLeave.user.first_name || "Członku",
					startDate: new Date(existingLeave.start_date).toLocaleDateString(
						"pl-PL",
					),
					endDate: new Date(existingLeave.end_date).toLocaleDateString("pl-PL"),
					status: status as "approved" | "rejected" | "cancelled",
					reviewerName:
						`${currentUser?.first_name || ""} ${currentUser?.last_name || ""}`.trim() ||
						"Zarząd",
					comment: req.body.comment || req.body.review_comment,
				});

				enqueueMail({
					to: existingLeave.user.email,
					subject,
					html,
				});
			}
		} catch (mailError) {
			logger.error("[LEAVES] Błąd wysyłki maila:", mailError);
		}

		const userEmail = req.user?.email || "Nieznany";

		try {
			await prisma.systemLog.create({
				data: {
					user_id: req.user?.id || 0,
					user_name: userEmail,
					user_role: req.user?.role || "unknown",
					action_type: "UPDATE",
					category: "LEAVE",
					endpoint: req.originalUrl || req.url,
					method: req.method,
					entity_id: req.params.id,
					entity_name:
						`Urlop ${leave.user?.first_name || ""} ${leave.user?.last_name || ""}`.trim(),
					changes: JSON.stringify({
						status: status || existingLeave.status,
						startDate: leave.start_date?.toISOString().split("T")[0],
						endDate: leave.end_date?.toISOString().split("T")[0],
						affectedTeams: leave.affected_teams
							? JSON.parse(leave.affected_teams)
							: [],
					}),
					ip_address:
						req.headers["x-forwarded-for"] || req.socket?.remoteAddress || null,
					user_agent: req.headers["user-agent"] || null,
					status: "success",
				},
			});
		} catch (logError) {
			logger.error("âťŚ Błąd zapisu logu:", logError);
		}

		res.json(leave);
	} catch (error) {
		logger.error("âťŚ Błąd aktualizacji wniosku:", error);
		res.status(500).json({ error: "Nie udało się zaktualizować wniosku" });
	}
});

app.delete("/api/leaves/:id", authMiddleware, async (req: any, res) => {
	try {
		const userId = req.user?.id;
		const userRole = req.user?.role;
		const leaveId = parseInt(req.params.id, 10);
		const userEmail = req.user?.email || "Nieznany";

		if (Number.isNaN(leaveId)) {
			return res.status(400).json({ error: "Nieprawidłowe ID wniosku" });
		}

		const existingLeave = await prisma.leave.findUnique({
			where: { id: leaveId },
			include: { user: true },
		});

		if (!existingLeave) {
			return res.status(404).json({ error: "Nie znaleziono wniosku" });
		}

		if (
			userRole !== "admin" &&
			userRole !== "board" &&
			userRole !== "Zarząd" &&
			existingLeave.user_id !== userId
		) {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		await prisma.leave.delete({ where: { id: leaveId } });

		try {
			await prisma.systemLog.create({
				data: {
					user_id: req.user?.id || 0,
					user_name: userEmail,
					user_role: req.user?.role || "unknown",
					action_type: "DELETE",
					category: "LEAVE",
					endpoint: req.originalUrl || req.url,
					method: req.method,
					entity_id: req.params.id,
					entity_name:
						`Urlop ${existingLeave.user?.first_name || ""} ${existingLeave.user?.last_name || ""}`.trim(),
					changes: JSON.stringify({
						startDate: existingLeave.start_date?.toISOString().split("T")[0],
						endDate: existingLeave.end_date?.toISOString().split("T")[0],
						status: existingLeave.status,
					}),
					ip_address:
						req.headers["x-forwarded-for"] || req.socket?.remoteAddress || null,
					user_agent: req.headers["user-agent"] || null,
					status: "success",
				},
			});
		} catch (logError) {
			logger.error("Błąd zapisu logu:", logError);
		}

		return res.status(200).json({
			success: true,
			message: "Wniosek urlopowy usunięty",
			id: leaveId,
		});
	} catch (error) {
		return res.status(500).json({
			error: "Nie udało się usunąć wniosku",
			details: error instanceof Error ? error.message : "Unknown error",
		});
	}
});

app.get("/api/leaves/status", authMiddleware, async (req: any, res) => {
	try {
		const userId = req.user?.id;
		if (!userId) return res.status(401).json({ error: "Brak autoryzacji" });

		const today = new Date();
		today.setHours(0, 0, 0, 0);

		const activeLeave = await prisma.leave.findFirst({
			where: {
				user_id: userId,
				status: "approved",
				start_date: { lte: today },
				end_date: { gte: today },
			},
		});

		res.json({
			onLeave: !!activeLeave,
			endDate: activeLeave?.end_date?.toISOString().split("T")[0],
		});
	} catch (error) {
		res.status(500).json({ error: "Nie udało się sprawdzić statusu urlopu" });
	}
});

app.get("/api/leaves/status/:userId", authMiddleware, async (req: any, res) => {
	try {
		const userId = parseInt(req.params.userId);
		if (!userId) return res.status(400).json({ error: "Brak ID użytkownika" });

		const currentUserRole = req.user?.role;
		if (currentUserRole !== "admin" && currentUserRole !== "coordinator") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const today = new Date();
		today.setHours(0, 0, 0, 0);

		const activeLeave = await prisma.leave.findFirst({
			where: {
				user_id: userId,
				status: "approved",
				start_date: { lte: today },
				end_date: { gte: today },
			},
		});

		res.json({
			onLeave: !!activeLeave,
			endDate: activeLeave?.end_date?.toISOString().split("T")[0],
		});
	} catch (error) {
		res.status(500).json({ error: "Nie udało się sprawdzić statusu urlopu" });
	}
});

app.put("/api/profile", authMiddleware, async (req: any, res) => {
	try {
		const userId = req.user?.id;
		if (!userId) return res.status(401).json({ error: "Brak autoryzacji" });

		const {
			firstName,
			lastName,
			province,
			description,
			skills,
			developmentAreas,
			availability,
			phone,
		} = req.body;

		await prisma.user.update({
			where: { id: userId },
			data: { first_name: firstName, last_name: lastName, province, phone },
		});

		const existing = await prisma.onboarding_data.findFirst({
			where: { user_id: userId },
			orderBy: { created_at: "desc" },
		});

		if (existing) {
			await prisma.onboarding_data.update({
				where: { id: existing.id },
				data: {
					description,
					skills: JSON.stringify(skills),
					development_areas: JSON.stringify(developmentAreas),
					availability,
				},
			});
		}

		res.json({ success: true, message: "Profil zaktualizowany" });
	} catch (error) {
		res.status(500).json({ error: "Nie udało się zaktualizować profilu" });
	}
});

app.post("/api/profile/skills", authMiddleware, async (req: any, res) => {
	try {
		const userId = req.user?.id;
		const { skill } = req.body;

		const onboarding = await prisma.onboarding_data.findFirst({
			where: { user_id: userId },
			orderBy: { created_at: "desc" },
		});
		const skills = onboarding?.skills ? JSON.parse(onboarding.skills) : [];
		if (!skills.includes(skill)) skills.push(skill);

		await prisma.onboarding_data.update({
			where: { id: onboarding!.id },
			data: { skills: JSON.stringify(skills) },
		});

		res.json({ success: true, skills });
	} catch (error) {
		res.status(500).json({ error: "Nie udało się dodać umiejętności" });
	}
});

app.delete(
	"/api/profile/skills/:skill",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userId = req.user?.id;
			const skillToRemove = decodeURIComponent(req.params.skill);

			const onboarding = await prisma.onboarding_data.findFirst({
				where: { user_id: userId },
				orderBy: { created_at: "desc" },
			});
			const skills = onboarding?.skills ? JSON.parse(onboarding.skills) : [];
			const updatedSkills = skills.filter((s: string) => s !== skillToRemove);

			await prisma.onboarding_data.update({
				where: { id: onboarding!.id },
				data: { skills: JSON.stringify(updatedSkills) },
			});

			res.json({ success: true, skills: updatedSkills });
		} catch (error) {
			res.status(500).json({ error: "Nie udało się usunąć umiejętności" });
		}
	},
);
app.use("/api/calendar", calendarRoutes);

app.use(
	(
		err: any,
		req: express.Request,
		res: express.Response,
		next: express.NextFunction,
	) => {
		console.error(" Błąd:", err);

		if (res.headersSent) {
			console.warn(" Odpowiedź już została wysłana - pomijam handler błędów");
			return next(err);
		}

		if (err instanceof multer.MulterError) {
			if (err.message.includes("File too large")) {
				return res
					.status(400)
					.json({ error: "Plik jest za duży. Maksymalny rozmiar: 10MB" });
			}
			if (err.message.includes("too many files")) {
				return res.status(400).json({ error: "Maksymalnie 5 plików na raz" });
			}
			if (err.message.includes("Unexpected field")) {
				return res
					.status(400)
					.json({ error: "Nieoczekiwany plik. Sprawdź nazwę pola (files)" });
			}
			return res.status(400).json({ error: err.message });
		}

		if (err.message && err.message.includes("Niedozwolony typ pliku")) {
			return res.status(400).json({ error: err.message });
		}

		try {
			if (!res.headersSent) {
				const statusCode = err.statusCode || 500;
				const message = err.message || "Wewnętrzny błąd serwera";
				res.status(statusCode).json({ error: message });
			}
		} catch (e) {
			console.error(" Krytyczny błąd w handlerze błędów:", e);

			if (!res.headersSent) {
				res.statusCode = 500;
				res.setHeader("Content-Type", "application/json");
				res.end(JSON.stringify({ error: "Wewnętrzny błąd serwera" }));
			}
		}
	},
);

app.get("/api/social/members", authMiddleware, async (req: any, res) => {
	try {
		const members = await prisma.socialMediaMember.findMany({
			include: {
				user: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
						email: true,
						phone: true,
						province: true,
						team: true,
						functional_role: true,
						status: true,
					},
				},
			},
		});

		const formattedMembers = members.map((m: any) => ({
			id: m.id.toString(),
			user_id: m.user_id.toString(),
			firstName: m.user.first_name,
			lastName: m.user.last_name,
			role: m.role,
			email: m.user.email,
			phone: m.user.phone || "",
			province: m.user.province || "",
			team: m.user.team || "",
			joinDate: m.created_at.toISOString().split("T")[0],
			status: m.user.status,
		}));

		res.json(formattedMembers);
	} catch (error) {
		res.status(500).json({ error: "Nie udało się pobrać członków" });
	}
});

app.get("/api/social/creators", authMiddleware, async (req: any, res) => {
	try {
		const creators = await prisma.socialMediaCreator.findMany({
			include: {
				user: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
						email: true,
						phone: true,
						province: true,
						team: true,
					},
				},
			},
		});

		const formattedCreators = creators.map((c: any) => ({
			id: c.id.toString(),
			user_id: c.user_id.toString(),
			firstName: c.user.first_name,
			lastName: c.user.last_name,
			email: c.user.email,
			phone: c.user.phone || "",
			province: c.user.province || "",
			team: c.user.team || "",
			availability: c.availability || "",
			experience: c.experience || "none",
			topics: c.topics ? JSON.parse(c.topics) : [],
			active: c.is_active,
		}));

		res.json(formattedCreators);
	} catch (error) {
		res.status(500).json({
			error: "Nie udało się pobrać twórców",
			details: error instanceof Error ? error.message : "Unknown error",
		});
	}
});

app.post("/api/social/creators", authMiddleware, async (req: any, res) => {
	try {
		const { user_id, availability, experience, topics } = req.body;

		const user = await prisma.user.findUnique({
			where: { id: parseInt(user_id) },
		});

		if (!user) {
			return res.status(404).json({ error: "Użytkownik nie istnieje" });
		}

		const existingCreator = await prisma.socialMediaCreator.findUnique({
			where: { user_id: parseInt(user_id) },
		});

		if (existingCreator) {
			return res.status(400).json({ error: "Ten użytkownik już jest twórcą" });
		}

		const creator = await prisma.socialMediaCreator.create({
			data: {
				user_id: parseInt(user_id),
				availability: availability,
				experience: experience || "none",
				topics: JSON.stringify(topics || []),
				is_active: true,
			},
			include: {
				user: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
						email: true,
						phone: true,
						province: true,
						team: true,
					},
				},
			},
		});

		const formattedCreator = {
			id: creator.id.toString(),
			user_id: creator.user_id.toString(),
			firstName: creator.user.first_name,
			lastName: creator.user.last_name,
			email: creator.user.email,
			phone: creator.user.phone || "",
			province: creator.user.province || "",
			team: creator.user.team || "",
			availability: creator.availability || "",
			experience: creator.experience || "none",
			topics: creator.topics || [],
			active: true,
		};

		res.status(201).json(formattedCreator);
	} catch (error) {
		res.status(500).json({ error: "Nie udało się dodać twórcy" });
	}
});

app.get("/api/social/publications", authMiddleware, async (req: any, res) => {
	try {
		const publications = await prisma.publication.findMany({
			include: {
				responsible: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
					},
				},
			},
			orderBy: {
				created_at: "desc",
			},
		});

		const formattedPublications = publications.map((p: any) => ({
			id: p.id.toString(),
			title: p.title,
			platform: p.platform,
			type: p.type,
			responsible: p.responsible
				? `${p.responsible.first_name} ${p.responsible.last_name}`
				: "Nieprzypisany",
			dueDate: p.due_date.toISOString().split("T")[0],
			status: p.status,
			description: p.description || "",
			createdAt: p.created_at.toISOString(),
		}));

		res.json(formattedPublications);
	} catch (error) {
		res.status(500).json({ error: "Nie udało się pobrać publikacji" });
	}
});

app.get("/api/social/materials", authMiddleware, async (req: any, res) => {
	try {
		const materials = await prisma.material.findMany({
			include: {
				responsible: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
					},
				},
			},
			orderBy: {
				created_at: "desc",
			},
		});

		const formattedMaterials = materials.map((m: any) => ({
			id: m.id.toString(),
			name: m.name,
			description: m.description || "",
			responsible: m.responsible
				? `${m.responsible.first_name} ${m.responsible.last_name}`
				: "Nieprzypisany",
			deadline: m.deadline.toISOString().split("T")[0],
			priority: m.priority,
			stage: m.stage,
			createdAt: m.created_at.toISOString(),
		}));

		res.json(formattedMaterials);
	} catch (error) {
		res.status(500).json({ error: "Nie udało się pobrać materiałów" });
	}
});

app.get("/api/social/tasks", authMiddleware, async (req: any, res) => {
	try {
		const tasks = await prisma.socialTask.findMany({
			include: {
				responsible: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
					},
				},
			},
			orderBy: {
				created_at: "desc",
			},
		});

		const formattedTasks = tasks.map((t: any) => ({
			id: t.id.toString(),
			name: t.name,
			description: t.description || "",
			responsible: t.responsible
				? `${t.responsible.first_name} ${t.responsible.last_name}`
				: "Nieprzypisany",
			deadline: t.deadline.toISOString().split("T")[0],
			status: t.status,
			createdAt: t.created_at.toISOString(),
		}));

		res.json(formattedTasks);
	} catch (error) {
		res.status(500).json({ error: "Nie udało się pobrać zadań" });
	}
});

app.get("/api/social/contacts", authMiddleware, async (req: any, res) => {
	try {
		const contacts = await prisma.mediaContact.findMany({
			include: {
				responsible: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
					},
				},
			},
			orderBy: {
				created_at: "desc",
			},
		});

		const formattedContacts = contacts.map((c: any) => ({
			id: c.id.toString(),
			name: c.name,
			channel: c.channel,
			responsible: c.responsible
				? `${c.responsible.first_name} ${c.responsible.last_name}`
				: "Nieprzypisany",
			email: c.email || "",
			phone: c.phone || "",
			notes: c.notes || "",
			createdAt: c.created_at.toISOString(),
		}));

		res.json(formattedContacts);
	} catch (error) {
		res.status(500).json({ error: "Nie udało się pobrać kontaktów" });
	}
});

app.post("/api/social/members", authMiddleware, async (req: any, res) => {
	try {
		const { user_id, role } = req.body;

		if (!user_id || !role) {
			return res.status(400).json({ error: "user_id i role są wymagane" });
		}

		const user = await prisma.user.findUnique({
			where: { id: parseInt(user_id) },
		});

		if (!user) {
			return res.status(404).json({ error: "Użytkownik nie istnieje" });
		}

		const existing = await prisma.socialMediaMember.findUnique({
			where: { user_id: parseInt(user_id) },
		});

		if (existing) {
			return res
				.status(400)
				.json({ error: "Użytkownik już jest członkiem social media" });
		}

		const member = await prisma.socialMediaMember.create({
			data: {
				user_id: parseInt(user_id),
				role: role,
				is_active: true,
			},
			include: {
				user: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
						email: true,
						phone: true,
						province: true,
						team: true,
					},
				},
			},
		});

		const formattedMember = {
			id: member.id.toString(),
			user_id: member.user_id.toString(),
			firstName: member.user.first_name,
			lastName: member.user.last_name,
			role: member.role,
			email: member.user.email,
			phone: member.user.phone || "",
			province: member.user.province || "",
			team: member.user.team || "",
			joinDate: member.created_at.toISOString().split("T")[0],
			active: member.is_active,
		};

		res.status(201).json(formattedMember);
	} catch (error) {
		res.status(500).json({ error: "Nie udało się dodać członka" });
	}
});

app.post("/api/social/publications", authMiddleware, async (req: any, res) => {
	try {
		const {
			title,
			platform,
			type,
			responsible_id,
			due_date,
			status,
			description,
		} = req.body;

		if (!title || !platform || !type || !responsible_id || !due_date) {
			return res
				.status(400)
				.json({ error: "Wszystkie wymagane pola muszą być wypełnione" });
		}

		const publication = await prisma.publication.create({
			data: {
				title,
				platform,
				type,
				responsible_id: parseInt(responsible_id),
				due_date: new Date(due_date),
				status: status || "idea",
				description: description || "",
			},
			include: {
				responsible: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
					},
				},
			},
		});

		const formattedPublication = {
			id: publication.id.toString(),
			title: publication.title,
			platform: publication.platform,
			type: publication.type,
			responsible: publication.responsible
				? `${publication.responsible.first_name} ${publication.responsible.last_name}`
				: "Nieprzypisany",
			dueDate: publication.due_date.toISOString().split("T")[0],
			status: publication.status,
			description: publication.description || "",
			createdAt: publication.created_at.toISOString(),
		};

		res.status(201).json(formattedPublication);
	} catch (error) {
		res.status(500).json({ error: "Nie udało się dodać publikacji" });
	}
});

app.put(
	"/api/social/publications/:id",
	authMiddleware,
	async (req: any, res) => {
		try {
			const { id } = req.params;
			const {
				title,
				platform,
				type,
				responsible_id,
				due_date,
				status,
				description,
			} = req.body;

			const publication = await prisma.publication.update({
				where: { id: parseInt(id) },
				data: {
					title,
					platform,
					type,
					responsible_id: parseInt(responsible_id),
					due_date: new Date(due_date),
					status,
					description: description || "",
				},
				include: {
					responsible: {
						select: {
							id: true,
							first_name: true,
							last_name: true,
						},
					},
				},
			});

			const formattedPublication = {
				id: publication.id.toString(),
				title: publication.title,
				platform: publication.platform,
				type: publication.type,
				responsible: publication.responsible
					? `${publication.responsible.first_name} ${publication.responsible.last_name}`
					: "Nieprzypisany",
				dueDate: publication.due_date.toISOString().split("T")[0],
				status: publication.status,
				description: publication.description || "",
				createdAt: publication.created_at.toISOString(),
			};

			res.json(formattedPublication);
		} catch (error) {
			res.status(500).json({ error: "Nie udało się zaktualizować publikacji" });
		}
	},
);

app.delete(
	"/api/social/publications/:id",
	authMiddleware,
	async (req: any, res) => {
		try {
			const { id } = req.params;
			await prisma.publication.delete({
				where: { id: parseInt(id) },
			});
			res.status(204).send();
		} catch (error) {
			res.status(500).json({ error: "Nie udało się usunąć publikacji" });
		}
	},
);

app.post("/api/onboarding/save", authMiddleware, async (req: any, res) => {
	try {
		const userId = Number(req.user?.id);
		if (!userId || Number.isNaN(userId)) {
			return res.status(401).json({ error: "Brak autoryzacji" });
		}

		const { answers } = req.body as {
			answers?: Record<string, string | number | boolean | string[]>;
		};

		if (!answers || typeof answers !== "object") {
			return res.status(400).json({ error: "Nieprawidłowy format odpowiedzi" });
		}

		const questions = await prisma.onboardingQuestion.findMany({
			where: { isActive: true },
		});

		for (const q of questions) {
			if (!q.isRequired) continue;
			const val = answers[q.key];
			const isEmpty =
				val === undefined ||
				val === null ||
				(typeof val === "string" && val.trim() === "") ||
				(Array.isArray(val) && val.length === 0);

			if (isEmpty) {
				return res.status(400).json({
					error: `Wymagane pole nie zostało wypełnione: ${q.label}`,
				});
			}
		}

		await prisma.$transaction(async (tx) => {
			for (const q of questions) {
				const rawVal = answers[q.key];
				let textValue: string | null = null;
				let numValue: number | null = null;
				let boolValue: boolean | null = null;
				let jsonValues: string | null = null;

				if (q.type === "MULTISELECT" || q.type === "TAGS") {
					const list = Array.isArray(rawVal)
						? rawVal.map(String).filter(Boolean)
						: [];
					jsonValues = JSON.stringify(list);
				} else if (q.type === "BOOLEAN") {
					boolValue = Boolean(rawVal);
				} else if (q.type === "NUMBER") {
					const parsed = Number(rawVal);
					numValue = Number.isNaN(parsed) ? null : parsed;
				} else {
					textValue =
						rawVal === undefined || rawVal === null ? null : String(rawVal);
				}

				await tx.onboardingAnswer.upsert({
					where: { userId_questionId: { userId, questionId: q.id } },
					create: {
						userId,
						questionId: q.id,
						textValue,
						numValue,
						boolValue,
						jsonValues,
					},
					update: { textValue, numValue, boolValue, jsonValues },
				});
			}

			// Oznacz onboarding jako zakończony w źródle używanym przez /api/auth/onboarding-status
			const existingOnboarding = await tx.onboarding_data.findFirst({
				where: { user_id: userId },
				orderBy: { created_at: "desc" },
			});

			const firstName = String(answers.firstName ?? answers.first_name ?? "");
			const lastName = String(answers.lastName ?? answers.last_name ?? "");
			const email = String(answers.email ?? "");
			const phone = answers.phone ? String(answers.phone) : null;
			const province = String(answers.province ?? "");

			if (existingOnboarding) {
				await tx.onboarding_data.update({
					where: { id: existingOnboarding.id },
					data: {
						first_name: firstName || existingOnboarding.first_name,
						last_name: lastName || existingOnboarding.last_name,
						email: email || existingOnboarding.email,
						phone: phone ?? existingOnboarding.phone,
						province: province || existingOnboarding.province,
						completed: true,
						updated_at: new Date(),
					},
				});
			} else {
				await tx.onboarding_data.create({
					data: {
						user_id: userId,
						first_name: firstName,
						last_name: lastName,
						email,
						phone,
						province,
						development_areas: "[]",
						skills: "[]",
						experience: "none",
						availability: "",
						description: "",
						sala_contacts: "[]",
						mp_contacts: "[]",
						institution_contacts: "[]",
						other_contacts: "[]",
						completed: true,
						created_at: new Date(),
					},
				});
			}
		});

		return res.json({ success: true });
	} catch (error) {
		logger.error("Błąd zapisu onboardingu:", error);
		return res.status(500).json({ error: "Błąd zapisu onboardingu" });
	}
});

const getTodayBirthdays = async (req: any, res: any) => {
	try {
		const today = new Date();
		const day = today.getDate();
		const month = today.getMonth() + 1;

		const users = await prisma.user.findMany({
			where: {
				birthday: {
					not: null,
				},
				is_active: true,
			},
			select: {
				id: true,
				first_name: true,
				last_name: true,
				email: true,
				birthday: true,
			},
		});

		const todayBirthdays = users.filter((user) => {
			if (!user.birthday) return false;
			const birthDate = new Date(user.birthday);
			return birthDate.getDate() === day && birthDate.getMonth() + 1 === month;
		});

		res.json(todayBirthdays);
	} catch (error) {
		logger.error(" Błąd pobierania urodzin:", error);
		res.status(500).json({ error: "Nie udało się pobrać urodzin" });
	}
};
app.get("/api/social/members/check", authMiddleware, async (req: any, res) => {
	try {
		const userId = req.user?.id;
		if (!userId) {
			return res.status(401).json({ error: "Brak autoryzacji" });
		}

		const member = await prisma.socialMediaMember.findFirst({
			where: { user_id: userId },
		});

		res.json({ isMember: !!member });
	} catch (error) {
		res.status(500).json({ error: "Błąd serwera" });
	}
});

app.post("/api/social/materials", authMiddleware, async (req: any, res) => {
	try {
		const { name, description, responsible_id, deadline, priority, stage } =
			req.body;

		if (!name || !responsible_id || !deadline) {
			return res
				.status(400)
				.json({ error: "Nazwa, osoba odpowiedzialna i termin są wymagane" });
		}

		const material = await prisma.material.create({
			data: {
				name,
				description: description || "",
				responsible_id: parseInt(responsible_id),
				deadline: new Date(deadline),
				priority: priority || "medium",
				stage: stage || "ideas",
			},
			include: {
				responsible: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
					},
				},
			},
		});

		const formattedMaterial = {
			id: material.id.toString(),
			name: material.name,
			description: material.description || "",
			responsible: material.responsible
				? `${material.responsible.first_name} ${material.responsible.last_name}`
				: "Nieprzypisany",
			deadline: material.deadline.toISOString().split("T")[0],
			priority: material.priority,
			stage: material.stage,
			createdAt: material.created_at.toISOString(),
		};

		res.status(201).json(formattedMaterial);
	} catch (error) {
		res.status(500).json({ error: "Nie udało się dodać materiału" });
	}
});
const EXEMPT_SURVEY_EMAILS = new Set(["admin@silamlodych.pl"]);

async function isExemptSurveyUser(req: any, userId: number): Promise<boolean> {
	const tokenEmail = String(req.user?.email || "")
		.trim()
		.toLowerCase();
	if (tokenEmail) {
		return EXEMPT_SURVEY_EMAILS.has(tokenEmail);
	}

	const dbUser = await prisma.user.findUnique({
		where: { id: userId },
		select: { email: true },
	});
	const dbEmail = String(dbUser?.email || "")
		.trim()
		.toLowerCase();
	return EXEMPT_SURVEY_EMAILS.has(dbEmail);
}

// 1. Pobierz aktywną ankietę ewaluacyjną dla zalogowanego usera
app.get(
	"/api/onboarding/survey/active",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userId = Number(req.user?.id);
			if (!userId || Number.isNaN(userId)) {
				return res.status(401).json({ error: "Brak autoryzacji" });
			}

			if (await isExemptSurveyUser(req, userId)) {
				return res.json({
					survey: null,
					reason: "EXEMPT_ADMIN",
					answers: [],
				});
			}

			const now = new Date();

			const survey = await prisma.onboardingSurvey.findFirst({
				where: {
					is_active: true,
					starts_at: { lte: now },
					ends_at: { gte: now },
				},
				orderBy: [{ starts_at: "desc" }, { id: "desc" }],
				include: {
					questions: {
						where: { is_active: true },
						orderBy: [{ sort_order: "asc" }, { id: "asc" }],
					},
				},
			});

			if (!survey) {
				return res.json({ survey: null, reason: "NOT_ACTIVE", answers: [] });
			}

			const userState = await prisma.onboardingUserState.findUnique({
				where: {
					survey_id_user_id: {
						survey_id: survey.id,
						user_id: userId,
					},
				},
			});

			if (userState?.completed_at) {
				return res.json({
					survey: null,
					reason: "COMPLETED",
					userState,
					answers: [],
				});
			}

			if (userState?.snoozed_until && new Date(userState.snoozed_until) > now) {
				return res.json({
					survey: null,
					reason: "SNOOZED",
					snoozed_until: userState.snoozed_until,
					userState,
					answers: [],
				});
			}

			const answers = await prisma.onboardingSurveyAnswer.findMany({
				where: {
					survey_id: survey.id,
					user_id: userId,
				},
				select: {
					question_id: true,
					value_text: true,
				},
			});

			return res.json({
				survey: {
					...survey,
					userState,
				},
				answers,
			});
		} catch (error) {
			logger.error("[ONBOARDING SURVEY] Błąd pobierania ankiety:", error);
			return res
				.status(500)
				.json({ error: "Błąd pobierania ankiety ewaluacyjnej" });
		}
	},
);

// 2. Pomiń ankietę na skip_snooze_mins minut i zapisz licznik w bazie
app.post(
	"/api/onboarding/survey/:id/skip",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userId = Number(req.user?.id);
			const surveyId = Number(req.params.id);
			if (!userId || Number.isNaN(userId)) {
				return res.status(401).json({ error: "Brak autoryzacji" });
			}
			if (!surveyId || Number.isNaN(surveyId)) {
				return res.status(400).json({ error: "Nieprawidłowe ID ankiety" });
			}

			if (await isExemptSurveyUser(req, userId)) {
				return res.json({ success: true, exempt: true });
			}

			const survey = await prisma.onboardingSurvey.findUnique({
				where: { id: surveyId },
			});
			if (!survey) {
				return res.status(404).json({ error: "Nie znaleziono ankiety" });
			}
			if (!survey.allow_skip) {
				return res
					.status(403)
					.json({ error: "Pominięcie tej ankiety jest wyłączone" });
			}

			const existingState = await prisma.onboardingUserState.findUnique({
				where: {
					survey_id_user_id: {
						survey_id: surveyId,
						user_id: userId,
					},
				},
			});

			const currentSkips = existingState?.skip_count ?? 0;
			if (survey.max_skips !== null && currentSkips >= survey.max_skips) {
				return res
					.status(400)
					.json({ error: "Wykorzystano limit pominięć ankiety" });
			}

			const now = new Date();
			const snoozeMins =
				survey.skip_snooze_mins > 0 ? survey.skip_snooze_mins : 20;
			const snoozedUntil = new Date(now.getTime() + snoozeMins * 60 * 1000);

			const updatedState = await prisma.onboardingUserState.upsert({
				where: {
					survey_id_user_id: {
						survey_id: surveyId,
						user_id: userId,
					},
				},
				create: {
					survey_id: surveyId,
					user_id: userId,
					skip_count: 1,
					last_skipped_at: now,
					snoozed_until: snoozedUntil,
				},
				update: {
					skip_count: { increment: 1 },
					last_skipped_at: now,
					snoozed_until: snoozedUntil,
				},
			});

			return res.json({
				success: true,
				userState: updatedState,
			});
		} catch (error) {
			logger.error("[ONBOARDING SURVEY] Błąd pominięcia ankiety:", error);
			return res
				.status(500)
				.json({ error: "Nie udało się zapisać pominięcia" });
		}
	},
);

// 3. Zapisz odpowiedzi i oznacz ankietę jako wypełnioną
app.post(
	"/api/onboarding/survey/:id/submit",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userId = Number(req.user?.id);
			const surveyId = Number(req.params.id);
			if (!userId || Number.isNaN(userId)) {
				return res.status(401).json({ error: "Brak autoryzacji" });
			}
			if (!surveyId || Number.isNaN(surveyId)) {
				return res.status(400).json({ error: "Nieprawidłowe ID ankiety" });
			}

			const survey = await prisma.onboardingSurvey.findUnique({
				where: { id: surveyId },
				include: {
					questions: {
						where: { is_active: true },
					},
				},
			});
			if (!survey) {
				return res.status(404).json({ error: "Nie znaleziono ankiety" });
			}

			const incomingAnswers: Array<{
				question_id: number;
				value_text: string | null;
			}> = Array.isArray(req.body?.answers) ? req.body.answers : [];

			const answerMap = new Map<number, string | null>();
			for (const item of incomingAnswers) {
				const qId = Number(item?.question_id);
				if (!Number.isNaN(qId)) {
					answerMap.set(
						qId,
						item.value_text === undefined ? null : item.value_text,
					);
				}
			}

			for (const q of survey.questions) {
				if (!q.is_required) continue;
				const raw = answerMap.get(q.id);
				if (!raw || raw.trim() === "" || raw === "[]") {
					return res.status(400).json({
						error: `Uzupełnij wymagane pytanie: ${q.prompt}`,
					});
				}
			}

			const now = new Date();
			const validQuestionIds = new Set(survey.questions.map((q) => q.id));
			const entriesToSave = Array.from(answerMap.entries()).filter(([qId]) =>
				validQuestionIds.has(qId),
			);

			await prisma.$transaction([
				...entriesToSave.map(([questionId, valueText]) =>
					prisma.onboardingSurveyAnswer.upsert({
						where: {
							survey_id_question_id_user_id: {
								survey_id: surveyId,
								question_id: questionId,
								user_id: userId,
							},
						},
						create: {
							survey_id: surveyId,
							question_id: questionId,
							user_id: userId,
							value_text: valueText,
							submitted_at: now,
						},
						update: {
							value_text: valueText,
						},
					}),
				),
				prisma.onboardingUserState.upsert({
					where: {
						survey_id_user_id: {
							survey_id: surveyId,
							user_id: userId,
						},
					},
					create: {
						survey_id: surveyId,
						user_id: userId,
						completed_at: now,
						snoozed_until: null,
					},
					update: {
						completed_at: now,
						snoozed_until: null,
					},
				}),
			]);

			return res.json({ success: true });
		} catch (error) {
			logger.error("[ONBOARDING SURVEY] Błąd zapisu odpowiedzi:", error);
			return res.status(500).json({ error: "Nie udało się zapisać ankiety" });
		}
	},
);
app.put("/api/social/materials/:id", authMiddleware, async (req: any, res) => {
	try {
		const { id } = req.params;
		const { name, description, responsible_id, deadline, priority, stage } =
			req.body;

		if (!name || !responsible_id || !deadline) {
			return res
				.status(400)
				.json({ error: "Nazwa, osoba odpowiedzialna i termin są wymagane" });
		}

		const material = await prisma.material.update({
			where: { id: parseInt(id) },
			data: {
				name,
				description: description || "",
				responsible_id: parseInt(responsible_id),
				deadline: new Date(deadline),
				priority: priority || "medium",
				stage: stage || "ideas",
			},
			include: {
				responsible: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
					},
				},
			},
		});

		const formattedMaterial = {
			id: material.id.toString(),
			name: material.name,
			description: material.description || "",
			responsible: material.responsible
				? `${material.responsible.first_name} ${material.responsible.last_name}`
				: "Nieprzypisany",
			deadline: material.deadline.toISOString().split("T")[0],
			priority: material.priority,
			stage: material.stage,
			createdAt: material.created_at.toISOString(),
		};

		res.json(formattedMaterial);
	} catch (error) {
		res.status(500).json({ error: "Nie udało się zaktualizować materiału" });
	}
});

app.delete(
	"/api/social/materials/:id",
	authMiddleware,
	async (req: any, res) => {
		try {
			const { id } = req.params;
			await prisma.material.delete({
				where: { id: parseInt(id) },
			});
			res.status(204).send();
		} catch (error) {
			res.status(500).json({ error: "Nie udało się usunąć materiału" });
		}
	},
);
const parseSurveyOptions = (raw: unknown): Record<string, unknown> => {
	if (!raw) return {};
	if (typeof raw === "object" && !Array.isArray(raw)) {
		return raw as Record<string, unknown>;
	}
	if (typeof raw === "string") {
		try {
			const parsed = JSON.parse(raw);
			if (Array.isArray(parsed)) return { choices: parsed.map(String) };
			return parsed && typeof parsed === "object" ? parsed : {};
		} catch {
			return {};
		}
	}
	return {};
};

// 1. Admin: lista ankiet ewaluacyjnych z pytaniami
app.get(
	"/api/onboarding/admin/surveys",
	authMiddleware,
	async (req: any, res) => {
		try {
			if (!isFollowupAdmin(req.user?.role)) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const surveys = await (prisma as any).onboardingSurvey.findMany({
				orderBy: [{ is_active: "desc" }, { id: "desc" }],
				include: {
					questions: {
						orderBy: [{ sort_order: "asc" }, { id: "asc" }],
					},
				},
			});

			const formatted = (surveys || []).map((s: any) => ({
				...s,
				questions: (s.questions || []).map((q: any) => ({
					...q,
					options: parseSurveyOptions(q.options ?? q.options_json),
				})),
			}));

			return res.json({ surveys: formatted });
		} catch (error) {
			logger.error("[SURVEY ADMIN] Błąd pobierania ankiet:", error);
			return res.status(500).json({ error: "Błąd pobierania ankiet" });
		}
	},
);

// 2. Admin: zmiana statusu i ustawień ankiety
app.patch(
	"/api/onboarding/admin/surveys/:id",
	authMiddleware,
	async (req: any, res) => {
		try {
			if (!isFollowupAdmin(req.user?.role)) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const id = Number(req.params.id);
			if (!id || Number.isNaN(id)) {
				return res.status(400).json({ error: "Nieprawidłowe ID ankiety" });
			}

			const {
				title,
				description,
				is_active,
				allow_skip,
				max_skips,
				skip_snooze_mins,
				starts_at,
				ends_at,
			} = req.body;

			const data: Record<string, unknown> = {};
			if (title !== undefined) data.title = String(title).trim();
			if (description !== undefined) {
				data.description = description ? String(description).trim() : null;
			}
			if (is_active !== undefined) data.is_active = Boolean(is_active);
			if (allow_skip !== undefined) data.allow_skip = Boolean(allow_skip);
			if (max_skips !== undefined) {
				data.max_skips = max_skips === null ? null : Number(max_skips);
			}
			if (skip_snooze_mins !== undefined) {
				data.skip_snooze_mins = Math.max(1, Number(skip_snooze_mins) || 20);
			}
			if (starts_at !== undefined) data.starts_at = new Date(starts_at);
			if (ends_at !== undefined) data.ends_at = new Date(ends_at);

			const survey = await (prisma as any).onboardingSurvey.update({
				where: { id },
				data,
			});

			return res.json({ survey });
		} catch (error) {
			logger.error("[SURVEY ADMIN] Błąd aktualizacji ankiety:", error);
			return res.status(500).json({ error: "Błąd aktualizacji ankiety" });
		}
	},
);

// 3. Admin: dodanie pytania do ankiety
app.post(
	"/api/onboarding/admin/surveys/:id/questions",
	authMiddleware,
	async (req: any, res) => {
		try {
			if (!isFollowupAdmin(req.user?.role)) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const surveyId = Number(req.params.id);
			if (!surveyId || Number.isNaN(surveyId)) {
				return res.status(400).json({ error: "Nieprawidłowe ID ankiety" });
			}

			const {
				prompt,
				help_text,
				type,
				is_required,
				is_active,
				sort_order,
				options,
			} = req.body;

			if (!prompt || !String(prompt).trim()) {
				return res.status(400).json({ error: "Treść pytania jest wymagana" });
			}

			const question = await (prisma as any).onboardingSurveyQuestion.create({
				data: {
					survey_id: surveyId,
					prompt: String(prompt).trim(),
					help_text: help_text ? String(help_text).trim() : null,
					type: type || "TEXT",
					is_required: is_required ?? true,
					is_active: is_active ?? true,
					sort_order: Number(sort_order ?? 0),
					options: options ? JSON.stringify(options) : null,
				},
			});

			return res.status(201).json({
				question: {
					...question,
					options: parseSurveyOptions(question.options),
				},
			});
		} catch (error) {
			logger.error("[SURVEY ADMIN] Błąd dodawania pytania:", error);
			return res.status(500).json({ error: "Błąd dodawania pytania" });
		}
	},
);
app.post(
	"/api/onboarding/admin/surveys",
	authMiddleware,
	async (req: any, res) => {
		try {
			if (!isFollowupAdmin(req.user?.role)) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const {
				title,
				description,
				is_active = true,
				allow_skip = true,
				max_skips = null,
				skip_snooze_mins = 20,
				starts_at,
				ends_at,
			} = req.body ?? {};

			if (!title || !String(title).trim()) {
				return res.status(400).json({ error: "Nazwa ankiety jest wymagana" });
			}

			const baseSlug =
				String(req.body?.slug || title)
					.toLowerCase()
					.normalize("NFD")
					.replace(/[\u0300-\u036f]/g, "")
					.replace(/[^a-z0-9]+/g, "-")
					.replace(/^-+|-+$/g, "")
					.slice(0, 60) || "survey";

			const slug = `${baseSlug}-${Date.now().toString(36)}`;

			const created = await (prisma as any).onboardingSurvey.create({
				data: {
					slug,
					title: String(title).trim(),
					description: description ? String(description).trim() : null,
					is_active: Boolean(is_active),
					allow_skip: Boolean(allow_skip),
					max_skips:
						max_skips === null || max_skips === undefined || max_skips === ""
							? null
							: Math.max(0, Number(max_skips) || 0),
					skip_snooze_mins: Math.max(1, Number(skip_snooze_mins) || 20),
					starts_at: starts_at ? new Date(starts_at) : new Date(),
					ends_at: ends_at
						? new Date(ends_at)
						: new Date(Date.now() + 30 * 86400000),
				},
				include: {
					questions: {
						orderBy: [{ sort_order: "asc" }, { id: "asc" }],
					},
				},
			});

			return res.status(201).json({ survey: created, id: created.id });
		} catch (error: any) {
			logger.error("[SURVEY ADMIN] Błąd tworzenia ankiety:", error);
			return res.status(500).json({
				error: "Błąd tworzenia ankiety",
				code: error?.code,
				meta: error?.meta,
				message: error?.message,
			});
		}
	},
);
app.delete(
	"/api/onboarding/admin/surveys/:id",
	authMiddleware,
	async (req: any, res) => {
		try {
			if (!isFollowupAdmin(req.user?.role)) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const surveyId = Number(req.params.id);
			if (!Number.isInteger(surveyId) || surveyId <= 0) {
				return res.status(400).json({ error: "Nieprawidłowe ID ankiety" });
			}

			await (prisma as any).onboardingSurvey.delete({
				where: { id: surveyId },
			});

			return res.json({ ok: true });
		} catch (error) {
			logger.error("[SURVEY ADMIN] Błąd usuwania ankiety:", error);
			return res.status(500).json({ error: "Błąd usuwania ankiety" });
		}
	},
);
// 4. Admin: włączanie/wyłączanie, kolejność, wymagalność i edycja pytania
app.patch(
	"/api/onboarding/admin/surveys/questions/:questionId",
	authMiddleware,
	async (req: any, res) => {
		try {
			if (!isFollowupAdmin(req.user?.role)) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const questionId = Number(req.params.questionId);
			if (!questionId || Number.isNaN(questionId)) {
				return res.status(400).json({ error: "Nieprawidłowe ID pytania" });
			}

			const {
				prompt,
				help_text,
				type,
				is_required,
				is_active,
				sort_order,
				options,
			} = req.body;

			const data: Record<string, unknown> = {};
			if (prompt !== undefined) data.prompt = String(prompt).trim();
			if (help_text !== undefined) {
				data.help_text = help_text ? String(help_text).trim() : null;
			}
			if (type !== undefined) data.type = type;
			if (is_required !== undefined) data.is_required = Boolean(is_required);
			if (is_active !== undefined) data.is_active = Boolean(is_active);
			if (sort_order !== undefined) data.sort_order = Number(sort_order) || 0;
			if (options !== undefined) {
				data.options = options ? JSON.stringify(options) : null;
			}

			const question = await (prisma as any).onboardingSurveyQuestion.update({
				where: { id: questionId },
				data,
			});

			return res.json({
				question: {
					...question,
					options: parseSurveyOptions(question.options),
				},
			});
		} catch (error) {
			logger.error("[SURVEY ADMIN] Błąd aktualizacji pytania:", error);
			return res.status(500).json({ error: "Błąd aktualizacji pytania" });
		}
	},
);

// 5. Admin: usunięcie pytania z ankiety
app.delete(
	"/api/onboarding/admin/surveys/questions/:questionId",
	authMiddleware,
	async (req: any, res) => {
		try {
			if (!isFollowupAdmin(req.user?.role)) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const questionId = Number(req.params.questionId);
			if (!questionId || Number.isNaN(questionId)) {
				return res.status(400).json({ error: "Nieprawidłowe ID pytania" });
			}

			await (prisma as any).onboardingSurveyQuestion.delete({
				where: { id: questionId },
			});

			return res.json({ success: true });
		} catch (error) {
			logger.error("[SURVEY ADMIN] Błąd usuwania pytania:", error);
			return res.status(500).json({ error: "Błąd usuwania pytania" });
		}
	},
);
app.post("/api/social/tasks", authMiddleware, async (req: any, res) => {
	try {
		const { name, description, responsible_id, deadline, status } = req.body;

		if (!name || !responsible_id || !deadline) {
			return res
				.status(400)
				.json({ error: "Nazwa, osoba odpowiedzialna i termin są wymagane" });
		}

		const task = await prisma.socialTask.create({
			data: {
				name,
				description: description || "",
				responsible_id: parseInt(responsible_id),
				deadline: new Date(deadline),
				status: status || "pending",
			},
			include: {
				responsible: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
					},
				},
			},
		});

		const formattedTask = {
			id: task.id.toString(),
			name: task.name,
			description: task.description || "",
			responsible: task.responsible
				? `${task.responsible.first_name} ${task.responsible.last_name}`
				: "Nieprzypisany",
			deadline: task.deadline.toISOString().split("T")[0],
			status: task.status,
			createdAt: task.created_at.toISOString(),
		};

		res.status(201).json(formattedTask);
	} catch (error) {
		res.status(500).json({ error: "Nie udało się dodać zadania" });
	}
});

app.put("/api/social/tasks/:id", authMiddleware, async (req: any, res) => {
	try {
		const { id } = req.params;
		const { name, description, responsible_id, deadline, status } = req.body;

		const task = await prisma.socialTask.update({
			where: { id: parseInt(id) },
			data: {
				name,
				description: description || "",
				responsible_id: parseInt(responsible_id),
				deadline: new Date(deadline),
				status,
			},
			include: {
				responsible: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
					},
				},
			},
		});

		const formattedTask = {
			id: task.id.toString(),
			name: task.name,
			description: task.description || "",
			responsible: task.responsible
				? `${task.responsible.first_name} ${task.responsible.last_name}`
				: "Nieprzypisany",
			deadline: task.deadline.toISOString().split("T")[0],
			status: task.status,
			createdAt: task.created_at.toISOString(),
		};

		res.json(formattedTask);
	} catch (error) {
		res.status(500).json({ error: "Nie udało się zaktualizować zadania" });
	}
});

app.delete("/api/social/tasks/:id", authMiddleware, async (req: any, res) => {
	try {
		const { id } = req.params;
		await prisma.socialTask.delete({
			where: { id: parseInt(id) },
		});
		res.status(204).send();
	} catch (error) {
		res.status(500).json({ error: "Nie udało się usunąć zadania" });
	}
});

app.post("/api/social/contacts", authMiddleware, async (req: any, res) => {
	try {
		const { name, channel, responsible_id, email, phone, notes } = req.body;

		if (!name || !channel || !responsible_id) {
			return res
				.status(400)
				.json({ error: "Nazwa, kanał i osoba odpowiedzialna są wymagane" });
		}

		const contact = await prisma.mediaContact.create({
			data: {
				name,
				channel,
				responsible_id: parseInt(responsible_id),
				email: email || "",
				phone: phone || "",
				notes: notes || "",
			},
			include: {
				responsible: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
					},
				},
			},
		});

		const formattedContact = {
			id: contact.id.toString(),
			name: contact.name,
			channel: contact.channel,
			responsible: contact.responsible
				? `${contact.responsible.first_name} ${contact.responsible.last_name}`
				: "Nieprzypisany",
			email: contact.email || "",
			phone: contact.phone || "",
			notes: contact.notes || "",
			createdAt: contact.created_at.toISOString(),
		};

		res.status(201).json(formattedContact);
	} catch (error) {
		res.status(500).json({ error: "Nie udało się dodać kontaktu" });
	}
});

app.put("/api/social/contacts/:id", authMiddleware, async (req: any, res) => {
	try {
		const { id } = req.params;
		const { name, channel, responsible_id, email, phone, notes } = req.body;

		const contact = await prisma.mediaContact.update({
			where: { id: parseInt(id) },
			data: {
				name,
				channel,
				responsible_id: parseInt(responsible_id),
				email: email || "",
				phone: phone || "",
				notes: notes || "",
			},
			include: {
				responsible: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
					},
				},
			},
		});

		const formattedContact = {
			id: contact.id.toString(),
			name: contact.name,
			channel: contact.channel,
			responsible: contact.responsible
				? `${contact.responsible.first_name} ${contact.responsible.last_name}`
				: "Nieprzypisany",
			email: contact.email || "",
			phone: contact.phone || "",
			notes: contact.notes || "",
			createdAt: contact.created_at.toISOString(),
		};

		res.json(formattedContact);
	} catch (error) {
		res.status(500).json({ error: "Nie udało się zaktualizować kontaktu" });
	}
});

app.delete(
	"/api/social/contacts/:id",
	authMiddleware,
	async (req: any, res) => {
		try {
			const { id } = req.params;
			await prisma.mediaContact.delete({
				where: { id: parseInt(id) },
			});
			res.status(204).send();
		} catch (error) {
			res.status(500).json({ error: "Nie udało się usunąć kontaktu" });
		}
	},
);

function getDefaultPermissions(role: string): string[] {
	const defaults: Record<string, string[]> = {
		admin: [
			"canViewAllLeaves",
			"canApproveLeaves",
			"canRejectLeaves",
			"canEditAllLeaves",
			"canDeleteAllLeaves",
			"canViewAllUsers",
			"canEditUsers",
			"canDeleteUsers",
			"canManageProjects",
			"canManageVacancies",
			"canEditVacancies",
			"canDeleteVacancies",
			"canCreateVacancies",
			"canViewVacancies",
			"canApplyVacancies",
			"canViewApplications",
			"canEditApplications",
			"canManageGuides",
			"canViewAllNotifications",
			"canManageTeams",
			"canViewStructure",
			"canEditProfile",
		],
		board: [
			"canViewAllLeaves",
			"canApproveLeaves",
			"canRejectLeaves",
			"canViewAllUsers",
			"canManageProjects",
			"canManageVacancies",
			"canEditVacancies",
			"canCreateVacancies",
			"canViewVacancies",
			"canApplyVacancies",
			"canViewApplications",
			"canEditApplications",
			"canViewAllNotifications",
			"canViewStructure",
			"canEditProfile",
		],
		Zarząd: [
			"canViewAllLeaves",
			"canApproveLeaves",
			"canRejectLeaves",
			"canViewAllUsers",
			"canManageProjects",
			"canManageVacancies",
			"canEditVacancies",
			"canCreateVacancies",
			"canViewVacancies",
			"canApplyVacancies",
			"canViewApplications",
			"canEditApplications",
			"canViewAllNotifications",
			"canViewStructure",
			"canEditProfile",
		],
		coordinator: [
			"canManageProjects",
			"canViewVacancies",
			"canApplyVacancies",
			"canViewApplications",
			"canViewStructure",
			"canEditProfile",
		],
		member: [
			"canViewVacancies",
			"canApplyVacancies",
			"canViewApplications",
			"canViewStructure",
			"canEditProfile",
		],
	};
	return defaults[role] || [];
}

app.get(
	"/api/admin/permissions/:role",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userRole = req.user?.role;

			if (
				userRole !== "admin" &&
				userRole !== "board" &&
				userRole !== "Zarząd"
			) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const { role } = req.params;

			const roleData = await prisma.roles.findFirst({
				where: {
					name: role,
				},
				select: {
					id: true,
					name: true,
					permissions: true,
				},
			});

			if (!roleData) {
				const defaultPermissions = getDefaultPermissions(role);
				return res.json({
					role,
					permissions: defaultPermissions,
					fromDefault: true,
				});
			}

			let permissions: string[] = [];
			try {
				permissions =
					typeof roleData.permissions === "string"
						? JSON.parse(roleData.permissions)
						: roleData.permissions || [];
			} catch (e) {
				permissions = [];
			}

			res.json({
				role: roleData.name,
				permissions,
				fromDefault: false,
			});
		} catch (error) {
			const defaultPermissions = getDefaultPermissions(req.params.role);
			res.json({
				role: req.params.role,
				permissions: defaultPermissions,
				fromDefault: true,
			});
		}
	},
);

app.get("/api/admin/roles", authMiddleware, async (req: any, res) => {
	try {
		const userRole = req.user?.role;

		if (userRole !== "admin" && userRole !== "board" && userRole !== "Zarząd") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const roles = await prisma.roles.findMany({
			select: {
				id: true,
				name: true,
				description: true,
				permissions: true,
			},
			orderBy: {
				id: "asc",
			},
		});

		const formattedRoles = roles.map((r: any) => {
			let permissions: string[] = [];
			try {
				permissions =
					typeof r.permissions === "string"
						? JSON.parse(r.permissions)
						: r.permissions || [];
			} catch (e) {
				permissions = [];
			}
			return {
				id: r.id.toString(),
				name: r.name,
				description: r.description || "",
				permissions,
			};
		});

		res.json(formattedRoles);
	} catch (error) {
		res.status(500).json({ error: "Nie udało się pobrać ról" });
	}
});

app.put(
	"/api/admin/roles/:id/permissions",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userRole = req.user?.role;
			const roleId = parseInt(req.params.id);
			const { permissions } = req.body;

			if (
				userRole !== "admin" &&
				userRole !== "board" &&
				userRole !== "Zarząd"
			) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const existing = await prisma.roles.findUnique({
				where: { id: roleId },
			});

			if (!existing) {
				return res.status(404).json({ error: "Rola nie istnieje" });
			}

			const updated = await prisma.roles.update({
				where: { id: roleId },
				data: {
					permissions: JSON.stringify(permissions),
					updated_at: new Date(),
				},
				select: {
					id: true,
					name: true,
					description: true,
					permissions: true,
				},
			});

			let parsedPermissions: string[] = [];
			try {
				parsedPermissions =
					typeof updated.permissions === "string"
						? JSON.parse(updated.permissions)
						: updated.permissions || [];
			} catch (e) {
				parsedPermissions = [];
			}

			res.json({
				success: true,
				message: "Uprawnienia zaktualizowane",
				role: {
					id: updated.id.toString(),
					name: updated.name,
					description: updated.description,
					permissions: parsedPermissions,
				},
			});
		} catch (error) {
			res.status(500).json({ error: "Nie udało się zaktualizować uprawnień" });
		}
	},
);

app.post("/api/admin/roles", authMiddleware, async (req: any, res) => {
	try {
		const userRole = req.user?.role;
		const { name, description, permissions } = req.body;

		if (userRole !== "admin" && userRole !== "board" && userRole !== "Zarząd") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		if (!name) {
			return res.status(400).json({ error: "Nazwa roli jest wymagana" });
		}

		const existing = await prisma.roles.findFirst({
			where: { name },
		});

		if (existing) {
			return res.status(400).json({ error: "Rola o tej nazwie już istnieje" });
		}

		const newRole = await prisma.roles.create({
			data: {
				name,
				description: description || "",
				permissions: JSON.stringify(permissions || []),
				created_at: new Date(),
			},
			select: {
				id: true,
				name: true,
				description: true,
				permissions: true,
			},
		});

		let parsedPermissions: string[] = [];
		try {
			parsedPermissions =
				typeof newRole.permissions === "string"
					? JSON.parse(newRole.permissions)
					: newRole.permissions || [];
		} catch (e) {
			parsedPermissions = [];
		}

		res.status(201).json({
			success: true,
			message: "Rola utworzona",
			role: {
				id: newRole.id.toString(),
				name: newRole.name,
				description: newRole.description,
				permissions: parsedPermissions,
			},
		});
	} catch (error) {
		res.status(500).json({ error: "Nie udało się utworzyć roli" });
	}
});

app.delete("/api/admin/roles/:id", authMiddleware, async (req: any, res) => {
	try {
		const userRole = req.user?.role;
		const roleId = parseInt(req.params.id);

		if (userRole !== "admin" && userRole !== "board" && userRole !== "Zarząd") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const existing = await prisma.roles.findUnique({
			where: { id: roleId },
		});

		if (!existing) {
			return res.status(404).json({ error: "Rola nie istnieje" });
		}

		if (existing.name === "admin") {
			return res.status(400).json({ error: "Nie można usunąć roli admin" });
		}

		await prisma.roles.delete({
			where: { id: roleId },
		});

		res.json({
			success: true,
			message: "Rola usunięta",
		});
	} catch (error) {
		res.status(500).json({ error: "Nie udało się usunąć roli" });
	}
});

app.get("/api/admin/teams", authMiddleware, async (req: any, res) => {
	try {
		const userRole = req.user?.role;

		if (userRole !== "admin" && userRole !== "board" && userRole !== "Zarząd") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const teams = await prisma.team.findMany({
			where: {
				status: "active",
			},
			include: {
				members: {
					include: {
						user: {
							select: {
								id: true,
								first_name: true,
								last_name: true,
								email: true,
								functional_role: true,
								province: true,
							},
						},
					},
				},
			},
			orderBy: {
				name: "asc",
			},
		});

		const formattedTeams = teams.map((team: any) => ({
			id: team.id.toString(),
			name: team.name,
			description: team.description || "",
			role: team.role || "Zespół",
			icon: team.icon || "Users",
			status: team.status || "active",
			parent_id: team.parent_id?.toString() || null,
			email: team.email || null,
			created_at: team.created_at,
			members: team.members.map((m: any) => ({
				id: m.id.toString(),
				user_id: m.user_id.toString(),
				team_id: m.team_id.toString(),
				first_name: m.user.first_name,
				last_name: m.user.last_name,
				email: m.user.email,
				functional_role: m.user.functional_role || "",
				province: m.user.province || "",
				role_in_team: m.role || "Członek",
				is_leader: m.is_leader || false,
			})),
		}));

		res.json(formattedTeams);
	} catch (error) {
		res.status(500).json({ error: "Nie udało się pobrać zespołów" });
	}
});

app.put("/api/admin/teams/:id", authMiddleware, async (req: any, res) => {
	try {
		const userRole = req.user?.role;
		const teamId = parseInt(req.params.id);

		if (userRole !== "admin" && userRole !== "board" && userRole !== "Zarząd") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const { name, description, role, icon, email, parent_id, status } =
			req.body;

		const currentTeam = await prisma.team.findUnique({
			where: { id: teamId },
			select: { parent_id: true },
		});

		let parentIdValue = undefined;
		if ("parent_id" in req.body) {
			parentIdValue = parent_id ? parseInt(parent_id) : null;
		}

		const team = await prisma.team.update({
			where: { id: teamId },
			data: {
				name: name || undefined,
				description: description !== undefined ? description : undefined,
				role: role || undefined,
				icon: icon || undefined,
				email: email !== undefined ? email : undefined,
				...(parentIdValue !== undefined && { parent_id: parentIdValue }),
				status: status || undefined,
			},
		});

		res.json({
			id: team.id.toString(),
			name: team.name,
			description: team.description || "",
			role: team.role || "Zespół",
			icon: team.icon || "Users",
			status: team.status,
			email: team.email,
			parent_id: team.parent_id?.toString() || null,
		});
	} catch (error) {
		logger.error("âťŚ Błąd edycji zespołu:", error);
		res.status(500).json({ error: "Nie udało się edytować zespołu" });
	}
});

app.post("/api/admin/teams", authMiddleware, async (req: any, res) => {
	try {
		const userRole = req.user?.role;

		if (userRole !== "admin" && userRole !== "board" && userRole !== "Zarząd") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const { name, description, role, icon, email, parent_id } = req.body;

		if (!name) {
			return res.status(400).json({ error: "Nazwa zespołu jest wymagana" });
		}

		const team = await prisma.team.create({
			data: {
				name,
				description: description || "",
				role: role || "Zespół",
				icon: icon || "Users",
				status: "active",
				email: email || null,
				parent_id: parent_id ? parseInt(parent_id) : null,
			},
		});

		res.status(201).json({
			id: team.id.toString(),
			name: team.name,
			description: team.description || "",
			role: team.role || "Zespół",
			icon: team.icon || "Users",
			status: team.status,
			email: team.email,
			parent_id: team.parent_id?.toString() || null,
			created_at: team.created_at,
			members: [],
		});
	} catch (error) {
		res.status(500).json({ error: "Nie udało się utworzyć zespołu" });
	}
});

app.delete("/api/admin/teams/:id", authMiddleware, async (req: any, res) => {
	try {
		const userRole = req.user?.role;
		const teamId = parseInt(req.params.id);

		if (userRole !== "admin" && userRole !== "board" && userRole !== "Zarząd") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const team = await prisma.team.findUnique({
			where: { id: teamId },
		});

		if (!team) {
			return res.status(404).json({ error: "Zespół nie istnieje" });
		}

		await prisma.team.update({
			where: { id: teamId },
			data: { status: "inactive" },
		});

		res.json({ success: true, message: "Zespół usunięty" });
	} catch (error) {
		res.status(500).json({ error: "Nie udało się usunąć zespołu" });
	}
});

app.post("/api/admin/team-members", authMiddleware, async (req: any, res) => {
	try {
		const userRole = req.user?.role;

		if (userRole !== "admin" && userRole !== "board" && userRole !== "Zarząd") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const { team_id, user_id, role, is_leader } = req.body;

		if (!team_id || !user_id) {
			return res.status(400).json({ error: "team_id i user_id są wymagane" });
		}

		const user = await prisma.user.findUnique({
			where: { id: parseInt(user_id) },
		});

		if (!user) {
			return res.status(404).json({ error: "Użytkownik nie istnieje" });
		}

		const team = await prisma.team.findUnique({
			where: { id: parseInt(team_id) },
		});

		if (!team) {
			return res.status(404).json({ error: "Zespół nie istnieje" });
		}

		const existing = await prisma.teamMember.findFirst({
			where: {
				team_id: parseInt(team_id),
				user_id: parseInt(user_id),
			},
		});

		if (existing) {
			return res
				.status(400)
				.json({ error: "Użytkownik już jest w tym zespole" });
		}

		const teamMember = await prisma.teamMember.create({
			data: {
				team_id: parseInt(team_id),
				user_id: parseInt(user_id),
				role: role || "Członek",
				is_leader: is_leader || false,
			},
			include: {
				user: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
						email: true,
						functional_role: true,
						province: true,
					},
				},
			},
		});

		res.status(201).json({
			id: teamMember.id.toString(),
			team_id: teamMember.team_id.toString(),
			user_id: teamMember.user_id.toString(),
			first_name: teamMember.user.first_name,
			last_name: teamMember.user.last_name,
			email: teamMember.user.email,
			functional_role: teamMember.user.functional_role || "",
			province: teamMember.user.province || "",
			role_in_team: teamMember.role || "Członek",
			is_leader: teamMember.is_leader || false,
		});
	} catch (error) {
		res.status(500).json({ error: "Nie udało się dodać członka do zespołu" });
	}
});

app.delete(
	"/api/admin/team-members/:id",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userRole = req.user?.role;
			const memberId = parseInt(req.params.id);

			if (
				userRole !== "admin" &&
				userRole !== "board" &&
				userRole !== "Zarząd"
			) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const teamMember = await prisma.teamMember.findUnique({
				where: { id: memberId },
			});

			if (!teamMember) {
				return res
					.status(404)
					.json({ error: "Nie znaleziono członka w zespole" });
			}

			await prisma.teamMember.delete({
				where: { id: memberId },
			});

			res.json({ success: true, message: "Usunięto członka z zespołu" });
		} catch (error) {
			res.status(500).json({ error: "Nie udało się usunąć członka z zespołu" });
		}
	},
);

app.put(
	"/api/admin/team-members/:id",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userRole = req.user?.role;
			const memberId = parseInt(req.params.id);

			if (
				userRole !== "admin" &&
				userRole !== "board" &&
				userRole !== "Zarząd"
			) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const { role, is_leader, role_in_team } = req.body;

			const updateData: any = {};

			if (role !== undefined) {
				updateData.role = role;
			}
			if (is_leader !== undefined) {
				updateData.is_leader = is_leader;
			}

			if (role_in_team !== undefined) {
				updateData.role = role_in_team;
			}

			const teamMember = await prisma.teamMember.update({
				where: { id: memberId },
				data: updateData,
				include: {
					user: {
						select: {
							id: true,
							first_name: true,
							last_name: true,
							email: true,
							functional_role: true,
							province: true,
						},
					},
				},
			});

			res.json({
				id: teamMember.id.toString(),
				team_id: teamMember.team_id.toString(),
				user_id: teamMember.user_id.toString(),
				first_name: teamMember.user.first_name,
				last_name: teamMember.user.last_name,
				email: teamMember.user.email,
				functional_role: teamMember.user.functional_role || "",
				province: teamMember.user.province || "",
				role_in_team: teamMember.role || "Członek",
				is_leader: teamMember.is_leader || false,
			});
		} catch (error) {
			console.error("âťŚ Błąd zmiany roli członka:", error);
			res.status(500).json({ error: "Nie udało się zmienić roli" });
		}
	},
);
app.get("/api/tasks/:id", authMiddleware, async (req: any, res) => {
	try {
		const { id } = req.params;
		const taskId = parseInt(id);
		if (isNaN(taskId)) {
			return res.status(400).json({ error: "Nieprawidłowe ID zadania" });
		}

		const task = await prisma.task.findUnique({
			where: { id: taskId },
			include: {
				assignedTo: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
						email: true,
					},
				},
				createdBy: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
						email: true,
					},
				},
				project: {
					select: {
						id: true,
						name: true,
						pillar: true,
					},
				},
				comments: {
					include: {
						user: {
							select: {
								id: true,
								first_name: true,
								last_name: true,
							},
						},
					},
				},
			},
		});

		if (!task) {
			return res.status(404).json({ error: "Nie znaleziono zadania" });
		}

		res.json(task);
	} catch (error) {
		logger.error("âťŚ Błąd pobierania zadania:", error);
		res.status(500).json({ error: "Nie udało się pobrać zadania" });
	}
});

app.get("/api/auth/me", async (req, res) => {
	try {
		const authHeader = req.headers.authorization;
		if (!authHeader || !authHeader.startsWith("Bearer ")) {
			return res.status(401).json({ error: "Brak tokena" });
		}

		const token = authHeader.split(" ")[1];

		try {
			const decoded = jwt.verify(token, JWT_SECRET) as any;

			const user = await prisma.user.findUnique({
				where: { id: decoded.id },
				select: {
					id: true,
					email: true,
					first_name: true,
					last_name: true,
					role_id: true,
					team: true,
					status: true,
				},
			});

			if (!user) {
				return res.status(404).json({ error: "Użytkownik nie znaleziony" });
			}

			res.json({
				id: user.id.toString(),
				email: user.email,
				first_name: user.first_name,
				last_name: user.last_name,
				role: mapRoleId(user.role_id),
				team: user.team,
				status: user.status,
			});
		} catch (jwtError) {
			console.error(" Błąd JWT:", jwtError);
			return res.status(401).json({ error: "Nieprawidłowy token" });
		}
	} catch (error) {
		console.error(" Błąd pobierania profilu:", error);
		res.status(500).json({ error: "Błąd serwera" });
	}
});

app.post("/api/tasks", authMiddleware, async (req: any, res) => {
	try {
		const userId = req.user?.id;
		const {
			title,
			description,
			status,
			priority,
			assignedTo,
			assignedUsers,
			projectId,
			dueDate,
			tags,
			requiresFeedback,
			feedbackType,
			pillar,
			assignedType,
			assigned_type,
			assignedGroup,
			assigned_group,
			coordinatorId,
			coordinator_id,
		} = req.body;

		if (!title || !dueDate) {
			return res
				.status(400)
				.json({ error: "Wszystkie wymagane pola muszą być wypełnione" });
		}

		const resolvedAssignedType =
			String(assignedType || assigned_type || "user").trim() || "user";
		const rawAssignedGroup = assignedGroup ?? assigned_group ?? null;
		const resolvedAssignedGroup =
			typeof rawAssignedGroup === "string"
				? rawAssignedGroup.trim() || null
				: null;

		let teamLeaderId: number | null = null;
		if (resolvedAssignedType === "team" && resolvedAssignedGroup) {
			const matchedTeam = await prisma.team.findFirst({
				where: {
					name: resolvedAssignedGroup,
				},
				select: { id: true },
			});

			const teamIdToLookup = matchedTeam?.id
				? matchedTeam.id
				: (() => {
						const allTeamsPromise = prisma.team.findMany({
							select: { id: true, name: true },
						});
						return allTeamsPromise;
					})();

			let targetTeamId: number | null = matchedTeam?.id ?? null;
			if (!targetTeamId) {
				const allTeams = await prisma.team.findMany({
					select: { id: true, name: true },
				});
				const needle = resolvedAssignedGroup.trim().toLowerCase();
				const found = allTeams.find(
					(t: any) =>
						String(t.name || "")
							.trim()
							.toLowerCase() === needle,
				);
				targetTeamId = found?.id ?? null;
			}

			if (targetTeamId) {
				const teamLeader = await prisma.teamMember.findFirst({
					where: {
						team_id: targetTeamId,
						is_leader: true,
					},
					select: { user_id: true },
				});
				if (teamLeader?.user_id) {
					teamLeaderId = Number(teamLeader.user_id);
				}
			}
		}

		const explicitCoordinatorId = coordinatorId ?? coordinator_id ?? null;
		const parsedCoordinatorId =
			explicitCoordinatorId !== null && explicitCoordinatorId !== ""
				? parseInt(String(explicitCoordinatorId), 10)
				: NaN;

		const resolvedCoordinatorId =
			resolvedAssignedType === "team"
				? (teamLeaderId ??
					(!Number.isNaN(parsedCoordinatorId) ? parsedCoordinatorId : null))
				: !Number.isNaN(parsedCoordinatorId)
					? parsedCoordinatorId
					: null;

		const rawAssignedTo =
			resolvedAssignedType === "team" && resolvedCoordinatorId
				? resolvedCoordinatorId
				: assignedTo;

		const parsedAssignedTo = parseInt(String(rawAssignedTo ?? ""), 10);
		if (Number.isNaN(parsedAssignedTo)) {
			return res.status(400).json({ error: "Nieprawidłowy wykonawca" });
		}

		const baseAssignedUsers: (string | number)[] =
			Array.isArray(assignedUsers) && assignedUsers.length > 0
				? assignedUsers
				: [parsedAssignedTo];

		const normalizedAssignedUsers: string[] =
			resolvedAssignedType === "team" && resolvedCoordinatorId
				? [String(resolvedCoordinatorId)]
				: Array.from(
						new Set(
							baseAssignedUsers.map((id) => String(id).trim()).filter(Boolean),
						),
					);

		// 1. Utwórz zadanie
		const task = await prisma.task.create({
			data: {
				title,
				description,
				status: status || "todo",
				priority: priority || "medium",
				assigned_to: parsedAssignedTo,
				assigned_users:
					normalizedAssignedUsers.length > 0
						? JSON.stringify(normalizedAssignedUsers)
						: null,
				created_by: parseInt(String(userId), 10),
				project_id: projectId ? parseInt(String(projectId), 10) : null,
				due_date: new Date(dueDate),
				tags: tags ? JSON.stringify(tags) : null,
				requires_feedback: requiresFeedback || false,
				feedback_type: feedbackType || "text",
				pillar: pillar || null,
				assigned_type: resolvedAssignedType,
				assigned_group: resolvedAssignedGroup,
			},
		});

		if (normalizedAssignedUsers.length > 1) {
			await prisma.taskAssignee.createMany({
				data: normalizedAssignedUsers.map((uid) => ({
					task_id: task.id,
					user_id: parseInt(uid, 10),
					status: "todo",
				})),
			});
		}

		// 2. Wyślij maile do koordynatora / przypisanych (w tle)
		try {
			const mailTargetIds: number[] =
				resolvedAssignedType === "team" && resolvedCoordinatorId
					? [resolvedCoordinatorId]
					: Array.from(
							new Set([
								parsedAssignedTo,
								...normalizedAssignedUsers.map((id) => parseInt(id, 10)),
							]),
						).filter((id) => !Number.isNaN(id));

			const recipients = await prisma.user.findMany({
				where: { id: { in: mailTargetIds } },
				select: { id: true, first_name: true, email: true },
			});

			const dueDateFormatted = new Date(dueDate).toLocaleDateString("pl-PL", {
				day: "numeric",
				month: "long",
				year: "numeric",
			});

			for (const recipient of recipients) {
				if (!recipient.email) continue;

				const { subject, html } = newTaskEmail({
					memberName: recipient.first_name || "Członku",
					taskTitle: title,
					taskDescription: description,
					taskPriority: priority,
					taskDueDate: dueDateFormatted,
					taskUrl: `${process.env.APP_URL || "https://panel.silamlodych.pl"}/tasks/${task.id}`,
				});

				enqueueMail({ to: recipient.email, subject, html });
			}
		} catch (mailError) {
			logger.error("[TASKS] Błąd przygotowania maila:", mailError);
		}

		// 3. Odpowiedz od razu
		res.status(201).json({
			id: task.id.toString(),
			title: task.title,
			description: task.description,
			status: task.status,
			priority: task.priority,
			assignedTo: task.assigned_to.toString(),
			assignedUsers: task.assigned_users ? JSON.parse(task.assigned_users) : [],
			createdBy: task.created_by.toString(),
			projectId: task.project_id?.toString() || null,
			dueDate: task.due_date.toISOString(),
			createdAt: task.created_at.toISOString(),
			updatedAt: task.updated_at.toISOString(),
			tags: task.tags ? JSON.parse(task.tags) : [],
			requiresFeedback: task.requires_feedback || false,
			feedbackType: task.feedback_type || "text",
			assignedType: task.assigned_type || "user",
			assignedGroup: task.assigned_group || null,
			coordinatorId: resolvedCoordinatorId
				? String(resolvedCoordinatorId)
				: null,
			pillar: task.pillar || null,
		});
	} catch (error) {
		logger.error(" Błąd tworzenia zadania:", error);
		res.status(500).json({ error: "Nie udało się utworzyć zadania" });
	}
});
app.post("/api/tasks/:id/claim", authMiddleware, async (req: any, res) => {
	try {
		const taskId = parseInt(req.params.id, 10);
		const userId = parseInt(String(req.user?.id), 10);

		if (Number.isNaN(taskId) || Number.isNaN(userId)) {
			return res.status(400).json({ error: "Nieprawidłowe dane" });
		}

		const task = await prisma.task.findUnique({ where: { id: taskId } });
		if (!task) {
			return res.status(404).json({ error: "Nie znaleziono zadania" });
		}

		if (task.assigned_type !== "team") {
			return res.status(400).json({ error: "To nie jest zadanie zespołowe" });
		}

		if (task.status === "done") {
			return res.status(400).json({ error: "Zadanie jest już zakończone" });
		}

		const currentAssignee = await prisma.taskAssignee.findFirst({
			where: { task_id: taskId },
			orderBy: { id: "asc" },
		});

		// Jeśli ktoś z zespołu już przejął zadanie (i nie jest to ten sam użytkownik)
		if (currentAssignee && currentAssignee.user_id !== userId) {
			const owner = await prisma.user.findUnique({
				where: { id: currentAssignee.user_id },
				select: { first_name: true, last_name: true },
			});
			const ownerName = owner
				? `${owner.first_name || ""} ${owner.last_name || ""}`.trim()
				: "inny członek zespołu";
			return res.status(409).json({
				error: `Zadanie przejął już ${ownerName} (etap: ${currentAssignee.status})`,
			});
		}

		const user = await prisma.user.findUnique({
			where: { id: userId },
			select: { id: true, first_name: true, last_name: true },
		});
		const userName = user
			? `${user.first_name || ""} ${user.last_name || ""}`.trim() ||
				"Użytkownik"
			: "Użytkownik";

		await prisma.task.update({
			where: { id: taskId },
			data: {
				assigned_to: userId,
				assigned_users: JSON.stringify([String(userId)]),
				updated_at: new Date(),
			},
		});

		if (!currentAssignee) {
			await prisma.taskAssignee.create({
				data: {
					task_id: taskId,
					user_id: userId,
					status:
						(task.status as "todo" | "in_progress" | "review" | "done") ||
						"todo",
				},
			});
		}

		res.json({
			ok: true,
			claimedBy: String(userId),
			claimedByName: userName,
			assignedTo: String(userId),
			assignedUsers: [String(userId)],
		});
	} catch (error) {
		console.error("[TASKS] Błąd zgłaszania do zadania:", error);
		res
			.status(500)
			.json({ error: "Nie udało się zgłosić do zadania zespołowego" });
	}
});
app.put("/api/tasks/:id", authMiddleware, async (req: any, res) => {
	try {
		const { id } = req.params;
		const userId = req.user?.id;
		const userRole = req.user?.role;
		const {
			title,
			description,
			status,
			priority,
			assignedTo,
			assignedUsers,
			projectId,
			dueDate,
			tags,
			requiresFeedback,
			feedbackType,
			pillar,
			assignedType,
			assigned_type,
			assignedGroup,
			assigned_group,
		} = req.body;

		const taskId = parseInt(id, 10);
		if (isNaN(taskId)) {
			return res.status(400).json({ error: "Nieprawidłowe ID zadania" });
		}

		const existingTask = await prisma.task.findUnique({
			where: { id: taskId },
		});

		if (!existingTask) {
			return res.status(404).json({ error: "Nie znaleziono zadania" });
		}

		const parseIdArray = (raw: unknown): number[] => {
			if (!raw) return [];
			try {
				const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
				return Array.isArray(parsed)
					? parsed.map((v) => Number(v)).filter((n) => !Number.isNaN(n))
					: [];
			} catch {
				return [];
			}
		};

		const parsedUserId = Number(userId);
		const oldUsers = parseIdArray(existingTask.assigned_users);
		const isInAssignedUsers = oldUsers.includes(parsedUserId);

		const canEdit =
			userRole === "admin" ||
			userRole === "board" ||
			userRole === "coordinator" ||
			existingTask.assigned_to === parsedUserId ||
			isInAssignedUsers;

		if (!canEdit) {
			return res
				.status(403)
				.json({ error: "Brak uprawnień do edycji tego zadania" });
		}

		const resolvedAssignedType =
			assignedType !== undefined
				? assignedType
				: assigned_type !== undefined
					? assigned_type
					: existingTask.assigned_type;

		const resolvedAssignedGroup =
			assignedGroup !== undefined
				? assignedGroup
				: assigned_group !== undefined
					? assigned_group
					: existingTask.assigned_group;

		const task = await prisma.task.update({
			where: { id: taskId },
			data: {
				title: title || existingTask.title,
				description: description ?? existingTask.description,
				status: status || existingTask.status,
				priority: priority || existingTask.priority,
				assigned_to: assignedTo
					? parseInt(assignedTo, 10)
					: existingTask.assigned_to,
				assigned_users:
					assignedUsers !== undefined
						? JSON.stringify(assignedUsers)
						: existingTask.assigned_users,
				project_id:
					projectId !== undefined
						? projectId
							? parseInt(projectId, 10)
							: null
						: existingTask.project_id,
				due_date: dueDate ? new Date(dueDate) : existingTask.due_date,
				tags: tags ? JSON.stringify(tags) : existingTask.tags,
				requires_feedback:
					requiresFeedback !== undefined
						? requiresFeedback
						: existingTask.requires_feedback,
				feedback_type: feedbackType || existingTask.feedback_type,
				pillar: pillar !== undefined ? pillar : existingTask.pillar,
				assigned_type: resolvedAssignedType,
				assigned_group: resolvedAssignedGroup,
				updated_at: new Date(),
			},
		});

		const newUsers = Array.isArray(assignedUsers)
			? assignedUsers
					.map((u: string | number) => Number(u))
					.filter((n) => !Number.isNaN(n))
			: [];

		if (newUsers.length > 1) {
			await prisma.taskAssignee.deleteMany({
				where: { task_id: taskId },
			});
			await prisma.taskAssignee.createMany({
				data: newUsers.map((uid: number) => ({
					task_id: taskId,
					user_id: uid,
					status: "todo",
				})),
			});
		} else if (newUsers.length === 1 && oldUsers.length > 1) {
			await prisma.taskAssignee.deleteMany({
				where: { task_id: taskId },
			});
		}

		res.json({
			id: task.id.toString(),
			title: task.title,
			description: task.description,
			status: task.status,
			priority: task.priority,
			assignedTo: task.assigned_to.toString(),
			assignedUsers: parseIdArray(task.assigned_users).map(String),
			createdBy: task.created_by.toString(),
			projectId: task.project_id?.toString() || null,
			dueDate: task.due_date.toISOString(),
			createdAt: task.created_at.toISOString(),
			updatedAt: task.updated_at.toISOString(),
			tags: task.tags ? JSON.parse(task.tags) : [],
			requiresFeedback: task.requires_feedback || false,
			feedbackType: task.feedback_type || "text",
			assignedType: task.assigned_type || "user",
			assignedGroup: task.assigned_group || null,
		});
	} catch (error) {
		console.error(" [BACKEND] Błąd aktualizacji zadania:", error);
		res.status(500).json({ error: "Nie udało się zaktualizować zadania" });
	}
});

app.get(
	"/api/admin/attendance-ranking",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userRole = req.user?.role;

			if (
				userRole !== "admin" &&
				userRole !== "board" &&
				userRole !== "Zarząd"
			) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const { limit = 50, search = "" } = req.query;
			const limitNum = parseInt(limit as string) || 50;

			const users = await prisma.user.findMany({
				where: {
					is_active: true,
					...(search
						? {
								OR: [
									{ first_name: { contains: search as string } },
									{ last_name: { contains: search as string } },
									{ email: { contains: search as string } },
								],
							}
						: {}),
				},
				select: {
					id: true,
					first_name: true,
					last_name: true,
					email: true,
					attendance_percentage: true,
					functional_role: true,
					team: true,
					team_members: {
						include: {
							team: true,
						},
					},
				},
			});

			const usersWithAttendance = await Promise.all(
				users.map(async (user) => {
					let attendance: number | null = null;

					if (
						user.attendance_percentage !== null &&
						user.attendance_percentage !== undefined
					) {
						if (
							typeof user.attendance_percentage === "object" &&
							"toNumber" in user.attendance_percentage
						) {
							attendance = user.attendance_percentage.toNumber();
						} else {
							attendance = Number(user.attendance_percentage);
						}
					}

					if (attendance === null || attendance === 92) {
						try {
							const connection = await mysql.createConnection({
								host: process.env.FREKWENCJA_DB_HOST || "57.128.253.89",
								user: process.env.FREKWENCJA_DB_USER || "czarnecki",
								password: process.env.FREKWENCJA_DB_PASSWORD || "",
								database: process.env.FREKWENCJA_DB_NAME || "SM_Frekwencja",
								port: parseInt(process.env.FREKWENCJA_DB_PORT || "3306"),
							});

							const [rows] = await connection.execute(
								`
            SELECT 
              ROUND(
                SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END)
                /
                COUNT(a.id)
                * 100,
                2
              ) AS attendance_percentage
            FROM att_members m
            LEFT JOIN att_attendance a ON a.member_id = m.id
            WHERE m.email = ?
            GROUP BY m.id, m.email
            `,
								[user.email],
							);

							await connection.end();

							const result = rows as Array<{ attendance_percentage: number }>;
							if (
								result.length > 0 &&
								result[0].attendance_percentage !== null
							) {
								attendance = Number(result[0].attendance_percentage);
							}
						} catch (dbError) {}
					}

					const teams = user.team_members
						.map((tm) => tm.team?.name)
						.filter(Boolean);
					const teamString =
						teams.length > 0 ? teams.join(", ") : user.team || "Brak zespołu";

					return {
						id: user.id,
						first_name: user.first_name,
						last_name: user.last_name,
						fullName: `${user.first_name || ""} ${user.last_name || ""}`.trim(),
						email: user.email,
						attendance_percentage: attendance,
						functional_role: user.functional_role || "Członek",
						team: teamString,
						is_default: attendance === 92 || attendance === null,
					};
				}),
			);

			const topFive = usersWithAttendance
				.filter(
					(u) =>
						u.attendance_percentage !== null && u.attendance_percentage !== 92,
				)
				.sort(
					(a, b) =>
						(b.attendance_percentage ?? 0) - (a.attendance_percentage ?? 0),
				)
				.slice(0, 10)
				.map((u) => ({
					...u,
					attendance_percentage:
						Number(u.attendance_percentage?.toFixed(1)) || 0,
				}));

			const bottomFive = usersWithAttendance
				.filter(
					(u) =>
						u.attendance_percentage !== null &&
						u.attendance_percentage !== 92 &&
						u.attendance_percentage > 0,
				)
				.sort(
					(a, b) =>
						(a.attendance_percentage ?? 0) - (b.attendance_percentage ?? 0),
				)
				.slice(0, 10)
				.map((u) => ({
					...u,
					attendance_percentage:
						Number(u.attendance_percentage?.toFixed(1)) || 0,
				}));

			const noDataUsers = usersWithAttendance
				.filter(
					(u) =>
						u.attendance_percentage === null || u.attendance_percentage === 92,
				)
				.map((u) => ({
					...u,
					attendance_percentage: 0,
					is_no_data: true,
				}));

			const allUsers = usersWithAttendance
				.sort((a, b) => {
					const aVal = a.attendance_percentage ?? -1;
					const bVal = b.attendance_percentage ?? -1;
					if (aVal === -1 && bVal === -1) return 0;
					if (aVal === -1) return 1;
					if (bVal === -1) return -1;
					return bVal - aVal;
				})
				.slice(0, limitNum)
				.map((u) => ({
					...u,
					attendance_percentage:
						Number(u.attendance_percentage?.toFixed(1)) || 0,
				}));

			logger.debug(
				" TOP 5 przed wysłaniem:",
				JSON.stringify(
					topFive.map((u) => ({
						name: u.fullName,
						attendance: u.attendance_percentage,
					})),
					null,
					2,
				),
			);

			logger.debug(
				" BOTTOM 5 przed wysłaniem:",
				JSON.stringify(
					bottomFive.map((u) => ({
						name: u.fullName,
						attendance: u.attendance_percentage,
					})),
					null,
					2,
				),
			);
			res.json({
				topFive,
				bottomFive,
				noDataUsers,
				allUsers,
				total: usersWithAttendance.length,
				hasMore: usersWithAttendance.length > limitNum,
			});
		} catch (error) {
			logger.error(" Błąd pobierania rankingu frekwencji:", error);
			res.status(500).json({
				error: "Nie udało się pobrać rankingu frekwencji",
				details: error instanceof Error ? error.message : "Unknown error",
			});
		}
	},
);
app.post(
	"/api/tasks/:id/feedback",
	authMiddleware,
	tasksUpload.single("file"),
	async (req: any, res) => {
		try {
			const { id } = req.params;
			const userId = req.user?.id;
			const { feedbackText } = req.body;
			const file = req.file;

			const task = await prisma.task.findUnique({
				where: { id: parseInt(id) },
			});

			if (!task) {
				return res.status(404).json({ error: "Nie znaleziono zadania" });
			}

			if (task.assigned_to !== parseInt(userId)) {
				return res.status(403).json({
					error: "Tylko osoba przypisana może dodać odpowiedź",
				});
			}

			if (!task.requires_feedback) {
				return res.status(400).json({
					error: "To zadanie nie wymaga odpowiedzi zwrotnej",
				});
			}

			if (task.feedback_submitted_at) {
				return res.status(400).json({
					error: "Odpowiedź zwrotna została już dodana",
				});
			}

			const updateData: any = {
				feedback_submitted_at: new Date(),
			};

			if (task.feedback_type === "text") {
				if (!feedbackText || !feedbackText.trim()) {
					return res.status(400).json({
						error: "Odpowiedź tekstowa jest wymagana",
					});
				}
				updateData.feedback_text = feedbackText.trim();
			} else if (task.feedback_type === "file") {
				if (!file) {
					return res.status(400).json({
						error: "Plik z odpowiedzią jest wymagany",
					});
				}
				updateData.feedback_file = `/uploads/tasks/${file.filename}`;
				updateData.feedback_file_name = Buffer.from(
					file.originalname,
					"latin1",
				).toString("utf8");
				updateData.feedback_file_size = file.size;
				updateData.feedback_file_type = file.mimetype;
			}

			const updatedTask = await prisma.task.update({
				where: { id: parseInt(id) },
				data: updateData,
			});

			res.json({
				success: true,
				message: "Odpowiedź zwrotna została dodana",
				feedbackText: updatedTask.feedback_text,
				feedbackFile: updatedTask.feedback_file,
				feedbackFileName: updatedTask.feedback_file_name,
				feedbackSubmittedAt: updatedTask.feedback_submitted_at?.toISOString(),
			});
		} catch (error) {
			console.error("âťŚ [FEEDBACK] Błąd:", error);

			if (req.file) {
				const filePath = path.join(tasksUploadDir, req.file.filename);
				if (fs.existsSync(filePath)) {
					fs.unlinkSync(filePath);
				}
			}

			res.status(500).json({
				error: "Nie udało się dodać odpowiedzi zwrotnej",
				details: error instanceof Error ? error.message : "Unknown error",
			});
		}
	},
);

app.delete("/api/tasks/:id", authMiddleware, async (req: any, res: any) => {
	try {
		const taskId = parseInt(req.params.id);
		const userId = req.user?.id;

		const task = await prisma.task.findUnique({
			where: { id: taskId },
			include: {
				assignedTo: true,
			},
		});

		if (!task) {
			return res.status(404).json({ error: "Zadanie nie istnieje" });
		}

		const user = await prisma.user.findUnique({
			where: { id: userId },
		});

		if (!user) {
			return res.status(404).json({ error: "Użytkownik nie znaleziony" });
		}

		const userRole = await prisma.roles.findUnique({
			where: { id: user.role_id || 4 },
		});

		const roleName = userRole?.name || "member";

		let canDelete = false;

		if (
			roleName === "admin" ||
			roleName === "board" ||
			roleName === "Prezes" ||
			roleName === "Wiceprezes"
		) {
			canDelete = true;
		}

		const isLeader = await prisma.teamMember.findFirst({
			where: {
				user_id: userId,
				is_leader: true,
			},
		});

		if (isLeader) {
			if (task.pillar && user.pillars && user.pillars.includes(task.pillar)) {
				canDelete = true;
			} else if (task.assigned_group && user.team === task.assigned_group) {
				canDelete = true;
			} else if (task.assigned_to === userId) {
				canDelete = true;
			}
		}

		if (task.created_by === userId) {
			canDelete = true;
		}

		if (!canDelete) {
			return res.status(403).json({
				error: "Brak uprawnień do usuwania zadań",
				details: {
					role: roleName,
					isLeader: !!isLeader,
					taskPillar: task.pillar,
					userPillars: user.pillars,
					assignedTo: task.assigned_to,
					createdBy: task.created_by,
				},
			});
		}

		await prisma.task.delete({
			where: { id: taskId },
		});

		res.json({ success: true });
	} catch (error) {
		console.error("âťŚ Błąd usuwania:", error);
		res.status(500).json({ error: "Nie udało się usunąć zadania" });
	}
});

app.get("/api/admin/available-users", authMiddleware, async (req: any, res) => {
	try {
		const userRole = req.user?.role;

		if (userRole !== "admin" && userRole !== "board" && userRole !== "Zarząd") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const users = await prisma.user.findMany({
			where: {
				is_active: true,

				role_id: { not: 1 },
			},
			select: {
				id: true,
				first_name: true,
				last_name: true,
				email: true,
				functional_role: true,
				province: true,
				team_members: {
					select: {
						team_id: true,
					},
				},
			},
			orderBy: {
				first_name: "asc",
			},
		});

		const formattedUsers = users.map((user: any) => ({
			id: user.id.toString(),
			first_name: user.first_name,
			last_name: user.last_name,
			email: user.email,
			functional_role: user.functional_role || "",
			province: user.province || "",
			team_ids: user.team_members.map((tm: any) => tm.team_id.toString()),
		}));

		res.json(formattedUsers);
	} catch (error) {
		res.status(500).json({ error: "Nie udało się pobrać użytkowników" });
	}
});

app.get("/api/admin/logs", authMiddleware, async (req: any, res) => {
	try {
		const userRole = req.user?.role;

		if (userRole !== "admin" && userRole !== "board" && userRole !== "Zarząd") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const page = parseInt(req.query.page as string) || 1;
		const limit = parseInt(req.query.limit as string) || 15;
		const search = (req.query.search as string) || "";
		const category = (req.query.category as string) || "";
		const action = (req.query.action as string) || "";
		const status = (req.query.status as string) || "";

		const skip = (page - 1) * limit;

		const where: any = {};

		if (category && category !== "all") {
			where.category = category;
		}
		if (action && action !== "all") {
			where.action_type = action;
		}
		if (status && status !== "all") {
			where.status = status;
		}
		if (search) {
			where.OR = [
				{ user_name: { contains: search } },
				{ entity_name: { contains: search } },
				{ endpoint: { contains: search } },
			];
		}

		const logs = await prisma.systemLog.findMany({
			where,
			orderBy: { created_at: "desc" },
			skip,
			take: limit,
		});

		const total = await prisma.systemLog.count({ where });

		res.json({
			logs: logs.map((log: any) => ({
				...log,
				id: log.id.toString(),
			})),
			total,
			page,
			totalPages: Math.ceil(total / limit),
			limit,
		});
	} catch (error) {
		res.status(500).json({ error: "Nie udało się pobrać logów" });
	}
});
let isSyncingContributions = false;

async function runSyncContributionsSafe(source: string) {
	if (isSyncingContributions) return;
	isSyncingContributions = true;
	try {
		await syncContributions();
	} catch (error) {
		logger.error(`[Contributions:${source}] Błąd synchronizacji:`, error);
	} finally {
		isSyncingContributions = false;
	}
}

cron.schedule("0 1,17 * * *", () => {
	void runSyncContributionsSafe("cron");
});

if (process.env.SYNC_CONTRIBUTIONS_ON_STARTUP !== "false") {
	void runSyncContributionsSafe("startup");
}
setTimeout(async () => {
	try {
		await syncAttendance();
	} catch (error) {}
}, 10000);
setTimeout(async () => {
	try {
		await syncMembers();
	} catch (error) {}
}, 5000);

app.get(
	"/api/admin/onboarding-contacts",
	authMiddleware,
	async (req: any, res: any) => {
		try {
			const userRole = req.user?.role;

			if (
				userRole !== "admin" &&
				userRole !== "board" &&
				userRole !== "Zarząd"
			) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const users = await prisma.user.findMany({
				where: {
					is_active: true,
				},
				select: {
					id: true,
					first_name: true,
					last_name: true,
					email: true,
					phone: true,
					province: true,
					onboarding_data: {
						orderBy: { created_at: "desc" },
						take: 1,
					},
				},
			});

			const formattedContacts = users
				.map((user: any) => {
					const onboarding = user.onboarding_data?.[0] || {};

					const hasContacts =
						(onboarding.sala_contacts &&
							onboarding.sala_contacts !== "[]" &&
							onboarding.sala_contacts !== '[""]') ||
						(onboarding.mp_contacts &&
							onboarding.mp_contacts !== "[]" &&
							onboarding.mp_contacts !== '[""]') ||
						(onboarding.institution_contacts &&
							onboarding.institution_contacts !== "[]" &&
							onboarding.institution_contacts !== '[""]') ||
						(onboarding.other_contacts &&
							onboarding.other_contacts !== "[]" &&
							onboarding.other_contacts !== '[""]');

					if (!hasContacts) return null;

					const parseJSON = (data: any) => {
						if (!data) return [];
						try {
							const parsed = JSON.parse(data);
							return Array.isArray(parsed) ? parsed : [];
						} catch (e) {
							return [];
						}
					};

					return {
						id: user.id.toString(),
						userId: user.id.toString(),
						userName:
							`${user.first_name || ""} ${user.last_name || ""}`.trim() ||
							"Nieznany",
						email: user.email || "",
						phone: user.phone || "",
						province: user.province || "",
						salaContacts: parseJSON(onboarding.sala_contacts),
						mpContacts: parseJSON(onboarding.mp_contacts),
						institutionContacts: parseJSON(onboarding.institution_contacts),
						otherContacts: parseJSON(onboarding.other_contacts),
						developmentAreas: parseJSON(onboarding.development_areas),
						skills: parseJSON(onboarding.skills),
						experience: onboarding.experience || "none",
						availability: onboarding.availability || "",
						description: onboarding.description || "",
					};
				})
				.filter(Boolean);

			res.json(formattedContacts);
		} catch (error) {
			console.error(" Błąd pobierania kontaktów onboardingu:", error);
			res.status(500).json({
				error: "Nie udało się pobrać kontaktów",
				details: error instanceof Error ? error.message : "Unknown error",
			});
		}
	},
);

app.post(
	"/api/notifications/task-created",
	authMiddleware,
	async (req: any, res) => {
		try {
			const { userId, taskId, taskTitle, createdBy } = req.body;

			const userIds = Array.isArray(userId) ? userId : [userId];

			for (const uid of userIds) {
				await prisma.notification.create({
					data: {
						user_id: parseInt(uid),
						title: "Nowe zadanie",
						message: `${createdBy} przypisał/a Ci zadanie: "${taskTitle}"`,
						type: "info",
						read: false,
						link: `/tasks/${taskId}`,
						target: "user",
						created_at: new Date(),
					},
				});
			}

			res.json({ success: true, count: userIds.length });
		} catch (error) {
			console.error("âťŚ Błąd tworzenia powiadomień:", error);
			res.status(500).json({ error: "Nie udało się utworzyć powiadomień" });
		}
	},
);

app.post("/api/tasks/recurring", authMiddleware, async (req: any, res) => {
	try {
		const userId = req.user?.id;
		const {
			title,
			description,
			status,
			priority,
			assignedTo,
			assignedUsers,
			projectId,
			dueDate,
			tags,
			requiresFeedback,
			feedbackType,
			recurrencePattern,
			recurrenceEndDate,
			assignedType,
			assignedGroup,
			pillar,
		} = req.body;

		const parentTask = await prisma.task.create({
			data: {
				title,
				description,
				status: status || "todo",
				priority: priority || "medium",
				assigned_to: parseInt(assignedTo),
				created_by: parseInt(userId),
				project_id: projectId ? parseInt(projectId) : null,
				due_date: new Date(dueDate),
				tags: tags ? JSON.stringify(tags) : null,
				requires_feedback: requiresFeedback || false,
				feedback_type: feedbackType || "text",
				assigned_type: assignedType || "user",
				assigned_group: assignedGroup || null,
				is_recurring: true,
				recurrence_pattern: recurrencePattern || "weekly",
				recurrence_end_date: new Date(recurrenceEndDate),
				pillar: pillar || null,
			},
		});

		const childTasks = [];
		const startDate = new Date(dueDate);
		const endDate = new Date(recurrenceEndDate);
		const currentDate = new Date(startDate);
		let count = 0;

		while (currentDate <= endDate && count < 100) {
			count++;

			if (recurrencePattern === "daily") {
				currentDate.setDate(currentDate.getDate() + 1);
			} else if (recurrencePattern === "weekly") {
				currentDate.setDate(currentDate.getDate() + 7);
			} else if (recurrencePattern === "monthly") {
				currentDate.setMonth(currentDate.getMonth() + 1);
			}

			if (currentDate > endDate) break;

			const childTask = await prisma.task.create({
				data: {
					title: `${title} (${currentDate.toLocaleDateString("pl-PL")})`,
					description,
					status: "todo",
					priority: priority || "medium",
					assigned_to: parseInt(assignedTo),
					created_by: parseInt(userId),
					project_id: projectId ? parseInt(projectId) : null,
					due_date: new Date(currentDate),
					tags: tags ? JSON.stringify(tags) : null,
					requires_feedback: requiresFeedback || false,
					feedback_type: feedbackType || "text",
					assigned_type: assignedType || "user",
					assigned_group: assignedGroup || null,
					parent_task_id: parentTask.id,
					is_recurring: false,
				},
			});
			childTasks.push(childTask);
		}

		res.status(201).json({
			parent: parentTask,
			children: childTasks,
			count: childTasks.length,
		});
	} catch (error) {
		console.error("âťŚ Błąd tworzenia zadania cyklicznego:", error);
		res
			.status(500)
			.json({ error: "Nie udało się utworzyć zadania cyklicznego" });
	}
});

app.get(
	"/api/tasks/:taskId/comments",
	authMiddleware,
	async (req: any, res) => {
		try {
			const { taskId } = req.params;

			const comments = await prisma.taskComment.findMany({
				where: { task_id: parseInt(taskId) },
				include: {
					user: {
						select: {
							id: true,
							first_name: true,
							last_name: true,
							email: true,
						},
					},
				},
				orderBy: { created_at: "asc" },
			});

			res.json(
				comments.map((c) => ({
					id: c.id.toString(),
					taskId: c.task_id.toString(),
					userId: c.user_id.toString(),
					userName: c.user
						? `${c.user.first_name || ""} ${c.user.last_name || ""}`.trim()
						: "Nieznany",
					content: c.content,
					createdAt: c.created_at.toISOString(),
				})),
			);
		} catch (error) {
			console.error("âťŚ Błąd pobierania komentarzy:", error);
			res.status(500).json({ error: "Nie udało się pobrać komentarzy" });
		}
	},
);

app.post(
	"/api/tasks/:taskId/comments",
	authMiddleware,
	async (req: any, res) => {
		try {
			const { taskId } = req.params;
			const userId = req.user?.id;
			const { content } = req.body;

			if (!content || !content.trim()) {
				return res.status(400).json({ error: "Komentarz nie może być pusty" });
			}

			const comment = await prisma.taskComment.create({
				data: {
					task_id: parseInt(taskId),
					user_id: parseInt(userId),
					content: content.trim(),
				},
				include: {
					user: {
						select: {
							id: true,
							first_name: true,
							last_name: true,
							email: true,
						},
					},
				},
			});

			res.status(201).json({
				id: comment.id.toString(),
				taskId: comment.task_id.toString(),
				userId: comment.user_id.toString(),
				userName: comment.user
					? `${comment.user.first_name || ""} ${comment.user.last_name || ""}`.trim()
					: "Nieznany",
				content: comment.content,
				createdAt: comment.created_at.toISOString(),
			});
		} catch (error) {
			console.error("âťŚ Błąd dodawania komentarza:", error);
			res.status(500).json({ error: "Nie udało się dodać komentarza" });
		}
	},
);

app.delete("/api/comments/:id", authMiddleware, async (req: any, res) => {
	try {
		const { id } = req.params;
		const userId = req.user?.id;
		const userRole = req.user?.role;

		const comment = await prisma.taskComment.findUnique({
			where: { id: parseInt(id) },
		});

		if (!comment) {
			return res.status(404).json({ error: "Nie znaleziono komentarza" });
		}

		const canDelete =
			userRole === "admin" ||
			userRole === "board" ||
			comment.user_id === parseInt(userId);

		if (!canDelete) {
			return res
				.status(403)
				.json({ error: "Brak uprawnień do usunięcia komentarza" });
		}

		await prisma.taskComment.delete({
			where: { id: parseInt(id) },
		});

		res.status(204).send();
	} catch (error) {
		console.error("âťŚ Błąd usuwania komentarza:", error);
		res.status(500).json({ error: "Nie udało się usunąć komentarza" });
	}
});
// Endpoint do zgłaszania nieobecności
// Endpoint do zgłaszania nieobecności (wersja z osobną tabelą)
app.post(
	"/api/tasks/:taskId/absence",
	authMiddleware,
	async (req: any, res: any) => {
		try {
			const { taskId } = req.params;
			const userId = req.user?.id;

			if (!userId) {
				return res.status(401).json({ message: "Brak autoryzacji" });
			}

			// Sprawdź czy zadanie istnieje
			const task = await prisma.task.findUnique({
				where: { id: parseInt(taskId) },
			});

			if (!task) {
				return res.status(404).json({ message: "Zadanie nie istnieje" });
			}

			// Sprawdź czy zadanie należy do użytkownika
			if (task.assigned_to !== userId) {
				return res.status(403).json({ message: "Brak uprawnień" });
			}

			// Sprawdź czy można zgłosić nieobecność (minimum 24h)
			const now = new Date();
			const dueDate = new Date(task.due_date);
			const diffHours = (dueDate.getTime() - now.getTime()) / (1000 * 60 * 60);

			if (diffHours < 24) {
				return res.status(400).json({
					message: "Nieobecność można zgłosić minimum 24h przed wydarzeniem",
				});
			}

			// Sprawdź czy już zgłoszono
			const existingAbsence = await prisma.taskAbsence.findUnique({
				where: {
					task_id_user_id: {
						task_id: parseInt(taskId),
						user_id: userId,
					},
				},
			});

			if (existingAbsence) {
				return res.status(400).json({
					message: "Nieobecność została już zgłoszona",
				});
			}

			// Utwórz zgłoszenie nieobecności
			const absence = await prisma.taskAbsence.create({
				data: {
					task_id: parseInt(taskId),
					user_id: userId,
					status: "pending",
				},
			});

			// Opcjonalnie: wyślij powiadomienie do admina/koordynatora
			try {
				// Znajdź admina lub koordynatora
				const admin = await prisma.user.findFirst({
					where: {
						role_id: 1, // admin
					},
					select: { id: true },
				});

				if (admin) {
					await prisma.notification.create({
						data: {
							user_id: admin.id,
							title: "Zgłoszono nieobecność",
							message: `Użytkownik ${req.user?.first_name || ""} ${req.user?.last_name || ""} zgłosił nieobecność na zadaniu: "${task.title}"`,
							type: "info",
							read: false,
							link: `/tasks/${taskId}`,
							target: "admin",
							created_at: new Date(),
						},
					});
				}
			} catch (notifError) {
				console.error("Błąd tworzenia powiadomienia:", notifError);
			}

			res.json({
				success: true,
				message: "Nieobecność zgłoszona pomyślnie",
				absence: {
					id: absence.id,
					taskId: absence.task_id,
					status: absence.status,
					reportedAt: absence.reported_at,
				},
			});
		} catch (error) {
			console.error("Błąd zgłaszania nieobecności:", error);
			res.status(500).json({
				message: "Wystąpił błąd podczas zgłaszania nieobecności",
				error: error instanceof Error ? error.message : "Unknown error",
			});
		}
	},
);

// Endpoint do sprawdzania statusu zgłoszenia nieobecności
app.get(
	"/api/tasks/:taskId/absence-status",
	authMiddleware,
	async (req: any, res: any) => {
		try {
			const { taskId } = req.params;
			const userId = req.user?.id;

			if (!userId) {
				return res.status(401).json({ message: "Brak autoryzacji" });
			}

			const absence = await prisma.taskAbsence.findUnique({
				where: {
					task_id_user_id: {
						task_id: parseInt(taskId),
						user_id: userId,
					},
				},
			});

			res.json({
				hasReported: !!absence,
				status: absence?.status || null,
				reportedAt: absence?.reported_at || null,
			});
		} catch (error) {
			console.error("Błąd sprawdzania statusu nieobecności:", error);
			res.status(500).json({ message: "Wystąpił błąd serwera" });
		}
	},
);

// Endpoint dla admina do zarządzania zgłoszeniami nieobecności
app.put(
	"/api/tasks/absence/:absenceId",
	authMiddleware,
	async (req: any, res: any) => {
		try {
			const { absenceId } = req.params;
			const { status } = req.body;
			const userRole = req.user?.role;

			if (userRole !== "admin" && userRole !== "board") {
				return res.status(403).json({ message: "Brak uprawnień" });
			}

			if (!["pending", "approved", "rejected"].includes(status)) {
				return res.status(400).json({ message: "Nieprawidłowy status" });
			}

			const absence = await prisma.taskAbsence.update({
				where: { id: parseInt(absenceId) },
				data: { status },
			});

			res.json({
				success: true,
				message: "Status zgłoszenia zaktualizowany",
				absence,
			});
		} catch (error) {
			console.error("Błąd aktualizacji zgłoszenia:", error);
			res.status(500).json({ message: "Wystąpił błąd serwera" });
		}
	},
);
app.get(
	"/api/tasks/completed/:userId",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userId = req.params.userId;
			const currentUserId = req.user?.id;

			const isAuthorized =
				req.user?.role === "admin" ||
				req.user?.role === "board" ||
				parseInt(userId) === currentUserId;

			if (!isAuthorized) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const tasks = await prisma.task.findMany({
				where: {
					assigned_to: parseInt(userId),
					status: "done",
				},
				select: {
					id: true,
					title: true,
					description: true,
					status: true,
					priority: true,
					created_at: true,
					updated_at: true,
					due_date: true,
					pillar: true,
					rating: true,
					rating_comment: true,
					rated_at: true,
					assigned_to: true,
					project: {
						select: {
							name: true,
						},
					},
					assignedTo: {
						select: {
							id: true,
							first_name: true,
							last_name: true,
						},
					},
				},
				orderBy: {
					updated_at: "desc",
				},
				take: 50,
			});

			const mappedTasks = tasks.map((task: any) => {
				const createdAt = new Date(task.created_at);
				const dueDate = task.due_date ? new Date(task.due_date) : null;
				const completedAt = new Date(task.updated_at);

				const daysToComplete = Math.ceil(
					(completedAt.getTime() - createdAt.getTime()) / (1000 * 60 * 60 * 24),
				);

				let timelineStatus = "on_time";
				let daysDiff = 0;

				if (dueDate) {
					daysDiff = Math.ceil(
						(completedAt.getTime() - dueDate.getTime()) / (1000 * 60 * 60 * 24),
					);
					if (daysDiff < -1) {
						timelineStatus = "early";
					} else if (daysDiff > 1) {
						timelineStatus = "late";
					} else {
						timelineStatus = "on_time";
					}
				}

				return {
					id: task.id.toString(),
					title: task.title,
					description: task.description,
					status: task.status,
					priority: task.priority || "medium",
					pillar: task.pillar,
					rating: task.rating,
					rating_comment: task.rating_comment,
					rated_at: task.rated_at?.toISOString() || null,
					projectName: task.project?.name || null,
					assignedToName: task.assignedTo
						? `${task.assignedTo.first_name || ""} ${task.assignedTo.last_name || ""}`.trim()
						: "Nieznany",

					createdAt: task.created_at.toISOString(),
					dueDate: task.due_date?.toISOString() || null,
					completedAt: task.updated_at.toISOString(),
					daysToComplete: daysToComplete,
					timelineStatus: timelineStatus,
					daysDiff: daysDiff,

					isLate: timelineStatus === "late",
					isEarly: timelineStatus === "early",
					isOnTime: timelineStatus === "on_time",
				};
			});

			res.json({
				tasks: mappedTasks,
				total: mappedTasks.length,
			});
		} catch (error) {
			logger.error("âťŚ Błąd pobierania ukończonych zadań:", error);
			res.status(500).json({ error: "Nie udało się pobrać zadań" });
		}
	},
);

app.put(
	"/api/social/members/:id",
	authMiddleware,
	async (req: any, res: any) => {
		try {
			const memberId = parseInt(req.params.id);
			const { role } = req.body;
			const userRole = req.user?.role;

			if (
				userRole !== "admin" &&
				userRole !== "board" &&
				userRole !== "Zarząd"
			) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			if (!role) {
				return res.status(400).json({ error: "Rola jest wymagana" });
			}

			const existingMember = await prisma.socialMediaMember.findUnique({
				where: { id: memberId },
				include: {
					user: {
						select: {
							id: true,
							first_name: true,
							last_name: true,
							email: true,
							phone: true,
							province: true,
							team: true,
						},
					},
				},
			});

			if (!existingMember) {
				return res.status(404).json({ error: "Nie znaleziono członka" });
			}

			const updatedMember = await prisma.socialMediaMember.update({
				where: { id: memberId },
				data: {
					role: role,
					updated_at: new Date(),
				},
				include: {
					user: {
						select: {
							id: true,
							first_name: true,
							last_name: true,
							email: true,
							phone: true,
							province: true,
							team: true,
						},
					},
				},
			});

			const formattedMember = {
				id: updatedMember.id.toString(),
				user_id: updatedMember.user_id.toString(),
				firstName: updatedMember.user.first_name,
				lastName: updatedMember.user.last_name,
				role: updatedMember.role,
				email: updatedMember.user.email,
				phone: updatedMember.user.phone || "",
				province: updatedMember.user.province || "",
				team: updatedMember.user.team || "",
				joinDate: updatedMember.created_at.toISOString().split("T")[0],
				status: updatedMember.is_active ? "active" : "inactive",
			};

			return res.json(formattedMember);
		} catch (error) {
			console.error(" [MEMBERS] Błąd aktualizacji:", error);

			if (res.headersSent) {
				console.warn(" Odpowiedź już wysłana, pomijam");
				return;
			}

			return res.status(500).json({
				error: "Nie udało się zaktualizować członka",
				details: error instanceof Error ? error.message : "Unknown error",
			});
		}
	},
);

app.delete(
	"/api/social/members/:id",
	authMiddleware,
	async (req: any, res: any) => {
		try {
			const memberId = parseInt(req.params.id);
			const userRole = req.user?.role;

			if (
				userRole !== "admin" &&
				userRole !== "board" &&
				userRole !== "Zarząd"
			) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const existingMember = await prisma.socialMediaMember.findUnique({
				where: { id: memberId },
			});

			if (!existingMember) {
				return res.status(404).json({ error: "Nie znaleziono członka" });
			}

			await prisma.socialMediaMember.delete({
				where: { id: memberId },
			});

			return res.json({
				success: true,
				message: "Członek usunięty",
			});
		} catch (error) {
			console.error(" [MEMBERS] Błąd usuwania:", error);

			if (res.headersSent) {
				console.warn(" Odpowiedź już wysłana, pomijam");
				return;
			}

			return res.status(500).json({
				error: "Nie udało się usunąć członka",
				details: error instanceof Error ? error.message : "Unknown error",
			});
		}
	},
);

app.put(
	"/api/social/creators/:id",
	authMiddleware,
	async (req: any, res: any) => {
		try {
			const creatorId = parseInt(req.params.id);
			const { availability, experience } = req.body;
			const userRole = req.user?.role;

			if (
				userRole !== "admin" &&
				userRole !== "board" &&
				userRole !== "Zarząd"
			) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			if (!availability) {
				return res.status(400).json({ error: "Dostępność jest wymagana" });
			}

			const existingCreator = await prisma.socialMediaCreator.findUnique({
				where: { id: creatorId },
				include: {
					user: {
						select: {
							id: true,
							first_name: true,
							last_name: true,
							email: true,
							phone: true,
							province: true,
							team: true,
						},
					},
				},
			});

			if (!existingCreator) {
				return res.status(404).json({ error: "Nie znaleziono twórcy" });
			}

			const updatedCreator = await prisma.socialMediaCreator.update({
				where: { id: creatorId },
				data: {
					availability: availability,
					experience: experience || existingCreator.experience,
					updated_at: new Date(),
				},
				include: {
					user: {
						select: {
							id: true,
							first_name: true,
							last_name: true,
							email: true,
							phone: true,
							province: true,
							team: true,
						},
					},
				},
			});

			const formattedCreator = {
				id: updatedCreator.id.toString(),
				user_id: updatedCreator.user_id.toString(),
				firstName: updatedCreator.user.first_name,
				lastName: updatedCreator.user.last_name,
				email: updatedCreator.user.email,
				phone: updatedCreator.user.phone || "",
				province: updatedCreator.user.province || "",
				team: updatedCreator.user.team || "",
				availability: updatedCreator.availability || "",
				experience: updatedCreator.experience || "none",
				topics: updatedCreator.topics ? JSON.parse(updatedCreator.topics) : [],
				active: updatedCreator.is_active,
			};

			return res.json(formattedCreator);
		} catch (error) {
			console.error(" [CREATORS] Błąd aktualizacji:", error);

			if (res.headersSent) {
				console.warn(" Odpowiedź już wysłana, pomijam");
				return;
			}

			return res.status(500).json({
				error: "Nie udało się zaktualizować twórcy",
				details: error instanceof Error ? error.message : "Unknown error",
			});
		}
	},
);

app.delete(
	"/api/social/creators/:id",
	authMiddleware,
	async (req: any, res: any) => {
		try {
			const creatorId = parseInt(req.params.id);
			const userRole = req.user?.role;

			if (
				userRole !== "admin" &&
				userRole !== "board" &&
				userRole !== "Zarząd"
			) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const existingCreator = await prisma.socialMediaCreator.findUnique({
				where: { id: creatorId },
			});

			if (!existingCreator) {
				return res.status(404).json({ error: "Nie znaleziono twórcy" });
			}

			await prisma.socialMediaCreator.delete({
				where: { id: creatorId },
			});

			return res.json({
				success: true,
				message: "Twórca usunięty",
			});
		} catch (error) {
			console.error(" [CREATORS] Błąd usuwania:", error);

			if (res.headersSent) {
				console.warn(" Odpowiedź już wysłana, pomijam");
				return;
			}

			return res.status(500).json({
				error: "Nie udało się usunąć twórcy",
				details: error instanceof Error ? error.message : "Unknown error",
			});
		}
	},
);

app.get("/api/admin/member-access", authMiddleware, async (req: any, res) => {
	try {
		const userRole = req.user?.role;

		if (userRole !== "admin" && userRole !== "board" && userRole !== "Zarząd") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const members = await prisma.user.findMany({
			where: {
				is_active: true,
			},
			select: {
				id: true,
				first_name: true,
				last_name: true,
				email: true,
				pillars: true,
				functional_role: true,
				team: true,
				access: {
					select: {
						id: true,
						access_name: true,
					},
				},
			},
			orderBy: {
				first_name: "asc",
			},
		});

		if (members.length > 0) {
		}

		const formattedMembers = members.map((member) => ({
			id: member.id,
			first_name: member.first_name,
			last_name: member.last_name,
			email: member.email,
			pillars: member.pillars,
			functional_role: member.functional_role,
			team: member.team,
			access: member.access,
		}));

		res.json(formattedMembers);
	} catch (error) {
		console.error(" [member-access] Błąd:", error);
		res.status(500).json({ error: "Nie udało się pobrać dostępów" });
	}
});

app.get("/api/members/:id/access", authMiddleware, async (req: any, res) => {
	try {
		const userId = parseInt(req.params.id);
		const currentUserId = req.user?.id;
		const userRole = req.user?.role;

		if (
			userRole !== "admin" &&
			userRole !== "board" &&
			userRole !== "Zarząd" &&
			userId !== currentUserId
		) {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const access = await prisma.memberAccess.findMany({
			where: { user_id: userId },
			select: {
				id: true,
				access_name: true,
			},
			orderBy: {
				access_name: "asc",
			},
		});

		res.json(access.map((a) => a.access_name));
	} catch (error) {
		logger.error("âťŚ Błąd pobierania dostępów członka:", error);
		res.status(500).json({ error: "Nie udało się pobrać dostępów" });
	}
});

app.put("/api/members/:id/status", authMiddleware, async (req: any, res) => {
	try {
		const userId = parseInt(req.params.id);
		const { status } = req.body;

		const userRole = req.user?.role;
		if (userRole !== "admin" && userRole !== "board") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const oldUser = await prisma.user.findUnique({
			where: { id: userId },
		});

		if (!oldUser) {
			return res.status(404).json({ error: "Użytkownik nie istnieje" });
		}

		const updatedUser = await prisma.user.update({
			where: { id: userId },
			data: { status: status },
		});

		let mentorTeam = await prisma.team.findFirst({
			where: { name: "Mentorzy" },
		});

		if (!mentorTeam) {
			mentorTeam = await prisma.team.create({
				data: {
					name: "Mentorzy",
					description: "Zespół mentorów",
					role: "Zespół",
					created_at: new Date(),
				},
			});
		}

		if (status === "mentor" && oldUser.status !== "mentor") {
			const existingMember = await prisma.teamMember.findFirst({
				where: {
					user_id: userId,
					team_id: mentorTeam.id,
				},
			});

			if (existingMember) {
				await prisma.teamMember.update({
					where: { id: existingMember.id },
					data: {
						role: "mentor",
						is_leader: false,
					},
				});
			} else {
				await prisma.teamMember.create({
					data: {
						user_id: userId,
						team_id: mentorTeam.id,
						role: "mentor",
						is_leader: false,
					},
				});
			}
		}

		if (oldUser.status === "mentor" && status !== "mentor") {
			await prisma.teamMember.deleteMany({
				where: {
					user_id: userId,
					team_id: mentorTeam.id,
				},
			});
		}

		res.json({
			success: true,
			message: `Status zmieniony na ${status}`,
			user: updatedUser,
		});
	} catch (error) {
		console.error(" Błąd:", error);
		res.status(500).json({ error: "Błąd zmiany statusu" });
	}
});

app.put("/api/members/:id/access", authMiddleware, async (req: any, res) => {
	try {
		const userId = parseInt(req.params.id);
		const { access } = req.body;
		const userRole = req.user?.role;

		if (userRole !== "admin" && userRole !== "board" && userRole !== "Zarząd") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		if (!access || !Array.isArray(access)) {
			return res.status(400).json({ error: "Dane są nieprawidłowe" });
		}

		const validAccess = access.filter(
			(name) =>
				typeof name === "string" &&
				name.trim().length > 0 &&
				name.trim().length <= 50,
		);

		await prisma.memberAccess.deleteMany({
			where: { user_id: userId },
		});

		if (validAccess.length > 0) {
			await prisma.memberAccess.createMany({
				data: validAccess.map((name) => ({
					user_id: userId,
					access_name: name.trim(),
				})),
			});
		}

		const user = await prisma.user.findUnique({
			where: { id: userId },
			select: { first_name: true, last_name: true, email: true },
		});

		await logAction(
			req,
			"UPDATE",
			"USER",
			userId.toString(),
			`${user?.first_name || ""} ${user?.last_name || ""}`.trim() || "Nieznany",
			{ access: validAccess },
			"success",
			null,
		);

		res.json({
			success: true,
			message: "Dostęp zaktualizowany",
			access: validAccess,
		});
	} catch (error) {
		logger.error("âťŚ Błąd zapisu dostępów:", error);
		res.status(500).json({ error: "Nie udało się zapisać dostępów" });
	}
});

app.get("/api/members/:id/items", authMiddleware, async (req: any, res) => {
	try {
		const userId = parseInt(req.params.id);
		const currentUserId = req.user?.id;
		const userRole = req.user?.role;

		if (
			userRole !== "admin" &&
			userRole !== "board" &&
			userRole !== "Zarząd" &&
			userId !== currentUserId
		) {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const items = await prisma.memberItem.findMany({
			where: { user_id: userId },
			select: {
				id: true,
				name: true,
				value: true,
				notes: true,
				created_at: true,
			},
			orderBy: { created_at: "desc" },
		});

		res.json(items);
	} catch (error) {
		logger.error(" Błąd pobierania przedmiotów:", error);
		res.status(500).json({ error: "Nie udało się pobrać przedmiotów" });
	}
});

app.post("/api/members/:id/items", authMiddleware, async (req: any, res) => {
	try {
		const userId = parseInt(req.params.id);
		const { name, value, notes } = req.body;
		const userRole = req.user?.role;

		if (userRole !== "admin" && userRole !== "board" && userRole !== "Zarząd") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		if (!name || name.trim().length === 0) {
			return res.status(400).json({ error: "Nazwa przedmiotu jest wymagana" });
		}

		const item = await prisma.memberItem.create({
			data: {
				user_id: userId,
				name: name.trim(),
				value: value || null,
				notes: notes?.trim() || null,
			},
		});

		await logAction(
			req,
			"CREATE",
			"USER",
			item.id.toString(),
			name.trim(),
			{ name: name.trim(), value, notes },
			"success",
			null,
		);

		res.status(201).json({
			id: item.id.toString(),
			name: item.name,
			value: item.value,
			notes: item.notes,
			created_at: item.created_at,
		});
	} catch (error) {
		logger.error(" Błąd dodawania przedmiotu:", error);
		res.status(500).json({ error: "Nie udało się dodać przedmiotu" });
	}
});

app.put("/api/items/:id", authMiddleware, async (req: any, res) => {
	try {
		const itemId = parseInt(req.params.id);
		const { name, value, notes } = req.body;
		const userRole = req.user?.role;

		if (userRole !== "admin" && userRole !== "board" && userRole !== "Zarząd") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const existingItem = await prisma.memberItem.findUnique({
			where: { id: itemId },
		});

		if (!existingItem) {
			return res.status(404).json({ error: "Nie znaleziono przedmiotu" });
		}

		const updatedItem = await prisma.memberItem.update({
			where: { id: itemId },
			data: {
				name: name?.trim() || existingItem.name,
				value: value !== undefined ? value : existingItem.value,
				notes: notes !== undefined ? notes?.trim() || null : existingItem.notes,
			},
		});

		await logAction(
			req,
			"UPDATE",
			"USER",
			updatedItem.id.toString(),
			updatedItem.name,
			{
				name: updatedItem.name,
				value: updatedItem.value,
				notes: updatedItem.notes,
			},
			"success",
			null,
		);

		res.json({
			id: updatedItem.id.toString(),
			name: updatedItem.name,
			value: updatedItem.value,
			notes: updatedItem.notes,
			created_at: updatedItem.created_at,
		});
	} catch (error) {
		logger.error(" Błąd edycji przedmiotu:", error);
		res.status(500).json({ error: "Nie udało się edytować przedmiotu" });
	}
});

app.delete("/api/items/:id", authMiddleware, async (req: any, res) => {
	try {
		const itemId = parseInt(req.params.id);
		const userRole = req.user?.role;

		if (userRole !== "admin" && userRole !== "board" && userRole !== "Zarząd") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const existingItem = await prisma.memberItem.findUnique({
			where: { id: itemId },
		});

		if (!existingItem) {
			return res.status(404).json({ error: "Nie znaleziono przedmiotu" });
		}

		await prisma.memberItem.delete({
			where: { id: itemId },
		});

		await logAction(
			req,
			"DELETE",
			"USER",
			itemId.toString(),
			existingItem.name,
			{ deleted: true },
			"success",
			null,
		);

		res.json({ success: true, message: "Przedmiot usunięty" });
	} catch (error) {
		logger.error(" Błąd usuwania przedmiotu:", error);
		res.status(500).json({ error: "Nie udało się usunąć przedmiotu" });
	}
});
/* ═══════════════════════════════════════════════════════════
   FAQ – Najczęściej zadawane pytania
   ═══════════════════════════════════════════════════════════ */

/* ─── Lista kategorii ─── */
app.get("/api/faq/categories", authMiddleware, async (req: any, res) => {
	try {
		const categories = await prisma.faqCategory.findMany({
			orderBy: { order: "asc" },
		});

		res.json(
			categories.map((c: any) => ({
				id: c.id.toString(),
				name: c.name,
			})),
		);
	} catch (error) {
		logger.error("[FAQ] Błąd pobierania kategorii:", error);
		res.status(500).json({ error: "Nie udało się pobrać kategorii" });
	}
});

/* ─── Lista pytań ─── */
app.get("/api/faq", authMiddleware, async (req: any, res) => {
	try {
		const items = await prisma.faqItem.findMany({
			orderBy: { created_at: "desc" },
		});

		res.json(
			items.map((i: any) => ({
				id: i.id.toString(),
				question: i.question,
				answer: i.answer,
				category: i.category_id?.toString() || "",
				createdAt: i.created_at.toISOString(),
				updatedAt: i.updated_at.toISOString(),
			})),
		);
	} catch (error) {
		logger.error("[FAQ] Błąd pobierania pytań:", error);
		res.status(500).json({ error: "Nie udało się pobrać pytań" });
	}
});

/* ─── Dodanie pytania ─── */
app.post("/api/faq", authMiddleware, async (req: any, res) => {
	try {
		const userRole = req.user?.role;
		if (userRole !== "admin" && userRole !== "board") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const { question, answer, category } = req.body;

		if (!question?.trim() || !answer?.trim() || !category) {
			return res
				.status(400)
				.json({ error: "Pytanie, odpowiedź i kategoria są wymagane" });
		}

		const item = await prisma.faqItem.create({
			data: {
				question: question.trim(),
				answer: answer.trim(),
				category_id: parseInt(category),
				created_by: req.user?.id || null,
			},
		});

		res.status(201).json({
			id: item.id.toString(),
			question: item.question,
			answer: item.answer,
			category: item.category_id?.toString() || "",
			createdAt: item.created_at.toISOString(),
			updatedAt: item.updated_at.toISOString(),
		});
	} catch (error) {
		logger.error("[FAQ] Błąd tworzenia pytania:", error);
		res.status(500).json({ error: "Nie udało się dodać pytania" });
	}
});

/* ─── Edycja pytania ─── */
app.put("/api/faq/:id", authMiddleware, async (req: any, res) => {
	try {
		const userRole = req.user?.role;
		if (userRole !== "admin" && userRole !== "board") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const id = parseInt(req.params.id);
		const { question, answer, category } = req.body;

		const existing = await prisma.faqItem.findUnique({ where: { id } });
		if (!existing) {
			return res.status(404).json({ error: "Nie znaleziono pytania" });
		}

		const item = await prisma.faqItem.update({
			where: { id },
			data: {
				question: question?.trim() || existing.question,
				answer: answer?.trim() || existing.answer,
				category_id: category ? parseInt(category) : existing.category_id,
				updated_at: new Date(),
			},
		});

		res.json({
			id: item.id.toString(),
			question: item.question,
			answer: item.answer,
			category: item.category_id?.toString() || "",
			createdAt: item.created_at.toISOString(),
			updatedAt: item.updated_at.toISOString(),
		});
	} catch (error) {
		logger.error("[FAQ] Błąd edycji pytania:", error);
		res.status(500).json({ error: "Nie udało się edytować pytania" });
	}
});

/* ─── Usunięcie pytania ─── */
app.delete("/api/faq/:id", authMiddleware, async (req: any, res) => {
	try {
		const userRole = req.user?.role;
		if (userRole !== "admin" && userRole !== "board") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const id = parseInt(req.params.id);
		const existing = await prisma.faqItem.findUnique({ where: { id } });
		if (!existing) {
			return res.status(404).json({ error: "Nie znaleziono pytania" });
		}

		await prisma.faqItem.delete({ where: { id } });
		res.status(204).send();
	} catch (error) {
		logger.error("[FAQ] Błąd usuwania pytania:", error);
		res.status(500).json({ error: "Nie udało się usunąć pytania" });
	}
});
app.get("/api/admin/member-items", authMiddleware, async (req: any, res) => {
	try {
		const userRole = req.user?.role;

		if (userRole !== "admin" && userRole !== "board" && userRole !== "Zarząd") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const members = await prisma.user.findMany({
			where: { is_active: true },
			select: {
				id: true,
				first_name: true,
				last_name: true,
				email: true,
				items: {
					select: {
						id: true,
						name: true,
						value: true,
						notes: true,
						created_at: true,
					},
				},
			},
			orderBy: { first_name: "asc" },
		});

		res.json(members);
	} catch (error) {
		logger.error(" Błąd pobierania przedmiotów:", error);
		res.status(500).json({ error: "Nie udało się pobrać przedmiotów" });
	}
});

app.post("/api/members/:id/access", authMiddleware, async (req: any, res) => {
	try {
		const userId = parseInt(req.params.id);
		const { access_name } = req.body;
		const userRole = req.user?.role;

		if (userRole !== "admin" && userRole !== "board" && userRole !== "Zarząd") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		if (
			!access_name ||
			typeof access_name !== "string" ||
			access_name.trim().length === 0
		) {
			return res.status(400).json({ error: "Nazwa dostępu jest wymagana" });
		}

		if (access_name.trim().length > 50) {
			return res
				.status(400)
				.json({ error: "Nazwa dostępu nie może przekraczać 50 znaków" });
		}

		const existing = await prisma.memberAccess.findUnique({
			where: {
				user_id_access_name: {
					user_id: userId,
					access_name: access_name.trim(),
				},
			},
		});

		if (existing) {
			return res.status(400).json({ error: "Ten dostęp już został dodany" });
		}

		const newAccess = await prisma.memberAccess.create({
			data: {
				user_id: userId,
				access_name: access_name.trim(),
			},
		});

		res.status(201).json({
			id: newAccess.id.toString(),
			access_name: newAccess.access_name,
		});
	} catch (error) {
		logger.error("âťŚ Błąd dodawania dostępu:", error);
		res.status(500).json({ error: "Nie udało się dodać dostępu" });
	}
});
app.post("/api/auth/refresh-token", async (req, res) => {
	try {
		const { refreshToken } = req.body;

		if (!refreshToken) {
			return res.status(400).json({ error: "Brak refresh token" });
		}

		try {
			const decoded = jwt.verify(refreshToken, JWT_SECRET) as any;

			const user = await prisma.user.findUnique({
				where: { id: decoded.id },
			});

			if (!user || !user.is_active) {
				return res.status(401).json({
					error: user
						? "Konto zostało dezaktywowane"
						: "Użytkownik nie istnieje",
				});
			}

			const newAccessToken = jwt.sign(
				{
					id: user.id,
					email: user.email,
					role: mapRoleId(user.role_id),
					first_name: user.first_name,
					last_name: user.last_name,
				},
				JWT_SECRET,
				{ expiresIn: "30m" },
			);

			const newRefreshToken = jwt.sign({ id: user.id }, JWT_SECRET, {
				expiresIn: "7d",
			});

			res.cookie("accessToken", newAccessToken, {
				httpOnly: true,
				secure: process.env.NODE_ENV === "production",
				sameSite: "strict",
				maxAge: 15 * 60 * 1000,
			});

			res.cookie("refreshToken", newRefreshToken, {
				httpOnly: true,
				secure: process.env.NODE_ENV === "production",
				sameSite: "strict",
				maxAge: 7 * 24 * 60 * 60 * 1000,
			});

			res.json({
				success: true,
				accessToken: newAccessToken,
				refreshToken: newRefreshToken,
			});
		} catch (error) {
			return res.status(401).json({ error: "Nieprawidłowy refresh token" });
		}
	} catch (error) {
		res.status(500).json({ error: "Błąd serwera" });
	}
});
app.delete(
	"/api/members/:id/access/:accessId",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userId = parseInt(req.params.id);
			const accessId = parseInt(req.params.accessId);
			const userRole = req.user?.role;

			if (
				userRole !== "admin" &&
				userRole !== "board" &&
				userRole !== "Zarząd"
			) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const access = await prisma.memberAccess.findUnique({
				where: { id: accessId },
			});

			if (!access || access.user_id !== userId) {
				return res.status(404).json({ error: "Nie znaleziono dostępu" });
			}

			await prisma.memberAccess.delete({
				where: { id: accessId },
			});

			res.json({ success: true, message: "Dostęp usunięty" });
		} catch (error) {
			logger.error("âťŚ Błąd usuwania dostępu:", error);
			res.status(500).json({ error: "Nie udało się usunąć dostępu" });
		}
	},
);

app.get("/api/tasks/stats/:userId", authMiddleware, async (req: any, res) => {
	try {
		const userId = req.params.userId;
		const currentUserId = req.user?.id;

		const isAuthorized =
			req.user?.role === "admin" ||
			req.user?.role === "board" ||
			parseInt(userId) === currentUserId;

		if (!isAuthorized) {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const totalTasks = await prisma.task.count({
			where: { assigned_to: parseInt(userId) },
		});

		const completedTasks = await prisma.task.count({
			where: {
				assigned_to: parseInt(userId),
				status: "done",
			},
		});

		const inProgressTasks = await prisma.task.count({
			where: {
				assigned_to: parseInt(userId),
				status: "in_progress",
			},
		});

		const todoTasks = await prisma.task.count({
			where: {
				assigned_to: parseInt(userId),
				status: "todo",
			},
		});

		const avgRating = await prisma.task.aggregate({
			where: {
				assigned_to: parseInt(userId),
				status: "done",
				rating: { not: null },
			},
			_avg: { rating: true },
		});

		res.json({
			total: totalTasks,
			completed: completedTasks,
			inProgress: inProgressTasks,
			todo: todoTasks,
			completionRate:
				totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0,
			averageRating: avgRating._avg.rating || 0,
		});
	} catch (error) {
		logger.error("âťŚ Błąd pobierania statystyk zadań:", error);
		res.status(500).json({ error: "Nie udało się pobrać statystyk" });
	}
});

app.get("/api/search", authMiddleware, async (req: any, res) => {
	try {
		const query = req.query.q as string;
		const limit = parseInt(req.query.limit as string) || 10;

		if (!query || query.length < 2) {
			return res.json({ results: [], query });
		}

		const searchLower = query.toLowerCase();
		const results: any[] = [];

		const members = await prisma.user.findMany({
			where: {
				is_active: true,
				OR: [
					{ first_name: { contains: query } },
					{ last_name: { contains: query } },
					{ email: { contains: query } },
					{ functional_role: { contains: query } },
					{ province: { contains: query } },
				],
			},
			select: {
				id: true,
				first_name: true,
				last_name: true,
				email: true,
				functional_role: true,
				province: true,
				team: true,
			},
			take: limit,
		});

		members.forEach((member: any) => {
			const fullName =
				`${member.first_name || ""} ${member.last_name || ""}`.trim();
			results.push({
				id: `member-${member.id}`,
				type: "member",
				title: fullName || "Nieznany",
				subtitle: member.functional_role || "Członek",
				description: member.email || "",
				link: `/members/${member.id}`,
				icon: "Users",
				province: member.province,
				team: member.team,
			});
		});

		const projects = await prisma.project.findMany({
			where: {
				is_active: 1,
				OR: [
					{ name: { contains: query } },
					{ description: { contains: query } },
					{ pillar: { contains: query } },
				],
			},
			select: {
				id: true,
				name: true,
				description: true,
				pillar: true,
				status: true,
			},
			take: limit,
		});

		projects.forEach((project: any) => {
			results.push({
				id: `project-${project.id}`,
				type: "project",
				title: project.name,
				subtitle: project.pillar || "Projekt",
				description: project.description?.substring(0, 100) || "",
				link: `/projects/${project.id}`,
				icon: "Briefcase",
				status: project.status,
			});
		});

		const guides = await prisma.guide.findMany({
			where: {
				is_published: 1,
				OR: [
					{ title: { contains: query } },
					{ description: { contains: query } },
					{ content: { contains: query } },
					{ author: { contains: query } },
				],
			},
			select: {
				id: true,
				title: true,
				description: true,
				author: true,
				category: true,
			},
			take: limit,
		});

		guides.forEach((guide: any) => {
			results.push({
				id: `guide-${guide.id}`,
				type: "guide",
				title: guide.title,
				subtitle: guide.author || "Autor nieznany",
				description: guide.description?.substring(0, 100) || "",
				link: `/guides/${guide.id}`,
				icon: "GraduationCap",
				category: guide.category,
			});
		});

		const userId = req.user?.id;
		const userRole = req.user?.role;

		let taskWhere: any = {
			OR: [
				{ title: { contains: query } },
				{ description: { contains: query } },
			],
		};

		if (userRole !== "admin" && userRole !== "board") {
			taskWhere = {
				...taskWhere,
				OR: [...taskWhere.OR, { assigned_to: parseInt(userId) }],
			};
		}

		const tasks = await prisma.task.findMany({
			where: taskWhere,
			select: {
				id: true,
				title: true,
				description: true,
				status: true,
				priority: true,
				assigned_to: true,
				assignedTo: {
					select: {
						first_name: true,
						last_name: true,
					},
				},
				project: {
					select: {
						name: true,
					},
				},
			},
			take: limit,
		});

		tasks.forEach((task: any) => {
			const assignedName = task.assignedTo
				? `${task.assignedTo.first_name || ""} ${task.assignedTo.last_name || ""}`.trim()
				: "Nieprzypisany";

			results.push({
				id: `task-${task.id}`,
				type: "task",
				title: task.title,
				subtitle: `Zadanie • ${task.status || "todo"}`,
				description: `Przypisane do: ${assignedName}${task.project?.name ? ` • ${task.project.name}` : ""}`,
				link: `/tasks/${task.id}`,
				icon: "CheckCircle",
				status: task.status,
				priority: task.priority,
			});
		});

		const vacancies = await prisma.vacancy.findMany({
			where: {
				is_active: true,
				OR: [
					{ title: { contains: query } },
					{ description: { contains: query } },
					{ team: { contains: query } },
					{ pillar: { contains: query } },
				],
			},
			select: {
				id: true,
				title: true,
				description: true,
				team: true,
				pillar: true,
				status: true,
			},
			take: limit,
		});

		vacancies.forEach((vacancy: any) => {
			results.push({
				id: `vacancy-${vacancy.id}`,
				type: "vacancy",
				title: vacancy.title,
				subtitle: vacancy.team || vacancy.pillar || "Wakat",
				description: vacancy.description?.substring(0, 100) || "",
				link: `/vacancies/${vacancy.id}`,
				icon: "Briefcase",
				status: vacancy.status,
			});
		});

		const teams = await prisma.team.findMany({
			where: {
				status: "active",
				OR: [
					{ name: { contains: query } },
					{ description: { contains: query } },
					{ role: { contains: query } },
				],
			},
			select: {
				id: true,
				name: true,
				description: true,
				role: true,
				email: true,
			},
			take: limit,
		});

		teams.forEach((team: any) => {
			results.push({
				id: `structure-${team.id}`,
				type: "structure",
				title: team.name,
				subtitle: team.role || "Zespół",
				description: team.description?.substring(0, 100) || "",
				link: `/structure`,
				icon: "Users",
				email: team.email,
			});
		});

		const publications = await prisma.publication.findMany({
			where: {
				OR: [
					{ title: { contains: query } },
					{ description: { contains: query } },
					{ platform: { contains: query } },
				],
			},
			select: {
				id: true,
				title: true,
				description: true,
				platform: true,
				type: true,
				status: true,
			},
			take: limit,
		});

		publications.forEach((pub: any) => {
			results.push({
				id: `social-${pub.id}`,
				type: "social",
				title: pub.title,
				subtitle: `${pub.platform || "Social"} • ${pub.type || "post"}`,
				description: pub.description?.substring(0, 100) || "",
				link: `/social`,
				icon: "Megaphone",
				status: pub.status,
			});
		});

		const sortedResults = results
			.map((result: any) => {
				let score = 0;
				const titleLower = result.title?.toLowerCase() || "";
				const subtitleLower = result.subtitle?.toLowerCase() || "";
				const descLower = result.description?.toLowerCase() || "";

				if (titleLower === searchLower) score += 100;
				else if (titleLower.includes(searchLower)) score += 50;

				if (subtitleLower.includes(searchLower)) score += 30;

				if (descLower.includes(searchLower)) score += 15;

				if (result.type === "member") score += 10;
				if (result.type === "project") score += 5;

				return { ...result, score };
			})
			.sort((a: any, b: any) => b.score - a.score)
			.slice(0, limit * 2);

		res.json({
			query,
			total: sortedResults.length,
			results: sortedResults,
		});
	} catch (error) {
		logger.error(" Błąd wyszukiwania:", error);
		res.status(500).json({
			error: "Nie udało się wykonać wyszukiwania",
			details: error instanceof Error ? error.message : "Unknown error",
		});
	}
});
app.post("/api/admin/check-meetings", authMiddleware, async (req: any, res) => {
	try {
		const userRole = req.user?.role;
		if (userRole !== "admin" && userRole !== "board") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}
		const result = await checkMonthlyMeetings();
		res.json({ success: true, ...result });
	} catch (error) {
		logger.error("Błąd:", error);
		res.status(500).json({ error: "Nie udało się sprawdzić" });
	}
});
app.get("/api/admin/meetings-report", authMiddleware, async (req: any, res) => {
	try {
		const userRole = req.user?.role;
		if (userRole !== "admin" && userRole !== "board" && userRole !== "Zarząd") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		// Domyślnie: poprzedni miesiąc
		const now = new Date();
		const defaultDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);

		const year = parseInt(
			(req.query.year as string) || String(defaultDate.getFullYear()),
		);
		const month = parseInt(
			(req.query.month as string) || String(defaultDate.getMonth() + 1),
		);

		if (
			isNaN(year) ||
			isNaN(month) ||
			month < 1 ||
			month > 12 ||
			year < 2000 ||
			year > 2100
		) {
			return res.status(400).json({ error: "Nieprawidłowy rok/miesiąc" });
		}

		const MIN_MEETINGS = 2;

		const PILLAR_LABEL_MAP: Record<string, string> = {
			Projektowy: "Filar Projektowy",
			Konferencyjny: "Filar Konferencyjny",
			Rzeczniczy: "Filar Rzeczniczy",
			Symulacyjny: "Filar Symulacyjny",
			OSOM: "Projekt OSOM",
			"Forum Młodych": "Projekt Forum Młodych",
		};

		let connection;
		try {
			connection = await mysql.createConnection({
				host: process.env.FREKWENCJA_DB_HOST || "57.128.253.89",
				user: process.env.FREKWENCJA_DB_USER || "czarnecki",
				password: process.env.FREKWENCJA_DB_PASSWORD || "",
				database: process.env.FREKWENCJA_DB_NAME || "SM_Frekwencja",
				port: parseInt(process.env.FREKWENCJA_DB_PORT || "3306"),
			});

			const [pillarRows] = await connection.execute(
				`SELECT id, name FROM att_pillars WHERE name <> 'Wszyscy' ORDER BY name ASC`,
			);

			const pillars = pillarRows as Array<{ id: number; name: string }>;

			const results: Array<{
				pillarId: number;
				pillarName: string;
				pillarLabel: string;
				meetingsCount: number;
				status: "ok" | "warning" | "critical";
			}> = [];

			for (const pillar of pillars) {
				const [meetingRows] = await connection.execute(
					`
						SELECT COUNT(*) AS count
						FROM att_meetings
						WHERE pillar_id = ?
							AND YEAR(meeting_date) = ?
							AND MONTH(meeting_date) = ?
						`,
					[pillar.id, year, month],
				);

				const count = Number((meetingRows as any[])[0]?.count ?? 0);

				let status: "ok" | "warning" | "critical" = "ok";
				if (count === 0) status = "critical";
				else if (count < MIN_MEETINGS) status = "warning";

				results.push({
					pillarId: pillar.id,
					pillarName: pillar.name,
					pillarLabel: PILLAR_LABEL_MAP[pillar.name] || `Filar ${pillar.name}`,
					meetingsCount: count,
					status,
				});
			}

			res.json({
				year,
				month,
				minRequired: MIN_MEETINGS,
				total: results.length,
				belowMin: results.filter((r) => r.meetingsCount < MIN_MEETINGS).length,
				pillars: results,
			});
		} finally {
			if (connection) await connection.end();
		}
	} catch (error) {
		logger.error("[MEETINGS-REPORT] Błąd:", error);
		res.status(500).json({ error: "Nie udało się pobrać raportu" });
	}
});
app.get("/api/user-groups", authMiddleware, async (req: any, res) => {
	try {
		const userId = req.user?.id;

		const groups = await prisma.userGroup.findMany({
			where: {
				OR: [{ created_by: parseInt(userId) }, { is_public: true }],
			},
			include: {
				users: {
					include: {
						user: {
							select: {
								id: true,
								first_name: true,
								last_name: true,
								email: true,
							},
						},
					},
				},
				created_by_user: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
					},
				},
			},
			orderBy: {
				created_at: "desc",
			},
		});

		const formattedGroups = groups.map((group: any) => ({
			id: group.id.toString(),
			name: group.name,
			description: group.description,
			is_public: group.is_public,
			created_by: group.created_by.toString(),
			created_by_name: group.created_by_user
				? `${group.created_by_user.first_name} ${group.created_by_user.last_name}`.trim()
				: "Nieznany",
			users: group.users.map((gu: any) => ({
				id: gu.user.id.toString(),
				name:
					`${gu.user.first_name || ""} ${gu.user.last_name || ""}`.trim() ||
					gu.user.email ||
					"Nieznany",
				email: gu.user.email,
			})),
			user_ids: group.users.map((gu: any) => gu.user_id.toString()),
			created_at: group.created_at,
			updated_at: group.updated_at,
		}));

		res.json(formattedGroups);
	} catch (error) {
		console.error("Błąd pobierania grup:", error);
		res.status(500).json({ error: "Nie udało się pobrać grup" });
	}
});

app.post("/api/user-groups", authMiddleware, async (req: any, res) => {
	try {
		const userId = req.user?.id;
		const { name, description, user_ids, is_public } = req.body;

		if (!name || !name.trim()) {
			return res.status(400).json({ error: "Nazwa grupy jest wymagana" });
		}

		if (!user_ids || !Array.isArray(user_ids) || user_ids.length === 0) {
			return res
				.status(400)
				.json({ error: "Wybierz przynajmniej jednego użytkownika" });
		}

		const group = await prisma.userGroup.create({
			data: {
				name: name.trim(),
				description: description || null,
				is_public: is_public || false,
				created_by: parseInt(userId),
				users: {
					create: user_ids.map((id: string) => ({
						user_id: parseInt(id),
					})),
				},
			},
			include: {
				users: {
					include: {
						user: {
							select: {
								id: true,
								first_name: true,
								last_name: true,
								email: true,
							},
						},
					},
				},
				created_by_user: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
					},
				},
			},
		});

		res.status(201).json({
			id: group.id.toString(),
			name: group.name,
			description: group.description,
			is_public: group.is_public,
			created_by: group.created_by.toString(),
			created_by_name: group.created_by_user
				? `${group.created_by_user.first_name} ${group.created_by_user.last_name}`.trim()
				: "Nieznany",
			users: group.users.map((gu: any) => ({
				id: gu.user.id.toString(),
				name:
					`${gu.user.first_name || ""} ${gu.user.last_name || ""}`.trim() ||
					gu.user.email ||
					"Nieznany",
				email: gu.user.email,
			})),
			user_ids: group.users.map((gu: any) => gu.user_id.toString()),
			created_at: group.created_at,
			updated_at: group.updated_at,
		});
	} catch (error) {
		console.error("Błąd tworzenia grupy:", error);
		res.status(500).json({ error: "Nie udało się utworzyć grupy" });
	}
});

app.put("/api/user-groups/:id", authMiddleware, async (req: any, res) => {
	try {
		const userId = req.user?.id;
		const groupId = parseInt(req.params.id);
		const { name, description, user_ids, is_public } = req.body;

		const existingGroup = await prisma.userGroup.findUnique({
			where: { id: groupId },
		});

		if (!existingGroup) {
			return res.status(404).json({ error: "Grupa nie istnieje" });
		}

		if (existingGroup.created_by !== parseInt(userId)) {
			return res
				.status(403)
				.json({ error: "Nie masz uprawnień do edycji tej grupy" });
		}

		if (!name || !name.trim()) {
			return res.status(400).json({ error: "Nazwa grupy jest wymagana" });
		}

		if (!user_ids || !Array.isArray(user_ids) || user_ids.length === 0) {
			return res
				.status(400)
				.json({ error: "Wybierz przynajmniej jednego użytkownika" });
		}

		await prisma.userGroupUser.deleteMany({
			where: { group_id: groupId },
		});

		const updatedGroup = await prisma.userGroup.update({
			where: { id: groupId },
			data: {
				name: name.trim(),
				description: description || null,
				is_public: is_public || false,
				users: {
					create: user_ids.map((id: string) => ({
						user_id: parseInt(id),
					})),
				},
			},
			include: {
				users: {
					include: {
						user: {
							select: {
								id: true,
								first_name: true,
								last_name: true,
								email: true,
							},
						},
					},
				},
				created_by_user: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
					},
				},
			},
		});

		res.json({
			id: updatedGroup.id.toString(),
			name: updatedGroup.name,
			description: updatedGroup.description,
			is_public: updatedGroup.is_public,
			created_by: updatedGroup.created_by.toString(),
			created_by_name: updatedGroup.created_by_user
				? `${updatedGroup.created_by_user.first_name} ${updatedGroup.created_by_user.last_name}`.trim()
				: "Nieznany",
			users: updatedGroup.users.map((gu: any) => ({
				id: gu.user.id.toString(),
				name:
					`${gu.user.first_name || ""} ${gu.user.last_name || ""}`.trim() ||
					gu.user.email ||
					"Nieznany",
				email: gu.user.email,
			})),
			user_ids: updatedGroup.users.map((gu: any) => gu.user_id.toString()),
			created_at: updatedGroup.created_at,
			updated_at: updatedGroup.updated_at,
		});
	} catch (error) {
		console.error("Błąd aktualizacji grupy:", error);
		res.status(500).json({ error: "Nie udało się zaktualizować grupy" });
	}
});

app.delete("/api/user-groups/:id", authMiddleware, async (req: any, res) => {
	try {
		const userId = req.user?.id;
		const groupId = parseInt(req.params.id);

		const existingGroup = await prisma.userGroup.findUnique({
			where: { id: groupId },
		});

		if (!existingGroup) {
			return res.status(404).json({ error: "Grupa nie istnieje" });
		}

		if (existingGroup.created_by !== parseInt(userId)) {
			return res
				.status(403)
				.json({ error: "Nie masz uprawnień do usunięcia tej grupy" });
		}

		await prisma.userGroup.delete({
			where: { id: groupId },
		});

		res.json({ success: true, message: "Grupa usunięta" });
	} catch (error) {
		console.error("Błąd usuwania grupy:", error);
		res.status(500).json({ error: "Nie udało się usunąć grupy" });
	}
});

app.get("/api/search/data", authMiddleware, async (req: any, res) => {
	try {
		const userId = req.user?.id;
		const userRole = req.user?.role;

		const members = await prisma.user.findMany({
			where: { is_active: true },
			select: {
				id: true,
				first_name: true,
				last_name: true,
				email: true,
				functional_role: true,
				province: true,
				team: true,
			},
			take: 500,
		});

		const projects = await prisma.project.findMany({
			where: { is_active: 1 },
			select: {
				id: true,
				name: true,
				description: true,
				pillar: true,
			},
			take: 200,
		});

		const guides = await prisma.guide.findMany({
			where: { is_published: 1 },
			select: {
				id: true,
				title: true,
				description: true,
				author: true,
			},
			take: 200,
		});

		res.json({
			members: members.map((m: any) => ({
				id: m.id.toString(),
				firstName: m.first_name,
				lastName: m.last_name,
				fullName: `${m.first_name || ""} ${m.last_name || ""}`.trim(),
				email: m.email,
				role: m.functional_role || "Członek",
				province: m.province,
				team: m.team,
			})),
			projects: projects.map((p: any) => ({
				id: p.id.toString(),
				name: p.name,
				description: p.description,
				pillar: p.pillar,
			})),
			guides: guides.map((g: any) => ({
				id: g.id.toString(),
				title: g.title,
				description: g.description,
				author: g.author,
			})),
		});
	} catch (error) {
		logger.error(" Błąd pobierania danych do wyszukiwania:", error);
		res.status(500).json({
			error: "Nie udało się pobrać danych",
			code: (error as any)?.code ?? null,
			details: (error as any)?.sqlMessage || (error as any)?.message || null,
		});
	}
});

/* ─── Dodanie kategorii ─── */
app.post("/api/faq/categories", authMiddleware, async (req: any, res) => {
	try {
		const userRole = req.user?.role;
		if (userRole !== "admin" && userRole !== "board") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const { name, order } = req.body;

		if (!name?.trim()) {
			return res.status(400).json({ error: "Nazwa kategorii jest wymagana" });
		}

		const category = await prisma.faqCategory.create({
			data: {
				name: name.trim(),
				order: order ?? 0,
			},
		});

		res.status(201).json({
			id: category.id.toString(),
			name: category.name,
		});
	} catch (error) {
		console.error("[FAQ] Błąd tworzenia kategorii:", error);
		res.status(500).json({ error: "Nie udało się dodać kategorii" });
	}
});

/* ─── Edycja kategorii ─── */
app.put("/api/faq/categories/:id", authMiddleware, async (req: any, res) => {
	try {
		const userRole = req.user?.role;
		if (userRole !== "admin" && userRole !== "board") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const id = parseInt(req.params.id);
		const { name, order } = req.body;

		const existing = await prisma.faqCategory.findUnique({ where: { id } });
		if (!existing) {
			return res.status(404).json({ error: "Nie znaleziono kategorii" });
		}

		const category = await prisma.faqCategory.update({
			where: { id },
			data: {
				name: name?.trim() || existing.name,
				order: order !== undefined ? order : existing.order,
				updated_at: new Date(),
			},
		});

		res.json({
			id: category.id.toString(),
			name: category.name,
		});
	} catch (error) {
		console.error("[FAQ] Błąd edycji kategorii:", error);
		res.status(500).json({ error: "Nie udało się edytować kategorii" });
	}
});

/* ─── Usunięcie kategorii ─── */
app.delete("/api/faq/categories/:id", authMiddleware, async (req: any, res) => {
	try {
		const userRole = req.user?.role;
		if (userRole !== "admin" && userRole !== "board") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const id = parseInt(req.params.id);
		const existing = await prisma.faqCategory.findUnique({ where: { id } });
		if (!existing) {
			return res.status(404).json({ error: "Nie znaleziono kategorii" });
		}

		await prisma.faqCategory.delete({ where: { id } });
		res.status(204).send();
	} catch (error) {
		console.error("[FAQ] Błąd usuwania kategorii:", error);
		res.status(500).json({ error: "Nie udało się usunąć kategorii" });
	}
});
/* ─── Dodanie kategorii ─── */
app.post("/api/faq/categories", authMiddleware, async (req: any, res) => {
	try {
		const userRole = req.user?.role;
		if (userRole !== "admin" && userRole !== "board") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const { name } = req.body;

		if (!name?.trim()) {
			return res.status(400).json({ error: "Nazwa kategorii jest wymagana" });
		}

		const category = await prisma.faqCategory.create({
			data: {
				name: name.trim(),
				order: 0,
			},
		});

		res.status(201).json({
			id: category.id.toString(),
			name: category.name,
		});
	} catch (error) {
		console.error("[FAQ] Błąd tworzenia kategorii:", error);
		res.status(500).json({ error: "Nie udało się dodać kategorii" });
	}
});

/* ─── Usunięcie kategorii ─── */
app.delete("/api/faq/categories/:id", authMiddleware, async (req: any, res) => {
	try {
		const userRole = req.user?.role;
		if (userRole !== "admin" && userRole !== "board") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const id = parseInt(req.params.id);
		const existing = await prisma.faqCategory.findUnique({
			where: { id },
		});
		if (!existing) {
			return res.status(404).json({ error: "Nie znaleziono kategorii" });
		}

		await prisma.faqCategory.delete({ where: { id } });
		res.status(204).send();
	} catch (error) {
		console.error("[FAQ] Błąd usuwania kategorii:", error);
		res.status(500).json({ error: "Nie udało się usunąć kategorii" });
	}
});
// Admin: odpowiedzi użytkowników dla ankiety ewaluacyjnej (onboarding)
app.get(
	"/api/onboarding/admin/surveys/:id/responses",
	authMiddleware,
	async (req: any, res) => {
		try {
			if (!isOnboardingAdmin(req.user?.role)) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const surveyId = Number(req.params.id);
			if (!surveyId || Number.isNaN(surveyId)) {
				return res.status(400).json({ error: "Nieprawidłowe ID ankiety" });
			}

			const [answers, userStates] = await Promise.all([
				prisma.onboardingSurveyAnswer.findMany({
					where: { survey_id: surveyId },
					orderBy: [{ submitted_at: "desc" }, { id: "desc" }],
					include: {
						user: {
							select: {
								id: true,
								first_name: true,
								last_name: true,
								email: true,
							},
						},
						question: {
							select: {
								id: true,
								prompt: true,
								type: true,
								sort_order: true,
							},
						},
					},
				}),
				prisma.onboardingUserState.findMany({
					where: { survey_id: surveyId },
					select: {
						user_id: true,
						completed_at: true,
						skip_count: true,
					},
				}),
			]);

			const stateByUserId = new Map(userStates.map((s) => [s.user_id, s]));

			const groupedByUser = new Map<
				number,
				{
					id: number;
					submitted_at: Date;
					status: string;
					user: {
						id: number;
						name: string;
						full_name?: string;
						email?: string | null;
					};
					answers: Array<{
						question_id: number;
						prompt: string;
						question_type: string;
						value: unknown;
						sort_order: number;
					}>;
				}
			>();

			for (const ans of answers) {
				const userId = ans.user_id;
				let entry = groupedByUser.get(userId);

				if (!entry) {
					const fullName = [ans.user?.first_name, ans.user?.last_name]
						.filter(Boolean)
						.join(" ")
						.trim();
					const state = stateByUserId.get(userId);

					entry = {
						id: userId, // EvaluationSurveySection używa sub.id jako klucza / filtra użytkownika
						submitted_at: ans.submitted_at,
						status: state?.completed_at ? "COMPLETED" : "IN_PROGRESS",
						user: {
							id: ans.user.id,
							name: fullName || ans.user.email || `Użytkownik #${userId}`,
							full_name: fullName || undefined,
							email: ans.user.email,
						},
						answers: [],
					};
					groupedByUser.set(userId, entry);
				} else if (ans.submitted_at > entry.submitted_at) {
					entry.submitted_at = ans.submitted_at;
				}

				let parsedValue: unknown = ans.value_text ?? null;
				if (typeof parsedValue === "string") {
					const trimmed = parsedValue.trim();
					if (
						(trimmed.startsWith("[") && trimmed.endsWith("]")) ||
						(trimmed.startsWith("{") && trimmed.endsWith("}"))
					) {
						try {
							parsedValue = JSON.parse(trimmed);
						} catch {
							// zostaw jako tekst
						}
					}
				}

				entry.answers.push({
					question_id: ans.question_id,
					prompt: ans.question?.prompt ?? `Pytanie #${ans.question_id}`,
					question_type: ans.question?.type ?? "TEXT",
					value: parsedValue,
					sort_order: ans.question?.sort_order ?? 0,
				});
			}

			const responses = Array.from(groupedByUser.values())
				.map((entry) => ({
					...entry,
					answers: entry.answers.sort((a, b) => a.sort_order - b.sort_order),
				}))
				.sort(
					(a, b) =>
						new Date(b.submitted_at).getTime() -
						new Date(a.submitted_at).getTime(),
				);

			return res.json({ responses });
		} catch (error) {
			logger.error("[ONBOARDING SURVEY RESPONSES] Błąd pobierania:", error);
			return res
				.status(500)
				.json({ error: "Błąd pobierania odpowiedzi ankiety" });
		}
	},
);
app.get("/api/admin/meetings-stats", authMiddleware, async (req: any, res) => {
	try {
		const userRole = req.user?.role;

		if (userRole !== "admin" && userRole !== "board" && userRole !== "Zarząd") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const connection = await mysql.createConnection({
			host: process.env.FREKWENCJA_DB_HOST || "57.128.253.89",
			user: process.env.FREKWENCJA_DB_USER || "czarnecki",
			password: process.env.FREKWENCJA_DB_PASSWORD,
			database: process.env.FREKWENCJA_DB_NAME || "SM_Frekwencja",
			port: parseInt(process.env.FREKWENCJA_DB_PORT || "3306"),
		});

		const [rows] = await connection.execute(`
				SELECT 
					YEAR(meeting_date) AS year,
					MONTH(meeting_date) AS month,
					COUNT(*) AS count
				FROM att_meetings
				WHERE meeting_date >= DATE_SUB(CURDATE(), INTERVAL 12 MONTH)
				GROUP BY YEAR(meeting_date), MONTH(meeting_date)
				ORDER BY year ASC, month ASC
			`);

		await connection.end();

		res.json(rows);
	} catch (error) {
		console.error("[MEETINGS-STATS] Błąd:", error);
		res.status(500).json({
			error: "Nie udało się pobrać statystyk spotkań",
			details: error instanceof Error ? error.message : "Unknown error",
		});
	}
});

app.get(
	"/api/admin/inactive-users",
	authMiddleware,
	async (req: any, res: any) => {
		try {
			const userRole = req.user?.role;

			if (
				userRole !== "admin" &&
				userRole !== "board" &&
				userRole !== "Zarząd"
			) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const users = await prisma.user.findMany({
				where: { is_active: true },
				select: {
					id: true,
					first_name: true,
					last_name: true,
					email: true,
					status: true,
					join_date: true,
					created_at: true,
				},
			});

			const loginLogs = await prisma.systemLog.findMany({
				where: {
					action_type: "LOGIN",
					status: "success",
				},
				select: {
					user_id: true,
					user_name: true,
					created_at: true,
				},
				orderBy: { created_at: "desc" },
			});

			const onboardingData = await prisma.onboarding_data.findMany({
				where: { completed: true },
				select: { user_id: true },
			});

			const onboardingUserIds = new Set(
				onboardingData.map((o: any) => o.user_id),
			);
			const lastLoginMap = new Map<number, string>();

			loginLogs.forEach((log: any) => {
				if (!lastLoginMap.has(log.user_id)) {
					lastLoginMap.set(log.user_id, log.created_at.toISOString());
				}
			});

			const inactiveUsers = users.map((user: any) => {
				const hasLogin = lastLoginMap.has(user.id);
				const hasOnboarding = onboardingUserIds.has(user.id);

				return {
					id: user.id.toString(),
					first_name: user.first_name || "—",
					last_name: user.last_name || "—",
					email: user.email || "—",
					status: user.status || "active",
					join_date: user.join_date?.toISOString() || null,
					created_at: user.created_at.toISOString(),
					hasLogin,
					hasOnboarding,
					lastLoginDate: lastLoginMap.get(user.id) || null,
				};
			});

			const sortedUsers = inactiveUsers.sort((a, b) => {
				const aScore =
					!a.hasLogin && !a.hasOnboarding
						? 0
						: a.hasLogin && a.hasOnboarding
							? 2
							: 1;
				const bScore =
					!b.hasLogin && !b.hasOnboarding
						? 0
						: b.hasLogin && b.hasOnboarding
							? 2
							: 1;
				return aScore - bScore;
			});

			res.json({
				users: sortedUsers,
				total: sortedUsers.length,
			});
		} catch (error) {
			console.error(" [inactive-users] Błąd:", error);
			res.status(500).json({
				error: "Nie udało się pobrać danych",
				details: error instanceof Error ? error.message : "Unknown error",
			});
		}
	},
);
app.get(
	"/api/user/is-coordinator",
	authMiddleware,
	async (req: any, res: any) => {
		try {
			const userId = req.user?.id;

			if (!userId) {
				return res.status(401).json({ error: "Brak autoryzacji" });
			}

			const teamMember = await prisma.teamMember.findFirst({
				where: {
					user_id: parseInt(userId),
					is_leader: true,
				},
				include: {
					team: {
						select: {
							id: true,
							name: true,
						},
					},
				},
			});

			if (teamMember) {
				const allLeaderTeams = await prisma.teamMember.findMany({
					where: {
						user_id: parseInt(userId),
						is_leader: true,
					},
					include: {
						team: {
							select: {
								id: true,
								name: true,
							},
						},
					},
				});

				const leaderTeams = allLeaderTeams
					.filter((tm: any) => tm.team?.name?.includes("Filar"))
					.map((tm: any) => ({
						id: tm.team_id,
						name: tm.team?.name?.replace("Filar ", "") || tm.team?.name,
						fullName: tm.team?.name,
					}));

				return res.json({
					isCoordinator: true,
					isLeader: true,
					leaderTeams: leaderTeams,
					allLeaderTeams: allLeaderTeams.map((tm: any) => ({
						id: tm.team_id,
						name: tm.team?.name,
					})),
				});
			}

			const user = await prisma.user.findUnique({
				where: { id: parseInt(userId) },
				select: { role_id: true },
			});

			if (user?.role_id === 1) {
				return res.json({
					isCoordinator: true,
					isLeader: true,
					isAdmin: true,
					leaderTeams: [],
					allLeaderTeams: [],
				});
			}

			res.json({
				isCoordinator: false,
				isLeader: false,
				leaderTeams: [],
				allLeaderTeams: [],
			});
		} catch (error) {
			res.status(500).json({
				error: "Nie udało się sprawdzić uprawnień",
				details: error instanceof Error ? error.message : "Unknown error",
			});
		}
	},
);

/* ─── 2. Członkowie filaru ─── */
app.get(
	"/api/admin/attendance/pillars/:pillarName/members",
	authMiddleware,
	async (req: any, res) => {
		const userRole = req.user?.role;
		const userId = req.user?.id ? parseInt(req.user.id) : null;

		// Admin/board/Zarząd – pełny dostęp
		// Koordynator/lider – tylko własny filar
		if (userRole !== "admin" && userRole !== "board" && userRole !== "Zarząd") {
			if (!userId) {
				return res.status(401).json({ error: "Brak autoryzacji" });
			}
			const leaderTeams = await prisma.teamMember.findMany({
				where: { user_id: userId, is_leader: true },
				include: { team: { select: { name: true } } },
			});
			const allowedPillars = leaderTeams
				.map((tm: any) => tm.team?.name?.replace("Filar ", ""))
				.filter(Boolean);
			const requestedPillar = decodeURIComponent(req.params.pillarName);
			if (!allowedPillars.includes(requestedPillar)) {
				return res.status(403).json({ error: "Brak uprawnień do tego filaru" });
			}
		}

		const pillarName = decodeURIComponent(req.params.pillarName);
		if (pillarName === "Wszyscy") {
			return res
				.status(400)
				.json({ error: "Filar 'Wszyscy' nie jest obsługiwany" });
		}

		let connection;
		try {
			connection = await getFrekwencjaConnection();

			const [rows] = await connection.execute(
				`
			SELECT
				m.id,
				m.first_name,
				m.last_name,
				m.email,
				COUNT(a.id) AS total_meetings,
				SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END) AS present_count,
				SUM(CASE WHEN a.status = 'absent'  THEN 1 ELSE 0 END) AS absent_count,
				SUM(CASE WHEN a.status = 'excused' THEN 1 ELSE 0 END) AS excused_count,
				ROUND(
					SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END)
					/ NULLIF(COUNT(a.id), 0) * 100,
					2
				) AS attendance_percentage
			FROM att_pillars p
			JOIN att_meetings mt        ON mt.pillar_id = p.id
			LEFT JOIN att_attendance a  ON a.meeting_id = mt.id
			LEFT JOIN att_members m     ON m.id = a.member_id
			WHERE p.name = ?
			GROUP BY m.id, m.first_name, m.last_name, m.email
			ORDER BY attendance_percentage DESC
		`,
				[pillarName],
			);

			const members = (rows as any[]).map((r) => ({
				id: r.id,
				first_name: r.first_name ?? "",
				last_name: r.last_name ?? "",
				email: r.email ?? "",
				total_meetings: Number(r.total_meetings ?? 0),
				present_count: Number(r.present_count ?? 0),
				absent_count: Number(r.absent_count ?? 0),
				excused_count: Number(r.excused_count ?? 0),
				attendance_percentage: Number(r.attendance_percentage ?? 0),
			}));

			res.json({
				pillar_name: pillarName,
				pillar_label: pillarLabel(pillarName),
				members,
				total: members.length,
			});
		} catch (error) {
			logger.error("Błąd pobierania członków filaru:", error);
			res.status(500).json({ error: "Nie udało się pobrać członków filaru" });
		} finally {
			if (connection) await connection.end();
		}
	},
);
// Normalizacja nazwisk/imion do porównania (usuwa polskie znaki, spacje, kropki)
function normalizeName(s: string | null | undefined): string {
	if (!s) return "";
	return s
		.toLowerCase()
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.replace(/ł/g, "l")
		.replace(/Ł/g, "l")
		.replace(/[^a-z0-9]/g, "")
		.trim();
}

// Bierze tylko pierwszy token z imienia (np. "Kasper Dorian" → "kasper")
function firstNameToken(s: string | null | undefined): string {
	if (!s) return "";
	return normalizeName(s.split(/\s+/)[0]);
}

/* ─── Import adresów z ewidencji do SM ─── */
app.post(
	"/api/admin/import-addresses-from-ewidencja",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userRole = req.user?.role;
			if (userRole !== "admin" && userRole !== "board") {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			// 1. Pobierz userów z Prisma
			const prismaUsers = await prisma.user.findMany({
				where: { is_active: true },
				select: {
					id: true,
					first_name: true,
					last_name: true,
					email: true,
					address: true,
				},
			});

			// 2. Pobierz członków ewidencji
			let connection;
			let ewidencjaMembers: Array<{
				id: number;
				firstname: string;
				lastname: string;
				email: string | null;
				homeaddress: string | null;
			}> = [];

			try {
				connection = await getEwidencjaConnection();
				const [rows] = await connection.execute(
					`SELECT id, firstname, lastname, email, homeaddress
					 FROM members
					 WHERE homeaddress IS NOT NULL AND homeaddress <> ''`,
				);
				ewidencjaMembers = rows as any[];
			} finally {
				if (connection) await connection.end();
			}

			// 3. Dopasuj po imieniu + nazwisku (z normalizacją)
			let updated = 0;
			let skipped = 0;
			const unmatched: string[] = [];

			for (const user of prismaUsers) {
				// Jeśli już ma adres — pomijamy
				if (user.address && user.address.trim() !== "") {
					skipped++;
					continue;
				}

				const fnToken = firstNameToken(user.first_name);
				const lnToken = normalizeName(user.last_name);

				const match = ewidencjaMembers.find((m) => {
					const mFn = firstNameToken(m.firstname);
					const mLn = normalizeName(m.lastname);
					return mFn === fnToken && mLn === lnToken;
				});

				if (match && match.homeaddress) {
					await prisma.user.update({
						where: { id: user.id },
						data: {
							address: match.homeaddress.trim(),
							address_source: "SM_Ewidencja",
						},
					});
					updated++;
				} else {
					unmatched.push(
						`${user.first_name} ${user.last_name} (${user.email || "brak emaila"})`,
					);
				}
			}

			res.json({
				success: true,
				checked: prismaUsers.length,
				updated,
				skipped,
				unmatchedCount: unmatched.length,
				unmatchedSample: unmatched.slice(0, 30),
			});
		} catch (error) {
			logger.error("[IMPORT-ADDRESSES] Błąd:", error);
			res.status(500).json({ error: "Nie udało się zaimportować adresów" });
		}
	},
);

/* ─── Geokodowanie adresu przez Nominatim (OpenStreetMap) ─── */
async function geocodeAddress(
	address: string,
): Promise<{ lat: number; lng: number } | null> {
	try {
		const url = new URL("https://nominatim.openstreetmap.org/search");
		url.searchParams.set("q", address);
		url.searchParams.set("format", "json");
		url.searchParams.set("limit", "1");
		url.searchParams.set("countrycodes", "pl");

		const res = await fetch(url.toString(), {
			headers: {
				// Nominatim wymaga User-Agent z kontaktem
				"User-Agent": "SilaMlodychPanel/1.0 (kontakt@silamlodych.pl)",
				"Accept-Language": "pl",
			},
		});

		if (!res.ok) return null;

		const data = (await res.json()) as Array<{
			lat: string;
			lon: string;
		}>;

		if (data.length === 0) return null;

		return {
			lat: parseFloat(data[0].lat),
			lng: parseFloat(data[0].lon),
		};
	} catch (error) {
		logger.error("[GEOCODE] Błąd:", error);
		return null;
	}
}
app.post("/api/newsletter/subscribers", authMiddleware, addSubscriber);
app.delete("/api/newsletter/subscribers/:id", authMiddleware, removeSubscriber);

/* ─── Geokoduj brakujące adresy (admin) ─── */
app.post(
	"/api/admin/geocode-members",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userRole = req.user?.role;
			if (userRole !== "admin" && userRole !== "board") {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const limit = Math.min(parseInt(req.query.limit as string) || 30, 100);

			// Bierzemy userów, którzy mają adres, ale nie mają lat/lng
			const users = await prisma.user.findMany({
				where: {
					is_active: true,
					address: { not: null },
					OR: [{ lat: null }, { lng: null }],
				},
				select: { id: true, address: true, first_name: true, last_name: true },
				take: limit,
			});

			let geocoded = 0;
			let failed = 0;
			const details: Array<{
				name: string;
				address: string;
				success: boolean;
			}> = [];

			for (const user of users) {
				if (!user.address) continue;

				const coords = await geocodeAddress(user.address);

				if (coords) {
					await prisma.user.update({
						where: { id: user.id },
						data: {
							lat: coords.lat,
							lng: coords.lng,
							geocoded_at: new Date(),
						},
					});
					geocoded++;
					details.push({
						name: `${user.first_name} ${user.last_name}`,
						address: user.address,
						success: true,
					});
				} else {
					failed++;
					details.push({
						name: `${user.first_name} ${user.last_name}`,
						address: user.address,
						success: false,
					});
				}

				// Rate limit Nominatim: min. 1 sekunda między zapytaniami
				await new Promise((r) => setTimeout(r, 1100));
			}

			res.json({
				success: true,
				processed: users.length,
				geocoded,
				failed,
				details,
			});
		} catch (error) {
			logger.error("[GEOCODE-MEMBERS] Błąd:", error);
			res.status(500).json({ error: "Nie udało się geokodować" });
		}
	},
);

/* ─── Mapa członków – lokalizacje ─── */
app.get("/api/map/locations", authMiddleware, async (req: any, res) => {
	try {
		const userRole = req.user?.role;
		if (userRole !== "admin" && userRole !== "board" && userRole !== "Zarząd") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const users = await prisma.user.findMany({
			where: {
				is_active: true,
				lat: { not: null },
				lng: { not: null },
			},
			select: {
				id: true,
				first_name: true,
				last_name: true,
				email: true,
				phone: true,
				address: true,
				lat: true,
				lng: true,
				team: true,
				pillars: true,
				functional_role: true,
				status: true,
				avatar: true,
			},
		});

		const locations = users.map((u: any) => ({
			id: u.id.toString(),
			firstName: u.first_name,
			lastName: u.last_name,
			email: u.email,
			phone: u.phone,
			address: u.address,
			lat: u.lat,
			lng: u.lng,
			team: u.team,
			pillars: u.pillars,
			function: u.functional_role,
			status: u.status,
			avatar: u.avatar,
		}));

		res.json({
			total: locations.length,
			locations,
		});
	} catch (error) {
		logger.error("[MAP] Błąd:", error);
		res.status(500).json({ error: "Nie udało się pobrać lokalizacji" });
	}
});
// Codziennie o 3:00 — geokoduj nowe adresy
cron.schedule("0 3 * * *", async () => {
	try {
		const token = "";
		const users = await prisma.user.findMany({
			where: {
				is_active: true,
				address: { not: null },
				OR: [{ lat: null }, { lng: null }],
			},
			select: { id: true, address: true, first_name: true, last_name: true },
			take: 50,
		});

		logger.info(`[CRON-GEOCODE] Do geokodowania: ${users.length}`);
		for (const user of users) {
			if (!user.address) continue;
			const coords = await geocodeAddress(user.address);
			if (coords) {
				await prisma.user.update({
					where: { id: user.id },
					data: {
						lat: coords.lat,
						lng: coords.lng,
						geocoded_at: new Date(),
					},
				});
			}
			await new Promise((r) => setTimeout(r, 1100));
		}
	} catch (error) {
		logger.error("[CRON-GEOCODE] Błąd:", error);
	}
});

app.get("/api/plenipotentiaries", authMiddleware, async (_req, res) => {
	try {
		const now = new Date();
		const rows = await prisma.plenipotentiaryAppointment.findMany({
			orderBy: [{ ends_at: "asc" }, { id: "desc" }],
			include: {
				user: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
						email: true,
					},
				},
			},
		});

		const toIso = (val: Date | string | null | undefined) => {
			if (!val) return null;
			const d = val instanceof Date ? val : new Date(val);
			return Number.isNaN(d.getTime()) ? null : d.toISOString();
		};

		return res.json(
			rows.map((r) => {
				const endsDate = r.ends_at ? new Date(r.ends_at) : null;
				const validEnd = endsDate && !Number.isNaN(endsDate.getTime());
				const daysRemaining = validEnd
					? Math.ceil((endsDate.getTime() - now.getTime()) / 86400000)
					: null;

				const firstName = r.user?.first_name ?? "";
				const lastName = r.user?.last_name ?? "";

				return {
					id: r.id,
					role_key: r.role_key,
					role_title: r.role_title,
					user_id: r.user_id,
					user_name: `${firstName} ${lastName}`.trim() || `User #${r.user_id}`,
					user_email: r.user?.email || "",
					term_months: r.term_months,
					starts_at: toIso(r.starts_at),
					ends_at: toIso(r.ends_at),
					status: r.status,
					renewal_vacancy_id: r.renewal_vacancy_id,
					days_remaining: daysRemaining,
					is_expiring_soon:
						r.status === "active" &&
						daysRemaining !== null &&
						daysRemaining <= 7,
				};
			}),
		);
	} catch (error: any) {
		logger.error("[PLENIPOTENTIARIES] GET error:", {
			message: error?.message,
			code: error?.code,
			meta: error?.meta,
		});
		return res.status(500).json({
			error: "Błąd pobierania pełnomocników",
			...(process.env.NODE_ENV !== "production"
				? { code: error?.code, detail: error?.message }
				: {}),
		});
	}
});
// 3. Edycja / przedłużenie / zakończenie kadencji pełnomocnika
app.patch(
	"/api/plenipotentiaries/:id",
	authMiddleware,
	async (req: any, res) => {
		try {
			if (!isPlenipotentiaryManager(req.user?.role)) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const id = Number(req.params.id);
			if (!id || Number.isNaN(id)) {
				return res.status(400).json({ error: "Nieprawidłowe ID" });
			}

			const existing = await prisma.plenipotentiaryAppointment.findUnique({
				where: { id },
				include: {
					user: {
						select: {
							id: true,
							first_name: true,
							last_name: true,
							email: true,
						},
					},
				},
			});

			if (!existing) {
				return res.status(404).json({ error: "Nie znaleziono kadencji" });
			}

			const nextRoleKey =
				typeof req.body?.role_key === "string" && req.body.role_key.trim()
					? req.body.role_key.trim()
					: existing.role_key;

			const nextRoleTitle =
				typeof req.body?.role_title === "string" && req.body.role_title.trim()
					? req.body.role_title.trim()
					: existing.role_title;

			const nextTermMonths = req.body?.term_months
				? Math.max(1, Number(req.body.term_months))
				: existing.term_months;

			const nextStartsAt = req.body?.starts_at
				? new Date(req.body.starts_at)
				: existing.starts_at;

			let nextEndsAt = existing.ends_at;
			if (req.body?.ends_at) {
				nextEndsAt = new Date(req.body.ends_at);
			} else if (req.body?.extend_months) {
				const base = new Date(existing.ends_at);
				base.setMonth(base.getMonth() + Number(req.body.extend_months));
				nextEndsAt = base;
			} else if (req.body?.recalc_from_start) {
				const base = new Date(nextStartsAt);
				base.setMonth(base.getMonth() + nextTermMonths);
				nextEndsAt = base;
			}

			const allowedStatuses = new Set([
				"active",
				"expiring_soon",
				"ended",
				"renewed",
			]);
			const nextStatus =
				typeof req.body?.status === "string" &&
				allowedStatuses.has(req.body.status)
					? req.body.status
					: existing.status;

			const updated = await prisma.$transaction(async (tx) => {
				const row = await tx.plenipotentiaryAppointment.update({
					where: { id },
					data: {
						role_key: nextRoleKey,
						role_title: nextRoleTitle,
						term_months: nextTermMonths,
						starts_at: nextStartsAt,
						ends_at: nextEndsAt,
						status: nextStatus,
						notes:
							req.body?.notes !== undefined ? req.body.notes : existing.notes,
					},
					include: {
						user: {
							select: {
								id: true,
								first_name: true,
								last_name: true,
								email: true,
							},
						},
					},
				});

				if (req.body?.sync_structure_role) {
					const activeApps = await tx.plenipotentiaryAppointment.findMany({
						where: {
							user_id: existing.user_id,
							status: { in: ["active", "expiring_soon"] },
						},
						select: { role_title: true },
					});

					const joinedRole =
						activeApps
							.map((a) => a.role_title)
							.filter(Boolean)
							.join(" / ") || null;

					await tx.user.update({
						where: { id: existing.user_id },
						data: { functional_role: joinedRole },
					});
				}

				return row;
			});

			const now = new Date();
			const daysRemaining = Math.ceil(
				(new Date(updated.ends_at).getTime() - now.getTime()) / 86400000,
			);

			return res.json({
				id: updated.id,
				role_key: updated.role_key,
				role_title: updated.role_title,
				user_id: updated.user_id,
				user_name:
					`${updated.user.first_name} ${updated.user.last_name}`.trim(),
				user_email: updated.user.email || "",
				term_months: updated.term_months,
				starts_at: updated.starts_at.toISOString(),
				ends_at: updated.ends_at.toISOString(),
				status: updated.status,
				renewal_vacancy_id: updated.renewal_vacancy_id,
				notes: updated.notes,
				days_remaining: daysRemaining,
				is_expiring_soon: updated.status === "active" && daysRemaining <= 7,
			});
		} catch (error) {
			logger.error("[PLENIPOTENTIARIES] PATCH error:", error);
			return res.status(500).json({ error: "Błąd aktualizacji kadencji" });
		}
	},
);

// 4. Usuwanie kadencji pełnomocnika (+ opcjonalne czyszczenie / przeliczenie roli w strukturach)
app.delete(
	"/api/plenipotentiaries/:id",
	authMiddleware,
	async (req: any, res) => {
		try {
			if (!isPlenipotentiaryManager(req.user?.role)) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const id = Number(req.params.id);
			if (!id || Number.isNaN(id)) {
				return res.status(400).json({ error: "Nieprawidłowe ID" });
			}

			const existing = await prisma.plenipotentiaryAppointment.findUnique({
				where: { id },
			});
			if (!existing) {
				return res.status(404).json({ error: "Nie znaleziono kadencji" });
			}

			const syncRole = req.query?.sync_role !== "false";

			await prisma.$transaction(async (tx) => {
				await tx.plenipotentiaryAppointment.delete({ where: { id } });

				if (syncRole) {
					const remainingActive = await tx.plenipotentiaryAppointment.findMany({
						where: {
							user_id: existing.user_id,
							status: { in: ["active", "expiring_soon"] },
						},
						select: { role_title: true },
					});

					const nextRole =
						remainingActive
							.map((a) => a.role_title)
							.filter(Boolean)
							.join(" / ") || null;

					await tx.user.update({
						where: { id: existing.user_id },
						data: { functional_role: nextRole },
					});
				}
			});

			return res.json({ ok: true, deletedId: id });
		} catch (error) {
			logger.error("[PLENIPOTENTIARIES] DELETE error:", error);
			return res.status(500).json({ error: "Błąd usuwania kadencji" });
		}
	},
);
// 2. Dodanie pełnomocnika (kadencja domyślnie 3 mies. + opcjonalny sync roli w strukturach)
app.post("/api/plenipotentiaries", authMiddleware, async (req: any, res) => {
	try {
		if (!isPlenipotentiaryManager(req.user?.role)) {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const userId = Number(req.body?.user_id);
		const roleKey = String(req.body?.role_key || "other").trim();
		const roleTitle = String(req.body?.role_title || "").trim();
		const termMonths = Math.max(1, Number(req.body?.term_months) || 3);
		const startsAt = req.body?.starts_at
			? new Date(req.body.starts_at)
			: new Date();

		if (!userId || Number.isNaN(userId) || !roleTitle) {
			return res
				.status(400)
				.json({ error: "Wymagane: user_id oraz role_title" });
		}

		const endsAt = new Date(startsAt);
		endsAt.setMonth(endsAt.getMonth() + termMonths);

		const created = await prisma.$transaction(async (tx) => {
			const appointment = await tx.plenipotentiaryAppointment.create({
				data: {
					role_key: roleKey,
					role_title: roleTitle,
					user_id: userId,
					term_months: termMonths,
					starts_at: startsAt,
					ends_at: endsAt,
					status: "active",
					created_by_id: Number(req.user?.id) || null,
				},
				include: {
					user: {
						select: {
							id: true,
							first_name: true,
							last_name: true,
							email: true,
						},
					},
				},
			});

			if (req.body?.sync_structure_role !== false) {
				await tx.user.update({
					where: { id: userId },
					data: { functional_role: roleTitle },
				});
			}

			return appointment;
		});

		return res.status(201).json({
			id: created.id,
			role_key: created.role_key,
			role_title: created.role_title,
			user_id: created.user_id,
			user_name: `${created.user.first_name} ${created.user.last_name}`.trim(),
			user_email: created.user.email || "",
			term_months: created.term_months,
			starts_at: created.starts_at.toISOString(),
			ends_at: created.ends_at.toISOString(),
			status: created.status,
			renewal_vacancy_id: created.renewal_vacancy_id,
		});
	} catch (error) {
		logger.error("[PLENIPOTENTIARIES] POST error:", error);
		return res.status(500).json({ error: "Błąd zapisu pełnomocnika" });
	}
});

// 3. Aktualizacja / zakończenie / przedłużenie kadencji
app.patch(
	"/api/plenipotentiaries/:id",
	authMiddleware,
	async (req: any, res) => {
		try {
			if (!isPlenipotentiaryManager(req.user?.role)) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const id = Number(req.params.id);
			if (!id || Number.isNaN(id)) {
				return res.status(400).json({ error: "Nieprawidłowe ID" });
			}

			const existing = await prisma.plenipotentiaryAppointment.findUnique({
				where: { id },
			});
			if (!existing) {
				return res.status(404).json({ error: "Nie znaleziono kadencji" });
			}

			const nextTermMonths = req.body?.term_months
				? Math.max(1, Number(req.body.term_months))
				: existing.term_months;
			const nextEndsAt = req.body?.ends_at
				? new Date(req.body.ends_at)
				: req.body?.extend_months
					? new Date(
							new Date(existing.ends_at).setMonth(
								new Date(existing.ends_at).getMonth() +
									Number(req.body.extend_months),
							),
						)
					: existing.ends_at;

			const updated = await prisma.plenipotentiaryAppointment.update({
				where: { id },
				data: {
					term_months: nextTermMonths,
					ends_at: nextEndsAt,
					status: req.body?.status || existing.status,
					notes: req.body?.notes ?? existing.notes,
				},
			});

			return res.json(updated);
		} catch (error) {
			logger.error("[PLENIPOTENTIARIES] PATCH error:", error);
			return res.status(500).json({ error: "Błąd aktualizacji kadencji" });
		}
	},
);

// 4. Ręczne sprawdzenie kończących się kadencji (tworzy wakat "upcoming" + powiadomienia)
app.post(
	"/api/plenipotentiaries/check-expiring",
	authMiddleware,
	async (req: any, res) => {
		try {
			if (!isPlenipotentiaryManager(req.user?.role)) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const result = await checkExpiringPlenipotentiaries();
			return res.json({ ok: true, ...result });
		} catch (error) {
			logger.error("[PLENIPOTENTIARIES] check-expiring error:", error);
			return res.status(500).json({ error: "Błąd sprawdzania kadencji" });
		}
	},
);
/* ─── 3. Trend miesięczny filaru ─── */
app.get(
	"/api/admin/attendance/pillars/:pillarName/chart",
	authMiddleware,
	async (req: any, res) => {
		const userRole = req.user?.role;
		if (userRole !== "admin" && userRole !== "board" && userRole !== "Zarząd") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const pillarName = decodeURIComponent(req.params.pillarName);
		if (pillarName === "Wszyscy") {
			return res
				.status(400)
				.json({ error: "Filar 'Wszyscy' nie jest obsługiwany" });
		}

		const months = Math.min(
			Math.max(parseInt((req.query.months as string) || "12", 10), 1),
			36,
		);

		let connection;
		try {
			connection = await getFrekwencjaConnection();

			const [rows] = await connection.execute(
				`
			SELECT
				YEAR(mt.meeting_date)  AS year,
				MONTH(mt.meeting_date) AS month,
				COUNT(a.id) AS total,
				SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END) AS present,
				ROUND(
					SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END)
					/ NULLIF(COUNT(a.id), 0) * 100,
					2
				) AS percentage
			FROM att_pillars p
			JOIN att_meetings mt        ON mt.pillar_id = p.id
			LEFT JOIN att_attendance a  ON a.meeting_id = mt.id
			WHERE p.name = ?
				AND mt.meeting_date >= DATE_SUB(CURDATE(), INTERVAL ? MONTH)
			GROUP BY YEAR(mt.meeting_date), MONTH(mt.meeting_date)
			ORDER BY year ASC, month ASC
		`,
				[pillarName, months],
			);

			const chart = (rows as any[]).map((r) => ({
				year: Number(r.year),
				month: Number(r.month),
				label: `${String(r.month).padStart(2, "0")}/${r.year}`,
				total: Number(r.total ?? 0),
				present: Number(r.present ?? 0),
				percentage: Number(r.percentage ?? 0),
			}));

			res.json({
				pillar_name: pillarName,
				pillar_label: pillarLabel(pillarName),
				months,
				chart,
			});
		} catch (error) {
			logger.error("Błąd pobierania wykresu filaru:", error);
			res.status(500).json({ error: "Nie udało się pobrać wykresu" });
		} finally {
			if (connection) await connection.end();
		}
	},
);

/* ─── 4. Ogólny trend (wszystkie filary razem) ─── */
app.get(
	"/api/admin/attendance/overview",
	authMiddleware,
	async (req: any, res) => {
		const userRole = req.user?.role;
		if (userRole !== "admin" && userRole !== "board" && userRole !== "Zarząd") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const months = Math.min(
			Math.max(parseInt((req.query.months as string) || "12", 10), 1),
			36,
		);

		let connection;
		try {
			connection = await getFrekwencjaConnection();

			const [overallRows] = await connection.execute(`
			SELECT
				COUNT(*) AS total_records,
				COUNT(DISTINCT a.member_id) AS total_members,
				COUNT(DISTINCT a.meeting_id) AS total_meetings,
				ROUND(
					SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END)
					/ NULLIF(COUNT(a.id), 0) * 100,
					2
				) AS overall_percentage
			FROM att_attendance a
		`);

			const [trendRows] = await connection.execute(
				`
			SELECT
				YEAR(mt.meeting_date)  AS year,
				MONTH(mt.meeting_date) AS month,
				ROUND(
					SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END)
					/ NULLIF(COUNT(a.id), 0) * 100,
					2
				) AS percentage
			FROM att_meetings mt
			LEFT JOIN att_attendance a ON a.meeting_id = mt.id
			WHERE mt.meeting_date >= DATE_SUB(CURDATE(), INTERVAL ? MONTH)
			GROUP BY YEAR(mt.meeting_date), MONTH(mt.meeting_date)
			ORDER BY year ASC, month ASC
		`,
				[months],
			);

			const overall = (overallRows as any[])[0] ?? {};
			const trend = (trendRows as any[]).map((r) => ({
				year: Number(r.year),
				month: Number(r.month),
				label: `${String(r.month).padStart(2, "0")}/${r.year}`,
				percentage: Number(r.percentage ?? 0),
			}));

			res.json({
				overall: {
					total_records: Number(overall.total_records ?? 0),
					total_members: Number(overall.total_members ?? 0),
					total_meetings: Number(overall.total_meetings ?? 0),
					overall_percentage: Number(overall.overall_percentage ?? 0),
				},
				months,
				trend,
			});
		} catch (error) {
			logger.error("Błąd pobierania ogólnego trendu:", error);
			res.status(500).json({ error: "Nie udało się pobrać ogólnego trendu" });
		} finally {
			if (connection) await connection.end();
		}
	},
);

/* ─── 5. Subteamy w filarze ─── */
app.get(
	"/api/admin/attendance/pillars/:pillarName/subteams",
	authMiddleware,
	async (req: any, res) => {
		const userRole = req.user?.role;
		if (userRole !== "admin" && userRole !== "board" && userRole !== "Zarząd") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const pillarName = decodeURIComponent(req.params.pillarName);
		if (pillarName === "Wszyscy") {
			return res
				.status(400)
				.json({ error: "Filar 'Wszyscy' nie jest obsługiwany" });
		}

		let connection;
		try {
			connection = await getFrekwencjaConnection();

			const [rows] = await connection.execute(
				`
				SELECT
					st.id                              AS subteam_id,
					st.name                            AS subteam_name,
					COUNT(DISTINCT stm.member_id)      AS members_count,
					COUNT(DISTINCT a.meeting_id)       AS meetings_count,
					ROUND(
						SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END)
						/ NULLIF(COUNT(a.id), 0) * 100,
						2
					)                                  AS attendance_percentage
				FROM att_subteams st
				JOIN att_pillars p              ON p.id = st.pillar_id
				LEFT JOIN att_subteam_members stm ON stm.subteam_id = st.id
				LEFT JOIN att_attendance a      ON a.member_id = stm.member_id
				LEFT JOIN att_meetings mt       ON mt.id = a.meeting_id AND mt.pillar_id = p.id
				WHERE p.name = ?
				GROUP BY st.id, st.name
				ORDER BY attendance_percentage DESC
			`,
				[pillarName],
			);

			const subteams = (rows as any[]).map((r) => ({
				subteam_id: r.subteam_id,
				subteam_name: r.subteam_name,
				members_count: Number(r.members_count ?? 0),
				meetings_count: Number(r.meetings_count ?? 0),
				attendance_percentage: Number(r.attendance_percentage ?? 0),
			}));

			res.json({
				pillar_name: pillarName,
				pillar_label: pillarLabel(pillarName),
				subteams,
			});
		} catch (error) {
			logger.error("Błąd pobierania subteamów:", error);
			res.status(500).json({ error: "Nie udało się pobrać subteamów" });
		} finally {
			if (connection) await connection.end();
		}
	},
);

/* ─── 6. Członkowie subteamu ─── */
app.get(
	"/api/admin/attendance/subteams/:subteamId/members",
	authMiddleware,
	async (req: any, res) => {
		const userRole = req.user?.role;
		if (userRole !== "admin" && userRole !== "board" && userRole !== "Zarząd") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const subteamId = parseInt(req.params.subteamId);
		if (isNaN(subteamId))
			return res.status(400).json({ error: "Nieprawidłowe ID subteamu" });

		let connection;
		try {
			connection = await getFrekwencjaConnection();

			const [rows] = await connection.execute(
				`
				SELECT
					m.id,
					m.first_name,
					m.last_name,
					m.email,
					COUNT(a.id) AS total_meetings,
					SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END) AS present_count,
					SUM(CASE WHEN a.status = 'absent'  THEN 1 ELSE 0 END) AS absent_count,
					SUM(CASE WHEN a.status = 'excused' THEN 1 ELSE 0 END) AS excused_count,
					ROUND(
						SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END)
						/ NULLIF(COUNT(a.id), 0) * 100,
						2
					) AS attendance_percentage
				FROM att_subteam_members stm
				JOIN att_members m          ON m.id = stm.member_id
				LEFT JOIN att_attendance a  ON a.member_id = m.id
				WHERE stm.subteam_id = ?
				GROUP BY m.id, m.first_name, m.last_name, m.email
				ORDER BY attendance_percentage DESC
			`,
				[subteamId],
			);

			const members = (rows as any[]).map((r) => ({
				id: r.id,
				first_name: r.first_name ?? "",
				last_name: r.last_name ?? "",
				email: r.email ?? "",
				total_meetings: Number(r.total_meetings ?? 0),
				present_count: Number(r.present_count ?? 0),
				absent_count: Number(r.absent_count ?? 0),
				excused_count: Number(r.excused_count ?? 0),
				attendance_percentage: Number(r.attendance_percentage ?? 0),
			}));

			res.json({ subteam_id: subteamId, members, total: members.length });
		} catch (error) {
			logger.error("Błąd pobierania członków subteamu:", error);
			res.status(500).json({ error: "Nie udało się pobrać członków subteamu" });
		} finally {
			if (connection) await connection.end();
		}
	},
);
app.delete("/api/newsletter/campaigns/:id", authMiddleware, deleteCampaign);
async function getSmConnection() {
	return mysql.createConnection({
		host: process.env.EWIDENCJA_DB_HOST || "57.128.253.89",
		user: process.env.EWIDENCJA_DB_USER || "czarnecki",
		password: process.env.EWIDENCJA_DB_PASSWORD || "",
		database: "SM",
		port: parseInt(process.env.EWIDENCJA_DB_PORT || "3306"),
	});
}
/**
 * GET /api/my-team/attendance?teamId=...
 * Zwraca członków zespołu + frekwencję (obecny/nieobecny/usprawiedliwiony)
 * + dane kontaktowe (telefon, województwo).
 * Dostęp: admin/board/coordinator (koordynator tylko swój filar).
 */
app.get("/api/my-team/attendance", authMiddleware, async (req: any, res) => {
	try {
		const userId = req.user?.id ? parseInt(req.user.id, 10) : null;
		const userRole = req.user?.role;
		const queryTeamId = req.query.teamId
			? parseInt(req.query.teamId as string, 10)
			: null;

		if (!userId) return res.status(401).json({ error: "Brak autoryzacji" });

		const isAdmin = userRole === "admin";
		const isBoard = userRole === "board";
		const leaderPillars = await getLeaderPillars(userId);
		const isLeader = leaderPillars.length > 0;
		const isCoordinator = userRole === "coordinator" || isLeader;

		if (!isAdmin && !isBoard && !isCoordinator) {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		// Filtry okresu dla frekwencji (na podstawie attendance_meetings.meeting_date)
		const rawPeriod = String(req.query.period || "all").toLowerCase();
		const allowedPeriods = new Set(["all", "year", "month", "range"]);
		const period = allowedPeriods.has(rawPeriod) ? rawPeriod : "all";

		const parsedYear = req.query.year
			? Number.parseInt(String(req.query.year), 10)
			: null;
		const parsedMonth = req.query.month
			? Number.parseInt(String(req.query.month), 10)
			: null;
		const rawFrom =
			typeof req.query.from === "string" &&
			/^\d{4}-\d{2}-\d{2}$/.test(req.query.from)
				? req.query.from
				: null;
		const rawTo =
			typeof req.query.to === "string" &&
			/^\d{4}-\d{2}-\d{2}$/.test(req.query.to)
				? req.query.to
				: null;

		const year =
			parsedYear &&
			Number.isFinite(parsedYear) &&
			parsedYear >= 1970 &&
			parsedYear <= 2100
				? parsedYear
				: null;
		const month =
			parsedMonth &&
			Number.isFinite(parsedMonth) &&
			parsedMonth >= 1 &&
			parsedMonth <= 12
				? parsedMonth
				: null;

		let fromDate: string | null = null;
		let toDate: string | null = null;
		if (period === "range" && rawFrom && rawTo) {
			if (rawFrom <= rawTo) {
				fromDate = rawFrom;
				toDate = rawTo;
			} else {
				fromDate = rawTo;
				toDate = rawFrom;
			}
		}

		// Wybierz zespół
		let teamIdToUse: number | null = null;
		if (isAdmin || isBoard) {
			teamIdToUse = queryTeamId;
			if (!teamIdToUse) {
				const firstTeam = await prisma.team.findFirst({
					where: { status: "active" },
					orderBy: { name: "asc" },
					select: { id: true },
				});
				teamIdToUse = firstTeam?.id ?? null;
			}
		} else {
			const leaderTeams = await prisma.teamMember.findMany({
				where: { user_id: userId, is_leader: true },
				include: { team: { select: { id: true, name: true } } },
			});
			const allowedTeams = leaderTeams
				.map((tm: any) => tm.team)
				.filter(Boolean);
			teamIdToUse =
				queryTeamId && allowedTeams.some((t: any) => t.id === queryTeamId)
					? queryTeamId
					: (allowedTeams[0]?.id ?? null);
		}

		if (!teamIdToUse) {
			return res.json({
				team: null,
				members: [],
				has_attendance: false,
				available_years: [],
				filter: {
					period: "all",
					year: null,
					month: null,
					from: null,
					to: null,
				},
			});
		}

		const team = await prisma.team.findUnique({
			where: { id: teamIdToUse },
			select: { id: true, name: true },
		});
		if (!team) return res.status(404).json({ error: "Nie znaleziono zespołu" });

		// 1. Członkowie zespołu z bazy SM (Prisma)
		const teamMembers = await prisma.teamMember.findMany({
			where: { team_id: teamIdToUse },
			include: {
				user: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
						email: true,
						phone: true,
						province: true,
						functional_role: true,
						status: true,
						is_active: true,
					},
				},
			},
		});

		// 2. Mapowanie zespołu na filar(y) w głównej bazie SM
		const pillars = await prisma.attendancePillar.findMany({
			where: {
				OR: [
					{ teamId: teamIdToUse },
					...(team.name.startsWith("Filar ")
						? [{ name: team.name.replace("Filar ", "").trim() }]
						: []),
				],
			},
			select: { id: true, name: true, teamId: true },
		});

		const pillarIds = pillars.map((p) => p.id);
		const hasAttendance = pillarIds.length > 0;

		const appliedFilter = {
			period,
			year: period === "year" || period === "month" ? year : null,
			month: period === "month" ? month : null,
			from: period === "range" ? fromDate : null,
			to: period === "range" ? toDate : null,
		};

		const statsByUserId = new Map<
			number,
			{
				total_meetings: number;
				present_count: number;
				absent_count: number;
				excused_count: number;
				attendance_percentage: number;
			}
		>();
		let availableYears: number[] = [];

		if (hasAttendance) {
			const allMeetings = await prisma.attendanceMeeting.findMany({
				where: {
					pillarId: { in: pillarIds },
					attendanceChecked: true,
				},
				select: { id: true, meetingDate: true },
			});

			availableYears = Array.from(
				new Set(
					allMeetings
						.map((m) => m.meetingDate.getUTCFullYear())
						.filter((yr) => Number.isFinite(yr)),
				),
			).sort((a, b) => b - a);

			let rangeStart: Date | null = null;
			let rangeEnd: Date | null = null;

			if (period === "year" && year) {
				rangeStart = new Date(Date.UTC(year, 0, 1, 0, 0, 0, 0));
				rangeEnd = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999));
			} else if (period === "month" && year && month) {
				rangeStart = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
				const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
				rangeEnd = new Date(
					Date.UTC(year, month - 1, lastDay, 23, 59, 59, 999),
				);
			} else if (period === "range" && fromDate && toDate) {
				rangeStart = new Date(`${fromDate}T00:00:00.000Z`);
				rangeEnd = new Date(`${toDate}T23:59:59.999Z`);
			}

			const filteredMeetingIds = allMeetings
				.filter((m) => {
					if (!rangeStart || !rangeEnd) return true;
					return m.meetingDate >= rangeStart && m.meetingDate <= rangeEnd;
				})
				.map((m) => m.id);

			if (filteredMeetingIds.length > 0) {
				const records = await prisma.attendanceRecord.findMany({
					where: { meetingId: { in: filteredMeetingIds } },
					select: { userId: true, status: true },
				});

				for (const r of records) {
					const cur = statsByUserId.get(r.userId) ?? {
						total_meetings: 0,
						present_count: 0,
						absent_count: 0,
						excused_count: 0,
						attendance_percentage: 0,
					};
					cur.total_meetings += 1;
					const status = String(r.status).toLowerCase();
					if (status === "present") cur.present_count += 1;
					else if (status === "excused") cur.excused_count += 1;
					else cur.absent_count += 1;
					statsByUserId.set(r.userId, cur);
				}

				for (const [, stat] of statsByUserId.entries()) {
					stat.attendance_percentage =
						stat.total_meetings > 0
							? Number(
									((stat.present_count / stat.total_meetings) * 100).toFixed(2),
								)
							: 0;
				}
			}
		}

		// 3. Złącz
		const members = teamMembers
			.filter((tm: any) => tm.user)
			.map((tm: any) => {
				const u = tm.user;
				const att = statsByUserId.get(u.id) || null;

				return {
					id: u.id,
					first_name: u.first_name,
					last_name: u.last_name,
					email: u.email,
					phone: u.phone || null,
					province: u.province || null,
					functional_role: u.functional_role || null,
					status: u.status || null,
					role_in_team: tm.role || null,
					is_leader: tm.is_leader || false,
					attendance: att,
				};
			})
			.sort((a: any, b: any) => {
				if (a.is_leader && !b.is_leader) return -1;
				if (!a.is_leader && b.is_leader) return 1;
				return (a.last_name || "").localeCompare(b.last_name || "", "pl");
			});

		res.json({
			team: { id: team.id, name: team.name },
			members,
			has_attendance: hasAttendance,
			available_years: availableYears,
			filter: appliedFilter,
		});
	} catch (error) {
		logger.error("[MY-TEAM-ATTENDANCE] Błąd:", error);
		res.status(500).json({ error: "Nie udało się pobrać frekwencji zespołu" });
	}
});
async function checkExpiringPlenipotentiaries() {
	const now = new Date();
	const threshold = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

	const expiring = await prisma.plenipotentiaryAppointment.findMany({
		where: {
			status: "active",
			renewal_vacancy_id: null,
			ends_at: { lte: threshold },
		},
		include: {
			user: { select: { first_name: true, last_name: true } },
		},
	});

	if (!expiring.length) return { created: 0 };

	const adminsAndBoard = await prisma.user.findMany({
		where: {
			is_active: true,
			roles: { name: { in: ["admin", "board", "Prezes", "Wiceprezes"] } },
		},
		select: { id: true },
	});

	let created = 0;
	for (const appItem of expiring) {
		const holderName =
			`${appItem.user.first_name} ${appItem.user.last_name}`.trim();

		const vacancy = await prisma.vacancy.create({
			data: {
				title: `Wkrótce: ${appItem.role_title}`,
				icon: "Clock",
				description: `Kadencja pełnomocnika (${holderName}) kończy się ${appItem.ends_at.toISOString().slice(0, 10)}. Uzupełnij wymagane informacje przed publikacją.`,
				team: "Pełnomocnicy",
				team_id: "plenipotentiaries",
				pillar: "Struktury",
				status: "upcoming",
				recruitment_type: "internal",
				recruitment_deadline: appItem.ends_at,
				is_active: true,
			},
		});

		await prisma.plenipotentiaryAppointment.update({
			where: { id: appItem.id },
			data: {
				status: "expiring_soon",
				renewal_vacancy_id: vacancy.id,
				renewal_notified_at: now,
			},
		});

		if (adminsAndBoard.length) {
			await prisma.notification.createMany({
				data: adminsAndBoard.map((u) => ({
					user_id: u.id,
					title: `Kończy się kadencja: ${appItem.role_title}`,
					message: `Utworzono wakat „Wkrótce” dla ${holderName}. Uzupełnij wymagane pola.`,
					type: "vacancy_renewal",
					link: "/vacancies",
				})),
			});
		}
		created += 1;
	}

	return { created };
}

cron.schedule("30 7 * * *", async () => {
	try {
		await checkExpiringPlenipotentiaries();
	} catch (error) {
		logger.error("[CRON] Błąd checkExpiringPlenipotentiaries:", error);
	}
});
cron.schedule(
	"45 8 * * *",
	async () => {
		try {
			const now = new Date();
			const projects = await prisma.project.findMany({
				where: {
					is_active: 1,
					status: { not: "completed" },
				},
				include: {
					users: { select: { email: true, first_name: true, last_name: true } },
				},
			});

			const recipients = await prisma.user.findMany({
				where: {
					is_active: true,
					email: { not: null },
					OR: [
						{
							roles: {
								name: { in: ["admin", "board", "zarząd", "coordinator"] },
							},
						},
					],
				},
				select: { email: true },
			});

			const boardAndCoordEmails = new Set<string>(
				recipients.map((u) => u.email!).filter(Boolean),
			);

			for (const p of projects) {
				const deadlines =
					(p.phase_deadlines as Record<string, string> | null) || {};
				const overduePhases = Object.entries(deadlines).filter(
					([, dateStr]) => {
						if (!dateStr) return false;
						const d = new Date(`${dateStr}T23:59:59`);
						return !Number.isNaN(d.getTime()) && d < now;
					},
				);

				if (overduePhases.length === 0) continue;

				const to = new Set<string>(boardAndCoordEmails);
				if (p.users?.email) {
					to.add(p.users.email);
				}
				if (to.size === 0) continue;

				const listHtml = overduePhases
					.map(
						([phase, date]) =>
							`<li><strong>${phase}</strong>: termin do ${date}</li>`,
					)
					.join("");

				for (const email of to) {
					await enqueueMail({
						to: email,
						subject: `Opóźnienie fazy w projekcie: ${p.name}`,
						html: `<p>Wykryto opóźnienie w projekcie <strong>${p.name}</strong>:</p><ul>${listHtml}</ul>`,
					});
				}
			}
		} catch (error) {
			logger.error("[CRON] Błąd sprawdzania opóźnień faz projektu:", error);
		}
	},
	{ timezone: "Europe/Warsaw" },
);

app.get(
	"/api/dashboard/monthly-attendance-alerts",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userId = Number(req.user?.id);
			if (!userId || Number.isNaN(userId) || userId === 63) {
				return res.json({
					hasAlert: false,
					threshold: 2,
					window: 3,
					absencesCount: 0,
					meetingsChecked: 0,
					missedDates: [],
				});
			}

			const rows: any[] = await prisma.$queryRawUnsafe(
				`
				WITH recent_monthly_meetings AS (
					SELECT id, meeting_date
					FROM attendance_meetings
					WHERE LOWER(title) LIKE '%miesi%'
					  AND attendance_checked = 1
					ORDER BY meeting_date DESC, id DESC
					LIMIT 3
				),
				meeting_count AS (
					SELECT COUNT(*) AS total_meetings FROM recent_monthly_meetings
				),
				user_absences AS (
					SELECT
						u.id AS user_id,
						SUM(
							CASE
								WHEN ar.id IS NULL THEN 1
								WHEN LOWER(COALESCE(ar.status, '')) IN ('absent', 'nieobecny', 'no', '0') THEN 1
								ELSE 0
							END
						) AS absences_count,
						GROUP_CONCAT(
							CASE
								WHEN ar.id IS NULL
								  OR LOWER(COALESCE(ar.status, '')) IN ('absent', 'nieobecny', 'no', '0')
								THEN DATE_FORMAT(m.meeting_date, '%Y-%m-%d')
							END
							ORDER BY m.meeting_date DESC
							SEPARATOR ','
						) AS missed_dates
					FROM users u
					CROSS JOIN recent_monthly_meetings m
					LEFT JOIN attendance_records ar
						ON ar.meeting_id = m.id
					   AND ar.user_id = u.id
					WHERE u.id = ?
					  AND COALESCE(u.is_active, 1) = 1
					GROUP BY u.id
				)
				SELECT
					CAST(ua.absences_count AS SIGNED) AS absences_count,
					CAST(mc.total_meetings AS SIGNED) AS meetings_checked,
					ua.missed_dates
				FROM user_absences ua
				CROSS JOIN meeting_count mc
				`,
				userId,
			);

			const row = rows?.[0];
			const absencesCount = Number(row?.absences_count || 0);
			const meetingsChecked = Number(row?.meetings_checked || 0);
			const missedDates = row?.missed_dates
				? String(row.missed_dates).split(",").filter(Boolean)
				: [];

			return res.json({
				hasAlert: absencesCount >= 2,
				threshold: 2,
				window: 3,
				absencesCount,
				meetingsChecked,
				missedDates,
			});
		} catch (error) {
			logger.error("[DASHBOARD] Błąd alertów frekwencji miesięcznej:", error);
			return res
				.status(500)
				.json({ error: "Nie udało się pobrać alertów frekwencji" });
		}
	},
);
app.post(
	"/api/projects/check-phase-delays",
	authMiddleware,
	async (req: any, res) => {
		if (!isFollowupAdmin(req.user?.role)) {
			return res.status(403).json({ error: "Brak uprawnień" });
		}
		// Możesz tu wywołać tę samą funkcję pomocniczą co w cronie
		return res.json({ ok: true });
	},
);
app.get(
	"/api/admin/members-with-card",
	authMiddleware,
	async (req: any, res) => {
		const userRole = req.user?.role;
		if (userRole !== "admin" && userRole !== "board" && userRole !== "Zarząd") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		let connection;
		try {
			connection = await getSmConnection();

			const [rows] = await connection.execute(`
			SELECT COUNT(*) AS total
			FROM members
			WHERE Legitymacja IS NOT NULL AND Legitymacja > 0
		`);

			const total = Number((rows as any[])[0]?.total ?? 0);
			res.json({ total });
		} catch (error) {
			logger.error("Błąd pobierania stałych członków:", error);
			res.status(500).json({
				error: "Nie udało się pobrać danych",
				code: (error as any)?.code ?? null,
				details: (error as any)?.sqlMessage || (error as any)?.message || null,
			});
		} finally {
			if (connection) await connection.end();
		}
	},
);

app.get("/api/admin/stable-members", authMiddleware, async (req: any, res) => {
	const userRole = req.user?.role;
	if (userRole !== "admin" && userRole !== "board" && userRole !== "Zarząd") {
		return res.status(403).json({ error: "Brak uprawnień" });
	}

	let connection;
	try {
		connection = await getSmConnection();

		const [rows] = await connection.execute(`
			SELECT
				id,
				Legitymacja,
				full_name,
				email,
				pay_from,
				suspended_until,
				suspended_months
			FROM members
			WHERE Legitymacja IS NOT NULL AND Legitymacja > 0
			ORDER BY Legitymacja ASC
		`);

		const members = (rows as any[]).map((r) => ({
			id: r.id,
			legitymacja: Number(r.Legitymacja),
			full_name: r.full_name ?? "",
			email: r.email ?? "",
			pay_from: r.pay_from
				? new Date(r.pay_from).toISOString().split("T")[0]
				: null,
			suspended_until: r.suspended_until
				? new Date(r.suspended_until).toISOString().split("T")[0]
				: null,
			suspended_months: r.suspended_months ?? null,
		}));

		res.json({ members, total: members.length });
	} catch (error) {
		logger.error("Błąd pobierania stałych członków:", error);
		res.status(500).json({
			error: "Nie udało się pobrać danych",
			code: (error as any)?.code ?? null,
			details: (error as any)?.sqlMessage || (error as any)?.message || null,
		});
	} finally {
		if (connection) await connection.end();
	}
});
app.use("/api", revenueRoutes);

/* ═══ MY TEAM ═══ */
async function getLeaderPillars(userId: number): Promise<string[]> {
	const rows = await prisma.teamMember.findMany({
		where: {
			user_id: userId,
			is_leader: true,
			team: { name: { contains: "Filar" } },
		},
		include: { team: true },
	});

	const pillars: string[] = [];
	for (const tm of rows) {
		const name = tm.team?.name?.replace("Filar ", "");
		if (name) pillars.push(name);
	}
	return pillars;
}

app.get("/api/my-team", authMiddleware, async (req: any, res) => {
	try {
		const userId = req.user?.id ? parseInt(req.user.id) : null;
		const userRole = req.user?.role;
		const queryTeamId = req.query.teamId
			? parseInt(req.query.teamId as string)
			: null;
		if (!userId) return res.status(401).json({ error: "Brak autoryzacji" });

		const leaderPillars = await getLeaderPillars(userId);
		const isLeader = leaderPillars.length > 0;
		const isAdmin = userRole === "admin";
		const isBoard = userRole === "board";
		const isCoordinator = userRole === "coordinator" || isLeader;

		if (!isAdmin && !isBoard && !isCoordinator) {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		let availableTeams: { id: number; name: string }[] = [];
		let teamIdToUse: number | null = null;

		if (isAdmin || isBoard) {
			availableTeams = await prisma.team.findMany({
				where: { status: "active" },
				select: { id: true, name: true },
				orderBy: { name: "asc" },
			});

			// ⬅️ NOWE: preferuj filar jako domyślny zespół
			const preferredTeam =
				availableTeams.find((t) => t.name.startsWith("Filar ")) ??
				availableTeams[0];

			teamIdToUse = queryTeamId ?? preferredTeam?.id ?? null;
		} else {
			const leaderTeams = await prisma.teamMember.findMany({
				where: {
					user_id: userId,
					is_leader: true,
					team: { name: { contains: "Filar" } },
				},
				include: { team: { select: { id: true, name: true } } },
			});
			availableTeams = leaderTeams
				.map((tm: any) => tm.team)
				.filter(Boolean) as { id: number; name: string }[];
			teamIdToUse = queryTeamId ?? availableTeams[0]?.id ?? null;
		}

		if (!teamIdToUse) {
			return res.json({
				team: null,
				isCoordinator,
				isBoard,
				isAdmin,
				availableTeams: [],
				coordinators: [],
				members: [],
				projects: [],
				team_stats: {
					members_count: 0,
					projects_count: 0,
					tasks_total: 0,
					tasks_completed: 0,
					average_rating: null,
					average_difficulty: null,
					total_rated: 0,
				},
			});
		}

		const team = await prisma.team.findUnique({
			where: { id: teamIdToUse },
			select: { id: true, name: true },
		});
		if (!team) return res.status(404).json({ error: "Nie znaleziono zespołu" });

		const teamMembers = await prisma.teamMember.findMany({
			where: { team_id: teamIdToUse },
			include: {
				user: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
						email: true,
						functional_role: true,
						is_active: true,
					},
				},
			},
		});

		const memberIds = teamMembers
			.map((tm: any) => tm.user?.id)
			.filter(Boolean) as number[];

		const isFilar = team.name.startsWith("Filar ");
		const pillarNameForTasks = isFilar
			? team.name.replace("Filar ", "").trim()
			: null;

		// ═══ KROK 1: Taski przypisane bezpośrednio (assigned_to) ═══
		const tasksByAssignedTo =
			memberIds.length > 0
				? await prisma.task.findMany({
						where: { assigned_to: { in: memberIds } },
						select: {
							id: true,
							title: true,
							status: true,
							priority: true,
							rating: true,
							difficulty: true,
							rating_comment: true,
							rated_at: true,
							rated_by: true,
							rated_by_name: true,
							assigned_to: true,
							assigned_users: true,
							pillar: true,
							project_id: true,
							due_date: true,
							created_at: true,
							updated_at: true,
						},
					})
				: [];

		// ═══ KROK 2: Taski przez assigned_users (JSON string) ═══
		const allTasksWithAssignedUsers = await prisma.task.findMany({
			where: { assigned_users: { not: null } },
			select: {
				id: true,
				title: true,
				status: true,
				priority: true,
				rating: true,
				difficulty: true,
				rating_comment: true,
				rated_at: true,
				rated_by: true,
				rated_by_name: true,
				assigned_to: true,
				assigned_users: true,
				pillar: true,
				project_id: true,
				due_date: true,
				created_at: true,
				updated_at: true,
			},
		});

		const tasksByAssignedUsers = allTasksWithAssignedUsers.filter((t) => {
			if (!t.assigned_users) return false;
			try {
				const ids = JSON.parse(t.assigned_users);
				return (
					Array.isArray(ids) &&
					ids.some((id: any) => memberIds.includes(parseInt(id)))
				);
			} catch {
				return false;
			}
		});

		// ═══ KROK 3: Połącz i odduplikuj ═══
		const tasksMap = new Map<number, any>();
		[...tasksByAssignedTo, ...tasksByAssignedUsers].forEach((t) =>
			tasksMap.set(t.id, t),
		);
		let tasks = [...tasksMap.values()];

		// ═══ KROK 4: Filtr po filarze (jeśli to filar) ═══
		if (isFilar && pillarNameForTasks) {
			const projectIdsToCheck = [
				...new Set(
					tasks
						.filter((t) => !t.pillar && t.project_id)
						.map((t) => t.project_id as number),
				),
			];

			const projectsForFilter =
				projectIdsToCheck.length > 0
					? await prisma.project.findMany({
							where: { id: { in: projectIdsToCheck } },
							select: { id: true, pillar: true },
						})
					: [];

			const projectPillarMap = new Map(
				projectsForFilter.map((p) => [p.id, p.pillar]),
			);

			tasks = tasks.filter((t) => {
				if (t.pillar?.includes(pillarNameForTasks)) return true;
				if (
					t.project_id &&
					projectPillarMap.get(t.project_id)?.includes(pillarNameForTasks)
				) {
					return true;
				}
				return false;
			});
		}

		// ═══ KROK 5: Dociągnij projekty i dołącz do tasków ═══
		const finalProjectIds = [
			...new Set(
				tasks
					.map((t) => t.project_id)
					.filter((id): id is number => id !== null && id !== undefined),
			),
		];
		const finalProjects =
			finalProjectIds.length > 0
				? await prisma.project.findMany({
						where: { id: { in: finalProjectIds } },
						select: { id: true, name: true, pillar: true },
					})
				: [];
		const finalProjectMap = new Map(finalProjects.map((p) => [p.id, p]));

		tasks = tasks.map((t) => ({
			...t,
			project: t.project_id
				? (finalProjectMap.get(t.project_id) ?? null)
				: null,
		}));

		const userTasksMap: Record<number, any[]> = {};
		memberIds.forEach((id) => (userTasksMap[id] = []));
		tasks.forEach((task: any) => {
			const ids: number[] = [];
			if (task.assigned_to) ids.push(task.assigned_to);
			if (task.assigned_users) {
				try {
					const parsed = JSON.parse(task.assigned_users);
					if (Array.isArray(parsed))
						parsed.forEach((uid: any) => {
							const n = parseInt(uid);
							if (!isNaN(n) && !ids.includes(n)) ids.push(n);
						});
				} catch {}
			}
			ids.forEach((uid) => {
				if (userTasksMap[uid]) userTasksMap[uid].push(task);
			});
		});

		const members = teamMembers
			.filter((tm: any) => tm.user)
			.map((tm: any) => {
				const u = tm.user;
				const userTasks = userTasksMap[u.id] || [];
				const total = userTasks.length;
				const completed = userTasks.filter(
					(t: any) => t.status === "done",
				).length;
				const in_progress = userTasks.filter(
					(t: any) => t.status === "in_progress",
				).length;
				const todo = userTasks.filter((t: any) => t.status === "todo").length;
				const ratedTasks = userTasks.filter(
					(t: any) => t.rating !== null && t.rating !== undefined,
				);
				const diffTasks = userTasks.filter(
					(t: any) => t.difficulty !== null && t.difficulty !== undefined,
				);
				const avgRating =
					ratedTasks.length > 0
						? ratedTasks.reduce((s: number, t: any) => s + t.rating, 0) /
							ratedTasks.length
						: null;
				const avgDifficulty =
					diffTasks.length > 0
						? diffTasks.reduce((s: number, t: any) => s + t.difficulty, 0) /
							diffTasks.length
						: null;
				return {
					id: u.id,
					first_name: u.first_name,
					last_name: u.last_name,
					email: u.email,
					functional_role: u.functional_role,
					role_in_team: tm.role,
					is_leader: tm.is_leader || false,
					tasks: {
						total,
						completed,
						in_progress,
						todo,
						completion_rate:
							total > 0 ? Math.round((completed / total) * 100) : 0,
						average_rating: avgRating,
						average_difficulty: avgDifficulty,
						total_rated: ratedTasks.length,
					},
				};
			})
			.sort((a: any, b: any) => {
				if (a.is_leader && !b.is_leader) return -1;
				if (!a.is_leader && b.is_leader) return 1;
				return (a.last_name || "").localeCompare(b.last_name || "");
			});

		const coordinators = members
			.filter((m: any) => m.is_leader)
			.map((m: any) => ({
				id: m.id,
				first_name: m.first_name,
				last_name: m.last_name,
				email: m.email,
			}));

		const projectIds = Array.from(
			new Set(
				tasks
					.map((t: any) => t.project_id)
					.filter((id: any) => id !== null && id !== undefined),
			),
		) as number[];
		let projects: any[] = [];
		if (projectIds.length > 0) {
			const projectRows = await prisma.project.findMany({
				where: { id: { in: projectIds } },
				select: { id: true, name: true, pillar: true, status: true },
			});
			projects = projectRows.map((p: any) => {
				const projectTasks = tasks.filter((t: any) => t.project_id === p.id);
				const completed = projectTasks.filter(
					(t: any) => t.status === "done",
				).length;
				return {
					id: p.id,
					name: p.name,
					pillar: p.pillar,
					status: p.status,
					tasks_count: projectTasks.length,
					completed_tasks: completed,
				};
			});
		}

		const allRated = tasks.filter(
			(t: any) => t.rating !== null && t.rating !== undefined,
		);
		const allDiff = tasks.filter(
			(t: any) => t.difficulty !== null && t.difficulty !== undefined,
		);
		const team_stats = {
			members_count: members.length,
			projects_count: projects.length,
			tasks_total: tasks.length,
			tasks_completed: tasks.filter((t: any) => t.status === "done").length,
			average_rating:
				allRated.length > 0
					? allRated.reduce((s: number, t: any) => s + t.rating, 0) /
						allRated.length
					: null,
			average_difficulty:
				allDiff.length > 0
					? allDiff.reduce((s: number, t: any) => s + t.difficulty, 0) /
						allDiff.length
					: null,
			total_rated: allRated.length,
		};

		res.json({
			team: { id: team.id, name: team.name },
			isCoordinator,
			isBoard,
			isAdmin,
			availableTeams,
			coordinators,
			members,
			projects,
			team_stats,
		});
	} catch (error) {
		logger.error("[MY-TEAM] Błąd:", error);
		res.status(500).json({ error: "Nie udało się pobrać danych zespołu" });
	}
});
// ═══════════════════════════════════════════════════════════
// GRA — endpointy (/api/game/*)
// ═══════════════════════════════════════════════════════════
const GAME_MODES = new Set(["classic", "arcade", "time_attack"]);
const GAME_SKINS = new Set(["default", "neon", "retro", "gold"]);

function parseUnlockedSkins(raw: unknown): string[] {
	if (Array.isArray(raw)) return raw.map(String);
	if (typeof raw === "string" && raw.trim()) {
		try {
			const parsed = JSON.parse(raw);
			if (Array.isArray(parsed)) return parsed.map(String);
		} catch {
			// fallback poniżej
		}
	}
	return ["default"];
}

app.get("/api/game/leaderboard", authMiddleware, async (req: any, res) => {
	try {
		const mode = GAME_MODES.has(String(req.query.mode))
			? String(req.query.mode)
			: "classic";
		const limit = Math.min(
			Math.max(Number(req.query.limit ?? 20) || 20, 1),
			100,
		);

		const rows = await (prisma as any).gameScore.findMany({
			where: { mode },
			orderBy: [{ score: "desc" }, { created_at: "asc" }],
			take: limit,
			include: {
				user: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
						team: true,
					},
				},
			},
		});

		const userId = Number(req.user?.id);
		const myBest =
			userId > 0
				? await (prisma as any).gameScore.findFirst({
						where: { user_id: userId, mode },
						orderBy: [{ score: "desc" }, { created_at: "asc" }],
						select: { score: true },
					})
				: null;

		let myRank: number | null = null;
		if (myBest) {
			const higherCount = await (prisma as any).gameScore.count({
				where: { mode, score: { gt: myBest.score } },
			});
			myRank = higherCount + 1;
		}

		return res.json({
			mode,
			items: rows,
			myBestScore: myBest?.score ?? null,
			myRank,
		});
	} catch (error) {
		logger.error("[GAME] Błąd leaderboard:", error);
		return res.status(500).json({ error: "Błąd pobierania rankingu" });
	}
});

app.get("/api/game/scores/me", authMiddleware, async (req: any, res) => {
	try {
		const userId = Number(req.user?.id);
		if (!userId || Number.isNaN(userId)) {
			return res.status(401).json({ error: "Brak autoryzacji" });
		}
		const limit = Math.min(
			Math.max(Number(req.query.limit ?? 20) || 20, 1),
			100,
		);

		const items = await (prisma as any).gameScore.findMany({
			where: { user_id: userId },
			orderBy: { created_at: "desc" },
			take: limit,
		});

		return res.json({ items });
	} catch (error) {
		logger.error("[GAME] Błąd scores/me:", error);
		return res.status(500).json({ error: "Błąd pobierania historii wyników" });
	}
});

app.get("/api/game/profile", authMiddleware, async (req: any, res) => {
	try {
		const userId = Number(req.user?.id);
		if (!userId || Number.isNaN(userId)) {
			return res.status(401).json({ error: "Brak autoryzacji" });
		}

		let profile = await (prisma as any).gameProfile.findUnique({
			where: { user_id: userId },
		});

		if (!profile) {
			profile = await (prisma as any).gameProfile.create({
				data: {
					user_id: userId,
					active_skin: "default",
					unlocked_skins: ["default"],
					best_score: 0,
					games_played: 0,
				},
			});
		}

		return res.json({
			profile: {
				...profile,
				unlocked_skins: parseUnlockedSkins(profile.unlocked_skins),
			},
		});
	} catch (error) {
		logger.error("[GAME] Błąd profile:", error);
		return res.status(500).json({ error: "Błąd pobierania profilu gry" });
	}
});

app.patch("/api/game/profile/skin", authMiddleware, async (req: any, res) => {
	try {
		const userId = Number(req.user?.id);
		if (!userId || Number.isNaN(userId)) {
			return res.status(401).json({ error: "Brak autoryzacji" });
		}

		const skin = String(req.body?.skin || "").trim();
		if (!GAME_SKINS.has(skin)) {
			return res.status(400).json({ error: "Nieprawidłowy skin" });
		}

		const profile = await (prisma as any).gameProfile.findUnique({
			where: { user_id: userId },
		});
		const unlocked = new Set(parseUnlockedSkins(profile?.unlocked_skins));
		unlocked.add("default");

		if (!unlocked.has(skin)) {
			return res.status(403).json({ error: "Skin nie jest odblokowany" });
		}

		const updated = await (prisma as any).gameProfile.upsert({
			where: { user_id: userId },
			create: {
				user_id: userId,
				active_skin: skin,
				unlocked_skins: Array.from(unlocked),
				best_score: 0,
				games_played: 0,
			},
			update: { active_skin: skin },
		});

		return res.json({
			profile: {
				...updated,
				unlocked_skins: parseUnlockedSkins(updated.unlocked_skins),
			},
		});
	} catch (error) {
		logger.error("[GAME] Błąd zmiany skina:", error);
		return res.status(500).json({ error: "Błąd zmiany skina" });
	}
});

app.get("/api/game/achievements", authMiddleware, async (req: any, res) => {
	try {
		const userId = Number(req.user?.id);
		if (!userId || Number.isNaN(userId)) {
			return res.status(401).json({ error: "Brak autoryzacji" });
		}

		const items = await (prisma as any).gameAchievement.findMany({
			where: { user_id: userId },
			orderBy: { unlocked_at: "desc" },
		});

		return res.json({ items });
	} catch (error) {
		logger.error("[GAME] Błąd achievements:", error);
		return res.status(500).json({ error: "Błąd pobierania osiągnięć" });
	}
});

app.post("/api/game/scores", authMiddleware, async (req: any, res) => {
	try {
		const userId = Number(req.user?.id);
		if (!userId || Number.isNaN(userId)) {
			return res.status(401).json({ error: "Brak autoryzacji" });
		}

		const mode = GAME_MODES.has(String(req.body?.mode))
			? String(req.body.mode)
			: "classic";
		const score = Number(req.body?.score);
		const level = Math.max(
			1,
			Math.min(9999, Math.floor(Number(req.body?.level ?? 1) || 1)),
		);
		const durationMs = Math.max(
			0,
			Math.min(86_400_000, Math.floor(Number(req.body?.durationMs ?? 0) || 0)),
		);

		if (!Number.isFinite(score) || score < 0 || score > 100_000_000) {
			return res.status(400).json({ error: "Nieprawidłowy wynik" });
		}

		const intScore = Math.floor(score);

		const result = await prisma.$transaction(async (tx: any) => {
			const prevBest = await tx.gameScore.findFirst({
				where: { user_id: userId, mode },
				orderBy: { score: "desc" },
				select: { score: true },
			});

			const created = await tx.gameScore.create({
				data: {
					user_id: userId,
					mode,
					score: intScore,
					level,
					duration_ms: durationMs,
				},
			});

			const existingProfile = await tx.gameProfile.findUnique({
				where: { user_id: userId },
			});

			const unlocked = new Set(
				parseUnlockedSkins(existingProfile?.unlocked_skins),
			);
			unlocked.add("default");

			const unlockedAchievements: string[] = [];
			const grantAchievement = async (code: string) => {
				const exists = await tx.gameAchievement.findFirst({
					where: { user_id: userId, code },
					select: { id: true },
				});
				if (!exists) {
					await tx.gameAchievement.create({
						data: { user_id: userId, code },
					});
					unlockedAchievements.push(code);
				}
			};

			await grantAchievement("first_game");
			if (intScore >= 1000) {
				await grantAchievement("score_1000");
				unlocked.add("neon");
			}
			if (intScore >= 5000) {
				await grantAchievement("score_5000");
				unlocked.add("gold");
			}

			const nextBest = Math.max(existingProfile?.best_score ?? 0, intScore);
			const nextGamesPlayed = (existingProfile?.games_played ?? 0) + 1;

			const profile = await tx.gameProfile.upsert({
				where: { user_id: userId },
				create: {
					user_id: userId,
					active_skin: existingProfile?.active_skin || "default",
					unlocked_skins: Array.from(unlocked),
					best_score: nextBest,
					games_played: nextGamesPlayed,
				},
				update: {
					unlocked_skins: Array.from(unlocked),
					best_score: nextBest,
					games_played: nextGamesPlayed,
				},
			});

			return {
				score: created,
				isNewBest: prevBest ? intScore > prevBest.score : true,
				unlockedAchievements,
				profile: {
					...profile,
					unlocked_skins: parseUnlockedSkins(profile.unlocked_skins),
				},
			};
		});

		return res.status(201).json(result);
	} catch (error) {
		logger.error("[GAME] Błąd zapisu wyniku:", error);
		return res.status(500).json({ error: "Błąd zapisu wyniku" });
	}
});

function normalizePillarKey(raw: string | null | undefined): string {
	if (!raw) return "";
	const cleaned = raw
		.toLowerCase()
		.replace(/^filar\s+/i, "")
		.replace(/\s+/g, " ")
		.trim();

	// Najpierw twarde kanoniczne aliasy (żeby PILLAR_LABEL_MAP nie rozjeżdżał kluczy)
	if (
		cleaned === "simulation" ||
		cleaned === "symulacyjny" ||
		cleaned.startsWith("simulat") ||
		cleaned.startsWith("symul")
	) {
		return "simulation";
	}
	if (
		cleaned === "projects" ||
		cleaned === "projektowy" ||
		cleaned.startsWith("projekt")
	) {
		return "projects";
	}

	// Potem dopasowanie po PILLAR_LABEL_MAP (klucz lub etykieta)
	if (typeof PILLAR_LABEL_MAP === "object" && PILLAR_LABEL_MAP) {
		for (const [key, label] of Object.entries(PILLAR_LABEL_MAP)) {
			const k = String(key)
				.toLowerCase()
				.replace(/^filar\s+/i, "")
				.trim();
			const l = String(label)
				.toLowerCase()
				.replace(/^filar\s+/i, "")
				.trim();
			if (cleaned === k || cleaned === l) {
				if (
					k.startsWith("simulat") ||
					k.startsWith("symul") ||
					l.startsWith("simulat") ||
					l.startsWith("symul")
				) {
					return "simulation";
				}
				return k;
			}
		}
	}

	return cleaned;
}

app.get(
	"/api/my-team/member/:userId/tasks",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userRole = req.user?.role;
			const targetUserId = parseInt(req.params.userId, 10);
			if (Number.isNaN(targetUserId)) {
				return res.status(400).json({ error: "Nieprawidłowe ID użytkownika" });
			}

			if (
				userRole !== "admin" &&
				userRole !== "board" &&
				userRole !== "coordinator"
			) {
				const userId = req.user?.id ? parseInt(req.user.id, 10) : null;
				const leaderPillars = userId ? await getLeaderPillars(userId) : [];
				if (leaderPillars.length === 0) {
					return res.status(403).json({ error: "Brak uprawnień" });
				}
			}

			const teamIdParam = req.query.teamId
				? parseInt(String(req.query.teamId), 10)
				: null;
			const showAll = req.query.all === "1" || req.query.all === "true";

			const teamRow =
				teamIdParam && !Number.isNaN(teamIdParam)
					? await prisma.team.findUnique({
							where: { id: teamIdParam },
							select: { id: true, name: true },
						})
					: null;

			const targetPillarKey = teamRow?.name
				? normalizePillarKey(teamRow.name)
				: "";
			const targetTeamLower = teamRow?.name?.toLowerCase().trim() || "";

			const [tasks, assigneeRows] = await Promise.all([
				prisma.task.findMany({
					where: {
						OR: [
							{ assigned_to: targetUserId },
							{ assignees: { some: { user_id: targetUserId } } },
							{ assigned_users: { contains: `${targetUserId}` } },
						],
					},
					include: {
						project: { select: { id: true, name: true, pillar: true } },
						ratedBy: {
							select: { id: true, first_name: true, last_name: true },
						},
					},
					orderBy: [{ updated_at: "desc" }, { id: "desc" }],
					take: 500,
				}),
				prisma.taskAssignee.findMany({
					where: { user_id: targetUserId },
					select: { task_id: true },
				}),
			]);

			const assigneeTaskIds = new Set(assigneeRows.map((r) => r.task_id));
			const idRegex = new RegExp(`(^|[^0-9])${targetUserId}([^0-9]|$)`);
			const seenIds = new Set<number>();

			const filteredTasks = tasks.filter((t: any) => {
				if (seenIds.has(t.id)) return false;

				const matchesUser =
					t.assigned_to === targetUserId ||
					assigneeTaskIds.has(t.id) ||
					(typeof t.assigned_users === "string" &&
						idRegex.test(t.assigned_users));
				if (!matchesUser) return false;
				if (!showAll && targetPillarKey) {
					const taskPillarKey = normalizePillarKey(t.pillar);
					const projectPillarKey = normalizePillarKey(t.project?.pillar);
					const groupKey = normalizePillarKey(t.assigned_group);

					const matchesPillar =
						taskPillarKey === targetPillarKey ||
						projectPillarKey === targetPillarKey ||
						(groupKey && groupKey === targetPillarKey);

					if (!matchesPillar) return false;
				}

				seenIds.add(t.id);
				return true;
			});

			const mappedTasks = filteredTasks.map((t: any) => {
				const createdAt = new Date(t.created_at);
				const updatedAt = new Date(t.updated_at);
				const daysToComplete = Math.max(
					0,
					Math.ceil(
						(updatedAt.getTime() - createdAt.getTime()) / (1000 * 60 * 60 * 24),
					),
				);
				const ratedByName = t.rated_by_name
					? t.rated_by_name
					: t.ratedBy
						? `${t.ratedBy.first_name || ""} ${t.ratedBy.last_name || ""}`.trim()
						: null;

				const rawPillar = t.pillar || t.project?.pillar || null;
				const normalizedKey = normalizePillarKey(rawPillar);
				const normalizedPillar = rawPillar
					? PILLAR_LABEL_MAP[rawPillar] ||
						PILLAR_LABEL_MAP[normalizedKey] ||
						(normalizedKey === "simulation" ? "Symulacyjny" : rawPillar)
					: null;

				return {
					id: t.id,
					title: t.title,
					status: t.status,
					project_name: t.project?.name || null,
					pillar: normalizedPillar,
					priority: t.priority || "medium",
					difficulty: t.difficulty ?? null,
					rating: t.rating ?? null,
					rating_comment: t.rating_comment ?? null,
					completed_at: t.status === "done" ? updatedAt.toISOString() : null,
					days_to_complete: daysToComplete,
					rated_by_name: ratedByName,
				};
			});

			const completed = mappedTasks.filter((t: any) => t.status === "done");
			const rated = mappedTasks.filter(
				(t: any) => t.rating !== null && t.rating !== undefined,
			);
			const diff = mappedTasks.filter(
				(t: any) => t.difficulty !== null && t.difficulty !== undefined,
			);

			res.json({
				tasks: mappedTasks,
				stats: {
					total: mappedTasks.length,
					completed: completed.length,
					average_rating:
						rated.length > 0
							? rated.reduce((s: number, t: any) => s + t.rating, 0) /
								rated.length
							: null,
					average_difficulty:
						diff.length > 0
							? diff.reduce((s: number, t: any) => s + t.difficulty, 0) /
								diff.length
							: null,
				},
			});
			logger.info("[MY-TEAM TASKS DEBUG]", {
				targetUserId,
				teamIdParam,
				teamName: teamRow?.name ?? null,
				targetPillarKey,
				fetchedCount: tasks.length,
				filteredCount: filteredTasks.length,
				ids: filteredTasks.map((t: any) => ({
					id: t.id,
					pillar: t.pillar,
					projectPillar: t.project?.pillar,
					assigned_to: t.assigned_to,
				})),
			});
		} catch (error) {
			logger.error("[MY-TEAM] Błąd historii:", error);
			res.status(500).json({ error: "Nie udało się pobrać historii zadań" });
		}
	},
);
/* ═══════════════════════════════════════════════════════════
   ZMIANA FILARU – wnioski
   ═══════════════════════════════════════════════════════════ */

/**
 * POST /api/pillar-requests
 * Zgłoszenie zmiany filaru (przez usera).
 */
app.post("/api/pillar-requests", authMiddleware, async (req: any, res) => {
	try {
		const userId = req.user?.id ? parseInt(req.user.id) : null;
		const { toPillarId, reason } = req.body;

		if (!userId) return res.status(401).json({ error: "Brak autoryzacji" });
		if (!toPillarId)
			return res.status(400).json({ error: "Wybierz filar docelowy" });

		const existing = await prisma.pillarChangeRequest.findFirst({
			where: { user_id: userId, status: "pending" },
		});
		if (existing) {
			return res.status(400).json({
				error: "Masz już wniosek o zmianę filaru w trakcie rozpatrywania.",
			});
		}

		const currentLeader = await prisma.teamMember.findFirst({
			where: {
				user_id: userId,
				team: { name: { contains: "Filar" } },
			},
			include: { team: { select: { id: true, name: true } } },
		});

		const toPillar = await prisma.team.findUnique({
			where: { id: parseInt(toPillarId) },
			select: { id: true, name: true },
		});
		if (!toPillar)
			return res.status(404).json({ error: "Filar docelowy nie istnieje" });

		const request = await prisma.pillarChangeRequest.create({
			data: {
				user_id: userId,
				from_pillar_id: currentLeader?.team?.id ?? null,
				to_pillar_id: parseInt(toPillarId),
				reason: reason?.trim() || null,
				status: "pending",
			},
		});

		try {
			const boardMembers = await prisma.user.findMany({
				where: { role_id: { in: [1, 2] }, is_active: true },
				select: { id: true },
			});

			const me = await prisma.user.findUnique({
				where: { id: userId },
				select: { first_name: true, last_name: true },
			});
			const userName =
				`${me?.first_name || ""} ${me?.last_name || ""}`.trim() || "Użytkownik";

			if (boardMembers.length > 0) {
				await prisma.notification.createMany({
					data: boardMembers.map((b: any) => ({
						user_id: b.id,
						title: "Wniosek o zmianę filaru",
						message: `${userName} chce zmienić filar na „${toPillar.name}".`,
						type: "info",
						read: false,
						link: `/requests`,
						target: "board",
						created_at: new Date(),
					})),
				});
			}
		} catch (e) {
			logger.error("[PILLAR-REQ] Błąd powiadomień:", e);
		}

		res.status(201).json({ success: true, id: request.id });
	} catch (error) {
		logger.error("[PILLAR-REQ] Błąd:", error);
		res.status(500).json({ error: "Nie udało się złożyć wniosku" });
	}
});

/**
 * GET /api/pillar-requests
 */
app.get("/api/pillar-requests", authMiddleware, async (req: any, res) => {
	try {
		const userId = req.user?.id ? parseInt(req.user.id) : null;
		const userRole = req.user?.role;
		if (!userId) return res.status(401).json({ error: "Brak autoryzacji" });

		const isAdminOrBoard = userRole === "admin" || userRole === "board";

		const where = isAdminOrBoard ? {} : { user_id: userId };

		const requests = await prisma.pillarChangeRequest.findMany({
			where,
			orderBy: { created_at: "desc" },
			include: {
				user: {
					select: { id: true, first_name: true, last_name: true, email: true },
				},
				fromPillar: { select: { id: true, name: true } },
				toPillar: { select: { id: true, name: true } },
				reviewer: { select: { id: true, first_name: true, last_name: true } },
			},
		});

		res.json(
			requests.map((r: any) => ({
				id: r.id,
				user: r.user,
				fromPillar: r.fromPillar,
				toPillar: r.toPillar,
				reason: r.reason,
				status: r.status,
				reviewer: r.reviewer,
				reviewed_at: r.reviewed_at,
				review_comment: r.review_comment,
				created_at: r.created_at,
			})),
		);
	} catch (error) {
		logger.error("[PILLAR-REQ] Błąd listy:", error);
		res.status(500).json({ error: "Nie udało się pobrać wniosków" });
	}
});

/**
 * PUT /api/pillar-requests/:id
 */
app.put("/api/pillar-requests/:id", authMiddleware, async (req: any, res) => {
	try {
		const userRole = req.user?.role;
		const reviewerId = req.user?.id ? parseInt(req.user.id) : null;
		const requestId = parseInt(req.params.id);
		const { status, comment } = req.body;

		if (userRole !== "admin" && userRole !== "board") {
			return res
				.status(403)
				.json({ error: "Tylko zarząd może rozpatrywać wnioski" });
		}
		if (!["approved", "rejected", "cancelled"].includes(status)) {
			return res.status(400).json({ error: "Nieprawidłowy status" });
		}

		const request = await prisma.pillarChangeRequest.findUnique({
			where: { id: requestId },
			include: {
				user: {
					select: { id: true, first_name: true, last_name: true, email: true },
				},
				toPillar: { select: { id: true, name: true } },
				fromPillar: { select: { id: true, name: true } },
			},
		});
		if (!request)
			return res.status(404).json({ error: "Wniosek nie istnieje" });
		if (request.status !== "pending") {
			return res.status(400).json({ error: "Wniosek został już rozpatrzony" });
		}

		await prisma.pillarChangeRequest.update({
			where: { id: requestId },
			data: {
				status,
				reviewed_by: reviewerId,
				reviewed_at: new Date(),
				review_comment: comment?.trim() || null,
			},
		});

		const reviewer =
			reviewerId === null
				? null
				: await prisma.user.findUnique({
						where: { id: reviewerId },
						select: { first_name: true, last_name: true },
					});
		const reviewerName =
			`${reviewer?.first_name || ""} ${reviewer?.last_name || ""}`.trim() ||
			"Zarząd";

		if (status === "approved") {
			if (request.from_pillar_id) {
				await prisma.teamMember.deleteMany({
					where: {
						user_id: request.user_id,
						team_id: request.from_pillar_id,
					},
				});
			}

			const existingMembership = await prisma.teamMember.findFirst({
				where: {
					user_id: request.user_id,
					team_id: request.to_pillar_id,
				},
			});
			if (!existingMembership) {
				await prisma.teamMember.create({
					data: {
						user_id: request.user_id,
						team_id: request.to_pillar_id,
						role: "Członek",
						is_leader: false,
					},
				});
			}

			const allPillars = await prisma.teamMember.findMany({
				where: {
					user_id: request.user_id,
					team: { name: { contains: "Filar" } },
				},
				include: { team: { select: { name: true } } },
			});
			const pillarNames = allPillars
				.map((tm: any) => tm.team?.name?.replace("Filar ", ""))
				.filter(Boolean)
				.join(", ");

			await prisma.user.update({
				where: { id: request.user_id },
				data: { pillars: pillarNames || null },
			});

			const userFullName =
				`${request.user.first_name || ""} ${request.user.last_name || ""}`.trim() ||
				request.user.email ||
				`Użytkownik #${request.user_id}`;
			const fromPillarName =
				request.fromPillar?.name || "Brak poprzedniego filaru";
			const toPillarName =
				request.toPillar?.name || `Filar #${request.to_pillar_id}`;

			try {
				await sendMail({
					to: "it@silamlodych.pl",
					subject: `[Zmiana filaru] ${userFullName}: ${fromPillarName} -> ${toPillarName}`,
					html: `
						<p>Wniosek o zmianę filaru został <strong>zatwierdzony</strong>.</p>
						<ul>
							<li><strong>Użytkownik:</strong> ${userFullName} (${request.user.email || "brak e-maila"})</li>
							<li><strong>Poprzedni filar:</strong> ${fromPillarName}</li>
							<li><strong>Nowy filar:</strong> ${toPillarName}</li>
							<li><strong>Aktualne filary użytkownika:</strong> ${pillarNames || "brak"}</li>
							<li><strong>Zatwierdził:</strong> ${reviewerName}</li>
							<li><strong>ID wniosku:</strong> ${requestId}</li>
						</ul>
						<p>Prośba o aktualizację dostępów i przypisań w systemach IT.</p>
					`,
				});
				logger.info(
					`[PILLAR-REQ] Wysłano maila do IT dla wniosku #${requestId} (${userFullName})`,
				);
			} catch (mailError) {
				logger.error(
					`[PILLAR-REQ] Błąd wysyłki maila do IT dla wniosku #${requestId}:`,
					mailError,
				);
			}
		}

		const statusText =
			status === "approved"
				? "zatwierdzony"
				: status === "rejected"
					? "odrzucony"
					: "anulowany";
		const type = status === "approved" ? "success" : "warning";

		await prisma.notification.create({
			data: {
				user_id: request.user_id,
				title: `Wniosek o zmianę filaru ${statusText}`,
				message: `Twój wniosek o zmianę filaru na „${request.toPillar?.name || "—"}" został ${statusText} przez ${reviewerName}.`,
				type,
				read: false,
				link: `/requests`,
				target: "user",
				created_at: new Date(),
			},
		});

		if (status === "approved") {
			const newPillarLeaders = await prisma.teamMember.findMany({
				where: {
					team_id: request.to_pillar_id,
					is_leader: true,
					user_id: { not: request.user_id },
				},
				select: { user_id: true },
			});

			if (newPillarLeaders.length > 0) {
				await prisma.notification.createMany({
					data: newPillarLeaders.map((l: any) => ({
						user_id: l.user_id,
						title: "Nowy członek w filarze",
						message: `${request.user.first_name} ${request.user.last_name} dołączył/a do filaru „${request.toPillar?.name}".`,
						type: "info",
						read: false,
						link: `/myTeam`,
						target: "user",
						created_at: new Date(),
					})),
				});
			}

			if (request.from_pillar_id) {
				const oldPillarLeaders = await prisma.teamMember.findMany({
					where: { team_id: request.from_pillar_id, is_leader: true },
					select: { user_id: true },
				});
				if (oldPillarLeaders.length > 0) {
					await prisma.notification.createMany({
						data: oldPillarLeaders.map((l: any) => ({
							user_id: l.user_id,
							title: "Zmiana filaru członka",
							message: `${request.user.first_name} ${request.user.last_name} opuścił/a filar.`,
							type: "warning",
							read: false,
							link: `/myTeam`,
							target: "user",
							created_at: new Date(),
						})),
					});
				}
			}
		}

		res.json({ success: true });
	} catch (error) {
		logger.error("[PILLAR-REQ] Błąd rozpatrzenia:", error);
		res.status(500).json({ error: "Nie udało się rozpatrzyć wniosku" });
	}
});
/* ═══════════════════════════════════════════════════════════
   ZARZĄD – kto za co odpowiada
   ═══════════════════════════════════════════════════════════ */

app.get("/api/board", authMiddleware, async (req: any, res) => {
	try {
		const board = await prisma.boardMember.findMany({
			where: { is_active: true },
			orderBy: { order: "asc" },
			include: {
				user: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
						email: true,
						phone: true,
						avatar: true,
						province: true,
						functional_role: true,
					},
				},
			},
		});

		res.json(
			board.map((b: any) => ({
				id: b.id,
				role_title: b.role_title,
				responsibilities: b.responsibilities,
				order: b.order,
				user: b.user,
			})),
		);
	} catch (error) {
		logger.error("[BOARD] Błąd:", error);
		res.status(500).json({ error: "Nie udało się pobrać zarządu" });
	}
});

app.post("/api/board", authMiddleware, async (req: any, res) => {
	try {
		const userRole = req.user?.role;
		if (userRole !== "admin" && userRole !== "board") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const { user_id, role_title, responsibilities, order } = req.body;

		if (!user_id || !role_title) {
			return res
				.status(400)
				.json({ error: "user_id i role_title są wymagane" });
		}

		const existing = await prisma.boardMember.findUnique({
			where: { user_id: parseInt(user_id) },
		});
		if (existing) {
			return res
				.status(400)
				.json({ error: "Ten użytkownik już jest w zarządzie" });
		}

		const created = await prisma.boardMember.create({
			data: {
				user_id: parseInt(user_id),
				role_title,
				responsibilities: responsibilities || null,
				order: order ?? 0,
				is_active: true,
			},
			include: {
				user: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
						email: true,
						phone: true,
						avatar: true,
						province: true,
						functional_role: true,
					},
				},
			},
		});

		res.status(201).json({
			id: created.id,
			role_title: created.role_title,
			responsibilities: created.responsibilities,
			order: created.order,
			user: created.user,
		});
	} catch (error) {
		logger.error("[BOARD] Błąd dodawania:", error);
		res.status(500).json({ error: "Nie udało się dodać członka zarządu" });
	}
});
app.get("/api/admin/tasks-stats", authMiddleware, async (req: any, res) => {
	try {
		if (
			req.user?.role !== "admin" &&
			req.user?.role !== "board" &&
			req.user?.role !== "zarząd"
		) {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const now = new Date();
		const year = parseInt(String(req.query.year || now.getFullYear()), 10);
		const month = parseInt(String(req.query.month || now.getMonth() + 1), 10);

		const startDate = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0));
		const endDate = new Date(Date.UTC(year, month, 1, 0, 0, 0));

		const tasks = await prisma.task.findMany({
			where: {
				OR: [
					{ created_at: { gte: startDate, lt: endDate } },
					{ due_date: { gte: startDate, lt: endDate } },
				],
			},
			include: {
				project: {
					select: {
						id: true,
						name: true,
						pillar: true,
					},
				},
				assignedTo: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
						email: true,
						pillars: true,
						team: true,
					},
				},
				assignees: {
					include: {
						user: {
							select: {
								id: true,
								first_name: true,
								last_name: true,
								email: true,
								pillars: true,
								team: true,
							},
						},
					},
				},
			},
		});

		const statsByTeam = new Map<
			string,
			{
				teamName: string;
				total: number;
				completedOnTime: number;
				completedLate: number;
				overdueOpen: number;
				inProgressOnTrack: number;
			}
		>();

		const statsByUser = new Map<
			string,
			{
				userId: number;
				fullName: string;
				email: string | null;
				teamName: string;
				total: number;
				completedOnTime: number;
				completedLate: number;
				overdueOpen: number;
				inProgressOnTrack: number;
			}
		>();

		const classifyTask = (
			statusValue: string | null | undefined,
			dueDate: Date,
			completedAt: Date | null,
		) => {
			const norm = String(statusValue || "").toLowerCase();
			const isCompleted =
				norm === "done" ||
				norm === "completed" ||
				norm === "finished" ||
				Boolean(completedAt);

			if (isCompleted) {
				if (completedAt && completedAt > dueDate) {
					return "late" as const;
				}
				return "on_time" as const;
			}
			if (dueDate < now) {
				return "overdue_open" as const;
			}
			return "in_progress" as const;
		};

		for (const task of tasks) {
			const teamName =
				task.pillar?.trim() ||
				task.project?.pillar?.trim() ||
				task.assigned_group?.trim() ||
				task.assignedTo?.pillars?.trim() ||
				task.assignedTo?.team?.trim() ||
				"Bez przypisanego zespołu / filaru";

			if (!statsByTeam.has(teamName)) {
				statsByTeam.set(teamName, {
					teamName,
					total: 0,
					completedOnTime: 0,
					completedLate: 0,
					overdueOpen: 0,
					inProgressOnTrack: 0,
				});
			}

			const teamRow = statsByTeam.get(teamName)!;
			teamRow.total += 1;

			const dueDate = new Date(task.due_date);
			const assigneeCompletedDates = (task.assignees || [])
				.map((a) => (a.completed_at ? new Date(a.completed_at) : null))
				.filter((d): d is Date => d !== null);

			const latestCompletedAt =
				assigneeCompletedDates.length > 0
					? new Date(
							Math.max(...assigneeCompletedDates.map((d) => d.getTime())),
						)
					: null;

			const bucket = classifyTask(task.status, dueDate, latestCompletedAt);
			if (bucket === "on_time") teamRow.completedOnTime += 1;
			else if (bucket === "late") teamRow.completedLate += 1;
			else if (bucket === "overdue_open") teamRow.overdueOpen += 1;
			else teamRow.inProgressOnTrack += 1;

			// Zbieramy przypisane osoby z TaskAssignee, a jeśli puste — z Task.assignedTo
			const peopleToCount: Array<{
				user: {
					id: number;
					first_name: string;
					last_name: string;
					email: string | null;
				};
				status?: string | null;
				completedAt?: Date | null;
			}> = [];

			if (task.assignees && task.assignees.length > 0) {
				for (const a of task.assignees) {
					if (a.user) {
						peopleToCount.push({
							user: a.user,
							status: a.status || task.status,
							completedAt: a.completed_at ? new Date(a.completed_at) : null,
						});
					}
				}
			} else if (task.assignedTo) {
				peopleToCount.push({
					user: task.assignedTo,
					status: task.status,
					completedAt: null,
				});
			}

			for (const person of peopleToCount) {
				const userKey = `${person.user.id}::${teamName}`;
				if (!statsByUser.has(userKey)) {
					const fullName =
						`${person.user.first_name || ""} ${person.user.last_name || ""}`.trim() ||
						person.user.email ||
						`Użytkownik #${person.user.id}`;
					statsByUser.set(userKey, {
						userId: person.user.id,
						fullName,
						email: person.user.email || null,
						teamName,
						total: 0,
						completedOnTime: 0,
						completedLate: 0,
						overdueOpen: 0,
						inProgressOnTrack: 0,
					});
				}

				const userRow = statsByUser.get(userKey)!;
				userRow.total += 1;

				const personBucket = classifyTask(
					person.status,
					dueDate,
					person.completedAt || null,
				);
				if (personBucket === "on_time") userRow.completedOnTime += 1;
				else if (personBucket === "late") userRow.completedLate += 1;
				else if (personBucket === "overdue_open") userRow.overdueOpen += 1;
				else userRow.inProgressOnTrack += 1;
			}
		}

		const teams = Array.from(statsByTeam.values())
			.map((item) => ({
				...item,
				onTimeRate:
					item.total > 0
						? Math.round((item.completedOnTime / item.total) * 100)
						: 0,
			}))
			.sort((a, b) => {
				if (b.onTimeRate !== a.onTimeRate) return b.onTimeRate - a.onTimeRate;
				if (b.completedOnTime !== a.completedOnTime)
					return b.completedOnTime - a.completedOnTime;
				return a.teamName.localeCompare(b.teamName, "pl");
			});

		const users = Array.from(statsByUser.values())
			.map((item) => ({
				...item,
				onTimeRate:
					item.total > 0
						? Math.round((item.completedOnTime / item.total) * 100)
						: 0,
			}))
			.sort((a, b) => {
				if (b.onTimeRate !== a.onTimeRate) return b.onTimeRate - a.onTimeRate;
				if (b.completedOnTime !== a.completedOnTime)
					return b.completedOnTime - a.completedOnTime;
				return a.fullName.localeCompare(b.fullName, "pl");
			});

		const summary = teams.reduce(
			(acc, item) => {
				acc.total += item.total;
				acc.completedOnTime += item.completedOnTime;
				acc.completedLate += item.completedLate;
				acc.overdueOpen += item.overdueOpen;
				acc.inProgressOnTrack += item.inProgressOnTrack;
				return acc;
			},
			{
				total: 0,
				completedOnTime: 0,
				completedLate: 0,
				overdueOpen: 0,
				inProgressOnTrack: 0,
			},
		);

		res.json({ year, month, summary, teams, users });
	} catch (error) {
		logger.error("[ADMIN-TASKS-STATS] Błąd pobierania statystyk zadań:", error);
		res.status(500).json({ error: "Nie udało się pobrać statystyk zadań" });
	}
});
app.put("/api/board/:id", authMiddleware, async (req: any, res) => {
	try {
		const userRole = req.user?.role;
		if (userRole !== "admin" && userRole !== "board") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const id = parseInt(req.params.id);
		const { role_title, responsibilities, order, is_active } = req.body;

		const updated = await prisma.boardMember.update({
			where: { id },
			data: {
				...(role_title !== undefined && { role_title }),
				...(responsibilities !== undefined && { responsibilities }),
				...(order !== undefined && { order }),
				...(is_active !== undefined && { is_active }),
			},
			include: {
				user: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
						email: true,
						phone: true,
						avatar: true,
						province: true,
						functional_role: true,
					},
				},
			},
		});

		res.json({
			id: updated.id,
			role_title: updated.role_title,
			responsibilities: updated.responsibilities,
			order: updated.order,
			user: updated.user,
		});
	} catch (error) {
		logger.error("[BOARD] Błąd edycji:", error);
		res.status(500).json({ error: "Nie udało się zapisać" });
	}
});

app.delete("/api/board/:id", authMiddleware, async (req: any, res) => {
	try {
		const userRole = req.user?.role;
		if (userRole !== "admin" && userRole !== "board") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const id = parseInt(req.params.id);
		await prisma.boardMember.delete({ where: { id } });
		res.json({ success: true });
	} catch (error) {
		logger.error("[BOARD] Błąd usuwania:", error);
		res.status(500).json({ error: "Nie udało się usunąć" });
	}
});
/**
 * POST /api/tasks/check-availability
 * Sprawdza, czy wybrani użytkownicy mają zatwierdzony urlop w dacie zadania.
 * Body: { userIds: number[], dueDate: string }
 * Response: { conflicts: [{ userId, userName, reason, details }] }
 */
app.post(
	"/api/tasks/check-availability",
	authMiddleware,
	async (req: any, res) => {
		try {
			const { userIds, dueDate } = req.body;

			if (!userIds || !Array.isArray(userIds) || userIds.length === 0) {
				return res.json({ conflicts: [] });
			}
			if (!dueDate) {
				return res.json({ conflicts: [] });
			}

			const targetDate = new Date(dueDate);
			if (isNaN(targetDate.getTime())) {
				return res.status(400).json({ error: "Nieprawidłowa data" });
			}

			// Zakres dnia zadania – od 00:00 do 23:59
			const dayStart = new Date(targetDate);
			dayStart.setHours(0, 0, 0, 0);
			const dayEnd = new Date(targetDate);
			dayEnd.setHours(23, 59, 59, 999);

			const ids = userIds
				.map((id: any) => parseInt(id))
				.filter((n) => !isNaN(n));

			const leaves = await prisma.leave.findMany({
				where: {
					user_id: { in: ids },
					status: "approved",
					start_date: { lte: dayEnd },
					end_date: { gte: dayStart },
				},
				include: {
					user: {
						select: { id: true, first_name: true, last_name: true },
					},
				},
			});

			const conflicts = leaves.map((leave: any) => ({
				userId: leave.user.id,
				userName:
					`${leave.user.first_name || ""} ${leave.user.last_name || ""}`.trim(),
				reason: "leave",
				details: `Urlop od ${new Date(leave.start_date).toLocaleDateString("pl-PL")} do ${new Date(leave.end_date).toLocaleDateString("pl-PL")}`,
			}));

			res.json({ conflicts });
		} catch (error) {
			logger.error("[CHECK-AVAILABILITY] Błąd:", error);
			res.status(500).json({ error: "Nie udało się sprawdzić dostępności" });
		}
	},
);
/* ═══════════════════════════════════════════════════════════
   GREEN SCREEN – kto ma zrobione zdjęcie
   ═══════════════════════════════════════════════════════════ */

app.get("/api/social/green-screen", authMiddleware, async (req: any, res) => {
	try {
		const photos = await prisma.greenScreenPhoto.findMany({
			where: {
				is_active: true,
				// taken_at: { not: null },
			},
			orderBy: { created_at: "desc" },
			include: {
				user: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
						email: true,
						province: true,
						team: true,
					},
				},
			},
		});

		res.json(
			photos.map((p: any) => ({
				id: p.id,
				userId: p.user.id,
				firstName: p.user.first_name,
				lastName: p.user.last_name,
				email: p.user.email,
				province: p.user.province,
				team: p.user.team,
				photo_url: p.photo_url,
				taken_at: p.taken_at,
				notes: p.notes,
				created_at: p.created_at,
			})),
		);
	} catch (error) {
		logger.error("[GREEN-SCREEN] Błąd listy:", error);
		res.status(500).json({ error: "Nie udało się pobrać listy" });
	}
});

app.post("/api/social/green-screen", authMiddleware, async (req: any, res) => {
	try {
		const userRole = req.user?.role;
		if (
			userRole !== "admin" &&
			userRole !== "board" &&
			userRole !== "coordinator"
		) {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const { userId, takenAt, notes, photoUrl } = req.body;
		console.log("[GREEN-SCREEN POST] body:", {
			userId,
			takenAt,
			notes,
			photoUrl,
		});
		if (!userId) return res.status(400).json({ error: "Wybierz osobę" });

		const existing = await prisma.greenScreenPhoto.findUnique({
			where: { user_id: parseInt(userId) },
		});
		if (existing) {
			return res.status(400).json({ error: "Ta osoba ma już wpis" });
		}

		const created = await prisma.greenScreenPhoto.create({
			data: {
				user_id: parseInt(userId),
				taken_at: takenAt ? new Date(takenAt) : null,
				notes: notes?.trim() || null,
				photo_url: photoUrl?.trim() || null,
				is_active: true,
			},
			include: {
				user: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
						email: true,
						province: true,
						team: true,
					},
				},
			},
		});

		res.status(201).json({
			id: created.id,
			userId: created.user.id,
			firstName: created.user.first_name,
			lastName: created.user.last_name,
			email: created.user.email,
			province: created.user.province,
			team: created.user.team,
			photo_url: created.photo_url,
			taken_at: created.taken_at,
			notes: created.notes,
			created_at: created.created_at,
		});
	} catch (error) {
		logger.error("[GREEN-SCREEN] Błąd dodawania:", error);
		res.status(500).json({ error: "Nie udało się dodać" });
	}
});

app.put(
	"/api/social/green-screen/:id",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userRole = req.user?.role;
			if (
				userRole !== "admin" &&
				userRole !== "board" &&
				userRole !== "coordinator"
			) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const id = parseInt(req.params.id);
			const { takenAt, notes, photoUrl, isActive } = req.body;

			const updated = await prisma.greenScreenPhoto.update({
				where: { id },
				data: {
					...(takenAt !== undefined && {
						taken_at: takenAt ? new Date(takenAt) : null,
					}),
					...(notes !== undefined && { notes: notes?.trim() || null }),
					...(photoUrl !== undefined && {
						photo_url: photoUrl?.trim() || null,
					}),
					...(isActive !== undefined && { is_active: isActive }),
				},
				include: {
					user: {
						select: {
							id: true,
							first_name: true,
							last_name: true,
							email: true,
							province: true,
							team: true,
						},
					},
				},
			});

			res.json({
				id: updated.id,
				userId: updated.user.id,
				firstName: updated.user.first_name,
				lastName: updated.user.last_name,
				email: updated.user.email,
				province: updated.user.province,
				team: updated.user.team,
				photo_url: updated.photo_url,
				taken_at: updated.taken_at,
				notes: updated.notes,
				created_at: updated.created_at,
			});
		} catch (error) {
			logger.error("[GREEN-SCREEN] Błąd edycji:", error);
			res.status(500).json({ error: "Nie udało się zapisać" });
		}
	},
);

app.delete(
	"/api/social/green-screen/:id",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userRole = req.user?.role;
			if (
				userRole !== "admin" &&
				userRole !== "board" &&
				userRole !== "coordinator"
			) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const id = parseInt(req.params.id);
			await prisma.greenScreenPhoto.delete({ where: { id } });
			res.json({ success: true });
		} catch (error) {
			logger.error("[GREEN-SCREEN] Błąd usuwania:", error);
			res.status(500).json({ error: "Nie udało się usunąć" });
		}
	},
);
/* ═══════════════════════════════════════════════════════════
   ODZNAKI / WYRÓŻNIENIA CZŁONKÓW
   ═══════════════════════════════════════════════════════════ */

/* ─── Lista odznak użytkownika (widoczna dla wszystkich) ─── */
app.get("/api/members/:id/badges", authMiddleware, async (req: any, res) => {
	try {
		const userId = parseInt(req.params.id);
		if (isNaN(userId)) {
			return res.status(400).json({ error: "Nieprawidłowe ID" });
		}

		const badges = await prisma.memberBadge.findMany({
			where: { user_id: userId },
			orderBy: [{ year: "desc" }, { month: "desc" }],
			include: {
				awardedBy: {
					select: { id: true, first_name: true, last_name: true },
				},
			},
		});

		// Grupowanie po miesiącu/roku do statystyk
		const grouped: Record<string, number> = {};
		badges.forEach((b: any) => {
			const key = `${b.year}-${String(b.month).padStart(2, "0")}`;
			grouped[key] = (grouped[key] || 0) + 1;
		});

		res.json({
			badges: badges.map((b: any) => ({
				id: b.id,
				title: b.title,
				description: b.description,
				month: b.month,
				year: b.year,
				awarded_at: b.awarded_at,
				awarded_by_name: b.awardedBy
					? `${b.awardedBy.first_name || ""} ${b.awardedBy.last_name || ""}`.trim()
					: null,
			})),
			total: badges.length,
			byMonth: grouped,
		});
	} catch (error) {
		logger.error("[BADGES] Błąd pobierania:", error);
		res.status(500).json({ error: "Nie udało się pobrać odznak" });
	}
});

/* ─── Dodanie odznaki (admin/board) ─── */
app.post("/api/members/:id/badges", authMiddleware, async (req: any, res) => {
	try {
		const userRole = req.user?.role;
		if (userRole !== "admin" && userRole !== "board") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const userId = parseInt(req.params.id);
		const { title, description, month, year } = req.body;

		if (!title?.trim()) {
			return res.status(400).json({ error: "Tytuł odznaki jest wymagany" });
		}
		if (!month || month < 1 || month > 12) {
			return res.status(400).json({ error: "Nieprawidłowy miesiąc" });
		}
		if (!year || year < 2000 || year > 2100) {
			return res.status(400).json({ error: "Nieprawidłowy rok" });
		}

		const user = await prisma.user.findUnique({ where: { id: userId } });
		if (!user) {
			return res.status(404).json({ error: "Użytkownik nie istnieje" });
		}

		const badge = await prisma.memberBadge.create({
			data: {
				user_id: userId,
				title: title.trim(),
				description: description?.trim() || null,
				month: parseInt(month),
				year: parseInt(year),
				awarded_by: req.user?.id || null,
			},
			include: {
				awardedBy: {
					select: { id: true, first_name: true, last_name: true },
				},
			},
		});

		res.status(201).json({
			id: badge.id,
			title: badge.title,
			description: badge.description,
			month: badge.month,
			year: badge.year,
			awarded_at: badge.awarded_at,
			awarded_by_name: badge.awardedBy
				? `${badge.awardedBy.first_name || ""} ${badge.awardedBy.last_name || ""}`.trim()
				: null,
		});
	} catch (error) {
		logger.error("[BADGES] Błąd dodawania:", error);
		res.status(500).json({ error: "Nie udało się dodać odznaki" });
	}
});

/* ─── Edycja odznaki (admin/board) ─── */
app.put("/api/badges/:id", authMiddleware, async (req: any, res) => {
	try {
		const userRole = req.user?.role;
		if (userRole !== "admin" && userRole !== "board") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const badgeId = parseInt(req.params.id);
		const { title, description, month, year } = req.body;

		const existing = await prisma.memberBadge.findUnique({
			where: { id: badgeId },
		});
		if (!existing) {
			return res.status(404).json({ error: "Nie znaleziono odznaki" });
		}

		const updated = await prisma.memberBadge.update({
			where: { id: badgeId },
			data: {
				title: title?.trim() || existing.title,
				description:
					description !== undefined
						? description?.trim() || null
						: existing.description,
				month: month !== undefined ? parseInt(month) : existing.month,
				year: year !== undefined ? parseInt(year) : existing.year,
			},
		});

		res.json({ success: true, badge: updated });
	} catch (error) {
		logger.error("[BADGES] Błąd edycji:", error);
		res.status(500).json({ error: "Nie udało się zapisać" });
	}
});

/* ─── Usunięcie odznaki (admin/board) ─── */
app.delete("/api/badges/:id", authMiddleware, async (req: any, res) => {
	try {
		const userRole = req.user?.role;
		if (userRole !== "admin" && userRole !== "board") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		const badgeId = parseInt(req.params.id);
		await prisma.memberBadge.delete({ where: { id: badgeId } });
		res.json({ success: true });
	} catch (error) {
		logger.error("[BADGES] Błąd usuwania:", error);
		res.status(500).json({ error: "Nie udało się usunąć" });
	}
});
app.get(
	"/api/members/:id/change-history",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userRole = req.user?.role;
			if (
				userRole !== "admin" &&
				userRole !== "board" &&
				userRole !== "Zarząd" &&
				userRole !== "coordinator"
			) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const userId = parseInt(req.params.id);
			if (isNaN(userId)) {
				return res.status(400).json({ error: "Nieprawidłowe ID" });
			}

			const history = await prisma.memberChangeHistory.findMany({
				where: { user_id: userId },
				orderBy: { changed_at: "desc" },
				include: {
					changedBy: {
						select: { id: true, first_name: true, last_name: true },
					},
				},
			});

			res.json({
				history: history.map((h: any) => ({
					id: h.id,
					field: h.field,
					old_value: h.old_value,
					new_value: h.new_value,
					changed_at: h.changed_at.toISOString(),
					changed_by_name: h.changedBy
						? `${h.changedBy.first_name || ""} ${h.changedBy.last_name || ""}`.trim()
						: "System",
				})),
				total: history.length,
			});
		} catch (error) {
			logger.error("[CHANGE-HISTORY] Błąd:", error);
			res.status(500).json({ error: "Nie udało się pobrać historii" });
		}
	},
);
/* ═══════════════════════════════════════════════════════════
   eKonfident — Sąd Koleżeński
   ═══════════════════════════════════════════════════════════ */
const COURT_ELEVATED_ROLES = new Set([
	"admin",
	"board",
	"zarząd",
	"prezes",
	"wiceprezes",
	"court",
	"ombudsman",
]);

async function getCourtAccess(req: any) {
	const userId = Number(req.user?.id);
	const role = String(req.user?.role || "").toLowerCase();
	const isElevated = COURT_ELEVATED_ROLES.has(role);

	const rosterEntry =
		userId && !Number.isNaN(userId)
			? await prisma.courtMemberRoster.findUnique({
					where: { user_id: userId },
				})
			: null;

	const isCourtMember = Boolean(rosterEntry?.is_active);
	return {
		userId,
		isElevated,
		isCourtMember,
		canManage: isElevated || isCourtMember,
	};
}

app.get("/api/court/members", authMiddleware, async (req: any, res) => {
	try {
		const rows = await prisma.courtMemberRoster.findMany({
			where: { is_active: true },
			include: {
				user: {
					select: { id: true, first_name: true, last_name: true, email: true },
				},
			},
		});
		res.json(
			rows.map((r) => ({
				id: r.id,
				userId: String(r.user_id),
				roleTitle: r.role_title,
				name: `${r.user.first_name} ${r.user.last_name}`.trim(),
			})),
		);
	} catch (err) {
		logger.error("[COURT] GET /api/court/members:", err);
		res.status(500).json({ error: "Błąd pobierania składu sądu" });
	}
});

app.put("/api/court/members", authMiddleware, async (req: any, res) => {
	try {
		const { isElevated } = await getCourtAccess(req);
		if (!isElevated) return res.status(403).json({ error: "Brak uprawnień" });

		const memberIds: number[] = Array.isArray(req.body?.memberIds)
			? req.body.memberIds
					.map(Number)
					.filter((n: number) => !Number.isNaN(n) && n > 0)
			: [];

		await prisma.$transaction([
			prisma.courtMemberRoster.updateMany({ data: { is_active: false } }),
			...memberIds.map((user_id) =>
				prisma.courtMemberRoster.upsert({
					where: { user_id },
					create: { user_id, is_active: true },
					update: { is_active: true },
				}),
			),
		]);

		res.json({ ok: true, memberIds: memberIds.map(String) });
	} catch (err) {
		logger.error("[COURT] PUT /api/court/members:", err);
		res.status(500).json({ error: "Błąd zapisu składu sądu" });
	}
});

app.get("/api/court/cases", authMiddleware, async (req: any, res) => {
	try {
		const { userId, canManage } = await getCourtAccess(req);
		const cases = await prisma.courtCase.findMany({
			orderBy: { created_at: "desc" },
			include: {
				reporter: { select: { id: true, first_name: true, last_name: true } },
				panel: {
					include: {
						user: { select: { id: true, first_name: true, last_name: true } },
					},
				},
				events: {
					orderBy: { created_at: "desc" },
					include: {
						actor: { select: { id: true, first_name: true, last_name: true } },
					},
				},
			},
		});

		const filtered = cases.filter((c) => {
			if (canManage) return true;
			const isReporter = c.reporter_id === userId;
			const isPanel = c.panel.some((p) => p.user_id === userId);
			return isReporter || isPanel;
		});

		res.json(
			filtered.map((c) => {
				const isReporter = c.reporter_id === userId;
				const hideReporter =
					c.is_anonymous_to_members && !isReporter && !canManage;

				return {
					id: String(c.id),
					caseNumber: c.case_number,
					title: c.title,
					category: c.category,
					description: c.description,
					involvedParties: c.involved_parties ?? undefined,
					evidenceSummary: c.evidence_summary ?? undefined,
					isAnonymousToMembers: c.is_anonymous_to_members,
					contactChannel: c.contact_channel,
					contactDetails:
						canManage || isReporter
							? (c.contact_details ?? undefined)
							: undefined,
					stage: c.stage,
					createdAt: c.created_at.toISOString(),
					updatedAt: c.updated_at.toISOString(),
					reporterId: String(c.reporter_id),
					reporterName: hideReporter
						? "Anonimowy"
						: `${c.reporter.first_name} ${c.reporter.last_name}`.trim(),
					hearingHeld: c.hearing_held,
					hearingDate: c.hearing_date?.toISOString(),
					decisionType: c.decision_type ?? undefined,
					decisionSummary: c.decision_summary ?? undefined,
					decidedAt: c.decided_at?.toISOString(),
					courtMembers: c.panel.map((p) => ({
						userId: String(p.user_id),
						name: `${p.user.first_name} ${p.user.last_name}`.trim(),
						roleInPanel: p.role_in_panel,
						assignedAt: p.assigned_at.toISOString(),
					})),
					events: c.events
						.filter((ev) => canManage || isReporter || ev.visible_to_reporter)
						.map((ev) => ({
							id: String(ev.id),
							type: ev.type,
							title: ev.title,
							description: ev.description,
							createdAt: ev.created_at.toISOString(),
							actorName:
								ev.actor_name_override ||
								(ev.actor
									? `${ev.actor.first_name} ${ev.actor.last_name}`.trim()
									: "System"),
							visibleToReporter: ev.visible_to_reporter,
							meta: (ev.meta as any) ?? undefined,
						})),
				};
			}),
		);
	} catch (err) {
		logger.error("[COURT] GET /api/court/cases:", err);
		res.status(500).json({ error: "Błąd pobierania wniosków" });
	}
});

app.post("/api/court/cases", authMiddleware, async (req: any, res) => {
	try {
		const userId = Number(req.user?.id);
		const {
			title,
			category,
			description,
			involvedParties,
			evidenceSummary,
			isAnonymousToMembers,
			contactChannel,
			contactDetails,
			courtMembers,
		} = req.body || {};

		if (!title?.trim() || !description?.trim()) {
			return res.status(400).json({ error: "Wymagany tytuł i opis" });
		}

		const count = await prisma.courtCase.count();
		const year = new Date().getFullYear();
		const caseNumber = `SK/${year}/${String(count + 1).padStart(3, "0")}`;

		const created = await prisma.courtCase.create({
			data: {
				case_number: caseNumber,
				title: String(title).trim(),
				category: category || "ethics",
				description: String(description).trim(),
				involved_parties: involvedParties || null,
				evidence_summary: evidenceSummary || null,
				is_anonymous_to_members: Boolean(isAnonymousToMembers),
				contact_channel: contactChannel || "e-mail",
				contact_details: contactDetails || null,
				stage: "submitted",
				reporter_id: userId,
				panel:
					Array.isArray(courtMembers) && courtMembers.length
						? {
								create: courtMembers.map((m: any) => ({
									user_id: Number(m.userId),
									role_in_panel: m.roleInPanel || "Członek składu",
									assigned_by_id: userId,
								})),
							}
						: undefined,
				events: {
					create: {
						type: "submitted",
						title: "Wniosek wpłynął do eKonfident",
						description:
							"Zgłoszenie zostało zarejestrowane i oczekuje na analizę Sądu Koleżeńskiego.",
						actor_id: userId,
						actor_name_override: isAnonymousToMembers
							? "Wnioskodawca (anonimowy)"
							: undefined,
						visible_to_reporter: true,
					},
				},
			},
		});

		res
			.status(201)
			.json({ id: String(created.id), caseNumber: created.case_number });
	} catch (err) {
		logger.error("[COURT] POST /api/court/cases:", err);
		res.status(500).json({ error: "Nie udało się utworzyć wniosku" });
	}
});

app.put("/api/court/cases/:id", authMiddleware, async (req: any, res) => {
	try {
		const { userId, canManage } = await getCourtAccess(req);
		if (!canManage) return res.status(403).json({ error: "Brak uprawnień" });

		const caseId = Number(req.params.id);
		const existing = await prisma.courtCase.findUnique({
			where: { id: caseId },
		});
		if (!existing)
			return res.status(404).json({ error: "Nie znaleziono sprawy" });

		const body = req.body || {};
		const panelInput: any[] = Array.isArray(body.courtMembers)
			? body.courtMembers
			: [];
		const latestEvent = Array.isArray(body.events) ? body.events[0] : null;

		await prisma.$transaction(async (tx) => {
			await tx.courtCase.update({
				where: { id: caseId },
				data: {
					stage: body.stage ?? existing.stage,
					hearing_held:
						typeof body.hearingHeld === "boolean"
							? body.hearingHeld
							: existing.hearing_held,
					hearing_date: body.hearingDate
						? new Date(body.hearingDate)
						: existing.hearing_date,
					decision_type: body.decisionType ?? existing.decision_type,
					decision_summary: body.decisionSummary ?? existing.decision_summary,
					decided_at: body.decidedAt
						? new Date(body.decidedAt)
						: existing.decided_at,
				},
			});

			await tx.courtCasePanel.deleteMany({ where: { case_id: caseId } });
			if (panelInput.length > 0) {
				await tx.courtCasePanel.createMany({
					data: panelInput.map((m) => ({
						case_id: caseId,
						user_id: Number(m.userId),
						role_in_panel: m.roleInPanel || "Członek składu",
						assigned_by_id: userId,
					})),
				});
			}

			if (latestEvent && String(latestEvent.id || "").startsWith("ev-")) {
				await tx.courtCaseEvent.create({
					data: {
						case_id: caseId,
						type: latestEvent.type || "note",
						title: latestEvent.title || "Zdarzenie",
						description: latestEvent.description || "",
						actor_id: userId,
						visible_to_reporter: latestEvent.visibleToReporter !== false,
						meta: latestEvent.meta ?? undefined,
					},
				});
			}
		});

		res.json({ ok: true });
	} catch (err) {
		logger.error("[COURT] PUT /api/court/cases/:id:", err);
		res.status(500).json({ error: "Nie udało się zaktualizować sprawy" });
	}
});
app.get("/api/badges/recent", authMiddleware, async (req: any, res) => {
	try {
		const limit = parseInt(req.query.limit as string) || 5;

		// Opcjonalnie: ?year=2026&month=9 — do testowania innych miesięcy
		const now = new Date();
		const currentMonth = parseInt(
			(req.query.month as string) || String(now.getMonth() + 1),
		);
		const currentYear = parseInt(
			(req.query.year as string) || String(now.getFullYear()),
		);

		const badges = await prisma.memberBadge.findMany({
			where: {
				month: currentMonth,
				year: currentYear,
			},
			orderBy: { awarded_at: "desc" },
			take: limit,
			include: {
				user: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
						email: true,
						avatar: true,
					},
				},
			},
		});

		res.json({
			currentMonth,
			currentYear,
			monthName: now.toLocaleDateString("pl-PL", { month: "long" }),
			badges: badges.map((b: any) => ({
				id: b.id,
				title: b.title,
				description: b.description,
				month: b.month,
				year: b.year,
				awarded_at: b.awarded_at,
				user: {
					id: b.user.id.toString(),
					firstName: b.user.first_name,
					lastName: b.user.last_name,
					email: b.user.email,
					avatar: b.user.avatar,
				},
			})),
		});
	} catch (error) {
		logger.error("[BADGES] Błąd recent:", error);
		res.status(500).json({ error: "Nie udało się pobrać wyróżnień" });
	}
});
/* ═══════════════════════════════════════════════════════════
   UMIEJĘTNOŚCI POTWIERDZONE PRZEZ STOWARZYSZENIE
   ═══════════════════════════════════════════════════════════ */

/* ─── Lista umiejętności użytkownika (widoczna dla wszystkich) ─── */
app.get(
	"/api/members/:id/verified-skills",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userId = parseInt(req.params.id);
			if (isNaN(userId)) {
				return res.status(400).json({ error: "Nieprawidłowe ID" });
			}

			const skills = await prisma.verifiedSkill.findMany({
				where: { user_id: userId },
				orderBy: { awarded_at: "desc" },
				include: {
					awardedBy: {
						select: { id: true, first_name: true, last_name: true },
					},
				},
			});

			res.json({
				skills: skills.map((s: any) => ({
					id: s.id,
					skill_name: s.skill_name,
					category: s.category,
					description: s.description,
					awarded_at: s.awarded_at,
					awarded_by_name: s.awardedBy
						? `${s.awardedBy.first_name || ""} ${s.awardedBy.last_name || ""}`.trim()
						: "System",
				})),
				total: skills.length,
			});
		} catch (error) {
			logger.error("[VERIFIED-SKILLS] Błąd pobierania:", error);
			res.status(500).json({ error: "Nie udało się pobrać umiejętności" });
		}
	},
);

/* ─── Dodanie umiejętności (admin/board) ─── */
app.post(
	"/api/members/:id/verified-skills",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userRole = req.user?.role;
			if (userRole !== "admin" && userRole !== "board") {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const userId = parseInt(req.params.id);
			const { skill_name, category, description } = req.body;

			if (!skill_name?.trim()) {
				return res
					.status(400)
					.json({ error: "Nazwa umiejętności jest wymagana" });
			}
			if (!category?.trim()) {
				return res.status(400).json({ error: "Kategoria jest wymagana" });
			}

			const user = await prisma.user.findUnique({ where: { id: userId } });
			if (!user) {
				return res.status(404).json({ error: "Użytkownik nie istnieje" });
			}

			const skill = await prisma.verifiedSkill.create({
				data: {
					user_id: userId,
					skill_name: skill_name.trim(),
					category: category.trim(),
					description: description?.trim() || null,
					awarded_by: req.user?.id || null,
				},
				include: {
					awardedBy: {
						select: { id: true, first_name: true, last_name: true },
					},
				},
			});

			res.status(201).json({
				id: skill.id,
				skill_name: skill.skill_name,
				category: skill.category,
				description: skill.description,
				awarded_at: skill.awarded_at,
				awarded_by_name: skill.awardedBy
					? `${skill.awardedBy.first_name || ""} ${skill.awardedBy.last_name || ""}`.trim()
					: "System",
			});
		} catch (error) {
			logger.error("[VERIFIED-SKILLS] Błąd dodawania:", error);
			res.status(500).json({ error: "Nie udało się dodać umiejętności" });
		}
	},
);

/* ─── Usunięcie umiejętności (admin/board) ─── */
app.delete(
	"/api/verified-skills/:id",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userRole = req.user?.role;
			if (userRole !== "admin" && userRole !== "board") {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const id = parseInt(req.params.id);
			await prisma.verifiedSkill.delete({ where: { id } });
			res.json({ success: true });
		} catch (error) {
			logger.error("[VERIFIED-SKILLS] Błąd usuwania:", error);
			res.status(500).json({ error: "Nie udało się usunąć" });
		}
	},
);

/* ─── Lista wszystkich potwierdzonych umiejętności (z filtrami) ─── */
app.get("/api/verified-skills", authMiddleware, async (req: any, res) => {
	try {
		const { category, search, userId } = req.query;

		const where: any = {};

		if (category && category !== "all") {
			where.category = category as string;
		}
		if (search) {
			where.OR = [
				{ skill_name: { contains: search as string } },
				{ description: { contains: search as string } },
			];
		}
		if (userId) {
			where.user_id = parseInt(userId as string);
		}

		const skills = await prisma.verifiedSkill.findMany({
			where,
			orderBy: { awarded_at: "desc" },
			include: {
				user: {
					select: {
						id: true,
						first_name: true,
						last_name: true,
						email: true,
						avatar: true,
						pillars: true,
					},
				},
				awardedBy: {
					select: { id: true, first_name: true, last_name: true },
				},
			},
		});

		// Grupowanie po kategorii do statystyk
		const categories = await prisma.verifiedSkill.groupBy({
			by: ["category"],
			_count: { _all: true },
		});

		res.json({
			skills: skills.map((s: any) => ({
				id: s.id,
				skill_name: s.skill_name,
				category: s.category,
				description: s.description,
				awarded_at: s.awarded_at,
				awarded_by_name: s.awardedBy
					? `${s.awardedBy.first_name || ""} ${s.awardedBy.last_name || ""}`.trim()
					: "System",
				user: {
					id: s.user.id.toString(),
					firstName: s.user.first_name,
					lastName: s.user.last_name,
					email: s.user.email,
					avatar: s.user.avatar,
					pillars: s.user.pillars,
				},
			})),
			categories: categories.map((c: any) => ({
				name: c.category,
				count: c._count._all,
			})),
			total: skills.length,
		});
	} catch (error) {
		logger.error("[VERIFIED-SKILLS] Błąd listy:", error);
		res.status(500).json({ error: "Nie udało się pobrać listy" });
	}
});
app.post(
	"/api/admin/test-inactive-email",
	authMiddleware,
	async (req: any, res) => {
		try {
			if (req.user?.role !== "admin") {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const { to, userName, message } = req.body ?? {};

			if (!to || typeof to !== "string" || !to.includes("@")) {
				return res.status(400).json({ error: "Podaj poprawny adres email" });
			}

			const baseUrl = process.env.APP_URL || "http://localhost:5173";
			const loginUrl = `${baseUrl}/login`;

			const html = inactiveReminderTemplate({
				userName: userName || "Maciej",
				loginUrl,
				adminName: "Zarząd Siły Młodych",
				message: message || "To jest wiadomość testowa — możesz ją zignorować.",
			});

			await sendMail({
				to,
				subject: "👋 [TEST] Zapraszamy do panelu Siły Młodych",
				html,
			});

			logger.info(`[TEST-EMAIL] Wysłano testowy mail do ${to}`);

			res.json({
				success: true,
				to,
				subject: "👋 [TEST] Zapraszamy do panelu Siły Młodych",
			});
		} catch (err) {
			logger.error("[TEST-EMAIL] Błąd:", err);
			res.status(500).json({
				error: "Nie udało się wysłać maila",
				details: err instanceof Error ? err.message : "Unknown error",
			});
		}
	},
);
app.get("/api/admin/unassigned-and-projects-overview", async (_req, res) => {
	try {
		const [projectsWithoutTasks, unassignedMembers] = await Promise.all([
			prisma.project.findMany({
				where: {
					tasks: {
						none: {},
					},
				},
				select: {
					id: true,
					name: true,
				},
				orderBy: {
					id: "asc",
				},
			}),
			prisma.user.findMany({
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
			}),
		]);

		res.json({
			projectsWithoutTasks,
			unassignedMembers,
		});
	} catch (error) {
		logger.error("Błąd pobierania danych do podglądu admina:", error);
		res.status(500).json({
			error: "Nie udało się pobrać danych",
			code: (error as any)?.code ?? null,
			details: (error as any)?.sqlMessage || (error as any)?.message || null,
		});
	}
});
app.get(
	"/api/my-team/:teamId/leaves",
	authMiddleware,
	async (req: any, res) => {
		try {
			const requesterId = req.user?.id ? parseInt(req.user.id) : null;
			const userRole = req.user?.role;
			const teamId = parseInt(req.params.teamId);

			if (!requesterId)
				return res.status(401).json({ error: "Brak autoryzacji" });
			if (isNaN(teamId))
				return res.status(400).json({ error: "Nieprawidłowe ID zespołu" });

			const isAdminOrBoard = userRole === "admin" || userRole === "board";
			let hasAccess = isAdminOrBoard;

			if (!hasAccess) {
				const requesterPillars = await getLeaderPillars(requesterId);
				const team = await prisma.team.findUnique({
					where: { id: teamId },
					select: { name: true },
				});
				if (team?.name?.startsWith("Filar ")) {
					const teamPillar = team.name.replace("Filar ", "").trim();
					hasAccess = requesterPillars.includes(teamPillar);
				}
			}

			if (!hasAccess) return res.status(403).json({ error: "Brak uprawnień" });

			const teamMembers = await prisma.teamMember.findMany({
				where: { team_id: teamId },
				select: { user_id: true },
			});
			const userIds = teamMembers.map((tm: any) => tm.user_id);

			if (userIds.length === 0) {
				return res.json({ active: [], upcoming: [], total: 0 });
			}

			const leaves = await prisma.leave.findMany({
				where: {
					user_id: { in: userIds },
					status: "approved",
				},
				include: {
					user: {
						select: {
							id: true,
							first_name: true,
							last_name: true,
							email: true,
						},
					},
				},
				orderBy: { start_date: "desc" },
			});

			const today = new Date();
			today.setHours(0, 0, 0, 0);
			const in30Days = new Date(today);
			in30Days.setDate(in30Days.getDate() + 30);

			const formatted = leaves.map((l: any) => {
				const start = new Date(l.start_date);
				const end = new Date(l.end_date);
				return {
					id: l.id.toString(),
					userId: l.user.id.toString(),
					userName:
						`${l.user.first_name || ""} ${l.user.last_name || ""}`.trim() ||
						l.user.email ||
						"Nieznany",
					type: l.type || "vacation",
					startDate: start.toISOString().split("T")[0],
					endDate: end.toISOString().split("T")[0],
					reason: l.reason || "",
					reasonVisibility: l.reason_visibility || "private",
					isActive: start <= today && end >= today,
					isUpcoming: start > today && start <= in30Days,
				};
			});

			res.json({
				active: formatted.filter((l: any) => l.isActive),
				upcoming: formatted.filter((l: any) => l.isUpcoming),
				total: formatted.length,
			});
		} catch (error) {
			logger.error("[MY-TEAM-LEAVES-LIST] Błąd:", error);
			res.status(500).json({ error: "Nie udało się pobrać urlopów zespołu" });
		}
	},
);
app.get(
	"/api/my-team/member/:userId/leaves",
	authMiddleware,
	async (req: any, res) => {
		try {
			const requesterId = req.user?.id ? parseInt(req.user.id) : null;
			const userRole = req.user?.role;
			const targetUserId = parseInt(req.params.userId);

			if (!requesterId)
				return res.status(401).json({ error: "Brak autoryzacji" });
			if (isNaN(targetUserId))
				return res.status(400).json({ error: "Nieprawidłowe ID" });

			const isAdminOrBoard = userRole === "admin" || userRole === "board";
			let hasAccess = isAdminOrBoard;

			if (!hasAccess) {
				const [requesterPillars, targetPillars] = await Promise.all([
					getLeaderPillars(requesterId),
					prisma.teamMember
						.findMany({
							where: {
								user_id: targetUserId,
								team: { name: { contains: "Filar" } },
							},
							include: { team: { select: { name: true } } },
						})
						.then((rows: any[]) =>
							rows
								.map((tm: any) => tm.team?.name?.replace("Filar ", ""))
								.filter(Boolean),
						),
				]);

				hasAccess =
					requesterId === targetUserId ||
					requesterPillars.some((p) => targetPillars.includes(p));
			}

			if (!hasAccess) return res.status(403).json({ error: "Brak uprawnień" });

			const leaves = await prisma.leave.findMany({
				where: { user_id: targetUserId },
				orderBy: { start_date: "desc" },
			});

			const today = new Date();
			today.setHours(0, 0, 0, 0);

			const formatted = leaves.map((l: any) => {
				const start = new Date(l.start_date);
				const end = new Date(l.end_date);
				const isActive =
					l.status === "approved" && start <= today && end >= today;
				return {
					id: l.id.toString(),
					type: l.type || "vacation",
					startDate: start.toISOString().split("T")[0],
					endDate: end.toISOString().split("T")[0],
					reason: l.reason || "",
					reasonVisibility: l.reason_visibility || "private",
					status: l.status || "pending",
					isActive,
					approvedBy: l.approved_by || null,
					createdAt: l.created_at.toISOString(),
				};
			});

			res.json({
				active: formatted.filter((l: any) => l.isActive),
				history: formatted.filter((l: any) => !l.isActive),
				total: formatted.length,
			});
		} catch (error) {
			logger.error("[MY-TEAM-MEMBER-LEAVES] Błąd:", error);
			res.status(500).json({ error: "Nie udało się pobrać urlopów" });
		}
	},
);
/* ═══════════════════════════════════════════════════════════
   OKRESY PRÓBNE
   ═══════════════════════════════════════════════════════════ */

const TRIAL_COORDINATOR_ID = 294; // Maja Melerska

function canManageTrialPeriods(req: any): boolean {
	const userId = req.user?.id ? parseInt(req.user.id) : null;
	const userRole = req.user?.role;

	if (!userId) return false;
	if (userRole === "admin" || userRole === "board" || userRole === "Zarząd") {
		return true;
	}
	return userId === TRIAL_COORDINATOR_ID;
}

/**
 * GET /api/trial-periods
 * Lista wszystkich użytkowników na okresie próbnym (is_trial = true)
 */
app.get("/api/trial-periods", authMiddleware, async (req: any, res) => {
	try {
		if (!canManageTrialPeriods(req)) {
			return res.status(403).json({ error: "Brak uprawnień" });
		}

		// 1. Pobierz wszystkich próbnych
		const trialUsers = await prisma.user.findMany({
			where: {
				is_trial: true,
				is_active: true,
			},
			select: {
				id: true,
				first_name: true,
				last_name: true,
				email: true,
				join_date: true,
				status: true,
				papers_due_date: true,
				papers_submitted: true,
				papers_submitted_at: true,
				trial_end_date: true,
				trial_notes: true,
				team_members: {
					include: {
						team: {
							select: { id: true, name: true },
						},
					},
				},
			},
			orderBy: [{ join_date: "desc" }, { id: "desc" }],
		});

		// 2. Zmapuj do formatu dla frontendu
		const mapped = trialUsers.map((u: any) => {
			const teams = (u.team_members || [])
				.map((tm: any) => tm.team?.name)
				.filter(Boolean)
				.filter((name: string) => name !== "Mentorzy");

			return {
				id: u.id.toString(),
				firstName: u.first_name || "",
				lastName: u.last_name || "",
				email: u.email || "",
				joinDate: u.join_date ? u.join_date.toISOString().split("T")[0] : null,
				teams,
				papersDueDate: u.papers_due_date
					? u.papers_due_date.toISOString().split("T")[0]
					: null,
				papersSubmitted: u.papers_submitted || false,
				papersSubmittedAt: u.papers_submitted_at
					? u.papers_submitted_at.toISOString()
					: null,
				trialEndDate: u.trial_end_date
					? u.trial_end_date.toISOString().split("T")[0]
					: null,
				trialNotes: u.trial_notes || null,
			};
		});

		res.json(mapped);
	} catch (error) {
		logger.error("[TRIAL-PERIODS] Błąd pobierania:", error);
		res.status(500).json({
			error: "Nie udało się pobrać listy okresów próbnych",
			details: error instanceof Error ? error.message : "Unknown error",
		});
	}
});

/**
 * PUT /api/trial-periods/:userId/papers
 * Aktualizacja daty papierów i/lub statusu wysłania
 * Body: { papersDueDate?: string | null, papersSubmitted?: boolean }
 */
app.put(
	"/api/trial-periods/:userId/papers",
	authMiddleware,
	async (req: any, res) => {
		try {
			if (!canManageTrialPeriods(req)) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const userId = parseInt(req.params.userId);
			if (isNaN(userId)) {
				return res.status(400).json({ error: "Nieprawidłowe ID użytkownika" });
			}

			const { papersDueDate, papersSubmitted } = req.body;

			// Sprawdź czy user istnieje i jest próbny
			const user = await prisma.user.findUnique({
				where: { id: userId },
				select: { id: true, is_trial: true, first_name: true, last_name: true },
			});

			if (!user) {
				return res.status(404).json({ error: "Użytkownik nie istnieje" });
			}

			if (!user.is_trial) {
				return res
					.status(400)
					.json({ error: "Ten użytkownik nie jest na okresie próbnym" });
			}

			// Zbuduj dane do aktualizacji
			const updateData: any = {};

			if ("papersDueDate" in req.body) {
				updateData.papers_due_date = papersDueDate
					? new Date(papersDueDate)
					: null;
			}

			if ("papersSubmitted" in req.body) {
				updateData.papers_submitted = papersSubmitted === true;
				updateData.papers_submitted_at =
					papersSubmitted === true ? new Date() : null;
			}

			if (Object.keys(updateData).length === 0) {
				return res.status(400).json({ error: "Brak danych do aktualizacji" });
			}

			const updated = await prisma.user.update({
				where: { id: userId },
				data: updateData,
				select: {
					id: true,
					papers_due_date: true,
					papers_submitted: true,
					papers_submitted_at: true,
				},
			});

			// Log
			try {
				await logAction(
					req,
					"UPDATE",
					"USER",
					userId.toString(),
					`${user.first_name} ${user.last_name} - papiery`,
					{ papersDueDate, papersSubmitted },
					"success",
					null,
				);
			} catch (e) {
				/* ignore */
			}

			res.json({
				id: updated.id.toString(),
				papersDueDate: updated.papers_due_date
					? updated.papers_due_date.toISOString().split("T")[0]
					: null,
				papersSubmitted: updated.papers_submitted || false,
				papersSubmittedAt: updated.papers_submitted_at
					? updated.papers_submitted_at.toISOString()
					: null,
			});
		} catch (error) {
			logger.error("[TRIAL-PERIODS] Błąd zapisu papierów:", error);
			res.status(500).json({
				error: "Nie udało się zapisać",
				details: error instanceof Error ? error.message : "Unknown error",
			});
		}
	},
);

/**
 * PUT /api/trial-periods/:userId/trial-end
 * Ustawienie daty końca okresu próbnego
 * Body: { trialEndDate: string | null }
 */
app.put(
	"/api/trial-periods/:userId/trial-end",
	authMiddleware,
	async (req: any, res) => {
		try {
			if (!canManageTrialPeriods(req)) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const userId = parseInt(req.params.userId);
			if (isNaN(userId)) {
				return res.status(400).json({ error: "Nieprawidłowe ID użytkownika" });
			}

			const { trialEndDate } = req.body;

			const user = await prisma.user.findUnique({
				where: { id: userId },
				select: { id: true, is_trial: true, first_name: true, last_name: true },
			});

			if (!user) {
				return res.status(404).json({ error: "Użytkownik nie istnieje" });
			}

			if (!user.is_trial) {
				return res
					.status(400)
					.json({ error: "Ten użytkownik nie jest na okresie próbnym" });
			}

			const updated = await prisma.user.update({
				where: { id: userId },
				data: {
					trial_end_date: trialEndDate ? new Date(trialEndDate) : null,
				},
				select: {
					id: true,
					trial_end_date: true,
				},
			});

			res.json({
				id: updated.id.toString(),
				trialEndDate: updated.trial_end_date
					? updated.trial_end_date.toISOString().split("T")[0]
					: null,
			});
		} catch (error) {
			logger.error("[TRIAL-PERIODS] Błąd zapisu końca okresu:", error);
			res.status(500).json({
				error: "Nie udało się zapisać",
				details: error instanceof Error ? error.message : "Unknown error",
			});
		}
	},
);

/**
 * PUT /api/trial-periods/:userId/finish
 * Zakończenie okresu próbnego (is_trial = false, status = active)
 */
app.put(
	"/api/trial-periods/:userId/finish",
	authMiddleware,
	async (req: any, res) => {
		try {
			if (!canManageTrialPeriods(req)) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const userId = parseInt(req.params.userId);
			if (isNaN(userId)) {
				return res.status(400).json({ error: "Nieprawidłowe ID użytkownika" });
			}

			const user = await prisma.user.findUnique({
				where: { id: userId },
				select: { id: true, is_trial: true, first_name: true, last_name: true },
			});

			if (!user) {
				return res.status(404).json({ error: "Użytkownik nie istnieje" });
			}

			if (!user.is_trial) {
				return res
					.status(400)
					.json({ error: "Ten użytkownik nie jest na okresie próbnym" });
			}

			// Kończymy okres próbny
			const updated = await prisma.user.update({
				where: { id: userId },
				data: {
					is_trial: false,
					status: "active",
				},
				select: {
					id: true,
					is_trial: true,
					status: true,
				},
			});

			// Log
			try {
				await logAction(
					req,
					"UPDATE",
					"USER",
					userId.toString(),
					`${user.first_name} ${user.last_name} - zakończenie okresu próbnego`,
					{ is_trial: false, status: "active" },
					"success",
					null,
				);
			} catch (e) {
				/* ignore */
			}

			res.json({
				success: true,
				id: updated.id.toString(),
				isTrial: updated.is_trial,
				status: updated.status,
			});
		} catch (error) {
			logger.error("[TRIAL-PERIODS] Błąd zakończenia okresu:", error);
			res.status(500).json({
				error: "Nie udało się zakończyć okresu próbnego",
				details: error instanceof Error ? error.message : "Unknown error",
			});
		}
	},
);
app.patch(
	"/api/system-ideas/:id/status",
	authMiddleware,
	async (req: any, res) => {
		try {
			const userRole = req.user?.role;
			if (
				userRole !== "admin" &&
				userRole !== "board" &&
				userRole !== "Zarząd"
			) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const id = parseInt(req.params.id);
			const { status } = req.body;
			const allowed = ["pending", "planned", "in_progress", "done", "rejected"];

			if (!allowed.includes(status)) {
				return res.status(400).json({ error: "Nieprawidłowy status" });
			}

			const idea = await prisma.systemIdea.update({
				where: { id },
				data: {
					status,
					reviewed_at: new Date(),
					reviewed_by: req.user?.id || null,
					completed_at: status === "done" ? new Date() : null,
					completed_by: status === "done" ? req.user?.id || null : null,
				},
			});

			res.json({ idea });
		} catch (error) {
			logger.error("[SYSTEM-IDEAS] Błąd statusu:", error);
			res.status(500).json({ error: "Nie udało się zmienić statusu" });
		}
	},
);

/* ═══════════════════════════════════════════════════════════
   FREKWENCJA — endpointy (Prisma, nowa struktura)
   ═══════════════════════════════════════════════════════════ */

async function checkAttendanceAccess(req: any): Promise<{
	allowed: boolean;
	isAdminOrBoard: boolean;
	leaderPillars: string[];
	userId: number | null;
}> {
	const userId = req.user?.id ? parseInt(req.user.id) : null;
	const role = req.user?.role;

	if (!userId)
		return {
			allowed: false,
			isAdminOrBoard: false,
			leaderPillars: [],
			userId: null,
		};

	if (role === "admin" || role === "board" || role === "Zarząd") {
		return { allowed: true, isAdminOrBoard: true, leaderPillars: [], userId };
	}

	const leaderPillars = await getLeaderPillars(userId);
	if (leaderPillars.length === 0) {
		return {
			allowed: false,
			isAdminOrBoard: false,
			leaderPillars: [],
			userId,
		};
	}

	return { allowed: true, isAdminOrBoard: false, leaderPillars, userId };
}

/* 1. Lista filarów */
app.get("/api/attendance/pillars", authMiddleware, async (req: any, res) => {
	const access = await checkAttendanceAccess(req);
	if (!access.allowed) return res.status(403).json({ error: "Brak uprawnień" });

	try {
		const where: any = {};
		if (!access.isAdminOrBoard && access.leaderPillars.length > 0) {
			where.name = { in: access.leaderPillars };
		}

		const pillars = await prisma.attendancePillar.findMany({
			where,
			include: {
				meetings: {
					select: {
						id: true,
						records: { select: { status: true } },
					},
				},
			},
			orderBy: { name: "asc" },
		});

		const mapped = pillars.map((p) => {
			const meetingIds = new Set<number>();
			let present = 0;
			let total = 0;

			p.meetings.forEach((m) => {
				meetingIds.add(m.id);
				m.records.forEach((r) => {
					if (r.status === "PRESENT") present++;
					total++;
				});
			});

			const attendance_percentage =
				total > 0 ? Math.round((present / total) * 10000) / 100 : 0;

			return {
				pillar_id: p.id,
				pillar_name: p.name,
				pillar_label: pillarLabel(p.name),
				members_count: 0,
				meetings_count: meetingIds.size,
				attendance_percentage,
			};
		});

		mapped.sort((a, b) => b.attendance_percentage - a.attendance_percentage);

		res.json({ pillars: mapped, total: mapped.length });
	} catch (error) {
		logger.error("[ATTENDANCE] Błąd pillars:", error);
		res.status(500).json({ error: "Nie udało się pobrać filarów" });
	}
});

/* 3. Szczegóły spotkania + lista obecności */
/* 3. Szczegóły spotkania + lista obecności */
app.get(
	"/api/attendance/meetings/:id",
	authMiddleware,
	async (req: any, res) => {
		const access = await checkAttendanceAccess(req);
		if (!access.allowed)
			return res.status(403).json({ error: "Brak uprawnień" });

		try {
			const meetingId = parseInt(req.params.id, 10);
			if (isNaN(meetingId))
				return res.status(400).json({ error: "Nieprawidłowe ID" });

			const meeting = await prisma.attendanceMeeting.findUnique({
				where: { id: meetingId },
				include: {
					pillar: { select: { id: true, name: true, teamId: true } },
					subteam: { select: { id: true, name: true } },
					records: {
						include: {
							user: {
								select: {
									id: true,
									first_name: true,
									last_name: true,
									email: true,
								},
							},
						},
					},
				},
			});

			if (!meeting)
				return res.status(404).json({ error: "Nie znaleziono spotkania" });

			if (
				!access.isAdminOrBoard &&
				!access.leaderPillars.includes(meeting.pillar.name)
			) {
				return res.status(403).json({ error: "Brak uprawnień do tego filaru" });
			}

			// 1. Zespół ze struktury (podzespół ma priorytet nad zespołem filaru)
			const targetTeamId = meeting.subteamId ?? meeting.pillar.teamId ?? null;

			// 2. Aktualny skład ze struktury (team_members)
			const structureMembers = targetTeamId
				? await prisma.teamMember.findMany({
						where: {
							team_id: targetTeamId,
							user: { is_active: true },
						},
						include: {
							user: {
								select: {
									id: true,
									first_name: true,
									last_name: true,
									email: true,
								},
							},
						},
					})
				: [];

			// 3. Fallback na attendance_pillar_members tylko gdy filar/spotkanie nie ma team_id
			const fallbackMembers =
				!targetTeamId && meeting.pillarId
					? await (prisma as any).attendancePillarMember
							.findMany({
								where: { pillarId: meeting.pillarId },
								include: {
									user: {
										select: {
											id: true,
											first_name: true,
											last_name: true,
											email: true,
										},
									},
								},
							})
							.catch(() => [])
					: [];

			const structureUserIds = new Set<number>();
			const usersById = new Map<
				number,
				{ id: number; first_name: string; last_name: string; email: string }
			>();

			for (const tm of structureMembers) {
				if (!tm.user) continue;
				structureUserIds.add(tm.user.id);
				usersById.set(tm.user.id, {
					id: tm.user.id,
					first_name: tm.user.first_name ?? "",
					last_name: tm.user.last_name ?? "",
					email: tm.user.email ?? "",
				});
			}

			for (const pm of fallbackMembers as any[]) {
				if (!pm?.user) continue;
				structureUserIds.add(pm.user.id);
				if (!usersById.has(pm.user.id)) {
					usersById.set(pm.user.id, {
						id: pm.user.id,
						first_name: pm.user.first_name ?? "",
						last_name: pm.user.last_name ?? "",
						email: pm.user.email ?? "",
					});
				}
			}

			// 4. Istniejące rekordy obecności (zawsze zachowujemy historię)
			const recordsByUserId = new Map<
				number,
				(typeof meeting.records)[number]
			>();
			for (const r of meeting.records) {
				recordsByUserId.set(r.userId, r);
			}

			// 5. Union: struktura + historyczne attendance_records
			const allUserIds = new Set<number>([
				...structureUserIds,
				...recordsByUserId.keys(),
			]);

			const records = Array.from(allUserIds)
				.map((userId) => {
					const existing = recordsByUserId.get(userId);
					const structUser = usersById.get(userId);
					const user = structUser ?? existing?.user;
					const inStructure = structureUserIds.has(userId);

					return {
						id: existing?.id ?? 0,
						member_id: userId,
						first_name: user?.first_name ?? "",
						last_name: user?.last_name ?? "",
						email: user?.email ?? "",
						status: existing
							? (existing.status.toLowerCase() as
									| "present"
									| "absent"
									| "excused")
							: ("absent" as const),
						is_late: existing?.isLate ?? false,
						note: existing?.note ?? "",
						in_structure: inStructure,
						removed_from_structure: Boolean(existing) && !inStructure,
					};
				})
				.sort(
					(a, b) =>
						a.last_name.localeCompare(b.last_name, "pl") ||
						a.first_name.localeCompare(b.first_name, "pl"),
				);

			res.json({
				meeting: {
					id: meeting.id,
					pillar_id: meeting.pillarId,
					pillar_name: meeting.pillar.name,
					pillar_label: pillarLabel(meeting.pillar.name),
					subteam_id: meeting.subteamId ?? null,
					subteam_name: meeting.subteam?.name ?? null,
					title: meeting.title,
					meeting_date: meeting.meetingDate.toISOString().split("T")[0],
					attendance_checked: meeting.attendanceChecked,
					description: null,
				},
				records,
			});
		} catch (error) {
			logger.error("[ATTENDANCE] Błąd meeting details:", error);
			res.status(500).json({ error: "Nie udało się pobrać szczegółów" });
		}
	},
);
// Helper uprawnień (dopasuj do swojego checkAttendanceAccess / ról)
const canManageAttendancePillars = (req: any) =>
	["admin", "board", "zarząd", "Prezes", "Wiceprezes"].includes(
		String(req.user?.role || ""),
	);

// 1. Utworzenie nowego filaru / zespołu frekwencji
app.post("/api/attendance/pillars", authMiddleware, async (req: any, res) => {
	if (!canManageAttendancePillars(req)) {
		return res.status(403).json({ error: "Brak uprawnień" });
	}
	try {
		const name = String(req.body?.name || "").trim();
		const teamId =
			req.body?.teamId !== undefined &&
			req.body?.teamId !== null &&
			req.body?.teamId !== ""
				? Number(req.body.teamId)
				: null;

		if (!name) {
			return res.status(400).json({ error: "Nazwa filaru jest wymagana" });
		}

		const created = await prisma.attendancePillar.create({
			data: {
				name,
				teamId: teamId && !Number.isNaN(teamId) ? teamId : null,
			},
		});

		return res.status(201).json({
			pillar: {
				pillar_id: created.id,
				name: created.name,
				pillar_label: pillarLabel(created.name),
				team_id: created.teamId,
				attendance_percentage: 0,
				meetings_count: 0,
			},
		});
	} catch (error) {
		logger.error("[ATTENDANCE] Błąd tworzenia filaru:", error);
		return res.status(500).json({ error: "Nie udało się utworzyć filaru" });
	}
});

// 2. Lista użytkowników możliwych do przypisania + aktualnie przypisanych do filaru
app.get(
	"/api/attendance/pillars/:id/members",
	authMiddleware,
	async (req: any, res) => {
		try {
			const pillarId = Number(req.params.id);
			if (!pillarId || Number.isNaN(pillarId)) {
				return res.status(400).json({ error: "Nieprawidłowe ID filaru" });
			}

			const pillar = await prisma.attendancePillar.findUnique({
				where: { id: pillarId },
				select: { id: true, name: true, teamId: true },
			});
			if (!pillar) {
				return res.status(404).json({ error: "Nie znaleziono filaru" });
			}

			// Dopasuj nazwę modelu do schema.prisma (np. attendancePillarMember)
			const pillarMembers = await (prisma as any).attendancePillarMember
				.findMany({
					where: { pillarId },
					select: { userId: true },
				})
				.catch(() => []);

			const memberIds = pillarMembers.map((m: any) => Number(m.userId));

			const users = await prisma.user.findMany({
				where: { is_active: true },
				select: {
					id: true,
					first_name: true,
					last_name: true,
					email: true,
					functional_role: true,
				},
				orderBy: [{ last_name: "asc" }, { first_name: "asc" }],
			});

			return res.json({ memberIds, users });
		} catch (error) {
			logger.error("[ATTENDANCE] Błąd pobierania członków filaru:", error);
			return res
				.status(500)
				.json({ error: "Nie udało się pobrać członków filaru" });
		}
	},
);

// 3. Zapis / podmiana przypisanych osób do filaru
app.put(
	"/api/attendance/pillars/:id/members",
	authMiddleware,
	async (req: any, res) => {
		if (!canManageAttendancePillars(req)) {
			return res.status(403).json({ error: "Brak uprawnień" });
		}
		try {
			const pillarId = Number(req.params.id);
			if (!pillarId || Number.isNaN(pillarId)) {
				return res.status(400).json({ error: "Nieprawidłowe ID filaru" });
			}

			const userIds: number[] = Array.from(
				new Set(
					(Array.isArray(req.body?.userIds) ? req.body.userIds : [])
						.map(Number)
						.filter((n: number) => Number.isInteger(n) && n > 0),
				),
			);

			await prisma.$transaction(async (tx) => {
				const model = (tx as any).attendancePillarMember;
				await model.deleteMany({ where: { pillarId } });
				if (userIds.length > 0) {
					await model.createMany({
						data: userIds.map((userId) => ({ pillarId, userId })),
						skipDuplicates: true,
					});
				}
			});

			return res.json({ ok: true, memberIds: userIds });
		} catch (error) {
			logger.error("[ATTENDANCE] Błąd zapisu członków filaru:", error);
			return res
				.status(500)
				.json({ error: "Nie udało się zapisać członków filaru" });
		}
	},
);

// 1. Utworzenie nowego filaru / zespołu
app.post("/api/attendance/pillars", authMiddleware, async (req: any, res) => {
	if (!canManageAttendancePillars(req)) {
		return res.status(403).json({ error: "Brak uprawnień" });
	}
	try {
		const name = String(req.body?.name || "").trim();
		const rawTeamId = req.body?.teamId;
		const parsedTeamId =
			rawTeamId !== undefined &&
			rawTeamId !== null &&
			String(rawTeamId).trim() !== ""
				? Number(rawTeamId)
				: null;

		if (!name) {
			return res.status(400).json({ error: "Nazwa filaru jest wymagana" });
		}

		const created = await prisma.attendancePillar.create({
			data: {
				name,
				teamId:
					parsedTeamId !== null &&
					Number.isInteger(parsedTeamId) &&
					parsedTeamId > 0
						? parsedTeamId
						: null,
			},
		});

		return res.status(201).json({
			pillar: {
				pillar_id: created.id,
				name: created.name,
				pillar_label: pillarLabel(created.name),
				team_id: created.teamId,
				attendance_percentage: 0,
				meetings_count: 0,
			},
		});
	} catch (error) {
		logger.error("[ATTENDANCE] Błąd tworzenia filaru:", error);
		return res.status(500).json({ error: "Nie udało się utworzyć filaru" });
	}
});

// 2. Pobranie przypisanych członków filaru + listy aktywnych użytkowników
app.get(
	"/api/attendance/pillars/:id/members",
	authMiddleware,
	async (req: any, res) => {
		try {
			const pillarId = Number(req.params.id);
			if (!Number.isInteger(pillarId) || pillarId <= 0) {
				return res.status(400).json({ error: "Nieprawidłowe ID filaru" });
			}

			const pillar = await prisma.attendancePillar.findUnique({
				where: { id: pillarId },
				select: { id: true, name: true, teamId: true },
			});
			if (!pillar) {
				return res.status(404).json({ error: "Nie znaleziono filaru" });
			}

			const [pillarMembers, users] = await Promise.all([
				prisma.attendancePillarMember.findMany({
					where: { pillarId },
					select: { userId: true },
				}),
				prisma.user.findMany({
					where: { is_active: true },
					select: {
						id: true,
						first_name: true,
						last_name: true,
						email: true,
						functional_role: true,
					},
					orderBy: [{ last_name: "asc" }, { first_name: "asc" }],
				}),
			]);

			return res.json({
				memberIds: pillarMembers.map((m) => m.userId),
				users,
			});
		} catch (error) {
			logger.error("[ATTENDANCE] Błąd pobierania członków filaru:", error);
			return res
				.status(500)
				.json({ error: "Nie udało się pobrać członków filaru" });
		}
	},
);

// 3. Zapis / podmiana przypisanych osób do filaru
app.put(
	"/api/attendance/pillars/:id/members",
	authMiddleware,
	async (req: any, res) => {
		if (!canManageAttendancePillars(req)) {
			return res.status(403).json({ error: "Brak uprawnień" });
		}
		try {
			const pillarId = Number(req.params.id);
			if (!Number.isInteger(pillarId) || pillarId <= 0) {
				return res.status(400).json({ error: "Nieprawidłowe ID filaru" });
			}

			const pillar = await prisma.attendancePillar.findUnique({
				where: { id: pillarId },
				select: { id: true },
			});
			if (!pillar) {
				return res.status(404).json({ error: "Nie znaleziono filaru" });
			}

			const userIds: number[] = Array.from(
				new Set(
					(Array.isArray(req.body?.userIds) ? req.body.userIds : [])
						.map(Number)
						.filter((n: number) => Number.isInteger(n) && n > 0),
				),
			);

			await prisma.$transaction(async (tx) => {
				await tx.attendancePillarMember.deleteMany({ where: { pillarId } });
				if (userIds.length > 0) {
					await tx.attendancePillarMember.createMany({
						data: userIds.map((userId) => ({ pillarId, userId })),
						skipDuplicates: true,
					});
				}
			});

			return res.json({ ok: true, memberIds: userIds });
		} catch (error) {
			logger.error("[ATTENDANCE] Błąd zapisu członków filaru:", error);
			return res
				.status(500)
				.json({ error: "Nie udało się zapisać członków filaru" });
		}
	},
);
/* 2. Lista spotkań */
app.get("/api/attendance/meetings", authMiddleware, async (req: any, res) => {
	const access = await checkAttendanceAccess(req);
	if (!access.allowed) return res.status(403).json({ error: "Brak uprawnień" });

	try {
		const { pillarId, subteamId, scope } = req.query;
		const now = new Date();
		const todayUtc = new Date(
			Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
		);

		const where: any = {};

		if (pillarId) {
			const parsedPillarId = Number.parseInt(String(pillarId), 10);
			if (!Number.isNaN(parsedPillarId)) {
				where.pillarId = parsedPillarId;
			}
		} else if (!access.isAdminOrBoard && access.leaderPillars.length > 0) {
			where.pillar = { name: { in: access.leaderPillars } };
		}

		if (subteamId) {
			const parsedSubteamId = Number.parseInt(String(subteamId), 10);
			if (!Number.isNaN(parsedSubteamId)) {
				where.subteamId = parsedSubteamId;
			}
		}

		if (scope === "current") {
			where.OR = [
				{ meetingDate: { gte: todayUtc } },
				{ attendanceChecked: false },
			];
		} else if (scope === "archive") {
			where.meetingDate = { lt: todayUtc };
			where.attendanceChecked = true;
		}

		const meetings = await prisma.attendanceMeeting.findMany({
			where,
			include: {
				pillar: { select: { id: true, name: true } },
				subteam: { select: { id: true, name: true } },
				records: { select: { status: true } },
			},
			orderBy:
				scope === "archive" ? { meetingDate: "desc" } : { meetingDate: "asc" },
			take: 200,
		});

		const pillarIdsWithoutRecords = Array.from(
			new Set(
				meetings
					.filter((m) => m.records.length === 0 && m.pillarId)
					.map((m) => m.pillarId),
			),
		);

		const pillarMemberCounts = new Map<number, number>();
		if (pillarIdsWithoutRecords.length > 0) {
			const counts = await (prisma as any).attendancePillarMember
				.groupBy({
					by: ["pillarId"],
					where: { pillarId: { in: pillarIdsWithoutRecords } },
					_count: { _all: true },
				})
				.catch(() => []);

			for (const row of counts) {
				pillarMemberCounts.set(
					Number(row.pillarId),
					Number(row._count?._all || 0),
				);
			}
		}

		const mapped = meetings.map((m) => {
			let present = 0;
			let absent = 0;
			let excused = 0;

			for (const r of m.records) {
				const status = String(r.status || "").toUpperCase();
				if (status === "PRESENT") present++;
				else if (status === "ABSENT") absent++;
				else if (status === "EXCUSED") excused++;
			}

			const fallbackAbsent =
				m.records.length === 0 ? (pillarMemberCounts.get(m.pillarId) ?? 0) : 0;
			const finalAbsent = m.records.length === 0 ? fallbackAbsent : absent;
			const recordsCount =
				m.records.length === 0 ? fallbackAbsent : m.records.length;

			return {
				id: m.id,
				pillar_id: m.pillarId,
				pillar_name: m.pillar.name,
				pillar_label: pillarLabel(m.pillar.name),
				subteam_id: m.subteamId,
				subteam_name: m.subteam?.name ?? null,
				title: m.title,
				meeting_date: m.meetingDate.toISOString().split("T")[0],
				attendance_checked: m.attendanceChecked,
				description: null,
				records_count: recordsCount,
				present_count: present,
				absent_count: finalAbsent,
				excused_count: excused,
			};
		});

		res.json({ meetings: mapped, total: mapped.length });
	} catch (error) {
		logger.error("[ATTENDANCE] Błąd meetings:", error);
		res.status(500).json({ error: "Nie udało się pobrać spotkań" });
	}
});
app.get("/api/attendance/my", authMiddleware, async (req: any, res) => {
	try {
		const userId = Number(req.user?.id ?? req.user?.userId ?? 0);
		if (!userId) {
			return res.status(401).json({ error: "Brak autoryzacji" });
		}

		const pillarId = req.query.pillarId
			? Number.parseInt(String(req.query.pillarId), 10)
			: undefined;

		const where: any = { userId };
		if (pillarId && !Number.isNaN(pillarId)) {
			where.meeting = { pillarId };
		}

		const records = await prisma.attendanceRecord.findMany({
			where,
			include: {
				meeting: {
					include: {
						pillar: { select: { id: true, name: true } },
						subteam: { select: { id: true, name: true } },
					},
				},
			},
			orderBy: { meeting: { meetingDate: "desc" } },
			take: 300,
		});

		let present = 0;
		let absent = 0;
		let excused = 0;
		let late = 0;

		const items = records.map((r) => {
			const status = String(r.status || "").toLowerCase() as
				| "present"
				| "absent"
				| "excused";
			if (status === "present") present++;
			else if (status === "absent") absent++;
			else if (status === "excused") excused++;
			if (r.isLate) late++;

			return {
				id: r.id,
				meeting_id: r.meetingId,
				title: r.meeting.title,
				meeting_date: r.meeting.meetingDate.toISOString().split("T")[0],
				pillar_id: r.meeting.pillarId,
				pillar_name: r.meeting.pillar.name,
				pillar_label: pillarLabel(r.meeting.pillar.name),
				subteam_name: r.meeting.subteam?.name ?? null,
				attendance_checked: r.meeting.attendanceChecked,
				status,
				is_late: Boolean(r.isLate),
				note: r.note || "",
			};
		});

		const total = items.length;
		const rate = total > 0 ? Number(((present / total) * 100).toFixed(1)) : 0;

		res.json({
			stats: {
				total,
				present,
				absent,
				excused,
				late,
				rate,
			},
			records: items,
		});
	} catch (error) {
		logger.error("[ATTENDANCE] Błąd /my:", error);
		res.status(500).json({ error: "Nie udało się pobrać własnej frekwencji" });
	}
});
/* 4. Bulk update obecności */
app.put(
	"/api/attendance/meetings/:id/records",
	authMiddleware,
	async (req: any, res) => {
		const access = await checkAttendanceAccess(req);
		if (!access.allowed)
			return res.status(403).json({ error: "Brak uprawnień" });

		try {
			const meetingId = parseInt(req.params.id, 10);
			if (isNaN(meetingId))
				return res.status(400).json({ error: "Nieprawidłowe ID" });

			const meeting = await prisma.attendanceMeeting.findUnique({
				where: { id: meetingId },
				include: {
					pillar: { select: { name: true } },
					subteam: { select: { name: true } },
				},
			});

			if (!meeting)
				return res.status(404).json({ error: "Nie znaleziono spotkania" });

			if (
				!access.isAdminOrBoard &&
				!access.leaderPillars.includes(meeting.pillar.name)
			) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const { records } = req.body;
			if (!Array.isArray(records))
				return res.status(400).json({ error: "Brak tablicy records" });

			const statusMap: Record<string, "PRESENT" | "ABSENT" | "EXCUSED"> = {
				present: "PRESENT",
				absent: "ABSENT",
				excused: "EXCUSED",
				PRESENT: "PRESENT",
				ABSENT: "ABSENT",
				EXCUSED: "EXCUSED",
			};

			const existingRecords = await prisma.attendanceRecord.findMany({
				where: { meetingId },
				select: { id: true, userId: true, status: true },
			});

			const oldById = new Map<number, (typeof existingRecords)[number]>();
			const oldByUserId = new Map<number, (typeof existingRecords)[number]>();
			for (const r of existingRecords) {
				oldById.set(r.id, r);
				oldByUserId.set(r.userId, r);
			}

			const savedUserIds: Array<{
				recordId: number;
				userId: number;
				newStatus: "PRESENT" | "ABSENT" | "EXCUSED";
			}> = [];
			let skippedCount = 0;

			await prisma.$transaction(async (tx) => {
				for (const r of records) {
					const recId = Number(r?.id ?? 0);
					const userId = Number(r?.member_id ?? r?.user_id ?? r?.userId ?? 0);
					const rawStatus = String(r?.status ?? "").trim();
					const nextStatus = statusMap[rawStatus] || "ABSENT";
					const isLate = Boolean(r?.is_late ?? r?.isLate ?? false);
					const note = r?.note ? String(r.note) : null;

					const existing =
						(recId > 0 ? oldById.get(recId) : undefined) ??
						(userId > 0 ? oldByUserId.get(userId) : undefined);

					if (existing) {
						await tx.attendanceRecord.update({
							where: { id: existing.id },
							data: {
								status: nextStatus,
								isLate,
								note,
							},
						});
						savedUserIds.push({
							recordId: existing.id,
							userId: existing.userId,
							newStatus: nextStatus,
						});
					} else if (userId > 0) {
						const created = await tx.attendanceRecord.create({
							data: {
								meetingId,
								userId,
								status: nextStatus,
								isLate,
								note,
							},
						});
						savedUserIds.push({
							recordId: created.id,
							userId: created.userId,
							newStatus: nextStatus,
						});
					} else {
						skippedCount++;
					}
				}

				await tx.attendanceMeeting.update({
					where: { id: meetingId },
					data: { attendanceChecked: true },
				});
			});

			logger.info("[ATTENDANCE] Bulk update result", {
				meetingId,
				received: records.length,
				saved: savedUserIds.length,
				skipped: skippedCount,
			});

			// Powiadomienia TYLKO dla zmienionych na ABSENT
			const meetingDateStr = meeting.meetingDate.toISOString().split("T")[0];
			const notifications: Array<{
				user_id: number;
				title: string;
				message: string;
				type: string;
				read: boolean;
				link: string;
				target: string;
				created_at: Date;
			}> = [];

			for (const item of savedUserIds) {
				const prev = oldById.get(item.recordId) ?? oldByUserId.get(item.userId);
				const oldStatus = prev?.status;

				if (oldStatus !== item.newStatus && item.newStatus === "ABSENT") {
					if (item.userId !== 1) continue;

					notifications.push({
						user_id: item.userId,
						title: "Nieobecność na spotkaniu",
						message: `Zostałeś oznaczony jako nieobecny na spotkaniu "${meeting.title}" (${meetingDateStr})${meeting.subteam?.name ? ` – ${meeting.subteam.name}` : ""} w filarze ${meeting.pillar.name}.`,
						type: "warning",
						read: false,
						link: "/attendance",
						target: "user",
						created_at: new Date(),
					});
				}
			}

			if (notifications.length > 0) {
				try {
					await prisma.notification.createMany({ data: notifications });
				} catch (notifError) {
					logger.error("[ATTENDANCE] Błąd wysyłki powiadomień:", notifError);
				}
			}

			res.json({
				success: true,
				updated: savedUserIds.length,
				skipped: skippedCount,
				notifications_sent: notifications.length,
			});
		} catch (error) {
			logger.error("[ATTENDANCE] Błąd bulk update:", error);
			res.status(500).json({ error: "Nie udało się zapisać" });
		}
	},
);
app.get(
	"/api/admin/tasks/coordinator-overdue",
	authMiddleware,
	async (req: any, res) => {
		try {
			const role = String(req.user?.role || "").toLowerCase();
			if (
				!["admin", "board", "zarząd", "prezes", "wiceprezes"].includes(role)
			) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const now = new Date();
			const elevatedRoles = new Set([
				"admin",
				"board",
				"zarząd",
				"prezes",
				"wiceprezes",
			]);

			const [rawTasks, users, teams, teamLeaders] = await Promise.all([
				(prisma as any).task.findMany({
					where: {
						status: { not: "done" },
						due_date: { lt: now },
					},
					include: {
						assignees: true,
					},
					orderBy: { due_date: "asc" },
				}),
				prisma.user.findMany({
					select: {
						id: true,
						first_name: true,
						last_name: true,
						pillars: true,
						roles: { select: { name: true } },
					},
				}),
				prisma.team
					.findMany({
						select: { id: true, name: true },
					})
					.catch(() => []),
				prisma.teamMember
					.findMany({
						where: { is_leader: true },
						select: { team_id: true, user_id: true },
					})
					.catch(() => []),
			]);

			const leaderUserIds = new Set(teamLeaders.map((m) => Number(m.user_id)));
			const teamLeaderByName = new Map<string, number>();
			const teamIdToName = new Map<number, string>(
				teams.map((t) => [Number(t.id), String(t.name)]),
			);
			for (const m of teamLeaders) {
				const tName = teamIdToName.get(Number(m.team_id));
				if (tName && !teamLeaderByName.has(tName)) {
					teamLeaderByName.set(tName, Number(m.user_id));
				}
			}

			const usersMap = new Map(
				users.map((u) => {
					const roleName = String(u.roles?.name || "");
					const fullName =
						`${u.first_name || ""} ${u.last_name || ""}`.trim() || "Nieznany";
					return [
						Number(u.id),
						{
							id: Number(u.id),
							name: fullName,
							role: roleName,
							roleLower: roleName.toLowerCase(),
						},
					];
				}),
			);

			const isCoord = (userId?: number | null) => {
				if (!userId) return false;
				if (leaderUserIds.has(Number(userId))) return true;
				const r = usersMap.get(Number(userId))?.roleLower || "";
				return (
					r.includes("coord") ||
					r.includes("koordynator") ||
					r.includes("leader") ||
					r.includes("lider")
				);
			};

			const tasks = (Array.isArray(rawTasks) ? rawTasks : [])
				.filter((t: any) => {
					const due = t.due_date || t.dueDate;
					if (!due || new Date(due) >= now) return false;

					const rawAssignees = Array.isArray(t.assignees) ? t.assignees : [];
					const assigneeIds: number[] = [];

					for (const a of rawAssignees) {
						const uid = Number(a.user_id ?? a.userId ?? 0);
						if (uid > 0 && !assigneeIds.includes(uid)) assigneeIds.push(uid);
					}

					const assignedTo = Number(t.assigned_to ?? t.assignedTo ?? 0) || null;
					if (assignedTo && !assigneeIds.includes(assignedTo)) {
						assigneeIds.push(assignedTo);
					}

					// Jeśli wszyscy przypisani mają status "done", zadanie nie jest zaległe
					if (rawAssignees.length > 0) {
						const allDone = rawAssignees.every(
							(a: any) => String(a.status) === "done",
						);
						if (allDone) return false;
					} else if (String(t.status) === "done") {
						return false;
					}

					const createdBy = Number(t.created_by ?? t.createdBy ?? 0) || null;
					const coordId =
						Number(t.coordinator_id ?? t.coordinatorId ?? 0) ||
						(t.assigned_type === "team" && t.assigned_group
							? teamLeaderByName.get(String(t.assigned_group)) || null
							: null);

					if (!isCoord(createdBy) && !isCoord(coordId)) return false;

					// Wykluczamy tylko zadania przypisane wyłącznie do zarządu/adminów
					if (assigneeIds.length > 0) {
						const hasMember = assigneeIds.some((uid) => {
							const r = usersMap.get(uid)?.roleLower || "";
							return !elevatedRoles.has(r);
						});
						if (!hasMember) return false;
					} else if (assignedTo) {
						const r = usersMap.get(assignedTo)?.roleLower || "";
						if (elevatedRoles.has(r)) return false;
					}

					return true;
				})
				.map((t: any) => {
					const due = t.due_date || t.dueDate;
					const createdBy = Number(t.created_by ?? t.createdBy ?? 0) || null;
					const coordId =
						Number(t.coordinator_id ?? t.coordinatorId ?? 0) ||
						(t.assigned_type === "team" && t.assigned_group
							? teamLeaderByName.get(String(t.assigned_group)) || null
							: null) ||
						createdBy;
					const assignedTo = Number(t.assigned_to ?? t.assignedTo ?? 0) || null;

					const rawAssignees = Array.isArray(t.assignees) ? t.assignees : [];
					const formattedAssignees = rawAssignees.map((a: any) => {
						const uid = Number(a.user_id ?? a.userId ?? 0);
						return {
							id: String(a.id ?? uid),
							userId: String(uid),
							userName: a.userName || usersMap.get(uid)?.name || "Nieznany",
							status: a.status || "todo",
						};
					});

					const doneAssignees = formattedAssignees.filter(
						(a: any) => a.status === "done",
					);
					const pendingAssignees = formattedAssignees.filter(
						(a: any) => a.status !== "done",
					);

					const coordUser = coordId ? usersMap.get(coordId) : undefined;
					const creatorUser = createdBy ? usersMap.get(createdBy) : undefined;
					const assigneeUser = assignedTo
						? usersMap.get(assignedTo)
						: undefined;

					const assignedToName =
						formattedAssignees.length > 1
							? `${formattedAssignees.length} osób (ukończyło: ${doneAssignees.length}/${formattedAssignees.length})`
							: formattedAssignees[0]?.userName ||
								assigneeUser?.name ||
								"Nieprzypisany";

					return {
						id: String(t.id),
						title: t.title,
						description: t.description || "",
						status:
							doneAssignees.length > 0 && pendingAssignees.length > 0
								? "in_progress"
								: t.status || "todo",
						priority: t.priority || "medium",
						dueDate: due,
						createdBy: createdBy ? String(createdBy) : "",
						createdByName: creatorUser?.name || "Nieznany",
						createdByRole: creatorUser?.role || "",
						coordinatorId: coordId ? String(coordId) : undefined,
						coordinatorName:
							coordUser?.name || creatorUser?.name || "Koordynator",
						assignedTo: assignedTo ? String(assignedTo) : "",
						assignedToName,
						assignedUsers: formattedAssignees.map((a: any) => a.userId),
						assignees: formattedAssignees,
						assignedType: t.assigned_type || "user",
						assignedGroup: t.assigned_group || "",
						pillar: t.pillar || "",
						remindersCount: Number(t.reminders_count ?? 0),
						lastRemindedAt: t.last_reminded_at || null,
						daysOverdue: Math.max(
							1,
							Math.ceil((now.getTime() - new Date(due).getTime()) / 86400000),
						),
					};
				});

			return res.json({ tasks });
		} catch (error) {
			logger.error("[ADMIN OVERDUE TASKS] Błąd:", error);
			return res.status(500).json({ error: "Błąd pobierania zaległych zadań" });
		}
	},
);
/* 5. Utworzenie nowego spotkania */
app.post("/api/attendance/meetings", authMiddleware, async (req: any, res) => {
	const access = await checkAttendanceAccess(req);
	if (!access.allowed) return res.status(403).json({ error: "Brak uprawnień" });

	try {
		const { pillarId, subteamId, title, meetingDate } = req.body;

		if (!pillarId || !title || !meetingDate) {
			return res.status(400).json({
				error: "pillarId, title i meetingDate są wymagane",
			});
		}

		const pillar = await prisma.attendancePillar.findUnique({
			where: { id: parseInt(pillarId) },
		});

		if (!pillar) return res.status(404).json({ error: "Filar nie istnieje" });

		if (!access.isAdminOrBoard && !access.leaderPillars.includes(pillar.name)) {
			return res.status(403).json({ error: "Brak uprawnień do tego filaru" });
		}

		// ⬇️⬇️⬇️ NOWE — walidacja subteam ⬇️⬇️⬇️
		let subteamIdInt: number | null = null;
		if (subteamId) {
			const subteam = await prisma.team.findUnique({
				where: { id: parseInt(subteamId) },
				select: { parent_id: true },
			});
			if (!subteam || subteam.parent_id !== pillar.teamId) {
				return res
					.status(400)
					.json({ error: "Podzespół nie należy do tego filaru" });
			}
			subteamIdInt = parseInt(subteamId);
		}

		const meeting = await prisma.attendanceMeeting.create({
			data: {
				pillarId: parseInt(pillarId),
				subteamId: subteamIdInt, // ⬅️ NOWE
				title: title.trim(),
				meetingDate: new Date(meetingDate),
				createdBy: access.userId,
			},
		});

		let membersAdded = 0;

		if (pillar.teamId) {
			const teamMembers = await prisma.teamMember.findMany({
				where: { team_id: pillar.teamId },
				select: { user_id: true },
			});

			if (teamMembers.length > 0) {
				await prisma.attendanceRecord.createMany({
					data: teamMembers.map((tm) => ({
						meetingId: meeting.id,
						userId: tm.user_id,
						status: "ABSENT" as const,
						isLate: false,
					})),
					skipDuplicates: true,
				});
				membersAdded = teamMembers.length;
			}
		}

		res.status(201).json({
			success: true,
			id: meeting.id,
			pillar_id: meeting.pillarId,
			subteam_id: meeting.subteamId, // ⬅️ NOWE
			title: meeting.title,
			meeting_date: meeting.meetingDate.toISOString().split("T")[0],
			records_created: membersAdded,
		});
	} catch (error) {
		logger.error("[ATTENDANCE] Błąd tworzenia spotkania:", error);
		res.status(500).json({ error: "Nie udało się utworzyć spotkania" });
	}
});

/* 6. Raport zbiorczy */
app.get(
	"/api/attendance/reports/summary",
	authMiddleware,
	async (req: any, res) => {
		const access = await checkAttendanceAccess(req);
		if (!access.allowed)
			return res.status(403).json({ error: "Brak uprawnień" });

		try {
			const months = Math.min(
				Math.max(parseInt((req.query.months as string) || "12", 10), 1),
				36,
			);

			const dateFrom = new Date();
			dateFrom.setMonth(dateFrom.getMonth() - months);

			const where: any = {
				meetingDate: { gte: dateFrom },
			};

			if (!access.isAdminOrBoard && access.leaderPillars.length > 0) {
				where.pillar = { name: { in: access.leaderPillars } };
			}

			const meetings = await prisma.attendanceMeeting.findMany({
				where,
				include: {
					pillar: { select: { id: true, name: true } },
					records: { select: { status: true, userId: true } },
				},
			});

			const byPillar: Record<
				number,
				{
					pillar_id: number;
					pillar_name: string;
					present: number;
					total: number;
					meetings_count: number;
					membersSet: Set<number>;
				}
			> = {};

			meetings.forEach((m) => {
				const pid = m.pillar.id;
				if (!byPillar[pid]) {
					byPillar[pid] = {
						pillar_id: pid,
						pillar_name: m.pillar.name,
						present: 0,
						total: 0,
						meetings_count: 0,
						membersSet: new Set(),
					};
				}
				byPillar[pid].meetings_count++;
				m.records.forEach((r) => {
					byPillar[pid].total++;
					if (r.status === "PRESENT") byPillar[pid].present++;
					byPillar[pid].membersSet.add(r.userId);
				});
			});

			const summary = Object.values(byPillar)
				.map((p) => ({
					pillar_id: p.pillar_id,
					pillar_name: p.pillar_name,
					pillar_label: pillarLabel(p.pillar_name),
					attendance_percentage:
						p.total > 0 ? Math.round((p.present / p.total) * 10000) / 100 : 0,
					meetings_count: p.meetings_count,
					members_count: p.membersSet.size,
				}))
				.sort((a, b) => b.attendance_percentage - a.attendance_percentage);

			res.json({ months, summary });
		} catch (error) {
			logger.error("[ATTENDANCE] Błąd raportu:", error);
			res.status(500).json({ error: "Nie udało się pobrać raportu" });
		}
	},
);
/* ═══════════════════════════════════════════════════════════
   PODZESPOŁY (subteams) — Filar Projektowy i inne
   ═══════════════════════════════════════════════════════════ */

/* 1. Lista podzespołów (opcjonalnie filtrowana po pillarId) */
app.get("/api/attendance/subteams", authMiddleware, async (req: any, res) => {
	const access = await checkAttendanceAccess(req);
	if (!access.allowed) return res.status(403).json({ error: "Brak uprawnień" });

	try {
		const { pillarId } = req.query;

		// Buduj filtr
		const where: any = {
			role: "Podzespół", // ⬅️ tylko teamy z rolą "Podzespół"
		};

		if (pillarId) {
			// Znajdź team_id filaru
			const pillar = await prisma.attendancePillar.findUnique({
				where: { id: parseInt(pillarId as string) },
				select: { teamId: true },
			});
			if (!pillar || !pillar.teamId) {
				return res.json({ subteams: [], total: 0 });
			}
			where.parent_id = pillar.teamId;
		}

		const subteams = await prisma.team.findMany({
			where,
			select: {
				id: true,
				name: true,
				description: true,
				parent_id: true,
				parent: { select: { id: true, name: true } },
				_count: {
					select: {
						meetings: true,
					},
				},
			},
			orderBy: { name: "asc" },
		});

		// Pobierz też liczbę spotkań per podzespół
		const mapped = await Promise.all(
			subteams.map(async (st) => {
				const meetingsCount = await prisma.attendanceMeeting.count({
					where: { subteamId: st.id },
				});
				return {
					id: st.id,
					name: st.name,
					description: st.description,
					pillar_id: st.parent?.id ?? null,
					pillar_name: st.parent?.name ?? null,
					meetings_count: meetingsCount,
				};
			}),
		);

		res.json({ subteams: mapped, total: mapped.length });
	} catch (error) {
		logger.error("[ATTENDANCE] Błąd subteams:", error);
		res.status(500).json({ error: "Nie udało się pobrać podzespołów" });
	}
});

/* 2. Utworzenie podzespołu (tylko admin/board) */
app.post("/api/attendance/subteams", authMiddleware, async (req: any, res) => {
	const access = await checkAttendanceAccess(req);
	if (!access.allowed) return res.status(403).json({ error: "Brak uprawnień" });
	if (!access.isAdminOrBoard) {
		return res.status(403).json({ error: "Tylko admin/zarząd" });
	}

	try {
		const { pillarId, name, description } = req.body;
		if (!pillarId || !name) {
			return res.status(400).json({ error: "pillarId i name są wymagane" });
		}

		const pillar = await prisma.attendancePillar.findUnique({
			where: { id: parseInt(pillarId) },
			select: { teamId: true },
		});
		if (!pillar || !pillar.teamId) {
			return res.status(404).json({ error: "Filar nie ma teamu" });
		}

		const subteam = await prisma.team.create({
			data: {
				name: name.trim(),
				role: "Podzespół",
				description: description?.trim() || null,
				parent_id: pillar.teamId,
				status: "active",
			},
		});

		res.status(201).json({
			id: subteam.id,
			name: subteam.name,
			description: subteam.description,
			pillar_id: pillar.teamId,
		});
	} catch (error) {
		logger.error("[ATTENDANCE] Błąd tworzenia podzespołu:", error);
		res.status(500).json({ error: "Nie udało się utworzyć podzespołu" });
	}
});

/* 3. Edycja podzespołu (tylko admin/board) */
app.put(
	"/api/attendance/subteams/:id",
	authMiddleware,
	async (req: any, res) => {
		const access = await checkAttendanceAccess(req);
		if (!access.allowed)
			return res.status(403).json({ error: "Brak uprawnień" });
		if (!access.isAdminOrBoard) {
			return res.status(403).json({ error: "Tylko admin/zarząd" });
		}

		try {
			const id = parseInt(req.params.id);
			if (isNaN(id)) return res.status(400).json({ error: "Nieprawidłowe ID" });

			const { name, description } = req.body;

			const subteam = await prisma.team.update({
				where: { id },
				data: {
					...(name && { name: name.trim() }),
					...(description !== undefined && {
						description: description?.trim() || null,
					}),
				},
			});

			res.json({
				id: subteam.id,
				name: subteam.name,
				description: subteam.description,
			});
		} catch (error) {
			logger.error("[ATTENDANCE] Błąd edycji podzespołu:", error);
			res.status(500).json({ error: "Nie udało się zapisać" });
		}
	},
);

/* 4. Usunięcie podzespołu (tylko admin/board) */
app.delete(
	"/api/attendance/subteams/:id",
	authMiddleware,
	async (req: any, res) => {
		const access = await checkAttendanceAccess(req);
		if (!access.allowed)
			return res.status(403).json({ error: "Brak uprawnień" });
		if (!access.isAdminOrBoard) {
			return res.status(403).json({ error: "Tylko admin/zarząd" });
		}

		try {
			const id = parseInt(req.params.id);
			if (isNaN(id)) return res.status(400).json({ error: "Nieprawidłowe ID" });

			// Sprawdź czy są spotkania powiązane
			const meetingsCount = await prisma.attendanceMeeting.count({
				where: { subteamId: id },
			});
			if (meetingsCount > 0) {
				return res.status(400).json({
					error: `Nie można usunąć — ${meetingsCount} spotkań powiązanych`,
				});
			}

			await prisma.team.delete({ where: { id } });
			res.json({ success: true });
		} catch (error) {
			logger.error("[ATTENDANCE] Błąd usuwania podzespołu:", error);
			res.status(500).json({ error: "Nie udało się usunąć" });
		}
	},
);

/* 5. Przypisanie podzespołu do spotkania */
app.put(
	"/api/attendance/meetings/:id/subteam",
	authMiddleware,
	async (req: any, res) => {
		const access = await checkAttendanceAccess(req);
		if (!access.allowed)
			return res.status(403).json({ error: "Brak uprawnień" });

		try {
			const meetingId = parseInt(req.params.id);
			if (isNaN(meetingId))
				return res.status(400).json({ error: "Nieprawidłowe ID" });

			const { subteamId } = req.body; // null = usuń przypisanie

			const meeting = await prisma.attendanceMeeting.findUnique({
				where: { id: meetingId },
				include: { pillar: { select: { name: true } } },
			});
			if (!meeting)
				return res.status(404).json({ error: "Nie znaleziono spotkania" });

			if (
				!access.isAdminOrBoard &&
				!access.leaderPillars.includes(meeting.pillar.name)
			) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			// Walidacja: subteam musi należeć do tego samego filaru
			if (subteamId) {
				const pillar = await prisma.attendancePillar.findUnique({
					where: { id: meeting.pillarId },
					select: { teamId: true },
				});
				const subteam = await prisma.team.findUnique({
					where: { id: parseInt(subteamId) },
					select: { parent_id: true },
				});
				if (!subteam || !pillar || subteam.parent_id !== pillar.teamId) {
					return res
						.status(400)
						.json({ error: "Podzespół nie należy do tego filaru" });
				}
			}

			const updated = await prisma.attendanceMeeting.update({
				where: { id: meetingId },
				data: { subteamId: subteamId ? parseInt(subteamId) : null },
			});

			res.json({
				success: true,
				meeting_id: updated.id,
				subteam_id: updated.subteamId,
			});
		} catch (error) {
			logger.error("[ATTENDANCE] Błąd przypisania podzespołu:", error);
			res.status(500).json({ error: "Nie udało się zapisać" });
		}
	},
);
// Publiczny — frontend sprawdza stan
app.get("/api/status/maintenance", async (_req, res) => {
	try {
		const setting = await prisma.appSetting.findUnique({
			where: { key: "maintenance" },
		});
		res.json({ enabled: setting?.value === "true" });
	} catch {
		res.json({ enabled: false });
	}
});
app.get("/api/__routes", (_req, res) => {
	const routes: string[] = [];
	const walk = (stack: any[], prefix = "") => {
		stack.forEach((layer: any) => {
			if (layer.route) {
				const methods = Object.keys(layer.route.methods)
					.join(",")
					.toUpperCase();
				routes.push(`${methods} ${prefix}${layer.route.path}`);
			} else if (layer.name === "router" && layer.handle?.stack) {
				const match = layer.regexp?.toString().match(/\\\/([^\\]+)/);
				const sub = match ? `/${match[1]}` : "";
				walk(layer.handle.stack, prefix + sub);
			}
		});
	};
	walk((app as any)._router.stack);
	res.json({
		total: routes.length,
		routes: routes.filter((r) => r.includes("newsletter") || r.includes("__")),
	});
});
// Admin — przełącza
app.put("/api/admin/maintenance", authMiddleware, async (req: any, res) => {
	try {
		if (req.user?.role !== "admin") {
			return res.status(403).json({ error: "Brak uprawnień" });
		}
		const { enabled } = req.body;
		await prisma.appSetting.upsert({
			where: { key: "maintenance" },
			update: { value: String(!!enabled) },
			create: { key: "maintenance", value: String(!!enabled) },
		});
		logger.info(
			`[MAINTENANCE] ${enabled ? "WŁĄCZONY" : "WYŁĄCZONY"} przez ${req.user.email}`,
		);
		res.json({ success: true, enabled: !!enabled });
	} catch (error) {
		logger.error("[MAINTENANCE] Błąd:", error);
		res.status(500).json({ error: "Nie udało się zmienić trybu" });
	}
});
const server = app.listen(Number(port) || 3000, () => {
	console.log(`Serwer uruchomiony na porcie ${port}`);
	verifyMailer();
});

server.on("error", (err) => {
	console.error("[SERVER LISTEN ERROR]", err);
});

process.on("unhandledRejection", (reason) => {
	console.error("[UNHANDLED REJECTION]", reason);
});

process.on("uncaughtException", (err) => {
	console.error("[UNCAUGHT EXCEPTION]", err);
});
