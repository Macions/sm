import React, { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import {
	AlertCircle,
	ArrowUpDown,
	Calendar,
	Check,
	CheckCircle,
	Clock,
	Download,
	Edit,
	Eye,
	FileSpreadsheet,
	Flame,
	Grid,
	List,
	Lock,
	Plus,
	RefreshCw,
	Search,
	ShieldCheck,
	Trash2,
	Users,
	Wallet,
	X,
} from "lucide-react";
import { ConfirmDialog } from "../../components/common/ConfirmDialog";
import { logger } from "@/utils/logger";
import styles from "./Contributions.module.css";

type UserRole =
	| "admin"
	| "board"
	| "audit"
	| "audit_committee"
	| "komisja_rewizyjna"
	| "komisja"
	| "coordinator"
	| "member"
	| string;

type CurrentUser = {
	id: string;
	name: string;
	email: string;
	role: UserRole;
};

type ContributionAccessResponse = {
	canViewAll: boolean;
	isAdminOrBoard: boolean;
	isAuditCommittee: boolean;
};

type ContributionRecord = {
	id: string;
	userId: number;
	amount: number;
	month: number;
	year: number;
	status: "PAID" | "PENDING";
	paidAt: string | null;
};

type HistoryItem = {
	month: number;
	year: number;
	monthName?: string;
	amount: number;
	payment_date?: string | null;
	assigned_months?: number;
	title?: string | null;
	status: "paid" | "pending" | "PAID" | "PENDING";
	description?: string;
	paidAt?: string | null;
};

type MyStatsResponse = {
	currentMonth: {
		month: number;
		year: number;
		monthName: string;
		status: string;
		amount: number;
		isPaid: boolean;
		paidAt: string | null;
	};
	summary: {
		totalPaid: number;
		totalPaidCount: number;
		totalPending: number;
		totalContributions: number;
	};
	history: Array<{
		month: number;
		year: number;
		monthName: string;
		status: string;
		amount: number;
		paidAt: string | null;
	}>;
};

type MyCurrentContributionResponse = {
	status: "paid" | "pending" | "suspended";
	overdueMonths: number;
	overdueMonthsList?: string[];
	historicalGapsList?: string[];
	coveredUntil?: string | null;
	coveredMonths?: string[];
	exemptMonths?: string[];
	pendingExemptionMonths?: string[];
	manualExcusedMonths?: string[];
	hasPendingExemption?: boolean;
	lastPaymentTitle?: string | null;
	estimatedMonthlyRate?: number;
};

type PaymentItem = {
	id?: number;
	amount: number;
	paymentDate: string;
	assignedMonths: number;
	title: string;
};

type AuditEntry = {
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
};

type OverviewRow = {
	userId?: number;
	legitymacja: number;
	fullName: string;
	email: string;
	status: "PAID" | "PENDING" | "SUSPENDED";
	isCurrentPaid: boolean;
	overdueMonths: number;
	overdueMonthsList?: string[];
	historicalGapsList?: string[];
	coveredUntil: string | null;
	coveredMonthsAhead: number;
	coveredMonths?: string[];
	autoCoveredMonths?: string[];
	exemptMonths?: string[];
	pendingExemptionMonths?: string[];
	manualExcusedMonths?: string[];
	hasPendingExemption?: boolean;
	isManualOverride?: boolean;
	overrideReason?: string | null;
	auditHistory?: AuditEntry[];
	estimatedMonthlyRate?: number;
	inferenceSource?: string;
	lastPaymentDate: string | null;
	lastAmount: number;
	lastAssignedMonths: number;
	lastPaymentTitle?: string | null;
	paymentsCount: number;
	payments?: PaymentItem[];
};

type OverviewResponse = {
	generatedAt: string;
	total: number;
	paid: number;
	pending: number;
	suspended: number;
	rows: OverviewRow[];
};

type MemberOption = {
	id: string;
	name: string;
	email: string;
};

type ExemptionStatus = "pending" | "approved" | "rejected" | "cancelled";

type ExemptionApiItem = {
	id: number;
	user?: { id?: number; email?: string };
	user_id?: number;
	email?: string;
	periodType?: "single" | "range";
	period_type?: "single" | "range";
	startYear?: number;
	start_year?: number;
	startMonth?: number;
	start_month?: number;
	endYear?: number;
	end_year?: number;
	endMonth?: number;
	end_month?: number;
	status: ExemptionStatus;
};

type UserExemptionBucket = {
	exemptMonths: string[];
	pendingExemptionMonths: string[];
	hasPendingExemption: boolean;
};

function normalizeEmail(v?: string | null): string {
	return String(v || "")
		.trim()
		.toLowerCase();
}

function buildExemptionsByEmail(
	items: ExemptionApiItem[],
): Map<string, UserExemptionBucket> {
	const tmp = new Map<string, { exempt: Set<string>; pending: Set<string> }>();

	for (const item of items) {
		if (item.status !== "approved" && item.status !== "pending") continue;
		const email = normalizeEmail(item.user?.email ?? item.email);
		if (!email) continue;

		if (!tmp.has(email)) {
			tmp.set(email, { exempt: new Set(), pending: new Set() });
		}
		const bucket = tmp.get(email)!;
		const months = expandExemptionMonths(item);
		if (item.status === "approved") {
			months.forEach((ym) => bucket.exempt.add(ym));
		} else if (item.status === "pending") {
			months.forEach((ym) => bucket.pending.add(ym));
		}
	}

	const result = new Map<string, UserExemptionBucket>();
	for (const [email, bucket] of tmp.entries()) {
		const exemptMonths = Array.from(bucket.exempt).sort();
		const pendingExemptionMonths = Array.from(bucket.pending).sort();
		result.set(email, {
			exemptMonths,
			pendingExemptionMonths,
			hasPendingExemption: pendingExemptionMonths.length > 0,
		});
	}
	return result;
}
type SortKey = "priority" | "overdue" | "name" | "lastPayment" | "amount";

const CRITICAL_OVERDUE_THRESHOLD = 3;
const EDITABLE_YEARS = [2026, 2027] as const;

const PRIVILEGED_ROLES = new Set([
	"admin",
	"board",
	"audit",
	"audit_committee",
	"komisja_rewizyjna",
	"komisja",
]);

function hasPrivilegedAccess(role?: string): boolean {
	if (!role) return false;
	return PRIVILEGED_ROLES.has(role.trim().toLowerCase());
}

const MONTH_NAMES = [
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

const SHORT_MONTH_NAMES = [
	"Sty",
	"Lut",
	"Mar",
	"Kwi",
	"Maj",
	"Cze",
	"Lip",
	"Sie",
	"Wrz",
	"Paź",
	"Lis",
	"Gru",
];

function toMonthYm(year: number, monthIndexZeroBased: number): string {
	return `${year}-${String(monthIndexZeroBased + 1).padStart(2, "0")}`;
}

function expandExemptionMonths(item: ExemptionApiItem): string[] {
	const sy = Number(item.startYear ?? item.start_year);
	const sm = Number(item.startMonth ?? item.start_month);
	const ey = Number(item.endYear ?? item.end_year ?? sy);
	const em = Number(item.endMonth ?? item.end_month ?? sm);
	if (!sy || !sm || !ey || !em) return [];

	const out: string[] = [];
	let y = sy;
	let m = sm;
	let guard = 0;
	while ((y < ey || (y === ey && m <= em)) && guard < 120) {
		out.push(`${y}-${String(m).padStart(2, "0")}`);
		m += 1;
		if (m > 12) {
			m = 1;
			y += 1;
		}
		guard += 1;
	}
	return out;
}

function mergeUniqueSorted(a?: string[], b?: string[]): string[] {
	return Array.from(new Set([...(a || []), ...(b || [])])).sort();
}

const authHeaders = (): Record<string, string> => {
	const token =
		localStorage.getItem("accessToken") ||
		localStorage.getItem("token") ||
		localStorage.getItem("authToken");
	return token ? { Authorization: `Bearer ${token}` } : {};
};

const formatDate = (value?: string | null) => {
	if (!value) return "—";
	const parsed = new Date(value);
	if (Number.isNaN(parsed.getTime())) return value;
	return parsed.toLocaleDateString("pl-PL", {
		year: "numeric",
		month: "short",
		day: "numeric",
	});
};

const formatPLN = (amount: number) =>
	`${Number(amount || 0)
		.toFixed(2)
		.replace(".", ",")} zł`;

function ContributionFormModal({
	isOpen,
	editing,
	members,
	onClose,
	onSave,
}: {
	isOpen: boolean;
	editing: ContributionRecord | null;
	members: MemberOption[];
	onClose: () => void;
	onSave: (payload: {
		id?: string;
		userId: number;
		amount: number;
		month: number;
		year: number;
		status: "PAID" | "PENDING";
		paidAt: string;
	}) => Promise<void>;
}) {
	const now = new Date();
	const [userId, setUserId] = useState("");
	const [amount, setAmount] = useState("20");
	const [month, setMonth] = useState(now.getMonth() + 1);
	const [year, setYear] = useState(now.getFullYear());
	const [status, setStatus] = useState<"PAID" | "PENDING">("PAID");
	const [paidAt, setPaidAt] = useState(() => now.toISOString().slice(0, 10));
	const [saving, setSaving] = useState(false);

	useEffect(() => {
		if (!isOpen) return;
		if (editing) {
			setUserId(String(editing.userId));
			setAmount(String(editing.amount));
			setMonth(editing.month);
			setYear(editing.year);
			setStatus(editing.status);
			setPaidAt(
				editing.paidAt
					? new Date(editing.paidAt).toISOString().slice(0, 10)
					: now.toISOString().slice(0, 10),
			);
		} else {
			setUserId(members[0]?.id || "");
			setAmount("20");
			setMonth(now.getMonth() + 1);
			setYear(now.getFullYear());
			setStatus("PAID");
			setPaidAt(now.toISOString().slice(0, 10));
		}
	}, [isOpen, editing, members]);

	if (!isOpen) return null;

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		const uid = Number(userId);
		if (!uid) {
			toast.error("Wybierz członka");
			return;
		}
		setSaving(true);
		try {
			await onSave({
				id: editing?.id,
				userId: uid,
				amount: Number(amount) || 0,
				month: Number(month),
				year: Number(year),
				status,
				paidAt,
			});
			onClose();
		} finally {
			setSaving(false);
		}
	};

	return (
		<div className={styles.modalOverlay} onClick={onClose}>
			<div className={styles.modal} onClick={(e) => e.stopPropagation()}>
				<div className={styles.modalHeader}>
					<div className={styles.modalTitleWrap}>
						<Wallet size={18} />
						<h2 className={styles.modalTitle}>
							{editing ? "Edytuj składkę" : "Dodaj składkę ręcznie"}
						</h2>
					</div>
					<button
						type="button"
						className={styles.modalClose}
						onClick={onClose}
						aria-label="Zamknij"
					>
						<X size={18} />
					</button>
				</div>

				<form onSubmit={handleSubmit} className={styles.modalForm}>
					<div className={styles.modalBody}>
						{!editing && (
							<div className={styles.field}>
								<label className={styles.label}>
									Członek <span className={styles.req}>*</span>
								</label>
								<select
									className={styles.select}
									value={userId}
									onChange={(e) => setUserId(e.target.value)}
								>
									<option value="">Wybierz osobę...</option>
									{members.map((m) => (
										<option key={m.id} value={m.id}>
											{m.name} {m.email ? `(${m.email})` : ""}
										</option>
									))}
								</select>
							</div>
						)}

						<div className={styles.row2}>
							<div className={styles.field}>
								<label className={styles.label}>
									Miesiąc <span className={styles.req}>*</span>
								</label>
								<select
									className={styles.select}
									value={month}
									onChange={(e) => setMonth(Number(e.target.value))}
									disabled={Boolean(editing)}
								>
									{MONTH_NAMES.map((name, idx) => (
										<option key={name} value={idx + 1}>
											{name}
										</option>
									))}
								</select>
							</div>
							<div className={styles.field}>
								<label className={styles.label}>
									Rok <span className={styles.req}>*</span>
								</label>
								<input
									className={styles.input}
									type="number"
									min={2020}
									max={2035}
									value={year}
									onChange={(e) => setYear(Number(e.target.value))}
									disabled={Boolean(editing)}
								/>
							</div>
						</div>

						<div className={styles.row2}>
							<div className={styles.field}>
								<label className={styles.label}>
									Kwota (zł) <span className={styles.req}>*</span>
								</label>
								<input
									className={styles.input}
									type="number"
									step="0.01"
									min={0}
									value={amount}
									onChange={(e) => setAmount(e.target.value)}
								/>
							</div>
							<div className={styles.field}>
								<label className={styles.label}>Status</label>
								<select
									className={styles.select}
									value={status}
									onChange={(e) =>
										setStatus(e.target.value as "PAID" | "PENDING")
									}
								>
									<option value="PAID">Opłacona</option>
									<option value="PENDING">Zaległa / oczekująca</option>
								</select>
							</div>
						</div>

						<div className={styles.field}>
							<label className={styles.label}>Data wpłaty</label>
							<input
								className={styles.input}
								type="date"
								value={paidAt}
								onChange={(e) => setPaidAt(e.target.value)}
							/>
						</div>
					</div>

					<div className={styles.modalFooter}>
						<button
							type="button"
							className={`${styles.btn} ${styles.btnSecondary}`}
							onClick={onClose}
							disabled={saving}
						>
							Anuluj
						</button>
						<button
							type="submit"
							className={`${styles.btn} ${styles.btnPrimary}`}
							disabled={saving}
						>
							{saving ? "Zapisywanie..." : "Zapisz"}
						</button>
					</div>
				</form>
			</div>
		</div>
	);
}

function MemberDetailsModal({
	row,
	canEditMonths,
	onClose,
	onSaveMonths,
}: {
	row: OverviewRow | null;
	canEditMonths: boolean;
	onClose: () => void;
	onSaveMonths: (
		legitymacja: number,
		coveredMonths: string[],
		previousMonths: string[],
		reason: string,
	) => Promise<void>;
}) {
	const [selectedMonths, setSelectedMonths] = useState<string[]>([]);
	const [reason, setReason] = useState("");
	const [saving, setSaving] = useState(false);

	useEffect(() => {
		if (!row) return;
		const normalized = Array.from(
			new Set(
				(row.coveredMonths || []).filter((m) =>
					/^(20\d{2})-(0[1-9]|1[0-2])$/.test(m),
				),
			),
		).sort();
		setSelectedMonths(normalized);
		setReason("");
	}, [row]);

	if (!row) return null;

	const selectedSet = new Set(selectedMonths);
	const overdueSet = new Set(row.overdueMonthsList || []);
	const exemptSet = new Set(row.exemptMonths || []);
	const pendingExemptionSet = new Set(row.pendingExemptionMonths || []);
	const manualExcusedSet = new Set(row.manualExcusedMonths || []);

	const isCritical =
		row.status !== "SUSPENDED" &&
		row.overdueMonths >= CRITICAL_OVERDUE_THRESHOLD;

	const toggleMonth = (ym: string) => {
		setSelectedMonths((prev) => {
			const next = new Set(prev);
			if (next.has(ym)) next.delete(ym);
			else next.add(ym);
			return Array.from(next).sort();
		});
	};

	const setYearMonths = (year: number, checked: boolean) => {
		setSelectedMonths((prev) => {
			const next = new Set(prev);
			for (let m = 0; m < 12; m++) {
				const ym = toMonthYm(year, m);
				if (checked) next.add(ym);
				else next.delete(ym);
			}
			return Array.from(next).sort();
		});
	};

	const handleSaveOverride = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!canEditMonths) return;
		const cleanReason = reason.trim();
		if (cleanReason.length < 3) {
			toast.error("Podaj powód zmiany miesięcy (min. 3 znaki)");
			return;
		}

		setSaving(true);
		try {
			await onSaveMonths(
				row.legitymacja,
				selectedMonths,
				row.coveredMonths || [],
				cleanReason,
			);
			setReason("");
		} finally {
			setSaving(false);
		}
	};

	return (
		<div className={styles.modalOverlay} onClick={onClose}>
			<div className={styles.modal} onClick={(e) => e.stopPropagation()}>
				<div className={styles.modalHeader}>
					<div className={styles.modalTitleWrap}>
						<Users size={18} />
						<h2 className={styles.modalTitle}>
							{row.fullName} · Leg. #{row.legitymacja}
						</h2>
					</div>
					<button
						type="button"
						className={styles.modalClose}
						onClick={onClose}
						aria-label="Zamknij"
					>
						<X size={18} />
					</button>
				</div>

				<div className={styles.modalBody}>
					<p className={styles.muted}>{row.email}</p>

					{row.hasPendingExemption && (
						<div className={styles.exemptionBanner}>
							<Clock size={14} /> Złożono wniosek o zwolnienie ze składek —
							oczekuje na rozpatrzenie.
						</div>
					)}

					<div className={styles.summaryGrid}>
						<div className={styles.summaryCard}>
							<span className={styles.muted}>Status</span>
							<h3>
								{row.status === "PAID"
									? "Opłacone"
									: row.status === "SUSPENDED"
										? "Zawieszony"
										: isCritical
											? "Krytyczne zaległości"
											: "Zaległe"}
							</h3>
						</div>
						<div className={styles.summaryCard}>
							<span className={styles.muted}>Zaległe miesiące</span>
							<h3 className={isCritical ? styles.overdueText : undefined}>
								{row.overdueMonths}
							</h3>
						</div>
						<div className={styles.summaryCard}>
							<span className={styles.muted}>Pokryte do</span>
							<h3>{row.coveredUntil || "—"}</h3>
						</div>
					</div>

					<div className={styles.row2}>
						<div className={styles.field}>
							<label className={styles.label}>Ostatnia wpłata</label>
							<div className={styles.detailBox}>
								{formatDate(row.lastPaymentDate)} ({formatPLN(row.lastAmount)})
							</div>
						</div>
						<div className={styles.field}>
							<label className={styles.label}>Szacowana stawka / wpłaty</label>
							<div className={styles.detailBox}>
								{row.estimatedMonthlyRate
									? `${formatPLN(row.estimatedMonthlyRate)}/mies.`
									: "—"}{" "}
								· {row.paymentsCount} wpłat
							</div>
						</div>
					</div>

					{(row.exemptMonths?.length || 0) > 0 && (
						<div className={styles.field}>
							<label className={styles.label}>
								Zwolnienia zatwierdzone (w tym w przód)
							</label>
							<div className={styles.chipsWrap}>
								{row.exemptMonths!.map((m) => (
									<span key={m} className={styles.monthChip}>
										{m}
									</span>
								))}
							</div>
						</div>
					)}

					{(row.pendingExemptionMonths?.length || 0) > 0 && (
						<div className={styles.field}>
							<label className={styles.label}>
								Wnioski oczekujące na rozpatrzenie
							</label>
							<div className={styles.chipsWrap}>
								{row.pendingExemptionMonths!.map((m) => (
									<span key={m} className={styles.chipWarn}>
										{m} (oczekuje)
									</span>
								))}
							</div>
						</div>
					)}

					{(row.manualExcusedMonths?.length || 0) > 0 && (
						<div className={styles.field}>
							<label className={styles.label}>
								Ręczne usprawiedliwienia miesięcy
							</label>
							<div className={styles.chipsWrap}>
								{row.manualExcusedMonths!.map((m) => (
									<span key={m} className={styles.monthChip}>
										{m}
									</span>
								))}
							</div>
						</div>
					)}

					<div className={styles.field}>
						<label className={styles.label}>
							Wszystkie przelewy ({row.payments?.length ?? row.paymentsCount})
						</label>
						{row.payments && row.payments.length > 0 ? (
							<div className={styles.paymentsList}>
								{row.payments.map((p, i) => (
									<div
										key={p.id ?? `${p.paymentDate}-${i}`}
										className={styles.paymentItem}
									>
										<div className={styles.paymentTop}>
											<strong>{p.title || "(brak tytułu przelewu)"}</strong>
											<span className={styles.mono}>{formatPLN(p.amount)}</span>
										</div>
										<div className={styles.muted}>
											{formatDate(p.paymentDate)} · {p.assignedMonths} mies.
										</div>
									</div>
								))}
							</div>
						) : (
							<div className={styles.detailBox}>
								{row.lastPaymentTitle || "Brak tytułów przelewów w bazie SM"}
							</div>
						)}
					</div>

					{canEditMonths ? (
						<form onSubmit={handleSaveOverride} className={styles.auditForm}>
							<div className={styles.calendarHeaderRow}>
								<label className={styles.label}>
									Kliknij miesiące (2026–2027) — zaznaczone:{" "}
									<strong>{selectedMonths.length}</strong>
								</label>
								<div className={styles.calendarQuickActions}>
									<button
										type="button"
										className={`${styles.btn} ${styles.btnGhost} ${styles.btnSm}`}
										onClick={() => setYearMonths(2026, true)}
									>
										+ 2026
									</button>
									<button
										type="button"
										className={`${styles.btn} ${styles.btnGhost} ${styles.btnSm}`}
										onClick={() => setYearMonths(2027, true)}
									>
										+ 2027
									</button>
									<button
										type="button"
										className={`${styles.btn} ${styles.btnGhost} ${styles.btnSm}`}
										onClick={() => setSelectedMonths([])}
									>
										Wyczyść
									</button>
								</div>
							</div>

							<div className={styles.yearsGrid}>
								{EDITABLE_YEARS.map((year) => (
									<div key={year} className={styles.yearBox}>
										<div className={styles.yearBoxHead}>
											<strong>{year}</strong>
											<div className={styles.yearMiniBtns}>
												<button
													type="button"
													className={styles.linkBtn}
													onClick={() => setYearMonths(year, true)}
												>
													wszystkie
												</button>
												<button
													type="button"
													className={styles.linkBtn}
													onClick={() => setYearMonths(year, false)}
												>
													żaden
												</button>
											</div>
										</div>
										<div className={styles.monthsGrid}>
											{SHORT_MONTH_NAMES.map((shortName, mIdx) => {
												const ym = toMonthYm(year, mIdx);
												const isPaid = selectedSet.has(ym);
												const isExempt = exemptSet.has(ym);
												const isManualExcused = manualExcusedSet.has(ym);
												const isPendingExemption = pendingExemptionSet.has(ym);
												const isCovered = isPaid || isExempt || isManualExcused;
												const isOverdue = !isCovered && overdueSet.has(ym);

												const tileClass = isPaid
													? styles.monthTilePaid
													: isExempt
														? styles.monthTileExempt
														: isManualExcused
															? styles.monthTileManual
															: isPendingExemption
																? styles.monthTilePending
																: isOverdue
																	? styles.monthTileOverdue
																	: "";

												const label = isPaid
													? "OK"
													: isExempt
														? "zwol."
														: isManualExcused
															? "usp."
															: isPendingExemption
																? "wniosek"
																: isOverdue
																	? "zal."
																	: "—";

												return (
													<button
														key={ym}
														type="button"
														onClick={() => toggleMonth(ym)}
														className={`${styles.monthTile} ${tileClass}`}
														title={`${MONTH_NAMES[mIdx]} ${year} (${ym})`}
													>
														<span>{shortName}</span>
														<small>{label}</small>
													</button>
												);
											})}
										</div>
									</div>
								))}
							</div>

							<input
								className={styles.input}
								value={reason}
								onChange={(e) => setReason(e.target.value)}
								placeholder="Powód zmiany (wymagany, np. ręczne usprawiedliwienie miesiąca)"
							/>
							<button
								type="submit"
								className={`${styles.btn} ${styles.btnPrimary}`}
								disabled={saving}
							>
								{saving
									? "Zapisywanie..."
									: "Zapisz miesiące i dopisz do audytu"}
							</button>
						</form>
					) : (
						row.coveredMonths &&
						row.coveredMonths.length > 0 && (
							<div className={styles.field}>
								<label className={styles.label}>Rozliczone miesiące</label>
								<div className={styles.chipsWrap}>
									{row.coveredMonths.map((m) => (
										<span key={m} className={styles.monthChip}>
											{m}
										</span>
									))}
								</div>
							</div>
						)
					)}

					<div className={styles.field}>
						<label className={styles.label}>
							Historia zmian miesięcy (audyt)
						</label>
						{row.auditHistory && row.auditHistory.length > 0 ? (
							<div className={styles.auditList}>
								{row.auditHistory.map((h) => (
									<div key={h.id} className={styles.auditItem}>
										<div className={styles.auditMeta}>
											<strong>{h.changedByName}</strong> ({h.changedByRole}) ·{" "}
											{new Date(h.changedAt).toLocaleString("pl-PL")}
										</div>
										<div className={styles.mono}>
											Z:{" "}
											{h.fromMonths.length ? h.fromMonths.join(", ") : "brak"} →
											Na: {h.toMonths.length ? h.toMonths.join(", ") : "brak"}
										</div>
										<div className={styles.muted}>Powód: {h.reason}</div>
									</div>
								))}
							</div>
						) : (
							<div className={styles.muted}>Brak ręcznych korekt.</div>
						)}
					</div>
				</div>

				<div className={styles.modalFooter}>
					<button
						type="button"
						className={`${styles.btn} ${styles.btnPrimary}`}
						onClick={onClose}
					>
						Zamknij
					</button>
				</div>
			</div>
		</div>
	);
}

