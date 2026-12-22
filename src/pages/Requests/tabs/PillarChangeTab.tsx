import { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import {
	AlertCircle,
	CheckCircle,
	Clock,
	Plus,
	X,
	XCircle,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import styles from "./PillarChangeTab.module.css";

interface PillarOption {
	id: number;
	name: string;
}

interface PillarRequest {
	id: number;
	user: {
		id: number;
		first_name: string;
		last_name: string;
		email: string;
	};
	fromPillar: PillarOption | null;
	toPillar: PillarOption | null;
	reason: string | null;
	status: "pending" | "approved" | "rejected" | "cancelled";
	reviewer: { id: number; first_name: string; last_name: string } | null;
	reviewed_at: string | null;
	review_comment: string | null;
	created_at: string;
}

type StatusFilter = "all" | "pending" | "approved" | "rejected" | "cancelled";

const API_BASE = "/api";

function getToken(): string | null {
	return (
		localStorage.getItem("accessToken") ||
		localStorage.getItem("token") ||
		localStorage.getItem("authToken")
	);
}

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
	const token = getToken();
	const res = await fetch(url, {
		...init,
		headers: {
			"Content-Type": "application/json",
			...(token ? { Authorization: `Bearer ${token}` } : {}),
			...(init?.headers || {}),
		},
		credentials: "include",
	});
	if (!res.ok) {
		const text = await res.text().catch(() => "");
		let message = `HTTP ${res.status}`;
		try {
			const json = JSON.parse(text);
			if (json.error) message = json.error;
		} catch {
			// ignoruj błąd parsowania JSON
		}
		throw new Error(message);
	}
	return (await res.json()) as T;
}

const STATUS_LABEL: Record<PillarRequest["status"], string> = {
	pending: "Oczekujący",
	approved: "Zatwierdzony",
	rejected: "Odrzucony",
	cancelled: "Anulowany",
};

const FILTER_OPTIONS: ReadonlyArray<{ key: StatusFilter; label: string }> = [
	{ key: "all", label: "Wszystkie" },
	{ key: "pending", label: "Oczekujące" },
	{ key: "approved", label: "Zatwierdzone" },
	{ key: "rejected", label: "Odrzucone" },
	{ key: "cancelled", label: "Anulowane" },
];

function fullName(p?: { first_name?: string; last_name?: string } | null) {
	if (!p) return "—";
	const n = `${p.first_name || ""} ${p.last_name || ""}`.trim();
	return n || "—";
}

function initials(p?: { first_name?: string; last_name?: string } | null) {
	const a = p?.first_name?.[0] || "";
	const b = p?.last_name?.[0] || "";
	return `${a}${b}`.toUpperCase() || "?";
}

function fmtDate(v?: string | null) {
	if (!v) return "—";
	const d = new Date(v);
	if (Number.isNaN(d.getTime())) return "—";
	return d.toLocaleDateString("pl-PL", {
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
	});
}

export default function PillarChangeTab() {
	const { user } = useAuth();
	const isAdminOrBoard = user?.role === "admin" || user?.role === "board";
	const currentUserId = Number(user?.id);

	const [pillars, setPillars] = useState<PillarOption[]>([]);
	const [requests, setRequests] = useState<PillarRequest[]>([]);
	const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);

	const [formOpen, setFormOpen] = useState(false);
	const [toPillarId, setToPillarId] = useState<string>("");
	const [reason, setReason] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [submitError, setSubmitError] = useState<string | null>(null);

	const [reviewingId, setReviewingId] = useState<number | null>(null);
	const [reviewComment, setReviewComment] = useState("");
	const [reviewSubmitting, setReviewSubmitting] = useState(false);
	const [confirmCancelId, setConfirmCancelId] = useState<number | null>(null);
	const [cancellingId, setCancellingId] = useState<number | null>(null);

	const loadAll = useCallback(async () => {
		setLoading(true);
		setError(null);
		try {
			const [pillarsRes, requestsRes] = await Promise.all([
				apiFetch<Array<{ id: number; name?: string }>>(`${API_BASE}/teams`),
				apiFetch<PillarRequest[]>(`${API_BASE}/pillar-requests`),
			]);

			const filary = pillarsRes
				.filter((t) => String(t.name || "").startsWith("Filar "))
				.map((t) => ({ id: t.id, name: String(t.name) }));

			setPillars(filary);
			setRequests(Array.isArray(requestsRes) ? requestsRes : []);
		} catch (e: unknown) {
			setError(e instanceof Error ? e.message : "Nie udało się pobrać danych");
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		loadAll();
	}, [loadAll]);

	const handleSubmit = async () => {
		if (!toPillarId) {
			setSubmitError("Wybierz filar docelowy");
			return;
		}
		setSubmitting(true);
		setSubmitError(null);
		try {
			await apiFetch(`${API_BASE}/pillar-requests`, {
				method: "POST",
				body: JSON.stringify({
					toPillarId: Number(toPillarId),
					reason: reason.trim() || undefined,
				}),
			});
			setFormOpen(false);
			setToPillarId("");
			setReason("");
			toast.success("Wniosek o zmianę filaru został wysłany");
			await loadAll();
		} catch (e: unknown) {
			setSubmitError(
				e instanceof Error ? e.message : "Nie udało się złożyć wniosku",
			);
		} finally {
			setSubmitting(false);
		}
	};

	const handleReview = async (id: number, status: "approved" | "rejected") => {
		setReviewSubmitting(true);
		try {
			await apiFetch(`${API_BASE}/pillar-requests/${id}`, {
				method: "PUT",
				body: JSON.stringify({
					status,
					comment: reviewComment.trim() || undefined,
				}),
			});
			setReviewingId(null);
			setReviewComment("");
			toast.success(
				status === "approved" ? "Wniosek zatwierdzony" : "Wniosek odrzucony",
			);
			await loadAll();
		} catch (e: unknown) {
			toast.error(
				e instanceof Error ? e.message : "Nie udało się rozpatrzyć wniosku",
			);
		} finally {
			setReviewSubmitting(false);
		}
	};

	const handleCancel = async (id: number) => {
		setCancellingId(id);
		try {
			await apiFetch(`${API_BASE}/pillar-requests/${id}`, {
				method: "PUT",
				body: JSON.stringify({ status: "cancelled" }),
			});
			setConfirmCancelId(null);
			toast.success("Wniosek został anulowany");
			await loadAll();
		} catch (e: unknown) {
			toast.error(e instanceof Error ? e.message : "Nie udało się anulować");
		} finally {
			setCancellingId(null);
		}
	};

	const myPendingRequest = useMemo(
		() =>
			requests.find(
				(r) => r.user?.id === currentUserId && r.status === "pending",
			),
		[requests, currentUserId],
	);

	const filteredRequests = useMemo(
		() =>
			statusFilter === "all"
				? requests
				: requests.filter((r) => r.status === statusFilter),
		[requests, statusFilter],
	);

	const counts = useMemo<Record<StatusFilter, number>>(
		() => ({
			all: requests.length,
			pending: requests.filter((r) => r.status === "pending").length,
			approved: requests.filter((r) => r.status === "approved").length,
			rejected: requests.filter((r) => r.status === "rejected").length,
			cancelled: requests.filter((r) => r.status === "cancelled").length,
		}),
		[requests],
	);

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
					<h2 className={styles.title}>Zmiana filaru</h2>
					<p className={styles.subtitle}>
						Złóż wniosek o przeniesienie do innego filaru. Zostanie on
						rozpatrzony przez zarząd.
					</p>
				</div>

				{!formOpen && !myPendingRequest && (
					<button
						type="button"
						className={`${styles.btn} ${styles.btnPrimary}`}
						onClick={() => setFormOpen(true)}
					>
						<Plus size={15} />
						Zgłoś zmianę filaru
					</button>
				)}
			</div>

			<div className={styles.metaStrip}>
				<span>
					Łącznie: <strong>{counts.all}</strong>
				</span>
				<span className={styles.dot} aria-hidden="true" />
				<span>
					Oczekujące: <strong>{counts.pending}</strong>
				</span>
				<span className={styles.dot} aria-hidden="true" />
				<span>
					Zatwierdzone: <strong>{counts.approved}</strong>
				</span>
			</div>

			{myPendingRequest && !formOpen && (
				<div className={styles.infoBox}>
					<Clock size={16} />
					<span>
						Masz już wniosek w trakcie rozpatrywania. Poczekaj na decyzję
						zarządu.
					</span>
				</div>
			)}

			{formOpen && (
				<div className={styles.formPanel}>
					<div className={styles.formHeader}>
						<h3 className={styles.formTitle}>Nowy wniosek</h3>
						<button
							type="button"
							className={styles.iconBtn}
							onClick={() => {
								setFormOpen(false);
								setSubmitError(null);
							}}
							aria-label="Zamknij"
						>
							<X size={18} />
						</button>
					</div>

					<div className={styles.formBody}>
						<div className={styles.field}>
							<label className={styles.label} htmlFor="pillar-target">
								Filar docelowy
							</label>
							<select
								id="pillar-target"
								className={styles.select}
								value={toPillarId}
								onChange={(e) => setToPillarId(e.target.value)}
							>
								<option value="">— wybierz filar —</option>
								{pillars.map((p) => (
									<option key={p.id} value={p.id}>
										{p.name}
									</option>
								))}
							</select>
						</div>

						<div className={styles.field}>
							<label className={styles.label} htmlFor="pillar-reason">
								Powód (opcjonalnie)
							</label>
							<textarea
								id="pillar-reason"
								className={styles.textarea}
								value={reason}
								onChange={(e) => setReason(e.target.value)}
								rows={4}
								placeholder="Dlaczego chcesz zmienić filar?"
							/>
						</div>

						{submitError && (
							<div className={styles.errorBox}>
								<AlertCircle size={16} />
								<span>{submitError}</span>
							</div>
						)}
					</div>

					<div className={styles.formFooter}>
						<button
							type="button"
							className={`${styles.btn} ${styles.btnSecondary}`}
							onClick={() => setFormOpen(false)}
							disabled={submitting}
						>
							Anuluj
						</button>
						<button
							type="button"
							className={`${styles.btn} ${styles.btnPrimary}`}
							onClick={handleSubmit}
							disabled={submitting}
						>
							{submitting ? "Wysyłanie…" : "Wyślij wniosek"}
						</button>
					</div>
				</div>
			)}

			<section className={styles.panel}>
				<div className={styles.tabsBar} role="tablist">
					{FILTER_OPTIONS.map((opt) => (
						<button
							key={opt.key}
							type="button"
							role="tab"
							aria-selected={statusFilter === opt.key}
							className={`${styles.filterTab} ${
								statusFilter === opt.key ? styles.filterTabActive : ""
							}`}
							onClick={() => setStatusFilter(opt.key)}
						>
							<span>{opt.label}</span>
							<span className={styles.countPill}>{counts[opt.key]}</span>
						</button>
					))}
				</div>

				<div className={styles.listHeader}>
					<h3 className={styles.listTitle}>
						{isAdminOrBoard ? "Wszystkie wnioski" : "Moje wnioski"}
						<span className={styles.countPill}>
							({filteredRequests.length})
						</span>
					</h3>
				</div>

				{filteredRequests.length === 0 ? (
					<div className={styles.stateBox}>Brak wniosków.</div>
				) : (
					<div className={styles.list}>
						{filteredRequests.map((r) => (
							<article key={r.id} className={styles.requestRow}>
								<div className={styles.requestHeader}>
									<div className={styles.requestUser}>
										<div className={styles.avatar}>{initials(r.user)}</div>
										<div className={styles.userText}>
											<div className={styles.userName}>{fullName(r.user)}</div>
											<div className={styles.userEmail}>
												{r.user?.email || "—"}
											</div>
										</div>
									</div>

									<span
										className={`${styles.statusBadge} ${
											styles[`status_${r.status}`] || ""
										}`}
									>
										{STATUS_LABEL[r.status] || r.status}
									</span>
								</div>

								<div className={styles.requestMeta}>
									<span>
										<b>Z:</b> {r.fromPillar?.name || "—"}
									</span>
									<span>
										<b>Na:</b> {r.toPillar?.name || "—"}
									</span>
									<span>
										<b>Złożono:</b> {fmtDate(r.created_at)}
									</span>
								</div>

								{r.reason && (
									<div className={styles.reasonBox}>
										<b>Powód:</b> {r.reason}
									</div>
								)}

								{r.status !== "pending" && r.reviewed_at && (
									<div className={styles.reviewInfo}>
										Rozpatrzono przez <b>{fullName(r.reviewer)}</b> (
										{fmtDate(r.reviewed_at)})
										{r.review_comment && (
											<>
												<br />
												<b>Komentarz:</b> {r.review_comment}
											</>
										)}
									</div>
								)}

								{isAdminOrBoard && r.status === "pending" && (
									<div className={styles.requestActions}>
										{reviewingId === r.id ? (
											<div className={styles.reviewBox}>
												<textarea
													className={styles.textarea}
													value={reviewComment}
													onChange={(e) => setReviewComment(e.target.value)}
													placeholder="Komentarz (opcjonalnie)"
													rows={2}
												/>
												<div className={styles.reviewButtons}>
													<button
														type="button"
														className={`${styles.btn} ${styles.btnApprove} ${styles.btnSm}`}
														onClick={() => handleReview(r.id, "approved")}
														disabled={reviewSubmitting}
													>
														<CheckCircle size={14} />
														Zatwierdź
													</button>
													<button
														type="button"
														className={`${styles.btn} ${styles.btnDanger} ${styles.btnSm}`}
														onClick={() => handleReview(r.id, "rejected")}
														disabled={reviewSubmitting}
													>
														<XCircle size={14} />
														Odrzuć
													</button>
													<button
														type="button"
														className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}
														onClick={() => {
															setReviewingId(null);
															setReviewComment("");
														}}
														disabled={reviewSubmitting}
													>
														Anuluj
													</button>
												</div>
											</div>
										) : (
											<button
												type="button"
												className={`${styles.btn} ${styles.btnPrimary} ${styles.btnSm}`}
												onClick={() => {
													setReviewingId(r.id);
													setReviewComment("");
												}}
											>
												Rozpatrz
											</button>
										)}
									</div>
								)}

								{!isAdminOrBoard &&
									r.user?.id === currentUserId &&
									r.status === "pending" && (
										<div className={styles.requestActions}>
											{confirmCancelId === r.id ? (
												<div className={styles.confirmCancelRow}>
													<span>Na pewno anulować ten wniosek?</span>
													<button
														type="button"
														className={`${styles.btn} ${styles.btnDanger} ${styles.btnSm}`}
														onClick={() => handleCancel(r.id)}
														disabled={cancellingId === r.id}
													>
														{cancellingId === r.id
															? "Anulowanie…"
															: "Tak, anuluj"}
													</button>
													<button
														type="button"
														className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}
														onClick={() => setConfirmCancelId(null)}
														disabled={cancellingId === r.id}
													>
														Wróć
													</button>
												</div>
											) : (
												<button
													type="button"
													className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}
													onClick={() => setConfirmCancelId(r.id)}
												>
													Anuluj wniosek
												</button>
											)}
										</div>
									)}
							</article>
						))}
					</div>
				)}
			</section>
		</div>
	);
}
