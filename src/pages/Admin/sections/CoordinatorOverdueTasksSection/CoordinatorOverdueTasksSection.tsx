import React, { useState, useEffect, useMemo, useCallback } from "react";
import toast from "react-hot-toast";
import {
	AlertTriangle,
	RefreshCw,
	Search,
	Calendar,
	User,
	Users,
	Bell,
	FolderKanban,
} from "lucide-react";
import api from "@/api/axios";
import { logger } from "@/utils/logger";
import { SectionLoader } from "../../components/SectionLoader";

interface CoordinatorOverdueTasksSectionProps {
	isOpen: boolean;
	onLoaded?: () => void;
	canManage?: boolean;
}

interface MemberLite {
	id: string;
	name: string;
	role: string;
	teamName?: string;
	pillarName?: string;
	isLeader?: boolean;
	isTeamCoordinator?: boolean;
	isPillarCoordinator?: boolean;
}

interface TeamLite {
	id?: string;
	name: string;
	coordinatorId?: string;
	coordinatorName?: string;
}

interface OverdueAssignee {
	id: string;
	userId: string;
	userName: string;
	status: "todo" | "in_progress" | "review" | "done";
}

interface OverdueTaskItem {
	id: string;
	title: string;
	description?: string;
	status: "todo" | "in_progress" | "review" | "done";
	priority: "low" | "medium" | "high" | "urgent";
	dueDate: string;
	createdBy: string;
	createdByName: string;
	createdByRole?: string;
	coordinatorId?: string;
	coordinatorName?: string;
	assignedTo: string;
	assignedToName: string;
	assignedUsers?: string[];
	assignees?: OverdueAssignee[];
	assignedType?: string;
	assignedGroup?: string;
	projectName?: string;
	pillar?: string;
	remindersCount?: number;
	lastRemindedAt?: string;
	daysOverdue: number;
}

const STATUS_LABELS: Record<OverdueTaskItem["status"], string> = {
	todo: "Do zrobienia",
	in_progress: "W trakcie",
	review: "Do weryfikacji",
	done: "Zakończone",
};

const PRIORITY_LABELS: Record<OverdueTaskItem["priority"], string> = {
	low: "Niski",
	medium: "Średni",
	high: "Wysoki",
	urgent: "Krytyczny",
};

const ELEVATED_ROLES = new Set([
	"admin",
	"board",
	"zarząd",
	"prezes",
	"wiceprezes",
]);

const isElevatedRole = (role?: string) =>
	Boolean(role && ELEVATED_ROLES.has(role.trim().toLowerCase()));

const isCoordinatorUser = (member?: MemberLite) => {
	if (!member) return false;
	if (
		member.isLeader ||
		member.isTeamCoordinator ||
		member.isPillarCoordinator
	) {
		return true;
	}
	const r = (member.role || "").toLowerCase();
	return (
		r.includes("coord") ||
		r.includes("koordynator") ||
		r.includes("leader") ||
		r.includes("lider")
	);
};

const calcDaysOverdue = (dueDate: string) => {
	const diff = Date.now() - new Date(dueDate).getTime();
	return Math.max(1, Math.ceil(diff / (1000 * 60 * 60 * 24)));
};

