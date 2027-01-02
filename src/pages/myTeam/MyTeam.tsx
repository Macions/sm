import React, {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { AlertTriangle, BellRing, RefreshCw } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import styles from "./MyTeam.module.css";
import {
	API_BASE,
	apiFetch,
	apiPost,
	apiRequest,
	fmtNumber,
	fmtProjectStatus,
	fullName,
	getErrorMessage,
	HIDDEN_TEAMS,
	isLowAttendance,
	LOW_ATTENDANCE_THRESHOLD,
	SECTION_TAB_META,
	type AttendanceResponse,
	type FollowupFormState,
	type FollowupQuestionItem,
	type FollowupResponsesPayload,
	type Member,
	type MemberLeavesResponse,
	type MemberTasksResponse,
	type MemberWithAttendance,
	type MyTeamResponse,
	type RemindAttendanceResponse,
	type SectionTab,
	type TeamLeavesResponse,
	type TeamOption,
} from "./myTeam.types";
import { TeamSidebar } from "./TeamSidebar";
import { TeamOverviewTab } from "./TeamOverviewTab";
import { TeamMembersTab } from "./TeamMembersTab";
import {
	TeamAttendanceTab,
	type AttendanceFilterState,
} from "./TeamAttendanceTab";
import { TeamFollowupsTab } from "./TeamFollowupsTab";
import { FollowupEditorModal, FollowupResponsesModal } from "./FollowupModals";
import { MemberHistoryModal } from "./MemberHistoryModal";

const EMPTY_FOLLOWUP_FORM: FollowupFormState = {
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
};

const DEFAULT_ATTENDANCE_FILTER: AttendanceFilterState = {
	period: "month",
	year: new Date().getFullYear(),
	month: new Date().getMonth() + 1,
	from: "",
	to: "",
};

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
		<article className={styles.statCard}>
			<span className={styles.statLabel}>{label}</span>
			<strong className={styles.statValue}>{value}</strong>
			{sub && <span className={styles.statSub}>{sub}</span>}
		</article>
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
	const [availableYears, setAvailableYears] = useState<number[]>([]);
	const [attendanceFilter, setAttendanceFilter] =
		useState<AttendanceFilterState>(DEFAULT_ATTENDANCE_FILTER);
	const [teamLeaves, setTeamLeaves] = useState<TeamLeavesResponse | null>(null);
	const [attendanceLoading, setAttendanceLoading] = useState(false);
	const [hasAttendance, setHasAttendance] = useState(false);
	const [remindingUserIds, setRemindingUserIds] = useState<number[]>([]);

	const [followupQuestions, setFollowupQuestions] = useState<
		FollowupQuestionItem[]
	>([]);
	const [followupLoading, setFollowupLoading] = useState(false);
	const [followupEditorOpen, setFollowupEditorOpen] = useState(false);
	const [editingFollowup, setEditingFollowup] =
		useState<FollowupQuestionItem | null>(null);
	const [savingFollowup, setSavingFollowup] = useState(false);
	const [followupForm, setFollowupForm] =
		useState<FollowupFormState>(EMPTY_FOLLOWUP_FORM);

	const [responsesModalQuestion, setResponsesModalQuestion] =
		useState<FollowupQuestionItem | null>(null);
	const [responsesLoading, setResponsesLoading] = useState(false);
	const [responsesStatus, setResponsesStatus] = useState<
		"ALL" | "ANSWERED" | "SNOOZED" | "PENDING"
	>("ALL");
	const [responsesSearch, setResponsesSearch] = useState("");
	const [responsesPage, setResponsesPage] = useState(1);
	const [responsesData, setResponsesData] =
		useState<FollowupResponsesPayload | null>(null);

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

	const canManageFollowups = Boolean(
		data?.isCoordinator ||
		data?.isAdmin ||
		user?.role === "coordinator" ||
		user?.role === "admin",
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
		if (!allowed) navigate("/dashboard", { replace: true });
	}, [user, authLoading, navigate]);

	const loadTeam = useCallback(
		async (teamId?: number | null, signal?: AbortSignal) => {
			setLoading(true);
			setError(null);
			try {
				const qs = teamId ? `?teamId=${teamId}` : "";
				const json = await apiFetch<MyTeamResponse>(
					`${API_BASE}/my-team${qs}`,
					signal,
				);
				setData(json);
				const nextTeamId = json.team?.id ?? null;
				setSelectedTeamId(nextTeamId);
				if (nextTeamId) {
					setExpandedTeamIds((prev) =>
						prev.includes(nextTeamId) ? prev : [...prev, nextTeamId],
					);
				}
			} catch (err) {
				if (err instanceof Error && err.name === "AbortError") return;
				setError(
					getErrorMessage(err, "Nie udało się załadować danych zespołu."),
				);
			} finally {
				if (!signal?.aborted) setLoading(false);
			}
		},
		[],
	);

	useEffect(() => {
		const controller = new AbortController();
		loadTeam(null, controller.signal);
		return () => controller.abort();
	}, [loadTeam]);

	const fetchAttendance = useCallback(
		async (
			teamId: number,
			filter: AttendanceFilterState,
			signal?: AbortSignal,
		) => {
			setAttendanceLoading(true);
			try {
				const params = new URLSearchParams({
					teamId: String(teamId),
					period: filter.period,
				});
				if (filter.period === "year") {
					params.set("year", String(filter.year));
				} else if (filter.period === "month") {
					params.set("year", String(filter.year));
					params.set("month", String(filter.month));
				} else if (filter.period === "range") {
					if (filter.from) params.set("from", filter.from);
					if (filter.to) params.set("to", filter.to);
				}

				const json = await apiFetch<
					AttendanceResponse & { available_years?: number[] }
				>(`${API_BASE}/my-team/attendance?${params.toString()}`, signal);
				setAttendanceData(json.members || []);
				setHasAttendance(json.has_attendance || false);
				if (Array.isArray(json.available_years)) {
					setAvailableYears(json.available_years);
				}
			} catch (err) {
				if (err instanceof Error && err.name === "AbortError") return;
				setAttendanceData([]);
				setHasAttendance(false);
			} finally {
				if (!signal?.aborted) setAttendanceLoading(false);
			}
		},
		[],
	);

	useEffect(() => {
		if (!selectedTeamId) return;
		if (
			attendanceFilter.period === "range" &&
			(!attendanceFilter.from || !attendanceFilter.to)
		) {
			return;
		}
		const controller = new AbortController();
		fetchAttendance(selectedTeamId, attendanceFilter, controller.signal);
		return () => controller.abort();
	}, [selectedTeamId, attendanceFilter, fetchAttendance]);

	useEffect(() => {
		if (!selectedTeamId) return;
		const controller = new AbortController();
		apiFetch<TeamLeavesResponse>(
			`${API_BASE}/my-team/${selectedTeamId}/leaves`,
			controller.signal,
		)
			.then((json) => setTeamLeaves(json))
			.catch((err) => {
				if (err instanceof Error && err.name === "AbortError") return;
				setTeamLeaves(null);
			});
		return () => controller.abort();
	}, [selectedTeamId]);

	const fetchTeamFollowups = useCallback(
		async (teamId: number, signal?: AbortSignal) => {
			try {
				setFollowupLoading(true);
				const json = await apiFetch<{ questions?: FollowupQuestionItem[] }>(
					`${API_BASE}/followup-questions/coordinator?teamId=${teamId}`,
					signal,
				);
				setFollowupQuestions(
					Array.isArray(json?.questions) ? json.questions : [],
				);
			} catch (err) {
				if (err instanceof Error && err.name === "AbortError") return;
				toast.error(
					getErrorMessage(err, "Nie udało się pobrać pytań dodatkowych"),
				);
				setFollowupQuestions([]);
			} finally {
				if (!signal?.aborted) setFollowupLoading(false);
			}
		},
		[],
	);

	useEffect(() => {
		if (!selectedTeamId || !canManageFollowups || activeTab !== "followups") {
			if (!canManageFollowups) setFollowupQuestions([]);
			return;
		}
		const controller = new AbortController();
		fetchTeamFollowups(selectedTeamId, controller.signal);
		return () => controller.abort();
	}, [selectedTeamId, canManageFollowups, activeTab, fetchTeamFollowups]);

	const fetchFollowupResponsesPage = useCallback(
		async (
			teamId: number,
			questionId: number,
			statusFilter: "ALL" | "ANSWERED" | "SNOOZED" | "PENDING",
			search: string,
			pageNum: number,
			signal?: AbortSignal,
		) => {
			try {
				setResponsesLoading(true);
				const params = new URLSearchParams({
					teamId: String(teamId),
					page: String(pageNum),
					limit: "20",
					status: statusFilter,
				});
				if (search.trim()) params.set("search", search.trim());
				const json = await apiFetch<FollowupResponsesPayload>(
					`${API_BASE}/followup-questions/coordinator/${questionId}/responses?${params.toString()}`,
					signal,
				);
				setResponsesData(json);
			} catch (err) {
				if (err instanceof Error && err.name === "AbortError") return;
				toast.error(getErrorMessage(err, "Nie udało się pobrać odpowiedzi"));
			} finally {
				if (!signal?.aborted) setResponsesLoading(false);
			}
		},
		[],
	);

	useEffect(() => {
		if (!responsesModalQuestion || !selectedTeamId || !canManageFollowups)
			return;
		const controller = new AbortController();
		const timer = setTimeout(() => {
			fetchFollowupResponsesPage(
				selectedTeamId,
				responsesModalQuestion.id,
				responsesStatus,
				responsesSearch,
				responsesPage,
				controller.signal,
			);
		}, 200);
		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	}, [
		responsesModalQuestion,
		selectedTeamId,
		canManageFollowups,
		responsesStatus,
		responsesSearch,
		responsesPage,
		fetchFollowupResponsesPage,
	]);

	useEffect(() => {
		const hasModal =
			followupEditorOpen || Boolean(responsesModalQuestion) || historyOpen;
		if (!hasModal) return;
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return;
			if (followupEditorOpen) setFollowupEditorOpen(false);
			else if (responsesModalQuestion) setResponsesModalQuestion(null);
			else if (historyOpen) {
				setHistoryOpen(false);
				setHistoryMember(null);
				setHistoryData(null);
				setLeavesData(null);
				setHistoryError(null);
			}
		};
		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [followupEditorOpen, responsesModalQuestion, historyOpen]);

	const openCreateFollowupModal = () => {
		if (!canManageFollowups) return;
		setEditingFollowup(null);
		setFollowupForm(EMPTY_FOLLOWUP_FORM);
		setFollowupEditorOpen(true);
	};

	const openEditFollowupModal = (q: FollowupQuestionItem) => {
		if (!canManageFollowups) return;
		setEditingFollowup(q);
		setFollowupForm({
			title: q.title,
			body: q.body,
			answer_type: q.answer_type,
			optionsText: Array.isArray(q.options) ? q.options.join("\n") : "",
			audience_type: q.audience_type === "USER" ? "USER" : "ALL",
			audience_value:
				q.audience_type === "USER" ? String(q.audience_value || "") : "",
			batch_key: q.batch_key || "",
			batch_order: q.batch_order || 0,
			is_required: q.is_required,
			is_active: q.is_active,
			snooze_minutes: q.snooze_minutes || 20,
			expires_at: q.expires_at ? q.expires_at.slice(0, 16) : "",
		});
		setFollowupEditorOpen(true);
	};

	const handleSaveFollowupQuestion = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!canManageFollowups || !selectedTeamId) return;
		if (!followupForm.title.trim() || !followupForm.body.trim()) {
			toast.error("Podaj tytuł i treść pytania");
			return;
		}
		if (
			followupForm.audience_type === "USER" &&
			!followupForm.audience_value.trim()
		) {
			toast.error("Wybierz członka zespołu");
			return;
		}
		const options =
			followupForm.answer_type === "SINGLE_CHOICE" ||
			followupForm.answer_type === "MULTI_CHOICE"
				? followupForm.optionsText
						.split(/\r?\n|,/)
						.map((s) => s.trim())
						.filter(Boolean)
				: [];
		if (
			(followupForm.answer_type === "SINGLE_CHOICE" ||
				followupForm.answer_type === "MULTI_CHOICE") &&
			options.length < 2
		) {
			toast.error("Dla pytania wyboru podaj co najmniej 2 opcje");
			return;
		}

		try {
			setSavingFollowup(true);
			const url = editingFollowup
				? `${API_BASE}/followup-questions/coordinator/${editingFollowup.id}`
				: `${API_BASE}/followup-questions/coordinator`;
			await apiRequest(url, editingFollowup ? "PATCH" : "POST", {
				team_id: selectedTeamId,
				teamId: selectedTeamId,
				title: followupForm.title.trim(),
				body: followupForm.body.trim(),
				answer_type: followupForm.answer_type,
				options,
				audience_type: followupForm.audience_type,
				audience_value:
					followupForm.audience_type === "USER"
						? followupForm.audience_value.trim()
						: null,
				batch_key: followupForm.batch_key.trim() || null,
				batch_order: Number(followupForm.batch_order) || 0,
				is_required: followupForm.is_required,
				is_active: followupForm.is_active,
				snooze_minutes: Number(followupForm.snooze_minutes) || 20,
				expires_at: followupForm.expires_at
					? new Date(followupForm.expires_at).toISOString()
					: null,
			});
			toast.success(
				editingFollowup ? "Pytanie zaktualizowane" : "Pytanie dodane",
			);
			setFollowupEditorOpen(false);
			await fetchTeamFollowups(selectedTeamId);
		} catch (err) {
			toast.error(getErrorMessage(err, "Nie udało się zapisać pytania"));
		} finally {
			setSavingFollowup(false);
		}
	};

	const handleToggleFollowupActive = async (q: FollowupQuestionItem) => {
		if (!canManageFollowups || !selectedTeamId) return;
		try {
			await apiRequest(
				`${API_BASE}/followup-questions/coordinator/${q.id}`,
				"PATCH",
				{
					teamId: selectedTeamId,
					is_active: !q.is_active,
				},
			);
			toast.success(!q.is_active ? "Pytanie włączone" : "Pytanie wyłączone");
			await fetchTeamFollowups(selectedTeamId);
		} catch (err) {
			toast.error(
				getErrorMessage(err, "Nie udało się zmienić statusu pytania"),
			);
		}
	};

	const handleDeleteFollowup = async (q: FollowupQuestionItem) => {
		if (!canManageFollowups || !selectedTeamId) return;
		if (!confirm(`Usunąć pytanie "${q.title}" wraz z odpowiedziami?`)) return;
		try {
			await apiRequest(
				`${API_BASE}/followup-questions/coordinator/${q.id}?teamId=${selectedTeamId}`,
				"DELETE",
			);
			toast.success("Pytanie usunięte");
			if (responsesModalQuestion?.id === q.id) setResponsesModalQuestion(null);
			await fetchTeamFollowups(selectedTeamId);
		} catch (err) {
			toast.error(getErrorMessage(err, "Nie udało się usunąć pytania"));
		}
	};

	const handleResetFollowupSnooze = async (
		questionId: number,
		userId: number,
	) => {
		if (!canManageFollowups || !selectedTeamId) return;
		try {
			await apiPost(
				`${API_BASE}/followup-questions/coordinator/${questionId}/responses/${userId}/reset-snooze`,
				{ teamId: selectedTeamId },
			);
			toast.success("Odłożenie zresetowane");
			await fetchFollowupResponsesPage(
				selectedTeamId,
				questionId,
				responsesStatus,
				responsesSearch,
				responsesPage,
			);
			await fetchTeamFollowups(selectedTeamId);
		} catch (err) {
			toast.error(getErrorMessage(err, "Nie udało się zresetować odłożenia"));
		}
	};

	const sidebarTeams = useMemo<TeamOption[]>(() => {
		if (!data) return [];
		if (!(data.isAdmin || data.isBoard)) return data.team ? [data.team] : [];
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
			return !q || t.name.toLowerCase().includes(q);
		});
	}, [sidebarTeams, teamFilter, teamScope]);

	const handleSelectTeam = (teamId: number, tab: SectionTab = "overview") => {
		const nextIdx = sidebarTeams.findIndex((t) => t.id === teamId);
		if (nextIdx !== -1) {
			setSlideDir(nextIdx >= prevTeamIndexRef.current ? "forward" : "backward");
			prevTeamIndexRef.current = nextIdx;
		}
		setExpandedTeamIds((prev) =>
			prev.includes(teamId) ? prev : [...prev, teamId],
		);
		setResponsesModalQuestion(null);
		setFollowupEditorOpen(false);
		setActiveTab(tab);
		if (teamId !== selectedTeamId) loadTeam(teamId);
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
		(teamLeaves?.active || []).forEach(
			(l) => l.userId && set.add(String(l.userId)),
		);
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
					{ teamId: selectedTeamId, userIds: uniqueIds },
				);
				const updatedMap = new Map(
					(res.updated || []).map((u) => [u.userId, u]),
				);
				const nowIso = new Date().toISOString();

				setAttendanceData((prev) =>
					prev.map((m) => {
						if (!m.attendance) return m;
						const row = updatedMap.get(m.id);
						if (row) {
							return {
								...m,
								attendance: {
									...m.attendance,
									reminders_count: row.reminders_count,
									last_reminded_at: row.last_reminded_at ?? nowIso,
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
			} catch (err) {
				toast.error(getErrorMessage(err, "Nie udało się wysłać upomnienia"));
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
		} catch (err) {
			setHistoryError(
				getErrorMessage(err, "Nie udało się załadować historii zadań."),
			);
		} finally {
			setHistoryLoading(false);
		}
	};

	if (authLoading || (loading && !data)) {
		return (
			<main className={styles.page}>
				<div className={styles.stateBox} role="status" aria-live="polite">
					Ładowanie danych zespołu…
				</div>
			</main>
		);
	}
	if (error && !data) {
		return (
			<main className={styles.page}>
				<div className={`${styles.stateBox} ${styles.stateError}`} role="alert">
					{error}
				</div>
			</main>
		);
	}
	if (!data) {
		return (
			<main className={styles.page}>
				<div className={styles.stateBox}>Brak danych.</div>
			</main>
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
	const maxMeetingsCount = attendanceWithData.reduce(
		(max, m) => Math.max(max, m.attendance?.total_meetings ?? 0),
		0,
	);
	const completionPct =
		team_stats.tasks_total > 0
			? Math.round((team_stats.tasks_completed / team_stats.tasks_total) * 100)
			: 0;
	const activeTabLabel =
		SECTION_TAB_META.find((t) => t.id === activeTab)?.label || "Przegląd";
	const lowAttendanceIds = lowAttendanceMembers.map((m) => m.id);
	const allLowSending =
		lowAttendanceIds.length > 0 &&
		lowAttendanceIds.every((id) => remindingUserIds.includes(id));

	return (
		<main className={styles.page}>
			<header className={styles.topBar}>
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
						onClick={() => {
							loadTeam(selectedTeamId);
							if (selectedTeamId) {
								fetchAttendance(selectedTeamId, attendanceFilter);
							}
							if (
								canManageFollowups &&
								selectedTeamId &&
								activeTab === "followups"
							) {
								fetchTeamFollowups(selectedTeamId);
							}
						}}
						disabled={loading || attendanceLoading || followupLoading}
					>
						<RefreshCw size={16} aria-hidden="true" />
						Odśwież
					</button>
				</div>
			</header>

			<div className={styles.layout}>
				<section className={styles.detailStage} aria-label="Zawartość zespołu">
					<div
						key={`${selectedTeamId ?? "none"}-${activeTab}`}
						className={`${styles.detailPane} ${
							slideDir === "forward"
								? styles["detailPane--forward"]
								: styles["detailPane--backward"]
						}`}
					>
						{lowAttendanceMembers.length > 0 && (
							<section className={styles.alertBanner} role="alert">
								<div className={styles.alertContent}>
									<div className={styles.alertTitle}>
										<AlertTriangle size={18} aria-hidden="true" />
										<strong>
											Frekwencja poniżej {LOW_ATTENDANCE_THRESHOLD}%:{" "}
											{lowAttendanceMembers.length}{" "}
											{lowAttendanceMembers.length === 1 ? "osoba" : "osób"}
										</strong>
									</div>
									<span className={styles.alertNames}>
										{lowAttendanceMembers
											.map(
												(m) =>
													`${fullName(m)} (${m.attendance!.attendance_percentage.toFixed(1)}%, upomnienia: ${m.attendance?.reminders_count ?? 0})`,
											)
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
										<BellRing size={15} aria-hidden="true" />
										{allLowSending
											? "Wysyłanie…"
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
											maxMeetingsCount > 0
												? `do ${maxMeetingsCount} spotkań`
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
							<TeamOverviewTab
								coordinators={data.coordinators}
								top3LeastLoaded={top3LeastLoaded}
								workloadMode={workloadMode}
								onWorkloadModeChange={setWorkloadMode}
								pickedIds={pickedIds}
								onTogglePicked={togglePicked}
								suggestionText={suggestionText}
								copiedSuggestion={copiedSuggestion}
								onCopySuggestion={copySuggestion}
								activeLeaveUserIds={activeLeaveUserIds}
							/>
						)}

						{activeTab === "members" && (
							<TeamMembersTab
								totalMembersCount={data.members.length}
								filteredMembers={filteredMembers}
								memberSearch={memberSearch}
								onMemberSearchChange={setMemberSearch}
								top3LeastLoaded={top3LeastLoaded}
								activeLeaveUserIds={activeLeaveUserIds}
								onOpenHistory={openHistory}
							/>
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
												<article key={p.id} className={styles.projectCard}>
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
												</article>
											);
										})}
									</div>
								)}
							</section>
						)}

						{activeTab === "attendance" && (
							<TeamAttendanceTab
								teamLeaves={teamLeaves}
								attendanceData={attendanceData}
								attendanceLoading={attendanceLoading}
								hasAttendance={hasAttendance}
								attendanceFilter={attendanceFilter}
								availableYears={availableYears}
								onAttendanceFilterChange={setAttendanceFilter}
								lowAttendanceIds={lowAttendanceIds}
								allLowSending={allLowSending}
								remindingUserIds={remindingUserIds}
								onSendReminders={sendAttendanceReminders}
							/>
						)}

						{activeTab === "followups" && (
							<TeamFollowupsTab
								teamName={data.team?.name}
								selectedTeamId={selectedTeamId}
								members={data.members}
								questions={followupQuestions}
								loading={followupLoading}
								canManage={canManageFollowups}
								onRefresh={() =>
									selectedTeamId && fetchTeamFollowups(selectedTeamId)
								}
								onCreate={openCreateFollowupModal}
								onEdit={openEditFollowupModal}
								onToggleActive={handleToggleFollowupActive}
								onDelete={handleDeleteFollowup}
								onOpenResponses={(q) => {
									setResponsesModalQuestion(q);
									setResponsesStatus("ALL");
									setResponsesSearch("");
									setResponsesPage(1);
									setResponsesData(null);
								}}
							/>
						)}
					</div>
				</section>

				<TeamSidebar
					canPickTeam={Boolean(data.isAdmin || data.isBoard)}
					sidebarTeamsCount={sidebarTeams.length}
					visibleSidebarTeams={visibleSidebarTeams}
					teamFilter={teamFilter}
					onTeamFilterChange={setTeamFilter}
					teamScope={teamScope}
					onTeamScopeChange={setTeamScope}
					selectedTeamId={selectedTeamId}
					expandedTeamIds={expandedTeamIds}
					activeTab={activeTab}
					onToggleExpandTeam={toggleExpandTeam}
					onSelectTeam={handleSelectTeam}
				/>
			</div>

			{canManageFollowups && (
				<>
					<FollowupEditorModal
						isOpen={followupEditorOpen}
						editingQuestion={editingFollowup}
						teamName={data.team?.name}
						selectedTeamId={selectedTeamId}
						members={data.members}
						form={followupForm}
						saving={savingFollowup}
						onChangeForm={setFollowupForm}
						onClose={() => setFollowupEditorOpen(false)}
						onSubmit={handleSaveFollowupQuestion}
					/>
					<FollowupResponsesModal
						question={responsesModalQuestion}
						teamName={data.team?.name}
						selectedTeamId={selectedTeamId}
						loading={responsesLoading}
						statusFilter={responsesStatus}
						search={responsesSearch}
						page={responsesPage}
						data={responsesData}
						onStatusChange={(s) => {
							setResponsesStatus(s);
							setResponsesPage(1);
						}}
						onSearchChange={(q) => {
							setResponsesSearch(q);
							setResponsesPage(1);
						}}
						onPageChange={setResponsesPage}
						onResetSnooze={handleResetFollowupSnooze}
						onClose={() => setResponsesModalQuestion(null)}
					/>
				</>
			)}

			<MemberHistoryModal
				isOpen={historyOpen}
				member={historyMember}
				loading={historyLoading}
				error={historyError}
				tasksData={historyData}
				leavesData={leavesData}
				onClose={() => {
					setHistoryOpen(false);
					setHistoryMember(null);
					setHistoryData(null);
					setLeavesData(null);
					setHistoryError(null);
				}}
			/>
		</main>
	);
}
