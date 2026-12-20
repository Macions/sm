import React, { useState, useEffect, useCallback } from "react";
import toast from "react-hot-toast";
import { Users, Plus, Edit, Trash2, RefreshCw, X, Save, UserPlus, Crown, User } from "lucide-react";
import { logger } from "@/utils/logger";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import styles from "../../Admin.module.css";
import { SectionLoader } from "../../components/SectionLoader";
import { ICON_OPTIONS, type AdminSectionProps, type AvailableUser, type Team } from "../../types/admin.types";

export function TeamsSection({ isOpen, onLoaded, canManage = false }: AdminSectionProps) {
const [teams, setTeams] = useState<Team[]>([]);
const [availableUsers, setAvailableUsers] = useState<AvailableUser[]>([]);
const [loading, setLoading] = useState(false);
const [hasFetched, setHasFetched] = useState(false);
const [isAddingTeam, setIsAddingTeam] = useState(false);
const [editingTeam, setEditingTeam] = useState<Team | null>(null);
const [isAddingMember, setIsAddingMember] = useState<string | null>(null);
const [selectedUser, setSelectedUser] = useState("");
const [selectedRole, setSelectedRole] = useState("Członek");
const [isLeader, setIsLeader] = useState(false);
const [expandedTeams, setExpandedTeams] = useState<Record<string, boolean>>({});
const [editingMemberRole, setEditingMemberRole] = useState<{ memberId: string; teamId: string } | null>(null);
const [newRoleValue, setNewRoleValue] = useState("");
const [teamForm, setTeamForm] = useState({ name: "", description: "", role: "Zespół", icon: "Users", email: "", parent_id: null as string | null });
const [confirmDialog, setConfirmDialog] = useState({ isOpen: false, title: "", message: "", confirmText: "Potwierdź", onConfirm: () => {}, onCancel: () => {} });

const fetchTeamsData = useCallback(async () => {
try {
setLoading(true);
const token = localStorage.getItem("accessToken");
const [teamsRes, usersRes] = await Promise.all([
fetch("/api/admin/teams", { headers: { Authorization: `Bearer ${token}` } }),
fetch("/api/admin/available-users", { headers: { Authorization: `Bearer ${token}` } }),
]);
if (teamsRes.ok) setTeams(await teamsRes.json());
if (usersRes.ok) setAvailableUsers(await usersRes.json());
setHasFetched(true);
onLoaded();
} catch (e) {
logger.error(e);
toast.error("Nie udało się pobrać zespołów");
} finally {
setLoading(false);
}
}, [onLoaded]);

useEffect(() => {
if (isOpen && !hasFetched && !loading) fetchTeamsData();
}, [isOpen, hasFetched, loading, fetchTeamsData]);

const HIDDEN_TEAMS = ["Filary organizacji", "Organy kontrolne", "Siła młodych", "Siła Młodych"];
const TEAM_ORDER = ["Zarząd", "Dyrekcja", "Komisja Rewizyjna", "Sąd Koleżeński"];
const isPillar = (name: string) => name.includes("Filar");

const sortedTeams = (() => {
const filtered = teams.filter((t) => !HIDDEN_TEAMS.includes(t.name));
const pillars = filtered.filter((t) => isPillar(t.name)).sort((a, b) => a.name.localeCompare(b.name));
const others = filtered.filter((t) => !isPillar(t.name)).sort((a, b) => {
const iA = TEAM_ORDER.indexOf(a.name);
const iB = TEAM_ORDER.indexOf(b.name);
if (iA === -1 && iB === -1) return a.name.localeCompare(b.name);
if (iA === -1) return 1;
if (iB === -1) return -1;
return iA - iB;
});
return [...others, ...pillars];
})();

const resetTeamForm = () => {
setTeamForm({ name: "", description: "", role: "Zespół", icon: "Users", email: "", parent_id: null });
setIsAddingTeam(false);
setEditingTeam(null);
};

const handleSaveTeam = async (e: React.FormEvent) => {
e.preventDefault();
try {
const token = localStorage.getItem("accessToken");
const url = editingTeam ? `/api/admin/teams/${editingTeam.id}` : "/api/admin/teams";
const method = editingTeam ? "PUT" : "POST";
const res = await fetch(url, { method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(teamForm) });
if (!res.ok) throw new Error("Błąd zapisu zespołu");
toast.success(editingTeam ? "Zespół zaktualizowany!" : "Zespół dodany!");
resetTeamForm();
await fetchTeamsData();
} catch (err) {
logger.error(err);
toast.error("Nie udało się zapisać zespołu");
}
};

const handleUpdateMemberRole = async (memberId: string, newRole: string) => {
const trimmed = newRole.trim();
if (!trimmed) return toast.error("Nazwa roli nie może być pusta");
try {
const token = localStorage.getItem("accessToken");
const res = await fetch(`/api/admin/team-members/${memberId}`, { method: "PUT", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ role_in_team: trimmed }) });
if (!res.ok) throw new Error("Błąd aktualizacji roli");
toast.success("Rola zaktualizowana!");
setEditingMemberRole(null);
setNewRoleValue("");
await fetchTeamsData();
} catch (e) {
logger.error(e);
toast.error("Nie udało się zaktualizować roli");
}
};

