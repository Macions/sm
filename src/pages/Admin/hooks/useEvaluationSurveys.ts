import { useState, useCallback } from "react";
import toast from "react-hot-toast";
import { logger } from "@/utils/logger";
import { slugifySurveyTitle, parseEvaluationOptions } from "../constants/admin.constants";
import type {
EvaluationQuestionAdmin,
EvaluationQuestionOptions,
EvaluationQuestionType,
EvaluationResponsesPayload,
EvaluationSurveyAdmin,
} from "../types/admin.types";

const getAuthHeaders = () => {
const token = localStorage.getItem("accessToken");
return {
Authorization: `Bearer ${token}`,
"Content-Type": "application/json",
};
};

export function useEvaluationSurveys(onLoaded?: () => void) {
const [surveys, setSurveys] = useState<EvaluationSurveyAdmin[]>([]);
const [selectedSurveyId, setSelectedSurveyId] = useState<number | null>(null);
const [loading, setLoading] = useState(false);
const [hasFetched, setHasFetched] = useState(false);

const fetchSurveys = useCallback(async () => {
try {
setLoading(true);
const res = await fetch("/api/onboarding/admin/surveys", {
headers: { Authorization: `Bearer ${localStorage.getItem("accessToken")}` },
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
questions: [...(s.questions || [])].sort(
(a, b) => a.sort_order - b.sort_order,
),
}));

setSurveys(normalized);
setSelectedSurveyId((prev) => {
if (prev && normalized.some((s) => s.id === prev)) return prev;
return normalized.find((s) => s.is_active)?.id ?? normalized[0]?.id ?? null;
});
setHasFetched(true);
onLoaded?.();
} catch (e: any) {
logger.error(e);
toast.error(e?.message || "Nie udało się pobrać ankiet ewaluacyjnych");
} finally {
setLoading(false);
}
}, [onLoaded]);

const activeSurvey =
surveys.find((s) => s.id === selectedSurveyId) ?? surveys[0] ?? null;

const deactivateOthers = async (keepId: number) => {
const others = surveys.filter((s) => s.id !== keepId && s.is_active);
await Promise.all(
others.map((other) =>
fetch(`/api/onboarding/admin/surveys/${other.id}`, {
method: "PATCH",
headers: getAuthHeaders(),
body: JSON.stringify({ is_active: false }),
}),
),
);
};

const createSurvey = async (payload: {
title: string;
slug?: string;
description?: string | null;
is_active: boolean;
allow_skip: boolean;
max_skips: number | null;
skip_snooze_mins: number;
starts_at: string;
ends_at: string;
copyQuestionsFromSurveyId?: number | null;
}) => {
const headers = getAuthHeaders();
const sourceSurvey = surveys.find(
(s) => s.id === payload.copyQuestionsFromSurveyId,
);

const res = await fetch("/api/onboarding/admin/surveys", {
method: "POST",
headers,
body: JSON.stringify({
title: payload.title.trim(),
slug: payload.slug?.trim() || slugifySurveyTitle(payload.title),
description: payload.description?.trim() || null,
is_active: payload.is_active,
allow_skip: payload.allow_skip,
max_skips: payload.max_skips,
skip_snooze_mins: payload.skip_snooze_mins,
starts_at: payload.starts_at,
ends_at: payload.ends_at,
}),
});
if (!res.ok) {
const err = await res.json().catch(() => ({}));
throw new Error(err.error || "Nie udało się utworzyć ankiety");
}
const createdData = await res.json();
const created: EvaluationSurveyAdmin | undefined =
createdData?.survey ?? createdData;

if (created?.id && sourceSurvey?.questions?.length) {
await Promise.all(
sourceSurvey.questions.map((q) =>
fetch(`/api/onboarding/admin/surveys/${created.id}/questions`, {
method: "POST",
headers,
body: JSON.stringify({
prompt: q.prompt,
help_text: q.help_text ?? null,
type: q.type,
is_required: q.is_required,
is_active: q.is_active,
sort_order: q.sort_order,
options: parseEvaluationOptions(q.options),
}),
}),
),
);
}
if (created?.id && payload.is_active) {
await deactivateOthers(created.id);
}
await fetchSurveys();
if (created?.id) setSelectedSurveyId(created.id);
};

