import { useState, useEffect, useCallback, useMemo } from "react";
import { safeNavigate } from "@/utils/safeNavigation";
import { useUser } from "@/context/UserContext";
import { useNavigate } from "react-router-dom";
import { logger } from "@/utils/logger";
import {
	Users,
	FolderKanban,
	CalendarCheck,
	BookOpen,
	Plus,
	CalendarPlus,
	Search,
	BookMarked,
	Bell,
	CheckCircle,
	AlertCircle,
	Wallet,
	CreditCard,
	Gift,
	Clock,
	Send,
} from "lucide-react";
import styles from "./Dashboard.module.css";

function getMonthName(month: number): string {
	const months = [
		"Styczeń",
		"Luty",
		"Marzec",
		"Kwiecień",
		"Maj",
		"Czerwiec",
		"Lipiec",
		"Sierpień",
		"Wrzesień",
		"Październik",
		"Listopad",
		"Grudzień",
	];
	return months[month - 1] || month.toString();
}

type Birthday = {
	id: number;
	first_name: string;
	last_name: string;
	email: string;
	birthday: string | null;
};

type Notification = {
	id: string;
	message: string;
	type: "success" | "info" | "warning";
	time: string;
};

type QuickAction = {
	id: string;
	label: string;
	icon: React.ReactNode;
	color: string;
	link?: string;
	roles?: string[];
};

type Stat = {
	id: string;
	label: string;
	value: string | React.ReactNode;
	subtext?: string;
	icon: React.ReactNode;
	color: string;
	bgColor: string;
};

type DashboardStats = {
	members: number;
	projects: number;
	attendance: string;
	announcements: number;
	newGuides: number;
};

type ContributionStats = {
	hasContributions?: boolean;
	currentMonth: {
		status: "paid" | "pending";
		amount: number;
		monthName: string;
		month: number;
		year: number;
		monthsPaid: number;
	};
	summary: {
		overdueMonths: number;
		totalPaid: number;
		totalContributions: number;
	};
	history: Array<{
		month: number;
		year: number;
		monthName: string;
		status: string;
		amount: number;
		monthsPaid: number;
	}>;
};

type RecentBadge = {
	id: number;
	title: string;
	description?: string | null;
	month: number;
	year: number;
	awarded_at: string;
	user: {
		id: string;
		firstName: string;
		lastName: string;
		email: string;
		avatar?: string | null;
	};
};

type FollowUpQuestion = {
	id: number;
	title?: string | null;
	body: string;
	answer_type:
		| "TEXT"
		| "TEXTAREA"
		| "NUMBER"
		| "BOOLEAN"
		| "SINGLE_CHOICE"
		| "MULTI_CHOICE";
	options: string[];
	batch_key?: string | null;
	batch_order: number;
	is_required: boolean;
	snooze_minutes: number;
	author: {
		id: number;
		firstName: string;
		lastName: string;
		email: string;
	};
};

type MonthlyAttendanceAlertResponse = {
	hasAlert: boolean;
	threshold: number;
	window: number;
	absencesCount: number;
	meetingsChecked: number;
	missedDates: string[];
};

const PILLAR_MAP: Record<string, string> = {
	Konferencyjny: "Filar Konferencyjny",
	Projektowy: "Filar Projektowy",
	Rzeczniczy: "Filar Rzeczniczy",
	Symulacyjny: "Filar Symulacyjny",
};

const QUICK_ACTIONS: QuickAction[] = [
	{
		id: "projects",
		label: "Projekty",
		icon: <FolderKanban size={18} />,
		color: "#4A6FE8",
		link: "/projects",
		roles: ["member", "board"],
	},
	{
		id: "add-project",
		label: "Dodaj projekt",
		icon: <Plus size={18} />,
		color: "#4A6FE8",
		link: "/projects",
		roles: ["admin", "coordinator", "board", "prezes"],
	},
	{
		id: "leave-request",
		label: "Zgłoś urlop",
		icon: <CalendarPlus size={18} />,
		color: "#2ECC71",
		link: "/leave/",
		roles: ["admin", "coordinator", "member", "board", "prezes"],
	},
	{
		id: "search-member",
		label: "Wyszukaj członka",
		icon: <Search size={18} />,
		color: "#F5A623",
		link: "/members",
		roles: ["admin", "coordinator", "member", "board", "prezes"],
	},
	{
		id: "browse-guides",
		label: "Przeglądaj poradniki",
		icon: <BookMarked size={18} />,
		color: "#E84AA9",
		link: "/guides",
		roles: ["admin", "coordinator", "member", "board", "prezes"],
	},
];

