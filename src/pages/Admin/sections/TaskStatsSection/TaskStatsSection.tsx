import React, { useState, useEffect, useCallback } from "react";
import toast from "react-hot-toast";
import { RefreshCw } from "lucide-react";
import api from "@/api/axios";
import { logger } from "@/utils/logger";
import styles from "../../Admin.module.css";
import { SectionLoader } from "../../components/SectionLoader";
import type { AdminSectionProps } from "../../types/admin.types";

interface UserTaskStat {
userId: string | number;
fullName: string;
email?: string | null;
teamName?: string | null;
total: number;
completedOnTime: number;
completedLate?: number;
overdueOpen?: number;
inProgressOnTrack?: number;
onTimeRate: number;
}

interface TeamTaskStat {
teamName: string;
total: number;
completedOnTime: number;
completedLate: number;
overdueOpen: number;
inProgressOnTrack: number;
onTimeRate?: number;
}

interface TasksStatsResponse {
year: number;
month: number;
summary: Omit<TeamTaskStat, "teamName" | "onTimeRate">;
teams: TeamTaskStat[];
users?: UserTaskStat[];
}

export function TaskStatsSection({ isOpen, onLoaded }: AdminSectionProps) {
const now = new Date();
const [selectedMonth, setSelectedMonth] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`);
const [selectedTeamFilter, setSelectedTeamFilter] = useState<string>("all");
const [userSearch, setUserSearch] = useState<string>("");
const [minTasksFilter, setMinTasksFilter] = useState<number>(1);
const [data, setData] = useState<TasksStatsResponse | null>(null);
const [loading, setLoading] = useState(false);
const [hasFetched, setHasFetched] = useState(false);

const fetchStats = useCallback(async (monthStr: string) => {
try {
setLoading(true);
const [y, m] = monthStr.split("-");
const res = await api.get("/admin/tasks-stats", { params: { year: y, month: m } });
setData(res.data);
setHasFetched(true);
onLoaded();
} catch (e) {
logger.error("Błąd pobierania statystyk zadań:", e);
toast.error("Nie udało się pobrać statystyk zadań");
} finally {
setLoading(false);
}
}, [onLoaded]);

useEffect(() => {
if (isOpen) fetchStats(selectedMonth);
}, [isOpen, selectedMonth, fetchStats]);

if (loading && !hasFetched) return <SectionLoader text="Liczenie statystyk zadań i rankingów..." />;

const summary = data?.summary || { total: 0, completedOnTime: 0, completedLate: 0, overdueOpen: 0, inProgressOnTrack: 0 };
const teamRanking = [...(data?.teams || [])]
.map((row) => ({ ...row, onTimeRate: typeof row.onTimeRate === "number" ? row.onTimeRate : row.total > 0 ? Math.round((row.completedOnTime / row.total) * 100) : 0 }))
.sort((a, b) => b.onTimeRate - a.onTimeRate || b.completedOnTime - a.completedOnTime || b.total - a.total);

const usersRanking = [...(data?.users || [])]
.map((u) => ({ ...u, onTimeRate: typeof u.onTimeRate === "number" ? u.onTimeRate : u.total > 0 ? Math.round((u.completedOnTime / u.total) * 100) : 0 }))
.filter((u) => u.total >= minTasksFilter)
.filter((u) => (selectedTeamFilter === "all" ? true : (u.teamName || "Bez zespołu") === selectedTeamFilter))
.filter((u) => (!userSearch.trim() ? true : `${u.fullName} ${u.email || ""} ${u.teamName || ""}`.toLowerCase().includes(userSearch.toLowerCase())))
.sort((a, b) => b.onTimeRate - a.onTimeRate || b.completedOnTime - a.completedOnTime || b.total - a.total);

const getRateBadgeClass = (rate: number) => rate >= 80 ? `${styles.badge} ${styles["badge--success"]}` : rate >= 50 ? `${styles.badge} ${styles["badge--warning"]}` : `${styles.badge} ${styles["badge--danger"]}`;
const getMedal = (index: number) => (index === 0 ? "🥇 1." : index === 1 ? "🥈 2." : index === 2 ? "🥉 3." : `${index + 1}.`);

return (
<>
<div className={styles.accordion__toolbar}>
<span className={styles.accordion__desc}>Zestawienie realizacji zadań oraz ranking terminowości (%) dla zespołów i osób</span>
<div className={styles.accordion__toolbarRight}>
<input type="month" className={styles.input} style={{ width: "auto" }} value={selectedMonth} onChange={(e) => setSelectedMonth(e.target.value)} />
<button type="button" className={styles.iconBtn} onClick={() => fetchStats(selectedMonth)} disabled={loading}><RefreshCw size={15} className={loading ? styles.spinning : ""} /></button>
</div>
</div>
<div className={styles.kpiGrid}>
<div className={styles.kpiCard}><div className={styles.kpiCard__label}>Łącznie w miesiącu</div><div className={styles.kpiCard__value}>{summary.total}</div></div>
<div className={styles.kpiCard}><div className={styles.kpiCard__label}>Wykonane w terminie</div><div className={styles.kpiCard__value} style={{ color: "var(--success)" }}>{summary.completedOnTime}</div></div>
<div className={styles.kpiCard}><div className={styles.kpiCard__label}>Wykonane po terminie</div><div className={styles.kpiCard__value} style={{ color: "var(--warning)" }}>{summary.completedLate}</div></div>
<div className={styles.kpiCard}><div className={styles.kpiCard__label}>Po terminie (otwarte)</div><div className={styles.kpiCard__value} style={{ color: "var(--danger)" }}>{summary.overdueOpen}</div></div>
<div className={styles.kpiCard}><div className={styles.kpiCard__label}>W toku (w terminie)</div><div className={styles.kpiCard__value} style={{ color: "var(--info)" }}>{summary.inProgressOnTrack}</div></div>
</div>
<div style={{ marginBottom: 22 }}>
<h3 style={{ margin: "0 0 10px", fontSize: 15 }}>Ranking zespołów i filarów (% zadań wykonanych w terminie)</h3>
<div className={styles.tableWrap}>
<table className={styles.table}>
<thead><tr><th>Poz.</th><th>Filar / Zespół</th><th>% w terminie</th><th>W terminie / Razem</th><th>Po terminie (zrobione)</th><th>Po terminie (otwarte)</th><th>W toku</th></tr></thead>
<tbody>
{teamRanking.length === 0 ? (
<tr><td colSpan={7} style={{ textAlign: "center", padding: 18 }}>Brak danych dla wybranego miesiąca.</td></tr>
) : teamRanking.map((row, idx) => (
<tr key={row.teamName}>
<td style={{ fontWeight: 700 }}>{getMedal(idx)}</td>
<td style={{ fontWeight: 600 }}>{row.teamName}</td>
<td><span className={getRateBadgeClass(row.onTimeRate)}>{row.onTimeRate}%</span></td>
<td><strong>{row.completedOnTime}</strong> / {row.total}</td>
<td style={{ color: "var(--warning)", fontWeight: 600 }}>{row.completedLate}</td>
<td style={{ color: "var(--danger)", fontWeight: 600 }}>{row.overdueOpen}</td>
<td style={{ color: "var(--info)" }}>{row.inProgressOnTrack}</td>
</tr>
))}
</tbody>
</table>
</div>
</div>
<div>
<h3 style={{ margin: "0 0 10px", fontSize: 15 }}>Ranking osób (% zadań wykonanych w terminie)</h3>
<div className={styles.filtersRow}>
<div className={styles.filtersRow__search}><input className={styles.input} placeholder="Szukaj osoby po imieniu, nazwisku lub e-mailu..." value={userSearch} onChange={(e) => setUserSearch(e.target.value)} /></div>
<select className={styles.select} style={{ width: "auto" }} value={selectedTeamFilter} onChange={(e) => setSelectedTeamFilter(e.target.value)}>
<option value="all">Wszystkie zespoły i filary</option>
{teamRanking.map((t) => <option key={t.teamName} value={t.teamName}>{t.teamName} ({t.onTimeRate}%)</option>)}
</select>
<select className={styles.select} style={{ width: "auto" }} value={minTasksFilter} onChange={(e) => setMinTasksFilter(Number(e.target.value) || 1)}>
<option value={1}>Min. 1 zadanie</option><option value={3}>Min. 3 zadania</option><option value={5}>Min. 5 zadań</option>
</select>
</div>
{usersRanking.length === 0 ? (
<div className={styles.stateBox}>Brak rankingu indywidualnego dla wybranych filtrów.</div>
) : (
<div className={styles.tableWrap}>
<table className={styles.table}>
<thead><tr><th>Poz.</th><th>Osoba</th><th>Filar / Zespół</th><th>% w terminie</th><th>W terminie / Razem</th></tr></thead>
<tbody>
{usersRanking.map((u, idx) => (
<tr key={`${u.userId}-${u.teamName || "none"}`}>
<td style={{ fontWeight: 700 }}>{getMedal(idx)}</td>
<td style={{ fontWeight: 600 }}>{u.fullName}</td>
<td>{u.teamName || "Bez zespołu"}</td>
<td><span className={getRateBadgeClass(u.onTimeRate)}>{u.onTimeRate}%</span></td>
<td><strong>{u.completedOnTime}</strong> / {u.total}</td>
</tr>
))}
</tbody>
</table>
</div>
)}
</div>
</>
);
}
