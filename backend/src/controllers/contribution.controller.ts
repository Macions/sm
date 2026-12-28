import { Request, Response } from "express";
import { PrismaClient } from "@prisma/client";
import { logger } from "../utils/logger";
import { pathToFileURL } from "url";
import mysql from "mysql2/promise";
import fs from "fs";
import path from "path";

const prisma = new PrismaClient();

interface HistoryRow {
	month: number;
	year: number;
	amount: number;
	payment_date: Date | string;
	assigned_months: number;
	title?: string;
	status: "paid" | "pending";
	description: string;
}

interface AuthRequest extends Request {
	user?: {
		id: number;
		email: string;
		role: string;
		first_name?: string;
		last_name?: string;
	};
}

interface PaymentInput {
	id?: number;
	amount: number;
	paymentDate: Date;
	assignedMonths: number;
	title: string;
}

interface PaymentSummary {
	id?: number;
	amount: number;
	paymentDate: string;
	assignedMonths: number;
	title: string;
}

interface ContributionAuditEntry {
	id: string;
	legitymacja: number;
	fromMonths: string[];
	toMonths: string[];
	reason: string;
	changedById: number;
	changedByEmail: string;
	changedByName: string;
	changedByRole: string;
	changedAt: string;
}

interface ContributionOverrideRecord {
	legitymacja: number;
	coveredMonths: string[];
	updatedAt: string;
	updatedBy: string;
	lastReason: string;
}

interface OverridesStore {
	overrides: Record<string, ContributionOverrideRecord>;
	auditLog: ContributionAuditEntry[];
}

interface LearnedPatternStore {
	updatedAt: string;
	globalMonthlyRate: number;
	memberRates: Record<string, number>;
	titleTemplates: Record<
		string,
		{
			count: number;
			avgMonths: number;
			sample: string;
			mode: "explicit" | "forward" | "fifo";
		}
	>;
}

const PATTERN_STORE_PATH = path.resolve(
	process.cwd(),
	"storage",
	"payment-patterns.json",
);

const OVERRIDES_STORE_PATH = path.resolve(
	process.cwd(),
	"storage",
	"contribution-overrides.json",
);

let memoryPatternStore: LearnedPatternStore = {
	updatedAt: new Date(0).toISOString(),
	globalMonthlyRate: 10,
	memberRates: {},
	titleTemplates: {},
};

const CONTRIBUTIONS_DB_CONFIG = {
	host: process.env.CONTRIBUTIONS_DB_HOST || "127.0.0.1",
	user: process.env.CONTRIBUTIONS_DB_USER || "",
	password: process.env.CONTRIBUTIONS_DB_PASSWORD || "",
	database: process.env.CONTRIBUTIONS_DB_NAME || "SM",
	port: parseInt(process.env.CONTRIBUTIONS_DB_PORT || "3306", 10),
	dateStrings: true,
};

const TEAMS_DB_CONFIG = {
	host:
		process.env.TEAMS_DB_HOST ||
		process.env.DB_HOST ||
		process.env.CONTRIBUTIONS_DB_HOST ||
		"127.0.0.1",
	user:
		process.env.TEAMS_DB_USER ||
		process.env.DB_USER ||
		process.env.CONTRIBUTIONS_DB_USER ||
		"",
	password:
		process.env.TEAMS_DB_PASSWORD ||
		process.env.DB_PASSWORD ||
		process.env.CONTRIBUTIONS_DB_PASSWORD ||
		"",
	database: process.env.TEAMS_DB_NAME || process.env.DB_NAME || "sm",
	port: parseInt(
		process.env.TEAMS_DB_PORT ||
			process.env.DB_PORT ||
			process.env.CONTRIBUTIONS_DB_PORT ||
			"3306",
		10,
	),
	dateStrings: true,
};

const ADMIN_OR_BOARD_ROLES = new Set(["admin", "board", "zarząd", "zarzad"]);

function isAdminOrBoardRole(role?: string): boolean {
	if (!role) return false;
	return ADMIN_OR_BOARD_ROLES.has(role.trim().toLowerCase());
}

const AUDIT_CACHE_TTL_MS = 60_000;
const auditCommitteeCache = new Map<
	number,
	{ value: boolean; expiresAt: number }
>();
async function isAuditCommitteeMember(userId?: number): Promise<boolean> {
	const numericId = Number(userId);
	logger.info("[AuditTrace] START", {
		rawUserId: userId,
		numericId,
		cacheSize: auditCommitteeCache.size,
		cacheKeys: Array.from(auditCommitteeCache.keys()),
		envSnapshot: {
			TEAMS_DB_HOST: process.env.TEAMS_DB_HOST,
			TEAMS_DB_PORT: process.env.TEAMS_DB_PORT,
			TEAMS_DB_USER: process.env.TEAMS_DB_USER,
			TEAMS_DB_NAME: process.env.TEAMS_DB_NAME,
			DB_HOST: process.env.DB_HOST,
			DB_PORT: process.env.DB_PORT,
			DB_USER: process.env.DB_USER,
			DB_NAME: process.env.DB_NAME,
			CONTRIBUTIONS_DB_HOST: process.env.CONTRIBUTIONS_DB_HOST,
			CONTRIBUTIONS_DB_PORT: process.env.CONTRIBUTIONS_DB_PORT,
			CONTRIBUTIONS_DB_NAME: process.env.CONTRIBUTIONS_DB_NAME,
		},
		TEAMS_DB_CONFIG: {
			...TEAMS_DB_CONFIG,
			password: TEAMS_DB_CONFIG.password ? "***SET***" : "***EMPTY***",
		},
	});

	if (!Number.isInteger(numericId) || numericId <= 0) {
		logger.warn("[AuditTrace] INVALID_USER_ID", { userId, numericId });
		return false;
	}

	const now = Date.now();
	const cached = auditCommitteeCache.get(numericId);
	if (cached && cached.expiresAt > now) {
		logger.info("[AuditTrace] CACHE_HIT", {
			numericId,
			cachedValue: cached.value,
			ttlLeftMs: cached.expiresAt - now,
		});
		return cached.value;
	}

	let connection: mysql.Connection | null = null;
	try {
		connection = await mysql.createConnection(TEAMS_DB_CONFIG);
		logger.info("[AuditTrace] CONNECTED", {
			threadId: connection.threadId,
			host: TEAMS_DB_CONFIG.host,
			port: TEAMS_DB_CONFIG.port,
			database: TEAMS_DB_CONFIG.database,
		});

		const [dbCheck] = await connection.execute(
			"SELECT DATABASE() AS currentDb, @@port AS serverPort, @@hostname AS serverHost",
		);
		logger.info("[AuditTrace] DB_IDENTITY", { dbCheck });

		const [allTeamsForUser] = await connection.execute(
			`
			SELECT tm.id, tm.team_id, tm.user_id, tm.role, t.name, t.status
			FROM team_members tm
			LEFT JOIN teams t ON t.id = tm.team_id
			WHERE tm.user_id = ?
			`,
			[numericId],
		);
		logger.info("[AuditTrace] ALL_TEAMS_FOR_USER", { allTeamsForUser });

		const [rows] = await connection.execute(
			`
			SELECT tm.team_id, tm.user_id, t.name, t.status
			FROM team_members tm
			INNER JOIN teams t ON t.id = tm.team_id
			WHERE tm.user_id = ?
			  AND (t.id = 5 OR LOWER(t.name) LIKE '%komisja rewizyjna%')
			  AND (t.status IS NULL OR LOWER(t.status) = 'active')
			`,
			[numericId],
		);
		logger.info("[AuditTrace] AUDIT_ROWS", { rows });

		const isMember = Array.isArray(rows) && rows.length > 0;
		auditCommitteeCache.set(numericId, {
			value: isMember,
			expiresAt: now + AUDIT_CACHE_TTL_MS,
		});
		logger.info("[AuditTrace] RESULT", { numericId, isMember });
		return isMember;
	} catch (err: any) {
		logger.error("[AuditTrace] MYSQL_ERROR", {
			numericId,
			code: err?.code,
			errno: err?.errno,
			sqlState: err?.sqlState,
			sqlMessage: err?.sqlMessage,
			message: err?.message,
			stack: err?.stack,
		});
		return false;
	} finally {
		if (connection) {
			await connection
				.end()
				.catch((e) => logger.warn("[AuditTrace] CLOSE_ERROR", e));
		}
	}
}

