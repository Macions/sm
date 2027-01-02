import type React from "react";
import {
	CalendarCheck,
	ChevronDown,
	ChevronRight,
	FolderKanban,
	Layers,
	MessageSquarePlus,
	Search,
	Sparkles,
	Users,
	X,
} from "lucide-react";
import styles from "./MyTeam.module.css";
import {
	SECTION_TAB_META,
	type SectionTab,
	type TeamOption,
} from "./myTeam.types";

const TAB_ICONS: Record<SectionTab, React.ReactElement> = {
	overview: <Sparkles size={15} aria-hidden="true" />,
	members: <Users size={15} aria-hidden="true" />,
	projects: <FolderKanban size={15} aria-hidden="true" />,
	attendance: <CalendarCheck size={15} aria-hidden="true" />,
	followups: <MessageSquarePlus size={15} aria-hidden="true" />,
};

interface Props {
	canPickTeam: boolean;
	sidebarTeamsCount: number;
	visibleSidebarTeams: TeamOption[];
	teamFilter: string;
	onTeamFilterChange: (value: string) => void;
	teamScope: "all" | "pillars" | "teams";
	onTeamScopeChange: (scope: "all" | "pillars" | "teams") => void;
	selectedTeamId: number | null;
	expandedTeamIds: number[];
	activeTab: SectionTab;
	onToggleExpandTeam: (teamId: number) => void;
	onSelectTeam: (teamId: number, tab?: SectionTab) => void;
}

export function TeamSidebar({
	canPickTeam,
	sidebarTeamsCount,
	visibleSidebarTeams,
	teamFilter,
	onTeamFilterChange,
	teamScope,
	onTeamScopeChange,
	selectedTeamId,
	expandedTeamIds,
	activeTab,
	onToggleExpandTeam,
	onSelectTeam,
}: Props) {
	return (
		<aside className={styles.treePane} aria-label="Zespoły i sekcje">
			{canPickTeam && sidebarTeamsCount > 1 && (
				<label className={styles.sideSearch}>
					<Search size={16} aria-hidden="true" />
					<input
						type="search"
						value={teamFilter}
						onChange={(e) => onTeamFilterChange(e.target.value)}
						placeholder="Filtruj zespoły…"
					/>
					{teamFilter && (
						<button
							type="button"
							className={styles.iconClear}
							onClick={() => onTeamFilterChange("")}
							aria-label="Wyczyść filtr"
						>
							<X size={14} aria-hidden="true" />
						</button>
					)}
				</label>
			)}

			<div
				className={styles.segmented}
				role="group"
				aria-label="Zakres zespołów"
			>
				{(
					[
						["all", "Wszystkie"],
						["pillars", "Filary"],
						["teams", "Zespoły"],
					] as const
				).map(([scope, label]) => (
					<button
						key={scope}
						type="button"
						className={`${styles.segmentedBtn} ${
							teamScope === scope ? styles.segmentedBtnActive : ""
						}`}
						onClick={() => onTeamScopeChange(scope)}
					>
						{label}
					</button>
				))}
			</div>

			<div className={styles.treeList}>
				{visibleSidebarTeams.map((team) => {
					const isSelectedTeam = team.id === selectedTeamId;
					const isExpanded = expandedTeamIds.includes(team.id);

					return (
						<div key={team.id} className={styles.treeBranch}>
							<div
								className={`${styles.treeItem} ${
									isSelectedTeam && !isExpanded
										? styles["treeItem--active"]
										: isSelectedTeam
											? styles["treeItem--parentActive"]
											: ""
								}`}
							>
								<button
									type="button"
									className={styles.caret}
									onClick={() => onToggleExpandTeam(team.id)}
									aria-expanded={isExpanded}
									aria-label={
										isExpanded ? `Zwiń ${team.name}` : `Rozwiń ${team.name}`
									}
								>
									{isExpanded ? (
										<ChevronDown size={17} aria-hidden="true" />
									) : (
										<ChevronRight size={17} aria-hidden="true" />
									)}
								</button>

								<button
									type="button"
									className={styles.treeItem__select}
									aria-current={isSelectedTeam ? "true" : undefined}
									onClick={() => {
										if (isSelectedTeam) onToggleExpandTeam(team.id);
										else onSelectTeam(team.id, "overview");
									}}
								>
									<span className={styles.treeItem__icon}>
										<Layers size={17} aria-hidden="true" />
									</span>
									<span className={styles.treeItem__name}>{team.name}</span>
								</button>
							</div>

							{isExpanded && (
								<div className={styles.subTabsTree}>
									{SECTION_TAB_META.map((tab) => {
										const isTabActive = isSelectedTeam && activeTab === tab.id;
										return (
											<button
												key={tab.id}
												type="button"
												aria-current={isTabActive ? "page" : undefined}
												className={`${styles.subTabItem} ${
													isTabActive ? styles["subTabItem--active"] : ""
												}`}
												onClick={() => onSelectTeam(team.id, tab.id)}
											>
												{TAB_ICONS[tab.id]}
												<span>{tab.label}</span>
											</button>
										);
									})}
								</div>
							)}
						</div>
					);
				})}
			</div>
		</aside>
	);
}
