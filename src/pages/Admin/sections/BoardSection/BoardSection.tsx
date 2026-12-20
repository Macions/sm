import React, { useState, useEffect, useCallback } from "react";
import toast from "react-hot-toast";
import { Plus, Edit, Trash2, RefreshCw, Mail, X, Save } from "lucide-react";
import { logger } from "@/utils/logger";
import styles from "../../Admin.module.css";
import { SectionLoader } from "../../components/SectionLoader";
import type { AdminSectionProps, AvailableUser, BoardMember } from "../../types/admin.types";

export function BoardSection({ isOpen, onLoaded, canManage = false }: AdminSectionProps) {
const [board, setBoard] = useState<BoardMember[]>([]);
const [users, setUsers] = useState<AvailableUser[]>([]);
const [loading, setLoading] = useState(false);
const [hasFetched, setHasFetched] = useState(false);
const [editing, setEditing] = useState<BoardMember | null>(null);
const [isAdding, setIsAdding] = useState(false);
const [form, setForm] = useState({ user_id: "", role_title: "", responsibilities: "", order: 0 });

const fetchBoard = useCallback(async () => {
try {
setLoading(true);
const token = localStorage.getItem("accessToken");
const [boardRes, usersRes] = await Promise.all([
fetch("/api/board", { headers: { Authorization: `Bearer ${token}` } }),
fetch("/api/admin/available-users", { headers: { Authorization: `Bearer ${token}` } }),
]);
if (boardRes.ok) setBoard(await boardRes.json());
if (usersRes.ok) setUsers(await usersRes.json());
setHasFetched(true);
onLoaded();
} catch (e) {
logger.error(e);
toast.error("Nie udało się pobrać zarządu");
} finally {
setLoading(false);
}
}, [onLoaded]);

useEffect(() => {
if (isOpen && !hasFetched && !loading) fetchBoard();
}, [isOpen, hasFetched, loading, fetchBoard]);

const resetForm = () => { setForm({ user_id: "", role_title: "", responsibilities: "", order: 0 }); setEditing(null); setIsAdding(false); };
const startEdit = (b: BoardMember) => { setEditing(b); setForm({ user_id: b.user.id.toString(), role_title: b.role_title, responsibilities: b.responsibilities || "", order: b.order }); setIsAdding(true); };

const handleSave = async () => {
if (!form.role_title.trim()) return toast.error("Podaj funkcję");
if (!editing && !form.user_id) return toast.error("Wybierz użytkownika");
try {
const token = localStorage.getItem("accessToken");
const res = await fetch(editing ? `/api/board/${editing.id}` : "/api/board", {
method: editing ? "PUT" : "POST",
headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
body: JSON.stringify(editing ? { role_title: form.role_title, responsibilities: form.responsibilities, order: form.order } : form),
});
if (!res.ok) throw new Error((await res.json()).error || "Błąd zapisu");
toast.success(editing ? "Zapisano!" : "Dodano!");
resetForm();
await fetchBoard();
} catch (e: any) {
toast.error(e?.message || "Nie udało się zapisać");
}
};

const handleDelete = async (id: number) => {
if (!confirm("Usunąć z zarządu?")) return;
try {
const token = localStorage.getItem("accessToken");
const res = await fetch(`/api/board/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
if (res.ok) { toast.success("Usunięto"); await fetchBoard(); }
} catch { toast.error("Nie udało się usunąć"); }
};

if (loading && !hasFetched) return <SectionLoader text="Ładowanie zarządu..." />;

return (
<>
<div className={styles.accordion__toolbar}>
<span className={styles.accordion__desc}>Członków zarządu: <strong>{board.length}</strong></span>
<div className={styles.accordion__toolbarRight}>
<button type="button" className={styles.iconBtn} onClick={fetchBoard} disabled={loading}><RefreshCw size={15} className={loading ? styles.spinning : ""} /></button>
{canManage && <button type="button" className={`${styles.btn} ${styles["btn--primary"]}`} onClick={() => setIsAdding(true)}><Plus size={16} />Dodaj członka zarządu</button>}
</div>
</div>
{board.length === 0 ? <div className={styles.stateBox}>Brak członków zarządu.</div> : (
<div className={styles.cardsGrid}>
{board.map((b) => (
<div key={b.id} className={styles.itemCard}>
<div className={styles.itemCard__top}>
<div style={{ display: "flex", gap: 10, alignItems: "center" }}>
<div className={styles.avatar}>{b.user.first_name?.[0]}{b.user.last_name?.[0]}</div>
<div><h3 className={styles.itemCard__title}>{b.user.first_name} {b.user.last_name}</h3><p className={styles.itemCard__sub}>{b.role_title}</p></div>
</div>
{canManage && (
<div style={{ display: "flex", gap: 6 }}>
<button type="button" className={styles.iconBtn} onClick={() => startEdit(b)}><Edit size={15} /></button>
<button type="button" className={`${styles.iconBtn} ${styles["iconBtn--danger"]}`} onClick={() => handleDelete(b.id)}><Trash2 size={15} /></button>
</div>
)}
</div>
{b.responsibilities && <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)", whiteSpace: "pre-line" }}>{b.responsibilities}</p>}
{b.user.email && <a href={`mailto:${b.user.email}`} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "var(--accent)", textDecoration: "none" }}><Mail size={14} />{b.user.email}</a>}
</div>
))}
</div>
)}
{isAdding && (
<div className={styles.modalBackdrop} onClick={resetForm}>
<div className={styles.modalCard} onClick={(e) => e.stopPropagation()}>
<div className={styles.modalCard__header}><h3 className={styles.modalCard__title}>{editing ? "Edytuj członka zarządu" : "Dodaj członka zarządu"}</h3><button type="button" className={styles.iconBtn} onClick={resetForm}><X size={16} /></button></div>
<div className={styles.modalCard__body}>
{!editing && <div className={styles.field}><label>Użytkownik *</label><select className={styles.select} value={form.user_id} onChange={(e) => setForm({ ...form, user_id: e.target.value })}><option value="">— wybierz —</option>{users.map((u) => <option key={u.id} value={u.id}>{u.first_name} {u.last_name} ({u.email})</option>)}</select></div>}
<div className={styles.field}><label>Funkcja *</label><input className={styles.input} value={form.role_title} onChange={(e) => setForm({ ...form, role_title: e.target.value })} /></div>
<div className={styles.field}><label>Zakres obowiązków</label><textarea className={styles.textarea} rows={4} value={form.responsibilities} onChange={(e) => setForm({ ...form, responsibilities: e.target.value })} /></div>
<div className={styles.field}><label>Kolejność</label><input className={styles.input} type="number" value={form.order} onChange={(e) => setForm({ ...form, order: parseInt(e.target.value, 10) || 0 })} /></div>
</div>
<div className={styles.modalCard__footer}><button type="button" className={`${styles.btn} ${styles["btn--secondary"]}`} onClick={resetForm}>Anuluj</button><button type="button" className={`${styles.btn} ${styles["btn--primary"]}`} onClick={handleSave}><Save size={15} />Zapisz</button></div>
</div>
</div>
)}
</>
);
}
