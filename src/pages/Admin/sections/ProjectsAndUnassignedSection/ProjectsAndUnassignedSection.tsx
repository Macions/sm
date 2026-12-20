import React, { useState, useEffect, useCallback } from "react";
import toast from "react-hot-toast";
import { RefreshCw } from "lucide-react";
import api from "@/api/axios";
import { logger } from "@/utils/logger";
import styles from "../../Admin.module.css";
import { SectionLoader } from "../../components/SectionLoader";
import type { AdminSectionProps, ProjectWithoutTasksItem, UnassignedMemberItem } from "../../types/admin.types";

export function ProjectsAndUnassignedSection({ isOpen, onLoaded }: AdminSectionProps) {
const [projects, setProjects] = useState<ProjectWithoutTasksItem[]>([]);
const [members, setMembers] = useState<UnassignedMemberItem[]>([]);
const [loading, setLoading] = useState(false);
const [hasFetched, setHasFetched] = useState(false);

const fetchOverview = useCallback(async () => {
try {
setLoading(true);
const res = await api.get("/admin/unassigned-and-projects-overview");
setProjects(Array.isArray(res.data?.projectsWithoutTasks) ? res.data.projectsWithoutTasks : []);
setMembers(Array.isArray(res.data?.unassignedMembers) ? res.data.unassignedMembers : []);
setHasFetched(true);
onLoaded();
} catch (e) {
logger.error(e);
toast.error("Nie udało się pobrać zestawienia projektów i osób");
} finally {
setLoading(false);
}
}, [onLoaded]);

useEffect(() => {
if (isOpen && !hasFetched && !loading) fetchOverview();
}, [isOpen, hasFetched, loading, fetchOverview]);

if (loading && !hasFetched) return <SectionLoader text="Ładowanie projektów i osób..." />;

return (
<>
<div className={styles.accordion__toolbar}>
<span className={styles.accordion__desc}>Projekty bez zadań: <strong>{projects.length}</strong> • Osoby bez filaru: <strong>{members.length}</strong></span>
<button type="button" className={styles.iconBtn} onClick={fetchOverview} disabled={loading}><RefreshCw size={15} className={loading ? styles.spinning : ""} /></button>
</div>
<div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 18 }}>
<div>
<h3 style={{ margin: "0 0 10px", fontSize: 14 }}>Projekty bez zadań ({projects.length})</h3>
{projects.length === 0 ? <div className={styles.stateBox}>Każdy projekt ma zadania.</div> : (
<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
{projects.map((p) => (
<div key={p.id} className={styles.itemCard}><div className={styles.itemCard__top}><div><h4 className={styles.itemCard__title}>{p.name || `Projekt #${p.id}`}</h4><p className={styles.itemCard__sub}>ID: {p.id}</p></div><span className={`${styles.badge} ${styles["badge--warning"]}`}>Brak zadań</span></div></div>
))}
</div>
)}
</div>
<div>
<h3 style={{ margin: "0 0 10px", fontSize: 14 }}>Osoby bez filaru ({members.length})</h3>
{members.length === 0 ? <div className={styles.stateBox}>Wszyscy mają przypisany filar.</div> : (
<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
{members.map((person) => {
const fullName = `${person.first_name || ""} ${person.last_name || ""}`.trim() || person.email || `Użytkownik #${person.id}`;
return (
<div key={person.id} className={styles.itemCard}><div className={styles.itemCard__top}><div style={{ display: "flex", gap: 10, alignItems: "center" }}><div className={styles.avatar}>{person.first_name?.[0] || "?"}{person.last_name?.[0] || ""}</div><div><h4 className={styles.itemCard__title}>{fullName}</h4><p className={styles.itemCard__sub}>{person.email || ""}</p></div></div><span className={`${styles.badge} ${styles["badge--danger"]}`}>Bez filaru</span></div></div>
);
})}
</div>
)}
</div>
</div>
</>
);
}
