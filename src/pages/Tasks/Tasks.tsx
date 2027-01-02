import React, { useState, useEffect, useCallback, useMemo, memo } from "react";
import { toast } from "react-hot-toast";
import { ConfirmDialog } from "../../components/common/ConfirmDialog";
import { UserGroupManager } from "./UserGroupManager";
import {
	Plus,
	Search,
	Check,
	Clock,
	Edit,
	Trash2,
	Eye,
	User,
	Users,
	Calendar,
	Tag,
	X,
	Folder,
	FolderOpen,
	FolderKanban,
	Send,
	File as FileIcon,
	MessageCircle,
	ChevronDown,
	ChevronUp,
	ChevronRight,
	ChevronsUpDown,
	ChevronsDownUp,
	ArrowUp,
	ArrowDown,
	AlertCircle,
	Bell,
	UserPlus,
	Archive,
} from "lucide-react";
import { FiInfo } from "react-icons/fi";
import styles from "./Tasks.module.css";
import { logger } from "@/utils/logger";
import { TaskRatingModal } from "./TaskRatingModal";

type TaskStatus = "todo" | "in_progress" | "review" | "done";
type TaskPriority = "low" | "medium" | "high" | "urgent";
type GroupByMode =
	| "project"
	| "pillar"
	| "status"
	| "due"
	| "priority"
	| "assignee"
	| "tag"
	| "role"
	| "none";
type SortByMode = "priority" | "dueDate" | "title" | "status" | "assignee";
type SortDir = "asc" | "desc";
type QuickView = "all" | "mine" | "assigned_by_me" | "overdue" | "week";

interface TeamOption {
	id?: string;
	name: string;
	coordinatorId?: string;
	coordinatorName?: string;
}

interface TaskAssignee {
	id: string;
	userId: string;
	userName: string;
	status: TaskStatus;
	startedAt: string | null;
	completedAt: string | null;
}

interface Task {
	id: string;
	title: string;
	description: string;
	status: TaskStatus;
	priority: TaskPriority;
	assignedTo: string;
	assignedToName: string;
	assignedUsers?: string[];
	createdBy: string;
	createdByName: string;
	dueDate: string;
	createdAt: string;
	updatedAt: string;
	completedAt?: string;
	tags: string[];
	projectId?: string;
	projectName?: string;
	requiresFeedback?: boolean;
	feedbackType?: string;
	feedbackText?: string;
	feedbackFile?: string;
	feedbackFileName?: string;
	feedbackFileSize?: number;
	feedbackFileType?: string;
	feedbackSubmittedAt?: string;
	assignedType?: "user" | "team" | "pillar" | "role" | "project";
	assignedGroup?: string;
	coordinatorId?: string;
	coordinatorName?: string;
	remindersCount?: number;
	lastRemindedAt?: string;
	isRecurring?: boolean;
	recurrencePattern?: "daily" | "weekly" | "monthly";
	recurrenceEndDate?: string;
	parentTaskId?: string;
	childTasks?: Task[];
	attachments?: {
		id: string;
		name: string;
		url: string;
		size: number;
	}[];
	comments?: {
		id: string;
		userId: string;
		userName: string;
		content: string;
		createdAt: string;
	}[];
	pillar?: string;
	rating?: number;
	rating_comment?: string;
	rated_at?: string;
	rated_by?: string;
	rated_by_name?: string;
	assignees?: TaskAssignee[];
	archivedAt?: string | null;
}

interface CurrentUser {
	id: string;
	name: string;
	role: string;
	teamId?: string;
	teamName?: string;
	teams?: string[];
	teamIds?: string[];
	pillarId?: string;
	pillarName?: string;
	isLeader?: boolean;
	isTeamCoordinator?: boolean;
	isPillarCoordinator?: boolean;
}

interface UserGroup {
	id: string;
	name: string;
	description: string | null;
	is_public: boolean;
	created_by: string;
	created_by_name: string;
	users: { id: string; name: string; email: string }[];
	user_ids: string[];
	created_at: string;
	updated_at: string;
}

interface ArchivedTask extends Task {
	completedAt: string;
	daysToComplete: number;
	timelineStatus: "early" | "on_time" | "late";
	daysDiff: number;
}

interface Comment {
	id: string;
	taskId: string;
	userId: string;
	userName: string;
	content: string;
	createdAt: string;
}

interface TaskRowProps {
	task: Task;
	currentUser: CurrentUser;
	onView: (task: Task) => void;
	onEdit?: (task: Task) => void;
	onDelete?: (task: Task) => void;
	onStatusChange: (task: Task, status: TaskStatus, userId?: string) => void;
	onFeedback?: (task: Task) => void;
	onRemindCoordinator?: (task: Task) => void;
	onClaimTask?: (task: Task) => void;
	onArchive?: (task: Task) => void;
}

interface TaskDetailModalProps {
	isOpen: boolean;
	task: Task | null;
	currentUser: CurrentUser;
	onClose: () => void;
	onEdit?: () => void;
	onRemindCoordinator?: (task: Task) => void;
	onClaimTask?: (task: Task) => void;
}

interface FeedbackModalProps {
	isOpen: boolean;
	task: Task | null;
	onClose: () => void;
	onSubmit: (task: Task, feedbackText: string, file?: File) => void;
}

interface TaskModalProps {
	isOpen: boolean;
	task: Task | null;
	currentUser: CurrentUser;
	members: { id: string; name: string }[];
	projects: { id: string; name: string }[];
	teams?: TeamOption[];
	pillars?: string[];
	onClose: () => void;
	onSave: (task: Task) => void;
}

interface TaskGroup {
	key: string;
	title: string;
	subtitle?: string;
	items: Task[];
	overdue: number;
	doneCount: number;
}

declare global {
	interface Window {
		__tasks?: Task[];
		__currentUser?: CurrentUser;
	}
}

const PAGE_SIZE = 40;
const GROUP_STORAGE_KEY = "tasks_group_by";

const STATUS_LABELS: Record<TaskStatus, string> = {
	todo: "Do zrobienia",
	in_progress: "W trakcie",
	review: "Do weryfikacji",
	done: "Zakończone",
};

const PRIORITY_LABELS: Record<TaskPriority, string> = {
	low: "Niski",
	medium: "Średni",
	high: "Wysoki",
	urgent: "Krytyczny",
};

const PRIORITY_ORDER: Record<TaskPriority, number> = {
	urgent: 0,
	high: 1,
	medium: 2,
	low: 3,
};

const STATUS_ORDER: Record<TaskStatus, number> = {
	in_progress: 0,
	review: 1,
	todo: 2,
	done: 3,
};

const hasElevatedRole = (user: CurrentUser): boolean =>
	user.role === "admin" ||
	user.role === "board" ||
	user.role === "Prezes" ||
	user.role === "Wiceprezes";

const canManageTask = (user: CurrentUser, task: Task): boolean => {
	if (hasElevatedRole(user)) return true;
	if (String(user.id) === String(task.createdBy)) return true;
	if (task.coordinatorId && String(user.id) === String(task.coordinatorId)) {
		return true;
	}

	if (user.isLeader === true) {
		if (user.pillarName && task.pillar && user.pillarName === task.pillar) {
			return true;
		}
		if (
			user.teamName &&
			task.assignedGroup &&
			user.teamName === task.assignedGroup
		) {
			return true;
		}
	}

	return false;
};

const canViewTask = (task: Task, user: CurrentUser): boolean => {
	const userId = String(user.id);
	const taskCreatedBy = String(task.createdBy || "");

	if (hasElevatedRole(user)) return true;
	if (taskCreatedBy && userId === taskCreatedBy) return true;
	if (task.coordinatorId && userId === String(task.coordinatorId)) return true;

	const assignedTo = String(task.assignedTo || "");
	const assignedUsers = (task.assignedUsers || []).map((id) => String(id));
	if (assignedTo === userId || assignedUsers.includes(userId)) {
		return true;
	}

	if (task.assignees?.some((a) => String(a.userId) === userId)) {
		return true;
	}

	const norm = (v?: string | null) => (v || "").trim().toLowerCase();
	const groupNorm = norm(task.assignedGroup);
	const pillarNorm = norm(user.pillarName);

	const userTeamNames = new Set<string>(
		[user.teamName, ...(Array.isArray(user.teams) ? user.teams : [])]
			.map((t) => norm(typeof t === "string" ? t : (t as any)?.name))
			.filter(Boolean),
	);

	const userTeamIds = new Set<string>(
		[
			user.teamId,
			...(Array.isArray(user.teamIds) ? user.teamIds : []),
			...(Array.isArray(user.teams)
				? user.teams.map((t) =>
						typeof t === "object" && t !== null
							? ((t as any).id ?? (t as any).team_id)
							: undefined,
					)
				: []),
		]
			.filter((id) => id !== undefined && id !== null && String(id) !== "")
			.map((id) => String(id)),
	);

	if (task.assignedType === "team") {
		if (task.assignedGroup && userTeamIds.has(String(task.assignedGroup))) {
			return true;
		}
		if (groupNorm && userTeamNames.size > 0) {
			for (const teamNorm of userTeamNames) {
				if (
					groupNorm === teamNorm ||
					groupNorm.includes(teamNorm) ||
					teamNorm.includes(groupNorm)
				) {
					return true;
				}
			}
		}
	}

	if (task.assignedType === "pillar" && groupNorm && pillarNorm) {
		if (
			groupNorm === pillarNorm ||
			groupNorm.includes(pillarNorm) ||
			pillarNorm.includes(groupNorm)
		) {
			return true;
		}
	}

	if (
		task.assignedType === "role" &&
		groupNorm &&
		norm(user.role) === groupNorm
	) {
		return true;
	}

	if (user.isLeader === true && task.pillar && user.pillarName) {
		if (
			task.pillar === user.pillarName ||
			task.pillar.includes(user.pillarName) ||
			user.pillarName.includes(task.pillar)
		) {
			return true;
		}
	}

	return false;
};

const getTeamClaimInfo = (task: Task) => {
	const isTeamTask = task.assignedType === "team";
	if (!isTeamTask) {
		return {
			claimedById: undefined as string | undefined,
			claimedByName: undefined as string | undefined,
			claimedStageStatus: task.status,
		};
	}

	const assignee = task.assignees?.[0];
	if (
		assignee &&
		String(assignee.userId) !== String(task.coordinatorId || "")
	) {
		return {
			claimedById: String(assignee.userId),
			claimedByName:
				assignee.userName || task.assignedToName || "Członek zespołu",
			claimedStageStatus: assignee.status || task.status,
		};
	}

	const coordinatorId = task.coordinatorId ? String(task.coordinatorId) : "";
	const creatorId = task.createdBy ? String(task.createdBy) : "";
	const assignedToId = task.assignedTo ? String(task.assignedTo) : "";

	if (
		assignedToId &&
		assignedToId !== coordinatorId &&
		assignedToId !== creatorId
	) {
		return {
			claimedById: assignedToId,
			claimedByName: task.assignedToName || "Członek zespołu",
			claimedStageStatus: assignee?.status || task.status,
		};
	}

	return {
		claimedById: undefined as string | undefined,
		claimedByName: undefined as string | undefined,
		claimedStageStatus: task.status,
	};
};

const isTaskAssignedToUser = (task: Task, userId: string): boolean => {
	const id = String(userId);
	if (task.assignedType === "team") {
		const claim = getTeamClaimInfo(task);
		if (claim.claimedById) {
			return claim.claimedById === id;
		}
		return Boolean(task.coordinatorId && String(task.coordinatorId) === id);
	}
	return (
		String(task.assignedTo) === id ||
		Boolean(task.assignedUsers?.map(String).includes(id)) ||
		Boolean(task.assignees?.some((a) => String(a.userId) === id))
	);
};

const isTaskCreatedByUser = (task: Task, userId: string): boolean =>
	Boolean(userId) && String(task.createdBy || "") === String(userId);

const getUserAssigneeStatus = (
	task: Task,
	userId?: string,
): TaskStatus | undefined => {
	if (!userId) return undefined;
	const id = String(userId);
	return task.assignees?.find((a) => String(a.userId) === id)?.status;
};

const getEffectiveTaskStatus = (task: Task): TaskStatus => {
	if (task.status === "done") return "done";
	if (task.assignedType === "team") {
		return getTeamClaimInfo(task).claimedStageStatus;
	}
	const isMultiUser = Boolean(
		task.assignedUsers && task.assignedUsers.length > 1,
	);
	if (isMultiUser && task.assignees && task.assignees.length > 0) {
		const allDone = task.assignees.every((a) => a.status === "done");
		if (allDone) return "done";
	}
	return task.status;
};

const calculateDaysToComplete = (task: Task): number => {
	const created = new Date(task.createdAt);
	const completed = new Date(task.completedAt || task.updatedAt);
	const diffTime = Math.abs(completed.getTime() - created.getTime());
	return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
};

const calculateDaysDiff = (task: Task): number => {
	const dueDate = new Date(task.dueDate);
	const completed = new Date(task.completedAt || task.updatedAt);
	return Math.ceil(
		(completed.getTime() - dueDate.getTime()) / (1000 * 60 * 60 * 24),
	);
};

const getTimelineStatus = (task: Task): "early" | "on_time" | "late" => {
	const diffDays = calculateDaysDiff(task);
	if (diffDays < -1) return "early";
	if (diffDays <= 0) return "on_time";
	return "late";
};

