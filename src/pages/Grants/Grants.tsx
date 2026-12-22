import { useCallback, useEffect, useMemo, useState } from "react";
import {
	Award,
	FolderKanban,
	LayoutGrid,
	List,
	Plus,
	RefreshCw,
	Search,
	Users,
	X,
} from "lucide-react";
import toast from "react-hot-toast";
import styles from "./Grants.module.css";
import { logger } from "@/utils/logger";
import { GrantCard, type Grant } from "./GrantCard";
import { GrantTeamSection } from "./GrantTeamSection";
import { GrantModal } from "./GrantModal";
import { GrantDetailModal } from "./GrantDetailModal";
import { RecruitmentModal } from "./RecruitmentModal";

interface TeamMember {
	id: string;
	firstName: string;
	lastName: string;
	email: string | null;
	functionalRole?: string | null;
	roleInTeam: string | null;
	isLeader: boolean;
}

type CategoryTab = "all" | "current" | "upcoming" | "archived";
type ViewMode = "grid" | "list";

const CATEGORY_LABELS: Record<Exclude<CategoryTab, "all">, string> = {
	current: "Aktualne",
	upcoming: "Przyszłe",
	archived: "Archiwalne",
};

function toErrorMessage(err: unknown): string {
	if (err instanceof Error) return err.message;
	if (typeof err === "object" && err !== null) {
		try {
			return JSON.stringify(err);
		} catch {
			return "Nieznany błąd";
		}
	}
	return String(err);
}

function getAuthHeaders(json = false): Record<string, string> {
	const token = localStorage.getItem("accessToken");
	return {
		...(json ? { "Content-Type": "application/json" } : {}),
		...(token ? { Authorization: `Bearer ${token}` } : {}),
	};
}

