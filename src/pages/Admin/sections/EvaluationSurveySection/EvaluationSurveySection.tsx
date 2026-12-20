import React, { useState, useEffect, useCallback } from "react";
import toast from "react-hot-toast";
import { Plus, Edit, Trash2, RefreshCw, X, Save, Power, ArrowUp, ArrowDown } from "lucide-react";
import { logger } from "@/utils/logger";
import styles from "../../Admin.module.css";
import { SectionLoader } from "../../components/SectionLoader";
import {
EVALUATION_QUESTION_TYPES,
parseEvaluationOptions,
type AdminSectionProps,
type EvaluationQuestionAdmin,
type EvaluationQuestionOptions,
type EvaluationQuestionType,
type EvaluationSurveyAdmin,
} from "../../types/admin.types";

const EVALUATION_TYPE_LABELS: Record<EvaluationQuestionType, string> = {
TEXT: "Krótki tekst",
TEXTAREA: "Dłuższa wypowiedź",
SINGLE_CHOICE: "Wybór jednej opcji",
MULTIPLE_CHOICE: "Wybór wielu opcji",
NUMBER: "Liczba",
BOOLEAN: "Tak / Nie",
DATE: "Data",
SCALE: "Ocena na skali",
};

export function EvaluationSurveySection({ isOpen, onLoaded, canManage = false }: AdminSectionProps) {
const [surveys, setSurveys] = useState<EvaluationSurveyAdmin[]>([]);
const [selectedSurveyId, setSelectedSurveyId] = useState<number | null>(null);
const [loading, setLoading] = useState(false);
const [hasFetched, setHasFetched] = useState(false);
const [savingMeta, setSavingMeta] = useState(false);

const [surveyModalOpen, setSurveyModalOpen] = useState(false);
const [surveyForm, setSurveyForm] = useState({
title: "",
description: "",
is_active: true,
allow_skip: true,
max_skips: "",
skip_snooze_mins: 20,
starts_at: "",
ends_at: "",
});

const [questionModalOpen, setQuestionModalOpen] = useState(false);
const [editingQuestion, setEditingQuestion] = useState<EvaluationQuestionAdmin | null>(null);
const [savingQuestion, setSavingQuestion] = useState(false);
const [questionForm, setQuestionForm] = useState({
prompt: "",
help_text: "",
type: "TEXT" as EvaluationQuestionType,
is_required: true,
is_active: true,
sort_order: 1,
placeholder: "",
choicesText: "",
min: "1",
max: "5",
step: "1",
minLabel: "",
maxLabel: "",
});

const fetchSurveys = useCallback(async () => {
try {
setLoading(true);
const token = localStorage.getItem("accessToken");
const res = await fetch("/api/onboarding/admin/surveys", {
headers: { Authorization: `Bearer ${token}` },
});
if (!res.ok) throw new Error("Błąd pobierania ankiet ewaluacyjnych");
const data = await res.json();
const list: EvaluationSurveyAdmin[] = Array.isArray(data?.surveys)
? data.surveys
: Array.isArray(data)
? data
: data?.survey
? [data.survey]
: [];

const normalized = list.map((s) => ({
...s,
questions: [...(s.questions || [])].sort((a, b) => a.sort_order - b.sort_order),
}));

setSurveys(normalized);
setSelectedSurveyId((prev) => {
if (prev && normalized.some((s) => s.id === prev)) return prev;
const activeSurvey = normalized.find((s) => s.is_active);
return activeSurvey?.id ?? normalized[0]?.id ?? null;
});
setHasFetched(true);
onLoaded();
} catch (e: any) {
logger.error(e);
toast.error(e?.message || "Nie udało się pobrać ankiet ewaluacyjnych");
} finally {
setLoading(false);
}
}, [onLoaded]);

useEffect(() => {
if (isOpen && !hasFetched && !loading) {
fetchSurveys();
}
}, [isOpen, hasFetched, loading, fetchSurveys]);

const activeSurvey = surveys.find((s) => s.id === selectedSurveyId) ?? surveys[0] ?? null;

const openSurveySettingsModal = (s: EvaluationSurveyAdmin) => {
setSurveyForm({
title: s.title,
description: s.description || "",
is_active: s.is_active,
allow_skip: s.allow_skip,
max_skips: s.max_skips === null ? "" : String(s.max_skips),
skip_snooze_mins: s.skip_snooze_mins || 20,
starts_at: s.starts_at ? new Date(s.starts_at).toISOString().slice(0, 16) : "",
ends_at: s.ends_at ? new Date(s.ends_at).toISOString().slice(0, 16) : "",
});
setSurveyModalOpen(true);
};

const handleSaveSurveySettings = async (e: React.FormEvent) => {
e.preventDefault();
if (!activeSurvey) return;
try {
setSavingMeta(true);
const token = localStorage.getItem("accessToken");
const res = await fetch(`/api/onboarding/admin/surveys/${activeSurvey.id}`, {
method: "PATCH",
headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
body: JSON.stringify({
title: surveyForm.title.trim(),
description: surveyForm.description.trim() || null,
is_active: surveyForm.is_active,
allow_skip: surveyForm.allow_skip,
max_skips:
surveyForm.max_skips.trim() === ""
? null
: Math.max(0, Number(surveyForm.max_skips) || 0),
skip_snooze_mins: Math.max(1, Number(surveyForm.skip_snooze_mins) || 20),
starts_at: surveyForm.starts_at
? new Date(surveyForm.starts_at).toISOString()
: activeSurvey.starts_at,
ends_at: surveyForm.ends_at
? new Date(surveyForm.ends_at).toISOString()
: activeSurvey.ends_at,
}),
});
if (!res.ok) {
const err = await res.json().catch(() => ({}));
throw new Error(err.error || "Błąd zapisu ankiety");
}
toast.success("Zapisano ustawienia ankiety");
setSurveyModalOpen(false);
await fetchSurveys();
} catch (e: any) {
toast.error(e?.message || "Nie udało się zapisać ankiety");
} finally {
setSavingMeta(false);
}
};

const handleToggleSurveyActive = async (s: EvaluationSurveyAdmin) => {
try {
const token = localStorage.getItem("accessToken");
const res = await fetch(`/api/onboarding/admin/surveys/${s.id}`, {
method: "PATCH",
headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
body: JSON.stringify({ is_active: !s.is_active }),
});
if (!res.ok) throw new Error("Błąd zmiany statusu ankiety");
toast.success(!s.is_active ? "Ankieta włączona" : "Ankieta wyłączona");
await fetchSurveys();
} catch {
toast.error("Nie udało się zmienić statusu ankiety");
}
};

const openCreateQuestionModal = () => {
if (!activeSurvey) return;
const nextOrder =
(activeSurvey.questions || []).reduce((max, q) => Math.max(max, q.sort_order), 0) + 1;
setEditingQuestion(null);
setQuestionForm({
prompt: "",
help_text: "",
type: "TEXT",
is_required: true,
is_active: true,
sort_order: nextOrder,
placeholder: "",
choicesText: "",
min: "1",
max: "5",
step: "1",
minLabel: "",
maxLabel: "",
});
setQuestionModalOpen(true);
};

const openEditQuestionModal = (q: EvaluationQuestionAdmin) => {
const opts = parseEvaluationOptions(q.options);
setEditingQuestion(q);
setQuestionForm({
prompt: q.prompt,
help_text: q.help_text || "",
type: q.type,
is_required: q.is_required,
is_active: q.is_active,
sort_order: q.sort_order,
placeholder: opts.placeholder || "",
choicesText: Array.isArray(opts.choices) ? opts.choices.join("\n") : "",
min: opts.min !== undefined ? String(opts.min) : "1",
max: opts.max !== undefined ? String(opts.max) : "5",
step: opts.step !== undefined ? String(opts.step) : "1",
minLabel: opts.minLabel || "",
maxLabel: opts.maxLabel || "",
});
setQuestionModalOpen(true);
};

const buildQuestionOptionsPayload = (): EvaluationQuestionOptions => {
const payload: EvaluationQuestionOptions = {};
if (questionForm.placeholder.trim()) payload.placeholder = questionForm.placeholder.trim();
if (questionForm.type === "SINGLE_CHOICE" || questionForm.type === "MULTIPLE_CHOICE") {
payload.choices = questionForm.choicesText
.split(/\r?\n|,/)
.map((s) => s.trim())
.filter(Boolean);
}
if (questionForm.type === "SCALE" || questionForm.type === "NUMBER") {
if (questionForm.min.trim() !== "") payload.min = Number(questionForm.min);
if (questionForm.max.trim() !== "") payload.max = Number(questionForm.max);
if (questionForm.step.trim() !== "") payload.step = Number(questionForm.step);
if (questionForm.minLabel.trim()) payload.minLabel = questionForm.minLabel.trim();
if (questionForm.maxLabel.trim()) payload.maxLabel = questionForm.maxLabel.trim();
}
return payload;
};

const handleSaveQuestion = async (e: React.FormEvent) => {
e.preventDefault();
if (!activeSurvey) return;
if (!questionForm.prompt.trim()) return toast.error("Podaj treść pytania");

const optionsPayload = buildQuestionOptionsPayload();
if (
(questionForm.type === "SINGLE_CHOICE" || questionForm.type === "MULTIPLE_CHOICE") &&
(!optionsPayload.choices || optionsPayload.choices.length < 2)
) {
return toast.error("Podaj co najmniej 2 opcje wyboru");
}

try {
setSavingQuestion(true);
const token = localStorage.getItem("accessToken");
const url = editingQuestion
? `/api/onboarding/admin/surveys/questions/${editingQuestion.id}`
: `/api/onboarding/admin/surveys/${activeSurvey.id}/questions`;
const method = editingQuestion ? "PATCH" : "POST";

const res = await fetch(url, {
method,
headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
body: JSON.stringify({
prompt: questionForm.prompt.trim(),
help_text: questionForm.help_text.trim() || null,
type: questionForm.type,
is_required: questionForm.is_required,
is_active: questionForm.is_active,
sort_order: Number(questionForm.sort_order) || 0,
options: optionsPayload,
}),
});
if (!res.ok) {
const err = await res.json().catch(() => ({}));
throw new Error(err.error || "Błąd zapisu pytania");
}
toast.success(editingQuestion ? "Pytanie zaktualizowane" : "Pytanie dodane");
setQuestionModalOpen(false);
await fetchSurveys();
} catch (e: any) {
toast.error(e?.message || "Nie udało się zapisać pytania");
} finally {
setSavingQuestion(false);
}
};

const handleToggleQuestionActive = async (q: EvaluationQuestionAdmin) => {
try {
const token = localStorage.getItem("accessToken");
const res = await fetch(`/api/onboarding/admin/surveys/questions/${q.id}`, {
method: "PATCH",
headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
body: JSON.stringify({ is_active: !q.is_active }),
});
if (!res.ok) throw new Error("Błąd zmiany statusu pytania");
toast.success(!q.is_active ? "Pytanie włączone" : "Pytanie wyłączone");
await fetchSurveys();
} catch {
toast.error("Nie udało się zmienić statusu pytania");
}
};

const handleToggleQuestionRequired = async (q: EvaluationQuestionAdmin) => {
try {
const token = localStorage.getItem("accessToken");
const res = await fetch(`/api/onboarding/admin/surveys/questions/${q.id}`, {
method: "PATCH",
headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
body: JSON.stringify({ is_required: !q.is_required }),
});
if (!res.ok) throw new Error("Błąd zmiany wymagalności");
toast.success(!q.is_required ? "Pytanie wymagane" : "Pytanie opcjonalne");
await fetchSurveys();
} catch {
toast.error("Nie udało się zmienić wymagalności pytania");
}
};

const handleMoveQuestion = async (index: number, direction: "up" | "down") => {
if (!activeSurvey) return;
const list = [...activeSurvey.questions];
const targetIndex = direction === "up" ? index - 1 : index + 1;
if (targetIndex < 0 || targetIndex >= list.length) return;

const current = list[index];
const swapWith = list[targetIndex];
const currentOrder = current.sort_order;
const swapOrder = swapWith.sort_order;

try {
const token = localStorage.getItem("accessToken");
const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
const [r1, r2] = await Promise.all([
fetch(`/api/onboarding/admin/surveys/questions/${current.id}`, {
method: "PATCH",
headers,
body: JSON.stringify({ sort_order: swapOrder }),
}),
fetch(`/api/onboarding/admin/surveys/questions/${swapWith.id}`, {
method: "PATCH",
headers,
body: JSON.stringify({ sort_order: currentOrder }),
}),
]);
if (!r1.ok || !r2.ok) throw new Error("Błąd zmiany kolejności");
toast.success("Kolejność pytań zaktualizowana");
await fetchSurveys();
} catch {
toast.error("Nie udało się zmienić kolejności pytań");
}
};

const handleDeleteQuestion = async (q: EvaluationQuestionAdmin) => {
if (!confirm(`Usunąć pytanie "${q.prompt}"?`)) return;
try {
const token = localStorage.getItem("accessToken");
const res = await fetch(`/api/onboarding/admin/surveys/questions/${q.id}`, {
method: "DELETE",
headers: { Authorization: `Bearer ${token}` },
});
if (!res.ok) throw new Error("Błąd usuwania pytania");
toast.success("Pytanie usunięte");
await fetchSurveys();
} catch {
toast.error("Nie udało się usunąć pytania");
}
};

if (loading && !hasFetched) return <SectionLoader text="Ładowanie ankiety ewaluacyjnej..." />;

const questions = activeSurvey?.questions ?? [];
const enabledQuestionsCount = questions.filter((q) => q.is_active).length;

return (
<>
<div className={styles.accordion__toolbar}>
<div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
{surveys.length > 1 && activeSurvey && (
<select
className={styles.select}
style={{ width: "auto" }}
value={activeSurvey.id}
onChange={(e) => setSelectedSurveyId(Number(e.target.value))}
>
{surveys.map((s) => (
<option key={s.id} value={s.id}>
{s.title} ({s.is_active ? "aktywna" : "wyłączona"})
</option>
))}
</select>
)}
<span className={styles.accordion__desc}>
Pytań: <strong>{questions.length}</strong> • Włączonych:{" "}
<strong>{enabledQuestionsCount}</strong> • Wyłączonych:{" "}
<strong>{questions.length - enabledQuestionsCount}</strong>
</span>
</div>

<div className={styles.accordion__toolbarRight}>
<button type="button" className={styles.iconBtn} onClick={fetchSurveys} disabled={loading}>
<RefreshCw size={15} className={loading ? styles.spinning : ""} />
</button>
{canManage && activeSurvey && (
<>
<button
type="button"
className={`${styles.btn} ${styles["btn--secondary"]}`}
onClick={() => handleToggleSurveyActive(activeSurvey)}
>
<Power size={15} />
{activeSurvey.is_active ? "Wyłącz ankietę" : "Włącz ankietę"}
</button>
<button
type="button"
className={`${styles.btn} ${styles["btn--secondary"]}`}
onClick={() => openSurveySettingsModal(activeSurvey)}
>
<Edit size={15} />
Ustawienia
</button>
<button
type="button"
className={`${styles.btn} ${styles["btn--primary"]}`}
onClick={openCreateQuestionModal}
>
<Plus size={16} />
Dodaj pytanie
</button>
</>
)}
</div>
</div>

{!activeSurvey ? (
<div className={styles.stateBox}>Brak ankiet ewaluacyjnych w bazie.</div>
) : (
<div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
<div className={styles.itemCard}>
<div className={styles.itemCard__top}>
<div>
<div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
<h3 className={styles.itemCard__title}>{activeSurvey.title}</h3>
<span
className={`${styles.badge} ${
activeSurvey.is_active ? styles["badge--success"] : styles["badge--danger"]
}`}
>
{activeSurvey.is_active ? "Aktywna" : "Wyłączona"}
</span>
<span className={styles.tag}>
{activeSurvey.allow_skip
? `Pomijanie: ${activeSurvey.skip_snooze_mins} min${
activeSurvey.max_skips !== null ? ` (max ${activeSurvey.max_skips})` : ""
}`
: "Bez pomijania"}
</span>
</div>
{activeSurvey.description && (
<p className={styles.itemCard__sub}>{activeSurvey.description}</p>
)}
</div>
</div>
</div>

{questions.length === 0 ? (
<div className={styles.stateBox}>Brak pytań w tej ankiecie. Kliknij „Dodaj pytanie”.</div>
) : (
<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
{questions.map((q, idx) => {
const opts = parseEvaluationOptions(q.options);
return (
<div key={q.id} className={styles.itemCard} style={{ opacity: q.is_active ? 1 : 0.65 }}>
<div className={styles.itemCard__top}>
<div style={{ minWidth: 0 }}>
<div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
<strong>#{q.sort_order} {q.prompt}</strong>
<span className={styles.tag}>{EVALUATION_TYPE_LABELS[q.type] ?? q.type}</span>
<span
className={`${styles.badge} ${
q.is_active ? styles["badge--success"] : styles["badge--danger"]
}`}
>
{q.is_active ? "Włączone" : "Wyłączone"}
</span>
{q.is_required && (
<span className={`${styles.badge} ${styles["badge--warning"]}`}>Wymagane</span>
)}
</div>
{q.help_text && <div className={styles.itemCard__sub}>{q.help_text}</div>}
{Array.isArray(opts.choices) && opts.choices.length > 0 && (
<div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
Opcje: {opts.choices.join(", ")}
</div>
)}
</div>
{canManage && (
<div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
<button
type="button"
className={styles.iconBtn}
disabled={idx === 0}
onClick={() => handleMoveQuestion(idx, "up")}
>
<ArrowUp size={14} />
</button>
<button
type="button"
className={styles.iconBtn}
disabled={idx === questions.length - 1}
onClick={() => handleMoveQuestion(idx, "down")}
>
<ArrowDown size={14} />
</button>
<button
type="button"
className={`${styles.btn} ${styles["btn--secondary"]}`}
style={{ padding: "4px 10px", fontSize: 12 }}
onClick={() => handleToggleQuestionRequired(q)}
>
{q.is_required ? "Opcjonalne" : "Wymagane"}
</button>
<button type="button" className={styles.iconBtn} onClick={() => handleToggleQuestionActive(q)}>
<Power size={14} />
</button>
<button type="button" className={styles.iconBtn} onClick={() => openEditQuestionModal(q)}>
<Edit size={14} />
</button>
<button
type="button"
className={`${styles.iconBtn} ${styles["iconBtn--danger"]}`}
onClick={() => handleDeleteQuestion(q)}
>
<Trash2 size={14} />
</button>
</div>
)}
</div>
</div>
);
})}
</div>
)}
</div>
)}

{surveyModalOpen && activeSurvey && (
<div className={styles.modalBackdrop} onClick={() => setSurveyModalOpen(false)}>
<form className={styles.modalCard} onSubmit={handleSaveSurveySettings} onClick={(e) => e.stopPropagation()}>
<div className={styles.modalCard__header}>
<h3 className={styles.modalCard__title}>Ustawienia ankiety ewaluacyjnej</h3>
<button type="button" className={styles.iconBtn} onClick={() => setSurveyModalOpen(false)}>
<X size={16} />
</button>
</div>
<div className={styles.modalCard__body}>
<div className={styles.field}>
<label>Tytuł *</label>
<input className={styles.input} required value={surveyForm.title} onChange={(e) => setSurveyForm({ ...surveyForm, title: e.target.value })} />
</div>
<div className={styles.field}>
<label>Opis</label>
<textarea className={styles.textarea} rows={3} value={surveyForm.description} onChange={(e) => setSurveyForm({ ...surveyForm, description: e.target.value })} />
</div>
<div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
<div className={styles.field}>
<label>Początek</label>
<input type="datetime-local" className={styles.input} value={surveyForm.starts_at} onChange={(e) => setSurveyForm({ ...surveyForm, starts_at: e.target.value })} />
</div>
<div className={styles.field}>
<label>Koniec</label>
<input type="datetime-local" className={styles.input} value={surveyForm.ends_at} onChange={(e) => setSurveyForm({ ...surveyForm, ends_at: e.target.value })} />
</div>
</div>
<div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
<div className={styles.field}>
<label>Odłożenie (min)</label>
<input type="number" min={1} className={styles.input} value={surveyForm.skip_snooze_mins} onChange={(e) => setSurveyForm({ ...surveyForm, skip_snooze_mins: Number(e.target.value) || 20 })} />
</div>
<div className={styles.field}>
<label>Limit pominięć (puste = brak)</label>
<input type="number" min={0} className={styles.input} value={surveyForm.max_skips} onChange={(e) => setSurveyForm({ ...surveyForm, max_skips: e.target.value })} />
</div>
</div>
<div style={{ display: "flex", gap: 18, flexWrap: "wrap" }}>
<label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}>
<input type="checkbox" checked={surveyForm.is_active} onChange={(e) => setSurveyForm({ ...surveyForm, is_active: e.target.checked })} />
Ankieta aktywna
</label>
<label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}>
<input type="checkbox" checked={surveyForm.allow_skip} onChange={(e) => setSurveyForm({ ...surveyForm, allow_skip: e.target.checked })} />
Pozwalaj na pominięcie
</label>
</div>
</div>
<div className={styles.modalCard__footer}>
<button type="button" className={`${styles.btn} ${styles["btn--secondary"]}`} onClick={() => setSurveyModalOpen(false)}>Anuluj</button>
<button type="submit" className={`${styles.btn} ${styles["btn--primary"]}`} disabled={savingMeta}>
<Save size={15} />
{savingMeta ? "Zapisywanie..." : "Zapisz"}
</button>
</div>
</form>
</div>
)}

