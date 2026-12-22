import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import {
	AlertCircle,
	Award,
	BookOpen,
	Briefcase,
	Calendar,
	Camera,
	CheckCircle,
	Clock,
	CreditCard,
	Edit,
	Eye,
	Mail,
	MapPin,
	Phone,
	Plus,
	RefreshCw,
	Save,
	Settings,
	Shield,
	Star,
	TrendingUp,
	Umbrella,
	User,
	Users,
	X,
} from "lucide-react";
import { safeNavigate } from "@/utils/safeNavigation";
import { logger } from "@/utils/logger";
import styles from "./Profile.module.css";

type MemberStatus = "active" | "trial" | "mentor";
type DevelopmentArea =
	| "projects"
	| "conferences"
	| "advocacy"
	| "simulations"
	| "social_media"
	| "graphics"
	| "editing"
	| "it"
	| "event_organization";

type ContributionStatus = "paid" | "partial" | "unpaid";

interface LeaveHistoryItem {
	id: string;
	startDate: string;
	endDate: string;
	status: "approved" | "pending" | "rejected" | string;
}

interface Member {
	id: string;
	firstName: string;
	lastName: string;
	avatar?: string;
	function: string;
	team: string;
	province: string;
	status: MemberStatus;
	email: string;
	phone?: string;
	joinDate: string;
	mentor?: string;
	mentee?: string[];
	currentTasks: string[];
	projects: string[];
	developmentAreas: DevelopmentArea[];
	skills: string[];
	availability: string;
	description?: string;
	contacts?: {
		salaContacts: string[];
		mpContacts: string[];
		institutionContacts: string[];
		otherContacts: string[];
	};
	contributionInfo?: {
		arrears: number;
		status: ContributionStatus;
	};
	leave?: {
		isOnLeave: boolean;
		endDate?: string;
		history: LeaveHistoryItem[];
	};
}

interface CompletedTask {
	id?: string;
	title: string;
	priority?: "urgent" | "high" | "medium" | "low" | string;
	rating?: number;
	isEarly?: boolean;
	isOnTime?: boolean;
	isLate?: boolean;
	completedAt?: string;
	deadline?: string;
}

interface ContributionHistoryItem {
	month: number;
	year: number;
	amount: number;
	status: string;
	months: number[];
}

interface ContributionStats {
	currentMonth: ContributionHistoryItem;
	summary: {
		totalPaid: number;
		totalContributions: number;
		overdueMonths: number;
	};
}

type ProfileTab = "profile" | "activity" | "contributions" | "private";

const EMPTY_USER: Member = {
	id: "",
	firstName: "",
	lastName: "",
	function: "",
	team: "",
	province: "",
	status: "active",
	email: "",
	joinDate: "",
	currentTasks: [],
	projects: [],
	developmentAreas: [],
	skills: [],
	availability: "",
};

const STATUS_LABELS: Record<MemberStatus, string> = {
	active: "Pełnoprawny członek",
	trial: "Okres próbny",
	mentor: "Mentor",
};

const STATUS_CLASSES: Record<MemberStatus, string> = {
	trial: styles.statusTrial,
	active: styles.statusFull,
	mentor: styles.statusMentor,
};

const STATUS_ICONS: Record<MemberStatus, React.ReactNode> = {
	trial: <Clock size={13} />,
	active: <CheckCircle size={13} />,
	mentor: <Star size={13} />,
};

const POLISH_PROVINCES = [
	"Dolnośląskie",
	"Kujawsko-pomorskie",
	"Lubelskie",
	"Lubuskie",
	"Łódzkie",
	"Małopolskie",
	"Mazowieckie",
	"Opolskie",
	"Podkarpackie",
	"Podlaskie",
	"Pomorskie",
	"Śląskie",
	"Świętokrzyskie",
	"Warmińsko-mazurskie",
	"Wielkopolskie",
	"Zachodniopomorskie",
];

const DEVELOPMENT_AREA_LABELS: Record<DevelopmentArea, string> = {
	projects: "Projekty",
	conferences: "Konferencje i debaty",
	advocacy: "Rzecznictwo",
	simulations: "Symulacje",
	social_media: "Social Media",
	graphics: "Grafika",
	editing: "Montaż",
	it: "IT",
	event_organization: "Organizacja wydarzeń",
};

