import { useCallback, useEffect, useMemo, useState } from "react";
import {
	AlertCircle,
	AlertTriangle,
	CheckCircle2,
	Clock,
	Clock3,
	Edit2,
	LayoutGrid,
	Lightbulb,
	List,
	Loader2,
	Plus,
	RefreshCw,
	Save,
	Search,
	Send,
	Trash2,
	X,
	XCircle,
} from "lucide-react";
import toast from "react-hot-toast";
import styles from "./Ideas.module.css";
import { logger } from "@/utils/logger";

export type IdeaStatus =
	| "pending"
	| "planned"
	| "in_progress"
	| "done"
	| "rejected";

export interface SystemIdea {
	id: string;
	title: string;
	description: string;
	category: string | null;
	status: IdeaStatus | string;
	statusLabel: string;
	adminNote: string | null;
	createdAt: string;
	updatedAt: string;
	reviewedAt: string | null;
	completedAt?: string | null;
	author: { id: string; firstName: string; lastName: string };
}

type StatusTab = "all" | IdeaStatus;
type ViewMode = "grid" | "list";

const STATUS_LABEL: Record<IdeaStatus, string> = {
	pending: "Oczekuje",
	planned: "W planach",
	in_progress: "W trakcie",
	done: "Wykonany",
	rejected: "Odrzucony",
};

const STATUS_COLORS: Record<string, string> = {
	pending: "#2563eb",
	planned: "#7c3aed",
	in_progress: "#0891b2",
	done: "#059669",
	rejected: "#dc2626",
};

const STATUS_ICONS: Record<string, React.ReactNode> = {
	pending: <Lightbulb size={13} />,
	planned: <AlertCircle size={13} />,
	in_progress: <Clock size={13} />,
	done: <CheckCircle2 size={13} />,
	rejected: <XCircle size={13} />,
};

const TAB_ITEMS: Array<[StatusTab, string]> = [
	["all", "Wszystkie"],
	["pending", "Oczekuje"],
	["planned", "W planach"],
	["in_progress", "W trakcie"],
	["done", "Wykonane"],
	["rejected", "Odrzucone"],
];

const SUGGESTED_CATEGORIES = [
	"UI / Wygląd",
	"UX / Nawigacja",
	"Funkcjonalność",
	"Wydajność",
	"Dostępność",
	"SEO",
	"Integracje / API",
	"Treści",
	"Bezpieczeństwo",
	"Mobilne",
	"Inne",
];

type ConfirmState = {
	title?: string;
	message: string;
	confirmLabel?: string;
	variant?: "default" | "danger";
	onConfirm: () => Promise<void> | void;
};

const authHeaders = (): Record<string, string> => {
	const token = localStorage.getItem("accessToken");
	return token ? { Authorization: `Bearer ${token}` } : {};
};

