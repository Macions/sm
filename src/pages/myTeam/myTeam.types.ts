export interface Coordinator {
	id: number;
	first_name: string;
	last_name: string;
	email: string;
}

export interface MemberTasksStats {
	total: number;
	completed: number;
	in_progress: number;
	todo: number;
	completion_rate: number;
	average_rating: number | null;
	average_difficulty: number | null;
	total_rated: number;
}

export const HIDDEN_TEAMS = [
	"Siła Młodych",
	"Zarząd",
	"Dyrekcja",
	"Organy kontrolne",
	"Komisja Rewizyjna",
	"Sąd Koleżeński",
	"Filary organizacji",
	"Inne projekty (pozafilarowe)",
	"Pełnomocnicy",
].map((name) => name.toLowerCase().trim());

export const LOW_ATTENDANCE_THRESHOLD = 35;

export interface Member {
	id: number;
	first_name: string;
	last_name: string;
	email: string;
	functional_role?: string | null;
	role_in_team?: string | null;
	is_leader: boolean;
	tasks: MemberTasksStats;
}

export interface Project {
	id: number;
	name: string;
	pillar?: string | null;
	status?: string | null;
	tasks_count: number;
	completed_tasks: number;
}

export interface TeamStats {
	members_count: number;
	projects_count: number;
	tasks_total: number;
	tasks_completed: number;
	average_rating: number | null;
	average_difficulty: number | null;
	total_rated: number;
}

export interface TeamOption {
	id: number;
	name: string;
}

export interface MyTeamResponse {
	team: TeamOption | null;
	isCoordinator: boolean;
	isBoard: boolean;
	isAdmin: boolean;
	availableTeams: TeamOption[];
	coordinators: Coordinator[];
	members: Member[];
	projects: Project[];
	team_stats: TeamStats;
}

export interface MemberTask {
	id: number;
	title: string;
	description?: string | null;
	status?: string | null;
	project_name?: string | null;
	pillar?: string | null;
	priority: string;
	difficulty: number | null;
	rating: number | null;
	rating_comment?: string | null;
	created_at?: string | null;
	started_at?: string | null;
	due_date?: string | null;
	completed_at?: string | null;
	days_to_complete?: number | null;
	rated_by_name?: string | null;
}

export interface MemberTasksResponse {
	tasks: MemberTask[];
	stats: {
		total: number;
		completed: number;
		average_rating: number | null;
		average_difficulty: number | null;
	};
}

export interface MemberLeave {
	id: string;
	type: string;
	startDate: string;
	endDate: string;
	reason: string;
	reasonVisibility: string;
	status: string;
	isActive: boolean;
	approvedBy: string | null;
	createdAt: string;
}

export interface MemberLeavesResponse {
	active: MemberLeave[];
	history: MemberLeave[];
	total: number;
}

export interface TeamLeave {
	id: string;
	userId: string;
	userName: string;
	type: string;
	startDate: string;
	endDate: string;
	reason: string;
	reasonVisibility: string;
	isActive: boolean;
	isUpcoming: boolean;
}

export interface TeamLeavesResponse {
	active: TeamLeave[];
	upcoming: TeamLeave[];
	total: number;
}

export interface MemberAttendance {
	total_meetings: number;
	present_count: number;
	absent_count: number;
	excused_count: number;
	attendance_percentage: number;
	reminders_count?: number;
	last_reminded_at?: string | null;
}

export interface MemberWithAttendance {
	id: number;
	first_name: string;
	last_name: string;
	email: string;
	phone: string | null;
	province: string | null;
	functional_role: string | null;
	status: string | null;
	role_in_team: string | null;
	is_leader: boolean;
	attendance: MemberAttendance | null;
}

export interface AttendanceResponse {
	team: TeamOption | null;
	members: MemberWithAttendance[];
	has_attendance: boolean;
}

export interface RemindAttendanceResponse {
	ok?: boolean;
	updated?: Array<{
		userId: number;
		reminders_count: number;
		last_reminded_at: string | null;
	}>;
}

export type FollowupAnswerType =
	| "TEXT"
	| "NUMBER"
	| "SINGLE_CHOICE"
	| "MULTI_CHOICE";
export type FollowupAudienceType = "ALL" | "USER" | "TEAM";

export interface FollowupQuestionStats {
	answeredCount: number;
	snoozedCount: number;
	pendingCount?: number;
	audienceTotal: number;
}

export interface FollowupQuestionItem {
	id: number;
	team_id?: number | null;
	title: string;
	body: string;
	answer_type: FollowupAnswerType;
	options?: string[] | null;
	audience_type: FollowupAudienceType;
	audience_value?: string | null;
	batch_key?: string | null;
	batch_order?: number | null;
	is_required: boolean;
	is_active: boolean;
	snooze_minutes?: number | null;
	expires_at?: string | null;
	stats?: FollowupQuestionStats | null;
}

export interface FollowupResponseItem {
	id: number;
	userId: number;
	fullName: string;
	email: string;
	status: "ANSWERED" | "SNOOZED" | "PENDING";
	skipCount: number;
	answerText?: string | null;
}

export interface FollowupResponsesPayload {
	summary: {
		audienceTotal: number;
		answeredCount: number;
		snoozedCount: number;
		pendingCount: number;
	};
	items: FollowupResponseItem[];
	page: number;
	totalPages: number;
	total: number;
}