const DEVELOPMENT_AREA_ICONS: Record<DevelopmentArea, React.ReactNode> = {
	projects: <Briefcase size={14} />,
	conferences: <Users size={14} />,
	advocacy: <Shield size={14} />,
	simulations: <Award size={14} />,
	social_media: <Camera size={14} />,
	graphics: <Eye size={14} />,
	editing: <Edit size={14} />,
	it: <Settings size={14} />,
	event_organization: <Calendar size={14} />,
};

const MONTHS_PL = [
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

const authHeaders = (): Record<string, string> => {
	const token = localStorage.getItem("accessToken");
	return token
		? { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }
		: { "Content-Type": "application/json" };
};

const formatDate = (date?: string) => {
	if (!date) return "Brak danych";
	const parsed = new Date(date);
	if (Number.isNaN(parsed.getTime())) return date;
	return parsed.toLocaleDateString("pl-PL", {
		year: "numeric",
		month: "long",
		day: "numeric",
	});
};

export default function Profile({
	title,
	userId,
}: {
	title?: string;
	userId?: string;
}) {
	const navigate = useNavigate();

	const [user, setUser] = useState<Member>(EMPTY_USER);
	const [loading, setLoading] = useState(true);
	const [refreshing, setRefreshing] = useState(false);
	const [isEditing, setIsEditing] = useState(false);
	const [savingProfile, setSavingProfile] = useState(false);

	const [editData, setEditData] = useState<Partial<Member>>({});
	const [selectedTab, setSelectedTab] = useState<ProfileTab>("profile");

	const [contributionStats, setContributionStats] =
		useState<ContributionStats | null>(null);
	const [contributionHistory, setContributionHistory] = useState<
		ContributionHistoryItem[]
	>([]);
	const [loadingContributions, setLoadingContributions] = useState(false);

	const [completedTasks, setCompletedTasks] = useState<CompletedTask[]>([]);
	const [loadingTasks, setLoadingTasks] = useState(false);

	const [isSkillModalOpen, setIsSkillModalOpen] = useState(false);
	const [newSkillName, setNewSkillName] = useState("");
	const [isAddingSkill, setIsAddingSkill] = useState(false);

	const resolveTargetUserId = useCallback(async (explicitId?: string) => {
		if (explicitId) return explicitId;
		const res = await fetch("/api/profile", { headers: authHeaders() });
		if (!res.ok) return undefined;
		const data = await res.json();
		return data?.id ? String(data.id) : undefined;
	}, []);

	const fetchProfile = useCallback(async () => {
		const url = userId ? `/api/profile/${userId}` : "/api/profile";
		const res = await fetch(url, { headers: authHeaders() });
		if (!res.ok) throw new Error("Nie udało się pobrać profilu");
		const data: Member = await res.json();
		setUser({
			...EMPTY_USER,
			...data,
			currentTasks: Array.isArray(data.currentTasks) ? data.currentTasks : [],
			projects: Array.isArray(data.projects) ? data.projects : [],
			developmentAreas: Array.isArray(data.developmentAreas)
				? data.developmentAreas
				: [],
			skills: Array.isArray(data.skills) ? data.skills : [],
		});
	}, [userId]);

	const fetchCompletedTasks = useCallback(
		async (explicitId?: string) => {
			try {
				setLoadingTasks(true);
				const targetId = await resolveTargetUserId(explicitId);
				if (!targetId) return;
				const res = await fetch(`/api/tasks/completed/${targetId}`, {
					headers: authHeaders(),
				});
				if (!res.ok) return;
				const data = await res.json();
				setCompletedTasks(Array.isArray(data.tasks) ? data.tasks : []);
			} catch (err) {
				logger.error("[Profile] Błąd pobierania zadań:", err);
			} finally {
				setLoadingTasks(false);
			}
		},
		[resolveTargetUserId],
	);

	const fetchContributions = useCallback(
		async (explicitId?: string) => {
			try {
				setLoadingContributions(true);
				const targetId = await resolveTargetUserId(explicitId);
				const url = targetId
					? `/api/contributions/history/${targetId}`
					: "/api/contributions/history/me";
				const res = await fetch(url, { headers: authHeaders() });
				if (!res.ok) return;
				const data = await res.json();
				if (!Array.isArray(data.history)) return;

				const grouped = new Map<string, ContributionHistoryItem>();
				for (const item of data.history) {
					const key = `${item.month}-${item.year}`;
					const amount = Number(item.amount) || 0;
					const isPaid = item.status === "paid" || item.status === "PAID";
					const existing = grouped.get(key);
					if (existing) {
						existing.amount += amount;
						if (isPaid) existing.status = "PAID";
					} else {
						grouped.set(key, {
							month: item.month,
							year: item.year,
							amount,
							status: isPaid ? "PAID" : "PENDING",
							months: [item.month],
						});
					}
				}

				const sorted = Array.from(grouped.values()).sort((a, b) =>
					a.year !== b.year ? b.year - a.year : b.month - a.month,
				);
				setContributionHistory(sorted);

				const totalPaid = sorted.reduce(
					(sum, item) => (item.status === "PAID" ? sum + item.amount : sum),
					0,
				);
				const now = new Date();
				const currentMonth = now.getMonth() + 1;
				const currentYear = now.getFullYear();
				const currentData = sorted.find(
					(item) => item.month === currentMonth && item.year === currentYear,
				);
				const isOverdue = !currentData || currentData.status !== "PAID";

				setContributionStats({
					currentMonth: currentData || {
						month: currentMonth,
						year: currentYear,
						amount: 0,
						status: "PENDING",
						months: [currentMonth],
					},
					summary: {
						totalPaid,
						totalContributions: sorted.length,
						overdueMonths: isOverdue ? 1 : 0,
					},
				});
			} catch (err) {
				logger.error("[Profile] Błąd pobierania składek:", err);
			} finally {
				setLoadingContributions(false);
			}
		},
		[resolveTargetUserId],
	);

	const loadAll = useCallback(
		async (isManualRefresh = false) => {
			try {
				if (isManualRefresh) setRefreshing(true);
				else setLoading(true);
				await fetchProfile();
				await Promise.all([
					fetchCompletedTasks(userId),
					fetchContributions(userId),
				]);
			} catch (err) {
				logger.error("[Profile] Błąd ładowania:", err);
				toast.error("Nie udało się pobrać profilu");
			} finally {
				setLoading(false);
				setRefreshing(false);
			}
		},
		[fetchProfile, fetchCompletedTasks, fetchContributions, userId],
	);

	useEffect(() => {
		loadAll(false);
	}, [loadAll]);

	const startEditing = () => {
		setEditData({
			firstName: user.firstName,
			lastName: user.lastName,
			province: user.province,
			description: user.description ?? "",
			skills: [...user.skills],
			developmentAreas: [...user.developmentAreas],
			availability: user.availability,
			phone: user.phone ?? "",
		});
		setIsEditing(true);
	};

	const handleSaveProfile = async () => {
		try {
			setSavingProfile(true);
			const payload = {
				firstName: editData.firstName ?? user.firstName,
				lastName: editData.lastName ?? user.lastName,
				province: editData.province ?? user.province,
				description: editData.description ?? user.description ?? "",
				skills: editData.skills ?? user.skills,
				developmentAreas: editData.developmentAreas ?? user.developmentAreas,
				availability: editData.availability ?? user.availability,
				phone: (editData.phone ?? user.phone) || null,
			};
			const res = await fetch("/api/profile", {
				method: "PUT",
				headers: authHeaders(),
				body: JSON.stringify(payload),
			});
			if (!res.ok) throw new Error("Nie udało się zapisać zmian");
			setUser((prev) => ({
				...prev,
				...payload,
				phone: payload.phone ?? undefined,
			}));
			setEditData({});
			setIsEditing(false);
			toast.success("Profil zaktualizowany");
		} catch (err) {
			logger.error("[Profile] Błąd zapisu:", err);
			toast.error("Nie udało się zapisać zmian");
		} finally {
			setSavingProfile(false);
		}
	};

	const toggleDevelopmentArea = (area: DevelopmentArea) => {
		const current = editData.developmentAreas ?? user.developmentAreas;
		const next = current.includes(area)
			? current.filter((a) => a !== area)
			: [...current, area];
		setEditData((prev) => ({ ...prev, developmentAreas: next }));
	};

	const handleAddSkill = async () => {
		const trimmed = newSkillName.trim();
		if (!trimmed) {
			toast.error("Nazwa umiejętności jest wymagana");
			return;
		}
		try {
			setIsAddingSkill(true);
			const res = await fetch("/api/profile/skills", {
				method: "POST",
				headers: authHeaders(),
				body: JSON.stringify({ skill: trimmed }),
			});
			if (!res.ok) throw new Error("Nie udało się dodać umiejętności");
			const data = await res.json();
			const nextSkills = Array.isArray(data.skills)
				? data.skills
				: [...user.skills, trimmed];
			setUser((prev) => ({ ...prev, skills: nextSkills }));
			if (isEditing) {
				setEditData((prev) => ({ ...prev, skills: nextSkills }));
			}
			toast.success("Dodano umiejętność");
			setIsSkillModalOpen(false);
			setNewSkillName("");
		} catch (err) {
			logger.error("[Profile] Błąd dodawania umiejętności:", err);
			toast.error("Nie udało się dodać umiejętności");
		} finally {
			setIsAddingSkill(false);
		}
	};

	const handleRemoveSkill = async (skill: string) => {
		try {
			const res = await fetch(
				`/api/profile/skills/${encodeURIComponent(skill)}`,
				{
					method: "DELETE",
					headers: authHeaders(),
				},
			);
			if (!res.ok) throw new Error("Nie udało się usunąć umiejętności");
			const data = await res.json();
			const nextSkills = Array.isArray(data.skills)
				? data.skills
				: user.skills.filter((s) => s !== skill);
			setUser((prev) => ({ ...prev, skills: nextSkills }));
			if (isEditing) {
				setEditData((prev) => ({ ...prev, skills: nextSkills }));
			}
			toast.success("Usunięto umiejętność");
		} catch (err) {
			logger.error("[Profile] Błąd usuwania umiejętności:", err);
			toast.error("Nie udało się usunąć umiejętności");
		}
	};

	const displayUser = useMemo(
		() => (isEditing ? { ...user, ...editData } : user),
		[isEditing, user, editData],
	);

	const taskStats = useMemo(() => {
		const total = completedTasks.length;
		const rated = completedTasks.filter(
			(t) => typeof t.rating === "number" && t.rating > 0,
		);
		const avgRating =
			rated.length > 0
				? (
						rated.reduce((sum, t) => sum + (t.rating || 0), 0) / rated.length
					).toFixed(1)
				: "—";
		return {
			total,
			ratedCount: rated.length,
			avgRating,
			early: completedTasks.filter((t) => t.isEarly).length,
			onTime: completedTasks.filter((t) => t.isOnTime).length,
			late: completedTasks.filter((t) => t.isLate).length,
		};
	}, [completedTasks]);

	if (loading) {
		return (
			<div className={styles.page}>
				<div className={styles.empty}>
					<div className={styles.spinner} />
					<span>Ładowanie profilu...</span>
				</div>
			</div>
		);
	}

	if (!user.id) {
		return (
			<div className={styles.page}>
				<div className={styles.empty}>
					<AlertCircle size={28} strokeWidth={1.6} />
					<h2>Nie znaleziono profilu</h2>
					<p>Użytkownik o podanym identyfikatorze nie istnieje.</p>
				</div>
			</div>
		);
	}

	const initials =
		`${displayUser.firstName?.[0] ?? ""}${displayUser.lastName?.[0] ?? ""}`.toUpperCase();

	return (
		<div className={styles.page}>
			<header className={styles.header}>
				<div className={styles.titleBlock}>
					<h1 className={styles.title}>{title ?? "Mój profil"}</h1>
					<p className={styles.subtitle}>
						Dane osobowe, funkcje, zespoły, zadania oraz historia składek.
					</p>
				</div>

				<div className={styles.headerActions}>
					<button
						type="button"
						className={`${styles.btn} ${styles.btnGhost}`}
						onClick={() => loadAll(true)}
						disabled={refreshing || isEditing}
					>
						<RefreshCw
							size={15}
							className={refreshing ? styles.spinIcon : undefined}
						/>
						Odśwież
					</button>

					{isEditing ? (
						<>
							<button
								type="button"
								className={`${styles.btn} ${styles.btnPrimary}`}
								onClick={handleSaveProfile}
								disabled={savingProfile}
							>
								<Save size={15} />
								{savingProfile ? "Zapisywanie..." : "Zapisz zmiany"}
							</button>
							<button
								type="button"
								className={`${styles.btn} ${styles.btnSecondary}`}
								onClick={() => {
									setIsEditing(false);
									setEditData({});
								}}
								disabled={savingProfile}
							>
								<X size={15} />
								Anuluj
							</button>
						</>
					) : (
						<button
							type="button"
							className={`${styles.btn} ${styles.btnPrimary}`}
							onClick={startEditing}
						>
							<Edit size={15} />
							Edytuj profil
						</button>
					)}
				</div>
			</header>

			<div className={styles.metaStrip}>
				<span>
					Zadania: <strong>{taskStats.total}</strong>
				</span>
				<span className={styles.dot} aria-hidden="true" />
				<span>
					Średnia ocena: <strong>{taskStats.avgRating}</strong>
				</span>
				<span className={styles.dot} aria-hidden="true" />
				<span>
					Umiejętności: <strong>{displayUser.skills.length}</strong>
				</span>
				<span className={styles.dot} aria-hidden="true" />
				<span>
					Opłacone składki:{" "}
					<strong>{contributionStats?.summary.totalPaid ?? 0} zł</strong>
				</span>
			</div>

			<section className={styles.shell}>
				<aside className={styles.sidebar} aria-label="Nawigacja profilu">
					<div className={styles.identity}>
						<div className={styles.avatar}>
							{displayUser.avatar || initials || "U"}
						</div>
						<div className={styles.identityText}>
							<h2 className={styles.userName}>
								{displayUser.firstName} {displayUser.lastName}
							</h2>
							<div className={styles.userRole}>
								<Briefcase size={14} />
								<span>{displayUser.function || "Członek"}</span>
							</div>
							<span
								className={`${styles.statusBadge} ${STATUS_CLASSES[displayUser.status]}`}
							>
								{STATUS_ICONS[displayUser.status]}
								{STATUS_LABELS[displayUser.status]}
							</span>
						</div>
					</div>

					<div className={styles.contactList}>
						<span>
							<Users size={14} /> {displayUser.team || "Brak zespołu"}
						</span>
						<span>
							<MapPin size={14} /> {displayUser.province || "Brak danych"}
						</span>
						<span>
							<Mail size={14} /> {displayUser.email || "Brak emaila"}
						</span>
						<span>
							<Phone size={14} /> {displayUser.phone || "Brak numeru"}
						</span>
						<span>
							<Calendar size={14} /> Dołączył:{" "}
							{formatDate(displayUser.joinDate)}
						</span>
					</div>

					<nav className={styles.navList} role="tablist">
						<button
							type="button"
							role="tab"
							aria-selected={selectedTab === "profile"}
							className={`${styles.navItem} ${
								selectedTab === "profile" ? styles.navItemActive : ""
							}`}
							onClick={() => setSelectedTab("profile")}
						>
							<User size={15} />
							<span>Profil</span>
						</button>
						<button
							type="button"
							role="tab"
							aria-selected={selectedTab === "activity"}
							className={`${styles.navItem} ${
								selectedTab === "activity" ? styles.navItemActive : ""
							}`}
							onClick={() => setSelectedTab("activity")}
						>
							<TrendingUp size={15} />
							<span>Aktywność</span>
							<span className={styles.countPill}>{completedTasks.length}</span>
						</button>
						{user.status !== "trial" && (
							<button
								type="button"
								role="tab"
								aria-selected={selectedTab === "contributions"}
								className={`${styles.navItem} ${
									selectedTab === "contributions" ? styles.navItemActive : ""
								}`}
								onClick={() => setSelectedTab("contributions")}
							>
								<CreditCard size={15} />
								<span>Składki</span>
							</button>
						)}
						<button
							type="button"
							role="tab"
							aria-selected={selectedTab === "private"}
							className={`${styles.navItem} ${
								selectedTab === "private" ? styles.navItemActive : ""
							}`}
							onClick={() => setSelectedTab("private")}
						>
							<Shield size={15} />
							<span>Prywatne</span>
						</button>
					</nav>
				</aside>

				<div className={styles.content}>
					<div className={styles.bioBlock}>
						<span className={styles.sectionEyebrow}>Biogram</span>
						{isEditing ? (
							<textarea
								className={styles.textarea}
								rows={3}
								value={editData.description ?? ""}
								onChange={(e) =>
									setEditData((p) => ({ ...p, description: e.target.value }))
								}
								placeholder="Krótki opis o sobie..."
							/>
						) : (
							<p className={styles.bioText}>
								{displayUser.description || "Brak opisu profilowego."}
							</p>
						)}
					</div>

					{selectedTab === "profile" && (
						<div className={styles.sections}>
							<div className={styles.sectionBlock}>
								<h3 className={styles.sectionTitle}>
									<Briefcase size={16} /> Dane osobowe
								</h3>
								<div className={styles.grid2}>
									<div className={styles.field}>
										<label className={styles.label}>Imię</label>
										{isEditing ? (
											<input
												className={styles.input}
												value={editData.firstName ?? ""}
												onChange={(e) =>
													setEditData((p) => ({
														...p,
														firstName: e.target.value,
													}))
												}
											/>
										) : (
											<strong>{displayUser.firstName || "—"}</strong>
										)}
									</div>

									<div className={styles.field}>
										<label className={styles.label}>Nazwisko</label>
										{isEditing ? (
											<input
												className={styles.input}
												value={editData.lastName ?? ""}
												onChange={(e) =>
													setEditData((p) => ({
														...p,
														lastName: e.target.value,
													}))
												}
											/>
										) : (
											<strong>{displayUser.lastName || "—"}</strong>
										)}
									</div>

									<div className={styles.field}>
										<label className={styles.label}>Funkcja</label>
										<strong>{displayUser.function || "—"}</strong>
									</div>

									<div className={styles.field}>
										<label className={styles.label}>Zespół</label>
										<strong>{displayUser.team || "—"}</strong>
									</div>

									<div className={styles.field}>
										<label className={styles.label}>Województwo</label>
										{isEditing ? (
											<select
												className={styles.select}
												value={editData.province ?? ""}
												onChange={(e) =>
													setEditData((p) => ({
														...p,
														province: e.target.value,
													}))
												}
											>
												<option value="">Wybierz województwo</option>
												{POLISH_PROVINCES.map((prov) => (
													<option key={prov} value={prov}>
														{prov}
													</option>
												))}
											</select>
										) : (
											<strong>{displayUser.province || "Brak danych"}</strong>
										)}
									</div>

									<div className={styles.field}>
										<label className={styles.label}>Telefon</label>
										{isEditing ? (
											<input
												className={styles.input}
												type="tel"
												value={editData.phone ?? ""}
												onChange={(e) =>
													setEditData((p) => ({ ...p, phone: e.target.value }))
												}
												placeholder="np. 123 456 789"
											/>
										) : (
											<strong>{displayUser.phone || "Brak numeru"}</strong>
										)}
									</div>
								</div>
							</div>

							<div className={styles.sectionBlock}>
								<h3 className={styles.sectionTitle}>
									<BookOpen size={16} /> Rozwój i umiejętności
								</h3>

								<div className={styles.field}>
									<span className={styles.label}>Obszary rozwoju</span>
									<div className={styles.chips}>
										{(
											Object.entries(DEVELOPMENT_AREA_LABELS) as Array<
												[DevelopmentArea, string]
											>
										).map(([area, label]) => {
											const active = (
												editData.developmentAreas ?? user.developmentAreas
											).includes(area);
											return (
												<button
													key={area}
													type="button"
													disabled={!isEditing}
													onClick={() => toggleDevelopmentArea(area)}
													className={`${styles.areaChip} ${
														active ? styles.areaChipActive : ""
													}`}
												>
													{DEVELOPMENT_AREA_ICONS[area]}
													{label}
												</button>
											);
										})}
									</div>
								</div>

								<div className={styles.field}>
									<span className={styles.label}>Umiejętności</span>
									<div className={styles.chips}>
										{(editData.skills ?? user.skills).map((skill) => (
											<span key={skill} className={styles.skillChip}>
												{skill}
												{isEditing && (
													<button
														type="button"
														onClick={() => handleRemoveSkill(skill)}
														aria-label={`Usuń ${skill}`}
													>
														<X size={12} />
													</button>
												)}
											</span>
										))}
										<button
											type="button"
											className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}
											onClick={() => {
												setNewSkillName("");
												setIsSkillModalOpen(true);
											}}
										>
											<Plus size={14} /> Dodaj umiejętność
										</button>
									</div>
								</div>

								<div className={styles.field}>
									<label className={styles.label}>Dostępność</label>
									{isEditing ? (
										<input
											className={styles.input}
											value={editData.availability ?? ""}
											onChange={(e) =>
												setEditData((p) => ({
													...p,
													availability: e.target.value,
												}))
											}
										/>
									) : (
										<strong>{displayUser.availability || "Brak danych"}</strong>
									)}
								</div>
							</div>

							<div className={styles.sectionBlock}>
								<div className={styles.sectionHeaderRow}>
									<h3 className={styles.sectionTitle}>
										<Umbrella size={16} /> Urlopy i nieobecności
									</h3>
									<button
										type="button"
										className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}
										onClick={() => safeNavigate("/leave", navigate)}
									>
										<Plus size={14} /> Zgłoś urlop
									</button>
								</div>

								{displayUser.leave?.isOnLeave ? (
									<div className={styles.leaveWarn}>
										<AlertCircle size={16} />
										<span>
											Nieobecny do: {formatDate(displayUser.leave.endDate)}
										</span>
									</div>
								) : (
									<div className={styles.leaveOk}>
										<CheckCircle size={16} />
										<span>Aktywny</span>
									</div>
								)}

								{!!displayUser.leave?.history?.length && (
									<div className={styles.historyList}>
										{displayUser.leave.history.map((item) => (
											<div key={item.id} className={styles.historyRow}>
												<span>
													{formatDate(item.startDate)} –{" "}
													{formatDate(item.endDate)}
												</span>
												<span className={styles.pillMuted}>
													{item.status === "approved"
														? "Zatwierdzony"
														: item.status === "pending"
															? "Oczekuje"
															: "Odrzucony"}
												</span>
											</div>
										))}
									</div>
								)}
							</div>
						</div>
					)}

					{selectedTab === "activity" && (
						<div className={styles.sectionBlock}>
							<h3 className={styles.sectionTitle}>
								<TrendingUp size={16} /> Ukończone zadania (
								{completedTasks.length})
							</h3>

							{completedTasks.length > 0 && (
								<div className={styles.miniStats}>
									<span>Ocenione: {taskStats.ratedCount}</span>
									<span>Średnia: {taskStats.avgRating}</span>
									<span>Przed czasem: {taskStats.early}</span>
									<span>Na czas: {taskStats.onTime}</span>
									<span>Po terminie: {taskStats.late}</span>
								</div>
							)}

							{loadingTasks ? (
								<p className={styles.muted}>Ładowanie zadań...</p>
							) : completedTasks.length === 0 ? (
								<p className={styles.muted}>Brak ukończonych zadań.</p>
							) : (
								<div className={styles.historyList}>
									{completedTasks.slice(0, 20).map((task, idx) => {
										const timeline = task.isEarly
											? { label: "Przed czasem", cls: styles.statusFull }
											: task.isOnTime
												? { label: "Na czas", cls: styles.statusTrial }
												: task.isLate
													? { label: "Po terminie", cls: styles.statusDanger }
													: { label: "Brak terminu", cls: styles.pillMuted };

										return (
											<div key={task.id ?? idx} className={styles.taskRow}>
												<div>
													<strong>{task.title}</strong>
													<div className={styles.mutedSmall}>
														{task.completedAt
															? `Ukończono: ${formatDate(task.completedAt)}`
															: ""}
														{typeof task.rating === "number" && task.rating > 0
															? ` · Ocena: ${task.rating}/5`
															: ""}
													</div>
												</div>
												<span
													className={`${styles.statusBadge} ${timeline.cls}`}
												>
													{timeline.label}
												</span>
											</div>
										);
									})}
								</div>
							)}
						</div>
					)}

					{selectedTab === "contributions" && (
						<div className={styles.sectionBlock}>
							<h3 className={styles.sectionTitle}>
								<CreditCard size={16} /> Historia składek
							</h3>

							{loadingContributions ? (
								<p className={styles.muted}>Ładowanie składek...</p>
							) : contributionHistory.length === 0 ? (
								<p className={styles.muted}>Brak wpisów o składkach.</p>
							) : (
								<div className={styles.historyList}>
									{contributionHistory.map((item) => (
										<div
											key={`${item.year}-${item.month}`}
											className={styles.historyRow}
										>
											<span>
												{MONTHS_PL[item.month - 1] ?? item.month} {item.year} ·{" "}
												<strong>{item.amount} zł</strong>
											</span>
											<span
												className={`${styles.statusBadge} ${
													item.status === "PAID"
														? styles.statusFull
														: styles.statusTrial
												}`}
											>
												{item.status === "PAID" ? "Opłacona" : "Oczekuje"}
											</span>
										</div>
									))}
								</div>
							)}
						</div>
					)}

					{selectedTab === "private" && (
						<div className={styles.sectionBlock}>
							<h3 className={styles.sectionTitle}>
								<Shield size={16} /> Informacje prywatne
							</h3>
							<div className={styles.grid2}>
								<div className={styles.field}>
									<span className={styles.label}>Adres e-mail</span>
									<strong>{displayUser.email || "—"}</strong>
								</div>
								<div className={styles.field}>
									<span className={styles.label}>Telefon</span>
									<strong>{displayUser.phone || "Brak numeru"}</strong>
								</div>
								<div className={styles.field}>
									<span className={styles.label}>Mentor</span>
									<strong>{displayUser.mentor || "Brak przypisania"}</strong>
								</div>
								<div className={styles.field}>
									<span className={styles.label}>Zaległości składkowe</span>
									<strong>
										{displayUser.contributionInfo?.arrears ?? 0} zł
									</strong>
								</div>
							</div>
						</div>
					)}
				</div>
			</section>

			{isSkillModalOpen && (
				<div
					className={styles.modalOverlay}
					onClick={() => setIsSkillModalOpen(false)}
				>
					<div className={styles.modal} onClick={(e) => e.stopPropagation()}>
						<div className={styles.modalHeader}>
							<h3 className={styles.modalTitle}>Dodaj umiejętność</h3>
							<button
								type="button"
								className={styles.modalClose}
								onClick={() => setIsSkillModalOpen(false)}
								aria-label="Zamknij"
							>
								<X size={18} />
							</button>
						</div>
						<div className={styles.modalBody}>
							<input
								className={styles.input}
								value={newSkillName}
								onChange={(e) => setNewSkillName(e.target.value)}
								placeholder="np. TypeScript, Figma, Zarządzanie projektami"
								autoFocus
								onKeyDown={(e) => {
									if (e.key === "Enter") handleAddSkill();
									if (e.key === "Escape") setIsSkillModalOpen(false);
								}}
							/>
						</div>
						<div className={styles.modalFooter}>
							<button
								type="button"
								className={`${styles.btn} ${styles.btnSecondary}`}
								onClick={() => setIsSkillModalOpen(false)}
							>
								Anuluj
							</button>
							<button
								type="button"
								className={`${styles.btn} ${styles.btnPrimary}`}
								onClick={handleAddSkill}
								disabled={isAddingSkill || !newSkillName.trim()}
							>
								{isAddingSkill ? "Dodawanie..." : "Dodaj"}
							</button>
						</div>
					</div>
				</div>
			)}
		</div>
	);
}
