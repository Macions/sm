import React, { useState, useEffect, useRef, useCallback } from "react";
import { safeNavigate } from "@/utils/safeNavigation";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { logger } from "@/utils/logger";
import { RevenueChart } from "@/components/RevenueChart";
import api from "@/api/axios";
import { StableMembersSection } from "@/components/StableMembersSection";
import { MeetingsChart } from "@/components/MeetingsChart";
import styles from "./Admin.module.css";
import { TeamAttendanceSection } from "@/components/TeamAttendanceSection";

import {
	Users,
	Plus,
	Edit,
	Trash2,
	CheckCircle,
	ChevronDown,
	ChevronUp,
	RefreshCw,
	Mail,
	UserCog,
	Building2,
	Briefcase,
	Megaphone,
	GraduationCap,
	X,
	Save,
	UserPlus,
	Crown,
	User,
	Shield,
	UserX,
	TrendingUp,
	IdCard,
	Calendar,
	Wrench,
	Power,
	CheckSquare,
	FolderKanban,
	History,
	ClipboardList,
	MessageSquareQuote,
	Eye,
	RotateCcw,
} from "lucide-react";
import type { Permission } from "../../utils/permissions";
import {
	PERMISSION_LABELS,
	clearPermissionsCache,
	updateRolePermissions,
} from "../../utils/permissions";
import { ConfirmDialog } from "../../components/common/ConfirmDialog";

type UserRole = "admin" | "board" | "coordinator" | "member" | "mentor";

interface SystemLog {
	id: string;
	user_id: number;
	user_name: string;
	user_role: string;
	action_type:
		| "CREATE"
		| "UPDATE"
		| "DELETE"
		| "LOGIN"
		| "LOGOUT"
		| "APPROVE"
		| "REJECT";
	category:
		| "USER"
		| "TEAM"
		| "LEAVE"
		| "PROJECT"
		| "VACANCY"
		| "TUTORIAL"
		| "SOCIAL_MEDIA"
		| "PERMISSION"
		| "STRUCTURE"
		| "NOTIFICATION"
		| "AUTH";
	endpoint: string;
	method: string;
	entity_id: string | null;
	entity_name: string | null;
	changes: any;
	ip_address: string | null;
	user_agent: string | null;
	status: "success" | "error" | "warning";
	error_message: string | null;
	created_at: string;
}

interface ProjectWithoutTasksItem {
	id: number | string;
	name: string;
}

interface UnassignedMemberItem {
	id: number | string;
	first_name: string | null;
	last_name: string | null;
	email: string | null;
}

interface InactiveUser {
	id: string;
	first_name: string;
	last_name: string;
	email: string;
	status: string;
	join_date: string | null;
	created_at: string;
	hasLogin: boolean;
	hasOnboarding: boolean;
	lastLoginDate?: string | null;
}

interface LogsResponse {
	logs: SystemLog[];
	total: number;
	page: number;
	totalPages: number;
	limit: number;
}

interface Role {
	id: string;
	name: UserRole;
	label: string;
	permissions: Permission[];
	description: string;
}

interface TeamMember {
	id: string;
	user_id: string;
	team_id: string;
	first_name: string;
	last_name: string;
	email: string;
	functional_role: string;
	province: string;
	role_in_team: string;
	is_leader: boolean;
}

interface Team {
	id: string;
	name: string;
	description: string;
	role: string;
	icon: string;
	status: string;
	parent_id: string | null;
	email: string | null;
	members: TeamMember[];
	created_at: string;
}

interface AvailableUser {
	id: string;
	first_name: string;
	last_name: string;
	email: string;
	functional_role: string;
	province: string;
	team_ids: string[];
}

interface AttendanceUser {
	id: number;
	first_name: string;
	last_name: string;
	fullName: string;
	email: string;
	attendance_percentage: number | null;
	functional_role: string;
	team: string;
	is_default: boolean;
	is_no_data?: boolean;
}

interface AttendanceRankingData {
	topFive: AttendanceUser[];
	bottomFive: AttendanceUser[];
	topTen?: AttendanceUser[];
	bottomTen?: AttendanceUser[];
	noDataUsers: AttendanceUser[];
	allUsers: AttendanceUser[];
	total: number;
	hasMore: boolean;
}

interface BoardMember {
	id: number;
	role_title: string;
	responsibilities: string | null;
	order: number;
	user: {
		id: number;
		first_name: string;
		last_name: string;
		email: string;
		phone: string | null;
		avatar: string | null;
	};
}

type OnboardingQuestionType =
	| "TEXT"
	| "TEXTAREA"
	| "EMAIL"
	| "PHONE"
	| "NUMBER"
	| "SELECT"
	| "MULTISELECT"
	| "TAGS"
	| "BOOLEAN"
	| "DATE_YM";

interface OnboardingOptionAdmin {
	id: number;
	questionId: number;
	value: string;
	label: string;
	icon?: string | null;
	orderIndex: number;
	isActive: boolean;
}

interface OnboardingQuestionAdmin {
	id: number;
	sectionId: number;
	key: string;
	label: string;
	placeholder?: string | null;
	helpText?: string | null;
	type: OnboardingQuestionType;
	isRequired: boolean;
	maxSelect?: number | null;
	orderIndex: number;
	isActive: boolean;
	options: OnboardingOptionAdmin[];
}

interface OnboardingSectionAdmin {
	id: number;
	key: string;
	title: string;
	description?: string | null;
	icon?: string | null;
	orderIndex: number;
	isActive: boolean;
	questions: OnboardingQuestionAdmin[];
}
type FollowupAnswerType = "TEXT" | "NUMBER" | "SINGLE_CHOICE" | "MULTI_CHOICE";
type FollowupAudienceType = "ALL" | "USER" | "TEAM";

interface FollowupQuestionAdmin {
	id: number;
	title: string;
	body: string;
	answer_type: FollowupAnswerType;
	options: string[];
	audience_type: FollowupAudienceType;
	audience_value: string | null;
	batch_key: string | null;
	batch_order: number;
	is_required: boolean;
	is_active: boolean;
	snooze_minutes: number;
	expires_at: string | null;
	created_at: string;
	stats?: {
		answeredCount: number;
		snoozedCount: number;
		pendingCount: number;
		audienceTotal: number;
	};
}

interface FollowupResponseEntry {
	id: number;
	userId: number;
	fullName: string;
	email: string;
	status: "ANSWERED" | "SNOOZED" | "PENDING";
	answerText: string | null;
	answeredAt: string | null;
	snoozedUntil: string | null;
	skipCount: number;
}

interface FollowupResponsesPayload {
	summary: {
		audienceTotal: number;
		answeredCount: number;
		snoozedCount: number;
		pendingCount: number;
	};
	items: FollowupResponseEntry[];
	total: number;
	page: number;
	totalPages: number;
}

const ROLE_LABELS: Record<UserRole, string> = {
	admin: "Administrator główny",
	board: "Zarząd",
	coordinator: "Koordynator",
	member: "Członek",
	mentor: "Mentor",
};

const ICON_OPTIONS = [
	{ value: "Users", label: "Użytkownicy", icon: Users },
	{ value: "UserCog", label: "Ustawienia użytkownika", icon: UserCog },
	{ value: "Building2", label: "Budynki", icon: Building2 },
	{ value: "Briefcase", label: "Teczka", icon: Briefcase },
	{ value: "Megaphone", label: "Megafon", icon: Megaphone },
	{ value: "GraduationCap", label: "Czapka", icon: GraduationCap },
];

const QUESTION_TYPES: OnboardingQuestionType[] = [
	"TEXT",
	"TEXTAREA",
	"EMAIL",
	"PHONE",
	"NUMBER",
	"SELECT",
	"MULTISELECT",
	"TAGS",
	"BOOLEAN",
	"DATE_YM",
];

const CATEGORY_COLORS: Record<string, string> = {
	"Social Media": "#1d4ed8",
	Sprzęt: "#059669",
	Platformy: "#7c3aed",
	Narzędzia: "#d97706",
	Systemy: "#dc2626",
	Marketing: "#ec4899",
	Programowanie: "#2563eb",
	Inne: "#6b7280",
};

const ACCESS_OPTIONS = [
	{ label: "Instagram", category: "Social Media" },
	{ label: "Facebook", category: "Social Media" },
	{ label: "Twitter / X", category: "Social Media" },
	{ label: "LinkedIn", category: "Social Media" },
	{ label: "YouTube", category: "Social Media" },
	{ label: "TikTok", category: "Social Media" },
	{ label: "Discord", category: "Social Media" },
	{ label: "WhatsApp", category: "Social Media" },
	{ label: "Telegram", category: "Social Media" },
	{ label: "Messenger", category: "Social Media" },
	{ label: "Snapchat", category: "Social Media" },
	{ label: "Pinterest", category: "Social Media" },
	{ label: "Reddit", category: "Social Media" },
	{ label: "Twitch", category: "Social Media" },
	{ label: "Mikrofon", category: "Sprzęt" },
	{ label: "Mikrofon bezprzewodowy", category: "Sprzęt" },
	{ label: "Kamera", category: "Sprzęt" },
	{ label: "Kamera 4K", category: "Sprzęt" },
	{ label: "Aparat fotograficzny", category: "Sprzęt" },
	{ label: "Statyw", category: "Sprzęt" },
	{ label: "Statyw z głowicą", category: "Sprzęt" },
	{ label: "Oświetlenie LED", category: "Sprzęt" },
	{ label: "Oświetlenie studyjne", category: "Sprzęt" },
	{ label: "Green screen", category: "Sprzęt" },
	{ label: "Laptop", category: "Sprzęt" },
	{ label: "Tablet", category: "Sprzęt" },
	{ label: "Gimbal", category: "Sprzęt" },
	{ label: "Gimbal do telefonu", category: "Sprzęt" },
	{ label: "Słuchawki", category: "Sprzęt" },
	{ label: "Słuchawki studyjne", category: "Sprzęt" },
	{ label: "Monitor", category: "Sprzęt" },
	{ label: "Drukarka", category: "Sprzęt" },
	{ label: "Skaner", category: "Sprzęt" },
	{ label: "Slack", category: "Platformy" },
	{ label: "Teams", category: "Platformy" },
	{ label: "Zoom", category: "Platformy" },
	{ label: "Google Meet", category: "Platformy" },
	{ label: "Asana", category: "Narzędzia" },
	{ label: "Trello", category: "Narzędzia" },
	{ label: "Jira", category: "Narzędzia" },
	{ label: "ClickUp", category: "Narzędzia" },
	{ label: "Monday.com", category: "Narzędzia" },
	{ label: "Notion", category: "Narzędzia" },
	{ label: "Miro", category: "Narzędzia" },
	{ label: "Figma", category: "Narzędzia" },
	{ label: "Google Drive", category: "Systemy" },
	{ label: "Dropbox", category: "Systemy" },
	{ label: "OneDrive", category: "Systemy" },
	{ label: "SharePoint", category: "Systemy" },
	{ label: "CRM", category: "Systemy" },
	{ label: "ERP", category: "Systemy" },
	{ label: "Mailchimp", category: "Marketing" },
	{ label: "Canva", category: "Marketing" },
	{ label: "Adobe Creative Cloud", category: "Marketing" },
	{ label: "Buffer", category: "Marketing" },
	{ label: "Hootsuite", category: "Marketing" },
	{ label: "Sendinblue", category: "Marketing" },
	{ label: "GitHub", category: "Programowanie" },
	{ label: "GitLab", category: "Programowanie" },
	{ label: "Bitbucket", category: "Programowanie" },
	{ label: "VS Code", category: "Programowanie" },
	{ label: "IntelliJ", category: "Programowanie" },
	{ label: "Postman", category: "Programowanie" },
	{ label: "Klucze do biura", category: "Inne" },
	{ label: "Karta dostępu", category: "Inne" },
	{ label: "Parking", category: "Inne" },
	{ label: "Magazyn", category: "Inne" },
];

function SectionLoader({
	text = "Ładowanie danych sekcji...",
}: {
	text?: string;
}) {
	return (
		<div className={styles.stateBox} style={{ marginTop: 14 }}>
			<div className={styles.spinner} />
			<div>{text}</div>
		</div>
	);
}

interface CollapsibleSectionProps {
	id: string;
	title: string;
	subtitle: string;
	icon: React.ReactNode;
	isOpen: boolean;
	hasLoaded: boolean;
	badgeText?: string;
	onToggle: () => void;
	children: React.ReactNode;
}