const getInitials = (name: string): string => {
	const parts = (name || "").trim().split(/\s+/).filter(Boolean);
	if (parts.length === 0) return "?";
	if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
	return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

const isTaskOverdue = (task: Task, _userId?: string): boolean =>
	Boolean(task.dueDate) &&
	getEffectiveTaskStatus(task) !== "done" &&
	new Date(task.dueDate).getTime() < Date.now();

const formatDueShort = (date: string): string => {
	if (!date) return "Brak terminu";
	const d = new Date(date);
	const today = new Date();
	const tomorrow = new Date(today);
	tomorrow.setDate(tomorrow.getDate() + 1);

	if (d.toDateString() === today.toDateString()) return "Dzisiaj";
	if (d.toDateString() === tomorrow.toDateString()) return "Jutro";
	const sameYear = d.getFullYear() === today.getFullYear();
	return d.toLocaleDateString("pl-PL", {
		day: "numeric",
		month: "short",
		...(sameYear ? {} : { year: "numeric" }),
	});
};

type DueBucket = "overdue" | "today" | "week" | "later" | "none" | "done";

const DUE_BUCKETS: { key: DueBucket; title: string }[] = [
	{ key: "overdue", title: "Po terminie" },
	{ key: "today", title: "Na dziś" },
	{ key: "week", title: "Najbliższe 7 dni" },
	{ key: "later", title: "Później" },
	{ key: "none", title: "Bez terminu" },
	{ key: "done", title: "Zakończone" },
];

const getDueBucket = (task: Task, _userId?: string): DueBucket => {
	if (getEffectiveTaskStatus(task) === "done") return "done";
	if (!task.dueDate) return "none";
	const due = new Date(task.dueDate).getTime();
	const now = new Date();
	const endOfToday = new Date(now);
	endOfToday.setHours(23, 59, 59, 999);
	const endOfWeek = new Date(endOfToday);
	endOfWeek.setDate(endOfWeek.getDate() + 7);

	if (due < now.getTime()) return "overdue";
	if (due <= endOfToday.getTime()) return "today";
	if (due <= endOfWeek.getTime()) return "week";
	return "later";
};

const isDueWithinWeek = (task: Task, userId?: string): boolean => {
	const bucket = getDueBucket(task, userId);
	return bucket === "today" || bucket === "week";
};

const makeGroup = (
	key: string,
	title: string,
	items: Task[],
	userId: string,
	subtitle?: string,
): TaskGroup => ({
	key,
	title,
	subtitle,
	items,
	overdue: items.filter((t) => isTaskOverdue(t, userId)).length,
	doneCount: items.filter((t) => getEffectiveTaskStatus(t) === "done").length,
});

const buildGroups = (
	items: Task[],
	mode: GroupByMode,
	userId: string,
): TaskGroup[] => {
	if (mode === "none") {
		return [makeGroup("all", "Wszystkie zadania", items, userId)];
	}

	if (mode === "status") {
		const order: TaskStatus[] = ["in_progress", "review", "todo", "done"];
		return order
			.map((st) =>
				makeGroup(
					st,
					STATUS_LABELS[st],
					items.filter((t) => getEffectiveTaskStatus(t) === st),
					userId,
				),
			)
			.filter((g) => g.items.length > 0);
	}

	if (mode === "priority") {
		const order: TaskPriority[] = ["urgent", "high", "medium", "low"];
		return order
			.map((pr) =>
				makeGroup(
					pr,
					PRIORITY_LABELS[pr],
					items.filter((t) => t.priority === pr),
					userId,
				),
			)
			.filter((g) => g.items.length > 0);
	}

	if (mode === "due") {
		return DUE_BUCKETS.map((b) =>
			makeGroup(
				b.key,
				b.title,
				items.filter((t) => getDueBucket(t, userId) === b.key),
				userId,
			),
		).filter((g) => g.items.length > 0);
	}

	if (
		mode === "assignee" ||
		mode === "project" ||
		mode === "pillar" ||
		mode === "tag"
	) {
		const emptyLabel =
			mode === "assignee"
				? "Bez wykonawcy"
				: mode === "project"
					? "Bez projektu"
					: mode === "pillar"
						? "Bez filaru"
						: "Bez tagu";

		const map = new Map<string, Task[]>();
		items.forEach((t) => {
			const raw =
				mode === "assignee"
					? t.assignedType === "team"
						? getTeamClaimInfo(t).claimedByName || t.assignedToName
						: t.assignedToName
					: mode === "project"
						? t.projectName || ""
						: mode === "pillar"
							? t.pillar || ""
							: t.tags?.[0] || "";
			const key = raw && raw !== "Nieznany" ? raw.trim() : emptyLabel;
			const list = map.get(key);
			if (list) list.push(t);
			else map.set(key, [t]);
		});

		return Array.from(map.entries())
			.sort(([a], [b]) => {
				if (a === emptyLabel) return 1;
				if (b === emptyLabel) return -1;
				return a.localeCompare(b, "pl");
			})
			.map(([key, list]) =>
				makeGroup(
					key,
					key,
					list,
					userId,
					mode === "tag" ? "Według głównego tagu" : undefined,
				),
			);
	}

	const mine = items.filter((t) => isTaskAssignedToUser(t, userId));
	const created = items.filter(
		(t) => isTaskCreatedByUser(t, userId) && !isTaskAssignedToUser(t, userId),
	);
	const others = items.filter(
		(t) => !isTaskAssignedToUser(t, userId) && !isTaskCreatedByUser(t, userId),
	);

	return [
		makeGroup("mine", "Moje zadania", mine, userId),
		makeGroup("created", "Przydzielone przeze mnie", created, userId),
		makeGroup("others", "Pozostałe", others, userId),
	].filter((g) => g.items.length > 0);
};

function ArchivedTasksList({
	tasks,
	currentUser,
	onView,
	onDelete,
}: {
	tasks: ArchivedTask[];
	currentUser: CurrentUser;
	onView: (task: Task) => void;
	onDelete?: (task: Task) => void;
}) {
	const [limit, setLimit] = useState(PAGE_SIZE);
	const visible = tasks.slice(0, limit);
	const hidden = tasks.length - visible.length;

	if (tasks.length === 0) {
		return <div className={styles.empty}>Brak zarchiwizowanych zadań.</div>;
	}

	const doneCount = tasks.filter(
		(t) => getEffectiveTaskStatus(t) === "done",
	).length;

	return (
		<div className={styles.table}>
			<div className={styles.thead}>
				<span className={styles.thStatic}>Zadanie</span>
				<span className={styles.thStatic}>Status</span>
				<span className={styles.thStatic}>Priorytet</span>
				<span className={styles.thStatic}>Wykonawca</span>
				<span className={styles.thStatic}>Autor</span>
				<span className={styles.thStatic}>Termin</span>
				<span />
			</div>

			<section className={styles.group}>
				<div className={`${styles.groupHead} ${styles.groupHeadOpen}`}>
					<FolderOpen size={15} />
					<span className={styles.groupTitle}>Zarchiwizowane</span>
					<span className={styles.groupCount}>{tasks.length}</span>
					<span className={styles.muted}>
						({doneCount}/{tasks.length} ukończone)
					</span>
				</div>
				{visible.map((task) => (
					<TaskRow
						key={task.id}
						task={task}
						currentUser={currentUser}
						onView={onView}
						onEdit={undefined}
						onDelete={onDelete}
						onStatusChange={() => {}}
						onFeedback={undefined}
					/>
				))}
				{hidden > 0 && (
					<button
						type="button"
						className={styles.showMore}
						onClick={() => setLimit((l) => l + PAGE_SIZE)}
					>
						<ChevronDown size={14} />
						Pokaż więcej ({hidden})
					</button>
				)}
			</section>
		</div>
	);
}

function Comments({ taskId }: { taskId: string; currentUser: CurrentUser }) {
	const [comments, setComments] = useState<Comment[]>([]);
	const [newComment, setNewComment] = useState("");
	const [loading, setLoading] = useState(true);

	const fetchComments = useCallback(async () => {
		try {
			const token = localStorage.getItem("accessToken");
			const response = await fetch(`/api/tasks/${taskId}/comments`, {
				headers: { Authorization: `Bearer ${token}` },
			});
			if (response.ok) {
				const data = await response.json();
				setComments(Array.isArray(data) ? data : []);
			}
		} catch (error) {
			logger.error("Błąd pobierania komentarzy:", error);
		} finally {
			setLoading(false);
		}
	}, [taskId]);

	useEffect(() => {
		fetchComments();
	}, [fetchComments]);

	const addComment = async () => {
		if (!newComment.trim()) return;

		try {
			const token = localStorage.getItem("accessToken");
			const response = await fetch(`/api/tasks/${taskId}/comments`, {
				method: "POST",
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ content: newComment.trim() }),
			});

			if (response.ok) {
				const comment = await response.json();
				setComments((prev) => [...prev, comment]);
				setNewComment("");
				toast.success("Komentarz dodany");
			}
		} catch (error) {
			logger.error("Błąd dodawania komentarza:", error);
			toast.error("Nie udało się dodać komentarza");
		}
	};

	if (loading) {
		return <div className={styles.muted}>Ładowanie komentarzy…</div>;
	}

	return (
		<div className={styles.comments}>
			<h4 className={styles.detail__heading}>
				<MessageCircle size={14} />
				Komentarze ({comments.length})
			</h4>

			<div className={styles.comments__list}>
				{comments.map((comment) => (
					<div key={comment.id} className={styles.comment}>
						<div className={styles.comment__top}>
							<span className={styles.comment__author}>
								<User size={12} />
								{comment.userName}
							</span>
							<span className={styles.comment__date}>
								{new Date(comment.createdAt).toLocaleDateString("pl-PL", {
									day: "numeric",
									month: "short",
									hour: "2-digit",
									minute: "2-digit",
								})}
							</span>
						</div>
						<p className={styles.comment__body}>{comment.content}</p>
					</div>
				))}
				{comments.length === 0 && (
					<p className={styles.muted}>Brak komentarzy.</p>
				)}
			</div>

			<div className={styles.comment__form}>
				<textarea
					className={styles.textarea}
					value={newComment}
					onChange={(e) => setNewComment(e.target.value)}
					placeholder="Dodaj komentarz…"
					rows={2}
				/>
				<button
					type="button"
					className={styles.btnPrimary}
					onClick={addComment}
					disabled={!newComment.trim()}
				>
					<Send size={13} />
					Wyślij
				</button>
			</div>
		</div>
	);
}

function FeedbackModal({
	isOpen,
	task,
	onClose,
	onSubmit,
}: FeedbackModalProps) {
	const [feedbackText, setFeedbackText] = useState("");
	const [file, setFile] = useState<File | null>(null);
	const [errors, setErrors] = useState<Record<string, string>>({});

	useEffect(() => {
		if (!isOpen) {
			setFeedbackText("");
			setFile(null);
			setErrors({});
		}
	}, [isOpen]);

	if (!isOpen || !task) return null;

	const validateForm = () => {
		const nextErrors: Record<string, string> = {};
		if (task.feedbackType === "text" && !feedbackText.trim()) {
			nextErrors.feedbackText = "Odpowiedź tekstowa jest wymagana";
		}
		if (task.feedbackType === "file" && !file) {
			nextErrors.file = "Plik jest wymagany";
		}
		setErrors(nextErrors);
		return Object.keys(nextErrors).length === 0;
	};

	const handleSubmit = (e: React.FormEvent) => {
		e.preventDefault();
		if (!validateForm()) return;
		onSubmit(task, feedbackText, file || undefined);
		onClose();
	};

	return (
		<div className={styles.backdrop} onClick={onClose}>
			<div className={styles.modal} onClick={(e) => e.stopPropagation()}>
				<div className={styles.modal__head}>
					<h2 className={styles.modal__title}>
						Odpowiedź zwrotna: {task.title}
					</h2>
					<button
						type="button"
						className={styles.iconBtn}
						onClick={onClose}
						aria-label="Zamknij"
					>
						<X size={16} />
					</button>
				</div>

				<form onSubmit={handleSubmit} className={styles.modal__form}>
					<div className={styles.modal__body}>
						<p className={styles.muted}>
							{task.feedbackType === "text"
								? "Wpisz odpowiedź tekstową dla tego zadania."
								: "Załącz plik z odpowiedzią dla tego zadania."}
						</p>

						{task.feedbackType === "text" ? (
							<div className={styles.field}>
								<label className={styles.label}>
									Odpowiedź tekstowa <span className={styles.req}>*</span>
								</label>
								<textarea
									className={`${styles.textarea} ${
										errors.feedbackText ? styles.inputError : ""
									}`}
									value={feedbackText}
									onChange={(e) => {
										setFeedbackText(e.target.value);
										if (errors.feedbackText) {
											setErrors((prev) => ({ ...prev, feedbackText: "" }));
										}
									}}
									rows={5}
									placeholder="Treść odpowiedzi…"
								/>
								{errors.feedbackText && (
									<span className={styles.err}>{errors.feedbackText}</span>
								)}
							</div>
						) : (
							<div className={styles.field}>
								<label className={styles.label}>
									Plik <span className={styles.req}>*</span>
								</label>
								<input
									type="file"
									id="feedbackFileInput"
									className={styles.fileHidden}
									onChange={(e) => {
										if (e.target.files?.[0]) {
											setFile(e.target.files[0]);
											if (errors.file) {
												setErrors((prev) => ({ ...prev, file: "" }));
											}
										}
									}}
								/>
								<label htmlFor="feedbackFileInput" className={styles.fileBox}>
									<FileIcon size={15} />
									<span className={styles.fileBox__name}>
										{file ? file.name : "Wybierz plik"}
									</span>
									{file && (
										<button
											type="button"
											className={styles.iconBtn}
											aria-label="Usuń plik"
											onClick={(e) => {
												e.preventDefault();
												e.stopPropagation();
												setFile(null);
												const input = document.getElementById(
													"feedbackFileInput",
												) as HTMLInputElement | null;
												if (input) input.value = "";
											}}
										>
											<X size={13} />
										</button>
									)}
								</label>
								{errors.file && (
									<span className={styles.err}>{errors.file}</span>
								)}
								{file && (
									<span className={styles.muted}>
										{(file.size / 1024).toFixed(1)} KB
									</span>
								)}
							</div>
						)}
					</div>

					<div className={styles.modal__foot}>
						<button
							type="button"
							className={styles.btnSecondary}
							onClick={onClose}
						>
							Anuluj
						</button>
						<button type="submit" className={styles.btnPrimary}>
							<Send size={14} />
							Wyślij
						</button>
					</div>
				</form>
			</div>
		</div>
	);
}

