import { useUser } from "@/context/UserContext";
import { getCachedPermissions, type Permission } from "@/utils/permissions";
import { useState, useMemo, useEffect } from "react";
import { useCallback } from "react";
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
	Layers,
	ChevronDown,
	ChevronRight,
	Lightbulb,
	Send,
	XCircle,
	ThumbsUp,
	ThumbsDown,
} from "lucide-react";
import styles from "./Projects.module.css";

type IdeaStatus = "pending" | "approved" | "rejected" | "in_progress";
type ProjectStatus = "planning" | "in_progress" | "promotion";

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
	cross_pillar: "Projekt pozafilarowy",
};

type ProjectPillar =
	| "project"
	| "conference"
	| "advocacy"
	| "simulation"
	| "cross_pillar";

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

const getPillarsArray = (pillars: string | string[] | undefined): string[] => {
	if (!pillars) return [];
	if (Array.isArray(pillars)) return pillars;
	if (typeof pillars === "string") {
		return pillars
			.split(",")
			.map((p: string) => p.trim())
			.filter(Boolean);
	}
	return [];
};

const normalizePillarName = (pillar: string): string => {
	if (pillar === "cross_pillar" || pillar === "Projekt pozafilarowy") {
		return "Projekt pozafilarowy";
	}
	if (pillar.startsWith("Filar ")) return pillar;

	const pillarMap: Record<string, string> = {
		Projektowy: "Filar Projektowy",
		Konferencyjny: "Filar Konferencyjny",
		Rzeczniczy: "Filar Rzeczniczy",
		Symulacyjny: "Filar Symulacyjny",
		Pozafilarowy: "Projekt pozafilarowy",
	};

	return pillarMap[pillar] || pillar;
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
	cross_pillar: <Layers size={16} />,
};

const STATUS_LABELS: Record<ProjectStatus, string> = {
	planning: "Faza planowania",
	in_progress: "Faza pracy",
	promotion: "Faza promocji",
};

const STATUS_COLORS: Record<ProjectStatus, string> = {
	planning: styles.statusPlanning,
	in_progress: styles.statusInProgress,
	promotion: styles.statusPromotion,
};

const STATUS_ICONS: Record<ProjectStatus, React.ReactNode> = {
	planning: <Clock size={14} />,
	in_progress: <Pencil size={14} />,
	promotion: <CheckCircle size={14} />,
};

interface ProjectCardProps {
	project: Project;
	onEdit: (project: Project) => void;
	onDelete: (id: string) => void;
	canEdit: boolean;
	users: User[];
	tasks?: Task[];
}