function CollapsibleSection({
	id,
	title,
	subtitle,
	icon,
	isOpen,
	hasLoaded,
	badgeText,
	onToggle,
	children,
}: CollapsibleSectionProps) {
	return (
		<section
			id={id}
			className={`${styles.accordion} ${isOpen ? styles["accordion--open"] : ""}`}
		>
			<button
				type="button"
				className={styles.accordion__header}
				onClick={onToggle}
				aria-expanded={isOpen}
			>
				<div className={styles.accordion__left}>
					<div className={styles.accordion__iconBox}>{icon}</div>
					<div>
						<h2 className={styles.accordion__title}>{title}</h2>
						<p className={styles.accordion__desc}>{subtitle}</p>
					</div>
				</div>
				<div className={styles.accordion__right}>
					{badgeText && (
						<span className={styles.accordion__pill}>{badgeText}</span>
					)}
					<span
						className={`${styles.accordion__pill} ${
							hasLoaded ? styles["accordion__pill--loaded"] : ""
						}`}
					>
						{hasLoaded ? "Załadowano" : "Ładuje po otwarciu"}
					</span>
					{isOpen ? <ChevronDown size={20} /> : <ChevronUp size={20} />}
				</div>
			</button>

			{isOpen && <div className={styles.accordion__body}>{children}</div>}
		</section>
	);
}
/* NOWE: Zarządzanie pytaniami uzupełniającymi (oparte na modalach, bez 100-osobowej listy w widoku) */
function FollowupQuestionsSection({
	isOpen,
	onLoaded,
	canManage,
}: {
	isOpen: boolean;
	onLoaded: () => void;
	canManage: boolean;
}) {
	const [questions, setQuestions] = useState<FollowupQuestionAdmin[]>([]);
	const [users, setUsers] = useState<AvailableUser[]>([]);
	const [teams, setTeams] = useState<Team[]>([]);
	const [loading, setLoading] = useState(false);
	const [hasFetched, setHasFetched] = useState(false);

	// Modal tworzenia / edycji pytania
	const [editorOpen, setEditorOpen] = useState(false);
	const [editingQuestion, setEditingQuestion] =
		useState<FollowupQuestionAdmin | null>(null);
	const [savingQuestion, setSavingQuestion] = useState(false);
	const [form, setForm] = useState({
		title: "",
		body: "",
		answer_type: "TEXT" as FollowupAnswerType,
		optionsText: "",
		audience_type: "ALL" as FollowupAudienceType,
		audience_value: "",
		batch_key: "",
		batch_order: 0,
		is_required: true,
		is_active: true,
		snooze_minutes: 20,
		expires_at: "",
	});

	// Modal odpowiedzi i statusów (paginowany + filtrowany, żeby 100+ osób nie zamulało UI)
	const [responsesModalQuestion, setResponsesModalQuestion] =
		useState<FollowupQuestionAdmin | null>(null);
	const [responsesLoading, setResponsesLoading] = useState(false);
	const [responsesStatus, setResponsesStatus] = useState<
		"ALL" | "ANSWERED" | "SNOOZED" | "PENDING"
	>("ALL");
	const [responsesSearch, setResponsesSearch] = useState("");
	const [responsesPage, setResponsesPage] = useState(1);
	const [responsesData, setResponsesData] =
		useState<FollowupResponsesPayload | null>(null);

	const fetchFollowupData = useCallback(async () => {
		try {
			setLoading(true);
			const token = localStorage.getItem("accessToken");
			const headers = { Authorization: `Bearer ${token}` };

			const [qRes, uRes, tRes] = await Promise.all([
				fetch("/api/followup-questions/admin", { headers }),
				fetch("/api/admin/available-users", { headers }),
				fetch("/api/admin/teams", { headers }),
			]);

			if (!qRes.ok) throw new Error("Błąd pobierania pytań uzupełniających");
			const qData = await qRes.json();
			setQuestions(Array.isArray(qData?.questions) ? qData.questions : []);

			if (uRes.ok) {
				const uData = await uRes.json();
				setUsers(Array.isArray(uData) ? uData : []);
			}
			if (tRes.ok) {
				const tData = await tRes.json();
				setTeams(Array.isArray(tData) ? tData : []);
			}

			setHasFetched(true);
			onLoaded();
		} catch (e: any) {
			logger.error(e);
			toast.error(e?.message || "Nie udało się pobrać pytań uzupełniających");
		} finally {
			setLoading(false);
		}
	}, [onLoaded]);

	useEffect(() => {
		if (isOpen && !hasFetched && !loading) {
			fetchFollowupData();
		}
	}, [isOpen, hasFetched, loading, fetchFollowupData]);

	const fetchResponsesPage = useCallback(
		async (
			questionId: number,
			statusFilter: "ALL" | "ANSWERED" | "SNOOZED" | "PENDING",
			search: string,
			pageNum: number,
		) => {
			try {
				setResponsesLoading(true);
				const token = localStorage.getItem("accessToken");
				const params = new URLSearchParams({
					page: String(pageNum),
					limit: "20",
					status: statusFilter,
				});
				if (search.trim()) params.set("search", search.trim());

				const res = await fetch(
					`/api/followup-questions/admin/${questionId}/responses?${params.toString()}`,
					{ headers: { Authorization: `Bearer ${token}` } },
				);
				if (!res.ok) throw new Error("Błąd pobierania odpowiedzi");
				const data: FollowupResponsesPayload = await res.json();
				setResponsesData(data);
			} catch (e: any) {
				toast.error(e?.message || "Nie udało się pobrać odpowiedzi");
			} finally {
				setResponsesLoading(false);
			}
		},
		[],
	);

	const openResponsesModal = (q: FollowupQuestionAdmin) => {
		setResponsesModalQuestion(q);
		setResponsesStatus("ALL");
		setResponsesSearch("");
		setResponsesPage(1);
		fetchResponsesPage(q.id, "ALL", "", 1);
	};

	useEffect(() => {
		if (!responsesModalQuestion) return;
		const timer = setTimeout(() => {
			fetchResponsesPage(
				responsesModalQuestion.id,
				responsesStatus,
				responsesSearch,
				responsesPage,
			);
		}, 200);
		return () => clearTimeout(timer);
	}, [
		responsesModalQuestion,
		responsesStatus,
		responsesSearch,
		responsesPage,
		fetchResponsesPage,
	]);

	const openCreateModal = () => {
		setEditingQuestion(null);
		setForm({
			title: "",
			body: "",
			answer_type: "TEXT",
			optionsText: "",
			audience_type: "ALL",
			audience_value: "",
			batch_key: "",
			batch_order: 0,
			is_required: true,
			is_active: true,
			snooze_minutes: 20,
			expires_at: "",
		});
		setEditorOpen(true);
	};

	const openEditModal = (q: FollowupQuestionAdmin) => {
		setEditingQuestion(q);
		setForm({
			title: q.title,
			body: q.body,
			answer_type: q.answer_type,
			optionsText: Array.isArray(q.options) ? q.options.join("\n") : "",
			audience_type: q.audience_type,
			audience_value: q.audience_value || "",
			batch_key: q.batch_key || "",
			batch_order: q.batch_order || 0,
			is_required: q.is_required,
			is_active: q.is_active,
			snooze_minutes: q.snooze_minutes || 20,
			expires_at: q.expires_at ? q.expires_at.slice(0, 16) : "",
		});
		setEditorOpen(true);
	};

	const handleSaveQuestion = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!form.title.trim() || !form.body.trim()) {
			return toast.error("Podaj tytuł i treść pytania");
		}
		if (form.audience_type !== "ALL" && !form.audience_value.trim()) {
			return toast.error("Wybierz odbiorcę (użytkownika lub zespół)");
		}

		const options =
			form.answer_type === "SINGLE_CHOICE" ||
			form.answer_type === "MULTI_CHOICE"
				? form.optionsText
						.split(/\r?\n|,/)
						.map((s) => s.trim())
						.filter(Boolean)
				: [];

		if (
			(form.answer_type === "SINGLE_CHOICE" ||
				form.answer_type === "MULTI_CHOICE") &&
			options.length < 2
		) {
			return toast.error("Dla pytania wyboru podaj co najmniej 2 opcje");
		}

		try {
			setSavingQuestion(true);
			const token = localStorage.getItem("accessToken");
			const url = editingQuestion
				? `/api/followup-questions/admin/${editingQuestion.id}`
				: "/api/followup-questions/admin";
			const method = editingQuestion ? "PATCH" : "POST";

			const res = await fetch(url, {
				method,
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					title: form.title.trim(),
					body: form.body.trim(),
					answer_type: form.answer_type,
					options,
					audience_type: form.audience_type,
					audience_value:
						form.audience_type === "ALL" ? null : form.audience_value.trim(),
					batch_key: form.batch_key.trim() || null,
					batch_order: Number(form.batch_order) || 0,
					is_required: form.is_required,
					is_active: form.is_active,
					snooze_minutes: Number(form.snooze_minutes) || 20,
					expires_at: form.expires_at
						? new Date(form.expires_at).toISOString()
						: null,
				}),
			});

			if (!res.ok) {
				const err = await res.json().catch(() => ({}));
				throw new Error(err.error || "Błąd zapisu pytania");
			}

			toast.success(
				editingQuestion ? "Pytanie zaktualizowane" : "Pytanie dodane",
			);
			setEditorOpen(false);
			await fetchFollowupData();
		} catch (err: any) {
			toast.error(err?.message || "Nie udało się zapisać pytania");
		} finally {
			setSavingQuestion(false);
		}
	};

	const handleToggleActive = async (q: FollowupQuestionAdmin) => {
		try {
			const token = localStorage.getItem("accessToken");
			const res = await fetch(`/api/followup-questions/admin/${q.id}`, {
				method: "PATCH",
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ is_active: !q.is_active }),
			});
			if (!res.ok) throw new Error("Błąd zmiany statusu");
			toast.success(!q.is_active ? "Pytanie włączone" : "Pytanie wyłączone");
			await fetchFollowupData();
		} catch {
			toast.error("Nie udało się zmienić statusu pytania");
		}
	};

	const handleDeleteQuestion = async (q: FollowupQuestionAdmin) => {
		if (!confirm(`Usunąć pytanie "${q.title}" wraz z odpowiedziami?`)) return;
		try {
			const token = localStorage.getItem("accessToken");
			const res = await fetch(`/api/followup-questions/admin/${q.id}`, {
				method: "DELETE",
				headers: { Authorization: `Bearer ${token}` },
			});
			if (!res.ok) throw new Error("Błąd usuwania pytania");
			toast.success("Pytanie usunięte");
			if (responsesModalQuestion?.id === q.id) {
				setResponsesModalQuestion(null);
			}
			await fetchFollowupData();
		} catch {
			toast.error("Nie udało się usunąć pytania");
		}
	};

	const handleResetSnooze = async (questionId: number, userId: number) => {
		try {
			const token = localStorage.getItem("accessToken");
			const res = await fetch(
				`/api/followup-questions/admin/${questionId}/responses/${userId}/reset-snooze`,
				{
					method: "POST",
					headers: { Authorization: `Bearer ${token}` },
				},
			);
			if (!res.ok) throw new Error("Błąd resetowania odłożenia");
			toast.success("Odłożenie zresetowane");
			await fetchResponsesPage(
				questionId,
				responsesStatus,
				responsesSearch,
				responsesPage,
			);
			await fetchFollowupData();
		} catch {
			toast.error("Nie udało się zresetować odłożenia");
		}
	};

	if (loading && !hasFetched) {
		return <SectionLoader text="Ładowanie pytań uzupełniających..." />;
	}

	const activeCount = questions.filter((q) => q.is_active).length;
	const totalAnswered = questions.reduce(
		(acc, q) => acc + (q.stats?.answeredCount || 0),
		0,
	);
	const totalSnoozed = questions.reduce(
		(acc, q) => acc + (q.stats?.snoozedCount || 0),
		0,
	);

	const audienceLabel = (q: FollowupQuestionAdmin) => {
		if (q.audience_type === "ALL") return "Wszyscy";
		if (q.audience_type === "TEAM") {
			const t = teams.find(
				(item) => String(item.id) === String(q.audience_value),
			);
			return `Zespół: ${t?.name || `#${q.audience_value}`}`;
		}
		const u = users.find(
			(item) => String(item.id) === String(q.audience_value),
		);
		return u
			? `Osoba: ${u.first_name} ${u.last_name}`
			: `Osoba #${q.audience_value}`;
	};

	return (
		<>
			<div className={styles.accordion__toolbar}>
				<span className={styles.accordion__desc}>
					Pytań: <strong>{questions.length}</strong> • Aktywnych:{" "}
					<strong>{activeCount}</strong> • Odpowiedzi:{" "}
					<strong>{totalAnswered}</strong> • Odłożonych:{" "}
					<strong>{totalSnoozed}</strong>
				</span>
				<div className={styles.accordion__toolbarRight}>
					<button
						type="button"
						className={styles.iconBtn}
						onClick={fetchFollowupData}
						disabled={loading}
						title="Odśwież"
					>
						<RefreshCw size={15} className={loading ? styles.spinning : ""} />
					</button>
					{canManage && (
						<button
							type="button"
							className={`${styles.btn} ${styles["btn--primary"]}`}
							onClick={openCreateModal}
						>
							<Plus size={16} />
							Nowe pytanie
						</button>
					)}
				</div>
			</div>

			{questions.length === 0 ? (
				<div className={styles.stateBox}>
					Brak pytań uzupełniających. Kliknij „Nowe pytanie”, aby uruchomić
					szybki modal dla użytkowników.
				</div>
			) : (
				<div className={styles.cardsGrid}>
					{questions.map((q) => {
						const stats = q.stats;
						const answered = stats?.answeredCount ?? 0;
						const total = stats?.audienceTotal ?? 0;
						return (
							<div key={q.id} className={styles.itemCard}>
								<div className={styles.itemCard__top}>
									<div style={{ minWidth: 0 }}>
										<div
											style={{
												display: "flex",
												alignItems: "center",
												gap: 8,
												flexWrap: "wrap",
											}}
										>
											<h3 className={styles.itemCard__title}>{q.title}</h3>
											<span
												className={`${styles.badge} ${
													q.is_active
														? styles["badge--success"]
														: styles["badge--danger"]
												}`}
											>
												{q.is_active ? "Aktywne" : "Wyłączone"}
											</span>
											<span className={styles.tag}>{q.answer_type}</span>
											{q.batch_key && (
												<span className={styles.tag}>
													Seria: {q.batch_key} #{q.batch_order}
												</span>
											)}
										</div>
										<p className={styles.itemCard__sub}>{audienceLabel(q)}</p>
									</div>

									{canManage && (
										<div style={{ display: "flex", gap: 6 }}>
											<button
												type="button"
												className={styles.iconBtn}
												onClick={() => openEditModal(q)}
												title="Edytuj pytanie"
											>
												<Edit size={15} />
											</button>
											<button
												type="button"
												className={styles.iconBtn}
												onClick={() => handleToggleActive(q)}
												title={q.is_active ? "Wyłącz" : "Włącz"}
											>
												<Power size={15} />
											</button>
											<button
												type="button"
												className={`${styles.iconBtn} ${styles["iconBtn--danger"]}`}
												onClick={() => handleDeleteQuestion(q)}
												title="Usuń"
											>
												<Trash2 size={15} />
											</button>
										</div>
									)}
								</div>

								<p
									style={{
										margin: 0,
										fontSize: 13,
										color: "var(--text-secondary)",
									}}
								>
									{q.body}
								</p>

								<div
									style={{
										display: "flex",
										alignItems: "center",
										justifyContent: "space-between",
										gap: 10,
										flexWrap: "wrap",
										paddingTop: 6,
										borderTop: "1px solid var(--border-color)",
									}}
								>
									<span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
										Odpowiedzi:{" "}
										<strong>
											{total > 0 ? `${answered} / ${total}` : answered}
										</strong>
										{stats ? ` • Odłożone: ${stats.snoozedCount}` : ""}
									</span>

									<button
										type="button"
										className={`${styles.btn} ${styles["btn--secondary"]}`}
										onClick={() => openResponsesModal(q)}
									>
										<Eye size={14} />
										Odpowiedzi i statusy
									</button>
								</div>
							</div>
						);
					})}
				</div>
			)}

			{/* Modal: Dodawanie / edycja pytania */}
			{editorOpen && (
				<div
					className={styles.modalBackdrop}
					onClick={() => setEditorOpen(false)}
				>
					<form
						className={styles.modalCard}
						onSubmit={handleSaveQuestion}
						onClick={(e) => e.stopPropagation()}
					>
						<div className={styles.modalCard__header}>
							<h3 className={styles.modalCard__title}>
								{editingQuestion
									? "Edytuj pytanie uzupełniające"
									: "Nowe pytanie uzupełniające"}
							</h3>
							<button
								type="button"
								className={styles.iconBtn}
								onClick={() => setEditorOpen(false)}
							>
								<X size={16} />
							</button>
						</div>

						<div className={styles.modalCard__body}>
							<div className={styles.field}>
								<label>Tytuł *</label>
								<input
									className={styles.input}
									required
									value={form.title}
									onChange={(e) => setForm({ ...form, title: e.target.value })}
									placeholder="np. Aktualizacja dostępności"
								/>
							</div>

							<div className={styles.field}>
								<label>Treść pytania *</label>
								<textarea
									className={styles.textarea}
									required
									rows={3}
									value={form.body}
									onChange={(e) => setForm({ ...form, body: e.target.value })}
									placeholder="Zadaj krótkie, konkretne pytanie..."
								/>
							</div>

							<div
								style={{
									display: "grid",
									gridTemplateColumns: "1fr 1fr",
									gap: 10,
								}}
							>
								<div className={styles.field}>
									<label>Typ odpowiedzi</label>
									<select
										className={styles.select}
										value={form.answer_type}
										onChange={(e) =>
											setForm({
												...form,
												answer_type: e.target.value as FollowupAnswerType,
											})
										}
									>
										<option value="TEXT">Tekst</option>
										<option value="NUMBER">Liczba</option>
										<option value="SINGLE_CHOICE">Jednokrotny wybór</option>
										<option value="MULTI_CHOICE">Wielokrotny wybór</option>
									</select>
								</div>

								<div className={styles.field}>
									<label>Odłożenie (min)</label>
									<input
										className={styles.input}
										type="number"
										min={1}
										value={form.snooze_minutes}
										onChange={(e) =>
											setForm({
												...form,
												snooze_minutes: Number(e.target.value) || 20,
											})
										}
									/>
								</div>
							</div>

							{(form.answer_type === "SINGLE_CHOICE" ||
								form.answer_type === "MULTI_CHOICE") && (
								<div className={styles.field}>
									<label>Opcje (każda w nowej linii lub po przecinku)</label>
									<textarea
										className={styles.textarea}
										rows={3}
										value={form.optionsText}
										onChange={(e) =>
											setForm({ ...form, optionsText: e.target.value })
										}
										placeholder={"Opcja A\nOpcja B\nOpcja C"}
									/>
								</div>
							)}

							<div
								style={{
									display: "grid",
									gridTemplateColumns: "1fr 1fr",
									gap: 10,
								}}
							>
								<div className={styles.field}>
									<label>Odbiorcy</label>
									<select
										className={styles.select}
										value={form.audience_type}
										onChange={(e) =>
											setForm({
												...form,
												audience_type: e.target.value as FollowupAudienceType,
												audience_value: "",
											})
										}
									>
										<option value="ALL">Wszyscy użytkownicy</option>
										<option value="TEAM">Wybrany zespół</option>
										<option value="USER">Konkretna osoba</option>
									</select>
								</div>

								{form.audience_type === "TEAM" && (
									<div className={styles.field}>
										<label>Zespół *</label>
										<select
											className={styles.select}
											value={form.audience_value}
											onChange={(e) =>
												setForm({ ...form, audience_value: e.target.value })
											}
										>
											<option value="">— wybierz zespół —</option>
											{teams.map((t) => (
												<option key={t.id} value={String(t.id)}>
													{t.name}
												</option>
											))}
										</select>
									</div>
								)}

								{form.audience_type === "USER" && (
									<div className={styles.field}>
										<label>Użytkownik *</label>
										<select
											className={styles.select}
											value={form.audience_value}
											onChange={(e) =>
												setForm({ ...form, audience_value: e.target.value })
											}
										>
											<option value="">— wybierz osobę —</option>
											{users.map((u) => (
												<option key={u.id} value={String(u.id)}>
													{u.first_name} {u.last_name} ({u.email})
												</option>
											))}
										</select>
									</div>
								)}
							</div>

							<div
								style={{
									display: "grid",
									gridTemplateColumns: "2fr 1fr",
									gap: 10,
								}}
							>
								<div className={styles.field}>
									<label>Klucz serii (opcjonalnie)</label>
									<input
										className={styles.input}
										value={form.batch_key}
										onChange={(e) =>
											setForm({ ...form, batch_key: e.target.value })
										}
										placeholder="np. check-2026-12"
									/>
								</div>
								<div className={styles.field}>
									<label>Kolejność</label>
									<input
										className={styles.input}
										type="number"
										value={form.batch_order}
										onChange={(e) =>
											setForm({
												...form,
												batch_order: Number(e.target.value) || 0,
											})
										}
									/>
								</div>
							</div>

							<div className={styles.field}>
								<label>Wygasa (opcjonalnie)</label>
								<input
									className={styles.input}
									type="datetime-local"
									value={form.expires_at}
									onChange={(e) =>
										setForm({ ...form, expires_at: e.target.value })
									}
								/>
							</div>

							<div style={{ display: "flex", gap: 18, flexWrap: "wrap" }}>
								<label
									style={{
										display: "flex",
										gap: 8,
										alignItems: "center",
										fontSize: 13,
									}}
								>
									<input
										type="checkbox"
										checked={form.is_required}
										onChange={(e) =>
											setForm({ ...form, is_required: e.target.checked })
										}
									/>
									Wymagane
								</label>
								<label
									style={{
										display: "flex",
										gap: 8,
										alignItems: "center",
										fontSize: 13,
									}}
								>
									<input
										type="checkbox"
										checked={form.is_active}
										onChange={(e) =>
											setForm({ ...form, is_active: e.target.checked })
										}
									/>
									Aktywne od razu
								</label>
							</div>
						</div>

						<div className={styles.modalCard__footer}>
							<button
								type="button"
								className={`${styles.btn} ${styles["btn--secondary"]}`}
								onClick={() => setEditorOpen(false)}
							>
								Anuluj
							</button>
							<button
								type="submit"
								className={`${styles.btn} ${styles["btn--primary"]}`}
								disabled={savingQuestion}
							>
								<Save size={15} />
								{savingQuestion ? "Zapisywanie..." : "Zapisz"}
							</button>
						</div>
					</form>
				</div>
			)}

			{/* Modal: Podgląd odpowiedzi i statusów (stronicowany + filtrowany) */}
			{responsesModalQuestion && (
				<div
					className={styles.modalBackdrop}
					onClick={() => setResponsesModalQuestion(null)}
				>
					<div
						className={styles.modalCard}
						style={{ maxWidth: 760 }}
						onClick={(e) => e.stopPropagation()}
					>
						<div className={styles.modalCard__header}>
							<div>
								<h3 className={styles.modalCard__title}>
									{responsesModalQuestion.title}
								</h3>
								<p className={styles.itemCard__sub} style={{ margin: 0 }}>
									Podgląd statusów z wyszukiwaniem i paginacją (bez listy 100+
									osób naraz)
								</p>
							</div>
							<button
								type="button"
								className={styles.iconBtn}
								onClick={() => setResponsesModalQuestion(null)}
							>
								<X size={16} />
							</button>
						</div>

						<div className={styles.modalCard__body}>
							{responsesData?.summary && (
								<div className={styles.kpiGrid}>
									<div className={styles.kpiCard}>
										<div className={styles.kpiCard__label}>Grupa</div>
										<div className={styles.kpiCard__value}>
											{responsesData.summary.audienceTotal}
										</div>
									</div>
									<div className={styles.kpiCard}>
										<div className={styles.kpiCard__label}>Odpowiedzieli</div>
										<div
											className={styles.kpiCard__value}
											style={{ color: "var(--success)" }}
										>
											{responsesData.summary.answeredCount}
										</div>
									</div>
									<div className={styles.kpiCard}>
										<div className={styles.kpiCard__label}>Odłożyli</div>
										<div
											className={styles.kpiCard__value}
											style={{ color: "var(--warning)" }}
										>
											{responsesData.summary.snoozedCount}
										</div>
									</div>
									<div className={styles.kpiCard}>
										<div className={styles.kpiCard__label}>Czekają</div>
										<div className={styles.kpiCard__value}>
											{responsesData.summary.pendingCount}
										</div>
									</div>
								</div>
							)}

							<div className={styles.filtersRow}>
								<div className={styles.filtersRow__search}>
									<input
										className={styles.input}
										placeholder="Szukaj konkretnej osoby lub e-maila..."
										value={responsesSearch}
										onChange={(e) => {
											setResponsesSearch(e.target.value);
											setResponsesPage(1);
										}}
									/>
								</div>
								<select
									className={styles.select}
									style={{ width: "auto" }}
									value={responsesStatus}
									onChange={(e) => {
										setResponsesStatus(
											e.target.value as
												| "ALL"
												| "ANSWERED"
												| "SNOOZED"
												| "PENDING",
										);
										setResponsesPage(1);
									}}
								>
									<option value="ALL">Wszystkie statusy</option>
									<option value="ANSWERED">Odpowiedzieli</option>
									<option value="SNOOZED">Odłożyli</option>
									<option value="PENDING">Czekają</option>
								</select>
							</div>

							{responsesLoading ? (
								<SectionLoader text="Ładowanie wpisów..." />
							) : !responsesData || responsesData.items.length === 0 ? (
								<div className={styles.stateBox}>
									Brak wpisów dla wybranego filtra.
								</div>
							) : (
								<>
									<div
										style={{ display: "flex", flexDirection: "column", gap: 8 }}
									>
										{responsesData.items.map((item) => (
											<div key={item.id} className={styles.itemCard}>
												<div className={styles.itemCard__top}>
													<div>
														<div
															style={{
																display: "flex",
																alignItems: "center",
																gap: 8,
																flexWrap: "wrap",
															}}
														>
															<strong>{item.fullName}</strong>
															<span
																className={`${styles.badge} ${
																	item.status === "ANSWERED"
																		? styles["badge--success"]
																		: item.status === "SNOOZED"
																			? styles["badge--warning"]
																			: styles["badge--danger"]
																}`}
															>
																{item.status === "ANSWERED"
																	? "Odpowiedział"
																	: item.status === "SNOOZED"
																		? `Odłożył (${item.skipCount}x)`
																		: "Czeka"}
															</span>
														</div>
														<div className={styles.itemCard__sub}>
															{item.email}
														</div>
													</div>

													{canManage && item.status === "SNOOZED" && (
														<button
															type="button"
															className={`${styles.btn} ${styles["btn--secondary"]}`}
															onClick={() =>
																handleResetSnooze(
																	responsesModalQuestion.id,
																	item.userId,
																)
															}
														>
															<RotateCcw size={13} />
															Cofnij snooze
														</button>
													)}
												</div>

												{item.answerText && (
													<div
														style={{
															fontSize: 13,
															padding: "8px 10px",
															borderRadius: 8,
															background: "var(--bg-subtle)",
														}}
													>
														{item.answerText}
													</div>
												)}
											</div>
										))}
									</div>

									<div className={styles.pagination}>
										<span>
											Strona {responsesData.page} z {responsesData.totalPages} (
											{responsesData.total} wyników)
										</span>
										<div className={styles.pagination__actions}>
											<button
												type="button"
												className={`${styles.btn} ${styles["btn--secondary"]}`}
												disabled={responsesPage <= 1}
												onClick={() => setResponsesPage((p) => p - 1)}
											>
												Poprzednia
											</button>
											<button
												type="button"
												className={`${styles.btn} ${styles["btn--secondary"]}`}
												disabled={responsesPage >= responsesData.totalPages}
												onClick={() => setResponsesPage((p) => p + 1)}
											>
												Następna
											</button>
										</div>
									</div>
								</>
							)}
						</div>
					</div>
				</div>
			)}
		</>
	);
}
/* 0. Kontrola sekcji i pytań onboardingu */
function OnboardingSection({
	isOpen,
	onLoaded,
	canManage,
}: {
	isOpen: boolean;
	onLoaded: () => void;
	canManage: boolean;
}) {
	const [sections, setSections] = useState<OnboardingSectionAdmin[]>([]);
	const [loading, setLoading] = useState(false);
	const [hasFetched, setHasFetched] = useState(false);

	const [showSectionModal, setShowSectionModal] = useState(false);
	const [sectionForm, setSectionForm] = useState({
		key: "",
		title: "",
		description: "",
		icon: "User",
		orderIndex: 1,
		isActive: true,
	});

	const [showQuestionModal, setShowQuestionModal] = useState(false);
	const [questionForm, setQuestionForm] = useState({
		sectionId: 0,
		key: "",
		label: "",
		placeholder: "",
		helpText: "",
		type: "TEXT" as OnboardingQuestionType,
		isRequired: false,
		maxSelect: "",
		orderIndex: 1,
		isActive: true,
		optionsText: "",
	});

	const fetchOnboardingConfig = useCallback(async () => {
		try {
			setLoading(true);
			const token = localStorage.getItem("accessToken");
			const res = await fetch("/api/onboarding/admin/config", {
				headers: { Authorization: `Bearer ${token}` },
			});
			if (!res.ok) throw new Error("Błąd pobierania konfiguracji onboardingu");
			const data = await res.json();
			setSections(Array.isArray(data?.sections) ? data.sections : []);
			setHasFetched(true);
			onLoaded();
		} catch (e) {
			logger.error(e);
			toast.error("Nie udało się pobrać konfiguracji onboardingu");
		} finally {
			setLoading(false);
		}
	}, [onLoaded]);

	useEffect(() => {
		if (isOpen && !hasFetched && !loading) {
			fetchOnboardingConfig();
		}
	}, [isOpen, hasFetched, loading, fetchOnboardingConfig]);

	const handleCreateSection = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!sectionForm.key.trim() || !sectionForm.title.trim()) {
			return toast.error("Podaj klucz i nazwę sekcji");
		}
		try {
			const token = localStorage.getItem("accessToken");
			const res = await fetch("/api/onboarding/admin/sections", {
				method: "POST",
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					...sectionForm,
					orderIndex: Number(sectionForm.orderIndex) || 0,
				}),
			});
			if (!res.ok) {
				const err = await res.json().catch(() => ({}));
				throw new Error(err.error || "Błąd dodawania sekcji");
			}
			toast.success("Sekcja onboardingu dodana");
			setShowSectionModal(false);
			setSectionForm({
				key: "",
				title: "",
				description: "",
				icon: "User",
				orderIndex: sections.length + 1,
				isActive: true,
			});
			await fetchOnboardingConfig();
		} catch (e: any) {
			toast.error(e?.message || "Nie udało się dodać sekcji");
		}
	};

	const handleToggleSectionActive = async (sec: OnboardingSectionAdmin) => {
		try {
			const token = localStorage.getItem("accessToken");
			const res = await fetch(`/api/onboarding/admin/sections/${sec.id}`, {
				method: "PATCH",
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ isActive: !sec.isActive }),
			});
			if (!res.ok) throw new Error("Błąd aktualizacji sekcji");
			toast.success(!sec.isActive ? "Sekcja włączona" : "Sekcja wyłączona");
			await fetchOnboardingConfig();
		} catch {
			toast.error("Nie udało się zmienić statusu sekcji");
		}
	};

	const handleDeleteSection = async (sec: OnboardingSectionAdmin) => {
		if (!confirm(`Usunąć sekcję "${sec.title}" wraz z pytaniami?`)) return;
		try {
			const token = localStorage.getItem("accessToken");
			const res = await fetch(`/api/onboarding/admin/sections/${sec.id}`, {
				method: "DELETE",
				headers: { Authorization: `Bearer ${token}` },
			});
			if (!res.ok) throw new Error("Błąd usuwania sekcji");
			toast.success("Sekcja usunięta");
			await fetchOnboardingConfig();
		} catch {
			toast.error("Nie udało się usunąć sekcji");
		}
	};

	const openAddQuestionModal = (sectionId: number, nextOrder: number) => {
		setQuestionForm({
			sectionId,
			key: "",
			label: "",
			placeholder: "",
			helpText: "",
			type: "TEXT",
			isRequired: false,
			maxSelect: "",
			orderIndex: nextOrder,
			isActive: true,
			optionsText: "",
		});
		setShowQuestionModal(true);
	};

	const handleCreateQuestion = async (e: React.FormEvent) => {
		e.preventDefault();
		if (
			!questionForm.sectionId ||
			!questionForm.key.trim() ||
			!questionForm.label.trim()
		) {
			return toast.error("Wypełnij sekcję, klucz oraz treść pytania");
		}

		const parsedOptions = questionForm.optionsText
			.split(/\r?\n|,/)
			.map((s) => s.trim())
			.filter(Boolean)
			.map((lbl, idx) => ({
				value:
					lbl
						.toLowerCase()
						.normalize("NFD")
						.replace(/[\u0300-\u036f]/g, "")
						.replace(/[^a-z0-9]+/g, "_")
						.replace(/^_|_$/g, "") || `option_${idx + 1}`,
				label: lbl,
				orderIndex: idx,
				isActive: true,
			}));

		try {
			const token = localStorage.getItem("accessToken");
			const res = await fetch("/api/onboarding/admin/questions", {
				method: "POST",
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					sectionId: Number(questionForm.sectionId),
					key: questionForm.key.trim(),
					label: questionForm.label.trim(),
					placeholder: questionForm.placeholder.trim() || null,
					helpText: questionForm.helpText.trim() || null,
					type: questionForm.type,
					isRequired: questionForm.isRequired,
					maxSelect: questionForm.maxSelect
						? Number(questionForm.maxSelect)
						: null,
					orderIndex: Number(questionForm.orderIndex) || 0,
					isActive: questionForm.isActive,
					options:
						questionForm.type === "SELECT" ||
						questionForm.type === "MULTISELECT"
							? parsedOptions
							: undefined,
				}),
			});
			if (!res.ok) {
				const err = await res.json().catch(() => ({}));
				throw new Error(err.error || "Błąd dodawania pytania");
			}
			toast.success("Pytanie dodane");
			setShowQuestionModal(false);
			await fetchOnboardingConfig();
		} catch (e: any) {
			toast.error(e?.message || "Nie udało się dodać pytania");
		}
	};

	const handleToggleQuestionActive = async (q: OnboardingQuestionAdmin) => {
		try {
			const token = localStorage.getItem("accessToken");
			const res = await fetch(`/api/onboarding/admin/questions/${q.id}`, {
				method: "PATCH",
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ isActive: !q.isActive }),
			});
			if (!res.ok) throw new Error("Błąd aktualizacji pytania");
			toast.success(!q.isActive ? "Pytanie włączone" : "Pytanie wyłączone");
			await fetchOnboardingConfig();
		} catch {
			toast.error("Nie udało się zmienić statusu pytania");
		}
	};

	const handleToggleQuestionRequired = async (q: OnboardingQuestionAdmin) => {
		try {
			const token = localStorage.getItem("accessToken");
			const res = await fetch(`/api/onboarding/admin/questions/${q.id}`, {
				method: "PATCH",
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ isRequired: !q.isRequired }),
			});
			if (!res.ok) throw new Error("Błąd aktualizacji pytania");
			toast.success(
				!q.isRequired ? "Oznaczono jako wymagane" : "Oznaczono jako opcjonalne",
			);
			await fetchOnboardingConfig();
		} catch {
			toast.error("Nie udało się zmienić wymagalności pytania");
		}
	};

	const handleDeleteQuestion = async (q: OnboardingQuestionAdmin) => {
		if (!confirm(`Usunąć pytanie "${q.label}"?`)) return;
		try {
			const token = localStorage.getItem("accessToken");
			const res = await fetch(`/api/onboarding/admin/questions/${q.id}`, {
				method: "DELETE",
				headers: { Authorization: `Bearer ${token}` },
			});
			if (!res.ok) throw new Error("Błąd usuwania pytania");
			toast.success("Pytanie usunięte");
			await fetchOnboardingConfig();
		} catch {
			toast.error("Nie udało się usunąć pytania");
		}
	};

	if (loading && !hasFetched) {
		return <SectionLoader text="Ładowanie konfiguracji onboardingu..." />;
	}

	const totalQuestions = sections.reduce(
		(acc, s) => acc + (s.questions?.length || 0),
		0,
	);

	return (
		<>
			<div className={styles.accordion__toolbar}>
				<span className={styles.accordion__desc}>
					Sekcji: <strong>{sections.length}</strong> • Pytań:{" "}
					<strong>{totalQuestions}</strong>
				</span>
				<div className={styles.accordion__toolbarRight}>
					<button
						type="button"
						className={styles.iconBtn}
						onClick={fetchOnboardingConfig}
						disabled={loading}
						title="Odśwież"
					>
						<RefreshCw size={15} className={loading ? styles.spinning : ""} />
					</button>
					{canManage && (
						<button
							type="button"
							className={`${styles.btn} ${styles["btn--primary"]}`}
							onClick={() => {
								setSectionForm({
									key: "",
									title: "",
									description: "",
									icon: "User",
									orderIndex: sections.length + 1,
									isActive: true,
								});
								setShowSectionModal(true);
							}}
						>
							<Plus size={16} />
							Dodaj sekcję
						</button>
					)}
				</div>
			</div>

			{sections.length === 0 ? (
				<div className={styles.stateBox}>
					Brak sekcji onboardingu w bazie. Dodaj pierwszą sekcję powyżej.
				</div>
			) : (
				<div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
					{sections.map((sec) => (
						<div key={sec.id} className={styles.itemCard}>
							<div className={styles.itemCard__top}>
								<div>
									<div
										style={{
											display: "flex",
											alignItems: "center",
											gap: 8,
											flexWrap: "wrap",
										}}
									>
										<h3 className={styles.itemCard__title}>
											#{sec.orderIndex} — {sec.title}
										</h3>
										<span className={styles.tag}>{sec.key}</span>
										<span
											className={`${styles.badge} ${
												sec.isActive
													? styles["badge--success"]
													: styles["badge--danger"]
											}`}
										>
											{sec.isActive ? "Aktywna" : "Wyłączona"}
										</span>
									</div>
									{sec.description && (
										<p className={styles.itemCard__sub}>{sec.description}</p>
									)}
								</div>

								{canManage && (
									<div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
										<button
											type="button"
											className={`${styles.btn} ${styles["btn--secondary"]}`}
											onClick={() =>
												openAddQuestionModal(
													sec.id,
													(sec.questions?.length || 0) + 1,
												)
											}
										>
											<Plus size={14} />
											Dodaj pytanie
										</button>
										<button
											type="button"
											className={styles.iconBtn}
											onClick={() => handleToggleSectionActive(sec)}
											title={sec.isActive ? "Wyłącz sekcję" : "Włącz sekcję"}
										>
											<Power size={15} />
										</button>
										<button
											type="button"
											className={`${styles.iconBtn} ${styles["iconBtn--danger"]}`}
											onClick={() => handleDeleteSection(sec)}
											title="Usuń sekcję"
										>
											<Trash2 size={15} />
										</button>
									</div>
								)}
							</div>

							<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
								{(sec.questions || []).length === 0 ? (
									<div className={styles.itemCard__sub}>
										Brak pytań w tej sekcji.
									</div>
								) : (
									sec.questions.map((q) => (
										<div
											key={q.id}
											style={{
												display: "flex",
												alignItems: "center",
												justifyContent: "space-between",
												gap: 10,
												padding: "10px 12px",
												borderRadius: 8,
												background: "var(--bg-subtle)",
												flexWrap: "wrap",
											}}
										>
											<div style={{ minWidth: 0 }}>
												<div
													style={{
														display: "flex",
														alignItems: "center",
														gap: 8,
														flexWrap: "wrap",
													}}
												>
													<strong style={{ fontSize: 13.5 }}>
														{q.orderIndex}. {q.label}
													</strong>
													<span className={styles.tag}>{q.key}</span>
													<span className={styles.tag}>{q.type}</span>
													{q.isRequired && (
														<span
															className={`${styles.badge} ${styles["badge--warning"]}`}
														>
															Wymagane
														</span>
													)}
													{!q.isActive && (
														<span
															className={`${styles.badge} ${styles["badge--danger"]}`}
														>
															Wyłączone
														</span>
													)}
												</div>
												{Array.isArray(q.options) && q.options.length > 0 && (
													<div
														style={{
															fontSize: 12,
															color: "var(--text-muted)",
															marginTop: 4,
														}}
													>
														Opcje: {q.options.map((o) => o.label).join(", ")}
													</div>
												)}
											</div>

											{canManage && (
												<div style={{ display: "flex", gap: 6 }}>
													<button
														type="button"
														className={`${styles.btn} ${styles["btn--secondary"]}`}
														style={{ padding: "4px 10px", fontSize: 12 }}
														onClick={() => handleToggleQuestionRequired(q)}
													>
														{q.isRequired ? "Opcjonalne" : "Wymagane"}
													</button>
													<button
														type="button"
														className={styles.iconBtn}
														onClick={() => handleToggleQuestionActive(q)}
														title={
															q.isActive ? "Wyłącz pytanie" : "Włącz pytanie"
														}
													>
														<Power size={14} />
													</button>
													<button
														type="button"
														className={`${styles.iconBtn} ${styles["iconBtn--danger"]}`}
														onClick={() => handleDeleteQuestion(q)}
														title="Usuń pytanie"
													>
														<Trash2 size={14} />
													</button>
												</div>
											)}
										</div>
									))
								)}
							</div>
						</div>
					))}
				</div>
			)}

			{showSectionModal && (
				<div
					className={styles.modalBackdrop}
					onClick={() => setShowSectionModal(false)}
				>
					<form
						className={styles.modalCard}
						onSubmit={handleCreateSection}
						onClick={(e) => e.stopPropagation()}
					>
						<div className={styles.modalCard__header}>
							<h3 className={styles.modalCard__title}>
								Nowa sekcja onboardingu
							</h3>
							<button
								type="button"
								className={styles.iconBtn}
								onClick={() => setShowSectionModal(false)}
							>
								<X size={16} />
							</button>
						</div>
						<div className={styles.modalCard__body}>
							<div className={styles.field}>
								<label>Klucz techniczny (unikalny) *</label>
								<input
									className={styles.input}
									required
									placeholder="np. experience_section"
									value={sectionForm.key}
									onChange={(e) =>
										setSectionForm({ ...sectionForm, key: e.target.value })
									}
								/>
							</div>
							<div className={styles.field}>
								<label>Tytuł sekcji *</label>
								<input
									className={styles.input}
									required
									placeholder="np. Doświadczenie i cele"
									value={sectionForm.title}
									onChange={(e) =>
										setSectionForm({ ...sectionForm, title: e.target.value })
									}
								/>
							</div>
							<div className={styles.field}>
								<label>Opis</label>
								<textarea
									className={styles.textarea}
									rows={2}
									value={sectionForm.description}
									onChange={(e) =>
										setSectionForm({
											...sectionForm,
											description: e.target.value,
										})
									}
								/>
							</div>
							<div className={styles.field}>
								<label>Kolejność</label>
								<input
									className={styles.input}
									type="number"
									value={sectionForm.orderIndex}
									onChange={(e) =>
										setSectionForm({
											...sectionForm,
											orderIndex: parseInt(e.target.value, 10) || 0,
										})
									}
								/>
							</div>
							<label
								style={{
									display: "flex",
									gap: 8,
									alignItems: "center",
									fontSize: 13,
								}}
							>
								<input
									type="checkbox"
									checked={sectionForm.isActive}
									onChange={(e) =>
										setSectionForm({
											...sectionForm,
											isActive: e.target.checked,
										})
									}
								/>
								Sekcja aktywna
							</label>
						</div>
						<div className={styles.modalCard__footer}>
							<button
								type="button"
								className={`${styles.btn} ${styles["btn--secondary"]}`}
								onClick={() => setShowSectionModal(false)}
							>
								Anuluj
							</button>
							<button
								type="submit"
								className={`${styles.btn} ${styles["btn--primary"]}`}
							>
								<Save size={15} />
								Zapisz sekcję
							</button>
						</div>
					</form>
				</div>
			)}

			{showQuestionModal && (
				<div
					className={styles.modalBackdrop}
					onClick={() => setShowQuestionModal(false)}
				>
					<form
						className={styles.modalCard}
						onSubmit={handleCreateQuestion}
						onClick={(e) => e.stopPropagation()}
					>
						<div className={styles.modalCard__header}>
							<h3 className={styles.modalCard__title}>
								Nowe pytanie onboardingu
							</h3>
							<button
								type="button"
								className={styles.iconBtn}
								onClick={() => setShowQuestionModal(false)}
							>
								<X size={16} />
							</button>
						</div>
						<div className={styles.modalCard__body}>
							<div className={styles.field}>
								<label>Sekcja *</label>
								<select
									className={styles.select}
									value={questionForm.sectionId}
									onChange={(e) =>
										setQuestionForm({
											...questionForm,
											sectionId: Number(e.target.value),
										})
									}
								>
									{sections.map((s) => (
										<option key={s.id} value={s.id}>
											{s.title} ({s.key})
										</option>
									))}
								</select>
							</div>
							<div className={styles.field}>
								<label>Klucz pytania (unikalny) *</label>
								<input
									className={styles.input}
									required
									placeholder="np. preferred_pillar"
									value={questionForm.key}
									onChange={(e) =>
										setQuestionForm({ ...questionForm, key: e.target.value })
									}
								/>
							</div>
							<div className={styles.field}>
								<label>Treść pytania *</label>
								<input
									className={styles.input}
									required
									placeholder="np. Który filar najbardziej Cię interesuje?"
									value={questionForm.label}
									onChange={(e) =>
										setQuestionForm({ ...questionForm, label: e.target.value })
									}
								/>
							</div>
							<div className={styles.field}>
								<label>Typ pola</label>
								<select
									className={styles.select}
									value={questionForm.type}
									onChange={(e) =>
										setQuestionForm({
											...questionForm,
											type: e.target.value as OnboardingQuestionType,
										})
									}
								>
									{QUESTION_TYPES.map((t) => (
										<option key={t} value={t}>
											{t}
										</option>
									))}
								</select>
							</div>
							{(questionForm.type === "SELECT" ||
								questionForm.type === "MULTISELECT") && (
								<div className={styles.field}>
									<label>Opcje (każda w nowej linii lub po przecinku)</label>
									<textarea
										className={styles.textarea}
										rows={3}
										placeholder={"Filar Projektowy\nFilar Konferencyjny"}
										value={questionForm.optionsText}
										onChange={(e) =>
											setQuestionForm({
												...questionForm,
												optionsText: e.target.value,
											})
										}
									/>
								</div>
							)}
							<div className={styles.field}>
								<label>Placeholder</label>
								<input
									className={styles.input}
									value={questionForm.placeholder}
									onChange={(e) =>
										setQuestionForm({
											...questionForm,
											placeholder: e.target.value,
										})
									}
								/>
							</div>
							<div className={styles.field}>
								<label>Tekst pomocniczy</label>
								<input
									className={styles.input}
									value={questionForm.helpText}
									onChange={(e) =>
										setQuestionForm({
											...questionForm,
											helpText: e.target.value,
										})
									}
								/>
							</div>
							<div className={styles.field}>
								<label>Kolejność</label>
								<input
									className={styles.input}
									type="number"
									value={questionForm.orderIndex}
									onChange={(e) =>
										setQuestionForm({
											...questionForm,
											orderIndex: parseInt(e.target.value, 10) || 0,
										})
									}
								/>
							</div>
							<label
								style={{
									display: "flex",
									gap: 8,
									alignItems: "center",
									fontSize: 13,
								}}
							>
								<input
									type="checkbox"
									checked={questionForm.isRequired}
									onChange={(e) =>
										setQuestionForm({
											...questionForm,
											isRequired: e.target.checked,
										})
									}
								/>
								Pole wymagane
							</label>
						</div>
						<div className={styles.modalCard__footer}>
							<button
								type="button"
								className={`${styles.btn} ${styles["btn--secondary"]}`}
								onClick={() => setShowQuestionModal(false)}
							>
								Anuluj
							</button>
							<button
								type="submit"
								className={`${styles.btn} ${styles["btn--primary"]}`}
							>
								<Save size={15} />
								Zapisz pytanie
							</button>
						</div>
					</form>
				</div>
			)}
		</>
	);
}

