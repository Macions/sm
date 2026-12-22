import React, { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import {
	AlertCircle,
	Calendar,
	CheckCircle,
	ChevronDown,
	ChevronRight,
	Clock,
	Download,
	Eye,
	FileText,
	Filter,
	LayoutGrid,
	List,
	Plus,
	Receipt,
	RefreshCw,
	Search,
	Users,
	X,
	XCircle,
} from "lucide-react";
import { ConfirmDialog } from "../../../components/common/ConfirmDialog";
import { useAuth } from "@/hooks/useAuth";
import { logger } from "@/utils/logger";
import styles from "./ContributionExemptionTab.module.css";

type ExemptionStatus = "pending" | "approved" | "rejected" | "cancelled";
type PeriodType = "single" | "range";
type UserRole = "admin" | "coordinator" | "member" | "board" | "zarząd";

interface ExemptionUser {
	id: number;
	first_name: string;
	last_name: string;
	email?: string;
	team?: string;
}

interface ExemptionReviewer {
	id: number;
	first_name: string;
	last_name: string;
}

interface ExemptionRequest {
	id: number;
	user: ExemptionUser;
	periodType: PeriodType;
	startYear: number;
	startMonth: number;
	endYear: number;
	endMonth: number;
	reason: string | null;
	status: ExemptionStatus;
	reviewer: ExemptionReviewer | null;
	reviewed_at: string | null;
	review_comment: string | null;
	created_at: string;
}

const API_BASE = "/api";

const MONTHS = [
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

const STATUS_LABELS: Record<ExemptionStatus, string> = {
	pending: "Oczekuje",
	approved: "Zaakceptowany",
	rejected: "Odrzucony",
	cancelled: "Anulowany",
};

const STATUS_CLASSES: Record<ExemptionStatus, string> = {
	pending: styles.statusPending,
	approved: styles.statusApproved,
	rejected: styles.statusRejected,
	cancelled: styles.statusCancelled,
};

function getAuthHeaders(): Record<string, string> {
	const token =
		localStorage.getItem("accessToken") ||
		localStorage.getItem("token") ||
		localStorage.getItem("authToken");
	return token
		? { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }
		: { "Content-Type": "application/json" };
}

function isManagerRole(role?: string): boolean {
	return role === "admin" || role === "board" || role === "zarząd";
}

function fullName(
	p?: { first_name?: string; last_name?: string } | null,
): string {
	if (!p) return "—";
	return `${p.first_name || ""} ${p.last_name || ""}`.trim() || "—";
}

function initials(
	p?: { first_name?: string; last_name?: string } | null,
): string {
	const a = p?.first_name?.[0] || "";
	const b = p?.last_name?.[0] || "";
	return `${a}${b}`.toUpperCase() || "?";
}

function formatDateTime(value?: string | null): string {
	if (!value) return "—";
	const d = new Date(value);
	if (Number.isNaN(d.getTime())) return "—";
	return d.toLocaleDateString("pl-PL", {
		year: "numeric",
		month: "short",
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	});
}

function getMonthsCount(req: ExemptionRequest): number {
	const startIndex = req.startYear * 12 + req.startMonth;
	const endIndex = req.endYear * 12 + req.endMonth;
	return Math.max(1, endIndex - startIndex + 1);
}

function formatPeriod(req: ExemptionRequest): string {
	const start = `${MONTHS[(req.startMonth || 1) - 1]} ${req.startYear}`;
	if (
		req.periodType === "single" ||
		(req.startYear === req.endYear && req.startMonth === req.endMonth)
	) {
		return start;
	}
	const end = `${MONTHS[(req.endMonth || 1) - 1]} ${req.endYear}`;
	return `${start} – ${end}`;
}

interface ExemptionCardProps {
	request: ExemptionRequest;
	currentUserId: number;
	canManage: boolean;
	selected: boolean;
	compact: boolean;
	onToggleSelect: (id: number) => void;
	onView: (request: ExemptionRequest) => void;
	onStatusChange: (
		id: number,
		status: ExemptionStatus,
		comment?: string,
	) => void;
	onRequestCancel: (id: number) => void;
}

function ExemptionCard({
	request,
	currentUserId,
	canManage,
	selected,
	compact,
	onToggleSelect,
	onView,
	onStatusChange,
	onRequestCancel,
}: ExemptionCardProps) {
	const [expanded, setExpanded] = useState(false);
	const [decisionOpen, setDecisionOpen] = useState(false);
	const [comment, setComment] = useState("");

	const monthsCount = getMonthsCount(request);
	const isOwnerPending =
		!canManage &&
		request.user?.id === currentUserId &&
		request.status === "pending";
	const hasExtra = Boolean(request.review_comment) || Boolean(request.reviewer);

	const submitDecision = (status: "approved" | "rejected") => {
		onStatusChange(request.id, status, comment.trim() || undefined);
		setDecisionOpen(false);
		setComment("");
	};

	return (
		<article className={`${styles.card} ${compact ? styles.cardCompact : ""}`}>
			<div className={styles.cardHeader}>
				<div className={styles.cardUser}>
					{canManage && request.status === "pending" && (
						<input
							type="checkbox"
							checked={selected}
							onChange={() => onToggleSelect(request.id)}
							aria-label={`Zaznacz wniosek: ${fullName(request.user)}`}
						/>
					)}
					<div className={styles.avatar}>{initials(request.user)}</div>
					<div className={styles.cardUserInfo}>
						<h3 className={styles.cardUserName}>{fullName(request.user)}</h3>
						<span className={styles.cardUserMeta}>
							<Users size={12} />
							{request.user?.team || request.user?.email || "Członek SM"}
						</span>
					</div>
				</div>

				<div className={styles.cardBadges}>
					<span
						className={`${styles.statusBadge} ${
							STATUS_CLASSES[request.status] || ""
						}`}
					>
						{request.status === "approved" ? (
							<CheckCircle size={13} />
						) : request.status === "rejected" ? (
							<XCircle size={13} />
						) : (
							<Clock size={13} />
						)}
						{STATUS_LABELS[request.status] || request.status}
					</span>
					<span className={styles.typeBadge}>
						<Receipt size={13} />
						Zwolnienie ze składek
					</span>
				</div>
			</div>

			<div className={styles.cardMetaRow}>
				<span className={styles.periodText}>
					<Calendar size={14} />
					<strong>{formatPeriod(request)}</strong>
					<span className={styles.muted}>
						({monthsCount}{" "}
						{monthsCount === 1
							? "miesiąc"
							: monthsCount < 5
								? "miesiące"
								: "miesięcy"}
						)
					</span>
				</span>
				<span className={styles.muted}>
					Złożono: {formatDateTime(request.created_at)}
				</span>
			</div>

			{!compact && request.reason && (
				<p className={styles.reasonText}>
					<strong>Uzasadnienie:</strong> {request.reason}
				</p>
			)}

			{request.reviewer && request.status !== "pending" && (
				<div
					className={`${styles.approvalNote} ${
						request.status === "approved"
							? styles.approvalApproved
							: styles.approvalRejected
					}`}
				>
					<span>
						{request.status === "approved" ? "Zatwierdził" : "Odrzucił"}:{" "}
						<strong>{fullName(request.reviewer)}</strong>
						{request.reviewed_at && ` (${formatDateTime(request.reviewed_at)})`}
					</span>
				</div>
			)}

			{decisionOpen && canManage && request.status === "pending" && (
				<div className={styles.decisionBox}>
					<textarea
						className={styles.textarea}
						rows={2}
						value={comment}
						onChange={(e) => setComment(e.target.value)}
						placeholder="Komentarz zarządu (opcjonalnie)..."
					/>
					<div className={styles.decisionActions}>
						<button
							type="button"
							className={`${styles.btn} ${styles.btnApprove} ${styles.btnSm}`}
							onClick={() => submitDecision("approved")}
						>
							<CheckCircle size={14} /> Zatwierdź
						</button>
						<button
							type="button"
							className={`${styles.btn} ${styles.btnDanger} ${styles.btnSm}`}
							onClick={() => submitDecision("rejected")}
						>
							<XCircle size={14} /> Odrzuć
						</button>
						<button
							type="button"
							className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}
							onClick={() => setDecisionOpen(false)}
						>
							Anuluj
						</button>
					</div>
				</div>
			)}

			{expanded && hasExtra && (
				<div className={styles.cardDetails}>
					{request.review_comment && (
						<div className={styles.commentBox}>
							<strong>Komentarz decyzyjny:</strong>
							<p>{request.review_comment}</p>
						</div>
					)}
				</div>
			)}

			<div className={styles.cardFooter}>
				{hasExtra ? (
					<button
						type="button"
						className={styles.expandBtn}
						onClick={() => setExpanded((prev) => !prev)}
					>
						{expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
						{expanded ? "Zwiń szczegóły" : "Pokaż szczegóły"}
					</button>
				) : (
					<span />
				)}

				<div className={styles.cardActionButtons}>
					<button
						type="button"
						className={styles.iconBtn}
						onClick={() => onView(request)}
						title="Podgląd"
					>
						<Eye size={15} />
					</button>

					{canManage && request.status === "pending" && (
						<>
							<button
								type="button"
								className={`${styles.iconBtn} ${styles.iconBtnApprove}`}
								onClick={() => onStatusChange(request.id, "approved")}
								title="Szybka akceptacja"
							>
								<CheckCircle size={15} />
							</button>
							<button
								type="button"
								className={styles.iconBtn}
								onClick={() => setDecisionOpen((prev) => !prev)}
								title="Decyzja z komentarzem"
							>
								<FileText size={15} />
							</button>
							<button
								type="button"
								className={`${styles.iconBtn} ${styles.iconBtnReject}`}
								onClick={() => onStatusChange(request.id, "rejected")}
								title="Odrzuć"
							>
								<XCircle size={15} />
							</button>
						</>
					)}

					{isOwnerPending && (
						<button
							type="button"
							className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}
							onClick={() => onRequestCancel(request.id)}
						>
							Anuluj wniosek
						</button>
					)}
				</div>
			</div>
		</article>
	);
}

interface ExemptionFormModalProps {
	isOpen: boolean;
	onClose: () => void;
	onCreated: () => Promise<void>;
}

function ExemptionFormModal({
	isOpen,
	onClose,
	onCreated,
}: ExemptionFormModalProps) {
	const now = new Date();
	const currentYear = now.getFullYear();
	const years = [currentYear - 1, currentYear, currentYear + 1];

	const [periodType, setPeriodType] = useState<PeriodType>("single");
	const [startMonth, setStartMonth] = useState<number>(now.getMonth() + 1);
	const [startYear, setStartYear] = useState<number>(currentYear);
	const [endMonth, setEndMonth] = useState<number>(now.getMonth() + 1);
	const [endYear, setEndYear] = useState<number>(currentYear);
	const [reason, setReason] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);

	if (!isOpen) return null;

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		const effEndYear = periodType === "single" ? startYear : endYear;
		const effEndMonth = periodType === "single" ? startMonth : endMonth;

		if (effEndYear * 12 + effEndMonth < startYear * 12 + startMonth) {
			setError("Koniec okresu nie może być wcześniejszy niż początek okresu.");
			return;
		}

		setSubmitting(true);
		setError(null);
		try {
			const res = await fetch(`${API_BASE}/contribution-exemption-requests`, {
				method: "POST",
				headers: getAuthHeaders(),
				body: JSON.stringify({
					periodType,
					startYear,
					startMonth,
					endYear: effEndYear,
					endMonth: effEndMonth,
					reason: reason.trim() || undefined,
				}),
			});
			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				throw new Error(data?.error || "Nie udało się złożyć wniosku");
			}
			toast.success("Wniosek o zwolnienie ze składek został wysłany");
			setReason("");
			await onCreated();
			onClose();
		} catch (err) {
			setError(
				err instanceof Error ? err.message : "Nie udało się złożyć wniosku",
			);
		} finally {
			setSubmitting(false);
		}
	};

	return (
		<div className={styles.modalOverlay} onClick={onClose}>
			<div className={styles.modal} onClick={(e) => e.stopPropagation()}>
				<div className={styles.modalHeader}>
					<h2 className={styles.modalTitle}>
						Nowy wniosek o zwolnienie ze składek
					</h2>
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
						<div className={styles.modeSwitch}>
							<button
								type="button"
								className={`${styles.modeBtn} ${
									periodType === "single" ? styles.modeBtnActive : ""
								}`}
								onClick={() => setPeriodType("single")}
							>
								Pojedynczy miesiąc
							</button>
							<button
								type="button"
								className={`${styles.modeBtn} ${
									periodType === "range" ? styles.modeBtnActive : ""
								}`}
								onClick={() => setPeriodType("range")}
							>
								Zakres miesięcy
							</button>
						</div>

						<div className={styles.periodGrid}>
							<div className={styles.field}>
								<label className={styles.label}>
									{periodType === "single" ? "Miesiąc" : "Od (miesiąc)"}
								</label>
								<select
									className={styles.select}
									value={startMonth}
									onChange={(e) => setStartMonth(Number(e.target.value))}
								>
									{MONTHS.map((m, idx) => (
										<option key={m} value={idx + 1}>
											{m}
										</option>
									))}
								</select>
							</div>

							<div className={styles.field}>
								<label className={styles.label}>
									{periodType === "single" ? "Rok" : "Od (rok)"}
								</label>
								<select
									className={styles.select}
									value={startYear}
									onChange={(e) => setStartYear(Number(e.target.value))}
								>
									{years.map((y) => (
										<option key={y} value={y}>
											{y}
										</option>
									))}
								</select>
							</div>

							{periodType === "range" && (
								<>
									<div className={styles.field}>
										<label className={styles.label}>Do (miesiąc)</label>
										<select
											className={styles.select}
											value={endMonth}
											onChange={(e) => setEndMonth(Number(e.target.value))}
										>
											{MONTHS.map((m, idx) => (
												<option key={m} value={idx + 1}>
													{m}
												</option>
											))}
										</select>
									</div>

									<div className={styles.field}>
										<label className={styles.label}>Do (rok)</label>
										<select
											className={styles.select}
											value={endYear}
											onChange={(e) => setEndYear(Number(e.target.value))}
										>
											{years.map((y) => (
												<option key={y} value={y}>
													{y}
												</option>
											))}
										</select>
									</div>
								</>
							)}
						</div>

						<div className={styles.field}>
							<label className={styles.label}>Uzasadnienie (opcjonalnie)</label>
							<textarea
								className={styles.textarea}
								rows={3}
								value={reason}
								onChange={(e) => setReason(e.target.value)}
								placeholder="Krótki powód prośby o zwolnienie ze składek..."
							/>
						</div>

						{error && (
							<div className={styles.errorBox}>
								<AlertCircle size={16} />
								<span>{error}</span>
							</div>
						)}
					</div>

					<div className={styles.modalFooter}>
						<button
							type="button"
							className={`${styles.btn} ${styles.btnSecondary}`}
							onClick={onClose}
							disabled={submitting}
						>
							Anuluj
						</button>
						<button
							type="submit"
							className={`${styles.btn} ${styles.btnPrimary}`}
							disabled={submitting}
						>
							{submitting ? "Wysyłanie…" : "Wyślij wniosek"}
						</button>
					</div>
				</form>
			</div>
		</div>
	);
}

