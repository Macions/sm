import React, { useState, useEffect, useCallback } from "react";
import toast from "react-hot-toast";
import { Plus, Edit, RefreshCw, X, Save } from "lucide-react";
import { logger } from "@/utils/logger";
import styles from "../../Admin.module.css";
import { SectionLoader } from "../../components/SectionLoader";
import { ACCESS_OPTIONS, CATEGORY_COLORS, type AdminSectionProps } from "../../types/admin.types";

export function AccessSection({ isOpen, onLoaded }: AdminSectionProps) {
const [members, setMembers] = useState<any[]>([]);
const [allUsers, setAllUsers] = useState<any[]>([]);
const [loading, setLoading] = useState(false);
const [hasFetched, setHasFetched] = useState(false);
const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
const [selectedMember, setSelectedMember] = useState<any>(null);
const [accessItems, setAccessItems] = useState<string[]>([]);
const [newAccess, setNewAccess] = useState("");
const [filterCategory, setFilterCategory] = useState("all");
const [showAddModal, setShowAddModal] = useState(false);
const [entryType, setEntryType] = useState<"access" | "item">("access");
const [selectedUserId, setSelectedUserId] = useState("");
const [userSearchInput, setUserSearchInput] = useState("");
const [showUserSuggestions, setShowUserSuggestions] = useState(false);
const [newAccessForUser, setNewAccessForUser] = useState("");
const [showSuggestions, setShowSuggestions] = useState(false);
const [itemName, setItemName] = useState("");
const [itemValue, setItemValue] = useState("");
const [itemNotes, setItemNotes] = useState("");

const fetchAccessData = useCallback(async () => {
try {
setLoading(true);
const token = localStorage.getItem("accessToken");
const [mRes, uRes] = await Promise.all([
fetch("/api/admin/member-access", { headers: { Authorization: `Bearer ${token}` } }),
fetch("/api/admin/available-users", { headers: { Authorization: `Bearer ${token}` } }),
]);
if (mRes.ok) setMembers(await mRes.json());
if (uRes.ok) setAllUsers(await uRes.json());
setHasFetched(true);
onLoaded();
} catch (e) {
logger.error(e);
toast.error("Nie udało się pobrać dostępów");
} finally {
setLoading(false);
}
}, [onLoaded]);

useEffect(() => {
if (isOpen && !hasFetched && !loading) fetchAccessData();
}, [isOpen, hasFetched, loading, fetchAccessData]);

const getSuggestions = (input: string) => {
const parts = input.split(/[,;，、\n]+/);
const last = parts[parts.length - 1]?.trim().toLowerCase() || "";
if (!last) return [];
return ACCESS_OPTIONS.filter((opt) => opt.label.toLowerCase().includes(last) && (filterCategory === "all" || opt.category === filterCategory));
};

const resetModal = () => {
setShowAddModal(false);
setSelectedUserId("");
setUserSearchInput("");
setNewAccessForUser("");
setItemName("");
setItemValue("");
setItemNotes("");
setEntryType("access");
};

const handleAddToUser = async () => {
if (!selectedUserId) return toast.error("Wybierz osobę");
const token = localStorage.getItem("accessToken");
if (entryType === "access") {
const names = newAccessForUser.split(/[,;，、\n]+/).map((s) => s.trim()).filter(Boolean);
if (!names.length) return toast.error("Wpisz nazwę dostępu");
let added = 0;
for (const name of names) {
const res = await fetch(`/api/members/${selectedUserId}/access`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ access_name: name }) });
if (res.ok) added++;
}
if (added > 0) toast.success(`Dodano dostępów: ${added}`);
resetModal();
await fetchAccessData();
} else {
if (!itemName.trim()) return toast.error("Podaj nazwę przedmiotu");
const res = await fetch(`/api/members/${selectedUserId}/items`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ name: itemName.trim(), value: itemValue ? parseFloat(itemValue) : null, notes: itemNotes.trim() || null }) });
if (res.ok) {
toast.success("Przedmiot dodany!");
resetModal();
await fetchAccessData();
} else toast.error("Nie udało się dodać przedmiotu");
}
};