const duplicateSurvey = async (source: EvaluationSurveyAdmin) => {
const copyTitle = `${source.title} (kopia)`;
await createSurvey({
title: copyTitle,
slug: `${slugifySurveyTitle(source.title)}-kopia-${Date.now().toString().slice(-4)}`,
description: source.description ?? null,
is_active: false,
allow_skip: source.allow_skip,
max_skips: source.max_skips,
skip_snooze_mins: source.skip_snooze_mins || 20,
starts_at: source.starts_at,
ends_at: source.ends_at,
copyQuestionsFromSurveyId: source.id,
});
toast.success(`Zduplikowano jako „${copyTitle}”`);
};

const updateSurvey = async (
surveyId: number,
payload: Partial<EvaluationSurveyAdmin>,
exclusiveActive = false,
) => {
const res = await fetch(`/api/onboarding/admin/surveys/${surveyId}`, {
method: "PATCH",
headers: getAuthHeaders(),
body: JSON.stringify(payload),
});
if (!res.ok) {
const err = await res.json().catch(() => ({}));
throw new Error(err.error || "Błąd zapisu ankiety");
}
if (exclusiveActive && payload.is_active) {
await deactivateOthers(surveyId);
}
await fetchSurveys();
};

const saveQuestion = async (
surveyId: number,
editing: EvaluationQuestionAdmin | null,
payload: {
prompt: string;
help_text: string | null;
type: EvaluationQuestionType;
is_required: boolean;
is_active: boolean;
sort_order: number;
options: EvaluationQuestionOptions;
},
) => {
const url = editing
? `/api/onboarding/admin/surveys/questions/${editing.id}`
: `/api/onboarding/admin/surveys/${surveyId}/questions`;
const res = await fetch(url, {
method: editing ? "PATCH" : "POST",
headers: getAuthHeaders(),
body: JSON.stringify(payload),
});
if (!res.ok) {
const err = await res.json().catch(() => ({}));
throw new Error(err.error || "Błąd zapisu pytania");
}
await fetchSurveys();
};

const patchQuestion = async (
questionId: number,
payload: Partial<EvaluationQuestionAdmin>,
) => {
const res = await fetch(`/api/onboarding/admin/surveys/questions/${questionId}`, {
method: "PATCH",
headers: getAuthHeaders(),
body: JSON.stringify(payload),
});
if (!res.ok) throw new Error("Błąd aktualizacji pytania");
await fetchSurveys();
};

const deleteQuestion = async (questionId: number) => {
const res = await fetch(`/api/onboarding/admin/surveys/questions/${questionId}`, {
method: "DELETE",
headers: { Authorization: `Bearer ${localStorage.getItem("accessToken")}` },
});
if (!res.ok) throw new Error("Błąd usuwania pytania");
await fetchSurveys();
};

const fetchResponses = async (
surveyId: number,
params: {
status: "ALL" | "COMPLETED" | "SNOOZED" | "PENDING";
search: string;
page: number;
},
): Promise<EvaluationResponsesPayload> => {
const qs = new URLSearchParams({
page: String(params.page),
limit: "15",
status: params.status,
});
if (params.search.trim()) qs.set("search", params.search.trim());
const res = await fetch(
`/api/onboarding/admin/surveys/${surveyId}/responses?${qs.toString()}`,
{ headers: { Authorization: `Bearer ${localStorage.getItem("accessToken")}` } },
);
if (!res.ok) throw new Error("Nie udało się pobrać odpowiedzi");
return res.json();
};

return {
surveys,
activeSurvey,
selectedSurveyId,
setSelectedSurveyId,
loading,
hasFetched,
fetchSurveys,
createSurvey,
duplicateSurvey,
updateSurvey,
saveQuestion,
patchQuestion,
deleteQuestion,
fetchResponses,
};
}
