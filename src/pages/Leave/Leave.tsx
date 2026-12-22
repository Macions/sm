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
	Eye as EyeIcon,
	EyeOff,
	FileText,
	Filter,
	LayoutGrid,
	List,
	Plus,
	RefreshCw,
	Search,
	Trash2,
	Umbrella,
	Users,
	X,
} from "lucide-react";
import { ConfirmDialog } from "../../components/common/ConfirmDialog";
import { logger } from "@/utils/logger";
import styles from "./Leave.module.css";

type LeaveStatus = "pending" | "approved" | "rejected" | "cancelled";
type LeaveType = "vacation";
type LeaveScope = "all" | "team";
type ReasonVisibility = "private" | "coordinators";
type UserRole = "admin" | "coordinator" | "member" | "board" | "zarząd";

interface LeaveAttachment {
	name: string;
	url: string;
	size: string;
}

interface LeaveComment {
	id: string;
	author: string;
	content: string;
	createdAt: string;
}

interface LeaveRequest {
	id: string;
	userId: string;
	userName: string;
	userAvatar?: string;
	userTeam: string;
	type: LeaveType;
	scope: LeaveScope;
	affectedTeams?: string[];
	startDate: string;
	endDate: string;
	reason: string;
	reasonVisibility: ReasonVisibility;
	status: LeaveStatus;
	createdAt: string;
	approvedBy?: string;
	approvedAt?: string;
	decisionNote?: string;
	attachments?: LeaveAttachment[];
	comments?: LeaveComment[];
}

interface AuthUser {
	id: string;
	name: string;
	role: UserRole;
	teamId?: string;
	team?: string;
}

const TYPE_LABELS: Record<LeaveType, string> = {
	vacation: "Urlop wypoczynkowy",
};

const STATUS_LABELS: Record<LeaveStatus, string> = {
	pending: "Oczekuje",
	approved: "Zaakceptowany",
	rejected: "Odrzucony",
	cancelled: "Anulowany",
};

const STATUS_CLASSES: Record<LeaveStatus, string> = {
	pending: styles.statusPending,
	approved: styles.statusApproved,
	rejected: styles.statusRejected,
	cancelled: styles.statusCancelled,
};

