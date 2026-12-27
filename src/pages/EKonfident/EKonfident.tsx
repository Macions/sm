import React, { useState, useEffect, useCallback, useMemo } from "react";
import { toast } from "react-hot-toast";
import {
	ShieldAlert,
	Plus,
	Search,
	X,
	Users,
	UserCheck,
	PhoneCall,
	Gavel,
	Calendar,
	Clock,
	CheckCircle2,
	FileText,
	Eye,
	EyeOff,
	Send,
	UserPlus,
	Trash2,
	MessageSquare,
	Scale,
	Filter,
	ChevronRight,
} from "lucide-react";
import { logger } from "@/utils/logger";
import styles from "./EKonfident.module.css";

type CaseStage =
	| "submitted"
	| "triage"
	| "contact_attempt"
	| "hearing_scheduled"
	| "deliberation"
	| "decided"
	| "closed";

type CaseCategory =
	| "ethics"
	| "conflict"
	| "statute_breach"
	| "conduct"
	| "other";

type DecisionType =
	| "dismissed"
	| "warning"
	| "reprimand"
	| "suspension"
	| "expulsion"
	| "mediation"
	| "other";

type TimelineEventType =
	| "submitted"
	| "assigned"
	| "stage_changed"
	| "contact_attempt"
	| "hearing_held"
	| "info_requested"
	| "decision"
	| "note";

interface MemberOption {
	id: string;
	name: string;
	role?: string;
}

interface CourtMember {
	userId: string;
	name: string;
	roleInPanel: "Przewodniczący" | "Członek składu" | "Protokolant";
	assignedAt: string;
}

interface CaseEvent {
	id: string;
	type: TimelineEventType;
	title: string;
	description: string;
	createdAt: string;
	actorName: string;
	visibleToReporter: boolean;
	meta?: {
		channel?: "telefon" | "e-mail" | "komunikator" | "spotkanie";
		outcome?: "odebrano" | "brak odpowiedzi" | "wiadomość wysłana" | "umówiono";
		hearingDate?: string;
		attendance?: string;
		decisionType?: DecisionType;
	};
}

interface CourtCase {
	id: string;
	caseNumber: string;
	title: string;
	category: CaseCategory;
	description: string;
	involvedParties?: string;
	evidenceSummary?: string;
	isAnonymousToMembers: boolean;
	contactChannel: "e-mail" | "telefon" | "komunikator";
	contactDetails?: string;
	stage: CaseStage;
	createdAt: string;
	updatedAt: string;
	reporterId: string;
	reporterName: string;
	courtMembers: CourtMember[];
	hearingHeld: boolean;
	hearingDate?: string;
	decisionType?: DecisionType;
	decisionSummary?: string;
	decidedAt?: string;
	events: CaseEvent[];
}

interface CurrentUser {
	id: string;
	name: string;
	role: string;
	isCourtMember?: boolean;
}

const STORAGE_KEY_CASES = "ekonfident_cases_v1";
const STORAGE_KEY_PANEL = "ekonfident_court_members_v1";

const STAGE_ORDER: CaseStage[] = [
	"submitted",
	"triage",
	"contact_attempt",
	"hearing_scheduled",
	"deliberation",
	"decided",
	"closed",
];

const STAGE_LABELS: Record<CaseStage, string> = {
	submitted: "Zgłoszony",
	triage: "Wstępna analiza",
	contact_attempt: "Kontakt z wnioskodawcą",
	hearing_scheduled: "Posiedzenie / Zebranie",
	deliberation: "Narada składu",
	decided: "Wydano decyzję",
	closed: "Zamknięty",
};

const CATEGORY_LABELS: Record<CaseCategory, string> = {
	ethics: "Kwestie etyczne",
	conflict: "Konflikt interpersonalny",
	statute_breach: "Naruszenie regulaminu / statutu",
	conduct: "Zachowanie w zespole / wydarzeniach",
	other: "Inne",
};

const DECISION_LABELS: Record<DecisionType, string> = {
	dismissed: "Oddalenie wniosku",
	warning: "Upomnienie",
	reprimand: "Nagana",
	suspension: "Zawieszenie w prawach",
	expulsion: "Wykluczenie",
	mediation: "Skierowanie do mediacji",
	other: "Inna decyzja",
};

const EVENT_LABELS: Record<TimelineEventType, string> = {
	submitted: "Złożenie wniosku",
	assigned: "Skład sądu",
	stage_changed: "Zmiana etapu",
	contact_attempt: "Próba kontaktu",
	hearing_held: "Zebranie Sądu Koleżeńskiego",
	info_requested: "Prośba o szczegóły",
	decision: "Decyzja Sądu Koleżeńskiego",
	note: "Notatka",
};

const hasElevatedAccess = (user: CurrentUser): boolean =>
	Boolean(user.isCourtMember) ||
	["admin", "board", "Prezes", "Wiceprezes", "court", "ombudsman"].includes(
		user.role,
	);

const formatDateTime = (iso?: string): string => {
	if (!iso) return "—";
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return iso;
	return d.toLocaleDateString("pl-PL", {
		day: "2-digit",
		month: "short",
		year: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	});
};

const makeCaseNumber = (count: number): string => {
	const year = new Date().getFullYear();
	return `SK/${year}/${String(count + 1).padStart(3, "0")}`;
};

