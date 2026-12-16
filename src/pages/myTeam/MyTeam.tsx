import React, { useEffect, useState, useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { useAuth } from "@/hooks/useAuth";
import styles from "./MyTeam.module.css";
import { Star, X, Copy, Check, Search, RefreshCw } from "lucide-react";

/* =========================
   TYPY
   ========================= */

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

/* =========================
   HELPERS
   ========================= */

const API_BASE = "/api";

function getToken(): string | null {
	return (
		localStorage.getItem("token") ||
		localStorage.getItem("authToken") ||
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

function initials(first?: string, last?: string): string {
	const a = (first || "").trim().charAt(0);
	const b = (last || "").trim().charAt(0);
	return (a + b).toUpperCase() || "?";
}

function fullName(
	p?: { first_name?: string; last_name?: string } | null,
): string {
	if (!p) return "-";
	const n = `${p.first_name || ""} ${p.last_name || ""}`.trim();
	return n || "-";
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
	const endRaw = task.completed_at || task.due_date;
	const startLabel = startRaw ? fmtDate(startRaw) : "brak daty startu";
	const endLabel = task.completed_at
		? `zakończono ${fmtDate(task.completed_at)}`
		: task.due_date
			? `termin ${fmtDate(task.due_date)}`
			: "brak daty końca";

	return `${startLabel} - ${endLabel}`;
}

function pctColor(pct: number): string {
	if (pct >= 80) return "#15803d";
	if (pct >= 50) return "#a16207";
	return "#b91c1c";
}

const PRIORITY_LABEL: Record<string, string> = {
	low: "Niski",
	medium: "Średni",
	high: "Wysoki",
	urgent: "Pilny",
};

const FILAR_TEAMS = [
	"Filar Konferencyjny",
	"Filar Projektowy",
	"Filar Rzeczniczy",
	"Filar Symulacyjny",
];

/* =========================
   KOMPONENT
   ========================= */

export default function MyTeam() {
	const [data, setData] = useState<MyTeamResponse | null>(null);
	const [selectedTeamId, setSelectedTeamId] = useState<number | null>(null);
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
			setSelectedTeamId(json.team?.id ?? null);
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
				if (cancelled) return;
				setTeamLeaves(json);
			})
			.catch(() => {
				if (cancelled) return;
				setTeamLeaves(null);
			});
		return () => {
			cancelled = true;
		};
	}, [selectedTeamId]);

	// 3 osoby z najmniejszą liczbą zadań w zespole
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

	const filteredMembers = useMemo(() => {
		const list = data?.members || [];
		const q = memberSearch.trim().toLowerCase();
		if (!q) return list;
		return list.filter((m) =>
			`${m.first_name} ${m.last_name} ${m.email} ${m.role_in_team || ""} ${
				m.functional_role || ""
			}`
				.toLowerCase()
				.includes(q),
		);
	}, [data?.members, memberSearch]);

	const selectedSuggestionMembers = useMemo(() => {
		const all = data?.members || [];
		return all.filter((m) => pickedIds.includes(m.id));
	}, [data?.members, pickedIds]);

	const suggestionText = useMemo(() => {
		if (selectedSuggestionMembers.length === 0) return "-";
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
			prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
		);
		setCopiedSuggestion(false);
	};

	const copySuggestion = async () => {
		const plainNames = selectedSuggestionMembers
			.map((m) => fullName(m))
			.join(", ");
		try {
			await navigator.clipboard.writeText(
				`Przydziel zadania do: ${plainNames}`,
			);
			setCopiedSuggestion(true);
			toast.success("Skopiowano rekomendację do schowka");
			setTimeout(() => setCopiedSuggestion(false), 2000);
		} catch {
			toast.error("Nie udało się skopiować do schowka");
		}
	};

	const handleTeamChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
		const id = Number(e.target.value);
		if (!Number.isNaN(id)) {
			loadTeam(id);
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

	const filteredTeams = data.availableTeams.filter((t) =>
		FILAR_TEAMS.includes(t.name),
	);

	const canSwitch = (data.isBoard || data.isAdmin) && filteredTeams.length > 0;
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

	return (
		<main className={styles.page}>
			<header className={styles.header}>
				<div className={styles.headerLeft}>
					<h1 className={styles.title}>{data.team?.name || "Mój zespół"}</h1>
					<span className={styles.roleBadge}>{roleLabel}</span>
				</div>

				<div className={styles.headerRight}>
					<button
						type="button"
						className={styles.secondaryBtn}
						onClick={() => loadTeam(selectedTeamId)}
						disabled={loading}
					>
						<RefreshCw size={15} aria-hidden="true" />
						Odśwież
					</button>

					{canSwitch && (
						<label className={styles.switchLabel}>
							Zespół
							<select
								className={styles.select}
								value={selectedTeamId ?? ""}
								onChange={handleTeamChange}
							>
								{filteredTeams.map((t) => (
									<option key={t.id} value={t.id}>
										{t.name}
									</option>
								))}
							</select>
						</label>
					)}
				</div>
			</header>

			<section className={styles.statsGrid} aria-label="Podsumowanie zespołu">
				<StatCard label="Członkowie" value={String(team_stats.members_count)} />
				<StatCard label="Projekty" value={String(team_stats.projects_count)} />
				<StatCard
					label="Zadania ukończone"
					value={`${team_stats.tasks_completed}/${team_stats.tasks_total}`}
					sub={
						team_stats.tasks_total > 0
							? `${Math.round(
									(team_stats.tasks_completed / team_stats.tasks_total) * 100,
								)}%`
							: "0%"
					}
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
					<StatCard
						label="Śr. frekwencja"
						value={
							avgAttendance !== null ? `${avgAttendance.toFixed(1)}%` : "-"
						}
						sub={
							totalMeetingsCount > 0
								? `z ${totalMeetingsCount} spotkań`
								: "brak spotkań"
						}
					/>
				)}
			</section>

			<section
				className={styles.recommendPanel}
				aria-label="Rekomendacja przydziału zadań"
			>
				<div className={styles.recommendTop}>
					<div className={styles.recommendPromptGroup}>
						<span className={styles.recommendKicker}>
							Najmniejsze obciążenie w zespole
						</span>
						<p className={styles.recommendPrompt}>
							<strong className={styles.recommendLabel}>
								Przydziel zadania do:
							</strong>{" "}
							<span className={styles.recommendTargets}>{suggestionText}</span>
						</p>
					</div>

					<div className={styles.recommendActions}>
						<div
							className={styles.segmented}
							role="group"
							aria-label="Tryb liczenia zadań"
						>
							<button
								type="button"
								className={`${styles.segmentedBtn} ${
									workloadMode === "active" ? styles.segmentedBtnActive : ""
								}`}
								onClick={() => setWorkloadMode("active")}
							>
								Aktywne
							</button>
							<button
								type="button"
								className={`${styles.segmentedBtn} ${
									workloadMode === "total" ? styles.segmentedBtnActive : ""
								}`}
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
								<Check size={15} aria-hidden="true" />
							) : (
								<Copy size={15} aria-hidden="true" />
							)}
							{copiedSuggestion ? "Skopiowano" : "Kopiuj"}
						</button>
					</div>
				</div>

				{top3LeastLoaded.length === 0 ? (
					<div className={styles.stateBox}>Brak członków do rekomendacji.</div>
				) : (
					<div className={styles.recommendList}>
						{top3LeastLoaded.map((m, idx) => {
							const activeCount = m.tasks.in_progress + m.tasks.todo;
							const displayCount =
								workloadMode === "active" ? activeCount : m.tasks.total;
							const isPicked = pickedIds.includes(m.id);
							const onLeave = activeLeaveUserIds.has(String(m.id));

							return (
								<div
									key={m.id}
									className={`${styles.recommendItem} ${
										isPicked ? styles.recommendItemPicked : ""
									}`}
								>
									<div className={styles.recommendItemHead}>
										<span className={styles.rankTag}>#{idx + 1}</span>
										<div className={styles.avatarSmall}>
											{initials(m.first_name, m.last_name)}
										</div>
										<div className={styles.personMeta}>
											<div className={styles.memberName}>{fullName(m)}</div>
											<div className={styles.memberEmail}>
												{m.role_in_team || m.functional_role || m.email || "-"}
											</div>
										</div>
										<input
											type="checkbox"
											className={styles.checkbox}
											checked={isPicked}
											onChange={() => togglePicked(m.id)}
											aria-label={`Uwzględnij ${fullName(m)} w rekomendacji`}
										/>
									</div>

									<div className={styles.recommendMeta}>
										<span className={styles.loadCount}>
											{displayCount}{" "}
											{workloadMode === "active" ? "aktywnych" : "zadań"}
										</span>
										<span className={styles.loadBreakdown}>
											W toku: {m.tasks.in_progress} * Do zrobienia:{" "}
											{m.tasks.todo} * Ukończone: {m.tasks.completed}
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

			{teamLeaves &&
				(teamLeaves.active.length > 0 || teamLeaves.upcoming.length > 0) && (
					<section className={styles.section}>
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
								<h3 className={styles.subTitle}>Aktualnie na urlopie</h3>
								<div className={styles.cardsGrid}>
									{teamLeaves.active.map((leave) => (
										<div key={leave.id} className={styles.infoCard}>
											<div className={styles.infoCardTop}>
												<span className={styles.infoCardTitle}>
													{leave.userName}
												</span>
												<span className={styles.tagDanger}>Na urlopie</span>
											</div>
											<div className={styles.infoCardMeta}>
												{fmtLeaveType(leave.type)} * {fmtDate(leave.startDate)}{" "}
												- {fmtDate(leave.endDate)}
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
								<h3 className={styles.subTitle}>Nadchodzące (30 dni)</h3>
								<div className={styles.cardsGrid}>
									{teamLeaves.upcoming.map((leave) => (
										<div key={leave.id} className={styles.infoCard}>
											<div className={styles.infoCardTop}>
												<span className={styles.infoCardTitle}>
													{leave.userName}
												</span>
												<span className={styles.tagWarn}>Wkrótce</span>
											</div>
											<div className={styles.infoCardMeta}>
												{fmtLeaveType(leave.type)} * {fmtDate(leave.startDate)}{" "}
												- {fmtDate(leave.endDate)}
											</div>
										</div>
									))}
								</div>
							</div>
						)}
					</section>
				)}

			{data.coordinators.length > 0 && (
				<section className={styles.section}>
					<h2 className={styles.sectionTitle}>Koordynatorzy</h2>
					<div className={styles.cardsGrid}>
						{data.coordinators.map((c) => (
							<div key={c.id} className={styles.coordinatorCard}>
								<div className={styles.avatar}>
									{initials(c.first_name, c.last_name)}
								</div>
								<div>
									<div className={styles.infoCardTitle}>{fullName(c)}</div>
									<div className={styles.memberEmail}>{c.email || "-"}</div>
								</div>
							</div>
						))}
					</div>
				</section>
			)}

			{data.projects.length > 0 && (
				<section className={styles.section}>
					<h2 className={styles.sectionTitle}>
						Projekty zespołu
						<span className={styles.sectionCount}>{data.projects.length}</span>
					</h2>
					<div className={styles.cardsGrid}>
						{data.projects.map((p) => {
							const pct =
								p.tasks_count > 0
									? Math.round((p.completed_tasks / p.tasks_count) * 100)
									: 0;
							return (
								<div key={p.id} className={styles.projectCard}>
									<div className={styles.infoCardTop}>
										<span className={styles.infoCardTitle}>{p.name}</span>
										{p.status && (
											<span className={styles.tagNeutral}>
												{fmtProjectStatus(p.status)}
											</span>
										)}
									</div>
									{p.pillar && (
										<div className={styles.infoCardMeta}>{p.pillar}</div>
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
				</section>
			)}

			{hasAttendance && (
				<section className={styles.section}>
					<h2 className={styles.sectionTitle}>
						Frekwencja zespołu
						<span className={styles.sectionCount}>{attendanceData.length}</span>
					</h2>

					{attendanceLoading ? (
						<div className={styles.stateBox}>Ładowanie frekwencji...</div>
					) : attendanceData.length === 0 ? (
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
							</div>

							{attendanceData.map((m) => {
								const a = m.attendance;
								const pct = a?.attendance_percentage ?? 0;
								return (
									<div key={m.id} className={styles.attendanceRow}>
										<div>
											<div className={styles.avatarSmall}>
												{initials(m.first_name, m.last_name)}
											</div>
										</div>
										<div>
											<div className={styles.memberName}>
												{fullName(m)}
												{m.is_leader && (
													<span className={styles.leaderBadge}>Lider</span>
												)}
											</div>
											<div className={styles.memberEmail}>{m.email || "-"}</div>
										</div>
										<div className={styles.mutedCell}>{m.phone || "-"}</div>
										<div className={styles.mutedCell}>{m.province || "-"}</div>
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
											style={{ color: a ? pctColor(pct) : "#64748b" }}
										>
											{a ? `${pct.toFixed(1)}%` : "-"}
										</div>
									</div>
								);
							})}
						</div>
					)}
				</section>
			)}

			<section className={styles.section}>
				<div className={styles.sectionHeaderRow}>
					<h2 className={styles.sectionTitle} style={{ marginBottom: 0 }}>
						Członkowie
						<span className={styles.sectionCount}>
							{filteredMembers.length}/{data.members.length}
						</span>
					</h2>

					<div className={styles.searchBox}>
						<Search size={15} aria-hidden="true" />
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
								<X size={14} aria-hidden="true" />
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
							const isLeastLoaded = top3LeastLoaded.some((t) => t.id === m.id);
							const activeLoad = m.tasks.in_progress + m.tasks.todo;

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
												<span className={styles.leaderBadge}>Lider</span>
											)}
											{isLeastLoaded && (
												<span className={styles.leastLoadedTag}>
													Najmniejsze obciążenie
												</span>
											)}
										</div>
										<div className={styles.memberEmail}>{m.email || "-"}</div>
									</div>
									<div className={styles.mutedCell}>
										{m.role_in_team || m.functional_role || "-"}
									</div>
									<div>
										<strong>{activeLoad} akt.</strong> ({m.tasks.completed}/
										{m.tasks.total})
									</div>
									<div className={styles.pctCell}>
										{m.tasks.total > 0 ? `${m.tasks.completion_rate}%` : "-"}
									</div>
									<div className={styles.ratingCell}>
										{m.tasks.average_rating !== null ? (
											<>
												<Star size={14} aria-hidden="true" />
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
									<div>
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
									Historia zadań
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
								<X size={18} aria-hidden="true" />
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
												{historyData.stats.average_rating !== null ? (
													<>
														<Star size={16} aria-hidden="true" />
														{fmtNumber(historyData.stats.average_rating)}
													</>
												) : (
													"-"
												)}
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

									{historyData.tasks.length === 0 ? (
										<div className={styles.stateBox}>
											Brak zadań w historii.
										</div>
									) : (
										<div className={styles.historyList}>
											{historyData.tasks.map((t) => (
												<div key={t.id} className={styles.historyItem}>
													<div className={styles.historyItemHeader}>
														<span className={styles.historyTitle}>
															{t.title}
														</span>
														<span className={styles.historyPriority}>
															Wykonanie: {fmtTaskStatus(t.status)} * Priorytet:{" "}
															{PRIORITY_LABEL[t.priority] || t.priority}
														</span>
													</div>

													{t.description && (
														<div className={styles.historyDescription}>
															Opis: {t.description}
														</div>
													)}

													<div className={styles.historyMeta}>
														<span>Okres: {fmtTaskPeriod(t)}</span>
														<span>Projekt: {t.project_name || "Brak"}</span>
														{t.pillar && <span>Filar: {t.pillar}</span>}
														{t.created_at && (
															<span>Utworzono: {fmtDate(t.created_at)}</span>
														)}
														{t.due_date && (
															<span>Termin: {fmtDate(t.due_date)}</span>
														)}
														{t.completed_at && (
															<span>Ukończono: {fmtDate(t.completed_at)}</span>
														)}
														{t.days_to_complete !== null &&
															t.days_to_complete !== undefined && (
																<span>
																	Czas realizacji: {t.days_to_complete} dni
																</span>
															)}
													</div>

													<div className={styles.historyRatings}>
														<span>
															Ocena:{" "}
															{t.rating !== null
																? `${fmtNumber(t.rating)} / 5`
																: "-"}
														</span>
														<span>
															Trudność:{" "}
															{t.difficulty !== null
																? `${fmtNumber(t.difficulty)} / 5`
																: "-"}
														</span>
														{t.rated_by_name && (
															<span>Oceniał: {t.rated_by_name}</span>
														)}
													</div>

													{t.rating_comment && (
														<div className={styles.historyComment}>
															Komentarz do oceny: {t.rating_comment}
														</div>
													)}
												</div>
											))}
										</div>
									)}

									{leavesData &&
										(leavesData.active.length > 0 ||
											leavesData.history.length > 0) && (
											<div className={styles.leavesBlock}>
												<h4 className={styles.leavesTitle}>Urlopy</h4>
												{leavesData.active.map((l) => (
													<div key={l.id} className={styles.leaveRow}>
														<span>
															{fmtLeaveType(l.type)} ({fmtDate(l.startDate)} -{" "}
															{fmtDate(l.endDate)})
														</span>
														<span className={styles.tagDanger}>
															{fmtLeaveStatus(l.status)}
														</span>
													</div>
												))}
												{leavesData.history.map((l) => (
													<div key={l.id} className={styles.leaveRow}>
														<span>
															{fmtLeaveType(l.type)} ({fmtDate(l.startDate)} -{" "}
															{fmtDate(l.endDate)})
														</span>
														<span className={styles.tagNeutral}>
															{fmtLeaveStatus(l.status)}
														</span>
													</div>
												))}
											</div>
										)}
								</>
							)}
						</div>
					</div>
				</div>
			)}
		</main>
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
			<span className={styles.statValue}>{value}</span>
			{sub && <span className={styles.statSub}>{sub}</span>}
		</div>
	);
}
