import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FaFacebook, FaInstagram, FaTiktok, FaYoutube } from "react-icons/fa";
import toast from "react-hot-toast";
import {
	AlertCircle,
	Briefcase,
	Calendar,
	Camera,
	Clock,
	Edit,
	FileText,
	Image as ImageIcon,
	Mail,
	MapPin,
	Phone,
	Plus,
	RefreshCw,
	Search,
	Star,
	Tag,
	Trash2,
	User,
	Users,
	Video as VideoIcon,
	X,
} from "lucide-react";
import { ConfirmDialog } from "../../components/common/ConfirmDialog";
import { logger } from "@/utils/logger";
import styles from "./SocialMedia.module.css";

type SocialRole =
	| "instagram"
	| "tiktok"
	| "manager"
	| "graphic"
	| "editor"
	| "photographer"
	| "content_creator";

type Platform = "instagram" | "tiktok" | "facebook" | "youtube";
type ContentType = "reel" | "post" | "story" | "graphic" | "video";
type PublicationStatus =
	| "idea"
	| "preparation"
	| "editing"
	| "approval"
	| "scheduled"
	| "published";
type TaskStatus = "pending" | "in_progress" | "done";
type MaterialStage = "ideas" | "recording" | "editing" | "approval" | "ready";
type SectionKey =
	| "team"
	| "creators"
	| "materials"
	| "publications"
	| "tasks"
	| "contacts"
	| "greenscreen"
	| "onboarding";

interface SimpleUser {
	id: string;
	name?: string;
	email?: string;
	role?: string;
}

interface TeamMember {
	id: string;
	user_id: string;
	firstName: string;
	lastName: string;
	role: SocialRole;
	avatar?: string;
	email: string;
	phone?: string;
	province: string;
	team: string;
	joinDate: string;
	status: "active" | "trial" | "mentor" | "vacation";
}

interface ContentCreator {
	id: string;
	firstName: string;
	lastName: string;
	province: string;
	team: string;
	availability: string;
	experience: "none" | "beginner" | "intermediate" | "advanced";
	topics: string[];
	email: string;
	phone?: string;
	active: boolean;
}

interface Publication {
	id: string;
	title: string;
	platform: Platform;
	type: ContentType;
	responsible: string;
	dueDate: string;
	status: PublicationStatus;
	description?: string;
	createdAt: string;
	updatedAt?: string;
}

interface Material {
	id: string;
	name: string;
	description: string;
	responsible: string;
	deadline: string;
	priority: "low" | "medium" | "high";
	stage: MaterialStage;
	createdAt: string;
}

interface Task {
	id: string;
	name: string;
	responsible: string;
	deadline: string;
	status: TaskStatus;
	description?: string;
	createdAt: string;
}

interface MediaContact {
	id: string;
	name: string;
	channel: string;
	responsible: string;
	email?: string;
	phone?: string;
	notes?: string;
	createdAt: string;
}

interface GreenScreenEntry {
	id: string;
	userId: string;
	firstName: string;
	lastName: string;
	email: string;
	province?: string;
	team?: string;
	photo_url: string | null;
	taken_at: string | null;
	notes: string | null;
	created_at: string;
}

interface OnboardingContact {
	id: string;
	userId: string;
	userName: string;
	email: string;
	phone?: string;
	province: string;
	salaContacts: string[];
	mpContacts: string[];
	institutionContacts: string[];
	otherContacts: string[];
	developmentAreas: string[];
	skills: string[];
	experience: string;
	availability: string;
	description: string;
}

interface MemberFormData {
	user_id: string;
	role: SocialRole;
}

interface CreatorFormData {
	user_id: string;
	availability: string;
	experience: "none" | "beginner" | "intermediate" | "advanced";
}

interface MaterialFormData {
	name: string;
	description: string;
	responsible_id: string;
	deadline: string;
	priority: "low" | "medium" | "high";
	stage: MaterialStage;
}

interface PublicationFormData {
	title: string;
	platform: Platform;
	type: ContentType;
	responsible_id: string;
	due_date: string;
	status: PublicationStatus;
	description: string;
}

interface TaskFormData {
	name: string;
	description: string;
	responsible_id: string;
	deadline: string;
	status: TaskStatus;
}

interface ContactFormData {
	name: string;
	channel: string;
	responsible_id: string;
	email: string;
	phone: string;
	notes: string;
}

const ROLE_ICONS: Record<SocialRole, React.ReactNode> = {
	instagram: <FaInstagram size={15} />,
	tiktok: <FaTiktok size={15} />,
	manager: <Users size={15} />,
	graphic: <ImageIcon size={15} />,
	editor: <VideoIcon size={15} />,
	photographer: <Camera size={15} />,
	content_creator: <FileText size={15} />,
};

const ROLE_LABELS: Record<SocialRole, string> = {
	instagram: "Opiekun Instagrama",
	tiktok: "Opiekun TikToka",
	manager: "Social Media Manager",
	graphic: "Grafik",
	editor: "Montażysta",
	photographer: "Fotograf",
	content_creator: "Twórca treści",
};

const PLATFORM_LABELS: Record<Platform, string> = {
	instagram: "Instagram",
	tiktok: "TikTok",
	facebook: "Facebook",
	youtube: "YouTube",
};

const PLATFORM_ICONS: Record<Platform, React.ReactNode> = {
	instagram: <FaInstagram size={14} />,
	tiktok: <FaTiktok size={14} />,
	facebook: <FaFacebook size={14} />,
	youtube: <FaYoutube size={14} />,
};

const CONTENT_TYPE_LABELS: Record<ContentType, string> = {
	reel: "Rolka",
	post: "Post",
	story: "Relacja",
	graphic: "Grafika",
	video: "Film",
};

const STATUS_LABELS: Record<PublicationStatus, string> = {
	idea: "Pomysł",
	preparation: "W przygotowaniu",
	editing: "W trakcie montażu",
	approval: "Do akceptacji",
	scheduled: "Zaplanowane",
	published: "Opublikowane",
};

const STATUS_CLASSES: Record<PublicationStatus, string> = {
	idea: styles.badgeNeutral,
	preparation: styles.badgeWarn,
	editing: styles.badgeAccent,
	approval: styles.badgeWarn,
	scheduled: styles.badgeAccent,
	published: styles.badgeOk,
};

const STAGE_LABELS: Record<MaterialStage, string> = {
	ideas: "Pomysły",
	recording: "Nagrywanie",
	editing: "Montaż",
	approval: "Akceptacja",
	ready: "Gotowe",
};

const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
	pending: "Do zrobienia",
	in_progress: "W trakcie",
	done: "Zakończone",
};

const EXPERIENCE_LABELS: Record<ContentCreator["experience"], string> = {
	none: "Brak",
	beginner: "Początkujący",
	intermediate: "Średniozaawansowany",
	advanced: "Zaawansowany",
};

const SECTIONS: { key: SectionKey; label: string }[] = [
	{ key: "team", label: "Zespół" },
	{ key: "creators", label: "Twórcy rolek" },
	{ key: "materials", label: "Materiały" },
	{ key: "publications", label: "Publikacje" },
	{ key: "tasks", label: "Zadania" },
	{ key: "contacts", label: "Kontakty SM" },
	{ key: "greenscreen", label: "Green screen" },
	{ key: "onboarding", label: "Kontakty innych" },
];

function getAuthHeaders(): Record<string, string> {
	const token =
		localStorage.getItem("accessToken") ||
		localStorage.getItem("token") ||
		localStorage.getItem("authToken");
	return token
		? { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }
		: { "Content-Type": "application/json" };
}

function initials(first?: string, last?: string): string {
	return `${first?.[0] || ""}${last?.[0] || ""}`.toUpperCase() || "?";
}

function formatDate(value?: string | null): string {
	if (!value) return "Brak daty";
	const d = new Date(value);
	if (Number.isNaN(d.getTime())) return "Brak daty";
	return d.toLocaleDateString("pl-PL", {
		year: "numeric",
		month: "short",
		day: "numeric",
	});
}

interface SearchableUserSelectProps {
	users: SimpleUser[];
	value: string;
	onChange: (userId: string) => void;
	placeholder?: string;
}