async function hasPrivilegedContributionAccess(user?: {
	id?: number;
	role?: string;
}): Promise<boolean> {
	if (!user) return false;
	if (isAdminOrBoardRole(user.role)) return true;
	return isAuditCommitteeMember(user.id);
}

function getSingleParam(param: string | string[] | undefined): string {
	if (Array.isArray(param)) return param[0] || "";
	return param || "";
}

function resolveTargetUserId(
	rawParam: string | string[] | undefined,
	currentUserId: number,
): number | null {
	const rawUserId = getSingleParam(rawParam);
	if (rawUserId === "me" || !rawUserId) return currentUserId;
	const parsed = Number(rawUserId);
	return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function extractLegitymacjaFromFormData(formData: unknown): number | null {
	if (!formData || typeof formData !== "object") return null;
	const data = formData as Record<string, unknown>;
	const raw =
		data.legitymacja ?? data.memberNumber ?? data.member_number ?? null;
	if (raw === null || raw === undefined) return null;
	const digits = String(raw).replace(/\D+/g, "");
	if (!digits) return null;
	const num = Number(digits);
	return Number.isSafeInteger(num) && num > 0 ? num : null;
}

const PL_MONTH_MAP: Record<string, number> = {
	styczen: 1,
	stycznia: 1,
	sty: 1,
	luty: 2,
	lutego: 2,
	lut: 2,
	marzec: 3,
	marca: 3,
	mar: 3,
	kwiecien: 4,
	kwietnia: 4,
	kwi: 4,
	maj: 5,
	maja: 5,
	czerwiec: 6,
	czerwca: 6,
	cze: 6,
	lipiec: 7,
	lipca: 7,
	lip: 7,
	sierpien: 8,
	sierpnia: 8,
	sie: 8,
	wrzesien: 9,
	wrzesnia: 9,
	wrz: 9,
	pazdziernik: 10,
	pazdziernika: 10,
	paz: 10,
	listopad: 11,
	listopada: 11,
	lis: 11,
	grudzien: 12,
	grudnia: 12,
	gru: 12,
};

function normalizePl(input: string): string {
	return input
		.toLowerCase()
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.replace(/ł/g, "l");
}

function normalizeTemplateSignature(title: string): string {
	return normalizePl(title || "")
		.replace(/\b\d{4}\b/g, "{YEAR}")
		.replace(/\b\d+(?:[.,]\d+)?\b/g, "{NUM}")
		.replace(/[^a-z{}]+/g, " ")
		.trim()
		.slice(0, 120);
}

function median(values: number[]): number | null {
	if (!values.length) return null;
	const sorted = [...values].sort((a, b) => a - b);
	const mid = Math.floor(sorted.length / 2);
	return sorted.length % 2 === 0
		? (sorted[mid - 1] + sorted[mid]) / 2
		: sorted[mid];
}

function normalizeMonthList(months: unknown): string[] {
	if (!Array.isArray(months)) return [];
	const valid = new Set<string>();
	for (const item of months) {
		const s = String(item || "").trim();
		if (/^(20\d{2})-(0[1-9]|1[0-2])$/.test(s)) {
			valid.add(s);
		}
	}
	return Array.from(valid).sort();
}

function parseMonthKeyFromStr(ym: string): number | null {
	const m = ym.match(/^(20\d{2})-(0[1-9]|1[0-2])$/);
	if (!m) return null;
	return Number(m[1]) * 12 + (Number(m[2]) - 1);
}

function loadPatternStore(): LearnedPatternStore {
	try {
		if (fs.existsSync(PATTERN_STORE_PATH)) {
			const raw = fs.readFileSync(PATTERN_STORE_PATH, "utf8");
			const parsed = JSON.parse(raw) as LearnedPatternStore;
			if (parsed && typeof parsed === "object") {
				memoryPatternStore = {
					updatedAt: parsed.updatedAt || new Date(0).toISOString(),
					globalMonthlyRate: Number(parsed.globalMonthlyRate) || 10,
					memberRates: parsed.memberRates || {},
					titleTemplates: parsed.titleTemplates || {},
				};
			}
		}
	} catch (err) {
		logger.warn("[Contribution] Nie udało się wczytać wzorców:", err);
	}
	return memoryPatternStore;
}

function persistPatternStore(store: LearnedPatternStore): void {
	memoryPatternStore = store;
	try {
		fs.mkdirSync(path.dirname(PATTERN_STORE_PATH), { recursive: true });
		fs.writeFileSync(
			PATTERN_STORE_PATH,
			JSON.stringify(store, null, 2),
			"utf8",
		);
	} catch (err) {
		logger.warn("[Contribution] Nie udało się zapisać wzorców:", err);
	}
}

function loadOverridesStore(): OverridesStore {
	try {
		if (fs.existsSync(OVERRIDES_STORE_PATH)) {
			const raw = fs.readFileSync(OVERRIDES_STORE_PATH, "utf8");
			const parsed = JSON.parse(raw) as OverridesStore;
			return {
				overrides: parsed?.overrides || {},
				auditLog: Array.isArray(parsed?.auditLog) ? parsed.auditLog : [],
			};
		}
	} catch (err) {
		logger.warn("[Contribution] Nie udało się wczytać nadpisań:", err);
	}
	return { overrides: {}, auditLog: [] };
}

function persistOverridesStore(store: OverridesStore): void {
	fs.mkdirSync(path.dirname(OVERRIDES_STORE_PATH), { recursive: true });
	fs.writeFileSync(
		OVERRIDES_STORE_PATH,
		JSON.stringify(store, null, 2),
		"utf8",
	);
}

function parseDateSafe(dateInput: Date | string): Date | null {
	if (dateInput instanceof Date) {
		return Number.isNaN(dateInput.getTime()) ? null : dateInput;
	}
	const raw = String(dateInput || "").trim();
	if (!raw) return null;

	const isoDate = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
	if (isoDate) {
		const dt = new Date(
			Date.UTC(
				Number(isoDate[1]),
				Number(isoDate[2]) - 1,
				Number(isoDate[3]),
				12,
				0,
				0,
			),
		);
		return Number.isNaN(dt.getTime()) ? null : dt;
	}

	const dt = new Date(raw);
	if (Number.isNaN(dt.getTime())) return null;
	if (dt.getUTCHours() >= 22) {
		return new Date(dt.getTime() + 3 * 60 * 60 * 1000);
	}
	return dt;
}

function parseDateOnlyToMonthKey(dateInput: Date | string): number | null {
	if (typeof dateInput === "string") {
		const isoDate = dateInput.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
		if (isoDate) {
			return Number(isoDate[1]) * 12 + (Number(isoDate[2]) - 1);
		}
	}

	const d = parseDateSafe(dateInput);
	if (!d) return null;
	return d.getUTCFullYear() * 12 + d.getUTCMonth();
}

function toMonthKey(dateInput: Date | string): number | null {
	return parseDateOnlyToMonthKey(dateInput);
}

function formatMonthKey(key: number | null): string | null {
	if (key === null) return null;
	const year = Math.floor(key / 12);
	const month = String((key % 12) + 1).padStart(2, "0");
	return `${year}-${month}`;
}

function getMonthName(month: number): string {
	const names = [
		"Styczeń",
		"Luty",
		"Marzec",
		"Kwiecień",
		"Maj",
		"Czerwiec",
		"Lipiec",
		"Sierpień",
		"Wrzesień",
		"Październik",
		"Listopad",
		"Grudzień",
	];
	return names[(month - 1 + 12) % 12] || "";
}

function parseSuspendedKeys(raw: unknown): Set<number> {
	const set = new Set<number>();
	if (!raw) return set;
	const text = String(raw);
	const matches = text.matchAll(/\b(20\d{2})[-/.](0?[1-9]|1[0-2])\b/g);
	for (const m of matches) {
		const y = Number(m[1]);
		const mo = Number(m[2]);
		set.add(y * 12 + (mo - 1));
	}
	return set;
}

function extractExplicitMonthKeys(
	title: string,
	paymentDate: Date,
): number[] | null {
	const clean = normalizePl(title || "");
	if (!clean) return null;

	const fallbackKey = toMonthKey(paymentDate) ?? 0;
	const payMonth = (fallbackKey % 12) + 1;
	const payYear = Math.floor(fallbackKey / 12);
	const yearMatch = clean.match(/\b(20\d{2})\b/);
	const year = yearMatch ? Number(yearMatch[1]) : payYear;
	const keys = new Set<number>();

	const monthNamesOnly = Object.keys(PL_MONTH_MAP).join("|");
	const wordRangeRegex = new RegExp(
		`\\b(${monthNamesOnly})\\s*[-–—]+\\s*(${monthNamesOnly})\\b`,
		"g",
	);

	let matchedWordRange = false;
	for (const m of clean.matchAll(wordRangeRegex)) {
		const startM = PL_MONTH_MAP[m[1]];
		const endM = PL_MONTH_MAP[m[2]];
		if (!startM || !endM) continue;

		matchedWordRange = true;
		let startYear = yearMatch ? Number(yearMatch[1]) : payYear;
		if (!yearMatch && startM < payMonth - 2 && payMonth >= 10) {
			startYear = payYear + 1;
		}

		let cursorKey = startYear * 12 + (startM - 1);
		const endYear = endM < startM ? startYear + 1 : startYear;
		const endKey = endYear * 12 + (endM - 1);

		let guard = 0;
		while (cursorKey <= endKey && guard < 18) {
			keys.add(cursorKey);
			cursorKey++;
			guard++;
		}
	}

	if (!matchedWordRange) {
		for (const [token, monthNum] of Object.entries(PL_MONTH_MAP)) {
			if (new RegExp(`\\b${token}\\b`).test(clean)) {
				keys.add(year * 12 + (monthNum - 1));
			}
		}
	}

	for (const m of clean.matchAll(
		/\b(0?[1-9]|1[0-2])\s*[-–/]\s*(0?[1-9]|1[0-2])\s*[/.-]?\s*(20\d{2})?\b/g,
	)) {
		const startM = Number(m[1]);
		const endM = Number(m[2]);
		const rYear = m[3] ? Number(m[3]) : year;
		if (startM <= endM) {
			for (let mo = startM; mo <= endM; mo++) {
				keys.add(rYear * 12 + (mo - 1));
			}
		}
	}

	for (const m of clean.matchAll(/\b(20\d{2})[-/.](0?[1-9]|1[0-2])\b/g)) {
		keys.add(Number(m[1]) * 12 + (Number(m[2]) - 1));
	}
	for (const m of clean.matchAll(/\b(0?[1-9]|1[0-2])[-/.](20\d{2})\b/g)) {
		keys.add(Number(m[2]) * 12 + (Number(m[1]) - 1));
	}

	for (const m of clean.matchAll(/\b(?:q([1-4])|(i|ii|iii|iv)\s*kw)\b/g)) {
		const qMap: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4 };
		const q = m[1] ? Number(m[1]) : qMap[m[2]];
		const startM = (q - 1) * 3 + 1;
		for (let mo = startM; mo < startM + 3; mo++) {
			keys.add(year * 12 + (mo - 1));
		}
	}

	if (/\b(i\s*polrocze|1\s*polrocze|h1)\b/.test(clean)) {
		for (let mo = 1; mo <= 6; mo++) keys.add(year * 12 + (mo - 1));
	}
	if (/\b(ii\s*polrocze|2\s*polrocze|h2)\b/.test(clean)) {
		for (let mo = 7; mo <= 12; mo++) keys.add(year * 12 + (mo - 1));
	}

	if (
		yearMatch &&
		/\b(roczn|caly\s*rok|za\s*rok|rok\s*20\d{2})\b/.test(clean) &&
		keys.size === 0
	) {
		for (let mo = 1; mo <= 12; mo++) keys.add(year * 12 + (mo - 1));
	}

	if (keys.size === 0) return null;
	return Array.from(keys).sort((a, b) => a - b);
}