const handleChangeLeader = async (memberId: string, leader: boolean) => {
try {
const token = localStorage.getItem("accessToken");
const res = await fetch(`/api/admin/team-members/${memberId}`, { method: "PUT", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ is_leader: leader }) });
if (!res.ok) throw new Error("Błąd zmiany lidera");
toast.success(leader ? "Ustawiono jako lidera!" : "Usunięto z liderów!");
await fetchTeamsData();
} catch (e) {
logger.error(e);
toast.error("Nie udało się zmienić statusu lidera");
}
};

const handleAddMember = async (teamId: string) => {
if (!selectedUser) return toast.error("Wybierz użytkownika");
try {
const token = localStorage.getItem("accessToken");
const res = await fetch("/api/admin/team-members", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ team_id: teamId, user_id: selectedUser, role_in_team: selectedRole, is_leader: isLeader }) });
if (!res.ok) throw new Error("Błąd dodawania członka");
toast.success("Członek dodany!");
setIsAddingMember(null);
setSelectedUser("");
setSelectedRole("Członek");
setIsLeader(false);
await fetchTeamsData();
} catch (e) {
logger.error(e);
toast.error("Nie udało się dodać członka");
}
};

const confirmRemoveMember = (memberId: string, memberName: string) => {
setConfirmDialog({
isOpen: true,
title: "Usuń członka z zespołu",
message: `Czy na pewno chcesz usunąć "${memberName}" z zespołu?`,
confirmText: "Usuń",
onConfirm: async () => {
try {
const token = localStorage.getItem("accessToken");
const res = await fetch(`/api/admin/team-members/${memberId}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
if (!res.ok) throw new Error("Błąd usuwania");
toast.success("Członek usunięty!");
await fetchTeamsData();
} catch {
toast.error("Nie udało się usunąć członka");
}
setConfirmDialog((p) => ({ ...p, isOpen: false }));
},
onCancel: () => setConfirmDialog((p) => ({ ...p, isOpen: false })),
});
};

const confirmDeleteTeam = (teamId: string, teamName: string) => {
setConfirmDialog({
isOpen: true,
title: "Usuń zespół",
message: `Czy na pewno chcesz usunąć zespół "${teamName}"?`,
confirmText: "Usuń",
onConfirm: async () => {
try {
const token = localStorage.getItem("accessToken");
const res = await fetch(`/api/admin/teams/${teamId}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
if (!res.ok) throw new Error("Błąd usuwania");
toast.success("Zespół usunięty!");
await fetchTeamsData();
} catch {
toast.error("Nie udało się usunąć zespołu");
}
setConfirmDialog((p) => ({ ...p, isOpen: false }));
},
onCancel: () => setConfirmDialog((p) => ({ ...p, isOpen: false })),
});
};

const getIcon = (iconName: string) => {
const found = ICON_OPTIONS.find((i) => i.value === iconName);
const Icon = found ? found.icon : Users;
return <Icon size={18} />;
};

if (loading && !hasFetched) return <SectionLoader text="Ładowanie zespołów..." />;

return (
<>
<ConfirmDialog isOpen={confirmDialog.isOpen} title={confirmDialog.title} message={confirmDialog.message} confirmText={confirmDialog.confirmText} onConfirm={confirmDialog.onConfirm} onCancel={confirmDialog.onCancel} />
<div className={styles.accordion__toolbar}>
<span className={styles.accordion__desc}>Widocznych zespołów i filarów: <strong>{sortedTeams.length}</strong></span>
<div className={styles.accordion__toolbarRight}>
<button type="button" className={styles.iconBtn} onClick={fetchTeamsData} disabled={loading}><RefreshCw size={15} className={loading ? styles.spinning : ""} /></button>
{canManage && <button type="button" className={`${styles.btn} ${styles["btn--primary"]}`} onClick={() => setIsAddingTeam(true)}><Plus size={16} />Dodaj zespół</button>}
</div>
</div>
<div className={styles.cardsGrid}>
{sortedTeams.map((team) => {
const isExp = !!expandedTeams[team.id];
const displayMembers = isExp ? team.members : isPillar(team.name) ? team.members.filter((m) => m.is_leader) : team.members.slice(0, 3);
const hiddenCount = Math.max(0, team.members.length - displayMembers.length);
return (
<div key={team.id} className={styles.itemCard}>
<div className={styles.itemCard__top}>
<div style={{ display: "flex", gap: 10, alignItems: "center" }}>
<div className={styles.accordion__iconBox}>{getIcon(team.icon)}</div>
<div><h3 className={styles.itemCard__title}>{team.name}</h3><p className={styles.itemCard__sub}>{team.description}</p></div>
</div>
{canManage && (
<div style={{ display: "flex", gap: 6 }}>
<button type="button" className={styles.iconBtn} onClick={() => { setEditingTeam(team); setTeamForm({ name: team.name, description: team.description || "", role: team.role || "Zespół", icon: team.icon || "Users", email: team.email || "", parent_id: team.parent_id || null }); }}><Edit size={14} /></button>
<button type="button" className={`${styles.iconBtn} ${styles["iconBtn--danger"]}`} onClick={() => confirmDeleteTeam(team.id, team.name)}><Trash2 size={14} /></button>
</div>
)}
</div>
<div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>Członków: <strong>{team.members.length}</strong>{team.email ? ` • ${team.email}` : ""}</div>
<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
{displayMembers.map((m) => (
<div key={m.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "8px 10px", borderRadius: 8, background: "var(--bg-subtle)" }}>
<div style={{ minWidth: 0 }}>
<div style={{ fontSize: 13, fontWeight: 600 }}>{m.first_name} {m.last_name}</div>
<div style={{ fontSize: 12, color: "var(--text-muted)" }}>{m.is_leader ? "👑 Lider • " : ""}{m.role_in_team}</div>
</div>
{canManage && (
<div style={{ display: "flex", gap: 4 }}>
{editingMemberRole?.memberId === m.id ? (
<>
<input className={styles.input} style={{ width: 110, padding: "4px 8px" }} value={newRoleValue} onChange={(e) => setNewRoleValue(e.target.value)} />
<button type="button" className={styles.iconBtn} onClick={() => handleUpdateMemberRole(m.id, newRoleValue)}><Save size={13} /></button>
</>
) : (
<>
<button type="button" className={styles.iconBtn} onClick={() => { setEditingMemberRole({ memberId: m.id, teamId: team.id }); setNewRoleValue(m.role_in_team); }}><Edit size={13} /></button>
<button type="button" className={styles.iconBtn} onClick={() => handleChangeLeader(m.id, !m.is_leader)}>{m.is_leader ? <User size={13} /> : <Crown size={13} />}</button>
<button type="button" className={`${styles.iconBtn} ${styles["iconBtn--danger"]}`} onClick={() => confirmRemoveMember(m.id, `${m.first_name} ${m.last_name}`)}><X size={13} /></button>
</>
)}
</div>
)}
</div>
))}
</div>
{(hiddenCount > 0 || isExp) && (
<button type="button" className={`${styles.btn} ${styles["btn--secondary"]}`} onClick={() => setExpandedTeams((p) => ({ ...p, [team.id]: !isExp }))}>
{isExp ? "Pokaż mniej" : `Pokaż wszystkich (+${hiddenCount})`}
</button>
)}
{canManage && (
<div>
{isAddingMember === team.id ? (
<div style={{ display: "flex", flexDirection: "column", gap: 8, paddingTop: 6 }}>
<select className={styles.select} value={selectedUser} onChange={(e) => setSelectedUser(e.target.value)}>
<option value="">Wybierz użytkownika...</option>
{availableUsers.filter((u) => !team.members.some((m) => m.user_id === u.id)).map((u) => <option key={u.id} value={u.id}>{u.first_name} {u.last_name} ({u.email})</option>)}
</select>
<input className={styles.input} value={selectedRole} onChange={(e) => setSelectedRole(e.target.value)} placeholder="Rola w zespole" />
<label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5 }}><input type="checkbox" checked={isLeader} onChange={(e) => setIsLeader(e.target.checked)} />Lider zespołu</label>
<div style={{ display: "flex", gap: 6 }}>
<button type="button" className={`${styles.btn} ${styles["btn--primary"]}`} onClick={() => handleAddMember(team.id)}>Dodaj</button>
<button type="button" className={`${styles.btn} ${styles["btn--secondary"]}`} onClick={() => setIsAddingMember(null)}>Anuluj</button>
</div>
</div>
) : (
<button type="button" className={`${styles.btn} ${styles["btn--secondary"]}`} style={{ width: "100%", justifyContent: "center" }} onClick={() => setIsAddingMember(team.id)}><UserPlus size={15} />Dodaj członka</button>
)}
</div>
)}
</div>
);
})}
</div>
{(isAddingTeam || editingTeam) && (
<div className={styles.modalBackdrop} onClick={resetTeamForm}>
<form className={styles.modalCard} onSubmit={handleSaveTeam} onClick={(e) => e.stopPropagation()}>
<div className={styles.modalCard__header}><h3 className={styles.modalCard__title}>{editingTeam ? "Edytuj zespół" : "Nowy zespół"}</h3><button type="button" className={styles.iconBtn} onClick={resetTeamForm}><X size={16} /></button></div>
<div className={styles.modalCard__body}>
<div className={styles.field}><label>Nazwa zespołu *</label><input className={styles.input} required value={teamForm.name} onChange={(e) => setTeamForm({ ...teamForm, name: e.target.value })} /></div>
<div className={styles.field}><label>Email</label><input className={styles.input} type="email" value={teamForm.email} onChange={(e) => setTeamForm({ ...teamForm, email: e.target.value })} /></div>
<div className={styles.field}><label>Opis</label><textarea className={styles.textarea} rows={3} value={teamForm.description} onChange={(e) => setTeamForm({ ...teamForm, description: e.target.value })} /></div>
<div className={styles.field}><label>Ikona</label><select className={styles.select} value={teamForm.icon} onChange={(e) => setTeamForm({ ...teamForm, icon: e.target.value })}>{ICON_OPTIONS.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}</select></div>
</div>
<div className={styles.modalCard__footer}><button type="button" className={`${styles.btn} ${styles["btn--secondary"]}`} onClick={resetTeamForm}>Anuluj</button><button type="submit" className={`${styles.btn} ${styles["btn--primary"]}`}><Save size={15} />Zapisz</button></div>
</form>
</div>
)}
</>
);
}
