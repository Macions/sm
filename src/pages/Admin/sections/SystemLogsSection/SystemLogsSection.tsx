import React, { useState, useEffect, useCallback } from "react";
import toast from "react-hot-toast";
import { RefreshCw } from "lucide-react";
import { logger } from "@/utils/logger";
import styles from "../../Admin.module.css";
import { SectionLoader } from "../../components/SectionLoader";
import type { AdminSectionProps, LogsResponse, SystemLog } from "../../types/admin.types";

export function SystemLogsSection({ isOpen, onLoaded }: AdminSectionProps) {
const [logs, setLogs] = useState<SystemLog[]>([]);
const [loading, setLoading] = useState(false);
const [hasFetched, setHasFetched] = useState(false);
const [page, setPage] = useState(1);
const [totalPages, setTotalPages] = useState(1);
const [total, setTotal] = useState(0);
const [limit] = useState(15);
const [searchTerm, setSearchTerm] = useState("");
const [selectedCategory, setSelectedCategory] = useState("all");
const [selectedAction, setSelectedAction] = useState("all");
const [selectedStatus, setSelectedStatus] = useState("all");

const categoryLabels: Record<string, string> = { USER: "Użytkownicy", TEAM: "Zespoły", LEAVE: "Urlopy", PROJECT: "Projekty", VACANCY: "Rekrutacja", TUTORIAL: "Poradniki", SOCIAL_MEDIA: "Social Media", PERMISSION: "Uprawnienia", STRUCTURE: "Struktura", NOTIFICATION: "Powiadomienia", AUTH: "Logowanie" };
const actionLabels: Record<string, string> = { CREATE: "Dodanie", UPDATE: "Modyfikacja", DELETE: "Usunięcie", LOGIN: "Logowanie", LOGOUT: "Wylogowanie", APPROVE: "Zatwierdzenie", REJECT: "Odrzucenie" };

const fetchLogs = useCallback(async () => {
try {
setLoading(true);
const params = new URLSearchParams({ page: String(page), limit: String(limit) });
if (searchTerm) params.set("search", searchTerm);
if (selectedCategory !== "all") params.set("category", selectedCategory);
if (selectedAction !== "all") params.set("action", selectedAction);
if (selectedStatus !== "all") params.set("status", selectedStatus);
const res = await fetch(`/api/admin/logs?${params.toString()}`);
if (!res.ok) throw new Error("Błąd pobierania logów");
const data: LogsResponse = await res.json();
setLogs(data.logs || []);
setTotal(data.total || 0);
setTotalPages(data.totalPages || 1);
setHasFetched(true);
onLoaded();
} catch (e) {
logger.error(e);
toast.error("Nie udało się pobrać logów");
} finally {
setLoading(false);
}
}, [page, limit, searchTerm, selectedCategory, selectedAction, selectedStatus, onLoaded]);

useEffect(() => {
if (isOpen) fetchLogs();
}, [isOpen, fetchLogs]);

if (loading && !hasFetched) return <SectionLoader text="Ładowanie logów..." />;

return (
<>
<div className={styles.accordion__toolbar}>
<span className={styles.accordion__desc}>Łącznie wpisów w rejestrze: <strong>{total}</strong></span>
<button type="button" className={styles.iconBtn} onClick={fetchLogs} disabled={loading}><RefreshCw size={15} className={loading ? styles.spinning : ""} /></button>
</div>
<div className={styles.filtersRow}>
<div className={styles.filtersRow__search}><input className={styles.input} placeholder="Szukaj po użytkowniku..." value={searchTerm} onChange={(e) => { setSearchTerm(e.target.value); setPage(1); }} /></div>
<select className={styles.select} style={{ width: "auto" }} value={selectedCategory} onChange={(e) => { setSelectedCategory(e.target.value); setPage(1); }}><option value="all">Wszystkie obszary</option>{Object.entries(categoryLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
<select className={styles.select} style={{ width: "auto" }} value={selectedAction} onChange={(e) => { setSelectedAction(e.target.value); setPage(1); }}><option value="all">Wszystkie operacje</option>{Object.entries(actionLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
<select className={styles.select} style={{ width: "auto" }} value={selectedStatus} onChange={(e) => { setSelectedStatus(e.target.value); setPage(1); }}><option value="all">Wszystkie statusy</option><option value="success">Powodzenie</option><option value="warning">Ostrzeżenie</option><option value="error">Błąd</option></select>
</div>
{logs.length === 0 ? <div className={styles.stateBox}>Brak wpisów spełniających kryteria.</div> : (
<>
<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
{logs.map((log) => (
<div key={log.id} className={styles.itemCard}>
<div className={styles.itemCard__top}>
<div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
<span className={`${styles.badge} ${log.status === "error" ? styles["badge--danger"] : log.status === "warning" ? styles["badge--warning"] : styles["badge--success"]}`}>{log.status}</span>
<strong>{log.user_name}</strong>
<span className={styles.tag}>{actionLabels[log.action_type] || log.action_type}</span>
<span className={styles.tag}>{categoryLabels[log.category] || log.category}</span>
</div>
<span className={styles.itemCard__sub}>{new Date(log.created_at).toLocaleString("pl-PL")}</span>
</div>
{log.error_message && <div style={{ color: "var(--danger)", fontSize: 12.5 }}>{log.error_message}</div>}
</div>
))}
</div>
<div className={styles.pagination}>
<span>Strona {page} z {totalPages} ({total} wpisów)</span>
<div className={styles.pagination__actions}>
<button type="button" className={`${styles.btn} ${styles["btn--secondary"]}`} disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Poprzednia</button>
<button type="button" className={`${styles.btn} ${styles["btn--secondary"]}`} disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Następna</button>
</div>
</div>
</>
)}
</>
);
}