export interface FollowupFormState {
	title: string;
	body: string;
	answer_type: FollowupAnswerType;
	optionsText: string;
	audience_type: "ALL" | "USER";
	audience_value: string;
	batch_key: string;
	batch_order: number;
	is_required: boolean;
	is_active: boolean;
	snooze_minutes: number;
	expires_at: string;
}

export type SectionTab =
	| "overview"
	| "members"
	| "projects"
	| "attendance"
	| "followups";

export const SECTION_TAB_META: Array<{ id: SectionTab; label: string }> = [
	{ id: "overview", label: "Przegląd" },
	{ id: "members", label: "Członkowie" },
	{ id: "projects", label: "Projekty" },
	{ id: "attendance", label: "Frekwencja" },
	{ id: "followups", label: "Pytania dodatkowe" },
];

export const API_BASE = "/api";

export const PRIORITY_LABEL: Record<string, string> = {
	low: "Niski",
	medium: "Średni",
	high: "Wysoki",
	urgent: "Pilny",
};

export function getErrorMessage(err: unknown, fallback: string): string {
	return err instanceof Error && err.message ? err.message : fallback;
}

export function getToken(): string | null {
	return (
		localStorage.getItem("token") ||
		localStorage.getItem("authToken") ||
		localStorage.getItem("accessToken") ||
		sessionStorage.getItem("token")
	);
}

export async function apiFetch<T>(url: string, signal?: AbortSignal): Promise<T> {
	const token = getToken();
	const res = await fetch(url, {
		signal,
		headers: {
			"Content-Type": "application/json",
			...(token ? { Authorization: `Bearer ${token}` } : {}),
		},
		credentials: "include",
	});
	if (!res.ok) {
		const text = await res.text().catch(() => "");
		throw new Error(`HTTP ${res.status} ${res.statusText} - ${text}`);
	}
	return (await res.json()) as T;
}

export async function apiRequest<T>(
	url: string,
	method: "POST" | "PATCH" | "DELETE",
	body?: unknown,
): Promise<T> {
	const token = getToken();
	const res = await fetch(url, {
		method,
		headers: {
			"Content-Type": "application/json",
			...(token ? { Authorization: `Bearer ${token}` } : {}),
		},
		credentials: "include",
		...(body !== undefined ? { body: JSON.stringify(body) } : {}),
	});
	if (!res.ok) {
		const data = (await res.json().catch(() => null)) as {
			error?: string;
			message?: string;
		} | null;
		throw new Error(data?.error || data?.message || `HTTP ${res.status} ${res.statusText}`);
	}
	return (await res.json().catch(() => ({}))) as T;
}

export function apiPost<T>(url: string, body: unknown): Promise<T> {
	return apiRequest<T>(url, "POST", body);
}

export function initials(first?: string, last?: string): string {
	return `${(first || "").trim().charAt(0)}${(last || "").trim().charAt(0)}`.toUpperCase() || "?";
}

export function fullName(p?: { first_name?: string; last_name?: string } | null): string {
	if (!p) return "-";
	return `${p.first_name || ""} ${p.last_name || ""}`.trim() || "-";
}

export function fmtNumber(v: number | null | undefined, digits = 1): string {
	if (v === null || v === undefined || Number.isNaN(v)) return "-";
	return v.toFixed(digits);
}

export function fmtLeaveType(type: string): string {
	const map: Record<string, string> = {
		vacation: "Urlop wypoczynkowy",
		sick: "Zwolnienie lekarskie",
		personal: "Urlop osobisty",
		other: "Inny",
	};
	return map[type] || type;
}

export function fmtLeaveStatus(status: string): string {
	const map: Record<string, string> = {
		approved: "Zatwierdzony",
		pending: "Oczekujący",
		rejected: "Odrzucony",
		cancelled: "Anulowany",
	};
	return map[status] || status;
}

export function fmtProjectStatus(status: string): string {
	const map: Record<string, string> = {
		planning: "Planowany",
		in_progress: "W trakcie",
		completed: "Ukończony",
		done: "Ukończony",
		on_hold: "Wstrzymany",
		cancelled: "Anulowany",
		archived: "Zarchiwizowany",
	};
	return map[status] || status;
}

export function fmtTaskStatus(status?: string | null): string {
	if (!status) return "Wykonane";
	const map: Record<string, string> = {
		done: "Wykonane",
		completed: "Wykonane",
		in_progress: "W trakcie",
		review: "Do weryfikacji",
		todo: "Do zrobienia",
	};
	return map[status] || status;
}

export function fmtDate(v?: string | null): string {
	if (!v) return "-";
	const d = new Date(v);
	if (Number.isNaN(d.getTime())) return "-";
	return d.toLocaleDateString("pl-PL", {
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	});
}

export function fmtTaskPeriod(task: MemberTask): string {
	const startRaw = task.started_at || task.created_at;
	const startLabel = startRaw ? fmtDate(startRaw) : "brak startu";
	const endLabel = task.completed_at
		? `zakończono ${fmtDate(task.completed_at)}`
		: task.due_date
			? `termin ${fmtDate(task.due_date)}`
			: "brak końca";
	return `${startLabel} - ${endLabel}`;
}

export function isLowAttendance(member: MemberWithAttendance): boolean {
	return Boolean(
		member.attendance &&
			member.attendance.total_meetings > 0 &&
			member.attendance.attendance_percentage < LOW_ATTENDANCE_THRESHOLD,
	);
}