/* 1. Zarząd */
function BoardSection({
	isOpen,
	onLoaded,
	canManage,
}: {
	isOpen: boolean;
	onLoaded: () => void;
	canManage: boolean;
}) {
	const [board, setBoard] = useState<BoardMember[]>([]);
	const [users, setUsers] = useState<AvailableUser[]>([]);
	const [loading, setLoading] = useState(false);
	const [hasFetched, setHasFetched] = useState(false);
	const [editing, setEditing] = useState<BoardMember | null>(null);
	const [isAdding, setIsAdding] = useState(false);
	const [form, setForm] = useState({
		user_id: "",
		role_title: "",
		responsibilities: "",
		order: 0,
	});

	const fetchBoard = useCallback(async () => {
		try {
			setLoading(true);
			const token = localStorage.getItem("accessToken");
			const [boardRes, usersRes] = await Promise.all([
				fetch("/api/board", {
					headers: { Authorization: `Bearer ${token}` },
				}),
				fetch("/api/admin/available-users", {
					headers: { Authorization: `Bearer ${token}` },
				}),
			]);

			if (boardRes.ok) setBoard(await boardRes.json());
			if (usersRes.ok) setUsers(await usersRes.json());
			setHasFetched(true);
			onLoaded();
		} catch (e) {
			logger.error(e);
			toast.error("Nie udało się pobrać zarządu");
		} finally {
			setLoading(false);
		}
	}, [onLoaded]);

	useEffect(() => {
		if (isOpen && !hasFetched && !loading) {
			fetchBoard();
		}
	}, [isOpen, hasFetched, loading, fetchBoard]);

	const resetForm = () => {
		setForm({ user_id: "", role_title: "", responsibilities: "", order: 0 });
		setEditing(null);
		setIsAdding(false);
	};

	const startEdit = (b: BoardMember) => {
		setEditing(b);
		setForm({
			user_id: b.user.id.toString(),
			role_title: b.role_title,
			responsibilities: b.responsibilities || "",
			order: b.order,
		});
		setIsAdding(true);
	};

	const handleSave = async () => {
		if (!form.role_title.trim()) {
			toast.error("Podaj funkcję");
			return;
		}
		if (!editing && !form.user_id) {
			toast.error("Wybierz użytkownika");
			return;
		}

		try {
			const token = localStorage.getItem("accessToken");
			const url = editing ? `/api/board/${editing.id}` : "/api/board";
			const method = editing ? "PUT" : "POST";
			const body = editing
				? {
						role_title: form.role_title,
						responsibilities: form.responsibilities,
						order: form.order,
					}
				: {
						user_id: form.user_id,
						role_title: form.role_title,
						responsibilities: form.responsibilities,
						order: form.order,
					};

			const res = await fetch(url, {
				method,
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify(body),
			});

			if (!res.ok) {
				const err = await res.json();
				throw new Error(err.error || "Błąd zapisu");
			}

			toast.success(editing ? "Zapisano!" : "Dodano!");
			resetForm();
			await fetchBoard();
		} catch (e: any) {
			toast.error(e?.message || "Nie udało się zapisać");
		}
	};

	const handleDelete = async (id: number) => {
		if (!confirm("Usunąć z zarządu?")) return;
		try {
			const token = localStorage.getItem("accessToken");
			const res = await fetch(`/api/board/${id}`, {
				method: "DELETE",
				headers: { Authorization: `Bearer ${token}` },
			});
			if (res.ok) {
				toast.success("Usunięto");
				await fetchBoard();
			}
		} catch {
			toast.error("Nie udało się usunąć");
		}
	};

	if (loading && !hasFetched)
		return <SectionLoader text="Ładowanie zarządu..." />;

	return (
		<>
			<div className={styles.accordion__toolbar}>
				<span className={styles.accordion__desc}>
					Członków zarządu: <strong>{board.length}</strong>
				</span>
				<div className={styles.accordion__toolbarRight}>
					<button
						type="button"
						className={styles.iconBtn}
						onClick={fetchBoard}
						disabled={loading}
						title="Odśwież"
					>
						<RefreshCw size={15} className={loading ? styles.spinning : ""} />
					</button>
					{canManage && (
						<button
							type="button"
							className={`${styles.btn} ${styles["btn--primary"]}`}
							onClick={() => setIsAdding(true)}
						>
							<Plus size={16} />
							Dodaj członka zarządu
						</button>
					)}
				</div>
			</div>

			{board.length === 0 ? (
				<div className={styles.stateBox}>Brak członków zarządu.</div>
			) : (
				<div className={styles.cardsGrid}>
					{board.map((b) => (
						<div key={b.id} className={styles.itemCard}>
							<div className={styles.itemCard__top}>
								<div style={{ display: "flex", gap: 10, alignItems: "center" }}>
									<div className={styles.avatar}>
										{b.user.first_name?.[0]}
										{b.user.last_name?.[0]}
									</div>
									<div>
										<h3 className={styles.itemCard__title}>
											{b.user.first_name} {b.user.last_name}
										</h3>
										<p className={styles.itemCard__sub}>{b.role_title}</p>
									</div>
								</div>
								{canManage && (
									<div style={{ display: "flex", gap: 6 }}>
										<button
											type="button"
											className={styles.iconBtn}
											onClick={() => startEdit(b)}
											title="Edytuj"
										>
											<Edit size={15} />
										</button>
										<button
											type="button"
											className={`${styles.iconBtn} ${styles["iconBtn--danger"]}`}
											onClick={() => handleDelete(b.id)}
											title="Usuń"
										>
											<Trash2 size={15} />
										</button>
									</div>
								)}
							</div>
							{b.responsibilities && (
								<p
									style={{
										margin: 0,
										fontSize: 13,
										color: "var(--text-secondary)",
										whiteSpace: "pre-line",
									}}
								>
									{b.responsibilities}
								</p>
							)}
							{b.user.email && (
								<a
									href={`mailto:${b.user.email}`}
									style={{
										display: "inline-flex",
										alignItems: "center",
										gap: 6,
										fontSize: 12.5,
										color: "var(--accent)",
										textDecoration: "none",
									}}
								>
									<Mail size={14} />
									{b.user.email}
								</a>
							)}
						</div>
					))}
				</div>
			)}

			{isAdding && (
				<div className={styles.modalBackdrop} onClick={resetForm}>
					<div
						className={styles.modalCard}
						onClick={(e) => e.stopPropagation()}
					>
						<div className={styles.modalCard__header}>
							<h3 className={styles.modalCard__title}>
								{editing ? "Edytuj członka zarządu" : "Dodaj członka zarządu"}
							</h3>
							<button
								type="button"
								className={styles.iconBtn}
								onClick={resetForm}
							>
								<X size={16} />
							</button>
						</div>
						<div className={styles.modalCard__body}>
							{!editing && (
								<div className={styles.field}>
									<label>Użytkownik *</label>
									<select
										className={styles.select}
										value={form.user_id}
										onChange={(e) =>
											setForm({ ...form, user_id: e.target.value })
										}
									>
										<option value="">— wybierz —</option>
										{users.map((u) => (
											<option key={u.id} value={u.id}>
												{u.first_name} {u.last_name} ({u.email})
											</option>
										))}
									</select>
								</div>
							)}
							<div className={styles.field}>
								<label>Funkcja *</label>
								<input
									className={styles.input}
									type="text"
									value={form.role_title}
									onChange={(e) =>
										setForm({ ...form, role_title: e.target.value })
									}
									placeholder="np. Prezes, Wiceprezes"
								/>
							</div>
							<div className={styles.field}>
								<label>Zakres obowiązków</label>
								<textarea
									className={styles.textarea}
									rows={4}
									value={form.responsibilities}
									onChange={(e) =>
										setForm({ ...form, responsibilities: e.target.value })
									}
								/>
							</div>
							<div className={styles.field}>
								<label>Kolejność</label>
								<input
									className={styles.input}
									type="number"
									value={form.order}
									onChange={(e) =>
										setForm({
											...form,
											order: parseInt(e.target.value, 10) || 0,
										})
									}
								/>
							</div>
						</div>
						<div className={styles.modalCard__footer}>
							<button
								type="button"
								className={`${styles.btn} ${styles["btn--secondary"]}`}
								onClick={resetForm}
							>
								Anuluj
							</button>
							<button
								type="button"
								className={`${styles.btn} ${styles["btn--primary"]}`}
								onClick={handleSave}
							>
								<Save size={15} />
								Zapisz
							</button>
						</div>
					</div>
				</div>
			)}
		</>
	);
}