export default function ContributionExemptionTab() {
	const { user } = useAuth();
	const role = user?.role as UserRole | undefined;
	const canManage = isManagerRole(role);
	const currentUserId = Number(user?.id);

	const [requests, setRequests] = useState<ExemptionRequest[]>([]);
	const [loading, setLoading] = useState(true);
	const [refreshing, setRefreshing] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const [searchTerm, setSearchTerm] = useState("");
	const [statusFilter, setStatusFilter] = useState<ExemptionStatus | "all">(
		"all",
	);
	const [onlyPending, setOnlyPending] = useState(false);
	const [compactView, setCompactView] = useState(false);

	const [selectedIds, setSelectedIds] = useState<number[]>([]);
	const [formModalOpen, setFormModalOpen] = useState(false);
	const [viewingRequest, setViewingRequest] = useState<ExemptionRequest | null>(
		null,
	);
	const [cancelId, setCancelId] = useState<number | null>(null);

	const loadRequests = useCallback(async (isRefresh = false) => {
		try {
			if (isRefresh) setRefreshing(true);
			else setLoading(true);
			setError(null);

			const res = await fetch(`${API_BASE}/contribution-exemption-requests`, {
				headers: getAuthHeaders(),
			});
			const data = await res.json().catch(() => []);
			if (!res.ok) {
				throw new Error(data?.error || "Nie udało się pobrać wniosków");
			}
			setRequests(Array.isArray(data) ? data : []);
		} catch (err) {
			logger.error("[ContributionExemptionTab] Błąd:", err);
			setError(
				err instanceof Error ? err.message : "Nie udało się pobrać wniosków",
			);
		} finally {
			setLoading(false);
			setRefreshing(false);
		}
	}, []);

	useEffect(() => {
		loadRequests(false);
	}, [loadRequests]);

	const stats = useMemo(() => {
		const pending = requests.filter((r) => r.status === "pending").length;
		const approved = requests.filter((r) => r.status === "approved").length;
		const rejected = requests.filter((r) => r.status === "rejected").length;
		const totalMonths = requests
			.filter((r) => r.status === "approved")
			.reduce((acc, r) => acc + getMonthsCount(r), 0);
		return { pending, approved, rejected, totalMonths };
	}, [requests]);

	const myPending = useMemo(
		() =>
			requests.find(
				(r) => r.user?.id === currentUserId && r.status === "pending",
			),
		[requests, currentUserId],
	);

	const filteredRequests = useMemo(() => {
		const q = searchTerm.trim().toLowerCase();
		return requests.filter((r) => {
			if (onlyPending && r.status !== "pending") return false;
			if (statusFilter !== "all" && r.status !== statusFilter) return false;
			if (!q) return true;
			const name = fullName(r.user).toLowerCase();
			const period = formatPeriod(r).toLowerCase();
			const reason = (r.reason || "").toLowerCase();
			return name.includes(q) || period.includes(q) || reason.includes(q);
		});
	}, [requests, searchTerm, statusFilter, onlyPending]);

	const handleStatusChange = async (
		id: number,
		status: ExemptionStatus,
		comment?: string,
	) => {
		try {
			const res = await fetch(
				`${API_BASE}/contribution-exemption-requests/${id}`,
				{
					method: "PUT",
					headers: getAuthHeaders(),
					body: JSON.stringify({ status, comment }),
				},
			);
			const data = await res.json().catch(() => ({}));
			if (!res.ok) {
				throw new Error(data?.error || "Nie udało się zaktualizować wniosku");
			}
			toast.success(
				status === "approved"
					? "Wniosek zatwierdzony"
					: status === "rejected"
						? "Wniosek odrzucony"
						: "Wniosek anulowany",
			);
			setSelectedIds((prev) => prev.filter((item) => item !== id));
			await loadRequests(true);
		} catch (err) {
			toast.error(
				err instanceof Error ? err.message : "Błąd aktualizacji wniosku",
			);
		}
	};

	const handleBulkDecision = async (status: "approved" | "rejected") => {
		if (!selectedIds.length) return;
		const results = await Promise.allSettled(
			selectedIds.map((id) =>
				fetch(`${API_BASE}/contribution-exemption-requests/${id}`, {
					method: "PUT",
					headers: getAuthHeaders(),
					body: JSON.stringify({ status }),
				}).then(async (r) => {
					if (!r.ok) throw new Error(String(id));
				}),
			),
		);
		const ok = results.filter((r) => r.status === "fulfilled").length;
		toast.success(`Przetworzono ${ok} z ${selectedIds.length} wniosków`);
		setSelectedIds([]);
		await loadRequests(true);
	};

	const exportCsv = () => {
		const header = [
			"Członek",
			"E-mail",
			"Okres",
			"Liczba miesięcy",
			"Status",
			"Uzasadnienie",
		];
		const rows = filteredRequests.map((r) => [
			fullName(r.user),
			r.user?.email || "",
			formatPeriod(r),
			String(getMonthsCount(r)),
			STATUS_LABELS[r.status],
			r.reason || "",
		]);
		const csv = [header, ...rows]
			.map((row) =>
				row.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(";"),
			)
			.join("\n");
		const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
		const url = URL.createObjectURL(blob);
		const a = document.createElement("a");
		a.href = url;
		a.download = `zwolnienia-skladki-${new Date().toISOString().slice(0, 10)}.csv`;
		a.click();
		URL.revokeObjectURL(url);
	};

	if (loading) {
		return <div className={styles.stateBox}>Ładowanie wniosków…</div>;
	}
	if (error) {
		return (
			<div className={`${styles.stateBox} ${styles.stateError}`}>{error}</div>
		);
	}

	return (
		<div className={styles.wrapper}>
			<div className={styles.topBar}>
				<div className={styles.headerText}>
					<h2 className={styles.title}>Zwolnienie ze składek</h2>
					<p className={styles.subtitle}>
						{canManage
							? "Panel zarządu: rozpatruj wnioski o zwolnienie, obsługuj akcje zbiorcze i eksportuj raporty."
							: "Złóż wniosek o zwolnienie ze składek dla wybranego miesiąca lub zakresu miesięcy."}
					</p>
				</div>

				<div className={styles.toolbarActions}>
					<button
						type="button"
						className={`${styles.btn} ${styles.btnGhost}`}
						onClick={() => loadRequests(true)}
						disabled={refreshing}
					>
						<RefreshCw
							size={15}
							className={refreshing ? styles.spinIcon : undefined}
						/>{" "}
						Odśwież
					</button>
					<button
						type="button"
						className={`${styles.btn} ${styles.btnSecondary}`}
						onClick={exportCsv}
					>
						<Download size={15} /> Eksport CSV
					</button>
					{!myPending && (
						<button
							type="button"
							className={`${styles.btn} ${styles.btnPrimary}`}
							onClick={() => setFormModalOpen(true)}
						>
							<Plus size={15} /> Zgłoś zwolnienie
						</button>
					)}
				</div>
			</div>

			<div className={styles.metaStrip}>
				<span>
					Oczekujące: <strong>{stats.pending}</strong>
				</span>
				<span className={styles.dot} aria-hidden="true" />
				<span>
					Zaakceptowane: <strong>{stats.approved}</strong>
				</span>
				<span className={styles.dot} aria-hidden="true" />
				<span>
					Odrzucone: <strong>{stats.rejected}</strong>
				</span>
				<span className={styles.dot} aria-hidden="true" />
				<span>
					Zwolnione miesiące: <strong>{stats.totalMonths}</strong>
				</span>
			</div>

			{myPending && (
				<div className={styles.infoBox}>
					<Clock size={16} />
					<span>
						Masz już oczekujący wniosek o zwolnienie ze składek (
						<strong>{formatPeriod(myPending)}</strong>).
					</span>
				</div>
			)}

			<section className={styles.panel}>
				<div className={styles.toolbar}>
					<div className={styles.searchBox}>
						<Search size={16} className={styles.searchIcon} />
						<input
							className={styles.searchInput}
							value={searchTerm}
							onChange={(e) => setSearchTerm(e.target.value)}
							placeholder="Szukaj po osobie, okresie lub uzasadnieniu..."
						/>
						{searchTerm && (
							<button
								type="button"
								className={styles.searchClear}
								onClick={() => setSearchTerm("")}
								aria-label="Wyczyść wyszukiwanie"
							>
								<X size={14} />
							</button>
						)}
					</div>

					<select
						className={styles.select}
						value={statusFilter}
						onChange={(e) =>
							setStatusFilter(e.target.value as ExemptionStatus | "all")
						}
					>
						<option value="all">Wszystkie statusy</option>
						<option value="pending">Oczekujące</option>
						<option value="approved">Zaakceptowane</option>
						<option value="rejected">Odrzucone</option>
						<option value="cancelled">Anulowane</option>
					</select>

					{canManage && (
						<button
							type="button"
							className={`${styles.btn} ${
								onlyPending ? styles.btnActiveFilter : styles.btnSecondary
							}`}
							onClick={() => setOnlyPending((p) => !p)}
						>
							<Filter size={15} /> Do rozpatrzenia
						</button>
					)}

					<div className={styles.viewSwitch}>
						<button
							type="button"
							className={`${styles.viewBtn} ${
								!compactView ? styles.viewBtnActive : ""
							}`}
							onClick={() => setCompactView(false)}
							aria-label="Widok szczegółowy"
						>
							<List size={15} />
						</button>
						<button
							type="button"
							className={`${styles.viewBtn} ${
								compactView ? styles.viewBtnActive : ""
							}`}
							onClick={() => setCompactView(true)}
							aria-label="Widok kompaktowy"
						>
							<LayoutGrid size={15} />
						</button>
					</div>
				</div>

				{canManage && selectedIds.length > 0 && (
					<div className={styles.bulkBar}>
						<span>
							<AlertCircle size={15} /> Zaznaczono:{" "}
							<strong>{selectedIds.length}</strong>
						</span>
						<div className={styles.decisionActions}>
							<button
								type="button"
								className={`${styles.btn} ${styles.btnApprove} ${styles.btnSm}`}
								onClick={() => handleBulkDecision("approved")}
							>
								Zatwierdź zaznaczone
							</button>
							<button
								type="button"
								className={`${styles.btn} ${styles.btnDanger} ${styles.btnSm}`}
								onClick={() => handleBulkDecision("rejected")}
							>
								Odrzuć zaznaczone
							</button>
							<button
								type="button"
								className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}
								onClick={() => setSelectedIds([])}
							>
								Odznacz
							</button>
						</div>
					</div>
				)}

				{filteredRequests.length === 0 ? (
					<div className={styles.stateBox}>
						Brak wniosków spełniających wybrane kryteria.
					</div>
				) : (
					<div className={styles.cardsList}>
						{filteredRequests.map((req) => (
							<ExemptionCard
								key={req.id}
								request={req}
								currentUserId={currentUserId}
								canManage={canManage}
								selected={selectedIds.includes(req.id)}
								compact={compactView}
								onToggleSelect={(id) =>
									setSelectedIds((prev) =>
										prev.includes(id)
											? prev.filter((item) => item !== id)
											: [...prev, id],
									)
								}
								onView={(item) => setViewingRequest(item)}
								onStatusChange={handleStatusChange}
								onRequestCancel={(id) => setCancelId(id)}
							/>
						))}
					</div>
				)}
			</section>

			<ExemptionFormModal
				isOpen={formModalOpen}
				onClose={() => setFormModalOpen(false)}
				onCreated={() => loadRequests(true)}
			/>

			{viewingRequest && (
				<div
					className={styles.modalOverlay}
					onClick={() => setViewingRequest(null)}
				>
					<div className={styles.modal} onClick={(e) => e.stopPropagation()}>
						<div className={styles.modalHeader}>
							<h2 className={styles.modalTitle}>Podgląd wniosku</h2>
							<button
								type="button"
								className={styles.modalClose}
								onClick={() => setViewingRequest(null)}
								aria-label="Zamknij"
							>
								<X size={18} />
							</button>
						</div>
						<div className={styles.modalBody}>
							<p>
								<strong>Wnioskodawca:</strong> {fullName(viewingRequest.user)} (
								{viewingRequest.user?.email || "—"})
							</p>
							<p>
								<strong>Okres:</strong> {formatPeriod(viewingRequest)}
							</p>
							<p>
								<strong>Status:</strong> {STATUS_LABELS[viewingRequest.status]}
							</p>
							<p>
								<strong>Złożono:</strong>{" "}
								{formatDateTime(viewingRequest.created_at)}
							</p>
							{viewingRequest.reason && (
								<div className={styles.commentBox}>
									<strong>Uzasadnienie:</strong>
									<p>{viewingRequest.reason}</p>
								</div>
							)}
							{viewingRequest.review_comment && (
								<div className={styles.commentBox}>
									<strong>Komentarz decyzyjny:</strong>
									<p>{viewingRequest.review_comment}</p>
								</div>
							)}
						</div>
						<div className={styles.modalFooter}>
							<button
								type="button"
								className={`${styles.btn} ${styles.btnSecondary}`}
								onClick={() => setViewingRequest(null)}
							>
								Zamknij
							</button>
						</div>
					</div>
				</div>
			)}

			<ConfirmDialog
				isOpen={cancelId !== null}
				title="Anuluj wniosek"
				message="Czy na pewno chcesz anulować ten wniosek o zwolnienie ze składek?"
				confirmText="Tak, anuluj"
				onConfirm={async () => {
					if (cancelId === null) return;
					const id = cancelId;
					setCancelId(null);
					await handleStatusChange(id, "cancelled");
				}}
				onCancel={() => setCancelId(null)}
			/>
		</div>
	);
}
