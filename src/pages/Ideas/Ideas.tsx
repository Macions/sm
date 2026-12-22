import { useCallback, useEffect, useMemo, useState } from "react";
import {
	CheckCircle2,
	Clock3,
	LayoutGrid,
	Lightbulb,
	List,
	Plus,
	RefreshCw,
	Search,
	X,
	XCircle,
} from "lucide-react";
import toast from "react-hot-toast";
import { ConfirmModal } from "./ConfirmModal";
import { IdeaCard } from "./IdeaCard";
import { IdeaModal } from "./IdeaModal";
import { ManageIdeaModal } from "./ManageIdeaModal";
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

const TAB_ITEMS: Array<[StatusTab, string]> = [
	["all", "Wszystkie"],
	["pending", "Oczekuje"],
	["planned", "W planach"],
	["in_progress", "W trakcie"],
	["done", "Wykonane"],
	["rejected", "Odrzucone"],
];

type ConfirmState = {
	title?: string;
	message: string;
	confirmLabel?: string;
	variant?: "default" | "danger";
	onConfirm: () => Promise<void>;
};

const authHeaders = (): Record<string, string> => {
	const token = localStorage.getItem("accessToken");
	return token ? { Authorization: `Bearer ${token}` } : {};
};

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

	const fetchIdeas = useCallback(
		async (isManualRefresh = false, signal?: AbortSignal) => {
			try {
				if (isManualRefresh) setRefreshing(true);
				else setLoading(true);

				const res = await fetch("/api/system-ideas", {
					headers: authHeaders(),
					signal,
				});
				if (!res.ok) throw new Error("Błąd pobierania");
				const data = await res.json();
				const list: SystemIdea[] = Array.isArray(data.ideas) ? data.ideas : [];
				setIdeas(
					list.map((item) => ({
						...item,
						statusLabel:
							item.statusLabel ||
							STATUS_LABEL[item.status as IdeaStatus] ||
							item.status,
					})),
				);
				setCanManage(Boolean(data.canManage));
			} catch (err) {
				if ((err as Error)?.name !== "AbortError") {
					logger.error(err);
					toast.error("Nie udało się pobrać pomysłów");
				}
			} finally {
				if (!signal?.aborted) {
					setLoading(false);
					setRefreshing(false);
				}
			}
		},
		[],
	);

	useEffect(() => {
		const controller = new AbortController();
		void fetchIdeas(false, controller.signal);
		return () => controller.abort();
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
		setBusyId(idea.id);
		try {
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

	const handleConfirmAction = async () => {
		if (!confirmState) return;
		setConfirmBusy(true);
		try {
			await confirmState.onConfirm();
			setConfirmState(null);
		} catch (err) {
			toast.error(
				err instanceof Error ? err.message : "Operacja nie powiodła się",
			);
		} finally {
			setConfirmBusy(false);
		}
	};

	if (loading) {
		return (
			<main className={styles.page}>
				<div className={styles.loadingBox} role="status">
					<div className={styles.spinner} />
					<span>Ładowanie pomysłów…</span>
				</div>
			</main>
		);
	}

	return (
		<main className={styles.page}>
			<header className={styles.header}>
				<div className={styles.titleWrap}>
					<span className={styles.titleIcon}>
						<Lightbulb size={20} aria-hidden="true" />
					</span>
					<div>
						<h1 className={styles.title}>Pomysły na rozwój strony</h1>
						<p className={styles.subtitle}>
							{canManage
								? "Kolejka zgłoszeń, priorytetów i statusów wdrożeń."
								: "Twoje propozycje zmian na stronie oraz ich aktualny status."}
						</p>
					</div>
				</div>

				<div className={styles.headerActions}>
					<button
						type="button"
						className={styles.secondaryBtn}
						onClick={() => void fetchIdeas(true)}
						disabled={refreshing}
					>
						<RefreshCw
							size={15}
							aria-hidden="true"
							className={refreshing ? styles.spinIcon : undefined}
						/>
						Odśwież
					</button>
					<button
						type="button"
						className={styles.primaryBtn}
						onClick={() => setIsCreateOpen(true)}
					>
						<Plus size={16} aria-hidden="true" />
						Dodaj pomysł
					</button>
				</div>
			</header>

			{canManage && ideas.length > 0 && (
				<section
					className={styles.summaryStrip}
					aria-label="Podsumowanie statusów"
				>
					<div className={styles.summaryItem}>
						<Clock3 size={14} aria-hidden="true" />
						<span>Oczekuje</span>
						<strong>{stats.pending}</strong>
					</div>
					<div className={styles.summaryItem}>
						<span>W planach</span>
						<strong>{stats.planned}</strong>
					</div>
					<div className={styles.summaryItem}>
						<span>W trakcie</span>
						<strong>{stats.in_progress}</strong>
					</div>
					<div className={styles.summaryItem}>
						<CheckCircle2 size={14} aria-hidden="true" />
						<span>Wykonane</span>
						<strong>{stats.done}</strong>
					</div>
					<div className={styles.summaryItem}>
						<XCircle size={14} aria-hidden="true" />
						<span>Odrzucone</span>
						<strong>{stats.rejected}</strong>
					</div>
				</section>
			)}

			<div className={styles.toolbar}>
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

				<div className={styles.toolbarRight}>
					<div className={styles.searchBox}>
						<Search
							size={15}
							className={styles.searchIcon}
							aria-hidden="true"
						/>
						<input
							type="search"
							className={styles.searchInput}
							placeholder="Szukaj po tytule, opisie, kategorii lub autorze…"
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
								<X size={14} aria-hidden="true" />
							</button>
						)}
					</div>

					<div
						className={styles.viewSwitch}
						role="group"
						aria-label="Tryb widoku"
					>
						<button
							type="button"
							onClick={() => setViewMode("list")}
							aria-pressed={viewMode === "list"}
							className={`${styles.viewBtn} ${
								viewMode === "list" ? styles.viewBtnActive : ""
							}`}
						>
							<List size={15} aria-hidden="true" />
							Lista
						</button>
						<button
							type="button"
							onClick={() => setViewMode("grid")}
							aria-pressed={viewMode === "grid"}
							className={`${styles.viewBtn} ${
								viewMode === "grid" ? styles.viewBtnActive : ""
							}`}
						>
							<LayoutGrid size={15} aria-hidden="true" />
							Siatka
						</button>
					</div>
				</div>
			</div>

			<section className={styles.queueSection} aria-label="Lista pomysłów">
				{visibleIdeas.length === 0 ? (
					<div className={styles.empty}>
						<div className={styles.emptyIcon}>
							<Lightbulb size={28} aria-hidden="true" />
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
								<Plus size={16} aria-hidden="true" />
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
							<IdeaCard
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

			<IdeaModal
				isOpen={isCreateOpen || Boolean(editingIdea)}
				idea={editingIdea}
				onClose={() => {
					setIsCreateOpen(false);
					setEditingIdea(null);
				}}
				onSaved={() => void fetchIdeas(true)}
			/>

			{managingIdea && (
				<ManageIdeaModal
					idea={managingIdea}
					onClose={() => setManagingIdea(null)}
					onSaved={() => void fetchIdeas(true)}
				/>
			)}

			<ConfirmModal
				isOpen={Boolean(confirmState)}
				title={confirmState?.title}
				message={confirmState?.message ?? ""}
				confirmLabel={confirmState?.confirmLabel}
				variant={confirmState?.variant}
				busy={confirmBusy}
				onConfirm={() => void handleConfirmAction()}
				onCancel={() => {
					if (!confirmBusy) setConfirmState(null);
				}}
			/>
		</main>
	);
}
