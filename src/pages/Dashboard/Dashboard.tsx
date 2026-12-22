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
	tone: "primary" | "success" | "warning" | "accent";
	link?: string;
	roles?: string[];
};

type StatTone =
	| "primary"
	| "success"
	| "warning"
	| "muted"
	| "accent"
	| "alert";

type Stat = {
	id: string;
	label: string;
	value: string | React.ReactNode;
	subtext?: string;
	icon: React.ReactNode;
	tone: StatTone;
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

type AnswerDraftValue = string | string[];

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
		tone: "primary",
		link: "/projects",
		roles: ["member", "board"],
	},
	{
		id: "add-project",
		label: "Dodaj projekt",
		icon: <Plus size={18} />,
		tone: "primary",
		link: "/projects",
		roles: ["admin", "coordinator", "board", "prezes"],
	},
	{
		id: "leave-request",
		label: "Zgłoś urlop",
		icon: <CalendarPlus size={18} />,
		tone: "success",
		link: "/leave/",
		roles: ["admin", "coordinator", "member", "board", "prezes"],
	},
	{
		id: "search-member",
		label: "Wyszukaj członka",
		icon: <Search size={18} />,
		tone: "warning",
		link: "/members",
		roles: ["admin", "coordinator", "member", "board", "prezes"],
	},
	{
		id: "browse-guides",
		label: "Przeglądaj poradniki",
		icon: <BookMarked size={18} />,
		tone: "accent",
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

const STATUS_MODIFIER_MAP: Record<string, string> = {
	Aktywny: styles["status--active"],
	Urlop: styles["status--vacation"],
	"Okres próbny": styles["status--trial"],
};

function transformPillars(pillars: unknown): string {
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
}

function formatMembershipDuration(
	joinDate: string | null | undefined,
	isTrial: boolean,
): string | null {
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
	return days > 0 ? `${days} dni` : "od dzisiaj";
}

function getGreeting(): string {
	const hour = new Date().getHours();
	return hour >= 4 && hour < 21 ? "Dzień dobry" : "Dobry wieczór";
}

export default function Dashboard() {
	const navigate = useNavigate();
	const { user, loading: userLoading } = useUser();

	const displayName = user?.firstName || "Użytkowniku";
	const [checkingOnboarding, setCheckingOnboarding] = useState(true);
	const [fatalError, setFatalError] = useState<string | null>(null);
	const [sectionErrors, setSectionErrors] = useState<string[]>([]);

	const [stats, setStats] = useState<DashboardStats | null>(null);
	const [notifications, setNotifications] = useState<Notification[]>([]);
	const [contributionStats, setContributionStats] =
		useState<ContributionStats | null>(null);
	const [attendanceAlert, setAttendanceAlert] =
		useState<MonthlyAttendanceAlertResponse | null>(null);
	const [birthdays, setBirthdays] = useState<Birthday[]>([]);

	const [loadingStats, setLoadingStats] = useState(true);
	const [loadingNotifs, setLoadingNotifs] = useState(true);
	const [loadingContributions, setLoadingContributions] = useState(true);
	const [loadingAttendanceAlert, setLoadingAttendanceAlert] = useState(true);
	const [loadingBirthdays, setLoadingBirthdays] = useState(true);
	const [dismissedAttendanceAlert, setDismissedAttendanceAlert] =
		useState(false);

	const [pendingQuestions, setPendingQuestions] = useState<FollowUpQuestion[]>(
		[],
	);
	const [questionIndex, setQuestionIndex] = useState(0);
	const [answersDraft, setAnswersDraft] = useState<
		Record<number, AnswerDraftValue>
	>({});
	const [submittingQuestion, setSubmittingQuestion] = useState(false);
	const [questionError, setQuestionError] = useState<string | null>(null);

	useEffect(() => {
		const controller = new AbortController();

		const checkOnboarding = async () => {
			try {
				const token = localStorage.getItem("accessToken");
				if (!token) {
					setCheckingOnboarding(false);
					return;
				}

				const cachedStatus = localStorage.getItem("onboardingCompleted");
				const cachedData = localStorage.getItem("onboardingData");
				const headers = {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				};

				if (!(cachedStatus === "true" && cachedData)) {
					const response = await fetch("/api/auth/onboarding-status", {
						signal: controller.signal,
						headers,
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
					headers,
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

		const loadSection = async <T,>(
			url: string,
			errorMessage: string,
			setLoading: (v: boolean) => void,
			onSuccess: (data: T) => void,
			options?: { allow404?: boolean },
		) => {
			try {
				setLoading(true);
				const res = await fetch(url, { signal: controller.signal, headers });
				if (options?.allow404 && res.status === 404) {
					onSuccess(null as T);
					return;
				}
				if (!res.ok) throw new Error(errorMessage);
				const data = (await res.json()) as T;
				onSuccess(data);
			} catch (err) {
				if (err instanceof Error && err.name === "AbortError") return;
				appendError(errorMessage);
				throw err;
			} finally {
				if (!controller.signal.aborted) setLoading(false);
			}
		};

		Promise.allSettled([
			loadSection<DashboardStats | null>(
				"/api/dashboard/stats",
				"Nie udało się pobrać statystyk",
				setLoadingStats,
				(data) => setStats(data ?? null),
			),
			loadSection<ContributionStats | null>(
				"/api/dashboard/contributions",
				"Nie udało się pobrać statystyk składek",
				setLoadingContributions,
				(data) => setContributionStats(data ?? null),
			),
			loadSection<Notification[]>(
				"/api/dashboard/notifications?limit=4",
				"Nie udało się pobrać powiadomień",
				setLoadingNotifs,
				(data) => setNotifications(Array.isArray(data) ? data : []),
			),
			loadSection<Birthday[]>(
				"/api/dashboard/birthdays",
				"Nie udało się pobrać urodzin",
				setLoadingBirthdays,
				(data) => setBirthdays(Array.isArray(data) ? data : []),
			),
			loadSection<MonthlyAttendanceAlertResponse | null>(
				"/api/dashboard/monthly-attendance-alerts",
				"Nie udało się pobrać alertów frekwencji",
				setLoadingAttendanceAlert,
				(data) => setAttendanceAlert(data ?? null),
				{ allow404: true },
			),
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
			const res = await fetch("/api/followup-questions/answer", {
				method: "POST",
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					answers: activeBatchQuestions.map((q) => ({
						questionId: q.id,
						answer: answersDraft[q.id] ?? "",
					})),
				}),
			});

			if (!res.ok) {
				throw new Error("Nie udało się zapisać odpowiedzi");
			}

			const answeredIds = new Set(activeBatchQuestions.map((q) => q.id));
			setPendingQuestions((prev) => prev.filter((q) => !answeredIds.has(q.id)));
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
			setPendingQuestions((prev) => prev.filter((q) => !snoozedIds.has(q.id)));
			setQuestionIndex(0);
		} catch (err) {
			setQuestionError(
				err instanceof Error ? err.message : "Błąd odkładania pytania",
			);
		} finally {
			setSubmittingQuestion(false);
		}
	};

	const isCurrentUserBirthday = useCallback((): boolean => {
		if (!user?.id || !birthdays.length) return false;
		const currentUserId =
			typeof user.id === "string" ? parseInt(user.id, 10) : user.id;
		return birthdays.some((b) => b.id === currentUserId);
	}, [user?.id, birthdays]);

	const getNotificationIcon = useCallback((type: Notification["type"]) => {
		switch (type) {
			case "success":
				return <CheckCircle size={16} aria-hidden="true" />;
			case "warning":
				return <AlertCircle size={16} aria-hidden="true" />;
			default:
				return <Bell size={16} aria-hidden="true" />;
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

	const statusClass =
		STATUS_MODIFIER_MAP[statusText] || styles["status--muted"];

	const membershipDuration = useMemo(
		() =>
			formatMembershipDuration(user?.joinDate || null, user?.isTrial || false),
		[user?.joinDate, user?.isTrial],
	);

	const statsData = useMemo(() => {
		if (!stats) return [];
		const baseStats: Stat[] = [
			{
				id: "members",
				label: "Członkowie SM",
				value: stats.members.toString(),
				icon: <Users size={22} aria-hidden="true" />,
				tone: "primary",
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
									<AlertCircle size={22} aria-hidden="true" />
								) : contributionStats.currentMonth.status === "paid" ? (
									<CreditCard size={22} aria-hidden="true" />
								) : (
									<Wallet size={22} aria-hidden="true" />
								),
							tone:
								contributionStats.hasContributions === false
									? ("muted" as const)
									: contributionStats.currentMonth.status === "paid"
										? ("success" as const)
										: ("warning" as const),
						},
					]
				: []),
			{
				id: "projects",
				label: "Aktywne projekty",
				value: stats.projects.toString(),
				icon: <FolderKanban size={22} aria-hidden="true" />,
				tone: "success",
			},
			{
				id: "attendance",
				label: "Twoja frekwencja",
				subtext: "(na podstawie systemu frekwencji)",
				value: stats.attendance,
				icon: <CalendarCheck size={22} aria-hidden="true" />,
				tone: "success",
			},
		];

		if (stats.newGuides > 0) {
			baseStats.push({
				id: "guides",
				label: "Nowe poradniki",
				value: stats.newGuides.toString(),
				subtext: "aktualizacje",
				icon: <BookOpen size={22} aria-hidden="true" />,
				tone: "primary",
			});
		}

		if (membershipDuration) {
			baseStats.splice(3, 0, {
				id: "membership",
				label: "Jesteś z nami",
				value: membershipDuration,
				icon: <CalendarCheck size={22} aria-hidden="true" />,
				tone: "primary",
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
				icon: <Gift size={22} aria-hidden="true" />,
				tone: currentUserHasBirthday ? "alert" : "accent",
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
			<div className={styles.loadingScreen} role="status" aria-live="polite">
				<div className={styles.spinner} />
				<span className={styles.srOnly}>Ładowanie pulpitu…</span>
			</div>
		);
	}

	if (fatalError) {
		return (
			<div className={styles.dashboard}>
				<div className={styles.error}>
					<AlertCircle size={40} aria-hidden="true" />
					<h2>Wystąpił błąd</h2>
					<p>{fatalError}</p>
					<button
						type="button"
						className={styles.primaryBtn}
						onClick={() => window.location.reload()}
					>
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
					className={styles.modalBackdrop}
					role="dialog"
					aria-modal="true"
					aria-labelledby="followup-modal-title"
				>
					<div className={styles.modalCard}>
						<header className={styles.modalHeader}>
							<p className={styles.modalMeta}>
								Pytanie od:{" "}
								<strong>
									{activeBatchQuestions[0].author.firstName}{" "}
									{activeBatchQuestions[0].author.lastName}
								</strong>
								{activeBatchQuestions.length > 1 && (
									<span> · seria ({activeBatchQuestions.length})</span>
								)}
							</p>
							<h2 id="followup-modal-title" className={styles.modalTitle}>
								Pytania uzupełniające
							</h2>
						</header>

						<div className={styles.modalBody}>
							{activeBatchQuestions.map((q, idx) => {
								const value = answersDraft[q.id];
								return (
									<fieldset key={q.id} className={styles.questionBox}>
										<legend className={styles.questionLabel}>
											{idx + 1}. {q.title || q.body}
										</legend>
										{q.title && <p className={styles.questionDesc}>{q.body}</p>}

										{q.answer_type === "BOOLEAN" ? (
											<div className={styles.optionGroup}>
												{["Tak", "Nie"].map((opt) => (
													<button
														key={opt}
														type="button"
														aria-pressed={value === opt}
														className={`${styles.optionBtn} ${
															value === opt ? styles["optionBtn--active"] : ""
														}`}
														onClick={() =>
															setAnswersDraft((prev) => ({
																...prev,
																[q.id]: opt,
															}))
														}
													>
														{opt}
													</button>
												))}
											</div>
										) : q.answer_type === "SINGLE_CHOICE" ? (
											<div className={styles.optionGroup}>
												{q.options.map((opt) => (
													<button
														key={opt}
														type="button"
														aria-pressed={value === opt}
														className={`${styles.optionBtn} ${
															value === opt ? styles["optionBtn--active"] : ""
														}`}
														onClick={() =>
															setAnswersDraft((prev) => ({
																...prev,
																[q.id]: opt,
															}))
														}
													>
														{opt}
													</button>
												))}
											</div>
										) : q.answer_type === "MULTI_CHOICE" ? (
											<div className={styles.optionGroup}>
												{q.options.map((opt) => {
													const list = Array.isArray(value) ? value : [];
													const active = list.includes(opt);
													return (
														<button
															key={opt}
															type="button"
															aria-pressed={active}
															className={`${styles.optionBtn} ${
																active ? styles["optionBtn--active"] : ""
															}`}
															onClick={() =>
																setAnswersDraft((prev) => {
																	const raw = prev[q.id];
																	const curr: string[] = Array.isArray(raw)
																		? raw
																		: [];
																	const next: string[] = active
																		? curr.filter((item) => item !== opt)
																		: [...curr, opt];
																	return { ...prev, [q.id]: next };
																})
															}
														>
															{opt}
														</button>
													);
												})}
											</div>
										) : q.answer_type === "NUMBER" ? (
											<input
												type="number"
												className={styles.fieldInput}
												value={typeof value === "string" ? value : ""}
												onChange={(e) =>
													setAnswersDraft((prev) => ({
														...prev,
														[q.id]: e.target.value,
													}))
												}
											/>
										) : (
											<textarea
												rows={3}
												className={styles.fieldTextarea}
												value={typeof value === "string" ? value : ""}
												onChange={(e) =>
													setAnswersDraft((prev) => ({
														...prev,
														[q.id]: e.target.value,
													}))
												}
												placeholder="Wpisz odpowiedź…"
											/>
										)}
									</fieldset>
								);
							})}
						</div>

						{questionError && (
							<p className={styles.modalError} role="alert">
								{questionError}
							</p>
						)}

						<footer className={styles.modalFooter}>
							<button
								type="button"
								className={styles.secondaryBtn}
								disabled={submittingQuestion}
								onClick={handleSnoozeBatch}
							>
								<Clock size={16} aria-hidden="true" />
								Pomiń na {activeBatchQuestions[0].snooze_minutes || 20} min
							</button>

							<button
								type="button"
								className={styles.primaryBtn}
								disabled={submittingQuestion}
								onClick={handleSubmitBatch}
							>
								<Send size={16} aria-hidden="true" />
								{submittingQuestion ? "Zapisywanie…" : "Zapisz odpowiedź"}
							</button>
						</footer>
					</div>
				</div>
			)}

			<section className={styles.welcomeCard} aria-label="Powitanie">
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
							<span className={styles.welcomeCard__divider} aria-hidden="true">
								·
							</span>
							<span className={styles.welcomeCard__team}>
								{userLoading ? (
									<span
										className={`${styles.skeleton} ${styles["skeleton--inline"]}`}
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
							<span className={styles.welcomeCard__divider} aria-hidden="true">
								·
							</span>
							<span className={`${styles.welcomeCard__status} ${statusClass}`}>
								<span className={styles.welcomeCard__statusDot} />
								{statusText}
							</span>
						</div>
					</div>
				</div>
			</section>

			{!loadingAttendanceAlert &&
				!dismissedAttendanceAlert &&
				attendanceAlert?.hasAlert && (
					<div className={styles.alertBanner} role="alert">
						<div className={styles.alertBanner__body}>
							<div className={styles.alertBanner__title}>
								<AlertCircle size={18} aria-hidden="true" />
								<span>
									Masz {attendanceAlert.absencesCount} nieobecności na
									spotkaniach miesięcznych (z {attendanceAlert.meetingsChecked}{" "}
									ostatnich).
								</span>
							</div>
							{attendanceAlert.missedDates.length > 0 && (
								<p className={styles.alertBanner__dates}>
									Brak obecności: {attendanceAlert.missedDates.join(", ")}
								</p>
							)}
						</div>
						<button
							type="button"
							className={styles.alertBanner__dismiss}
							onClick={() => setDismissedAttendanceAlert(true)}
						>
							Ukryj
						</button>
					</div>
				)}

			{sectionErrors.length > 0 && (
				<div className={styles.warningBanner} role="status">
					<AlertCircle size={16} aria-hidden="true" />
					<span>
						Część danych nie odświeżyła się: {sectionErrors.join(", ")}.
					</span>
				</div>
			)}

			<section className={styles.stats} aria-label="Podsumowanie">
				{loadingStats || loadingContributions || loadingBirthdays ? (
					<>
						{[1, 2, 3, 4, 5].map((i) => (
							<div key={i} className={styles.statCard}>
								<div
									className={`${styles.skeleton} ${styles.skeletonCircle}`}
								/>
								<div className={styles.statCard__content}>
									<div
										className={`${styles.skeleton} ${styles["skeleton--label"]}`}
									/>
									<div
										className={`${styles.skeleton} ${styles["skeleton--value"]}`}
									/>
								</div>
							</div>
						))}
					</>
				) : (
					statsData.map((stat) => (
						<article key={stat.id} className={styles.statCard}>
							<div
								className={`${styles.statCard__icon} ${
									styles[`tone--${stat.tone}`]
								}`}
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
						</article>
					))
				)}
			</section>

			<div className={styles.bottomSection}>
				<section className={styles.notifications} aria-label="Powiadomienia">
					<h2 className={styles.sectionTitle}>
						<Bell size={19} aria-hidden="true" />
						Powiadomienia
					</h2>
					<div className={styles.notifications__list}>
						{loadingNotifs ? (
							<>
								{[1, 2, 3].map((i) => (
									<div key={i} className={styles.notification}>
										<div
											className={`${styles.skeleton} ${styles.skeletonCircleSm}`}
										/>
										<div className={styles.notification__content}>
											<div
												className={`${styles.skeleton} ${styles["skeleton--lineWide"]}`}
											/>
											<div
												className={`${styles.skeleton} ${styles["skeleton--lineNarrow"]}`}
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
									<div
										className={`${styles.notification__icon} ${
											styles[`notif--${notification.type}`]
										}`}
									>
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
				</section>

				<section className={styles.quickActions} aria-label="Szybkie akcje">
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
									className={`${styles.quickAction__icon} ${
										styles[`actionTone--${action.tone}`]
									}`}
								>
									{action.icon}
								</span>
								<span className={styles.quickAction__label}>
									{action.label}
								</span>
							</button>
						))}
					</div>
				</section>
			</div>
		</div>
	);
}
