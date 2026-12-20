import React, { useState, useEffect, useCallback } from "react";
import toast from "react-hot-toast";
import { RefreshCw, X } from "lucide-react";
import { logger } from "@/utils/logger";
import styles from "../../Admin.module.css";
import { SectionLoader } from "../../components/SectionLoader";
import type { AdminSectionProps, AttendanceRankingData, AttendanceUser } from "../../types/admin.types";

export function AttendanceRankingSection({ isOpen, onLoaded }: AdminSectionProps) {
const [loading, setLoading] = useState(false);
const [hasFetched, setHasFetched] = useState(false);
const [data, setData] = useState<AttendanceRankingData | null>(null);
const [showAllModal, setShowAllModal] = useState(false);
const [searchTerm, setSearchTerm] = useState("");

const fetchRanking = useCallback(async () => {
try {
setLoading(true);
const token = localStorage.getItem("accessToken");
const res = await fetch("/api/admin/attendance-ranking?limit=200", { headers: { Authorization: `Bearer ${token}` } });
if (!res.ok) throw new Error("Błąd pobierania rankingu");
setData(await res.json());
setHasFetched(true);
onLoaded();
} catch (e) {
logger.error(e);
toast.error("Nie udało się pobrać rankingu frekwencji");
} finally {
setLoading(false);
}
}, [onLoaded]);

useEffect(() => {
if (isOpen && !hasFetched && !loading) fetchRanking();
}, [isOpen, hasFetched, loading, fetchRanking]);

if (loading && !hasFetched) return <SectionLoader text="Ładowanie rankingu frekwencji..." />;
if (!data) return null;

const renderRow = (u: AttendanceUser) => (
<div key={u.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "10px 12px", borderRadius: 8, background: "var(--bg-surface)", border: "1px solid var(--border-color)" }}>
<div style={{ display: "flex", alignItems: "center", gap: 10 }}>
<div className={styles.avatar}>{u.first_name?.[0]}{u.last_name?.[0]}</div>
<div><div style={{ fontWeight: 600, fontSize: 13.5 }}>{u.fullName}</div><div style={{ fontSize: 12, color: "var(--text-muted)" }}>{u.functional_role} • {u.team}</div></div>
</div>
<strong style={{ color: u.attendance_percentage == null || u.attendance_percentage === 0 ? "#9ca3af" : u.attendance_percentage >= 90 ? "#059669" : u.attendance_percentage >= 75 ? "#d97706" : "#dc2626" }}>
{u.attendance_percentage == null || u.attendance_percentage === 0 ? "Brak danych" : `${u.attendance_percentage.toFixed(1)}%`}
</strong>
</div>
);

const filteredAll = (data.allUsers || []).filter((u) => `${u.fullName} ${u.email} ${u.team}`.toLowerCase().includes(searchTerm.toLowerCase()));

return (
<>
<div className={styles.accordion__toolbar}>
<span className={styles.accordion__desc}>Wszystkich ocenionych osób: <strong>{data.total}</strong></span>
<div className={styles.accordion__toolbarRight}>
<button type="button" className={styles.iconBtn} onClick={fetchRanking} disabled={loading}><RefreshCw size={15} className={loading ? styles.spinning : ""} /></button>
<button type="button" className={`${styles.btn} ${styles["btn--secondary"]}`} onClick={() => setShowAllModal(true)}>Pokaż wszystkich ({data.total})</button>
</div>
</div>
<div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 16 }}>
<div style={{ display: "flex", flexDirection: "column", gap: 8 }}><h3 style={{ margin: 0, fontSize: 14 }}>Najwyższa frekwencja</h3>{data.topFive.map(renderRow)}</div>
<div style={{ display: "flex", flexDirection: "column", gap: 8 }}><h3 style={{ margin: 0, fontSize: 14 }}>Najniższa frekwencja</h3>{data.bottomFive.map(renderRow)}</div>
</div>
{showAllModal && (
<div className={styles.modalBackdrop} onClick={() => setShowAllModal(false)}>
<div className={styles.modalCard} onClick={(e) => e.stopPropagation()}>
<div className={styles.modalCard__header}><h3 className={styles.modalCard__title}>Wszyscy członkowie – frekwencja</h3><button type="button" className={styles.iconBtn} onClick={() => setShowAllModal(false)}><X size={16} /></button></div>
<div className={styles.modalCard__body}>
<input className={styles.input} placeholder="Szukaj po osobie lub zespole..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>{filteredAll.map(renderRow)}</div>
</div>
</div>
</div>
)}
</>
);
}