function SearchableUserSelect({
	users,
	value,
	onChange,
	placeholder = "Szukaj użytkownika...",
}: SearchableUserSelectProps) {
	const [query, setQuery] = useState("");
	const [open, setOpen] = useState(false);
	const ref = useRef<HTMLDivElement>(null);

	const selected = users.find((u) => u.id === value);
	const filtered = useMemo(() => {
		const q = query.trim().toLowerCase();
		if (!q) return users;
		return users.filter(
			(u) =>
				(u.name || "").toLowerCase().includes(q) ||
				(u.email || "").toLowerCase().includes(q),
		);
	}, [users, query]);

	useEffect(() => {
		const onDocClick = (e: MouseEvent) => {
			if (ref.current && !ref.current.contains(e.target as Node)) {
				setOpen(false);
			}
		};
		document.addEventListener("mousedown", onDocClick);
		return () => document.removeEventListener("mousedown", onDocClick);
	}, []);

	return (
		<div className={styles.combo} ref={ref}>
			<div className={styles.comboInputWrap}>
				<input
					type="text"
					className={styles.input}
					value={selected ? `${selected.name || ""} (${selected.email || ""})` : query}
					placeholder={placeholder}
					onFocus={() => {
						if (!selected) setOpen(true);
					}}
					onChange={(e) => {
						setQuery(e.target.value);
						setOpen(true);
						if (value) onChange("");
					}}
				/>
				{selected && (
					<button
						type="button"
						className={styles.comboClear}
						onClick={() => {
							onChange("");
							setQuery("");
						}}
						aria-label="Wyczyść wybór"
					>
						<X size={14} />
					</button>
				)}
			</div>
			{open && !selected && (
				<div className={styles.comboDropdown}>
					{filtered.length === 0 ? (
						<div className={styles.comboEmpty}>Brak wyników</div>
					) : (
						filtered.map((u) => (
							<button
								key={u.id}
								type="button"
								className={styles.comboItem}
								onClick={() => {
									onChange(u.id);
									setQuery("");
									setOpen(false);
								}}
							>
								<span>
									{u.name} {u.email ? `(${u.email})` : ""}
								</span>
								{u.role && <span className={styles.muted}>{u.role}</span>}
							</button>
						))
					)}
				</div>
			)}
		</div>
	);
}

interface ModalShellProps {
	isOpen: boolean;
	title: string;
	onClose: () => void;
	children: React.ReactNode;
}

function ModalShell({ isOpen, title, onClose, children }: ModalShellProps) {
	if (!isOpen) return null;
	return (
		<div className={styles.modalOverlay} onClick={onClose}>
			<div className={styles.modal} onClick={(e) => e.stopPropagation()}>
				<div className={styles.modalHeader}>
					<h2 className={styles.modalTitle}>{title}</h2>
					<button
						type="button"
						className={styles.modalClose}
						onClick={onClose}
						aria-label="Zamknij"
					>
						<X size={18} />
					</button>
				</div>
				{children}
			</div>
		</div>
	);
}

function MaterialModal({
	isOpen,
	material,
	teamMembers,
	onClose,
	onSave,
}: {
	isOpen: boolean;
	material: Material | null;
	teamMembers: TeamMember[];
	onClose: () => void;
	onSave: (data: MaterialFormData, id?: string) => void;
}) {
	const [form, setForm] = useState<MaterialFormData>({
		name: "",
		description: "",
		responsible_id: "",
		deadline: "",
		priority: "medium",
		stage: "ideas",
	});

	useEffect(() => {
		if (!isOpen) return;
		if (material) {
			const owner = teamMembers.find(
				(m) => `${m.firstName} ${m.lastName}` === material.responsible,
			);
			setForm({
				name: material.name,
				description: material.description || "",
				responsible_id: owner?.user_id || "",
				deadline: material.deadline?.slice(0, 10) || "",
				priority: material.priority,
				stage: material.stage,
			});
		} else {
			setForm({
				name: "",
				description: "",
				responsible_id: "",
				deadline: "",
				priority: "medium",
				stage: "ideas",
			});
		}
	}, [isOpen, material, teamMembers]);

	const handleSubmit = (e: React.FormEvent) => {
		e.preventDefault();
		if (!form.name || !form.responsible_id || !form.deadline) {
			toast.error("Wypełnij wszystkie wymagane pola");
			return;
		}
		onSave(form, material?.id);
		onClose();
	};

	return (
		<ModalShell
			isOpen={isOpen}
			title={material ? "Edytuj materiał" : "Dodaj materiał"}
			onClose={onClose}
		>
			<form onSubmit={handleSubmit} className={styles.modalForm}>
				<div className={styles.modalBody}>
					<div className={styles.field}>
						<label className={styles.label}>Nazwa materiału *</label>
						<input
							className={styles.input}
							value={form.name}
							onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
							required
						/>
					</div>
					<div className={styles.field}>
						<label className={styles.label}>Opis</label>
						<textarea
							className={styles.textarea}
							rows={3}
							value={form.description}
							onChange={(e) =>
								setForm((p) => ({ ...p, description: e.target.value }))
							}
						/>
					</div>
					<div className={styles.field}>
						<label className={styles.label}>Osoba odpowiedzialna *</label>
						<select
							className={styles.select}
							value={form.responsible_id}
							onChange={(e) =>
								setForm((p) => ({ ...p, responsible_id: e.target.value }))
							}
							required
						>
							<option value="">Wybierz osobę</option>
							{teamMembers.map((m) => (
								<option key={m.id} value={m.user_id}>
									{m.firstName} {m.lastName}
								</option>
							))}
						</select>
					</div>
					<div className={styles.modalRow}>
						<div className={styles.field}>
							<label className={styles.label}>Termin *</label>
							<input
								type="date"
								className={styles.input}
								value={form.deadline}
								onChange={(e) =>
									setForm((p) => ({ ...p, deadline: e.target.value }))
								}
								required
							/>
						</div>
						<div className={styles.field}>
							<label className={styles.label}>Priorytet</label>
							<select
								className={styles.select}
								value={form.priority}
								onChange={(e) =>
									setForm((p) => ({
										...p,
										priority: e.target.value as MaterialFormData["priority"],
									}))
								}
							>
								<option value="low">Niski</option>
								<option value="medium">Średni</option>
								<option value="high">Wysoki</option>
							</select>
						</div>
					</div>
					<div className={styles.field}>
						<label className={styles.label}>Etap</label>
						<select
							className={styles.select}
							value={form.stage}
							onChange={(e) =>
								setForm((p) => ({
									...p,
									stage: e.target.value as MaterialStage,
								}))
							}
						>
							{Object.entries(STAGE_LABELS).map(([k, lbl]) => (
								<option key={k} value={k}>
									{lbl}
								</option>
							))}
						</select>
					</div>
				</div>
				<div className={styles.modalFooter}>
					<button
						type="button"
						className={`${styles.btn} ${styles.btnSecondary}`}
						onClick={onClose}
					>
						Anuluj
					</button>
					<button
						type="submit"
						className={`${styles.btn} ${styles.btnPrimary}`}
					>
						{material ? "Zapisz zmiany" : "Dodaj materiał"}
					</button>
				</div>
			</form>
		</ModalShell>
	);
}

function PublicationModal({
	isOpen,
	publication,
	teamMembers,
	onClose,
	onSave,
}: {
	isOpen: boolean;
	publication: Publication | null;
	teamMembers: TeamMember[];
	onClose: () => void;
	onSave: (data: PublicationFormData, id?: string) => void;
}) {
	const [form, setForm] = useState<PublicationFormData>({
		title: "",
		platform: "instagram",
		type: "post",
		responsible_id: "",
		due_date: "",
		status: "idea",
		description: "",
	});

	useEffect(() => {
		if (!isOpen) return;
		if (publication) {
			const owner = teamMembers.find(
				(m) => `${m.firstName} ${m.lastName}` === publication.responsible,
			);
			setForm({
				title: publication.title,
				platform: publication.platform,
				type: publication.type,
				responsible_id: owner?.user_id || "",
				due_date: publication.dueDate?.slice(0, 10) || "",
				status: publication.status,
				description: publication.description || "",
			});
		} else {
			setForm({
				title: "",
				platform: "instagram",
				type: "post",
				responsible_id: "",
				due_date: "",
				status: "idea",
				description: "",
			});
		}
	}, [isOpen, publication, teamMembers]);

	const handleSubmit = (e: React.FormEvent) => {
		e.preventDefault();
		if (!form.title || !form.responsible_id || !form.due_date) {
			toast.error("Wypełnij wszystkie wymagane pola");
			return;
		}
		onSave(form, publication?.id);
		onClose();
	};

	return (
		<ModalShell
			isOpen={isOpen}
			title={publication ? "Edytuj publikację" : "Dodaj publikację"}
			onClose={onClose}
		>
			<form onSubmit={handleSubmit} className={styles.modalForm}>
				<div className={styles.modalBody}>
					<div className={styles.field}>
						<label className={styles.label}>Tytuł *</label>
						<input
							className={styles.input}
							value={form.title}
							onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
							required
						/>
					</div>
					<div className={styles.modalRow}>
						<div className={styles.field}>
							<label className={styles.label}>Platforma *</label>
							<select
								className={styles.select}
								value={form.platform}
								onChange={(e) =>
									setForm((p) => ({ ...p, platform: e.target.value as Platform }))
								}
							>
								{Object.entries(PLATFORM_LABELS).map(([k, lbl]) => (
									<option key={k} value={k}>
										{lbl}
									</option>
								))}
							</select>
						</div>
						<div className={styles.field}>
							<label className={styles.label}>Typ *</label>
							<select
								className={styles.select}
								value={form.type}
								onChange={(e) =>
									setForm((p) => ({ ...p, type: e.target.value as ContentType }))
								}
							>
								{Object.entries(CONTENT_TYPE_LABELS).map(([k, lbl]) => (
									<option key={k} value={k}>
										{lbl}
									</option>
								))}
							</select>
						</div>
					</div>
					<div className={styles.field}>
						<label className={styles.label}>Osoba odpowiedzialna *</label>
						<select
							className={styles.select}
							value={form.responsible_id}
							onChange={(e) =>
								setForm((p) => ({ ...p, responsible_id: e.target.value }))
							}
							required
						>
							<option value="">Wybierz osobę</option>
							{teamMembers.map((m) => (
								<option key={m.id} value={m.user_id}>
									{m.firstName} {m.lastName}
								</option>
							))}
						</select>
					</div>
					<div className={styles.modalRow}>
						<div className={styles.field}>
							<label className={styles.label}>Data publikacji *</label>
							<input
								type="date"
								className={styles.input}
								value={form.due_date}
								onChange={(e) =>
									setForm((p) => ({ ...p, due_date: e.target.value }))
								}
								required
							/>
						</div>
						<div className={styles.field}>
							<label className={styles.label}>Status</label>
							<select
								className={styles.select}
								value={form.status}
								onChange={(e) =>
									setForm((p) => ({
										...p,
										status: e.target.value as PublicationStatus,
									}))
								}
							>
								{Object.entries(STATUS_LABELS).map(([k, lbl]) => (
									<option key={k} value={k}>
										{lbl}
									</option>
								))}
							</select>
						</div>
					</div>
					<div className={styles.field}>
						<label className={styles.label}>Opis</label>
						<textarea
							className={styles.textarea}
							rows={3}
							value={form.description}
							onChange={(e) =>
								setForm((p) => ({ ...p, description: e.target.value }))
							}
						/>
					</div>
				</div>
				<div className={styles.modalFooter}>
					<button
						type="button"
						className={`${styles.btn} ${styles.btnSecondary}`}
						onClick={onClose}
					>
						Anuluj
					</button>
					<button
						type="submit"
						className={`${styles.btn} ${styles.btnPrimary}`}
					>
						{publication ? "Zapisz zmiany" : "Dodaj publikację"}
					</button>
				</div>
			</form>
		</ModalShell>
	);
}