function estimateMonthsFromPayment(
	pay: PaymentInput,
	monthlyRate: number,
): { months: number; source: "explicit_count" | "amount_rate" | "assigned" } {
	const clean = normalizePl(pay.title || "");

	const countMatch = clean.match(
		/\b(?:na|za|przez)?\s*(\d{1,2})\s*(?:mies|m-c|m-ce|msc)\b/,
	);
	if (countMatch) {
		const n = Math.max(1, Math.min(24, Number(countMatch[1])));
		return { months: n, source: "explicit_count" };
	}

	if (monthlyRate > 0 && pay.amount > 0) {
		const ratio = pay.amount / monthlyRate;
		const rounded = Math.round(ratio);
		if (rounded >= 1 && rounded <= 24 && Math.abs(ratio - rounded) <= 0.18) {
			return { months: rounded, source: "amount_rate" };
		}
	}

	return {
		months: Math.max(1, Math.min(24, pay.assignedMonths || 1)),
		source: "assigned",
	};
}

function isExplicitlyForwardTitle(title: string): boolean {
	const clean = normalizePl(title || "");
	return /\b(z\s*gory|na\s*przod|na\s*zapas|z\s*wyprzedzeniem|awanse?m?|do\s*przodu)\b/.test(
		clean,
	);
}

