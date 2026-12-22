import React, { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import {
	AlertCircle,
	Award,
	BookOpen,
	Briefcase,
	Calendar,
	Camera,
	Check,
	CheckCircle,
	ChevronDown,
	ChevronRight,
	Clock,
	Code,
	Edit,
	Eye,
	FileCheck,
	FileText,
	FolderOpen,
	FormInput,
	Globe,
	Grid,
	Heart,
	Lightbulb,
	Link2,
	List,
	Mail,
	Megaphone,
	MessageCircle,
	MessageSquare,
	Music,
	Palette,
	Plus,
	RefreshCw,
	Search,
	Send,
	Settings,
	Share2,
	Smartphone,
	Sparkles,
	Star,
	Tag,
	Target,
	Trash2,
	TrendingUp,
	User as UserIcon,
	UserPlus,
	Users,
	Video,
	X,
	Zap,
} from "lucide-react";
import { ConfirmDialog } from "../../components/common/ConfirmDialog";
import { logger } from "@/utils/logger";
import styles from "./Vacancies.module.css";

type VacancyStatus = "active" | "recruiting" | "filled";

type User = {
	id: string;
	name: string;
	email?: string;
	role: "admin" | "board" | "coordinator" | "member";
	teamId?: string;
};

type RecruitmentType = "form" | "messenger" | "internal";

type FormQuestion = {
	id: string;
	question: string;
	type: "text" | "number" | "textarea" | "select" | "checkbox";
	required: boolean;
	options?: string[];
};

type Attachment = {
	id: string;
	name: string;
	size: number;
	type: string;
	url: string;
	uploadedAt: string;
};

type Vacancy = {
	id: string;
	title: string;
	icon: string;
	description: string;
	responsibilities: string[];
	requirements: string[];
	niceToHave?: string[];
	team: string;
	teamId: string;
	pillar?: string;
	contactPerson: {
		name: string;
		email: string;
		phone?: string;
	};
	createdAt: string;
	status: VacancyStatus;
	applicants?: string[];
	filledBy?: string;
	attachments?: Attachment[];
	recruitment: {
		type: RecruitmentType;
		formUrl?: string;
		messengerContact?: string;
		questions?: FormQuestion[];
		deadline: string;
	};
};

type Application = {
	id: string;
	vacancyId: string;
	userId: string;
	userName: string;
	userEmail: string;
	message?: string;
	appliedAt: string;
	status: "pending" | "reviewed" | "accepted" | "rejected";
	answers?: Record<string, string>;
};

const STATUS_LABELS: Record<VacancyStatus, string> = {
	active: "Aktywny",
	recruiting: "W trakcie rekrutacji",
	filled: "Obsadzony",
};

const STATUS_CLASSES: Record<VacancyStatus, string> = {
	active: styles.statusActive,
	recruiting: styles.statusRecruiting,
	filled: styles.statusFilled,
};

const STATUS_ICONS: Record<VacancyStatus, React.ReactNode> = {
	active: <CheckCircle size={13} />,
	recruiting: <Clock size={13} />,
	filled: <Check size={13} />,
};

const APP_STATUS_LABELS: Record<Application["status"], string> = {
	pending: "Oczekuje",
	reviewed: "Przejrzane",
	accepted: "Zaakceptowane",
	rejected: "Odrzucone",
};

const ICON_MAP: Record<
	string,
	React.ComponentType<{ size?: number; className?: string }>
> = {
	Briefcase,
	Target,
	Video,
	Smartphone,
	Camera,
	Palette,
	Megaphone,
	MessageCircle,
	Sparkles,
	Award,
	Share2,
	Globe,
	Zap,
	Star,
	Heart,
	TrendingUp,
	Code,
	Music,
	BookOpen,
	Users,
	UserPlus,
	FolderOpen,
	Settings,
	Tag,
	Lightbulb,
};

const ICON_LABELS: Record<string, string> = {
	Briefcase: "Teczka",
	Target: "Cel",
	Video: "Kamera wideo",
	Smartphone: "Telefon",
	Camera: "Aparat",
	Palette: "Paleta",
	Megaphone: "Megafon",
	MessageCircle: "Wiadomość",
	Sparkles: "Gwiazdy",
	Award: "Nagroda",
	Share2: "Udostępnianie",
	Globe: "Globus",
	Zap: "Błyskawica",
	Star: "Gwiazda",
	Heart: "Serce",
	TrendingUp: "Wzrost",
	Code: "Kod",
	Music: "Muzyka",
	BookOpen: "Książka",
	Users: "Grupa użytkowników",
	UserPlus: "Dodaj użytkownika",
	FolderOpen: "Otwarty folder",
	Settings: "Ustawienia",
	Tag: "Tag",
	Lightbulb: "Pomysł",
};

const ICON_GROUPS: Array<{ label: string; icons: string[] }> = [
	{
		label: "Stanowiska",
		icons: ["Briefcase", "Target", "Award", "Sparkles", "Star", "Lightbulb"],
	},
	{
		label: "Media i Social",
		icons: [
			"Video",
			"Smartphone",
			"Camera",
			"Palette",
			"Megaphone",
			"MessageCircle",
			"Share2",
			"Globe",
		],
	},
	{
		label: "Inne",
		icons: [
			"Zap",
			"Heart",
			"TrendingUp",
			"Code",
			"Music",
			"BookOpen",
			"Users",
			"UserPlus",
			"FolderOpen",
			"Settings",
			"Tag",
		],
	},
];

const authHeaders = (): Record<string, string> => {
	const token = localStorage.getItem("accessToken");
	return token ? { Authorization: `Bearer ${token}` } : {};
};

const formatDate = (date: string) => {
	if (!date) return "—";
	const parsed = new Date(date);
	if (Number.isNaN(parsed.getTime())) return date;
	return parsed.toLocaleDateString("pl-PL", {
		year: "numeric",
		month: "short",
		day: "numeric",
	});
};

const formatFileSize = (bytes: number): string => {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const generateEmail = (name: string): string => {
	const parts = name.trim().split(/\s+/);
	if (parts.length < 2) return "";
	const normalize = (str: string) =>
		str
			.toLowerCase()
			.replace(/[ąćęłńóśźż]/g, (ch) => {
				const map: Record<string, string> = {
					ą: "a",
					ć: "c",
					ę: "e",
					ł: "l",
					ń: "n",
					ó: "o",
					ś: "s",
					ź: "z",
					ż: "z",
				};
				return map[ch] || ch;
			})
			.replace(/[^a-z.]/g, "");
	const first = normalize(parts.slice(0, -1).join("."));
	const last = normalize(parts[parts.length - 1]);
	return first && last ? `${first}.${last}@silamlodych.pl` : "";
};

const getRecruitmentLabel = (type: RecruitmentType) => {
	if (type === "form") return "Formularz zewnętrzny";
	if (type === "messenger") return "Messenger";
	return "Formularz na stronie";
};

function RecruitmentMeta({ vacancy }: { vacancy: Vacancy }) {
	const rec = vacancy.recruitment;
	if (!rec) return null;
	return (
		<div className={styles.recruitmentRow}>
			{rec.deadline && (
				<span className={styles.deadlinePill}>
					<Clock size={13} />
					Do: {new Date(rec.deadline).toLocaleString("pl-PL")}
				</span>
			)}
			<span className={styles.recruitmentPill}>
				{rec.type === "form" && <FormInput size={13} />}
				{rec.type === "messenger" && <MessageSquare size={13} />}
				{rec.type === "internal" && <FileCheck size={13} />}
				{getRecruitmentLabel(rec.type)}
			</span>
		</div>
	);
}

function VacancyCard({
	vacancy,
	canManage,
	viewMode,
	hasApplied,
	onView,
	onEdit,
	onDelete,
	onApply,
}: {
	vacancy: Vacancy;
	canManage: boolean;
	viewMode: "grid" | "list";
	hasApplied: boolean;
	onView: (v: Vacancy) => void;
	onEdit?: (v: Vacancy) => void;
	onDelete?: (v: Vacancy) => void;
	onApply: (v: Vacancy) => void;
}) {
	const IconComponent = ICON_MAP[vacancy.icon] || Briefcase;
	const isFilled = vacancy.status === "filled";
	const canApply = !isFilled && !hasApplied && vacancy.status !== "recruiting";

	return (
		<article
			className={`${styles.card} ${
				viewMode === "list" ? styles.cardList : ""
			} ${isFilled ? styles.cardFilled : ""}`}
		>
			<div className={styles.cardIconBox}>
				<IconComponent size={20} />
			</div>

			<div className={styles.cardBody}>
				<div className={styles.cardTop}>
					<h3 className={styles.cardTitle}>{vacancy.title}</h3>
					<span
						className={`${styles.statusBadge} ${STATUS_CLASSES[vacancy.status]}`}
					>
						{STATUS_ICONS[vacancy.status]}
						{STATUS_LABELS[vacancy.status]}
					</span>
				</div>

				<p className={styles.cardDesc}>{vacancy.description}</p>

				<div className={styles.metaRow}>
					<span>
						<Users size={14} />
						{vacancy.team}
					</span>
					{vacancy.pillar && (
						<span>
							<Tag size={14} />
							{vacancy.pillar}
						</span>
					)}
					<span>
						<UserPlus size={14} />
						{vacancy.applicants?.length || 0} zgłoszeń
					</span>
					<span>
						<Calendar size={14} />
						{formatDate(vacancy.createdAt)}
					</span>
				</div>

				<RecruitmentMeta vacancy={vacancy} />

				<div className={styles.cardFooter}>
					<button
						type="button"
						className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}
						onClick={() => onView(vacancy)}
					>
						<Eye size={14} />
						Szczegóły
					</button>

					<div className={styles.cardActions}>
						{canManage && (
							<>
								<button
									type="button"
									className={styles.iconBtn}
									onClick={() => onEdit?.(vacancy)}
									title="Edytuj"
								>
									<Edit size={15} />
								</button>
								<button
									type="button"
									className={styles.iconBtnDanger}
									onClick={() => onDelete?.(vacancy)}
									title="Usuń"
								>
									<Trash2 size={15} />
								</button>
							</>
						)}

						{canApply && (
							<button
								type="button"
								className={`${styles.btn} ${styles.btnPrimary} ${styles.btnSm}`}
								onClick={() => onApply(vacancy)}
							>
								<Send size={14} />
								Zgłoś się
							</button>
						)}

						{hasApplied && (
							<span className={styles.appliedBadge}>
								<Check size={14} />
								Zgłoszono
							</span>
						)}
					</div>
				</div>
			</div>
		</article>
	);
}

function ApplyModal({
	isOpen,
	vacancy,
	onClose,
	onSubmit,
}: {
	isOpen: boolean;
	vacancy: Vacancy | null;
	onClose: () => void;
	onSubmit: (
		vacancy: Vacancy,
		answers: Record<string, string>,
		message: string,
	) => Promise<void>;
}) {
	const [answers, setAnswers] = useState<Record<string, string>>({});
	const [message, setMessage] = useState("");
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [submitting, setSubmitting] = useState(false);

	useEffect(() => {
		if (isOpen) {
			setAnswers({});
			setMessage("");
			setErrors({});
		}
	}, [isOpen, vacancy?.id]);

	if (!isOpen || !vacancy) return null;

	const rec = vacancy.recruitment;
	const isInternal = rec?.type === "internal";
	const questions = rec?.questions || [];
	const isDeadlinePassed = rec?.deadline
		? new Date(rec.deadline) < new Date()
		: false;

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!isInternal) return;

		const nextErrors: Record<string, string> = {};
		for (const q of questions) {
			if (q.required && !answers[q.id]?.trim()) {
				nextErrors[q.id] = "To pytanie jest wymagane";
			}
		}
		if (Object.keys(nextErrors).length > 0) {
			setErrors(nextErrors);
			return;
		}

		setSubmitting(true);
		try {
			await onSubmit(vacancy, answers, message);
			onClose();
		} finally {
			setSubmitting(false);
		}
	};

	return (
		<div className={styles.modalOverlay} onClick={onClose}>
			<div className={styles.modal} onClick={(e) => e.stopPropagation()}>
				<div className={styles.modalHeader}>
					<div className={styles.modalTitleWrap}>
						<Briefcase size={18} />
						<h2 className={styles.modalTitle}>Zgłoszenie: {vacancy.title}</h2>
					</div>
					<button
						type="button"
						className={styles.modalClose}
						onClick={onClose}
						aria-label="Zamknij"
					>
						<X size={18} />
					</button>
				</div>

				{isDeadlinePassed && (
					<div className={styles.warningBanner}>
						<AlertCircle size={16} />
						<span>Termin zgłoszeń już minął.</span>
					</div>
				)}

				<form onSubmit={handleSubmit} className={styles.modalForm}>
					<div className={styles.modalBody}>
						<RecruitmentMeta vacancy={vacancy} />

						{rec?.type === "form" && rec.formUrl && (
							<div className={styles.infoBox}>
								<p>Rekrutacja odbywa się przez zewnętrzny formularz.</p>
								<a
									href={rec.formUrl}
									target="_blank"
									rel="noopener noreferrer"
									className={`${styles.btn} ${styles.btnPrimary}`}
								>
									<Link2 size={15} />
									Przejdź do formularza
								</a>
							</div>
						)}

						{rec?.type === "messenger" && rec.messengerContact && (
							<div className={styles.infoBox}>
								<p>
									Skontaktuj się na Messengerze z osobą:{" "}
									<strong>{rec.messengerContact}</strong>
								</p>
							</div>
						)}

						{isInternal && (
							<>
								{questions.map((q) => (
									<div key={q.id} className={styles.field}>
										<label className={styles.label}>
											{q.question}
											{q.required && <span className={styles.req}>*</span>}
										</label>

										{q.type === "textarea" ? (
											<textarea
												className={styles.textarea}
												rows={3}
												value={answers[q.id] || ""}
												onChange={(e) => {
													setAnswers((p) => ({ ...p, [q.id]: e.target.value }));
													if (errors[q.id])
														setErrors((p) => ({ ...p, [q.id]: "" }));
												}}
												placeholder="Twoja odpowiedź..."
											/>
										) : q.type === "select" ? (
											<select
												className={styles.select}
												value={answers[q.id] || ""}
												onChange={(e) => {
													setAnswers((p) => ({ ...p, [q.id]: e.target.value }));
													if (errors[q.id])
														setErrors((p) => ({ ...p, [q.id]: "" }));
												}}
											>
												<option value="">Wybierz...</option>
												{(q.options || []).map((opt) => (
													<option key={opt} value={opt}>
														{opt}
													</option>
												))}
											</select>
										) : q.type === "checkbox" ? (
											<label className={styles.checkboxLabel}>
												<input
													type="checkbox"
													checked={answers[q.id] === "true"}
													onChange={(e) =>
														setAnswers((p) => ({
															...p,
															[q.id]: e.target.checked ? "true" : "false",
														}))
													}
												/>
												Tak, zgadzam się
											</label>
										) : (
											<input
												className={styles.input}
												type={q.type === "number" ? "number" : "text"}
												value={answers[q.id] || ""}
												onChange={(e) => {
													setAnswers((p) => ({ ...p, [q.id]: e.target.value }));
													if (errors[q.id])
														setErrors((p) => ({ ...p, [q.id]: "" }));
												}}
												placeholder="Twoja odpowiedź..."
											/>
										)}

										{errors[q.id] && (
											<span className={styles.error}>{errors[q.id]}</span>
										)}
									</div>
								))}

								<div className={styles.field}>
									<label className={styles.label}>
										Dodatkowa wiadomość (opcjonalnie)
									</label>
									<textarea
										className={styles.textarea}
										rows={3}
										value={message}
										onChange={(e) => setMessage(e.target.value)}
										placeholder="Napisz krótko o swojej motywacji..."
									/>
								</div>
							</>
						)}
					</div>

					<div className={styles.modalFooter}>
						<button
							type="button"
							className={`${styles.btn} ${styles.btnSecondary}`}
							onClick={onClose}
							disabled={submitting}
						>
							Zamknij
						</button>
						{isInternal && (
							<button
								type="submit"
								className={`${styles.btn} ${styles.btnPrimary}`}
								disabled={submitting}
							>
								<Send size={15} />
								{submitting ? "Wysyłanie..." : "Wyślij zgłoszenie"}
							</button>
						)}
					</div>
				</form>
			</div>
		</div>
	);
}