function TaskDetailModal({
	isOpen,
	task,
	currentUser,
	onClose,
	onEdit,
	onRemindCoordinator,
	onClaimTask,
}: TaskDetailModalProps) {
	const [showAllAssigneesDetail, setShowAllAssigneesDetail] = useState(false);

	if (!isOpen || !task) return null;

	const isArchived = Boolean(task.completedAt || task.archivedAt);
	const archivedTask = task as ArchivedTask;
	const displayStatus = getEffectiveTaskStatus(task);
	const isTeamTask = task.assignedType === "team";
	const claimInfo = getTeamClaimInfo(task);
	const isClaimedByMe = Boolean(
		claimInfo.claimedById && claimInfo.claimedById === String(currentUser.id),
	);
	const isClaimedByOther = Boolean(
		claimInfo.claimedById && claimInfo.claimedById !== String(currentUser.id),
	);

	const canClaim =
		!isArchived &&
		displayStatus !== "done" &&
		isTeamTask &&
		!claimInfo.claimedById &&
		Boolean(onClaimTask);

	const formatDate = (date: string) =>
		new Date(date).toLocaleDateString("pl-PL", {
			year: "numeric",
			month: "long",
			day: "numeric",
			hour: "2-digit",
			minute: "2-digit",
		});

	const getDaysText = (days: number) => {
		if (days === 0) return "poniżej 1 dnia";
		if (days === 1) return "1 dzień";
		return `${days} dni`;
	};

	const getTimelineLabel = (status?: string) => {
		switch (status) {
			case "early":
				return "Przed terminem";
			case "on_time":
				return "Na czas";
			case "late":
				return "Po terminie";
			default:
				return "—";
		}
	};

	const handleDownloadFile = async (fileUrl: string, fileName: string) => {
		try {
			const token = localStorage.getItem("accessToken");
			const decodedFileName = decodeURIComponent(fileName);
			const fullUrl = fileUrl.startsWith("/uploads")
				? `/api${fileUrl}`
				: fileUrl;

			const response = await fetch(fullUrl, {
				headers: { Authorization: `Bearer ${token}` },
			});
			if (!response.ok) {
				throw new Error(`Błąd pobierania: ${response.status}`);
			}

			const blob = await response.blob();
			const url = window.URL.createObjectURL(blob);
			const link = document.createElement("a");
			link.href = url;
			link.download = decodedFileName;
			document.body.appendChild(link);
			link.click();
			document.body.removeChild(link);
			setTimeout(() => window.URL.revokeObjectURL(url), 5000);
			toast.success("Plik pobrany");
		} catch (error) {
			logger.error("Błąd pobierania pliku:", error);
			toast.error("Nie udało się pobrać pliku");
		}
	};

	const canInspectAllAssignees =
		isTeamTask ||
		hasElevatedRole(currentUser) ||
		String(currentUser.id) === String(task.createdBy) ||
		(task.coordinatorId &&
			String(currentUser.id) === String(task.coordinatorId));

	const canRemind =
		!isArchived &&
		displayStatus !== "done" &&
		Boolean(onRemindCoordinator) &&
		Boolean(
			task.coordinatorId ||
			(task.assignedType && task.assignedType !== "user") ||
			task.projectId,
		);

	return (
		<div className={styles.backdrop} onClick={onClose}>
			<div
				className={`${styles.modal} ${styles.modalWide}`}
				onClick={(e) => e.stopPropagation()}
			>
				<div className={styles.modal__head}>
					<h2 className={styles.modal__title}>{task.title}</h2>
					<button
						type="button"
						className={styles.iconBtn}
						onClick={onClose}
						aria-label="Zamknij"
					>
						<X size={16} />
					</button>
				</div>

				<div className={styles.modal__body}>
					<div className={styles.detail__metaRow}>
						<div>
							<span className={styles.detail__label}>Status: </span>
							<span className={styles.badge}>
								{STATUS_LABELS[displayStatus]}
							</span>
						</div>
						<div>
							<span className={styles.detail__label}>Priorytet: </span>
							<span className={styles.badge}>
								{PRIORITY_LABELS[task.priority]}
							</span>
						</div>
						{isTeamTask && task.assignedGroup && (
							<div>
								<span className={styles.detail__label}>Zespół: </span>
								<span className={styles.badge}>{task.assignedGroup}</span>
							</div>
						)}
						{task.pillar && (
							<div>
								<span className={styles.detail__label}>Filar: </span>
								<span>{task.pillar}</span>
							</div>
						)}
					</div>

					{isTeamTask && (
						<div className={styles.box}>
							{claimInfo.claimedById ? (
								<>
									<strong>Zadanie przejęte:</strong>{" "}
									{isClaimedByMe
										? "przejąłeś to zadanie"
										: claimInfo.claimedByName}{" "}
									(etap: {STATUS_LABELS[claimInfo.claimedStageStatus]}).{" "}
									{isClaimedByOther &&
										"Pozostali członkowie zespołu nie mogą go wykonywać."}
								</>
							) : (
								<>
									<strong>Zadanie zespołowe:</strong> domyślnie obsługuje je
									koordynator (
									{task.coordinatorName ||
										task.assignedToName ||
										"nieprzypisany"}
									). Członkowie zespołu mogą zgłosić swój udział.
								</>
							)}
						</div>
					)}

					{isArchived && (
						<div className={styles.box}>
							<div className={styles.detail__metaRow}>
								<span>
									<strong>Ukończono:</strong>{" "}
									{formatDate(archivedTask.completedAt || task.updatedAt)}
								</span>
								<span>
									<strong>Czas:</strong>{" "}
									{getDaysText(
										archivedTask.daysToComplete ??
											calculateDaysToComplete(task),
									)}
								</span>
								<span>
									<strong>Terminowość:</strong>{" "}
									{getTimelineLabel(
										archivedTask.timelineStatus ?? getTimelineStatus(task),
									)}
								</span>
							</div>
						</div>
					)}

					<div className={styles.detail__section}>
						<h4 className={styles.detail__heading}>Opis</h4>
						<p className={styles.detail__desc}>
							{task.description || "Brak opisu."}
						</p>
					</div>

					<div className={styles.detail__grid}>
						<div>
							<span className={styles.detail__label}>
								{isTeamTask && claimInfo.claimedByName
									? "Przejmujący"
									: "Koordynator / Wykonawca"}
							</span>
							<div className={styles.detail__val}>
								<User size={14} />
								{claimInfo.claimedByName ||
									task.coordinatorName ||
									task.assignedToName}
							</div>
						</div>
						<div>
							<span className={styles.detail__label}>Autor</span>
							<div className={styles.detail__val}>
								<User size={14} />
								{task.createdByName ||
									(String(task.createdBy) === String(currentUser.id)
										? `${currentUser.name} (Ty)`
										: "Nieznany")}
							</div>
						</div>

						{task.projectId && task.projectName && (
							<div>
								<span className={styles.detail__label}>Projekt</span>
								<div className={styles.detail__val}>
									<FolderKanban size={14} />
									{task.projectName}
								</div>
							</div>
						)}

						<div>
							<span className={styles.detail__label}>Termin</span>
							<div className={styles.detail__val}>
								<Calendar size={14} />
								{formatDate(task.dueDate)}
							</div>
						</div>

						<div>
							<span className={styles.detail__label}>Utworzone</span>
							<div className={styles.detail__val}>
								{formatDate(task.createdAt)}
							</div>
						</div>

						<div>
							<span className={styles.detail__label}>Przypomnienia</span>
							<div className={styles.detail__val}>
								<Bell size={14} />
								<span>
									{task.remindersCount || 0}
									{task.lastRemindedAt
										? ` · ostatnie: ${formatDate(task.lastRemindedAt)}`
										: ""}
								</span>
							</div>
						</div>

						<div>
							<span className={styles.detail__label}>Przypisani</span>
							<div className={styles.detail__val}>
								{task.assignedUsers && task.assignedUsers.length > 0 ? (
									canInspectAllAssignees ? (
										<div className={styles.assigneesDetail}>
											<div className={styles.assigneesDetail__top}>
												<Users size={14} />
												<span>{task.assignedUsers.length} osób</span>
												{task.assignees && task.assignees.length > 2 && (
													<button
														type="button"
														className={styles.linkBtn}
														onClick={() =>
															setShowAllAssigneesDetail((prev) => !prev)
														}
													>
														{showAllAssigneesDetail ? (
															<ChevronUp size={14} />
														) : (
															<ChevronDown size={14} />
														)}
													</button>
												)}
											</div>
											{task.assignees && task.assignees.length > 0 && (
												<div className={styles.assigneesDetail__list}>
													{(showAllAssigneesDetail || task.assignees.length <= 2
														? task.assignees
														: task.assignees.slice(0, 2)
													).map((a) => (
														<div key={a.id} className={styles.assigneeChip}>
															<span>
																{a.userName}
																{a.userId === currentUser.id ? " (Ty)" : ""}
																{task.coordinatorId &&
																String(a.userId) === String(task.coordinatorId)
																	? " · koordynator"
																	: ""}
															</span>
															<span className={styles.badge}>
																{STATUS_LABELS[a.status]}
															</span>
														</div>
													))}
												</div>
											)}
										</div>
									) : (
										<span>
											{isTaskAssignedToUser(task, currentUser.id)
												? "Ty"
												: "Koordynator"}
											{task.assignedUsers.length > 1
												? ` (+${task.assignedUsers.length - 1} innych)`
												: ""}
										</span>
									)
								) : (
									<span>{claimInfo.claimedByName || task.assignedToName}</span>
								)}
							</div>
						</div>
					</div>

					{task.tags.length > 0 && (
						<div className={styles.detail__section}>
							<h4 className={styles.detail__heading}>Tagi</h4>
							<div className={styles.chips}>
								{task.tags.map((tag) => (
									<span key={tag} className={styles.chip}>
										<Tag size={11} />
										{tag}
									</span>
								))}
							</div>
						</div>
					)}

					{task.requiresFeedback && (
						<div className={styles.detail__section}>
							<h4 className={styles.detail__heading}>
								Odpowiedź zwrotna —{" "}
								{task.feedbackSubmittedAt ? "Przesłana" : "Oczekuje"}
							</h4>
							{task.feedbackSubmittedAt ? (
								<div className={styles.box}>
									<span className={styles.muted}>
										Przesłano: {formatDate(task.feedbackSubmittedAt)}
									</span>
									{task.feedbackType === "text" && task.feedbackText && (
										<p className={styles.detail__desc}>{task.feedbackText}</p>
									)}
									{task.feedbackType === "file" && task.feedbackFile && (
										<div>
											<button
												type="button"
												className={styles.btnSecondary}
												onClick={() =>
													handleDownloadFile(
														task.feedbackFile!,
														task.feedbackFileName || "plik.pdf",
													)
												}
											>
												{task.feedbackFileName || "Pobierz plik"}
											</button>
										</div>
									)}
								</div>
							) : (
								<p className={styles.muted}>Brak odpowiedzi zwrotnej.</p>
							)}
						</div>
					)}

					{task.rating !== undefined &&
						task.rating !== null &&
						task.rating > 0 && (
							<div className={styles.detail__section}>
								<h4 className={styles.detail__heading}>Ocena trudności</h4>
								<div className={styles.box}>
									<div>
										<strong>{task.rating}/5</strong>
									</div>
									{task.rating_comment && (
										<p className={styles.detail__desc}>{task.rating_comment}</p>
									)}
									{task.rated_at && (
										<span className={styles.muted}>
											Oceniono: {formatDate(task.rated_at)}
											{task.rated_by_name ? ` — ${task.rated_by_name}` : ""}
										</span>
									)}
								</div>
							</div>
						)}

					<div className={styles.detail__section}>
						<Comments taskId={task.id} currentUser={currentUser} />
					</div>
				</div>

				<div className={styles.modal__foot}>
					<button
						type="button"
						className={styles.btnSecondary}
						onClick={onClose}
					>
						Zamknij
					</button>
					{canClaim && onClaimTask && (
						<button
							type="button"
							className={styles.btnPrimary}
							onClick={() => onClaimTask(task)}
						>
							<UserPlus size={14} />
							Zgłoś się
						</button>
					)}
					{canRemind && onRemindCoordinator && (
						<button
							type="button"
							className={styles.btnSecondary}
							onClick={() => onRemindCoordinator(task)}
						>
							<Bell size={14} />
							Przypomnij koordynatorowi
							{task.remindersCount ? ` (${task.remindersCount})` : ""}
						</button>
					)}
					{!isArchived && onEdit && canManageTask(currentUser, task) && (
						<button
							type="button"
							className={styles.btnPrimary}
							onClick={onEdit}
						>
							<Edit size={14} />
							Edytuj
						</button>
					)}
				</div>
			</div>
		</div>
	);
}

