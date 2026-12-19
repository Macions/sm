import React, {
	useEffect,
	useState,
	useCallback,
	useMemo,
	useRef,
} from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { useAuth } from "@/hooks/useAuth";
import styles from "./MyTeam.module.css";
import {
	Star,
	X,
	Copy,
	Check,
	Search,
	RefreshCw,
	Mail,
	Users,
	FolderKanban,
	CalendarCheck,
	Sparkles,
	ChevronDown,
	ChevronRight,
	Layers,
	AlertTriangle,
	BellRing,
} from "lucide-react";

interface Coordinator {
	id: number;
	first_name: string;
	last_name: string;
	email: string;
}

interface MemberTasksStats {
	total: number;
	completed: number;
	in_progress: number;
	todo: number;
	completion_rate: number;
	average_rating: number | null;
	average_difficulty: number | null;
	total_rated: number;
}

const HIDDEN_TEAMS = [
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

const LOW_ATTENDANCE_THRESHOLD = 35;

interface Member {
	id: number;
	first_name: string;
	last_name: string;
	email: string;
	functional_role?: string | null;
	role_in_team?: string | null;
	is_leader: boolean;
	tasks: MemberTasksStats;
}

interface Project {
	id: number;
	name: string;
	pillar?: string | null;
	status?: string | null;
	tasks_count: number;
	completed_tasks: number;
}

interface TeamStats {
	members_count: number;
	projects_count: number;
	tasks_total: number;
	tasks_completed: number;
	average_rating: number | null;
	average_difficulty: number | null;
	total_rated: number;
}

interface TeamOption {
	id: number;
	name: string;
}

interface MyTeamResponse {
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

interface MemberTask {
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

interface MemberTasksResponse {
	tasks: MemberTask[];
	stats: {
		total: number;
		completed: number;
		average_rating: number | null;
		average_difficulty: number | null;
	};
}

interface MemberLeave {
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

interface MemberLeavesResponse {
	active: MemberLeave[];
	history: MemberLeave[];
	total: number;
}

interface TeamLeave {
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

interface TeamLeavesResponse {
	active: TeamLeave[];
	upcoming: TeamLeave[];
	total: number;
}

interface MemberAttendance {
	total_meetings: number;
	present_count: number;
	absent_count: number;
	excused_count: number;
	attendance_percentage: number;
	reminders_count?: number;
	last_reminded_at?: string | null;
}

interface MemberWithAttendance {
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

interface AttendanceResponse {
	team: TeamOption | null;
	members: MemberWithAttendance[];
	has_attendance: boolean;
}

interface RemindAttendanceResponse {
	ok?: boolean;
	updated?: Array<{
		userId: number;
		reminders_count: number;
		last_reminded_at: string | null;
	}>;
}

type SectionTab = "overview" | "members" | "projects" | "attendance";

const SECTION_TABS: Array<{
	id: SectionTab;
	label: string;
	icon: React.ReactNode;
}> = [
	{ id: "overview", label: "Przegląd", icon: <Sparkles size={15} /> },
	{ id: "members", label: "Członkowie", icon: <Users size={15} /> },
	{ id: "projects", label: "Projekty", icon: <FolderKanban size={15} /> },
	{ id: "attendance", label: "Frekwencja", icon: <CalendarCheck size={15} /> },
];

const API_BASE = "/api";

const PRIORITY_LABEL: Record<string, string> = {
	low: "Niski",
	medium: "Średni",
	high: "Wysoki",
	urgent: "Pilny",
};

function getToken(): string | null {
	return (
		localStorage.getItem("token") ||
		localStorage.getItem("authToken") ||
		localStorage.getItem("accessToken") ||
		sessionStorage.getItem("token")
	);
}

async function apiFetch<T>(url: string): Promise<T> {
	const token = getToken();
	const res = await fetch(url, {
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

async function apiPost<T>(url: string, body: unknown): Promise<T> {
	const token = getToken();
	const res = await fetch(url, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			...(token ? { Authorization: `Bearer ${token}` } : {}),
		},
		credentials: "include",
		body: JSON.stringify(body),
	});
	if (!res.ok) {
		const text = await res.text().catch(() => "");
		throw new Error(`HTTP ${res.status} ${res.statusText} - ${text}`);
	}
	return (await res.json()) as T;
}

function initials(first?: string, last?: string): string {
	return (
		`${(first || "").trim().charAt(0)}${(last || "").trim().charAt(0)}`.toUpperCase() ||
		"?"
	);
}

function fullName(
	p?: { first_name?: string; last_name?: string } | null,
): string {
	if (!p) return "-";
	return `${p.first_name || ""} ${p.last_name || ""}`.trim() || "-";
}

function fmtNumber(v: number | null | undefined, digits = 1): string {
	if (v === null || v === undefined || Number.isNaN(v)) return "-";
	return v.toFixed(digits);
}

function fmtLeaveType(type: string): string {
	const map: Record<string, string> = {
		vacation: "Urlop wypoczynkowy",
		sick: "Zwolnienie lekarskie",
		personal: "Urlop osobisty",
		other: "Inny",
	};
	return map[type] || type;
}

function fmtLeaveStatus(status: string): string {
	const map: Record<string, string> = {
		approved: "Zatwierdzony",
		pending: "Oczekujący",
		rejected: "Odrzucony",
		cancelled: "Anulowany",
	};
	return map[status] || status;
}

function fmtProjectStatus(status: string): string {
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

function fmtTaskStatus(status?: string | null): string {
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

function fmtDate(v?: string | null): string {
	if (!v) return "-";
	const d = new Date(v);
	if (Number.isNaN(d.getTime())) return "-";
	return d.toLocaleDateString("pl-PL", {
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	});
}

function fmtTaskPeriod(task: MemberTask): string {
	const startRaw = task.started_at || task.created_at;
	const startLabel = startRaw ? fmtDate(startRaw) : "brak startu";
	const endLabel = task.completed_at
		? `zakończono ${fmtDate(task.completed_at)}`
		: task.due_date
			? `termin ${fmtDate(task.due_date)}`
			: "brak końca";
	return `${startLabel} - ${endLabel}`;
}

function pctColor(pct: number): string {
	if (pct >= 80) return "#15803d";
	if (pct >= 50) return "#a16207";
	return "#b91c1c";
}

function isLowAttendance(member: MemberWithAttendance): boolean {
	return Boolean(
		member.attendance &&
		member.attendance.total_meetings > 0 &&
		member.attendance.attendance_percentage < LOW_ATTENDANCE_THRESHOLD,
	);
}

function StatCard({
	label,
	value,
	sub,
}: {
	label: string;
	value: string;
	sub?: string;
}) {
	return (
		<div className={styles.statCard}>
			<span className={styles.statLabel}>{label}</span>
			<strong className={styles.statValue}>{value}</strong>
			{sub && <span className={styles.statSub}>{sub}</span>}
		</div>
	);
}

export default function MyTeam() {
	const [data, setData] = useState<MyTeamResponse | null>(null);
	const [selectedTeamId, setSelectedTeamId] = useState<number | null>(null);
	const [activeTab, setActiveTab] = useState<SectionTab>("overview");
	const [expandedTeamIds, setExpandedTeamIds] = useState<number[]>([]);
	const [teamFilter, setTeamFilter] = useState("");
	const [slideDir, setSlideDir] = useState<"forward" | "backward">("forward");
	const prevTeamIndexRef = useRef(0);
	const [teamScope, setTeamScope] = useState<"all" | "pillars" | "teams">(
		"all",
	);

	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const { user, loading: authLoading } = useAuth();
	const navigate = useNavigate();

	const [memberSearch, setMemberSearch] = useState("");
	const [workloadMode, setWorkloadMode] = useState<"active" | "total">(
		"active",
	);
	const [pickedIds, setPickedIds] = useState<number[]>([]);
	const [copiedSuggestion, setCopiedSuggestion] = useState(false);

	const [attendanceData, setAttendanceData] = useState<MemberWithAttendance[]>(
		[],
	);
	const [teamLeaves, setTeamLeaves] = useState<TeamLeavesResponse | null>(null);
	const [attendanceLoading, setAttendanceLoading] = useState(false);
	const [hasAttendance, setHasAttendance] = useState(false);
	const [remindingUserIds, setRemindingUserIds] = useState<number[]>([]);

	const [historyOpen, setHistoryOpen] = useState(false);
	const [historyLoading, setHistoryLoading] = useState(false);
	const [historyError, setHistoryError] = useState<string | null>(null);
	const [historyMember, setHistoryMember] = useState<Member | null>(null);
	const [historyData, setHistoryData] = useState<MemberTasksResponse | null>(
		null,
	);
	const [leavesData, setLeavesData] = useState<MemberLeavesResponse | null>(
		null,
	);

	useEffect(() => {
		if (authLoading) return;
		if (!user) {
			navigate("/login", { replace: true });
			return;
		}
		const allowed =
			user.role === "admin" ||
			user.role === "board" ||
			user.role === "coordinator" ||
			user.isLeader === true;
		if (!allowed) {
			navigate("/dashboard", { replace: true });
		}
	}, [user, authLoading, navigate]);

	const loadTeam = useCallback(async (teamId?: number | null) => {
		setLoading(true);
		setError(null);
		try {
			const qs = teamId ? `?teamId=${teamId}` : "";
			const json = await apiFetch<MyTeamResponse>(`${API_BASE}/my-team${qs}`);
			setData(json);
			const nextTeamId = json.team?.id ?? null;
			setSelectedTeamId(nextTeamId);
			if (nextTeamId) {
				setExpandedTeamIds((prev) =>
					prev.includes(nextTeamId) ? prev : [...prev, nextTeamId],
				);
			}
		} catch (e: any) {
			setError(e?.message || "Nie udało się załadować danych zespołu.");
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		loadTeam();
	}, [loadTeam]);

	useEffect(() => {
		if (!selectedTeamId) return;
		let cancelled = false;
		setAttendanceLoading(true);
		apiFetch<AttendanceResponse>(
			`${API_BASE}/my-team/attendance?teamId=${selectedTeamId}`,
		)
			.then((json) => {
				if (cancelled) return;
				setAttendanceData(json.members || []);
				setHasAttendance(json.has_attendance || false);
			})
			.catch(() => {
				if (cancelled) return;
				setAttendanceData([]);
				setHasAttendance(false);
			})
			.finally(() => {
				if (!cancelled) setAttendanceLoading(false);
			});
		return () => {
			cancelled = true;
		};
	}, [selectedTeamId]);

	useEffect(() => {
		if (!selectedTeamId) return;
		let cancelled = false;
		apiFetch<TeamLeavesResponse>(`${API_BASE}/my-team/${selectedTeamId}/leaves`)
			.then((json) => {
				if (!cancelled) setTeamLeaves(json);
			})
			.catch(() => {
				if (!cancelled) setTeamLeaves(null);
			});
		return () => {
			cancelled = true;
		};
	}, [selectedTeamId]);

	const sidebarTeams = useMemo<TeamOption[]>(() => {
		if (!data) return [];
		const canSeeAll = data.isAdmin || data.isBoard;
		if (!canSeeAll) {
			return data.team ? [data.team] : [];
		}
		const source = data.availableTeams || [];
		const merged =
			data.team && !source.some((t) => t.id === data.team!.id)
				? [data.team, ...source]
				: source;

		return merged.filter(
			(t) => !HIDDEN_TEAMS.includes(t.name.toLowerCase().trim()),
		);
	}, [data]);

	const visibleSidebarTeams = useMemo(() => {
		const q = teamFilter.trim().toLowerCase();
		return sidebarTeams.filter((t) => {
			const isPillar = t.name.toLowerCase().startsWith("filar ");
			if (teamScope === "pillars" && !isPillar) return false;
			if (teamScope === "teams" && isPillar) return false;
			if (!q) return true;
			return t.name.toLowerCase().includes(q);
		});
	}, [sidebarTeams, teamFilter, teamScope]);

	const handleSelectTeam = (teamId: number, tab: SectionTab = "overview") => {
		const nextIdx = sidebarTeams.findIndex((t) => t.id === teamId);
		const prevIdx = prevTeamIndexRef.current;
		if (nextIdx !== -1) {
			setSlideDir(nextIdx >= prevIdx ? "forward" : "backward");
			prevTeamIndexRef.current = nextIdx;
		}
		setExpandedTeamIds((prev) =>
			prev.includes(teamId) ? prev : [...prev, teamId],
		);
		setActiveTab(tab);
		if (teamId !== selectedTeamId) {
			loadTeam(teamId);
		}
	};

	const toggleExpandTeam = (teamId: number) => {
		setExpandedTeamIds((prev) =>
			prev.includes(teamId)
				? prev.filter((id) => id !== teamId)
				: [...prev, teamId],
		);
	};

	const top3LeastLoaded = useMemo(() => {
		const members = data?.members || [];
		const getLoad = (m: Member) =>
			workloadMode === "active"
				? m.tasks.in_progress + m.tasks.todo
				: m.tasks.total;

		return [...members]
			.sort((a, b) => {
				const diff = getLoad(a) - getLoad(b);
				if (diff !== 0) return diff;
				if (a.tasks.total !== b.tasks.total)
					return a.tasks.total - b.tasks.total;
				return fullName(a).localeCompare(fullName(b), "pl");
			})
			.slice(0, 3);
	}, [data?.members, workloadMode]);

	useEffect(() => {
		setPickedIds(top3LeastLoaded.map((m) => m.id));
		setCopiedSuggestion(false);
	}, [selectedTeamId, workloadMode, top3LeastLoaded]);

	const activeLeaveUserIds = useMemo(() => {
		const set = new Set<string>();
		(teamLeaves?.active || []).forEach((l) => {
			if (l.userId) set.add(String(l.userId));
		});
		return set;
	}, [teamLeaves]);

	const lowAttendanceMembers = useMemo(
		() => attendanceData.filter(isLowAttendance),
		[attendanceData],
	);

	const totalRemindersCount = useMemo(
		() =>
			attendanceData.reduce(
				(sum, m) => sum + (m.attendance?.reminders_count ?? 0),
				0,
			),
		[attendanceData],
	);

	const sendAttendanceReminders = useCallback(
		async (memberIds: number[]) => {
			if (!selectedTeamId || memberIds.length === 0) return;
			const uniqueIds = Array.from(new Set(memberIds));

			setRemindingUserIds((prev) =>
				Array.from(new Set([...prev, ...uniqueIds])),
			);
			try {
				const res = await apiPost<RemindAttendanceResponse>(
					`${API_BASE}/my-team/attendance/remind`,
					{
						teamId: selectedTeamId,
						userIds: uniqueIds,
					},
				);

				const updatedMap = new Map(
					(res.updated || []).map((u) => [u.userId, u]),
				);
				const nowIso = new Date().toISOString();

				setAttendanceData((prev) =>
					prev.map((m) => {
						if (!m.attendance) return m;
						const serverRow = updatedMap.get(m.id);
						if (serverRow) {
							return {
								...m,
								attendance: {
									...m.attendance,
									reminders_count: serverRow.reminders_count,
									last_reminded_at: serverRow.last_reminded_at ?? nowIso,
								},
							};
						}
						if (!uniqueIds.includes(m.id)) return m;
						return {
							...m,
							attendance: {
								...m.attendance,
								reminders_count: (m.attendance.reminders_count ?? 0) + 1,
								last_reminded_at: nowIso,
							},
						};
					}),
				);

				toast.success(
					uniqueIds.length === 1
						? "Wysłano upomnienie za niską frekwencję"
						: `Wysłano upomnienia (${uniqueIds.length})`,
				);
			} catch (e: any) {
				toast.error(e?.message || "Nie udało się wysłać upomnienia");
			} finally {
				setRemindingUserIds((prev) =>
					prev.filter((id) => !uniqueIds.includes(id)),
				);
			}
		},
		[selectedTeamId],
	);

	const filteredMembers = useMemo(() => {
		const list = data?.members || [];
		const q = memberSearch.trim().toLowerCase();
		if (!q) return list;
		return list.filter((m) =>
			`${m.first_name} ${m.last_name} ${m.email} ${m.role_in_team || ""} ${m.functional_role || ""}`
				.toLowerCase()
				.includes(q),
		);
	}, [data?.members, memberSearch]);

	const selectedSuggestionMembers = useMemo(
		() => (data?.members || []).filter((m) => pickedIds.includes(m.id)),
		[data?.members, pickedIds],
	);

	const suggestionText = useMemo(() => {
		if (!selectedSuggestionMembers.length) return "-";
		return selectedSuggestionMembers
			.map((m) => {
				const load =
					workloadMode === "active"
						? `${m.tasks.in_progress + m.tasks.todo} akt.`
						: `${m.tasks.total} zad.`;
				return `${fullName(m)} (${load})`;
			})
			.join(", ");
	}, [selectedSuggestionMembers, workloadMode]);

	const togglePicked = (id: number) => {
		setPickedIds((prev) =>
			prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
		);
		setCopiedSuggestion(false);
	};

	const copySuggestion = async () => {
		const names = selectedSuggestionMembers.map((m) => fullName(m)).join(", ");
		try {
			await navigator.clipboard.writeText(`Przydziel zadania do: ${names}`);
			setCopiedSuggestion(true);
			toast.success("Skopiowano rekomendację do schowka");
			setTimeout(() => setCopiedSuggestion(false), 2000);
		} catch {
			toast.error("Nie udało się skopiować do schowka");
		}
	};

	const openHistory = async (member: Member) => {
		setHistoryMember(member);
		setHistoryOpen(true);
		setHistoryLoading(true);
		setHistoryError(null);
		setHistoryData(null);
		setLeavesData(null);
		try {
			const [tasksJson, leavesJson] = await Promise.all([
				apiFetch<MemberTasksResponse>(
					`${API_BASE}/my-team/member/${member.id}/tasks?teamId=${selectedTeamId}`,
				),
				apiFetch<MemberLeavesResponse>(
					`${API_BASE}/my-team/member/${member.id}/leaves`,
				).catch(() => ({ active: [], history: [], total: 0 })),
			]);
			setHistoryData(tasksJson);
			setLeavesData(leavesJson);
		} catch (e: any) {
			setHistoryError(e?.message || "Nie udało się załadować historii zadań.");
		} finally {
			setHistoryLoading(false);
		}
	};

	const closeHistory = () => {
		setHistoryOpen(false);
		setHistoryMember(null);
		setHistoryData(null);
		setLeavesData(null);
		setHistoryError(null);
	};

	if (authLoading || (loading && !data)) {
		return (
			<div className={styles.page}>
				<div className={styles.stateBox}>Ładowanie danych zespołu...</div>
			</div>
		);
	}

	if (error && !data) {
		return (
			<div className={styles.page}>
				<div className={`${styles.stateBox} ${styles.stateError}`}>{error}</div>
			</div>
		);
	}

	if (!data) {
		return (
			<div className={styles.page}>
				<div className={styles.stateBox}>Brak danych.</div>
			</div>
		);
	}

	const roleLabel = data.isAdmin
		? "Administrator"
		: data.isBoard
			? "Zarząd"
			: data.isCoordinator
				? "Koordynator"
				: "Członek";

	const { team_stats } = data;
	const attendanceWithData = attendanceData.filter(
		(m) => m.attendance && m.attendance.total_meetings > 0,
	);
	const avgAttendance =
		attendanceWithData.length > 0
			? attendanceWithData.reduce(
					(s, m) => s + (m.attendance?.attendance_percentage ?? 0),
					0,
				) / attendanceWithData.length
			: null;
	const totalMeetingsCount =
		attendanceWithData[0]?.attendance?.total_meetings ?? 0;

	const completionPct =
		team_stats.tasks_total > 0
			? Math.round((team_stats.tasks_completed / team_stats.tasks_total) * 100)
			: 0;

	const activeTabLabel =
		SECTION_TABS.find((t) => t.id === activeTab)?.label || "Przegląd";

	const lowAttendanceIds = lowAttendanceMembers.map((m) => m.id);
	const allLowSending =
		lowAttendanceIds.length > 0 &&
		lowAttendanceIds.every((id) => remindingUserIds.includes(id));

	return (
		<main className={styles.page}>
			<div className={styles.topBar}>
				<div>
					<h1 className={styles.title}>{data.team?.name || "Mój zespół"}</h1>
					<p className={styles.meta}>
						{roleLabel} · {activeTabLabel} · {data.members.length} osób ·{" "}
						{data.projects.length} projektów
					</p>
				</div>

				<div className={styles.topBarRight}>
					<button
						type="button"
						className={styles.secondaryBtn}
						onClick={() => loadTeam(selectedTeamId)}
						disabled={loading}
					>
						<RefreshCw size={16} />
						Odśwież
					</button>
				</div>
			</div>

			<div className={styles.layout}>
				<main className={styles.detailStage}>
					<div
						key={`${selectedTeamId ?? "none"}-${activeTab}`}
						className={`${styles.detailPane} ${
							slideDir === "forward"
								? styles["detailPane--forward"]
								: styles["detailPane--backward"]
						}`}
					>
						{lowAttendanceMembers.length > 0 && (
							<section
								className={styles.alertBanner}
								role="alert"
								aria-label="Alert niskiej frekwencji"
							>
								<div className={styles.alertContent}>
									<div className={styles.alertTitle}>
										<AlertTriangle size={17} />
										<strong>
											Frekwencja poniżej {LOW_ATTENDANCE_THRESHOLD}%:{" "}
											{lowAttendanceMembers.length}{" "}
											{lowAttendanceMembers.length === 1 ? "osoba" : "osób"}
										</strong>
									</div>
									<span className={styles.alertNames}>
										{lowAttendanceMembers
											.map((m) => {
												const pct =
													m.attendance!.attendance_percentage.toFixed(1);
												const rem = m.attendance?.reminders_count ?? 0;
												return `${fullName(m)} (${pct}%, upomnienia: ${rem})`;
											})
											.join(" · ")}
									</span>
								</div>

								<div className={styles.alertActions}>
									{activeTab !== "attendance" && (
										<button
											type="button"
											className={styles.secondaryBtn}
											onClick={() =>
												selectedTeamId
													? handleSelectTeam(selectedTeamId, "attendance")
													: setActiveTab("attendance")
											}
										>
											Przejdź do frekwencji
										</button>
									)}
									<button
										type="button"
										className={styles.primaryBtn}
										disabled={allLowSending}
										onClick={() => sendAttendanceReminders(lowAttendanceIds)}
									>
										<BellRing size={15} />
										{allLowSending
											? "Wysyłanie..."
											: `Wyślij upomnienie wszystkim (${lowAttendanceIds.length})`}
									</button>
								</div>
							</section>
						)}

						<section
							className={styles.statsGrid}
							aria-label="Podsumowanie zespołu"
						>
							<StatCard
								label="Członkowie"
								value={String(team_stats.members_count)}
							/>
							<StatCard
								label="Projekty"
								value={String(team_stats.projects_count)}
							/>
							<StatCard
								label="Zadania ukończone"
								value={`${team_stats.tasks_completed}/${team_stats.tasks_total}`}
								sub={`${completionPct}%`}
							/>
							<StatCard
								label="Średnia ocena"
								value={
									team_stats.average_rating !== null
										? fmtNumber(team_stats.average_rating)
										: "-"
								}
								sub={
									team_stats.total_rated > 0
										? `z ${team_stats.total_rated} ocenionych`
										: "brak ocen"
								}
							/>
							{hasAttendance && (
								<>
									<StatCard
										label="Śr. frekwencja"
										value={
											avgAttendance !== null
												? `${avgAttendance.toFixed(1)}%`
												: "-"
										}
										sub={
											totalMeetingsCount > 0
												? `z ${totalMeetingsCount} spotkań`
												: "brak spotkań"
										}
									/>
									<StatCard
										label="Wysłane upomnienia"
										value={String(totalRemindersCount)}
										sub={`poniżej ${LOW_ATTENDANCE_THRESHOLD}%: ${lowAttendanceMembers.length}`}
									/>
								</>
							)}
						</section>

						{activeTab === "overview" && (
							<div className={styles.overviewStack}>
								<section className={styles.recommendPanel}>
									<div className={styles.recommendTop}>
										<div>
											<span className={styles.kicker}>
												Najmniejsze obciążenie w zespole
											</span>
											<p className={styles.recommendPrompt}>
												<strong>Przydziel zadania do:</strong>{" "}
												<span>{suggestionText}</span>
											</p>
										</div>

										<div className={styles.recommendActions}>
											<div className={styles.segmented} role="group">
												<button
													type="button"
													className={`${styles.segmentedBtn} ${workloadMode === "active" ? styles.segmentedBtnActive : ""}`}
													onClick={() => setWorkloadMode("active")}
												>
													Aktywne
												</button>
												<button
													type="button"
													className={`${styles.segmentedBtn} ${workloadMode === "total" ? styles.segmentedBtnActive : ""}`}
													onClick={() => setWorkloadMode("total")}
												>
													Wszystkie
												</button>
											</div>

											<button
												type="button"
												className={styles.primaryBtn}
												onClick={copySuggestion}
												disabled={selectedSuggestionMembers.length === 0}
											>
												{copiedSuggestion ? (
													<Check size={15} />
												) : (
													<Copy size={15} />
												)}
												{copiedSuggestion ? "Skopiowano" : "Kopiuj"}
											</button>
										</div>
									</div>

									{top3LeastLoaded.length === 0 ? (
										<div className={styles.stateBox}>
											Brak członków do rekomendacji.
										</div>
									) : (
										<div className={styles.recommendList}>
											{top3LeastLoaded.map((m, idx) => {
												const activeCount = m.tasks.in_progress + m.tasks.todo;
												const displayCount =
													workloadMode === "active"
														? activeCount
														: m.tasks.total;
												const isPicked = pickedIds.includes(m.id);
												const onLeave = activeLeaveUserIds.has(String(m.id));

												return (
													<div
														key={m.id}
														className={`${styles.recommendItem} ${isPicked ? styles.recommendItemPicked : ""}`}
													>
														<div className={styles.recommendItemHead}>
															<span className={styles.rankTag}>#{idx + 1}</span>
															<div className={styles.avatarSmall}>
																{initials(m.first_name, m.last_name)}
															</div>
															<div className={styles.personMeta}>
																<div className={styles.memberName}>
																	{fullName(m)}
																</div>
																<div className={styles.memberEmail}>
																	{m.role_in_team ||
																		m.functional_role ||
																		m.email ||
																		"-"}
																</div>
															</div>
															<input
																type="checkbox"
																className={styles.checkbox}
																checked={isPicked}
																onChange={() => togglePicked(m.id)}
															/>
														</div>

														<div className={styles.recommendMeta}>
															<span className={styles.loadCount}>
																{displayCount}{" "}
																{workloadMode === "active"
																	? "aktywnych"
																	: "zadań"}
															</span>
															<span className={styles.loadBreakdown}>
																W toku: {m.tasks.in_progress} · Do zrobienia:{" "}
																{m.tasks.todo} · Ukończone: {m.tasks.completed}
															</span>
														</div>

														{onLeave && (
															<div className={styles.leaveNote}>
																Aktualnie na urlopie - sprawdź dostępność
															</div>
														)}
													</div>
												);
											})}
										</div>
									)}
								</section>

								{data.coordinators.length > 0 && (
									<section className={styles.panel}>
										<h2 className={styles.sectionTitle}>Koordynatorzy</h2>
										<div className={styles.cardsGrid}>
											{data.coordinators.map((c) => (
												<div key={c.id} className={styles.coordinatorCard}>
													<div className={styles.avatar}>
														{initials(c.first_name, c.last_name)}
													</div>
													<div className={styles.personMeta}>
														<div className={styles.infoCardTitle}>
															{fullName(c)}
														</div>
														<div className={styles.memberEmail}>
															{c.email || "-"}
														</div>
													</div>
													{c.email && (
														<a
															href={`mailto:${c.email}`}
															className={styles.iconLink}
															aria-label={`Wyślij e-mail do ${fullName(c)}`}
														>
															<Mail size={16} />
														</a>
													)}
												</div>
											))}
										</div>
									</section>
								)}
							</div>
						)}

						{activeTab === "members" && (
							<section className={styles.panel}>
								<div className={styles.sectionHeaderRow}>
									<h2 className={styles.sectionTitle}>
										Członkowie
										<span className={styles.sectionCount}>
											{filteredMembers.length}/{data.members.length}
										</span>
									</h2>

									<div className={styles.searchBox}>
										<Search size={15} />
										<input
											type="search"
											className={styles.searchInput}
											placeholder="Szukaj po imieniu, roli lub e-mailu..."
											value={memberSearch}
											onChange={(e) => setMemberSearch(e.target.value)}
										/>
										{memberSearch && (
											<button
												type="button"
												className={styles.iconClear}
												onClick={() => setMemberSearch("")}
												aria-label="Wyczyść wyszukiwanie"
											>
												<X size={14} />
											</button>
										)}
									</div>
								</div>

								{filteredMembers.length === 0 ? (
									<div className={styles.stateBox}>
										Brak członków spełniających kryteria wyszukiwania.
									</div>
								) : (
									<div className={styles.tableWrapper}>
										<div className={styles.tableHeader}>
											<div />
											<div>Imię i nazwisko</div>
											<div>Rola</div>
											<div>Zadania (akt. / all)</div>
											<div>%</div>
											<div>Ocena</div>
											<div>Trudność</div>
											<div>Akcje</div>
										</div>

										{filteredMembers.map((m) => {
											const isLeastLoaded = top3LeastLoaded.some(
												(t) => t.id === m.id,
											);
											const activeLoad = m.tasks.in_progress + m.tasks.todo;
											const onLeave = activeLeaveUserIds.has(String(m.id));

											return (
												<div key={m.id} className={styles.tableRow}>
													<div>
														<div className={styles.avatarSmall}>
															{initials(m.first_name, m.last_name)}
														</div>
													</div>
													<div>
														<div className={styles.memberName}>
															{fullName(m)}
															{m.is_leader && (
																<span className={styles.leaderBadge}>
																	Lider
																</span>
															)}
															{onLeave && (
																<span className={styles.tagDanger}>Urlop</span>
															)}
															{isLeastLoaded && (
																<span className={styles.leastLoadedTag}>
																	Najmniejsze obciążenie
																</span>
															)}
														</div>
														<div className={styles.memberEmail}>
															{m.email || "-"}
														</div>
													</div>
													<div className={styles.mutedCell}>
														{m.role_in_team || m.functional_role || "-"}
													</div>
													<div>
														<strong>{activeLoad} akt.</strong> (
														{m.tasks.completed}/{m.tasks.total})
													</div>
													<div className={styles.pctCell}>
														{m.tasks.total > 0
															? `${m.tasks.completion_rate}%`
															: "-"}
													</div>
													<div className={styles.ratingCell}>
														{m.tasks.average_rating !== null ? (
															<>
																<Star size={14} />
																{fmtNumber(m.tasks.average_rating)}
															</>
														) : (
															"-"
														)}
													</div>
													<div className={styles.mutedCell}>
														{m.tasks.average_difficulty !== null
															? `${fmtNumber(m.tasks.average_difficulty)} / 5`
															: "-"}
													</div>
													<div className={styles.rowActions}>
														{m.email && (
															<a
																href={`mailto:${m.email}`}
																className={styles.iconLink}
																aria-label={`E-mail do ${fullName(m)}`}
															>
																<Mail size={15} />
															</a>
														)}
														<button
															type="button"
															className={styles.secondaryBtn}
															onClick={() => openHistory(m)}
														>
															Historia
														</button>
													</div>
												</div>
											);
										})}
									</div>
								)}
							</section>
						)}

						{activeTab === "projects" && (
							<section className={styles.panel}>
								<h2 className={styles.sectionTitle}>
									Projekty zespołu
									<span className={styles.sectionCount}>
										{data.projects.length}
									</span>
								</h2>
								{data.projects.length === 0 ? (
									<div className={styles.stateBox}>
										Brak projektów w zespole.
									</div>
								) : (
									<div className={styles.cardsGrid}>
										{data.projects.map((p) => {
											const pct =
												p.tasks_count > 0
													? Math.round(
															(p.completed_tasks / p.tasks_count) * 100,
														)
													: 0;
											return (
												<div key={p.id} className={styles.projectCard}>
													<div className={styles.infoCardTop}>
														<span className={styles.infoCardTitle}>
															{p.name}
														</span>
														{p.status && (
															<span className={styles.tagNeutral}>
																{fmtProjectStatus(p.status)}
															</span>
														)}
													</div>
													{p.pillar && (
														<div className={styles.infoCardMeta}>
															{p.pillar}
														</div>
													)}
													<div className={styles.projectRow}>
														<span>
															{p.completed_tasks}/{p.tasks_count} zadań
														</span>
														<span>{pct}%</span>
													</div>
													<div className={styles.progressTrack}>
														<div
															className={styles.progressFill}
															style={{ width: `${pct}%` }}
														/>
													</div>
												</div>
											);
										})}
									</div>
								)}
							</section>
						)}

						{activeTab === "attendance" && (
							<div className={styles.overviewStack}>
								{teamLeaves &&
									(teamLeaves.active.length > 0 ||
										teamLeaves.upcoming.length > 0) && (
										<section className={styles.panel}>
											<h2 className={styles.sectionTitle}>
												Urlopy zespołu
												{teamLeaves.active.length > 0 && (
													<span className={styles.sectionCount}>
														{teamLeaves.active.length} obecnie
													</span>
												)}
											</h2>

											{teamLeaves.active.length > 0 && (
												<div className={styles.subBlock}>
													<h3 className={styles.subTitle}>
														Aktualnie na urlopie
													</h3>
													<div className={styles.cardsGrid}>
														{teamLeaves.active.map((leave) => (
															<div key={leave.id} className={styles.infoCard}>
																<div className={styles.infoCardTop}>
																	<span className={styles.infoCardTitle}>
																		{leave.userName}
																	</span>
																	<span className={styles.tagDanger}>
																		Na urlopie
																	</span>
																</div>
																<div className={styles.infoCardMeta}>
																	{fmtLeaveType(leave.type)} ·{" "}
																	{fmtDate(leave.startDate)} -{" "}
																	{fmtDate(leave.endDate)}
																</div>
																{leave.reason && (
																	<div className={styles.infoCardNote}>
																		Powód: {leave.reason}
																	</div>
																)}
															</div>
														))}
													</div>
												</div>
											)}

											{teamLeaves.upcoming.length > 0 && (
												<div className={styles.subBlock}>
													<h3 className={styles.subTitle}>
														Nadchodzące (30 dni)
													</h3>
													<div className={styles.cardsGrid}>
														{teamLeaves.upcoming.map((leave) => (
															<div key={leave.id} className={styles.infoCard}>
																<div className={styles.infoCardTop}>
																	<span className={styles.infoCardTitle}>
																		{leave.userName}
																	</span>
																	<span className={styles.tagWarn}>
																		Wkrótce
																	</span>
																</div>
																<div className={styles.infoCardMeta}>
																	{fmtLeaveType(leave.type)} ·{" "}
																	{fmtDate(leave.startDate)} -{" "}
																	{fmtDate(leave.endDate)}
																</div>
															</div>
														))}
													</div>
												</div>
											)}
										</section>
									)}

								<section className={styles.panel}>
									<div className={styles.sectionHeaderRow}>
										<h2 className={styles.sectionTitle}>
											Frekwencja zespołu
											<span className={styles.sectionCount}>
												{attendanceData.length}
											</span>
										</h2>

										{lowAttendanceIds.length > 0 && (
											<button
												type="button"
												className={styles.primaryBtn}
												disabled={allLowSending}
												onClick={() =>
													sendAttendanceReminders(lowAttendanceIds)
												}
											>
												<BellRing size={15} />
												{allLowSending
													? "Wysyłanie..."
													: `Upomnij wszystkich < ${LOW_ATTENDANCE_THRESHOLD}% (${lowAttendanceIds.length})`}
											</button>
										)}
									</div>

									{attendanceLoading ? (
										<div className={styles.stateBox}>
											Ładowanie frekwencji...
										</div>
									) : !hasAttendance || attendanceData.length === 0 ? (
										<div className={styles.stateBox}>
											Brak danych frekwencji dla tego zespołu.
										</div>
									) : (
										<div className={styles.tableWrapper}>
											<div className={styles.attendanceHeader}>
												<div />
												<div>Imię i nazwisko</div>
												<div>Telefon</div>
												<div>Województwo</div>
												<div>Spotkania</div>
												<div>Obecny</div>
												<div>Nieobecny</div>
												<div>Uspraw.</div>
												<div>Frekwencja</div>
												<div>Upomnienia</div>
												<div>Akcje</div>
											</div>

											{attendanceData.map((m) => {
												const a = m.attendance;
												const pct = a?.attendance_percentage ?? 0;
												const low = isLowAttendance(m);
												const remindersCount = a?.reminders_count ?? 0;
												const lastReminded = a?.last_reminded_at;
												const sending = remindingUserIds.includes(m.id);

												return (
													<div
														key={m.id}
														className={`${styles.attendanceRow} ${
															low ? styles.attendanceRowAlert : ""
														}`}
													>
														<div>
															<div className={styles.avatarSmall}>
																{initials(m.first_name, m.last_name)}
															</div>
														</div>
														<div>
															<div className={styles.memberName}>
																{fullName(m)}
																{m.is_leader && (
																	<span className={styles.leaderBadge}>
																		Lider
																	</span>
																)}
																{low && (
																	<span className={styles.tagDanger}>
																		&lt; {LOW_ATTENDANCE_THRESHOLD}%
																	</span>
																)}
															</div>
															<div className={styles.memberEmail}>
																{m.email || "-"}
															</div>
														</div>
														<div className={styles.mutedCell}>
															{m.phone || "-"}
														</div>
														<div className={styles.mutedCell}>
															{m.province || "-"}
														</div>
														<div>{a?.total_meetings ?? "-"}</div>
														<div className={styles.presentCell}>
															{a?.present_count ?? "-"}
														</div>
														<div className={styles.absentCell}>
															{a?.absent_count ?? "-"}
														</div>
														<div className={styles.excusedCell}>
															{a?.excused_count ?? "-"}
														</div>
														<div
															className={styles.pctCell}
															style={{ color: a ? pctColor(pct) : "#6b5e8e" }}
														>
															{a ? `${pct.toFixed(1)}%` : "-"}
														</div>
														<div className={styles.mutedCell}>
															<strong>{remindersCount}</strong>
															{lastReminded && (
																<div className={styles.memberEmail}>
																	ost. {fmtDate(lastReminded)}
																</div>
															)}
														</div>
														<div className={styles.rowActions}>
															{a && a.total_meetings > 0 ? (
																<button
																	type="button"
																	className={
																		low
																			? styles.primaryBtn
																			: styles.secondaryBtn
																	}
																	disabled={sending}
																	onClick={() =>
																		sendAttendanceReminders([m.id])
																	}
																>
																	<BellRing size={14} />
																	{sending ? "Wysyłanie..." : "Upomnij"}
																</button>
															) : (
																"-"
															)}
														</div>
													</div>
												);
											})}
										</div>
									)}
								</section>
							</div>
						)}
					</div>
				</main>

				<aside className={styles.treePane} aria-label="Zespoły i sekcje">
					{(data.isAdmin || data.isBoard) && sidebarTeams.length > 1 && (
						<div className={styles.sideSearch}>
							<Search size={16} />
							<input
								value={teamFilter}
								onChange={(e) => setTeamFilter(e.target.value)}
								placeholder="Filtruj zespoły..."
							/>
							{teamFilter && (
								<button
									type="button"
									onClick={() => setTeamFilter("")}
									aria-label="Wyczyść filtr"
								>
									<X size={14} />
								</button>
							)}
						</div>
					)}
					<div
						className={styles.segmented}
						role="group"
						aria-label="Zakres zespołów"
					>
						<button
							type="button"
							className={`${styles.segmentedBtn} ${teamScope === "all" ? styles.segmentedBtnActive : ""}`}
							onClick={() => setTeamScope("all")}
						>
							Wszystkie
						</button>
						<button
							type="button"
							className={`${styles.segmentedBtn} ${teamScope === "pillars" ? styles.segmentedBtnActive : ""}`}
							onClick={() => setTeamScope("pillars")}
						>
							Filary
						</button>
						<button
							type="button"
							className={`${styles.segmentedBtn} ${teamScope === "teams" ? styles.segmentedBtnActive : ""}`}
							onClick={() => setTeamScope("teams")}
						>
							Zespoły
						</button>
					</div>

					<div className={styles.treeList}>
						{visibleSidebarTeams.map((team) => {
							const isSelectedTeam = team.id === selectedTeamId;
							const isExpanded = expandedTeamIds.includes(team.id);

							return (
								<div key={team.id} className={styles.treeBranch}>
									<div
										className={`${styles.treeItem} ${
											isSelectedTeam && !isExpanded
												? styles["treeItem--active"]
												: isSelectedTeam
													? styles["treeItem--parentActive"]
													: ""
										}`}
										onClick={() => {
											if (isSelectedTeam) {
												toggleExpandTeam(team.id);
											} else {
												handleSelectTeam(team.id, "overview");
											}
										}}
									>
										<button
											type="button"
											className={styles.caret}
											onClick={(e) => {
												e.stopPropagation();
												toggleExpandTeam(team.id);
											}}
											aria-label={isExpanded ? "Zwiń" : "Rozwiń"}
										>
											{isExpanded ? (
												<ChevronDown size={18} />
											) : (
												<ChevronRight size={18} />
											)}
										</button>
										<span className={styles.treeItem__icon}>
											<Layers size={18} />
										</span>
										<span className={styles.treeItem__name}>{team.name}</span>
									</div>

									{isExpanded && (
										<div className={styles.subTabsTree}>
											{SECTION_TABS.map((tab) => {
												const isTabActive =
													isSelectedTeam && activeTab === tab.id;
												return (
													<button
														key={tab.id}
														type="button"
														className={`${styles.subTabItem} ${
															isTabActive ? styles["subTabItem--active"] : ""
														}`}
														onClick={() => handleSelectTeam(team.id, tab.id)}
													>
														{tab.icon}
														<span>{tab.label}</span>
													</button>
												);
											})}
										</div>
									)}
								</div>
							);
						})}
					</div>
				</aside>
			</div>

			{historyOpen && (
				<div
					className={styles.modalOverlay}
					role="dialog"
					aria-modal="true"
					aria-labelledby="member-history-title"
					onClick={closeHistory}
				>
					<div className={styles.modal} onClick={(e) => e.stopPropagation()}>
						<div className={styles.modalHeader}>
							<div>
								<h3 id="member-history-title" className={styles.modalTitle}>
									Historia zadań i urlopów
								</h3>
								<div className={styles.modalSubtitle}>
									{historyMember ? fullName(historyMember) : ""}
								</div>
							</div>
							<button
								type="button"
								className={styles.modalClose}
								onClick={closeHistory}
								aria-label="Zamknij okno historii"
							>
								<X size={18} />
							</button>
						</div>

						<div className={styles.modalBody}>
							{historyLoading && (
								<div className={styles.stateBox}>Ładowanie historii...</div>
							)}

							{historyError && !historyLoading && (
								<div className={`${styles.stateBox} ${styles.stateError}`}>
									{historyError}
								</div>
							)}

							{historyData && !historyLoading && (
								<>
									<div className={styles.modalStats}>
										<div className={styles.modalStat}>
											<span className={styles.modalStatLabel}>Ukończone</span>
											<span className={styles.modalStatValue}>
												{historyData.stats.completed}/{historyData.stats.total}
											</span>
										</div>
										<div className={styles.modalStat}>
											<span className={styles.modalStatLabel}>Śr. ocena</span>
											<span className={styles.modalStatValue}>
												{historyData.stats.average_rating !== null
													? fmtNumber(historyData.stats.average_rating)
													: "-"}
											</span>
										</div>
										<div className={styles.modalStat}>
											<span className={styles.modalStatLabel}>
												Śr. trudność
											</span>
											<span className={styles.modalStatValue}>
												{historyData.stats.average_difficulty !== null
													? `${fmtNumber(historyData.stats.average_difficulty)} / 5`
													: "-"}
											</span>
										</div>
									</div>

									{leavesData &&
										(leavesData.active.length > 0 ||
											leavesData.history.length > 0) && (
											<div className={styles.modalBlock}>
												<h4>Urlopy</h4>
												{[...leavesData.active, ...leavesData.history].map(
													(lv) => (
														<div key={lv.id} className={styles.taskCard}>
															<div className={styles.taskTop}>
																<strong>{fmtLeaveType(lv.type)}</strong>
																<span className={styles.tagNeutral}>
																	{fmtLeaveStatus(lv.status)}
																</span>
															</div>
															<div className={styles.taskMeta}>
																{fmtDate(lv.startDate)} - {fmtDate(lv.endDate)}
																{lv.approvedBy
																	? ` · zatw.: ${lv.approvedBy}`
																	: ""}
															</div>
															{lv.reason && (
																<p className={styles.taskDesc}>{lv.reason}</p>
															)}
														</div>
													),
												)}
											</div>
										)}

									<div className={styles.modalBlock}>
										<h4>Zadania ({historyData.tasks.length})</h4>
										{historyData.tasks.length === 0 ? (
											<div className={styles.stateBox}>Brak zadań.</div>
										) : (
											historyData.tasks.map((t) => (
												<div key={t.id} className={styles.taskCard}>
													<div className={styles.taskTop}>
														<strong>{t.title}</strong>
														<span className={styles.tagNeutral}>
															{fmtTaskStatus(t.status)}
														</span>
													</div>
													<div className={styles.taskMeta}>
														{PRIORITY_LABEL[t.priority] || t.priority} ·{" "}
														{fmtTaskPeriod(t)}
														{t.project_name ? ` · ${t.project_name}` : ""}
													</div>
													{t.description && (
														<p className={styles.taskDesc}>{t.description}</p>
													)}
													{t.rating !== null && (
														<div className={styles.taskRating}>
															Ocena: {t.rating}/5
															{t.rated_by_name ? ` (${t.rated_by_name})` : ""}
															{t.rating_comment ? ` — ${t.rating_comment}` : ""}
														</div>
													)}
												</div>
											))
										)}
									</div>
								</>
							)}
						</div>
					</div>
				</div>
			)}
		</main>
	);
}
