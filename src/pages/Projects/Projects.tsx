import { useUser } from "@/context/UserContext";
import { getCachedPermissions, type Permission } from "@/utils/permissions";
import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { safeNavigate } from "@/utils/safeNavigation";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { logger } from "@/utils/logger";
import {
	Plus,
	Edit,
	Trash2,
	Search,
	X,
	Filter,
	Calendar,
	Users as UsersIcon,
	Tag,
	Clock,
	CheckCircle,
	Pencil,
	Eye,
	AlertCircle,
	Briefcase,
	PenLine,
	Users,
	Megaphone,
	GraduationCap,
	ChevronDown,
	ChevronRight,
	Lightbulb,
	Send,
	XCircle,
	ThumbsUp,
	ThumbsDown,
	ListTodo,
	UserCheck,
} from "lucide-react";
import styles from "./Projects.module.css";

type IdeaStatus = "pending" | "approved" | "rejected" | "in_progress";
type ProjectStatus =
	| "pending"
	| "planning"
	| "in_progress"
	| "promotion"
	| "completed";
type ProjectPillar = "project" | "conference" | "advocacy" | "simulation";

type PhaseDeadlines = {
	planning?: string;
	in_progress?: string;
	promotion?: string;
};

type FunctionalRoleAssignment = {
	role: string;
	label: string;
	assigneeId: string;
	taskHint: string;
	isCustom?: boolean;
};

const DEFAULT_FUNCTIONAL_ROLES: Array<{
	role: string;
	label: string;
	taskHint: string;
}> = [
	{
		role: "promotion",
		label: "Osoba od promocji",
		taskHint:
			"Przygotuj harmonogram postów, grafiki i wydarzenie w social mediach.",
	},
	{
		role: "venue",
		label: "Szukanie sali / miejsca",
		taskHint:
			"Zweryfikuj dostępność sal, koszt wynajmu i potwierdź rezerwację.",
	},
	{
		role: "partnerships",
		label: "Partnerstwa i patronaty",
		taskHint: "Wyślij oferty sponsorskie i ustal warunki patronatów.",
	},
	{
		role: "finance",
		label: "Finanse i budżet",
		taskHint: "Sporządź kosztorys projektu i zestawienie faktur.",
	},
	{
		role: "logistics",
		label: "Logistyka i sprzęt",
		taskHint:
			"Przygotuj listę sprzętu, identyfikatorów i zaplecza technicznego.",
	},
	{
		role: "participants",
		label: "Kontakt z uczestnikami",
		taskHint: "Uruchom formularz zapisów i przygotuj mailing informacyjny.",
	},
];

const ROLE_LABELS: Record<string, string> = {
	admin: "Administrator",
	coordinator: "Koordynator",
	member: "Członek",
	board: "Zarząd",
	zarząd: "Zarząd",
};

const PILLAR_LABELS_FALLBACK: Record<ProjectPillar, string> = {
	project: "Filar Projektowy",
	conference: "Filar Konferencyjny",
	advocacy: "Filar Rzeczniczy",
	simulation: "Filar Symulacyjny",
};

type Idea = {
	id: string;
	title: string;
	description: string;
	pillar: string;
	authorId: string;
	authorName: string;
	status: IdeaStatus;
	votes: number;
	upvotes: number;
	downvotes: number;
	createdAt: string;
	currentUserVote?: "up" | "down" | null;
};

type Project = {
	id: string;
	name: string;
	description: string;
	pillar: ProjectPillar;
	status: ProjectStatus;
	estimated_end: string;
	phase_deadlines?: PhaseDeadlines;
	functional_roles?: FunctionalRoleAssignment[];
	created_by_name?: string;
	created_at_label?: string;
	team: string[];
	coordinator_id: string | number;
	created_at: string;
	updated_at: string;
};

type Task = {
	id: string;
	title: string;
	status: string;
	priority: string;
	dueDate: string;
	assignedToName: string;
	projectId?: string;
	createdAt: string;
};

type User = {
	id: string;
	name: string;
	email: string;
	role: "admin" | "coordinator" | "member" | "board" | "zarząd";
	pillar?: string | null;
	pillars?: string[];
	coordinatorPillars?: string[];
};

const IDEA_STATUS_LABELS: Record<IdeaStatus, string> = {
	pending: "Oczekuje",
	approved: "Zaakceptowany",
	rejected: "Odrzucony",
	in_progress: "W realizacji",
};

const IDEA_STATUS_COLORS: Record<IdeaStatus, string> = {
	pending: styles.statusPending,
	approved: styles.statusApproved,
	rejected: styles.statusRejected,
	in_progress: styles.statusInProgress,
};

const IDEA_STATUS_ICONS: Record<IdeaStatus, React.ReactNode> = {
	pending: <Clock size={14} aria-hidden="true" />,
	approved: <CheckCircle size={14} aria-hidden="true" />,
	rejected: <XCircle size={14} aria-hidden="true" />,
	in_progress: <CheckCircle size={14} aria-hidden="true" />,
};

const PILLAR_ICONS: Record<ProjectPillar, React.ReactNode> = {
	project: <Briefcase size={16} aria-hidden="true" />,
	conference: <Users size={16} aria-hidden="true" />,
	advocacy: <Megaphone size={16} aria-hidden="true" />,
	simulation: <GraduationCap size={16} aria-hidden="true" />,
};

const STATUS_LABELS: Record<ProjectStatus, string> = {
	pending: "Oczekuje",
	planning: "Faza planowania",
	in_progress: "Faza pracy",
	promotion: "Faza promocji",
	completed: "Zakończony",
};

const STATUS_COLORS: Record<ProjectStatus, string> = {
	pending: styles.statusPending || styles.statusPlanning,
	planning: styles.statusPlanning,
	in_progress: styles.statusInProgress,
	promotion: styles.statusPromotion,
	completed: styles.statusCompleted,
};

const STATUS_ICONS: Record<ProjectStatus, React.ReactNode> = {
	pending: <Clock size={14} aria-hidden="true" />,
	planning: <Clock size={14} aria-hidden="true" />,
	in_progress: <Pencil size={14} aria-hidden="true" />,
	promotion: <Megaphone size={14} aria-hidden="true" />,
	completed: <CheckCircle size={14} aria-hidden="true" />,
};

const ROLE_COLORS: Record<string, string> = {
	admin: "roleAdmin",
	coordinator: "roleCoordinator",
	member: "roleMember",
};

function toSafeString(value: unknown, fallback = ""): string {
	if (value === null || value === undefined) return fallback;
	if (typeof value === "string") return value;
	if (
		typeof value === "number" ||
		typeof value === "boolean" ||
		typeof value === "bigint"
	) {
		return String(value);
	}
	if (typeof value === "object") {
		const record = value as Record<string, unknown>;
		if (typeof record.id === "string" || typeof record.id === "number") {
			return String(record.id);
		}
		if (typeof record.name === "string") return record.name;
	}
	return fallback;
}

const getPillarsArray = (pillars: string | string[] | undefined): string[] => {
	if (!pillars) return [];
	if (Array.isArray(pillars)) {
		return pillars.map((p) => toSafeString(p).trim()).filter(Boolean);
	}
	return pillars
		.split(",")
		.map((p) => p.trim())
		.filter(Boolean);
};

const normalizePillarName = (pillar: unknown): string => {
	const value = toSafeString(pillar);
	if (!value) return "";
	if (value.startsWith("Filar ")) return value;

	const pillarMap: Record<string, string> = {
		Projektowy: "Filar Projektowy",
		Konferencyjny: "Filar Konferencyjny",
		Rzeczniczy: "Filar Rzeczniczy",
		Symulacyjny: "Filar Symulacyjny",
	};
	return pillarMap[value] || value;
};

const isPillarMatching = (userPillar: string, ideaPillar: string): boolean =>
	normalizePillarName(userPillar) === normalizePillarName(ideaPillar);

const getPillarsString = (pillars: string | string[] | undefined): string =>
	getPillarsArray(pillars).join(", ");

const mapPillar = (pillar: unknown): ProjectPillar => {
	const value = toSafeString(pillar);
	if (["project", "conference", "advocacy", "simulation"].includes(value)) {
		return value as ProjectPillar;
	}
	const mapping: Record<string, ProjectPillar> = {
		"Filar Projektowy": "project",
		"Filar Konferencyjny": "conference",
		"Filar Rzeczniczy": "advocacy",
		"Filar Symulacyjny": "simulation",
	};
	return mapping[value] || "project";
};