function computeMemberCoverage(params: {
	leg: number;
	payments: PaymentInput[];
	payFrom: Date | string | null;
	suspendedUntil: Date | string | null;
	suspendedMonthsRaw: unknown;
	now: Date;
	globalMonthlyRate: number;
	patternStore: LearnedPatternStore;
	manualOverride?: ContributionOverrideRecord;
}) {
	const {
		leg,
		payments,
		payFrom,
		suspendedUntil,
		suspendedMonthsRaw,
		now,
		globalMonthlyRate,
		patternStore,
		manualOverride,
	} = params;

	const currentKey = now.getUTCFullYear() * 12 + now.getUTCMonth();
	const suspendedKeys = parseSuspendedKeys(suspendedMonthsRaw);

	const ratesFromMember: number[] = [];
	for (const p of payments) {
		if (p.amount > 0 && p.assignedMonths > 0) {
			const r = p.amount / p.assignedMonths;
			if (r >= 5 && r <= 500) ratesFromMember.push(r);
		}
	}
	const learnedMemberRate = patternStore.memberRates[String(leg)];
	const monthlyRate =
		median(ratesFromMember) ?? learnedMemberRate ?? globalMonthlyRate ?? 10;

	const payFromKey = payFrom ? parseDateOnlyToMonthKey(payFrom) : null;
	const windowStartKey =
		payFromKey !== null
			? Math.max(currentKey - 11, payFromKey)
			: currentKey - 11;

	const coveredKeys = new Set<number>();
	const explicitPayments: Array<{ pay: PaymentInput; keys: number[] }> = [];
	const implicitPayments: PaymentInput[] = [];

	let usedExplicit = false;
	let usedAdaptive = false;

	for (const pay of payments) {
		const explicitKeys = extractExplicitMonthKeys(pay.title, pay.paymentDate);
		if (explicitKeys && explicitKeys.length > 0) {
			explicitPayments.push({ pay, keys: explicitKeys });
			usedExplicit = true;
		} else {
			implicitPayments.push(pay);
		}
	}

	for (const item of explicitPayments) {
		for (const k of item.keys) {
			coveredKeys.add(k);
		}
	}

	const orderedImplicit = [...implicitPayments].sort(
		(a, b) => a.paymentDate.getTime() - b.paymentDate.getTime(),
	);

	for (const pay of orderedImplicit) {
		usedAdaptive = true;
		const { months: count } = estimateMonthsFromPayment(pay, monthlyRate);
		const sig = normalizeTemplateSignature(pay.title);
		const forwardHint =
			isExplicitlyForwardTitle(pay.title) ||
			patternStore.titleTemplates[sig]?.mode === "forward";

		let remaining = count;
		const payMonthKey = toMonthKey(pay.paymentDate) ?? currentKey;

		if (!forwardHint) {
			for (let k = windowStartKey; k <= currentKey && remaining > 0; k++) {
				if (suspendedKeys.has(k)) continue;
				if (!coveredKeys.has(k)) {
					coveredKeys.add(k);
					remaining--;
				}
			}
		}

		const existingMax =
			coveredKeys.size > 0 ? Math.max(...Array.from(coveredKeys)) : null;
		let cursor =
			existingMax !== null
				? Math.max(payMonthKey, existingMax + 1)
				: payMonthKey;

		while (remaining > 0) {
			if (!suspendedKeys.has(cursor)) {
				coveredKeys.add(cursor);
				remaining--;
			}
			cursor++;
		}

		if (sig) {
			const prev = patternStore.titleTemplates[sig];
			const nextCount = (prev?.count || 0) + 1;
			const nextAvg = prev
				? (prev.avgMonths * prev.count + count) / nextCount
				: count;
			patternStore.titleTemplates[sig] = {
				count: nextCount,
				avgMonths: Number(nextAvg.toFixed(2)),
				sample: pay.title || sig,
				mode: forwardHint ? "forward" : "fifo",
			};
		}
	}

	const autoCoveredMonthsList = Array.from(coveredKeys)
		.sort((a, b) => a - b)
		.map((k) => formatMonthKey(k))
		.filter((x): x is string => Boolean(x));

	const effectiveKeys = new Set<number>();
	let isManualOverride = false;
	if (manualOverride) {
		isManualOverride = true;
		for (const ym of manualOverride.coveredMonths) {
			const k = parseMonthKeyFromStr(ym);
			if (k !== null) effectiveKeys.add(k);
		}
	} else {
		for (const k of coveredKeys) effectiveKeys.add(k);
	}

	const suspendedUntilDt = suspendedUntil
		? parseDateSafe(suspendedUntil)
		: null;
	const isSuspended =
		suspendedUntilDt !== null && suspendedUntilDt.getTime() >= now.getTime();
	const isCurrentPaid = effectiveKeys.has(currentKey);

	const maxKey =
		effectiveKeys.size > 0 ? Math.max(...Array.from(effectiveKeys)) : null;
	const coveredMonthsAhead =
		maxKey !== null ? Math.max(0, maxKey - currentKey) : 0;

	const gapKeys: number[] = [];
	if (!isSuspended) {
		for (let k = windowStartKey; k <= currentKey; k++) {
			if (suspendedKeys.has(k)) continue;
			if (!effectiveKeys.has(k)) gapKeys.push(k);
		}
	}

	const overdueMonthKeys = isCurrentPaid ? [] : gapKeys;
	const overdueMonths = overdueMonthKeys.length;

	const coveredMonthsList = Array.from(effectiveKeys)
		.sort((a, b) => a - b)
		.map((k) => formatMonthKey(k))
		.filter((x): x is string => Boolean(x));

	const overdueMonthsList = overdueMonthKeys
		.map((k) => formatMonthKey(k))
		.filter((x): x is string => Boolean(x));

	const historicalGapsList = gapKeys
		.map((k) => formatMonthKey(k))
		.filter((x): x is string => Boolean(x));

	const paymentsSummary: PaymentSummary[] = payments.map((p) => ({
		id: p.id,
		amount: p.amount,
		paymentDate: p.paymentDate.toISOString().slice(0, 10),
		assignedMonths: p.assignedMonths,
		title: p.title,
	}));

	const lastPay = payments[0] || null;

	return {
		isSuspended,
		isCurrentPaid,
		overdueMonths,
		overdueMonthsList,
		historicalGapsList,
		coveredUntil: formatMonthKey(maxKey),
		coveredMonthsAhead,
		coveredMonths: coveredMonthsList,
		autoCoveredMonths: autoCoveredMonthsList,
		isManualOverride,
		overrideReason: manualOverride?.lastReason || null,
		estimatedMonthlyRate: Number(monthlyRate.toFixed(2)),
		inferenceSource: isManualOverride
			? "manual_override"
			: usedExplicit && usedAdaptive
				? "mixed"
				: usedExplicit
					? "explicit"
					: "fifo_learned",
		lastPaymentDate: lastPay
			? lastPay.paymentDate.toISOString().slice(0, 10)
			: null,
		lastAmount: lastPay ? lastPay.amount : 0,
		lastAssignedMonths: lastPay ? lastPay.assignedMonths : 0,
		lastPaymentTitle: lastPay?.title || null,
		paymentsCount: payments.length,
		payments: paymentsSummary,
	};
}