function IdeaCardItem({
	idea,
	canManage,
	busy = false,
	onEdit,
	onManage,
	onDelete,
	onQuickDone,
	onQuickReject,
}: {
	idea: SystemIdea;
	canManage: boolean;
	busy?: boolean;
	onEdit: (idea: SystemIdea) => void;
	onManage: (idea: SystemIdea) => void;
	onDelete: (idea: SystemIdea) => void;
	onQuickDone?: (idea: SystemIdea) => void;
	onQuickReject?: (idea: SystemIdea) => void;
}) {
	const canEdit = !canManage && idea.status === "pending";

	return (
		<article className={`${styles.card} ${busy ? styles.cardBusy : ""}`}>
			<div className={styles.cardHeader}>
				<div className={styles.cardTitleRow}>
					<h3 className={styles.cardTitle}>{idea.title}</h3>
					<span
						className={styles.badge}
						style={{
							backgroundColor: STATUS_COLORS[idea.status] || "#6b7280",
						}}
					>
						{STATUS_ICONS[idea.status]}
						<span>{idea.statusLabel || STATUS_LABEL[idea.status as IdeaStatus] || idea.status}</span>
					</span>
				</div>

				<div className={styles.authorLine}>
					{canManage && (
						<>
							{idea.author.firstName} {idea.author.lastName} •{" "}
						</>
					)}
					Dodano {new Date(idea.createdAt).toLocaleDateString("pl-PL")}
					{idea.status === "done" && idea.completedAt && (
						<>
							{" "}• Wykonano{" "}
							{new Date(idea.completedAt).toLocaleDateString("pl-PL")}
						</>
					)}
				</div>
			</div>

			<p className={styles.cardDescription}>{idea.description}</p>

			{idea.adminNote && (
				<div className={styles.adminNote}>
					<strong>Notatka od IT:</strong> {idea.adminNote}
				</div>
			)}

			<div className={styles.cardFooter}>
				<div className={styles.meta}>
					{idea.category && <span className={styles.tag}>{idea.category}</span>}
				</div>

				<div className={styles.actions}>
					{canManage ? (
						<>
							{onQuickDone && idea.status !== "done" && (
								<button
									type="button"
									className={`${styles.actionBtn} ${styles.success}`}
									onClick={() => onQuickDone(idea)}
									disabled={busy}
									title="Oznacz jako wykonany"
								>
									{busy ? (
										<Loader2 size={14} className={styles.spin} />
									) : (
										<CheckCircle2 size={14} />
									)}
									Wykonany
								</button>
							)}
							{onQuickReject && idea.status !== "rejected" && (
								<button
									type="button"
									className={`${styles.actionBtn} ${styles.danger}`}
									onClick={() => onQuickReject(idea)}
									disabled={busy}
									title="Odrzuć pomysł"
								>
									{busy ? (
										<Loader2 size={14} className={styles.spin} />
									) : (
										<XCircle size={14} />
									)}
									Odrzuć
								</button>
							)}
							<button
								type="button"
								className={styles.actionBtn}
								onClick={() => onManage(idea)}
								disabled={busy}
								title="Zarządzaj"
							>
								<Send size={14} />
								Zarządzaj
							</button>
							<button
								type="button"
								className={`${styles.actionBtn} ${styles.danger}`}
								onClick={() => onDelete(idea)}
								disabled={busy}
								title="Usuń"
							>
								<Trash2 size={14} />
							</button>
						</>
					) : canEdit ? (
						<>
							<button
								type="button"
								className={styles.actionBtn}
								onClick={() => onEdit(idea)}
								title="Edytuj"
							>
								<Edit2 size={14} />
							</button>
							<button
								type="button"
								className={`${styles.actionBtn} ${styles.danger}`}
								onClick={() => onDelete(idea)}
								title="Usuń"
							>
								<Trash2 size={14} />
							</button>
						</>
					) : null}
				</div>
			</div>
		</article>
	);
}

function IdeaFormModal({
	isOpen,
	idea,
	onClose,
	onSaved,
}: {
	isOpen: boolean;
	idea?: SystemIdea | null;
	onClose: () => void;
	onSaved: () => Promise<void>;
}) {
	const isEdit = Boolean(idea);
	const [form, setForm] = useState({ title: "", description: "", category: "" });
	const [saving, setSaving] = useState(false);

	useEffect(() => {
		if (isOpen) {
			setForm({
				title: idea?.title ?? "",
				description: idea?.description ?? "",
				category: idea?.category ?? "",
			});
		}
	}, [isOpen, idea]);

	if (!isOpen) return null;

	const handleSave = async () => {
		if (!form.title.trim() || !form.description.trim()) {
			toast.error("Uzupełnij tytuł i opis");
			return;
		}
		setSaving(true);
		try {
			const res = await fetch(
				isEdit ? `/api/system-ideas/${idea!.id}` : "/api/system-ideas",
				{
					method: isEdit ? "PUT" : "POST",
					headers: {
						...authHeaders(),
						"Content-Type": "application/json",
					},
					body: JSON.stringify(form),
				},
			);
			if (!res.ok) {
				const err = await res.json().catch(() => ({}));
				throw new Error(err.error || "Błąd zapisu");
			}
			toast.success(
				isEdit ? "Zapisano zmiany" : "Pomysł na rozwój strony dodany",
			);
			onClose();
			await onSaved();
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Nie udało się zapisać");
		} finally {
			setSaving(false);
		}
	};

	return (
		<div className={styles.overlay} onClick={onClose}>
			<div className={styles.modal} onClick={(e) => e.stopPropagation()}>
				<div className={styles.modalHeader}>
					<h2>
						{isEdit
							? "Edytuj pomysł na rozwój strony"
							: "Zaproponuj rozwój strony"}
					</h2>
					<button type="button" className={styles.closeBtn} onClick={onClose}>
						<X size={20} />
					</button>
				</div>

				<div className={styles.modalBody}>
					{!isEdit && (
						<p className={styles.modalHint}>
							Opisz dodatek lub zmianę, którą chciałbyś zobaczyć na stronie.
						</p>
					)}
					<label className={styles.field}>
						<span>Tytuł *</span>
						<input
							type="text"
							value={form.title}
							onChange={(e) => setForm({ ...form, title: e.target.value })}
							placeholder="np. Dodanie trybu ciemnego"
							maxLength={200}
						/>
					</label>
					<label className={styles.field}>
						<span>Opis *</span>
						<textarea
							value={form.description}
							onChange={(e) =>
								setForm({ ...form, description: e.target.value })
							}
							placeholder="Co dodać / zmienić na stronie i po co?"
							rows={6}
						/>
					</label>
					<label className={styles.field}>
						<span>Kategoria</span>
						<input
							type="text"
							list="idea-categories"
							value={form.category}
							onChange={(e) => setForm({ ...form, category: e.target.value })}
							placeholder="np. UI / Wygląd"
						/>
						<datalist id="idea-categories">
							{SUGGESTED_CATEGORIES.map((c) => (
								<option key={c} value={c} />
							))}
						</datalist>
					</label>
				</div>

				<div className={styles.modalFooter}>
					<button
						type="button"
						className={styles.cancelBtn}
						onClick={onClose}
						disabled={saving}
					>
						Anuluj
					</button>
					<button
						type="button"
						className={styles.saveBtn}
						onClick={handleSave}
						disabled={saving}
					>
						<Save size={14} />
						{saving ? "Zapisywanie..." : isEdit ? "Zapisz" : "Dodaj"}
					</button>
				</div>
			</div>
		</div>
	);
}