/* 2. Role i uprawnienia */
function RolesSection({
	isOpen,
	onLoaded,
	canManage,
}: {
	isOpen: boolean;
	onLoaded: () => void;
	canManage: boolean;
}) {
	const [roles, setRoles] = useState<Role[]>([]);
	const [loading, setLoading] = useState(false);
	const [hasFetched, setHasFetched] = useState(false);
	const [expandedRole, setExpandedRole] = useState<string | null>(null);
	const [editingRole, setEditingRole] = useState<string | null>(null);
	const [selectedPermissions, setSelectedPermissions] = useState<Permission[]>(
		[],
	);
	const [updating, setUpdating] = useState(false);

	const allPermissions: Permission[] = [
		"canViewAllLeaves",
		"canApproveLeaves",
		"canRejectLeaves",
		"canEditAllLeaves",
		"canDeleteAllLeaves",
		"canViewAllUsers",
		"canEditUsers",
		"canDeleteUsers",
		"canManageProjects",
		"canManageVacancies",
		"canEditVacancies",
		"canDeleteVacancies",
		"canCreateVacancies",
		"canViewVacancies",
		"canApplyVacancies",
		"canViewApplications",
		"canEditApplications",
		"canManageGuides",
		"canViewAllNotifications",
		"canManageTeams",
		"canViewStructure",
		"canEditProfile",
	];

	const fetchRoles = useCallback(async () => {
		try {
			setLoading(true);
			const token = localStorage.getItem("accessToken");
			const res = await fetch("/api/admin/roles", {
				headers: { Authorization: `Bearer ${token}` },
			});
			if (res.ok) {
				const raw = await res.json();
				setRoles(
					raw.map((r: any) => ({
						id: r.id,
						name: r.name as UserRole,
						label: ROLE_LABELS[r.name as UserRole] || r.name,
						description: r.description || "",
						permissions: r.permissions || [],
					})),
				);
			}
			clearPermissionsCache();
			setHasFetched(true);
			onLoaded();
		} catch (err) {
			logger.error(err);
			toast.error("Nie udało się pobrać ról");
		} finally {
			setLoading(false);
		}
	}, [onLoaded]);

	useEffect(() => {
		if (isOpen && !hasFetched && !loading) {
			fetchRoles();
		}
	}, [isOpen, hasFetched, loading, fetchRoles]);

	const handleSavePermissions = async (roleId: string) => {
		try {
			setUpdating(true);
			const ok = await updateRolePermissions(roleId, selectedPermissions);
			if (!ok) throw new Error("Błąd zapisu uprawnień");
			setRoles((prev) =>
				prev.map((r) =>
					r.id === roleId ? { ...r, permissions: selectedPermissions } : r,
				),
			);
			clearPermissionsCache();
			setEditingRole(null);
			toast.success("Uprawnienia zaktualizowane!");
		} catch (e) {
			logger.error(e);
			toast.error("Nie udało się zaktualizować uprawnień");
		} finally {
			setUpdating(false);
		}
	};

	if (loading && !hasFetched) return <SectionLoader text="Ładowanie ról..." />;

	return (
		<>
			<div className={styles.accordion__toolbar}>
				<span className={styles.accordion__desc}>
					Liczba ról w systemie: <strong>{roles.length}</strong>
				</span>
				<button
					type="button"
					className={styles.iconBtn}
					onClick={fetchRoles}
					disabled={loading}
					title="Odśwież role"
				>
					<RefreshCw size={15} className={loading ? styles.spinning : ""} />
				</button>
			</div>

			<div className={styles.cardsGrid}>
				{roles.map((role) => {
					const isExp = expandedRole === role.id;
					const isEd = editingRole === role.id;
					return (
						<div key={role.id} className={styles.itemCard}>
							<div className={styles.itemCard__top}>
								<div>
									<h3 className={styles.itemCard__title}>{role.label}</h3>
									<p className={styles.itemCard__sub}>{role.description}</p>
								</div>
								<button
									type="button"
									className={styles.iconBtn}
									onClick={() => setExpandedRole(isExp ? null : role.id)}
								>
									{isExp ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
								</button>
							</div>

							{isExp && (
								<div
									style={{ display: "flex", flexDirection: "column", gap: 10 }}
								>
									{isEd ? (
										<>
											<div
												style={{
													display: "grid",
													gridTemplateColumns: "1fr 1fr",
													gap: 6,
													maxHeight: 220,
													overflowY: "auto",
												}}
											>
												{allPermissions.map((perm) => (
													<label
														key={perm}
														style={{
															display: "flex",
															alignItems: "center",
															gap: 6,
															fontSize: 12,
															cursor: "pointer",
														}}
													>
														<input
															type="checkbox"
															checked={selectedPermissions.includes(perm)}
															onChange={() =>
																setSelectedPermissions((prev) =>
																	prev.includes(perm)
																		? prev.filter((p) => p !== perm)
																		: [...prev, perm],
																)
															}
														/>
														<span>{PERMISSION_LABELS[perm] || perm}</span>
													</label>
												))}
											</div>
											<div style={{ display: "flex", gap: 8 }}>
												<button
													type="button"
													className={`${styles.btn} ${styles["btn--primary"]}`}
													onClick={() => handleSavePermissions(role.id)}
													disabled={updating}
												>
													{updating ? "Zapisywanie..." : "Zapisz"}
												</button>
												<button
													type="button"
													className={`${styles.btn} ${styles["btn--secondary"]}`}
													onClick={() => setEditingRole(null)}
												>
													Anuluj
												</button>
											</div>
										</>
									) : (
										<>
											<div className={styles.tagList}>
												{role.permissions.length > 0 ? (
													role.permissions.map((p) => (
														<span key={p} className={styles.tag}>
															<CheckCircle size={12} color="#059669" />
															{PERMISSION_LABELS[p] || p}
														</span>
													))
												) : (
													<span className={styles.itemCard__sub}>
														Brak uprawnień
													</span>
												)}
											</div>
											{canManage && (
												<div style={{ display: "flex", gap: 8 }}>
													<button
														type="button"
														className={`${styles.btn} ${styles["btn--secondary"]}`}
														onClick={() => {
															setEditingRole(role.id);
															setSelectedPermissions(role.permissions || []);
														}}
													>
														<Edit size={14} />
														Edytuj uprawnienia
													</button>
												</div>
											)}
										</>
									)}
								</div>
							)}
						</div>
					);
				})}
			</div>
		</>
	);
}

/* 3. Zespoły i członkowie */
function TeamsSection({
	isOpen,
	onLoaded,
	canManage,
}: {
	isOpen: boolean;
	onLoaded: () => void;
	canManage: boolean;
}) {
	const [teams, setTeams] = useState<Team[]>([]);
	const [availableUsers, setAvailableUsers] = useState<AvailableUser[]>([]);
	const [loading, setLoading] = useState(false);
	const [hasFetched, setHasFetched] = useState(false);
	const [isAddingTeam, setIsAddingTeam] = useState(false);
	const [editingTeam, setEditingTeam] = useState<Team | null>(null);
	const [isAddingMember, setIsAddingMember] = useState<string | null>(null);
	const [selectedUser, setSelectedUser] = useState("");
	const [selectedRole, setSelectedRole] = useState("Członek");
	const [isLeader, setIsLeader] = useState(false);
	const [expandedTeams, setExpandedTeams] = useState<Record<string, boolean>>(
		{},
	);
	const [editingMemberRole, setEditingMemberRole] = useState<{
		memberId: string;
		teamId: string;
	} | null>(null);
	const [newRoleValue, setNewRoleValue] = useState("");
	const [teamForm, setTeamForm] = useState({
		name: "",
		description: "",
		role: "Zespół",
		icon: "Users",
		email: "",
		parent_id: null as string | null,
	});
	const [confirmDialog, setConfirmDialog] = useState({
		isOpen: false,
		title: "",
		message: "",
		confirmText: "Potwierdź",
		onConfirm: () => {},
		onCancel: () => {},
	});

	const fetchTeamsData = useCallback(async () => {
		try {
			setLoading(true);
			const token = localStorage.getItem("accessToken");
			const [teamsRes, usersRes] = await Promise.all([
				fetch("/api/admin/teams", {
					headers: { Authorization: `Bearer ${token}` },
				}),
				fetch("/api/admin/available-users", {
					headers: { Authorization: `Bearer ${token}` },
				}),
			]);
			if (teamsRes.ok) setTeams(await teamsRes.json());
			if (usersRes.ok) setAvailableUsers(await usersRes.json());
			setHasFetched(true);
			onLoaded();
		} catch (e) {
			logger.error(e);
			toast.error("Nie udało się pobrać zespołów");
		} finally {
			setLoading(false);
		}
	}, [onLoaded]);

	useEffect(() => {
		if (isOpen && !hasFetched && !loading) {
			fetchTeamsData();
		}
	}, [isOpen, hasFetched, loading, fetchTeamsData]);

	const HIDDEN_TEAMS = [
		"Filary organizacji",
		"Organy kontrolne",
		"Siła młodych",
		"Siła Młodych",
	];
	const TEAM_ORDER = [
		"Zarząd",
		"Dyrekcja",
		"Komisja Rewizyjna",
		"Sąd Koleżeński",
	];
	const isPillar = (name: string) => name.includes("Filar");

	const sortedTeams = (() => {
		const filtered = teams.filter((t) => !HIDDEN_TEAMS.includes(t.name));
		const pillars = filtered
			.filter((t) => isPillar(t.name))
			.sort((a, b) => a.name.localeCompare(b.name));
		const others = filtered
			.filter((t) => !isPillar(t.name))
			.sort((a, b) => {
				const iA = TEAM_ORDER.indexOf(a.name);
				const iB = TEAM_ORDER.indexOf(b.name);
				if (iA === -1 && iB === -1) return a.name.localeCompare(b.name);
				if (iA === -1) return 1;
				if (iB === -1) return -1;
				return iA - iB;
			});
		return [...others, ...pillars];
	})();

	const resetTeamForm = () => {
		setTeamForm({
			name: "",
			description: "",
			role: "Zespół",
			icon: "Users",
			email: "",
			parent_id: null,
		});
		setIsAddingTeam(false);
		setEditingTeam(null);
	};

	const handleSaveTeam = async (e: React.FormEvent) => {
		e.preventDefault();
		try {
			const token = localStorage.getItem("accessToken");
			const url = editingTeam
				? `/api/admin/teams/${editingTeam.id}`
				: "/api/admin/teams";
			const method = editingTeam ? "PUT" : "POST";
			const res = await fetch(url, {
				method,
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify(teamForm),
			});
			if (!res.ok) throw new Error("Błąd zapisu zespołu");
			toast.success(editingTeam ? "Zespół zaktualizowany!" : "Zespół dodany!");
			resetTeamForm();
			await fetchTeamsData();
		} catch (err) {
			logger.error(err);
			toast.error("Nie udało się zapisać zespołu");
		}
	};

	const handleUpdateMemberRole = async (memberId: string, newRole: string) => {
		const trimmed = newRole.trim();
		if (!trimmed) {
			toast.error("Nazwa roli nie może być pusta");
			return;
		}
		try {
			const token = localStorage.getItem("accessToken");
			const res = await fetch(`/api/admin/team-members/${memberId}`, {
				method: "PUT",
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ role_in_team: trimmed }),
			});
			if (!res.ok) throw new Error("Błąd aktualizacji roli");
			toast.success("Rola zaktualizowana!");
			setEditingMemberRole(null);
			setNewRoleValue("");
			await fetchTeamsData();
		} catch (e) {
			logger.error(e);
			toast.error("Nie udało się zaktualizować roli");
		}
	};

	const handleChangeLeader = async (memberId: string, leader: boolean) => {
		try {
			const token = localStorage.getItem("accessToken");
			const res = await fetch(`/api/admin/team-members/${memberId}`, {
				method: "PUT",
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ is_leader: leader }),
			});
			if (!res.ok) throw new Error("Błąd zmiany lidera");
			toast.success(leader ? "Ustawiono jako lidera!" : "Usunięto z liderów!");
			await fetchTeamsData();
		} catch (e) {
			logger.error(e);
			toast.error("Nie udało się zmienić statusu lidera");
		}
	};

	const handleAddMember = async (teamId: string) => {
		if (!selectedUser) {
			toast.error("Wybierz użytkownika");
			return;
		}
		try {
			const token = localStorage.getItem("accessToken");
			const res = await fetch("/api/admin/team-members", {
				method: "POST",
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					team_id: teamId,
					user_id: selectedUser,
					role_in_team: selectedRole,
					is_leader: isLeader,
				}),
			});
			if (!res.ok) throw new Error("Błąd dodawania członka");
			toast.success("Członek dodany!");
			setIsAddingMember(null);
			setSelectedUser("");
			setSelectedRole("Członek");
			setIsLeader(false);
			await fetchTeamsData();
		} catch (e) {
			logger.error(e);
			toast.error("Nie udało się dodać członka");
		}
	};

	const confirmRemoveMember = (memberId: string, memberName: string) => {
		setConfirmDialog({
			isOpen: true,
			title: "Usuń członka z zespołu",
			message: `Czy na pewno chcesz usunąć "${memberName}" z zespołu?`,
			confirmText: "Usuń",
			onConfirm: async () => {
				try {
					const token = localStorage.getItem("accessToken");
					const res = await fetch(`/api/admin/team-members/${memberId}`, {
						method: "DELETE",
						headers: { Authorization: `Bearer ${token}` },
					});
					if (!res.ok) throw new Error("Błąd usuwania");
					toast.success("Członek usunięty!");
					await fetchTeamsData();
				} catch {
					toast.error("Nie udało się usunąć członka");
				}
				setConfirmDialog((p) => ({ ...p, isOpen: false }));
			},
			onCancel: () => setConfirmDialog((p) => ({ ...p, isOpen: false })),
		});
	};

	const confirmDeleteTeam = (teamId: string, teamName: string) => {
		setConfirmDialog({
			isOpen: true,
			title: "Usuń zespół",
			message: `Czy na pewno chcesz usunąć zespół "${teamName}"?`,
			confirmText: "Usuń",
			onConfirm: async () => {
				try {
					const token = localStorage.getItem("accessToken");
					const res = await fetch(`/api/admin/teams/${teamId}`, {
						method: "DELETE",
						headers: { Authorization: `Bearer ${token}` },
					});
					if (!res.ok) throw new Error("Błąd usuwania");
					toast.success("Zespół usunięty!");
					await fetchTeamsData();
				} catch {
					toast.error("Nie udało się usunąć zespołu");
				}
				setConfirmDialog((p) => ({ ...p, isOpen: false }));
			},
			onCancel: () => setConfirmDialog((p) => ({ ...p, isOpen: false })),
		});
	};

	const getIcon = (iconName: string) => {
		const found = ICON_OPTIONS.find((i) => i.value === iconName);
		const Icon = found ? found.icon : Users;
		return <Icon size={18} />;
	};

	if (loading && !hasFetched)
		return <SectionLoader text="Ładowanie zespołów..." />;

	return (
		<>
			<ConfirmDialog
				isOpen={confirmDialog.isOpen}
				title={confirmDialog.title}
				message={confirmDialog.message}
				confirmText={confirmDialog.confirmText}
				onConfirm={confirmDialog.onConfirm}
				onCancel={confirmDialog.onCancel}
			/>

			<div className={styles.accordion__toolbar}>
				<span className={styles.accordion__desc}>
					Widocznych zespołów i filarów: <strong>{sortedTeams.length}</strong>
				</span>
				<div className={styles.accordion__toolbarRight}>
					<button
						type="button"
						className={styles.iconBtn}
						onClick={fetchTeamsData}
						disabled={loading}
						title="Odśwież"
					>
						<RefreshCw size={15} className={loading ? styles.spinning : ""} />
					</button>
					{canManage && (
						<button
							type="button"
							className={`${styles.btn} ${styles["btn--primary"]}`}
							onClick={() => setIsAddingTeam(true)}
						>
							<Plus size={16} />
							Dodaj zespół
						</button>
					)}
				</div>
			</div>

			<div className={styles.cardsGrid}>
				{sortedTeams.map((team) => {
					const isExp = !!expandedTeams[team.id];
					const displayMembers = isExp
						? team.members
						: isPillar(team.name)
							? team.members.filter((m) => m.is_leader)
							: team.members.slice(0, 3);
					const hiddenCount = Math.max(
						0,
						team.members.length - displayMembers.length,
					);

					return (
						<div key={team.id} className={styles.itemCard}>
							<div className={styles.itemCard__top}>
								<div style={{ display: "flex", gap: 10, alignItems: "center" }}>
									<div className={styles.accordion__iconBox}>
										{getIcon(team.icon)}
									</div>
									<div>
										<h3 className={styles.itemCard__title}>{team.name}</h3>
										<p className={styles.itemCard__sub}>{team.description}</p>
									</div>
								</div>
								{canManage && (
									<div style={{ display: "flex", gap: 6 }}>
										<button
											type="button"
											className={styles.iconBtn}
											onClick={() => {
												setEditingTeam(team);
												setTeamForm({
													name: team.name,
													description: team.description || "",
													role: team.role || "Zespół",
													icon: team.icon || "Users",
													email: team.email || "",
													parent_id: team.parent_id || null,
												});
											}}
											title="Edytuj zespół"
										>
											<Edit size={14} />
										</button>
										<button
											type="button"
											className={`${styles.iconBtn} ${styles["iconBtn--danger"]}`}
											onClick={() => confirmDeleteTeam(team.id, team.name)}
											title="Usuń zespół"
										>
											<Trash2 size={14} />
										</button>
									</div>
								)}
							</div>

							<div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
								Członków: <strong>{team.members.length}</strong>
								{team.email ? ` • ${team.email}` : ""}
							</div>

							<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
								{displayMembers.map((m) => (
									<div
										key={m.id}
										style={{
											display: "flex",
											alignItems: "center",
											justifyContent: "space-between",
											gap: 8,
											padding: "8px 10px",
											borderRadius: 8,
											background: "var(--bg-subtle)",
										}}
									>
										<div style={{ minWidth: 0 }}>
											<div style={{ fontSize: 13, fontWeight: 600 }}>
												{m.first_name} {m.last_name}
											</div>
											<div style={{ fontSize: 12, color: "var(--text-muted)" }}>
												{m.is_leader ? "👑 Lider • " : ""}
												{m.role_in_team}
											</div>
										</div>

										{canManage && (
											<div style={{ display: "flex", gap: 4 }}>
												{editingMemberRole?.memberId === m.id ? (
													<>
														<input
															className={styles.input}
															style={{ width: 110, padding: "4px 8px" }}
															value={newRoleValue}
															onChange={(e) => setNewRoleValue(e.target.value)}
														/>
														<button
															type="button"
															className={styles.iconBtn}
															onClick={() =>
																handleUpdateMemberRole(m.id, newRoleValue)
															}
														>
															<Save size={13} />
														</button>
													</>
												) : (
													<>
														<button
															type="button"
															className={styles.iconBtn}
															onClick={() => {
																setEditingMemberRole({
																	memberId: m.id,
																	teamId: team.id,
																});
																setNewRoleValue(m.role_in_team);
															}}
															title="Zmień rolę"
														>
															<Edit size={13} />
														</button>
														<button
															type="button"
															className={styles.iconBtn}
															onClick={() =>
																handleChangeLeader(m.id, !m.is_leader)
															}
															title={
																m.is_leader ? "Zabierz lidera" : "Ustaw lidera"
															}
														>
															{m.is_leader ? (
																<User size={13} />
															) : (
																<Crown size={13} />
															)}
														</button>
														<button
															type="button"
															className={`${styles.iconBtn} ${styles["iconBtn--danger"]}`}
															onClick={() =>
																confirmRemoveMember(
																	m.id,
																	`${m.first_name} ${m.last_name}`,
																)
															}
															title="Usuń z zespołu"
														>
															<X size={13} />
														</button>
													</>
												)}
											</div>
										)}
									</div>
								))}
							</div>

							{(hiddenCount > 0 || isExp) && (
								<button
									type="button"
									className={`${styles.btn} ${styles["btn--secondary"]}`}
									onClick={() =>
										setExpandedTeams((p) => ({ ...p, [team.id]: !isExp }))
									}
								>
									{isExp ? "Pokaż mniej" : `Pokaż wszystkich (+${hiddenCount})`}
								</button>
							)}

							{canManage && (
								<div>
									{isAddingMember === team.id ? (
										<div
											style={{
												display: "flex",
												flexDirection: "column",
												gap: 8,
												paddingTop: 6,
											}}
										>
											<select
												className={styles.select}
												value={selectedUser}
												onChange={(e) => setSelectedUser(e.target.value)}
											>
												<option value="">Wybierz użytkownika...</option>
												{availableUsers
													.filter(
														(u) =>
															!team.members.some((m) => m.user_id === u.id),
													)
													.map((u) => (
														<option key={u.id} value={u.id}>
															{u.first_name} {u.last_name} ({u.email})
														</option>
													))}
											</select>
											<input
												className={styles.input}
												value={selectedRole}
												onChange={(e) => setSelectedRole(e.target.value)}
												placeholder="Rola w zespole"
											/>
											<label
												style={{
													display: "flex",
													alignItems: "center",
													gap: 6,
													fontSize: 12.5,
												}}
											>
												<input
													type="checkbox"
													checked={isLeader}
													onChange={(e) => setIsLeader(e.target.checked)}
												/>
												Lider zespołu
											</label>
											<div style={{ display: "flex", gap: 6 }}>
												<button
													type="button"
													className={`${styles.btn} ${styles["btn--primary"]}`}
													onClick={() => handleAddMember(team.id)}
												>
													Dodaj
												</button>
												<button
													type="button"
													className={`${styles.btn} ${styles["btn--secondary"]}`}
													onClick={() => setIsAddingMember(null)}
												>
													Anuluj
												</button>
											</div>
										</div>
									) : (
										<button
											type="button"
											className={`${styles.btn} ${styles["btn--secondary"]}`}
											style={{ width: "100%", justifyContent: "center" }}
											onClick={() => setIsAddingMember(team.id)}
										>
											<UserPlus size={15} />
											Dodaj członka
										</button>
									)}
								</div>
							)}
						</div>
					);
				})}
			</div>

			{(isAddingTeam || editingTeam) && (
				<div className={styles.modalBackdrop} onClick={resetTeamForm}>
					<form
						className={styles.modalCard}
						onSubmit={handleSaveTeam}
						onClick={(e) => e.stopPropagation()}
					>
						<div className={styles.modalCard__header}>
							<h3 className={styles.modalCard__title}>
								{editingTeam ? "Edytuj zespół" : "Nowy zespół"}
							</h3>
							<button
								type="button"
								className={styles.iconBtn}
								onClick={resetTeamForm}
							>
								<X size={16} />
							</button>
						</div>
						<div className={styles.modalCard__body}>
							<div className={styles.field}>
								<label>Nazwa zespołu *</label>
								<input
									className={styles.input}
									required
									value={teamForm.name}
									onChange={(e) =>
										setTeamForm({ ...teamForm, name: e.target.value })
									}
								/>
							</div>
							<div className={styles.field}>
								<label>Email</label>
								<input
									className={styles.input}
									type="email"
									value={teamForm.email}
									onChange={(e) =>
										setTeamForm({ ...teamForm, email: e.target.value })
									}
								/>
							</div>
							<div className={styles.field}>
								<label>Opis</label>
								<textarea
									className={styles.textarea}
									rows={3}
									value={teamForm.description}
									onChange={(e) =>
										setTeamForm({ ...teamForm, description: e.target.value })
									}
								/>
							</div>
							<div className={styles.field}>
								<label>Ikona</label>
								<select
									className={styles.select}
									value={teamForm.icon}
									onChange={(e) =>
										setTeamForm({ ...teamForm, icon: e.target.value })
									}
								>
									{ICON_OPTIONS.map((opt) => (
										<option key={opt.value} value={opt.value}>
											{opt.label}
										</option>
									))}
								</select>
							</div>
						</div>
						<div className={styles.modalCard__footer}>
							<button
								type="button"
								className={`${styles.btn} ${styles["btn--secondary"]}`}
								onClick={resetTeamForm}
							>
								Anuluj
							</button>
							<button
								type="submit"
								className={`${styles.btn} ${styles["btn--primary"]}`}
							>
								<Save size={15} />
								Zapisz
							</button>
						</div>
					</form>
				</div>
			)}
		</>
	);
}

