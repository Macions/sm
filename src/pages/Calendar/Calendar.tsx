import { useEffect, useMemo, useState, useCallback } from "react";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import listPlugin from "@fullcalendar/list";
import interactionPlugin from "@fullcalendar/interaction";
import { toast } from "react-hot-toast";
import {
	Video,
	Link2,
	AlertCircle,
	Calendar as CalendarIcon,
	Clock,
	User,
	Tag,
	X,
	RefreshCw,
} from "lucide-react";
import styles from "./Calendar.module.css";
import { logger } from "@/utils/logger";

type TaskStatus = "todo" | "in_progress" | "review" | "done";
type TaskPriority = "low" | "medium" | "high" | "urgent";
type EventSourceFilter = "all" | "google" | "system" | "project";

export type CalendarEventItem = {
	id: string;
	title: string;
	description: string;
	start: string;
	end?: string;
	allDay?: boolean;
	source: "google" | "system" | "project";
	status?: TaskStatus | string;
	priority?: TaskPriority;
	assignedToName?: string;
	pillar?: string;
	tags?: string[];
	hangoutLink?: string | null;
	hasMeeting?: boolean;
	htmlLink?: string;
	absenceReported?: boolean;
	absentees?: Array<{
		userId: number;
		userName: string;
		userEmail: string;
		reportedAt: string;
	}>;
	isOrganizer?: boolean;
};

interface CalendarProps {
	projects?: Array<{
		id: string;
		name: string;
		description?: string;
		pillar?: string;
		status?: string;
		estimated_end?: string;
	}>;
	embedded?: boolean;
}

const API_URL = import.meta.env.VITE_API_URL || "";

const toText = (value: unknown, fallback = ""): string => {
	if (value == null) return fallback;
	if (
		typeof value === "string" ||
		typeof value === "number" ||
		typeof value === "boolean"
	) {
		return String(value);
	}
	if (typeof value === "object") {
		const record = value as Record<string, unknown>;
		if (typeof record.name === "string") return record.name;
		if (typeof record.title === "string") return record.title;
		if (typeof record.message === "string") return record.message;
	}
	return fallback;
};

const toErrorMessage = (error: unknown): string => {
	if (error instanceof Error) return error.message;
	if (typeof error === "object" && error !== null) {
		try {
			return JSON.stringify(error);
		} catch {
			return "Nieznany błąd obiektu";
		}
	}
	return String(error);
};

const SOURCE_STYLE: Record<
	CalendarEventItem["source"],
	{ bg: string; border: string; text: string; label: string; dot: string }
> = {
	google: {
		bg: "#e8f0fe",
		border: "#1a73e8",
		text: "#174ea6",
		label: "Google Calendar",
		dot: "#1a73e8",
	},
	system: {
		bg: "#ede9fe",
		border: "#5b46e5",
		text: "#4c38c9",
		label: "Zadanie",
		dot: "#7c3aed",
	},
	project: {
		bg: "#dcfce7",
		border: "#16a34a",
		text: "#166534",
		label: "Projekt",
		dot: "#16a34a",
	},
};