function ManageIdeaDialog({
	idea,
	onClose,
	onSaved,
}: {
	idea: SystemIdea;
	onClose: () => void;
	onSaved: () => Promise<void>;
}) {
	const [status, setStatus] = useState(idea.status);
	const [adminNote, setAdminNote] = useState(idea.adminNote ?? "");
	const [saving, setSaving] = useState(false);

	useEffect(() => {
		setStatus(idea.status);
		setAdminNote(idea.adminNote ?? "");
	}, [idea]);

	const handleSave = async () => {
		setSaving(true);
		try {
			const res = await fetch(`/api/system-ideas/${idea.id}`, {
				method: "PUT",
				headers: {
					...authHeaders(),
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ status, adminNote }),
			});
			if (!res.ok) {
				const err = await res.json().catch(() => ({}));
				throw new Error(err.error || "Błąd zapisu");
			}
			toast.success("Zaktualizowano");
			onClose();
			await onSaved();
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Nie udało się zapisać");
		} finally {
			setSaving(false);
		}
	};

	return (
		<div className={styles.overlay} onClick={onClose}>
			<div className={styles.modal} onClick={(e) => e.stopPropagation()}>
				<div className={styles.modalHeader}>
					<h2>Zarządzaj pomysłem</h2>
					<button type="button" className={styles.closeBtn} onClick={onClose}>
						<X size={20} />
					</button>
				</div>

				<div className={styles.modalBody}>
					<div className={styles.ideaPreview}>
						<strong>{idea.title}</strong>
						<p>{idea.description}</p>
						<small>
							Autor: {idea.author.firstName} {idea.author.lastName}
						</small>
					</div>

					<label className={styles.field}>
						<span>Status</span>
						<select value={status} onChange={(e) => setStatus(e.target.value)}>
							<option value="pending">Oczekuje</option>
							<option value="planned">W planach</option>
							<option value="in_progress">W trakcie</option>
							<option value="done">Wykonany</option>
							<option value="rejected">Odrzucony</option>
						</select>
					</label>

					<label className={styles.field}>
						<span>Notatka od IT (widoczna dla autora)</span>
						<textarea
							value={adminNote}
							onChange={(e) => setAdminNote(e.target.value)}
							placeholder="np. Świetny pomysł, wdrażamy w przyszłym miesiącu..."
							rows={4}
						/>
					</label>
				</div>

				<div className={styles.modalFooter}>
					<button
						type="button"
						className={styles.cancelBtn}
						onClick={onClose}
						disabled={saving}
					>
						Anuluj
					</button>
					<button
						type="button"
						className={styles.saveBtn}
						onClick={handleSave}
						disabled={saving}
					>
						<Save size={14} />
						{saving ? "Zapisywanie..." : "Zapisz"}
					</button>
				</div>
			</div>
		</div>
	);
}