export class ContributionController {
	async getMyContributionAccess(req: AuthRequest, res: Response) {
		try {
			const userId = req.user?.id;
			logger.info("[AuditTrace] ACCESS_REQ", {
				user: req.user,
				headersAuth: req.headers.authorization ? "PRESENT" : "MISSING",
			});

			if (!userId) {
				return res.status(401).json({ error: "Nieautoryzowany" });
			}

			const isAdminOrBoard = isAdminOrBoardRole(req.user?.role);
			const isAuditCommittee = await isAuditCommitteeMember(userId);
			const canViewAll = isAdminOrBoard || isAuditCommittee;

			logger.info("[AuditTrace] ACCESS_RES", {
				userId,
				role: req.user?.role,
				isAdminOrBoard,
				isAuditCommittee,
				canViewAll,
			});

			return res.json({
				canViewAll,
				isAdminOrBoard,
				isAuditCommittee,
			});
		} catch (error) {
			logger.error("[Contribution] Błąd sprawdzania uprawnień:", error);
			return res
				.status(500)
				.json({ error: "Nie udało się sprawdzić uprawnień" });
		}
	}

	async getMyContributionStats(req: AuthRequest, res: Response) {
		try {
			const userId = req.user?.id;
			if (!userId) {
				return res.status(401).json({ error: "Nieautoryzowany" });
			}

			const currentDate = new Date();
			const currentMonth = currentDate.getUTCMonth() + 1;
			const currentYear = currentDate.getUTCFullYear();

			const contributions = await prisma.contribution.findMany({
				where: { userId },
				orderBy: [{ year: "desc" }, { month: "desc" }],
			});

			const currentMonthContribution = contributions.find(
				(c) => c.month === currentMonth && c.year === currentYear,
			);

			const totalPaid = contributions
				.filter((c) => c.status === "PAID")
				.reduce((sum, c) => sum + c.amount, 0);

			const totalPending = contributions.filter(
				(c) => c.status === "PENDING",
			).length;

			const totalPaidCount = contributions.filter(
				(c) => c.status === "PAID",
			).length;

			const last12Months = [];
			for (let i = 0; i < 12; i++) {
				const date = new Date(Date.UTC(currentYear, currentMonth - 1 - i, 1));
				const month = date.getUTCMonth() + 1;
				const year = date.getUTCFullYear();

				const contribution = contributions.find(
					(c) => c.month === month && c.year === year,
				);

				last12Months.push({
					month,
					year,
					monthName: getMonthName(month),
					status: contribution?.status || "PENDING",
					amount: contribution?.amount || 0,
					paidAt: contribution?.paidAt || null,
				});
			}

			return res.json({
				currentMonth: {
					month: currentMonth,
					year: currentYear,
					monthName: getMonthName(currentMonth),
					status: currentMonthContribution?.status || "PENDING",
					amount: currentMonthContribution?.amount || 0,
					isPaid: currentMonthContribution?.status === "PAID",
					paidAt: currentMonthContribution?.paidAt || null,
				},
				summary: {
					totalPaid,
					totalPaidCount,
					totalPending,
					totalContributions: contributions.length,
				},
				history: last12Months,
			});
		} catch (error) {
			logger.error("[Contribution] Błąd pobierania statystyk:", error);
			return res
				.status(500)
				.json({ error: "Nie udało się pobrać statystyk składek" });
		}
	}

	async getOverdueContributions(req: AuthRequest, res: Response) {
		try {
			if (!(await hasPrivilegedContributionAccess(req.user))) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const currentDate = new Date();
			const currentMonth = currentDate.getUTCMonth() + 1;
			const currentYear = currentDate.getUTCFullYear();

			const overdueUsers = await prisma.user.findMany({
				where: {
					status: { in: ["active", "trial", "mentor"] },
					contributions: {
						some: {
							month: currentMonth,
							year: currentYear,
							status: "PENDING",
						},
					},
				},
				select: {
					id: true,
					first_name: true,
					last_name: true,
					email: true,
					team: true,
					status: true,
					contributions: {
						where: { month: currentMonth, year: currentYear },
						select: { amount: true, status: true, month: true, year: true },
					},
				},
			});

			return res.json({
				count: overdueUsers.length,
				users: overdueUsers,
			});
		} catch (error) {
			logger.error("[Contribution] Błąd pobierania zaległych:", error);
			return res
				.status(500)
				.json({ error: "Nie udało się pobrać zaległych składek" });
		}
	}