function createRoleKey(label: string): string {
	const normalized = label
		.toLowerCase()
		.trim()
		.replace(/[^a-z0-9ąćęłńóśźż]+/gi, "_")
		.replace(/^_+|_+$/g, "");
	return `${normalized || "role"}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function buildDefaultFunctionalRoles(
	existing?: FunctionalRoleAssignment[],
): FunctionalRoleAssignment[] {
	if (Array.isArray(existing) && existing.length > 0) {
		return existing.map((item, idx) => ({
			role: toSafeString(item.role) || `role_${idx}`,
			label: toSafeString(item.label, "Funkcja"),
			assigneeId: toSafeString(item.assigneeId),
			taskHint:
				toSafeString(item.taskHint) ||
				"Ustal zakres działań i termin realizacji dla tej funkcji.",
			isCustom: Boolean(item.isCustom),
		}));
	}
	return DEFAULT_FUNCTIONAL_ROLES.map((def) => ({
		role: def.role,
		label: def.label,
		assigneeId: "",
		taskHint: def.taskHint,
		isCustom: false,
	}));
}

function isPhaseOverdue(deadline?: string, status?: ProjectStatus): boolean {
	if (!deadline || status === "completed") return false;
	const parsed = new Date(`${deadline}T23:59:59`);
	if (Number.isNaN(parsed.getTime())) return false;
	return parsed.getTime() < Date.now();
}

function mapApiProject(apiProject: Record<string, unknown>): Project {
	const rawTeam = apiProject.team;
	const team =
		typeof rawTeam === "string"
			? rawTeam
					.split(",")
					.map((t) => t.trim())
					.filter(Boolean)
			: Array.isArray(rawTeam)
				? rawTeam.map((t) => toSafeString(t))
				: [];

	return {
		id: toSafeString(apiProject.id),
		name: toSafeString(apiProject.name),
		description: toSafeString(apiProject.description),
		pillar: mapPillar(apiProject.pillar),
		status: (toSafeString(apiProject.status) || "pending") as ProjectStatus,
		estimated_end: toSafeString(apiProject.estimated_end),
		phase_deadlines: (apiProject.phase_deadlines as PhaseDeadlines) || {},
		functional_roles: buildDefaultFunctionalRoles(
			apiProject.functional_roles as FunctionalRoleAssignment[] | undefined,
		),
		created_by_name: toSafeString(apiProject.created_by_name, "Maksym Marczak"),
		created_at_label: toSafeString(apiProject.created_at_label),
		coordinator_id: toSafeString(apiProject.coordinator_id),
		team,
		created_at: toSafeString(apiProject.created_at),
		updated_at: toSafeString(apiProject.updated_at),
	};
}

function mapApiIdea(idea: Record<string, unknown>): Idea {
	return {
		id: toSafeString(idea.id),
		title: toSafeString(idea.title),
		description: toSafeString(idea.description),
		pillar: toSafeString(idea.pillar),
		authorId: toSafeString(idea.author_id ?? idea.authorId, "unknown"),
		authorName: toSafeString(idea.author_name ?? idea.authorName, "Nieznany"),
		status: (toSafeString(idea.status) || "pending") as IdeaStatus,
		votes: Number(idea.votes) || 0,
		upvotes: Number(idea.upvotes) || 0,
		downvotes: Number(idea.downvotes) || 0,
		createdAt:
			toSafeString(idea.created_at ?? idea.createdAt) ||
			new Date().toISOString(),
		currentUserVote:
			(idea.user_vote ?? idea.currentUserVote) === "up" ||
			(idea.user_vote ?? idea.currentUserVote) === "down"
				? ((idea.user_vote ?? idea.currentUserVote) as "up" | "down")
				: null,
	};
}

function getAuthHeaders(): Record<string, string> | null {
	const token = localStorage.getItem("accessToken");
	if (!token) return null;
	return {
		Authorization: `Bearer ${token}`,
		"Content-Type": "application/json",
	};
}

interface ProjectCardProps {
	project: Project;
	onEdit: (project: Project) => void;
	onDelete: (id: string) => void;
	onMarkCompleted?: (project: Project) => void;
	onCreateTasksForRoles?: (project: Project) => void;
	canEdit: boolean;
	users: User[];
	tasks?: Task[];
}

function ProjectCard({
	project,
	onEdit,
	onDelete,
	onMarkCompleted,
	onCreateTasksForRoles,
	canEdit,
	users,
	tasks = [],
}: ProjectCardProps) {
	const [isExpanded, setIsExpanded] = useState(false);

	const projectTasks = useMemo(
		() =>
			tasks
				.filter(
					(task) => toSafeString(task.projectId) === toSafeString(project.id),
				)
				.sort(
					(a, b) =>
						new Date(toSafeString(b.createdAt)).getTime() -
						new Date(toSafeString(a.createdAt)).getTime(),
				)
				.slice(0, 5),
		[tasks, project.id],
	);

	const getUserName = (userId: unknown) => {
		const id = toSafeString(userId);
		if (!id) return "Brak";
		const user = users.find((u) => toSafeString(u.id) === id);
		return user ? toSafeString(user.name, "Brak") : "Brak";
	};

	const getTeamMemberName = (member: unknown) => {
		const text = toSafeString(member);
		if (!text) return "Brak";
		if (text.includes(" ")) return text;
		if (/^\d+$/.test(text)) {
			const user = users.find((u) => toSafeString(u.id) === text);
			return user ? toSafeString(user.name, `ID: ${text}`) : `ID: ${text}`;
		}
		return text;
	};

	const formatDate = (dateString: unknown) => {
		const str = toSafeString(dateString);
		if (!str) return "Brak daty";
		const date = new Date(str);
		if (Number.isNaN(date.getTime())) return "Nieprawidłowa data";
		return date.toLocaleDateString("pl-PL", {
			day: "2-digit",
			month: "2-digit",
			year: "numeric",
		});
	};

	const pluralizePeople = (count: number) => {
		if (count === 1) return "osoba";
		if (count >= 2 && count <= 4) return "osoby";
		return "osób";
	};

	const teamList = Array.isArray(project.team) ? project.team : [];
	const displayTeamCount = teamList.filter((m) => {
		const val = toSafeString(m).trim();
		return val !== "" && val !== "63";
	}).length;

	const deadlines = project.phase_deadlines || {};
	const assignedRoles = (project.functional_roles || []).filter((r) =>
		Boolean(toSafeString(r.assigneeId)),
	);

	const authorMeta =
		project.created_at_label ||
		`${toSafeString(project.created_by_name, "Maksym Marczak")} • Dodano ${
			project.created_at ? formatDate(project.created_at) : "4.11.2026"
		}`;

	const hasAnyDelay =
		isPhaseOverdue(deadlines.planning, project.status) ||
		isPhaseOverdue(deadlines.in_progress, project.status) ||
		isPhaseOverdue(deadlines.promotion, project.status);

	return (
		<article className={styles.projectCard}>
			<div className={styles.projectCard__header}>
				<div className={styles.projectCard__titleRow}>
					<h3 className={styles.projectCard__title}>
						{toSafeString(project.name)}
					</h3>
					<span
						className={`${styles.projectCard__status} ${STATUS_COLORS[project.status]}`}
					>
						{STATUS_ICONS[project.status]}
						{STATUS_LABELS[project.status]}
					</span>
				</div>
				<div className={styles.projectCard__pillar}>
					{PILLAR_ICONS[project.pillar]}
					{PILLAR_LABELS_FALLBACK[project.pillar] ||
						toSafeString(project.pillar)}
				</div>
				<div className={styles.projectCard__metaLine}>{authorMeta}</div>
			</div>

			<div className={styles.projectCard__body}>
				<p className={styles.projectCard__description}>
					{toSafeString(project.description)}
				</p>

				<div className={styles.projectCard__meta}>
					<div className={styles.projectCard__metaItem}>
						<Calendar size={14} aria-hidden="true" />
						<span>
							Szacowane zakończenie:{" "}
							<strong>{formatDate(project.estimated_end)}</strong>
						</span>
					</div>
					<div className={styles.projectCard__metaItem}>
						<UsersIcon size={14} aria-hidden="true" />
						<span>
							Zespół:{" "}
							<strong>
								{displayTeamCount} {pluralizePeople(displayTeamCount)}
							</strong>
						</span>
					</div>
				</div>

				<div className={styles.projectCard__section}>
					<strong className={styles.projectCard__sectionTitle}>
						Terminy faz:
					</strong>
					<ul className={styles.projectCard__list}>
						{(
							[
								["planning", "Planowanie"],
								["in_progress", "Praca"],
								["promotion", "Promocja"],
							] as const
						).map(([key, label]) => {
							const dateVal = deadlines[key];
							const overdue = isPhaseOverdue(dateVal, project.status);
							return (
								<li
									key={key}
									className={
										overdue ? styles.projectCard__overdueItem : undefined
									}
								>
									{label}: {dateVal ? formatDate(dateVal) : "nie ustalono"}
									{overdue ? " (opóźnienie!)" : ""}
								</li>
							);
						})}
					</ul>
					{hasAnyDelay && (
						<div className={styles.projectCard__delayAlert} role="status">
							Wykryto opóźnienie fazy — powiadomienie e-mail trafia do zarządu i
							koordynatorów.
						</div>
					)}
				</div>

				<div className={styles.projectCard__section}>
					<div className={styles.projectCard__sectionTitle}>
						<UserCheck size={14} aria-hidden="true" />
						<strong>Funkcje w projekcie ({assignedRoles.length}):</strong>
					</div>
					{assignedRoles.length > 0 ? (
						<ul className={styles.projectCard__list}>
							{assignedRoles.map((roleItem) => (
								<li key={roleItem.role}>
									{roleItem.label}:{" "}
									<strong>{getUserName(roleItem.assigneeId)}</strong>
								</li>
							))}
						</ul>
					) : (
						<p className={styles.projectCard__rolesEmpty}>
							Brak wyznaczonych funkcji.
						</p>
					)}
					{canEdit && onCreateTasksForRoles && assignedRoles.length > 0 && (
						<button
							type="button"
							onClick={() => onCreateTasksForRoles(project)}
							className={styles.projectCard__roleBtn}
						>
							<ListTodo size={13} aria-hidden="true" />
							Utwórz zadania dla funkcji
						</button>
					)}
				</div>

				{projectTasks.length > 0 && (
					<div className={styles.projectTasks}>
						<div className={styles.projectTasks__header}>
							<h4 className={styles.projectTasks__title}>
								<CheckCircle size={14} aria-hidden="true" />
								Ostatnie zadania ({projectTasks.length})
							</h4>
						</div>
						<ul className={styles.projectTasks__list}>
							{projectTasks.map((task) => (
								<li
									key={toSafeString(task.id)}
									className={styles.projectTasks__item}
								>
									<span className={styles.projectTasks__status}>
										{task.status === "done" ? (
											<CheckCircle size={12} className={styles.statusDone} />
										) : task.status === "in_progress" ? (
											<Clock size={12} className={styles.statusInProgress} />
										) : task.status === "review" ? (
											<Eye size={12} className={styles.statusReview} />
										) : (
											<Clock size={12} className={styles.statusTodo} />
										)}
									</span>
									<span className={styles.projectTasks__title}>
										{toSafeString(task.title)}
									</span>
									<span className={styles.projectTasks__assignee}>
										<UsersIcon size={12} aria-hidden="true" />
										{toSafeString(task.assignedToName)}
									</span>
									<span className={styles.projectTasks__due}>
										<Calendar size={12} aria-hidden="true" />
										{new Date(toSafeString(task.dueDate)).toLocaleDateString(
											"pl-PL",
										)}
									</span>
								</li>
							))}
						</ul>
					</div>
				)}

				<div className={styles.projectCard__coordinator}>
					<Tag size={14} aria-hidden="true" />
					<span>
						Koordynator: <strong>{getUserName(project.coordinator_id)}</strong>
					</span>
				</div>

				{isExpanded && (
					<div className={styles.projectCard__team}>
						<h4 className={styles.projectCard__teamTitle}>
							Członkowie zespołu:
						</h4>
						<ul className={styles.projectCard__teamList}>
							{teamList.map((member, index) => (
								<li
									key={`${toSafeString(member, "member")}-${index}`}
									className={styles.projectCard__teamMember}
								>
									{getTeamMemberName(member)}
								</li>
							))}
						</ul>
					</div>
				)}

				<button
					type="button"
					className={styles.projectCard__expand}
					onClick={() => setIsExpanded((prev) => !prev)}
					aria-expanded={isExpanded}
				>
					{isExpanded ? (
						<>
							<ChevronDown size={16} aria-hidden="true" />
							Zwiń zespół
						</>
					) : (
						<>
							<ChevronRight size={16} aria-hidden="true" />
							Pokaż zespół ({teamList.length})
						</>
					)}
				</button>
			</div>

			{canEdit && (
				<div className={styles.projectCard__actions}>
					<button
						type="button"
						className={styles.projectCard__actionBtn}
						onClick={() => onEdit(project)}
						title="Edytuj projekt"
						aria-label={`Edytuj projekt ${project.name}`}
					>
						<Edit size={16} aria-hidden="true" />
					</button>
					{project.status !== "completed" && onMarkCompleted && (
						<button
							type="button"
							className={styles.projectCard__actionBtn}
							onClick={() => onMarkCompleted(project)}
							title="Oznacz jako zakończony"
							aria-label={`Oznacz projekt ${project.name} jako zakończony`}
						>
							<CheckCircle size={16} aria-hidden="true" />
						</button>
					)}
					<button
						type="button"
						className={`${styles.projectCard__actionBtn} ${styles.projectCard__actionBtnDanger}`}
						onClick={() => onDelete(toSafeString(project.id))}
						title="Usuń projekt"
						aria-label={`Usuń projekt ${project.name}`}
					>
						<Trash2 size={16} aria-hidden="true" />
					</button>
				</div>
			)}
		</article>
	);
}

interface ProjectModalProps {
	isOpen: boolean;
	project: Project | null;
	onClose: () => void;
	onSave: (project: Project, options?: { createRoleTasks?: boolean }) => void;
	users: User[];
	userPillars?: string[];
	isAdminOrBoard?: boolean;
	currentUserName?: string;
}

function createEmptyProjectForm(currentUserName: string): Partial<Project> {
	return {
		name: "",
		description: "",
		pillar: "project",
		status: "pending",
		estimated_end: "",
		phase_deadlines: { planning: "", in_progress: "", promotion: "" },
		functional_roles: buildDefaultFunctionalRoles(),
		created_by_name: currentUserName,
		created_at_label: `${currentUserName} • Dodano 4.11.2026`,
		team: [],
		coordinator_id: "",
	};
}

function ProjectModal({
	isOpen,
	project,
	onClose,
	onSave,
	users,
	userPillars = [],
	isAdminOrBoard = false,
	currentUserName = "Maksym Marczak",
}: ProjectModalProps) {
	const [formData, setFormData] = useState<Partial<Project>>(() =>
		createEmptyProjectForm(currentUserName),
	);
	const [createRoleTasks, setCreateRoleTasks] = useState(true);
	const [newRoleLabel, setNewRoleLabel] = useState("");
	const [newRoleHint, setNewRoleHint] = useState("");

	const availablePillars = useMemo(() => {
		if (isAdminOrBoard) {
			return Object.keys(PILLAR_LABELS_FALLBACK) as ProjectPillar[];
		}
		return userPillars
			.map((p) => {
				const pStr = toSafeString(p);
				const entry = (
					Object.entries(PILLAR_LABELS_FALLBACK) as Array<
						[ProjectPillar, string]
					>
				).find(([key, label]) => {
					const withoutPrefix = label.replace("Filar ", "");
					return label === pStr || key === pStr || withoutPrefix === pStr;
				});
				return entry ? entry[0] : null;
			})
			.filter((k): k is ProjectPillar => Boolean(k));
	}, [userPillars, isAdminOrBoard]);

	useEffect(() => {
		if (!isOpen) return;
		if (project) {
			setFormData({
				id: toSafeString(project.id),
				name: toSafeString(project.name),
				description: toSafeString(project.description),
				pillar: project.pillar || "project",
				status: project.status || "pending",
				estimated_end: toSafeString(project.estimated_end),
				phase_deadlines: {
					planning: toSafeString(project.phase_deadlines?.planning),
					in_progress: toSafeString(project.phase_deadlines?.in_progress),
					promotion: toSafeString(project.phase_deadlines?.promotion),
				},
				functional_roles: buildDefaultFunctionalRoles(project.functional_roles),
				created_by_name: toSafeString(project.created_by_name, currentUserName),
				created_at_label: toSafeString(project.created_at_label),
				team: Array.isArray(project.team)
					? project.team.map((m) => toSafeString(m))
					: [],
				coordinator_id: toSafeString(project.coordinator_id),
				created_at: toSafeString(project.created_at),
				updated_at: toSafeString(project.updated_at),
			});
		} else {
			setFormData(createEmptyProjectForm(currentUserName));
		}
		setNewRoleLabel("");
		setNewRoleHint("");
	}, [isOpen, project, currentUserName]);

	useEffect(() => {
		if (!isOpen) return;
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === "Escape") onClose();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [isOpen, onClose]);

	const handleTeamChange = useCallback((team: string[]) => {
		setFormData((prev) => ({ ...prev, team }));
	}, []);

	if (!isOpen) return null;

	const roles = formData.functional_roles || buildDefaultFunctionalRoles();
	const assignedRolesCount = roles.filter((r) => Boolean(r.assigneeId)).length;

	const handleRoleAssigneeChange = (roleKey: string, assigneeId: string) => {
		setFormData((prev) => ({
			...prev,
			functional_roles: buildDefaultFunctionalRoles(prev.functional_roles).map(
				(r) => (r.role === roleKey ? { ...r, assigneeId } : r),
			),
		}));
	};

	const handleAddFunctionalRole = () => {
		const trimmed = newRoleLabel.trim();
		if (!trimmed) {
			toast.error("Podaj nazwę nowej funkcji");
			return;
		}
		const nextRole: FunctionalRoleAssignment = {
			role: createRoleKey(trimmed),
			label: trimmed,
			assigneeId: "",
			taskHint:
				newRoleHint.trim() || `Zrealizuj zadania w ramach funkcji: ${trimmed}.`,
			isCustom: true,
		};
		setFormData((prev) => ({
			...prev,
			functional_roles: [
				...buildDefaultFunctionalRoles(prev.functional_roles),
				nextRole,
			],
		}));
		setNewRoleLabel("");
		setNewRoleHint("");
	};

	const handleRemoveFunctionalRole = (roleKey: string) => {
		setFormData((prev) => ({
			...prev,
			functional_roles: buildDefaultFunctionalRoles(
				prev.functional_roles,
			).filter((r) => r.role !== roleKey),
		}));
	};

	const handleRestoreDefaultRoles = () => {
		setFormData((prev) => ({
			...prev,
			functional_roles: DEFAULT_FUNCTIONAL_ROLES.map((def) => ({
				role: def.role,
				label: def.label,
				assigneeId: "",
				taskHint: def.taskHint,
				isCustom: false,
			})),
		}));
	};

	const handleSubmit = (e: React.FormEvent) => {
		e.preventDefault();
		if (assignedRolesCount === 0) {
			toast.error(
				"Koordynator musi wyznaczyć co najmniej jedną osobę do funkcji w projekcie.",
			);
			return;
		}

		const now = new Date().toISOString().split("T")[0];
		const saveData: Project = {
			id: toSafeString(project?.id) || `project-${Date.now()}`,
			name: toSafeString(formData.name),
			description: toSafeString(formData.description),
			pillar: (formData.pillar as ProjectPillar) || "project",
			status: (formData.status as ProjectStatus) || "pending",
			estimated_end: toSafeString(formData.estimated_end),
			phase_deadlines: {
				planning: toSafeString(formData.phase_deadlines?.planning),
				in_progress: toSafeString(formData.phase_deadlines?.in_progress),
				promotion: toSafeString(formData.phase_deadlines?.promotion),
			},
			functional_roles: roles,
			created_by_name:
				toSafeString(formData.created_by_name) || currentUserName,
			created_at_label:
				toSafeString(formData.created_at_label) ||
				`${currentUserName} • Dodano 4.11.2026`,
			team: Array.isArray(formData.team)
				? formData.team.map((m) => toSafeString(m))
				: [],
			coordinator_id: toSafeString(formData.coordinator_id),
			created_at: toSafeString(project?.created_at) || now,
			updated_at: now,
		};
		onSave(saveData, { createRoleTasks });
		onClose();
	};

	return (
		<div
			className={styles.modalOverlay}
			role="dialog"
			aria-modal="true"
			aria-labelledby="project-modal-title"
			onClick={onClose}
		>
			<div className={styles.modal} onClick={(e) => e.stopPropagation()}>
				<div className={styles.modal__header}>
					<h2 id="project-modal-title" className={styles.modal__title}>
						{project ? "Edytuj projekt" : "Dodaj nowy projekt"}
					</h2>
					<button
						type="button"
						className={styles.modal__close}
						onClick={onClose}
						aria-label="Zamknij"
					>
						<X size={20} aria-hidden="true" />
					</button>
				</div>

				<form onSubmit={handleSubmit} className={styles.modal__form}>
					<div className={styles.modal__field}>
						<label className={styles.modal__label}>Nazwa projektu *</label>
						<input
							type="text"
							className={styles.modal__input}
							value={toSafeString(formData.name)}
							onChange={(e) =>
								setFormData({ ...formData, name: e.target.value })
							}
							required
						/>
					</div>

					<div className={styles.modal__field}>
						<label className={styles.modal__label}>Opis projektu *</label>
						<textarea
							className={`${styles.modal__input} ${styles.modal__textarea}`}
							value={toSafeString(formData.description)}
							onChange={(e) =>
								setFormData({ ...formData, description: e.target.value })
							}
							required
						/>
					</div>

					<div className={styles.modal__row}>
						<div className={styles.modal__field}>
							<label className={styles.modal__label}>Filar *</label>
							<select
								className={styles.modal__select}
								value={toSafeString(formData.pillar)}
								onChange={(e) =>
									setFormData({
										...formData,
										pillar: e.target.value as ProjectPillar,
									})
								}
								required
							>
								<option value="">Wybierz filar</option>
								{availablePillars.map((key) => (
									<option key={key} value={key}>
										{PILLAR_LABELS_FALLBACK[key]}
									</option>
								))}
							</select>
							{availablePillars.length === 0 && (
								<p className={styles.projectCard__overdueItem}>
									Nie masz przypisanego żadnego filaru. Skontaktuj się z
									administratorem.
								</p>
							)}
						</div>

						<div className={styles.modal__field}>
							<label className={styles.modal__label}>Status *</label>
							<select
								className={styles.modal__select}
								value={formData.status || "pending"}
								onChange={(e) =>
									setFormData({
										...formData,
										status: e.target.value as ProjectStatus,
									})
								}
							>
								<option value="pending">Oczekuje</option>
								<option value="planning">Faza planowania</option>
								<option value="in_progress">Faza pracy</option>
								<option value="promotion">Faza promocji</option>
								<option value="completed">Zakończony</option>
							</select>
						</div>
					</div>

					<div className={styles.modal__field}>
						<label className={styles.modal__label}>
							Harmonogram faz (do kiedy) — powiadomienia o opóźnieniach
						</label>
						<div className={styles.modal__row}>
							{(
								[
									["planning", "Faza planowania"],
									["in_progress", "Faza pracy"],
									["promotion", "Faza promocji"],
								] as const
							).map(([key, label]) => (
								<div key={key}>
									<small className={styles.modal__hint}>{label}</small>
									<input
										type="date"
										className={styles.modal__input}
										value={toSafeString(formData.phase_deadlines?.[key])}
										onChange={(e) =>
											setFormData((prev) => ({
												...prev,
												phase_deadlines: {
													...prev.phase_deadlines,
													[key]: e.target.value,
												},
											}))
										}
									/>
								</div>
							))}
						</div>
					</div>

					<div className={styles.modal__field}>
						<label className={styles.modal__label}>
							Szacowany czas ukończenia *
						</label>
						<input
							type="date"
							className={styles.modal__input}
							value={toSafeString(formData.estimated_end)}
							onChange={(e) =>
								setFormData({ ...formData, estimated_end: e.target.value })
							}
							required
						/>
					</div>

					<div className={styles.modal__field}>
						<label className={styles.modal__label}>Koordynator *</label>
						<select
							className={styles.modal__select}
							value={toSafeString(formData.coordinator_id)}
							onChange={(e) =>
								setFormData({ ...formData, coordinator_id: e.target.value })
							}
							required
						>
							<option value="">Wybierz koordynatora</option>
							{users.map((user) => {
								const uid = toSafeString(user.id);
								const roleStr = toSafeString(user.role);
								return (
									<option key={uid} value={uid}>
										{toSafeString(user.name)} ({ROLE_LABELS[roleStr] || roleStr}
										)
									</option>
								);
							})}
						</select>
					</div>

					<div className={styles.modal__field}>
						<div className={styles.modal__roleTop}>
							<label className={styles.modal__label}>
								Funkcje w projekcie (bazowe + własne, min. 1 osoba) *
							</label>
							<button
								type="button"
								className={styles.projectCard__roleBtn}
								onClick={handleRestoreDefaultRoles}
							>
								Przywróć domyślne
							</button>
						</div>

						<div className={styles.modal__rolesList}>
							{roles.map((roleItem) => (
								<div key={roleItem.role} className={styles.modal__roleCard}>
									<div className={styles.modal__roleTop}>
										<strong>{roleItem.label}</strong>
										<div className={styles.projectTasks__item}>
											<select
												className={`${styles.modal__select} ${styles.modal__roleSelect}`}
												value={roleItem.assigneeId}
												onChange={(e) =>
													handleRoleAssigneeChange(
														roleItem.role,
														e.target.value,
													)
												}
											>
												<option value="">Podpowiedź: wybierz osobę</option>
												{users.map((u) => (
													<option key={u.id} value={toSafeString(u.id)}>
														{toSafeString(u.name)}
													</option>
												))}
											</select>
											<button
												type="button"
												className={styles.projectCard__actionBtn}
												onClick={() =>
													handleRemoveFunctionalRole(roleItem.role)
												}
												title="Usuń funkcję"
												aria-label={`Usuń funkcję ${roleItem.label}`}
											>
												<Trash2 size={15} aria-hidden="true" />
											</button>
										</div>
									</div>
									<div className={styles.modal__roleHint}>
										Sugerowane zadanie: {roleItem.taskHint}
									</div>
								</div>
							))}
						</div>

						<div className={styles.modal__row}>
							<input
								type="text"
								className={styles.modal__input}
								placeholder="Nowa funkcja (np. Fotograf)"
								value={newRoleLabel}
								onChange={(e) => setNewRoleLabel(e.target.value)}
							/>
							<input
								type="text"
								className={styles.modal__input}
								placeholder="Podpowiedź zadania (opcjonalnie)"
								value={newRoleHint}
								onChange={(e) => setNewRoleHint(e.target.value)}
							/>
						</div>
						<button
							type="button"
							className={styles.modal__btnCancel}
							onClick={handleAddFunctionalRole}
						>
							Dodaj rolę
						</button>

						<label className={styles.modal__checkboxRow}>
							<input
								type="checkbox"
								checked={createRoleTasks}
								onChange={(e) => setCreateRoleTasks(e.target.checked)}
							/>
							Warto od razu utworzyć zadania dla wyznaczonych funkcji (
							{assignedRolesCount} przypisanych)
						</label>
					</div>

					<div className={styles.modal__field}>
						<label className={styles.modal__label}>Zespół</label>
						<TeamSelector
							users={users}
							selectedTeam={formData.team || []}
							onTeamChange={handleTeamChange}
							pillar={formData.pillar}
						/>
					</div>

					<div className={styles.modal__actions}>
						<button
							type="button"
							className={styles.modal__btnCancel}
							onClick={onClose}
						>
							Anuluj
						</button>
						<button type="submit" className={styles.modal__btnSave}>
							{project ? "Zapisz zmiany" : "Dodaj projekt"}
						</button>
					</div>
				</form>
			</div>
		</div>
	);
}

interface TeamSelectorProps {
	users: User[];
	selectedTeam: string[];
	onTeamChange: (team: string[]) => void;
	pillar?: ProjectPillar | null;
}

const pluralizeUsers = (count: number) =>
	count === 1 ? "użytkownika" : "użytkowników";

const pluralizePeople = (count: number) => {
	if (count === 1) return "osobę";
	if (count >= 2 && count <= 4) return "osoby";
	return "osób";
};

function isUserInPillar(user: User, pillar: ProjectPillar): boolean {
	const pillarName = PILLAR_LABELS_FALLBACK[pillar] || toSafeString(pillar);
	const searchPillar = pillarName.replace("Filar ", "");
	if (Array.isArray(user.pillars) && user.pillars.length > 0) {
		return user.pillars.some((p) => {
			const pStr = toSafeString(p);
			return pStr.replace("Filar ", "") === searchPillar || pStr === pillarName;
		});
	}
	if (user.pillar) {
		const uStr = toSafeString(user.pillar);
		return uStr.replace("Filar ", "") === searchPillar || uStr === pillarName;
	}
	return false;
}

function TeamSelector({
	users,
	selectedTeam,
	onTeamChange,
	pillar,
}: TeamSelectorProps) {
	const [filter, setFilter] = useState<"all" | "pillar" | "custom">("all");
	const onTeamChangeRef = useRef(onTeamChange);
	onTeamChangeRef.current = onTeamChange;

	useEffect(() => {
		if (filter === "all" && selectedTeam.length === 0 && users.length > 0) {
			onTeamChangeRef.current(users.map((u) => toSafeString(u.id)));
		}
	}, [filter, users, selectedTeam.length]);

	useEffect(() => {
		if (selectedTeam.length > 0 && users.length > 0) {
			const allUserIds = users.map((u) => toSafeString(u.id));
			const isAllSelected =
				selectedTeam.length === users.length &&
				selectedTeam.every((id) => allUserIds.includes(toSafeString(id)));
			if (!isAllSelected && filter === "all") {
				setFilter("custom");
			}
		}
	}, [selectedTeam, users, filter]);

	const filteredUsers = useMemo(() => {
		if (filter === "pillar" && pillar) {
			return users.filter((u) => isUserInPillar(u, pillar));
		}
		return users;
	}, [users, filter, pillar]);

	const toggleUser = (userId: string) => {
		onTeamChange(
			selectedTeam.includes(userId)
				? selectedTeam.filter((id) => id !== userId)
				: [...selectedTeam, userId],
		);
	};

	return (
		<div className={styles.teamSelector}>
			<div className={styles.teamSelector__options}>
				<button
					type="button"
					className={`${styles.teamSelector__option} ${filter === "all" ? styles.teamSelector__optionActive : ""}`}
					onClick={() => {
						setFilter("all");
						onTeamChange(users.map((u) => toSafeString(u.id)));
					}}
				>
					<Users size={14} aria-hidden="true" />
					Wszyscy użytkownicy
				</button>
				{pillar && (
					<button
						type="button"
						className={`${styles.teamSelector__option} ${filter === "pillar" ? styles.teamSelector__optionActive : ""}`}
						onClick={() => {
							setFilter("pillar");
							const pillarIds = users
								.filter((u) => isUserInPillar(u, pillar))
								.map((u) => toSafeString(u.id));
							onTeamChange(pillarIds);
						}}
					>
						<Briefcase size={14} aria-hidden="true" />
						Tylko z filaru
					</button>
				)}
				<button
					type="button"
					className={`${styles.teamSelector__option} ${filter === "custom" ? styles.teamSelector__optionActive : ""}`}
					onClick={() => setFilter("custom")}
				>
					<UsersIcon size={14} aria-hidden="true" />
					Wybierz ręcznie
				</button>
			</div>

			{(filter === "pillar" || filter === "custom") && (
				<>
					<div className={styles.teamSelector__actions}>
						<button
							type="button"
							className={styles.teamSelector__action}
							onClick={() =>
								onTeamChange(filteredUsers.map((u) => toSafeString(u.id)))
							}
						>
							Zaznacz wszystkich
						</button>
						<button
							type="button"
							className={styles.teamSelector__action}
							onClick={() => onTeamChange([])}
						>
							Odznacz wszystkich
						</button>
					</div>

					<div className={styles.teamSelector__list}>
						{filteredUsers.length === 0 ? (
							<p className={styles.teamSelector__empty}>
								{filter === "pillar"
									? "Brak użytkowników w tym filarze"
									: "Brak użytkowników"}
							</p>
						) : (
							filteredUsers.map((user) => {
								const uid = toSafeString(user.id);
								const roleStr = toSafeString(user.role);
								return (
									<label key={uid} className={styles.teamSelector__item}>
										<input
											type="checkbox"
											checked={selectedTeam.includes(uid)}
											onChange={() => toggleUser(uid)}
											className={styles.teamSelector__checkbox}
										/>
										<span className={styles.teamSelector__name}>
											{toSafeString(user.name)}
										</span>
										<span
											className={`${styles.teamSelector__role} ${styles[ROLE_COLORS[roleStr] || ""]}`}
										>
											{ROLE_LABELS[roleStr] || roleStr}
										</span>
										{user.pillar && !user.pillars?.length && (
											<span className={styles.teamSelector__pillar}>
												{toSafeString(user.pillar)}
											</span>
										)}
									</label>
								);
							})
						)}
					</div>
				</>
			)}

			{filter === "all" && (
				<div className={styles.teamSelector__info}>
					<p className={styles.teamSelector__infoText}>
						{selectedTeam.length === users.length ? (
							<>
								Wybrano{" "}
								<strong>
									wszystkich {users.length} {pluralizeUsers(users.length)}
								</strong>
							</>
						) : (
							<>
								Wybrano:{" "}
								<strong>
									{selectedTeam.length} {pluralizePeople(selectedTeam.length)}
								</strong>
							</>
						)}
					</p>
				</div>
			)}

			<div className={styles.teamSelector__summary}>
				<strong>{selectedTeam.length}</strong> / {users.length}{" "}
				{pluralizeUsers(users.length)}
			</div>
		</div>
	);
}

interface IdeaModalProps {
	isOpen: boolean;
	onClose: () => void;
	onSubmit: (idea: {
		title: string;
		description: string;
		pillar: string;
	}) => Promise<void> | void;
	pillars: string[];
}

function IdeaModal({ isOpen, onClose, onSubmit, pillars }: IdeaModalProps) {
	const [title, setTitle] = useState("");
	const [description, setDescription] = useState("");
	const [pillar, setPillar] = useState("");
	const [submitting, setSubmitting] = useState(false);

	useEffect(() => {
		if (!isOpen) return;
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === "Escape" && !submitting) onClose();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [isOpen, onClose, submitting]);

	if (!isOpen) return null;

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!title.trim() || !description.trim() || !pillar) {
			toast.error("Wypełnij wszystkie pola");
			return;
		}
		setSubmitting(true);
		try {
			await onSubmit({
				title: title.trim(),
				description: description.trim(),
				pillar,
			});
			setTitle("");
			setDescription("");
			setPillar("");
			onClose();
		} finally {
			setSubmitting(false);
		}
	};

	return (
		<div
			className={styles.modalOverlay}
			role="dialog"
			aria-modal="true"
			aria-labelledby="idea-modal-title"
			onClick={() => !submitting && onClose()}
		>
			<div className={styles.modal} onClick={(e) => e.stopPropagation()}>
				<div className={styles.modal__header}>
					<div className={styles.modal__headerLeft}>
						<Lightbulb
							size={24}
							className={styles.modal__icon}
							aria-hidden="true"
						/>
						<h2 id="idea-modal-title" className={styles.modal__title}>
							Zgłoś pomysł na projekt
						</h2>
					</div>
					<button
						type="button"
						className={styles.modal__close}
						onClick={onClose}
						aria-label="Zamknij"
					>
						<X size={20} aria-hidden="true" />
					</button>
				</div>

				<form onSubmit={handleSubmit} className={styles.modal__form}>
					<div className={styles.modal__body}>
						<div className={styles.modal__field}>
							<label className={styles.modal__label}>
								Tytuł pomysłu <span className={styles.modal__required}>*</span>
							</label>
							<input
								type="text"
								className={styles.modal__input}
								value={title}
								onChange={(e) => setTitle(e.target.value)}
								placeholder="np. Aplikacja mobilna dla członków"
								required
							/>
						</div>

						<div className={styles.modal__field}>
							<label className={styles.modal__label}>
								Opis pomysłu <span className={styles.modal__required}>*</span>
							</label>
							<textarea
								className={`${styles.modal__input} ${styles.modal__textarea}`}
								value={description}
								onChange={(e) => setDescription(e.target.value)}
								rows={4}
								placeholder="Opisz swój pomysł, co chcesz zrobić i dlaczego warto..."
								required
							/>
						</div>

						<div className={styles.modal__field}>
							<label className={styles.modal__label}>
								Filar <span className={styles.modal__required}>*</span>
							</label>
							<select
								className={styles.modal__select}
								value={pillar}
								onChange={(e) => setPillar(e.target.value)}
								required
							>
								<option value="">Wybierz filar...</option>
								{pillars.map((p) => (
									<option key={p} value={p}>
										{p}
									</option>
								))}
							</select>
						</div>

						<div className={styles.modal__info}>
							<AlertCircle size={16} aria-hidden="true" />
							<span>
								Twój pomysł zostanie przesłany do koordynatora filaru. Inni
								użytkownicy będą mogli głosować na Twój pomysł.
							</span>
						</div>
					</div>

					<div className={styles.modal__actions}>
						<button
							type="button"
							className={styles.modal__btnCancel}
							onClick={onClose}
							disabled={submitting}
						>
							Anuluj
						</button>
						<button
							type="submit"
							className={styles.modal__btnSave}
							disabled={submitting}
						>
							<Send size={16} aria-hidden="true" />
							{submitting ? "Wysyłanie…" : "Wyślij pomysł"}
						</button>
					</div>
				</form>
			</div>
		</div>
	);
}

interface IdeaCardProps {
	idea: Idea;
	currentUser: User | null;
	onVote: (ideaId: string, type: "up" | "down") => void;
	onStatusChange?: (ideaId: string, status: IdeaStatus) => void;
	pillars: string[];
	permissions: Permission[];
}

function IdeaCard({
	idea,
	currentUser,
	onVote,
	onStatusChange,
	pillars,
	permissions,
}: IdeaCardProps) {
	const userVote = idea.currentUserVote || null;
	const ideaIdStr = toSafeString(idea.id);
	const pillarStr = toSafeString(idea.pillar);

	const formatDate = (date: unknown) => {
		const str = toSafeString(date);
		if (!str) return "Brak daty";
		const d = new Date(str);
		if (Number.isNaN(d.getTime())) return "Brak daty";
		return d.toLocaleDateString("pl-PL", {
			year: "numeric",
			month: "short",
			day: "numeric",
		});
	};

	const getPointsLabel = (points: number | string): string => {
		const value = Number.isNaN(Number(points)) ? 0 : Number(points);
		const abs = Math.abs(value);
		if (abs === 1) return `${value} punkt`;
		if (
			abs % 10 >= 2 &&
			abs % 10 <= 4 &&
			!(abs % 100 >= 12 && abs % 100 <= 14)
		) {
			return `${value} punkty`;
		}
		return `${value} punktów`;
	};

	const IconComponent = PILLAR_ICONS[pillarStr as ProjectPillar] || (
		<Briefcase size={16} aria-hidden="true" />
	);
	const pillarLabel = pillars.includes(pillarStr)
		? pillarStr
		: PILLAR_LABELS_FALLBACK[pillarStr as ProjectPillar] || pillarStr;

	const isAuthor =
		Boolean(currentUser?.id) &&
		toSafeString(idea.authorId) === toSafeString(currentUser?.id);

	const canModerateIdea =
		idea.status === "pending" &&
		(permissions.includes("canManageAllProjects") ||
			(permissions.includes("canManagePillarProjects") &&
				getPillarsArray(currentUser?.coordinatorPillars).some((up) =>
					isPillarMatching(up, pillarStr),
				)));

	return (
		<article className={styles.ideaCard}>
			<div className={styles.ideaCard__header}>
				<div className={styles.ideaCard__titleRow}>
					<h3 className={styles.ideaCard__title}>{toSafeString(idea.title)}</h3>
					<span
						className={`${styles.ideaCard__status} ${IDEA_STATUS_COLORS[idea.status]}`}
					>
						{IDEA_STATUS_ICONS[idea.status]}
						{IDEA_STATUS_LABELS[idea.status]}
					</span>
				</div>
				<div className={styles.ideaCard__pillar}>
					{IconComponent}
					{pillarLabel}
				</div>
			</div>

			<p className={styles.ideaCard__description}>
				{toSafeString(idea.description)}
			</p>

			<div className={styles.ideaCard__meta}>
				<span className={styles.ideaCard__author}>
					<Users size={14} aria-hidden="true" />
					{toSafeString(idea.authorName)}
				</span>
				<span className={styles.ideaCard__date}>
					<Clock size={14} aria-hidden="true" />
					{formatDate(idea.createdAt)}
				</span>
			</div>

			<div className={styles.ideaCard__votes}>
				{!isAuthor && idea.status === "pending" ? (
					<>
						<button
							type="button"
							className={`${styles.voteBtn} ${styles.voteUp} ${userVote === "up" ? styles.voteUpActive : ""}`}
							onClick={() => onVote(ideaIdStr, "up")}
							disabled={userVote === "up"}
						>
							<ThumbsUp size={16} aria-hidden="true" />
							{Number(idea.upvotes) || 0}
						</button>
						<button
							type="button"
							className={`${styles.voteBtn} ${styles.voteDown} ${userVote === "down" ? styles.voteDownActive : ""}`}
							onClick={() => onVote(ideaIdStr, "down")}
							disabled={userVote === "down"}
						>
							<ThumbsDown size={16} aria-hidden="true" />
							{Number(idea.downvotes) || 0}
						</button>
						<span className={styles.ideaCard__voteScore}>
							{getPointsLabel(idea.votes)}
						</span>
					</>
				) : (
					<>
						<span className={styles.voteCount}>
							<ThumbsUp size={16} aria-hidden="true" />
							{Number(idea.upvotes) || 0}
						</span>
						<span className={styles.voteCount}>
							<ThumbsDown size={16} aria-hidden="true" />
							{Number(idea.downvotes) || 0}
						</span>
						<span className={styles.ideaCard__voteScore}>
							{getPointsLabel(idea.votes)}
						</span>
						{isAuthor && (
							<span className={styles.ideaCard__authorBadge}>
								<PenLine size={14} aria-hidden="true" />
								Twój pomysł
							</span>
						)}
					</>
				)}
			</div>

			{canModerateIdea && (
				<div className={styles.ideaCard__actions}>
					<button
						type="button"
						className={`${styles.ideaCard__actionBtn} ${styles.ideaCard__actionBtnSuccess}`}
						onClick={() => onStatusChange?.(ideaIdStr, "approved")}
					>
						<CheckCircle size={14} aria-hidden="true" /> Zaakceptuj
					</button>
					<button
						type="button"
						className={`${styles.ideaCard__actionBtn} ${styles.ideaCard__actionBtnDanger}`}
						onClick={() => onStatusChange?.(ideaIdStr, "rejected")}
					>
						<XCircle size={14} aria-hidden="true" /> Odrzuć
					</button>
				</div>
			)}
		</article>
	);
}

export default function Projects() {
	const navigate = useNavigate();
	const { user: contextUser } = useUser();
	const [projects, setProjects] = useState<Project[]>([]);
	const [users, setUsers] = useState<User[]>([]);
	const [pillars, setPillars] = useState<string[]>([]);
	const [currentUser, setCurrentUser] = useState<User | null>(null);
	const [loading, setLoading] = useState(true);
	const [permissions, setPermissions] = useState<Permission[]>([]);
	const [tasks, setTasks] = useState<Task[]>([]);
	const [ideas, setIdeas] = useState<Idea[]>([]);

	const [searchTerm, setSearchTerm] = useState("");
	const [selectedPillar, setSelectedPillar] = useState<ProjectPillar | "all">(
		"all",
	);
	const [selectedStatus, setSelectedStatus] = useState<ProjectStatus | "all">(
		"all",
	);
	const [isModalOpen, setIsModalOpen] = useState(false);
	const [editingProject, setEditingProject] = useState<Project | null>(null);
	const [isIdeaModalOpen, setIsIdeaModalOpen] = useState(false);
	const [activeTab, setActiveTab] = useState<"projects" | "ideas">("projects");

	const fetchTasks = useCallback(async (signal?: AbortSignal) => {
		const headers = getAuthHeaders();
		if (!headers) return;
		try {
			const res = await fetch("/api/tasks", { headers, signal });
			if (!res.ok) return;
			const data = await res.json();
			const mapped: Task[] = Array.isArray(data)
				? data.map((task: Record<string, unknown>) => ({
						id: toSafeString(task.id),
						title: toSafeString(task.title),
						status: toSafeString(task.status),
						priority: toSafeString(task.priority),
						dueDate: toSafeString(task.dueDate),
						assignedToName: toSafeString(task.assignedToName, "Nieprzypisany"),
						projectId: toSafeString(task.projectId ?? task.project_id),
						createdAt: toSafeString(task.createdAt ?? task.created_at),
					}))
				: [];
			setTasks(mapped);
		} catch (err) {
			if ((err as Error)?.name !== "AbortError") {
				logger.error("Błąd pobierania zadań:", err);
			}
		}
	}, []);

	const createTasksForProjectRoles = useCallback(
		async (projectData: Project) => {
			const headers = getAuthHeaders();
			if (!headers) return;

			const assigned = (projectData.functional_roles || []).filter((r) =>
				Boolean(toSafeString(r.assigneeId)),
			);
			if (assigned.length === 0) return;

			const defaultDue =
				projectData.phase_deadlines?.planning ||
				projectData.estimated_end ||
				new Date().toISOString().slice(0, 10);

			let createdCount = 0;
			for (const roleItem of assigned) {
				const assignedUser = users.find(
					(u) => toSafeString(u.id) === toSafeString(roleItem.assigneeId),
				);
				try {
					const res = await fetch("/api/tasks", {
						method: "POST",
						headers,
						body: JSON.stringify({
							title: `${roleItem.label} — ${projectData.name}`,
							description: roleItem.taskHint,
							status: "todo",
							priority: "medium",
							dueDate: defaultDue,
							projectId: projectData.id,
							assignedToId: roleItem.assigneeId,
							assignedToName: assignedUser?.name || "Przypisany członek",
						}),
					});
					if (res.ok) createdCount += 1;
				} catch (err) {
					logger.error("Błąd tworzenia zadania dla funkcji:", err);
				}
			}

			if (createdCount > 0) {
				toast.success(
					`Utworzono ${createdCount} zadań dla wyznaczonych funkcji`,
				);
				void fetchTasks();
			}
		},
		[users, fetchTasks],
	);

	const refreshAllData = useCallback(async () => {
		const headers = getAuthHeaders();
		if (!headers) return;

		try {
			const [profileRes, ideasRes, projectsRes] = await Promise.all([
				fetch("/api/profile", { headers }),
				fetch("/api/ideas", { headers }),
				fetch("/api/projects", { headers }),
			]);

			if (profileRes.ok) {
				const profileData = await profileRes.json();
				const userForStorage = {
					id: profileData.id,
					firstName: profileData.firstName,
					lastName: profileData.lastName,
					email: profileData.email,
					role: profileData.role,
					team: profileData.team,
					pillar: profileData.pillar,
					pillars: profileData.pillars || [],
					coordinatorPillars: profileData.coordinatorPillars || [],
				};
				localStorage.setItem("user", JSON.stringify(userForStorage));
				setCurrentUser({
					id: toSafeString(profileData.id),
					name: `${toSafeString(profileData.firstName)} ${toSafeString(profileData.lastName)}`.trim(),
					email: toSafeString(profileData.email),
					role: profileData.role as User["role"],
					pillar: profileData.pillar || null,
					pillars: profileData.pillars || [],
					coordinatorPillars: profileData.coordinatorPillars || [],
				});

				if (profileData.role) {
					const coordRes = await fetch("/api/user/is-coordinator", { headers });
					if (coordRes.ok) {
						const coordData = await coordRes.json();
						if (coordData.isCoordinator) {
							const perms: Permission[] = [
								"canManagePillarProjects",
								"canManagePillarIdeas",
							];
							if (coordData.isAdmin) perms.push("canManageAllProjects");
							setPermissions(perms);
						} else {
							setPermissions(await getCachedPermissions(profileData.role));
						}
					} else {
						setPermissions(await getCachedPermissions(profileData.role));
					}
				}
			}

			if (ideasRes.ok) {
				const ideasData = await ideasRes.json();
				setIdeas(
					Array.isArray(ideasData)
						? ideasData.map((i: Record<string, unknown>) => mapApiIdea(i))
						: [],
				);
			}

			if (projectsRes.ok) {
				const projectsData = await projectsRes.json();
				setProjects(
					Array.isArray(projectsData)
						? projectsData.map((p: Record<string, unknown>) => mapApiProject(p))
						: [],
				);
			}
		} catch (err) {
			logger.error("Błąd odświeżania danych projektów:", err);
		}
	}, []);

	useEffect(() => {
		const controller = new AbortController();
		const headers = getAuthHeaders();

		void fetchTasks(controller.signal);

		if (!headers) {
			setLoading(false);
			return () => controller.abort();
		}

		const loadInitial = async () => {
			setLoading(true);
			try {
				const [teamsRes, ideasRes, projectsRes, usersRes] = await Promise.all([
					fetch("/api/teams", { headers, signal: controller.signal }),
					fetch("/api/ideas", { headers, signal: controller.signal }),
					fetch("/api/projects", { headers, signal: controller.signal }),
					fetch("/api/users", { headers, signal: controller.signal }),
				]);

				if (projectsRes.status === 401) {
					safeNavigate("/login", navigate);
					return;
				}

				if (teamsRes.ok) {
					const teamsData = await teamsRes.json();
					const pillarNames = Array.isArray(teamsData)
						? teamsData
								.filter(
									(t: Record<string, unknown>) =>
										toSafeString(t?.name).includes("Filar") &&
										toSafeString(t?.name) !== "Filary organizacji",
								)
								.map((t: Record<string, unknown>) => toSafeString(t.name))
						: [];
					setPillars(pillarNames);
				} else {
					setPillars([
						"Filar Projektowy",
						"Filar Konferencyjny",
						"Filar Rzeczniczy",
						"Filar Symulacyjny",
					]);
				}

				if (ideasRes.ok) {
					const ideasData = await ideasRes.json();
					setIdeas(
						Array.isArray(ideasData)
							? ideasData.map((i: Record<string, unknown>) => mapApiIdea(i))
							: [],
					);
				}

				if (projectsRes.ok) {
					const projectsData = await projectsRes.json();
					setProjects(
						Array.isArray(projectsData)
							? projectsData.map((p: Record<string, unknown>) =>
									mapApiProject(p),
								)
							: [],
					);
				}

				if (usersRes.ok) {
					const usersData = await usersRes.json();
					const mappedUsers: User[] = Array.isArray(usersData)
						? usersData
								.filter(
									(u: Record<string, unknown>) =>
										u?.id !== 63 && toSafeString(u?.id) !== "63",
								)
								.map((u: Record<string, unknown>) => ({
									id: toSafeString(u.id),
									name:
										toSafeString(u.name) ||
										`${toSafeString(u.first_name)} ${toSafeString(u.last_name)}`.trim() ||
										toSafeString(u.email) ||
										"Nieznany",
									email: toSafeString(u.email),
									role: (toSafeString(u.role) || "member") as User["role"],
									pillar: (u.pillar as string | null) || null,
									pillars: Array.isArray(u.pillars)
										? (u.pillars as string[])
										: [],
								}))
						: [];
					setUsers(mappedUsers);
				}
			} catch (err) {
				if ((err as Error)?.name !== "AbortError") {
					logger.error("Błąd ładowania projektów:", err);
				}
			} finally {
				if (!controller.signal.aborted) setLoading(false);
			}
		};

		void loadInitial();
		return () => controller.abort();
	}, [navigate, fetchTasks]);

	useEffect(() => {
		if (sessionStorage.getItem("openIdeasTab") === "true") {
			setActiveTab("ideas");
			sessionStorage.removeItem("openIdeasTab");
		}
	}, []);

	useEffect(() => {
		if (!contextUser) return;
		const extUser = contextUser as unknown as Record<string, unknown>;
		const userForStorage = {
			id: contextUser.id,
			firstName: contextUser.firstName,
			lastName: contextUser.lastName,
			email: contextUser.email,
			role: contextUser.role,
			pillar: extUser.pillar || null,
			pillars: extUser.pillars || [],
			coordinatorPillars: extUser.coordinatorPillars || [],
		};
		localStorage.setItem("user", JSON.stringify(userForStorage));
		setCurrentUser({
			id: toSafeString(contextUser.id),
			name: `${toSafeString(contextUser.firstName)} ${toSafeString(contextUser.lastName)}`.trim(),
			email: toSafeString(contextUser.email),
			role: contextUser.role as User["role"],
			pillar: (extUser.pillar as string | null) || null,
			pillars: Array.isArray(extUser.pillars)
				? (extUser.pillars as string[])
				: [],
			coordinatorPillars: Array.isArray(extUser.coordinatorPillars)
				? (extUser.coordinatorPillars as string[])
				: [],
		});
	}, [contextUser]);

	useEffect(() => {
		if (!currentUser?.role) return;
		const headers = getAuthHeaders();
		if (!headers) return;

		let active = true;
		const loadPermissions = async () => {
			try {
				const res = await fetch("/api/user/is-coordinator", { headers });
				if (res.ok) {
					const data = await res.json();
					if (data.isCoordinator) {
						const perms: Permission[] = [
							"canManagePillarProjects",
							"canManagePillarIdeas",
						];
						if (data.isAdmin) perms.push("canManageAllProjects");
						if (!active) return;
						setPermissions(perms);

						const leaderTeams = Array.isArray(data.leaderTeams)
							? data.leaderTeams
									.map((t: Record<string, unknown>) => toSafeString(t?.name))
									.filter(Boolean)
							: [];
						setCurrentUser((prev) =>
							prev ? { ...prev, coordinatorPillars: leaderTeams } : prev,
						);
						return;
					}
				}
				const perms = await getCachedPermissions(currentUser.role);
				if (active) setPermissions(perms);
			} catch (err) {
				logger.error("Błąd pobierania uprawnień:", err);
				const perms = await getCachedPermissions(currentUser.role);
				if (active) setPermissions(perms);
			}
		};
		void loadPermissions();
		return () => {
			active = false;
		};
	}, [currentUser?.role]);

	const handleSaveProject = useCallback(
		async (projectToSave: Project, options?: { createRoleTasks?: boolean }) => {
			const headers = getAuthHeaders();
			if (!headers) {
				toast.error("Brak autoryzacji");
				return;
			}

			const isExisting = projects.some(
				(p) => toSafeString(p.id) === toSafeString(projectToSave.id),
			);

			const payload = {
				name: toSafeString(projectToSave.name),
				description: toSafeString(projectToSave.description),
				pillar: projectToSave.pillar,
				status: projectToSave.status,
				estimated_end: projectToSave.estimated_end
					? toSafeString(projectToSave.estimated_end).slice(0, 10)
					: null,
				phase_deadlines: projectToSave.phase_deadlines || {},
				functional_roles: projectToSave.functional_roles || [],
				created_by_name:
					projectToSave.created_by_name ||
					currentUser?.name ||
					"Maksym Marczak",
				created_at_label:
					projectToSave.created_at_label ||
					`${currentUser?.name || "Maksym Marczak"} • Dodano 4.11.2026`,
				coordinator_id: projectToSave.coordinator_id
					? Number(projectToSave.coordinator_id)
					: null,
				team: projectToSave.team,
			};

			try {
				const res = await fetch(
					isExisting
						? `/api/projects/${toSafeString(projectToSave.id)}`
						: "/api/projects",
					{
						method: isExisting ? "PUT" : "POST",
						headers,
						body: JSON.stringify(payload),
					},
				);

				if (!res.ok) {
					const errText = await res.text().catch(() => "");
					throw new Error(errText || `HTTP ${res.status}`);
				}

				const saved = await res.json().catch(() => null);
				const normalized: Project = saved?.id
					? {
							...projectToSave,
							id: toSafeString(saved.id),
							pillar: mapPillar(saved.pillar ?? projectToSave.pillar),
							status: (saved.status as ProjectStatus) || projectToSave.status,
							phase_deadlines:
								saved.phase_deadlines || projectToSave.phase_deadlines,
							functional_roles: buildDefaultFunctionalRoles(
								saved.functional_roles || projectToSave.functional_roles,
							),
							updated_at:
								toSafeString(saved.updated_at) || projectToSave.updated_at,
						}
					: projectToSave;

				setProjects((prev) =>
					isExisting
						? prev.map((p) =>
								toSafeString(p.id) === toSafeString(normalized.id)
									? normalized
									: p,
							)
						: [normalized, ...prev],
				);

				toast.success(
					normalized.status === "completed"
						? "Projekt oznaczono jako zakończony"
						: isExisting
							? "Zapisano zmiany w projekcie"
							: "Dodano nowy projekt",
				);

				if (options?.createRoleTasks) {
					await createTasksForProjectRoles(normalized);
				}
			} catch (err) {
				logger.error("Błąd zapisu projektu:", err);
				toast.error("Nie udało się zapisać projektu");
			}
		},
		[projects, currentUser?.name, createTasksForProjectRoles],
	);

	const handleMarkCompleted = useCallback(
		(project: Project) => {
			const now = new Date().toISOString().split("T")[0];
			void handleSaveProject({
				...project,
				status: "completed",
				updated_at: now,
			});
		},
		[handleSaveProject],
	);

	const handleSubmitIdea = async (idea: {
		title: string;
		description: string;
		pillar: string;
	}) => {
		const headers = getAuthHeaders();
		const fallbackIdea: Idea = {
			id: `idea-${Date.now()}`,
			title: idea.title,
			description: idea.description,
			pillar: idea.pillar,
			authorId: toSafeString(currentUser?.id, "unknown"),
			authorName: toSafeString(currentUser?.name, "Nieznany"),
			status: "pending",
			votes: 0,
			upvotes: 0,
			downvotes: 0,
			createdAt: new Date().toISOString(),
			currentUserVote: null,
		};

		if (!headers) {
			setIdeas((prev) => [fallbackIdea, ...prev]);
			toast.error("Pomysł zapisany lokalnie (brak autoryzacji)");
			return;
		}

		try {
			const res = await fetch("/api/ideas", {
				method: "POST",
				headers,
				body: JSON.stringify({
					title: idea.title,
					description: idea.description,
					pillar: idea.pillar,
					authorId: currentUser?.id,
					authorName: currentUser?.name,
				}),
			});

			if (!res.ok) {
				setIdeas((prev) => [fallbackIdea, ...prev]);
				toast.error("Pomysł zapisany lokalnie (backend niedostępny)", {
					duration: 4000,
				});
				return;
			}

			const created = await res.json();
			setIdeas((prev) => [mapApiIdea(created), ...prev]);
			toast.success("Pomysł został zgłoszony!");
			setActiveTab("ideas");
		} catch (err) {
			logger.error("Błąd zgłaszania pomysłu:", err);
			setIdeas((prev) => [fallbackIdea, ...prev]);
			toast.error("Pomysł zapisany lokalnie (backend niedostępny)", {
				duration: 4000,
			});
		}
	};

	const handleVote = async (ideaId: string, type: "up" | "down") => {
		const idStr = toSafeString(ideaId);
		const currentIdea = ideas.find((i) => toSafeString(i.id) === idStr);
		if (!currentIdea) return;

		if (currentIdea.currentUserVote === type) {
			toast("Już zagłosowałeś w ten sposób", { icon: "ℹ", duration: 3000 });
			return;
		}

		const previousIdeas = ideas;
		setIdeas((prev) =>
			prev.map((i) => {
				if (toSafeString(i.id) !== idStr) return i;
				let newUpvotes = i.upvotes;
				let newDownvotes = i.downvotes;
				let newVotes = i.votes;

				if (i.currentUserVote === "down" && type === "up") {
					newDownvotes -= 1;
					newUpvotes += 1;
					newVotes += 2;
				} else if (i.currentUserVote === "up" && type === "down") {
					newUpvotes -= 1;
					newDownvotes += 1;
					newVotes -= 2;
				} else if (type === "up") {
					newUpvotes += 1;
					newVotes += 1;
				} else {
					newDownvotes += 1;
					newVotes -= 1;
				}

				return {
					...i,
					upvotes: newUpvotes,
					downvotes: newDownvotes,
					votes: newVotes,
					currentUserVote: type,
				};
			}),
		);

		try {
			const headers = getAuthHeaders();
			const res = await fetch(`/api/ideas/${idStr}/vote`, {
				method: "POST",
				headers: headers || { "Content-Type": "application/json" },
				body: JSON.stringify({ type }),
			});
			if (!res.ok) throw new Error("Błąd głosowania");
			toast.success("Głos oddany!");
		} catch (err) {
			logger.error("Błąd głosowania:", err);
			setIdeas(previousIdeas);
			toast.error("Nie udało się zagłosować");
		}
	};

	const handleIdeaStatusChange = async (ideaId: string, status: IdeaStatus) => {
		const idStr = toSafeString(ideaId);
		const headers = getAuthHeaders();
		try {
			const res = await fetch(`/api/ideas/${idStr}/status`, {
				method: "PUT",
				headers: headers || { "Content-Type": "application/json" },
				body: JSON.stringify({ status }),
			});
			if (!res.ok) throw new Error("Błąd zmiany statusu");
			setIdeas((prev) =>
				prev.map((i) => (toSafeString(i.id) === idStr ? { ...i, status } : i)),
			);
			toast.success(`Status zmieniony na: ${IDEA_STATUS_LABELS[status]}`);
		} catch (err) {
			logger.error("Błąd zmiany statusu pomysłu:", err);
			toast.error("Nie udało się zmienić statusu");
		}
	};

	const handleDeleteProject = async (id: string) => {
		if (!window.confirm("Czy na pewno chcesz usunąć ten projekt?")) return;
		const idStr = toSafeString(id);
		const headers = getAuthHeaders();
		try {
			const res = await fetch(`/api/projects/${idStr}`, {
				method: "DELETE",
				headers: headers || { "Content-Type": "application/json" },
			});
			if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
			setProjects((prev) => prev.filter((p) => toSafeString(p.id) !== idStr));
			toast.success("Projekt usunięto");
		} catch (err) {
			logger.error("Błąd usuwania projektu:", err);
			toast.error("Nie udało się usunąć projektu. Spróbuj ponownie.");
		}
	};

	const canManageProject = (project: Project) => {
		if (currentUser?.role === "board") return true;
		if (permissions.includes("canManageAllProjects")) return true;
		if (permissions.includes("canManagePillarProjects")) {
			const pillarName =
				PILLAR_LABELS_FALLBACK[project.pillar] || toSafeString(project.pillar);
			const userPillars = getPillarsArray(currentUser?.coordinatorPillars);
			return userPillars.some((up) => isPillarMatching(up, pillarName));
		}
		return false;
	};

	const canManageProjects =
		permissions.includes("canManageAllProjects") ||
		permissions.includes("canManagePillarProjects");

	const filteredProjects = useMemo(() => {
		const q = searchTerm.toLowerCase();
		return projects.filter((project) => {
			const matchesSearch =
				toSafeString(project.name).toLowerCase().includes(q) ||
				toSafeString(project.description).toLowerCase().includes(q) ||
				toSafeString(project.coordinator_id).toLowerCase().includes(q);
			const matchesPillar =
				selectedPillar === "all" || project.pillar === selectedPillar;
			const matchesStatus =
				selectedStatus === "all" || project.status === selectedStatus;
			return matchesSearch && matchesPillar && matchesStatus;
		});
	}, [projects, searchTerm, selectedPillar, selectedStatus]);

	const filteredIdeas = useMemo(() => {
		const q = searchTerm.toLowerCase();
		return ideas.filter((idea) => {
			const matchesSearch =
				toSafeString(idea.title).toLowerCase().includes(q) ||
				toSafeString(idea.description).toLowerCase().includes(q);
			const matchesPillar =
				selectedPillar === "all" ||
				toSafeString(idea.pillar) === toSafeString(selectedPillar);
			return matchesSearch && matchesPillar;
		});
	}, [ideas, searchTerm, selectedPillar]);

	const coordinatorStats = useMemo(() => {
		if (!permissions.includes("canManagePillarIdeas")) return null;
		if (!currentUser?.coordinatorPillars?.length) return null;
		const userPillars = getPillarsArray(currentUser.coordinatorPillars);
		const pillarIdeas = ideas.filter((i) =>
			userPillars.some((up) => isPillarMatching(up, i.pillar)),
		);
		return {
			total: pillarIdeas.length,
			pending: pillarIdeas.filter((i) => i.status === "pending").length,
			approved: pillarIdeas.filter((i) => i.status === "approved").length,
			rejected: pillarIdeas.filter((i) => i.status === "rejected").length,
		};
	}, [ideas, currentUser, permissions]);

	const clearFilters = () => {
		setSearchTerm("");
		setSelectedPillar("all");
		setSelectedStatus("all");
	};

	return (
		<main className={styles.projects}>
			<header className={styles.header}>
				<div className={styles.header__left}>
					<h1 className={styles.header__title}>Aktualne projekty</h1>
					<p className={styles.header__subtitle}>
						Przeglądaj wszystkie projekty realizowane w organizacji.
						{canManageProjects &&
							" Koordynatorzy mogą zarządzać projektami swojego zespołu."}
					</p>
				</div>
				<div className={styles.header__actions}>
					<button
						type="button"
						className={styles.header__ideaBtn}
						onClick={() => setIsIdeaModalOpen(true)}
					>
						<Lightbulb size={18} aria-hidden="true" />
						Zgłoś pomysł
					</button>
					{canManageProjects && (
						<button
							type="button"
							className={styles.header__addBtn}
							onClick={() => {
								setEditingProject(null);
								setIsModalOpen(true);
							}}
						>
							<Plus size={18} aria-hidden="true" />
							Dodaj projekt
						</button>
					)}
				</div>
			</header>

			<div className={styles.stats}>
				<div className={styles.stats__item}>
					<span className={styles.stats__number}>{projects.length}</span>
					<span className={styles.stats__label}>Wszystkie projekty</span>
				</div>
				{pillars.map((pillar) => (
					<div key={pillar} className={styles.stats__item}>
						<span className={styles.stats__number}>
							{projects.filter((p) => toSafeString(p.pillar) === pillar).length}
						</span>
						<span className={styles.stats__label}>{pillar}</span>
					</div>
				))}
			</div>

			{permissions.includes("canManagePillarProjects") &&
				coordinatorStats &&
				currentUser?.coordinatorPillars &&
				currentUser.coordinatorPillars.length > 0 && (
					<div className={styles.coordinatorStats}>
						<span className={styles.coordinatorStats__title}>
							Pomysły dla twoich filarów (koordynator):{" "}
							<strong>
								{getPillarsString(currentUser.coordinatorPillars)}
							</strong>
						</span>
						<span className={styles.coordinatorStats__item}>
							<span className={styles.coordinatorStats__number}>
								{coordinatorStats.total}
							</span>
							<span className={styles.coordinatorStats__label}>Wszystkie</span>
						</span>
						<span className={styles.coordinatorStats__item}>
							<span
								className={`${styles.coordinatorStats__number} ${styles.statPending}`}
							>
								{coordinatorStats.pending}
							</span>
							<span className={styles.coordinatorStats__label}>Oczekujące</span>
						</span>
						<span className={styles.coordinatorStats__item}>
							<span
								className={`${styles.coordinatorStats__number} ${styles.statApproved}`}
							>
								{coordinatorStats.approved}
							</span>
							<span className={styles.coordinatorStats__label}>
								Zaakceptowane
							</span>
						</span>
						<span className={styles.coordinatorStats__item}>
							<span
								className={`${styles.coordinatorStats__number} ${styles.statRejected}`}
							>
								{coordinatorStats.rejected}
							</span>
							<span className={styles.coordinatorStats__label}>Odrzucone</span>
						</span>
					</div>
				)}

			<div className={styles.tabs} role="tablist">
				<button
					type="button"
					role="tab"
					aria-selected={activeTab === "projects"}
					className={`${styles.tab} ${activeTab === "projects" ? styles.tabActive : ""}`}
					onClick={() => setActiveTab("projects")}
				>
					<Briefcase size={16} aria-hidden="true" />
					Projekty
					<span className={styles.tabBadge}>{projects.length}</span>
				</button>
				<button
					type="button"
					role="tab"
					aria-selected={activeTab === "ideas"}
					className={`${styles.tab} ${activeTab === "ideas" ? styles.tabActive : ""}`}
					onClick={() => setActiveTab("ideas")}
				>
					<Lightbulb size={16} aria-hidden="true" />
					Pomysły
					<span className={styles.tabBadge}>
						{ideas.filter((i) => i.status === "pending").length}
					</span>
				</button>
			</div>

			<div className={styles.filters}>
				<div className={styles.filters__search}>
					<Search
						size={18}
						className={styles.filters__searchIcon}
						aria-hidden="true"
					/>
					<input
						type="search"
						className={styles.filters__searchInput}
						placeholder="Szukaj projektu, koordynatora..."
						value={searchTerm}
						onChange={(e) => setSearchTerm(e.target.value)}
					/>
					{searchTerm && (
						<button
							type="button"
							className={styles.filters__clear}
							onClick={() => setSearchTerm("")}
							aria-label="Wyczyść wyszukiwanie"
						>
							<X size={14} aria-hidden="true" />
						</button>
					)}
				</div>

				<div className={styles.filters__group}>
					<Filter
						size={16}
						className={styles.filters__groupIcon}
						aria-hidden="true"
					/>
					<select
						className={styles.filters__select}
						value={selectedPillar}
						onChange={(e) =>
							setSelectedPillar(e.target.value as ProjectPillar | "all")
						}
					>
						<option value="all">Wszystkie filary</option>
						{pillars.map((pillar) => (
							<option key={pillar} value={pillar}>
								{pillar}
							</option>
						))}
					</select>

					<select
						className={styles.filters__select}
						value={selectedStatus}
						onChange={(e) =>
							setSelectedStatus(e.target.value as ProjectStatus | "all")
						}
					>
						<option value="all">Wszystkie statusy</option>
						<option value="pending">Oczekuje</option>
						<option value="planning">Faza planowania</option>
						<option value="in_progress">Faza pracy</option>
						<option value="promotion">Faza promocji</option>
						<option value="completed">Zakończony</option>
					</select>

					{(selectedPillar !== "all" ||
						selectedStatus !== "all" ||
						searchTerm) && (
						<button
							type="button"
							className={styles.filters__reset}
							onClick={clearFilters}
						>
							Wyczyść filtry
						</button>
					)}
				</div>
			</div>

			{activeTab === "projects" ? (
				<div className={styles.projectsGrid}>
					{loading ? (
						<div className={styles.loading} role="status">
							<div className={styles.loading__spinner} />
						</div>
					) : filteredProjects.length === 0 ? (
						<div className={styles.emptyState}>
							<AlertCircle
								size={48}
								className={styles.emptyState__icon}
								aria-hidden="true"
							/>
							<h3 className={styles.emptyState__title}>Brak projektów</h3>
							<p className={styles.emptyState__description}>
								{searchTerm ||
								selectedPillar !== "all" ||
								selectedStatus !== "all"
									? "Nie znaleziono projektów spełniających kryteria wyszukiwania."
									: canManageProjects
										? 'Nie ma jeszcze żadnych projektów. Kliknij "Dodaj projekt", aby utworzyć pierwszy.'
										: "Nie ma jeszcze żadnych projektów."}
							</p>
							{canManageProjects &&
								!searchTerm &&
								selectedPillar === "all" &&
								selectedStatus === "all" && (
									<button
										type="button"
										className={styles.emptyState__btn}
										onClick={() => {
											setEditingProject(null);
											setIsModalOpen(true);
										}}
									>
										<Plus size={18} aria-hidden="true" />
										Dodaj pierwszy projekt
									</button>
								)}
						</div>
					) : (
						filteredProjects.map((project) => (
							<ProjectCard
								key={toSafeString(project.id)}
								project={project}
								onEdit={(p) => {
									setEditingProject(p);
									setIsModalOpen(true);
								}}
								onDelete={handleDeleteProject}
								onMarkCompleted={handleMarkCompleted}
								onCreateTasksForRoles={createTasksForProjectRoles}
								canEdit={canManageProject(project)}
								users={users}
								tasks={tasks}
							/>
						))
					)}
				</div>
			) : (
				<div className={styles.ideasGrid}>
					{loading ? (
						<div className={styles.loadingContainer} role="status">
							<div className={styles.loading__spinner} />
						</div>
					) : filteredIdeas.length === 0 ? (
						<div className={styles.emptyState}>
							<Lightbulb
								size={48}
								className={styles.emptyState__icon}
								aria-hidden="true"
							/>
							<h3 className={styles.emptyState__title}>Brak pomysłów</h3>
							<p className={styles.emptyState__description}>
								Nie ma jeszcze żadnych zgłoszonych pomysłów. Bądź pierwszy i
								zgłoś swój pomysł!
							</p>
							<button
								type="button"
								className={styles.emptyState__btn}
								onClick={() => setIsIdeaModalOpen(true)}
							>
								<Plus size={16} aria-hidden="true" />
								Zgłoś pomysł
							</button>
						</div>
					) : (
						filteredIdeas.map((idea) => (
							<IdeaCard
								key={toSafeString(idea.id)}
								idea={idea}
								currentUser={currentUser}
								onVote={handleVote}
								onStatusChange={handleIdeaStatusChange}
								pillars={pillars}
								permissions={permissions}
							/>
						))
					)}
				</div>
			)}

			<ProjectModal
				isOpen={isModalOpen}
				project={editingProject}
				onClose={() => {
					setIsModalOpen(false);
					setEditingProject(null);
				}}
				onSave={handleSaveProject}
				users={users}
				userPillars={getPillarsArray(currentUser?.coordinatorPillars)}
				isAdminOrBoard={
					permissions.includes("canManageAllProjects") ||
					currentUser?.role === "admin" ||
					currentUser?.role === "board"
				}
				currentUserName={currentUser?.name || "Maksym Marczak"}
			/>

			<IdeaModal
				isOpen={isIdeaModalOpen}
				onClose={() => setIsIdeaModalOpen(false)}
				onSubmit={handleSubmitIdea}
				pillars={pillars}
			/>
		</main>
	);
}