function VacancyDetailModal({
	isOpen,
	vacancy,
	canManage,
	hasApplied,
	applications,
	onClose,
	onOpenApply,
	onApplicationDecision,
}: {
	isOpen: boolean;
	vacancy: Vacancy | null;
	canManage: boolean;
	hasApplied: boolean;
	applications: Application[];
	onClose: () => void;
	onOpenApply: (v: Vacancy) => void;
	onApplicationDecision: (
		appId: string,
		status: "accepted" | "rejected",
	) => void;
}) {
	const [expandedAppId, setExpandedAppId] = useState<string | null>(null);

	if (!isOpen || !vacancy) return null;

	const IconComponent = ICON_MAP[vacancy.icon] || Briefcase;
	const isFilled = vacancy.status === "filled";
	const canApply = !isFilled && !hasApplied && vacancy.status !== "recruiting";
	const vacancyApps = applications.filter((a) => a.vacancyId === vacancy.id);

	return (
		<div className={styles.modalOverlay} onClick={onClose}>
			<div className={styles.modal} onClick={(e) => e.stopPropagation()}>
				<div className={styles.modalHeader}>
					<div className={styles.modalTitleWrap}>
						<IconComponent size={19} />
						<h2 className={styles.modalTitle}>{vacancy.title}</h2>
					</div>
					<button
						type="button"
						className={styles.modalClose}
						onClick={onClose}
						aria-label="Zamknij"
					>
						<X size={18} />
					</button>
				</div>

				<div className={styles.modalBody}>
					<div className={styles.detailMeta}>
						<span
							className={`${styles.statusBadge} ${STATUS_CLASSES[vacancy.status]}`}
						>
							{STATUS_ICONS[vacancy.status]}
							{STATUS_LABELS[vacancy.status]}
						</span>
						<span>
							<Calendar size={14} /> Dodano: {formatDate(vacancy.createdAt)}
						</span>
						<span>
							<Users size={14} /> {vacancy.team}
						</span>
						<span>
							<UserIcon size={14} /> {vacancy.contactPerson.name}
						</span>
						{vacancy.contactPerson.email && (
							<span>
								<Mail size={14} /> {vacancy.contactPerson.email}
							</span>
						)}
					</div>

					<section className={styles.sectionBlock}>
						<h3>Opis stanowiska</h3>
						<p>{vacancy.description}</p>
					</section>

					<div className={styles.row2}>
						<section className={styles.sectionBlock}>
							<h3>Zakres obowiązków</h3>
							<ul className={styles.bulletList}>
								{vacancy.responsibilities.length ? (
									vacancy.responsibilities.map((item, i) => (
										<li key={i}>
											<ChevronRight size={14} />
											{item}
										</li>
									))
								) : (
									<li className={styles.muted}>Brak wpisów</li>
								)}
							</ul>
						</section>

						<section className={styles.sectionBlock}>
							<h3>Wymagania</h3>
							<ul className={styles.bulletList}>
								{vacancy.requirements.length ? (
									vacancy.requirements.map((item, i) => (
										<li key={i}>
											<Check size={14} />
											{item}
										</li>
									))
								) : (
									<li className={styles.muted}>Brak wpisów</li>
								)}
							</ul>
						</section>
					</div>

					{!!vacancy.niceToHave?.length && (
						<section className={styles.sectionBlock}>
							<h3>Mile widziane</h3>
							<ul className={styles.bulletList}>
								{vacancy.niceToHave.map((item, i) => (
									<li key={i}>
										<Star size={14} />
										{item}
									</li>
								))}
							</ul>
						</section>
					)}

					<section className={styles.sectionBlock}>
						<h3>Rekrutacja</h3>
						<RecruitmentMeta vacancy={vacancy} />
						{vacancy.recruitment.formUrl && (
							<a
								href={vacancy.recruitment.formUrl}
								target="_blank"
								rel="noopener noreferrer"
								className={styles.linkInline}
							>
								<Link2 size={14} /> {vacancy.recruitment.formUrl}
							</a>
						)}
					</section>

					{!!vacancy.attachments?.length && (
						<section className={styles.sectionBlock}>
							<h3>Załączniki ({vacancy.attachments.length})</h3>
							<div className={styles.attachmentsList}>
								{vacancy.attachments.map((file) => (
									<a
										key={file.id}
										href={file.url}
										target="_blank"
										rel="noopener noreferrer"
										className={styles.attachmentRow}
									>
										<FileText size={16} />
										<span className={styles.attachmentName}>{file.name}</span>
										<span className={styles.muted}>
											{formatFileSize(file.size)}
										</span>
									</a>
								))}
							</div>
						</section>
					)}

					{canManage && vacancyApps.length > 0 && (
						<section className={styles.sectionBlock}>
							<h3>Zgłoszenia ({vacancyApps.length})</h3>
							<div className={styles.appsList}>
								{vacancyApps.map((app) => {
									const open = expandedAppId === app.id;
									return (
										<div key={app.id} className={styles.appCard}>
											<button
												type="button"
												className={styles.appHeader}
												onClick={() => setExpandedAppId(open ? null : app.id)}
											>
												<div>
													<strong>{app.userName}</strong>
													<span className={styles.muted}>
														{" "}
														· {app.userEmail}
													</span>
												</div>
												<div className={styles.appMeta}>
													<span className={styles.appBadge}>
														{APP_STATUS_LABELS[app.status]}
													</span>
													<ChevronDown
														size={16}
														className={open ? styles.rotated : undefined}
													/>
												</div>
											</button>

											{open && (
												<div className={styles.appBody}>
													{app.message && <p>{app.message}</p>}
													<div className={styles.cardActions}>
														<button
															type="button"
															className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}
															onClick={() =>
																onApplicationDecision(app.id, "accepted")
															}
														>
															<Check size={14} /> Akceptuj
														</button>
														<button
															type="button"
															className={`${styles.btn} ${styles.btnDanger} ${styles.btnSm}`}
															onClick={() =>
																onApplicationDecision(app.id, "rejected")
															}
														>
															<X size={14} /> Odrzuć
														</button>
													</div>
												</div>
											)}
										</div>
									);
								})}
							</div>
						</section>
					)}
				</div>

				<div className={styles.modalFooter}>
					<button
						type="button"
						className={`${styles.btn} ${styles.btnSecondary}`}
						onClick={onClose}
					>
						Zamknij
					</button>
					{canApply && (
						<button
							type="button"
							className={`${styles.btn} ${styles.btnPrimary}`}
							onClick={() => {
								onClose();
								onOpenApply(vacancy);
							}}
						>
							<Send size={15} />
							Zgłoś kandydaturę
						</button>
					)}
					{hasApplied && (
						<span className={styles.appliedBadge}>
							<Check size={15} /> Już zgłoszono
						</span>
					)}
				</div>
			</div>
		</div>
	);
}