function TaskModal({
	isOpen,
	task,
	teamMembers,
	onClose,
	onSave,
}: {
	isOpen: boolean;
	task: Task | null;
	teamMembers: TeamMember[];
	onClose: () => void;
	onSave: (data: TaskFormData, id?: string) => void;
}) {
	const [form, setForm] = useState<TaskFormData>({
		name: "",
		description: "",
		responsible_id: "",
		deadline: "",
		status: "pending",
	});

	useEffect(() => {
		if (!isOpen) return;
		if (task) {
			const owner = teamMembers.find(
				(m) => `${m.firstName} ${m.lastName}` === task.responsible,
			);
			setForm({
				name: task.name,
				description: task.description || "",
				responsible_id: owner?.user_id || "",
				deadline: task.deadline?.slice(0, 10) || "",
				status: task.status,
			});
		} else {
			setForm({
				name: "",
				description: "",
				responsible_id: "",
				deadline: "",
				status: "pending",
			});
		}
	}, [isOpen, task, teamMembers]);

	const handleSubmit = (e: React.FormEvent) => {
		e.preventDefault();
		if (!form.name || !form.responsible_id || !form.deadline) {
			toast.error("Wypełnij wszystkie wymagane pola");
			return;
		}
		onSave(form, task?.id);
		onClose();
	};

	return (
		<ModalShell
			isOpen={isOpen}
			title={task ? "Edytuj zadanie" : "Dodaj zadanie"}
			onClose={onClose}
		>
			<form onSubmit={handleSubmit} className={styles.modalForm}>
				<div className={styles.modalBody}>
					<div className={styles.field}>
						<label className={styles.label}>Nazwa zadania *</label>
						<input
							className={styles.input}
							value={form.name}
							onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
							required
						/>
					</div>
					<div className={styles.field}>
						<label className={styles.label}>Osoba odpowiedzialna *</label>
						<select
							className={styles.select}
							value={form.responsible_id}
							onChange={(e) =>
								setForm((p) => ({ ...p, responsible_id: e.target.value }))
							}
							required
						>
							<option value="">Wybierz osobę</option>
							{teamMembers.map((m) => (
								<option key={m.id} value={m.user_id}>
									{m.firstName} {m.lastName}
								</option>
							))}
						</select>
					</div>
					<div className={styles.modalRow}>
						<div className={styles.field}>
							<label className={styles.label}>Termin *</label>
							<input
								type="date"
								className={styles.input}
								value={form.deadline}
								onChange={(e) =>
									setForm((p) => ({ ...p, deadline: e.target.value }))
								}
								required
							/>
						</div>
						<div className={styles.field}>
							<label className={styles.label}>Status</label>
							<select
								className={styles.select}
								value={form.status}
								onChange={(e) =>
									setForm((p) => ({ ...p, status: e.target.value as TaskStatus }))
								}
							>
								{Object.entries(TASK_STATUS_LABELS).map(([k, lbl]) => (
									<option key={k} value={k}>
										{lbl}
									</option>
								))}
							</select>
						</div>
					</div>
					<div className={styles.field}>
						<label className={styles.label}>Opis</label>
						<textarea
							className={styles.textarea}
							rows={3}
							value={form.description}
							onChange={(e) =>
								setForm((p) => ({ ...p, description: e.target.value }))
							}
						/>
					</div>
				</div>
				<div className={styles.modalFooter}>
					<button
						type="button"
						className={`${styles.btn} ${styles.btnSecondary}`}
						onClick={onClose}
					>
						Anuluj
					</button>
					<button
						type="submit"
						className={`${styles.btn} ${styles.btnPrimary}`}
					>
						{task ? "Zapisz zmiany" : "Dodaj zadanie"}
					</button>
				</div>
			</form>
		</ModalShell>
	);
}

function ContactModal({
	isOpen,
	contact,
	teamMembers,
	onClose,
	onSave,
}: {
	isOpen: boolean;
	contact: MediaContact | null;
	teamMembers: TeamMember[];
	onClose: () => void;
	onSave: (data: ContactFormData, id?: string) => void;
}) {
	const [form, setForm] = useState<ContactFormData>({
		name: "",
		channel: "",
		responsible_id: "",
		email: "",
		phone: "",
		notes: "",
	});

	useEffect(() => {
		if (!isOpen) return;
		if (contact) {
			const owner = teamMembers.find(
				(m) => `${m.firstName} ${m.lastName}` === contact.responsible,
			);
			setForm({
				name: contact.name,
				channel: contact.channel,
				responsible_id: owner?.user_id || "",
				email: contact.email || "",
				phone: contact.phone || "",
				notes: contact.notes || "",
			});
		} else {
			setForm({
				name: "",
				channel: "",
				responsible_id: "",
				email: "",
				phone: "",
				notes: "",
			});
		}
	}, [isOpen, contact, teamMembers]);

	const handleSubmit = (e: React.FormEvent) => {
		e.preventDefault();
		if (!form.name || !form.channel || !form.responsible_id) {
			toast.error("Wypełnij wszystkie wymagane pola");
			return;
		}
		onSave(form, contact?.id);
		onClose();
	};

	return (
		<ModalShell
			isOpen={isOpen}
			title={contact ? "Edytuj kontakt" : "Dodaj kontakt"}
			onClose={onClose}
		>
			<form onSubmit={handleSubmit} className={styles.modalForm}>
				<div className={styles.modalBody}>
					<div className={styles.field}>
						<label className={styles.label}>Nazwa kontaktu *</label>
						<input
							className={styles.input}
							value={form.name}
							onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
							required
						/>
					</div>
					<div className={styles.field}>
						<label className={styles.label}>Kanał *</label>
						<input
							className={styles.input}
							value={form.channel}
							onChange={(e) =>
								setForm((p) => ({ ...p, channel: e.target.value }))
							}
							placeholder="np. TVN, Prasa, Radio..."
							required
						/>
					</div>
					<div className={styles.field}>
						<label className={styles.label}>Osoba odpowiedzialna *</label>
						<select
							className={styles.select}
							value={form.responsible_id}
							onChange={(e) =>
								setForm((p) => ({ ...p, responsible_id: e.target.value }))
							}
							required
						>
							<option value="">Wybierz osobę</option>
							{teamMembers.map((m) => (
								<option key={m.id} value={m.user_id}>
									{m.firstName} {m.lastName}
								</option>
							))}
						</select>
					</div>
					<div className={styles.modalRow}>
						<div className={styles.field}>
							<label className={styles.label}>E-mail</label>
							<input
								type="email"
								className={styles.input}
								value={form.email}
								onChange={(e) =>
									setForm((p) => ({ ...p, email: e.target.value }))
								}
							/>
						</div>
						<div className={styles.field}>
							<label className={styles.label}>Telefon</label>
							<input
								type="tel"
								className={styles.input}
								value={form.phone}
								onChange={(e) =>
									setForm((p) => ({ ...p, phone: e.target.value }))
								}
							/>
						</div>
					</div>
					<div className={styles.field}>
						<label className={styles.label}>Notatki</label>
						<textarea
							className={styles.textarea}
							rows={3}
							value={form.notes}
							onChange={(e) =>
								setForm((p) => ({ ...p, notes: e.target.value }))
							}
						/>
					</div>
				</div>
				<div className={styles.modalFooter}>
					<button
						type="button"
						className={`${styles.btn} ${styles.btnSecondary}`}
						onClick={onClose}
					>
						Anuluj
					</button>
					<button
						type="submit"
						className={`${styles.btn} ${styles.btnPrimary}`}
					>
						{contact ? "Zapisz zmiany" : "Dodaj kontakt"}
					</button>
				</div>
			</form>
		</ModalShell>
	);
}