	async syncContributionsManual(req: AuthRequest, res: Response) {
		try {
			if (!(await hasPrivilegedContributionAccess(req.user))) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			auditCommitteeCache.clear();
			const candidates = [
				path.resolve(process.cwd(), "src/jobs/syncContributions.ts"),
				path.resolve(process.cwd(), "dist/jobs/syncContributions.js"),
			];
			const jobTarget = candidates.find((p) => fs.existsSync(p));
			if (!jobTarget) {
				throw new Error(
					`Nie znaleziono pliku syncContributions w: ${candidates.join(", ")}`,
				);
			}

			const syncMod = (await import(pathToFileURL(jobTarget).href)) as Record<
				string,
				unknown
			>;

			const candidateMod =
				syncMod?.default && typeof syncMod.default === "object"
					? (syncMod.default as Record<string, unknown>)
					: syncMod;

			const runSync =
				typeof syncMod.syncContributions === "function"
					? (syncMod.syncContributions as (opts?: {
							disconnectPrisma?: boolean;
						}) => Promise<void>)
					: typeof candidateMod.syncContributions === "function"
						? (candidateMod.syncContributions as (opts?: {
								disconnectPrisma?: boolean;
							}) => Promise<void>)
						: typeof syncMod.default === "function"
							? (syncMod.default as (opts?: {
									disconnectPrisma?: boolean;
								}) => Promise<void>)
							: null;

			if (!runSync) {
				logger.error("[Manual] Nie znaleziono funkcji syncContributions", {
					jobTarget,
					modKeys: Object.keys(syncMod || {}),
					defaultType: typeof syncMod?.default,
					defaultKeys:
						syncMod?.default && typeof syncMod.default === "object"
							? Object.keys(syncMod.default as object)
							: [],
				});
				throw new Error(
					`Brak wyeksportowanej funkcji syncContributions w ${jobTarget}`,
				);
			}

			runSync({ disconnectPrisma: false })
				.then(() => {
					logger.info("[Manual] Synchronizacja składek zakończona");
				})
				.catch((error: Error) => {
					logger.error("[Manual] Błąd synchronizacji składek:", error);
				});

			return res.json({
				message: "Synchronizacja składek rozpoczęta",
				status: "processing",
			});
		} catch (error) {
			logger.error("[Contribution] Błąd ręcznej synchronizacji:", error);
			return res
				.status(500)
				.json({ error: "Nie udało się uruchomić synchronizacji" });
		}
	}

	async getAllContributionsSummary(req: AuthRequest, res: Response) {
		try {
			if (!(await hasPrivilegedContributionAccess(req.user))) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const currentDate = new Date();
			const currentMonth = currentDate.getUTCMonth() + 1;
			const currentYear = currentDate.getUTCFullYear();

			const contributions = await prisma.contribution.findMany({
				where: { month: currentMonth, year: currentYear },
				select: { userId: true, status: true, amount: true },
			});

			const contributionMap: Record<
				number,
				{ status: string; amount: number }
			> = {};
			for (const c of contributions) {
				contributionMap[c.userId] = { status: c.status, amount: c.amount };
			}

			return res.json({
				month: currentMonth,
				year: currentYear,
				contributions: contributionMap,
			});
		} catch (error) {
			logger.error("[Contribution] Błąd pobierania wszystkich składek:", error);
			return res.status(500).json({ error: "Nie udało się pobrać składek" });
		}
	}

	async updateMemberCoveredMonths(req: AuthRequest, res: Response) {
		try {
			if (!(await hasPrivilegedContributionAccess(req.user))) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const leg = Number(getSingleParam(req.params.legitymacja));
			if (!Number.isInteger(leg) || leg <= 0) {
				return res
					.status(400)
					.json({ error: "Nieprawidłowy numer legitymacji" });
			}

			const reason = String(req.body?.reason || "").trim();
			if (reason.length < 3) {
				return res
					.status(400)
					.json({ error: "Podaj powód zmiany (min. 3 znaki)" });
			}

			const nextMonths = normalizeMonthList(req.body?.coveredMonths);
			const previousMonths = normalizeMonthList(req.body?.previousMonths);

			const store = loadOverridesStore();
			const key = String(leg);
			const existing = store.overrides[key];
			const fromMonths = existing ? existing.coveredMonths : previousMonths;

			const nowIso = new Date().toISOString();
			const actorName =
				`${req.user?.first_name || ""} ${req.user?.last_name || ""}`.trim() ||
				req.user?.email ||
				"System";

			const entry: ContributionAuditEntry = {
				id: `${leg}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
				legitymacja: leg,
				fromMonths,
				toMonths: nextMonths,
				reason,
				changedById: Number(req.user?.id || 0),
				changedByEmail: String(req.user?.email || ""),
				changedByName: actorName,
				changedByRole: String(req.user?.role || ""),
				changedAt: nowIso,
			};

			store.overrides[key] = {
				legitymacja: leg,
				coveredMonths: nextMonths,
				updatedAt: nowIso,
				updatedBy: actorName,
				lastReason: reason,
			};
			store.auditLog.unshift(entry);
			persistOverridesStore(store);

			logger.info(
				`[ContributionAudit] Leg #${leg} zmieniono miesiące przez ${actorName} (${req.user?.role}): [${fromMonths.join(", ")}] -> [${nextMonths.join(", ")}] | powód: ${reason}`,
			);

			return res.json({
				ok: true,
				override: store.overrides[key],
				auditEntry: entry,
				auditHistory: store.auditLog.filter((e) => e.legitymacja === leg),
			});
		} catch (error) {
			logger.error("[ContributionAudit] Błąd zapisu nadpisania:", error);
			return res
				.status(500)
				.json({ error: "Nie udało się zapisać zmiany miesięcy" });
		}
	}