function QuestionEditor({
	questions,
	onChange,
}: {
	questions: FormQuestion[];
	onChange: (next: FormQuestion[]) => void;
}) {
	const [text, setText] = useState("");
	const [type, setType] = useState<FormQuestion["type"]>("text");
	const [required, setRequired] = useState(false);
	const [optionsRaw, setOptionsRaw] = useState("");

	const addQuestion = () => {
		if (!text.trim()) return;
		const item: FormQuestion = {
			id: `q-${Date.now()}`,
			question: text.trim(),
			type,
			required,
			options:
				type === "select"
					? optionsRaw
							.split(",")
							.map((s) => s.trim())
							.filter(Boolean)
					: undefined,
		};
		onChange([...questions, item]);
		setText("");
		setOptionsRaw("");
		setRequired(false);
	};

	return (
		<div className={styles.questionBox}>
			{questions.map((q) => (
				<div key={q.id} className={styles.questionRow}>
					<span>
						<strong>{q.question}</strong>
						{q.required && <span className={styles.req}>*</span>} · {q.type}
					</span>
					<button
						type="button"
						className={styles.iconBtnDanger}
						onClick={() => onChange(questions.filter((x) => x.id !== q.id))}
					>
						<X size={14} />
					</button>
				</div>
			))}

			<div className={styles.inlineRow}>
				<input
					className={styles.input}
					value={text}
					onChange={(e) => setText(e.target.value)}
					placeholder="Treść pytania..."
				/>
				<select
					className={styles.select}
					value={type}
					onChange={(e) => setType(e.target.value as FormQuestion["type"])}
				>
					<option value="text">Tekst</option>
					<option value="number">Liczba</option>
					<option value="textarea">Dłuższy tekst</option>
					<option value="select">Wybór</option>
					<option value="checkbox">Checkbox</option>
				</select>
				<button
					type="button"
					className={`${styles.btn} ${styles.btnSecondary}`}
					onClick={addQuestion}
				>
					<Plus size={14} /> Dodaj
				</button>
			</div>

			{type === "select" && (
				<input
					className={styles.input}
					value={optionsRaw}
					onChange={(e) => setOptionsRaw(e.target.value)}
					placeholder="Opcje oddzielone przecinkami..."
				/>
			)}

			<label className={styles.checkboxLabel}>
				<input
					type="checkbox"
					checked={required}
					onChange={(e) => setRequired(e.target.checked)}
				/>
				Pytanie wymagane
			</label>
		</div>
	);
}

