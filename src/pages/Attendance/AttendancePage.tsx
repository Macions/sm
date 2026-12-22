import { useEffect, useMemo, useState, useCallback, useRef } from "react";
import toast from "react-hot-toast";
import {
	RefreshCw,
	Search,
	X,
	ChevronDown,
	ChevronRight,
	Layers,
	CalendarCheck,
	Archive,
	BarChart3,
	AlertTriangle,
	BellRing,
	Plus,
	Check,
	Clock,
	Users,
	FolderPlus,
} from "lucide-react";
import { attendanceApi } from "../../api/attendance.api";
import type { Pillar, Meeting, Subteam } from "../../api/attendance.api";
import MeetingDetails from "./MeetingDetails";
import Reports from "./Reports";
import CreateMeetingModal from "./CreateMeetingModal";
import styles from "./Attendance.module.css";

type SectionTab = "current" | "archive" | "reports";

interface AssignableUser {
	id: number;
	first_name?: string;
	last_name?: string;
	email?: string;
	functional_role?: string;
}

interface PillarMembersResponse {
	memberIds?: number[];
	members?: Array<{ id?: number; user_id?: number }>;
	users?: AssignableUser[];
}

interface AttendanceApiExtended {
	getPillars: typeof attendanceApi.getPillars;
	getSubteams: typeof attendanceApi.getSubteams;
	getMeetings: typeof attendanceApi.getMeetings;
	getSummary: typeof attendanceApi.getSummary;
	createMeeting: typeof attendanceApi.createMeeting;
	getMeeting: typeof attendanceApi.getMeeting;
	updateRecords: typeof attendanceApi.updateRecords;
	getPillarMembers?: (pillarId: number) => Promise<PillarMembersResponse>;
	createPillar?: (payload: {
		name: string;
		teamId: number | null;
	}) => Promise<{
		pillar?: { pillar_id?: number };
		id?: number;
		pillar_id?: number;
	}>;
	setPillarMembers?: (pillarId: number, memberIds: number[]) => Promise<void>;
	remindLowAttendance?: (meetingId: number) => Promise<void>;
}

const apiExt = attendanceApi as unknown as AttendanceApiExtended;

const LOW_ATTENDANCE_THRESHOLD = 35;

const SECTION_TABS: Array<{
	id: SectionTab;
	label: string;
	icon: React.ReactNode;
}> = [
	{
		id: "current",
		label: "Aktualne",
		icon: <CalendarCheck size={15} aria-hidden="true" />,
	},
	{
		id: "archive",
		label: "Archiwum",
		icon: <Archive size={15} aria-hidden="true" />,
	},
	{
		id: "reports",
		label: "Raporty",
		icon: <BarChart3 size={15} aria-hidden="true" />,
	},
];

function getApiError(err: unknown, fallback: string): string {
	const axiosErr = err as { response?: { data?: { error?: string } } };
	return axiosErr?.response?.data?.error || fallback;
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
		<article className={styles.statCard}>
			<span className={styles.statLabel}>{label}</span>
			<strong className={styles.statValue}>{value}</strong>
			{sub && <span className={styles.statSub}>{sub}</span>}
		</article>
	);
}