	async getContributionsOverview(req: AuthRequest, res: Response) {
		try {
			if (!(await hasPrivilegedContributionAccess(req.user))) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const connection = await mysql.createConnection(CONTRIBUTIONS_DB_CONFIG);
			try {
				const [membersRaw] = await connection.execute(`
					SELECT
						Legitymacja,
						full_name,
						email,
						pay_from,
						suspended_until,
						suspended_months
					FROM members
					WHERE Legitymacja IS NOT NULL
					ORDER BY full_name ASC
				`);

				const [paymentsRaw] = await connection.execute(`
					SELECT
						id,
						member_legitymacja,
						amount,
						payment_date,
						assigned_months,
						COALESCE(title, '') AS title
					FROM payments
					WHERE blacklisted = 0
						AND amount > 0
						AND payment_date IS NOT NULL
					ORDER BY payment_date DESC, id DESC
				`);

				const paymentsByLeg = new Map<number, PaymentInput[]>();
				const allUnitRates: number[] = [];

				for (const p of (paymentsRaw as any[]) || []) {
					const leg = Number(p.member_legitymacja);
					const dt = parseDateSafe(p.payment_date);
					if (!dt) continue;
					const amount = Number(p.amount) || 0;
					const assignedMonths = Math.max(
						1,
						Math.min(24, Number(p.assigned_months) || 1),
					);
					const title = String(p.title || "").trim();

					if (amount > 0 && assignedMonths > 0) {
						const rate = amount / assignedMonths;
						if (rate >= 5 && rate <= 500) allUnitRates.push(rate);
					}

					const list = paymentsByLeg.get(leg) || [];
					list.push({
						id: Number(p.id) || undefined,
						amount,
						paymentDate: dt,
						assignedMonths,
						title,
					});
					paymentsByLeg.set(leg, list);
				}

				const patternStore = loadPatternStore();
				const overridesStore = loadOverridesStore();
				const globalMonthlyRate =
					median(allUnitRates) ?? patternStore.globalMonthlyRate ?? 10;
				patternStore.globalMonthlyRate = Number(globalMonthlyRate.toFixed(2));

				const now = new Date();

				const rows = ((membersRaw as any[]) || []).map((m) => {
					const leg = Number(m.Legitymacja);
					const pays = paymentsByLeg.get(leg) || [];

					const memberRates = pays
						.filter((p) => p.amount > 0 && p.assignedMonths > 0)
						.map((p) => p.amount / p.assignedMonths)
						.filter((r) => r >= 5 && r <= 500);
					const mRate = median(memberRates);
					if (mRate !== null) {
						patternStore.memberRates[String(leg)] = Number(mRate.toFixed(2));
					}

					const manualOverride = overridesStore.overrides[String(leg)];
					const auditHistory = overridesStore.auditLog.filter(
						(entry) => entry.legitymacja === leg,
					);

					const calc = computeMemberCoverage({
						leg,
						payments: pays,
						payFrom: m.pay_from,
						suspendedUntil: m.suspended_until,
						suspendedMonthsRaw: m.suspended_months,
						now,
						globalMonthlyRate,
						patternStore,
						manualOverride,
					});

					return {
						legitymacja: leg,
						fullName: m.full_name || "",
						email: m.email || "",
						status: calc.isSuspended
							? "SUSPENDED"
							: calc.isCurrentPaid
								? "PAID"
								: "PENDING",
						isCurrentPaid: calc.isCurrentPaid,
						overdueMonths: calc.overdueMonths,
						overdueMonthsList: calc.overdueMonthsList,
						historicalGapsList: calc.historicalGapsList,
						coveredUntil: calc.coveredUntil,
						coveredMonthsAhead: calc.coveredMonthsAhead,
						coveredMonths: calc.coveredMonths,
						autoCoveredMonths: calc.autoCoveredMonths,
						isManualOverride: calc.isManualOverride,
						overrideReason: calc.overrideReason,
						auditHistory,
						estimatedMonthlyRate: calc.estimatedMonthlyRate,
						inferenceSource: calc.inferenceSource,
						lastPaymentDate: calc.lastPaymentDate,
						lastAmount: calc.lastAmount,
						lastAssignedMonths: calc.lastAssignedMonths,
						lastPaymentTitle: calc.lastPaymentTitle,
						paymentsCount: calc.paymentsCount,
						payments: calc.payments,
					};
				});

				patternStore.updatedAt = now.toISOString();
				persistPatternStore(patternStore);

				if (req.query.format === "csv") {
					const header = [
						"legitymacja",
						"fullName",
						"email",
						"status",
						"overdueMonths",
						"overdueMonthsList",
						"historicalGapsList",
						"coveredUntil",
						"coveredMonthsAhead",
						"estimatedMonthlyRate",
						"inferenceSource",
						"lastPaymentDate",
						"lastAmount",
						"lastAssignedMonths",
						"lastPaymentTitle",
						"paymentsCount",
					].join(",");

					const csvLines = rows.map((r) =>
						[
							r.legitymacja,
							`"${String(r.fullName).replace(/"/g, '""')}"`,
							`"${String(r.email).replace(/"/g, '""')}"`,
							r.status,
							r.overdueMonths,
							`"${r.overdueMonthsList.join(" ")}"`,
							`"${r.historicalGapsList.join(" ")}"`,
							r.coveredUntil || "",
							r.coveredMonthsAhead,
							r.estimatedMonthlyRate,
							r.inferenceSource,
							r.lastPaymentDate || "",
							r.lastAmount,
							r.lastAssignedMonths,
							`"${String(r.lastPaymentTitle || "").replace(/"/g, '""')}"`,
							r.paymentsCount,
						].join(","),
					);

					res.setHeader("Content-Type", "text/csv; charset=utf-8");
					res.setHeader(
						"Content-Disposition",
						'attachment; filename="skladki-zbiorczo.csv"',
					);
					return res
						.status(200)
						.send("\uFEFF" + [header, ...csvLines].join("\n"));
				}

				return res.json({
					generatedAt: now.toISOString(),
					globalMonthlyRate: patternStore.globalMonthlyRate,
					learnedTemplatesCount: Object.keys(patternStore.titleTemplates)
						.length,
					total: rows.length,
					paid: rows.filter((r) => r.status === "PAID").length,
					pending: rows.filter((r) => r.status === "PENDING").length,
					suspended: rows.filter((r) => r.status === "SUSPENDED").length,
					rows,
				});
			} finally {
				await connection.end().catch(() => {});
			}
		} catch (error) {
			logger.error("[Contribution] Błąd zestawienia zbiorczego:", error);
			return res
				.status(500)
				.json({ error: "Nie udało się wygenerować zestawienia" });
		}
	}

	async getUserContributions(req: AuthRequest, res: Response) {
		try {
			const currentUserId = req.user?.id;
			if (!currentUserId) {
				return res.status(401).json({ error: "Nieautoryzowany" });
			}

			const targetId = resolveTargetUserId(req.params.userId, currentUserId);
			if (!targetId) {
				return res
					.status(400)
					.json({ error: "Nieprawidłowy identyfikator użytkownika" });
			}

			const isAuthorized =
				targetId === currentUserId ||
				(await hasPrivilegedContributionAccess(req.user));
			if (!isAuthorized) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const contributions = await prisma.contribution.findMany({
				where: { userId: targetId },
				orderBy: [{ year: "desc" }, { month: "desc" }],
			});

			return res.json(contributions);
		} catch (error) {
			logger.error(
				"[Contribution] Błąd pobierania składek użytkownika:",
				error,
			);
			return res
				.status(500)
				.json({ error: "Nie udało się pobrać składek użytkownika" });
		}
	}

	async addContribution(req: AuthRequest, res: Response) {
		try {
			if (!(await hasPrivilegedContributionAccess(req.user))) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const { userId, amount, month, year, status, paidAt } = req.body;
			const contribution = await prisma.contribution.create({
				data: {
					userId: Number(userId),
					amount: Number(amount),
					month: Number(month),
					year: Number(year),
					status: status || "PAID",
					paidAt: paidAt ? new Date(paidAt) : new Date(),
				},
			});

			return res.status(201).json(contribution);
		} catch (error) {
			logger.error("[Contribution] Błąd dodawania składki:", error);
			return res.status(500).json({ error: "Nie udało się dodać składki" });
		}
	}

	async updateContribution(req: AuthRequest, res: Response) {
		try {
			if (!(await hasPrivilegedContributionAccess(req.user))) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const id = getSingleParam(req.params.id);
			const { amount, status, paidAt } = req.body;

			const contribution = await prisma.contribution.update({
				where: { id },
				data: {
					...(amount !== undefined ? { amount: Number(amount) } : {}),
					...(status !== undefined ? { status } : {}),
					...(paidAt !== undefined
						? { paidAt: paidAt ? new Date(paidAt) : null }
						: {}),
				},
			});

			return res.json(contribution);
		} catch (error) {
			logger.error("[Contribution] Błąd aktualizacji składki:", error);
			return res
				.status(500)
				.json({ error: "Nie udało się zaktualizować składki" });
		}
	}