export default function Grants() {
	const [grants, setGrants] = useState<Grant[]>([]);
	const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
	const [teamName, setTeamName] = useState("Zespół grantowy");
	const [loading, setLoading] = useState(true);
	const [refreshing, setRefreshing] = useState(false);
	const [canManage, setCanManage] = useState(false);

	const [activeTab, setActiveTab] = useState<CategoryTab>("all");
	const [viewMode, setViewMode] = useState<ViewMode>("list");

	const [search, setSearch] = useState("");
	const [filterWorkStatus, setFilterWorkStatus] = useState("all");
	const [onlyWithOpenRecruitment, setOnlyWithOpenRecruitment] = useState(false);

	const [isCreateOpen, setIsCreateOpen] = useState(false);
	const [editingGrant, setEditingGrant] = useState<Grant | undefined>(
		undefined,
	);
	const [detailGrantId, setDetailGrantId] = useState<string | null>(null);
	const [recruitmentGrantId, setRecruitmentGrantId] = useState<string | null>(
		null,
	);
	const [grantToDelete, setGrantToDelete] = useState<Grant | null>(null);
	const [deleting, setDeleting] = useState(false);

	useEffect(() => {
		const controller = new AbortController();
		fetch("/api/grant-team/members", {
			headers: getAuthHeaders(),
			signal: controller.signal,
		})
			.then((res) => (res.ok ? res.json() : null))
			.then((data) => {
				if (!data || controller.signal.aborted) return;
				setTeamMembers(Array.isArray(data.members) ? data.members : []);
				if (data.teamName) setTeamName(data.teamName);
			})
			.catch((err) => {
				if (err?.name !== "AbortError") setTeamMembers([]);
			});
		return () => controller.abort();
	}, []);

	const fetchGrants = useCallback(
		async (isManualRefresh = false, signal?: AbortSignal) => {
			try {
				if (isManualRefresh) setRefreshing(true);
				else setLoading(true);

				const params = new URLSearchParams();
				if (search.trim()) params.set("search", search.trim());
				if (activeTab !== "all") params.set("category", activeTab);
				if (filterWorkStatus !== "all") {
					params.set("workStatus", filterWorkStatus);
				}
				if (onlyWithOpenRecruitment) params.set("hasRecruitment", "open");

				const res = await fetch(`/api/grants?${params.toString()}`, {
					headers: getAuthHeaders(),
					signal,
				});
				if (!res.ok) throw new Error("Błąd pobierania grantów");
				const data = await res.json();
				if (signal?.aborted) return;
				setGrants(Array.isArray(data.grants) ? data.grants : []);
				setCanManage(Boolean(data.canManage));
			} catch (err) {
				if ((err as Error)?.name === "AbortError") return;
				logger.error("[Grants] Błąd pobierania:", toErrorMessage(err));
				toast.error("Nie udało się pobrać grantów");
			} finally {
				if (!signal?.aborted) {
					setLoading(false);
					setRefreshing(false);
				}
			}
		},
		[search, activeTab, filterWorkStatus, onlyWithOpenRecruitment],
	);

	useEffect(() => {
		const controller = new AbortController();
		fetchGrants(false, controller.signal);
		return () => controller.abort();
	}, [fetchGrants]);

	const confirmDelete = async () => {
		if (!grantToDelete) return;
		setDeleting(true);
		try {
			const res = await fetch(`/api/grants/${grantToDelete.id}`, {
				method: "DELETE",
				headers: getAuthHeaders(),
			});
			if (!res.ok) {
				const err = await res.json().catch(() => ({}));
				throw new Error(err.error || "Błąd usuwania");
			}
			toast.success("Grant usunięty");
			setGrantToDelete(null);
			await fetchGrants(true);
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Nie udało się usunąć");
		} finally {
			setDeleting(false);
		}
	};

	const hasActiveFilters =
		Boolean(search.trim()) ||
		filterWorkStatus !== "all" ||
		onlyWithOpenRecruitment ||
		activeTab !== "all";

	const resetFilters = () => {
		setSearch("");
		setActiveTab("all");
		setFilterWorkStatus("all");
		setOnlyWithOpenRecruitment(false);
	};

	const stats = useMemo(() => {
		const total = grants.length;
		const current = grants.filter((g) => g.category === "current").length;
		const upcoming = grants.filter((g) => g.category === "upcoming").length;
		const openRecruitment = grants.filter((g) =>
			g.recruitments?.some((r) => r.status === "open"),
		).length;
		return { total, current, upcoming, openRecruitment };
	}, [grants]);

	const grouped = useMemo(
		() => ({
			current: grants.filter((g) => g.category === "current"),
			upcoming: grants.filter((g) => g.category === "upcoming"),
			archived: grants.filter((g) => g.category === "archived"),
		}),
		[grants],
	);

	if (loading) {
		return (
			<div className={styles.page}>
				<div className={styles.loadingBox}>
					<div className={styles.spinner} />
					<span>Ładowanie bazy grantów...</span>
				</div>
			</div>
		);
	}

	return (
		<div className={styles.page}>
			<header className={styles.header}>
				<div className={styles.titleRow}>
					<span className={styles.titleIcon}>
						<Award size={20} aria-hidden="true" />
					</span>
					<div>
						<h1 className={styles.title}>Granty</h1>
						<p className={styles.subtitle}>
							Baza finansowania projektów, statusy aplikacji oraz zespół
							grantowy.
						</p>
					</div>
				</div>

				<div className={styles.headerRight}>
					<button
						type="button"
						className={styles.secondaryBtn}
						onClick={() => fetchGrants(true)}
						disabled={refreshing}
					>
						<RefreshCw
							size={15}
							aria-hidden="true"
							className={refreshing ? styles.spinIcon : undefined}
						/>
						{refreshing ? "Odświeżanie..." : "Odśwież"}
					</button>
					{canManage && (
						<button
							type="button"
							className={styles.primaryBtn}
							onClick={() => setIsCreateOpen(true)}
						>
							<Plus size={16} aria-hidden="true" />
							Dodaj grant
						</button>
					)}
				</div>
			</header>

			<section className={styles.kpiRow} aria-label="Podsumowanie grantów">
				<div className={styles.kpiCard}>
					<span className={styles.kpiLabel}>Łącznie w widoku</span>
					<strong className={styles.kpiValue}>{stats.total}</strong>
				</div>
				<div className={styles.kpiCard}>
					<span className={styles.kpiLabel}>Aktualne nabory</span>
					<strong className={styles.kpiValue}>{stats.current}</strong>
				</div>
				<div className={styles.kpiCard}>
					<span className={styles.kpiLabel}>Przyszłe konkursy</span>
					<strong className={styles.kpiValue}>{stats.upcoming}</strong>
				</div>
				<div className={styles.kpiCard}>
					<span className={styles.kpiLabel}>Otwarta rekrutacja</span>
					<strong className={styles.kpiValue}>
						<Users
							size={15}
							aria-hidden="true"
							className={styles.kpiInlineIcon}
						/>
						{stats.openRecruitment}
					</strong>
				</div>
			</section>

			<GrantTeamSection members={teamMembers} teamName={teamName} />

			<section className={styles.workspaceCard}>
				<div className={styles.tabsBar}>
					<div className={styles.tabs} role="tablist">
						{(
							[
								["all", "Wszystkie"],
								["current", "Aktualne"],
								["upcoming", "Przyszłe"],
								["archived", "Archiwalne"],
							] as const
						).map(([key, label]) => (
							<button
								key={key}
								type="button"
								role="tab"
								aria-selected={activeTab === key}
								onClick={() => setActiveTab(key)}
								className={`${styles.tabBtn} ${
									activeTab === key ? styles["tabBtn--active"] : ""
								}`}
							>
								{label}
							</button>
						))}
					</div>

					<div className={styles.viewSwitch}>
						<button
							type="button"
							onClick={() => setViewMode("grid")}
							className={`${styles.viewBtn} ${
								viewMode === "grid" ? styles["viewBtn--active"] : ""
							}`}
						>
							<LayoutGrid size={15} aria-hidden="true" />
							Siatka
						</button>
						<button
							type="button"
							onClick={() => setViewMode("list")}
							className={`${styles.viewBtn} ${
								viewMode === "list" ? styles["viewBtn--active"] : ""
							}`}
						>
							<List size={15} aria-hidden="true" />
							Lista
						</button>
					</div>
				</div>

				<div className={styles.filters}>
					<div className={styles.searchWrap}>
						<Search
							size={16}
							aria-hidden="true"
							className={styles.searchIcon}
						/>
						<input
							type="text"
							className={styles.searchInput}
							placeholder="Szukaj grantu po nazwie lub opisie..."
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

					<select
						className={styles.select}
						value={filterWorkStatus}
						onChange={(e) => setFilterWorkStatus(e.target.value)}
					>
						<option value="all">Wszystkie statusy pracy</option>
						<option value="analyzed">Analizowany</option>
						<option value="in_preparation">W przygotowaniu</option>
						<option value="submitted">Złożony</option>
						<option value="accepted">Zaakceptowany</option>
						<option value="rejected">Odrzucony</option>
						<option value="no_application">Bez aplikacji</option>
					</select>

					<label className={styles.checkbox}>
						<input
							type="checkbox"
							checked={onlyWithOpenRecruitment}
							onChange={(e) => setOnlyWithOpenRecruitment(e.target.checked)}
						/>
						<span>Tylko z otwartą rekrutacją</span>
					</label>

					{hasActiveFilters && (
						<button
							type="button"
							className={styles.resetBtn}
							onClick={resetFilters}
						>
							Wyczyść filtry
						</button>
					)}
				</div>

				{grants.length === 0 ? (
					<div className={styles.empty}>
						<div className={styles.emptyIcon}>
							<FolderKanban size={24} aria-hidden="true" />
						</div>
						<h3>Brak grantów</h3>
						<p>
							{hasActiveFilters
								? "Zmień kryteria filtrowania lub wyczyść filtry."
								: canManage
									? "Kliknij „Dodaj grant”, aby dodać pierwszy konkurs."
									: "Nie znaleziono grantów spełniających kryteria."}
						</p>
						{hasActiveFilters && (
							<button
								type="button"
								className={styles.secondaryBtn}
								onClick={resetFilters}
							>
								Resetuj filtry
							</button>
						)}
					</div>
				) : activeTab !== "all" ? (
					<div className={viewMode === "grid" ? styles.grid : styles.list}>
						{grants.map((grant) => (
							<GrantCard
								key={grant.id}
								grant={grant}
								canManage={canManage}
								viewMode={viewMode}
								onView={(g) => setDetailGrantId(g.id)}
								onEdit={(g) => setEditingGrant(g)}
								onDelete={(g) => setGrantToDelete(g)}
								onAddRecruitment={(g) => setRecruitmentGrantId(g.id)}
							/>
						))}
					</div>
				) : (
					(["current", "upcoming", "archived"] as const).map((cat) => {
						const items = grouped[cat];
						if (!items || items.length === 0) return null;
						return (
							<section key={cat} className={styles.section}>
								<div className={styles.sectionHeader}>
									<h2 className={styles.sectionTitle}>
										<span
											className={`${styles.sectionDot} ${styles[`dot--${cat}`]}`}
										/>
										{CATEGORY_LABELS[cat]}
									</h2>
									<span className={styles.sectionCount}>{items.length}</span>
								</div>
								<div
									className={viewMode === "grid" ? styles.grid : styles.list}
								>
									{items.map((grant) => (
										<GrantCard
											key={grant.id}
											grant={grant}
											canManage={canManage}
											viewMode={viewMode}
											onView={(g) => setDetailGrantId(g.id)}
											onEdit={(g) => setEditingGrant(g)}
											onDelete={(g) => setGrantToDelete(g)}
											onAddRecruitment={(g) => setRecruitmentGrantId(g.id)}
										/>
									))}
								</div>
							</section>
						);
					})
				)}
			</section>

			<GrantModal
				isOpen={isCreateOpen || Boolean(editingGrant)}
				grant={editingGrant}
				onClose={() => {
					setIsCreateOpen(false);
					setEditingGrant(undefined);
				}}
				onSaved={() => fetchGrants(true)}
			/>

			{detailGrantId && (
				<GrantDetailModal
					grantId={detailGrantId}
					canManage={canManage}
					onClose={() => setDetailGrantId(null)}
					onChanged={() => fetchGrants(true)}
				/>
			)}

			<RecruitmentModal
				isOpen={Boolean(recruitmentGrantId)}
				grantId={recruitmentGrantId ?? ""}
				onClose={() => setRecruitmentGrantId(null)}
				onSaved={() => fetchGrants(true)}
			/>

			{grantToDelete && (
				<div
					className={styles.overlay}
					onClick={() => !deleting && setGrantToDelete(null)}
				>
					<div
						role="dialog"
						aria-modal="true"
						aria-labelledby="delete-grant-title"
						className={styles.modal}
						onClick={(e) => e.stopPropagation()}
					>
						<div className={styles.modalHeader}>
							<h2 id="delete-grant-title">Usuń grant</h2>
							<button
								type="button"
								className={styles.closeBtn}
								onClick={() => setGrantToDelete(null)}
								disabled={deleting}
								aria-label="Zamknij"
							>
								<X size={20} aria-hidden="true" />
							</button>
						</div>
						<div className={styles.modalBody}>
							<p className={styles.detailDescription}>
								Czy na pewno chcesz usunąć grant „{grantToDelete.name}”? Tej
								operacji nie można cofnąć.
							</p>
						</div>
						<div className={styles.modalFooter}>
							<button
								type="button"
								className={styles.cancelBtn}
								onClick={() => setGrantToDelete(null)}
								disabled={deleting}
							>
								Anuluj
							</button>
							<button
								type="button"
								className={styles.dangerBtn}
								onClick={confirmDelete}
								disabled={deleting}
							>
								{deleting ? "Usuwanie..." : "Usuń grant"}
							</button>
						</div>
					</div>
				</div>
			)}
		</div>
	);
}