{questionModalOpen && (
<div className={styles.modalBackdrop} onClick={() => setQuestionModalOpen(false)}>
<form className={styles.modalCard} onSubmit={handleSaveQuestion} onClick={(e) => e.stopPropagation()}>
<div className={styles.modalCard__header}>
<h3 className={styles.modalCard__title}>
{editingQuestion ? "Edytuj pytanie ewaluacyjne" : "Nowe pytanie ewaluacyjne"}
</h3>
<button type="button" className={styles.iconBtn} onClick={() => setQuestionModalOpen(false)}>
<X size={16} />
</button>
</div>
<div className={styles.modalCard__body}>
<div className={styles.field}>
<label>Treść pytania *</label>
<textarea className={styles.textarea} required rows={2} value={questionForm.prompt} onChange={(e) => setQuestionForm({ ...questionForm, prompt: e.target.value })} />
</div>
<div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 10 }}>
<div className={styles.field}>
<label>Typ odpowiedzi</label>
<select className={styles.select} value={questionForm.type} onChange={(e) => setQuestionForm({ ...questionForm, type: e.target.value as EvaluationQuestionType })}>
{EVALUATION_QUESTION_TYPES.map((t) => (
<option key={t} value={t}>{EVALUATION_TYPE_LABELS[t]}</option>
))}
</select>
</div>
<div className={styles.field}>
<label>Kolejność</label>
<input type="number" className={styles.input} value={questionForm.sort_order} onChange={(e) => setQuestionForm({ ...questionForm, sort_order: Number(e.target.value) || 0 })} />
</div>
</div>
{(questionForm.type === "SINGLE_CHOICE" || questionForm.type === "MULTIPLE_CHOICE") && (
<div className={styles.field}>
<label>Opcje (każda w nowej linii lub po przecinku)</label>
<textarea className={styles.textarea} rows={3} value={questionForm.choicesText} onChange={(e) => setQuestionForm({ ...questionForm, choicesText: e.target.value })} />
</div>
)}
{(questionForm.type === "SCALE" || questionForm.type === "NUMBER") && (
<>
<div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
<div className={styles.field}><label>Min</label><input type="number" className={styles.input} value={questionForm.min} onChange={(e) => setQuestionForm({ ...questionForm, min: e.target.value })} /></div>
<div className={styles.field}><label>Max</label><input type="number" className={styles.input} value={questionForm.max} onChange={(e) => setQuestionForm({ ...questionForm, max: e.target.value })} /></div>
<div className={styles.field}><label>Skok</label><input type="number" className={styles.input} value={questionForm.step} onChange={(e) => setQuestionForm({ ...questionForm, step: e.target.value })} /></div>
</div>
<div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
<div className={styles.field}><label>Podpis min</label><input className={styles.input} value={questionForm.minLabel} onChange={(e) => setQuestionForm({ ...questionForm, minLabel: e.target.value })} /></div>
<div className={styles.field}><label>Podpis max</label><input className={styles.input} value={questionForm.maxLabel} onChange={(e) => setQuestionForm({ ...questionForm, maxLabel: e.target.value })} /></div>
</div>
</>
)}
<div className={styles.field}>
<label>Placeholder</label>
<input className={styles.input} value={questionForm.placeholder} onChange={(e) => setQuestionForm({ ...questionForm, placeholder: e.target.value })} />
</div>
<div className={styles.field}>
<label>Dodatkowe wyjaśnienie</label>
<input className={styles.input} value={questionForm.help_text} onChange={(e) => setQuestionForm({ ...questionForm, help_text: e.target.value })} />
</div>
<div style={{ display: "flex", gap: 18, flexWrap: "wrap" }}>
<label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}>
<input type="checkbox" checked={questionForm.is_active} onChange={(e) => setQuestionForm({ ...questionForm, is_active: e.target.checked })} />
Pytanie włączone
</label>
<label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}>
<input type="checkbox" checked={questionForm.is_required} onChange={(e) => setQuestionForm({ ...questionForm, is_required: e.target.checked })} />
Pytanie wymagane
</label>
</div>
</div>
<div className={styles.modalCard__footer}>
<button type="button" className={`${styles.btn} ${styles["btn--secondary"]}`} onClick={() => setQuestionModalOpen(false)}>Anuluj</button>
<button type="submit" className={`${styles.btn} ${styles["btn--primary"]}`} disabled={savingQuestion}>
<Save size={15} />
{savingQuestion ? "Zapisywanie..." : "Zapisz"}
</button>
</div>
</form>
</div>
)}
</>
);
}
