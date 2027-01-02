import { Mail, Search, Star, X } from "lucide-react";
import styles from "./MyTeam.module.css";
import { fmtNumber, fullName, initials, type Member } from "./myTeam.types";

interface Props {
	totalMembersCount: number;
	filteredMembers: Member[];
	memberSearch: string;
	onMemberSearchChange: (value: string) => void;
	top3LeastLoaded: Member[];
	activeLeaveUserIds: Set<string>;
	onOpenHistory: (member: Member) => void;
}

export function TeamMembersTab({
	totalMembersCount,
	filteredMembers,
	memberSearch,
	onMemberSearchChange,
	top3LeastLoaded,
	activeLeaveUserIds,
	onOpenHistory,
}: Props) {
	return (
		<section className={styles.panel}>
			<div className={styles.sectionHeaderRow}>
				<h2 className={styles.sectionTitle}>
					Członkowie
					<span className={styles.sectionCount}>
						{filteredMembers.length}/{totalMembersCount}
					</span>
				</h2>

				<label className={styles.searchBox}>
					<Search size={16} aria-hidden="true" />
					<input
						type="search"
						className={styles.searchInput}
						placeholder="Szukaj po imieniu, roli lub e-mailu…"
						value={memberSearch}
						onChange={(e) => onMemberSearchChange(e.target.value)}
					/>
					{memberSearch && (
						<button
							type="button"
							className={styles.iconClear}
							onClick={() => onMemberSearchChange("")}
							aria-label="Wyczyść wyszukiwanie"
						>
							<X size={14} aria-hidden="true" />
						</button>
					)}
				</label>
			</div>

			{filteredMembers.length === 0 ? (
				<div className={styles.stateBox}>
					Brak członków spełniających kryteria wyszukiwania.
				</div>
			) : (
				<div className={styles.tableWrapper}>
					<div className={styles.tableHeader}>
						<div />
						<div>Imię i nazwisko</div>
						<div>Rola</div>
						<div>Zadania (akt. / all)</div>
						<div>%</div>
						<div>Ocena</div>
						<div>Trudność</div>
						<div>Akcje</div>
					</div>

					{filteredMembers.map((m) => {
						const isLeastLoaded = top3LeastLoaded.some((t) => t.id === m.id);
						const activeLoad = m.tasks.in_progress + m.tasks.todo;
						const onLeave = activeLeaveUserIds.has(String(m.id));

						return (
							<div key={m.id} className={styles.tableRow}>
								<div>
									<div className={styles.avatarSmall} aria-hidden="true">
										{initials(m.first_name, m.last_name)}
									</div>
								</div>
								<div>
									<div className={styles.memberName}>
										{fullName(m)}
										{m.is_leader && (
											<span className={styles.leaderBadge}>Lider</span>
										)}
										{onLeave && <span className={styles.tagDanger}>Urlop</span>}
										{isLeastLoaded && (
											<span className={styles.leastLoadedTag}>
												Najmniejsze obciążenie
											</span>
										)}
									</div>
									<div className={styles.memberEmail}>{m.email || "-"}</div>
								</div>
								<div className={styles.mutedCell}>
									{m.role_in_team || m.functional_role || "-"}
								</div>
								<div>
									<strong>{activeLoad} akt.</strong> ({m.tasks.completed}/
									{m.tasks.total})
								</div>
								<div className={styles.pctCell}>
									{m.tasks.total > 0 ? `${m.tasks.completion_rate}%` : "-"}
								</div>
								<div className={styles.ratingCell}>
									{m.tasks.average_rating !== null ? (
										<>
											<Star size={14} aria-hidden="true" />
											{fmtNumber(m.tasks.average_rating)}
										</>
									) : (
										"-"
									)}
								</div>
								<div className={styles.mutedCell}>
									{m.tasks.average_difficulty !== null
										? `${fmtNumber(m.tasks.average_difficulty)} / 5`
										: "-"}
								</div>
								<div className={styles.rowActions}>
									{m.email && (
										<a
											href={`mailto:${m.email}`}
											className={styles.iconLink}
											aria-label={`E-mail do ${fullName(m)}`}
										>
											<Mail size={15} aria-hidden="true" />
										</a>
									)}
									<button
										type="button"
										className={styles.secondaryBtn}
										onClick={() => onOpenHistory(m)}
									>
										Historia
									</button>
								</div>
							</div>
						);
					})}
				</div>
			)}
		</section>
	);
}