const TaskRow = memo(function TaskRow({
	task,
	currentUser,
	onView,
	onEdit,
	onDelete,
	onStatusChange,
	onFeedback,
	onRemindCoordinator,
	onClaimTask,
	onArchive,
}: TaskRowProps) {
	const [showAllAssignees, setShowAllAssignees] = useState(false);

	const canManage = canManageTask(currentUser, task);
	const isAssignedToMe = isTaskAssignedToUser(task, currentUser.id);
	const isArchived = Boolean(task.completedAt || task.archivedAt);
	const overdue = isTaskOverdue(task, currentUser.id);
	const isTeamTask = task.assignedType === "team";
	const claimInfo = getTeamClaimInfo(task);

	const isMultiUser = Boolean(
		task.assignedUsers && task.assignedUsers.length > 1,
	);

	const currentUserStatus: TaskStatus = isTeamTask
		? claimInfo.claimedStageStatus
		: isMultiUser
			? getUserAssigneeStatus(task, currentUser.id) || task.status
			: task.status;

	const displayStatus: TaskStatus = getEffectiveTaskStatus(task);
	const canChangeStatus = isTeamTask
		? claimInfo.claimedById
			? claimInfo.claimedById === String(currentUser.id)
			: hasElevatedRole(currentUser) ||
				String(currentUser.id) === String(task.createdBy) ||
				(task.coordinatorId &&
					String(currentUser.id) === String(task.coordinatorId))
		: isMultiUser
			? Boolean(
					task.assignedUsers?.map(String).includes(String(currentUser.id)),
				)
			: isAssignedToMe;

	const canClaim =
		!isArchived &&
		displayStatus !== "done" &&
		isTeamTask &&
		!claimInfo.claimedById &&
		Boolean(onClaimTask);

	const canSeeAllAssignees =
		isTeamTask ||
		hasElevatedRole(currentUser) ||
		String(currentUser.id) === String(task.createdBy) ||
		(task.coordinatorId &&
			String(currentUser.id) === String(task.coordinatorId));

	const canRemind =
		!isArchived &&
		displayStatus !== "done" &&
		Boolean(onRemindCoordinator) &&
		Boolean(
			task.coordinatorId ||
			(task.assignedType && task.assignedType !== "user") ||
			task.projectId,
		);

	const coordinatorLabel = task.coordinatorName || task.assignedToName;

	const getAssignedLabel = () => {
		if (isTeamTask) {
			if (claimInfo.claimedByName) {
				return claimInfo.claimedById === String(currentUser.id)
					? `Przejęte przez Ciebie (${STATUS_LABELS[claimInfo.claimedStageStatus]})`
					: `Przejął: ${claimInfo.claimedByName}`;
			}
			const base = `Koordynator: ${coordinatorLabel}`;
			if (isAssignedToMe) {
				return `${base} (Ty też)`;
			}
			return base;
		}
		if (isMultiUser && task.assignees && task.assignees.length > 0) {
			if (canSeeAllAssignees) {
				return `${task.assignees.length} przypisanych`;
			}
			const mine = task.assignees.find(
				(a) => String(a.userId) === String(currentUser.id),
			);
			if (mine) {
				const others = task.assignees.length - 1;
				return others > 0
					? `Ty + ${others} ${others === 1 ? "inny" : "innych"}`
					: "Ty";
			}
			return "Przypisany do Ciebie";
		}
		return task.assignedToName;
	};

	const assignedLabel = getAssignedLabel();
	const authorLabel =
		task.createdByName && task.createdByName !== "Nieznany"
			? String(task.createdBy) === String(currentUser.id)
				? `${task.createdByName} (Ty)`
				: task.createdByName
			: String(task.createdBy) === String(currentUser.id)
				? `${currentUser.name} (Ty)`
				: "Nieznany";

	const canToggleAssignees =
		Boolean(task.assignees && task.assignees.length > 0) &&
		(isMultiUser || isTeamTask) &&
		canSeeAllAssignees;

	return (
		<article
			className={`${styles.row} ${styles[`prio_${task.priority}`] || ""} ${
				isArchived || displayStatus === "done" ? styles.rowMuted : ""
			}`}
		>
			<div className={styles.cellMain}>
				<button
					type="button"
					className={styles.rowTitle}
					onClick={() => onView(task)}
					title={task.description || task.title}
				>
					{task.title}
				</button>
				<div className={styles.rowSub}>
					{isTeamTask && (
						<span className={`${styles.tag} ${styles.tagTeam}`}>
							<Users size={11} />
							Zespół{task.assignedGroup ? `: ${task.assignedGroup}` : ""}
						</span>
					)}
					{isTeamTask && claimInfo.claimedByName && (
						<span className={styles.tag}>
							Przejął: {claimInfo.claimedByName} ·{" "}
							{STATUS_LABELS[claimInfo.claimedStageStatus]}
						</span>
					)}
					{task.projectId && task.projectName && (
						<span className={styles.subItem}>
							<FolderKanban size={12} />
							{task.projectName}
						</span>
					)}
					{task.tags.slice(0, 2).map((tag) => (
						<span key={tag} className={styles.tag}>
							{tag}
						</span>
					))}
					{task.tags.length > 2 && (
						<span className={styles.tag}>+{task.tags.length - 2}</span>
					)}
					{!isArchived &&
						task.requiresFeedback &&
						displayStatus === "done" &&
						!task.feedbackSubmittedAt &&
						onFeedback && (
							<button
								type="button"
								className={styles.linkBtn}
								onClick={() => onFeedback(task)}
							>
								<Send size={12} />
								Dodaj odpowiedź
							</button>
						)}
					{!isArchived && task.requiresFeedback && task.feedbackSubmittedAt && (
						<span className={`${styles.subItem} ${styles.subOk}`}>
							<Check size={12} />
							Odpowiedź przesłana
						</span>
					)}
					<span className={styles.subItem}>
						<User size={12} />
						Autor: {authorLabel}
					</span>

					{Boolean(task.remindersCount) && (
						<span className={styles.subItem}>
							<Bell size={12} />
							Przypomnienia: {task.remindersCount}
						</span>
					)}
				</div>
			</div>

			<div className={styles.rowMeta}>
				<div className={styles.cell}>
					<span className={`${styles.dot} ${styles[`st_${displayStatus}`]}`} />
					<span className={styles.cellLabel}>
						{STATUS_LABELS[displayStatus]}
					</span>
				</div>

				<div className={styles.cell}>
					<span
						className={`${styles.prioMark} ${styles[`pm_${task.priority}`]}`}
						aria-hidden="true"
					>
						<i />
						<i />
						<i />
					</span>
					<span
						className={`${styles.cellLabel} ${
							styles[`prioText_${task.priority}`] || ""
						}`}
					>
						{PRIORITY_LABELS[task.priority]}
					</span>
				</div>

				<div className={styles.cell}>
					<span
						className={`${styles.avatar} ${
							isMultiUser || isTeamTask ? styles.avatarGroup : ""
						}`}
						aria-hidden="true"
					>
						{isMultiUser || isTeamTask ? (
							<Users size={12} />
						) : (
							getInitials(task.assignedToName)
						)}
					</span>
					<span className={styles.cellLabel} title={assignedLabel}>
						{assignedLabel}
					</span>
					{canToggleAssignees && (
						<button
							type="button"
							className={styles.iconBtn}
							onClick={() => setShowAllAssignees((prev) => !prev)}
							aria-label={
								showAllAssignees ? "Ukryj przypisanych" : "Pokaż przypisanych"
							}
							aria-expanded={showAllAssignees}
						>
							{showAllAssignees ? (
								<ChevronUp size={14} />
							) : (
								<ChevronDown size={14} />
							)}
						</button>
					)}
				</div>

				<div className={styles.cell} title={`Autor: ${authorLabel}`}>
					<span className={styles.avatar} aria-hidden="true">
						{getInitials(authorLabel.replace(" (Ty)", ""))}
					</span>
					<span className={styles.cellLabel}>{authorLabel}</span>
				</div>

				<div className={`${styles.cell} ${styles.dueCell}`}>
					<span className={overdue ? styles.overdue : ""}>
						{formatDueShort(task.dueDate)}
					</span>
				</div>
			</div>

			<div className={styles.cellActions}>
				{canClaim && onClaimTask && (
					<button
						type="button"
						className={styles.btnSmall}
						onClick={() => onClaimTask(task)}
					>
						<UserPlus size={12} />
						Zgłoś się
					</button>
				)}

				{!isArchived && canChangeStatus && (
					<>
						{currentUserStatus === "todo" && (
							<button
								type="button"
								className={styles.btnSmall}
								onClick={() =>
									onStatusChange(task, "in_progress", currentUser.id)
								}
							>
								<Clock size={12} />
								Rozpocznij
							</button>
						)}
						{currentUserStatus === "in_progress" && (
							<button
								type="button"
								className={styles.btnSmall}
								onClick={() => onStatusChange(task, "review", currentUser.id)}
							>
								<Eye size={12} />
								Weryfikacja
							</button>
						)}
						{currentUserStatus !== "done" && (
							<button
								type="button"
								className={`${styles.iconBtn} ${styles.iconBtnOk}`}
								onClick={() => onStatusChange(task, "done", currentUser.id)}
								title="Zakończ"
								aria-label={`Zakończ: ${task.title}`}
							>
								<Check size={15} />
							</button>
						)}
					</>
				)}

				<div className={styles.hoverBtns}>
					<button
						type="button"
						className={styles.iconBtn}
						onClick={() => onView(task)}
						title="Szczegóły"
						aria-label={`Szczegóły: ${task.title}`}
					>
						<Eye size={15} />
					</button>

					{canRemind && onRemindCoordinator && (
						<button
							type="button"
							className={styles.iconBtn}
							onClick={() => onRemindCoordinator(task)}
							title={`Przypomnij koordynatorowi${
								task.remindersCount ? ` (${task.remindersCount})` : ""
							}`}
							aria-label={`Przypomnij koordynatorowi: ${task.title}`}
						>
							<Bell size={15} />
						</button>
					)}

					{!isArchived && canManage && onEdit && (
						<button
							type="button"
							className={styles.iconBtn}
							onClick={() => onEdit(task)}
							title="Edytuj"
							aria-label={`Edytuj: ${task.title}`}
						>
							<Edit size={15} />
						</button>
					)}
					{!isArchived && canManage && onArchive && (
						<button
							type="button"
							className={styles.iconBtn}
							onClick={() => onArchive(task)}
							title="Przenieś do archiwum"
							aria-label={`Przenieś do archiwum: ${task.title}`}
						>
							<Archive size={15} />
						</button>
					)}
					{canManage && onDelete && (
						<button
							type="button"
							className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
							onClick={() => onDelete(task)}
							title="Usuń"
							aria-label={`Usuń: ${task.title}`}
						>
							<Trash2 size={15} />
						</button>
					)}
				</div>
			</div>

			{canToggleAssignees && showAllAssignees && task.assignees && (
				<div className={styles.row__assignees}>
					<span className={styles.muted}>
						Przypisani ({task.assignees.length}):
					</span>
					<div className={styles.chips}>
						{task.assignees.map((assignee) => (
							<span key={assignee.id} className={styles.chip}>
								{assignee.userName}
								{String(assignee.userId) === String(currentUser.id)
									? " (Ty)"
									: ""}
								{task.coordinatorId &&
								String(assignee.userId) === String(task.coordinatorId)
									? " · koordynator"
									: ""}{" "}
								— {STATUS_LABELS[assignee.status]}
							</span>
						))}
					</div>
				</div>
			)}
		</article>
	);
});