function VacancyFormModal({
	isOpen,
	vacancy,
	currentUser,
	teams,
	members,
	onClose,
	onSave,
}: {
	isOpen: boolean;
	vacancy: Vacancy | null;
	currentUser: User;
	teams: string[];
	members: { id: string; name: string; email: string }[];
	onClose: () => void;
	onSave: (v: Vacancy) => Promise<void>;
}) {
	const isEdit = Boolean(vacancy);
	const [form, setForm] = useState<Partial<Vacancy>>({});
	const [respInput, setRespInput] = useState("");
	const [reqInput, setReqInput] = useState("");
	const [niceInput, setNiceInput] = useState("");
	const [attachments, setAttachments] = useState<Attachment[]>([]);
	const [saving, setSaving] = useState(false);

	useEffect(() => {
		if (!isOpen) return;
		const contactName =
			vacancy?.contactPerson?.name || currentUser.name || "Admin";
		setForm({
			title: vacancy?.title ?? "",
			icon: vacancy?.icon ?? "Briefcase",
			description: vacancy?.description ?? "",
			responsibilities: vacancy?.responsibilities ?? [],
			requirements: vacancy?.requirements ?? [],
			niceToHave: vacancy?.niceToHave ?? [],
			team: vacancy?.team ?? teams[0] ?? "",
			teamId: vacancy?.teamId ?? "",
			pillar: vacancy?.pillar ?? "",
			status: vacancy?.status ?? "active",
			contactPerson: {
				name: contactName,
				email: vacancy?.contactPerson?.email || generateEmail(contactName),
				phone: vacancy?.contactPerson?.phone || "",
			},
			recruitment: {
				type: vacancy?.recruitment?.type ?? "internal",
				deadline: vacancy?.recruitment?.deadline
					? new Date(vacancy.recruitment.deadline).toISOString().slice(0, 16)
					: "",
				formUrl: vacancy?.recruitment?.formUrl ?? "",
				messengerContact: vacancy?.recruitment?.messengerContact ?? "",
				questions: vacancy?.recruitment?.questions ?? [],
			},
		});
		setAttachments(vacancy?.attachments ?? []);
	}, [isOpen, vacancy, currentUser.name, teams]);

	if (!isOpen) return null;

	const addTag = (
		key: "responsibilities" | "requirements" | "niceToHave",
		value: string,
		clear: (v: string) => void,
	) => {
		const trimmed = value.trim();
		if (!trimmed) return;
		const current = form[key] || [];
		if (!current.includes(trimmed)) {
			setForm((p) => ({ ...p, [key]: [...current, trimmed] }));
		}
		clear("");
	};

	const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
		const file = e.target.files?.[0];
		if (!file) return;
		if (file.size > 10 * 1024 * 1024) {
			toast.error("Maksymalny rozmiar pliku to 10 MB");
			return;
		}
		setAttachments((prev) => [
			...prev,
			{
				id: `att-${Date.now()}`,
				name: file.name,
				size: file.size,
				type: file.type,
				url: URL.createObjectURL(file),
				uploadedAt: new Date().toISOString().split("T")[0],
			},
		]);
		e.target.value = "";
	};

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		if (
			!form.title?.trim() ||
			!form.description?.trim() ||
			!form.team?.trim()
		) {
			toast.error("Uzupełnij tytuł, opis i zespół");
			return;
		}
		setSaving(true);
		try {
			const now = new Date().toISOString().split("T")[0];
			const payload: Vacancy = {
				id: vacancy?.id ?? `vacancy-${Date.now()}`,
				title: form.title.trim(),
				icon: form.icon || "Briefcase",
				description: form.description.trim(),
				responsibilities: form.responsibilities || [],
				requirements: form.requirements || [],
				niceToHave: form.niceToHave || [],
				team: form.team.trim(),
				teamId:
					form.teamId ||
					form.team
						.toLowerCase()
						.replace(/[^a-z0-9]+/g, "-")
						.replace(/^-|-$/g, ""),
				pillar: form.pillar?.trim() || "",
				status: (form.status as VacancyStatus) || "active",
				contactPerson: {
					name: form.contactPerson?.name?.trim() || currentUser.name,
					email: form.contactPerson?.email?.trim() || "",
					phone: form.contactPerson?.phone?.trim() || "",
				},
				createdAt: vacancy?.createdAt || now,
				applicants: vacancy?.applicants || [],
				filledBy: vacancy?.filledBy,
				attachments,
				recruitment: {
					type: form.recruitment?.type || "internal",
					deadline: form.recruitment?.deadline
						? new Date(form.recruitment.deadline).toISOString()
						: "",
					formUrl: form.recruitment?.formUrl || "",
					messengerContact: form.recruitment?.messengerContact || "",
					questions: form.recruitment?.questions || [],
				},
			};
			await onSave(payload);
			onClose();
		} finally {
			setSaving(false);
		}
	};

	return (
		<div className={styles.modalOverlay} onClick={onClose}>
			<div className={styles.modal} onClick={(e) => e.stopPropagation()}>
				<div className={styles.modalHeader}>
					<div className={styles.modalTitleWrap}>
						<Briefcase size={18} />
						<h2 className={styles.modalTitle}>
							{isEdit ? "Edytuj wakat" : "Dodaj nowy wakat"}
						</h2>
					</div>
					<button
						type="button"
						className={styles.modalClose}
						onClick={onClose}
						aria-label="Zamknij"
					>
						<X size={18} />
					</button>
				</div>

				<form onSubmit={handleSubmit} className={styles.modalForm}>
					<div className={styles.modalBody}>
						<div className={styles.row2}>
							<div className={styles.field}>
								<label className={styles.label}>Nazwa stanowiska *</label>
								<input
									className={styles.input}
									required
									value={form.title || ""}
									onChange={(e) => setForm({ ...form, title: e.target.value })}
								/>
							</div>

							<div className={styles.field}>
								<label className={styles.label}>Ikona</label>
								<select
									className={styles.select}
									value={form.icon || "Briefcase"}
									onChange={(e) => setForm({ ...form, icon: e.target.value })}
								>
									{ICON_GROUPS.map((g) => (
										<optgroup key={g.label} label={g.label}>
											{g.icons.map((ic) => (
												<option key={ic} value={ic}>
													{ICON_LABELS[ic]}
												</option>
											))}
										</optgroup>
									))}
								</select>
							</div>
						</div>

						<div className={styles.field}>
							<label className={styles.label}>Opis stanowiska *</label>
							<textarea
								className={styles.textarea}
								required
								rows={3}
								value={form.description || ""}
								onChange={(e) =>
									setForm({ ...form, description: e.target.value })
								}
							/>
						</div>

						<div className={styles.row2}>
							<div className={styles.field}>
								<label className={styles.label}>Zespół *</label>
								<select
									className={styles.select}
									value={form.team || ""}
									onChange={(e) => setForm({ ...form, team: e.target.value })}
								>
									<option value="">Wybierz zespół...</option>
									{teams.map((t) => (
										<option key={t} value={t}>
											{t}
										</option>
									))}
									<option value="Inny">Inny</option>
								</select>
							</div>

							<div className={styles.field}>
								<label className={styles.label}>Status</label>
								<select
									className={styles.select}
									value={form.status || "active"}
									onChange={(e) =>
										setForm({
											...form,
											status: e.target.value as VacancyStatus,
										})
									}
								>
									<option value="active">Aktywny</option>
									<option value="recruiting">W trakcie rekrutacji</option>
									<option value="filled">Obsadzony</option>
								</select>
							</div>
						</div>

						<div className={styles.row2}>
							<div className={styles.field}>
								<label className={styles.label}>Osoba kontaktowa *</label>
								<input
									className={styles.input}
									list="vacancy-members"
									required
									value={form.contactPerson?.name || ""}
									onChange={(e) => {
										const name = e.target.value;
										const found = members.find((m) => m.name === name);
										setForm({
											...form,
											contactPerson: {
												name,
												email: found?.email || generateEmail(name),
												phone: form.contactPerson?.phone || "",
											},
										});
									}}
								/>
								<datalist id="vacancy-members">
									{members.map((m) => (
										<option key={m.id} value={m.name} />
									))}
								</datalist>
							</div>

							<div className={styles.field}>
								<label className={styles.label}>Email kontaktowy *</label>
								<input
									className={styles.input}
									type="email"
									required
									value={form.contactPerson?.email || ""}
									onChange={(e) =>
										setForm({
											...form,
											contactPerson: {
												name: form.contactPerson?.name || "",
												email: e.target.value,
												phone: form.contactPerson?.phone || "",
											},
										})
									}
								/>
							</div>
						</div>

						{(
							[
								["responsibilities", "Obowiązki", respInput, setRespInput],
								["requirements", "Wymagania", reqInput, setReqInput],
								["niceToHave", "Mile widziane", niceInput, setNiceInput],
							] as const
						).map(([key, label, val, setVal]) => (
							<div key={key} className={styles.field}>
								<label className={styles.label}>{label}</label>
								<div className={styles.inlineRow}>
									<input
										className={styles.input}
										value={val}
										onChange={(e) => setVal(e.target.value)}
										placeholder={`Dodaj pozycję (${label.toLowerCase()})...`}
										onKeyDown={(e) => {
											if (e.key === "Enter") {
												e.preventDefault();
												addTag(key, val, setVal);
											}
										}}
									/>
									<button
										type="button"
										className={`${styles.btn} ${styles.btnSecondary}`}
										onClick={() => addTag(key, val, setVal)}
									>
										Dodaj
									</button>
								</div>
								<div className={styles.chips}>
									{(form[key] || []).map((item) => (
										<span key={item} className={styles.chip}>
											{item}
											<button
												type="button"
												onClick={() =>
													setForm((p) => ({
														...p,
														[key]: (p[key] || []).filter((x) => x !== item),
													}))
												}
											>
												<X size={12} />
											</button>
										</span>
									))}
								</div>
							</div>
						))}

						<div className={styles.row2}>
							<div className={styles.field}>
								<label className={styles.label}>Typ rekrutacji</label>
								<select
									className={styles.select}
									value={form.recruitment?.type || "internal"}
									onChange={(e) =>
										setForm({
											...form,
											recruitment: {
												...form.recruitment!,
												type: e.target.value as RecruitmentType,
											},
										})
									}
								>
									<option value="internal">Formularz na stronie</option>
									<option value="form">Link do formularza</option>
									<option value="messenger">Messenger</option>
								</select>
							</div>

							<div className={styles.field}>
								<label className={styles.label}>Termin zgłoszeń</label>
								<input
									className={styles.input}
									type="datetime-local"
									value={form.recruitment?.deadline || ""}
									onChange={(e) =>
										setForm({
											...form,
											recruitment: {
												...form.recruitment!,
												deadline: e.target.value,
											},
										})
									}
								/>
							</div>
						</div>

						{form.recruitment?.type === "form" && (
							<div className={styles.field}>
								<label className={styles.label}>Link do formularza</label>
								<input
									className={styles.input}
									type="url"
									value={form.recruitment.formUrl || ""}
									onChange={(e) =>
										setForm({
											...form,
											recruitment: {
												...form.recruitment!,
												formUrl: e.target.value,
											},
										})
									}
								/>
							</div>
						)}

						{form.recruitment?.type === "messenger" && (
							<div className={styles.field}>
								<label className={styles.label}>Kontakt na Messengerze</label>
								<input
									className={styles.input}
									value={form.recruitment.messengerContact || ""}
									onChange={(e) =>
										setForm({
											...form,
											recruitment: {
												...form.recruitment!,
												messengerContact: e.target.value,
											},
										})
									}
								/>
							</div>
						)}

						{form.recruitment?.type === "internal" && (
							<div className={styles.field}>
								<label className={styles.label}>Pytania rekrutacyjne</label>
								<QuestionEditor
									questions={form.recruitment.questions || []}
									onChange={(next) =>
										setForm({
											...form,
											recruitment: {
												...form.recruitment!,
												questions: next,
											},
										})
									}
								/>
							</div>
						)}

						<div className={styles.field}>
							<label className={styles.label}>Załączniki</label>
							<input type="file" onChange={handleFile} />
							{attachments.length > 0 && (
								<div className={styles.attachmentsList}>
									{attachments.map((f) => (
										<div key={f.id} className={styles.attachmentRow}>
											<FileText size={15} />
											<span className={styles.attachmentName}>{f.name}</span>
											<button
												type="button"
												className={styles.iconBtnDanger}
												onClick={() => {
													URL.revokeObjectURL(f.url);
													setAttachments((prev) =>
														prev.filter((x) => x.id !== f.id),
													);
												}}
											>
												<X size={13} />
											</button>
										</div>
									))}
								</div>
							)}
						</div>
					</div>

					<div className={styles.modalFooter}>
						<button
							type="button"
							className={`${styles.btn} ${styles.btnSecondary}`}
							onClick={onClose}
							disabled={saving}
						>
							Anuluj
						</button>
						<button
							type="submit"
							className={`${styles.btn} ${styles.btnPrimary}`}
							disabled={saving}
						>
							{saving
								? "Zapisywanie..."
								: isEdit
									? "Zapisz zmiany"
									: "Dodaj wakat"}
						</button>
					</div>
				</form>
			</div>
		</div>
	);
}