const STATUS_MAP: Record<string, string> = {
	active: "Aktywny",
	trial: "Okres próbny",
	mentor: "Mentor",
	vacation: "Urlop",
};

const ROLE_MAP: Record<string, string> = {
	admin: "Administrator",
	board: "Zarząd",
	coordinator: "Koordynator",
	member: "Członek",
	mentor: "Mentor",
	prezes: "Prezes",
};

const STATUS_COLOR_MAP: Record<string, string> = {
	Aktywny: "#2ECC71",
	Urlop: "#F5A623",
	"Okres próbny": "#ff8989",
};

const transformPillars = (pillars: unknown): string => {
	if (!pillars) return "";
	const pillarList =
		typeof pillars === "string"
			? pillars.split(",")
			: Array.isArray(pillars)
				? pillars
				: [];

	return pillarList
		.filter((p): p is string => typeof p === "string")
		.map((p) => p.trim())
		.filter(Boolean)
		.map((p) => PILLAR_MAP[p] || p)
		.join(", ");
};

export default function Dashboard() {
	const navigate = useNavigate();
	const { user, loading: userLoading } = useUser();

	const displayName = user?.firstName || "Użytkowniku";
	const [_recentBadges, setRecentBadges] = useState<RecentBadge[]>([]);
	const [_loadingBadges, setLoadingBadges] = useState(true);
	const [checkingOnboarding, setCheckingOnboarding] = useState(true);
	const [fatalError, setFatalError] = useState<string | null>(null);
	const [sectionErrors, setSectionErrors] = useState<string[]>([]);

	const [stats, setStats] = useState<DashboardStats | null>(null);
	const [notifications, setNotifications] = useState<Notification[]>([]);
	const [contributionStats, setContributionStats] =
		useState<ContributionStats | null>(null);
	const [attendanceAlert, setAttendanceAlert] =
		useState<MonthlyAttendanceAlertResponse | null>(null);

	const [loadingStats, setLoadingStats] = useState(true);
	const [loadingNotifs, setLoadingNotifs] = useState(true);
	const [loadingContributions, setLoadingContributions] = useState(true);
	const [loadingAttendanceAlert, setLoadingAttendanceAlert] = useState(true);
	const [dismissedAttendanceAlert, setDismissedAttendanceAlert] =
		useState(false);
	const [birthdays, setBirthdays] = useState<Birthday[]>([]);
	const [loadingBirthdays, setLoadingBirthdays] = useState(true);

	const [pendingQuestions, setPendingQuestions] = useState<FollowUpQuestion[]>(
		[],
	);
	const [questionIndex, setQuestionIndex] = useState(0);
	const [answersDraft, setAnswersDraft] = useState<Record<number, any>>({});
	const [submittingQuestion, setSubmittingQuestion] = useState(false);
	const [questionError, setQuestionError] = useState<string | null>(null);

	useEffect(() => {
		const controller = new AbortController();

		const checkOnboarding = async () => {
			try {
				const cachedStatus = localStorage.getItem("onboardingCompleted");
				const cachedData = localStorage.getItem("onboardingData");
				const token = localStorage.getItem("accessToken");

				if (!token) {
					setCheckingOnboarding(false);
					return;
				}

				if (!(cachedStatus === "true" && cachedData)) {
					const response = await fetch("/api/auth/onboarding-status", {
						signal: controller.signal,
						headers: {
							Authorization: `Bearer ${token}`,
							"Content-Type": "application/json",
						},
					});

					if (response.ok) {
						const data = await response.json();
						const completed = data?.completed === true;
						localStorage.setItem(
							"onboardingCompleted",
							completed ? "true" : "false",
						);
						if (completed && data?.data) {
							localStorage.setItem("onboardingData", JSON.stringify(data.data));
						}
						if (!completed) {
							navigate("/onboarding", { replace: true });
							return;
						}
					}
				}

				const qRes = await fetch("/api/followup-questions/pending", {
					signal: controller.signal,
					headers: {
						Authorization: `Bearer ${token}`,
						"Content-Type": "application/json",
					},
				});

				if (qRes.ok) {
					const qData = await qRes.json();
					const list: FollowUpQuestion[] = Array.isArray(qData?.questions)
						? qData.questions
						: [];
					setPendingQuestions(list);
					setQuestionIndex(0);
				}
			} catch (err) {
				if (err instanceof Error && err.name === "AbortError") return;
				logger.error("[Dashboard] Błąd sprawdzania onboardingu/pytań:", err);
			} finally {
				if (!controller.signal.aborted) {
					setCheckingOnboarding(false);
				}
			}
		};

		checkOnboarding();
		return () => controller.abort();
	}, [navigate]);

	useEffect(() => {
		const controller = new AbortController();
		const token = localStorage.getItem("accessToken");
		const headers: HeadersInit = {
			"Content-Type": "application/json",
			...(token ? { Authorization: `Bearer ${token}` } : {}),
		};

		const appendError = (msg: string) => {
			setSectionErrors((prev) => (prev.includes(msg) ? prev : [...prev, msg]));
		};

		setSectionErrors([]);
		setFatalError(null);

		const fetchBirthdays = async () => {
			try {
				setLoadingBirthdays(true);
				const res = await fetch("/api/dashboard/birthdays", {
					signal: controller.signal,
					headers,
				});
				if (!res.ok) throw new Error("Nie udało się pobrać urodzin");
				const data = await res.json();
				setBirthdays(Array.isArray(data) ? data : []);
			} catch (err) {
				if (err instanceof Error && err.name === "AbortError") return;
				appendError("Nie udało się pobrać urodzin");
			} finally {
				if (!controller.signal.aborted) setLoadingBirthdays(false);
			}
		};

		const fetchStats = async () => {
			try {
				setLoadingStats(true);
				const res = await fetch("/api/dashboard/stats", {
					signal: controller.signal,
					headers,
				});
				if (!res.ok) throw new Error("Nie udało się pobrać statystyk");
				const data = await res.json();
				setStats(data ?? null);
			} catch (err) {
				if (err instanceof Error && err.name === "AbortError") return;
				appendError("Nie udało się pobrać statystyk");
			} finally {
				if (!controller.signal.aborted) setLoadingStats(false);
			}
		};

		const fetchContributions = async () => {
			try {
				setLoadingContributions(true);
				const res = await fetch("/api/dashboard/contributions", {
					signal: controller.signal,
					headers,
				});
				if (!res.ok) throw new Error("Nie udało się pobrać statystyk składek");
				const data = await res.json();
				setContributionStats(data ?? null);
			} catch (err) {
				if (err instanceof Error && err.name === "AbortError") return;
				appendError("Nie udało się pobrać statystyk składek");
			} finally {
				if (!controller.signal.aborted) setLoadingContributions(false);
			}
		};

		const fetchNotifs = async () => {
			try {
				setLoadingNotifs(true);
				const res = await fetch("/api/dashboard/notifications?limit=4", {
					signal: controller.signal,
					headers,
				});
				if (!res.ok) throw new Error("Nie udało się pobrać powiadomień");
				const data = await res.json();
				setNotifications(Array.isArray(data) ? data : []);
			} catch (err) {
				if (err instanceof Error && err.name === "AbortError") return;
				appendError("Nie udało się pobrać powiadomień");
			} finally {
				if (!controller.signal.aborted) setLoadingNotifs(false);
			}
		};

		const fetchAttendanceAlert = async () => {
			try {
				setLoadingAttendanceAlert(true);
				const res = await fetch("/api/dashboard/monthly-attendance-alerts", {
					signal: controller.signal,
					headers,
				});
				if (res.status === 404) {
					setAttendanceAlert(null);
					return;
				}
				if (!res.ok) throw new Error("Nie udało się pobrać alertów frekwencji");
				const data = await res.json();
				setAttendanceAlert(data ?? null);
			} catch (err) {
				if (err instanceof Error && err.name === "AbortError") return;
				appendError("Nie udało się pobrać alertów frekwencji");
			} finally {
				if (!controller.signal.aborted) setLoadingAttendanceAlert(false);
			}
		};

		const fetchRecentBadges = async () => {
			try {
				setLoadingBadges(true);
				const res = await fetch("/api/badges/recent?limit=5", {
					signal: controller.signal,
					headers,
				});
				if (!res.ok) throw new Error("Nie udało się pobrać wyróżnień");
				const data = await res.json();
				setRecentBadges(Array.isArray(data?.badges) ? data.badges : []);
			} catch (err) {
				if (err instanceof Error && err.name === "AbortError") return;
			} finally {
				if (!controller.signal.aborted) setLoadingBadges(false);
			}
		};

		Promise.allSettled([
			fetchStats(),
			fetchContributions(),
			fetchNotifs(),
			fetchBirthdays(),
			fetchAttendanceAlert(),
			fetchRecentBadges(),
		]).then((results) => {
			if (controller.signal.aborted) return;
			if (results.every((r) => r.status === "rejected")) {
				setFatalError("Nie udało się załadować danych pulpitu.");
			}
		});

		return () => controller.abort();
	}, []);

	const currentQuestion = pendingQuestions[questionIndex] || null;

	const activeBatchQuestions = useMemo(() => {
		if (!currentQuestion) return [];
		if (!currentQuestion.batch_key) return [currentQuestion];
		return pendingQuestions.filter(
			(q) => q.batch_key === currentQuestion.batch_key,
		);
	}, [currentQuestion, pendingQuestions]);

	const handleSubmitBatch = async () => {
		if (!activeBatchQuestions.length) return;
		setQuestionError(null);

		for (const q of activeBatchQuestions) {
			const val = answersDraft[q.id];
			const empty =
				val === undefined ||
				val === null ||
				(typeof val === "string" && val.trim() === "") ||
				(Array.isArray(val) && val.length === 0);
			if (q.is_required && empty) {
				setQuestionError(
					"Uzupełnij wymagane odpowiedzi przed przejściem dalej.",
				);
				return;
			}
		}

		try {
			setSubmittingQuestion(true);
			const token = localStorage.getItem("accessToken");
			const payload = {
				answers: activeBatchQuestions.map((q) => ({
					questionId: q.id,
					answer: answersDraft[q.id] ?? "",
				})),
			};

			const res = await fetch("/api/followup-questions/answer", {
				method: "POST",
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify(payload),
			});

			if (!res.ok) {
				throw new Error("Nie udało się zapisać odpowiedzi");
			}

			const answeredIds = new Set(activeBatchQuestions.map((q) => q.id));
			const remaining = pendingQuestions.filter((q) => !answeredIds.has(q.id));
			setPendingQuestions(remaining);
			setQuestionIndex(0);
		} catch (err) {
			setQuestionError(
				err instanceof Error ? err.message : "Błąd zapisu odpowiedzi",
			);
		} finally {
			setSubmittingQuestion(false);
		}
	};

	const handleSnoozeBatch = async () => {
		if (!activeBatchQuestions.length) return;
		setQuestionError(null);

		try {
			setSubmittingQuestion(true);
			const token = localStorage.getItem("accessToken");
			const res = await fetch("/api/followup-questions/snooze", {
				method: "POST",
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					questionIds: activeBatchQuestions.map((q) => q.id),
				}),
			});

			if (!res.ok) {
				throw new Error("Nie udało się odłożyć pytania");
			}

			const snoozedIds = new Set(activeBatchQuestions.map((q) => q.id));
			const remaining = pendingQuestions.filter((q) => !snoozedIds.has(q.id));
			setPendingQuestions(remaining);
			setQuestionIndex(0);
		} catch (err) {
			setQuestionError(
				err instanceof Error ? err.message : "Błąd odkładania pytania",
			);
		} finally {
			setSubmittingQuestion(false);
		}
	};

	const getGreeting = useCallback(() => {
		const hour = new Date().getHours();
		if (hour >= 4 && hour < 21) return "Dzień dobry";
		return "Dobry wieczór";
	}, []);

	const isCurrentUserBirthday = useCallback((): boolean => {
		if (!user?.id || !birthdays.length) return false;
		const currentUserId =
			typeof user.id === "string" ? parseInt(user.id, 10) : user.id;
		return birthdays.some((b) => b.id === currentUserId);
	}, [user?.id, birthdays]);

	const getMembershipDuration = useCallback(
		(joinDate: string | null | undefined, isTrial: boolean): string | null => {
			if (!joinDate || isTrial) return null;
			const start = new Date(joinDate);
			if (Number.isNaN(start.getTime())) return null;
			const now = new Date();
			let years = now.getFullYear() - start.getFullYear();
			let months = now.getMonth() - start.getMonth();
			if (months < 0) {
				years--;
				months += 12;
			}
			const days = Math.max(
				0,
				Math.floor((now.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)),
			);
			const plural = (n: number, one: string, few: string, many: string) =>
				n === 1 ? one : n >= 2 && n <= 4 ? few : many;
			if (years > 0) {
				const y = plural(years, "rok", "lata", "lat");
				return months > 0
					? `${years} ${y}, ${months} ${plural(months, "miesiąc", "miesiące", "miesięcy")}`
					: `${years} ${y}`;
			}
			if (months > 0) {
				return `${months} ${plural(months, "miesiąc", "miesiące", "miesięcy")}`;
			}
			return days > 0 ? `${days} dni` : "od dzisiaj!";
		},
		[],
	);

	const getNotificationIcon = useCallback((type: string) => {
		switch (type) {
			case "success":
				return <CheckCircle size={16} color="#2ECC71" />;
			case "warning":
				return <AlertCircle size={16} color="#F5A623" />;
			default:
				return <Bell size={16} color="#4A6FE8" />;
		}
	}, []);

	const roleText = useMemo(
		() => ROLE_MAP[user?.role?.toLowerCase() || ""] || user?.role || "—",
		[user?.role],
	);

	const statusText = useMemo(
		() => STATUS_MAP[user?.status?.toLowerCase() || ""] || user?.status || "—",
		[user?.status],
	);

	const statusColor = useMemo(
		() => STATUS_COLOR_MAP[statusText] || "#6B7280",
		[statusText],
	);

	const membershipDuration = useMemo(
		() => getMembershipDuration(user?.joinDate || null, user?.isTrial || false),
		[user?.joinDate, user?.isTrial, getMembershipDuration],
	);

	const statsData = useMemo(() => {
		if (!stats) return [];
		const baseStats: Stat[] = [
			{
				id: "members",
				label: "Członkowie SM",
				value: stats.members.toString(),
				icon: <Users size={24} />,
				color: "#4A6FE8",
				bgColor: "#EFEBFD",
			},
			...(contributionStats
				? [
						{
							id: "contribution",
							label: `Składka ${contributionStats.currentMonth.monthName} ${contributionStats.currentMonth.year}`,
							value:
								contributionStats.hasContributions === false
									? ""
									: `${contributionStats.currentMonth.amount.toFixed(2)} zł`,
							subtext:
								contributionStats.hasContributions === false
									? "Nie dotyczy"
									: contributionStats.currentMonth.status === "paid"
										? `Opłacona (${contributionStats.currentMonth.monthsPaid} mies.)`
										: contributionStats.summary.overdueMonths > 0
											? `${contributionStats.summary.overdueMonths} mies. zaległości`
											: "Nieopłacona",
							icon:
								contributionStats.hasContributions === false ? (
									<AlertCircle size={24} />
								) : contributionStats.currentMonth.status === "paid" ? (
									<CreditCard size={24} />
								) : (
									<Wallet size={24} />
								),
							color:
								contributionStats.hasContributions === false
									? "#6B7280"
									: contributionStats.currentMonth.status === "paid"
										? "#2ECC71"
										: "#F5A623",
							bgColor:
								contributionStats.hasContributions === false
									? "#F3F4F6"
									: contributionStats.currentMonth.status === "paid"
										? "#ECFDF5"
										: "#FEF9E7",
						},
					]
				: []),
			{
				id: "projects",
				label: "Aktywne projekty",
				value: stats.projects.toString(),
				icon: <FolderKanban size={24} />,
				color: "#2ECC71",
				bgColor: "#ECFDF5",
			},
			{
				id: "attendance",
				label: "Twoja frekwencja",
				subtext: "(na podstawie systemu frekwencji)",
				value: stats.attendance,
				icon: <CalendarCheck size={24} />,
				color: "#10B981",
				bgColor: "#ECFDF5",
			},
		];

		if (stats.newGuides > 0) {
			baseStats.push({
				id: "guides",
				label: "Nowe poradniki",
				value: stats.newGuides.toString(),
				subtext: "aktualizacje",
				icon: <BookOpen size={24} />,
				color: "#17C3B2",
				bgColor: "#F0FDFA",
			});
		}

		if (membershipDuration) {
			baseStats.splice(3, 0, {
				id: "membership",
				label: "Jesteś z nami",
				value: membershipDuration,
				icon: <CalendarCheck size={24} />,
				color: "#4A6FE8",
				bgColor: "#EFEBFD",
			});
		}

		if (birthdays.length > 0) {
			const names = birthdays.map((b) => `${b.first_name} ${b.last_name}`);
			const currentUserHasBirthday = isCurrentUserBirthday();
			baseStats.push({
				id: "birthdays",
				label: currentUserHasBirthday
					? "Wszystkiego najlepszego!"
					: "Dzisiaj urodziny obchodzą",
				value: currentUserHasBirthday ? (
					<strong>Życzymy Ci dużej ilości zadań!</strong>
				) : (
					names.join(", ")
				),
				icon: <Gift size={24} />,
				color: currentUserHasBirthday ? "#FF6B6B" : "#E84AA9",
				bgColor: currentUserHasBirthday ? "#FFF0F0" : "#FDF2F8",
			});
		}
		return baseStats;
	}, [
		stats,
		membershipDuration,
		contributionStats,
		birthdays,
		isCurrentUserBirthday,
	]);

	const handleQuickAction = useCallback(
		(action: QuickAction) => {
			if (action.link) safeNavigate(action.link, navigate);
		},
		[navigate],
	);

	if (checkingOnboarding) {
		return (
			<div
				style={{
					display: "flex",
					justifyContent: "center",
					alignItems: "center",
					height: "100vh",
				}}
			>
				<div
					style={{
						width: "48px",
						height: "48px",
						border: "4px solid #e5e7eb",
						borderTopColor: "#4A6FE8",
						borderRadius: "50%",
						animation: "spin 0.8s linear infinite",
					}}
				/>
			</div>
		);
	}

	if (fatalError) {
		return (
			<div className={styles.dashboard}>
				<div className={styles.error}>
					<AlertCircle size={48} color="#EF4444" />
					<h2>Wystąpił błąd</h2>
					<p>{fatalError}</p>
					<button onClick={() => window.location.reload()}>
						Spróbuj ponownie
					</button>
				</div>
			</div>
		);
	}

	const normalizedRole = user?.role?.toLowerCase();
	const visibleQuickActions = QUICK_ACTIONS.filter(
		(action) => !action.roles || action.roles.includes(normalizedRole || ""),
	);

	return (
		<div className={styles.dashboard}>
			{activeBatchQuestions.length > 0 && (
				<div
					style={{
						position: "fixed",
						inset: 0,
						background: "rgba(17, 24, 39, 0.72)",
						backdropFilter: "blur(4px)",
						zIndex: 9999,
						display: "flex",
						alignItems: "center",
						justifyContent: "center",
						padding: 16,
					}}
				>
					<div
						style={{
							width: "100%",
							maxWidth: 600,
							maxHeight: "88vh",
							overflowY: "auto",
							background: "#fff",
							borderRadius: 16,
							padding: 24,
							boxShadow: "0 20px 50px rgba(0,0,0,0.25)",
						}}
					>
						<div style={{ marginBottom: 16 }}>
							<div style={{ fontSize: 13, color: "#6B7280", fontWeight: 600 }}>
								Odpowiedz na pytanie od:{" "}
								<strong style={{ color: "#111827" }}>
									{activeBatchQuestions[0].author.firstName}{" "}
									{activeBatchQuestions[0].author.lastName}
								</strong>
								{activeBatchQuestions.length > 1 && (
									<span> • Seria ({activeBatchQuestions.length} pytań)</span>
								)}
							</div>
							<h2 style={{ margin: "6px 0 0", fontSize: 20 }}>
								Pytania uzupełniające
							</h2>
						</div>

						{activeBatchQuestions.map((q, idx) => {
							const value = answersDraft[q.id];
							return (
								<div
									key={q.id}
									style={{
										border: "1px solid #E5E7EB",
										borderRadius: 12,
										padding: 16,
										marginBottom: 14,
									}}
								>
									<div style={{ fontWeight: 600, marginBottom: 6 }}>
										{idx + 1}. {q.title || q.body}
									</div>
									{q.title && (
										<p style={{ margin: "0 0 10px", color: "#374151" }}>
											{q.body}
										</p>
									)}

									{q.answer_type === "BOOLEAN" ? (
										<div style={{ display: "flex", gap: 10 }}>
											{["Tak", "Nie"].map((opt) => (
												<button
													key={opt}
													type="button"
													onClick={() =>
														setAnswersDraft((prev) => ({
															...prev,
															[q.id]: opt,
														}))
													}
													style={{
														padding: "8px 14px",
														borderRadius: 8,
														border: "1px solid #D1D5DB",
														background: value === opt ? "#4A6FE8" : "#fff",
														color: value === opt ? "#fff" : "#111827",
														cursor: "pointer",
													}}
												>
													{opt}
												</button>
											))}
										</div>
									) : q.answer_type === "SINGLE_CHOICE" ? (
										<div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
											{q.options.map((opt) => (
												<button
													key={opt}
													type="button"
													onClick={() =>
														setAnswersDraft((prev) => ({
															...prev,
															[q.id]: opt,
														}))
													}
													style={{
														padding: "8px 12px",
														borderRadius: 8,
														border: "1px solid #D1D5DB",
														background: value === opt ? "#4A6FE8" : "#fff",
														color: value === opt ? "#fff" : "#111827",
														cursor: "pointer",
													}}
												>
													{opt}
												</button>
											))}
										</div>
									) : q.answer_type === "MULTI_CHOICE" ? (
										<div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
											{q.options.map((opt) => {
												const list: string[] = Array.isArray(value)
													? value
													: [];
												const active = list.includes(opt);
												return (
													<button
														key={opt}
														type="button"
														onClick={() =>
															setAnswersDraft((prev) => {
																const curr: string[] = Array.isArray(prev[q.id])
																	? prev[q.id]
																	: [];
																const next = active
																	? curr.filter((x) => x !== opt)
																	: [...curr, opt];
																return { ...prev, [q.id]: next };
															})
														}
														style={{
															padding: "8px 12px",
															borderRadius: 8,
															border: "1px solid #D1D5DB",
															background: active ? "#4A6FE8" : "#fff",
															color: active ? "#fff" : "#111827",
															cursor: "pointer",
														}}
													>
														{opt}
													</button>
												);
											})}
										</div>
									) : q.answer_type === "NUMBER" ? (
										<input
											type="number"
											value={value ?? ""}
											onChange={(e) =>
												setAnswersDraft((prev) => ({
													...prev,
													[q.id]: e.target.value,
												}))
											}
											style={{
												width: "100%",
												padding: "10px 12px",
												borderRadius: 8,
												border: "1px solid #D1D5DB",
											}}
										/>
									) : (
										<textarea
											rows={3}
											value={value ?? ""}
											onChange={(e) =>
												setAnswersDraft((prev) => ({
													...prev,
													[q.id]: e.target.value,
												}))
											}
											placeholder="Wpisz odpowiedź..."
											style={{
												width: "100%",
												padding: "10px 12px",
												borderRadius: 8,
												border: "1px solid #D1D5DB",
												resize: "vertical",
											}}
										/>
									)}
								</div>
							);
						})}

						{questionError && (
							<div
								style={{
									color: "#DC2626",
									marginBottom: 12,
									fontSize: 14,
									fontWeight: 500,
								}}
							>
								{questionError}
							</div>
						)}

						<div
							style={{
								display: "flex",
								justifyContent: "space-between",
								gap: 12,
								marginTop: 16,
							}}
						>
							<button
								type="button"
								disabled={submittingQuestion}
								onClick={handleSnoozeBatch}
								style={{
									display: "inline-flex",
									alignItems: "center",
									gap: 6,
									padding: "10px 14px",
									borderRadius: 8,
									border: "1px solid #D1D5DB",
									background: "#F9FAFB",
									color: "#374151",
									cursor: "pointer",
								}}
							>
								<Clock size={16} />
								Pomiń na {activeBatchQuestions[0].snooze_minutes || 20} min
							</button>

							<button
								type="button"
								disabled={submittingQuestion}
								onClick={handleSubmitBatch}
								style={{
									display: "inline-flex",
									alignItems: "center",
									gap: 6,
									padding: "10px 18px",
									borderRadius: 8,
									border: "none",
									background: "#4A6FE8",
									color: "#fff",
									fontWeight: 600,
									cursor: "pointer",
								}}
							>
								<Send size={16} />
								{submittingQuestion ? "Zapisywanie..." : "Zapisz odpowiedź"}
							</button>
						</div>
					</div>
				</div>
			)}

			<div className={styles.welcomeCard}>
				<div className={styles.welcomeCard__content}>
					<img
						src="/assets/images/sm-logo.png"
						alt="Siła Młodych logo"
						className={styles.welcomeCard__logo}
					/>
					<div className={styles.welcomeCard__text}>
						<h1 className={styles.welcomeCard__title}>
							{getGreeting()}, {displayName}!
						</h1>
						<div className={styles.welcomeCard__info}>
							<span className={styles.welcomeCard__role}>{roleText}</span>
							<span className={styles.welcomeCard__divider}>•</span>
							<span className={styles.welcomeCard__team}>
								{userLoading ? (
									<span
										className={styles.skeleton}
										style={{ width: 60, display: "inline-block" }}
									>
										&nbsp;
									</span>
								) : normalizedRole === "admin" || user?.role === "Prezes" ? (
									user?.team || "—"
								) : user?.pillars ? (
									transformPillars(user.pillars)
								) : (
									user?.team || "—"
								)}
							</span>
							<span className={styles.welcomeCard__divider}>•</span>
							<span
								className={styles.welcomeCard__status}
								style={{ color: statusColor }}
							>
								<span
									className={styles.welcomeCard__statusDot}
									style={{ background: statusColor }}
								/>
								{statusText}
							</span>
						</div>
					</div>
				</div>
			</div>

			{!loadingAttendanceAlert &&
				!dismissedAttendanceAlert &&
				attendanceAlert?.hasAlert && (
					<div
						role="alert"
						style={{
							border: "1px solid #F59E0B",
							background: "#FFFBEB",
							borderRadius: 12,
							padding: "14px 18px",
							marginBottom: 16,
							display: "flex",
							justifyContent: "space-between",
							alignItems: "center",
							gap: 12,
						}}
					>
						<div style={{ color: "#92400E" }}>
							<div
								style={{
									display: "flex",
									alignItems: "center",
									gap: 8,
									fontWeight: 700,
								}}
							>
								<AlertCircle size={18} />
								<span>
									UWAGA! Masz {attendanceAlert.absencesCount} nieobecności na
									spotkaniach miesięcznych (z {attendanceAlert.meetingsChecked}{" "}
									ostatnich). Pilnuj się!
								</span>
							</div>
							{attendanceAlert.missedDates.length > 0 && (
								<div style={{ fontSize: 13, marginTop: 4, color: "#78350F" }}>
									Brak obecności: {attendanceAlert.missedDates.join(", ")}
								</div>
							)}
						</div>
						<button
							type="button"
							onClick={() => setDismissedAttendanceAlert(true)}
							style={{
								border: "1px solid #D97706",
								background: "#fff",
								color: "#92400E",
								borderRadius: 8,
								padding: "6px 10px",
								cursor: "pointer",
								fontSize: 13,
								flexShrink: 0,
							}}
						>
							Ukryj
						</button>
					</div>
				)}

			{sectionErrors.length > 0 && (
				<div className={styles.warningBanner} role="status">
					<AlertCircle size={16} />
					<span>
						Część danych nie odświeżyła się: {sectionErrors.join(", ")}.
					</span>
				</div>
			)}

			<div className={styles.stats}>
				{loadingStats || loadingContributions || loadingBirthdays ? (
					<>
						{[1, 2, 3, 4, 5].map((i) => (
							<div key={i} className={styles.statCard}>
								<div
									className={`${styles.skeleton} ${styles.skeletonCircle}`}
									style={{ width: 48, height: 48 }}
								/>
								<div className={styles.statCard__content}>
									<div
										className={styles.skeleton}
										style={{ width: 80, height: 14, marginBottom: 6 }}
									/>
									<div
										className={styles.skeleton}
										style={{ width: 60, height: 24 }}
									/>
								</div>
							</div>
						))}
					</>
				) : (
					statsData.map((stat) => (
						<div key={stat.id} className={styles.statCard}>
							<div
								className={styles.statCard__icon}
								style={{ background: stat.bgColor, color: stat.color }}
							>
								{stat.icon}
							</div>
							<div className={styles.statCard__content}>
								<p className={styles.statCard__label}>{stat.label}</p>
								<div className={styles.statCard__valueWrapper}>
									<span className={styles.statCard__value}>{stat.value}</span>
									{stat.subtext && (
										<span className={styles.statCard__subtext}>
											{stat.subtext}
										</span>
									)}
								</div>
							</div>
						</div>
					))
				)}
			</div>

			<div className={styles.bottomSection}>
				<div className={styles.notifications}>
					<h2 className={styles.sectionTitle}>
						<Bell size={20} />
						Powiadomienia
					</h2>
					<div className={styles.notifications__list}>
						{loadingNotifs ? (
							<>
								{[1, 2, 3].map((i) => (
									<div key={i} className={styles.notification}>
										<div
											className={`${styles.skeleton} ${styles.skeletonCircle}`}
											style={{ width: 32, height: 32 }}
										/>
										<div className={styles.notification__content}>
											<div
												className={styles.skeleton}
												style={{ width: "80%", height: 14 }}
											/>
											<div
												className={styles.skeleton}
												style={{ width: "40%", height: 12 }}
											/>
										</div>
									</div>
								))}
							</>
						) : notifications.length === 0 ? (
							<div className={styles.notifications__empty}>
								<p>Brak nowych powiadomień</p>
							</div>
						) : (
							notifications.map((notification) => (
								<div key={notification.id} className={styles.notification}>
									<div className={styles.notification__icon}>
										{getNotificationIcon(notification.type)}
									</div>
									<div className={styles.notification__content}>
										<p className={styles.notification__message}>
											{notification.message}
										</p>
										<span className={styles.notification__time}>
											{notification.time}
										</span>
									</div>
								</div>
							))
						)}
					</div>
				</div>

				<div className={styles.quickActions}>
					<h2 className={styles.sectionTitle}>Szybkie akcje</h2>
					<div className={styles.quickActions__grid}>
						{visibleQuickActions.map((action) => (
							<button
								key={action.id}
								type="button"
								className={styles.quickAction}
								onClick={() => handleQuickAction(action)}
							>
								<span
									className={styles.quickAction__icon}
									style={{ color: action.color }}
								>
									{action.icon}
								</span>
								<span className={styles.quickAction__label}>
									{action.label}
								</span>
							</button>
						))}
					</div>
				</div>
			</div>
		</div>
	);
}
