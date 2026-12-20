import React, { useState, useEffect, useCallback } from "react";
import toast from "react-hot-toast";
import { Edit, CheckCircle, ChevronDown, ChevronUp, RefreshCw } from "lucide-react";
import { logger } from "@/utils/logger";
import type { Permission } from "@/utils/permissions";
import { PERMISSION_LABELS, clearPermissionsCache, updateRolePermissions } from "@/utils/permissions";
import styles from "../../Admin.module.css";
import { SectionLoader } from "../../components/SectionLoader";
import { ROLE_LABELS, type AdminSectionProps, type Role, type UserRole } from "../../types/admin.types";

const ALL_PERMISSIONS: Permission[] = [
"canViewAllLeaves", "canApproveLeaves", "canRejectLeaves", "canEditAllLeaves", "canDeleteAllLeaves",
"canViewAllUsers", "canEditUsers", "canDeleteUsers", "canManageProjects", "canManageVacancies",
"canEditVacancies", "canDeleteVacancies", "canCreateVacancies", "canViewVacancies", "canApplyVacancies",
"canViewApplications", "canEditApplications", "canManageGuides", "canViewAllNotifications",
"canManageTeams", "canViewStructure", "canEditProfile",
];

export function RolesSection({ isOpen, onLoaded, canManage = false }: AdminSectionProps) {
const [roles, setRoles] = useState<Role[]>([]);
const [loading, setLoading] = useState(false);
const [hasFetched, setHasFetched] = useState(false);
const [expandedRole, setExpandedRole] = useState<string | null>(null);
const [editingRole, setEditingRole] = useState<string | null>(null);
const [selectedPermissions, setSelectedPermissions] = useState<Permission[]>([]);
const [updating, setUpdating] = useState(false);

const fetchRoles = useCallback(async () => {
try {
setLoading(true);
const token = localStorage.getItem("accessToken");
const res = await fetch("/api/admin/roles", { headers: { Authorization: `Bearer ${token}` } });
if (res.ok) {
const raw = await res.json();
setRoles(raw.map((r: any) => ({ id: r.id, name: r.name as UserRole, label: ROLE_LABELS[r.name as UserRole] || r.name, description: r.description || "", permissions: r.permissions || [] })));
}
clearPermissionsCache();
setHasFetched(true);
onLoaded();
} catch (err) {
logger.error(err);
toast.error("Nie udało się pobrać ról");
} finally {
setLoading(false);
}
}, [onLoaded]);

useEffect(() => {
if (isOpen && !hasFetched && !loading) fetchRoles();
}, [isOpen, hasFetched, loading, fetchRoles]);

const handleSavePermissions = async (roleId: string) => {
try {
setUpdating(true);
const ok = await updateRolePermissions(roleId, selectedPermissions);
if (!ok) throw new Error("Błąd zapisu uprawnień");
setRoles((prev) => prev.map((r) => (r.id === roleId ? { ...r, permissions: selectedPermissions } : r)));
clearPermissionsCache();
setEditingRole(null);
toast.success("Uprawnienia zaktualizowane!");
} catch (e) {
logger.error(e);
toast.error("Nie udało się zaktualizować uprawnień");
} finally {
setUpdating(false);
}
};

if (loading && !hasFetched) return <SectionLoader text="Ładowanie ról..." />;

return (
<>
<div className={styles.accordion__toolbar}>
<span className={styles.accordion__desc}>Liczba ról w systemie: <strong>{roles.length}</strong></span>
<button type="button" className={styles.iconBtn} onClick={fetchRoles} disabled={loading}><RefreshCw size={15} className={loading ? styles.spinning : ""} /></button>
</div>
<div className={styles.cardsGrid}>
{roles.map((role) => {
const isExp = expandedRole === role.id;
const isEd = editingRole === role.id;
return (
<div key={role.id} className={styles.itemCard}>
<div className={styles.itemCard__top}>
<div><h3 className={styles.itemCard__title}>{role.label}</h3><p className={styles.itemCard__sub}>{role.description}</p></div>
<button type="button" className={styles.iconBtn} onClick={() => setExpandedRole(isExp ? null : role.id)}>{isExp ? <ChevronDown size={16} /> : <ChevronUp size={16} />}</button>
</div>
{isExp && (
<div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
{isEd ? (
<>
<div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, maxHeight: 220, overflowY: "auto" }}>
{ALL_PERMISSIONS.map((perm) => (
<label key={perm} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }}>
<input type="checkbox" checked={selectedPermissions.includes(perm)} onChange={() => setSelectedPermissions((prev) => prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm])} />
<span>{PERMISSION_LABELS[perm] || perm}</span>
</label>
))}
</div>
<div style={{ display: "flex", gap: 8 }}>
<button type="button" className={`${styles.btn} ${styles["btn--primary"]}`} onClick={() => handleSavePermissions(role.id)} disabled={updating}>{updating ? "Zapisywanie..." : "Zapisz"}</button>
<button type="button" className={`${styles.btn} ${styles["btn--secondary"]}`} onClick={() => setEditingRole(null)}>Anuluj</button>
</div>
</>
) : (
<>
<div className={styles.tagList}>{role.permissions.length > 0 ? role.permissions.map((p) => <span key={p} className={styles.tag}><CheckCircle size={12} color="#059669" />{PERMISSION_LABELS[p] || p}</span>) : <span className={styles.itemCard__sub}>Brak uprawnień</span>}</div>
{canManage && <button type="button" className={`${styles.btn} ${styles["btn--secondary"]}`} onClick={() => { setEditingRole(role.id); setSelectedPermissions(role.permissions || []); }}><Edit size={14} />Edytuj uprawnienia</button>}
</>
)}
</div>
)}
</div>
);
})}
</div>
</>
);
}