export default function EKonfident() {
	const [currentUser, setCurrentUser] = useState<CurrentUser>({
		id: "",
		name: "Użytkownik",
		role: "member",
		isCourtMember: false,
	});
	const [members, setMembers] = useState<MemberOption[]>([]);
	const [courtRosterIds, setCourtRosterIds] = useState<string[]>([]);
	const [cases, setCases] = useState<CourtCase[]>([]);
	const [loading, setLoading] = useState(true);

	const [activeTab, setActiveTab] = useState<"all" | "mine" | "court_panel">(
		"all",
	);
	const [stageFilter, setStageFilter] = useState<string>("all");
	const [search, setSearch] = useState("");

	const [isSubmitOpen, setIsSubmitOpen] = useState(false);
	const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);

	// Formularz prostego zgłoszenia
	const [title, setTitle] = useState("");
	const [category, setCategory] = useState<CaseCategory>("ethics");
	const [description, setDescription] = useState("");
	const [involvedParties, setInvolvedParties] = useState("");
	const [evidenceSummary, setEvidenceSummary] = useState("");
	const [isAnonymousToMembers, setIsAnonymousToMembers] = useState(false);
	const [contactChannel, setContactChannel] = useState<
		"e-mail" | "telefon" | "komunikator"
	>("e-mail");
	const [contactDetails, setContactDetails] = useState("");
	const [submitting, setSubmitting] = useState(false);

	// Akcje w panelu obsługi sprawy
	const [assignUserId, setAssignUserId] = useState("");
	const [assignRole, setAssignRole] =
		useState<CourtMember["roleInPanel"]>("Członek składu");

	const [contactChannelEvent, setContactChannelEvent] = useState<
		"telefon" | "e-mail" | "komunikator" | "spotkanie"
	>("telefon");
	const [contactOutcome, setContactOutcome] = useState<
		"odebrano" | "brak odpowiedzi" | "wiadomość wysłana" | "umówiono"
	>("brak odpowiedzi");
	const [contactNote, setContactNote] = useState("");

	const [hearingDate, setHearingDate] = useState("");
	const [hearingAttendance, setHearingAttendance] = useState("");
	const [hearingSummary, setHearingSummary] = useState("");

	const [decisionType, setDecisionType] = useState<DecisionType>("warning");
	const [decisionSummary, setDecisionSummary] = useState("");

	const [customEventType, setCustomEventType] =
		useState<TimelineEventType>("info_requested");
	const [customEventTitle, setCustomEventTitle] = useState("");
	const [customEventDesc, setCustomEventDesc] = useState("");
	const [customEventVisible, setCustomEventVisible] = useState(true);

	const [rosterPickerId, setRosterPickerId] = useState("");

	const canManageCourt = hasElevatedAccess(currentUser);

	const persistLocal = useCallback(
		(nextCases: CourtCase[], nextRoster?: string[]) => {
			try {
				localStorage.setItem(STORAGE_KEY_CASES, JSON.stringify(nextCases));
				if (nextRoster) {
					localStorage.setItem(STORAGE_KEY_PANEL, JSON.stringify(nextRoster));
				}
			} catch {
				// ignoruj błędy storage
			}
		},
		[],
	);

	const loadInitial = useCallback(async () => {
		try {
			setLoading(true);
			const token = localStorage.getItem("accessToken");
			const headers: HeadersInit = token
				? { Authorization: `Bearer ${token}` }
				: {};

			let resolvedUser: CurrentUser = {
				id: "local-user",
				name: "Użytkownik",
				role: "member",
				isCourtMember: false,
			};

			const profileRes = await fetch("/api/profile", { headers });
			if (profileRes.ok) {
				const u = await profileRes.json();
				resolvedUser = {
					id: String(u.id ?? ""),
					name:
						`${u.firstName || ""} ${u.lastName || ""}`.trim() ||
						u.email ||
						"Użytkownik",
					role: u.role || "member",
					isCourtMember: Boolean(u.isCourtMember || u.is_court_member),
				};
			}
			setCurrentUser(resolvedUser);

			let loadedMembers: MemberOption[] = [];
			const membersRes = await fetch("/api/members", { headers });
			if (membersRes.ok) {
				const mData = await membersRes.json();
				loadedMembers = (Array.isArray(mData) ? mData : []).map((m: any) => ({
					id: String(m.id ?? ""),
					name:
						`${m.first_name || ""} ${m.last_name || ""}`.trim() ||
						m.email ||
						"Członek",
					role: m.role,
				}));
			}
			setMembers(loadedMembers);

			// Roster Sądu Koleżeńskiego
			let roster: string[] = [];
			try {
				const savedRoster = localStorage.getItem(STORAGE_KEY_PANEL);
				if (savedRoster) roster = JSON.parse(savedRoster);
			} catch {
				roster = [];
			}
			const rosterRes = await fetch("/api/court/members", { headers });
			if (rosterRes.ok) {
				const rData = await rosterRes.json();
				if (Array.isArray(rData)) {
					roster = rData.map((x: any) => String(x.userId ?? x.id ?? x));
				}
			}
			if (roster.length === 0 && loadedMembers.length > 0) {
				roster = loadedMembers.slice(0, 2).map((m) => m.id);
			}
			if (
				resolvedUser.id &&
				resolvedUser.isCourtMember &&
				!roster.includes(resolvedUser.id)
			) {
				roster = [...roster, resolvedUser.id];
			}
			setCourtRosterIds(roster);

			// Wnioski
			let loadedCases: CourtCase[] = [];
			const casesRes = await fetch("/api/court/cases", { headers });
			if (casesRes.ok) {
				const cData = await casesRes.json();
				if (Array.isArray(cData)) loadedCases = cData;
			} else {
				try {
					const savedCases = localStorage.getItem(STORAGE_KEY_CASES);
					if (savedCases) loadedCases = JSON.parse(savedCases);
				} catch {
					loadedCases = [];
				}
			}

			setCases(loadedCases);
			if (loadedCases.length > 0) {
				setSelectedCaseId((prev) => prev ?? loadedCases[0].id);
			}
		} catch (err) {
			logger.error("Błąd ładowania eKonfident:", err);
			toast.error("Nie udało się wczytać danych eKonfident");
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		loadInitial();
	}, [loadInitial]);

	const selectedCase = useMemo(
		() => cases.find((c) => c.id === selectedCaseId) || null,
		[cases, selectedCaseId],
	);

	const visibleCases = useMemo(() => {
		const q = search.trim().toLowerCase();
		return cases.filter((item) => {
			const isReporter = String(item.reporterId) === String(currentUser.id);
			const isAssigned = item.courtMembers.some(
				(m) => String(m.userId) === String(currentUser.id),
			);

			if (!canManageCourt && !isReporter && !isAssigned) {
				return false;
			}
			if (activeTab === "mine" && !isReporter) {
				return false;
			}
			if (stageFilter !== "all" && item.stage !== stageFilter) {
				return false;
			}
			if (!q) return true;
			return (
				item.caseNumber.toLowerCase().includes(q) ||
				item.title.toLowerCase().includes(q) ||
				item.description.toLowerCase().includes(q) ||
				CATEGORY_LABELS[item.category].toLowerCase().includes(q) ||
				item.courtMembers.some((m) => m.name.toLowerCase().includes(q))
			);
		});
	}, [cases, currentUser.id, canManageCourt, activeTab, stageFilter, search]);

	const stats = useMemo(() => {
		const total = cases.length;
		const active = cases.filter(
			(c) => c.stage !== "decided" && c.stage !== "closed",
		).length;
		const hearings = cases.filter((c) => c.hearingHeld).length;
		const decided = cases.filter((c) => c.stage === "decided").length;
		return { total, active, hearings, decided };
	}, [cases]);

	const syncCaseToApi = async (updated: CourtCase) => {
		try {
			const token = localStorage.getItem("accessToken");
			await fetch(`/api/court/cases/${updated.id}`, {
				method: "PUT",
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify(updated),
			});
		} catch {
			// fallback lokalny
		}
	};

	const updateCase = useCallback(
		async (
			caseId: string,
			updater: (prev: CourtCase) => CourtCase,
			toastMsg?: string,
		) => {
			let updatedItem: CourtCase | null = null;
			setCases((prev) => {
				const next = prev.map((c) => {
					if (c.id !== caseId) return c;
					updatedItem = updater(c);
					return updatedItem;
				});
				persistLocal(next);
				return next;
			});
			if (updatedItem) {
				await syncCaseToApi(updatedItem);
			}
			if (toastMsg) toast.success(toastMsg);
		},
		[persistLocal],
	);

	const handleCreateCase = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!title.trim() || !description.trim()) {
			toast.error("Uzupełnij tytuł oraz opis wniosku");
			return;
		}
		setSubmitting(true);
		try {
			const now = new Date().toISOString();
			const defaultPanel: CourtMember[] = courtRosterIds
				.slice(0, 2)
				.map((id, i) => {
					const m = members.find((x) => x.id === id);
					return {
						userId: id,
						name: m?.name || "Członek Sądu Koleżeńskiego",
						roleInPanel: i === 0 ? "Przewodniczący" : "Członek składu",
						assignedAt: now,
					};
				});

			const newCase: CourtCase = {
				id: `case-${Date.now()}`,
				caseNumber: makeCaseNumber(cases.length),
				title: title.trim(),
				category,
				description: description.trim(),
				involvedParties: involvedParties.trim() || undefined,
				evidenceSummary: evidenceSummary.trim() || undefined,
				isAnonymousToMembers,
				contactChannel,
				contactDetails: contactDetails.trim() || undefined,
				stage: "submitted",
				createdAt: now,
				updatedAt: now,
				reporterId: currentUser.id || "local-user",
				reporterName: currentUser.name || "Wnioskodawca",
				courtMembers: defaultPanel,
				hearingHeld: false,
				events: [
					{
						id: `ev-${Date.now()}`,
						type: "submitted",
						title: "Wniosek wpłynął do eKonfident",
						description:
							"Zgłoszenie zostało zarejestrowane i oczekuje na analizę Sądu Koleżeńskiego.",
						createdAt: now,
						actorName: isAnonymousToMembers
							? "Wnioskodawca (anonimowy)"
							: currentUser.name,
						visibleToReporter: true,
					},
				],
			};

			const token = localStorage.getItem("accessToken");
			try {
				const res = await fetch("/api/court/cases", {
					method: "POST",
					headers: {
						Authorization: `Bearer ${token}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify(newCase),
				});
				if (res.ok) {
					const saved = await res.json();
					if (saved?.id) newCase.id = String(saved.id);
				}
			} catch {
				// fallback lokalny
			}

			setCases((prev) => {
				const next = [newCase, ...prev];
				persistLocal(next);
				return next;
			});
			setSelectedCaseId(newCase.id);
			setTitle("");
			setDescription("");
			setInvolvedParties("");
			setEvidenceSummary("");
			setContactDetails("");
			setIsAnonymousToMembers(false);
			setIsSubmitOpen(false);
			toast.success(`Złożono wniosek ${newCase.caseNumber}`);
		} catch (err) {
			logger.error("Błąd składania wniosku:", err);
			toast.error("Nie udało się złożyć wniosku");
		} finally {
			setSubmitting(false);
		}
	};

	const handleAssignCourtMember = async () => {
		if (!selectedCase || !assignUserId || !canManageCourt) return;
		const member = members.find((m) => m.id === assignUserId);
		if (!member) return;
		const now = new Date().toISOString();

		await updateCase(
			selectedCase.id,
			(prev) => {
				const filtered = prev.courtMembers.filter(
					(m) => String(m.userId) !== String(member.id),
				);
				const nextPanel: CourtMember[] = [
					...filtered,
					{
						userId: member.id,
						name: member.name,
						roleInPanel: assignRole,
						assignedAt: now,
					},
				];
				return {
					...prev,
					courtMembers: nextPanel,
					updatedAt: now,
					events: [
						{
							id: `ev-${Date.now()}`,
							type: "assigned",
							title: `Przypisano do składu: ${member.name}`,
							description: `Rola w składzie: ${assignRole}.`,
							createdAt: now,
							actorName: currentUser.name,
							visibleToReporter: true,
						},
						...prev.events,
					],
				};
			},
			`Przypisano: ${member.name}`,
		);
		setAssignUserId("");
	};

	const handleRemoveCourtMember = async (userId: string) => {
		if (!selectedCase || !canManageCourt) return;
		const target = selectedCase.courtMembers.find((m) => m.userId === userId);
		const now = new Date().toISOString();
		await updateCase(
			selectedCase.id,
			(prev) => ({
				...prev,
				courtMembers: prev.courtMembers.filter((m) => m.userId !== userId),
				updatedAt: now,
				events: [
					{
						id: `ev-${Date.now()}`,
						type: "assigned",
						title: `Usunięto ze składu: ${target?.name || "członka"}`,
						description: "Zmiana składu orzekającego.",
						createdAt: now,
						actorName: currentUser.name,
						visibleToReporter: false,
					},
					...prev.events,
				],
			}),
			"Zaktualizowano skład sądu",
		);
	};

	const handleStageChange = async (nextStage: CaseStage) => {
		if (!selectedCase || !canManageCourt) return;
		const now = new Date().toISOString();
		await updateCase(
			selectedCase.id,
			(prev) => ({
				...prev,
				stage: nextStage,
				updatedAt: now,
				events: [
					{
						id: `ev-${Date.now()}`,
						type: "stage_changed",
						title: `Etap sprawy: ${STAGE_LABELS[nextStage]}`,
						description: `Zmieniono status z „${STAGE_LABELS[prev.stage]}” na „${STAGE_LABELS[nextStage]}”.`,
						createdAt: now,
						actorName: currentUser.name,
						visibleToReporter: true,
					},
					...prev.events,
				],
			}),
			`Etap: ${STAGE_LABELS[nextStage]}`,
		);
	};

	const handleLogContactAttempt = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!selectedCase || !canManageCourt) return;
		const now = new Date().toISOString();
		await updateCase(
			selectedCase.id,
			(prev) => ({
				...prev,
				stage:
					prev.stage === "submitted" || prev.stage === "triage"
						? "contact_attempt"
						: prev.stage,
				updatedAt: now,
				events: [
					{
						id: `ev-${Date.now()}`,
						type: "contact_attempt",
						title: `Kontakt z wnioskodawcą (${contactChannelEvent}) — ${contactOutcome}`,
						description:
							contactNote.trim() ||
							"Podjęto próbę kontaktu w celu doprecyzowania szczegółów sprawy.",
						createdAt: now,
						actorName: currentUser.name,
						visibleToReporter: true,
						meta: {
							channel: contactChannelEvent,
							outcome: contactOutcome,
						},
					},
					...prev.events,
				],
			}),
			"Zapisano próbę kontaktu",
		);
		setContactNote("");
	};

	const handleLogHearing = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!selectedCase || !canManageCourt) return;
		const now = new Date().toISOString();
		const effectiveDate = hearingDate || now;
		await updateCase(
			selectedCase.id,
			(prev) => ({
				...prev,
				hearingHeld: true,
				hearingDate: effectiveDate,
				stage: "deliberation",
				updatedAt: now,
				events: [
					{
						id: `ev-${Date.now()}`,
						type: "hearing_held",
						title: "Odbyło się zebranie Sądu Koleżeńskiego",
						description:
							hearingSummary.trim() ||
							"Przeprowadzono posiedzenie i przeanalizowano materiał sprawy.",
						createdAt: now,
						actorName: currentUser.name,
						visibleToReporter: true,
						meta: {
							hearingDate: effectiveDate,
							attendance: hearingAttendance.trim() || "Kworum zachowane",
						},
					},
					...prev.events,
				],
			}),
			"Odnotowano zebranie Sądu Koleżeńskiego",
		);
		setHearingSummary("");
		setHearingAttendance("");
	};

	const handleRecordDecision = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!selectedCase || !canManageCourt || !decisionSummary.trim()) {
			toast.error("Wpisz uzasadnienie / treść decyzji");
			return;
		}
		const now = new Date().toISOString();
		await updateCase(
			selectedCase.id,
			(prev) => ({
				...prev,
				stage: "decided",
				decisionType,
				decisionSummary: decisionSummary.trim(),
				decidedAt: now,
				updatedAt: now,
				events: [
					{
						id: `ev-${Date.now()}`,
						type: "decision",
						title: `Decyzja Sądu Koleżeńskiego: ${DECISION_LABELS[decisionType]}`,
						description: decisionSummary.trim(),
						createdAt: now,
						actorName: currentUser.name,
						visibleToReporter: true,
						meta: { decisionType },
					},
					...prev.events,
				],
			}),
			"Zapisano decyzję Sądu Koleżeńskiego",
		);
		setDecisionSummary("");
	};

	const handleAddCustomEvent = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!selectedCase || !canManageCourt || !customEventTitle.trim()) return;
		const now = new Date().toISOString();
		await updateCase(
			selectedCase.id,
			(prev) => ({
				...prev,
				stage:
					customEventType === "info_requested" ? "contact_attempt" : prev.stage,
				updatedAt: now,
				events: [
					{
						id: `ev-${Date.now()}`,
						type: customEventType,
						title: customEventTitle.trim(),
						description:
							customEventDesc.trim() || EVENT_LABELS[customEventType],
						createdAt: now,
						actorName: currentUser.name,
						visibleToReporter: customEventVisible,
					},
					...prev.events,
				],
			}),
			"Dodano wpis do osi czasu",
		);
		setCustomEventTitle("");
		setCustomEventDesc("");
	};

	const handleToggleRosterMember = async () => {
		if (!rosterPickerId || !canManageCourt) return;
		const next = courtRosterIds.includes(rosterPickerId)
			? courtRosterIds.filter((id) => id !== rosterPickerId)
			: [...courtRosterIds, rosterPickerId];
		setCourtRosterIds(next);
		persistLocal(cases, next);
		try {
			const token = localStorage.getItem("accessToken");
			await fetch("/api/court/members", {
				method: "PUT",
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ memberIds: next }),
			});
		} catch {
			// fallback lokalny
		}
		toast.success("Zaktualizowano listę członków Sądu Koleżeńskiego");
		setRosterPickerId("");
	};

	if (loading) {
		return (
			<div className={styles.page}>
				<div className={styles.empty}>Ładowanie eKonfident…</div>
			</div>
		);
	}

	return (
		<div className={styles.page}>
			<header className={styles.header}>
				<div className={styles.headerLeft}>
					<div className={styles.iconBadge}>
						<ShieldAlert size={20} />
					</div>
					<div>
						<h1 className={styles.title}>eKonfident</h1>
						<p className={styles.subtitle}>Wnioski do Sądu Koleżeńskiego</p>
					</div>
				</div>
				<button
					type="button"
					className={styles.btnPrimary}
					onClick={() => setIsSubmitOpen(true)}
				>
					<Plus size={16} />
					Zgłoś sprawę
				</button>
			</header>

			<section className={styles.stats}>
				<div className={styles.statCard}>
					<span className={styles.statLabel}>Wszystkie sprawy</span>
					<strong className={styles.statValue}>{stats.total}</strong>
				</div>
				<div className={styles.statCard}>
					<span className={styles.statLabel}>W toku</span>
					<strong className={styles.statValue}>{stats.active}</strong>
				</div>
				<div className={styles.statCard}>
					<span className={styles.statLabel}>Po zebraniu</span>
					<strong className={styles.statValue}>{stats.hearings}</strong>
				</div>
				<div className={styles.statCard}>
					<span className={styles.statLabel}>Z decyzją</span>
					<strong className={styles.statValue}>{stats.decided}</strong>
				</div>
			</section>

			<div className={styles.toolbar}>
				<div className={styles.tabs}>
					<button
						type="button"
						className={`${styles.tab} ${activeTab === "all" ? styles.tabActive : ""}`}
						onClick={() => setActiveTab("all")}
					>
						Sprawy
					</button>
					<button
						type="button"
						className={`${styles.tab} ${activeTab === "mine" ? styles.tabActive : ""}`}
						onClick={() => setActiveTab("mine")}
					>
						Moje zgłoszenia
					</button>
					{canManageCourt && (
						<button
							type="button"
							className={`${styles.tab} ${
								activeTab === "court_panel" ? styles.tabActive : ""
							}`}
							onClick={() => setActiveTab("court_panel")}
						>
							<Scale size={14} />
							Skład Sądu Koleżeńskiego
						</button>
					)}
				</div>

				{activeTab !== "court_panel" && (
					<div className={styles.filters}>
						<div className={styles.searchBox}>
							<Search size={15} />
							<input
								type="text"
								placeholder="Szukaj po sygnaturze, tytule, składzie…"
								value={search}
								onChange={(e) => setSearch(e.target.value)}
							/>
						</div>
						<div className={styles.selectWrap}>
							<Filter size={14} />
							<select
								value={stageFilter}
								onChange={(e) => setStageFilter(e.target.value)}
								aria-label="Filtruj po etapie"
							>
								<option value="all">Wszystkie etapy</option>
								{STAGE_ORDER.map((st) => (
									<option key={st} value={st}>
										{STAGE_LABELS[st]}
									</option>
								))}
							</select>
						</div>
					</div>
				)}
			</div>

			{activeTab === "court_panel" && canManageCourt ? (
				<section className={styles.rosterCard}>
					<div className={styles.cardHead}>
						<div>
							<h2>Członkowie Sądu Koleżeńskiego</h2>
							<p className={styles.muted}>
								Osoby uprawnione do przypisywania do składów orzekających oraz
								obsługi spraw.
							</p>
						</div>
					</div>

					<div className={styles.inlineRow}>
						<select
							className={styles.select}
							value={rosterPickerId}
							onChange={(e) => setRosterPickerId(e.target.value)}
						>
							<option value="">Wybierz członka organizacji…</option>
							{members.map((m) => (
								<option key={m.id} value={m.id}>
									{m.name}{" "}
									{courtRosterIds.includes(m.id)
										? "(w Sądzie Koleżeńskim)"
										: ""}
								</option>
							))}
						</select>
						<button
							type="button"
							className={styles.btnPrimary}
							onClick={handleToggleRosterMember}
							disabled={!rosterPickerId}
						>
							<UserPlus size={15} />
							{rosterPickerId && courtRosterIds.includes(rosterPickerId)
								? "Usuń z listy"
								: "Dodaj do Sądu"}
						</button>
					</div>

					<div className={styles.rosterGrid}>
						{courtRosterIds.map((id) => {
							const m = members.find((x) => x.id === id);
							return (
								<div key={id} className={styles.rosterChip}>
									<UserCheck size={15} />
									<span>{m?.name || id}</span>
								</div>
							);
						})}
					</div>
				</section>
			) : (
				<div className={styles.workspace}>
					<aside className={styles.caseList}>
						{visibleCases.length === 0 ? (
							<div className={styles.empty}>
								Brak wniosków spełniających kryteria.
							</div>
						) : (
							visibleCases.map((item) => {
								const active = item.id === selectedCase?.id;
								return (
									<button
										key={item.id}
										type="button"
										className={`${styles.caseCard} ${
											active ? styles.caseCardActive : ""
										}`}
										onClick={() => setSelectedCaseId(item.id)}
									>
										<div className={styles.caseCardTop}>
											<span className={styles.caseNum}>{item.caseNumber}</span>
											<span
												className={`${styles.badge} ${styles[`stage_${item.stage}`]}`}
											>
												{STAGE_LABELS[item.stage]}
											</span>
										</div>
										<h3 className={styles.caseTitle}>{item.title}</h3>
										<div className={styles.caseMeta}>
											<span>{CATEGORY_LABELS[item.category]}</span>
											<span>•</span>
											<span>{formatDateTime(item.createdAt)}</span>
										</div>
										<div className={styles.caseFoot}>
											<span className={styles.miniPill}>
												<Users size={12} />
												{item.courtMembers.length} w składzie
											</span>
											{item.hearingHeld && (
												<span className={styles.miniPillOk}>
													<Calendar size={12} />
													Po zebraniu
												</span>
											)}
											<ChevronRight size={14} />
										</div>
									</button>
								);
							})
						)}
					</aside>

					<main className={styles.detailPane}>
						{!selectedCase ? (
							<div className={styles.empty}>
								Wybierz sprawę z listy lub złóż nowy wniosek.
							</div>
						) : (
							<>
								<div className={styles.detailHead}>
									<div>
										<span className={styles.caseNum}>
											{selectedCase.caseNumber}
										</span>
										<h2 className={styles.detailTitle}>{selectedCase.title}</h2>
										<p className={styles.muted}>
											Kategoria: {CATEGORY_LABELS[selectedCase.category]} •
											Zgłaszający:{" "}
											{selectedCase.isAnonymousToMembers &&
											String(selectedCase.reporterId) !==
												String(currentUser.id) &&
											!canManageCourt
												? "Anonimowy"
												: selectedCase.reporterName}
										</p>
									</div>
									<span
										className={`${styles.badge} ${styles[`stage_${selectedCase.stage}`]}`}
									>
										{STAGE_LABELS[selectedCase.stage]}
									</span>
								</div>

								{/* Stepper etapów */}
								<div className={styles.stepper}>
									{STAGE_ORDER.map((st, idx) => {
										const currentIdx = STAGE_ORDER.indexOf(selectedCase.stage);
										const done = idx <= currentIdx;
										return (
											<div
												key={st}
												className={`${styles.step} ${done ? styles.stepDone : ""}`}
											>
												<span className={styles.stepDot} />
												<span>{STAGE_LABELS[st]}</span>
											</div>
										);
									})}
								</div>

								<div className={styles.infoGrid}>
									<div className={styles.infoBox}>
										<h3>Treść wniosku</h3>
										<p>{selectedCase.description}</p>
										{selectedCase.involvedParties && (
											<p className={styles.metaLine}>
												<strong>Osoby / podmioty:</strong>{" "}
												{selectedCase.involvedParties}
											</p>
										)}
										{selectedCase.evidenceSummary && (
											<p className={styles.metaLine}>
												<strong>Materiał / dowody:</strong>{" "}
												{selectedCase.evidenceSummary}
											</p>
										)}
									</div>

									<div className={styles.infoBox}>
										<h3>Stan sprawy i decyzja</h3>
										<ul className={styles.kvList}>
											<li>
												<span>Zebranie Sądu Koleżeńskiego:</span>
												<strong>
													{selectedCase.hearingHeld
														? `Tak (${formatDateTime(selectedCase.hearingDate)})`
														: "Jeszcze nie odbyło się"}
												</strong>
											</li>
											<li>
												<span>Preferowany kontakt:</span>
												<strong>{selectedCase.contactChannel}</strong>
											</li>
											<li>
												<span>Decyzja:</span>
												<strong>
													{selectedCase.decisionType
														? DECISION_LABELS[selectedCase.decisionType]
														: "Oczekuje"}
												</strong>
											</li>
										</ul>
										{selectedCase.decisionSummary && (
											<div className={styles.decisionBox}>
												<strong>Uzasadnienie / treść decyzji:</strong>
												<p>{selectedCase.decisionSummary}</p>
											</div>
										)}
									</div>
								</div>

								{/* Skład Sądu Koleżeńskiego przypisany do sprawy */}
								<section className={styles.sectionCard}>
									<div className={styles.sectionTitleRow}>
										<h3>
											<Users size={16} />
											Przypisani członkowie Sądu Koleżeńskiego
										</h3>
									</div>
									<div className={styles.panelChips}>
										{selectedCase.courtMembers.length === 0 ? (
											<span className={styles.muted}>
												Brak przypisanego składu.
											</span>
										) : (
											selectedCase.courtMembers.map((cm) => (
												<div key={cm.userId} className={styles.panelChip}>
													<div>
														<strong>{cm.name}</strong>
														<small>{cm.roleInPanel}</small>
													</div>
													{canManageCourt && (
														<button
															type="button"
															className={styles.iconBtnDanger}
															onClick={() => handleRemoveCourtMember(cm.userId)}
															title="Usuń ze składu"
														>
															<Trash2 size={14} />
														</button>
													)}
												</div>
											))
										)}
									</div>

									{canManageCourt && (
										<div className={styles.inlineRow}>
											<select
												className={styles.select}
												value={assignUserId}
												onChange={(e) => setAssignUserId(e.target.value)}
											>
												<option value="">Przypisz członka Sądu…</option>
												{members
													.filter(
														(m) =>
															courtRosterIds.length === 0 ||
															courtRosterIds.includes(m.id),
													)
													.map((m) => (
														<option key={m.id} value={m.id}>
															{m.name}
														</option>
													))}
											</select>
											<select
												className={styles.selectSm}
												value={assignRole}
												onChange={(e) =>
													setAssignRole(
														e.target.value as CourtMember["roleInPanel"],
													)
												}
											>
												<option value="Przewodniczący">Przewodniczący</option>
												<option value="Członek składu">Członek składu</option>
												<option value="Protokolant">Protokolant</option>
											</select>
											<button
												type="button"
												className={styles.btnSecondary}
												onClick={handleAssignCourtMember}
												disabled={!assignUserId}
											>
												Przypisz
											</button>
										</div>
									)}
								</section>

								{/* Zaawansowany panel obsługi dla Sądu */}
								{canManageCourt && (
									<section className={styles.courtTools}>
										<div className={styles.toolCard}>
											<h4>
												<Clock size={15} /> Zmiana etapu
											</h4>
											<div className={styles.stageButtons}>
												{STAGE_ORDER.map((st) => (
													<button
														key={st}
														type="button"
														className={`${styles.stageBtn} ${
															selectedCase.stage === st
																? styles.stageBtnActive
																: ""
														}`}
														onClick={() => handleStageChange(st)}
													>
														{STAGE_LABELS[st]}
													</button>
												))}
											</div>
										</div>

										<form
											className={styles.toolCard}
											onSubmit={handleLogContactAttempt}
										>
											<h4>
												<PhoneCall size={15} /> Próba kontaktu z wnioskodawcą
											</h4>
											<div className={styles.formGrid2}>
												<select
													className={styles.select}
													value={contactChannelEvent}
													onChange={(e) =>
														setContactChannelEvent(e.target.value as any)
													}
												>
													<option value="telefon">Telefon</option>
													<option value="e-mail">E-mail</option>
													<option value="komunikator">Komunikator</option>
													<option value="spotkanie">Spotkanie</option>
												</select>
												<select
													className={styles.select}
													value={contactOutcome}
													onChange={(e) =>
														setContactOutcome(e.target.value as any)
													}
												>
													<option value="brak odpowiedzi">
														Brak odpowiedzi
													</option>
													<option value="odebrano">Odebrano / Rozmowa</option>
													<option value="wiadomość wysłana">
														Wysłano wiadomość
													</option>
													<option value="umówiono">Umówiono rozmowę</option>
												</select>
											</div>
											<input
												type="text"
												className={styles.input}
												placeholder="Krótka notatka o próbie kontaktu…"
												value={contactNote}
												onChange={(e) => setContactNote(e.target.value)}
											/>
											<button type="submit" className={styles.btnSecondary}>
												Zapisz próbę kontaktu
											</button>
										</form>

										<form
											className={styles.toolCard}
											onSubmit={handleLogHearing}
										>
											<h4>
												<Calendar size={15} /> Zebranie Sądu Koleżeńskiego
											</h4>
											<div className={styles.formGrid2}>
												<input
													type="datetime-local"
													className={styles.input}
													value={hearingDate}
													onChange={(e) => setHearingDate(e.target.value)}
												/>
												<input
													type="text"
													className={styles.input}
													placeholder="Obecność / kworum"
													value={hearingAttendance}
													onChange={(e) => setHearingAttendance(e.target.value)}
												/>
											</div>
											<textarea
												className={styles.textarea}
												rows={2}
												placeholder="Przebieg lub ustalenia zebrania…"
												value={hearingSummary}
												onChange={(e) => setHearingSummary(e.target.value)}
											/>
											<button type="submit" className={styles.btnSecondary}>
												Odnotuj zebranie
											</button>
										</form>

										<form
											className={styles.toolCard}
											onSubmit={handleRecordDecision}
										>
											<h4>
												<Gavel size={15} /> Decyzja / Orzeczenie
											</h4>
											<select
												className={styles.select}
												value={decisionType}
												onChange={(e) =>
													setDecisionType(e.target.value as DecisionType)
												}
											>
												{Object.entries(DECISION_LABELS).map(([k, v]) => (
													<option key={k} value={k}>
														{v}
													</option>
												))}
											</select>
											<textarea
												className={styles.textarea}
												rows={2}
												placeholder="Treść i uzasadnienie decyzji…"
												value={decisionSummary}
												onChange={(e) => setDecisionSummary(e.target.value)}
											/>
											<button type="submit" className={styles.btnPrimary}>
												<CheckCircle2 size={15} />
												Wydaj decyzję
											</button>
										</form>

										<form
											className={`${styles.toolCard} ${styles.toolCardSpan}`}
											onSubmit={handleAddCustomEvent}
										>
											<h4>
												<MessageSquare size={15} /> Dodaj zdarzenie do osi czasu
											</h4>
											<div className={styles.formGrid3}>
												<select
													className={styles.select}
													value={customEventType}
													onChange={(e) =>
														setCustomEventType(
															e.target.value as TimelineEventType,
														)
													}
												>
													<option value="info_requested">
														Prośba o szczegóły
													</option>
													<option value="note">Notatka</option>
													<option value="hearing_held">Zebranie</option>
													<option value="contact_attempt">Kontakt</option>
												</select>
												<input
													type="text"
													className={styles.input}
													placeholder="Tytuł zdarzenia…"
													value={customEventTitle}
													onChange={(e) => setCustomEventTitle(e.target.value)}
												/>
												<label className={styles.checkInline}>
													<input
														type="checkbox"
														checked={customEventVisible}
														onChange={(e) =>
															setCustomEventVisible(e.target.checked)
														}
													/>
													Widoczne dla wnioskodawcy
												</label>
											</div>
											<div className={styles.inlineRow}>
												<input
													type="text"
													className={styles.input}
													placeholder="Szczegóły zdarzenia…"
													value={customEventDesc}
													onChange={(e) => setCustomEventDesc(e.target.value)}
												/>
												<button type="submit" className={styles.btnSecondary}>
													<Send size={14} />
													Dodaj
												</button>
											</div>
										</form>
									</section>
								)}

								{/* Oś czasu zdarzeń (dla wnioskodawcy i składu) */}
								<section className={styles.sectionCard}>
									<div className={styles.sectionTitleRow}>
										<h3>
											<FileText size={16} />
											Historia i zdarzenia sprawy
										</h3>
									</div>
									<div className={styles.timeline}>
										{selectedCase.events
											.filter((ev) => canManageCourt || ev.visibleToReporter)
											.map((ev) => (
												<div key={ev.id} className={styles.timelineItem}>
													<div className={styles.timelineDot} />
													<div className={styles.timelineBody}>
														<div className={styles.timelineTop}>
															<strong>{ev.title}</strong>
															<div className={styles.timelineMeta}>
																{canManageCourt && (
																	<span
																		className={
																			ev.visibleToReporter
																				? styles.visPublic
																				: styles.visPrivate
																		}
																	>
																		{ev.visibleToReporter ? (
																			<>
																				<Eye size={12} /> Wnioskodawca widzi
																			</>
																		) : (
																			<>
																				<EyeOff size={12} /> Tylko skład
																			</>
																		)}
																	</span>
																)}
																<span>{formatDateTime(ev.createdAt)}</span>
															</div>
														</div>
														<p>{ev.description}</p>
														{ev.meta?.attendance && (
															<small className={styles.muted}>
																Obecność: {ev.meta.attendance}
															</small>
														)}
														<small className={styles.actor}>
															Autor: {ev.actorName}
														</small>
													</div>
												</div>
											))}
									</div>
								</section>
							</>
						)}
					</main>
				</div>
			)}

			{/* Prosty formularz zgłoszenia */}
			{isSubmitOpen && (
				<div className={styles.backdrop} onClick={() => setIsSubmitOpen(false)}>
					<div className={styles.modal} onClick={(e) => e.stopPropagation()}>
						<div className={styles.modalHead}>
							<h2>Nowy wniosek do Sądu Koleżeńskiego</h2>
							<button
								type="button"
								className={styles.iconBtn}
								onClick={() => setIsSubmitOpen(false)}
								aria-label="Zamknij"
							>
								<X size={18} />
							</button>
						</div>

						<form onSubmit={handleCreateCase} className={styles.modalForm}>
							<label className={styles.field}>
								<span>Tytuł sprawy *</span>
								<input
									type="text"
									className={styles.input}
									value={title}
									onChange={(e) => setTitle(e.target.value)}
									placeholder="Krótki opis czego dotyczy wniosek"
									required
								/>
							</label>

							<div className={styles.formGrid2}>
								<label className={styles.field}>
									<span>Kategoria</span>
									<select
										className={styles.select}
										value={category}
										onChange={(e) =>
											setCategory(e.target.value as CaseCategory)
										}
									>
										{Object.entries(CATEGORY_LABELS).map(([k, v]) => (
											<option key={k} value={k}>
												{v}
											</option>
										))}
									</select>
								</label>

								<label className={styles.field}>
									<span>Preferowany kontakt</span>
									<select
										className={styles.select}
										value={contactChannel}
										onChange={(e) => setContactChannel(e.target.value as any)}
									>
										<option value="e-mail">E-mail</option>
										<option value="telefon">Telefon</option>
										<option value="komunikator">Komunikator</option>
									</select>
								</label>
							</div>

							<label className={styles.field}>
								<span>Opis sytuacji *</span>
								<textarea
									className={styles.textarea}
									rows={4}
									value={description}
									onChange={(e) => setDescription(e.target.value)}
									placeholder="Opisz okoliczności, daty i istotne fakty…"
									required
								/>
							</label>

							<div className={styles.formGrid2}>
								<label className={styles.field}>
									<span>Osoby / podmioty (opcjonalnie)</span>
									<input
										type="text"
										className={styles.input}
										value={involvedParties}
										onChange={(e) => setInvolvedParties(e.target.value)}
										placeholder="Imiona, zespoły, role"
									/>
								</label>
								<label className={styles.field}>
									<span>Dane kontaktowe (opcjonalnie)</span>
									<input
										type="text"
										className={styles.input}
										value={contactDetails}
										onChange={(e) => setContactDetails(e.target.value)}
										placeholder="np. numer telefonu lub nick"
									/>
								</label>
							</div>

							<label className={styles.field}>
								<span>Załączniki / dowody (opis)</span>
								<input
									type="text"
									className={styles.input}
									value={evidenceSummary}
									onChange={(e) => setEvidenceSummary(e.target.value)}
									placeholder="Linki, numery wiadomości, notatki"
								/>
							</label>

							<label className={styles.checkInline}>
								<input
									type="checkbox"
									checked={isAnonymousToMembers}
									onChange={(e) => setIsAnonymousToMembers(e.target.checked)}
								/>
								Ukryj moją tożsamość przed członkami organizacji (poza obsługą
								techniczną)
							</label>

							<div className={styles.modalFoot}>
								<button
									type="button"
									className={styles.btnSecondary}
									onClick={() => setIsSubmitOpen(false)}
								>
									Anuluj
								</button>
								<button
									type="submit"
									className={styles.btnPrimary}
									disabled={submitting}
								>
									{submitting ? "Wysyłanie…" : "Wyślij wniosek"}
								</button>
							</div>
						</form>
					</div>
				</div>
			)}
		</div>
	);
}
