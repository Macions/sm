import { X } from "lucide-react";
import styles from "./MyTeam.module.css";
import {
	fmtDate,
	fmtLeaveStatus,
	fmtLeaveType,
	fmtNumber,
	fmtTaskPeriod,
	fmtTaskStatus,
	fullName,
	PRIORITY_LABEL,
	type Member,
	type MemberLeavesResponse,
	type MemberTasksResponse,
} from "./myTeam.types";

interface Props {
	isOpen: boolean;
	member: Member | null;
	loading: boolean;
	error: string | null;
	tasksData: MemberTasksResponse | null;
	leavesData: MemberLeavesResponse | null;
	onClose: () => void;
}

export function MemberHistoryModal({
	isOpen,
	member,
	loading,
	error,
	tasksData,
	leavesData,
	onClose,
}: Props) {
	if (!isOpen) return null;

	return (
		<div
			className={styles.modalOverlay}
			role="dialog"
			aria-modal="true"
			aria-labelledby="member-history-title"
			onClick={onClose}
		>
			<div className={styles.modal} onClick={(e) => e.stopPropagation()}>
				<div className={styles.modalHeader}>
					<div>
						<h2 id="member-history-title" className={styles.modalTitle}>
							Historia zadań i urlopów
						</h2>
						<div className={styles.modalSubtitle}>
							{member ? fullName(member) : ""}
						</div>
					</div>
					<button
						type="button"
						className={styles.modalClose}
						onClick={onClose}
						aria-label="Zamknij okno historii"
					>
						<X size={18} aria-hidden="true" />
					</button>
				</div>

				<div className={styles.modalBody}>
					{loading && (
						<div className={styles.stateBox}>Ładowanie historii…</div>
					)}

					{error && !loading && (
						<div className={`${styles.stateBox} ${styles.stateError}`}>
							{error}
						</div>
					)}

					{tasksData && !loading && (
						<>
							<div className={styles.modalStats}>
								<div className={styles.modalStat}>
									<span className={styles.modalStatLabel}>Ukończone</span>
									<span className={styles.modalStatValue}>
										{tasksData.stats.completed}/{tasksData.stats.total}
									</span>
								</div>
								<div className={styles.modalStat}>
									<span className={styles.modalStatLabel}>Śr. ocena</span>
									<span className={styles.modalStatValue}>
										{tasksData.stats.average_rating !== null
											? fmtNumber(tasksData.stats.average_rating)
											: "-"}
									</span>
								</div>
								<div className={styles.modalStat}>
									<span className={styles.modalStatLabel}>Śr. trudność</span>
									<span className={styles.modalStatValue}>
										{tasksData.stats.average_difficulty !== null
											? `${fmtNumber(tasksData.stats.average_difficulty)} / 5`
											: "-"}
									</span>
								</div>
							</div>

							{leavesData &&
								(leavesData.active.length > 0 ||
									leavesData.history.length > 0) && (
									<div className={styles.modalBlock}>
										<h3 className={styles.modalSectionTitle}>Urlopy</h3>
										{[...leavesData.active, ...leavesData.history].map((lv) => (
											<div key={lv.id} className={styles.taskCard}>
												<div className={styles.taskTop}>
													<strong>{fmtLeaveType(lv.type)}</strong>
													<span className={styles.tagNeutral}>
														{fmtLeaveStatus(lv.status)}
													</span>
												</div>
												<div className={styles.taskMeta}>
													{fmtDate(lv.startDate)} - {fmtDate(lv.endDate)}
													{lv.approvedBy ? ` · zatw.: ${lv.approvedBy}` : ""}
												</div>
												{lv.reason && (
													<p className={styles.taskDesc}>{lv.reason}</p>
												)}
											</div>
										))}
									</div>
								)}

							<div className={styles.modalBlock}>
								<h3 className={styles.modalSectionTitle}>
									Zadania ({tasksData.tasks.length})
								</h3>
								{tasksData.tasks.length === 0 ? (
									<div className={styles.stateBox}>Brak zadań.</div>
								) : (
									tasksData.tasks.map((t) => (
										<div key={t.id} className={styles.taskCard}>
											<div className={styles.taskTop}>
												<strong>{t.title}</strong>
												<span className={styles.tagNeutral}>
													{fmtTaskStatus(t.status)}
												</span>
											</div>
											<div className={styles.taskMeta}>
												{PRIORITY_LABEL[t.priority] || t.priority} ·{" "}
												{fmtTaskPeriod(t)}
												{t.project_name ? ` · ${t.project_name}` : ""}
											</div>
											{t.description && (
												<p className={styles.taskDesc}>{t.description}</p>
											)}
											{t.rating !== null && (
												<div className={styles.taskRating}>
													Ocena: {t.rating}/5
													{t.rated_by_name ? ` (${t.rated_by_name})` : ""}
													{t.rating_comment ? ` — ${t.rating_comment}` : ""}
												</div>
											)}
										</div>
									))
								)}
							</div>
						</>
					)}
				</div>
			</div>
		</div>
	);
}
