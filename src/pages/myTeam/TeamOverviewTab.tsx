import { Check, Copy, Mail } from "lucide-react";
import styles from "./MyTeam.module.css";
import {
	fullName,
	initials,
	type Coordinator,
	type Member,
} from "./myTeam.types";

interface Props {
	coordinators: Coordinator[];
	top3LeastLoaded: Member[];
	workloadMode: "active" | "total";
	onWorkloadModeChange: (mode: "active" | "total") => void;
	pickedIds: number[];
	onTogglePicked: (id: number) => void;
	suggestionText: string;
	copiedSuggestion: boolean;
	onCopySuggestion: () => void;
	activeLeaveUserIds: Set<string>;
}

export function TeamOverviewTab({
	coordinators,
	top3LeastLoaded,
	workloadMode,
	onWorkloadModeChange,
	pickedIds,
	onTogglePicked,
	suggestionText,
	copiedSuggestion,
	onCopySuggestion,
	activeLeaveUserIds,
}: Props) {
	return (
		<div className={styles.overviewStack}>
			<section className={styles.recommendPanel}>
				<div className={styles.recommendTop}>
					<div>
						<span className={styles.kicker}>
							Najmniejsze obciążenie w zespole
						</span>
						<p className={styles.recommendPrompt}>
							<strong>Przydziel zadania do:</strong>{" "}
							<span>{suggestionText}</span>
						</p>
					</div>

					<div className={styles.recommendActions}>
						<div
							className={styles.segmented}
							role="group"
							aria-label="Tryb obciążenia"
						>
							<button
								type="button"
								className={`${styles.segmentedBtn} ${
									workloadMode === "active" ? styles.segmentedBtnActive : ""
								}`}
								onClick={() => onWorkloadModeChange("active")}
							>
								Aktywne
							</button>
							<button
								type="button"
								className={`${styles.segmentedBtn} ${
									workloadMode === "total" ? styles.segmentedBtnActive : ""
								}`}
								onClick={() => onWorkloadModeChange("total")}
							>
								Wszystkie
							</button>
						</div>

						<button
							type="button"
							className={styles.primaryBtn}
							onClick={onCopySuggestion}
							disabled={pickedIds.length === 0}
						>
							{copiedSuggestion ? (
								<Check size={15} aria-hidden="true" />
							) : (
								<Copy size={15} aria-hidden="true" />
							)}
							{copiedSuggestion ? "Skopiowano" : "Kopiuj"}
						</button>
					</div>
				</div>

				{top3LeastLoaded.length === 0 ? (
					<div className={styles.stateBox}>Brak członków do rekomendacji.</div>
				) : (
					<div className={styles.recommendList}>
						{top3LeastLoaded.map((m, idx) => {
							const activeCount = m.tasks.in_progress + m.tasks.todo;
							const displayCount =
								workloadMode === "active" ? activeCount : m.tasks.total;
							const isPicked = pickedIds.includes(m.id);
							const onLeave = activeLeaveUserIds.has(String(m.id));

							return (
								<div
									key={m.id}
									className={`${styles.recommendItem} ${
										isPicked ? styles.recommendItemPicked : ""
									}`}
								>
									<div className={styles.recommendItemHead}>
										<span className={styles.rankTag}>#{idx + 1}</span>
										<div className={styles.avatarSmall} aria-hidden="true">
											{initials(m.first_name, m.last_name)}
										</div>
										<div className={styles.personMeta}>
											<div className={styles.memberName}>{fullName(m)}</div>
											<div className={styles.memberEmail}>
												{m.role_in_team || m.functional_role || m.email || "-"}
											</div>
										</div>
										<input
											type="checkbox"
											className={styles.checkbox}
											checked={isPicked}
											aria-label={`Uwzględnij ${fullName(m)} w rekomendacji`}
											onChange={() => onTogglePicked(m.id)}
										/>
									</div>

									<div className={styles.recommendMeta}>
										<span className={styles.loadCount}>
											{displayCount}{" "}
											{workloadMode === "active" ? "aktywnych" : "zadań"}
										</span>
										<span className={styles.loadBreakdown}>
											W toku: {m.tasks.in_progress} · Do zrobienia:{" "}
											{m.tasks.todo} · Ukończone: {m.tasks.completed}
										</span>
									</div>

									{onLeave && (
										<div className={styles.leaveNote}>
											Aktualnie na urlopie — sprawdź dostępność
										</div>
									)}
								</div>
							);
						})}
					</div>
				)}
			</section>

			{coordinators.length > 0 && (
				<section className={styles.panel}>
					<h2 className={styles.sectionTitle}>Koordynatorzy</h2>
					<div className={styles.cardsGrid}>
						{coordinators.map((c) => (
							<div key={c.id} className={styles.coordinatorCard}>
								<div className={styles.avatar} aria-hidden="true">
									{initials(c.first_name, c.last_name)}
								</div>
								<div className={styles.personMeta}>
									<div className={styles.infoCardTitle}>{fullName(c)}</div>
									<div className={styles.memberEmail}>{c.email || "-"}</div>
								</div>
								{c.email && (
									<a
										href={`mailto:${c.email}`}
										className={styles.iconLink}
										aria-label={`Wyślij e-mail do ${fullName(c)}`}
									>
										<Mail size={16} aria-hidden="true" />
									</a>
								)}
							</div>
						))}
					</div>
				</section>
			)}
		</div>
	);
}