function ProjectCard({
	project,
	onEdit,
	onDelete,
	canEdit,
	users,
	tasks = [],
}: ProjectCardProps) {
	logger.debug(" ProjectCard - projekt:", {
		id: project.id,
		name: project.name,
		coordinator_id: project.coordinator_id,
		users: users.length,
		foundUser: users.find((u) => u.id === project.coordinator_id?.toString()),
	});

	const [isExpanded, setIsExpanded] = useState(false);

	const projectTasks = tasks
		.filter((task) => task.projectId === project.id)
		.sort(
			(a, b) =>
				new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
		)
		.slice(0, 5);

	const getCoordinatorName = (coordinatorId: string) => {
		if (!coordinatorId) return "Brak";
		const user = users.find((u) => u.id === coordinatorId);
		return user ? user.name : "Brak";
	};

	const getTeamMemberName = (member: string) => {
		if (member.includes(" ")) {
			return member;
		}

		if (/^\d+$/.test(member)) {
			const user = users.find((u) => u.id === member);
			if (user) {
				return user.name;
			}

			return `ID: ${member}`;
		}
		return member;
	};

	const displayTeamCount = project.team.filter(
		(member) => member && member.trim() !== "" && member !== "63",
	).length;

	const formatDate = (dateString: string) => {
		if (!dateString) return "Brak daty";

		try {
			const date = new Date(dateString);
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

	return (
		<div className={styles.projectCard}>
			<div className={styles.projectCard__header}>
				<div className={styles.projectCard__titleRow}>
					<h3 className={styles.projectCard__title}>{project.name}</h3>
					<span
						className={`${styles.projectCard__status} ${STATUS_COLORS[project.status]}`}
					>
						{STATUS_ICONS[project.status]}
						{STATUS_LABELS[project.status]}
					</span>
				</div>
				<div className={styles.projectCard__pillar}>
					{PILLAR_ICONS[project.pillar] || <Layers size={16} />}
					{PILLAR_LABELS_FALLBACK[project.pillar] || project.pillar}
				</div>
			</div>

			<div className={styles.projectCard__body}>
				<p className={styles.projectCard__description}>{project.description}</p>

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
								<li key={task.id} className={styles.projectTasks__item}>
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
										{task.title}
									</span>
									<span className={styles.projectTasks__assignee}>
										<UsersIcon size={12} />
										{task.assignedToName}
									</span>
									<span className={styles.projectTasks__due}>
										<Calendar size={12} />
										{new Date(task.dueDate).toLocaleDateString("pl-PL")}
									</span>
								</li>
							))}
						</ul>
					</div>
				)}

				<div className={styles.projectCard__coordinator}>
					<Tag size={14} />
					<span>
						Koordynator:{" "}
						<strong>
							{getCoordinatorName(String(project.coordinator_id))}
						</strong>
					</span>
				</div>

				{isExpanded && (
					<div className={styles.projectCard__team}>
						<h4 className={styles.projectCard__teamTitle}>
							Członkowie zespołu:
						</h4>
						<ul className={styles.projectCard__teamList}>
							{project.team.map((member) => (
								<li key={member} className={styles.projectCard__teamMember}>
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
							Pokaż zespół ({project.team.length})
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
					<button
						className={`${styles.projectCard__actionBtn} ${styles.projectCard__actionBtnDanger}`}
						onClick={() => onDelete(project.id)}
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
	onSave: (project: Project) => void;
	users: User[];
	userPillars?: string[];
	isAdminOrBoard?: boolean;
}

function ProjectModal({
	isOpen,
	project,
	onClose,
	onSave,
	users,
	userPillars = [],
	isAdminOrBoard = false,
}: ProjectModalProps) {
	const [formData, setFormData] = useState<Partial<Project>>(
		project || {
			name: "",
			description: "",
			pillar: "cross_pillar",
			status: "planning",
			estimated_end: "",
			team: [],
			coordinator_id: "",
		},
	);

	const availablePillars = useMemo(() => {
		const corePillars = ["project", "conference", "advocacy", "simulation"];

		if (isAdminOrBoard) {
			return [...corePillars, "cross_pillar"];
		}

		const userPillarKeys = userPillars
			.map((p) => {
				const entry = Object.entries(PILLAR_LABELS_FALLBACK).find(
					([key, label]) => {
						if (key === "cross_pillar") return false;
						if (label === p || key === p) return true;
						const labelWithoutPrefix = label.replace("Filar ", "");
						return labelWithoutPrefix === p;
					},
				);
				return entry ? entry[0] : null;
			})
			.filter(Boolean) as string[];

		// Zawsze pozwalamy utworzyć projekt pozafilarowy (spoza filaru)
		return Array.from(new Set([...userPillarKeys, "cross_pillar"]));
	}, [userPillars, isAdminOrBoard]);

	useEffect(() => {
		if (isOpen && !project && !formData.pillar) {
			if (availablePillars.length === 1) {
				setFormData((prev) => ({
					...prev,
					pillar: availablePillars[0] as ProjectPillar,
				}));
			} else if (userPillars.length === 0) {
				setFormData((prev) => ({
					...prev,
					pillar: "cross_pillar",
				}));
			}
		}
	}, [availablePillars, isOpen, project, formData.pillar, userPillars.length]);

	useEffect(() => {
		if (project) {
			setFormData({
				id: project.id,
				name: project.name || "",
				description: project.description || "",
				pillar: project.pillar || "cross_pillar",
				status: project.status || "planning",
				estimated_end: project.estimated_end || "",
				team: project.team || [],
				coordinator_id: project.coordinator_id || "",
				created_at: project.created_at || "",
				updated_at: project.updated_at || "",
			});
		} else {
			setFormData({
				name: "",
				description: "",
				pillar: userPillars.length === 0 ? "cross_pillar" : "project",
				status: "planning",
				estimated_end: "",
				team: [],
				coordinator_id: "",
			});
		}
	}, [project, isOpen, userPillars.length]);

	if (!isOpen) return null;

	const handleSubmit = (e: React.FormEvent) => {
		e.preventDefault();
		const now = new Date().toISOString().split("T")[0];
		const saveData: Project = {
			id: project?.id || `project-${Date.now()}`,
			name: formData.name || "",
			description: formData.description || "",
			pillar: (formData.pillar as ProjectPillar) || "cross_pillar",
			status: (formData.status as ProjectStatus) || "planning",
			estimated_end: formData.estimated_end || "",
			team: formData.team || [],
			coordinator_id: formData.coordinator_id || "",
			created_at: project?.created_at || now,
			updated_at: now,
		};
		onSave(saveData);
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
							value={formData.name || ""}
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
							value={formData.description || ""}
							onChange={(e) =>
								setFormData({ ...formData, description: e.target.value })
							}
							required
						/>
					</div>

					<div className={styles.modal__row}>
						<div className={styles.modal__field}>
							<label className={styles.modal__label}>Filar / Typ *</label>
							<select
								className={styles.modal__select}
								value={formData.pillar || ""}
								onChange={(e) =>
									setFormData({
										...formData,
										pillar: e.target.value as ProjectPillar,
									})
								}
								required
							>
								<option value="">Wybierz filar lub projekt pozafilarowy</option>
								{availablePillars.map((key) => (
									<option key={key} value={key}>
										{PILLAR_LABELS_FALLBACK[key]}
									</option>
								))}
							</select>
							{formData.pillar === "cross_pillar" && (
								<p
									style={{
										fontSize: "12px",
										color: "#4b5563",
										marginTop: "4px",
									}}
								>
									Projekt pozafilarowy — realizowany poza strukturą konkretnego
									filaru.
								</p>
							)}
						</div>

						<div className={styles.modal__field}>
							<label className={styles.modal__label}>Status *</label>
							<select
								className={styles.modal__select}
								value={formData.status || "planning"}
								onChange={(e) =>
									setFormData({
										...formData,
										status: e.target.value as ProjectStatus,
									})
								}
							>
								<option value="planning">Faza planowania</option>
								<option value="in_progress">Faza pracy</option>
								<option value="promotion">Faza promocji</option>
							</select>
						</div>
					</div>

					<div className={styles.modal__field}>
						<label className={styles.modal__label}>
							Szacowany czas ukończenia *
						</label>
						<input
							type="date"
							className={styles.modal__input}
							value={formData.estimated_end || ""}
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
							value={formData.coordinator_id || ""}
							onChange={(e) =>
								setFormData({ ...formData, coordinator_id: e.target.value })
							}
							required
						>
							<option value="">Wybierz koordynatora</option>
							{users.map((user) => (
								<option key={user.id} value={user.id}>
									{user.name} ({ROLE_LABELS[user.role] || user.role})
								</option>
							))}
						</select>
					</div>

					<div className={styles.modal__field}>
						<label className={styles.modal__label}>Zespół</label>
						<TeamSelector
							users={users}
							selectedTeam={formData.team || []}
							onTeamChange={(team) => setFormData({ ...formData, team })}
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

	useEffect(() => {
		if (filter === "pillar" && (!pillar || pillar === "cross_pillar")) {
			setFilter("all");
		}
	}, [pillar, filter]);

	useEffect(() => {
		if (filter === "all" && selectedTeam.length === 0 && users.length > 0) {
			const allIds = users.map((u) => u.id);
			onTeamChange(allIds);
		}
	}, [filter, users, selectedTeam.length, onTeamChange]);

	useEffect(() => {
		setForceUpdate((prev) => prev + 1);
	}, [filter, pillar]);

	useEffect(() => {
		if (selectedTeam.length > 0) {
			const allUserIds = users.map((u) => u.id);
			const isAllSelected =
				selectedTeam.length === users.length &&
				selectedTeam.every((id) => allUserIds.includes(id));

			if (!isAllSelected && filter === "all") {
				setFilter("custom");
			}
		}
	}, [selectedTeam, users, filter]);

	const filteredUsers = useMemo(() => {
		if (filter === "pillar" && pillar && pillar !== "cross_pillar") {
			const pillarName =
				PILLAR_LABELS_FALLBACK[pillar as ProjectPillar] || pillar;
			const searchPillar = pillarName.replace("Filar ", "");

			return users.filter((u) => {
				if (u.pillars && Array.isArray(u.pillars) && u.pillars.length > 0) {
					return u.pillars.some((p: string) => {
						const normalizedP = p.replace("Filar ", "");
						return normalizedP === searchPillar || p === pillarName;
					});
				}
				if (u.pillar) {
					const normalizedP = u.pillar.replace("Filar ", "");
					return normalizedP === searchPillar || u.pillar === pillarName;
				}
				return false;
			});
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
		const allIds = filteredUsers.map((u) => u.id);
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
						const allIds = users.map((u) => u.id);
						onTeamChange(allIds);
					}}
				>
					<Users size={14} />
					Wszyscy użytkownicy
				</button>

				{pillar && pillar !== "cross_pillar" && (
					<button
						type="button"
						className={`${styles.teamSelector__option} ${filter === "pillar" ? styles.teamSelector__optionActive : ""}`}
						onClick={() => {
							setFilter("pillar");
							const pillarName =
								PILLAR_LABELS_FALLBACK[pillar as ProjectPillar] || pillar;
							const searchPillar = pillarName.replace("Filar ", "");

							const pillarIds = users
								.filter((u) => {
									if (
										u.pillars &&
										Array.isArray(u.pillars) &&
										u.pillars.length > 0
									) {
										return u.pillars.some((p: string) => {
											const normalizedP = p.replace("Filar ", "");
											return normalizedP === searchPillar || p === pillarName;
										});
									}
									if (u.pillar) {
										const normalizedP = u.pillar.replace("Filar ", "");
										return (
											normalizedP === searchPillar || u.pillar === pillarName
										);
									}
									return false;
								})
								.map((u) => u.id);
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
							filteredUsers.map((user) => (
								<label key={user.id} className={styles.teamSelector__item}>
									<input
										type="checkbox"
										checked={selectedTeam.includes(user.id)}
										onChange={() => toggleUser(user.id)}
										className={styles.teamSelector__checkbox}
									/>
									<span className={styles.teamSelector__name}>{user.name}</span>
									<span
										className={`${styles.teamSelector__role} ${styles[ROLE_COLORS[user.role] || ""]}`}
									>
										{ROLE_LABELS[user.role] || user.role}
									</span>
									{user.pillars &&
										Array.isArray(user.pillars) &&
										user.pillars.length > 0 && (
											<span className={styles.teamSelector__pillar} hidden>
												{user.pillars.join(", ")}
											</span>
										)}
									{user.pillar && !user.pillars?.length && (
										<span className={styles.teamSelector__pillar}>
											{user.pillar}
										</span>
									)}
								</label>
							))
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

const mapPillar = (pillar: string): ProjectPillar => {
	if (
		[
			"project",
			"conference",
			"advocacy",
			"simulation",
			"cross_pillar",
		].includes(pillar)
	) {
		return pillar as ProjectPillar;
	}

	const mapping: Record<string, ProjectPillar> = {
		"Filar Projektowy": "project",
		"Filar Konferencyjny": "conference",
		"Filar Rzeczniczy": "advocacy",
		"Filar Symulacyjny": "simulation",
		"Projekt pozafilarowy": "cross_pillar",
		pozafilarowy: "cross_pillar",
		none: "cross_pillar",
	};
	return mapping[pillar] || "cross_pillar";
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
		{ value: "", label: "Wybierz filar lub projekt pozafilarowy..." },
		...pillars.map((p) => ({
			value: p,
			label: p,
		})),
		{
			value: "cross_pillar",
			label: PILLAR_LABELS_FALLBACK.cross_pillar,
		},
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
								Filar / Typ projektu{" "}
								<span className={styles.modal__required}>*</span>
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
								Twój pomysł zostanie przesłany do koordynatora filaru lub
								zarządu (dla projektów pozafilarowych). Inni użytkownicy będą
								mogli głosować na Twój pomysł.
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
	canManage,
	pillars,
	permissions,
}: IdeaCardProps) {
	const userVote = idea.currentUserVote || null;

	const formatDate = (date: string) => {
		if (!date) return "Brak daty";
		try {
			const d = new Date(date);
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
		const value = Number(points);
		const absPoints = Math.abs(value);

		if (absPoints === 1) {
			return `${value} punkt`;
		}

		if (
			absPoints % 10 >= 2 &&
			absPoints % 10 <= 4 &&
			!(absPoints % 100 >= 12 && absPoints % 100 <= 14)
		) {
			return `${value} punkty`;
		}

		return `${value} punktów`;
	};

	const IconComponent = PILLAR_ICONS[idea.pillar as ProjectPillar] || (
		<Layers size={16} />
	);
	const pillarLabel = pillars.includes(idea.pillar)
		? idea.pillar
		: PILLAR_LABELS_FALLBACK[idea.pillar] || idea.pillar;

	const isUpActive = userVote === "up";
	const isDownActive = userVote === "down";
	const isAuthor = idea.authorId === currentUser.id;

	return (
		<div className={styles.ideaCard}>
			<div className={styles.ideaCard__header}>
				<div className={styles.ideaCard__titleRow}>
					<h3 className={styles.ideaCard__title}>{idea.title}</h3>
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

			<p className={styles.ideaCard__description}>{idea.description}</p>

			<div className={styles.ideaCard__meta}>
				<span className={styles.ideaCard__author}>
					<Users size={14} />
					{idea.authorName}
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
							{idea.upvotes}
						</span>
						<span className={styles.voteCount}>
							<ThumbsDown size={16} />
							{idea.downvotes}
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
									onClick={() => onVote(idea.id, "up")}
									disabled={isUpActive}
								>
									<ThumbsUp size={16} />
									{idea.upvotes}
								</button>
								<button
									className={`${styles.voteBtn} ${styles.voteDown} ${isDownActive ? styles.voteDownActive : ""}`}
									onClick={() => onVote(idea.id, "down")}
									disabled={isDownActive}
								>
									<ThumbsDown size={16} />
									{idea.downvotes}
								</button>
								<span className={styles.ideaCard__voteScore}>
									{getPointsLabel(idea.votes)}
								</span>
							</>
						) : (
							<>
								<span className={styles.voteCount}>
									<ThumbsUp size={16} />
									{idea.upvotes}
								</span>
								<span className={styles.voteCount}>
									<ThumbsDown size={16} />
									{idea.downvotes}
								</span>
								<span className={styles.ideaCard__voteScore}>
									{getPointsLabel(idea.votes)}
								</span>
							</>
						)}
					</>
				)}
			</div>

			{canManage && onStatusChange && idea.status === "pending" && (
				<div className={styles.ideaCard__actions}>
					<button
						type="button"
						className={styles.ideaCard__approveBtn}
						onClick={() => onStatusChange(idea.id, "approved")}
					>
						<CheckCircle size={14} />
						Zaakceptuj
					</button>
					<button
						type="button"
						className={styles.ideaCard__rejectBtn}
						onClick={() => onStatusChange(idea.id, "rejected")}
					>
						<XCircle size={14} />
						Odrzuć
					</button>
				</div>
			)}
		</div>
	);
}