function TaskModal({
	isOpen,
	task,
	currentUser,
	members,
	projects,
	teams = [],
	pillars = [],
	onClose,
	onSave,
}: TaskModalProps) {
	const [searchUser, setSearchUser] = useState("");
	const [userSuggestions, setUserSuggestions] = useState<
		{ id: string; name: string }[]
	>([]);
	const [selectedUsers, setSelectedUsers] = useState<
		{ id: string; name: string }[]
	>([]);
	const [selectedGroupId, setSelectedGroupId] = useState<string>("");
	const [availabilityConflicts, setAvailabilityConflicts] = useState<
		{ userId: string; userName: string; reason: string; details: string }[]
	>([]);
	const [formData, setFormData] = useState<Partial<Task>>({
		title: "",
		description: "",
		status: "todo",
		priority: "medium",
		assignedTo: "",
		dueDate: "",
		tags: [],
		projectId: "",
		requiresFeedback: false,
		feedbackType: "text",
		assignedType: "user",
		assignedGroup: "",
		coordinatorId: "",
		coordinatorName: "",
		isRecurring: false,
		recurrencePattern: "weekly",
		recurrenceEndDate: "",
	});
	const [newTag, setNewTag] = useState("");
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [groups, setGroups] = useState<UserGroup[]>([]);

	const handleGroupsChange = useCallback((updatedGroups: UserGroup[]) => {
		setGroups(updatedGroups);
	}, []);

	useEffect(() => {
		const fetchGroups = async () => {
			try {
				const token = localStorage.getItem("accessToken");
				const response = await fetch("/api/user-groups", {
					headers: { Authorization: `Bearer ${token}` },
				});
				if (response.ok) {
					const data = await response.json();
					setGroups(Array.isArray(data) ? data : []);
				}
			} catch (error) {
				logger.error("Błąd pobierania grup:", error);
			}
		};
		if (isOpen) {
			fetchGroups();
		}
	}, [isOpen]);

	useEffect(() => {
		const checkAvailability = async () => {
			if (!isOpen || selectedUsers.length === 0 || !formData.dueDate) {
				setAvailabilityConflicts([]);
				return;
			}

			try {
				const token = localStorage.getItem("accessToken");
				const res = await fetch("/api/tasks/check-availability", {
					method: "POST",
					headers: {
						Authorization: `Bearer ${token}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify({
						userIds: selectedUsers.map((u) => u.id),
						dueDate: formData.dueDate,
					}),
				});

				if (res.ok) {
					const data = await res.json();
					setAvailabilityConflicts(data.conflicts || []);
				}
			} catch (e) {
				logger.error("Błąd sprawdzania dostępności:", e);
			}
		};

		checkAvailability();
	}, [isOpen, selectedUsers, formData.dueDate]);

	useEffect(() => {
		if (!isOpen) return;

		if (task) {
			setFormData({
				...task,
				dueDate: task.dueDate
					? new Date(task.dueDate).toISOString().slice(0, 16)
					: "",
				projectId: task.projectId || "",
				requiresFeedback: task.requiresFeedback || false,
				feedbackType: task.feedbackType || "text",
				assignedType: task.assignedType || "user",
				assignedGroup: task.assignedGroup || "",
				coordinatorId: task.coordinatorId || "",
				coordinatorName: task.coordinatorName || "",
				isRecurring: task.isRecurring || false,
				recurrencePattern: task.recurrencePattern || "weekly",
				recurrenceEndDate: task.recurrenceEndDate || "",
				assignedTo: task.assignedTo || "",
			});

			if (task.assignedUsers && task.assignedUsers.length > 0) {
				setSelectedUsers(
					task.assignedUsers.map((id) => {
						const member = members.find((m) => String(m.id) === String(id));
						return { id: String(id), name: member?.name || "Nieznany" };
					}),
				);
			} else if (task.assignedTo) {
				setSelectedUsers([
					{
						id: String(task.assignedTo),
						name: task.assignedToName || "Nieznany",
					},
				]);
			} else {
				setSelectedUsers([]);
			}
		} else {
			setFormData({
				title: "",
				description: "",
				status: "todo",
				priority: "medium",
				assignedTo: "",
				assignedToName: "",
				dueDate: "",
				tags: [],
				projectId: "",
				requiresFeedback: false,
				feedbackType: "text",
				assignedType: "user",
				assignedGroup: "",
				coordinatorId: "",
				coordinatorName: "",
				isRecurring: false,
				recurrencePattern: "weekly",
				recurrenceEndDate: "",
				pillar:
					currentUser.isPillarCoordinator || currentUser.isLeader
						? currentUser.pillarName || ""
						: "",
			});
			setSelectedUsers([]);
		}
		setSelectedGroupId("");
		setSearchUser("");
		setUserSuggestions([]);
		setErrors({});
	}, [isOpen, task, currentUser, members]);

	if (!isOpen) return null;

	const isEdit = Boolean(task);

	const validateForm = () => {
		const nextErrors: Record<string, string> = {};
		if (!formData.title?.trim()) nextErrors.title = "Tytuł jest wymagany";
		if (formData.assignedType === "user" && selectedUsers.length === 0) {
			nextErrors.assignedTo = "Wybierz przynajmniej jednego użytkownika";
		}
		if (formData.assignedType !== "user" && !formData.assignedGroup) {
			nextErrors.assignedGroup = "Wybierz grupę";
		}
		if (!formData.dueDate) nextErrors.dueDate = "Termin jest wymagany";
		setErrors(nextErrors);
		return Object.keys(nextErrors).length === 0;
	};

	const resolveTeamCoordinator = (teamName?: string) => {
		if (!teamName) return { coordinatorId: "", coordinatorName: "" };
		const matchedTeam = teams.find(
			(t) => t.name.trim().toLowerCase() === teamName.trim().toLowerCase(),
		);
		const coordinatorId = matchedTeam?.coordinatorId
			? String(matchedTeam.coordinatorId)
			: "";
		const coordinatorMember = coordinatorId
			? members.find((m) => String(m.id) === coordinatorId)
			: undefined;
		const coordinatorName =
			matchedTeam?.coordinatorName || coordinatorMember?.name || "";
		return { coordinatorId, coordinatorName };
	};

	const handleTeamChange = (teamName: string) => {
		const { coordinatorId, coordinatorName } = resolveTeamCoordinator(teamName);

		setFormData((prev) => ({
			...prev,
			assignedGroup: teamName,
			coordinatorId,
			coordinatorName,
		}));

		if (coordinatorId) {
			setSelectedUsers([
				{
					id: coordinatorId,
					name: coordinatorName || "Koordynator",
				},
			]);
		} else {
			setSelectedUsers([]);
		}

		if (errors.assignedGroup) {
			setErrors((prev) => ({ ...prev, assignedGroup: "" }));
		}
	};

	const handleSubmit = (e: React.FormEvent) => {
		e.preventDefault();
		if (!validateForm()) return;

		const assignedType =
			(formData.assignedType as
				| "user"
				| "team"
				| "pillar"
				| "role"
				| "project") || "user";

		const resolvedTeamCoord =
			assignedType === "team"
				? resolveTeamCoordinator(formData.assignedGroup)
				: { coordinatorId: "", coordinatorName: "" };

		const coordinatorId =
			assignedType === "team"
				? resolvedTeamCoord.coordinatorId || formData.coordinatorId || ""
				: formData.coordinatorId || "";

		const coordinatorName =
			assignedType === "team"
				? resolvedTeamCoord.coordinatorName ||
					(coordinatorId
						? members.find((m) => String(m.id) === String(coordinatorId))?.name
						: "") ||
					formData.coordinatorName ||
					""
				: formData.coordinatorName || "";

		const effectiveUsers =
			assignedType === "team"
				? coordinatorId
					? [
							{
								id: String(coordinatorId),
								name: coordinatorName || "Koordynator",
							},
						]
					: []
				: selectedUsers;

		const saveData: Task = {
			id: task?.id || `task-${Date.now()}`,
			title: formData.title!.trim(),
			description: (formData.description || "").trim(),
			status: (formData.status as TaskStatus) || "todo",
			priority: (formData.priority as TaskPriority) || "medium",
			assignedTo:
				assignedType === "team"
					? coordinatorId || ""
					: coordinatorId ||
						(effectiveUsers.length > 0 ? effectiveUsers[0].id : ""),
			assignedToName:
				assignedType === "team"
					? coordinatorName || "Nieprzypisany koordynator"
					: coordinatorName ||
						(effectiveUsers.length > 0 ? effectiveUsers[0].name : "Nieznany"),
			assignedUsers: effectiveUsers.map((u) => u.id),
			coordinatorId: coordinatorId || undefined,
			coordinatorName: coordinatorName || undefined,
			createdBy: task?.createdBy || currentUser.id,
			createdByName: task?.createdByName || currentUser.name,
			dueDate: formData.dueDate!,
			createdAt: task?.createdAt || new Date().toISOString(),
			updatedAt: new Date().toISOString(),
			tags: formData.tags || [],
			projectId:
				assignedType === "project"
					? formData.assignedGroup || formData.projectId || undefined
					: formData.projectId || undefined,
			requiresFeedback: formData.requiresFeedback || false,
			feedbackType: formData.feedbackType || "text",
			assignedType,
			assignedGroup: formData.assignedGroup || "",
			isRecurring: formData.isRecurring || false,
			recurrencePattern:
				(formData.recurrencePattern as "daily" | "weekly" | "monthly") ||
				"weekly",
			recurrenceEndDate: formData.recurrenceEndDate || "",
			attachments: task?.attachments || [],
			comments: task?.comments || [],
			pillar: formData.pillar || "",
		};

		onSave(saveData);
		onClose();
	};

	const addTag = () => {
		const trimmed = newTag.trim();
		if (trimmed && !formData.tags?.includes(trimmed)) {
			setFormData((prev) => ({
				...prev,
				tags: [...(prev.tags || []), trimmed],
			}));
			setNewTag("");
		}
	};

	const removeTag = (tag: string) => {
		setFormData((prev) => ({
			...prev,
			tags: (prev.tags || []).filter((t) => t !== tag),
		}));
	};

	return (
		<div className={styles.backdrop} onClick={onClose}>
			<div className={styles.modal} onClick={(e) => e.stopPropagation()}>
				<div className={styles.modal__head}>
					<h2 className={styles.modal__title}>
						{isEdit ? "Edytuj zadanie" : "Nowe zadanie"}
					</h2>
					<button
						type="button"
						className={styles.iconBtn}
						onClick={onClose}
						aria-label="Zamknij"
					>
						<X size={16} />
					</button>
				</div>

				<form onSubmit={handleSubmit} className={styles.modal__form}>
					<div className={styles.modal__body}>
						<div className={styles.field}>
							<label className={styles.label}>
								Tytuł <span className={styles.req}>*</span>
							</label>
							<input
								type="text"
								className={`${styles.input} ${
									errors.title ? styles.inputError : ""
								}`}
								value={formData.title || ""}
								onChange={(e) => {
									setFormData({ ...formData, title: e.target.value });
									if (errors.title) setErrors({ ...errors, title: "" });
								}}
								placeholder="np. Przygotowanie raportu"
							/>
							{errors.title && (
								<span className={styles.err}>{errors.title}</span>
							)}
						</div>

						<div className={styles.field}>
							<label className={styles.label}>Opis</label>
							<textarea
								className={styles.textarea}
								value={formData.description || ""}
								onChange={(e) =>
									setFormData({ ...formData, description: e.target.value })
								}
								rows={3}
								placeholder="Opis zadania…"
							/>
						</div>

						<div className={styles.formRow}>
							<div className={styles.field}>
								<label className={styles.label}>Status</label>
								<select
									className={styles.select}
									value={formData.status || "todo"}
									onChange={(e) =>
										setFormData({
											...formData,
											status: e.target.value as TaskStatus,
										})
									}
								>
									<option value="todo">Do zrobienia</option>
									<option value="in_progress">W trakcie</option>
									<option value="review">Do weryfikacji</option>
									<option value="done">Zakończone</option>
								</select>
							</div>

							<div className={styles.field}>
								<label className={styles.label}>Priorytet</label>
								<select
									className={styles.select}
									value={formData.priority || "medium"}
									onChange={(e) =>
										setFormData({
											...formData,
											priority: e.target.value as TaskPriority,
										})
									}
								>
									<option value="low">Niski</option>
									<option value="medium">Średni</option>
									<option value="high">Wysoki</option>
									<option value="urgent">Krytyczny</option>
								</select>
							</div>
						</div>

						<div className={styles.field}>
							<label className={styles.label}>Projekt</label>
							<select
								className={styles.select}
								value={formData.projectId || ""}
								onChange={(e) =>
									setFormData({
										...formData,
										projectId: e.target.value || undefined,
									})
								}
							>
								<option value="">Brak projektu</option>
								{projects.map((p) => (
									<option key={p.id} value={p.id}>
										{p.name}
									</option>
								))}
							</select>
						</div>

						<div className={styles.field}>
							<label className={styles.checkbox}>
								<input
									type="checkbox"
									checked={formData.requiresFeedback || false}
									onChange={(e) =>
										setFormData({
											...formData,
											requiresFeedback: e.target.checked,
										})
									}
								/>
								Wymaga odpowiedzi zwrotnej
							</label>
						</div>

						{formData.requiresFeedback && (
							<div className={styles.field}>
								<label className={styles.label}>Typ odpowiedzi</label>
								<select
									className={styles.select}
									value={formData.feedbackType || "text"}
									onChange={(e) =>
										setFormData({ ...formData, feedbackType: e.target.value })
									}
								>
									<option value="text">Tekst</option>
									<option value="file">Plik</option>
								</select>
							</div>
						)}

						<div className={styles.field}>
							<label className={styles.label}>Filar</label>
							{currentUser.isPillarCoordinator || currentUser.isLeader ? (
								<>
									<input
										type="text"
										className={`${styles.input} ${styles.inputDisabled}`}
										value={currentUser.pillarName || "Brak przypisanego filaru"}
										disabled
									/>
									<span className={styles.muted}>
										Tylko dla filaru {currentUser.pillarName || "użytkownika"}.
									</span>
								</>
							) : (
								<select
									className={styles.select}
									value={formData.pillar || ""}
									onChange={(e) =>
										setFormData({ ...formData, pillar: e.target.value })
									}
								>
									<option value="">Wybierz filar…</option>
									{pillars.map((p) => (
										<option key={p} value={p}>
											{p}
										</option>
									))}
								</select>
							)}
						</div>

						<div className={styles.formRow}>
							<div className={styles.field}>
								<label className={styles.label}>Przypisz do</label>
								<select
									className={styles.select}
									value={formData.assignedType || "user"}
									onChange={(e) => {
										const nextType = e.target.value as
											| "user"
											| "team"
											| "pillar"
											| "role"
											| "project";
										setFormData({
											...formData,
											assignedType: nextType,
											assignedGroup: "",
											coordinatorId: "",
											coordinatorName: "",
										});
										setSelectedUsers([]);
									}}
								>
									<option value="user">Konkretny użytkownik</option>
									<option value="team">Zespół</option>
									<option value="pillar">Filar</option>
									<option value="role">Rola</option>
									<option value="project">Projekt</option>
								</select>
							</div>

							<div className={styles.field}>
								<label className={styles.label}>
									Termin <span className={styles.req}>*</span>
								</label>
								<input
									type="datetime-local"
									className={`${styles.input} ${
										errors.dueDate ? styles.inputError : ""
									}`}
									value={formData.dueDate || ""}
									onChange={(e) => {
										setFormData({ ...formData, dueDate: e.target.value });
										if (errors.dueDate) setErrors({ ...errors, dueDate: "" });
									}}
								/>
								{errors.dueDate && (
									<span className={styles.err}>{errors.dueDate}</span>
								)}
							</div>
						</div>

						{availabilityConflicts.length > 0 && (
							<div className={styles.warnBox}>
								<AlertCircle size={15} />
								<div>
									<strong>Konflikt terminu:</strong>
									<ul className={styles.warnBox__list}>
										{availabilityConflicts.map((c, idx) => (
											<li key={`${c.userId}-${idx}`}>
												<strong>{c.userName}</strong>: {c.details}
											</li>
										))}
									</ul>
								</div>
							</div>
						)}

						<div className={styles.field}>
							<label className={styles.label}>Grupa</label>
							<UserGroupManager
								members={members}
								selectedGroupId={selectedGroupId}
								onSelectGroup={(groupId) => {
									setSelectedGroupId(groupId);
									const group = groups.find((g) => g.id === groupId);
									if (group) {
										setSelectedUsers(
											group.users.map((u) => ({ id: u.id, name: u.name })),
										);
									}
								}}
								onGroupsChange={handleGroupsChange}
							/>
						</div>

						{formData.assignedType === "user" ? (
							<div className={styles.field}>
								<label className={styles.label}>
									Użytkownicy <span className={styles.req}>*</span>
								</label>
								<div className={styles.searchBox}>
									<input
										type="text"
										className={styles.input}
										placeholder="Wpisz imię lub nazwisko…"
										value={searchUser}
										onChange={(e) => {
											const value = e.target.value;
											setSearchUser(value);
											const filtered = members.filter((m) =>
												m.name.toLowerCase().includes(value.toLowerCase()),
											);
											setUserSuggestions(filtered.slice(0, 10));
										}}
									/>
									{userSuggestions.length > 0 && (
										<div className={styles.suggest}>
											{userSuggestions.map((user) => (
												<button
													type="button"
													key={user.id}
													className={styles.suggest__item}
													onClick={() => {
														if (!selectedUsers.some((u) => u.id === user.id)) {
															setSelectedUsers((prev) => [...prev, user]);
														}
														setSearchUser("");
														setUserSuggestions([]);
													}}
												>
													<User size={13} />
													{user.name}
												</button>
											))}
										</div>
									)}
								</div>

								{selectedUsers.length > 0 && (
									<div className={styles.chips}>
										{selectedUsers.map((user) => (
											<span key={user.id} className={styles.chip}>
												{user.name}
												<button
													type="button"
													className={styles.chip__del}
													aria-label={`Usuń ${user.name}`}
													onClick={() =>
														setSelectedUsers((prev) =>
															prev.filter((u) => u.id !== user.id),
														)
													}
												>
													<X size={11} />
												</button>
											</span>
										))}
									</div>
								)}

								{(selectedUsers.length === 0 || errors.assignedTo) && (
									<span className={styles.err}>
										{errors.assignedTo ||
											"Wybierz przynajmniej jednego użytkownika"}
									</span>
								)}
							</div>
						) : (
							<div className={styles.field}>
								<label className={styles.label}>
									{formData.assignedType === "team"
										? "Zespół"
										: formData.assignedType === "pillar"
											? "Filar"
											: formData.assignedType === "project"
												? "Projekt"
												: "Rola"}{" "}
									<span className={styles.req}>*</span>
								</label>
								<select
									className={`${styles.select} ${
										errors.assignedGroup ? styles.inputError : ""
									}`}
									value={formData.assignedGroup || ""}
									onChange={(e) => {
										if (formData.assignedType === "team") {
											handleTeamChange(e.target.value);
											return;
										}
										setFormData({ ...formData, assignedGroup: e.target.value });
										if (errors.assignedGroup) {
											setErrors({ ...errors, assignedGroup: "" });
										}
									}}
								>
									<option value="">Wybierz…</option>
									{formData.assignedType === "team" &&
										teams.map((t) => (
											<option key={t.name} value={t.name}>
												{t.name}
											</option>
										))}
									{formData.assignedType === "pillar" &&
										pillars.map((p) => (
											<option key={p} value={p}>
												{p}
											</option>
										))}
									{formData.assignedType === "project" &&
										projects.map((p) => (
											<option key={p.id} value={p.id}>
												{p.name}
											</option>
										))}
									{formData.assignedType === "role" &&
										[
											{ value: "admin", label: "Administrator" },
											{ value: "board", label: "Zarząd" },
											{ value: "coordinator", label: "Koordynator" },
											{ value: "member", label: "Członek" },
										].map((r) => (
											<option key={r.value} value={r.value}>
												{r.label}
											</option>
										))}
								</select>
								{formData.assignedType === "team" && formData.assignedGroup && (
									<span className={styles.muted}>
										Domyślny koordynator:{" "}
										{formData.coordinatorName ||
											"brak w danych /api/teams (uzupełni backend)"}
										. Zespół zobaczy zadanie i będzie mógł się zgłosić.
									</span>
								)}
								{errors.assignedGroup && (
									<span className={styles.err}>{errors.assignedGroup}</span>
								)}
							</div>
						)}

						<div className={styles.field}>
							<label className={styles.checkbox}>
								<input
									type="checkbox"
									checked={formData.isRecurring || false}
									onChange={(e) =>
										setFormData({ ...formData, isRecurring: e.target.checked })
									}
								/>
								Zadanie cykliczne
							</label>
						</div>

						{formData.isRecurring && (
							<div className={styles.formRow}>
								<div className={styles.field}>
									<label className={styles.label}>Powtarzaj</label>
									<select
										className={styles.select}
										value={formData.recurrencePattern || "weekly"}
										onChange={(e) =>
											setFormData({
												...formData,
												recurrencePattern: e.target.value as
													| "daily"
													| "weekly"
													| "monthly",
											})
										}
									>
										<option value="daily">Codziennie</option>
										<option value="weekly">Co tydzień</option>
										<option value="monthly">Co miesiąc</option>
									</select>
								</div>
								<div className={styles.field}>
									<label className={styles.label}>Koniec powtarzania</label>
									<input
										type="datetime-local"
										className={styles.input}
										value={formData.recurrenceEndDate || ""}
										onChange={(e) =>
											setFormData({
												...formData,
												recurrenceEndDate: e.target.value,
											})
										}
									/>
								</div>
							</div>
						)}

						<div className={styles.field}>
							<label className={styles.label}>Tagi</label>
							<div className={styles.tagRow}>
								<input
									type="text"
									className={styles.input}
									value={newTag}
									onChange={(e) => setNewTag(e.target.value)}
									onKeyDown={(e) => {
										if (e.key === "Enter") {
											e.preventDefault();
											addTag();
										}
									}}
									placeholder="Nowy tag…"
								/>
								<button
									type="button"
									className={styles.btnSecondary}
									onClick={addTag}
									aria-label="Dodaj tag"
								>
									<Plus size={15} />
								</button>
							</div>
							{formData.tags && formData.tags.length > 0 && (
								<div className={styles.chips}>
									{formData.tags.map((tag) => (
										<span key={tag} className={styles.chip}>
											{tag}
											<button
												type="button"
												className={styles.chip__del}
												aria-label={`Usuń tag ${tag}`}
												onClick={() => removeTag(tag)}
											>
												<X size={11} />
											</button>
										</span>
									))}
								</div>
							)}
						</div>
					</div>

					<div className={styles.modal__foot}>
						<button
							type="button"
							className={styles.btnSecondary}
							onClick={onClose}
						>
							Anuluj
						</button>
						<button type="submit" className={styles.btnPrimary}>
							{isEdit ? "Zapisz" : "Dodaj"}
						</button>
					</div>
				</form>
			</div>
		</div>
	);
}

export default function Tasks() {
	const [tasks, setTasks] = useState<Task[]>([]);
	const [members, setMembers] = useState<{ id: string; name: string }[]>([]);
	const [loading, setLoading] = useState(true);
	const [searchTerm, setSearchTerm] = useState("");
	const [filterStatus, setFilterStatus] = useState<string>("all");
	const [filterPriority, setFilterPriority] = useState<string>("all");
	const [quickView, setQuickView] = useState<QuickView>("all");
	const [groupBy, setGroupBy] = useState<GroupByMode>(() => {
		try {
			const saved = localStorage.getItem(
				GROUP_STORAGE_KEY,
			) as GroupByMode | null;
			return saved || "project";
		} catch {
			return "project";
		}
	});
	const [sortBy, setSortBy] = useState<SortByMode>("priority");
	const [sortDir, setSortDir] = useState<SortDir>("asc");
	const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
	const [limits, setLimits] = useState<Record<string, number>>({});

	const [teams, setTeams] = useState<TeamOption[]>([]);
	const [pillars, setPillars] = useState<string[]>([]);
	const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
	const [archivedTasks, setArchivedTasks] = useState<ArchivedTask[]>([]);
	const [showArchived, setShowArchived] = useState(false);
	const [loadingArchived, setLoadingArchived] = useState(false);

	const [isRatingModalOpen, setIsRatingModalOpen] = useState(false);
	const [ratingTask, setRatingTask] = useState<Task | null>(null);
	const [isConfirmOpen, setIsConfirmOpen] = useState(false);
	const [taskToDelete, setTaskToDelete] = useState<Task | null>(null);
	const [isUpdating, setIsUpdating] = useState(false);
	const [isDeleting, setIsDeleting] = useState(false);
	const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
	const [feedbackTask, setFeedbackTask] = useState<Task | null>(null);
	const [isModalOpen, setIsModalOpen] = useState(false);
	const [editingTask, setEditingTask] = useState<Task | null>(null);
	const [selectedTask, setSelectedTask] = useState<Task | null>(null);
	const [isDetailOpen, setIsDetailOpen] = useState(false);
	const [currentUser, setCurrentUser] = useState<CurrentUser>({
		id: "",
		name: "",
		role: "member",
	});

	useEffect(() => {
		try {
			localStorage.setItem(GROUP_STORAGE_KEY, groupBy);
		} catch {
			// pomijamy błąd localStorage
		}
	}, [groupBy]);

	const fetchArchivedTasks = useCallback(async () => {
		try {
			setLoadingArchived(true);
			const token = localStorage.getItem("accessToken");
			const response = await fetch("/api/tasks", {
				headers: { Authorization: `Bearer ${token}` },
			});
			if (!response.ok) return;

			const data = await response.json();
			const threeDaysAgo = new Date();
			threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);

			const archived: ArchivedTask[] = (Array.isArray(data) ? data : [])
				.filter((t: any) => t.status === "done")
				.filter((t: any) => {
					const completedDate = new Date(t.completedAt || t.updatedAt);
					return completedDate <= threeDaysAgo;
				})
				.map((t: any) => {
					const mapped: Task = {
						...t,
						id: String(t.id),
						assignedTo: String(t.assigned_to || t.assignedTo || ""),
						assignedToName:
							t.assigned_to_name || t.assignedToName || "Nieznany",
						createdBy: String(t.created_by ?? t.createdBy ?? ""),
						createdByName: t.created_by_name || t.createdByName || "Nieznany",
						tags: Array.isArray(t.tags) ? t.tags : [],
						completedAt: t.completedAt || t.updatedAt,
					};
					return {
						...mapped,
						completedAt: t.completedAt || t.updatedAt,
						daysToComplete: calculateDaysToComplete(mapped),
						timelineStatus: getTimelineStatus(mapped),
						daysDiff: calculateDaysDiff(mapped),
					};
				})
				.sort(
					(a: ArchivedTask, b: ArchivedTask) =>
						new Date(b.completedAt).getTime() -
						new Date(a.completedAt).getTime(),
				);

			setArchivedTasks(archived);
		} catch (error) {
			logger.error("Błąd pobierania zarchiwizowanych:", error);
		} finally {
			setLoadingArchived(false);
		}
	}, []);

	useEffect(() => {
		if (currentUser.id) {
			fetchArchivedTasks();
		}
	}, [currentUser.id, fetchArchivedTasks]);

	useEffect(() => {
		const fetchTeamsAndPillars = async () => {
			try {
				const token = localStorage.getItem("accessToken");
				const res = await fetch("/api/teams", {
					headers: { Authorization: `Bearer ${token}` },
				});
				if (res.ok) {
					const data = await res.json();
					const list = Array.isArray(data) ? data : [];
					const parsedTeams: TeamOption[] = list
						.filter((t: any) => Boolean(t?.name))
						.map((t: any) => ({
							id: t.id ? String(t.id) : undefined,
							name: String(t.name),
							coordinatorId:
								(t.coordinator_id ?? t.coordinatorId)
									? String(t.coordinator_id ?? t.coordinatorId)
									: undefined,
							coordinatorName:
								t.coordinator_name ||
								t.coordinatorName ||
								(t.coordinator
									? `${t.coordinator.first_name || ""} ${
											t.coordinator.last_name || ""
										}`.trim()
									: undefined),
						}));
					setTeams(parsedTeams);
					setPillars(
						parsedTeams
							.filter((team) => team.name.includes("Filar"))
							.map((team) => team.name),
					);
				}
			} catch (error) {
				logger.error("Błąd pobierania zespołów i filarów:", error);
			}
		};
		fetchTeamsAndPillars();
	}, []);

	useEffect(() => {
		const fetchProjects = async () => {
			try {
				const token = localStorage.getItem("accessToken");
				const res = await fetch("/api/projects", {
					headers: { Authorization: `Bearer ${token}` },
				});
				if (res.ok) {
					const data = await res.json();
					setProjects(
						(Array.isArray(data) ? data : []).map((p: any) => ({
							id: String(p.id),
							name: p.name,
						})),
					);
				}
			} catch (error) {
				logger.error("Błąd pobierania projektów:", error);
			}
		};
		fetchProjects();
	}, []);

	const fetchData = useCallback(async () => {
		try {
			setLoading(true);
			const token = localStorage.getItem("accessToken");
			const headers = { Authorization: `Bearer ${token}` };

			const userRes = await fetch("/api/profile", { headers });
			if (!userRes.ok) {
				throw new Error("Nie udało się pobrać danych użytkownika");
			}
			const userData = await userRes.json();

			const rawTeams = Array.isArray(userData.teams)
				? userData.teams
				: Array.isArray(userData.user_teams)
					? userData.user_teams
					: [];

			const teamNames: string[] = rawTeams
				.map((t: any) => (typeof t === "string" ? t : t?.name || t?.team_name))
				.filter(Boolean);

			const teamIds: string[] = [
				...(Array.isArray(userData.teamIds) ? userData.teamIds : []),
				...(Array.isArray(userData.team_ids) ? userData.team_ids : []),
				...rawTeams.map((t: any) =>
					typeof t === "object" && t !== null ? (t.id ?? t.team_id) : undefined,
				),
			]
				.filter(
					(id: any) => id !== undefined && id !== null && String(id) !== "",
				)
				.map((id: any) => String(id));

			const primaryTeamId =
				(userData.teamId ?? userData.team_id)?.toString() || teamIds[0];
			const primaryTeamName =
				userData.teamName ?? userData.team_name ?? teamNames[0];

			const resolvedUser: CurrentUser = {
				id: userData.id?.toString() || "",
				name:
					`${userData.firstName || ""} ${userData.lastName || ""}`.trim() ||
					"Użytkownik",
				role: userData.role || "member",
				teamId: primaryTeamId,
				teamName: primaryTeamName,
				teams: teamNames,
				teamIds,
				pillarId: userData.pillarId?.toString(),
				pillarName: userData.pillarName,
				isLeader: userData.isLeader === true,
				isPillarCoordinator:
					userData.isPillarCoordinator === true ||
					userData.is_pillar_coordinator === true ||
					userData.isLeader === true,
			};
			setCurrentUser(resolvedUser);

			const membersRes = await fetch("/api/members", { headers });
			if (membersRes.ok) {
				const membersData = await membersRes.json();
				setMembers(
					(Array.isArray(membersData) ? membersData : []).map((m: any) => ({
						id: m.id?.toString() || "",
						name:
							`${m.first_name || ""} ${m.last_name || ""}`.trim() ||
							m.email ||
							"Nieznany",
					})),
				);
			}

			const tasksRes = await fetch("/api/tasks", { headers });
			if (tasksRes.ok) {
				const rawTasks = await tasksRes.json();
				const mappedTasks: Task[] = (
					Array.isArray(rawTasks) ? rawTasks : []
				).map((task: any) => {
					let assignedUsers = task.assigned_users || task.assignedUsers || [];
					if (
						typeof assignedUsers === "string" &&
						assignedUsers.startsWith("[")
					) {
						try {
							assignedUsers = JSON.parse(assignedUsers);
						} catch {
							assignedUsers = [];
						}
					} else if (typeof assignedUsers === "string") {
						assignedUsers = assignedUsers.split(",").filter(Boolean);
					}
					assignedUsers = assignedUsers.map((id: string | number) =>
						String(id),
					);

					const assignees: TaskAssignee[] =
						task.assignees?.map((a: any) => ({
							id: a.id?.toString() || "",
							userId: a.userId?.toString() || a.user_id?.toString() || "",
							userName:
								a.userName ||
								`${a.user?.first_name || ""} ${
									a.user?.last_name || ""
								}`.trim() ||
								"Nieznany",
							status: (a.status as TaskStatus) || "todo",
							startedAt: a.startedAt || a.started_at || null,
							completedAt: a.completedAt || a.completed_at || null,
						})) || [];

					return {
						...task,
						id: String(task.id),
						assignedTo: String(task.assigned_to || task.assignedTo || ""),
						assignedToName:
							task.assigned_to_name || task.assignedToName || "Nieznany",
						assignedUsers,
						projectName: task.project?.name || task.projectName || undefined,
						createdBy: String(
							task.created_by ?? task.createdBy ?? task.created_by_id ?? "",
						),
						createdByName:
							task.created_by_name || task.createdByName || "Nieznany",
						tags: Array.isArray(task.tags) ? task.tags : [],
						assignees,
						assignedType: task.assigned_type || task.assignedType || "user",
						assignedGroup:
							task.assigned_group ||
							task.assignedGroup ||
							task.assigned_group_name ||
							task.team?.name ||
							"",
						coordinatorId: task.coordinator_id
							? String(task.coordinator_id)
							: task.coordinatorId,
						coordinatorName: task.coordinator_name || task.coordinatorName,
						remindersCount: Number(
							task.reminders_count ?? task.remindersCount ?? 0,
						),
						lastRemindedAt: task.last_reminded_at || task.lastRemindedAt,
					};
				});

				const visibleTasks = mappedTasks.filter((task) =>
					canViewTask(task, resolvedUser),
				);

				const threeDaysAgo = new Date();
				threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);

				const active = visibleTasks.filter((task) => {
					if (task.archivedAt) return false;
					if (task.status === "done") {
						const completedAt = task.completedAt || task.updatedAt;
						if (new Date(completedAt) <= threeDaysAgo) {
							return false;
						}
					}
					return true;
				});
				setTasks(active);
				window.__tasks = active;
				window.__currentUser = resolvedUser;
			}
		} catch (error) {
			logger.error("Błąd pobierania danych:", error);
			toast.error("Nie udało się pobrać danych");
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		fetchData();
	}, [fetchData]);

	useEffect(() => {
		setLimits({});
	}, [groupBy, searchTerm, filterStatus, filterPriority, quickView]);

	useEffect(() => {
		setCollapsed({});
	}, [groupBy]);

	const handleOpenRating = (task: Task) => {
		if (task.rated_at) {
			toast("To zadanie zostało już ocenione.", {
				icon: <FiInfo />,
				duration: 4000,
			});
			return;
		}
		setRatingTask(task);
		setIsRatingModalOpen(true);
	};

	const sendRatingNotification = async (taskId: string, rating: number) => {
		try {
			const token = localStorage.getItem("accessToken");
			await fetch("/api/notifications/task-rated", {
				method: "POST",
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					taskId,
					rating,
					ratedBy: currentUser.name,
				}),
			});
		} catch (error) {
			logger.error("Błąd wysyłki powiadomienia:", error);
		}
	};

	const handleSubmitRating = async (
		taskId: string,
		rating: number,
		comment: string,
	) => {
		try {
			const token = localStorage.getItem("accessToken");
			const response = await fetch(`/api/tasks/${taskId}/rate`, {
				method: "POST",
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ rating, comment }),
			});

			const data = await response.json();

			if (!response.ok) {
				if (data.error === "To zadanie zostało już ocenione") {
					toast("To zadanie zostało już przez Ciebie ocenione.", {
						icon: <FiInfo />,
						duration: 4000,
					});
					setIsRatingModalOpen(false);
					setRatingTask(null);
					return;
				}
				throw new Error(data.error || "Błąd zapisu oceny");
			}

			await fetchData();
			await sendRatingNotification(taskId, rating);
			toast.success("Ocena zapisana");
			setIsRatingModalOpen(false);
			setRatingTask(null);
		} catch (error) {
			logger.error("Błąd zapisu oceny:", error);
			toast.error("Nie udało się zapisać oceny");
		}
	};

	const handleOpenFeedback = useCallback((task: Task) => {
		setFeedbackTask(task);
		setIsFeedbackOpen(true);
	}, []);

	const handleClaimTask = useCallback(
		async (task: Task) => {
			if (!currentUser.id) return;
			try {
				const token = localStorage.getItem("accessToken");
				const res = await fetch(`/api/tasks/${task.id}/claim`, {
					method: "POST",
					headers: { Authorization: `Bearer ${token}` },
				});
				if (!res.ok) {
					const err = await res.json().catch(() => ({}));
					throw new Error(
						err.error || "Nie udało się zgłosić do zadania zespołowego",
					);
				}
				toast.success("Zgłoszono Twój udział w zadaniu");
				await fetchData();
			} catch (error) {
				logger.error("Błąd zgłaszania do zadania:", error);
				toast.error(
					error instanceof Error
						? error.message
						: "Nie udało się zgłosić do zadania",
				);
			}
		},
		[currentUser.id, fetchData],
	);

	const handleRemindCoordinator = useCallback(async (task: Task) => {
		try {
			const token = localStorage.getItem("accessToken");
			const res = await fetch(`/api/tasks/${task.id}/remind-coordinator`, {
				method: "POST",
				headers: { Authorization: `Bearer ${token}` },
			});
			if (!res.ok) {
				const err = await res.json().catch(() => ({}));
				throw new Error(err.error || "Nie udało się wysłać przypomnienia");
			}
			const data = await res.json();
			const updatedFields: Partial<Task> = {
				coordinatorId: data.coordinatorId
					? String(data.coordinatorId)
					: task.coordinatorId,
				remindersCount: data.remindersCount ?? (task.remindersCount || 0) + 1,
				lastRemindedAt: data.lastRemindedAt || new Date().toISOString(),
			};

			setTasks((prev) =>
				prev.map((t) => (t.id === task.id ? { ...t, ...updatedFields } : t)),
			);
			setSelectedTask((prev) =>
				prev && prev.id === task.id ? { ...prev, ...updatedFields } : prev,
			);
			toast.success("Wysłano przypomnienie do koordynatora");
		} catch (error) {
			logger.error("Błąd przypomnienia koordynatora:", error);
			toast.error(
				error instanceof Error
					? error.message
					: "Nie udało się wysłać przypomnienia",
			);
		}
	}, []);

	const handleSubmitFeedback = async (
		task: Task,
		feedbackText: string,
		file?: File,
	) => {
		try {
			const token = localStorage.getItem("accessToken");
			const response = file
				? await (() => {
						const formData = new FormData();
						formData.append("feedbackText", feedbackText || "");
						formData.append("file", file);
						return fetch(`/api/tasks/${task.id}/feedback`, {
							method: "POST",
							headers: { Authorization: `Bearer ${token}` },
							body: formData,
						});
					})()
				: await fetch(`/api/tasks/${task.id}/feedback`, {
						method: "POST",
						headers: {
							Authorization: `Bearer ${token}`,
							"Content-Type": "application/json",
						},
						body: JSON.stringify({ feedbackText: feedbackText || "" }),
					});

			if (response.ok) {
				const data = await response.json();
				setTasks((prev) =>
					prev.map((t) =>
						t.id === task.id
							? {
									...t,
									feedbackText: data.feedbackText ?? feedbackText,
									feedbackFile: data.feedbackFile,
									feedbackFileName: data.feedbackFileName,
									feedbackSubmittedAt:
										data.feedbackSubmittedAt || new Date().toISOString(),
								}
							: t,
					),
				);
				toast.success("Odpowiedź przesłana");
				setIsFeedbackOpen(false);
				setFeedbackTask(null);
			} else {
				const error = await response.json();
				throw new Error(error.error || "Błąd zapisu");
			}
		} catch (error) {
			logger.error("Błąd wysyłania odpowiedzi:", error);
			toast.error(
				error instanceof Error
					? error.message
					: "Nie udało się wysłać odpowiedzi",
			);
		}
	};

	const handleViewTask = useCallback((task: Task) => {
		setSelectedTask(task);
		setIsDetailOpen(true);
	}, []);

	const handleAddTask = () => {
		setEditingTask(null);
		setIsModalOpen(true);
	};

	const handleEditTask = useCallback((task: Task) => {
		setEditingTask(task);
		setIsModalOpen(true);
	}, []);

	const handleEditFromDetail = () => {
		if (selectedTask) {
			setIsDetailOpen(false);
			handleEditTask(selectedTask);
		}
	};

	const handleDeleteTask = useCallback((task: Task) => {
		setTaskToDelete(task);
		setIsConfirmOpen(true);
	}, []);
	const handleArchiveTask = useCallback(async (task: Task) => {
		try {
			const token = localStorage.getItem("accessToken");
			const headers = {
				Authorization: `Bearer ${token}`,
				"Content-Type": "application/json",
			};

			const archivedAt = new Date().toISOString();
			let response = await fetch(`/api/tasks/${task.id}/archive`, {
				method: "POST",
				headers,
			});

			if (response.status === 404) {
				response = await fetch(`/api/tasks/${task.id}`, {
					method: "PUT",
					headers,
					body: JSON.stringify({
						...task,
						status: "done",
						completedAt: task.completedAt || archivedAt,
						archivedAt,
					}),
				});
			}

			if (!response.ok) {
				const errText = await response.text();
				throw new Error(errText || `Błąd archiwizacji: ${response.status}`);
			}

			const archivedItem: ArchivedTask = {
				...task,
				status: "done",
				completedAt: task.completedAt || archivedAt,
				archivedAt,
				daysToComplete: calculateDaysToComplete({
					...task,
					completedAt: task.completedAt || archivedAt,
				}),
				timelineStatus: getTimelineStatus({
					...task,
					completedAt: task.completedAt || archivedAt,
				}),
				daysDiff: calculateDaysDiff({
					...task,
					completedAt: task.completedAt || archivedAt,
				}),
			};

			setTasks((prev) => prev.filter((t) => t.id !== task.id));
			setArchivedTasks((prev) => [
				archivedItem,
				...prev.filter((t) => t.id !== task.id),
			]);
			toast.success(`Przeniesiono „${task.title}” do archiwum`);
		} catch (error) {
			logger.error("Błąd archiwizacji:", error);
			toast.error(
				error instanceof Error
					? error.message
					: "Nie udało się przenieść zadania do archiwum",
			);
		}
	}, []);
	const handleConfirmDelete = async () => {
		if (!taskToDelete) return;
		setIsDeleting(true);
		try {
			const token = localStorage.getItem("accessToken");
			const response = await fetch(`/api/tasks/${taskToDelete.id}`, {
				method: "DELETE",
				headers: { Authorization: `Bearer ${token}` },
			});

			if (response.ok) {
				setTasks((prev) => prev.filter((t) => t.id !== taskToDelete.id));
				setArchivedTasks((prev) =>
					prev.filter((t) => t.id !== taskToDelete.id),
				);
				toast.success(`Usunięto „${taskToDelete.title}”`);
			} else {
				const errorText = await response.text();
				toast.error(`Błąd usuwania: ${errorText}`);
			}
		} catch (error) {
			logger.error("Błąd usuwania:", error);
			toast.error("Nie udało się usunąć zadania");
		} finally {
			setIsDeleting(false);
			setIsConfirmOpen(false);
			setTaskToDelete(null);
		}
	};

	const handleCancelDelete = () => {
		setIsConfirmOpen(false);
		setTaskToDelete(null);
	};

	const handleSaveTask = async (task: Task) => {
		try {
			const token = localStorage.getItem("accessToken");
			const isEdit = tasks.some((t) => t.id === task.id);
			const isNumericId = /^\d+$/.test(task.id);

			const pillarValue =
				(currentUser.isLeader || currentUser.isPillarCoordinator) &&
				currentUser.pillarName
					? currentUser.pillarName
					: task.pillar || null;

			const matchedTeam =
				task.assignedType === "team" && task.assignedGroup
					? teams.find(
							(t) =>
								t.name.trim().toLowerCase() ===
								task.assignedGroup!.trim().toLowerCase(),
						)
					: undefined;

			const resolvedCoordinatorId =
				task.assignedType === "team"
					? matchedTeam?.coordinatorId
						? String(matchedTeam.coordinatorId)
						: task.coordinatorId || ""
					: task.coordinatorId || "";

			const resolvedCoordinatorName =
				task.assignedType === "team"
					? matchedTeam?.coordinatorName ||
						(resolvedCoordinatorId
							? members.find(
									(m) => String(m.id) === String(resolvedCoordinatorId),
								)?.name
							: "") ||
						task.coordinatorName ||
						""
					: task.coordinatorName || "";

			const effectiveAssignedUsers =
				task.assignedType === "team"
					? resolvedCoordinatorId
						? [String(resolvedCoordinatorId)]
						: []
					: task.assignedUsers && task.assignedUsers.length > 0
						? task.assignedUsers
						: resolvedCoordinatorId
							? [String(resolvedCoordinatorId)]
							: [];

			const effectiveAssignedTo =
				task.assignedType === "team"
					? resolvedCoordinatorId
					: task.assignedTo ||
						resolvedCoordinatorId ||
						(effectiveAssignedUsers.length > 0
							? effectiveAssignedUsers[0]
							: "");

			if (
				task.isRecurring &&
				task.recurrencePattern &&
				task.recurrenceEndDate
			) {
				const response = await fetch("/api/tasks/recurring", {
					method: "POST",
					headers: {
						Authorization: `Bearer ${token}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify({
						...task,
						assignedTo: effectiveAssignedTo,
						assigned_to: effectiveAssignedTo,
						pillar: pillarValue,
						assignedUsers: effectiveAssignedUsers,
						assignedType: task.assignedType || "user",
						assignedGroup: task.assignedGroup || null,
						coordinatorId: resolvedCoordinatorId || null,
						coordinatorName: resolvedCoordinatorName || null,
					}),
				});

				if (response.ok) {
					const data = await response.json();
					toast.success(`Utworzono ${data.count} zadań cyklicznych`);
					setIsModalOpen(false);
					setEditingTask(null);
					await fetchData();
					return;
				}
			}

			const url =
				isEdit && isNumericId ? `/api/tasks/${task.id}` : "/api/tasks";
			const method = isEdit && isNumericId ? "PUT" : "POST";

			const payload = {
				title: task.title,
				description: task.description,
				status: task.status,
				priority: task.priority,
				assignedTo: effectiveAssignedTo,
				assigned_to: effectiveAssignedTo,
				assignedUsers: effectiveAssignedUsers,
				projectId: task.projectId || null,
				dueDate: task.dueDate,
				tags: task.tags || [],
				requiresFeedback: task.requiresFeedback || false,
				feedbackType: task.feedbackType || "text",
				assignedType: task.assignedType || "user",
				assignedGroup: task.assignedGroup || null,
				coordinatorId: resolvedCoordinatorId || null,
				coordinatorName: resolvedCoordinatorName || null,
				isRecurring: task.isRecurring || false,
				recurrencePattern: task.recurrencePattern || "weekly",
				recurrenceEndDate: task.recurrenceEndDate || null,
				pillar: pillarValue,
				createdBy: task.createdBy || currentUser.id,
			};

			const response = await fetch(url, {
				method,
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify(payload),
			});

			if (response.ok) {
				setIsModalOpen(false);
				setEditingTask(null);
				await fetchData();
				toast.success(
					`Zadanie „${task.title}” zostało ${
						isEdit ? "zaktualizowane" : "dodane"
					}`,
				);
			} else if (response.status === 403) {
				toast.error("Brak uprawnień dla tego filaru lub zespołu");
			} else {
				const errorText = await response.text();
				logger.error("Błąd response:", response.status, errorText);
				let errorMessage = `Błąd zapisu: ${response.status}`;
				try {
					const parsed = JSON.parse(errorText);
					if (parsed?.error) errorMessage = parsed.error;
				} catch {
					if (errorText) errorMessage = errorText;
				}
				throw new Error(errorMessage);
			}
		} catch (error) {
			logger.error("Błąd zapisywania zadania:", error);
			toast.error(
				error instanceof Error
					? error.message
					: "Nie udało się zapisać zadania",
			);
		}
	};
	const handleStatusChange = useCallback(
		async (task: Task, newStatus: TaskStatus, userId?: string) => {
			const targetUserId = userId || currentUser.id;
			const isMultiUser =
				task.assignedType !== "team" &&
				Boolean(task.assignedUsers && task.assignedUsers.length > 1);

			if (isMultiUser) {
				try {
					const token = localStorage.getItem("accessToken");
					const response = await fetch(
						`/api/tasks/${task.id}/assignees/${targetUserId}/status`,
						{
							method: "PUT",
							headers: {
								Authorization: `Bearer ${token}`,
								"Content-Type": "application/json",
							},
							body: JSON.stringify({ status: newStatus }),
						},
					);

					if (response.ok) {
						let allDone = false;
						if (newStatus === "done") {
							const allAssigneesRes = await fetch(
								`/api/tasks/${task.id}/assignees`,
								{ headers: { Authorization: `Bearer ${token}` } },
							);
							const allAssignees = await allAssigneesRes.json();
							const assignedList = task.assignedUsers || [];
							allDone = assignedList.every((uid) => {
								const found = (
									Array.isArray(allAssignees) ? allAssignees : []
								).find((a: any) => String(a.userId) === String(uid));
								return found && found.status === "done";
							});

							if (allDone) {
								await fetch(`/api/tasks/${task.id}`, {
									method: "PUT",
									headers: {
										Authorization: `Bearer ${token}`,
										"Content-Type": "application/json",
									},
									body: JSON.stringify({ ...task, status: "done" }),
								});
							}

							toast.success(
								allDone
									? "Wszyscy ukończyli zadanie"
									: "Zakończono Twój udział",
							);
						} else {
							toast.success(`Status: ${STATUS_LABELS[newStatus]}`);
						}
						await fetchData();
					} else {
						const err = await response.json();
						toast.error(err.error || "Nie udało się zmienić statusu");
					}
				} catch (error) {
					logger.error("Błąd zmiany statusu:", error);
					toast.error("Nie udało się zmienić statusu");
				}
				return;
			}

			if (isUpdating || task.status === newStatus) return;

			setIsUpdating(true);
			try {
				const token = localStorage.getItem("accessToken");
				const response = await fetch(`/api/tasks/${task.id}`, {
					method: "PUT",
					headers: {
						Authorization: `Bearer ${token}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify({ ...task, status: newStatus }),
				});

				if (response.ok) {
					const data = await response.json();
					const updatedStatus = (data.status as TaskStatus) || newStatus;
					await fetchData();

					if (updatedStatus === "done") {
						toast.success("Zadanie zakończone");
						handleOpenRating({ ...task, status: updatedStatus });
					} else {
						toast.success(`Status: ${STATUS_LABELS[updatedStatus]}`);
					}
				} else {
					const err = await response.json().catch(() => ({}));
					toast.error(err.error || "Nie udało się zmienić statusu");
				}
			} catch (error) {
				logger.error("Błąd zmiany statusu:", error);
				toast.error("Nie udało się zmienić statusu");
			} finally {
				setIsUpdating(false);
			}
		},
		[isUpdating, currentUser, fetchData],
	);

	// Każdy zalogowany członek może tworzyć i przydzielać zadania innym
	const canCreateOrManageAny = Boolean(currentUser.id);
	const canToggleArchive =
		hasElevatedRole(currentUser) ||
		currentUser.isLeader === true ||
		currentUser.isPillarCoordinator === true;

	const viewCounts = useMemo(() => {
		let mine = 0;
		let assignedByMe = 0;
		let overdue = 0;
		let week = 0;
		for (const t of tasks) {
			if (isTaskAssignedToUser(t, currentUser.id)) mine++;
			if (isTaskCreatedByUser(t, currentUser.id)) assignedByMe++;
			if (isTaskOverdue(t, currentUser.id)) overdue++;
			if (isDueWithinWeek(t, currentUser.id)) week++;
		}
		return {
			all: tasks.length,
			mine,
			assignedByMe,
			overdue,
			week,
		};
	}, [tasks, currentUser.id]);

	const filteredAndSortedTasks = useMemo(() => {
		const q = searchTerm.trim().toLowerCase();

		const filtered = tasks.filter((task) => {
			if (quickView === "mine" && !isTaskAssignedToUser(task, currentUser.id)) {
				return false;
			}
			if (
				quickView === "assigned_by_me" &&
				!isTaskCreatedByUser(task, currentUser.id)
			) {
				return false;
			}
			if (quickView === "overdue" && !isTaskOverdue(task, currentUser.id)) {
				return false;
			}
			if (quickView === "week" && !isDueWithinWeek(task, currentUser.id)) {
				return false;
			}

			const effectiveStatus = getEffectiveTaskStatus(task);
			const claimName = getTeamClaimInfo(task).claimedByName || "";
			const matchesSearch =
				!q ||
				task.title.toLowerCase().includes(q) ||
				(task.description || "").toLowerCase().includes(q) ||
				(task.projectName || "").toLowerCase().includes(q) ||
				(task.pillar || "").toLowerCase().includes(q) ||
				(task.assignedToName || "").toLowerCase().includes(q) ||
				claimName.toLowerCase().includes(q) ||
				(task.coordinatorName || "").toLowerCase().includes(q) ||
				(task.assignedGroup || "").toLowerCase().includes(q) ||
				task.tags.some((tag) => tag.toLowerCase().includes(q));
			const matchesStatus =
				filterStatus === "all" || effectiveStatus === filterStatus;
			const matchesPriority =
				filterPriority === "all" || task.priority === filterPriority;
			return matchesSearch && matchesStatus && matchesPriority;
		});

		const factor = sortDir === "asc" ? 1 : -1;
		const dueValue = (t: Task) =>
			t.dueDate ? new Date(t.dueDate).getTime() : Number.MAX_SAFE_INTEGER;

		return [...filtered].sort((a, b) => {
			let cmp = 0;
			if (sortBy === "priority") {
				cmp = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
				if (cmp === 0) cmp = dueValue(a) - dueValue(b) || 0;
				if (cmp === 0) cmp = a.title.localeCompare(b.title, "pl");
			} else if (sortBy === "dueDate") {
				cmp = dueValue(a) - dueValue(b) || 0;
				if (cmp === 0) {
					cmp = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
				}
			} else if (sortBy === "title") {
				cmp = a.title.localeCompare(b.title, "pl");
			} else if (sortBy === "status") {
				cmp =
					STATUS_ORDER[getEffectiveTaskStatus(a)] -
					STATUS_ORDER[getEffectiveTaskStatus(b)];
				if (cmp === 0) {
					cmp = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
				}
			} else if (sortBy === "assignee") {
				cmp = (a.assignedToName || "").localeCompare(
					b.assignedToName || "",
					"pl",
				);
				if (cmp === 0) cmp = dueValue(a) - dueValue(b) || 0;
			}
			return cmp * factor;
		});
	}, [
		tasks,
		searchTerm,
		filterStatus,
		filterPriority,
		quickView,
		sortBy,
		sortDir,
		currentUser.id,
	]);

	const groupedSections = useMemo(
		() => buildGroups(filteredAndSortedTasks, groupBy, currentUser.id),
		[filteredAndSortedTasks, groupBy, currentUser.id],
	);

	const filteredArchived = useMemo(() => {
		const q = searchTerm.trim().toLowerCase();
		if (!q) return archivedTasks;
		return archivedTasks.filter(
			(t) =>
				t.title.toLowerCase().includes(q) ||
				(t.description || "").toLowerCase().includes(q) ||
				(t.projectName || "").toLowerCase().includes(q) ||
				(t.assignedToName || "").toLowerCase().includes(q) ||
				t.tags.some((tag) => tag.toLowerCase().includes(q)),
		);
	}, [archivedTasks, searchTerm]);

	const hasActiveFilters =
		searchTerm !== "" ||
		filterStatus !== "all" ||
		filterPriority !== "all" ||
		quickView !== "all";

	const resetFilters = () => {
		setSearchTerm("");
		setFilterStatus("all");
		setFilterPriority("all");
		setQuickView("all");
	};

	const toggleGroup = (key: string) =>
		setCollapsed((prev) => ({ ...prev, [key]: !prev[key] }));

	const allCollapsed =
		groupedSections.length > 0 &&
		groupedSections.every((g) => collapsed[g.key]);

	const toggleAllGroups = () => {
		if (allCollapsed) {
			setCollapsed({});
		} else {
			const next: Record<string, boolean> = {};
			groupedSections.forEach((g) => {
				next[g.key] = true;
			});
			setCollapsed(next);
		}
	};

	const handleSortClick = (col: SortByMode) => {
		if (sortBy === col) {
			setSortDir((d) => (d === "asc" ? "desc" : "asc"));
		} else {
			setSortBy(col);
			setSortDir("asc");
		}
	};

	const renderSortHead = (col: SortByMode, label: string) => (
		<button
			type="button"
			className={`${styles.thBtn} ${sortBy === col ? styles.thBtnActive : ""}`}
			onClick={() => handleSortClick(col)}
			aria-label={`Sortuj: ${label}`}
		>
			{label}
			{sortBy === col &&
				(sortDir === "asc" ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
		</button>
	);

	const tabs: {
		key: QuickView;
		label: string;
		count: number;
		alert?: boolean;
	}[] = [
		{ key: "all", label: "Wszystkie", count: viewCounts.all },
		{ key: "mine", label: "Moje", count: viewCounts.mine },
		{
			key: "assigned_by_me",
			label: "Przydzielone przeze mnie",
			count: viewCounts.assignedByMe,
		},
		{
			key: "overdue",
			label: "Po terminie",
			count: viewCounts.overdue,
			alert: viewCounts.overdue > 0,
		},
		{ key: "week", label: "Ten tydzień", count: viewCounts.week },
	];

	if (loading) {
		return (
			<div className={styles.page}>
				<div className={styles.empty}>Ładowanie zadań…</div>
			</div>
		);
	}

	return (
		<div className={styles.page}>
			<header className={styles.head}>
				<div>
					<h1 className={styles.title}>Zadania</h1>
					<p className={styles.subtitle}>
						{showArchived
							? `Archiwum: ${archivedTasks.length}`
							: `Aktywne: ${tasks.length}`}
					</p>
				</div>
				{canCreateOrManageAny && (
					<button
						type="button"
						className={styles.btnPrimary}
						onClick={handleAddTask}
					>
						<Plus size={15} />
						Nowe zadanie
					</button>
				)}
			</header>

			{!showArchived && (
				<nav className={styles.tabs} aria-label="Widoki zadań">
					{tabs.map((tab) => (
						<button
							key={tab.key}
							type="button"
							className={`${styles.tab} ${
								quickView === tab.key ? styles.tabActive : ""
							}`}
							onClick={() => setQuickView(tab.key)}
							aria-pressed={quickView === tab.key}
						>
							{tab.label}
							<span
								className={`${styles.tabCount} ${
									tab.alert && quickView !== tab.key ? styles.tabCountAlert : ""
								}`}
							>
								{tab.count}
							</span>
						</button>
					))}
				</nav>
			)}

			<div className={styles.toolbar}>
				<div className={styles.search}>
					<Search size={15} className={styles.search__icon} />
					<input
						type="text"
						className={styles.search__input}
						placeholder="Szukaj po tytule, osobie, projekcie, filarze, tagu…"
						value={searchTerm}
						onChange={(e) => setSearchTerm(e.target.value)}
					/>
					{searchTerm && (
						<button
							type="button"
							className={styles.iconBtn}
							aria-label="Wyczyść"
							onClick={() => setSearchTerm("")}
						>
							<X size={13} />
						</button>
					)}
				</div>

				<div className={styles.toolbar__controls}>
					{!showArchived && (
						<>
							<select
								className={styles.select}
								value={filterStatus}
								onChange={(e) => setFilterStatus(e.target.value)}
								aria-label="Status"
							>
								<option value="all">Status: wszystkie</option>
								<option value="todo">Do zrobienia</option>
								<option value="in_progress">W trakcie</option>
								<option value="review">Do weryfikacji</option>
								<option value="done">Zakończone</option>
							</select>

							<select
								className={styles.select}
								value={filterPriority}
								onChange={(e) => setFilterPriority(e.target.value)}
								aria-label="Priorytet"
							>
								<option value="all">Priorytet: wszystkie</option>
								<option value="urgent">Krytyczny</option>
								<option value="high">Wysoki</option>
								<option value="medium">Średni</option>
								<option value="low">Niski</option>
							</select>

							<select
								className={styles.select}
								value={groupBy}
								onChange={(e) => setGroupBy(e.target.value as GroupByMode)}
								aria-label="Grupowanie w foldery"
							>
								<option value="project">Folder: projekt</option>
								<option value="pillar">Folder: filar</option>
								<option value="status">Folder: status</option>
								<option value="due">Folder: termin</option>
								<option value="priority">Folder: priorytet</option>
								<option value="assignee">Folder: wykonawca</option>
								<option value="tag">Folder: tag</option>
								<option value="role">Folder: udział</option>
								<option value="none">Bez folderów</option>
							</select>

							<select
								className={`${styles.select} ${styles.mobileOnly}`}
								value={sortBy}
								onChange={(e) => setSortBy(e.target.value as SortByMode)}
								aria-label="Sortowanie"
							>
								<option value="priority">Sort: priorytet</option>
								<option value="dueDate">Sort: termin</option>
								<option value="title">Sort: nazwa</option>
								<option value="status">Sort: status</option>
								<option value="assignee">Sort: wykonawca</option>
							</select>

							<button
								type="button"
								className={`${styles.btnSecondary} ${styles.mobileOnly}`}
								onClick={() =>
									setSortDir((d) => (d === "asc" ? "desc" : "asc"))
								}
								aria-label="Kierunek sortowania"
							>
								{sortDir === "asc" ? (
									<ArrowUp size={14} />
								) : (
									<ArrowDown size={14} />
								)}
							</button>

							{groupBy !== "none" && groupedSections.length > 1 && (
								<button
									type="button"
									className={styles.btnSecondary}
									onClick={toggleAllGroups}
									title={allCollapsed ? "Rozwiń foldery" : "Zwiń foldery"}
								>
									{allCollapsed ? (
										<ChevronsUpDown size={14} />
									) : (
										<ChevronsDownUp size={14} />
									)}
									{allCollapsed ? "Rozwiń" : "Zwiń"}
								</button>
							)}

							{hasActiveFilters && (
								<button
									type="button"
									className={styles.linkBtn}
									onClick={resetFilters}
								>
									Wyczyść filtry
								</button>
							)}
						</>
					)}

					{canToggleArchive && (
						<>
							{!showArchived && <span className={styles.divider} />}
							<button
								type="button"
								className={`${styles.btnSecondary} ${
									showArchived ? styles.btnActive : ""
								}`}
								onClick={() => setShowArchived((prev) => !prev)}
							>
								{showArchived ? "Wróć do aktywnych" : "Archiwum"}
							</button>
						</>
					)}
				</div>
			</div>

			{!showArchived && (
				<p className={styles.resultInfo} style={{ margin: "0 0 12px" }}>
					Wyświetlono {filteredAndSortedTasks.length} z {tasks.length}
					{groupBy !== "none" ? ` · Folderów: ${groupedSections.length}` : ""}
				</p>
			)}

			<main className={styles.content}>
				{showArchived ? (
					loadingArchived ? (
						<div className={styles.empty}>Ładowanie archiwum…</div>
					) : (
						<ArchivedTasksList
							tasks={filteredArchived}
							currentUser={currentUser}
							onView={handleViewTask}
							onDelete={handleDeleteTask}
						/>
					)
				) : filteredAndSortedTasks.length === 0 ? (
					<div className={styles.empty}>
						<p>
							{hasActiveFilters
								? "Żadne zadanie nie pasuje do filtrów."
								: "Brak zadań do wyświetlenia."}
						</p>
						{hasActiveFilters ? (
							<button
								type="button"
								className={styles.btnSecondary}
								onClick={resetFilters}
							>
								Wyczyść filtry
							</button>
						) : (
							canCreateOrManageAny && (
								<button
									type="button"
									className={styles.btnPrimary}
									onClick={handleAddTask}
								>
									<Plus size={15} />
									Nowe zadanie
								</button>
							)
						)}
					</div>
				) : (
					<div className={styles.table}>
						<div className={styles.thead}>
							{renderSortHead("title", "Zadanie")}
							{renderSortHead("status", "Status")}
							{renderSortHead("priority", "Priorytet")}
							{renderSortHead("assignee", "Wykonawca")}
							<span className={styles.thStatic}>Autor</span>
							{renderSortHead("dueDate", "Termin")}
							<span />
						</div>

						{groupedSections.map((group) => {
							const isCollapsed = Boolean(collapsed[group.key]);
							const limit = limits[group.key] ?? PAGE_SIZE;
							const visible = group.items.slice(0, limit);
							const hidden = group.items.length - visible.length;
							const showHead = groupBy !== "none";

							return (
								<section key={group.key} className={styles.group}>
									{showHead && (
										<button
											type="button"
											className={`${styles.groupHead} ${
												!isCollapsed ? styles.groupHeadOpen : ""
											}`}
											onClick={() => toggleGroup(group.key)}
											aria-expanded={!isCollapsed}
										>
											<ChevronRight
												size={14}
												className={`${styles.groupChevron} ${
													!isCollapsed ? styles.groupChevronOpen : ""
												}`}
											/>
											{!isCollapsed ? (
												<FolderOpen size={15} />
											) : (
												<Folder size={15} />
											)}
											<span className={styles.groupTitle}>{group.title}</span>
											<span className={styles.groupCount}>
												{group.items.length}
											</span>
											<span className={styles.muted}>
												({group.doneCount}/{group.items.length} ukończone)
											</span>
											{group.subtitle && (
												<span className={styles.muted}>{group.subtitle}</span>
											)}
											{group.overdue > 0 && groupBy !== "due" && (
												<span className={styles.groupAlert}>
													{group.overdue} po terminie
												</span>
											)}
										</button>
									)}

									{!isCollapsed && (
										<>
											{visible.map((task) => (
												<TaskRow
													key={task.id}
													task={task}
													currentUser={currentUser}
													onView={handleViewTask}
													onEdit={
														canManageTask(currentUser, task)
															? handleEditTask
															: undefined
													}
													onDelete={
														canManageTask(currentUser, task)
															? handleDeleteTask
															: undefined
													}
													onArchive={
														canManageTask(currentUser, task)
															? handleArchiveTask
															: undefined
													}
													onStatusChange={handleStatusChange}
													onFeedback={handleOpenFeedback}
													onRemindCoordinator={handleRemindCoordinator}
													onClaimTask={handleClaimTask}
												/>
											))}
											{hidden > 0 && (
												<button
													type="button"
													className={styles.showMore}
													onClick={() =>
														setLimits((prev) => ({
															...prev,
															[group.key]: limit + PAGE_SIZE,
														}))
													}
												>
													<ChevronDown size={14} />
													Pokaż więcej ({hidden})
												</button>
											)}
										</>
									)}
								</section>
							);
						})}
					</div>
				)}
			</main>

			<FeedbackModal
				isOpen={isFeedbackOpen}
				task={feedbackTask}
				onClose={() => {
					setIsFeedbackOpen(false);
					setFeedbackTask(null);
				}}
				onSubmit={handleSubmitFeedback}
			/>

			<TaskDetailModal
				isOpen={isDetailOpen}
				task={selectedTask}
				currentUser={currentUser}
				onClose={() => {
					setIsDetailOpen(false);
					setSelectedTask(null);
				}}
				onEdit={
					selectedTask && canManageTask(currentUser, selectedTask)
						? handleEditFromDetail
						: undefined
				}
				onRemindCoordinator={handleRemindCoordinator}
				onClaimTask={handleClaimTask}
			/>

			<TaskModal
				isOpen={isModalOpen}
				task={editingTask}
				currentUser={currentUser}
				members={members}
				projects={projects}
				teams={teams}
				pillars={pillars}
				onClose={() => {
					setIsModalOpen(false);
					setEditingTask(null);
				}}
				onSave={handleSaveTask}
			/>

			<TaskRatingModal
				isOpen={isRatingModalOpen}
				task={ratingTask}
				onClose={() => {
					setIsRatingModalOpen(false);
					setRatingTask(null);
				}}
				onSubmit={handleSubmitRating}
			/>

			<ConfirmDialog
				isOpen={isConfirmOpen}
				title="Potwierdź usunięcie"
				message={`Usunąć zadanie „${taskToDelete?.title || ""}”?`}
				confirmText="Usuń"
				cancelText="Anuluj"
				isLoading={isDeleting}
				onConfirm={handleConfirmDelete}
				onCancel={handleCancelDelete}
			/>
		</div>
	);
}
