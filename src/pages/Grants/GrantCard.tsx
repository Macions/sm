import { Calendar, Edit2, ExternalLink, Eye, Plus, Trash2 } from "lucide-react";
import styles from "./Grants.module.css";

export interface Grant {
	id: string;
	name: string;
	description: string | null;
	category: "upcoming" | "current" | "archived";
	workStatus: string;
	amountMin: number | null;
	amountMax: number | null;
	submissionDeadline: string | null;
	projectStartDate: string | null;
	projectEndDate: string | null;
	websiteUrl: string | null;
	regulationsUrl: string | null;
	applicationFormUrl: string | null;
	thematicArea: string | null;
	requirements: string | null;
	ownContribution: string | null;
	eligibleCosts: string | null;
	targetGroup: string | null;
	eligibleApplicants: string | null;
	requiredPartners: string | null;
	requiredDocuments: string | null;
	projectResults: string | null;
	responsibleUser: {
		id: string;
		firstName: string;
		lastName: string;
		email: string | null;
	} | null;
	lastVerifiedAt: string | null;
	lastVerifiedBy: {
		id: string;
		firstName: string;
		lastName: string;
	} | null;
	createdBy: {
		id: string;
		firstName: string;
		lastName: string;
	};
	createdAt: string;
	updatedAt: string;
	recruitments?: Array<{
		id: string;
		projectTitle: string;
		status: "preparing" | "open" | "closed";
		deadline: string | null;
		formUrl: string | null;
	}>;
}

interface Props {
	grant: Grant;
	canManage: boolean;
	viewMode?: "grid" | "list";
	onView: (grant: Grant) => void;
	onEdit: (grant: Grant) => void;
	onDelete: (grant: Grant) => void;
	onAddRecruitment?: (grant: Grant) => void;
}

const WORK_STATUS_LABELS: Record<string, string> = {
	analyzed: "Analizowany",
	in_preparation: "W przygotowaniu",
	submitted: "Złożony",
	accepted: "Zaakceptowany",
	rejected: "Odrzucony",
	no_application: "Bez aplikacji",
};

const RECRUITMENT_STATUS_CLASS: Record<
	"preparing" | "open" | "closed",
	string
> = {
	open: styles.recOpen,
	preparing: styles.recPreparing,
	closed: styles.recClosed,
};

const RECRUITMENT_STATUS_LABEL: Record<
	"preparing" | "open" | "closed",
	string
> = {
	open: "Otwarta",
	preparing: "W przygotowaniu",
	closed: "Zamknięta",
};

function safeUrl(url: string | null | undefined): string | null {
	if (!url) return null;
	try {
		const parsed = new URL(url.trim());
		return parsed.protocol === "https:" || parsed.protocol === "http:"
			? parsed.toString()
			: null;
	} catch {
		return null;
	}
}

export function GrantCard({
	grant,
	canManage,
	viewMode = "grid",
	onView,
	onEdit,
	onDelete,
	onAddRecruitment,
}: Props) {
	const recruitments = grant.recruitments || [];
	const openCount = recruitments.filter((r) => r.status === "open").length;
	const websiteUrl = safeUrl(grant.websiteUrl);

	return (
		<article
			className={`${styles.card} ${viewMode === "list" ? styles.cardList : ""}`}
		>
			<div className={styles.cardMain}>
				<div className={styles.cardHeader}>
					<button
						type="button"
						className={styles.cardTitleBtn}
						onClick={() => onView(grant)}
					>
						{grant.name}
					</button>
					<div className={styles.cardBadges}>
						<span className={styles.badge}>
							{WORK_STATUS_LABELS[grant.workStatus] || grant.workStatus}
						</span>
						{openCount > 0 && (
							<span className={styles.badgeOpen}>Rekrutacja ({openCount})</span>
						)}
					</div>
				</div>

				{grant.description && (
					<p className={styles.cardDescription}>{grant.description}</p>
				)}

				<div className={styles.cardMeta}>
					{(grant.amountMin != null || grant.amountMax != null) && (
						<span className={styles.metaItem}>
							{grant.amountMin?.toLocaleString("pl-PL") || "0"} –{" "}
							{grant.amountMax?.toLocaleString("pl-PL") || "?"} zł
						</span>
					)}

					{grant.submissionDeadline && (
						<span className={styles.metaItem}>
							<Calendar size={12} aria-hidden="true" />
							{new Date(grant.submissionDeadline).toLocaleDateString("pl-PL")}
						</span>
					)}
				</div>

				{recruitments.length > 0 && (
					<div className={styles.recruitmentsBox}>
						<div className={styles.recruitmentsBox__header}>
							<span>Rekrutacje na Project Leadera</span>
							<span className={styles.recruitmentsBox__count}>
								{recruitments.length}
							</span>
						</div>
						<div className={styles.recruitmentsBox__list}>
							{recruitments.map((r) => {
								const formUrl = safeUrl(r.formUrl);
								return (
									<div key={r.id} className={styles.recruitmentItem}>
										<div className={styles.recruitmentItem__row}>
											<strong className={styles.recruitmentItem__title}>
												{r.projectTitle}
											</strong>
											<span
												className={`${styles.recStatusBadge} ${RECRUITMENT_STATUS_CLASS[r.status]}`}
											>
												{RECRUITMENT_STATUS_LABEL[r.status]}
											</span>
										</div>
										{r.deadline && (
											<div className={styles.recruitmentItem__meta}>
												<Calendar size={11} aria-hidden="true" />
												Termin:{" "}
												{new Date(r.deadline).toLocaleDateString("pl-PL")}
											</div>
										)}
										{formUrl && (
											<a
												href={formUrl}
												target="_blank"
												rel="noreferrer"
												className={styles.recruitmentItem__link}
											>
												<ExternalLink size={11} aria-hidden="true" />
												Formularz zgłoszeniowy
											</a>
										)}
									</div>
								);
							})}
						</div>
					</div>
				)}

				{canManage && onAddRecruitment && (
					<button
						type="button"
						className={styles.addRecruitmentBtn}
						onClick={() => onAddRecruitment(grant)}
					>
						<Plus size={12} aria-hidden="true" />
						Dodaj rekrutację
					</button>
				)}
			</div>

			<div className={styles.cardActions}>
				<button
					type="button"
					className={styles.iconBtn}
					onClick={() => onView(grant)}
					title="Szczegóły"
					aria-label={`Szczegóły grantu ${grant.name}`}
				>
					<Eye size={14} aria-hidden="true" />
				</button>
				{websiteUrl && (
					<a
						href={websiteUrl}
						target="_blank"
						rel="noreferrer"
						className={styles.iconBtn}
						title="Oficjalna strona"
						aria-label={`Oficjalna strona grantu ${grant.name}`}
					>
						<ExternalLink size={14} aria-hidden="true" />
					</a>
				)}
				{canManage && (
					<>
						<button
							type="button"
							className={styles.iconBtn}
							onClick={() => onEdit(grant)}
							title="Edytuj"
							aria-label={`Edytuj grant ${grant.name}`}
						>
							<Edit2 size={14} aria-hidden="true" />
						</button>
						<button
							type="button"
							className={`${styles.iconBtn} ${styles.danger}`}
							onClick={() => onDelete(grant)}
							title="Usuń"
							aria-label={`Usuń grant ${grant.name}`}
						>
							<Trash2 size={14} aria-hidden="true" />
						</button>
					</>
				)}
			</div>
		</article>
	);
}
