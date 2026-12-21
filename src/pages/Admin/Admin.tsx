import React, { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import {
	Users,
	ChevronUp,
	UserCog,
	Crown,
	Shield,
	UserX,
	TrendingUp,
	IdCard,
	Calendar,
	Wrench,
	Power,
	CheckSquare,
	AlertTriangle,
	FolderKanban,
	History,
	ClipboardList,
	MessageSquareQuote,
} from "lucide-react";
import { safeNavigate } from "@/utils/safeNavigation";
import api from "@/api/axios";
import { logger } from "@/utils/logger";
import styles from "./Admin.module.css";
import { SectionLoader } from "./components/SectionLoader";
import { CollapsibleSection } from "./components/CollapsibleSection";
import { FollowupQuestionsSection } from "./sections/FollowupQuestionsSection/FollowupQuestionsSection";
import { EvaluationSurveySection } from "./sections/EvaluationSurveySection/EvaluationSurveySection";
import { OnboardingSection } from "./sections/OnboardingSection/OnboardingSection";
import { FinancesSection } from "./sections/FinancesSection/FinancesSection";
import { MeetingsSection } from "./sections/MeetingsSection/MeetingsSection";
import { BoardSection } from "./sections/BoardSection/BoardSection";
import { RolesSection } from "./sections/RolesSection/RolesSection";
import { TeamsSection } from "./sections/TeamsSection/TeamsSection";
import { AccessSection } from "./sections/AccessSection/AccessSection";
import { TaskStatsSection } from "./sections/TaskStatsSection/TaskStatsSection";
import { CoordinatorOverdueTasksSection } from "./sections/CoordinatorOverdueTasksSection/CoordinatorOverdueTasksSection";
import { AttendanceRankingSection } from "./sections/AttendanceRankingSection/AttendanceRankingSection";
import { TeamAttendanceSection } from "./sections/TeamAttendanceSection/TeamAttendanceSection";
import { StableMembersSection } from "./sections/StableMembersSection/StableMembersSection";
import { InactiveUsersSection } from "./sections/InactiveUsersSection/InactiveUsersSection";
import { ProjectsAndUnassignedSection } from "./sections/ProjectsAndUnassignedSection/ProjectsAndUnassignedSection";
import { SystemLogsSection } from "./sections/SystemLogsSection/SystemLogsSection";

export default function Admin({ title }: { title?: string }) {
	const navigate = useNavigate();
	const [authChecking, setAuthChecking] = useState(true);
	const [currentUser, setCurrentUser] = useState<any>(null);
	const [activeTab, setActiveTab] = useState<string>("followup");
	const [showScrollTop, setShowScrollTop] = useState(false);
	const [maintenance, setMaintenance] = useState(false);
	const [maintenanceLoading, setMaintenanceLoading] = useState(false);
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
			document
				.getElementById(`section-${key}`)
				?.scrollIntoView({ behavior: "smooth", block: "start" });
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
		)
			return;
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
				if (!["admin", "board", "zarząd"].includes(profile.role)) {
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
		if (mainEl) mainEl.scrollTo({ top: 0, behavior: "smooth" });
		else window.scrollTo({ top: 0, behavior: "smooth" });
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
	if (!currentUser || !["admin", "board", "zarząd"].includes(currentUser.role))
		return null;
	const canManage = ["admin", "board", "zarząd"].includes(currentUser.role);

	const navItems = [
		{
			id: "followup",
			label: "Pytania uzupełniające",
			icon: <MessageSquareQuote size={15} />,
		},
		{
			id: "evaluation",
			label: "Ankieta ewaluacyjna",
			icon: <ClipboardList size={15} />,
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
		{
			id: "coordinator-overdue",
			label: "Zaległe (koordynatorzy)",
			icon: <AlertTriangle size={15} />,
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
							className={`${styles.topNav__btn} ${activeTab === item.id ? styles["topNav__btn--active"] : ""}`}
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
								className={`${styles.maintenanceBtn} ${maintenance ? styles["maintenanceBtn--active"] : ""}`}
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
						id="section-evaluation"
						title="Ankieta ewaluacyjna – pytania i statusy"
						subtitle="Włączanie/wyłączanie pytań, kolejność, wymagalność, opcje i ustawienia ankiety"
						icon={<ClipboardList size={19} />}
						isOpen={!!openSections.evaluation}
						hasLoaded={!!loadedSections.evaluation}
						onToggle={() => toggleSection("evaluation")}
					>
						<EvaluationSurveySection
							isOpen={!!openSections.evaluation}
							onLoaded={() => markLoaded("evaluation")}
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
						hasLoaded={!!loadedSections.revenue}
						onToggle={() => toggleSection("revenue")}
					>
						<FinancesSection
							isOpen={!!openSections.revenue}
							onLoaded={() => markLoaded("revenue")}
						/>
					</CollapsibleSection>
					<CollapsibleSection
						id="section-meetings"
						title="Spotkania w SM"
						subtitle="Statystyki spotkań i aktywności"
						icon={<Calendar size={19} />}
						isOpen={!!openSections.meetings}
						hasLoaded={!!loadedSections.meetings}
						onToggle={() => toggleSection("meetings")}
					>
						<MeetingsSection
							isOpen={!!openSections.meetings}
							onLoaded={() => markLoaded("meetings")}
						/>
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
						<TaskStatsSection
							isOpen={!!openSections["tasks-stats"]}
							onLoaded={() => markLoaded("tasks-stats")}
						/>
					</CollapsibleSection>
					<CollapsibleSection
						id="section-coordinator-overdue"
						title="Zadania po terminie – zlecone przez koordynatorów"
						subtitle="Zadania przydzielone członkom przez koordynatorów, które nie zostały ukończone w terminie"
						icon={<AlertTriangle size={19} />}
						isOpen={!!openSections["coordinator-overdue"]}
						hasLoaded={!!loadedSections["coordinator-overdue"]}
						onToggle={() => toggleSection("coordinator-overdue")}
					>
						<CoordinatorOverdueTasksSection
							isOpen={!!openSections["coordinator-overdue"]}
							onLoaded={() => markLoaded("coordinator-overdue")}
							canManage={canManage}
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
						hasLoaded={!!loadedSections["team-attendance"]}
						onToggle={() => toggleSection("team-attendance")}
					>
						<TeamAttendanceSection
							isOpen={!!openSections["team-attendance"]}
							onLoaded={() => markLoaded("team-attendance")}
						/>
					</CollapsibleSection>
					<CollapsibleSection
						id="section-stable-members"
						title="Stali członkowie"
						subtitle="Zestawienie stałych członków organizacji"
						icon={<IdCard size={19} />}
						isOpen={!!openSections["stable-members"]}
						hasLoaded={!!loadedSections["stable-members"]}
						onToggle={() => toggleSection("stable-members")}
					>
						<StableMembersSection
							isOpen={!!openSections["stable-members"]}
							onLoaded={() => markLoaded("stable-members")}
						/>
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
						<ProjectsAndUnassignedSection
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
						<SystemLogsSection
							isOpen={!!openSections.logs}
							onLoaded={() => markLoaded("logs")}
						/>
					</CollapsibleSection>
				</div>
			</div>

			<button
				type="button"
				className={`${styles.scrollTopBtn} ${showScrollTop ? styles["scrollTopBtn--visible"] : ""}`}
				onClick={scrollToTop}
				aria-label="Powrót na górę"
			>
				<ChevronUp size={22} />
			</button>
		</div>
	);
}