function ConfirmDialogModal({
	state,
	busy,
	onConfirm,
	onCancel,
}: {
	state: ConfirmState | null;
	busy: boolean;
	onConfirm: () => void;
	onCancel: () => void;
}) {
	if (!state) return null;

	return (
		<div className={styles.overlay} onClick={busy ? undefined : onCancel}>
			<div
				className={`${styles.modal} ${styles.confirmModal}`}
				onClick={(e) => e.stopPropagation()}
			>
				<div className={styles.modalHeader}>
					<h2 className={styles.confirmTitle}>
						<AlertTriangle
							size={18}
							className={
								state.variant === "danger"
									? styles.confirmIconDanger
									: styles.confirmIcon
							}
						/>
						{state.title ?? "Potwierdź"}
					</h2>
					<button
						type="button"
						className={styles.closeBtn}
						onClick={onCancel}
						disabled={busy}
					>
						<X size={20} />
					</button>
				</div>

				<div className={styles.modalBody}>
					<p className={styles.confirmMessage}>{state.message}</p>
				</div>

				<div className={styles.modalFooter}>
					<button
						type="button"
						className={styles.cancelBtn}
						onClick={onCancel}
						disabled={busy}
					>
						Anuluj
					</button>
					<button
						type="button"
						className={
							state.variant === "danger"
								? `${styles.saveBtn} ${styles.danger}`
								: styles.saveBtn
						}
						onClick={onConfirm}
						disabled={busy}
					>
						{busy ? "..." : state.confirmLabel ?? "Tak"}
					</button>
				</div>
			</div>
		</div>
	);
}