export default function Contributions({ title }: { title?: string }) {
	const [currentUser, setCurrentUser] = useState<CurrentUser>({
		id: "",
		name: "",
		email: "",
		role: "member",
	});
	const [backendAccess, setBackendAccess] =
		useState<ContributionAccessResponse | null>(null);

	const canViewAllMembers =
		backendAccess?.canViewAll ?? hasPrivilegedAccess(currentUser.role);
	const isAdmin = currentUser.role?.trim().toLowerCase() === "admin";
	const [activeTab, setActiveTab] = useState<"overview" | "mine" | "records">(
		"mine",
	);
	const [loading, setLoading] = useState(true);
	const [refreshing, setRefreshing] = useState(false);
	const [syncing, setSyncing] = useState(false);
	const [downloadingCsv, setDownloadingCsv] = useState(false);

	const [myStats, setMyStats] = useState<MyStatsResponse | null>(null);
	const [myCurrent, setMyCurrent] =
		useState<MyCurrentContributionResponse | null>(null);
	const [myHistory, setMyHistory] = useState<HistoryItem[]>([]);
	const [overview, setOverview] = useState<OverviewResponse | null>(null);
	const [records, setRecords] = useState<ContributionRecord[]>([]);
	const [members, setMembers] = useState<MemberOption[]>([]);

	const [search, setSearch] = useState("");
	const [statusFilter, setStatusFilter] = useState<
		"ALL" | "PAID" | "PENDING" | "SUSPENDED" | "CRITICAL" | "EXEMPTION_PENDING"
	>("ALL");
	const [sortKey, setSortKey] = useState<SortKey>("priority");
	const [sortAsc, setSortAsc] = useState(false);
	const [viewMode, setViewMode] = useState<"table" | "grid">("table");

	const [selectedRow, setSelectedRow] = useState<OverviewRow | null>(null);
	const [isFormOpen, setIsFormOpen] = useState(false);
	const [editingRecord, setEditingRecord] = useState<ContributionRecord | null>(
		null,
	);
	const [deleteTarget, setDeleteTarget] = useState<ContributionRecord | null>(
		null,
	);

	const fetchAll = useCallback(async (isRefresh = false) => {
		try {
			if (isRefresh) setRefreshing(true);
			else setLoading(true);

			const headers = authHeaders();
			const [profileRes, accessRes, exemptionsRes] = await Promise.all([
				fetch("/api/profile", { headers }).catch(() => null),
				fetch("/api/contributions/access", { headers }).catch(() => null),
				fetch("/api/contribution-exemption-requests", { headers }).catch(
					() => null,
				),
			]);
			let userEmail = "";
			let role: UserRole = "member";
			if (profileRes?.ok) {
				const u = await profileRes.json();
				userEmail = normalizeEmail(u.email);
				role = (u.role as UserRole) || "member";
				setCurrentUser({
					id: String(u.id || ""),
					name:
						`${u.firstName || ""} ${u.lastName || ""}`.trim() || "Użytkownik",
					email: u.email || "",
					role,
				});
			}

			let exemptionsByEmail = new Map<string, UserExemptionBucket>();
			if (exemptionsRes?.ok) {
				const exData = await exemptionsRes.json().catch(() => []);
				if (Array.isArray(exData)) {
					exemptionsByEmail = buildExemptionsByEmail(
						exData as ExemptionApiItem[],
					);
				}
			}
			let accessData: ContributionAccessResponse | null = null;
			if (accessRes?.ok) {
				accessData = (await accessRes.json()) as ContributionAccessResponse;
				setBackendAccess(accessData);
			} else {
				setBackendAccess(null);
			}

			const privileged = accessData?.canViewAll ?? hasPrivilegedAccess(role);

			const [statsRes, currentRes, historyRes] = await Promise.all([
				fetch("/api/contributions/stats", { headers }).catch(() => null),
				fetch("/api/contributions/current/me", { headers }).catch(() => null),
				fetch("/api/contributions/history/me", { headers }).catch(() => null),
			]);

			if (statsRes?.ok) {
				setMyStats(await statsRes.json());
			}
			if (currentRes?.ok) {
				const curData =
					(await currentRes.json()) as MyCurrentContributionResponse;
				const myEx = exemptionsByEmail.get(userEmail);
				const exemptMonths = mergeUniqueSorted(
					curData.exemptMonths,
					myEx?.exemptMonths,
				);
				const pendingExemptionMonths = mergeUniqueSorted(
					curData.pendingExemptionMonths,
					myEx?.pendingExemptionMonths,
				);
				setMyCurrent({
					...curData,
					exemptMonths,
					pendingExemptionMonths,
					hasPendingExemption:
						Boolean(curData.hasPendingExemption) ||
						pendingExemptionMonths.length > 0,
				});
			}
			if (historyRes?.ok) {
				const hData = await historyRes.json();
				setMyHistory(Array.isArray(hData.history) ? hData.history : []);
			}

			if (privileged) {
				setActiveTab((prev) => (prev === "mine" ? "overview" : prev));
				const [overviewRes, recordsRes, membersRes] = await Promise.all([
					fetch("/api/contributions/overview", { headers }).catch(() => null),
					fetch("/api/contributions", { headers }).catch(() => null),
					fetch("/api/members", { headers }).catch(() => null),
				]);

				if (overviewRes?.ok) {
					const ovData = (await overviewRes.json()) as OverviewResponse;
					const mergedRows = (ovData.rows || []).map((row) => {
						const ex = exemptionsByEmail.get(normalizeEmail(row.email));
						const exemptMonths = mergeUniqueSorted(
							row.exemptMonths,
							ex?.exemptMonths,
						);
						const pendingExemptionMonths = mergeUniqueSorted(
							row.pendingExemptionMonths,
							ex?.pendingExemptionMonths,
						);
						return {
							...row,
							exemptMonths,
							pendingExemptionMonths,
							hasPendingExemption:
								Boolean(row.hasPendingExemption) ||
								pendingExemptionMonths.length > 0,
						};
					});

					const mergedOverview: OverviewResponse = {
						...ovData,
						rows: mergedRows,
					};
					setOverview(mergedOverview);
					setSelectedRow((prev) =>
						prev
							? (mergedRows.find((r) => r.legitymacja === prev.legitymacja) ??
								null)
							: null,
					);
				} else {
					setOverview(null);
				}
				if (recordsRes?.ok) {
					const rData = await recordsRes.json();
					setRecords(Array.isArray(rData) ? rData : []);
				} else {
					setRecords([]);
				}
				if (membersRes?.ok) {
					const mData = await membersRes.json();
					setMembers(
						(Array.isArray(mData) ? mData : []).map((m: any) => ({
							id: String(m.id || ""),
							name:
								`${m.first_name || ""} ${m.last_name || ""}`.trim() ||
								m.email ||
								"Nieznany",
							email: m.email || "",
						})),
					);
				}
			} else {
				setActiveTab("mine");
				setOverview(null);
				setRecords([]);
				setMembers([]);
				setSelectedRow(null);
			}
		} catch (err) {
			logger.error("[Contributions] Błąd ładowania:", err);
			toast.error("Nie udało się pobrać danych składek");
		} finally {
			setLoading(false);
			setRefreshing(false);
		}
	}, []);

	useEffect(() => {
		fetchAll(false);
	}, [fetchAll]);

	const statusCounts = useMemo(() => {
		const rows = overview?.rows || [];
		return {
			ALL: rows.length,
			PAID: rows.filter((r) => r.status === "PAID").length,
			PENDING: rows.filter((r) => r.status === "PENDING").length,
			CRITICAL: rows.filter(
				(r) =>
					r.status !== "SUSPENDED" &&
					r.overdueMonths >= CRITICAL_OVERDUE_THRESHOLD,
			).length,
			EXEMPTION_PENDING: rows.filter((r) => Boolean(r.hasPendingExemption))
				.length,
			SUSPENDED: rows.filter((r) => r.status === "SUSPENDED").length,
		};
	}, [overview]);

	const filteredOverviewRows = useMemo(() => {
		if (!canViewAllMembers || !overview?.rows) return [];
		const q = search.trim().toLowerCase();

		const filtered = overview.rows.filter((r) => {
			const isCritical =
				r.status !== "SUSPENDED" &&
				r.overdueMonths >= CRITICAL_OVERDUE_THRESHOLD;

			if (statusFilter === "CRITICAL" && !isCritical) return false;
			if (statusFilter === "EXEMPTION_PENDING" && !r.hasPendingExemption)
				return false;
			if (
				statusFilter !== "ALL" &&
				statusFilter !== "CRITICAL" &&
				statusFilter !== "EXEMPTION_PENDING" &&
				r.status !== statusFilter
			) {
				return false;
			}
			if (!q) return true;
			const allTitles = (r.payments || [])
				.map((p) => p.title)
				.join(" ")
				.toLowerCase();
			return (
				r.fullName.toLowerCase().includes(q) ||
				r.email.toLowerCase().includes(q) ||
				String(r.legitymacja).includes(q) ||
				String(r.lastPaymentTitle || "")
					.toLowerCase()
					.includes(q) ||
				allTitles.includes(q)
			);
		});

		const dir = sortAsc ? 1 : -1;
		return [...filtered].sort((a, b) => {
			if (sortKey === "priority") {
				const aCrit =
					a.status !== "SUSPENDED" &&
					a.overdueMonths >= CRITICAL_OVERDUE_THRESHOLD
						? 1
						: 0;
				const bCrit =
					b.status !== "SUSPENDED" &&
					b.overdueMonths >= CRITICAL_OVERDUE_THRESHOLD
						? 1
						: 0;
				if (aCrit !== bCrit) return bCrit - aCrit;
				if (b.overdueMonths !== a.overdueMonths)
					return b.overdueMonths - a.overdueMonths;
				return a.fullName.localeCompare(b.fullName, "pl");
			}
			if (sortKey === "overdue") {
				return (a.overdueMonths - b.overdueMonths) * dir;
			}
			if (sortKey === "amount") {
				return (a.lastAmount - b.lastAmount) * dir;
			}
			if (sortKey === "lastPayment") {
				const ta = a.lastPaymentDate
					? new Date(a.lastPaymentDate).getTime()
					: 0;
				const tb = b.lastPaymentDate
					? new Date(b.lastPaymentDate).getTime()
					: 0;
				return (ta - tb) * dir;
			}
			return a.fullName.localeCompare(b.fullName, "pl") * dir;
		});
	}, [canViewAllMembers, overview, search, statusFilter, sortKey, sortAsc]);

	const toggleSort = (key: SortKey) => {
		if (sortKey === key) {
			setSortAsc((prev) => !prev);
		} else {
			setSortKey(key);
			setSortAsc(key === "name");
		}
	};

	const handleManualSync = async () => {
		if (!canViewAllMembers) return;
		setSyncing(true);
		try {
			const res = await fetch("/api/contributions/sync", {
				method: "POST",
				headers: authHeaders(),
			});
			if (!res.ok) {
				const err = await res.json().catch(() => ({}));
				toast.error(err.error || "Nie udało się uruchomić synchronizacji");
				return;
			}
			toast.success("Synchronizacja składek uruchomiona");
			setTimeout(() => fetchAll(true), 2500);
		} finally {
			setSyncing(false);
		}
	};

	const handleDownloadCsv = async () => {
		if (!canViewAllMembers) return;
		setDownloadingCsv(true);
		try {
			const res = await fetch("/api/contributions/overview?format=csv", {
				headers: authHeaders(),
			});
			if (!res.ok) {
				toast.error("Nie udało się pobrać CSV");
				return;
			}
			const blob = await res.blob();
			const url = URL.createObjectURL(blob);
			const a = document.createElement("a");
			a.href = url;
			a.download = `skladki-zbiorczo-${new Date().toISOString().slice(0, 10)}.csv`;
			a.click();
			URL.revokeObjectURL(url);
		} finally {
			setDownloadingCsv(false);
		}
	};

	const handleSaveRecord = async (payload: {
		id?: string;
		userId: number;
		amount: number;
		month: number;
		year: number;
		status: "PAID" | "PENDING";
		paidAt: string;
	}) => {
		if (!canViewAllMembers) return;
		const isEdit = Boolean(payload.id);
		const res = await fetch(
			isEdit ? `/api/contributions/${payload.id}` : "/api/contributions",
			{
				method: isEdit ? "PUT" : "POST",
				headers: { ...authHeaders(), "Content-Type": "application/json" },
				body: JSON.stringify(payload),
			},
		);
		if (!res.ok) {
			const err = await res.json().catch(() => ({}));
			toast.error(err.error || "Nie udało się zapisać składki");
			return;
		}
		toast.success(isEdit ? "Zaktualizowano składkę" : "Dodano składkę");
		await fetchAll(true);
	};

	const handleSaveMemberMonths = async (
		legitymacja: number,
		coveredMonths: string[],
		previousMonths: string[],
		reason: string,
	) => {
		if (!canViewAllMembers) return;
		const res = await fetch(`/api/contributions/overrides/${legitymacja}`, {
			method: "PUT",
			headers: { ...authHeaders(), "Content-Type": "application/json" },
			body: JSON.stringify({ coveredMonths, previousMonths, reason }),
		});
		if (!res.ok) {
			const err = await res.json().catch(() => ({}));
			toast.error(err.error || "Nie udało się zapisać zmiany miesięcy");
			return;
		}
		toast.success("Zapisano miesiące i dopisano wpis do audytu");
		await fetchAll(true);
	};

	const confirmDeleteRecord = async () => {
		if (!canViewAllMembers || !deleteTarget) return;
		const target = deleteTarget;
		setDeleteTarget(null);
		const res = await fetch(`/api/contributions/${target.id}`, {
			method: "DELETE",
			headers: authHeaders(),
		});
		if (!res.ok) {
			toast.error("Nie udało się usunąć składki");
			return;
		}
		toast.success("Usunięto składkę");
		await fetchAll(true);
	};

	if (loading) {
		return (
			<div className={styles.page}>
				<div className={styles.empty}>
					<div className={styles.spinner} />
					<span>Ładowanie składek...</span>
				</div>
			</div>
		);
	}

	return (
		<div className={styles.page}>
			<header className={styles.header}>
				<div className={styles.titleBlock}>
					<h1 className={styles.title}>{title ?? "Składki członkowskie"}</h1>
					<p className={styles.subtitle}>
						{canViewAllMembers
							? "Zestawienie zbiorcze, pokrycie miesięcy (z tytułów i FIFO), zwolnienia, korekty z audytem oraz synchronizacja z bazą SM."
							: "Twój bieżący status składek, rozliczone miesiące, zwolnienia oraz tytuły przelewów."}
					</p>
				</div>

				<div className={styles.headerActions}>
					<button
						type="button"
						className={`${styles.btn} ${styles.btnGhost}`}
						onClick={() => fetchAll(true)}
						disabled={refreshing}
					>
						<RefreshCw
							size={15}
							className={refreshing ? styles.spinIcon : undefined}
						/>
						Odśwież
					</button>

					{canViewAllMembers && (
						<>
							<button
								type="button"
								className={`${styles.btn} ${styles.btnSecondary}`}
								onClick={handleDownloadCsv}
								disabled={downloadingCsv}
							>
								<Download size={15} />
								Eksport CSV
							</button>
							<button
								type="button"
								className={`${styles.btn} ${styles.btnSecondary}`}
								onClick={handleManualSync}
								disabled={syncing}
							>
								<RefreshCw
									size={15}
									className={syncing ? styles.spinIcon : undefined}
								/>
								{syncing ? "Synchronizuję..." : "Synchronizuj teraz"}
							</button>
							<button
								type="button"
								className={`${styles.btn} ${styles.btnPrimary}`}
								onClick={() => {
									setEditingRecord(null);
									setIsFormOpen(true);
								}}
							>
								<Plus size={16} />
								Dodaj składkę
							</button>
						</>
					)}
				</div>
			</header>

			{canViewAllMembers && overview && (
				<div className={styles.metaStrip}>
					<span className={styles.privBadge}>
						<ShieldCheck size={14} /> Wgląd pełny z racji pełnionej przez Ciebie
						funkcji w SM
					</span>
					<span className={styles.dot} aria-hidden="true" />
					<span>
						Członkowie: <strong>{overview.total}</strong>
					</span>
					<span className={styles.dot} aria-hidden="true" />
					<span>
						Opłaceni: <strong>{overview.paid}</strong>
					</span>
					<span className={styles.dot} aria-hidden="true" />
					<span>
						Zalegający: <strong>{overview.pending}</strong>
					</span>
					<span className={styles.dot} aria-hidden="true" />
					<span className={styles.criticalStrip}>
						<Flame size={14} />
						3+ mies. zaległości: <strong>{statusCounts.CRITICAL}</strong>
					</span>
					<span className={styles.dot} aria-hidden="true" />
					<span>
						Wnioski oczekujące:{" "}
						<strong>{statusCounts.EXEMPTION_PENDING}</strong>
					</span>
					<span className={styles.dot} aria-hidden="true" />
					<span>
						Zawieszeni: <strong>{overview.suspended}</strong>
					</span>
					<span className={styles.dot} aria-hidden="true" />
					<span>
						Aktualizacja: <strong>{formatDate(overview.generatedAt)}</strong>
					</span>
				</div>
			)}

			{!canViewAllMembers && (
				<div className={styles.metaStrip}>
					<span className={styles.muted}>
						<Lock size={14} /> Widok prywatny — widoczne są wyłącznie Twoje
						składki i tytuły przelewów.
					</span>
				</div>
			)}

			<section className={styles.panel}>
				<div className={styles.tabsBar}>
					<div className={styles.tabs} role="tablist">
						{canViewAllMembers && (
							<button
								type="button"
								role="tab"
								aria-selected={activeTab === "overview"}
								onClick={() => setActiveTab("overview")}
								className={`${styles.tabBtn} ${
									activeTab === "overview" ? styles.tabBtnActive : ""
								}`}
							>
								Zbiorczo{" "}
								<span className={styles.countPill}>{overview?.total ?? 0}</span>
							</button>
						)}
						<button
							type="button"
							role="tab"
							aria-selected={activeTab === "mine"}
							onClick={() => setActiveTab("mine")}
							className={`${styles.tabBtn} ${
								activeTab === "mine" ? styles.tabBtnActive : ""
							}`}
						>
							Moje składki
						</button>
						{isAdmin && (
							<button
								type="button"
								role="tab"
								aria-selected={activeTab === "records"}
								onClick={() => setActiveTab("records")}
								className={`${styles.tabBtn} ${
									activeTab === "records" ? styles.tabBtnActive : ""
								}`}
							>
								Wpisy Prisma{" "}
								<span className={styles.countPill}>{records.length}</span>
							</button>
						)}
					</div>

					{canViewAllMembers && activeTab === "overview" && (
						<div className={styles.viewSwitch}>
							<button
								type="button"
								className={`${styles.viewBtn} ${
									viewMode === "table" ? styles.viewBtnActive : ""
								}`}
								onClick={() => setViewMode("table")}
							>
								<List size={15} /> Tabela
							</button>
							<button
								type="button"
								className={`${styles.viewBtn} ${
									viewMode === "grid" ? styles.viewBtnActive : ""
								}`}
								onClick={() => setViewMode("grid")}
							>
								<Grid size={15} /> Karty
							</button>
						</div>
					)}
				</div>

				{canViewAllMembers && activeTab === "overview" ? (
					<>
						<div className={styles.tabsBar}>
							<div className={styles.tabs} role="tablist">
								{(
									[
										["ALL", "Wszyscy", statusCounts.ALL],
										["CRITICAL", "3+ mies. zaległości", statusCounts.CRITICAL],
										[
											"EXEMPTION_PENDING",
											"Wnioski oczekujące",
											statusCounts.EXEMPTION_PENDING,
										],
										["PAID", "Opłaceni", statusCounts.PAID],
										["PENDING", "Zalegający", statusCounts.PENDING],
										["SUSPENDED", "Zawieszeni", statusCounts.SUSPENDED],
									] as const
								).map(([key, label, count]) => (
									<button
										key={key}
										type="button"
										role="tab"
										aria-selected={statusFilter === key}
										onClick={() => setStatusFilter(key)}
										className={`${styles.tabBtn} ${
											statusFilter === key ? styles.tabBtnActive : ""
										} ${key === "CRITICAL" ? styles.tabCritical : ""}`}
									>
										{label} <span className={styles.countPill}>{count}</span>
									</button>
								))}
							</div>
						</div>

						<div className={styles.toolbar}>
							<div className={styles.searchBox}>
								<Search size={16} className={styles.searchIcon} />
								<input
									className={styles.searchInput}
									value={search}
									onChange={(e) => setSearch(e.target.value)}
									placeholder="Szukaj po nazwisku, mailu, legitymacji lub tytule przelewu..."
								/>
								{search && (
									<button
										type="button"
										className={styles.searchClear}
										onClick={() => setSearch("")}
										aria-label="Wyczyść"
									>
										<X size={14} />
									</button>
								)}
							</div>

							<select
								className={styles.select}
								value={sortKey}
								onChange={(e) => {
									const next = e.target.value as SortKey;
									setSortKey(next);
									setSortAsc(next === "name");
								}}
								aria-label="Sortowanie"
							>
								<option value="priority">Priorytet: 3+ mies. na górze</option>
								<option value="overdue">Zaległe miesiące</option>
								<option value="lastPayment">Data ostatniej wpłaty</option>
								<option value="amount">Kwota ostatniej wpłaty</option>
								<option value="name">Alfabetycznie (A–Z)</option>
							</select>

							{(search || statusFilter !== "ALL" || sortKey !== "priority") && (
								<button
									type="button"
									className={`${styles.btn} ${styles.btnGhost} ${styles.btnSm}`}
									onClick={() => {
										setSearch("");
										setStatusFilter("ALL");
										setSortKey("priority");
										setSortAsc(false);
									}}
								>
									Resetuj
								</button>
							)}
						</div>

						{filteredOverviewRows.length === 0 ? (
							<div className={styles.empty}>
								<FileSpreadsheet size={28} strokeWidth={1.6} />
								<h3>Brak wyników</h3>
								<p>Zmień filtr lub wyszukiwanie, aby zobaczyć członków.</p>
							</div>
						) : viewMode === "table" ? (
							<div className={styles.tableWrap}>
								<table className={styles.table}>
									<thead>
										<tr>
											<th>Leg.</th>
											<th>
												<button
													type="button"
													className={styles.sortBtn}
													onClick={() => toggleSort("name")}
												>
													Członek <ArrowUpDown size={13} />
												</button>
											</th>
											<th>Status</th>
											<th>
												<button
													type="button"
													className={styles.sortBtn}
													onClick={() => toggleSort("overdue")}
												>
													Zaległe mies. <ArrowUpDown size={13} />
												</button>
											</th>
											<th>Pokryte do</th>
											<th>
												<button
													type="button"
													className={styles.sortBtn}
													onClick={() => toggleSort("lastPayment")}
												>
													Ostatnia wpłata <ArrowUpDown size={13} />
												</button>
											</th>
											<th>Tytuł przelewu</th>
											<th>
												<button
													type="button"
													className={styles.sortBtn}
													onClick={() => toggleSort("amount")}
												>
													Kwota <ArrowUpDown size={13} />
												</button>
											</th>
											<th>Za ile mies.</th>
											<th>Szczegóły</th>
										</tr>
									</thead>
									<tbody>
										{filteredOverviewRows.map((row) => {
											const isCritical =
												row.status !== "SUSPENDED" &&
												row.overdueMonths >= CRITICAL_OVERDUE_THRESHOLD;

											return (
												<tr
													key={row.legitymacja}
													className={
														isCritical ? styles.rowCritical : undefined
													}
												>
													<td className={styles.mono}>{row.legitymacja}</td>
													<td>
														<div className={styles.memberCell}>
															<strong>{row.fullName}</strong>
															<span className={styles.muted}>{row.email}</span>
														</div>
													</td>
													<td>
														<div className={styles.badges}>
															<span
																className={`${styles.statusBadge} ${
																	row.status === "PAID"
																		? styles.statusActive
																		: row.status === "SUSPENDED"
																			? styles.statusRecruiting
																			: isCritical
																				? styles.statusCritical
																				: styles.statusDanger
																}`}
															>
																{row.status === "PAID" ? (
																	<CheckCircle size={13} />
																) : row.status === "SUSPENDED" ? (
																	<Clock size={13} />
																) : (
																	<AlertCircle size={13} />
																)}
																{row.status === "PAID"
																	? "Opłacone"
																	: row.status === "SUSPENDED"
																		? "Zawieszony"
																		: isCritical
																			? "Krytyczne (3+)"
																			: "Zaległe"}
															</span>
															{row.hasPendingExemption && (
																<span
																	className={`${styles.statusBadge} ${styles.statusRecruiting}`}
																	title="Złożono wniosek o zwolnienie ze składek"
																>
																	<Clock size={12} /> Wniosek oczekujący
																</span>
															)}
														</div>
													</td>
													<td>
														{row.overdueMonths > 0 ? (
															<strong className={styles.overdueText}>
																{row.overdueMonths}
															</strong>
														) : (
															<span className={styles.muted}>0</span>
														)}
													</td>
													<td className={styles.mono}>
														<div>{row.coveredUntil || "—"}</div>
														{row.coveredMonthsAhead > 0 && (
															<small className={styles.muted}>
																+{row.coveredMonthsAhead} mies.
															</small>
														)}
													</td>
													<td>{formatDate(row.lastPaymentDate)}</td>
													<td
														className={styles.titleCell}
														title={row.lastPaymentTitle || ""}
													>
														{row.lastPaymentTitle || "—"}
													</td>
													<td className={styles.mono}>
														{formatPLN(row.lastAmount)}
													</td>
													<td>{row.lastAssignedMonths || "—"}</td>
													<td>
														<button
															type="button"
															className={styles.iconBtn}
															onClick={() => setSelectedRow(row)}
															title="Szczegóły wpłat, miesięcy i audyt"
														>
															<Eye size={15} />
														</button>
													</td>
												</tr>
											);
										})}
									</tbody>
								</table>
							</div>
						) : (
							<div
								className={`${styles.grid} ${
									filteredOverviewRows.length === 1 ? styles.gridSingle : ""
								}`}
							>
								{filteredOverviewRows.map((row) => {
									const isCritical =
										row.status !== "SUSPENDED" &&
										row.overdueMonths >= CRITICAL_OVERDUE_THRESHOLD;

									return (
										<article
											key={row.legitymacja}
											className={`${styles.card} ${
												isCritical ? styles.cardCritical : ""
											}`}
										>
											<div className={styles.cardIconBox}>
												<Users size={20} />
											</div>
											<div className={styles.cardBody}>
												<div className={styles.cardTop}>
													<h3 className={styles.cardTitle}>{row.fullName}</h3>
													<div className={styles.badges}>
														<span
															className={`${styles.statusBadge} ${
																row.status === "PAID"
																	? styles.statusActive
																	: row.status === "SUSPENDED"
																		? styles.statusRecruiting
																		: isCritical
																			? styles.statusCritical
																			: styles.statusDanger
															}`}
														>
															{row.status === "PAID"
																? "Opłacone"
																: row.status === "SUSPENDED"
																	? "Zawieszony"
																	: isCritical
																		? "Krytyczne (3+)"
																		: "Zaległe"}
														</span>
														{row.hasPendingExemption && (
															<span
																className={`${styles.statusBadge} ${styles.statusRecruiting}`}
															>
																Wniosek oczekujący
															</span>
														)}
													</div>
												</div>
												<p className={styles.cardDesc}>
													Leg. #{row.legitymacja} · {row.email}
												</p>
												{row.lastPaymentTitle && (
													<p className={styles.cardTitleNote}>
														Tytuł: {row.lastPaymentTitle}
													</p>
												)}
												<div className={styles.metaRow}>
													<span>Zaległe: {row.overdueMonths} mies.</span>
													<span>Pokryte do: {row.coveredUntil || "—"}</span>
													<span>
														Ostatnia: {formatDate(row.lastPaymentDate)} (
														{formatPLN(row.lastAmount)})
													</span>
												</div>
												<div className={styles.cardActions}>
													<button
														type="button"
														className={`${styles.btn} ${styles.btnGhost} ${styles.btnSm}`}
														onClick={() => setSelectedRow(row)}
													>
														<Eye size={14} /> Szczegóły
													</button>
												</div>
											</div>
										</article>
									);
								})}
							</div>
						)}
					</>
				) : canViewAllMembers && activeTab === "records" ? (
					<div className={styles.tableWrap}>
						<table className={styles.table}>
							<thead>
								<tr>
									<th>Użytkownik ID</th>
									<th>Okres</th>
									<th>Kwota</th>
									<th>Status</th>
									<th>Data wpłaty</th>
									<th>Akcje</th>
								</tr>
							</thead>
							<tbody>
								{records.map((rec) => (
									<tr key={rec.id}>
										<td className={styles.mono}>{rec.userId}</td>
										<td>
											{MONTH_NAMES[(rec.month || 1) - 1]} {rec.year}
										</td>
										<td className={styles.mono}>{formatPLN(rec.amount)}</td>
										<td>
											<span
												className={`${styles.statusBadge} ${
													rec.status === "PAID"
														? styles.statusActive
														: styles.statusDanger
												}`}
											>
												{rec.status === "PAID" ? "Opłacona" : "Zaległa"}
											</span>
										</td>
										<td>{formatDate(rec.paidAt)}</td>
										<td>
											<div className={styles.cardActions}>
												<button
													type="button"
													className={styles.iconBtn}
													onClick={() => {
														setEditingRecord(rec);
														setIsFormOpen(true);
													}}
													title="Edytuj"
												>
													<Edit size={15} />
												</button>
												<button
													type="button"
													className={styles.iconBtnDanger}
													onClick={() => setDeleteTarget(rec)}
													title="Usuń"
												>
													<Trash2 size={15} />
												</button>
											</div>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				) : (
					<div className={styles.sectionPad}>
						{myCurrent?.hasPendingExemption && (
							<div className={styles.exemptionBanner}>
								<Clock size={14} /> Masz złożony wniosek o zwolnienie ze składek
								— oczekuje na rozpatrzenie.
							</div>
						)}

						<div className={styles.summaryGrid}>
							<div className={styles.summaryCard}>
								<span className={styles.muted}>Bieżący miesiąc</span>
								<h3>
									{myStats?.currentMonth.monthName || "—"}{" "}
									{myStats?.currentMonth.year || ""}
								</h3>
								<span
									className={`${styles.statusBadge} ${
										myCurrent?.status === "paid" || myStats?.currentMonth.isPaid
											? styles.statusActive
											: myCurrent?.status === "suspended"
												? styles.statusRecruiting
												: styles.statusDanger
									}`}
								>
									{myCurrent?.status === "paid" ||
									myStats?.currentMonth.isPaid ? (
										<Check size={13} />
									) : (
										<AlertCircle size={13} />
									)}
									{myCurrent?.status === "suspended"
										? "Zawieszone"
										: myCurrent?.status === "paid" ||
											  myStats?.currentMonth.isPaid
											? "Opłacone"
											: "Nieopłacone"}
								</span>
							</div>
							<div className={styles.summaryCard}>
								<span className={styles.muted}>Suma wpłat</span>
								<h3>{formatPLN(myStats?.summary.totalPaid || 0)}</h3>
								<span className={styles.muted}>
									Pokryte do: {myCurrent?.coveredUntil || "—"}
								</span>
							</div>
							<div className={styles.summaryCard}>
								<span className={styles.muted}>Zaległe miesiące</span>
								<h3>{myCurrent?.overdueMonths ?? 0}</h3>
								<span className={styles.muted}>
									Opłacone wpisy: {myStats?.summary.totalPaidCount || 0}
								</span>
							</div>
						</div>

						{myCurrent?.coveredMonths && myCurrent.coveredMonths.length > 0 && (
							<div className={styles.field}>
								<label className={styles.label}>
									Twoje rozliczone miesiące
								</label>
								<div className={styles.chipsWrap}>
									{myCurrent.coveredMonths.map((m) => (
										<span key={m} className={styles.monthChip}>
											{m}
										</span>
									))}
								</div>
							</div>
						)}

						{myCurrent?.exemptMonths && myCurrent.exemptMonths.length > 0 && (
							<div className={styles.field}>
								<label className={styles.label}>
									Zwolnienia zatwierdzone (w tym w przód)
								</label>
								<div className={styles.chipsWrap}>
									{myCurrent.exemptMonths.map((m) => (
										<span key={m} className={styles.monthChip}>
											{m}
										</span>
									))}
								</div>
							</div>
						)}

						{myCurrent?.pendingExemptionMonths &&
							myCurrent.pendingExemptionMonths.length > 0 && (
								<div className={styles.field}>
									<label className={styles.label}>
										Wnioski oczekujące na rozpatrzenie
									</label>
									<div className={styles.chipsWrap}>
										{myCurrent.pendingExemptionMonths.map((m) => (
											<span key={m} className={styles.chipWarn}>
												{m} (oczekuje)
											</span>
										))}
									</div>
								</div>
							)}

						<h3 className={styles.sectionTitle}>Twoja historia wpłat</h3>
						{myHistory.length === 0 ? (
							<div className={styles.empty}>
								<Calendar size={26} strokeWidth={1.6} />
								<h3>Brak historii wpłat</h3>
								<p>
									Nie znaleziono jeszcze wpłat przypisanych do Twojego konta.
								</p>
							</div>
						) : (
							<div className={styles.tableWrap}>
								<table className={styles.table}>
									<thead>
										<tr>
											<th>Okres</th>
											<th>Tytuł przelewu</th>
											<th>Status</th>
											<th>Za ile mies.</th>
											<th>Data</th>
											<th>Kwota</th>
										</tr>
									</thead>
									<tbody>
										{myHistory.map((item, idx) => {
											const paid =
												item.status === "paid" || item.status === "PAID";
											return (
												<tr key={`${item.year}-${item.month}-${idx}`}>
													<td>
														{item.monthName ||
															MONTH_NAMES[(item.month || 1) - 1]}{" "}
														{item.year}
													</td>
													<td>
														{item.title ||
															item.description ||
															"Składka członkowska"}
													</td>
													<td>
														<span
															className={`${styles.statusBadge} ${
																paid ? styles.statusActive : styles.statusDanger
															}`}
														>
															{paid ? "Opłacone" : "Oczekujące"}
														</span>
													</td>
													<td>{item.assigned_months || 1}</td>
													<td>
														{formatDate(
															item.payment_date || item.paidAt || null,
														)}
													</td>
													<td className={styles.mono}>
														{formatPLN(item.amount)}
													</td>
												</tr>
											);
										})}
									</tbody>
								</table>
							</div>
						)}
					</div>
				)}
			</section>

			{canViewAllMembers && (
				<>
					<MemberDetailsModal
						row={selectedRow}
						canEditMonths={canViewAllMembers}
						onClose={() => setSelectedRow(null)}
						onSaveMonths={handleSaveMemberMonths}
					/>

					<ContributionFormModal
						isOpen={isFormOpen}
						editing={editingRecord}
						members={members}
						onClose={() => {
							setIsFormOpen(false);
							setEditingRecord(null);
						}}
						onSave={handleSaveRecord}
					/>

					<ConfirmDialog
						isOpen={Boolean(deleteTarget)}
						title="Usuń składkę"
						message={`Czy na pewno chcesz usunąć składkę za ${
							MONTH_NAMES[(deleteTarget?.month || 1) - 1]
						} ${deleteTarget?.year ?? ""}?`}
						confirmText="Usuń"
						cancelText="Anuluj"
						onConfirm={confirmDeleteRecord}
						onCancel={() => setDeleteTarget(null)}
					/>
				</>
			)}
		</div>
	);
}