const handleSaveEdit = async () => {
if (!selectedMember) return;
const token = localStorage.getItem("accessToken");
const res = await fetch(`/api/members/${selectedMember.id}/access`, { method: "PUT", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ access: accessItems }) });
if (res.ok) {
toast.success("Dostęp zaktualizowany!");
setEditingMemberId(null);
setSelectedMember(null);
await fetchAccessData();
} else toast.error("Nie udało się zapisać zmian");
};

if (loading && !hasFetched) return <SectionLoader text="Ładowanie dostępów i zasobów..." />;
const membersWithAccess = members.filter((m) => Array.isArray(m.access) && m.access.length > 0);

return (
<>
<div className={styles.accordion__toolbar}>
<span className={styles.accordion__desc}>Osób z przypisanymi dostępami: <strong>{membersWithAccess.length}</strong></span>
<div className={styles.accordion__toolbarRight}>
<button type="button" className={styles.iconBtn} onClick={fetchAccessData} disabled={loading}><RefreshCw size={15} className={loading ? styles.spinning : ""} /></button>
<button type="button" className={`${styles.btn} ${styles["btn--primary"]}`} onClick={() => setShowAddModal(true)}><Plus size={16} />Dodaj dostęp / zasób</button>
</div>
</div>
{membersWithAccess.length === 0 ? (
<div className={styles.stateBox}>Brak przypisanych dostępów.</div>
) : (
<div className={styles.cardsGrid}>
{membersWithAccess.map((member) => (
<div key={member.id} className={styles.itemCard}>
<div className={styles.itemCard__top}>
<div style={{ display: "flex", gap: 10, alignItems: "center" }}>
<div className={styles.avatar}>{member.first_name?.[0]}{member.last_name?.[0]}</div>
<div><h3 className={styles.itemCard__title}>{member.first_name} {member.last_name}</h3><p className={styles.itemCard__sub}>{member.email}</p></div>
</div>
<button type="button" className={`${styles.btn} ${styles["btn--secondary"]}`} onClick={() => { setSelectedMember(member); setAccessItems((member.access || []).map((item: any) => typeof item === "object" && item !== null ? item.access_name || item.name || String(item) : String(item))); setEditingMemberId(member.id); }}><Edit size={14} />Edytuj</button>
</div>
<div className={styles.tagList}>
{member.access.map((item: any, idx: number) => (
<span key={item?.id || idx} className={styles.tag}>{typeof item === "object" && item !== null ? item.access_name || item.name || `Dostęp ${idx + 1}` : String(item)}</span>
))}
</div>
</div>
))}
</div>
)}
{editingMemberId && selectedMember && (
<div className={styles.modalBackdrop} onClick={() => setEditingMemberId(null)}>
<div className={styles.modalCard} onClick={(e) => e.stopPropagation()}>
<div className={styles.modalCard__header}><h3 className={styles.modalCard__title}>Edytuj dostępy: {selectedMember.first_name} {selectedMember.last_name}</h3><button type="button" className={styles.iconBtn} onClick={() => setEditingMemberId(null)}><X size={16} /></button></div>
<div className={styles.modalCard__body}>
<div className={styles.field}><label>Dodaj dostęp</label><div style={{ display: "flex", gap: 8 }}><input className={styles.input} value={newAccess} onChange={(e) => setNewAccess(e.target.value)} /><button type="button" className={`${styles.btn} ${styles["btn--primary"]}`} onClick={() => { if (!newAccess.trim()) return; if (!accessItems.includes(newAccess.trim())) setAccessItems([...accessItems, newAccess.trim()]); setNewAccess(""); }}>Dodaj</button></div></div>
<div className={styles.tagList}>{accessItems.map((item, idx) => <span key={idx} className={styles.tag}>{item}<button type="button" style={{ background: "none", border: "none", cursor: "pointer", padding: 0 }} onClick={() => setAccessItems(accessItems.filter((_, i) => i !== idx))}><X size={12} /></button></span>)}</div>
</div>
<div className={styles.modalCard__footer}><button type="button" className={`${styles.btn} ${styles["btn--secondary"]}`} onClick={() => setEditingMemberId(null)}>Anuluj</button><button type="button" className={`${styles.btn} ${styles["btn--primary"]}`} onClick={handleSaveEdit}><Save size={15} />Zapisz zmiany</button></div>
</div>
</div>
)}
{showAddModal && (
<div className={styles.modalBackdrop} onClick={resetModal}>
<div className={styles.modalCard} onClick={(e) => e.stopPropagation()}>
<div className={styles.modalCard__header}><h3 className={styles.modalCard__title}>{entryType === "access" ? "Dodaj dostęp" : "Dodaj przedmiot"}</h3><button type="button" className={styles.iconBtn} onClick={resetModal}><X size={16} /></button></div>
<div className={styles.modalCard__body}>
<div style={{ display: "flex", gap: 16 }}>
<label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="radio" checked={entryType === "access"} onChange={() => setEntryType("access")} />Dostęp</label>
<label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="radio" checked={entryType === "item"} onChange={() => setEntryType("item")} />Przedmiot</label>
</div>
<div className={styles.field}><label>Kategoria podpowiedzi</label><select className={styles.select} value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)}><option value="all">Wszystkie kategorie</option>{Object.keys(CATEGORY_COLORS).map((cat) => <option key={cat} value={cat}>{cat}</option>)}</select></div>
<div className={styles.field} style={{ position: "relative" }}>
<label>Wybierz członka *</label>
<input className={styles.input} value={userSearchInput} onChange={(e) => { setUserSearchInput(e.target.value); setSelectedUserId(""); setShowUserSuggestions(true); }} onFocus={() => setShowUserSuggestions(true)} />
{showUserSuggestions && userSearchInput.trim() && (
<div className={styles.dropdownList}>
{allUsers.filter((u) => `${u.first_name} ${u.last_name} ${u.email}`.toLowerCase().includes(userSearchInput.toLowerCase())).slice(0, 8).map((u) => (
<button key={u.id} type="button" className={styles.dropdownItem} onMouseDown={(e) => { e.preventDefault(); setSelectedUserId(u.id); setUserSearchInput(`${u.first_name} ${u.last_name}`); setShowUserSuggestions(false); }}><span>{u.first_name} {u.last_name}</span><span style={{ color: "var(--text-muted)" }}>{u.email}</span></button>
))}
</div>
)}
</div>
{entryType === "access" ? (
<div className={styles.field} style={{ position: "relative" }}>
<label>Nazwy dostępów *</label>
<input className={styles.input} value={newAccessForUser} onChange={(e) => { setNewAccessForUser(e.target.value); setShowSuggestions(true); }} onFocus={() => setShowSuggestions(true)} onBlur={() => setTimeout(() => setShowSuggestions(false), 180)} />
{showSuggestions && newAccessForUser.trim() && (
<div className={styles.dropdownList}>
{getSuggestions(newAccessForUser).map((opt) => (
<button key={opt.label} type="button" className={styles.dropdownItem} onMouseDown={(e) => { e.preventDefault(); const parts = newAccessForUser.split(/[,;，、\n]+/).map((s) => s.trim()).filter(Boolean); parts.pop(); parts.push(opt.label); setNewAccessForUser(parts.join(", ")); setShowSuggestions(false); }}><span>{opt.label}</span><span className={styles.badge} style={{ background: CATEGORY_COLORS[opt.category], color: "#fff" }}>{opt.category}</span></button>
))}
</div>
)}
</div>
) : (
<>
<div className={styles.field}><label>Nazwa przedmiotu *</label><input className={styles.input} value={itemName} onChange={(e) => setItemName(e.target.value)} /></div>
<div className={styles.field}><label>Wartość (PLN)</label><input className={styles.input} type="number" value={itemValue} onChange={(e) => setItemValue(e.target.value)} /></div>
<div className={styles.field}><label>Notatki</label><textarea className={styles.textarea} rows={2} value={itemNotes} onChange={(e) => setItemNotes(e.target.value)} /></div>
</>
)}
</div>
<div className={styles.modalCard__footer}><button type="button" className={`${styles.btn} ${styles["btn--secondary"]}`} onClick={resetModal}>Anuluj</button><button type="button" className={`${styles.btn} ${styles["btn--primary"]}`} onClick={handleAddToUser}><Plus size={15} />Zapisz</button></div>
</div>
</div>
)}
</>
);
}