export default function Vacancies({ title }: { title?: string }) {
	const [vacancies, setVacancies] = useState<Vacancy[]>([]);
	const [applications, setApplications] = useState<Application[]>([]);
	const [members, setMembers] = useState<
		{ id: string; name: string; email: string }[]
	>([]);
	const [teams, setTeams] = useState<string[]>([]);
	const [loading, setLoading] = useState(true);
	const [refreshing, setRefreshing] = useState(false);

	const [searchTerm, setSearchTerm] = useState("");
	const [selectedTeam, setSelectedTeam] = useState("all");
	const [selectedStatus, setSelectedStatus] = useState<"all" | VacancyStatus>(
		"all",
	);
	const [viewMode, setViewMode] = useState<"grid" | "list">("grid");

	const [selectedVacancy, setSelectedVacancy] = useState<Vacancy | null>(null);
	const [isDetailOpen, setIsDetailOpen] = useState(false);
	const [editingVacancy, setEditingVacancy] = useState<Vacancy | null>(null);
	const [isFormOpen, setIsFormOpen] = useState(false);
	const [applyingVacancy, setApplyingVacancy] = useState<Vacancy | null>(null);
	const [isApplyOpen, setIsApplyOpen] = useState(false);
	const [appliedStatuses, setAppliedStatuses] = useState<
		Record<string, boolean>
	>({});

	const [deleteTarget, setDeleteTarget] = useState<Vacancy | null>(null);

	const [currentUser, setCurrentUser] = useState<User>({
		id: "",
		name: "",
		email: "",
		role: "member",
		teamId: "",
	});

	const canManage =
		currentUser.role === "admin" ||
		currentUser.role === "board" ||
		currentUser.role === "coordinator";

	const fetchData = useCallback(async (isRefresh = false) => {
		try {
			if (isRefresh) setRefreshing(true);
			else setLoading(true);

			const headers = authHeaders();
			const [userRes, teamsRes, membersRes, vacanciesRes] = await Promise.all([
				fetch("/api/profile", { headers }).catch(() => null),
				fetch("/api/teams", { headers }).catch(() => null),
				fetch("/api/members", { headers }).catch(() => null),
				fetch("/api/vacancies", { headers }),
			]);

			if (userRes?.ok) {
				const u = await userRes.json();
				setCurrentUser({
					id: u.id?.toString() || "",
					name:
						`${u.firstName || ""} ${u.lastName || ""}`.trim() || "Użytkownik",
					email: u.email || "",
					role: u.role || "member",
					teamId: u.teamId || "",
				});
			}

			if (teamsRes?.ok) {
				const tData = await teamsRes.json();
				setTeams(
					(Array.isArray(tData) ? tData : [])
						.map((t: any) => t.name || t)
						.sort(),
				);
			}

			if (membersRes?.ok) {
				const mData = await membersRes.json();
				setMembers(
					(Array.isArray(mData) ? mData : []).map((u: any) => ({
						id: u.id?.toString() || "",
						name:
							`${u.first_name || ""} ${u.last_name || ""}`.trim() ||
							u.email ||
							"Nieznany",
						email: u.email || "",
					})),
				);
			}

			if (vacanciesRes.ok) {
				const vData = await vacanciesRes.json();
				const parseList = (raw: any): string[] => {
					if (Array.isArray(raw)) return raw;
					if (typeof raw === "string") {
						try {
							const p = JSON.parse(raw);
							return Array.isArray(p) ? p : [];
						} catch {
							return [];
						}
					}
					return [];
				};

				const mapped: Vacancy[] = (Array.isArray(vData) ? vData : []).map(
					(v: any) => ({
						id: v.id?.toString() || `vacancy-${Date.now()}`,
						title: v.title || "",
						icon: v.icon || "Briefcase",
						description: v.description || "",
						responsibilities: parseList(v.responsibilities),
						requirements: parseList(v.requirements),
						niceToHave: parseList(v.nice_to_have),
						team: v.team || "",
						teamId: v.team_id || "",
						pillar: v.pillar || "",
						contactPerson: {
							name:
								v.contact_person?.name ||
								v.recruitment_messenger_contact ||
								"Admin",
							email: v.contact_person?.email || "",
							phone: v.contact_person?.phone || "",
						},
						createdAt:
							v.created_at ||
							v.createdAt ||
							new Date().toISOString().split("T")[0],
						status: (v.status as VacancyStatus) || "active",
						applicants: v.applicants || [],
						filledBy: v.filled_by || v.filledBy,
						attachments: v.attachments || [],
						recruitment: {
							type: v.recruitment_type || v.recruitment?.type || "internal",
							formUrl: v.recruitment_form_url || v.recruitment?.formUrl,
							messengerContact:
								v.recruitment_messenger_contact ||
								v.recruitment?.messengerContact,
							questions: parseList(
								v.questions || v.recruitment?.questions,
							) as any,
							deadline: v.recruitment_deadline || v.recruitment?.deadline || "",
						},
					}),
				);
				setVacancies(mapped);
			}
		} catch (err) {
			logger.error("[Vacancies] Błąd pobierania:", err);
			toast.error("Nie udało się pobrać wakatów");
		} finally {
			setLoading(false);
			setRefreshing(false);
		}
	}, []);

	useEffect(() => {
		fetchData(false);
	}, [fetchData]);

	useEffect(() => {
		if (!vacancies.length || !currentUser.id) return;
		let cancelled = false;
		(async () => {
			const next: Record<string, boolean> = {};
			for (const v of vacancies) {
				try {
					const res = await fetch(`/api/vacancies/${v.id}/check-application`, {
						headers: authHeaders(),
					});
					if (res.ok) {
						const d = await res.json();
						next[v.id] = Boolean(d.hasApplied);
					}
				} catch {
					next[v.id] = false;
				}
			}
			if (!cancelled) setAppliedStatuses(next);
		})();
		return () => {
			cancelled = true;
		};
	}, [vacancies, currentUser.id]);

	const stats = useMemo(() => {
		return {
			active: vacancies.filter((v) => v.status === "active").length,
			recruiting: vacancies.filter((v) => v.status === "recruiting").length,
			filled: vacancies.filter((v) => v.status === "filled").length,
		};
	}, [vacancies]);

	const filteredVacancies = useMemo(() => {
		const q = searchTerm.trim().toLowerCase();
		const order: Record<VacancyStatus, number> = {
			active: 0,
			recruiting: 1,
			filled: 2,
		};
		return vacancies
			.filter((v) => {
				if (selectedTeam !== "all" && v.team !== selectedTeam) return false;
				if (selectedStatus !== "all" && v.status !== selectedStatus)
					return false;
				if (!q) return true;
				return (
					v.title.toLowerCase().includes(q) ||
					v.description.toLowerCase().includes(q) ||
					v.team.toLowerCase().includes(q) ||
					v.responsibilities.some((r) => r.toLowerCase().includes(q)) ||
					v.requirements.some((r) => r.toLowerCase().includes(q))
				);
			})
			.sort((a, b) => {
				const diff = order[a.status] - order[b.status];
				return diff !== 0
					? diff
					: new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
			});
	}, [vacancies, searchTerm, selectedTeam, selectedStatus]);

	const handleSubmitApplication = async (
		vacancy: Vacancy,
		answers: Record<string, string>,
		message: string,
	) => {
		const app: Application = {
			id: `app-${crypto.randomUUID()}`,
			vacancyId: vacancy.id,
			userId: currentUser.id,
			userName: currentUser.name,
			userEmail: currentUser.email || "czlonek@silamlodych.pl",
			message: message.trim() || undefined,
			appliedAt: new Date().toISOString().split("T")[0],
			status: "pending",
			answers,
		};
		setApplications((prev) => [...prev, app]);
		setAppliedStatuses((prev) => ({ ...prev, [vacancy.id]: true }));
		setVacancies((prev) =>
			prev.map((v) =>
				v.id === vacancy.id
					? { ...v, applicants: [...(v.applicants || []), currentUser.id] }
					: v,
			),
		);

		try {
			await fetch(`/api/vacancies/${vacancy.id}/apply`, {
				method: "POST",
				headers: { ...authHeaders(), "Content-Type": "application/json" },
				body: JSON.stringify({ message: message.trim() || "", answers }),
			});
		} catch (err) {
			logger.warn("[Vacancies] Zapisano zgłoszenie lokalnie:", err);
		}
		toast.success(`Zgłoszono kandydaturę na „${vacancy.title}”`);
	};

	const handleSaveVacancy = async (vacancy: Vacancy) => {
		const exists = vacancies.some((v) => v.id === vacancy.id);
		setVacancies((prev) =>
			exists
				? prev.map((v) => (v.id === vacancy.id ? vacancy : v))
				: [vacancy, ...prev],
		);
		try {
			await fetch(exists ? `/api/vacancies/${vacancy.id}` : "/api/vacancies", {
				method: exists ? "PUT" : "POST",
				headers: { ...authHeaders(), "Content-Type": "application/json" },
				body: JSON.stringify({
					title: vacancy.title,
					icon: vacancy.icon,
					description: vacancy.description,
					responsibilities: JSON.stringify(vacancy.responsibilities),
					requirements: JSON.stringify(vacancy.requirements),
					nice_to_have: JSON.stringify(vacancy.niceToHave || []),
					team: vacancy.team,
					team_id: vacancy.teamId,
					pillar: vacancy.pillar || "",
					status: vacancy.status,
					recruitment_type: vacancy.recruitment.type,
					recruitment_deadline: vacancy.recruitment.deadline,
					recruitment_form_url: vacancy.recruitment.formUrl || "",
					recruitment_messenger_contact:
						vacancy.recruitment.messengerContact || "",
					questions: vacancy.recruitment.questions || [],
				}),
			});
		} catch (err) {
			logger.warn("[Vacancies] Zapisano wakat lokalnie:", err);
		}
		toast.success(exists ? "Zaktualizowano wakat" : "Dodano wakat");
	};

	const confirmDelete = async () => {
		if (!deleteTarget) return;
		const target = deleteTarget;
		setDeleteTarget(null);
		setVacancies((prev) => prev.filter((v) => v.id !== target.id));
		try {
			await fetch(`/api/vacancies/${target.id}`, {
				method: "DELETE",
				headers: authHeaders(),
			});
		} catch (err) {
			logger.warn("[Vacancies] Usunięto wakat lokalnie:", err);
		}
		toast.success(`Usunięto wakat „${target.title}”`);
	};

	if (loading) {
		return (
			<div className={styles.page}>
				<div className={styles.empty}>
					<div className={styles.spinner} />
					<span>Ładowanie wakatów...</span>
				</div>
			</div>
		);
	}

	return (
		<div className={styles.page}>
			<header className={styles.header}>
				<div className={styles.titleBlock}>
					<h1 className={styles.title}>
						{title ?? "Wolne stanowiska w Sile Młodych"}
					</h1>
					<p className={styles.subtitle}>
						Aktualne funkcje i rekrutacje w zespołach.
					</p>
				</div>

				<div className={styles.headerActions}>
					<button
						type="button"
						className={`${styles.btn} ${styles.btnGhost}`}
						onClick={() => fetchData(true)}
						disabled={refreshing}
					>
						<RefreshCw
							size={15}
							className={refreshing ? styles.spinIcon : undefined}
						/>
						Odśwież
					</button>
					{canManage && (
						<button
							type="button"
							className={`${styles.btn} ${styles.btnPrimary}`}
							onClick={() => {
								setEditingVacancy(null);
								setIsFormOpen(true);
							}}
						>
							<Plus size={16} />
							Dodaj wakat
						</button>
					)}
				</div>
			</header>

			<div className={styles.metaStrip}>
				<span>
					Wszystkie: <strong>{vacancies.length}</strong>
				</span>
				<span className={styles.dot} aria-hidden="true" />
				<span>
					Aktywne: <strong>{stats.active}</strong>
				</span>
				<span className={styles.dot} aria-hidden="true" />
				<span>
					W rekrutacji: <strong>{stats.recruiting}</strong>
				</span>
				<span className={styles.dot} aria-hidden="true" />
				<span>
					Obsadzone: <strong>{stats.filled}</strong>
				</span>
			</div>

			<section className={styles.panel}>
				<div className={styles.tabsBar}>
					<div className={styles.tabs} role="tablist">
						{(
							[
								["all", "Wszystkie", vacancies.length],
								["active", "Aktywne", stats.active],
								["recruiting", "W rekrutacji", stats.recruiting],
								["filled", "Obsadzone", stats.filled],
							] as const
						).map(([key, label, count]) => (
							<button
								key={key}
								type="button"
								role="tab"
								aria-selected={selectedStatus === key}
								onClick={() => setSelectedStatus(key)}
								className={`${styles.tabBtn} ${
									selectedStatus === key ? styles.tabBtnActive : ""
								}`}
							>
								{label}
								<span className={styles.countPill}>{count}</span>
							</button>
						))}
					</div>

					<div className={styles.viewSwitch}>
						<button
							type="button"
							className={`${styles.viewBtn} ${
								viewMode === "grid" ? styles.viewBtnActive : ""
							}`}
							onClick={() => setViewMode("grid")}
							title="Siatka"
						>
							<Grid size={15} />
							Siatka
						</button>
						<button
							type="button"
							className={`${styles.viewBtn} ${
								viewMode === "list" ? styles.viewBtnActive : ""
							}`}
							onClick={() => setViewMode("list")}
							title="Lista"
						>
							<List size={15} />
							Lista
						</button>
					</div>
				</div>

				<div className={styles.toolbar}>
					<div className={styles.searchBox}>
						<Search size={16} className={styles.searchIcon} />
						<input
							className={styles.searchInput}
							value={searchTerm}
							onChange={(e) => setSearchTerm(e.target.value)}
							placeholder="Szukaj wakatów, zespołów, wymagań..."
						/>
						{searchTerm && (
							<button
								type="button"
								className={styles.searchClear}
								onClick={() => setSearchTerm("")}
								aria-label="Wyczyść wyszukiwanie"
							>
								<X size={14} />
							</button>
						)}
					</div>

					<select
						className={styles.select}
						value={selectedTeam}
						onChange={(e) => setSelectedTeam(e.target.value)}
					>
						<option value="all">Wszystkie zespoły</option>
						{teams.map((t) => (
							<option key={t} value={t}>
								{t}
							</option>
						))}
					</select>

					{(searchTerm ||
						selectedTeam !== "all" ||
						selectedStatus !== "all") && (
						<button
							type="button"
							className={`${styles.btn} ${styles.btnGhost} ${styles.btnSm}`}
							onClick={() => {
								setSearchTerm("");
								setSelectedTeam("all");
								setSelectedStatus("all");
							}}
						>
							Resetuj
						</button>
					)}
				</div>

				{filteredVacancies.length === 0 ? (
					<div className={styles.empty}>
						<Briefcase size={28} strokeWidth={1.6} />
						<h3>Brak wakatów</h3>
						<p>
							{searchTerm || selectedTeam !== "all" || selectedStatus !== "all"
								? "Nie znaleziono wakatów spełniających kryteria."
								: "Nie dodano jeszcze żadnych wakatów."}
						</p>
						{canManage && vacancies.length === 0 && (
							<button
								type="button"
								className={`${styles.btn} ${styles.btnPrimary}`}
								onClick={() => {
									setEditingVacancy(null);
									setIsFormOpen(true);
								}}
							>
								<Plus size={16} />
								Dodaj pierwszy wakat
							</button>
						)}
					</div>
				) : (
					<div
						className={`${viewMode === "list" ? styles.list : styles.grid} ${
							viewMode === "grid" && filteredVacancies.length === 1
								? styles.gridSingle
								: ""
						}`}
					>
						{filteredVacancies.map((vacancy) => (
							<VacancyCard
								key={vacancy.id}
								vacancy={vacancy}
								canManage={canManage}
								viewMode={viewMode}
								hasApplied={Boolean(appliedStatuses[vacancy.id])}
								onView={(v) => {
									setSelectedVacancy(v);
									setIsDetailOpen(true);
								}}
								onEdit={(v) => {
									setEditingVacancy(v);
									setIsFormOpen(true);
								}}
								onDelete={(v) => setDeleteTarget(v)}
								onApply={(v) => {
									setApplyingVacancy(v);
									setIsApplyOpen(true);
								}}
							/>
						))}
					</div>
				)}
			</section>

			<VacancyDetailModal
				isOpen={isDetailOpen}
				vacancy={selectedVacancy}
				canManage={canManage}
				hasApplied={
					selectedVacancy ? Boolean(appliedStatuses[selectedVacancy.id]) : false
				}
				applications={applications}
				onClose={() => {
					setIsDetailOpen(false);
					setSelectedVacancy(null);
				}}
				onOpenApply={(v) => {
					setApplyingVacancy(v);
					setIsApplyOpen(true);
				}}
				onApplicationDecision={(appId, status) => {
					setApplications((prev) =>
						prev.map((a) => (a.id === appId ? { ...a, status } : a)),
					);
					toast.success(
						status === "accepted"
							? "Zaakceptowano zgłoszenie"
							: "Odrzucono zgłoszenie",
					);
				}}
			/>

			<VacancyFormModal
				isOpen={isFormOpen}
				vacancy={editingVacancy}
				currentUser={currentUser}
				teams={teams}
				members={members}
				onClose={() => {
					setIsFormOpen(false);
					setEditingVacancy(null);
				}}
				onSave={handleSaveVacancy}
			/>

			<ApplyModal
				isOpen={isApplyOpen}
				vacancy={applyingVacancy}
				onClose={() => {
					setIsApplyOpen(false);
					setApplyingVacancy(null);
				}}
				onSubmit={handleSubmitApplication}
			/>

			<ConfirmDialog
				isOpen={Boolean(deleteTarget)}
				title="Potwierdź usunięcie"
				message={`Czy na pewno chcesz usunąć wakat „${deleteTarget?.title ?? ""}”? Tej operacji nie można cofnąć.`}
				confirmText="Usuń"
				cancelText="Anuluj"
				onConfirm={confirmDelete}
				onCancel={() => setDeleteTarget(null)}
			/>
		</div>
	);
}