/* 4. Dostępy i zasoby SM */
function AccessSection({
	isOpen,
	onLoaded,
}: {
	isOpen: boolean;
	onLoaded: () => void;
}) {
	const [members, setMembers] = useState<any[]>([]);
	const [allUsers, setAllUsers] = useState<any[]>([]);
	const [loading, setLoading] = useState(false);
	const [hasFetched, setHasFetched] = useState(false);

	const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
	const [selectedMember, setSelectedMember] = useState<any>(null);
	const [accessItems, setAccessItems] = useState<string[]>([]);
	const [newAccess, setNewAccess] = useState("");
	const [filterCategory, setFilterCategory] = useState("all");

	const [showAddModal, setShowAddModal] = useState(false);
	const [entryType, setEntryType] = useState<"access" | "item">("access");
	const [selectedUserId, setSelectedUserId] = useState("");
	const [userSearchInput, setUserSearchInput] = useState("");
	const [showUserSuggestions, setShowUserSuggestions] = useState(false);
	const [newAccessForUser, setNewAccessForUser] = useState("");
	const [showSuggestions, setShowSuggestions] = useState(false);
	const [itemName, setItemName] = useState("");
	const [itemValue, setItemValue] = useState("");
	const [itemNotes, setItemNotes] = useState("");

	const fetchAccessData = useCallback(async () => {
		try {
			setLoading(true);
			const token = localStorage.getItem("accessToken");
			const [mRes, uRes] = await Promise.all([
				fetch("/api/admin/member-access", {
					headers: { Authorization: `Bearer ${token}` },
				}),
				fetch("/api/admin/available-users", {
					headers: { Authorization: `Bearer ${token}` },
				}),
			]);
			if (mRes.ok) setMembers(await mRes.json());
			if (uRes.ok) setAllUsers(await uRes.json());
			setHasFetched(true);
			onLoaded();
		} catch (e) {
			logger.error(e);
			toast.error("Nie udało się pobrać dostępów");
		} finally {
			setLoading(false);
		}
	}, [onLoaded]);

	useEffect(() => {
		if (isOpen && !hasFetched && !loading) {
			fetchAccessData();
		}
	}, [isOpen, hasFetched, loading, fetchAccessData]);

	const getSuggestions = (input: string) => {
		const parts = input.split(/[,;，、\n]+/);
		const last = parts[parts.length - 1]?.trim().toLowerCase() || "";
		if (!last) return [];
		return ACCESS_OPTIONS.filter(
			(opt) =>
				opt.label.toLowerCase().includes(last) &&
				(filterCategory === "all" || opt.category === filterCategory),
		);
	};

	const resetModal = () => {
		setShowAddModal(false);
		setSelectedUserId("");
		setUserSearchInput("");
		setNewAccessForUser("");
		setItemName("");
		setItemValue("");
		setItemNotes("");
		setEntryType("access");
	};

	const handleAddToUser = async () => {
		if (!selectedUserId) return toast.error("Wybierz osobę");
		const token = localStorage.getItem("accessToken");

		if (entryType === "access") {
			const names = newAccessForUser
				.split(/[,;，、\n]+/)
				.map((s) => s.trim())
				.filter(Boolean);
			if (!names.length) return toast.error("Wpisz nazwę dostępu");

			let added = 0;
			for (const name of names) {
				const res = await fetch(`/api/members/${selectedUserId}/access`, {
					method: "POST",
					headers: {
						Authorization: `Bearer ${token}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify({ access_name: name }),
				});
				if (res.ok) added++;
			}
			if (added > 0) toast.success(`Dodano dostępów: ${added}`);
			resetModal();
			await fetchAccessData();
		} else {
			if (!itemName.trim()) return toast.error("Podaj nazwę przedmiotu");
			const res = await fetch(`/api/members/${selectedUserId}/items`, {
				method: "POST",
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					name: itemName.trim(),
					value: itemValue ? parseFloat(itemValue) : null,
					notes: itemNotes.trim() || null,
				}),
			});
			if (res.ok) {
				toast.success("Przedmiot dodany!");
				resetModal();
				await fetchAccessData();
			} else {
				toast.error("Nie udało się dodać przedmiotu");
			}
		}
	};

	const handleSaveEdit = async () => {
		if (!selectedMember) return;
		const token = localStorage.getItem("accessToken");
		const res = await fetch(`/api/members/${selectedMember.id}/access`, {
			method: "PUT",
			headers: {
				Authorization: `Bearer ${token}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({ access: accessItems }),
		});
		if (res.ok) {
			toast.success("Dostęp zaktualizowany!");
			setEditingMemberId(null);
			setSelectedMember(null);
			await fetchAccessData();
		} else {
			toast.error("Nie udało się zapisać zmian");
		}
	};

	if (loading && !hasFetched)
		return <SectionLoader text="Ładowanie dostępów i zasobów..." />;

	const membersWithAccess = members.filter(
		(m) => Array.isArray(m.access) && m.access.length > 0,
	);

	return (
		<>
			<div className={styles.accordion__toolbar}>
				<span className={styles.accordion__desc}>
					Osób z przypisanymi dostępami:{" "}
					<strong>{membersWithAccess.length}</strong>
				</span>
				<div className={styles.accordion__toolbarRight}>
					<button
						type="button"
						className={styles.iconBtn}
						onClick={fetchAccessData}
						disabled={loading}
						title="Odśwież"
					>
						<RefreshCw size={15} className={loading ? styles.spinning : ""} />
					</button>
					<button
						type="button"
						className={`${styles.btn} ${styles["btn--primary"]}`}
						onClick={() => setShowAddModal(true)}
					>
						<Plus size={16} />
						Dodaj dostęp / zasób
					</button>
				</div>
			</div>

			{membersWithAccess.length === 0 ? (
				<div className={styles.stateBox}>Brak przypisanych dostępów.</div>
			) : (
				<div className={styles.cardsGrid}>
					{membersWithAccess.map((member) => (
						<div key={member.id} className={styles.itemCard}>
							<div className={styles.itemCard__top}>
								<div style={{ display: "flex", gap: 10, alignItems: "center" }}>
									<div className={styles.avatar}>
										{member.first_name?.[0]}
										{member.last_name?.[0]}
									</div>
									<div>
										<h3 className={styles.itemCard__title}>
											{member.first_name} {member.last_name}
										</h3>
										<p className={styles.itemCard__sub}>{member.email}</p>
									</div>
								</div>
								<button
									type="button"
									className={`${styles.btn} ${styles["btn--secondary"]}`}
									onClick={() => {
										setSelectedMember(member);
										setAccessItems(
											(member.access || []).map((item: any) =>
												typeof item === "object" && item !== null
													? item.access_name || item.name || String(item)
													: String(item),
											),
										);
										setEditingMemberId(member.id);
									}}
								>
									<Edit size={14} />
									Edytuj
								</button>
							</div>
							<div className={styles.tagList}>
								{member.access.map((item: any, idx: number) => {
									const label =
										typeof item === "object" && item !== null
											? item.access_name || item.name || `Dostęp ${idx + 1}`
											: String(item);
									return (
										<span key={item?.id || idx} className={styles.tag}>
											{label}
										</span>
									);
								})}
							</div>
						</div>
					))}
				</div>
			)}

			{editingMemberId && selectedMember && (
				<div
					className={styles.modalBackdrop}
					onClick={() => setEditingMemberId(null)}
				>
					<div
						className={styles.modalCard}
						onClick={(e) => e.stopPropagation()}
					>
						<div className={styles.modalCard__header}>
							<h3 className={styles.modalCard__title}>
								Edytuj dostępy: {selectedMember.first_name}{" "}
								{selectedMember.last_name}
							</h3>
							<button
								type="button"
								className={styles.iconBtn}
								onClick={() => setEditingMemberId(null)}
							>
								<X size={16} />
							</button>
						</div>
						<div className={styles.modalCard__body}>
							<div className={styles.field}>
								<label>Dodaj dostęp</label>
								<div style={{ display: "flex", gap: 8 }}>
									<input
										className={styles.input}
										value={newAccess}
										onChange={(e) => setNewAccess(e.target.value)}
										placeholder="np. Instagram, Canva..."
									/>
									<button
										type="button"
										className={`${styles.btn} ${styles["btn--primary"]}`}
										onClick={() => {
											if (!newAccess.trim()) return;
											if (!accessItems.includes(newAccess.trim())) {
												setAccessItems([...accessItems, newAccess.trim()]);
											}
											setNewAccess("");
										}}
									>
										Dodaj
									</button>
								</div>
							</div>
							<div className={styles.tagList}>
								{accessItems.map((item, idx) => (
									<span key={idx} className={styles.tag}>
										{item}
										<button
											type="button"
											style={{
												background: "none",
												border: "none",
												cursor: "pointer",
												padding: 0,
											}}
											onClick={() =>
												setAccessItems(accessItems.filter((_, i) => i !== idx))
											}
										>
											<X size={12} />
										</button>
									</span>
								))}
							</div>
						</div>
						<div className={styles.modalCard__footer}>
							<button
								type="button"
								className={`${styles.btn} ${styles["btn--secondary"]}`}
								onClick={() => setEditingMemberId(null)}
							>
								Anuluj
							</button>
							<button
								type="button"
								className={`${styles.btn} ${styles["btn--primary"]}`}
								onClick={handleSaveEdit}
							>
								<Save size={15} />
								Zapisz zmiany
							</button>
						</div>
					</div>
				</div>
			)}

			{showAddModal && (
				<div className={styles.modalBackdrop} onClick={resetModal}>
					<div
						className={styles.modalCard}
						onClick={(e) => e.stopPropagation()}
					>
						<div className={styles.modalCard__header}>
							<h3 className={styles.modalCard__title}>
								{entryType === "access" ? "Dodaj dostęp" : "Dodaj przedmiot"}
							</h3>
							<button
								type="button"
								className={styles.iconBtn}
								onClick={resetModal}
							>
								<X size={16} />
							</button>
						</div>
						<div className={styles.modalCard__body}>
							<div style={{ display: "flex", gap: 16 }}>
								<label
									style={{ display: "flex", gap: 6, alignItems: "center" }}
								>
									<input
										type="radio"
										checked={entryType === "access"}
										onChange={() => setEntryType("access")}
									/>
									Dostęp
								</label>
								<label
									style={{ display: "flex", gap: 6, alignItems: "center" }}
								>
									<input
										type="radio"
										checked={entryType === "item"}
										onChange={() => setEntryType("item")}
									/>
									Przedmiot
								</label>
							</div>

							<div className={styles.field}>
								<label>Kategoria podpowiedzi</label>
								<select
									className={styles.select}
									value={filterCategory}
									onChange={(e) => setFilterCategory(e.target.value)}
								>
									<option value="all">Wszystkie kategorie</option>
									{Object.keys(CATEGORY_COLORS).map((cat) => (
										<option key={cat} value={cat}>
											{cat}
										</option>
									))}
								</select>
							</div>

							<div className={styles.field} style={{ position: "relative" }}>
								<label>Wybierz członka *</label>
								<input
									className={styles.input}
									value={userSearchInput}
									placeholder="Wpisz imię, nazwisko lub e-mail..."
									onChange={(e) => {
										setUserSearchInput(e.target.value);
										setSelectedUserId("");
										setShowUserSuggestions(true);
									}}
									onFocus={() => setShowUserSuggestions(true)}
								/>
								{showUserSuggestions && userSearchInput.trim() && (
									<div className={styles.dropdownList}>
										{allUsers
											.filter((u) =>
												`${u.first_name} ${u.last_name} ${u.email}`
													.toLowerCase()
													.includes(userSearchInput.toLowerCase()),
											)
											.slice(0, 8)
											.map((u) => (
												<button
													key={u.id}
													type="button"
													className={styles.dropdownItem}
													onMouseDown={(e) => {
														e.preventDefault();
														setSelectedUserId(u.id);
														setUserSearchInput(
															`${u.first_name} ${u.last_name}`,
														);
														setShowUserSuggestions(false);
													}}
												>
													<span>
														{u.first_name} {u.last_name}
													</span>
													<span style={{ color: "var(--text-muted)" }}>
														{u.email}
													</span>
												</button>
											))}
									</div>
								)}
							</div>

							{entryType === "access" ? (
								<div className={styles.field} style={{ position: "relative" }}>
									<label>Nazwy dostępów (oddzielone przecinkiem) *</label>
									<input
										className={styles.input}
										value={newAccessForUser}
										placeholder="np. Instagram, Slack, Figma"
										onChange={(e) => {
											setNewAccessForUser(e.target.value);
											setShowSuggestions(true);
										}}
										onFocus={() => setShowSuggestions(true)}
										onBlur={() =>
											setTimeout(() => setShowSuggestions(false), 180)
										}
									/>
									{showSuggestions && newAccessForUser.trim() && (
										<div className={styles.dropdownList}>
											{getSuggestions(newAccessForUser).map((opt) => (
												<button
													key={opt.label}
													type="button"
													className={styles.dropdownItem}
													onMouseDown={(e) => {
														e.preventDefault();
														const parts = newAccessForUser
															.split(/[,;，、\n]+/)
															.map((s) => s.trim())
															.filter(Boolean);
														parts.pop();
														parts.push(opt.label);
														setNewAccessForUser(parts.join(", "));
														setShowSuggestions(false);
													}}
												>
													<span>{opt.label}</span>
													<span
														className={styles.badge}
														style={{
															background: CATEGORY_COLORS[opt.category],
															color: "#fff",
														}}
													>
														{opt.category}
													</span>
												</button>
											))}
										</div>
									)}
								</div>
							) : (
								<>
									<div className={styles.field}>
										<label>Nazwa przedmiotu *</label>
										<input
											className={styles.input}
											value={itemName}
											onChange={(e) => setItemName(e.target.value)}
										/>
									</div>
									<div className={styles.field}>
										<label>Wartość (PLN)</label>
										<input
											className={styles.input}
											type="number"
											value={itemValue}
											onChange={(e) => setItemValue(e.target.value)}
										/>
									</div>
									<div className={styles.field}>
										<label>Notatki</label>
										<textarea
											className={styles.textarea}
											rows={2}
											value={itemNotes}
											onChange={(e) => setItemNotes(e.target.value)}
										/>
									</div>
								</>
							)}
						</div>
						<div className={styles.modalCard__footer}>
							<button
								type="button"
								className={`${styles.btn} ${styles["btn--secondary"]}`}
								onClick={resetModal}
							>
								Anuluj
							</button>
							<button
								type="button"
								className={`${styles.btn} ${styles["btn--primary"]}`}
								onClick={handleAddToUser}
							>
								<Plus size={15} />
								Zapisz
							</button>
						</div>
					</div>
				</div>
			)}
		</>
	);
}

/* 5. Ranking frekwencji */
function AttendanceRankingSection({
	isOpen,
	onLoaded,
}: {
	isOpen: boolean;
	onLoaded: () => void;
}) {
	const [loading, setLoading] = useState(false);
	const [hasFetched, setHasFetched] = useState(false);
	const [data, setData] = useState<AttendanceRankingData | null>(null);
	const [showAllModal, setShowAllModal] = useState(false);
	const [searchTerm, setSearchTerm] = useState("");

	const fetchRanking = useCallback(async () => {
		try {
			setLoading(true);
			const token = localStorage.getItem("accessToken");
			const res = await fetch("/api/admin/attendance-ranking?limit=200", {
				headers: { Authorization: `Bearer ${token}` },
			});
			if (!res.ok) throw new Error("Błąd pobierania rankingu");
			setData(await res.json());
			setHasFetched(true);
			onLoaded();
		} catch (e) {
			logger.error(e);
			toast.error("Nie udało się pobrać rankingu frekwencji");
		} finally {
			setLoading(false);
		}
	}, [onLoaded]);

	useEffect(() => {
		if (isOpen && !hasFetched && !loading) {
			fetchRanking();
		}
	}, [isOpen, hasFetched, loading, fetchRanking]);

	if (loading && !hasFetched)
		return <SectionLoader text="Ładowanie rankingu frekwencji..." />;
	if (!data) return null;

	const renderRow = (u: AttendanceUser) => (
		<div
			key={u.id}
			style={{
				display: "flex",
				alignItems: "center",
				justifyContent: "space-between",
				gap: 10,
				padding: "10px 12px",
				borderRadius: 8,
				background: "var(--bg-surface)",
				border: "1px solid var(--border-color)",
			}}
		>
			<div style={{ display: "flex", alignItems: "center", gap: 10 }}>
				<div className={styles.avatar}>
					{u.first_name?.[0]}
					{u.last_name?.[0]}
				</div>
				<div>
					<div style={{ fontWeight: 600, fontSize: 13.5 }}>{u.fullName}</div>
					<div style={{ fontSize: 12, color: "var(--text-muted)" }}>
						{u.functional_role} • {u.team}
					</div>
				</div>
			</div>
			<strong
				style={{
					color:
						u.attendance_percentage == null || u.attendance_percentage === 0
							? "#9ca3af"
							: u.attendance_percentage >= 90
								? "#059669"
								: u.attendance_percentage >= 75
									? "#d97706"
									: "#dc2626",
				}}
			>
				{u.attendance_percentage == null || u.attendance_percentage === 0
					? "Brak danych"
					: `${u.attendance_percentage.toFixed(1)}%`}
			</strong>
		</div>
	);

	const filteredAll = (data.allUsers || []).filter((u) =>
		`${u.fullName} ${u.email} ${u.team}`
			.toLowerCase()
			.includes(searchTerm.toLowerCase()),
	);

	return (
		<>
			<div className={styles.accordion__toolbar}>
				<span className={styles.accordion__desc}>
					Wszystkich ocenionych osób: <strong>{data.total}</strong>
				</span>
				<div className={styles.accordion__toolbarRight}>
					<button
						type="button"
						className={styles.iconBtn}
						onClick={fetchRanking}
						disabled={loading}
					>
						<RefreshCw size={15} className={loading ? styles.spinning : ""} />
					</button>
					<button
						type="button"
						className={`${styles.btn} ${styles["btn--secondary"]}`}
						onClick={() => setShowAllModal(true)}
					>
						Pokaż wszystkich ({data.total})
					</button>
				</div>
			</div>

			<div
				style={{
					display: "grid",
					gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
					gap: 16,
				}}
			>
				<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
					<h3 style={{ margin: 0, fontSize: 14 }}>Najwyższa frekwencja</h3>
					{data.topFive.map(renderRow)}
				</div>
				<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
					<h3 style={{ margin: 0, fontSize: 14 }}>Najniższa frekwencja</h3>
					{data.bottomFive.map(renderRow)}
				</div>
			</div>

			{showAllModal && (
				<div
					className={styles.modalBackdrop}
					onClick={() => setShowAllModal(false)}
				>
					<div
						className={styles.modalCard}
						onClick={(e) => e.stopPropagation()}
					>
						<div className={styles.modalCard__header}>
							<h3 className={styles.modalCard__title}>
								Wszyscy członkowie – frekwencja
							</h3>
							<button
								type="button"
								className={styles.iconBtn}
								onClick={() => setShowAllModal(false)}
							>
								<X size={16} />
							</button>
						</div>
						<div className={styles.modalCard__body}>
							<input
								className={styles.input}
								placeholder="Szukaj po osobie lub zespole..."
								value={searchTerm}
								onChange={(e) => setSearchTerm(e.target.value)}
							/>
							<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
								{filteredAll.map(renderRow)}
							</div>
						</div>
					</div>
				</div>
			)}
		</>
	);
}

/* 6. Nieaktywni użytkownicy */
function InactiveUsersSection({
	isOpen,
	onLoaded,
}: {
	isOpen: boolean;
	onLoaded: () => void;
}) {
	const [users, setUsers] = useState<InactiveUser[]>([]);
	const [loading, setLoading] = useState(false);
	const [hasFetched, setHasFetched] = useState(false);
	const [searchTerm, setSearchTerm] = useState("");
	const [showAll, setShowAll] = useState(false);

	const fetchInactive = useCallback(async () => {
		try {
			setLoading(true);
			const res = await fetch("/api/admin/inactive-users");
			if (!res.ok) throw new Error("Błąd pobierania nieaktywnych");
			const data = await res.json();
			setUsers(data.users || []);
			setHasFetched(true);
			onLoaded();
		} catch (e) {
			logger.error(e);
			toast.error("Nie udało się pobrać nieaktywnych użytkowników");
		} finally {
			setLoading(false);
		}
	}, [onLoaded]);

	useEffect(() => {
		if (isOpen && !hasFetched && !loading) {
			fetchInactive();
		}
	}, [isOpen, hasFetched, loading, fetchInactive]);

	if (loading && !hasFetched)
		return <SectionLoader text="Ładowanie nieaktywnych użytkowników..." />;

	const filtered = users
		.filter((u) => !u.hasLogin && !u.hasOnboarding)
		.filter((u) =>
			`${u.first_name || ""} ${u.last_name || ""} ${u.email || ""}`
				.toLowerCase()
				.includes(searchTerm.toLowerCase()),
		);
	const visible = showAll ? filtered : filtered.slice(0, 10);

	return (
		<>
			<div className={styles.accordion__toolbar}>
				<span className={styles.accordion__desc}>
					Nieaktywnych osób: <strong>{filtered.length}</strong>
				</span>
				<button
					type="button"
					className={styles.iconBtn}
					onClick={fetchInactive}
					disabled={loading}
				>
					<RefreshCw size={15} className={loading ? styles.spinning : ""} />
				</button>
			</div>

			<div className={styles.filtersRow}>
				<div className={styles.filtersRow__search}>
					<input
						className={styles.input}
						placeholder="Szukaj po imieniu, nazwisku lub e-mailu..."
						value={searchTerm}
						onChange={(e) => setSearchTerm(e.target.value)}
					/>
					{searchTerm && (
						<button
							type="button"
							className={styles.filtersRow__clear}
							onClick={() => setSearchTerm("")}
						>
							<X size={14} />
						</button>
					)}
				</div>
			</div>

			{visible.length === 0 ? (
				<div className={styles.stateBox}>Brak nieaktywnych użytkowników.</div>
			) : (
				<>
					<div className={styles.cardsGrid}>
						{visible.map((u) => (
							<div key={u.id} className={styles.itemCard}>
								<div className={styles.itemCard__top}>
									<div
										style={{ display: "flex", gap: 10, alignItems: "center" }}
									>
										<div className={styles.avatar}>
											{u.first_name?.[0] || "?"}
											{u.last_name?.[0] || ""}
										</div>
										<div>
											<h3 className={styles.itemCard__title}>
												{u.first_name} {u.last_name}
											</h3>
											<p className={styles.itemCard__sub}>{u.email}</p>
										</div>
									</div>
									<span
										className={`${styles.badge} ${styles["badge--danger"]}`}
									>
										Nieaktywny
									</span>
								</div>
							</div>
						))}
					</div>
					{filtered.length > 10 && (
						<div style={{ marginTop: 12 }}>
							<button
								type="button"
								className={`${styles.btn} ${styles["btn--secondary"]}`}
								onClick={() => setShowAll((s) => !s)}
							>
								{showAll
									? "Pokaż mniej"
									: `Pokaż więcej (${filtered.length - 10})`}
							</button>
						</div>
					)}
				</>
			)}
		</>
	);
}
interface UserTaskStat {
	userId: string | number;
	fullName: string;
	email?: string | null;
	teamName?: string | null;
	total: number;
	completedOnTime: number;
	completedLate?: number;
	overdueOpen?: number;
	inProgressOnTrack?: number;
	onTimeRate: number;
}

interface TeamTaskStat {
	teamName: string;
	total: number;
	completedOnTime: number;
	completedLate: number;
	overdueOpen: number;
	inProgressOnTrack: number;
	onTimeRate?: number;
}

interface TasksStatsResponse {
	year: number;
	month: number;
	summary: Omit<TeamTaskStat, "teamName" | "onTimeRate">;
	teams: TeamTaskStat[];
	users?: UserTaskStat[];
}

function TasksStatsSection({
	isOpen,
	onLoaded,
}: {
	isOpen: boolean;
	onLoaded: () => void;
}) {
	const now = new Date();
	const [selectedMonth, setSelectedMonth] = useState(
		`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`,
	);
	const [selectedTeamFilter, setSelectedTeamFilter] = useState<string>("all");
	const [userSearch, setUserSearch] = useState<string>("");
	const [minTasksFilter, setMinTasksFilter] = useState<number>(1);
	const [data, setData] = useState<TasksStatsResponse | null>(null);
	const [loading, setLoading] = useState(false);
	const [hasFetched, setHasFetched] = useState(false);

	const fetchStats = useCallback(
		async (monthStr: string) => {
			try {
				setLoading(true);
				const [y, m] = monthStr.split("-");
				const res = await api.get("/admin/tasks-stats", {
					params: { year: y, month: m },
				});
				setData(res.data);
				setHasFetched(true);
				onLoaded();
			} catch (e) {
				logger.error("Błąd pobierania statystyk zadań:", e);
				toast.error("Nie udało się pobrać statystyk zadań");
			} finally {
				setLoading(false);
			}
		},
		[onLoaded],
	);

	useEffect(() => {
		if (isOpen) {
			fetchStats(selectedMonth);
		}
	}, [isOpen, selectedMonth, fetchStats]);

	if (loading && !hasFetched)
		return <SectionLoader text="Liczenie statystyk zadań i rankingów..." />;

	const summary = data?.summary || {
		total: 0,
		completedOnTime: 0,
		completedLate: 0,
		overdueOpen: 0,
		inProgressOnTrack: 0,
	};

	const teamsWithRate = (data?.teams || []).map((row) => ({
		...row,
		onTimeRate:
			typeof row.onTimeRate === "number"
				? row.onTimeRate
				: row.total > 0
					? Math.round((row.completedOnTime / row.total) * 100)
					: 0,
	}));

	const teamRanking = [...teamsWithRate].sort((a, b) => {
		if (b.onTimeRate !== a.onTimeRate) return b.onTimeRate - a.onTimeRate;
		if (b.completedOnTime !== a.completedOnTime)
			return b.completedOnTime - a.completedOnTime;
		return b.total - a.total;
	});

	const usersRanking = [...(data?.users || [])]
		.map((u) => ({
			...u,
			onTimeRate:
				typeof u.onTimeRate === "number"
					? u.onTimeRate
					: u.total > 0
						? Math.round((u.completedOnTime / u.total) * 100)
						: 0,
		}))
		.filter((u) => u.total >= minTasksFilter)
		.filter((u) =>
			selectedTeamFilter === "all"
				? true
				: (u.teamName || "Bez zespołu") === selectedTeamFilter,
		)
		.filter((u) =>
			!userSearch.trim()
				? true
				: `${u.fullName} ${u.email || ""} ${u.teamName || ""}`
						.toLowerCase()
						.includes(userSearch.toLowerCase()),
		)
		.sort((a, b) => {
			if (b.onTimeRate !== a.onTimeRate) return b.onTimeRate - a.onTimeRate;
			if (b.completedOnTime !== a.completedOnTime)
				return b.completedOnTime - a.completedOnTime;
			return b.total - a.total;
		});

	const getRateBadgeClass = (rate: number) => {
		if (rate >= 80) return `${styles.badge} ${styles["badge--success"]}`;
		if (rate >= 50) return `${styles.badge} ${styles["badge--warning"]}`;
		return `${styles.badge} ${styles["badge--danger"]}`;
	};

	const getMedal = (index: number) => {
		if (index === 0) return "🥇 1.";
		if (index === 1) return "🥈 2.";
		if (index === 2) return "🥉 3.";
		return `${index + 1}.`;
	};

	return (
		<>
			<div className={styles.accordion__toolbar}>
				<span className={styles.accordion__desc}>
					Zestawienie realizacji zadań oraz ranking terminowości (%) dla
					zespołów i osób
				</span>
				<div className={styles.accordion__toolbarRight}>
					<input
						type="month"
						className={styles.input}
						style={{ width: "auto" }}
						value={selectedMonth}
						onChange={(e) => setSelectedMonth(e.target.value)}
					/>
					<button
						type="button"
						className={styles.iconBtn}
						onClick={() => fetchStats(selectedMonth)}
						disabled={loading}
					>
						<RefreshCw size={15} className={loading ? styles.spinning : ""} />
					</button>
				</div>
			</div>

			<div className={styles.kpiGrid}>
				<div className={styles.kpiCard}>
					<div className={styles.kpiCard__label}>Łącznie w miesiącu</div>
					<div className={styles.kpiCard__value}>{summary.total}</div>
				</div>
				<div className={styles.kpiCard}>
					<div className={styles.kpiCard__label}>Wykonane w terminie</div>
					<div
						className={styles.kpiCard__value}
						style={{ color: "var(--success)" }}
					>
						{summary.completedOnTime}
					</div>
				</div>
				<div className={styles.kpiCard}>
					<div className={styles.kpiCard__label}>Wykonane po terminie</div>
					<div
						className={styles.kpiCard__value}
						style={{ color: "var(--warning)" }}
					>
						{summary.completedLate}
					</div>
				</div>
				<div className={styles.kpiCard}>
					<div className={styles.kpiCard__label}>Po terminie (otwarte)</div>
					<div
						className={styles.kpiCard__value}
						style={{ color: "var(--danger)" }}
					>
						{summary.overdueOpen}
					</div>
				</div>
				<div className={styles.kpiCard}>
					<div className={styles.kpiCard__label}>W toku (w terminie)</div>
					<div
						className={styles.kpiCard__value}
						style={{ color: "var(--info)" }}
					>
						{summary.inProgressOnTrack}
					</div>
				</div>
			</div>

			<div style={{ marginBottom: 22 }}>
				<h3 style={{ margin: "0 0 10px", fontSize: 15 }}>
					Ranking zespołów i filarów (% zadań wykonanych w terminie)
				</h3>
				<div className={styles.tableWrap}>
					<table className={styles.table}>
						<thead>
							<tr>
								<th>Poz.</th>
								<th>Filar / Zespół</th>
								<th>% w terminie</th>
								<th>W terminie / Razem</th>
								<th>Po terminie (zrobione)</th>
								<th>Po terminie (otwarte)</th>
								<th>W toku</th>
							</tr>
						</thead>
						<tbody>
							{teamRanking.length === 0 ? (
								<tr>
									<td colSpan={7} style={{ textAlign: "center", padding: 18 }}>
										Brak danych dla wybranego miesiąca.
									</td>
								</tr>
							) : (
								teamRanking.map((row, idx) => (
									<tr key={row.teamName}>
										<td style={{ fontWeight: 700 }}>{getMedal(idx)}</td>
										<td style={{ fontWeight: 600 }}>{row.teamName}</td>
										<td>
											<span className={getRateBadgeClass(row.onTimeRate)}>
												{row.onTimeRate}%
											</span>
										</td>
										<td>
											<strong>{row.completedOnTime}</strong> / {row.total}
										</td>
										<td style={{ color: "var(--warning)", fontWeight: 600 }}>
											{row.completedLate}
										</td>
										<td style={{ color: "var(--danger)", fontWeight: 600 }}>
											{row.overdueOpen}
										</td>
										<td style={{ color: "var(--info)" }}>
											{row.inProgressOnTrack}
										</td>
									</tr>
								))
							)}
						</tbody>
					</table>
				</div>
			</div>

			<div>
				<h3 style={{ margin: "0 0 10px", fontSize: 15 }}>
					Ranking osób (% zadań wykonanych w terminie)
				</h3>

				<div className={styles.filtersRow}>
					<div className={styles.filtersRow__search}>
						<input
							className={styles.input}
							placeholder="Szukaj osoby po imieniu, nazwisku lub e-mailu..."
							value={userSearch}
							onChange={(e) => setUserSearch(e.target.value)}
						/>
					</div>
					<select
						className={styles.select}
						style={{ width: "auto" }}
						value={selectedTeamFilter}
						onChange={(e) => setSelectedTeamFilter(e.target.value)}
					>
						<option value="all">Wszystkie zespoły i filary</option>
						{teamRanking.map((t) => (
							<option key={t.teamName} value={t.teamName}>
								{t.teamName} ({t.onTimeRate}%)
							</option>
						))}
					</select>
					<select
						className={styles.select}
						style={{ width: "auto" }}
						value={minTasksFilter}
						onChange={(e) => setMinTasksFilter(Number(e.target.value) || 1)}
					>
						<option value={1}>Min. 1 zadanie</option>
						<option value={3}>Min. 3 zadania</option>
						<option value={5}>Min. 5 zadań</option>
					</select>
				</div>

				{usersRanking.length === 0 ? (
					<div className={styles.stateBox}>
						Brak rankingu indywidualnego dla wybranych filtrów (upewnij się, że
						endpoint <code>/api/admin/tasks-stats</code> zwraca tablicę{" "}
						<code>users</code>).
					</div>
				) : (
					<div className={styles.tableWrap}>
						<table className={styles.table}>
							<thead>
								<tr>
									<th>Poz.</th>
									<th>Osoba</th>
									<th>Filar / Zespół</th>
									<th>% w terminie</th>
									<th>W terminie / Razem</th>
								</tr>
							</thead>
							<tbody>
								{usersRanking.map((u, idx) => (
									<tr key={`${u.userId}-${u.teamName || "none"}`}>
										<td style={{ fontWeight: 700 }}>{getMedal(idx)}</td>
										<td style={{ fontWeight: 600 }}>{u.fullName}</td>
										<td>{u.teamName || "Bez zespołu"}</td>
										<td>
											<span className={getRateBadgeClass(u.onTimeRate)}>
												{u.onTimeRate}%
											</span>
										</td>
										<td>
											<strong>{u.completedOnTime}</strong> / {u.total}
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				)}
			</div>
		</>
	);
}

/* 8. Projekty bez zadań i osoby bez filarów */
function UnassignedAndProjectsSection({
	isOpen,
	onLoaded,
}: {
	isOpen: boolean;
	onLoaded: () => void;
}) {
	const [projects, setProjects] = useState<ProjectWithoutTasksItem[]>([]);
	const [members, setMembers] = useState<UnassignedMemberItem[]>([]);
	const [loading, setLoading] = useState(false);
	const [hasFetched, setHasFetched] = useState(false);

	const fetchOverview = useCallback(async () => {
		try {
			setLoading(true);
			const res = await api.get("/admin/unassigned-and-projects-overview");
			setProjects(
				Array.isArray(res.data?.projectsWithoutTasks)
					? res.data.projectsWithoutTasks
					: [],
			);
			setMembers(
				Array.isArray(res.data?.unassignedMembers)
					? res.data.unassignedMembers
					: [],
			);
			setHasFetched(true);
			onLoaded();
		} catch (e) {
			logger.error(e);
			toast.error("Nie udało się pobrać zestawienia projektów i osób");
		} finally {
			setLoading(false);
		}
	}, [onLoaded]);

	useEffect(() => {
		if (isOpen && !hasFetched && !loading) {
			fetchOverview();
		}
	}, [isOpen, hasFetched, loading, fetchOverview]);

	if (loading && !hasFetched)
		return <SectionLoader text="Ładowanie projektów i osób..." />;

	return (
		<>
			<div className={styles.accordion__toolbar}>
				<span className={styles.accordion__desc}>
					Projekty bez zadań: <strong>{projects.length}</strong> • Osoby bez
					filaru: <strong>{members.length}</strong>
				</span>
				<button
					type="button"
					className={styles.iconBtn}
					onClick={fetchOverview}
					disabled={loading}
				>
					<RefreshCw size={15} className={loading ? styles.spinning : ""} />
				</button>
			</div>

			<div
				style={{
					display: "grid",
					gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
					gap: 18,
				}}
			>
				<div>
					<h3 style={{ margin: "0 0 10px", fontSize: 14 }}>
						Projekty bez zadań ({projects.length})
					</h3>
					{projects.length === 0 ? (
						<div className={styles.stateBox}>Każdy projekt ma zadania.</div>
					) : (
						<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
							{projects.map((p) => (
								<div key={p.id} className={styles.itemCard}>
									<div className={styles.itemCard__top}>
										<div>
											<h4 className={styles.itemCard__title}>
												{p.name || `Projekt #${p.id}`}
											</h4>
											<p className={styles.itemCard__sub}>ID: {p.id}</p>
										</div>
										<span
											className={`${styles.badge} ${styles["badge--warning"]}`}
										>
											Brak zadań
										</span>
									</div>
								</div>
							))}
						</div>
					)}
				</div>

				<div>
					<h3 style={{ margin: "0 0 10px", fontSize: 14 }}>
						Osoby bez filaru ({members.length})
					</h3>
					{members.length === 0 ? (
						<div className={styles.stateBox}>
							Wszyscy mają przypisany filar.
						</div>
					) : (
						<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
							{members.map((person) => {
								const fullName =
									`${person.first_name || ""} ${person.last_name || ""}`.trim() ||
									person.email ||
									`Użytkownik #${person.id}`;
								return (
									<div key={person.id} className={styles.itemCard}>
										<div className={styles.itemCard__top}>
											<div
												style={{
													display: "flex",
													gap: 10,
													alignItems: "center",
												}}
											>
												<div className={styles.avatar}>
													{person.first_name?.[0] || "?"}
													{person.last_name?.[0] || ""}
												</div>
												<div>
													<h4 className={styles.itemCard__title}>{fullName}</h4>
													<p className={styles.itemCard__sub}>
														{person.email || ""}
													</p>
												</div>
											</div>
											<span
												className={`${styles.badge} ${styles["badge--danger"]}`}
											>
												Bez filaru
											</span>
										</div>
									</div>
								);
							})}
						</div>
					)}
				</div>
			</div>
		</>
	);
}

/* 9. Historia działań (logi) */
function LogsSection({
	isOpen,
	onLoaded,
}: {
	isOpen: boolean;
	onLoaded: () => void;
}) {
	const [logs, setLogs] = useState<SystemLog[]>([]);
	const [loading, setLoading] = useState(false);
	const [hasFetched, setHasFetched] = useState(false);
	const [page, setPage] = useState(1);
	const [totalPages, setTotalPages] = useState(1);
	const [total, setTotal] = useState(0);
	const [limit] = useState(15);
	const [searchTerm, setSearchTerm] = useState("");
	const [selectedCategory, setSelectedCategory] = useState("all");
	const [selectedAction, setSelectedAction] = useState("all");
	const [selectedStatus, setSelectedStatus] = useState("all");

	const categoryLabels: Record<string, string> = {
		USER: "Użytkownicy",
		TEAM: "Zespoły",
		LEAVE: "Urlopy",
		PROJECT: "Projekty",
		VACANCY: "Rekrutacja",
		TUTORIAL: "Poradniki",
		SOCIAL_MEDIA: "Social Media",
		PERMISSION: "Uprawnienia",
		STRUCTURE: "Struktura",
		NOTIFICATION: "Powiadomienia",
		AUTH: "Logowanie",
	};

	const actionLabels: Record<string, string> = {
		CREATE: "Dodanie",
		UPDATE: "Modyfikacja",
		DELETE: "Usunięcie",
		LOGIN: "Logowanie",
		LOGOUT: "Wylogowanie",
		APPROVE: "Zatwierdzenie",
		REJECT: "Odrzucenie",
	};

	const fetchLogs = useCallback(async () => {
		try {
			setLoading(true);
			const params = new URLSearchParams({
				page: String(page),
				limit: String(limit),
			});
			if (searchTerm) params.set("search", searchTerm);
			if (selectedCategory !== "all") params.set("category", selectedCategory);
			if (selectedAction !== "all") params.set("action", selectedAction);
			if (selectedStatus !== "all") params.set("status", selectedStatus);

			const res = await fetch(`/api/admin/logs?${params.toString()}`);
			if (!res.ok) throw new Error("Błąd pobierania logów");
			const data: LogsResponse = await res.json();
			setLogs(data.logs || []);
			setTotal(data.total || 0);
			setTotalPages(data.totalPages || 1);
			setHasFetched(true);
			onLoaded();
		} catch (e) {
			logger.error(e);
			toast.error("Nie udało się pobrać logów");
		} finally {
			setLoading(false);
		}
	}, [
		page,
		limit,
		searchTerm,
		selectedCategory,
		selectedAction,
		selectedStatus,
		onLoaded,
	]);

	useEffect(() => {
		if (isOpen) {
			fetchLogs();
		}
	}, [isOpen, fetchLogs]);

	if (loading && !hasFetched)
		return <SectionLoader text="Ładowanie logów..." />;

	return (
		<>
			<div className={styles.accordion__toolbar}>
				<span className={styles.accordion__desc}>
					Łącznie wpisów w rejestrze: <strong>{total}</strong>
				</span>
				<button
					type="button"
					className={styles.iconBtn}
					onClick={fetchLogs}
					disabled={loading}
				>
					<RefreshCw size={15} className={loading ? styles.spinning : ""} />
				</button>
			</div>

			<div className={styles.filtersRow}>
				<div className={styles.filtersRow__search}>
					<input
						className={styles.input}
						placeholder="Szukaj po użytkowniku..."
						value={searchTerm}
						onChange={(e) => {
							setSearchTerm(e.target.value);
							setPage(1);
						}}
					/>
				</div>
				<select
					className={styles.select}
					style={{ width: "auto" }}
					value={selectedCategory}
					onChange={(e) => {
						setSelectedCategory(e.target.value);
						setPage(1);
					}}
				>
					<option value="all">Wszystkie obszary</option>
					{Object.entries(categoryLabels).map(([k, v]) => (
						<option key={k} value={k}>
							{v}
						</option>
					))}
				</select>
				<select
					className={styles.select}
					style={{ width: "auto" }}
					value={selectedAction}
					onChange={(e) => {
						setSelectedAction(e.target.value);
						setPage(1);
					}}
				>
					<option value="all">Wszystkie operacje</option>
					{Object.entries(actionLabels).map(([k, v]) => (
						<option key={k} value={k}>
							{v}
						</option>
					))}
				</select>
				<select
					className={styles.select}
					style={{ width: "auto" }}
					value={selectedStatus}
					onChange={(e) => {
						setSelectedStatus(e.target.value);
						setPage(1);
					}}
				>
					<option value="all">Wszystkie statusy</option>
					<option value="success">Powodzenie</option>
					<option value="warning">Ostrzeżenie</option>
					<option value="error">Błąd</option>
				</select>
			</div>

			{logs.length === 0 ? (
				<div className={styles.stateBox}>
					Brak wpisów spełniających kryteria.
				</div>
			) : (
				<>
					<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
						{logs.map((log) => (
							<div key={log.id} className={styles.itemCard}>
								<div className={styles.itemCard__top}>
									<div
										style={{
											display: "flex",
											gap: 8,
											alignItems: "center",
											flexWrap: "wrap",
										}}
									>
										<span
											className={`${styles.badge} ${
												log.status === "error"
													? styles["badge--danger"]
													: log.status === "warning"
														? styles["badge--warning"]
														: styles["badge--success"]
											}`}
										>
											{log.status}
										</span>
										<strong>{log.user_name}</strong>
										<span className={styles.tag}>
											{actionLabels[log.action_type] || log.action_type}
										</span>
										<span className={styles.tag}>
											{categoryLabels[log.category] || log.category}
										</span>
									</div>
									<span className={styles.itemCard__sub}>
										{new Date(log.created_at).toLocaleString("pl-PL")}
									</span>
								</div>
								{log.error_message && (
									<div style={{ color: "var(--danger)", fontSize: 12.5 }}>
										{log.error_message}
									</div>
								)}
							</div>
						))}
					</div>

					<div className={styles.pagination}>
						<span>
							Strona {page} z {totalPages} ({total} wpisów)
						</span>
						<div className={styles.pagination__actions}>
							<button
								type="button"
								className={`${styles.btn} ${styles["btn--secondary"]}`}
								disabled={page <= 1}
								onClick={() => setPage((p) => p - 1)}
							>
								Poprzednia
							</button>
							<button
								type="button"
								className={`${styles.btn} ${styles["btn--secondary"]}`}
								disabled={page >= totalPages}
								onClick={() => setPage((p) => p + 1)}
							>
								Następna
							</button>
						</div>
					</div>
				</>
			)}
		</>
	);
}

/* Główny komponent Admin */
export default function Admin({ title }: { title?: string }) {
	const navigate = useNavigate();
	const [authChecking, setAuthChecking] = useState(true);
	const [currentUser, setCurrentUser] = useState<any>(null);
	const [activeTab, setActiveTab] = useState<string>("followup");

	const [showScrollTop, setShowScrollTop] = useState(false);

	const [maintenance, setMaintenance] = useState(false);
	const [maintenanceLoading, setMaintenanceLoading] = useState(false);

	// Rozwinięcie sekcji (domyślnie zamknięte = szybkie ładowanie strony)
	const [openSections, setOpenSections] = useState<Record<string, boolean>>({});
	const [loadedSections, setLoadedSections] = useState<Record<string, boolean>>(
		{},
	);

	const containerRef = useRef<HTMLDivElement>(null);

	const markLoaded = useCallback((key: string) => {
		setLoadedSections((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
	}, []);

	const toggleSection = (key: string) => {
		setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
		setActiveTab(key);
	};

	const openAndScrollTo = (key: string) => {
		setActiveTab(key);
		setOpenSections((prev) => ({ ...prev, [key]: true }));
		setTimeout(() => {
			const el = document.getElementById(`section-${key}`);
			if (el) {
				el.scrollIntoView({ behavior: "smooth", block: "start" });
			}
		}, 60);
	};

	const fetchMaintenance = async () => {
		try {
			const { data } = await api.get("/status/maintenance");
			setMaintenance(data.enabled === true);
		} catch {}
	};

	const toggleMaintenance = async () => {
		const next = !maintenance;
		if (
			!confirm(
				next
					? "Włączyć tryb serwisowy? Wszyscy nie-admini zobaczą stronę przerwy technicznej."
					: "Wyłączyć tryb serwisowy?",
			)
		) {
			return;
		}
		try {
			setMaintenanceLoading(true);
			await api.put("/admin/maintenance", { enabled: next });
			setMaintenance(next);
			window.dispatchEvent(new Event("maintenance-change"));
			toast.success(
				next ? "Tryb serwisowy włączony" : "Tryb serwisowy wyłączony",
			);
		} catch (e: any) {
			toast.error(
				e?.response?.data?.error || "Nie udało się zmienić trybu serwisowego",
			);
		} finally {
			setMaintenanceLoading(false);
		}
	};

	// Tylko lekka weryfikacja uprawnień przy wejściu — reszta ładuje się na żądanie po otwarciu sekcji
	useEffect(() => {
		let active = true;
		(async () => {
			try {
				const token = localStorage.getItem("accessToken");
				const res = await fetch("/api/profile", {
					headers: { Authorization: `Bearer ${token}` },
				});
				if (!res.ok) throw new Error("Brak dostępu do profilu");
				const profile = await res.json();
				if (!active) return;

				if (
					profile.role !== "admin" &&
					profile.role !== "board" &&
					profile.role !== "zarząd"
				) {
					safeNavigate("/dashboard", navigate);
					return;
				}
				setCurrentUser(profile);
				await fetchMaintenance();
			} catch (e) {
				logger.error(e);
				toast.error("Nie udało się zweryfikować uprawnień");
			} finally {
				if (active) setAuthChecking(false);
			}
		})();

		return () => {
			active = false;
		};
	}, [navigate]);

	useEffect(() => {
		const onScroll = () => {
			const mainEl = document.querySelector("main") as HTMLElement | null;
			const top = mainEl ? mainEl.scrollTop : window.scrollY;
			setShowScrollTop(top > 120);
		};
		const mainEl = document.querySelector("main") as HTMLElement | null;
		const target: EventTarget = mainEl || window;
		target.addEventListener("scroll", onScroll, { passive: true });
		return () => target.removeEventListener("scroll", onScroll);
	}, []);

	const scrollToTop = () => {
		const mainEl = document.querySelector("main") as HTMLElement | null;
		if (mainEl) {
			mainEl.scrollTo({ top: 0, behavior: "smooth" });
		} else {
			window.scrollTo({ top: 0, behavior: "smooth" });
		}
	};

	if (authChecking) {
		return (
			<div className={styles.page}>
				<div className={styles.container}>
					<SectionLoader text="Sprawdzanie uprawnień administratora..." />
				</div>
			</div>
		);
	}

	if (
		!currentUser ||
		(currentUser.role !== "admin" &&
			currentUser.role !== "board" &&
			currentUser.role !== "zarząd")
	) {
		return null;
	}

	const canManage =
		currentUser?.role === "admin" ||
		currentUser?.role === "board" ||
		currentUser?.role === "zarząd";

	const navItems = [
		{
			id: "followup",
			label: "Pytania uzupełniające",
			icon: <MessageSquareQuote size={15} />,
		},
		{
			id: "onboarding",

			label: "Onboarding",
			icon: <ClipboardList size={15} />,
		},
		{ id: "revenue", label: "Przychody", icon: <TrendingUp size={15} /> },
		{ id: "meetings", label: "Spotkania", icon: <Calendar size={15} /> },
		{ id: "board", label: "Zarząd", icon: <Crown size={15} /> },
		{ id: "roles", label: "Role", icon: <Shield size={15} /> },
		{ id: "teams", label: "Zespoły", icon: <Users size={15} /> },
		{ id: "access", label: "Dostępy", icon: <UserCog size={15} /> },
		{
			id: "tasks-stats",
			label: "Statystyki zadań",
			icon: <CheckSquare size={15} />,
		},
		{ id: "attendance", label: "Ranking", icon: <TrendingUp size={15} /> },
		{
			id: "team-attendance",
			label: "Filar frekwencja",
			icon: <TrendingUp size={15} />,
		},
		{ id: "stable-members", label: "Stali", icon: <IdCard size={15} /> },
		{ id: "inactive", label: "Nieaktywni", icon: <UserX size={15} /> },
		{
			id: "overview",
			label: "Projekty / Osoby",
			icon: <FolderKanban size={15} />,
		},
		{ id: "logs", label: "Historia", icon: <History size={15} /> },
	];

	return (
		<div className={styles.page} ref={containerRef}>
			<nav className={styles.topNav}>
				<div className={styles.topNav__list}>
					{navItems.map((item) => (
						<button
							key={item.id}
							type="button"
							className={`${styles.topNav__btn} ${
								activeTab === item.id ? styles["topNav__btn--active"] : ""
							}`}
							onClick={() => openAndScrollTo(item.id)}
						>
							{item.icon}
							<span>{item.label}</span>
						</button>
					))}
				</div>
			</nav>

			<div className={styles.container}>
				<header className={styles.hero}>
					<div>
						<h1 className={styles.hero__title}>
							{title ?? "Administracja systemu"}
						</h1>
						<p className={styles.hero__subtitle}>
							Sekcje ładują się dopiero po rozwinięciu — szybki start bez
							kolejki zapytań.
						</p>
					</div>

					{canManage && (
						<div className={styles.hero__actions}>
							<button
								type="button"
								className={`${styles.maintenanceBtn} ${
									maintenance ? styles["maintenanceBtn--active"] : ""
								}`}
								onClick={toggleMaintenance}
								disabled={maintenanceLoading}
							>
								{maintenance ? (
									<>
										<Power size={16} />
										<span>Wyłącz tryb serwisowy</span>
									</>
								) : (
									<>
										<Wrench size={16} />
										<span>Włącz tryb utrzymania</span>
									</>
								)}
							</button>
						</div>
					)}
				</header>

				<div className={styles.sectionsStack}>
					<CollapsibleSection
						id="section-followup"
						title="Pytania uzupełniające (na ekranie głównym)"
						subtitle="Tworzenie pytań i serii oraz podgląd odpowiedzi w modalach z filtrowaniem"
						icon={<MessageSquareQuote size={19} />}
						isOpen={!!openSections.followup}
						hasLoaded={!!loadedSections.followup}
						onToggle={() => toggleSection("followup")}
					>
						<FollowupQuestionsSection
							isOpen={!!openSections.followup}
							onLoaded={() => markLoaded("followup")}
							canManage={canManage}
						/>
					</CollapsibleSection>

					<CollapsibleSection
						id="section-onboarding"
						title="Onboarding – sekcje i pytania"
						subtitle="Zarządzanie sekcjami, pytaniami, opcjami i wymagalnością pól"
						icon={<ClipboardList size={19} />}
						isOpen={!!openSections.onboarding}
						hasLoaded={!!loadedSections.onboarding}
						onToggle={() => toggleSection("onboarding")}
					>
						<OnboardingSection
							isOpen={!!openSections.onboarding}
							onLoaded={() => markLoaded("onboarding")}
							canManage={canManage}
						/>
					</CollapsibleSection>

					<CollapsibleSection
						id="section-revenue"
						title="Przychody i wydatki"
						subtitle="Zestawienie finansowe organizacji"
						icon={<TrendingUp size={19} />}
						isOpen={!!openSections.revenue}
						hasLoaded={!!openSections.revenue}
						onToggle={() => toggleSection("revenue")}
					>
						{openSections.revenue && (
							<div style={{ paddingTop: 16 }}>
								<RevenueChart year={2026} title="Przychody i wydatki" />
							</div>
						)}
					</CollapsibleSection>

					<CollapsibleSection
						id="section-meetings"
						title="Spotkania w SM"
						subtitle="Statystyki spotkań i aktywności"
						icon={<Calendar size={19} />}
						isOpen={!!openSections.meetings}
						hasLoaded={!!openSections.meetings}
						onToggle={() => toggleSection("meetings")}
					>
						{openSections.meetings && (
							<div style={{ paddingTop: 16 }}>
								<MeetingsChart year={2026} title="Spotkania w SM" />
							</div>
						)}
					</CollapsibleSection>

					<CollapsibleSection
						id="section-board"
						title="Zarząd – zakresy obowiązków"
						subtitle="Osoby w zarządzie i ich odpowiedzialności"
						icon={<Crown size={19} />}
						isOpen={!!openSections.board}
						hasLoaded={!!loadedSections.board}
						onToggle={() => toggleSection("board")}
					>
						<BoardSection
							isOpen={!!openSections.board}
							onLoaded={() => markLoaded("board")}
							canManage={canManage}
						/>
					</CollapsibleSection>

					<CollapsibleSection
						id="section-roles"
						title="Role i uprawnienia"
						subtitle="Zarządzanie rolami oraz dostępami w systemie"
						icon={<Shield size={19} />}
						isOpen={!!openSections.roles}
						hasLoaded={!!loadedSections.roles}
						onToggle={() => toggleSection("roles")}
					>
						<RolesSection
							isOpen={!!openSections.roles}
							onLoaded={() => markLoaded("roles")}
							canManage={canManage}
						/>
					</CollapsibleSection>

					<CollapsibleSection
						id="section-teams"
						title="Zespoły i członkowie"
						subtitle="Struktura filarów, zespołów oraz przypisania członków"
						icon={<Users size={19} />}
						isOpen={!!openSections.teams}
						hasLoaded={!!loadedSections.teams}
						onToggle={() => toggleSection("teams")}
					>
						<TeamsSection
							isOpen={!!openSections.teams}
							onLoaded={() => markLoaded("teams")}
							canManage={canManage}
						/>
					</CollapsibleSection>

					<CollapsibleSection
						id="section-access"
						title="Dostępy i zasoby SM"
						subtitle="Konta social media, narzędzia oraz sprzęt przypisany członkom"
						icon={<UserCog size={19} />}
						isOpen={!!openSections.access}
						hasLoaded={!!loadedSections.access}
						onToggle={() => toggleSection("access")}
					>
						<AccessSection
							isOpen={!!openSections.access}
							onLoaded={() => markLoaded("access")}
						/>
					</CollapsibleSection>

					<CollapsibleSection
						id="section-tasks-stats"
						title="Statystyki zadań (filary i zespoły)"
						subtitle="Terminowość, zaległości i zadania w toku w wybranym miesiącu"
						icon={<CheckSquare size={19} />}
						isOpen={!!openSections["tasks-stats"]}
						hasLoaded={!!loadedSections["tasks-stats"]}
						onToggle={() => toggleSection("tasks-stats")}
					>
						<TasksStatsSection
							isOpen={!!openSections["tasks-stats"]}
							onLoaded={() => markLoaded("tasks-stats")}
						/>
					</CollapsibleSection>

					<CollapsibleSection
						id="section-attendance"
						title="Ranking frekwencji"
						subtitle="Najwyższa i najniższa frekwencja członków"
						icon={<TrendingUp size={19} />}
						isOpen={!!openSections.attendance}
						hasLoaded={!!loadedSections.attendance}
						onToggle={() => toggleSection("attendance")}
					>
						<AttendanceRankingSection
							isOpen={!!openSections.attendance}
							onLoaded={() => markLoaded("attendance")}
						/>
					</CollapsibleSection>

					<CollapsibleSection
						id="section-team-attendance"
						title="Frekwencja filarów"
						subtitle="Porównanie frekwencji między filarami"
						icon={<TrendingUp size={19} />}
						isOpen={!!openSections["team-attendance"]}
						hasLoaded={!!openSections["team-attendance"]}
						onToggle={() => toggleSection("team-attendance")}
					>
						{openSections["team-attendance"] && (
							<div style={{ paddingTop: 16 }}>
								<TeamAttendanceSection />
							</div>
						)}
					</CollapsibleSection>

					<CollapsibleSection
						id="section-stable-members"
						title="Stali członkowie"
						subtitle="Zestawienie stałych członków organizacji"
						icon={<IdCard size={19} />}
						isOpen={!!openSections["stable-members"]}
						hasLoaded={!!openSections["stable-members"]}
						onToggle={() => toggleSection("stable-members")}
					>
						{openSections["stable-members"] && (
							<div style={{ paddingTop: 16 }}>
								<StableMembersSection />
							</div>
						)}
					</CollapsibleSection>

					<CollapsibleSection
						id="section-inactive"
						title="Użytkownicy nieaktywni"
						subtitle="Osoby bez logowania i bez onboardingu"
						icon={<UserX size={19} />}
						isOpen={!!openSections.inactive}
						hasLoaded={!!loadedSections.inactive}
						onToggle={() => toggleSection("inactive")}
					>
						<InactiveUsersSection
							isOpen={!!openSections.inactive}
							onLoaded={() => markLoaded("inactive")}
						/>
					</CollapsibleSection>

					<CollapsibleSection
						id="section-overview"
						title="Projekty bez zadań i osoby bez filarów"
						subtitle="Szybki przegląd projektów wymagających zadań oraz osób bez przypisanego filaru"
						icon={<FolderKanban size={19} />}
						isOpen={!!openSections.overview}
						hasLoaded={!!loadedSections.overview}
						onToggle={() => toggleSection("overview")}
					>
						<UnassignedAndProjectsSection
							isOpen={!!openSections.overview}
							onLoaded={() => markLoaded("overview")}
						/>
					</CollapsibleSection>

					<CollapsibleSection
						id="section-logs"
						title="Historia działań"
						subtitle="Dziennik zdarzeń i operacji wykonanych w systemie"
						icon={<History size={19} />}
						isOpen={!!openSections.logs}
						hasLoaded={!!loadedSections.logs}
						onToggle={() => toggleSection("logs")}
					>
						<LogsSection
							isOpen={!!openSections.logs}
							onLoaded={() => markLoaded("logs")}
						/>
					</CollapsibleSection>
				</div>
			</div>

			<button
				type="button"
				className={`${styles.scrollTopBtn} ${
					showScrollTop ? styles["scrollTopBtn--visible"] : ""
				}`}
				onClick={scrollToTop}
				aria-label="Powrót na górę"
			>
				<ChevronUp size={22} />
			</button>
		</div>
	);
}
