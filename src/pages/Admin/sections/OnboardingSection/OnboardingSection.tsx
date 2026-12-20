import React, { useState, useEffect, useCallback } from "react";
import toast from "react-hot-toast";
import { Plus, Trash2, RefreshCw, X, Save, Power } from "lucide-react";
import { logger } from "@/utils/logger";
import styles from "../../Admin.module.css";
import { SectionLoader } from "../../components/SectionLoader";
import {
QUESTION_TYPES,
type AdminSectionProps,
type OnboardingQuestionAdmin,
type OnboardingQuestionType,
type OnboardingSectionAdmin,
} from "../../types/admin.types";

export function OnboardingSection({ isOpen, onLoaded, canManage = false }: AdminSectionProps) {
const [sections, setSections] = useState<OnboardingSectionAdmin[]>([]);
const [loading, setLoading] = useState(false);
const [hasFetched, setHasFetched] = useState(false);

const [showSectionModal, setShowSectionModal] = useState(false);
const [sectionForm, setSectionForm] = useState({
key: "",
title: "",
description: "",
icon: "User",
orderIndex: 1,
isActive: true,
});

const [showQuestionModal, setShowQuestionModal] = useState(false);
const [questionForm, setQuestionForm] = useState({
sectionId: 0,
key: "",
label: "",
placeholder: "",
helpText: "",
type: "TEXT" as OnboardingQuestionType,
isRequired: false,
maxSelect: "",
orderIndex: 1,
isActive: true,
optionsText: "",
});

const fetchOnboardingConfig = useCallback(async () => {
try {
setLoading(true);
const token = localStorage.getItem("accessToken");
const res = await fetch("/api/onboarding/admin/config", { headers: { Authorization: `Bearer ${token}` } });
if (!res.ok) throw new Error("Błąd pobierania konfiguracji onboardingu");
const data = await res.json();
setSections(Array.isArray(data?.sections) ? data.sections : []);
setHasFetched(true);
onLoaded();
} catch (e) {
logger.error(e);
toast.error("Nie udało się pobrać konfiguracji onboardingu");
} finally {
setLoading(false);
}
}, [onLoaded]);

useEffect(() => {
if (isOpen && !hasFetched && !loading) fetchOnboardingConfig();
}, [isOpen, hasFetched, loading, fetchOnboardingConfig]);

const handleCreateSection = async (e: React.FormEvent) => {
e.preventDefault();
if (!sectionForm.key.trim() || !sectionForm.title.trim()) return toast.error("Podaj klucz i nazwę sekcji");
try {
const token = localStorage.getItem("accessToken");
const res = await fetch("/api/onboarding/admin/sections", {
method: "POST",
headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
body: JSON.stringify({ ...sectionForm, orderIndex: Number(sectionForm.orderIndex) || 0 }),
});
if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Błąd dodawania sekcji");
toast.success("Sekcja onboardingu dodana");
setShowSectionModal(false);
await fetchOnboardingConfig();
} catch (e: any) {
toast.error(e?.message || "Nie udało się dodać sekcji");
}
};

const handleToggleSectionActive = async (sec: OnboardingSectionAdmin) => {
try {
const token = localStorage.getItem("accessToken");
const res = await fetch(`/api/onboarding/admin/sections/${sec.id}`, {
method: "PATCH",
headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
body: JSON.stringify({ isActive: !sec.isActive }),
});
if (!res.ok) throw new Error("Błąd aktualizacji sekcji");
toast.success(!sec.isActive ? "Sekcja włączona" : "Sekcja wyłączona");
await fetchOnboardingConfig();
} catch {
toast.error("Nie udało się zmienić statusu sekcji");
}
};

const handleDeleteSection = async (sec: OnboardingSectionAdmin) => {
if (!confirm(`Usunąć sekcję "${sec.title}" wraz z pytaniami?`)) return;
try {
const token = localStorage.getItem("accessToken");
const res = await fetch(`/api/onboarding/admin/sections/${sec.id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
if (!res.ok) throw new Error("Błąd usuwania sekcji");
toast.success("Sekcja usunięta");
await fetchOnboardingConfig();
} catch {
toast.error("Nie udało się usunąć sekcji");
}
};

const openAddQuestionModal = (sectionId: number, nextOrder: number) => {
setQuestionForm({ sectionId, key: "", label: "", placeholder: "", helpText: "", type: "TEXT", isRequired: false, maxSelect: "", orderIndex: nextOrder, isActive: true, optionsText: "" });
setShowQuestionModal(true);
};

const handleCreateQuestion = async (e: React.FormEvent) => {
e.preventDefault();
if (!questionForm.sectionId || !questionForm.key.trim() || !questionForm.label.trim()) return toast.error("Wypełnij sekcję, klucz oraz treść pytania");
const parsedOptions = questionForm.optionsText
.split(/\r?\n|,/)
.map((s) => s.trim())
.filter(Boolean)
.map((lbl, idx) => ({
value: lbl.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || `option_${idx + 1}`,
label: lbl,
orderIndex: idx,
isActive: true,
}));
try {
const token = localStorage.getItem("accessToken");
const res = await fetch("/api/onboarding/admin/questions", {
method: "POST",
headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
body: JSON.stringify({
sectionId: Number(questionForm.sectionId),
key: questionForm.key.trim(),
label: questionForm.label.trim(),
placeholder: questionForm.placeholder.trim() || null,
helpText: questionForm.helpText.trim() || null,
type: questionForm.type,
isRequired: questionForm.isRequired,
maxSelect: questionForm.maxSelect ? Number(questionForm.maxSelect) : null,
orderIndex: Number(questionForm.orderIndex) || 0,
isActive: questionForm.isActive,
options: questionForm.type === "SELECT" || questionForm.type === "MULTISELECT" ? parsedOptions : undefined,
}),
});
if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Błąd dodawania pytania");
toast.success("Pytanie dodane");
setShowQuestionModal(false);
await fetchOnboardingConfig();
} catch (e: any) {
toast.error(e?.message || "Nie udało się dodać pytania");
}
};

const handleToggleQuestionActive = async (q: OnboardingQuestionAdmin) => {
try {
const token = localStorage.getItem("accessToken");
const res = await fetch(`/api/onboarding/admin/questions/${q.id}`, {
method: "PATCH",
headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
body: JSON.stringify({ isActive: !q.isActive }),
});
if (!res.ok) throw new Error("Błąd aktualizacji pytania");
toast.success(!q.isActive ? "Pytanie włączone" : "Pytanie wyłączone");
await fetchOnboardingConfig();
} catch {
toast.error("Nie udało się zmienić statusu pytania");
}
};

const handleToggleQuestionRequired = async (q: OnboardingQuestionAdmin) => {
try {
const token = localStorage.getItem("accessToken");
const res = await fetch(`/api/onboarding/admin/questions/${q.id}`, {
method: "PATCH",
headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
body: JSON.stringify({ isRequired: !q.isRequired }),
});
if (!res.ok) throw new Error("Błąd aktualizacji pytania");
toast.success(!q.isRequired ? "Oznaczono jako wymagane" : "Oznaczono jako opcjonalne");
await fetchOnboardingConfig();
} catch {
toast.error("Nie udało się zmienić wymagalności pytania");
}
};

const handleDeleteQuestion = async (q: OnboardingQuestionAdmin) => {
if (!confirm(`Usunąć pytanie "${q.label}"?`)) return;
try {
const token = localStorage.getItem("accessToken");
const res = await fetch(`/api/onboarding/admin/questions/${q.id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
if (!res.ok) throw new Error("Błąd usuwania pytania");
toast.success("Pytanie usunięte");
await fetchOnboardingConfig();
} catch {
toast.error("Nie udało się usunąć pytania");
}
};

if (loading && !hasFetched) return <SectionLoader text="Ładowanie konfiguracji onboardingu..." />;
const totalQuestions = sections.reduce((acc, s) => acc + (s.questions?.length || 0), 0);

return (
<>
<div className={styles.accordion__toolbar}>
<span className={styles.accordion__desc}>Sekcji: <strong>{sections.length}</strong> • Pytań: <strong>{totalQuestions}</strong></span>
<div className={styles.accordion__toolbarRight}>
<button type="button" className={styles.iconBtn} onClick={fetchOnboardingConfig} disabled={loading}><RefreshCw size={15} className={loading ? styles.spinning : ""} /></button>
{canManage && (
<button type="button" className={`${styles.btn} ${styles["btn--primary"]}`} onClick={() => { setSectionForm({ key: "", title: "", description: "", icon: "User", orderIndex: sections.length + 1, isActive: true }); setShowSectionModal(true); }}>
<Plus size={16} />Dodaj sekcję
</button>
)}
</div>
</div>

{sections.length === 0 ? (
<div className={styles.stateBox}>Brak sekcji onboardingu w bazie.</div>
) : (
<div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
{sections.map((sec) => (
<div key={sec.id} className={styles.itemCard}>
<div className={styles.itemCard__top}>
<div>
<div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
<h3 className={styles.itemCard__title}>#{sec.orderIndex} — {sec.title}</h3>
<span className={styles.tag}>{sec.key}</span>
<span className={`${styles.badge} ${sec.isActive ? styles["badge--success"] : styles["badge--danger"]}`}>{sec.isActive ? "Aktywna" : "Wyłączona"}</span>
</div>
{sec.description && <p className={styles.itemCard__sub}>{sec.description}</p>}
</div>
{canManage && (
<div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
<button type="button" className={`${styles.btn} ${styles["btn--secondary"]}`} onClick={() => openAddQuestionModal(sec.id, (sec.questions?.length || 0) + 1)}><Plus size={14} />Dodaj pytanie</button>
<button type="button" className={styles.iconBtn} onClick={() => handleToggleSectionActive(sec)}><Power size={15} /></button>
<button type="button" className={`${styles.iconBtn} ${styles["iconBtn--danger"]}`} onClick={() => handleDeleteSection(sec)}><Trash2 size={15} /></button>
</div>
)}
</div>
<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
{(sec.questions || []).length === 0 ? (
<div className={styles.itemCard__sub}>Brak pytań w tej sekcji.</div>
) : (
sec.questions.map((q) => (
<div key={q.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "10px 12px", borderRadius: 8, background: "var(--bg-subtle)", flexWrap: "wrap" }}>
<div style={{ minWidth: 0 }}>
<div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
<strong style={{ fontSize: 13.5 }}>{q.orderIndex}. {q.label}</strong>
<span className={styles.tag}>{q.key}</span>
<span className={styles.tag}>{q.type}</span>
{q.isRequired && <span className={`${styles.badge} ${styles["badge--warning"]}`}>Wymagane</span>}
{!q.isActive && <span className={`${styles.badge} ${styles["badge--danger"]}`}>Wyłączone</span>}
</div>
{Array.isArray(q.options) && q.options.length > 0 && (
<div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>Opcje: {q.options.map((o) => o.label).join(", ")}</div>
)}
</div>
{canManage && (
<div style={{ display: "flex", gap: 6 }}>
<button type="button" className={`${styles.btn} ${styles["btn--secondary"]}`} style={{ padding: "4px 10px", fontSize: 12 }} onClick={() => handleToggleQuestionRequired(q)}>{q.isRequired ? "Opcjonalne" : "Wymagane"}</button>
<button type="button" className={styles.iconBtn} onClick={() => handleToggleQuestionActive(q)}><Power size={14} /></button>
<button type="button" className={`${styles.iconBtn} ${styles["iconBtn--danger"]}`} onClick={() => handleDeleteQuestion(q)}><Trash2 size={14} /></button>
</div>
)}
</div>
))
)}
</div>
</div>
))}
</div>
)}

{showSectionModal && (
<div className={styles.modalBackdrop} onClick={() => setShowSectionModal(false)}>
<form className={styles.modalCard} onSubmit={handleCreateSection} onClick={(e) => e.stopPropagation()}>
<div className={styles.modalCard__header}><h3 className={styles.modalCard__title}>Nowa sekcja onboardingu</h3><button type="button" className={styles.iconBtn} onClick={() => setShowSectionModal(false)}><X size={16} /></button></div>
<div className={styles.modalCard__body}>
<div className={styles.field}><label>Klucz techniczny *</label><input className={styles.input} required value={sectionForm.key} onChange={(e) => setSectionForm({ ...sectionForm, key: e.target.value })} /></div>
<div className={styles.field}><label>Tytuł sekcji *</label><input className={styles.input} required value={sectionForm.title} onChange={(e) => setSectionForm({ ...sectionForm, title: e.target.value })} /></div>
<div className={styles.field}><label>Opis</label><textarea className={styles.textarea} rows={2} value={sectionForm.description} onChange={(e) => setSectionForm({ ...sectionForm, description: e.target.value })} /></div>
<div className={styles.field}><label>Kolejność</label><input className={styles.input} type="number" value={sectionForm.orderIndex} onChange={(e) => setSectionForm({ ...sectionForm, orderIndex: parseInt(e.target.value, 10) || 0 })} /></div>
<label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}><input type="checkbox" checked={sectionForm.isActive} onChange={(e) => setSectionForm({ ...sectionForm, isActive: e.target.checked })} />Sekcja aktywna</label>
</div>
<div className={styles.modalCard__footer}><button type="button" className={`${styles.btn} ${styles["btn--secondary"]}`} onClick={() => setShowSectionModal(false)}>Anuluj</button><button type="submit" className={`${styles.btn} ${styles["btn--primary"]}`}><Save size={15} />Zapisz sekcję</button></div>
</form>
</div>
)}

{showQuestionModal && (
<div className={styles.modalBackdrop} onClick={() => setShowQuestionModal(false)}>
<form className={styles.modalCard} onSubmit={handleCreateQuestion} onClick={(e) => e.stopPropagation()}>
<div className={styles.modalCard__header}><h3 className={styles.modalCard__title}>Nowe pytanie onboardingu</h3><button type="button" className={styles.iconBtn} onClick={() => setShowQuestionModal(false)}><X size={16} /></button></div>
<div className={styles.modalCard__body}>
<div className={styles.field}><label>Sekcja *</label><select className={styles.select} value={questionForm.sectionId} onChange={(e) => setQuestionForm({ ...questionForm, sectionId: Number(e.target.value) })}>{sections.map((s) => <option key={s.id} value={s.id}>{s.title} ({s.key})</option>)}</select></div>
<div className={styles.field}><label>Klucz pytania *</label><input className={styles.input} required value={questionForm.key} onChange={(e) => setQuestionForm({ ...questionForm, key: e.target.value })} /></div>
<div className={styles.field}><label>Treść pytania *</label><input className={styles.input} required value={questionForm.label} onChange={(e) => setQuestionForm({ ...questionForm, label: e.target.value })} /></div>
<div className={styles.field}><label>Typ pola</label><select className={styles.select} value={questionForm.type} onChange={(e) => setQuestionForm({ ...questionForm, type: e.target.value as OnboardingQuestionType })}>{QUESTION_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select></div>
{(questionForm.type === "SELECT" || questionForm.type === "MULTISELECT") && (
<div className={styles.field}><label>Opcje</label><textarea className={styles.textarea} rows={3} value={questionForm.optionsText} onChange={(e) => setQuestionForm({ ...questionForm, optionsText: e.target.value })} /></div>
)}
<div className={styles.field}><label>Placeholder</label><input className={styles.input} value={questionForm.placeholder} onChange={(e) => setQuestionForm({ ...questionForm, placeholder: e.target.value })} /></div>
<div className={styles.field}><label>Tekst pomocniczy</label><input className={styles.input} value={questionForm.helpText} onChange={(e) => setQuestionForm({ ...questionForm, helpText: e.target.value })} /></div>
<div className={styles.field}><label>Kolejność</label><input className={styles.input} type="number" value={questionForm.orderIndex} onChange={(e) => setQuestionForm({ ...questionForm, orderIndex: parseInt(e.target.value, 10) || 0 })} /></div>
<label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}><input type="checkbox" checked={questionForm.isRequired} onChange={(e) => setQuestionForm({ ...questionForm, isRequired: e.target.checked })} />Pole wymagane</label>
</div>
<div className={styles.modalCard__footer}><button type="button" className={`${styles.btn} ${styles["btn--secondary"]}`} onClick={() => setShowQuestionModal(false)}>Anuluj</button><button type="submit" className={`${styles.btn} ${styles["btn--primary"]}`}><Save size={15} />Zapisz pytanie</button></div>
</form>
</div>
)}
</>
);
}