export default function SocialMedia({ title }: { title?: string }) {
	const [activeSection, setActiveSection] = useState<SectionKey>("team");
	const [loading, setLoading] = useState(true);
	const [refreshing, setRefreshing] = useState(false);
	const [canManage, setCanManage] = useState(false);

	const [members, setMembers] = useState<TeamMember[]>([]);
	const [creators, setCreators] = useState<ContentCreator[]>([]);
	const [publications, setPublications] = useState<Publication[]>([]);
	const [materials, setMaterials] = useState<Material[]>([]);
	const [tasks, setTasks] = useState<Task[]>([]);
	const [contacts, setContacts] = useState<MediaContact[]>([]);
	const [greenScreen, setGreenScreen] = useState<GreenScreenEntry[]>([]);
	const [onboardingContacts, setOnboardingContacts] = useState<
		OnboardingContact[]
	>([]);
	const [availableUsers, setAvailableUsers] = useState<SimpleUser[]>([]);

	// Filtry lokalne
	const [teamQuery, setTeamQuery] = useState("");
	const [teamRole, setTeamRole] = useState<SocialRole | "all">("all");
	const [creatorQuery, setCreatorQuery] = useState("");
	const [pubQuery, setPubQuery] = useState("");
	const [pubStatus, setPubStatus] = useState<PublicationStatus | "all">("all");
	const [pubPlatform, setPubPlatform] = useState<Platform | "all">("all");
	const [taskQuery, setTaskQuery] = useState("");
	const [taskStatus, setTaskStatus] = useState<TaskStatus | "all">("all");
	const [gsQuery, setGsQuery] = useState("");
	const [onboardQuery, setOnboardQuery] = useState("");

	// Modale
	const [memberModalOpen, setMemberModalOpen] = useState(false);
	const [editingMember, setEditingMember] = useState<TeamMember | null>(null);
	const [memberUserId, setMemberUserId] = useState("");
	const [memberRole, setMemberRole] = useState<SocialRole>("content_creator");

	const [creatorModalOpen, setCreatorModalOpen] = useState(false);
	const [editingCreator, setEditingCreator] = useState<ContentCreator | null>(
		null,
	);
	const [creatorForm, setCreatorForm] = useState<CreatorFormData>({
		user_id: "",
		availability: "",
		experience: "beginner",
	});

	const [materialModalOpen, setMaterialModalOpen] = useState(false);
	const [editingMaterial, setEditingMaterial] = useState<Material | null>(null);

	const [pubModalOpen, setPubModalOpen] = useState(false);
	const [editingPub, setEditingPub] = useState<Publication | null>(null);

	const [taskModalOpen, setTaskModalOpen] = useState(false);
	const [editingTask, setEditingTask] = useState<Task | null>(null);

	const [contactModalOpen, setContactModalOpen] = useState(false);
	const [editingContact, setEditingContact] = useState<MediaContact | null>(
		null,
	);

	const [gsModalOpen, setGsModalOpen] = useState(false);
	const [editingGs, setEditingGs] = useState<GreenScreenEntry | null>(null);
	const [gsForm, setGsForm] = useState({
		userId: "",
		takenAt: "",
		notes: "",
		photoUrl: "",
	});

	const [confirmState, setConfirmState] = useState<{
		isOpen: boolean;
		title: string;
		message: string;
		onConfirm: () => Promise<void>;
	}>({
		isOpen: false,
		title: "",
		message: "",
		onConfirm: async () => {},
	});

	const askConfirm = (
		title: string,
		message: string,
		onConfirm: () => Promise<void>,
	) => {
		setConfirmState({ isOpen: true, title, message, onConfirm });
	};

	const loadAll = useCallback(async (isRefresh = false) => {
		try {
			if (isRefresh) setRefreshing(true);
			else setLoading(true);

			const headers = getAuthHeaders();
			const profileRes = await fetch("/api/profile", { headers });
			if (profileRes.ok) {
				const profile = await profileRes.json();
				const role = String(profile?.role || "").toLowerCase();
				setCanManage(
					role === "admin" || role === "coordinator" || role === "board" || role === "zarząd",
				);
			}

			const [
				membersRes,
				creatorsRes,
				pubsRes,
				materialsRes,
				tasksRes,
				contactsRes,
				usersRes,
				gsRes,
				onboardRes,
			] = await Promise.all([
				fetch("/api/social/members", { headers }),
				fetch("/api/social/creators", { headers }),
				fetch("/api/social/publications", { headers }),
				fetch("/api/social/materials", { headers }),
				fetch("/api/social/tasks", { headers }),
				fetch("/api/social/contacts", { headers }),
				fetch("/api/users", { headers }),
				fetch("/api/social/green-screen", { headers }),
				fetch("/api/admin/onboarding-contacts", { headers }),
			]);

			if (membersRes.ok) setMembers(await membersRes.json());
			if (creatorsRes.ok) setCreators(await creatorsRes.json());
			if (pubsRes.ok) setPublications(await pubsRes.json());
			if (materialsRes.ok) setMaterials(await materialsRes.json());
			if (tasksRes.ok) setTasks(await tasksRes.json());
			if (contactsRes.ok) setContacts(await contactsRes.json());
			if (usersRes.ok) setAvailableUsers(await usersRes.json());
			if (gsRes.ok) setGreenScreen(await gsRes.json());
			if (onboardRes.ok) setOnboardingContacts(await onboardRes.json());
		} catch (err) {
			logger.error("[SocialMedia] Błąd pobierania danych:", err);
			toast.error("Nie udało się pobrać danych");
		} finally {
			setLoading(false);
			setRefreshing(false);
		}
	}, []);

	useEffect(() => {
		loadAll(false);
	}, [loadAll]);

	// CRUD: Zespół
	const saveMember = async (e: React.FormEvent) => {
		e.preventDefault();
		try {
			if (editingMember) {
				const res = await fetch(`/api/social/members/${editingMember.id}`, {
					method: "PUT",
					headers: getAuthHeaders(),
					body: JSON.stringify({ role: memberRole }),
				});
				if (!res.ok) throw new Error("Błąd aktualizacji");
				const updated = await res.json();
				setMembers((prev) =>
					prev.map((m) => (m.id === editingMember.id ? updated : m)),
				);
				toast.success("Członek zaktualizowany");
			} else {
				if (!memberUserId) {
					toast.error("Wybierz użytkownika");
					return;
				}
				const res = await fetch("/api/social/members", {
					method: "POST",
					headers: getAuthHeaders(),
					body: JSON.stringify({ user_id: memberUserId, role: memberRole }),
				});
				if (!res.ok) throw new Error("Błąd dodawania");
				toast.success("Członek dodany");
				await loadAll(true);
			}
			setMemberModalOpen(false);
			setEditingMember(null);
		} catch {
			toast.error("Nie udało się zapisać członka zespołu");
		}
	};

	// CRUD: Twórcy
	const saveCreator = async (e: React.FormEvent) => {
		e.preventDefault();
		try {
			if (editingCreator) {
				const res = await fetch(`/api/social/creators/${editingCreator.id}`, {
					method: "PUT",
					headers: getAuthHeaders(),
					body: JSON.stringify({
						availability: creatorForm.availability,
						experience: creatorForm.experience,
					}),
				});
				if (!res.ok) throw new Error("Błąd aktualizacji");
				const updated = await res.json();
				setCreators((prev) =>
					prev.map((c) => (c.id === editingCreator.id ? updated : c)),
				);
				toast.success("Twórca zaktualizowany");
			} else {
				if (!creatorForm.user_id || !creatorForm.availability) {
					toast.error("Wypełnij wymagane pola");
					return;
				}
				const res = await fetch("/api/social/creators", {
					method: "POST",
					headers: getAuthHeaders(),
					body: JSON.stringify(creatorForm),
				});
				if (!res.ok) throw new Error("Błąd dodawania");
				const created = await res.json();
				setCreators((prev) => [...prev, created]);
				toast.success("Twórca dodany");
			}
			setCreatorModalOpen(false);
			setEditingCreator(null);
		} catch {
			toast.error("Nie udało się zapisać twórcy");
		}
	};

	// CRUD: Materiały
	const saveMaterial = async (data: MaterialFormData, id?: string) => {
		try {
			const res = await fetch(
				id ? `/api/social/materials/${id}` : "/api/social/materials",
				{
					method: id ? "PUT" : "POST",
					headers: getAuthHeaders(),
					body: JSON.stringify(data),
				},
			);
			if (!res.ok) throw new Error("Błąd zapisu");
			const saved = await res.json();
			setMaterials((prev) =>
				id ? prev.map((m) => (m.id === id ? saved : m)) : [...prev, saved],
			);
			toast.success(id ? "Materiał zaktualizowany" : "Materiał dodany");
		} catch {
			toast.error("Nie udało się zapisać materiału");
		}
	};

	// CRUD: Publikacje
	const savePublication = async (data: PublicationFormData, id?: string) => {
		try {
			const res = await fetch(
				id ? `/api/social/publications/${id}` : "/api/social/publications",
				{
					method: id ? "PUT" : "POST",
					headers: getAuthHeaders(),
					body: JSON.stringify(data),
				},
			);
			if (!res.ok) throw new Error("Błąd zapisu");
			const saved = await res.json();
			setPublications((prev) =>
				id ? prev.map((p) => (p.id === id ? saved : p)) : [...prev, saved],
			);
			toast.success(id ? "Publikacja zaktualizowana" : "Publikacja dodana");
		} catch {
			toast.error("Nie udało się zapisać publikacji");
		}
	};

	// CRUD: Zadania
	const saveTask = async (data: TaskFormData, id?: string) => {
		try {
			const res = await fetch(
				id ? `/api/social/tasks/${id}` : "/api/social/tasks",
				{
					method: id ? "PUT" : "POST",
					headers: getAuthHeaders(),
					body: JSON.stringify(data),
				},
			);
			if (!res.ok) throw new Error("Błąd zapisu");
			const saved = await res.json();
			setTasks((prev) =>
				id ? prev.map((t) => (t.id === id ? saved : t)) : [...prev, saved],
			);
			toast.success(id ? "Zadanie zaktualizowane" : "Zadanie dodane");
		} catch {
			toast.error("Nie udało się zapisać zadania");
		}
	};

	// CRUD: Kontakty
	const saveContact = async (data: ContactFormData, id?: string) => {
		try {
			const res = await fetch(
				id ? `/api/social/contacts/${id}` : "/api/social/contacts",
				{
					method: id ? "PUT" : "POST",
					headers: getAuthHeaders(),
					body: JSON.stringify(data),
				},
			);
			if (!res.ok) throw new Error("Błąd zapisu");
			const saved = await res.json();
			setContacts((prev) =>
				id ? prev.map((c) => (c.id === id ? saved : c)) : [...prev, saved],
			);
			toast.success(id ? "Kontakt zaktualizowany" : "Kontakt dodany");
		} catch {
			toast.error("Nie udało się zapisać kontaktu");
		}
	};

	// CRUD: Green screen
	const saveGreenScreen = async (e: React.FormEvent) => {
		e.preventDefault();
		try {
			if (editingGs) {
				const res = await fetch(`/api/social/green-screen/${editingGs.id}`, {
					method: "PUT",
					headers: getAuthHeaders(),
					body: JSON.stringify({
						takenAt: gsForm.takenAt,
						notes: gsForm.notes,
						photoUrl: gsForm.photoUrl,
					}),
				});
				if (!res.ok) throw new Error("Błąd zapisu");
				const updated = await res.json();
				setGreenScreen((prev) =>
					prev.map((item) => (item.id === editingGs.id ? updated : item)),
				);
				toast.success("Zapisano wpis");
			} else {
				if (!gsForm.userId) {
					toast.error("Wybierz osobę");
					return;
				}
				const res = await fetch("/api/social/green-screen", {
					method: "POST",
					headers: getAuthHeaders(),
					body: JSON.stringify(gsForm),
				});
				if (!res.ok) throw new Error("Błąd dodawania");
				const created = await res.json();
				setGreenScreen((prev) => [created, ...prev]);
				toast.success("Dodano osobę");
			}
			setGsModalOpen(false);
			setEditingGs(null);
		} catch {
			toast.error("Nie udało się zapisać wpisu");
		}
	};

	const deleteItem = (
		endpoint: string,
		label: string,
		onRemoved: () => void,
	) => {
		askConfirm(
			`Usuń ${label}`,
			`Czy na pewno chcesz usunąć ten element? Tej operacji nie można cofnąć.`,
			async () => {
				const res = await fetch(endpoint, {
					method: "DELETE",
					headers: getAuthHeaders(),
				});
				if (!res.ok) {
					toast.error("Nie udało się usunąć elementu");
					return;
				}
				onRemoved();
				toast.success("Usunięto");
			},
		);
	};

	const filteredMembers = useMemo(() => {
		const q = teamQuery.trim().toLowerCase();
		return members.filter((m) => {
			if (teamRole !== "all" && m.role !== teamRole) return false;
			if (!q) return true;
			return `${m.firstName} ${m.lastName} ${m.province} ${m.team}`
				.toLowerCase()
				.includes(q);
		});
	}, [members, teamQuery, teamRole]);

	const filteredCreators = useMemo(() => {
		const q = creatorQuery.trim().toLowerCase();
		if (!q) return creators;
		return creators.filter((c) =>
			`${c.firstName} ${c.lastName} ${c.province} ${c.availability}`
				.toLowerCase()
				.includes(q),
		);
	}, [creators, creatorQuery]);

	const filteredPubs = useMemo(() => {
		const q = pubQuery.trim().toLowerCase();
		return publications.filter((p) => {
			if (pubStatus !== "all" && p.status !== pubStatus) return false;
			if (pubPlatform !== "all" && p.platform !== pubPlatform) return false;
			if (!q) return true;
			return `${p.title} ${p.responsible}`.toLowerCase().includes(q);
		});
	}, [publications, pubQuery, pubStatus, pubPlatform]);

	const filteredTasks = useMemo(() => {
		const q = taskQuery.trim().toLowerCase();
		return tasks.filter((t) => {
			if (taskStatus !== "all" && t.status !== taskStatus) return false;
			if (!q) return true;
			return `${t.name} ${t.responsible}`.toLowerCase().includes(q);
		});
	}, [tasks, taskQuery, taskStatus]);

	const filteredGs = useMemo(() => {
		const q = gsQuery.trim().toLowerCase();
		if (!q) return greenScreen;
		return greenScreen.filter((e) =>
			`${e.firstName} ${e.lastName} ${e.email}`.toLowerCase().includes(q),
		);
	}, [greenScreen, gsQuery]);

	const filteredOnboarding = useMemo(() => {
		const withData = onboardingContacts.filter(
			(c) =>
				c.salaContacts.length > 0 ||
				c.mpContacts.length > 0 ||
				c.institutionContacts.length > 0 ||
				c.otherContacts.length > 0,
		);
		const q = onboardQuery.trim().toLowerCase();
		if (!q) return withData;
		return withData.filter((c) =>
			[
				c.userName,
				c.email,
				c.phone || "",
				c.province,
				...c.salaContacts,
				...c.mpContacts,
				...c.institutionContacts,
				...c.otherContacts,
			]
				.join(" ")
				.toLowerCase()
				.includes(q),
		);
	}, [onboardingContacts, onboardQuery]);

	const sectionCounts: Record<SectionKey, number> = {
		team: members.length,
		creators: creators.length,
		materials: materials.length,
		publications: publications.length,
		tasks: tasks.length,
		contacts: contacts.length,
		greenscreen: greenScreen.length,
		onboarding: filteredOnboarding.length,
	};

	if (loading) {
		return <div className={styles.stateBox}>Ładowanie modułu Social Media…</div>;
	}

	return (
		<div className={styles.wrapper}>
			<div className={styles.topBar}>
				<div className={styles.headerText}>
					<h2 className={styles.title}>{title ?? "Social Media"}</h2>
					<p className={styles.subtitle}>
						Koordynacja zespołu, publikacji, materiałów i kontaktów medialnych.
					</p>
				</div>
				<div className={styles.toolbarActions}>
					<button
						type="button"
						className={`${styles.btn} ${styles.btnGhost}`}
						onClick={() => loadAll(true)}
						disabled={refreshing}
					>
						<RefreshCw
							size={15}
							className={refreshing ? styles.spinIcon : undefined}
						/>{" "}
						Odśwież
					</button>
				</div>
			</div>

			<div className={styles.metaStrip}>
				<span>
					Zespół: <strong>{members.length}</strong>
				</span>
				<span className={styles.dot} aria-hidden="true" />
				<span>
					Twórcy: <strong>{creators.length}</strong>
				</span>
				<span className={styles.dot} aria-hidden="true" />
				<span>
					Materiały: <strong>{materials.length}</strong>
				</span>
				<span className={styles.dot} aria-hidden="true" />
				<span>
					Publikacje: <strong>{publications.length}</strong>
				</span>
				<span className={styles.dot} aria-hidden="true" />
				<span>
					Zadania: <strong>{tasks.length}</strong>
				</span>
			</div>

			<nav className={styles.tabs} aria-label="Sekcje Social Media">
				{SECTIONS.map((sec) => (
					<button
						key={sec.key}
						type="button"
						className={`${styles.tab} ${
							activeSection === sec.key ? styles.tabActive : ""
						}`}
						onClick={() => setActiveSection(sec.key)}
					>
						{sec.label}
						<span className={styles.tabCount}>{sectionCounts[sec.key]}</span>
					</button>
				))}
			</nav>

			<section className={styles.panel}>
				{activeSection === "team" && (
					<>
						<div className={styles.toolbar}>
							<div className={styles.searchBox}>
								<Search size={16} className={styles.searchIcon} />
								<input
									className={styles.searchInput}
									value={teamQuery}
									onChange={(e) => setTeamQuery(e.target.value)}
									placeholder="Szukaj w zespole..."
								/>
							</div>
							<select
								className={styles.select}
								value={teamRole}
								onChange={(e) =>
									setTeamRole(e.target.value as SocialRole | "all")
								}
							>
								<option value="all">Wszystkie role</option>
								{Object.entries(ROLE_LABELS).map(([k, lbl]) => (
									<option key={k} value={k}>
										{lbl}
									</option>
								))}
							</select>
							{canManage && (
								<button
									type="button"
									className={`${styles.btn} ${styles.btnPrimary}`}
									onClick={() => {
										setEditingMember(null);
										setMemberUserId("");
										setMemberRole("content_creator");
										setMemberModalOpen(true);
									}}
								>
									<Plus size={15} /> Dodaj członka
								</button>
							)}
						</div>
						<div className={styles.rows}>
							{filteredMembers.map((m) => (
								<div key={m.id} className={styles.rowItem}>
									<div className={styles.rowMain}>
										<div className={styles.avatar}>
											{m.avatar || initials(m.firstName, m.lastName)}
										</div>
										<div className={styles.rowContent}>
											<div className={styles.rowTitle}>
												{m.firstName} {m.lastName}
											</div>
											<div className={styles.rowMeta}>
												<span className={styles.inlineMeta}>
													{ROLE_ICONS[m.role]} {ROLE_LABELS[m.role]}
												</span>
												{m.province && (
													<span className={styles.inlineMeta}>
														<MapPin size={13} /> {m.province}
													</span>
												)}
												{m.team && (
													<span className={styles.inlineMeta}>
														<Briefcase size={13} /> {m.team}
													</span>
												)}
												<a href={`mailto:${m.email}`} className={styles.link}>
													<Mail size={13} /> {m.email}
												</a>
												{m.phone && (
													<a href={`tel:${m.phone}`} className={styles.link}>
														<Phone size={13} /> {m.phone}
													</a>
												)}
											</div>
										</div>
									</div>
									<div className={styles.rowSide}>
										<span
											className={`${styles.badge} ${
												m.status === "vacation" ? styles.badgeWarn : styles.badgeOk
											}`}
										>
											{m.status === "vacation" ? "Urlop" : "Aktywny"}
										</span>
										{canManage && (
											<div className={styles.rowActions}>
												<button
													type="button"
													className={styles.iconBtn}
													onClick={() => {
														setEditingMember(m);
														setMemberRole(m.role);
														setMemberModalOpen(true);
													}}
													title="Edytuj"
												>
													<Edit size={14} />
												</button>
												<button
													type="button"
													className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
													onClick={() =>
														deleteItem(
															`/api/social/members/${m.id}`,
															"członka zespołu",
															() =>
																setMembers((prev) =>
																	prev.filter((x) => x.id !== m.id),
																),
														)
													}
													title="Usuń"
												>
													<Trash2 size={14} />
												</button>
											</div>
										)}
									</div>
								</div>
							))}
						</div>
					</>
				)}

				{activeSection === "creators" && (
					<>
						<div className={styles.toolbar}>
							<div className={styles.searchBox}>
								<Search size={16} className={styles.searchIcon} />
								<input
									className={styles.searchInput}
									value={creatorQuery}
									onChange={(e) => setCreatorQuery(e.target.value)}
									placeholder="Szukaj twórcy..."
								/>
							</div>
							{canManage && (
								<button
									type="button"
									className={`${styles.btn} ${styles.btnPrimary}`}
									onClick={() => {
										setEditingCreator(null);
										setCreatorForm({
											user_id: "",
											availability: "",
											experience: "beginner",
										});
										setCreatorModalOpen(true);
									}}
								>
									<Plus size={15} /> Dodaj twórcę
								</button>
							)}
						</div>
						<div className={styles.rows}>
							{filteredCreators.map((c) => (
								<div key={c.id} className={styles.rowItem}>
									<div className={styles.rowMain}>
										<div className={styles.avatar}>
											{initials(c.firstName, c.lastName)}
										</div>
										<div className={styles.rowContent}>
											<div className={styles.rowTitle}>
												{c.firstName} {c.lastName}
											</div>
											<div className={styles.rowMeta}>
												{c.province && (
													<span className={styles.inlineMeta}>
														<MapPin size={13} /> {c.province}
													</span>
												)}
												<span className={styles.inlineMeta}>
													<Clock size={13} /> {c.availability}
												</span>
												<span className={styles.inlineMeta}>
													<Star size={13} /> {EXPERIENCE_LABELS[c.experience]}
												</span>
											</div>
										</div>
									</div>
									{canManage && (
										<div className={styles.rowActions}>
											<button
												type="button"
												className={styles.iconBtn}
												onClick={() => {
													setEditingCreator(c);
													setCreatorForm({
														user_id: c.id,
														availability: c.availability || "",
														experience: c.experience || "none",
													});
													setCreatorModalOpen(true);
												}}
												title="Edytuj"
											>
												<Edit size={14} />
											</button>
											<button
												type="button"
												className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
												onClick={() =>
													deleteItem(
														`/api/social/creators/${c.id}`,
														"twórcę",
														() =>
															setCreators((prev) =>
																prev.filter((x) => x.id !== c.id),
															),
													)
												}
												title="Usuń"
											>
												<Trash2 size={14} />
											</button>
										</div>
									)}
								</div>
							))}
						</div>
					</>
				)}

				{activeSection === "materials" && (
					<>
						<div className={styles.toolbar}>
							<span className={styles.muted}>
								Etapy realizacji materiałów wideo i graficznych.
							</span>
							{canManage && (
								<button
									type="button"
									className={`${styles.btn} ${styles.btnPrimary}`}
									onClick={() => {
										setEditingMaterial(null);
										setMaterialModalOpen(true);
									}}
								>
									<Plus size={15} /> Dodaj materiał
								</button>
							)}
						</div>
						<div className={styles.board}>
							{(
								[
									"ideas",
									"recording",
									"editing",
									"approval",
									"ready",
								] as MaterialStage[]
							).map((stage) => {
								const items = materials.filter((m) => m.stage === stage);
								return (
									<div key={stage} className={styles.boardCol}>
										<div className={styles.boardColHead}>
											<span>{STAGE_LABELS[stage]}</span>
											<span className={styles.tabCount}>{items.length}</span>
										</div>
										<div className={styles.boardColBody}>
											{items.map((mat) => (
												<div key={mat.id} className={styles.boardCard}>
													<div className={styles.boardCardHead}>
														<strong className={styles.boardCardTitle}>
															{mat.name}
														</strong>
														{canManage && (
															<div className={styles.rowActions}>
																<button
																	type="button"
																	className={styles.iconBtnSm}
																	onClick={() => {
																		setEditingMaterial(mat);
																		setMaterialModalOpen(true);
																	}}
																	title="Edytuj"
																>
																	<Edit size={13} />
																</button>
																<button
																	type="button"
																	className={`${styles.iconBtnSm} ${styles.iconBtnDanger}`}
																	onClick={() =>
																		deleteItem(
																			`/api/social/materials/${mat.id}`,
																			"materiał",
																			() =>
																				setMaterials((prev) =>
																					prev.filter((x) => x.id !== mat.id),
																				),
																		)
																	}
																	title="Usuń"
																>
																	<Trash2 size={13} />
																</button>
															</div>
														)}
													</div>
													{mat.description && (
														<p className={styles.boardCardDesc}>
															{mat.description}
														</p>
													)}
													<div className={styles.boardCardMeta}>
														<span>
															<User size={12} /> {mat.responsible}
														</span>
														<span>
															<Calendar size={12} /> {formatDate(mat.deadline)}
														</span>
													</div>
												</div>
											))}
										</div>
									</div>
								);
							})}
						</div>
					</>
				)}

				{activeSection === "publications" && (
					<>
						<div className={styles.toolbar}>
							<div className={styles.searchBox}>
								<Search size={16} className={styles.searchIcon} />
								<input
									className={styles.searchInput}
									value={pubQuery}
									onChange={(e) => setPubQuery(e.target.value)}
									placeholder="Szukaj publikacji..."
								/>
							</div>
							<select
								className={styles.select}
								value={pubStatus}
								onChange={(e) =>
									setPubStatus(e.target.value as PublicationStatus | "all")
								}
							>
								<option value="all">Wszystkie statusy</option>
								{Object.entries(STATUS_LABELS).map(([k, lbl]) => (
									<option key={k} value={k}>
										{lbl}
									</option>
								))}
							</select>
							<select
								className={styles.select}
								value={pubPlatform}
								onChange={(e) =>
									setPubPlatform(e.target.value as Platform | "all")
								}
							>
								<option value="all">Wszystkie platformy</option>
								{Object.entries(PLATFORM_LABELS).map(([k, lbl]) => (
									<option key={k} value={k}>
										{lbl}
									</option>
								))}
							</select>
							{canManage && (
								<button
									type="button"
									className={`${styles.btn} ${styles.btnPrimary}`}
									onClick={() => {
										setEditingPub(null);
										setPubModalOpen(true);
									}}
								>
									<Plus size={15} /> Dodaj publikację
								</button>
							)}
						</div>
						<div className={styles.rows}>
							{filteredPubs.map((pub) => (
								<div key={pub.id} className={styles.rowItem}>
									<div className={styles.rowContent}>
										<div className={styles.rowTitle}>{pub.title}</div>
										<div className={styles.rowMeta}>
											<span className={styles.inlineMeta}>
												{PLATFORM_ICONS[pub.platform]}{" "}
												{PLATFORM_LABELS[pub.platform]}
											</span>
											<span className={styles.inlineMeta}>
												<Tag size={13} /> {CONTENT_TYPE_LABELS[pub.type]}
											</span>
											<span className={styles.inlineMeta}>
												<User size={13} /> {pub.responsible}
											</span>
											<span className={styles.inlineMeta}>
												<Calendar size={13} /> {formatDate(pub.dueDate)}
											</span>
										</div>
										{pub.description && (
											<p className={styles.rowDesc}>{pub.description}</p>
										)}
									</div>
									<div className={styles.rowSide}>
										<span
											className={`${styles.badge} ${STATUS_CLASSES[pub.status]}`}
										>
											{STATUS_LABELS[pub.status]}
										</span>
										{canManage && (
											<div className={styles.rowActions}>
												<button
													type="button"
													className={styles.iconBtn}
													onClick={() => {
														setEditingPub(pub);
														setPubModalOpen(true);
													}}
													title="Edytuj"
												>
													<Edit size={14} />
												</button>
												<button
													type="button"
													className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
													onClick={() =>
														deleteItem(
															`/api/social/publications/${pub.id}`,
															"publikację",
															() =>
																setPublications((prev) =>
																	prev.filter((x) => x.id !== pub.id),
																),
														)
													}
													title="Usuń"
												>
													<Trash2 size={14} />
												</button>
											</div>
										)}
									</div>
								</div>
							))}
						</div>
					</>
				)}

				{activeSection === "tasks" && (
					<>
						<div className={styles.toolbar}>
							<div className={styles.searchBox}>
								<Search size={16} className={styles.searchIcon} />
								<input
									className={styles.searchInput}
									value={taskQuery}
									onChange={(e) => setTaskQuery(e.target.value)}
									placeholder="Szukaj zadania..."
								/>
							</div>
							<select
								className={styles.select}
								value={taskStatus}
								onChange={(e) =>
									setTaskStatus(e.target.value as TaskStatus | "all")
								}
							>
								<option value="all">Wszystkie statusy</option>
								{Object.entries(TASK_STATUS_LABELS).map(([k, lbl]) => (
									<option key={k} value={k}>
										{lbl}
									</option>
								))}
							</select>
							{canManage && (
								<button
									type="button"
									className={`${styles.btn} ${styles.btnPrimary}`}
									onClick={() => {
										setEditingTask(null);
										setTaskModalOpen(true);
									}}
								>
									<Plus size={15} /> Dodaj zadanie
								</button>
							)}
						</div>
						<div className={styles.rows}>
							{filteredTasks.map((t) => (
								<div key={t.id} className={styles.rowItem}>
									<div className={styles.rowContent}>
										<div className={styles.rowTitle}>{t.name}</div>
										<div className={styles.rowMeta}>
											<span className={styles.inlineMeta}>
												<User size={13} /> {t.responsible}
											</span>
											<span className={styles.inlineMeta}>
												<Calendar size={13} /> {formatDate(t.deadline)}
											</span>
										</div>
										{t.description && (
											<p className={styles.rowDesc}>{t.description}</p>
										)}
									</div>
									<div className={styles.rowSide}>
										<span
											className={`${styles.badge} ${
												t.status === "done"
													? styles.badgeOk
													: t.status === "in_progress"
														? styles.badgeAccent
														: styles.badgeWarn
											}`}
										>
											{TASK_STATUS_LABELS[t.status]}
										</span>
										{canManage && (
											<div className={styles.rowActions}>
												<button
													type="button"
													className={styles.iconBtn}
													onClick={() => {
														setEditingTask(t);
														setTaskModalOpen(true);
													}}
													title="Edytuj"
												>
													<Edit size={14} />
												</button>
												<button
													type="button"
													className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
													onClick={() =>
														deleteItem(
															`/api/social/tasks/${t.id}`,
															"zadanie",
															() =>
																setTasks((prev) =>
																	prev.filter((x) => x.id !== t.id),
																),
														)
													}
													title="Usuń"
												>
													<Trash2 size={14} />
												</button>
											</div>
										)}
									</div>
								</div>
							))}
						</div>
					</>
				)}

				{activeSection === "contacts" && (
					<>
						<div className={styles.toolbar}>
							<span className={styles.muted}>
								Kontakty medialne i redakcyjne.
							</span>
							{canManage && (
								<button
									type="button"
									className={`${styles.btn} ${styles.btnPrimary}`}
									onClick={() => {
										setEditingContact(null);
										setContactModalOpen(true);
									}}
								>
									<Plus size={15} /> Dodaj kontakt
								</button>
							)}
						</div>
						<div className={styles.rows}>
							{contacts.map((c) => (
								<div key={c.id} className={styles.rowItem}>
									<div className={styles.rowContent}>
										<div className={styles.rowTitle}>{c.name}</div>
										<div className={styles.rowMeta}>
											<span className={styles.badgeNeutral}>{c.channel}</span>
											<span className={styles.inlineMeta}>
												<User size={13} /> {c.responsible}
											</span>
											{c.email && (
												<a href={`mailto:${c.email}`} className={styles.link}>
													<Mail size={13} /> {c.email}
												</a>
											)}
											{c.phone && (
												<a href={`tel:${c.phone}`} className={styles.link}>
													<Phone size={13} /> {c.phone}
												</a>
											)}
										</div>
										{c.notes && <p className={styles.rowDesc}>{c.notes}</p>}
									</div>
									{canManage && (
										<div className={styles.rowActions}>
											<button
												type="button"
												className={styles.iconBtn}
												onClick={() => {
													setEditingContact(c);
													setContactModalOpen(true);
												}}
												title="Edytuj"
											>
												<Edit size={14} />
											</button>
											<button
												type="button"
												className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
												onClick={() =>
													deleteItem(
														`/api/social/contacts/${c.id}`,
														"kontakt",
														() =>
															setContacts((prev) =>
																prev.filter((x) => x.id !== c.id),
															),
													)
												}
												title="Usuń"
											>
												<Trash2 size={14} />
											</button>
										</div>
									)}
								</div>
							))}
						</div>
					</>
				)}

				{activeSection === "greenscreen" && (
					<>
						<div className={styles.toolbar}>
							<div className={styles.searchBox}>
								<Search size={16} className={styles.searchIcon} />
								<input
									className={styles.searchInput}
									value={gsQuery}
									onChange={(e) => setGsQuery(e.target.value)}
									placeholder="Szukaj po osobie lub e-mailu..."
								/>
							</div>
							{canManage && (
								<button
									type="button"
									className={`${styles.btn} ${styles.btnPrimary}`}
									onClick={() => {
										setEditingGs(null);
										setGsForm({
											userId: "",
											takenAt: "",
											notes: "",
											photoUrl: "",
										});
										setGsModalOpen(true);
									}}
								>
									<Plus size={15} /> Dodaj osobę
								</button>
							)}
						</div>
						<div className={styles.rows}>
							{filteredGs.map((entry) => (
								<div key={entry.id} className={styles.rowItem}>
									<div className={styles.rowMain}>
										<div className={styles.avatar}>
											{initials(entry.firstName, entry.lastName)}
										</div>
										<div className={styles.rowContent}>
											<div className={styles.rowTitle}>
												{entry.firstName} {entry.lastName}
											</div>
											<div className={styles.rowMeta}>
												<span className={styles.muted}>{entry.email}</span>
												<span className={styles.inlineMeta}>
													<Calendar size={13} /> {formatDate(entry.taken_at)}
												</span>
												{entry.photo_url && (
													<a
														href={entry.photo_url}
														target="_blank"
														rel="noreferrer"
														className={styles.link}
													>
														<Camera size={13} /> Zobacz zdjęcie
													</a>
												)}
											</div>
											{entry.notes && (
												<p className={styles.rowDesc}>{entry.notes}</p>
											)}
										</div>
									</div>
									{canManage && (
										<div className={styles.rowActions}>
											<button
												type="button"
												className={styles.iconBtn}
												onClick={() => {
													setEditingGs(entry);
													setGsForm({
														userId: entry.userId,
														takenAt: entry.taken_at?.slice(0, 10) || "",
														notes: entry.notes || "",
														photoUrl: entry.photo_url || "",
													});
													setGsModalOpen(true);
												}}
												title="Edytuj"
											>
												<Edit size={14} />
											</button>
											<button
												type="button"
												className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
												onClick={() =>
													deleteItem(
														`/api/social/green-screen/${entry.id}`,
														"wpis",
														() =>
															setGreenScreen((prev) =>
																prev.filter((x) => x.id !== entry.id),
															),
													)
												}
												title="Usuń"
											>
												<Trash2 size={14} />
											</button>
										</div>
									)}
								</div>
							))}
						</div>
					</>
				)}

				{activeSection === "onboarding" && (
					<>
						<div className={styles.toolbar}>
							<div className={styles.searchBox}>
								<Search size={16} className={styles.searchIcon} />
								<input
									className={styles.searchInput}
									value={onboardQuery}
									onChange={(e) => setOnboardQuery(e.target.value)}
									placeholder="Szukaj po osobie, województwie lub kontakcie..."
								/>
							</div>
						</div>
						<div className={styles.rows}>
							{filteredOnboarding.map((c) => (
								<div key={c.id} className={styles.rowItem}>
									<div className={styles.rowContent}>
										<div className={styles.rowTitle}>
											{c.userName}{" "}
											<span className={styles.muted}>
												· {c.province || "Brak woj."}
											</span>
										</div>
										{c.phone && (
											<div className={styles.rowMeta}>
												<a href={`tel:${c.phone}`} className={styles.link}>
													<Phone size={13} /> {c.phone}
												</a>
											</div>
										)}
										<div className={styles.tagsWrap}>
											{c.salaContacts.map((item) => (
												<span key={item} className={styles.tag}>
													Sala: {item}
												</span>
											))}
											{c.mpContacts.map((item) => (
												<span key={item} className={styles.tag}>
													Poseł: {item}
												</span>
											))}
											{c.institutionContacts.map((item) => (
												<span key={item} className={styles.tag}>
													Instytucja: {item}
												</span>
											))}
											{c.otherContacts.map((item) => (
												<span key={item} className={styles.tag}>
													{item}
												</span>
											))}
										</div>
									</div>
								</div>
							))}
						</div>
					</>
				)}
			</section>

			<div className={styles.infoNotice}>
				<AlertCircle size={16} />
				<span>
					Dostęp do zakładki mają osoby z zespołu Social Media oraz osoby z
					odpowiednimi uprawnieniami.
				</span>
			</div>

			{/* Modal: Członek zespołu */}
			<ModalShell
				isOpen={memberModalOpen}
				title={
					editingMember
						? `Edytuj członka: ${editingMember.firstName} ${editingMember.lastName}`
						: "Dodaj członka zespołu"
				}
				onClose={() => {
					setMemberModalOpen(false);
					setEditingMember(null);
				}}
			>
				<form onSubmit={saveMember} className={styles.modalForm}>
					<div className={styles.modalBody}>
						{!editingMember && (
							<div className={styles.field}>
								<label className={styles.label}>Użytkownik *</label>
								<SearchableUserSelect
									users={availableUsers}
									value={memberUserId}
									onChange={setMemberUserId}
								/>
							</div>
						)}
						<div className={styles.field}>
							<label className={styles.label}>Rola *</label>
							<select
								className={styles.select}
								value={memberRole}
								onChange={(e) => setMemberRole(e.target.value as SocialRole)}
							>
								{Object.entries(ROLE_LABELS).map(([k, lbl]) => (
									<option key={k} value={k}>
										{lbl}
									</option>
								))}
							</select>
						</div>
					</div>
					<div className={styles.modalFooter}>
						<button
							type="button"
							className={`${styles.btn} ${styles.btnSecondary}`}
							onClick={() => setMemberModalOpen(false)}
						>
							Anuluj
						</button>
						<button
							type="submit"
							className={`${styles.btn} ${styles.btnPrimary}`}
						>
							{editingMember ? "Zapisz zmiany" : "Dodaj członka"}
						</button>
					</div>
				</form>
			</ModalShell>

			{/* Modal: Twórca rolek */}
			<ModalShell
				isOpen={creatorModalOpen}
				title={
					editingCreator
						? `Edytuj twórcę: ${editingCreator.firstName} ${editingCreator.lastName}`
						: "Dodaj twórcę rolek"
				}
				onClose={() => {
					setCreatorModalOpen(false);
					setEditingCreator(null);
				}}
			>
				<form onSubmit={saveCreator} className={styles.modalForm}>
					<div className={styles.modalBody}>
						{!editingCreator && (
							<div className={styles.field}>
								<label className={styles.label}>Użytkownik *</label>
								<SearchableUserSelect
									users={availableUsers.filter((u) => u.role !== "admin")}
									value={creatorForm.user_id}
									onChange={(id) =>
										setCreatorForm((p) => ({ ...p, user_id: id }))
									}
								/>
							</div>
						)}
						<div className={styles.field}>
							<label className={styles.label}>Dostępność *</label>
							<input
								className={styles.input}
								value={creatorForm.availability}
								onChange={(e) =>
									setCreatorForm((p) => ({
										...p,
										availability: e.target.value,
									}))
								}
								placeholder="np. Codziennie, Weekendy..."
								required
							/>
						</div>
						<div className={styles.field}>
							<label className={styles.label}>Doświadczenie</label>
							<select
								className={styles.select}
								value={creatorForm.experience}
								onChange={(e) =>
									setCreatorForm((p) => ({
										...p,
										experience: e.target.value as CreatorFormData["experience"],
									}))
								}
							>
								<option value="none">Brak</option>
								<option value="beginner">Początkujący</option>
								<option value="intermediate">Średniozaawansowany</option>
								<option value="advanced">Zaawansowany</option>
							</select>
						</div>
					</div>
					<div className={styles.modalFooter}>
						<button
							type="button"
							className={`${styles.btn} ${styles.btnSecondary}`}
							onClick={() => setCreatorModalOpen(false)}
						>
							Anuluj
						</button>
						<button
							type="submit"
							className={`${styles.btn} ${styles.btnPrimary}`}
						>
							{editingCreator ? "Zapisz zmiany" : "Dodaj twórcę"}
						</button>
					</div>
				</form>
			</ModalShell>

			{/* Modal: Green screen */}
			<ModalShell
				isOpen={gsModalOpen}
				title={
					editingGs
						? `Edytuj: ${editingGs.firstName} ${editingGs.lastName}`
						: "Dodaj osobę (green screen)"
				}
				onClose={() => {
					setGsModalOpen(false);
					setEditingGs(null);
				}}
			>
				<form onSubmit={saveGreenScreen} className={styles.modalForm}>
					<div className={styles.modalBody}>
						{!editingGs && (
							<div className={styles.field}>
								<label className={styles.label}>Osoba *</label>
								<SearchableUserSelect
									users={availableUsers}
									value={gsForm.userId}
									onChange={(id) => setGsForm((p) => ({ ...p, userId: id }))}
								/>
							</div>
						)}
						<div className={styles.field}>
							<label className={styles.label}>Data zdjęcia</label>
							<input
								type="date"
								className={styles.input}
								value={gsForm.takenAt}
								onChange={(e) =>
									setGsForm((p) => ({ ...p, takenAt: e.target.value }))
								}
							/>
						</div>
						<div className={styles.field}>
							<label className={styles.label}>Link do zdjęcia</label>
							<input
								className={styles.input}
								value={gsForm.photoUrl}
								onChange={(e) =>
									setGsForm((p) => ({ ...p, photoUrl: e.target.value }))
								}
								placeholder="https://..."
							/>
						</div>
						<div className={styles.field}>
							<label className={styles.label}>Notatki</label>
							<textarea
								className={styles.textarea}
								rows={3}
								value={gsForm.notes}
								onChange={(e) =>
									setGsForm((p) => ({ ...p, notes: e.target.value }))
								}
							/>
						</div>
					</div>
					<div className={styles.modalFooter}>
						<button
							type="button"
							className={`${styles.btn} ${styles.btnSecondary}`}
							onClick={() => setGsModalOpen(false)}
						>
							Anuluj
						</button>
						<button
							type="submit"
							className={`${styles.btn} ${styles.btnPrimary}`}
						>
							{editingGs ? "Zapisz zmiany" : "Dodaj"}
						</button>
					</div>
				</form>
			</ModalShell>

			<MaterialModal
				isOpen={materialModalOpen}
				material={editingMaterial}
				teamMembers={members}
				onClose={() => {
					setMaterialModalOpen(false);
					setEditingMaterial(null);
				}}
				onSave={saveMaterial}
			/>

			<PublicationModal
				isOpen={pubModalOpen}
				publication={editingPub}
				teamMembers={members}
				onClose={() => {
					setPubModalOpen(false);
					setEditingPub(null);
				}}
				onSave={savePublication}
			/>

			<TaskModal
				isOpen={taskModalOpen}
				task={editingTask}
				teamMembers={members}
				onClose={() => {
					setTaskModalOpen(false);
					setEditingTask(null);
				}}
				onSave={saveTask}
			/>

			<ContactModal
				isOpen={contactModalOpen}
				contact={editingContact}
				teamMembers={members}
				onClose={() => {
					setContactModalOpen(false);
					setEditingContact(null);
				}}
				onSave={saveContact}
			/>

			<ConfirmDialog
				isOpen={confirmState.isOpen}
				title={confirmState.title}
				message={confirmState.message}
				confirmText="Usuń"
				onConfirm={async () => {
					const fn = confirmState.onConfirm;
					setConfirmState((p) => ({ ...p, isOpen: false }));
					await fn();
				}}
				onCancel={() => setConfirmState((p) => ({ ...p, isOpen: false }))}
			/>
		</div>
	);
}
