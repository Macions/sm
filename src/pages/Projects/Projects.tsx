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
};

const PILLAR_LABELS_FALLBACK: Record<string, string> = {
	project: "Filar Projektowy",
	conference: "Filar Konferencyjny",
	advocacy: "Filar Rzeczniczy",
	simulation: "Filar Symulacyjny",
};
type ProjectPillar = "project" | "conference" | "advocacy" | "simulation";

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
		if (typeof record.name === "string") {
			return record.name;
		}
		try {
			return String(value);
		} catch {
			return fallback;
		}
	}
	return fallback;
}

const getPillarsArray = (pillars: string | string[] | undefined): string[] => {
	if (!pillars) return [];
	if (Array.isArray(pillars)) {
		return pillars.map((p) => toSafeString(p).trim()).filter(Boolean);
	}
	if (typeof pillars === "string") {
		return pillars
			.split(",")
			.map((p: string) => p.trim())
			.filter(Boolean);
	}
	return [];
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

const isPillarMatching = (userPillar: string, ideaPillar: string): boolean => {
	const normalizedUser = normalizePillarName(userPillar);
	const normalizedIdea = normalizePillarName(ideaPillar);
	return normalizedUser === normalizedIdea;
};

const getPillarsString = (pillars: string | string[] | undefined): string => {
	return getPillarsArray(pillars).join(", ");
};

const IDEA_STATUS_ICONS: Record<IdeaStatus, React.ReactNode> = {
	pending: <Clock size={14} />,
	approved: <CheckCircle size={14} />,
	rejected: <XCircle size={14} />,
	in_progress: <CheckCircle size={14} />,
};

const PILLAR_ICONS: Record<ProjectPillar, React.ReactNode> = {
	project: <Briefcase size={16} />,
	conference: <Users size={16} />,
	advocacy: <Megaphone size={16} />,
	simulation: <GraduationCap size={16} />,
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
	pending: <Clock size={14} />,
	planning: <Clock size={14} />,
	in_progress: <Pencil size={14} />,
	promotion: <Megaphone size={14} />,
	completed: <CheckCircle size={14} />,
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
	const coordinatorIdStr = toSafeString(project.coordinator_id);

	logger.debug(" ProjectCard - projekt:", {
		id: toSafeString(project.id),
		name: toSafeString(project.name),
		coordinator_id: coordinatorIdStr,
		users: users.length,
		foundUser: users.find((u) => toSafeString(u.id) === coordinatorIdStr),
	});

	const [isExpanded, setIsExpanded] = useState(false);

	const projectTasks = tasks
		.filter((task) => toSafeString(task.projectId) === toSafeString(project.id))
		.sort(
			(a, b) =>
				new Date(toSafeString(b.createdAt)).getTime() -
				new Date(toSafeString(a.createdAt)).getTime(),
		)
		.slice(0, 5);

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
			if (user) {
				return toSafeString(user.name, `ID: ${text}`);
			}
			return `ID: ${text}`;
		}
		return text;
	};

	const teamList = Array.isArray(project.team) ? project.team : [];

	const displayTeamCount = teamList.filter((member) => {
		const m = toSafeString(member);
		return m && m.trim() !== "" && m !== "63";
	}).length;

	const formatDate = (dateString: unknown) => {
		const str = toSafeString(dateString);
		if (!str) return "Brak daty";

		try {
			const date = new Date(str);
			if (isNaN(date.getTime())) return "Nieprawidłowa data";

			const day = String(date.getDate()).padStart(2, "0");
			const month = String(date.getMonth() + 1).padStart(2, "0");
			const year = date.getFullYear();
			return `${day}.${month}.${year}`;
		} catch {
			return "Nieprawidłowa data";
		}
	};

	const pluralizePeople = (count: number) => {
		if (count === 1) return "osoba";
		if (count >= 2 && count <= 4) return "osoby";
		return "osób";
	};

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
		<div className={styles.projectCard}>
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
						<Calendar size={14} />
						<span>
							Szacowane zakończenie:{" "}
							<strong>{formatDate(project.estimated_end)}</strong>
						</span>
					</div>
					<div className={styles.projectCard__metaItem}>
						<UsersIcon size={14} />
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
						<div className={styles.projectCard__delayAlert}>
							Wykryto opóźnienie fazy — powiadomienie e-mail trafia do zarządu i
							koordynatorów.
						</div>
					)}
				</div>

				<div className={styles.projectCard__section}>
					<div className={styles.projectCard__sectionTitle}>
						<UserCheck size={14} />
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
							<ListTodo size={13} />
							Utwórz zadania dla funkcji
						</button>
					)}
				</div>

				{projectTasks.length > 0 && (
					<div className={styles.projectTasks}>
						<div className={styles.projectTasks__header}>
							<h4 className={styles.projectTasks__title}>
								<CheckCircle size={14} />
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
										<UsersIcon size={12} />
										{toSafeString(task.assignedToName)}
									</span>
									<span className={styles.projectTasks__due}>
										<Calendar size={12} />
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
					<Tag size={14} />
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
					className={styles.projectCard__expand}
					onClick={() => setIsExpanded(!isExpanded)}
				>
					{isExpanded ? (
						<>
							<ChevronDown size={16} />
							Zwiń zespół
						</>
					) : (
						<>
							<ChevronRight size={16} />
							Pokaż zespół ({teamList.length})
						</>
					)}
				</button>
			</div>

			{canEdit && (
				<div className={styles.projectCard__actions}>
					<button
						className={styles.projectCard__actionBtn}
						onClick={() => onEdit(project)}
						title="Edytuj projekt"
					>
						<Edit size={16} />
					</button>
					{project.status !== "completed" && onMarkCompleted && (
						<button
							className={styles.projectCard__actionBtn}
							onClick={() => onMarkCompleted(project)}
							title="Oznacz jako zakończony"
						>
							<CheckCircle size={16} />
						</button>
					)}

					<button
						className={`${styles.projectCard__actionBtn} ${styles.projectCard__actionBtnDanger}`}
						onClick={() => onDelete(toSafeString(project.id))}
						title="Usuń projekt"
					>
						<Trash2 size={16} />
					</button>
				</div>
			)}
		</div>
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
	const [formData, setFormData] = useState<Partial<Project>>(
		project || {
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
		},
	);
	const [createRoleTasks, setCreateRoleTasks] = useState(true);
	const [newRoleLabel, setNewRoleLabel] = useState("");
	const [newRoleHint, setNewRoleHint] = useState("");

	const availablePillars = useMemo(() => {
		if (isAdminOrBoard) {
			return Object.keys(PILLAR_LABELS_FALLBACK);
		}

		const userPillarKeys = userPillars
			.map((p) => {
				const pStr = toSafeString(p);
				const entry = Object.entries(PILLAR_LABELS_FALLBACK).find(
					([key, label]) => {
						if (label === pStr) return true;
						if (key === pStr) return true;
						const labelWithoutPrefix = label.replace("Filar ", "");
						if (labelWithoutPrefix === pStr) return true;
						return false;
					},
				);
				return entry ? entry[0] : null;
			})
			.filter(Boolean) as string[];

		return userPillarKeys;
	}, [userPillars, isAdminOrBoard]);

	useEffect(() => {
		if (availablePillars.length === 1 && !formData.pillar && isOpen) {
			setFormData((prev) => ({
				...prev,
				pillar: availablePillars[0] as ProjectPillar,
			}));
		}
	}, [availablePillars, isOpen, formData.pillar]);

	useEffect(() => {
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
			setFormData({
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
			});
		}
		setNewRoleLabel("");
		setNewRoleHint("");
	}, [project, currentUserName]);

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
		<div className={styles.modalOverlay} onClick={onClose}>
			<div className={styles.modal} onClick={(e) => e.stopPropagation()}>
				<div className={styles.modal__header}>
					<h2 className={styles.modal__title}>
						{project ? "Edytuj projekt" : "Dodaj nowy projekt"}
					</h2>
					<button className={styles.modal__close} onClick={onClose}>
						<X size={20} />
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
							<div>
								<small className={styles.modal__hint}>Faza planowania</small>
								<input
									type="date"
									className={styles.modal__input}
									value={toSafeString(formData.phase_deadlines?.planning)}
									onChange={(e) =>
										setFormData((prev) => ({
											...prev,
											phase_deadlines: {
												...prev.phase_deadlines,
												planning: e.target.value,
											},
										}))
									}
								/>
							</div>
							<div>
								<small className={styles.modal__hint}>Faza pracy</small>
								<input
									type="date"
									className={styles.modal__input}
									value={toSafeString(formData.phase_deadlines?.in_progress)}
									onChange={(e) =>
										setFormData((prev) => ({
											...prev,
											phase_deadlines: {
												...prev.phase_deadlines,
												in_progress: e.target.value,
											},
										}))
									}
								/>
							</div>
							<div>
								<small className={styles.modal__hint}>Faza promocji</small>
								<input
									type="date"
									className={styles.modal__input}
									value={toSafeString(formData.phase_deadlines?.promotion)}
									onChange={(e) =>
										setFormData((prev) => ({
											...prev,
											phase_deadlines: {
												...prev.phase_deadlines,
												promotion: e.target.value,
											},
										}))
									}
								/>
							</div>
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
											>
												<Trash2 size={15} />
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

const pluralizeUsers = (count: number) => {
	return count === 1 ? "użytkownika" : "użytkowników";
};

const pluralizePeople = (count: number) => {
	if (count === 1) return "osobę";
	if (count >= 2 && count <= 4) return "osoby";
	return "osób";
};

function TeamSelector({
	users,
	selectedTeam,
	onTeamChange,
	pillar,
}: TeamSelectorProps) {
	const [filter, setFilter] = useState<"all" | "pillar" | "custom">("all");
	const [forceUpdate, setForceUpdate] = useState(0);
	const onTeamChangeRef = useRef(onTeamChange);
	onTeamChangeRef.current = onTeamChange;

	useEffect(() => {
		if (filter === "all" && selectedTeam.length === 0 && users.length > 0) {
			const allIds = users.map((u) => toSafeString(u.id));
			onTeamChangeRef.current(allIds);
		}
	}, [filter, users, selectedTeam.length]);

	useEffect(() => {
		setForceUpdate((prev) => prev + 1);
	}, [filter, pillar]);

	useEffect(() => {
		if (selectedTeam.length > 0) {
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
			const pillarName =
				PILLAR_LABELS_FALLBACK[pillar as ProjectPillar] || toSafeString(pillar);
			const searchPillar = pillarName.replace("Filar ", "");

			return users.filter((u) => {
				if (u.pillars && Array.isArray(u.pillars) && u.pillars.length > 0) {
					return u.pillars.some((p: unknown) => {
						const pStr = toSafeString(p);
						const normalizedP = pStr.replace("Filar ", "");
						return normalizedP === searchPillar || pStr === pillarName;
					});
				}
				if (u.pillar) {
					const uPillarStr = toSafeString(u.pillar);
					const normalizedP = uPillarStr.replace("Filar ", "");
					return normalizedP === searchPillar || uPillarStr === pillarName;
				}
				return false;
			});
		}
		if (filter === "all") {
			return users;
		}
		return users;
	}, [users, filter, pillar, forceUpdate]);

	const toggleUser = (userId: string) => {
		if (selectedTeam.includes(userId)) {
			const newTeam = selectedTeam.filter((id) => id !== userId);
			onTeamChange(newTeam);
		} else {
			const newTeam = [...selectedTeam, userId];
			onTeamChange(newTeam);
		}
	};

	const selectAll = () => {
		const allIds = filteredUsers.map((u) => toSafeString(u.id));
		onTeamChange(allIds);
	};

	const selectNone = () => {
		onTeamChange([]);
	};

	return (
		<div className={styles.teamSelector}>
			<div className={styles.teamSelector__options}>
				<button
					type="button"
					className={`${styles.teamSelector__option} ${filter === "all" ? styles.teamSelector__optionActive : ""}`}
					onClick={() => {
						setFilter("all");
						const allIds = users.map((u) => toSafeString(u.id));
						onTeamChange(allIds);
					}}
				>
					<Users size={14} />
					Wszyscy użytkownicy
				</button>
				{pillar && (
					<button
						type="button"
						className={`${styles.teamSelector__option} ${filter === "pillar" ? styles.teamSelector__optionActive : ""}`}
						onClick={() => {
							setFilter("pillar");
							const pillarName =
								PILLAR_LABELS_FALLBACK[pillar as ProjectPillar] ||
								toSafeString(pillar);
							const searchPillar = pillarName.replace("Filar ", "");

							const pillarIds = users
								.filter((u) => {
									if (
										u.pillars &&
										Array.isArray(u.pillars) &&
										u.pillars.length > 0
									) {
										return u.pillars.some((p: unknown) => {
											const pStr = toSafeString(p);
											const normalizedP = pStr.replace("Filar ", "");
											return (
												normalizedP === searchPillar || pStr === pillarName
											);
										});
									}
									if (u.pillar) {
										const uPillarStr = toSafeString(u.pillar);
										const normalizedP = uPillarStr.replace("Filar ", "");
										return (
											normalizedP === searchPillar || uPillarStr === pillarName
										);
									}
									return false;
								})
								.map((u) => toSafeString(u.id));
							onTeamChange(pillarIds);
						}}
					>
						<Briefcase size={14} />
						Tylko z filaru
					</button>
				)}
				<button
					type="button"
					className={`${styles.teamSelector__option} ${filter === "custom" ? styles.teamSelector__optionActive : ""}`}
					onClick={() => setFilter("custom")}
				>
					<UsersIcon size={14} />
					Wybierz ręcznie
				</button>
			</div>

			{(filter === "pillar" || filter === "custom") && (
				<>
					<div className={styles.teamSelector__actions}>
						<button
							type="button"
							className={styles.teamSelector__action}
							onClick={selectAll}
						>
							Zaznacz wszystkich
						</button>
						<button
							type="button"
							className={styles.teamSelector__action}
							onClick={selectNone}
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
										{user.pillars &&
											Array.isArray(user.pillars) &&
											user.pillars.length > 0 && (
												<span className={styles.teamSelector__pillar} hidden>
													{user.pillars.map((p) => toSafeString(p)).join(", ")}
												</span>
											)}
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
					{selectedTeam.length === users.length ? (
						<p className={styles.teamSelector__infoText}>
							Wybrano{" "}
							<strong>
								wszystkich {users.length} {pluralizeUsers(users.length)}
							</strong>
						</p>
					) : (
						<p className={styles.teamSelector__infoText}>
							Wybrano:{" "}
							<strong>
								{selectedTeam.length} {pluralizePeople(selectedTeam.length)}
							</strong>
						</p>
					)}
				</div>
			)}

			<div className={styles.teamSelector__summary}>
				<strong>{selectedTeam.length}</strong> / {users.length}{" "}
				{pluralizeUsers(users.length)}
			</div>
		</div>
	);
}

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

const ROLE_COLORS: Record<string, string> = {
	admin: "roleAdmin",
	coordinator: "roleCoordinator",
	member: "roleMember",
};

interface IdeaModalProps {
	isOpen: boolean;
	onClose: () => void;
	onSubmit: (idea: {
		title: string;
		description: string;
		pillar: string;
	}) => void;
	currentUser: User;
	pillars: string[];
}

function IdeaModal({ isOpen, onClose, onSubmit, pillars }: IdeaModalProps) {
	const [title, setTitle] = useState("");
	const [description, setDescription] = useState("");
	const [pillar, setPillar] = useState("");

	if (!isOpen) return null;

	const handleSubmit = (e: React.FormEvent) => {
		e.preventDefault();
		if (title.trim() && description.trim() && pillar) {
			onSubmit({
				title: title.trim(),
				description: description.trim(),
				pillar,
			});
			setTitle("");
			setDescription("");
			setPillar("");
			onClose();
			toast.success("Pomysł został zgłoszony!");
		} else {
			toast.error("Wypełnij wszystkie pola");
		}
	};

	const pillarOptions = [
		{ value: "", label: "Wybierz filar..." },
		...pillars.map((p) => ({
			value: toSafeString(p),
			label: toSafeString(p),
		})),
	];

	return (
		<div className={styles.modalOverlay} onClick={onClose}>
			<div className={styles.modal} onClick={(e) => e.stopPropagation()}>
				<div className={styles.modal__header}>
					<div className={styles.modal__headerLeft}>
						<Lightbulb size={24} className={styles.modal__icon} />
						<h2 className={styles.modal__title}>Zgłoś pomysł na projekt</h2>
					</div>
					<button className={styles.modal__close} onClick={onClose}>
						<X size={20} />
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
								{pillarOptions.map((opt) => (
									<option key={opt.value} value={opt.value}>
										{opt.label}
									</option>
								))}
							</select>
						</div>

						<div className={styles.modal__info}>
							<AlertCircle size={16} />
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
						>
							Anuluj
						</button>
						<button type="submit" className={styles.modal__btnSave}>
							<Send size={16} />
							Wyślij pomysł
						</button>
					</div>
				</form>
			</div>
		</div>
	);
}

interface IdeaCardProps {
	idea: Idea;
	currentUser: User;
	onVote: (ideaId: string, type: "up" | "down") => void;
	onStatusChange?: (ideaId: string, status: IdeaStatus) => void;
	canManage: boolean;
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
		try {
			const d = new Date(str);
			if (isNaN(d.getTime())) return "Brak daty";
			return d.toLocaleDateString("pl-PL", {
				year: "numeric",
				month: "short",
				day: "numeric",
			});
		} catch {
			return "Brak daty";
		}
	};
	const getPointsLabel = (points: number | string): string => {
		const rawNum = Number(points);
		const value = Number.isNaN(rawNum) ? 0 : rawNum;
		const absPoints = Math.abs(value);

		if (absPoints === 1) return `${value} punkt`;
		if (
			absPoints % 10 >= 2 &&
			absPoints % 10 <= 4 &&
			!(absPoints % 100 >= 12 && absPoints % 100 <= 14)
		) {
			return `${value} punkty`;
		}
		return `${value} punktów`;
	};

	const IconComponent = PILLAR_ICONS[pillarStr as ProjectPillar] || (
		<Briefcase size={16} />
	);
	const pillarLabel = pillars.includes(pillarStr)
		? pillarStr
		: PILLAR_LABELS_FALLBACK[pillarStr] || pillarStr;

	const isUpActive = userVote === "up";
	const isDownActive = userVote === "down";
	const isAuthor = toSafeString(idea.authorId) === toSafeString(currentUser.id);

	return (
		<div className={styles.ideaCard}>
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
					<Users size={14} />
					{toSafeString(idea.authorName)}
				</span>
				<span className={styles.ideaCard__date}>
					<Clock size={14} />
					{formatDate(idea.createdAt)}
				</span>
			</div>

			<div className={styles.ideaCard__votes}>
				{isAuthor ? (
					<>
						<span className={styles.voteCount}>
							<ThumbsUp size={16} />
							{Number(idea.upvotes) || 0}
						</span>
						<span className={styles.voteCount}>
							<ThumbsDown size={16} />
							{Number(idea.downvotes) || 0}
						</span>
						<span className={styles.ideaCard__voteScore}>
							{getPointsLabel(idea.votes)}
						</span>
						<span className={styles.ideaCard__authorBadge}>
							<PenLine size={14} />
							Twój pomysł
						</span>
					</>
				) : (
					<>
						{idea.status === "pending" ? (
							<>
								<button
									className={`${styles.voteBtn} ${styles.voteUp} ${isUpActive ? styles.voteUpActive : ""}`}
									onClick={() => onVote(ideaIdStr, "up")}
									disabled={isUpActive}
								>
									<ThumbsUp size={16} />
									{Number(idea.upvotes) || 0}
								</button>
								<button
									className={`${styles.voteBtn} ${styles.voteDown} ${isDownActive ? styles.voteDownActive : ""}`}
									onClick={() => onVote(ideaIdStr, "down")}
									disabled={isDownActive}
								>
									<ThumbsDown size={16} />
									{Number(idea.downvotes) || 0}
								</button>
								<span className={styles.ideaCard__voteScore}>
									{getPointsLabel(idea.votes)}
								</span>
							</>
						) : (
							<>
								<span className={styles.voteCount}>
									<ThumbsUp size={16} />
									{Number(idea.upvotes) || 0}
								</span>
								<span className={styles.voteCount}>
									<ThumbsDown size={16} />
									{Number(idea.downvotes) || 0}
								</span>
								<span className={styles.ideaCard__voteScore}>
									{getPointsLabel(idea.votes)}
								</span>
							</>
						)}
					</>
				)}
			</div>
			{idea.status === "pending" && (
				<div className={styles.ideaCard__actions}>
					{permissions.includes("canManageAllProjects") && (
						<>
							<button
								className={`${styles.ideaCard__actionBtn} ${styles.ideaCard__actionBtnSuccess}`}
								onClick={() => onStatusChange?.(ideaIdStr, "approved")}
								type="button"
							>
								<CheckCircle size={14} /> Zaakceptuj
							</button>
							<button
								className={`${styles.ideaCard__actionBtn} ${styles.ideaCard__actionBtnDanger}`}
								onClick={() => onStatusChange?.(ideaIdStr, "rejected")}
								type="button"
							>
								<XCircle size={14} /> Odrzuć
							</button>
						</>
					)}

					{permissions.includes("canManagePillarProjects") &&
						getPillarsArray(currentUser?.coordinatorPillars).some((up) =>
							isPillarMatching(up, pillarStr),
						) && (
							<>
								<button
									className={`${styles.ideaCard__actionBtn} ${styles.ideaCard__actionBtnSuccess}`}
									onClick={() => onStatusChange?.(ideaIdStr, "approved")}
									type="button"
								>
									<CheckCircle size={14} /> Zaakceptuj
								</button>
								<button
									className={`${styles.ideaCard__actionBtn} ${styles.ideaCard__actionBtnDanger}`}
									onClick={() => onStatusChange?.(ideaIdStr, "rejected")}
									type="button"
								>
									<XCircle size={14} /> Odrzuć
								</button>
							</>
						)}
				</div>
			)}
		</div>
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

	const fetchTasks = useCallback(async () => {
		try {
			const token = localStorage.getItem("accessToken");
			const response = await fetch("/api/tasks", {
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
			});
			if (response.ok) {
				const data = await response.json();
				const mappedTasks = Array.isArray(data)
					? data.map((task: any) => ({
							id: toSafeString(task.id),
							title: toSafeString(task.title),
							status: toSafeString(task.status),
							priority: toSafeString(task.priority),
							dueDate: toSafeString(task.dueDate),
							assignedToName: toSafeString(
								task.assignedToName,
								"Nieprzypisany",
							),
							projectId: toSafeString(task.projectId ?? task.project_id),
							createdAt: toSafeString(task.createdAt ?? task.created_at),
						}))
					: [];
				setTasks(mappedTasks);
			}
		} catch (error) {
			console.error("Błąd pobierania zadań:", error);
		}
	}, []);

	useEffect(() => {
		fetchTasks();
	}, [fetchTasks]);

	const createTasksForProjectRoles = useCallback(
		async (projectData: Project) => {
			const token = localStorage.getItem("accessToken");
			if (!token) return;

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
						headers: {
							Authorization: `Bearer ${token}`,
							"Content-Type": "application/json",
						},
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
		const token = localStorage.getItem("accessToken");
		if (!token) {
			console.warn(" [REFRESH] Brak tokenu");
			return;
		}

		try {
			const profileRes = await fetch("/api/profile", {
				headers: { Authorization: `Bearer ${token}` },
			});

			let profileData = null;
			if (profileRes.ok) {
				profileData = await profileRes.json();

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
					role: profileData.role as "admin" | "coordinator" | "member",
					pillar: profileData.pillar || null,
					pillars: profileData.pillars || "",
					coordinatorPillars: profileData.coordinatorPillars || [],
				});
			}

			if (profileData?.role) {
				const coordRes = await fetch("/api/user/is-coordinator", {
					headers: { Authorization: `Bearer ${token}` },
				});

				if (coordRes.ok) {
					const coordData = await coordRes.json();

					if (coordData.isCoordinator) {
						const perms: Permission[] = [
							"canManagePillarProjects",
							"canManagePillarIdeas",
						];
						if (coordData.isAdmin) {
							perms.push("canManageAllProjects");
						}
						setPermissions(perms);
					} else {
						const perms = await getCachedPermissions(profileData.role);
						setPermissions(perms);
					}
				} else {
					const perms = await getCachedPermissions(profileData.role);
					setPermissions(perms);
				}
			}

			const ideasRes = await fetch("/api/ideas", {
				headers: { Authorization: `Bearer ${token}` },
			});
			if (ideasRes.ok) {
				const ideasData = await ideasRes.json();
				const mappedIdeas = Array.isArray(ideasData)
					? ideasData.map((idea: any) => ({
							id: toSafeString(idea.id),
							title: toSafeString(idea.title),
							description: toSafeString(idea.description),
							pillar: toSafeString(idea.pillar),
							authorId: toSafeString(idea.author_id, "unknown"),
							authorName: toSafeString(idea.author_name, "Nieznany"),
							status: (idea.status as IdeaStatus) || "pending",
							votes: Number(idea.votes) || 0,
							upvotes: Number(idea.upvotes) || 0,
							downvotes: Number(idea.downvotes) || 0,
							createdAt:
								toSafeString(idea.created_at) || new Date().toISOString(),
							currentUserVote: idea.user_vote || null,
						}))
					: [];
				setIdeas(mappedIdeas);
			}

			const projectsRes = await fetch("/api/projects", {
				headers: { Authorization: `Bearer ${token}` },
			});
			if (projectsRes.ok) {
				const projectsData = await projectsRes.json();
				const mappedProjects = Array.isArray(projectsData)
					? projectsData.map((apiProject: any) => ({
							id: toSafeString(apiProject.id),
							name: toSafeString(apiProject.name),
							description: toSafeString(apiProject.description),
							pillar: mapPillar(apiProject.pillar),
							status: (apiProject.status as ProjectStatus) || "pending",
							estimated_end: toSafeString(apiProject.estimated_end),
							phase_deadlines: apiProject.phase_deadlines || {},
							functional_roles: buildDefaultFunctionalRoles(
								apiProject.functional_roles,
							),
							created_by_name: toSafeString(
								apiProject.created_by_name,
								"Maksym Marczak",
							),
							created_at_label: toSafeString(apiProject.created_at_label),
							coordinator_id: toSafeString(apiProject.coordinator_id),
							team:
								typeof apiProject.team === "string"
									? apiProject.team
											.split(",")
											.map((t: string) => t.trim())
											.filter(Boolean)
									: Array.isArray(apiProject.team)
										? apiProject.team.map((t: unknown) => toSafeString(t))
										: [],
							created_at: toSafeString(apiProject.created_at),
							updated_at: toSafeString(apiProject.updated_at),
						}))
					: [];
				setProjects(mappedProjects);
			}
		} catch (error) {
			console.error(" [REFRESH] Błąd odświeżania:", error);
		}
	}, []);

	useEffect(() => {
		if (import.meta.hot) {
			import.meta.hot.on("vite:afterUpdate", () => {
				setTimeout(() => {
					refreshAllData();
				}, 100);
			});
		}
	}, [refreshAllData]);

	const handleSaveProject = useCallback(
		async (projectToSave: Project, options?: { createRoleTasks?: boolean }) => {
			const token = localStorage.getItem("accessToken");
			if (!token) {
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
						headers: {
							Authorization: `Bearer ${token}`,
							"Content-Type": "application/json",
						},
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

	useEffect(() => {
		if (currentUser?.role) {
			refreshAllData();
		}
	}, [currentUser?.role, refreshAllData]);

	useEffect(() => {
		const loadPermissions = async () => {
			if (!currentUser?.role) return;
			try {
				const token = localStorage.getItem("accessToken");
				const response = await fetch("/api/user/is-coordinator", {
					headers: {
						Authorization: `Bearer ${token}`,
						"Content-Type": "application/json",
					},
				});

				if (response.ok) {
					const data = await response.json();

					if (data.isCoordinator) {
						const perms: Permission[] = [
							"canManagePillarProjects",
							"canManagePillarIdeas",
						];

						if (data.isAdmin) {
							perms.push("canManageAllProjects");
						}

						setPermissions(perms);

						const currentUserData = JSON.parse(
							localStorage.getItem("user") || "{}",
						);
						const leaderTeams = Array.isArray(data.leaderTeams)
							? data.leaderTeams
									.map((t: any) => toSafeString(t?.name))
									.filter(Boolean)
							: [];
						const updatedUser = {
							...currentUserData,
							coordinatorPillars: leaderTeams,
							isCoordinator: true,
						};
						localStorage.setItem("user", JSON.stringify(updatedUser));

						setCurrentUser((prev) =>
							prev
								? {
										...prev,
										coordinatorPillars: leaderTeams,
									}
								: prev,
						);

						return;
					}
				}

				const perms = await getCachedPermissions(currentUser.role);
				setPermissions(perms);
			} catch (error) {
				logger.error(" Błąd pobierania uprawnień:", error);
				const perms = await getCachedPermissions(currentUser.role);
				setPermissions(perms);
			}
		};
		loadPermissions();
	}, [currentUser?.role]);

	useEffect(() => {
		if (contextUser) {
			const userForStorage = {
				id: contextUser.id,
				firstName: contextUser.firstName,
				lastName: contextUser.lastName,
				email: contextUser.email,
				role: contextUser.role,
				pillar: (contextUser as any).pillar || null,
				pillars: (contextUser as any).pillars || [],
				coordinatorPillars: (contextUser as any).coordinatorPillars || [],
			};
			localStorage.setItem("user", JSON.stringify(userForStorage));

			setCurrentUser({
				id: toSafeString(contextUser.id),
				name: `${toSafeString(contextUser.firstName)} ${toSafeString(contextUser.lastName)}`.trim(),
				email: toSafeString(contextUser.email),
				role: contextUser.role as "admin" | "coordinator" | "member",
				pillar: (contextUser as any).pillar || null,
				pillars: (contextUser as any).pillars || "",
				coordinatorPillars: (contextUser as any).coordinatorPillars || [],
			});
		}
	}, [contextUser]);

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

	const handleSubmitIdea = async (idea: {
		title: string;
		description: string;
		pillar: string;
	}) => {
		try {
			const token = localStorage.getItem("accessToken");
			const response = await fetch("/api/ideas", {
				method: "POST",
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					title: idea.title,
					description: idea.description,
					pillar: idea.pillar,
					authorId: currentUser?.id,
					authorName: currentUser?.name,
				}),
			});

			if (!response.ok) {
				const newIdea: Idea = {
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
				setIdeas([newIdea, ...ideas]);
				toast.error("Pomysł zapisany lokalnie (backend niedostępny)", {
					duration: 4000,
				});
				setIsIdeaModalOpen(false);
				return;
			}

			const newIdea = await response.json();
			setIdeas([newIdea, ...ideas]);
			toast.success("Pomysł został zgłoszony!");
			setIsIdeaModalOpen(false);
			sessionStorage.setItem("openIdeasTab", "true");
			setTimeout(() => {
				window.location.reload();
			}, 1500);
		} catch (error) {
			logger.error(" Błąd:", error);
			const newIdea: Idea = {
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
			setIdeas([newIdea, ...ideas]);
			toast.error("Pomysł zapisany lokalnie (backend niedostępny)", {
				duration: 4000,
			});
			setIsIdeaModalOpen(false);
			sessionStorage.setItem("openIdeasTab", "true");
			setTimeout(() => {
				window.location.reload();
			}, 1500);
		}
	};

	const handleVote = async (ideaId: string, type: "up" | "down") => {
		try {
			const token = localStorage.getItem("accessToken");
			const idStr = toSafeString(ideaId);

			const currentIdea = ideas.find((i) => toSafeString(i.id) === idStr);
			if (!currentIdea) return;

			if (currentIdea.currentUserVote === type) {
				toast("Już zagłosowałeś w ten sposób", {
					icon: "ℹ",
					duration: 3000,
				});
				return;
			}

			setIdeas((prevIdeas) =>
				prevIdeas.map((i) => {
					if (toSafeString(i.id) === idStr) {
						let newUpvotes = i.upvotes;
						let newDownvotes = i.downvotes;
						let newVotes = i.votes;

						if (i.currentUserVote === "down" && type === "up") {
							newDownvotes--;
							newUpvotes++;
							newVotes += 2;
						} else if (i.currentUserVote === "up" && type === "down") {
							newUpvotes--;
							newDownvotes++;
							newVotes -= 2;
						} else if (type === "up") {
							newUpvotes++;
							newVotes++;
						} else {
							newDownvotes++;
							newVotes--;
						}

						return {
							...i,
							upvotes: newUpvotes,
							downvotes: newDownvotes,
							votes: newVotes,
							currentUserVote: type,
						};
					}
					return i;
				}),
			);

			const response = await fetch(`/api/ideas/${idStr}/vote`, {
				method: "POST",
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ type }),
			});

			if (!response.ok) throw new Error("Błąd głosowania");
			toast.success("Głos oddany!");
		} catch (error) {
			logger.error(" Błąd:", error);
			toast.error("Nie udało się zagłosować");
		}
	};

	const handleIdeaStatusChange = async (ideaId: string, status: IdeaStatus) => {
		try {
			const token = localStorage.getItem("accessToken");
			const idStr = toSafeString(ideaId);
			const response = await fetch(`/api/ideas/${idStr}/status`, {
				method: "PUT",
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ status }),
			});

			if (!response.ok) throw new Error("Błąd zmiany statusu");

			setIdeas(
				ideas.map((i: Idea) =>
					toSafeString(i.id) === idStr ? { ...i, status } : i,
				),
			);
			toast.success(`Status zmieniony na: ${IDEA_STATUS_LABELS[status]}`);
		} catch (error) {
			logger.error("Błąd:", error);
			toast.error("Nie udało się zmienić statusu");
		}
	};

	useEffect(() => {
		const fetchPillars = async () => {
			try {
				const token = localStorage.getItem("accessToken");
				const response = await fetch("/api/teams", {
					headers: {
						Authorization: `Bearer ${token}`,
						"Content-Type": "application/json",
					},
				});

				if (response.ok) {
					const data = await response.json();
					const pillarNames = Array.isArray(data)
						? data
								.filter(
									(team: any) =>
										toSafeString(team?.name).includes("Filar") &&
										toSafeString(team?.name) !== "Filary organizacji",
								)
								.map((team: any) => toSafeString(team.name))
						: [];
					setPillars(pillarNames);
				}
			} catch (error) {
				logger.error(" Błąd pobierania filarów:", error);
				setPillars([
					"Filar Projektowy",
					"Filar Konferencyjny",
					"Filar Rzeczniczy",
					"Filar Symulacyjny",
				]);
			}
		};

		fetchPillars();
	}, []);

	useEffect(() => {
		const fetchIdeas = async () => {
			setLoading(true);
			try {
				const token = localStorage.getItem("accessToken");
				if (!token) {
					setIdeas([]);
					return;
				}

				const response = await fetch("/api/ideas", {
					headers: {
						Authorization: `Bearer ${token}`,
						"Content-Type": "application/json",
					},
				});

				if (!response.ok) {
					setIdeas([]);
					return;
				}

				const data = await response.json();
				const mappedIdeas = Array.isArray(data)
					? data.map((idea: any) => ({
							id: toSafeString(idea.id),
							title: toSafeString(idea.title),
							description: toSafeString(idea.description),
							pillar: toSafeString(idea.pillar),
							authorId: toSafeString(idea.author_id, "unknown"),
							authorName: toSafeString(idea.author_name, "Nieznany"),
							status: (idea.status as IdeaStatus) || "pending",
							votes: Number(idea.votes) || 0,
							upvotes: Number(idea.upvotes) || 0,
							downvotes: Number(idea.downvotes) || 0,
							createdAt:
								toSafeString(idea.created_at) || new Date().toISOString(),
							currentUserVote: idea.user_vote || null,
						}))
					: [];

				setIdeas(mappedIdeas);
			} catch (error) {
				logger.error(" Błąd pobierania pomysłów:", error);
				setIdeas([]);
			} finally {
				setLoading(false);
			}
		};

		fetchIdeas();
	}, []);

	useEffect(() => {
		if (sessionStorage.getItem("openIdeasTab") === "true") {
			setActiveTab("ideas");
			sessionStorage.removeItem("openIdeasTab");
		}
	}, []);

	useEffect(() => {
		const fetchProjects = async () => {
			setLoading(true);
			try {
				const token = localStorage.getItem("accessToken");
				const response = await fetch("/api/projects", {
					headers: {
						Authorization: `Bearer ${token}`,
						"Content-Type": "application/json",
					},
				});

				if (response.status === 401) {
					safeNavigate("/login", navigate);
					return;
				}

				if (!response.ok) {
					throw new Error(`HTTP error! status: ${response.status}`);
				}

				const data = await response.json();
				const mappedProjects = Array.isArray(data)
					? data.map((apiProject: any) => ({
							id: toSafeString(apiProject.id),
							name: toSafeString(apiProject.name),
							description: toSafeString(apiProject.description),
							pillar: mapPillar(apiProject.pillar),
							status: (apiProject.status as ProjectStatus) || "pending",
							estimated_end: toSafeString(apiProject.estimated_end),
							phase_deadlines: apiProject.phase_deadlines || {},
							functional_roles: buildDefaultFunctionalRoles(
								apiProject.functional_roles,
							),
							created_by_name: toSafeString(
								apiProject.created_by_name,
								"Maksym Marczak",
							),
							created_at_label: toSafeString(apiProject.created_at_label),
							coordinator_id: toSafeString(apiProject.coordinator_id),
							team:
								typeof apiProject.team === "string"
									? apiProject.team
											.split(",")
											.map((t: string) => t.trim())
											.filter(Boolean)
									: Array.isArray(apiProject.team)
										? apiProject.team.map((t: unknown) => toSafeString(t))
										: [],
							created_at: toSafeString(apiProject.created_at),
							updated_at: toSafeString(apiProject.updated_at),
						}))
					: [];

				setProjects(mappedProjects);
			} catch (error) {
				logger.error(" Błąd ładowania projektów:", error);
				setProjects([]);
			} finally {
				setTimeout(() => {
					setLoading(false);
				}, 300);
			}
		};

		fetchProjects();
	}, [navigate]);

	useEffect(() => {
		const fetchUsers = async () => {
			try {
				const token = localStorage.getItem("accessToken");
				const response = await fetch("/api/users", {
					headers: {
						Authorization: `Bearer ${token}`,
						"Content-Type": "application/json",
					},
				});

				if (response.ok) {
					const data = await response.json();
					const mappedUsers = Array.isArray(data)
						? data
								.filter(
									(user: any) =>
										user?.id !== 63 && toSafeString(user?.id) !== "63",
								)
								.map((user: any) => ({
									id: toSafeString(user.id),
									name:
										toSafeString(user.name) ||
										`${toSafeString(user.first_name)} ${toSafeString(user.last_name)}`.trim() ||
										toSafeString(user.email) ||
										"Nieznany",
									email: toSafeString(user.email),
									role: (toSafeString(user.role) || "member") as User["role"],
									pillar: user.pillar || null,
									pillars: Array.isArray(user.pillars) ? user.pillars : [],
								}))
						: [];

					setUsers(mappedUsers);
				}
			} catch (error) {
				logger.error(" Błąd pobierania użytkowników:", error);
			}
		};

		fetchUsers();
	}, []);

	const canManageProject = (project: Project) => {
		if (currentUser?.role === "board") return true;
		if (permissions.includes("canManageAllProjects")) return true;
		if (permissions.includes("canManagePillarProjects")) {
			const pillarName =
				PILLAR_LABELS_FALLBACK[project.pillar as ProjectPillar] ||
				toSafeString(project.pillar);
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
			pillars: currentUser.pillars,
		};
	}, [ideas, currentUser, permissions]);

	const handleAddProject = () => {
		setEditingProject(null);
		setIsModalOpen(true);
	};

	const handleEditProject = (project: Project) => {
		setEditingProject(project);
		setIsModalOpen(true);
	};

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

	const handleDeleteProject = async (id: string) => {
		if (!window.confirm("Czy na pewno chcesz usunąć ten projekt?")) return;

		try {
			const token = localStorage.getItem("accessToken");
			const idStr = toSafeString(id);

			const response = await fetch(`/api/projects/${idStr}`, {
				method: "DELETE",
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
			});

			if (!response.ok) {
				throw new Error(`HTTP error! status: ${response.status}`);
			}

			setProjects(projects.filter((p) => toSafeString(p.id) !== idStr));
		} catch (error) {
			logger.error(" Błąd usuwania projektu:", error);
			alert("Nie udało się usunąć projektu. Spróbuj ponownie.");
		}
	};

	const clearFilters = () => {
		setSearchTerm("");
		setSelectedPillar("all");
		setSelectedStatus("all");
	};

	return (
		<div className={styles.projects}>
			<div className={styles.header}>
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
						className={styles.header__ideaBtn}
						onClick={() => setIsIdeaModalOpen(true)}
					>
						<Lightbulb size={18} />
						Zgłoś pomysł
					</button>
					{canManageProjects && (
						<button
							className={styles.header__addBtn}
							onClick={handleAddProject}
						>
							<Plus size={18} />
							Dodaj projekt
						</button>
					)}
				</div>
			</div>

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
				currentUser &&
				currentUser.coordinatorPillars &&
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
								className={styles.coordinatorStats__number}
								style={{ color: "#f59e0b" }}
							>
								{coordinatorStats.pending}
							</span>
							<span className={styles.coordinatorStats__label}>Oczekujące</span>
						</span>
						<span className={styles.coordinatorStats__item}>
							<span
								className={styles.coordinatorStats__number}
								style={{ color: "#22c55e" }}
							>
								{coordinatorStats.approved}
							</span>
							<span className={styles.coordinatorStats__label}>
								Zaakceptowane
							</span>
						</span>
						<span className={styles.coordinatorStats__item}>
							<span
								className={styles.coordinatorStats__number}
								style={{ color: "#ef4444" }}
							>
								{coordinatorStats.rejected}
							</span>
							<span className={styles.coordinatorStats__label}>Odrzucone</span>
						</span>
					</div>
				)}

			<div className={styles.tabs}>
				<button
					className={`${styles.tab} ${activeTab === "projects" ? styles.tabActive : ""}`}
					onClick={() => setActiveTab("projects")}
				>
					<Briefcase size={16} />
					Projekty
					<span className={styles.tabBadge}>{projects.length}</span>
				</button>
				<button
					className={`${styles.tab} ${activeTab === "ideas" ? styles.tabActive : ""}`}
					onClick={() => setActiveTab("ideas")}
				>
					<Lightbulb size={16} />
					Pomysły
					<span className={styles.tabBadge}>
						{ideas.filter((i) => i.status === "pending").length}
					</span>
				</button>
			</div>

			<div className={styles.filters}>
				<div className={styles.filters__search}>
					<Search size={18} className={styles.filters__searchIcon} />
					<input
						type="text"
						className={styles.filters__searchInput}
						placeholder="Szukaj projektu, koordynatora..."
						value={searchTerm}
						onChange={(e) => setSearchTerm(e.target.value)}
					/>
					{searchTerm && (
						<button
							className={styles.filters__clear}
							onClick={() => setSearchTerm("")}
						>
							<X size={14} />
						</button>
					)}
				</div>

				<div className={styles.filters__group}>
					<Filter size={16} className={styles.filters__groupIcon} />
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
						<button className={styles.filters__reset} onClick={clearFilters}>
							Wyczyść filtry
						</button>
					)}
				</div>
			</div>

			{activeTab === "projects" ? (
				<div className={styles.projectsGrid}>
					{loading ? (
						<div className={styles.loading}>
							<div className={styles.loading__spinner}></div>
						</div>
					) : filteredProjects.length === 0 ? (
						<div className={styles.emptyState}>
							<AlertCircle size={48} className={styles.emptyState__icon} />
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
										className={styles.emptyState__btn}
										onClick={handleAddProject}
									>
										<Plus size={18} />
										Dodaj pierwszy projekt
									</button>
								)}
						</div>
					) : (
						filteredProjects.map((project) => (
							<ProjectCard
								key={toSafeString(project.id)}
								project={project}
								onEdit={handleEditProject}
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
						<div className={styles.loadingContainer}>
							<div className={styles.loading__spinner}></div>
						</div>
					) : filteredIdeas.length === 0 ? (
						<div className={styles.emptyState}>
							<Lightbulb size={48} className={styles.emptyState__icon} />
							<h3 className={styles.emptyState__title}>Brak pomysłów</h3>
							<p className={styles.emptyState__description}>
								Nie ma jeszcze żadnych zgłoszonych pomysłów. Bądź pierwszy i
								zgłoś swój pomysł!
							</p>
							<button
								className={styles.emptyState__btn}
								onClick={() => setIsIdeaModalOpen(true)}
							>
								<Plus size={16} />
								Zgłoś pomysł
							</button>
						</div>
					) : (
						filteredIdeas.map((idea) => (
							<IdeaCard
								key={toSafeString(idea.id)}
								idea={idea}
								currentUser={currentUser!}
								onVote={handleVote}
								onStatusChange={handleIdeaStatusChange}
								canManage={canManageProjects}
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
				currentUser={currentUser!}
				pillars={pillars}
			/>
		</div>
	);
}
