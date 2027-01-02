import { Edit, Eye, Plus, Power, RefreshCw, Trash2 } from "lucide-react";
import styles from "./MyTeam.module.css";
import {
	fullName,
	type FollowupQuestionItem,
	type Member,
} from "./myTeam.types";

interface Props {
	teamName?: string | null;
	selectedTeamId: number | null;
	members: Member[];
	questions: FollowupQuestionItem[];
	loading: boolean;
	canManage: boolean;
	onRefresh: () => void;
	onCreate: () => void;
	onEdit: (q: FollowupQuestionItem) => void;
	onToggleActive: (q: FollowupQuestionItem) => void;
	onDelete: (q: FollowupQuestionItem) => void;
	onOpenResponses: (q: FollowupQuestionItem) => void;
}

export function TeamFollowupsTab({
	teamName,
	selectedTeamId,
	members,
	questions,
	loading,
	canManage,
	onRefresh,
	onCreate,
	onEdit,
	onToggleActive,
	onDelete,
	onOpenResponses,
}: Props) {
	const activeCount = questions.filter((q) => q.is_active).length;
	const answeredSum = questions.reduce(
		(acc, q) => acc + (q.stats?.answeredCount || 0),
		0,
	);
	const snoozedSum = questions.reduce(
		(acc, q) => acc + (q.stats?.snoozedCount || 0),
		0,
	);

	const audienceLabel = (q: FollowupQuestionItem) => {
		if (q.audience_type === "ALL") {
			return `Wszyscy w zespole (${teamName || `#${selectedTeamId}`})`;
		}
		if (q.audience_type === "USER") {
			const member = members.find(
				(item) => String(item.id) === String(q.audience_value),
			);
			return member
				? `Osoba: ${fullName(member)}`
				: `Osoba #${q.audience_value}`;
		}
		return `Zespół #${q.audience_value || selectedTeamId}`;
	};

	return (
		<section className={styles.panel}>
			<div className={styles.sectionHeaderRow}>
				<div>
					<h2 className={styles.sectionTitle}>
						Pytania dodatkowe
						<span className={styles.sectionCount}>{questions.length}</span>
					</h2>
					<p className={styles.meta}>
						Aktywnych: <strong>{activeCount}</strong> · Odpowiedzi:{" "}
						<strong>{answeredSum}</strong> · Odłożonych:{" "}
						<strong>{snoozedSum}</strong>
					</p>
				</div>

				<div className={styles.rowActions}>
					<button
						type="button"
						className={styles.secondaryBtn}
						onClick={onRefresh}
						disabled={loading || !selectedTeamId}
					>
						<RefreshCw size={15} aria-hidden="true" />
						Odśwież
					</button>
					{canManage && (
						<button
							type="button"
							className={styles.primaryBtn}
							onClick={onCreate}
							disabled={!selectedTeamId}
						>
							<Plus size={15} aria-hidden="true" />
							Nowe pytanie
						</button>
					)}
				</div>
			</div>

			{loading ? (
				<div className={styles.stateBox}>Ładowanie pytań dodatkowych…</div>
			) : questions.length === 0 ? (
				<div className={styles.stateBox}>
					Brak pytań dodatkowych dla tego zespołu.
				</div>
			) : (
				<div className={styles.cardsGrid}>
					{questions.map((q) => {
						const answered = q.stats?.answeredCount ?? 0;
						const total = q.stats?.audienceTotal ?? 0;
						return (
							<article key={q.id} className={styles.infoCard}>
								<div className={styles.infoCardTop}>
									<div>
										<div className={styles.memberName}>
											<span className={styles.infoCardTitle}>{q.title}</span>
											<span
												className={
													q.is_active ? styles.leaderBadge : styles.tagDanger
												}
											>
												{q.is_active ? "Aktywne" : "Wyłączone"}
											</span>
											<span className={styles.tagNeutral}>{q.answer_type}</span>
											{q.batch_key && (
												<span className={styles.tagNeutral}>
													Seria: {q.batch_key} #{q.batch_order ?? 0}
												</span>
											)}
										</div>
										<div className={styles.infoCardMeta}>
											{audienceLabel(q)}
										</div>
									</div>

									{canManage && (
										<div className={styles.rowActions}>
											<button
												type="button"
												className={styles.secondaryBtn}
												onClick={() => onEdit(q)}
												aria-label={`Edytuj ${q.title}`}
											>
												<Edit size={14} aria-hidden="true" />
											</button>
											<button
												type="button"
												className={styles.secondaryBtn}
												onClick={() => onToggleActive(q)}
												aria-label={
													q.is_active ? `Wyłącz ${q.title}` : `Włącz ${q.title}`
												}
											>
												<Power size={14} aria-hidden="true" />
											</button>
											<button
												type="button"
												className={styles.secondaryBtn}
												onClick={() => onDelete(q)}
												aria-label={`Usuń ${q.title}`}
											>
												<Trash2 size={14} aria-hidden="true" />
											</button>
										</div>
									)}
								</div>

								<p className={styles.infoCardNote}>{q.body}</p>

								<div className={styles.sectionHeaderRow}>
									<span className={styles.mutedCell}>
										Odpowiedzi:{" "}
										<strong>
											{total > 0 ? `${answered} / ${total}` : answered}
										</strong>
										{q.stats ? ` · Odłożone: ${q.stats.snoozedCount}` : ""}
									</span>
									{canManage && (
										<button
											type="button"
											className={styles.secondaryBtn}
											onClick={() => onOpenResponses(q)}
										>
											<Eye size={14} aria-hidden="true" />
											Odpowiedzi i statusy
										</button>
									)}
								</div>
							</article>
						);
					})}
				</div>
			)}
		</section>
	);
}
