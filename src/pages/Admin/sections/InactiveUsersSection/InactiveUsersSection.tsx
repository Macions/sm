import React, { useState, useEffect, useCallback } from "react";
import toast from "react-hot-toast";
import { RefreshCw, X } from "lucide-react";
import { logger } from "@/utils/logger";
import styles from "../../Admin.module.css";
import { SectionLoader } from "../../components/SectionLoader";
import type { AdminSectionProps, InactiveUser } from "../../types/admin.types";

export function InactiveUsersSection({ isOpen, onLoaded }: AdminSectionProps) {
const [users, setUsers] = useState<InactiveUser[]>([]);
const [loading, setLoading] = useState(false);
const [hasFetched, setHasFetched] = useState(false);
const [searchTerm, setSearchTerm] = useState("");
const [showAll, setShowAll] = useState(false);

const fetchInactive = useCallback(async () => {
try {
setLoading(true);
const res = await fetch("/api/admin/inactive-users");
if (!res.ok) throw new Error("Błąd pobierania nieaktywnych");
const data = await res.json();
setUsers(data.users || []);
setHasFetched(true);
onLoaded();
} catch (e) {
logger.error(e);
toast.error("Nie udało się pobrać nieaktywnych użytkowników");
} finally {
setLoading(false);
}
}, [onLoaded]);

useEffect(() => {
if (isOpen && !hasFetched && !loading) fetchInactive();
}, [isOpen, hasFetched, loading, fetchInactive]);

if (loading && !hasFetched) return <SectionLoader text="Ładowanie nieaktywnych użytkowników..." />;

const filtered = users.filter((u) => !u.hasLogin && !u.hasOnboarding).filter((u) => `${u.first_name || ""} ${u.last_name || ""} ${u.email || ""}`.toLowerCase().includes(searchTerm.toLowerCase()));
const visible = showAll ? filtered : filtered.slice(0, 10);

return (
<>
<div className={styles.accordion__toolbar}>
<span className={styles.accordion__desc}>Nieaktywnych osób: <strong>{filtered.length}</strong></span>
<button type="button" className={styles.iconBtn} onClick={fetchInactive} disabled={loading}><RefreshCw size={15} className={loading ? styles.spinning : ""} /></button>
</div>
<div className={styles.filtersRow}>
<div className={styles.filtersRow__search}>
<input className={styles.input} placeholder="Szukaj po imieniu, nazwisku lub e-mailu..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
{searchTerm && <button type="button" className={styles.filtersRow__clear} onClick={() => setSearchTerm("")}><X size={14} /></button>}
</div>
</div>
{visible.length === 0 ? (
<div className={styles.stateBox}>Brak nieaktywnych użytkowników.</div>
) : (
<>
<div className={styles.cardsGrid}>
{visible.map((u) => (
<div key={u.id} className={styles.itemCard}>
<div className={styles.itemCard__top}>
<div style={{ display: "flex", gap: 10, alignItems: "center" }}>
<div className={styles.avatar}>{u.first_name?.[0] || "?"}{u.last_name?.[0] || ""}</div>
<div><h3 className={styles.itemCard__title}>{u.first_name} {u.last_name}</h3><p className={styles.itemCard__sub}>{u.email}</p></div>
</div>
<span className={`${styles.badge} ${styles["badge--danger"]}`}>Nieaktywny</span>
</div>
</div>
))}
</div>
{filtered.length > 10 && (
<div style={{ marginTop: 12 }}>
<button type="button" className={`${styles.btn} ${styles["btn--secondary"]}`} onClick={() => setShowAll((s) => !s)}>{showAll ? "Pokaż mniej" : `Pokaż więcej (${filtered.length - 10})`}</button>
</div>
)}
</>
)}
</>
);
}