export default function Ideas() {
	const [ideas, setIdeas] = useState<SystemIdea[]>([]);
	const [loading, setLoading] = useState(true);
	const [refreshing, setRefreshing] = useState(false);
	const [canManage, setCanManage] = useState(false);
	const [busyId, setBusyId] = useState<string | null>(null);

	const [activeTab, setActiveTab] = useState<StatusTab>("all");
	const [viewMode, setViewMode] = useState<ViewMode>("list");
	const [search, setSearch] = useState("");

	const [isCreateOpen, setIsCreateOpen] = useState(false);
	const [editingIdea, setEditingIdea] = useState<SystemIdea | null>(null);
	const [managingIdea, setManagingIdea] = useState<SystemIdea | null>(null);

	const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
	const [confirmBusy, setConfirmBusy] = useState(false);

	const fetchIdeas = useCallback(async (isManualRefresh = false) => {
		try {
			if (isManualRefresh) setRefreshing(true);
			else setLoading(true);

			const res = await fetch("/api/system-ideas", {
				headers: authHeaders(),
			});
			if (!res.ok) throw new Error("Błąd pobierania");
			const data = await res.json();
			setIdeas(Array.isArray(data.ideas) ? data.ideas : []);
			setCanManage(Boolean(data.canManage));
		} catch (err) {
			logger.error(err);
			toast.error("Nie udało się pobrać pomysłów");
		} finally {
			setLoading(false);
			setRefreshing(false);
		}
	}, []);

	useEffect(() => {
		fetchIdeas(false);
	}, [fetchIdeas]);

	const stats = useMemo(() => {
		const counts: Record<IdeaStatus, number> = {
			pending: 0,
			planned: 0,
			in_progress: 0,
			done: 0,
			rejected: 0,
		};
		for (const idea of ideas) {
			if (idea.status in counts) counts[idea.status as IdeaStatus] += 1;
		}
		return counts;
	}, [ideas]);

	const visibleIdeas = useMemo(() => {
		const q = search.trim().toLowerCase();
		return ideas.filter((idea) => {
			if (activeTab !== "all" && idea.status !== activeTab) return false;
			if (!q) return true;
			const authorName =
				`${idea.author?.firstName ?? ""} ${idea.author?.lastName ?? ""}`.toLowerCase();
			return (
				idea.title.toLowerCase().includes(q) ||
				idea.description.toLowerCase().includes(q) ||
				(idea.category ?? "").toLowerCase().includes(q) ||
				authorName.includes(q)
			);
		});
	}, [ideas, activeTab, search]);

	const runDelete = async (idea: SystemIdea) => {
		try {
			setConfirmBusy(true);
			const res = await fetch(`/api/system-ideas/${idea.id}`, {
				method: "DELETE",
				headers: authHeaders(),
			});
			if (!res.ok) {
				const err = await res.json().catch(() => ({}));
				throw new Error(err.error || "Błąd usuwania");
			}
			toast.success("Pomysł usunięty");
			await fetchIdeas(true);
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Nie udało się usunąć");
		} finally {
			setConfirmBusy(false);
		}
	};

	const handleDelete = (idea: SystemIdea) => {
		setConfirmState({
			title: "Usunąć pomysł?",
			message: `Czy na pewno chcesz usunąć pomysł „${idea.title}”? Tej operacji nie można cofnąć.`,
			confirmLabel: "Usuń",
			variant: "danger",
			onConfirm: () => runDelete(idea),
		});
	};

	const runQuickStatus = async (idea: SystemIdea, status: IdeaStatus) => {
		try {
			setBusyId(idea.id);
			const res = await fetch(`/api/system-ideas/${idea.id}/status`, {
				method: "PATCH",
				headers: {
					...authHeaders(),
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ status }),
			});
			if (!res.ok) {
				const err = await res.json().catch(() => ({}));
				throw new Error(err.error || "Błąd zmiany statusu");
			}
			toast.success(`Oznaczono jako: ${STATUS_LABEL[status]}`);
			await fetchIdeas(true);
		} catch (err) {
			toast.error(
				err instanceof Error ? err.message : "Nie udało się zmienić statusu",
			);
		} finally {
			setBusyId(null);
		}
	};

	const handleQuickStatus = (idea: SystemIdea, status: IdeaStatus) => {
		const label = STATUS_LABEL[status];
		setConfirmState({
			title: `Zmienić status na: ${label}?`,
			message: `Pomysł „${idea.title}” zostanie oznaczony jako: ${label}.`,
			confirmLabel: label,
			variant: status === "rejected" ? "danger" : "default",
			onConfirm: () => runQuickStatus(idea, status),
		});
	};

	if (loading) {
		return (
			<div className={styles.page}>
				<div className={styles.loadingBox}>
					<div className={styles.spinner} />
					<span>Ładowanie pomysłów...</span>
				</div>
			</div>
		);
	}

	return (
		<div className={styles.page}>
			<header className={styles.header}>
				<div className={styles.titleWrap}>
					<span className={styles.titleIcon}>
						<Lightbulb size={21} />
					</span>
					<div>
						<h1 className={styles.title}>Pomysły na rozwój strony</h1>
						<p className={styles.subtitle}>
							{canManage
								? "Zgłoszone dodatki, usprawnienia oraz statusy wdrożeń."
								: "Twoje propozycje zmian na stronie oraz ich aktualny status."}
						</p>
					</div>
				</div>

				<div className={styles.headerActions}>
					<button
						type="button"
						className={styles.secondaryBtn}
						onClick={() => fetchIdeas(true)}
						disabled={refreshing}
					>
						<RefreshCw
							size={15}
							className={refreshing ? styles.spinIcon : undefined}
						/>
						Odśwież
					</button>
					<button
						type="button"
						className={styles.primaryBtn}
						onClick={() => setIsCreateOpen(true)}
					>
						<Plus size={16} />
						Dodaj pomysł
					</button>
				</div>
			</header>

			{canManage && ideas.length > 0 && (
				<section className={styles.kpiRow}>
					<div className={styles.kpiCard}>
						<span className={styles.kpiLabel}>
							<Clock3 size={14} /> Oczekuje
						</span>
						<strong className={styles.kpiValue}>{stats.pending}</strong>
					</div>
					<div className={styles.kpiCard}>
						<span className={styles.kpiLabel}>W planach</span>
						<strong className={styles.kpiValue}>{stats.planned}</strong>
					</div>
					<div className={styles.kpiCard}>
						<span className={styles.kpiLabel}>W trakcie</span>
						<strong className={styles.kpiValue}>{stats.in_progress}</strong>
					</div>
					<div className={styles.kpiCard}>
						<span className={styles.kpiLabel}>
							<CheckCircle2 size={14} /> Wykonane
						</span>
						<strong className={styles.kpiValue}>{stats.done}</strong>
					</div>
					<div className={styles.kpiCard}>
						<span className={styles.kpiLabel}>
							<XCircle size={14} /> Odrzucone
						</span>
						<strong className={styles.kpiValue}>{stats.rejected}</strong>
					</div>
				</section>
			)}

			<section className={styles.panel}>
				<div className={styles.tabsBar}>
					<div className={styles.tabs} role="tablist">
						{TAB_ITEMS.map(([key, label]) => {
							const count =
								key === "all" ? ideas.length : stats[key as IdeaStatus];
							return (
								<button
									key={key}
									type="button"
									role="tab"
									aria-selected={activeTab === key}
									onClick={() => setActiveTab(key)}
									className={`${styles.tabBtn} ${
										activeTab === key ? styles.tabBtnActive : ""
									}`}
								>
									{label}
									<span className={styles.countPill}>{count}</span>
								</button>
							);
						})}
					</div>

					<div className={styles.viewSwitch}>
						<button
							type="button"
							onClick={() => setViewMode("grid")}
							className={`${styles.viewBtn} ${
								viewMode === "grid" ? styles.viewBtnActive : ""
							}`}
						>
							<LayoutGrid size={15} />
							Siatka
						</button>
						<button
							type="button"
							onClick={() => setViewMode("list")}
							className={`${styles.viewBtn} ${
								viewMode === "list" ? styles.viewBtnActive : ""
							}`}
						>
							<List size={15} />
							Lista
						</button>
					</div>
				</div>

				<div className={styles.searchBox}>
					<Search size={16} className={styles.searchIcon} />
					<input
						className={styles.searchInput}
						placeholder="Szukaj po tytule, opisie, kategorii lub autorze..."
						value={search}
						onChange={(e) => setSearch(e.target.value)}
					/>
					{search && (
						<button
							type="button"
							className={styles.searchClear}
							onClick={() => setSearch("")}
							aria-label="Wyczyść wyszukiwanie"
						>
							<X size={14} />
						</button>
					)}
				</div>

				{visibleIdeas.length === 0 ? (
					<div className={styles.empty}>
						<div className={styles.emptyIcon}>
							<Lightbulb size={36} />
						</div>
						<h3>
							{ideas.length === 0
								? canManage
									? "Brak pomysłów dotyczących strony"
									: "Nie dodałeś jeszcze żadnego pomysłu"
								: "Brak pomysłów w tym widoku"}
						</h3>
						<p>
							{ideas.length === 0
								? "Kliknij „Dodaj pomysł”, aby zaproponować dodatek lub usprawnienie."
								: "Zmień zakładkę statusu lub wyczyść wyszukiwanie."}
						</p>
						{ideas.length === 0 ? (
							<button
								type="button"
								className={styles.primaryBtn}
								onClick={() => setIsCreateOpen(true)}
							>
								<Plus size={16} />
								Dodaj pierwszy pomysł
							</button>
						) : (
							(activeTab !== "all" || search) && (
								<button
									type="button"
									className={styles.secondaryBtn}
									onClick={() => {
										setActiveTab("all");
										setSearch("");
									}}
								>
									Resetuj filtry
								</button>
							)
						)}
					</div>
				) : (
					<div className={viewMode === "grid" ? styles.grid : styles.list}>
						{visibleIdeas.map((idea) => (
							<IdeaCardItem
								key={idea.id}
								idea={idea}
								canManage={canManage}
								busy={busyId === idea.id}
								onEdit={(i) => setEditingIdea(i)}
								onManage={(i) => setManagingIdea(i)}
								onDelete={handleDelete}
								onQuickDone={
									canManage && idea.status !== "done"
										? (i) => handleQuickStatus(i, "done")
										: undefined
								}
								onQuickReject={
									canManage && idea.status !== "rejected"
										? (i) => handleQuickStatus(i, "rejected")
										: undefined
								}
							/>
						))}
					</div>
				)}
			</section>

			<IdeaFormModal
				isOpen={isCreateOpen || Boolean(editingIdea)}
				idea={editingIdea}
				onClose={() => {
					setIsCreateOpen(false);
					setEditingIdea(null);
				}}
				onSaved={() => fetchIdeas(true)}
			/>

			{managingIdea && (
				<ManageIdeaDialog
					idea={managingIdea}
					onClose={() => setManagingIdea(null)}
					onSaved={() => fetchIdeas(true)}
				/>
			)}

			<ConfirmDialogModal
				state={confirmState}
				busy={confirmBusy}
				onConfirm={async () => {
					if (!confirmState) return;
					await confirmState.onConfirm();
					setConfirmState(null);
					setConfirmBusy(false);
				}}
				onCancel={() => {
					setConfirmState(null);
					setConfirmBusy(false);
				}}
			/>
		</div>
	);
}