export function CoordinatorOverdueTasksSection({
	isOpen,
	onLoaded,
	canManage = false,
}: CoordinatorOverdueTasksSectionProps) {
	const [tasks, setTasks] = useState<OverdueTaskItem[]>([]);
	const [loading, setLoading] = useState(false);
	const [hasFetched, setHasFetched] = useState(false);
	const [search, setSearch] = useState("");
	const [coordinatorFilter, setCoordinatorFilter] = useState("all");
	const [pillarFilter, setPillarFilter] = useState("all");
	const [remindingId, setRemindingId] = useState<string | null>(null);

	const fetchOverdueTasks = useCallback(async () => {
		setLoading(true);
		try {
			// 1. Próba dedykowanego endpointu backendowego
			try {
				const { data } = await api.get("/admin/tasks/coordinator-overdue");
				const list = Array.isArray(data?.tasks)
					? data.tasks
					: Array.isArray(data)
						? data
						: [];
				const mapped: OverdueTaskItem[] = list.map((t: any) => {
					const rawAssignees = Array.isArray(t.assignees) ? t.assignees : [];
					const assignees: OverdueAssignee[] = rawAssignees.map((a: any) => ({
						id: String(a.id ?? a.userId ?? a.user_id ?? ""),
						userId: String(a.userId ?? a.user_id ?? ""),
						userName: a.userName || a.user_name || "Nieznany",
						status: (a.status as OverdueAssignee["status"]) || "todo",
					}));

					return {
						id: String(t.id),
						title: t.title || "Bez tytułu",
						description: t.description || "",
						status: (t.status as OverdueTaskItem["status"]) || "todo",
						priority: (t.priority as OverdueTaskItem["priority"]) || "medium",
						dueDate: t.dueDate || t.due_date || "",
						createdBy: String(t.createdBy ?? t.created_by ?? ""),
						createdByName: t.createdByName || t.created_by_name || "Nieznany",
						createdByRole: t.createdByRole || t.created_by_role || "",
						coordinatorId:
							(t.coordinatorId ?? t.coordinator_id)
								? String(t.coordinatorId ?? t.coordinator_id)
								: undefined,
						coordinatorName: t.coordinatorName || t.coordinator_name || "",
						assignedTo: String(t.assignedTo ?? t.assigned_to ?? ""),
						assignedToName:
							t.assignedToName || t.assigned_to_name || "Nieprzypisany",
						assignedUsers: Array.isArray(t.assignedUsers)
							? t.assignedUsers.map(String)
							: assignees.map((a) => a.userId).filter(Boolean),
						assignees,
						assignedType: t.assignedType || t.assigned_type || "user",
						assignedGroup: t.assignedGroup || t.assigned_group || "",
						projectName: t.project?.name || t.projectName || "",
						pillar: t.pillar || "",
						remindersCount: Number(t.remindersCount ?? t.reminders_count ?? 0),
						lastRemindedAt: t.lastRemindedAt || t.last_reminded_at,
						daysOverdue:
							Number(t.daysOverdue) ||
							calcDaysOverdue(
								t.dueDate || t.due_date || new Date().toISOString(),
							),
					};
				});
				setTasks(mapped);
				return;
			} catch (err: any) {
				if (err?.response?.status && err.response.status !== 404) {
					throw err;
				}
			}

			// 2. Fallback: wyliczenie na podstawie /tasks, /members i /teams
			const [tasksRes, membersRes, teamsRes] = await Promise.all([
				api.get("/tasks"),
				api.get("/members"),
				api.get("/teams").catch(() => ({ data: [] })),
			]);

			const rawTasks = Array.isArray(tasksRes.data) ? tasksRes.data : [];
			const rawMembers = Array.isArray(membersRes.data) ? membersRes.data : [];
			const rawTeams = Array.isArray(teamsRes.data) ? teamsRes.data : [];

			const membersMap = new Map<string, MemberLite>();
			rawMembers.forEach((m: any) => {
				const id = String(m.id ?? "");
				if (!id) return;
				membersMap.set(id, {
					id,
					name:
						`${m.first_name || m.firstName || ""} ${
							m.last_name || m.lastName || ""
						}`.trim() ||
						m.email ||
						"Nieznany",
					role: m.role || "member",
					teamName: m.teamName || m.team_name,
					pillarName: m.pillarName || m.pillar_name,
					isLeader: Boolean(m.isLeader ?? m.is_leader),
					isTeamCoordinator: Boolean(
						m.isTeamCoordinator ?? m.is_team_coordinator,
					),
					isPillarCoordinator: Boolean(
						m.isPillarCoordinator ?? m.is_pillar_coordinator,
					),
				});
			});

			const coordinatorIdsFromTeams = new Set<string>();
			const teamsByName = new Map<string, TeamLite>();
			rawTeams.forEach((t: any) => {
				const coordId =
					t.coordinator_id ?? t.coordinatorId ?? t.coordinator?.id;
				if (coordId) coordinatorIdsFromTeams.add(String(coordId));
				if (t?.name) {
					teamsByName.set(String(t.name), {
						id: t.id ? String(t.id) : undefined,
						name: String(t.name),
						coordinatorId: coordId ? String(coordId) : undefined,
						coordinatorName:
							t.coordinator_name ||
							t.coordinatorName ||
							(t.coordinator
								? `${t.coordinator.first_name || ""} ${
										t.coordinator.last_name || ""
									}`.trim()
								: undefined),
					});
				}
			});

			const now = Date.now();
			const filtered: OverdueTaskItem[] = rawTasks
				.filter((t: any) => {
					const dueRaw = t.dueDate || t.due_date;
					if (!dueRaw) return false;
					if (new Date(dueRaw).getTime() >= now) return false;

					const rawAssignees = Array.isArray(t.assignees) ? t.assignees : [];
					if (rawAssignees.length > 0) {
						const allDone = rawAssignees.every(
							(a: any) => String(a.status) === "done",
						);
						if (allDone) return false;
					} else if ((t.status || "todo") === "done") {
						return false;
					}

					const createdBy = String(t.created_by ?? t.createdBy ?? "");
					const coordinatorId = String(
						t.coordinator_id ?? t.coordinatorId ?? "",
					);
					const creator = membersMap.get(createdBy);
					const coord = coordinatorId
						? membersMap.get(coordinatorId)
						: undefined;

					const assignedByCoordinator =
						isCoordinatorUser(creator) ||
						isCoordinatorUser(coord) ||
						coordinatorIdsFromTeams.has(createdBy) ||
						(coordinatorId && coordinatorIdsFromTeams.has(coordinatorId));

					if (!assignedByCoordinator) return false;

					let assignedUsers = t.assigned_users || t.assignedUsers || [];
					if (typeof assignedUsers === "string") {
						try {
							assignedUsers = JSON.parse(assignedUsers);
						} catch {
							assignedUsers = assignedUsers.split(",").filter(Boolean);
						}
					}
					const assigneeIds: string[] = Array.isArray(assignedUsers)
						? assignedUsers.map(String)
						: [];
					const primaryAssigneeId = String(t.assigned_to ?? t.assignedTo ?? "");
					if (primaryAssigneeId && !assigneeIds.includes(primaryAssigneeId)) {
						assigneeIds.push(primaryAssigneeId);
					}
					rawAssignees.forEach((a: any) => {
						const uid = String(a.userId ?? a.user_id ?? "");
						if (uid && !assigneeIds.includes(uid)) assigneeIds.push(uid);
					});

					const hasMemberAssignee =
						assigneeIds.length === 0 ||
						assigneeIds.some((uid) => {
							const member = membersMap.get(uid);
							return !member || !isElevatedRole(member.role);
						});

					return hasMemberAssignee;
				})
				.map((t: any) => {
					const createdBy = String(t.created_by ?? t.createdBy ?? "");
					const coordinatorId = String(
						t.coordinator_id ?? t.coordinatorId ?? "",
					);
					const creator = membersMap.get(createdBy);
					const teamMeta =
						t.assigned_group || t.assignedGroup
							? teamsByName.get(String(t.assigned_group || t.assignedGroup))
							: undefined;

					const coordName =
						t.coordinator_name ||
						t.coordinatorName ||
						teamMeta?.coordinatorName ||
						creator?.name ||
						t.created_by_name ||
						"Koordynator";

					const rawAssignees = Array.isArray(t.assignees) ? t.assignees : [];
					const assignees: OverdueAssignee[] = rawAssignees.map((a: any) => {
						const uid = String(a.userId ?? a.user_id ?? "");
						return {
							id: String(a.id ?? uid),
							userId: uid,
							userName: a.userName || membersMap.get(uid)?.name || "Nieznany",
							status: (a.status as OverdueAssignee["status"]) || "todo",
						};
					});

					const doneCount = assignees.filter((a) => a.status === "done").length;
					const pendingCount = assignees.length - doneCount;

					const assignedToName =
						assignees.length > 1
							? `${assignees.length} osób (ukończyło: ${doneCount}/${assignees.length})`
							: assignees[0]?.userName ||
								t.assigned_to_name ||
								t.assignedToName ||
								"Nieprzypisany";

					const dueRaw = t.dueDate || t.due_date;

					return {
						id: String(t.id),
						title: t.title || "Bez tytułu",
						description: t.description || "",
						status:
							doneCount > 0 && pendingCount > 0
								? "in_progress"
								: (t.status as OverdueTaskItem["status"]) || "todo",
						priority: (t.priority as OverdueTaskItem["priority"]) || "medium",
						dueDate: dueRaw,
						createdBy,
						createdByName:
							creator?.name ||
							t.created_by_name ||
							t.createdByName ||
							"Nieznany",
						createdByRole: creator?.role || "",
						coordinatorId:
							coordinatorId || teamMeta?.coordinatorId || createdBy,
						coordinatorName: coordName,
						assignedTo: String(t.assigned_to ?? t.assignedTo ?? ""),
						assignedToName,
						assignedUsers: assignees.map((a) => a.userId),
						assignees,
						assignedType: t.assigned_type || t.assignedType || "user",
						assignedGroup: t.assigned_group || t.assignedGroup || "",
						projectName: t.project?.name || t.projectName || "",
						pillar: t.pillar || "",
						remindersCount: Number(t.reminders_count ?? t.remindersCount ?? 0),
						lastRemindedAt: t.last_reminded_at || t.lastRemindedAt,
						daysOverdue: calcDaysOverdue(dueRaw),
					};
				})
				.sort((a, b) => b.daysOverdue - a.daysOverdue);

			setTasks(filtered);
		} catch (error) {
			logger.error("Błąd pobierania zaległych zadań koordynatorów:", error);
			toast.error("Nie udało się pobrać zaległych zadań koordynatorów");
		} finally {
			setLoading(false);
			setHasFetched(true);
			onLoaded?.();
		}
	}, [onLoaded]);

	useEffect(() => {
		if (isOpen && !hasFetched) {
			fetchOverdueTasks();
		}
	}, [isOpen, hasFetched, fetchOverdueTasks]);

	const coordinators = useMemo(() => {
		const map = new Map<string, string>();
		tasks.forEach((t) => {
			const key = t.coordinatorId || t.createdBy || t.coordinatorName;
			if (key && t.coordinatorName) {
				map.set(key, t.coordinatorName);
			}
		});
		return Array.from(map.entries()).sort((a, b) =>
			a[1].localeCompare(b[1], "pl"),
		);
	}, [tasks]);

	const pillars = useMemo(() => {
		const set = new Set<string>();
		tasks.forEach((t) => {
			if (t.pillar) set.add(t.pillar);
		});
		return Array.from(set).sort((a, b) => a.localeCompare(b, "pl"));
	}, [tasks]);

	const visibleTasks = useMemo(() => {
		const q = search.trim().toLowerCase();
		return tasks.filter((t) => {
			const coordKey = t.coordinatorId || t.createdBy || t.coordinatorName;
			if (coordinatorFilter !== "all" && coordKey !== coordinatorFilter) {
				return false;
			}
			if (pillarFilter !== "all" && (t.pillar || "") !== pillarFilter) {
				return false;
			}
			if (!q) return true;
			const assigneeNames = (t.assignees || [])
				.map((a) => a.userName.toLowerCase())
				.join(" ");
			return (
				t.title.toLowerCase().includes(q) ||
				(t.assignedToName || "").toLowerCase().includes(q) ||
				assigneeNames.includes(q) ||
				(t.coordinatorName || "").toLowerCase().includes(q) ||
				(t.createdByName || "").toLowerCase().includes(q) ||
				(t.projectName || "").toLowerCase().includes(q) ||
				(t.pillar || "").toLowerCase().includes(q)
			);
		});
	}, [tasks, search, coordinatorFilter, pillarFilter]);

	const handleRemind = async (task: OverdueTaskItem) => {
		if (!canManage) return;
		setRemindingId(task.id);
		try {
			const { data } = await api.post(`/tasks/${task.id}/remind-coordinator`);
			setTasks((prev) =>
				prev.map((item) =>
					item.id === task.id
						? {
								...item,
								remindersCount:
									data?.remindersCount ?? (item.remindersCount || 0) + 1,
								lastRemindedAt:
									data?.lastRemindedAt || new Date().toISOString(),
							}
						: item,
				),
			);
			toast.success("Wysłano przypomnienie do koordynatora");
		} catch (error: any) {
			toast.error(
				error?.response?.data?.error || "Nie udało się wysłać przypomnienia",
			);
		} finally {
			setRemindingId(null);
		}
	};

	if (!hasFetched && loading) {
		return <SectionLoader text="Ładowanie zaległych zadań koordynatorów..." />;
	}

	return (
		<div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
			<div
				style={{
					display: "flex",
					flexWrap: "wrap",
					gap: 10,
					alignItems: "center",
					justifyContent: "space-between",
				}}
			>
				<div style={{ display: "flex", flexWrap: "wrap", gap: 8, flex: 1 }}>
					<div
						style={{
							position: "relative",
							display: "flex",
							alignItems: "center",
							minWidth: 240,
							flex: "1 1 240px",
						}}
					>
						<Search
							size={15}
							style={{ position: "absolute", left: 10, opacity: 0.6 }}
						/>
						<input
							type="text"
							value={search}
							onChange={(e) => setSearch(e.target.value)}
							placeholder="Szukaj po tytule, wykonawcy, koordynatorze, projekcie…"
							style={{
								width: "100%",
								padding: "8px 10px 8px 32px",
								borderRadius: 8,
								border: "1px solid var(--border-color, #d1d5db)",
								background: "var(--input-bg, #fff)",
							}}
						/>
					</div>

					<select
						value={coordinatorFilter}
						onChange={(e) => setCoordinatorFilter(e.target.value)}
						aria-label="Filtruj po koordynatorze"
						style={{
							padding: "8px 10px",
							borderRadius: 8,
							border: "1px solid var(--border-color, #d1d5db)",
							background: "var(--input-bg, #fff)",
						}}
					>
						<option value="all">Koordynator: wszyscy</option>
						{coordinators.map(([id, name]) => (
							<option key={id} value={id}>
								{name}
							</option>
						))}
					</select>

					{pillars.length > 0 && (
						<select
							value={pillarFilter}
							onChange={(e) => setPillarFilter(e.target.value)}
							aria-label="Filtruj po filarze"
							style={{
								padding: "8px 10px",
								borderRadius: 8,
								border: "1px solid var(--border-color, #d1d5db)",
								background: "var(--input-bg, #fff)",
							}}
						>
							<option value="all">Filar: wszystkie</option>
							{pillars.map((p) => (
								<option key={p} value={p}>
									{p}
								</option>
							))}
						</select>
					)}
				</div>

				<button
					type="button"
					onClick={fetchOverdueTasks}
					disabled={loading}
					style={{
						display: "inline-flex",
						alignItems: "center",
						gap: 6,
						padding: "8px 12px",
						borderRadius: 8,
						border: "1px solid var(--border-color, #d1d5db)",
						background: "var(--card-bg, #fff)",
						cursor: "pointer",
					}}
				>
					<RefreshCw size={14} />
					<span>Odśwież</span>
				</button>
			</div>

			<div style={{ fontSize: 13, opacity: 0.75 }}>
				Zaległych zadań: <strong>{visibleTasks.length}</strong> (z{" "}
				{tasks.length})
			</div>

			{visibleTasks.length === 0 ? (
				<div
					style={{
						padding: 24,
						borderRadius: 10,
						border: "1px dashed var(--border-color, #d1d5db)",
						textAlign: "center",
						opacity: 0.8,
					}}
				>
					Brak zaległych zadań zleconych przez koordynatorów dla członków.
				</div>
			) : (
				<div style={{ overflowX: "auto" }}>
					<table
						style={{
							width: "100%",
							borderCollapse: "collapse",
							fontSize: 14,
						}}
					>
						<thead>
							<tr
								style={{
									textAlign: "left",
									borderBottom: "1px solid var(--border-color, #e5e7eb)",
								}}
							>
								<th style={{ padding: "10px 8px" }}>Zadanie</th>
								<th style={{ padding: "10px 8px" }}>Koordynator</th>
								<th style={{ padding: "10px 8px" }}>Wykonawca</th>
								<th style={{ padding: "10px 8px" }}>Status / Priorytet</th>
								<th style={{ padding: "10px 8px" }}>Termin</th>
								{canManage && <th style={{ padding: "10px 8px" }}>Akcje</th>}
							</tr>
						</thead>
						<tbody>
							{visibleTasks.map((task) => {
								const pending = (task.assignees || []).filter(
									(a) => a.status !== "done",
								);
								const done = (task.assignees || []).filter(
									(a) => a.status === "done",
								);

								return (
									<tr
										key={task.id}
										style={{
											borderBottom: "1px solid var(--border-color, #f3f4f6)",
										}}
									>
										<td style={{ padding: "10px 8px", maxWidth: 320 }}>
											<div style={{ fontWeight: 600 }}>{task.title}</div>
											<div
												style={{
													display: "flex",
													flexWrap: "wrap",
													gap: 8,
													fontSize: 12,
													opacity: 0.75,
													marginTop: 3,
												}}
											>
												{task.pillar && <span>{task.pillar}</span>}
												{task.projectName && (
													<span
														style={{
															display: "inline-flex",
															alignItems: "center",
															gap: 3,
														}}
													>
														<FolderKanban size={12} />
														{task.projectName}
													</span>
												)}
												{task.assignedGroup && (
													<span
														style={{
															display: "inline-flex",
															alignItems: "center",
															gap: 3,
														}}
													>
														<Users size={12} />
														{task.assignedGroup}
													</span>
												)}
											</div>
										</td>
										<td style={{ padding: "10px 8px" }}>
											<span
												style={{
													display: "inline-flex",
													alignItems: "center",
													gap: 5,
												}}
											>
												<User size={13} />
												{task.coordinatorName || task.createdByName}
											</span>
										</td>
										<td style={{ padding: "10px 8px", maxWidth: 280 }}>
											<div>{task.assignedToName}</div>
											{task.assignees && task.assignees.length > 0 && (
												<div
													style={{
														fontSize: 12,
														marginTop: 4,
														lineHeight: 1.4,
													}}
												>
													{pending.length > 0 && (
														<div style={{ color: "#dc2626", fontWeight: 500 }}>
															Nie ukończyli:{" "}
															{pending.map((a) => a.userName).join(", ")}
														</div>
													)}
													{done.length > 0 && (
														<div style={{ opacity: 0.72 }}>
															Ukończyli:{" "}
															{done.map((a) => a.userName).join(", ")}
														</div>
													)}
												</div>
											)}
										</td>
										<td style={{ padding: "10px 8px" }}>
											<div>{STATUS_LABELS[task.status]}</div>
											<div style={{ fontSize: 12, opacity: 0.75 }}>
												{PRIORITY_LABELS[task.priority]}
											</div>
										</td>
										<td style={{ padding: "10px 8px", whiteSpace: "nowrap" }}>
											<div
												style={{
													display: "inline-flex",
													alignItems: "center",
													gap: 5,
													color: "#dc2626",
													fontWeight: 600,
												}}
											>
												<AlertTriangle size={13} />
												<span>+{task.daysOverdue} dni</span>
											</div>
											<div
												style={{
													display: "flex",
													alignItems: "center",
													gap: 4,
													fontSize: 12,
													opacity: 0.75,
												}}
											>
												<Calendar size={12} />
												{task.dueDate
													? new Date(task.dueDate).toLocaleDateString("pl-PL")
													: "—"}
											</div>
										</td>
										{canManage && (
											<td style={{ padding: "10px 8px", whiteSpace: "nowrap" }}>
												<button
													type="button"
													disabled={remindingId === task.id}
													onClick={() => handleRemind(task)}
													style={{
														display: "inline-flex",
														alignItems: "center",
														gap: 5,
														padding: "6px 10px",
														borderRadius: 7,
														border: "1px solid var(--border-color, #d1d5db)",
														background: "var(--card-bg, #fff)",
														cursor: "pointer",
														fontSize: 12,
													}}
												>
													<Bell size={13} />
													<span>
														Przypomnij
														{task.remindersCount
															? ` (${task.remindersCount})`
															: ""}
													</span>
												</button>
											</td>
										)}
									</tr>
								);
							})}
						</tbody>
					</table>
				</div>
			)}
		</div>
	);
}