	async deleteContribution(req: AuthRequest, res: Response) {
		try {
			if (!(await hasPrivilegedContributionAccess(req.user))) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const id = getSingleParam(req.params.id);
			await prisma.contribution.delete({ where: { id } });
			return res.json({ deleted: true });
		} catch (error) {
			logger.error("[Contribution] Błąd usuwania składki:", error);
			return res.status(500).json({ error: "Nie udało się usunąć składki" });
		}
	}

	async getContributionHistory(req: AuthRequest, res: Response) {
		try {
			const currentUserId = req.user?.id;
			if (!currentUserId) {
				return res.status(401).json({ error: "Nieautoryzowany" });
			}

			const targetId = resolveTargetUserId(req.params.userId, currentUserId);
			if (!targetId) {
				return res
					.status(400)
					.json({ error: "Nieprawidłowy identyfikator użytkownika" });
			}

			const isAuthorized =
				targetId === currentUserId ||
				(await hasPrivilegedContributionAccess(req.user));
			if (!isAuthorized) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const user = await prisma.user.findUnique({
				where: { id: targetId },
				select: { id: true, email: true, form_data: true },
			});

			if (!user) {
				return res.status(404).json({ error: "Nie znaleziono użytkownika" });
			}

			const connection = await mysql.createConnection(CONTRIBUTIONS_DB_CONFIG);
			try {
				const legNumber = extractLegitymacjaFromFormData(user.form_data);
				const [rowsRaw] = legNumber
					? await connection.execute(
							`
							SELECT amount, payment_date, assigned_months, COALESCE(title, '') AS title
							FROM payments
							WHERE member_legitymacja = ?
								AND blacklisted = 0
								AND amount > 0
								AND payment_date IS NOT NULL
							ORDER BY payment_date DESC, id DESC
						`,
							[legNumber],
						)
					: await connection.execute(
							`
							SELECT p.amount, p.payment_date, p.assigned_months, COALESCE(p.title, '') AS title
							FROM payments p
							INNER JOIN members m ON m.Legitymacja = p.member_legitymacja
							WHERE LOWER(m.email) = LOWER(?)
								AND p.blacklisted = 0
								AND p.amount > 0
								AND p.payment_date IS NOT NULL
							ORDER BY p.payment_date DESC, p.id DESC
						`,
							[user.email],
						);

				const history: HistoryRow[] = ((rowsRaw as any[]) || []).map((p) => {
					const dt = parseDateSafe(p.payment_date) || new Date();
					return {
						month: dt.getUTCMonth() + 1,
						year: dt.getUTCFullYear(),
						amount: Number(p.amount) || 0,
						payment_date: dt.toISOString().slice(0, 10),
						assigned_months: Number(p.assigned_months) || 1,
						title: String(p.title || ""),
						status: "paid",
						description: String(p.title || "Składka członkowska"),
					};
				});

				return res.json({ history });
			} finally {
				await connection.end().catch(() => {});
			}
		} catch (error) {
			logger.error("[Contribution] Błąd historii wpłat:", error);
			return res
				.status(500)
				.json({ error: "Nie udało się pobrać historii wpłat" });
		}
	}

	async getCurrentContribution(req: AuthRequest, res: Response) {
		try {
			const currentUserId = req.user?.id;
			if (!currentUserId) {
				return res.status(401).json({ error: "Nieautoryzowany" });
			}

			const targetId = resolveTargetUserId(req.params.userId, currentUserId);
			if (!targetId) {
				return res
					.status(400)
					.json({ error: "Nieprawidłowy identyfikator użytkownika" });
			}

			const isAuthorized =
				targetId === currentUserId ||
				(await hasPrivilegedContributionAccess(req.user));
			if (!isAuthorized) {
				return res.status(403).json({ error: "Brak uprawnień" });
			}

			const user = await prisma.user.findUnique({
				where: { id: targetId },
				select: { id: true, email: true, form_data: true },
			});

			if (!user) {
				return res.status(404).json({ error: "Nie znaleziono użytkownika" });
			}

			const connection = await mysql.createConnection(CONTRIBUTIONS_DB_CONFIG);
			try {
				const legNumber = extractLegitymacjaFromFormData(user.form_data);
				const [memberRows] = legNumber
					? await connection.execute(
							`SELECT Legitymacja, pay_from, suspended_until, suspended_months FROM members WHERE Legitymacja = ? LIMIT 1`,
							[legNumber],
						)
					: await connection.execute(
							`SELECT Legitymacja, pay_from, suspended_until, suspended_months FROM members WHERE LOWER(email) = LOWER(?) LIMIT 1`,
							[user.email],
						);

				const member = (memberRows as any[])?.[0];
				if (!member) {
					return res.json({
						status: "pending",
						overdueMonths: 0,
						overdueMonthsList: [],
						historicalGapsList: [],
						coveredUntil: null,
						coveredMonths: [],
						lastPaymentTitle: null,
					});
				}

				const leg = Number(member.Legitymacja);
				const [paymentsRaw] = await connection.execute(
					`
					SELECT id, amount, payment_date, assigned_months, COALESCE(title, '') AS title
					FROM payments
					WHERE member_legitymacja = ?
						AND blacklisted = 0
						AND amount > 0
						AND payment_date IS NOT NULL
					ORDER BY payment_date DESC, id DESC
				`,
					[leg],
				);

				const pays: PaymentInput[] = ((paymentsRaw as any[]) || []).flatMap(
					(p) => {
						const dt = parseDateSafe(p.payment_date);
						if (!dt) return [];
						return [
							{
								id: Number(p.id) || undefined,
								amount: Number(p.amount) || 0,
								paymentDate: dt,
								assignedMonths: Math.max(
									1,
									Math.min(24, Number(p.assigned_months) || 1),
								),
								title: String(p.title || "").trim(),
							},
						];
					},
				);

				const patternStore = loadPatternStore();
				const overridesStore = loadOverridesStore();
				const calc = computeMemberCoverage({
					leg,
					payments: pays,
					payFrom: member.pay_from,
					suspendedUntil: member.suspended_until,
					suspendedMonthsRaw: member.suspended_months,
					now: new Date(),
					globalMonthlyRate: patternStore.globalMonthlyRate || 10,
					patternStore,
					manualOverride: overridesStore.overrides[String(leg)],
				});

				return res.json({
					status: calc.isSuspended
						? "suspended"
						: calc.isCurrentPaid
							? "paid"
							: "pending",
					overdueMonths: calc.overdueMonths,
					overdueMonthsList: calc.overdueMonthsList,
					historicalGapsList: calc.historicalGapsList,
					coveredUntil: calc.coveredUntil,
					coveredMonths: calc.coveredMonths,
					lastPaymentTitle: calc.lastPaymentTitle,
					estimatedMonthlyRate: calc.estimatedMonthlyRate,
				});
			} finally {
				await connection.end().catch(() => {});
			}
		} catch (error) {
			logger.error("[Contribution] Błąd bieżącej składki:", error);
			return res
				.status(500)
				.json({ error: "Nie udało się pobrać bieżącej składki" });
		}
	}
}
