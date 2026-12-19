import { useCallback, useEffect, useMemo, useState } from "react";
import {
	Award,
	Calendar,
	Crown,
	Edit2,
	Euro,
	ExternalLink,
	Eye,
	FolderKanban,
	LayoutGrid,
	List,
	Mail,
	Plus,
	RefreshCw,
	Save,
	Search,
	Trash2,
	User,
	Users,
	X,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import styles from "./Grants.module.css";
import { logger } from "@/utils/logger";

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

interface TeamMember {
	id: string;
	firstName: string;
	lastName: string;
	email: string | null;
	functionalRole?: string | null;
	roleInTeam: string | null;
	isLeader: boolean;
}

interface Recruitment {
	id: string;
	projectTitle: string;
	projectDescription: string | null;
	responsibilities: string | null;
	requiredSkills: string | null;
	deadline: string | null;
	formUrl: string | null;
	status: "preparing" | "open" | "closed";
}

type CategoryTab = "all" | "current" | "upcoming" | "archived";
type ViewMode = "grid" | "list";

const CATEGORY_LABELS: Record<Exclude<CategoryTab, "all">, string> = {
	current: "Aktualne",
	upcoming: "Przyszłe",
	archived: "Archiwalne",
};

const WORK_STATUS_LABELS: Record<string, string> = {
	analyzed: "Analizowany",
	in_preparation: "W przygotowaniu",
	submitted: "Złożony",
	accepted: "Zaakceptowany",
	rejected: "Odrzucony",
	no_application: "Bez aplikacji",
};

const EMPTY_GRANT_FORM = {
	name: "",
	description: "",
	category: "current",
	workStatus: "analyzed",
	amountMin: "",
	amountMax: "",
	submissionDeadline: "",
	projectStartDate: "",
	projectEndDate: "",
	websiteUrl: "",
	regulationsUrl: "",
	applicationFormUrl: "",
	thematicArea: "",
	requirements: "",
	ownContribution: "",
	eligibleCosts: "",
	targetGroup: "",
	eligibleApplicants: "",
	requiredPartners: "",
	requiredDocuments: "",
	projectResults: "",
	responsibleUserId: "",
};

const EMPTY_RECRUITMENT_FORM = {
	projectTitle: "",
	projectDescription: "",
	responsibilities: "",
	requiredSkills: "",
	deadline: "",
	formUrl: "",
	status: "preparing",
};

function dateForInput(iso: string | null | undefined): string {
	if (!iso) return "";
	return iso.slice(0, 10);
}

function fmtDate(iso: string | null | undefined): string {
	if (!iso) return "—";
	return new Date(iso).toLocaleDateString("pl-PL");
}

function fmtAmount(min: number | null, max: number | null): string {
	if (min == null && max == null) return "—";
	if (min != null && max != null)
		return `${min.toLocaleString("pl-PL")} – ${max.toLocaleString("pl-PL")} zł`;
	if (min != null) return `od ${min.toLocaleString("pl-PL")} zł`;
	return `do ${max!.toLocaleString("pl-PL")} zł`;
}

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
function truncateText(text: string | null | undefined, max = 140): string {
	if (!text) return "";
	const clean = text.trim().replace(/\s+/g, " ");
	return clean.length > max ? `${clean.slice(0, max).trimEnd()}…` : clean;
}

function GrantTeamPanel({
	members,
	teamName,
}: {
	members: TeamMember[];
	teamName: string;
}) {
	const navigate = useNavigate();
	if (members.length === 0) return null;

	const sorted = [...members].sort((a, b) => {
		if (a.isLeader && !b.isLeader) return -1;
		if (!a.isLeader && b.isLeader) return 1;
		return (a.lastName || "").localeCompare(b.lastName || "");
	});

	const initials = (m: TeamMember) =>
		((m.firstName?.[0] || "") + (m.lastName?.[0] || "")).toUpperCase() || "?";

	return (
		<section className={styles.teamPanel}>
			<header className={styles.teamSection__header}>
				<div className={styles.teamSection__titleWrap}>
					<div className={styles.teamSection__icon}>
						<Users size={18} />
					</div>
					<div>
						<h2 className={styles.teamSection__title}>{teamName}</h2>
						<p className={styles.teamSection__subtitle}>
							{members.length}{" "}
							{members.length === 1
								? "osoba pracuje"
								: members.length < 5
									? "osoby pracują"
									: "osób pracuje"}{" "}
							nad grantami
						</p>
					</div>
				</div>
				<span className={styles.teamSection__count}>{members.length}</span>
			</header>

			<div className={styles.teamSection__grid}>
				{sorted.map((m) => (
					<button
						key={m.id}
						type="button"
						className={styles.teamMember}
						onClick={() => navigate(`/members/${m.id}`)}
						title={`Zobacz profil: ${m.firstName} ${m.lastName}`}
					>
						<span className={styles.teamMember__avatar}>
							{initials(m)}
							{m.isLeader && (
								<span
									className={styles.teamMember__crown}
									title="Lider zespołu"
								>
									<Crown size={11} />
								</span>
							)}
						</span>
						<span className={styles.teamMember__body}>
							<span className={styles.teamMember__name}>
								{m.firstName} {m.lastName}
							</span>
							{m.functionalRole && (
								<span className={styles.teamMember__role}>
									{m.functionalRole}
								</span>
							)}
							{m.email && (
								<span className={styles.teamMember__email}>
									<Mail size={11} />
									{m.email}
								</span>
							)}
						</span>
					</button>
				))}
			</div>
		</section>
	);
}

function GrantCardItem({
	grant,
	canManage,
	viewMode,
	onView,
	onEdit,
	onDelete,
	onAddRecruitment,
}: {
	grant: Grant;
	canManage: boolean;
	viewMode: ViewMode;
	onView: (g: Grant) => void;
	onEdit: (g: Grant) => void;
	onDelete: (g: Grant) => void;
	onAddRecruitment: (g: Grant) => void;
}) {
	const openRecruitments =
		grant.recruitments?.filter((r) => r.status === "open").length || 0;

	return (
		<article className={styles.card}>
			<div className={styles.cardTop}>
				<span className={styles.badge}>
					{WORK_STATUS_LABELS[grant.workStatus] || grant.workStatus}
				</span>
				{openRecruitments > 0 && (
					<span className={styles.badgeOpen}>
						Rekrutacja ({openRecruitments})
					</span>
				)}
			</div>

			<h3 className={styles.cardTitle} onClick={() => onView(grant)}>
				{grant.name}
			</h3>

			{grant.description && (
				<p className={styles.cardDesc} title={grant.description}>
					{truncateText(grant.description, viewMode === "list" ? 260 : 140)}
				</p>
			)}

			<div className={styles.cardMeta}>
				<span>
					<Euro size={14} />
					{fmtAmount(grant.amountMin, grant.amountMax)}
				</span>
				<span>
					<Calendar size={14} />
					{fmtDate(grant.submissionDeadline)}
				</span>
			</div>

			<div className={styles.cardActions}>
				<button
					type="button"
					className={styles.cardBtn}
					onClick={() => onView(grant)}
				>
					<Eye size={14} />
					Szczegóły
				</button>
				{grant.websiteUrl && (
					<a
						href={grant.websiteUrl}
						target="_blank"
						rel="noreferrer"
						className={styles.cardLink}
					>
						<ExternalLink size={14} />
						Strona
					</a>
				)}
				{canManage && (
					<>
						<button
							type="button"
							className={styles.cardBtn}
							onClick={() => onAddRecruitment(grant)}
							title="Dodaj rekrutację"
						>
							<Plus size={14} />
						</button>
						<button
							type="button"
							className={styles.cardBtn}
							onClick={() => onEdit(grant)}
							title="Edytuj"
						>
							<Edit2 size={14} />
						</button>
						<button
							type="button"
							className={styles.cardBtnDanger}
							onClick={() => onDelete(grant)}
							title="Usuń"
						>
							<Trash2 size={14} />
						</button>
					</>
				)}
			</div>
		</article>
	);
}

function GrantFormModal({
	grant,
	members,
	onClose,
	onSaved,
}: {
	grant: Grant | null;
	members: TeamMember[];
	onClose: () => void;
	onSaved: () => Promise<void>;
}) {
	const isEdit = Boolean(grant);
	const [form, setForm] = useState({ ...EMPTY_GRANT_FORM });
	const [saving, setSaving] = useState(false);

	useEffect(() => {
		setForm({
			name: grant?.name ?? "",
			description: grant?.description ?? "",
			category: grant?.category ?? "current",
			workStatus: grant?.workStatus ?? "analyzed",
			amountMin: grant?.amountMin != null ? String(grant.amountMin) : "",
			amountMax: grant?.amountMax != null ? String(grant.amountMax) : "",
			submissionDeadline: dateForInput(grant?.submissionDeadline),
			projectStartDate: dateForInput(grant?.projectStartDate),
			projectEndDate: dateForInput(grant?.projectEndDate),
			websiteUrl: grant?.websiteUrl ?? "",
			regulationsUrl: grant?.regulationsUrl ?? "",
			applicationFormUrl: grant?.applicationFormUrl ?? "",
			thematicArea: grant?.thematicArea ?? "",
			requirements: grant?.requirements ?? "",
			ownContribution: grant?.ownContribution ?? "",
			eligibleCosts: grant?.eligibleCosts ?? "",
			targetGroup: grant?.targetGroup ?? "",
			eligibleApplicants: grant?.eligibleApplicants ?? "",
			requiredPartners: grant?.requiredPartners ?? "",
			requiredDocuments: grant?.requiredDocuments ?? "",
			projectResults: grant?.projectResults ?? "",
			responsibleUserId: grant?.responsibleUser?.id ?? "",
		});
	}, [grant]);

	const update = (key: keyof typeof EMPTY_GRANT_FORM, value: string) =>
		setForm((prev) => ({ ...prev, [key]: value }));

	const handleSave = async () => {
		if (!form.name.trim()) {
			toast.error("Nazwa grantu jest wymagana");
			return;
		}
		setSaving(true);
		try {
			const token = localStorage.getItem("accessToken");
			const res = await fetch(
				isEdit ? `/api/grants/${grant!.id}` : "/api/grants",
				{
					method: isEdit ? "PUT" : "POST",
					headers: {
						Authorization: `Bearer ${token}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify({
						name: form.name.trim(),
						description: form.description.trim() || null,
						category: form.category,
						workStatus: form.workStatus,
						amountMin: form.amountMin !== "" ? form.amountMin : null,
						amountMax: form.amountMax !== "" ? form.amountMax : null,
						submissionDeadline: form.submissionDeadline || null,
						projectStartDate: form.projectStartDate || null,
						projectEndDate: form.projectEndDate || null,
						websiteUrl: form.websiteUrl.trim() || null,
						regulationsUrl: form.regulationsUrl.trim() || null,
						applicationFormUrl: form.applicationFormUrl.trim() || null,
						thematicArea: form.thematicArea.trim() || null,
						requirements: form.requirements.trim() || null,
						ownContribution: form.ownContribution.trim() || null,
						eligibleCosts: form.eligibleCosts.trim() || null,
						targetGroup: form.targetGroup.trim() || null,
						eligibleApplicants: form.eligibleApplicants.trim() || null,
						requiredPartners: form.requiredPartners.trim() || null,
						requiredDocuments: form.requiredDocuments.trim() || null,
						projectResults: form.projectResults.trim() || null,
						responsibleUserId: form.responsibleUserId || null,
					}),
				},
			);
			if (!res.ok) {
				const err = await res.json().catch(() => ({}));
				throw new Error(err.error || "Błąd zapisu");
			}
			toast.success(isEdit ? "Zapisano zmiany" : "Grant dodany");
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
			<div
				className={`${styles.modal} ${styles.modalWide}`}
				onClick={(e) => e.stopPropagation()}
			>
				<div className={styles.modalHeader}>
					<h2>{isEdit ? "Edytuj grant" : "Dodaj nowy grant"}</h2>
					<button type="button" className={styles.closeBtn} onClick={onClose}>
						<X size={20} />
					</button>
				</div>

				<div className={styles.modalBody}>
					<div className={styles.modalSectionTitle}>Podstawowe informacje</div>
					<label className={styles.field}>
						<span>Nazwa grantu *</span>
						<input
							type="text"
							value={form.name}
							onChange={(e) => update("name", e.target.value)}
							placeholder="np. Rządowy Fundusz Młodzieży 2026"
						/>
					</label>
					<label className={styles.field}>
						<span>Krótki opis</span>
						<textarea
							rows={3}
							value={form.description}
							onChange={(e) => update("description", e.target.value)}
						/>
					</label>
					<div className={styles.row}>
						<label className={styles.field}>
							<span>Kategoria *</span>
							<select
								value={form.category}
								onChange={(e) => update("category", e.target.value)}
							>
								<option value="upcoming">Przyszły</option>
								<option value="current">Aktualny</option>
								<option value="archived">Archiwalny</option>
							</select>
						</label>
						<label className={styles.field}>
							<span>Status pracy *</span>
							<select
								value={form.workStatus}
								onChange={(e) => update("workStatus", e.target.value)}
							>
								<option value="analyzed">Analizowany</option>
								<option value="in_preparation">W przygotowaniu</option>
								<option value="submitted">Złożony</option>
								<option value="accepted">Zaakceptowany</option>
								<option value="rejected">Odrzucony</option>
								<option value="no_application">Bez aplikacji</option>
							</select>
						</label>
					</div>

					<div className={styles.modalSectionTitle}>
						Dofinansowanie i terminy
					</div>
					<div className={styles.row}>
						<label className={styles.field}>
							<span>Kwota minimalna (zł)</span>
							<input
								type="number"
								min="0"
								step="0.01"
								value={form.amountMin}
								onChange={(e) => update("amountMin", e.target.value)}
							/>
						</label>
						<label className={styles.field}>
							<span>Kwota maksymalna (zł)</span>
							<input
								type="number"
								min="0"
								step="0.01"
								value={form.amountMax}
								onChange={(e) => update("amountMax", e.target.value)}
							/>
						</label>
					</div>
					<label className={styles.field}>
						<span>Termin naboru</span>
						<input
							type="date"
							value={form.submissionDeadline}
							onChange={(e) => update("submissionDeadline", e.target.value)}
						/>
					</label>
					<div className={styles.row}>
						<label className={styles.field}>
							<span>Przewidywany start projektu</span>
							<input
								type="date"
								value={form.projectStartDate}
								onChange={(e) => update("projectStartDate", e.target.value)}
							/>
						</label>
						<label className={styles.field}>
							<span>Przewidywany koniec projektu</span>
							<input
								type="date"
								value={form.projectEndDate}
								onChange={(e) => update("projectEndDate", e.target.value)}
							/>
						</label>
					</div>

					<div className={styles.modalSectionTitle}>Linki</div>
					<label className={styles.field}>
						<span>Oficjalna strona</span>
						<input
							type="url"
							value={form.websiteUrl}
							onChange={(e) => update("websiteUrl", e.target.value)}
							placeholder="https://..."
						/>
					</label>
					<label className={styles.field}>
						<span>Regulamin</span>
						<input
							type="url"
							value={form.regulationsUrl}
							onChange={(e) => update("regulationsUrl", e.target.value)}
							placeholder="https://..."
						/>
					</label>
					<label className={styles.field}>
						<span>Formularz wniosku</span>
						<input
							type="url"
							value={form.applicationFormUrl}
							onChange={(e) => update("applicationFormUrl", e.target.value)}
							placeholder="https://..."
						/>
					</label>

					<div className={styles.modalSectionTitle}>Obszar i wymagania</div>
					<label className={styles.field}>
						<span>Obszar tematyczny</span>
						<input
							type="text"
							value={form.thematicArea}
							onChange={(e) => update("thematicArea", e.target.value)}
						/>
					</label>
					<label className={styles.field}>
						<span>Wymagania</span>
						<textarea
							rows={3}
							value={form.requirements}
							onChange={(e) => update("requirements", e.target.value)}
						/>
					</label>
					<label className={styles.field}>
						<span>Wymagany wkład własny</span>
						<textarea
							rows={2}
							value={form.ownContribution}
							onChange={(e) => update("ownContribution", e.target.value)}
						/>
					</label>
					<label className={styles.field}>
						<span>Koszty kwalifikowalne</span>
						<textarea
							rows={2}
							value={form.eligibleCosts}
							onChange={(e) => update("eligibleCosts", e.target.value)}
						/>
					</label>
					<label className={styles.field}>
						<span>Grupa docelowa</span>
						<textarea
							rows={2}
							value={form.targetGroup}
							onChange={(e) => update("targetGroup", e.target.value)}
						/>
					</label>
					<label className={styles.field}>
						<span>Uprawnieni wnioskodawcy</span>
						<textarea
							rows={2}
							value={form.eligibleApplicants}
							onChange={(e) => update("eligibleApplicants", e.target.value)}
						/>
					</label>
					<label className={styles.field}>
						<span>Wymagani partnerzy</span>
						<textarea
							rows={2}
							value={form.requiredPartners}
							onChange={(e) => update("requiredPartners", e.target.value)}
						/>
					</label>
					<label className={styles.field}>
						<span>Wymagane dokumenty</span>
						<textarea
							rows={2}
							value={form.requiredDocuments}
							onChange={(e) => update("requiredDocuments", e.target.value)}
						/>
					</label>
					<label className={styles.field}>
						<span>Rezultaty projektu</span>
						<textarea
							rows={2}
							value={form.projectResults}
							onChange={(e) => update("projectResults", e.target.value)}
						/>
					</label>

					<div className={styles.modalSectionTitle}>Odpowiedzialność</div>
					<label className={styles.field}>
						<span>Osoba odpowiedzialna za grant</span>
						<select
							value={form.responsibleUserId}
							onChange={(e) => update("responsibleUserId", e.target.value)}
						>
							<option value="">— brak —</option>
							{members.map((m) => (
								<option key={m.id} value={m.id}>
									{m.firstName} {m.lastName}
									{m.isLeader ? " (lider)" : ""}
								</option>
							))}
						</select>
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

function GrantDetailDialog({
	grantId,
	canManage,
	onClose,
	onChanged,
}: {
	grantId: string;
	canManage: boolean;
	onClose: () => void;
	onChanged: () => Promise<void>;
}) {
	const [grant, setGrant] = useState<Grant | null>(null);
	const [loading, setLoading] = useState(true);

	const fetchGrant = useCallback(async () => {
		try {
			setLoading(true);
			const token = localStorage.getItem("accessToken");
			const res = await fetch(`/api/grants/${grantId}`, {
				headers: { Authorization: `Bearer ${token}` },
			});
			if (!res.ok) throw new Error("Błąd pobierania");
			const data = await res.json();
			setGrant(data.grant);
		} catch {
			toast.error("Nie udało się pobrać szczegółów grantu");
			onClose();
		} finally {
			setLoading(false);
		}
	}, [grantId, onClose]);

	useEffect(() => {
		fetchGrant();
	}, [fetchGrant]);

	const handleMarkVerified = async () => {
		try {
			const token = localStorage.getItem("accessToken");
			const res = await fetch(`/api/grants/${grantId}`, {
				method: "PUT",
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ markVerified: true }),
			});
			if (!res.ok) {
				const err = await res.json().catch(() => ({}));
				throw new Error(err.error || "Błąd weryfikacji");
			}
			toast.success("Oznaczono jako zweryfikowane");
			await fetchGrant();
			await onChanged();
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Nie udało się");
		}
	};

	if (loading || !grant) {
		return (
			<div className={styles.overlay} onClick={onClose}>
				<div
					className={`${styles.modal} ${styles.modalWide}`}
					onClick={(e) => e.stopPropagation()}
				>
					<div className={styles.spinner} />
				</div>
			</div>
		);
	}

	const sections: Array<[string, string | null]> = [
		["Wymagania", grant.requirements],
		["Wkład własny", grant.ownContribution],
		["Koszty kwalifikowalne", grant.eligibleCosts],
		["Grupa docelowa", grant.targetGroup],
		["Uprawnieni wnioskodawcy", grant.eligibleApplicants],
		["Wymagani partnerzy", grant.requiredPartners],
		["Wymagane dokumenty", grant.requiredDocuments],
		["Rezultaty projektu", grant.projectResults],
	];

	return (
		<div className={styles.overlay} onClick={onClose}>
			<div
				className={`${styles.modal} ${styles.modalWide}`}
				onClick={(e) => e.stopPropagation()}
			>
				<div className={styles.modalHeader}>
					<h2>{grant.name}</h2>
					<button type="button" className={styles.closeBtn} onClick={onClose}>
						<X size={20} />
					</button>
				</div>

				<div className={styles.modalBody}>
					{grant.description && (
						<p className={styles.detailDescription}>{grant.description}</p>
					)}

					<div className={styles.detailGrid}>
						<div className={styles.detailItem}>
							<Euro size={16} />
							<div>
								<span className={styles.detailLabel}>Kwota</span>
								<span className={styles.detailValue}>
									{fmtAmount(grant.amountMin, grant.amountMax)}
								</span>
							</div>
						</div>
						<div className={styles.detailItem}>
							<Calendar size={16} />
							<div>
								<span className={styles.detailLabel}>Termin naboru</span>
								<span className={styles.detailValue}>
									{fmtDate(grant.submissionDeadline)}
								</span>
							</div>
						</div>
						<div className={styles.detailItem}>
							<Award size={16} />
							<div>
								<span className={styles.detailLabel}>Status pracy</span>
								<span className={styles.detailValue}>
									{WORK_STATUS_LABELS[grant.workStatus] || grant.workStatus}
								</span>
							</div>
						</div>
						<div className={styles.detailItem}>
							<User size={16} />
							<div>
								<span className={styles.detailLabel}>Odpowiedzialny</span>
								<span className={styles.detailValue}>
									{grant.responsibleUser
										? `${grant.responsibleUser.firstName} ${grant.responsibleUser.lastName}`
										: "—"}
								</span>
							</div>
						</div>
					</div>

					<div className={styles.linksRow}>
						{grant.websiteUrl && (
							<a
								href={grant.websiteUrl}
								target="_blank"
								rel="noreferrer"
								className={styles.link}
							>
								<ExternalLink size={14} /> Strona
							</a>
						)}
						{grant.regulationsUrl && (
							<a
								href={grant.regulationsUrl}
								target="_blank"
								rel="noreferrer"
								className={styles.link}
							>
								<ExternalLink size={14} /> Regulamin
							</a>
						)}
						{grant.applicationFormUrl && (
							<a
								href={grant.applicationFormUrl}
								target="_blank"
								rel="noreferrer"
								className={styles.link}
							>
								<ExternalLink size={14} /> Formularz
							</a>
						)}
					</div>

					{sections.map(
						([title, text]) =>
							text && (
								<div key={title} className={styles.detailSection}>
									<h4>{title}</h4>
									<p>{text}</p>
								</div>
							),
					)}
				</div>

				<div className={styles.modalFooter}>
					<div className={styles.footerLeft}>
						<span className={styles.verifiedInfo}>
							{grant.lastVerifiedAt
								? `Zweryfikowano: ${fmtDate(grant.lastVerifiedAt)}${
										grant.lastVerifiedBy
											? ` przez ${grant.lastVerifiedBy.firstName} ${grant.lastVerifiedBy.lastName}`
											: ""
									}`
								: "Ostatnia weryfikacja: brak"}
						</span>
					</div>
					<div className={styles.footerRight}>
						{canManage && (
							<button
								type="button"
								className={styles.actionBtn}
								onClick={handleMarkVerified}
							>
								Oznacz jako zweryfikowany
							</button>
						)}
						<button
							type="button"
							className={styles.cancelBtn}
							onClick={onClose}
						>
							Zamknij
						</button>
					</div>
				</div>
			</div>
		</div>
	);
}

function RecruitmentFormModal({
	grantId,
	recruitment,
	onClose,
	onSaved,
}: {
	grantId: string;
	recruitment?: Recruitment;
	onClose: () => void;
	onSaved: () => Promise<void>;
}) {
	const isEdit = Boolean(recruitment);
	const [form, setForm] = useState({ ...EMPTY_RECRUITMENT_FORM });
	const [saving, setSaving] = useState(false);

	useEffect(() => {
		if (recruitment) {
			setForm({
				projectTitle: recruitment.projectTitle,
				projectDescription: recruitment.projectDescription ?? "",
				responsibilities: recruitment.responsibilities ?? "",
				requiredSkills: recruitment.requiredSkills ?? "",
				deadline: dateForInput(recruitment.deadline),
				formUrl: recruitment.formUrl ?? "",
				status: recruitment.status,
			});
		} else {
			setForm({ ...EMPTY_RECRUITMENT_FORM });
		}
	}, [recruitment]);

	const update = (key: keyof typeof EMPTY_RECRUITMENT_FORM, value: string) =>
		setForm((prev) => ({ ...prev, [key]: value }));

	const handleSave = async () => {
		if (!form.projectTitle.trim()) {
			toast.error("Nazwa projektu jest wymagana");
			return;
		}
		setSaving(true);
		try {
			const token = localStorage.getItem("accessToken");
			const res = await fetch(
				isEdit
					? `/api/grants/${grantId}/recruitments/${recruitment!.id}`
					: `/api/grants/${grantId}/recruitments`,
				{
					method: isEdit ? "PUT" : "POST",
					headers: {
						Authorization: `Bearer ${token}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify({
						projectTitle: form.projectTitle.trim(),
						projectDescription: form.projectDescription.trim() || null,
						responsibilities: form.responsibilities.trim() || null,
						requiredSkills: form.requiredSkills.trim() || null,
						deadline: form.deadline || null,
						formUrl: form.formUrl.trim() || null,
						status: form.status,
					}),
				},
			);
			if (!res.ok) {
				const err = await res.json().catch(() => ({}));
				throw new Error(err.error || "Błąd zapisu");
			}
			toast.success(isEdit ? "Zapisano" : "Rekrutacja dodana");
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
							? "Edytuj rekrutację"
							: "Dodaj rekrutację na Project Leadera"}
					</h2>
					<button type="button" className={styles.closeBtn} onClick={onClose}>
						<X size={20} />
					</button>
				</div>

				<div className={styles.modalBody}>
					<label className={styles.field}>
						<span>Nazwa projektu / roboczy tytuł *</span>
						<input
							type="text"
							value={form.projectTitle}
							onChange={(e) => update("projectTitle", e.target.value)}
						/>
					</label>
					<label className={styles.field}>
						<span>Krótki opis projektu</span>
						<textarea
							rows={3}
							value={form.projectDescription}
							onChange={(e) => update("projectDescription", e.target.value)}
						/>
					</label>
					<label className={styles.field}>
						<span>Zakres obowiązków</span>
						<textarea
							rows={3}
							value={form.responsibilities}
							onChange={(e) => update("responsibilities", e.target.value)}
						/>
					</label>
					<label className={styles.field}>
						<span>Wymagane kompetencje</span>
						<textarea
							rows={3}
							value={form.requiredSkills}
							onChange={(e) => update("requiredSkills", e.target.value)}
						/>
					</label>
					<div className={styles.row}>
						<label className={styles.field}>
							<span>Termin zgłoszeń</span>
							<input
								type="date"
								value={form.deadline}
								onChange={(e) => update("deadline", e.target.value)}
							/>
						</label>
						<label className={styles.field}>
							<span>Status</span>
							<select
								value={form.status}
								onChange={(e) => update("status", e.target.value)}
							>
								<option value="preparing">W przygotowaniu</option>
								<option value="open">Otwarta</option>
								<option value="closed">Zamknięta</option>
							</select>
						</label>
					</div>
					<label className={styles.field}>
						<span>Link do formularza rekrutacyjnego</span>
						<input
							type="url"
							value={form.formUrl}
							onChange={(e) => update("formUrl", e.target.value)}
							placeholder="https://..."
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
						{saving ? "Zapisywanie..." : isEdit ? "Zapisz" : "Dodaj"}
					</button>
				</div>
			</div>
		</div>
	);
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
	const [editingGrant, setEditingGrant] = useState<Grant | null>(null);
	const [detailGrantId, setDetailGrantId] = useState<string | null>(null);
	const [recruitmentGrantId, setRecruitmentGrantId] = useState<string | null>(
		null,
	);

	const fetchTeam = useCallback(async () => {
		try {
			const token = localStorage.getItem("accessToken");
			const res = await fetch("/api/grant-team/members", {
				headers: token ? { Authorization: `Bearer ${token}` } : {},
			});
			if (!res.ok) return;
			const data = await res.json();
			setTeamMembers(Array.isArray(data.members) ? data.members : []);
			if (data.teamName) setTeamName(data.teamName);
		} catch {
			setTeamMembers([]);
		}
	}, []);

	const fetchGrants = useCallback(
		async (isManualRefresh = false) => {
			try {
				if (isManualRefresh) setRefreshing(true);
				else setLoading(true);

				const token = localStorage.getItem("accessToken");
				const params = new URLSearchParams();
				if (search.trim()) params.set("search", search.trim());
				if (activeTab !== "all") params.set("category", activeTab);
				if (filterWorkStatus !== "all")
					params.set("workStatus", filterWorkStatus);
				if (onlyWithOpenRecruitment) params.set("hasRecruitment", "open");

				const res = await fetch(`/api/grants?${params.toString()}`, {
					headers: token ? { Authorization: `Bearer ${token}` } : {},
				});
				if (!res.ok) throw new Error("Błąd pobierania grantów");
				const data = await res.json();
				setGrants(Array.isArray(data.grants) ? data.grants : []);
				setCanManage(Boolean(data.canManage));
			} catch (err) {
				logger.error("[Grants] Błąd pobierania:", toErrorMessage(err));
				toast.error("Nie udało się pobrać grantów");
			} finally {
				setLoading(false);
				setRefreshing(false);
			}
		},
		[search, activeTab, filterWorkStatus, onlyWithOpenRecruitment],
	);

	useEffect(() => {
		fetchTeam();
	}, [fetchTeam]);

	useEffect(() => {
		fetchGrants(false);
	}, [fetchGrants]);

	const handleDelete = async (grant: Grant) => {
		if (!confirm(`Usunąć grant „${grant.name}”?`)) return;
		try {
			const token = localStorage.getItem("accessToken");
			const res = await fetch(`/api/grants/${grant.id}`, {
				method: "DELETE",
				headers: token ? { Authorization: `Bearer ${token}` } : {},
			});
			if (!res.ok) {
				const err = await res.json().catch(() => ({}));
				throw new Error(err.error || "Błąd usuwania");
			}
			toast.success("Grant usunięty");
			await fetchGrants(true);
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Nie udało się usunąć");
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
						<Award size={20} />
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
							<Plus size={16} />
							Dodaj grant
						</button>
					)}
				</div>
			</header>

			<section className={styles.kpiRow}>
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
						<Users size={15} className={styles.kpiInlineIcon} />
						{stats.openRecruitment}
					</strong>
				</div>
			</section>

			<GrantTeamPanel members={teamMembers} teamName={teamName} />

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
							<LayoutGrid size={15} />
							Siatka
						</button>
						<button
							type="button"
							onClick={() => setViewMode("list")}
							className={`${styles.viewBtn} ${
								viewMode === "list" ? styles["viewBtn--active"] : ""
							}`}
						>
							<List size={15} />
							Lista
						</button>
					</div>
				</div>

				<div className={styles.filters}>
					<div className={styles.searchWrap}>
						<Search size={16} className={styles.searchIcon} />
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
							>
								<X size={14} />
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
							<FolderKanban size={36} />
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
							<GrantCardItem
								key={grant.id}
								grant={grant}
								canManage={canManage}
								onView={(g) => setDetailGrantId(g.id)}
								onEdit={(g) => setEditingGrant(g)}
								onDelete={handleDelete}
								onAddRecruitment={(g) => setRecruitmentGrantId(g.id)}
								viewMode={viewMode}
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
										<GrantCardItem
											key={grant.id}
											grant={grant}
											canManage={canManage}
											onView={(g) => setDetailGrantId(g.id)}
											onEdit={(g) => setEditingGrant(g)}
											onDelete={handleDelete}
											onAddRecruitment={(g) => setRecruitmentGrantId(g.id)}
											viewMode={viewMode}
										/>
									))}
								</div>
							</section>
						);
					})
				)}
			</section>

			{(isCreateOpen || editingGrant) && (
				<GrantFormModal
					grant={editingGrant}
					members={teamMembers}
					onClose={() => {
						setIsCreateOpen(false);
						setEditingGrant(null);
					}}
					onSaved={() => fetchGrants(true)}
				/>
			)}

			{detailGrantId && (
				<GrantDetailDialog
					grantId={detailGrantId}
					canManage={canManage}
					onClose={() => setDetailGrantId(null)}
					onChanged={() => fetchGrants(true)}
				/>
			)}

			{recruitmentGrantId && (
				<RecruitmentFormModal
					grantId={recruitmentGrantId}
					onClose={() => setRecruitmentGrantId(null)}
					onSaved={async () => {
						setRecruitmentGrantId(null);
						await fetchGrants(true);
					}}
				/>
			)}
		</div>
	);
}