export function Calendar({ projects = [], embedded = false }: CalendarProps) {
	const [tasks, setTasks] = useState<any[]>([]);
	const [googleEvents, setGoogleEvents] = useState<any[]>([]);
	const [isGoogleAuth, setIsGoogleAuth] = useState(false);
	const [loading, setLoading] = useState(true);
	const [syncing, setSyncing] = useState(false);
	const [sourceFilter, setSourceFilter] = useState<EventSourceFilter>("all");
	const [selectedEvent, setSelectedEvent] = useState<CalendarEventItem | null>(
		null,
	);
	const [isReportingAbsence, setIsReportingAbsence] = useState(false);
	const [isMobile, setIsMobile] = useState(() =>
		typeof window !== "undefined" ? window.innerWidth <= 768 : false,
	);

	useEffect(() => {
		const onResize = () => setIsMobile(window.innerWidth <= 768);
		window.addEventListener("resize", onResize);
		return () => window.removeEventListener("resize", onResize);
	}, []);

	const fetchGoogleEvents = useCallback(async () => {
		const token = localStorage.getItem("accessToken");
		if (!token) return;
		const res = await fetch(`${API_URL}/api/calendar/events`, {
			headers: { Authorization: `Bearer ${token}` },
			cache: "no-store",
		});
		if (res.ok) {
			const data = await res.json();
			setGoogleEvents(Array.isArray(data) ? data : []);
		}
	}, []);

	const loadAll = useCallback(async () => {
		setLoading(true);
		try {
			const token = localStorage.getItem("accessToken");
			if (!token) return;

			const [tasksRes, statusRes] = await Promise.all([
				fetch(`${API_URL}/api/tasks`, {
					headers: { Authorization: `Bearer ${token}` },
				}),
				fetch(`${API_URL}/api/calendar/status`, {
					headers: { Authorization: `Bearer ${token}` },
					cache: "no-store",
				}),
			]);

			if (tasksRes.ok) {
				const data = await tasksRes.json();
				setTasks(Array.isArray(data) ? data : []);
			}

			if (statusRes.ok) {
				const statusData = await statusRes.json();
				const authed = Boolean(statusData?.authenticated);
				setIsGoogleAuth(authed);
				if (authed) {
					await fetchGoogleEvents();
				}
			}
		} catch (err) {
			logger.error("[Calendar] Błąd ładowania:", toErrorMessage(err));
		} finally {
			setLoading(false);
		}
	}, [fetchGoogleEvents]);

	useEffect(() => {
		loadAll();
	}, [loadAll]);

	const handleSync = async () => {
		setSyncing(true);
		try {
			await loadAll();
			toast.success("Kalendarz zsynchronizowany");
		} finally {
			setSyncing(false);
		}
	};

	const canReportAbsence = (eventDate: string): boolean => {
		if (!eventDate) return false;
		const now = new Date();
		const event = new Date(eventDate);
		if (Number.isNaN(event.getTime())) return false;
		const nowMidnight = new Date(
			now.getFullYear(),
			now.getMonth(),
			now.getDate(),
		);
		const eventMidnight = new Date(
			event.getFullYear(),
			event.getMonth(),
			event.getDate(),
		);
		return (eventMidnight.getTime() - nowMidnight.getTime()) / 86_400_000 >= 1;
	};

	const handleReportAbsence = async (ev: CalendarEventItem) => {
		try {
			setIsReportingAbsence(true);
			const token = localStorage.getItem("accessToken");
			if (!token) {
				toast.error("Musisz być zalogowany");
				return;
			}

			const cleanId = ev.id.replace(/^google-/, "");
			const res = await fetch(
				`${API_URL}/api/calendar/events/${cleanId}/absence`,
				{
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						Authorization: `Bearer ${token}`,
					},
					body: JSON.stringify({
						eventTitle: ev.title,
						eventDate: ev.start,
					}),
				},
			);

			if (res.ok) {
				toast.success("Zgłoszono nieobecność");
				await fetchGoogleEvents();
				setSelectedEvent(null);
			} else {
				const err = await res.json().catch(() => ({}));
				toast.error(toText(err?.message, "Nie udało się zgłosić nieobecności"));
			}
		} catch (err) {
			logger.error("[Calendar] Błąd nieobecności:", toErrorMessage(err));
			toast.error("Nie udało się zgłosić nieobecności");
		} finally {
			setIsReportingAbsence(false);
		}
	};

	const unifiedEvents = useMemo<CalendarEventItem[]>(() => {
		const taskItems: CalendarEventItem[] = tasks
			.filter((t) => t?.dueDate)
			.map((t) => ({
				id: `task-${toText(t.id)}`,
				title: toText(t.title, "Bez tytułu"),
				description: toText(t.description),
				start: toText(t.dueDate),
				source: "system",
				status: toText(t.status, "todo"),
				priority: (t.priority as TaskPriority) || "medium",
				assignedToName: toText(t.assignedToName, "System"),
				pillar: t.pillar ? toText(t.pillar) : undefined,
				tags: Array.isArray(t.tags)
					? t.tags.map((tag: unknown) => toText(tag))
					: [],
			}));

		const googleItems: CalendarEventItem[] = isGoogleAuth
			? googleEvents
					.filter((e) => e?.start?.dateTime || e?.start?.date)
					.map((e) => {
						const hangoutLink =
							e.hangoutLink || e.conferenceData?.entryPoints?.[0]?.uri || null;
						return {
							id: `google-${toText(e.id)}`,
							title: toText(e.summary, "Bez tytułu"),
							description: toText(e.description),
							start: toText(e.start.dateTime || e.start.date),
							end:
								e.end?.dateTime || e.end?.date
									? toText(e.end.dateTime || e.end.date)
									: undefined,
							allDay: !e.start.dateTime,
							source: "google",
							assignedToName: "Google Calendar",
							hangoutLink: hangoutLink ? toText(hangoutLink) : null,
							hasMeeting: Boolean(hangoutLink),
							htmlLink: toText(e.htmlLink),
							absenceReported: Boolean(e.absenceReported),
							absentees: Array.isArray(e.absentees)
								? e.absentees.map((a: any, idx: number) => ({
										userId: Number(a?.userId ?? idx),
										userName: toText(a?.userName, "Użytkownik"),
										userEmail: toText(a?.userEmail),
										reportedAt: toText(a?.reportedAt),
									}))
								: [],
							isOrganizer: Boolean(e.isOrganizer),
						};
					})
			: [];

		const projectItems: CalendarEventItem[] = projects
			.filter((p) => p.estimated_end)
			.map((p) => ({
				id: `project-${toText(p.id)}`,
				title: `Deadline: ${toText(p.name, "Projekt")}`,
				description: toText(p.description),
				start: toText(p.estimated_end),
				allDay: true,
				source: "project",
				status: toText(p.status, "planning"),
				pillar: p.pillar ? toText(p.pillar) : undefined,
				assignedToName: "Projekt",
			}));

		const all = [...taskItems, ...googleItems, ...projectItems];
		return sourceFilter === "all"
			? all
			: all.filter((item) => item.source === sourceFilter);
	}, [tasks, googleEvents, isGoogleAuth, projects, sourceFilter]);

	const fcEvents = useMemo(
		() =>
			unifiedEvents.map((ev) => {
				const palette = SOURCE_STYLE[ev.source];
				return {
					id: ev.id,
					title: ev.title,
					start: ev.start,
					end: ev.end,
					allDay: ev.allDay,
					backgroundColor: palette.bg,
					borderColor: palette.border,
					textColor: palette.text,
					extendedProps: { raw: ev },
				};
			}),
		[unifiedEvents],
	);

	if (loading) {
		return <div className={styles.loadingState}>Ładowanie kalendarza...</div>;
	}

	return (
		<div
			className={`${styles.wrapper} ${embedded ? styles["wrapper--embedded"] : ""}`}
		>
			<div className={styles.toolbar}>
				<div className={styles.filters}>
					{(
						[
							["all", "Wszystko", "#5b46e5"],
							["google", "Google Calendar", SOURCE_STYLE.google.dot],
							["system", "Zadania", SOURCE_STYLE.system.dot],
							["project", "Projekty", SOURCE_STYLE.project.dot],
						] as const
					).map(([key, label, dotColor]) => (
						<button
							key={key}
							type="button"
							onClick={() => setSourceFilter(key)}
							className={`${styles.filterBtn} ${
								sourceFilter === key ? styles["filterBtn--active"] : ""
							}`}
						>
							<span
								className={styles.filterDot}
								style={{ backgroundColor: dotColor }}
							/>
							{label}
						</button>
					))}
				</div>

				<button
					type="button"
					onClick={handleSync}
					disabled={syncing}
					className={styles.syncBtn}
				>
					<RefreshCw
						size={14}
						className={syncing ? styles.spinIcon : undefined}
					/>
					{syncing ? "Synchronizacja..." : "Odśwież"}
				</button>
			</div>

			<div className={styles.calendarHost}>
				<FullCalendar
					key={isMobile ? "m" : "d"}
					plugins={[
						dayGridPlugin,
						timeGridPlugin,
						listPlugin,
						interactionPlugin,
					]}
					initialView={isMobile ? "listWeek" : "dayGridMonth"}
					locale="pl"
					firstDay={1}
					buttonText={{
						today: "Dziś",
						month: "Miesiąc",
						week: "Tydzień",
						day: "Dzień",
						list: "Lista",
					}}
					events={fcEvents as any}
					height="auto"
					dayMaxEvents={3}
					nowIndicator
					headerToolbar={
						isMobile
							? {
									left: "prev,next",
									center: "title",
									right: "listWeek,dayGridMonth",
								}
							: {
									left: "prev,next today",
									center: "title",
									right: "dayGridMonth,timeGridWeek,timeGridDay,listWeek",
								}
					}
					eventClick={(info) => {
						const raw = info.event.extendedProps?.raw as
							| CalendarEventItem
							| undefined;
						if (raw) setSelectedEvent(raw);
					}}
				/>
			</div>

			{selectedEvent && (
				<div
					className={styles.modalOverlay}
					onClick={() => setSelectedEvent(null)}
				>
					<div className={styles.modal} onClick={(e) => e.stopPropagation()}>
						<div className={styles.modalHeader}>
							<h3 className={styles.modalTitle}>{selectedEvent.title}</h3>
							<button
								type="button"
								className={styles.modalClose}
								onClick={() => setSelectedEvent(null)}
							>
								<X size={18} />
							</button>
						</div>

						<span
							className={styles.sourcePill}
							style={{
								backgroundColor: SOURCE_STYLE[selectedEvent.source].bg,
								color: SOURCE_STYLE[selectedEvent.source].text,
							}}
						>
							{SOURCE_STYLE[selectedEvent.source].label}
						</span>

						<p className={styles.modalDescription}>
							{selectedEvent.description || "Brak opisu"}
						</p>

						<div className={styles.metaGrid}>
							<span className={styles.metaItem}>
								<User size={15} /> {selectedEvent.assignedToName || "System"}
							</span>
							<span className={styles.metaItem}>
								<CalendarIcon size={15} />
								{new Date(selectedEvent.start).toLocaleDateString("pl-PL")}
							</span>
							{!selectedEvent.allDay && (
								<span className={styles.metaItem}>
									<Clock size={15} />
									{new Date(selectedEvent.start).toLocaleTimeString("pl-PL", {
										hour: "2-digit",
										minute: "2-digit",
									})}
								</span>
							)}
							{selectedEvent.pillar && (
								<span className={styles.metaItem}>
									<Tag size={15} /> {selectedEvent.pillar}
								</span>
							)}
						</div>

						{selectedEvent.source === "google" && selectedEvent.hangoutLink && (
							<a
								href={selectedEvent.hangoutLink}
								target="_blank"
								rel="noopener noreferrer"
								className={styles.meetBtn}
							>
								<Video size={16} /> Dołącz do Google Meet <Link2 size={14} />
							</a>
						)}

						{selectedEvent.source === "google" &&
							selectedEvent.isOrganizer &&
							selectedEvent.absentees &&
							selectedEvent.absentees.length > 0 && (
								<div className={styles.absenteesBox}>
									<div className={styles.absenteesTitle}>
										Zgłoszone nieobecności ({selectedEvent.absentees.length})
									</div>
									{selectedEvent.absentees.map((a) => (
										<div key={a.userId} className={styles.absenteeRow}>
											{a.userName} ({a.userEmail})
										</div>
									))}
								</div>
							)}

						{selectedEvent.source === "google" &&
							(selectedEvent.absenceReported ? (
								<div className={styles.absenceReported}>
									<AlertCircle size={16} /> Nieobecność została już zgłoszona
								</div>
							) : (
								<button
									type="button"
									className={styles.absenceBtn}
									disabled={
										isReportingAbsence || !canReportAbsence(selectedEvent.start)
									}
									onClick={() => handleReportAbsence(selectedEvent)}
								>
									{isReportingAbsence
										? "Zgłaszanie..."
										: canReportAbsence(selectedEvent.start)
											? "Zgłoś nieobecność"
											: "Nieobecność możliwa min. 24h przed"}
								</button>
							))}
					</div>
				</div>
			)}
		</div>
	);
}

export default Calendar;
