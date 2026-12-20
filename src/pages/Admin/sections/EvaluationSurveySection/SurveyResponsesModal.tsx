import React, { useState, useEffect } from "react";
import { X } from "lucide-react";
import toast from "react-hot-toast";
import styles from "../../Admin.module.css";
import { formatEvaluationAnswerValue } from "../../constants/admin.constants";
import type {
EvaluationResponsesPayload,
EvaluationSurveyAdmin,
} from "../../types/admin.types";

export function SurveyResponsesModal({
survey,
onClose,
fetchResponses,
}: {
survey: EvaluationSurveyAdmin;
onClose: () => void;
fetchResponses: (
surveyId: number,
params: {
status: "ALL" | "COMPLETED" | "SNOOZED" | "PENDING";
search: string;
page: number;
},
) => Promise<EvaluationResponsesPayload>;
}) {
const [status, setStatus] = useState<"ALL" | "COMPLETED" | "SNOOZED" | "PENDING">("ALL");
const [search, setSearch] = useState("");
const [page, setPage] = useState(1);
const [loading, setLoading] = useState(false);
const [data, setData] = useState<EvaluationResponsesPayload | null>(null);
const [expanded, setExpanded] = useState<Record<string, boolean>>({});

useEffect(() => {
let cancelled = false;
const t = setTimeout(async () => {
try {
setLoading(true);
const res = await fetchResponses(survey.id, { status, search, page });
if (!cancelled) setData(res);
} catch (e: any) {
if (!cancelled) {
setData(null);
toast.error(e?.message || "Nie udało się pobrać odpowiedzi");
}
} finally {
if (!cancelled) setLoading(false);
}
}, 200);
return () => {
cancelled = true;
clearTimeout(t);
};
}, [survey.id, status, search, page, fetchResponses]);

return (
<div className={styles.modalBackdrop} onClick={onClose}>
<div
className={styles.modalCard}
style={{ maxWidth: 820 }}
onClick={(e) => e.stopPropagation()}
>
<div className={styles.modalCard__header}>
<div>
<h3 className={styles.modalCard__title}>Odpowiedzi: {survey.title}</h3>
<p className={styles.itemCard__sub} style={{ margin: 0 }}>
Podgląd wypełnionych arkuszy i statusów użytkowników
</p>
</div>
<button type="button" className={styles.iconBtn} onClick={onClose}>
<X size={16} />
</button>
</div>
<div className={styles.modalCard__body}>
{data?.summary && (
<div className={styles.kpiGrid}>
<div className={styles.kpiCard}>
<div className={styles.kpiCard__label}>Grupa</div>
<div className={styles.kpiCard__value}>{data.summary.audienceTotal}</div>
</div>
<div className={styles.kpiCard}>
<div className={styles.kpiCard__label}>Wypełnione</div>
<div className={styles.kpiCard__value} style={{ color: "var(--success)" }}>
{data.summary.completedCount}
</div>
</div>
<div className={styles.kpiCard}>
<div className={styles.kpiCard__label}>Odłożone</div>
<div className={styles.kpiCard__value} style={{ color: "var(--warning)" }}>
{data.summary.snoozedCount}
</div>
</div>
<div className={styles.kpiCard}>
<div className={styles.kpiCard__label}>Oczekujące</div>
<div className={styles.kpiCard__value}>{data.summary.pendingCount}</div>
</div>
</div>
)}

<div className={styles.filtersRow}>
<div className={styles.filtersRow__search}>
<input
className={styles.input}
placeholder="Szukaj po imieniu, nazwisku lub e-mailu..."
value={search}
onChange={(e) => {
setSearch(e.target.value);
setPage(1);
}}
/>
</div>
<select
className={styles.select}
style={{ width: "auto" }}
value={status}
onChange={(e) => {
setStatus(e.target.value as any);
setPage(1);
}}
>
<option value="ALL">Wszystkie statusy</option>
<option value="COMPLETED">Wypełnione</option>
<option value="SNOOZED">Odłożone</option>
<option value="PENDING">Oczekujące</option>
</select>
</div>

{loading ? (
<div className={styles.stateBox}>Ładowanie odpowiedzi...</div>
) : !data || data.items.length === 0 ? (
<div className={styles.stateBox}>Brak odpowiedzi dla wybranego filtra.</div>
) : (
<>
<div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
{data.items.map((entry) => {
const key = String(entry.id ?? entry.userId);
const isOpen = !!expanded[key];
return (
<div key={key} className={styles.itemCard}>
<div className={styles.itemCard__top}>
<div>
<div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
<strong>{entry.fullName}</strong>
<span
className={`${styles.badge} ${
entry.status === "COMPLETED"
? styles["badge--success"]
: entry.status === "SNOOZED"
? styles["badge--warning"]
: styles["badge--danger"]
}`}
>
{entry.status === "COMPLETED"
? "Wypełniono"
: entry.status === "SNOOZED"
? `Odłożono (${entry.skipCount}x)`
: "Oczekuje"}
</span>
</div>
<div className={styles.itemCard__sub}>{entry.email}</div>
</div>
{entry.answers?.length > 0 && (
<button
type="button"
className={`${styles.btn} ${styles["btn--secondary"]}`}
onClick={() =>
setExpanded((p) => ({ ...p, [key]: !p[key] }))
}
>
{isOpen
? "Zwiń odpowiedzi"
: `Pokaż odpowiedzi (${entry.answers.length})`}
</button>
)}
</div>
{isOpen && (
<div
style={{
display: "grid",
gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))",
gap: 8,
marginTop: 8,
}}
>
{entry.answers.map((ans) => (
<div
key={ans.question_id}
style={{
padding: "10px 12px",
borderRadius: 8,
background: "var(--bg-subtle)",
}}
>
<div style={{ fontSize: 12, color: "var(--text-muted)" }}>
{ans.prompt}
</div>
<div style={{ fontSize: 13.5, fontWeight: 600 }}>
{formatEvaluationAnswerValue(
ans.type,
ans.value_text,
ans.options,
)}
</div>
</div>
))}
</div>
)}
</div>
);
})}
</div>

<div className={styles.pagination}>
<span>
Strona {data.page} z {data.totalPages} ({data.total} wyników)
</span>
<div className={styles.pagination__actions}>
<button
type="button"
className={`${styles.btn} ${styles["btn--secondary"]}`}
disabled={page <= 1}
onClick={() => setPage((p) => p - 1)}
>
Poprzednia
</button>
<button
type="button"
className={`${styles.btn} ${styles["btn--secondary"]}`}
disabled={page >= data.totalPages}
onClick={() => setPage((p) => p + 1)}
>
Następna
</button>
</div>
</div>
</>
)}
</div>
</div>
</div>
);
}