export default function AttendancePage() {
	const [tab, setTab] = useState<SectionTab>("current");
	const [pillars, setPillars] = useState<Pillar[]>([]);
	const [selectedPillarId, setSelectedPillarId] = useState<number | null>(null);
	const [expandedPillarIds, setExpandedPillarIds] = useState<number[]>([]);
	const [pillarFilter, setPillarFilter] = useState("");
	const [slideDir, setSlideDir] = useState<"forward" | "backward">("forward");
	const prevPillarIndexRef = useRef(0);

	const [subteams, setSubteams] = useState<Subteam[]>([]);
	const [selectedSubteamId, setSelectedSubteamId] = useState<number | null>(
		null,
	);

	const [meetings, setMeetings] = useState<Meeting[]>([]);
	const [selectedMeetingId, setSelectedMeetingId] = useState<number | null>(
		null,
	);
	const [loading, setLoading] = useState(true);
	const [meetingsLoading, setMeetingsLoading] = useState(false);
	const [showCreateModal, setShowCreateModal] = useState(false);
	const [remindingMeetingIds, setRemindingMeetingIds] = useState<number[]>([]);
	const [error, setError] = useState<string | null>(null);

	const [showCreatePillarModal, setShowCreatePillarModal] = useState(false);
	const [newPillarName, setNewPillarName] = useState("");
	const [newPillarTeamId, setNewPillarTeamId] = useState("");
	const [creatingPillar, setCreatingPillar] = useState(false);

	const [showMembersModal, setShowMembersModal] = useState(false);
	const [allUsers, setAllUsers] = useState<AssignableUser[]>([]);
	const [selectedMemberIds, setSelectedMemberIds] = useState<number[]>([]);
	const [memberSearch, setMemberSearch] = useState("");
	const [membersLoading, setMembersLoading] = useState(false);
	const [savingMembers, setSavingMembers] = useState(false);

	const isPreview = false;

	const loadPillars = useCallback(() => {
		setLoading(true);
		setError(null);
		return apiExt
			.getPillars()
			.then((data) => {
				const list: Pillar[] = data.pillars || [];
				setPillars(list);
				if (list.length > 0) {
					setSelectedPillarId((prev) => {
						if (prev && list.some((p) => p.pillar_id === prev)) return prev;
						const firstWithMeetings = list.find((p) => p.meetings_count > 0);
						const nextId = firstWithMeetings?.pillar_id ?? list[0].pillar_id;
						setExpandedPillarIds((exp) =>
							exp.includes(nextId) ? exp : [...exp, nextId],
						);
						return nextId;
					});
				}
			})
			.catch((err) =>
				setError(getApiError(err, "Nie udało się pobrać filarów")),
			)
			.finally(() => setLoading(false));
	}, []);

	useEffect(() => {
		loadPillars();
	}, [loadPillars]);

	useEffect(() => {
		if (!selectedPillarId) {
			setSubteams([]);
			setSelectedSubteamId(null);
			setSelectedMemberIds([]);
			return;
		}

		apiExt
			.getSubteams(selectedPillarId)
			.then((data) => {
				setSubteams(data.subteams || []);
				setSelectedSubteamId(null);
			})
			.catch(() => {
				setSubteams([]);
				setSelectedSubteamId(null);
			});

		if (typeof apiExt.getPillarMembers === "function") {
			apiExt
				.getPillarMembers(selectedPillarId)
				.then((res) => {
					const ids: number[] =
						res?.memberIds ||
						(res?.members || [])
							.map((m) => m.id ?? m.user_id)
							.filter((id): id is number => typeof id === "number");
					setSelectedMemberIds(ids);
					if (Array.isArray(res?.users)) {
						setAllUsers(res.users);
					}
				})
				.catch(() => {
					setSelectedMemberIds([]);
				});
		}
	}, [selectedPillarId]);

	const reloadMeetings = useCallback(() => {
		if (!selectedPillarId || tab === "reports") return;
		setMeetingsLoading(true);
		apiExt
			.getMeetings({
				pillarId: selectedPillarId,
				subteamId: selectedSubteamId ?? undefined,
				scope: tab === "current" ? "current" : "archive",
			})
			.then((data) => setMeetings(data.meetings || []))
			.catch((err) =>
				setError(getApiError(err, "Nie udało się pobrać spotkań")),
			)
			.finally(() => setMeetingsLoading(false));
	}, [selectedPillarId, selectedSubteamId, tab]);

	useEffect(() => {
		if (!selectedPillarId || selectedMeetingId || tab === "reports") return;
		reloadMeetings();
	}, [
		selectedPillarId,
		selectedSubteamId,
		selectedMeetingId,
		tab,
		reloadMeetings,
	]);

	useEffect(() => {
		if (!showCreatePillarModal && !showMembersModal) return;
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key !== "Escape") return;
			if (showCreatePillarModal) setShowCreatePillarModal(false);
			else if (showMembersModal) setShowMembersModal(false);
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [showCreatePillarModal, showMembersModal]);

	const visiblePillars = useMemo(() => {
		const q = pillarFilter.trim().toLowerCase();
		if (!q) return pillars;
		return pillars.filter((p) => p.pillar_label.toLowerCase().includes(q));
	}, [pillars, pillarFilter]);

	const selectedPillar = useMemo(
		() => pillars.find((p) => p.pillar_id === selectedPillarId) || null,
		[pillars, selectedPillarId],
	);

	const filteredUsers = useMemo(() => {
		const q = memberSearch.trim().toLowerCase();
		if (!q) return allUsers;
		return allUsers.filter((u) => {
			const fullName =
				`${u.first_name || ""} ${u.last_name || ""}`.toLowerCase();
			return (
				fullName.includes(q) ||
				(u.email || "").toLowerCase().includes(q) ||
				(u.functional_role || "").toLowerCase().includes(q)
			);
		});
	}, [allUsers, memberSearch]);

	const handleSelectPillar = (pillarId: number, nextTab: SectionTab = tab) => {
		const nextIdx = pillars.findIndex((p) => p.pillar_id === pillarId);
		const prevIdx = prevPillarIndexRef.current;
		if (nextIdx !== -1) {
			setSlideDir(nextIdx >= prevIdx ? "forward" : "backward");
			prevPillarIndexRef.current = nextIdx;
		}
		setExpandedPillarIds((prev) =>
			prev.includes(pillarId) ? prev : [...prev, pillarId],
		);
		setSelectedMeetingId(null);
		setTab(nextTab);
		setSelectedPillarId(pillarId);
	};

	const toggleExpandPillar = (pillarId: number) => {
		setExpandedPillarIds((prev) =>
			prev.includes(pillarId)
				? prev.filter((id) => id !== pillarId)
				: [...prev, pillarId],
		);
	};

	const handleCreatePillar = async (e: React.FormEvent) => {
		e.preventDefault();
		const trimmed = newPillarName.trim();
		if (!trimmed) {
			toast.error("Podaj nazwę filaru / zespołu");
			return;
		}

		setCreatingPillar(true);
		try {
			if (typeof apiExt.createPillar !== "function") {
				toast.error("Brak metody attendanceApi.createPillar w kliencie API");
				return;
			}

			const rawTeamId = newPillarTeamId.trim();
			const parsedTeamId = rawTeamId ? Number(rawTeamId) : null;

			const created = await apiExt.createPillar({
				name: trimmed,
				teamId:
					parsedTeamId !== null &&
					Number.isInteger(parsedTeamId) &&
					parsedTeamId > 0
						? parsedTeamId
						: null,
			});

			toast.success(`Utworzono filar: ${trimmed}`);
			setNewPillarName("");
			setNewPillarTeamId("");
			setShowCreatePillarModal(false);

			await loadPillars();
			const newId =
				created?.pillar?.pillar_id ?? created?.id ?? created?.pillar_id;
			if (newId) {
				setSelectedPillarId(newId);
				setExpandedPillarIds((prev) =>
					prev.includes(newId) ? prev : [...prev, newId],
				);
			}
		} catch (err) {
			toast.error(getApiError(err, "Nie udało się utworzyć filaru"));
		} finally {
			setCreatingPillar(false);
		}
	};

	const openMembersModal = async () => {
		if (!selectedPillarId) return;
		setShowMembersModal(true);
		setMemberSearch("");
		setMembersLoading(true);
		try {
			if (typeof apiExt.getPillarMembers !== "function") {
				toast.error(
					"Brak metody attendanceApi.getPillarMembers w kliencie API",
				);
				return;
			}

			const res = await apiExt.getPillarMembers(selectedPillarId);
			setAllUsers(res?.users || []);
			const initialIds: number[] =
				res?.memberIds ||
				(res?.members || [])
					.map((m) => m.id ?? m.user_id)
					.filter((id): id is number => typeof id === "number");
			setSelectedMemberIds(initialIds);
		} catch (err) {
			toast.error(getApiError(err, "Nie udało się pobrać listy członków"));
		} finally {
			setMembersLoading(false);
		}
	};

	const toggleMemberSelection = (userId: number) => {
		setSelectedMemberIds((prev) =>
			prev.includes(userId)
				? prev.filter((id) => id !== userId)
				: [...prev, userId],
		);
	};

	const handleSaveMembers = async () => {
		if (!selectedPillarId) return;
		setSavingMembers(true);
		try {
			if (typeof apiExt.setPillarMembers !== "function") {
				toast.error(
					"Brak metody attendanceApi.setPillarMembers w kliencie API",
				);
				return;
			}
			await apiExt.setPillarMembers(selectedPillarId, selectedMemberIds);
			toast.success("Zapisano przypisanie osób do filaru");
			setShowMembersModal(false);
			loadPillars();
		} catch (err) {
			toast.error(getApiError(err, "Nie udało się zapisać członków"));
		} finally {
			setSavingMembers(false);
		}
	};

	const summaryStats = useMemo(() => {
		const checkedMeetings = meetings.filter((m) => m.attendance_checked);
		const presentTotal = checkedMeetings.reduce(
			(sum, m) => sum + (m.present_count || 0),
			0,
		);
		const absentTotal = checkedMeetings.reduce(
			(sum, m) => sum + (m.absent_count || 0),
			0,
		);
		const excusedTotal = checkedMeetings.reduce(
			(sum, m) => sum + (m.excused_count || 0),
			0,
		);
		const denom = presentTotal + absentTotal + excusedTotal;
		const rate = denom > 0 ? ((presentTotal / denom) * 100).toFixed(1) : null;

		return {
			meetingsCount: meetings.length,
			checkedCount: checkedMeetings.length,
			presentTotal,
			absentTotal,
			excusedTotal,
			rate,
		};
	}, [meetings]);

	const lowAttendanceMeetings = useMemo(
		() =>
			meetings.filter((m) => {
				if (!m.attendance_checked) return false;
				const total =
					(m.present_count || 0) +
					(m.absent_count || 0) +
					(m.excused_count || 0);
				if (total === 0) return false;
				return (
					((m.present_count || 0) / total) * 100 < LOW_ATTENDANCE_THRESHOLD
				);
			}),
		[meetings],
	);

	const handleRemindMeeting = async (meetingId: number) => {
		setRemindingMeetingIds((prev) =>
			prev.includes(meetingId) ? prev : [...prev, meetingId],
		);
		try {
			if (typeof apiExt.remindLowAttendance === "function") {
				await apiExt.remindLowAttendance(meetingId);
			}
			toast.success("Wysłano przypomnienie o niskiej frekwencji");
		} catch (err) {
			toast.error(getApiError(err, "Nie udało się wysłać przypomnienia"));
		} finally {
			setRemindingMeetingIds((prev) => prev.filter((id) => id !== meetingId));
		}
	};

	if (loading && pillars.length === 0) {
		return (
			<main className={styles.page}>
				<div className={styles.stateBox} role="status" aria-live="polite">
					Ładowanie filarów…
				</div>
			</main>
		);
	}

	if (error && pillars.length === 0) {
		return (
			<main className={styles.page}>
				<div className={`${styles.stateBox} ${styles.stateError}`} role="alert">
					{error}
				</div>
			</main>
		);
	}

	const activeTabLabel =
		SECTION_TABS.find((t) => t.id === tab)?.label || "Aktualne";

	return (
		<main className={styles.page}>
			<header className={styles.topBar}>
				<div>
					<h1 className={styles.title}>
						{selectedPillar?.pillar_label || "Frekwencja"}
					</h1>
					<p className={styles.meta}>
						{activeTabLabel} · {meetings.length} spotkań
						{selectedPillar
							? ` · ${selectedPillar.attendance_percentage.toFixed(1)}% średniej`
							: ""}
					</p>
				</div>

				<div className={styles.topBarRight}>
					<button
						type="button"
						className={styles.secondaryBtn}
						onClick={() => setShowCreatePillarModal(true)}
						disabled={isPreview}
					>
						<FolderPlus size={16} aria-hidden="true" />
						Nowy filar
					</button>

					<button
						type="button"
						className={styles.secondaryBtn}
						onClick={openMembersModal}
						disabled={!selectedPillarId || isPreview}
					>
						<Users size={16} aria-hidden="true" />
						Członkowie ({selectedMemberIds.length || "zarządzaj"})
					</button>

					{tab === "current" && !selectedMeetingId && (
						<button
							type="button"
							className={styles.primaryBtn}
							onClick={() => setShowCreateModal(true)}
							disabled={!selectedPillarId || isPreview}
						>
							<Plus size={16} aria-hidden="true" />
							Nowe spotkanie
						</button>
					)}

					<button
						type="button"
						className={styles.secondaryBtn}
						onClick={() => {
							loadPillars();
							reloadMeetings();
						}}
						disabled={loading || meetingsLoading}
					>
						<RefreshCw size={16} aria-hidden="true" />
						Odśwież
					</button>
				</div>
			</header>

			<div className={styles.layout}>
				<section
					className={styles.detailStage}
					aria-label="Spotkania i raporty"
				>
					<div
						key={`${selectedPillarId ?? "none"}-${tab}-${selectedMeetingId ?? "list"}`}
						className={`${styles.detailPane} ${
							slideDir === "forward"
								? styles["detailPane--forward"]
								: styles["detailPane--backward"]
						}`}
					>
						{tab !== "reports" &&
							!selectedMeetingId &&
							lowAttendanceMeetings.length > 0 && (
								<section
									className={styles.alertBanner}
									role="alert"
									aria-label="Alert niskiej frekwencji"
								>
									<div className={styles.alertContent}>
										<div className={styles.alertTitle}>
											<AlertTriangle size={18} aria-hidden="true" />
											<strong>
												Spotkania poniżej {LOW_ATTENDANCE_THRESHOLD}%:{" "}
												{lowAttendanceMeetings.length}
											</strong>
										</div>
										<span className={styles.alertNames}>
											{lowAttendanceMeetings.map((m) => m.title).join(" · ")}
										</span>
									</div>
									<div className={styles.alertActions}>
										<button
											type="button"
											className={styles.primaryBtn}
											disabled={remindingMeetingIds.includes(
												lowAttendanceMeetings[0].id,
											)}
											onClick={() =>
												handleRemindMeeting(lowAttendanceMeetings[0].id)
											}
										>
											<BellRing size={15} aria-hidden="true" />
											Wyślij upomnienie
										</button>
									</div>
								</section>
							)}

						{tab !== "reports" && (
							<section
								className={styles.statsGrid}
								aria-label="Podsumowanie frekwencji"
							>
								<StatCard
									label="Spotkania"
									value={String(summaryStats.meetingsCount)}
									sub={`sprawdzone: ${summaryStats.checkedCount}`}
								/>
								<StatCard
									label="Obecności"
									value={String(summaryStats.presentTotal)}
								/>
								<StatCard
									label="Nieobecności"
									value={String(summaryStats.absentTotal)}
								/>
								<StatCard
									label="Usprawiedliwienia"
									value={String(summaryStats.excusedTotal)}
								/>
								<StatCard
									label="Średnia w widoku"
									value={summaryStats.rate ? `${summaryStats.rate}%` : "-"}
								/>
							</section>
						)}

						{tab === "reports" ? (
							<section className={styles.panel}>
								<Reports />
							</section>
						) : selectedMeetingId ? (
							<section className={styles.panel}>
								<MeetingDetails
									meetingId={selectedMeetingId}
									onBack={() => {
										setSelectedMeetingId(null);
										reloadMeetings();
									}}
								/>
							</section>
						) : (
							<section className={styles.panel}>
								{subteams.length > 0 && (
									<div className={styles.subteamTabs}>
										<button
											type="button"
											className={
												selectedSubteamId === null
													? styles.segmentedBtnActive
													: styles.secondaryBtn
											}
											onClick={() => setSelectedSubteamId(null)}
										>
											Cały filar
										</button>
										{subteams.map((st) => (
											<button
												key={st.id}
												type="button"
												className={
													selectedSubteamId === st.id
														? styles.segmentedBtnActive
														: styles.secondaryBtn
												}
												onClick={() => setSelectedSubteamId(st.id)}
											>
												<span>{st.name}</span>
												<span className={styles.sectionCount}>
													{st.meetings_count}
												</span>
											</button>
										))}
									</div>
								)}

								<div className={styles.sectionHeaderRow}>
									<h2 className={styles.sectionTitle}>
										{tab === "current" ? "Aktualne spotkania" : "Archiwum"}
										<span className={styles.sectionCount}>
											{meetings.length}
										</span>
									</h2>
								</div>

								{meetingsLoading ? (
									<div className={styles.stateBox}>Ładowanie spotkań…</div>
								) : meetings.length === 0 ? (
									<div className={styles.stateBox}>
										{tab === "current"
											? "Brak aktualnych spotkań."
											: "Brak zarchiwizowanych spotkań."}
									</div>
								) : (
									<div className={styles.tableWrapper}>
										<div className={styles.attendanceHeader}>
											<div />
											<div>Spotkanie</div>
											<div>Data</div>
											<div>Status</div>
											<div>Obecni</div>
											<div>Nieobecni</div>
											<div>Uspraw.</div>
											<div>Akcje</div>
										</div>

										{meetings.map((m) => {
											const sending = remindingMeetingIds.includes(m.id);
											return (
												<div key={m.id} className={styles.attendanceRow}>
													<div>
														<div
															className={styles.avatarSmall}
															aria-hidden="true"
														>
															<CalendarCheck size={15} />
														</div>
													</div>
													<div>
														<button
															type="button"
															className={styles.rowSelectBtn}
															onClick={() => setSelectedMeetingId(m.id)}
														>
															<span className={styles.memberName}>
																{m.title}
																{m.subteam_name && (
																	<span className={styles.leaderBadge}>
																		{m.subteam_name}
																	</span>
																)}
															</span>
														</button>
													</div>
													<div className={styles.mutedCell}>
														{new Date(m.meeting_date).toLocaleDateString(
															"pl-PL",
															{
																day: "2-digit",
																month: "2-digit",
																year: "numeric",
															},
														)}
													</div>
													<div>
														{m.attendance_checked ? (
															<span className={styles.leastLoadedTag}>
																<Check size={12} aria-hidden="true" />{" "}
																Sprawdzone
															</span>
														) : (
															<span className={styles.tagWarn}>
																<Clock size={12} aria-hidden="true" /> Nie
																sprawdzone
															</span>
														)}
													</div>
													<div className={styles.presentCell}>
														{m.present_count}
													</div>
													<div className={styles.absentCell}>
														{m.absent_count}
													</div>
													<div className={styles.excusedCell}>
														{m.excused_count}
													</div>
													<div className={styles.rowActions}>
														<button
															type="button"
															className={
																m.attendance_checked
																	? styles.secondaryBtn
																	: styles.primaryBtn
															}
															onClick={() => setSelectedMeetingId(m.id)}
														>
															{m.attendance_checked ? "Edytuj" : "Sprawdź"}
														</button>
														{m.attendance_checked && m.absent_count > 0 && (
															<button
																type="button"
																className={styles.secondaryBtn}
																disabled={sending}
																onClick={() => handleRemindMeeting(m.id)}
																aria-label={`Upomnij dla ${m.title}`}
															>
																<BellRing size={14} aria-hidden="true" />
															</button>
														)}
													</div>
												</div>
											);
										})}
									</div>
								)}
							</section>
						)}
					</div>
				</section>

				<aside className={styles.treePane} aria-label="Filary i sekcje">
					{pillars.length > 1 && (
						<label className={styles.sideSearch}>
							<Search size={16} aria-hidden="true" />
							<input
								type="search"
								value={pillarFilter}
								onChange={(e) => setPillarFilter(e.target.value)}
								placeholder="Filtruj filary…"
							/>
							{pillarFilter && (
								<button
									type="button"
									className={styles.iconClear}
									onClick={() => setPillarFilter("")}
									aria-label="Wyczyść filtr"
								>
									<X size={14} aria-hidden="true" />
								</button>
							)}
						</label>
					)}

					<div className={styles.treeList}>
						{visiblePillars.map((pillar) => {
							const isSelected = pillar.pillar_id === selectedPillarId;
							const isExpanded = expandedPillarIds.includes(pillar.pillar_id);

							return (
								<div key={pillar.pillar_id} className={styles.treeBranch}>
									<div
										className={`${styles.treeItem} ${
											isSelected && !isExpanded
												? styles["treeItem--active"]
												: isSelected
													? styles["treeItem--parentActive"]
													: ""
										}`}
									>
										<button
											type="button"
											className={styles.caret}
											onClick={() => toggleExpandPillar(pillar.pillar_id)}
											aria-expanded={isExpanded}
											aria-label={
												isExpanded
													? `Zwiń ${pillar.pillar_label}`
													: `Rozwiń ${pillar.pillar_label}`
											}
										>
											{isExpanded ? (
												<ChevronDown size={17} aria-hidden="true" />
											) : (
												<ChevronRight size={17} aria-hidden="true" />
											)}
										</button>

										<button
											type="button"
											className={styles.treeItem__select}
											aria-current={isSelected ? "true" : undefined}
											onClick={() => {
												if (isSelected) {
													toggleExpandPillar(pillar.pillar_id);
												} else {
													handleSelectPillar(pillar.pillar_id, "current");
												}
											}}
										>
											<span className={styles.treeItem__icon}>
												<Layers size={17} aria-hidden="true" />
											</span>
											<span className={styles.treeItem__name}>
												{pillar.pillar_label}
											</span>
											<span className={styles.sectionCount}>
												{pillar.attendance_percentage.toFixed(0)}%
											</span>
										</button>
									</div>

									{isExpanded && (
										<div className={styles.subTabsTree}>
											{SECTION_TABS.map((section) => {
												const isTabActive = isSelected && tab === section.id;
												return (
													<button
														key={section.id}
														type="button"
														aria-current={isTabActive ? "page" : undefined}
														className={`${styles.subTabItem} ${
															isTabActive ? styles["subTabItem--active"] : ""
														}`}
														onClick={() =>
															handleSelectPillar(pillar.pillar_id, section.id)
														}
													>
														{section.icon}
														<span>{section.label}</span>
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

			{showCreateModal && selectedPillarId && !isPreview && (
				<CreateMeetingModal
					pillarId={selectedPillarId}
					subteams={subteams}
					defaultSubteamId={selectedSubteamId}
					onClose={() => setShowCreateModal(false)}
					onCreated={() => {
						setShowCreateModal(false);
						reloadMeetings();
					}}
				/>
			)}

			{showCreatePillarModal && (
				<div
					className={styles.modalBackdrop}
					role="dialog"
					aria-modal="true"
					aria-labelledby="create-pillar-title"
					onClick={() => setShowCreatePillarModal(false)}
				>
					<form
						className={styles.modal}
						onSubmit={handleCreatePillar}
						onClick={(e) => e.stopPropagation()}
					>
						<div className={styles.modalHeader}>
							<h2 id="create-pillar-title" className={styles.modalTitle}>
								Nowy filar / zespół
							</h2>
							<button
								type="button"
								className={styles.modalCloseBtn}
								onClick={() => setShowCreatePillarModal(false)}
								aria-label="Zamknij"
							>
								<X size={18} aria-hidden="true" />
							</button>
						</div>

						<div className={styles.modalForm}>
							<label className={styles.modalField}>
								<span>Nazwa filaru / zespołu</span>
								<input
									type="text"
									value={newPillarName}
									onChange={(e) => setNewPillarName(e.target.value)}
									placeholder="np. Zespół ds. Rozwoju"
									required
								/>
							</label>

							<label className={styles.modalField}>
								<span>ID powiązanego zespołu (opcjonalnie)</span>
								<input
									type="number"
									value={newPillarTeamId}
									onChange={(e) => setNewPillarTeamId(e.target.value)}
									placeholder="np. 12"
								/>
							</label>
						</div>

						<div className={styles.modalActions}>
							<button
								type="button"
								className={styles.cancelBtn}
								onClick={() => setShowCreatePillarModal(false)}
							>
								Anuluj
							</button>
							<button
								type="submit"
								className={styles.saveBtn}
								disabled={creatingPillar}
							>
								{creatingPillar ? "Tworzenie…" : "Utwórz"}
							</button>
						</div>
					</form>
				</div>
			)}

			{showMembersModal && selectedPillar && (
				<div
					className={styles.modalBackdrop}
					role="dialog"
					aria-modal="true"
					aria-labelledby="pillar-members-title"
					onClick={() => setShowMembersModal(false)}
				>
					<div className={styles.modal} onClick={(e) => e.stopPropagation()}>
						<div className={styles.modalHeader}>
							<h2 id="pillar-members-title" className={styles.modalTitle}>
								Członkowie: {selectedPillar.pillar_label}
							</h2>
							<button
								type="button"
								className={styles.modalCloseBtn}
								onClick={() => setShowMembersModal(false)}
								aria-label="Zamknij"
							>
								<X size={18} aria-hidden="true" />
							</button>
						</div>

						<label className={styles.sideSearch}>
							<Search size={16} aria-hidden="true" />
							<input
								type="search"
								value={memberSearch}
								onChange={(e) => setMemberSearch(e.target.value)}
								placeholder="Szukaj po imieniu, nazwisku lub e-mailu…"
							/>
						</label>

						{membersLoading ? (
							<div className={styles.stateBox}>Ładowanie osób…</div>
						) : (
							<div className={styles.memberChecklist}>
								{filteredUsers.map((u) => {
									const checked = selectedMemberIds.includes(u.id);
									return (
										<label key={u.id} className={styles.memberCheckRow}>
											<input
												type="checkbox"
												checked={checked}
												onChange={() => toggleMemberSelection(u.id)}
											/>
											<span>
												<strong>
													{`${u.first_name || ""} ${u.last_name || ""}`.trim() ||
														u.email ||
														`User #${u.id}`}
												</strong>
												{u.email && <small> · {u.email}</small>}
											</span>
										</label>
									);
								})}
								{filteredUsers.length === 0 && (
									<div className={styles.stateBox}>Brak pasujących osób.</div>
								)}
							</div>
						)}

						<div className={styles.modalActions}>
							<button
								type="button"
								className={styles.cancelBtn}
								onClick={() => setShowMembersModal(false)}
							>
								Anuluj
							</button>
							<button
								type="button"
								className={styles.saveBtn}
								disabled={savingMembers}
								onClick={handleSaveMembers}
							>
								{savingMembers
									? "Zapisywanie…"
									: `Zapisz (${selectedMemberIds.length})`}
							</button>
						</div>
					</div>
				</div>
			)}
		</main>
	);
}