const SCOPE_LABELS: Record<LeaveScope, string> = {
	all: "Cała organizacja SM",
	team: "Konkretny zespół/filar",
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

function parseDateSafe(value?: string): Date | null {
	if (!value) return null;
	const d = new Date(value);
	return Number.isNaN(d.getTime()) ? null : d;
}

function toIsoDateInput(value?: string): string {
	const d = parseDateSafe(value);
	if (!d) return "";
	return d.toISOString().split("T")[0];
}

function formatDate(value?: string): string {
	const d = parseDateSafe(value);
	if (!d) return "Brak daty";
	return d.toLocaleDateString("pl-PL", {
		year: "numeric",
		month: "short",
		day: "numeric",
	});
}

function formatDateTime(value?: string): string {
	const d = parseDateSafe(value);
	if (!d) return "Brak daty";
	return d.toLocaleDateString("pl-PL", {
		year: "numeric",
		month: "short",
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	});
}

function getDaysCount(startDate: string, endDate: string): number {
	const start = parseDateSafe(startDate);
	const end = parseDateSafe(endDate);
	if (!start || !end) return 1;
	start.setHours(0, 0, 0, 0);
	end.setHours(0, 0, 0, 0);
	const diff = Math.round((end.getTime() - start.getTime()) / 86_400_000);
	return Math.max(1, diff + 1);
}

function isLeaveActive(leave: LeaveRequest): boolean {
	if (leave.status !== "approved") return false;
	const start = parseDateSafe(leave.startDate);
	const end = parseDateSafe(leave.endDate);
	if (!start || !end) return false;
	const today = new Date();
	today.setHours(0, 0, 0, 0);
	start.setHours(0, 0, 0, 0);
	end.setHours(0, 0, 0, 0);
	return start <= today && end >= today;
}

function isManagerRole(role?: UserRole): boolean {
	return role === "admin" || role === "board" || role === "zarząd";
}

function canViewLeaveReason(
	leave: LeaveRequest,
	currentUser: AuthUser,
): boolean {
	if (currentUser.role === "admin" || currentUser.id === leave.userId) {
		return true;
	}
	if (isManagerRole(currentUser.role)) {
		return leave.reasonVisibility !== "private";
	}
	if (currentUser.role === "coordinator") {
		return leave.reasonVisibility === "coordinators";
	}
	return false;
}

function normalizeLeave(raw: any): LeaveRequest {
	const userObj = raw?.user;
	const fullName =
		raw?.userName ||
		(userObj
			? `${userObj.firstName || userObj.first_name || ""} ${
					userObj.lastName || userObj.last_name || ""
				}`.trim()
			: "") ||
		"Członek";

	return {
		id: String(raw?.id ?? ""),
		userId: String(raw?.userId ?? raw?.user_id ?? userObj?.id ?? ""),
		userName: fullName,
		userAvatar: raw?.userAvatar ?? userObj?.avatar,
		userTeam:
			raw?.userTeam ??
			raw?.teamName ??
			raw?.team?.name ??
			userObj?.team ??
			"Brak zespołu",
		type: "vacation",
		scope: raw?.scope === "team" ? "team" : "all",
		affectedTeams: Array.isArray(raw?.affectedTeams)
			? raw.affectedTeams
			: Array.isArray(raw?.affected_teams)
				? raw.affected_teams
				: [],
		startDate: raw?.startDate ?? raw?.start_date ?? "",
		endDate: raw?.endDate ?? raw?.end_date ?? "",
		reason: raw?.reason ?? "",
		reasonVisibility:
			raw?.reasonVisibility === "coordinators" ||
			raw?.reason_visibility === "coordinators"
				? "coordinators"
				: "private",
		status: (["pending", "approved", "rejected", "cancelled"].includes(
			raw?.status,
		)
			? raw.status
			: "pending") as LeaveStatus,
		createdAt: raw?.createdAt ?? raw?.created_at ?? new Date().toISOString(),
		approvedBy: raw?.approvedBy ?? raw?.approved_by,
		approvedAt: raw?.approvedAt ?? raw?.approved_at,
		decisionNote: raw?.decisionNote ?? raw?.review_comment,
		attachments: Array.isArray(raw?.attachments) ? raw.attachments : [],
		comments: Array.isArray(raw?.comments) ? raw.comments : [],
	};
}

interface LeaveCardProps {
	leave: LeaveRequest;
	currentUser: AuthUser;
	selected: boolean;
	onToggleSelect: (id: string) => void;
	onView: (leave: LeaveRequest) => void;
	onDelete: (id: string) => void;
	onStatusChange: (id: string, status: LeaveStatus, note?: string) => void;
	onCancelActive: (id: string) => void;
	canManage: boolean;
}

function LeaveCard({
	leave,
	currentUser,
	selected,
	onToggleSelect,
	onView,
	onDelete,
	onStatusChange,
	onCancelActive,
	canManage,
}: LeaveCardProps) {
	const [isExpanded, setIsExpanded] = useState(false);
	const [noteOpen, setNoteOpen] = useState(false);
	const [noteText, setNoteText] = useState("");

	const active = isLeaveActive(leave);
	const canSeeReason = canViewLeaveReason(leave, currentUser);
	const daysCount = getDaysCount(leave.startDate, leave.endDate);
	const hasExtra =
		Boolean(leave.comments?.length) ||
		Boolean(leave.attachments?.length) ||
		Boolean(leave.decisionNote);

	const submitDecision = (status: "approved" | "rejected") => {
		onStatusChange(leave.id, status, noteText.trim() || undefined);
		setNoteOpen(false);
		setNoteText("");
	};

	return (
		<article className={styles.leaveCard}>
			<div className={styles.leaveCard__header}>
				<div className={styles.leaveCard__user}>
					{canManage && leave.status === "pending" && (
						<input
							type="checkbox"
							checked={selected}
							onChange={() => onToggleSelect(leave.id)}
							aria-label={`Zaznacz wniosek: ${leave.userName}`}
						/>
					)}
					<div className={styles.leaveCard__avatar}>
						{leave.userAvatar || leave.userName?.[0]?.toUpperCase() || "?"}
					</div>
					<div className={styles.leaveCard__userInfo}>
						<h3 className={styles.leaveCard__userName}>{leave.userName}</h3>
						<span className={styles.leaveCard__userTeam}>
							<Users size={12} />
							{leave.userTeam}
						</span>
					</div>
				</div>

				<div className={styles.leaveCard__badges}>
					<span
						className={`${styles.leaveCard__status} ${
							active ? styles.statusActive : STATUS_CLASSES[leave.status]
						}`}
					>
						{active ? <CheckCircle size={14} /> : <Clock size={14} />}
						{active ? "Aktywny" : STATUS_LABELS[leave.status]}
					</span>
					<span className={styles.leaveCard__type}>
						<Umbrella size={14} />
						{TYPE_LABELS[leave.type]}
					</span>
				</div>
			</div>

			<div className={styles.leaveCard__body}>
				<div className={styles.leaveCard__dates}>
					<div className={styles.leaveCard__dateRange}>
						<Calendar size={14} />
						<span>
							{formatDate(leave.startDate)} – {formatDate(leave.endDate)}
						</span>
						<span className={styles.leaveCard__days}>
							({daysCount} {daysCount === 1 ? "dzień" : "dni"})
						</span>
					</div>
				</div>

				<div className={styles.leaveCard__scope}>
					<span>
						<strong>Zakres:</strong> {SCOPE_LABELS[leave.scope]}
					</span>
					{leave.scope === "team" && Boolean(leave.affectedTeams?.length) && (
						<span className={styles.leaveCard__scopeTeams}>
							{leave.affectedTeams!.join(", ")}
						</span>
					)}
				</div>

				{leave.reason && canSeeReason && (
					<p className={styles.leaveCard__reason}>{leave.reason}</p>
				)}
				{leave.reason && !canSeeReason && (
					<p className={styles.leaveCard__reasonPrivate}>
						<EyeOff size={14} />
						Powód ukryty ze względów prywatności
					</p>
				)}

				{leave.approvedBy && (
					<div
						className={`${styles.leaveCard__approval} ${
							leave.status === "approved"
								? styles.leaveCard__approvalApproved
								: leave.status === "rejected"
									? styles.leaveCard__approvalRejected
									: ""
						}`}
					>
						<span>
							{leave.status === "approved" ? "Zatwierdził" : "Odrzucił"}:{" "}
							<strong>{leave.approvedBy}</strong>
							{leave.approvedAt && ` (${formatDateTime(leave.approvedAt)})`}
						</span>
					</div>
				)}

				{noteOpen && canManage && leave.status === "pending" && (
					<div className={styles.decisionBox}>
						<textarea
							className={styles.modal__textarea}
							rows={2}
							value={noteText}
							onChange={(e) => setNoteText(e.target.value)}
							placeholder="Komentarz dla wnioskodawcy (opcjonalnie)..."
						/>
						<div className={styles.decisionActions}>
							<button
								type="button"
								className={styles.approveBtn}
								onClick={() => submitDecision("approved")}
							>
								<CheckCircle size={14} /> Zatwierdź
							</button>
							<button
								type="button"
								className={styles.rejectBtn}
								onClick={() => submitDecision("rejected")}
							>
								<X size={14} /> Odrzuć
							</button>
							<button
								type="button"
								className={styles.secondaryBtn}
								onClick={() => setNoteOpen(false)}
							>
								Anuluj
							</button>
						</div>
					</div>
				)}

				{isExpanded && hasExtra && (
					<div className={styles.leaveCard__details}>
						{leave.decisionNote && (
							<div className={styles.leaveCard__comment}>
								<strong>Komentarz decyzyjny:</strong>
								<p>{leave.decisionNote}</p>
							</div>
						)}
						{leave.comments?.map((comment) => (
							<div key={comment.id} className={styles.leaveCard__comment}>
								<strong>{comment.author}</strong>
								<span className={styles.leaveCard__commentDate}>
									{formatDateTime(comment.createdAt)}
								</span>
								<p>{comment.content}</p>
							</div>
						))}
						{Boolean(leave.attachments?.length) && (
							<ul className={styles.leaveCard__attachmentsList}>
								{leave.attachments!.map((file) => (
									<li key={file.name} className={styles.leaveCard__attachment}>
										<FileText size={14} />
										<span>{file.name}</span>
										<span className={styles.leaveCard__attachmentSize}>
											{file.size}
										</span>
										{file.url && (
											<a
												href={file.url}
												target="_blank"
												rel="noreferrer"
												className={styles.leaveCard__downloadBtn}
												aria-label={`Pobierz ${file.name}`}
											>
												<Download size={14} />
											</a>
										)}
									</li>
								))}
							</ul>
						)}
					</div>
				)}

				<div className={styles.leaveCard__actions}>
					{hasExtra ? (
						<button
							type="button"
							className={styles.leaveCard__expandBtn}
							onClick={() => setIsExpanded((prev) => !prev)}
						>
							{isExpanded ? (
								<ChevronDown size={16} />
							) : (
								<ChevronRight size={16} />
							)}
							{isExpanded ? "Zwiń szczegóły" : "Pokaż szczegóły"}
						</button>
					) : (
						<span />
					)}

					<div className={styles.leaveCard__actionButtons}>
						<button
							type="button"
							className={styles.leaveCard__actionBtn}
							onClick={() => onView(leave)}
							title="Podgląd"
						>
							<EyeIcon size={16} />
						</button>

						{canManage && leave.status === "pending" && (
							<>
								<button
									type="button"
									className={`${styles.leaveCard__actionBtn} ${styles.leaveCard__actionBtnApprove}`}
									onClick={() => onStatusChange(leave.id, "approved")}
									title="Szybka akceptacja"
								>
									<CheckCircle size={16} />
								</button>
								<button
									type="button"
									className={styles.leaveCard__actionBtn}
									onClick={() => setNoteOpen((prev) => !prev)}
									title="Decyzja z komentarzem"
								>
									<FileText size={16} />
								</button>
								<button
									type="button"
									className={`${styles.leaveCard__actionBtn} ${styles.leaveCard__actionBtnReject}`}
									onClick={() => onStatusChange(leave.id, "rejected")}
									title="Odrzuć"
								>
									<X size={16} />
								</button>
							</>
						)}

						{canManage && active && (
							<button
								type="button"
								className={`${styles.leaveCard__actionBtn} ${styles.leaveCard__actionBtnCancel}`}
								onClick={() => onCancelActive(leave.id)}
								title="Anuluj aktywny urlop"
							>
								<X size={16} />
							</button>
						)}

						{canManage && leave.status === "rejected" && (
							<button
								type="button"
								className={`${styles.leaveCard__actionBtn} ${styles.leaveCard__actionBtnRestore}`}
								onClick={() => onStatusChange(leave.id, "pending")}
								title="Przywróć do oczekujących"
							>
								<Clock size={16} />
							</button>
						)}

						{canManage && (
							<button
								type="button"
								className={`${styles.leaveCard__actionBtn} ${styles.leaveCard__actionBtnDanger}`}
								onClick={() => onDelete(leave.id)}
								title="Usuń"
							>
								<Trash2 size={16} />
							</button>
						)}
					</div>
				</div>
			</div>
		</article>
	);
}

function CalendarView({ leaves }: { leaves: LeaveRequest[] }) {
	const [currentMonth, setCurrentMonth] = useState(() => new Date());

	const days = useMemo(() => {
		const year = currentMonth.getFullYear();
		const month = currentMonth.getMonth();
		const lastDay = new Date(year, month + 1, 0).getDate();
		return Array.from(
			{ length: lastDay },
			(_, idx) => new Date(year, month, idx + 1),
		);
	}, [currentMonth]);

	const monthName = currentMonth.toLocaleDateString("pl-PL", {
		month: "long",
		year: "numeric",
	});

	const todayKey = new Date().toDateString();

	return (
		<div className={styles.calendar}>
			<div className={styles.calendar__header}>
				<button
					type="button"
					onClick={() =>
						setCurrentMonth(
							new Date(
								currentMonth.getFullYear(),
								currentMonth.getMonth() - 1,
								1,
							),
						)
					}
					className={styles.calendar__nav}
				>
					←
				</button>
				<h3 className={styles.calendar__title}>{monthName}</h3>
				<button
					type="button"
					onClick={() =>
						setCurrentMonth(
							new Date(
								currentMonth.getFullYear(),
								currentMonth.getMonth() + 1,
								1,
							),
						)
					}
					className={styles.calendar__nav}
				>
					→
				</button>
			</div>

			<div className={styles.calendar__grid}>
				<div className={styles.calendar__weekdays}>
					{["Pn", "Wt", "Śr", "Cz", "Pt", "Sb", "Nd"].map((day) => (
						<div key={day} className={styles.calendar__weekday}>
							{day}
						</div>
					))}
				</div>

				<div className={styles.calendar__days}>
					{days.map((day) => {
						const dayLeaves = leaves.filter((leave) => {
							const start = parseDateSafe(leave.startDate);
							const end = parseDateSafe(leave.endDate);
							if (!start || !end) return false;
							start.setHours(0, 0, 0, 0);
							end.setHours(0, 0, 0, 0);
							return day >= start && day <= end;
						});

						return (
							<div
								key={day.toISOString()}
								className={`${styles.calendar__day} ${
									day.toDateString() === todayKey
										? styles.calendar__dayToday
										: ""
								}`}
							>
								<span className={styles.calendar__dayNumber}>
									{day.getDate()}
								</span>
								{dayLeaves.length > 0 && (
									<div className={styles.calendar__dayLeaves}>
										{dayLeaves.slice(0, 2).map((leave) => (
											<div key={leave.id} className={styles.calendar__dayLeave}>
												{leave.userName}
											</div>
										))}
										{dayLeaves.length > 2 && (
											<div className={styles.calendar__dayLeaveMore}>
												+{dayLeaves.length - 2} więcej
											</div>
										)}
									</div>
								)}
							</div>
						);
					})}
				</div>
			</div>
		</div>
	);
}

interface LeaveModalProps {
	isOpen: boolean;
	leave: LeaveRequest | null;
	currentUser: AuthUser;
	isViewOnly?: boolean;
	onClose: () => void;
	onSave: (leave: LeaveRequest) => void;
}

function LeaveModal({
	isOpen,
	leave,
	currentUser,
	isViewOnly = false,
	onClose,
	onSave,
}: LeaveModalProps) {
	const [formData, setFormData] = useState<Partial<LeaveRequest>>({});
	const [userTeams, setUserTeams] = useState<string[]>([]);
	const [loadingTeams, setLoadingTeams] = useState(false);

	useEffect(() => {
		if (!isOpen) return;
		setFormData(
			leave
				? { ...leave }
				: {
						userId: currentUser.id,
						userName: currentUser.name,
						userTeam: currentUser.team || "",
						type: "vacation",
						scope: "all",
						affectedTeams: [],
						startDate: "",
						endDate: "",
						reason: "",
						reasonVisibility: "private",
						status: "pending",
					},
		);
	}, [isOpen, leave, currentUser]);

	useEffect(() => {
		if (!isOpen) return;
		let active = true;
		(async () => {
			try {
				setLoadingTeams(true);
				const res = await fetch("/api/profile", { headers: getAuthHeaders() });
				if (!res.ok) return;
				const data = await res.json();
				if (!active) return;
				const teams = Array.isArray(data?.pillars)
					? data.pillars
					: data?.team
						? [data.team]
						: [];
				setUserTeams(teams);
			} catch (err) {
				logger.error("[LeaveModal] Błąd pobierania zespołów:", err);
			} finally {
				if (active) setLoadingTeams(false);
			}
		})();
		return () => {
			active = false;
		};
	}, [isOpen]);

	if (!isOpen) return null;

	const handleSubmit = (e: React.FormEvent) => {
		e.preventDefault();
		if (isViewOnly) {
			onClose();
			return;
		}
		if (!formData.startDate || !formData.endDate) {
			toast.error("Podaj datę rozpoczęcia i zakończenia");
			return;
		}
		if (new Date(formData.endDate) < new Date(formData.startDate)) {
			toast.error("Data zakończenia nie może być wcześniejsza niż rozpoczęcia");
			return;
		}
		onSave({
			id: leave?.id || `leave-${Date.now()}`,
			userId: formData.userId || currentUser.id,
			userName: formData.userName || currentUser.name,
			userTeam: formData.userTeam || currentUser.team || "",
			type: "vacation",
			scope: formData.scope === "team" ? "team" : "all",
			affectedTeams: formData.affectedTeams || [],
			startDate: formData.startDate,
			endDate: formData.endDate,
			reason: formData.reason || "",
			reasonVisibility:
				formData.reasonVisibility === "coordinators"
					? "coordinators"
					: "private",
			status: leave?.status || "pending",
			createdAt: leave?.createdAt || new Date().toISOString(),
			approvedBy: leave?.approvedBy,
			approvedAt: leave?.approvedAt,
			decisionNote: leave?.decisionNote,
		});
		onClose();
	};

	const canSeeReason = leave ? canViewLeaveReason(leave, currentUser) : true;

	return (
		<div className={styles.modalOverlay} onClick={onClose}>
			<div className={styles.modal} onClick={(e) => e.stopPropagation()}>
				<div className={styles.modal__header}>
					<h2 className={styles.modal__title}>
						{isViewOnly
							? "Podgląd wniosku"
							: leave
								? "Edytuj wniosek"
								: "Nowy wniosek urlopowy"}
					</h2>
					<button
						type="button"
						className={styles.modal__close}
						onClick={onClose}
						aria-label="Zamknij"
					>
						<X size={18} />
					</button>
				</div>

				<form onSubmit={handleSubmit} className={styles.modal__form}>
					<div className={styles.modal__row}>
						<div className={styles.modal__field}>
							<label className={styles.modal__label}>Zakres urlopu</label>
							<select
								className={styles.modal__select}
								value={formData.scope || "all"}
								disabled={isViewOnly}
								onChange={(e) =>
									setFormData((p) => ({
										...p,
										scope: e.target.value as LeaveScope,
									}))
								}
							>
								<option value="all">Cała organizacja SM</option>
								<option value="team">Konkretny zespół/filar</option>
							</select>
						</div>

						<div className={styles.modal__field}>
							<label className={styles.modal__label}>Widoczność powodu</label>
							<select
								className={styles.modal__select}
								value={formData.reasonVisibility || "private"}
								disabled={isViewOnly}
								onChange={(e) =>
									setFormData((p) => ({
										...p,
										reasonVisibility: e.target.value as ReasonVisibility,
									}))
								}
							>
								<option value="private">Tylko dla mnie / admina</option>
								<option value="coordinators">Dla koordynatorów</option>
							</select>
						</div>
					</div>

					{formData.scope === "team" && (
						<div className={styles.modal__field}>
							<label className={styles.modal__label}>Zespoły</label>
							{loadingTeams ? (
								<span className={styles.muted}>Ładowanie zespołów...</span>
							) : userTeams.length === 0 ? (
								<span className={styles.muted}>Brak przypisanych zespołów</span>
							) : (
								<div className={styles.modal__teams}>
									{userTeams.map((team) => {
										const checked = (formData.affectedTeams || []).includes(
											team,
										);
										return (
											<label key={team} className={styles.modal__teamCheckbox}>
												<input
													type="checkbox"
													checked={checked}
													disabled={isViewOnly}
													onChange={() => {
														const next = checked
															? (formData.affectedTeams || []).filter(
																	(t) => t !== team,
																)
															: [...(formData.affectedTeams || []), team];
														setFormData((p) => ({ ...p, affectedTeams: next }));
													}}
												/>
												{team}
											</label>
										);
									})}
								</div>
							)}
						</div>
					)}

					<div className={styles.modal__row}>
						<div className={styles.modal__field}>
							<label className={styles.modal__label}>Data rozpoczęcia *</label>
							<input
								type="date"
								className={styles.modal__input}
								value={toIsoDateInput(formData.startDate)}
								disabled={isViewOnly}
								required
								onChange={(e) =>
									setFormData((p) => ({ ...p, startDate: e.target.value }))
								}
							/>
						</div>
						<div className={styles.modal__field}>
							<label className={styles.modal__label}>Data zakończenia *</label>
							<input
								type="date"
								className={styles.modal__input}
								value={toIsoDateInput(formData.endDate)}
								disabled={isViewOnly}
								required
								min={toIsoDateInput(formData.startDate) || undefined}
								onChange={(e) =>
									setFormData((p) => ({ ...p, endDate: e.target.value }))
								}
							/>
						</div>
					</div>

					<div className={styles.modal__field}>
						<label className={styles.modal__label}>Powód</label>
						{isViewOnly ? (
							canSeeReason && formData.reason ? (
								<div className={styles.modal__reasonView}>
									{formData.reason}
								</div>
							) : (
								<div className={styles.modal__reasonHidden}>
									<EyeOff size={15} />
									<span>Powód ukryty</span>
								</div>
							)
						) : (
							<textarea
								className={styles.modal__textarea}
								rows={3}
								value={formData.reason || ""}
								onChange={(e) =>
									setFormData((p) => ({ ...p, reason: e.target.value }))
								}
								placeholder="Opcjonalny powód wniosku..."
							/>
						)}
					</div>

					<div className={styles.modal__actions}>
						<button
							type="button"
							className={styles.modal__btnCancel}
							onClick={onClose}
						>
							{isViewOnly ? "Zamknij" : "Anuluj"}
						</button>
						{!isViewOnly && (
							<button type="submit" className={styles.modal__btnSave}>
								{leave ? "Zapisz zmiany" : "Wyślij wniosek"}
							</button>
						)}
					</div>
				</form>
			</div>
		</div>
	);
}

export default function Leave({ title }: { title?: string }) {
	const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
	const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
	const [loading, setLoading] = useState(true);
	const [refreshing, setRefreshing] = useState(false);

	const [searchTerm, setSearchTerm] = useState("");
	const [leaveFilter, setLeaveFilter] = useState<"all" | "active" | "archived">(
		"all",
	);
	const [selectedStatus, setSelectedStatus] = useState<LeaveStatus | "all">(
		"all",
	);
	const [onlyPendingForReview, setOnlyPendingForReview] = useState(false);
	const [viewMode, setViewMode] = useState<"list" | "calendar">("list");

	const [selectedIds, setSelectedIds] = useState<string[]>([]);
	const [isModalOpen, setIsModalOpen] = useState(false);
	const [isViewModalOpen, setIsViewModalOpen] = useState(false);
	const [editingLeave, setEditingLeave] = useState<LeaveRequest | null>(null);
	const [viewingLeave, setViewingLeave] = useState<LeaveRequest | null>(null);

	const [confirmDialog, setConfirmDialog] = useState<{
		isOpen: boolean;
		title: string;
		message: string;
		confirmText: string;
		onConfirm: () => void;
	}>({
		isOpen: false,
		title: "",
		message: "",
		confirmText: "Potwierdź",
		onConfirm: () => {},
	});

	const canManage = isManagerRole(currentUser?.role);

	const loadData = useCallback(async (isRefresh = false) => {
		try {
			if (isRefresh) setRefreshing(true);
			else setLoading(true);

			const [profileRes, leavesRes] = await Promise.all([
				fetch("/api/profile", { headers: getAuthHeaders() }),
				fetch("/api/leaves", { headers: getAuthHeaders() }),
			]);

			if (profileRes.ok) {
				const profile = await profileRes.json();
				setCurrentUser({
					id: String(profile.id ?? ""),
					name:
						`${profile.firstName || profile.first_name || ""} ${
							profile.lastName || profile.last_name || ""
						}`.trim() || "Użytkownik",
					role: (profile.role || "member") as UserRole,
					teamId: profile.teamId ? String(profile.teamId) : undefined,
					team: profile.team,
				});
			}

			if (leavesRes.ok) {
				const data = await leavesRes.json();
				const list = Array.isArray(data) ? data : data?.leaves || [];
				setLeaves(list.map(normalizeLeave));
			}
		} catch (err) {
			logger.error("[Leave] Błąd pobierania danych:", err);
			toast.error("Nie udało się pobrać wniosków urlopowych");
		} finally {
			setLoading(false);
			setRefreshing(false);
		}
	}, []);

	useEffect(() => {
		loadData(false);
	}, [loadData]);

	const kpis = useMemo(() => {
		const pending = leaves.filter((l) => l.status === "pending").length;
		const active = leaves.filter(isLeaveActive).length;
		const approved = leaves.filter((l) => l.status === "approved").length;
		const rejected = leaves.filter((l) => l.status === "rejected").length;
		return { pending, active, approved, rejected };
	}, [leaves]);

	const filteredLeaves = useMemo(() => {
		const q = searchTerm.trim().toLowerCase();
		const today = new Date();
		today.setHours(0, 0, 0, 0);

		return leaves.filter((leave) => {
			if (onlyPendingForReview && leave.status !== "pending") return false;
			if (selectedStatus !== "all" && leave.status !== selectedStatus) {
				return false;
			}

			const end = parseDateSafe(leave.endDate);
			if (
				leaveFilter === "active" &&
				!(isLeaveActive(leave) || leave.status === "pending")
			) {
				return false;
			}
			if (
				leaveFilter === "archived" &&
				end &&
				end >= today &&
				leave.status !== "cancelled"
			) {
				return false;
			}

			if (!q) return true;
			const canSee = currentUser
				? canViewLeaveReason(leave, currentUser)
				: false;
			return (
				leave.userName.toLowerCase().includes(q) ||
				leave.userTeam.toLowerCase().includes(q) ||
				(canSee && leave.reason.toLowerCase().includes(q))
			);
		});
	}, [
		leaves,
		searchTerm,
		leaveFilter,
		selectedStatus,
		onlyPendingForReview,
		currentUser,
	]);

	const handleSaveLeave = async (payload: LeaveRequest) => {
		try {
			const isNew = payload.id.startsWith("leave-");
			const res = await fetch(
				isNew ? "/api/leaves" : `/api/leaves/${payload.id}`,
				{
					method: isNew ? "POST" : "PUT",
					headers: getAuthHeaders(),
					body: JSON.stringify(payload),
				},
			);
			if (!res.ok) throw new Error("Błąd zapisu wniosku");
			toast.success(isNew ? "Wysłano wniosek urlopowy" : "Zapisano zmiany");
			await loadData(true);
		} catch (err) {
			logger.error("[Leave] Błąd zapisu:", err);
			toast.error("Nie udało się zapisać wniosku");
		}
	};

	const handleStatusChange = async (
		id: string,
		status: LeaveStatus,
		note?: string,
	) => {
		try {
			const res = await fetch(`/api/leaves/${id}`, {
				method: "PUT",
				headers: getAuthHeaders(),
				body: JSON.stringify({
					status,
					comment: note,
					review_comment: note,
				}),
			});
			if (!res.ok) {
				const err = await res.json().catch(() => ({}));
				throw new Error(err.error || "Błąd zmiany statusu");
			}
			toast.success(`Status zmieniony na: ${STATUS_LABELS[status]}`);
			setSelectedIds((prev) => prev.filter((item) => item !== id));
			await loadData(true);
		} catch (err) {
			logger.error("[Leave] Błąd zmiany statusu:", err);
			toast.error(
				err instanceof Error
					? err.message
					: "Nie udało się zmienić statusu wniosku",
			);
		}
	};

	const handleBulkStatus = async (status: "approved" | "rejected") => {
		if (!selectedIds.length) return;
		const headers = getAuthHeaders();
		const results = await Promise.allSettled(
			selectedIds.map((id) =>
				fetch(`/api/leaves/${id}`, {
					method: "PUT",
					headers,
					body: JSON.stringify({ status }),
				}).then(async (r) => {
					if (!r.ok) {
						const err = await r.json().catch(() => ({}));
						throw new Error(err.error || id);
					}
				}),
			),
		);
		const okCount = results.filter((r) => r.status === "fulfilled").length;
		toast.success(`Przetworzono ${okCount} z ${selectedIds.length} wniosków`);
		setSelectedIds([]);
		await loadData(true);
	};

	const handleDelete = (id: string) => {
		setConfirmDialog({
			isOpen: true,
			title: "Usuń wniosek urlopowy",
			message: "Czy na pewno chcesz trwale usunąć ten wniosek?",
			confirmText: "Usuń",
			onConfirm: async () => {
				setConfirmDialog((p) => ({ ...p, isOpen: false }));
				try {
					const res = await fetch(`/api/leaves/${id}`, {
						method: "DELETE",
						headers: getAuthHeaders(),
					});
					if (!res.ok) throw new Error("Błąd usuwania");
					toast.success("Usunięto wniosek");
					await loadData(true);
				} catch {
					toast.error("Nie udało się usunąć wniosku");
				}
			},
		});
	};

	const exportCsv = () => {
		const header = ["Użytkownik", "Zespół", "Od", "Do", "Dni", "Status"];
		const rows = filteredLeaves.map((l) => [
			l.userName,
			l.userTeam,
			toIsoDateInput(l.startDate),
			toIsoDateInput(l.endDate),
			String(getDaysCount(l.startDate, l.endDate)),
			STATUS_LABELS[l.status],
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
		a.download = `urlopy-${new Date().toISOString().slice(0, 10)}.csv`;
		a.click();
		URL.revokeObjectURL(url);
	};

	if (loading) {
		return (
			<div className={styles.page}>
				<div className={styles.stateBox}>Ładowanie wniosków urlopowych…</div>
			</div>
		);
	}

	const activeUser: AuthUser = currentUser || {
		id: "",
		name: "Użytkownik",
		role: "member",
	};

	return (
		<div className={styles.page}>
			<header className={styles.toolbarCard}>
				<div>
					<h1 className={styles.pageTitle}>
						{title ?? "Urlopy i nieobecności"}
					</h1>
					<p className={styles.pageSubtitle}>
						{canManage
							? "Panel zarządzania: akceptuj wnioski, filtruj aktywne nieobecności i eksportuj raporty."
							: "Zgłaszaj wnioski urlopowe i sprawdzaj status swoich nieobecności."}
					</p>
				</div>

				<div className={styles.toolbarActions}>
					<button
						type="button"
						className={styles.secondaryBtn}
						onClick={() => loadData(true)}
						disabled={refreshing}
					>
						<RefreshCw size={15} /> Odśwież
					</button>
					<button
						type="button"
						className={styles.secondaryBtn}
						onClick={exportCsv}
					>
						<Download size={15} /> Eksport CSV
					</button>
					<button
						type="button"
						className={styles.primaryBtn}
						onClick={() => {
							setEditingLeave(null);
							setIsModalOpen(true);
						}}
					>
						<Plus size={16} /> Nowy wniosek
					</button>
				</div>
			</header>

			<section className={styles.kpiGrid}>
				<div className={styles.kpiBox}>
					<span>Oczekujące</span>
					<strong>{kpis.pending}</strong>
				</div>
				<div className={styles.kpiBox}>
					<span>Aktywne dziś</span>
					<strong>{kpis.active}</strong>
				</div>
				<div className={styles.kpiBox}>
					<span>Zaakceptowane</span>
					<strong>{kpis.approved}</strong>
				</div>
				<div className={styles.kpiBox}>
					<span>Odrzucone</span>
					<strong>{kpis.rejected}</strong>
				</div>
			</section>

			<section className={styles.filtersCard}>
				<div className={styles.searchWrap}>
					<Search size={16} />
					<input
						value={searchTerm}
						onChange={(e) => setSearchTerm(e.target.value)}
						placeholder="Szukaj po osobie, zespole lub powodzie..."
					/>
				</div>

				<div className={styles.filterControls}>
					<select
						className={styles.modal__select}
						value={selectedStatus}
						onChange={(e) =>
							setSelectedStatus(e.target.value as LeaveStatus | "all")
						}
					>
						<option value="all">Wszystkie statusy</option>
						<option value="pending">Oczekujące</option>
						<option value="approved">Zaakceptowane</option>
						<option value="rejected">Odrzucone</option>
						<option value="cancelled">Anulowane</option>
					</select>

					<select
						className={styles.modal__select}
						value={leaveFilter}
						onChange={(e) =>
							setLeaveFilter(e.target.value as "all" | "active" | "archived")
						}
					>
						<option value="all">Wszystkie okresy</option>
						<option value="active">Bieżące / oczekujące</option>
						<option value="archived">Archiwalne</option>
					</select>

					{canManage && (
						<button
							type="button"
							className={`${styles.secondaryBtn} ${
								onlyPendingForReview ? styles.chipActive : ""
							}`}
							onClick={() => setOnlyPendingForReview((p) => !p)}
						>
							<Filter size={15} /> Do rozpatrzenia
						</button>
					)}

					<div className={styles.viewSwitch}>
						<button
							type="button"
							className={
								viewMode === "list" ? styles.chipActive : styles.secondaryBtn
							}
							onClick={() => setViewMode("list")}
							aria-label="Widok listy"
						>
							<List size={15} />
						</button>
						<button
							type="button"
							className={
								viewMode === "calendar"
									? styles.chipActive
									: styles.secondaryBtn
							}
							onClick={() => setViewMode("calendar")}
							aria-label="Widok kalendarza"
						>
							<LayoutGrid size={15} />
						</button>
					</div>
				</div>
			</section>

			{canManage && selectedIds.length > 0 && (
				<section className={styles.bulkBar}>
					<span>
						<AlertCircle size={16} /> Zaznaczono:{" "}
						<strong>{selectedIds.length}</strong>
					</span>
					<div className={styles.decisionActions}>
						<button
							type="button"
							className={styles.approveBtn}
							onClick={() => handleBulkStatus("approved")}
						>
							Zatwierdź zaznaczone
						</button>
						<button
							type="button"
							className={styles.rejectBtn}
							onClick={() => handleBulkStatus("rejected")}
						>
							Odrzuć zaznaczone
						</button>
						<button
							type="button"
							className={styles.secondaryBtn}
							onClick={() => setSelectedIds([])}
						>
							Odznacz
						</button>
					</div>
				</section>
			)}

			{viewMode === "calendar" ? (
				<CalendarView leaves={filteredLeaves} />
			) : filteredLeaves.length === 0 ? (
				<div className={styles.stateBox}>
					Brak wniosków spełniających wybrane kryteria.
				</div>
			) : (
				<section className={styles.cardsStack}>
					{filteredLeaves.map((leave) => (
						<LeaveCard
							key={leave.id}
							leave={leave}
							currentUser={activeUser}
							selected={selectedIds.includes(leave.id)}
							canManage={canManage}
							onToggleSelect={(id) =>
								setSelectedIds((prev) =>
									prev.includes(id)
										? prev.filter((item) => item !== id)
										: [...prev, id],
								)
							}
							onView={(item) => {
								setViewingLeave(item);
								setIsViewModalOpen(true);
							}}
							onDelete={handleDelete}
							onStatusChange={handleStatusChange}
							onCancelActive={(id) => handleStatusChange(id, "cancelled")}
						/>
					))}
				</section>
			)}

			<LeaveModal
				isOpen={isModalOpen}
				leave={editingLeave}
				currentUser={activeUser}
				onClose={() => {
					setIsModalOpen(false);
					setEditingLeave(null);
				}}
				onSave={handleSaveLeave}
			/>

			<LeaveModal
				isOpen={isViewModalOpen}
				leave={viewingLeave}
				currentUser={activeUser}
				isViewOnly
				onClose={() => {
					setIsViewModalOpen(false);
					setViewingLeave(null);
				}}
				onSave={handleSaveLeave}
			/>

			<ConfirmDialog
				isOpen={confirmDialog.isOpen}
				title={confirmDialog.title}
				message={confirmDialog.message}
				confirmText={confirmDialog.confirmText}
				onConfirm={confirmDialog.onConfirm}
				onCancel={() => setConfirmDialog((p) => ({ ...p, isOpen: false }))}
			/>
		</div>
	);
}
