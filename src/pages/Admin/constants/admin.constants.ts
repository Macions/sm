import type {
EvaluationQuestionOptions,
EvaluationQuestionType,
UserRole,
} from "../types/admin.types";

export const ROLE_LABELS: Record<UserRole, string> = {
admin: "Administrator główny",
board: "Zarząd",
coordinator: "Koordynator",
member: "Członek",
mentor: "Mentor",
};

export const EVALUATION_QUESTION_TYPES: EvaluationQuestionType[] = [
"TEXT",
"TEXTAREA",
"SINGLE_CHOICE",
"MULTIPLE_CHOICE",
"NUMBER",
"BOOLEAN",
"DATE",
"SCALE",
];

export const EVALUATION_TYPE_LABELS: Record<EvaluationQuestionType, string> = {
TEXT: "Krótki tekst",
TEXTAREA: "Dłuższa wypowiedź",
SINGLE_CHOICE: "Wybór jednej opcji",
MULTIPLE_CHOICE: "Wybór wielu opcji",
NUMBER: "Liczba",
BOOLEAN: "Tak / Nie",
DATE: "Data",
SCALE: "Ocena na skali",
};

export const parseEvaluationOptions = (
raw: EvaluationQuestionOptions | string | null | undefined,
): EvaluationQuestionOptions => {
if (!raw) return {};
if (typeof raw === "object") return raw;
try {
const parsed = JSON.parse(raw);
if (Array.isArray(parsed)) return { choices: parsed.map(String) };
return parsed && typeof parsed === "object" ? parsed : {};
} catch {
return {};
}
};

export const formatEvaluationAnswerValue = (
type: EvaluationQuestionType,
rawValue: string | null,
options?: EvaluationQuestionOptions | string | null,
): string => {
if (rawValue === null || rawValue === undefined || String(rawValue).trim() === "") {
return "Brak odpowiedzi";
}
if (type === "BOOLEAN") {
return rawValue === "true" || rawValue === "1" ? "Tak" : "Nie";
}
if (type === "MULTIPLE_CHOICE") {
try {
const parsed = JSON.parse(rawValue);
if (Array.isArray(parsed)) {
return parsed.length > 0 ? parsed.map(String).join(", ") : "Brak odpowiedzi";
}
} catch {
// fallback
}
}
if (type === "SCALE") {
const opts = parseEvaluationOptions(options);
const max = opts.max ?? 5;
return `${rawValue} / ${max}`;
}
if (type === "DATE") {
const d = new Date(rawValue);
if (!Number.isNaN(d.getTime())) {
return d.toLocaleDateString("pl-PL");
}
}
return String(rawValue);
};

export const slugifySurveyTitle = (title: string): string => {
const base = title
.toLowerCase()
.normalize("NFD")
.replace(/[\u0300-\u036f]/g, "")
.replace(/[^a-z0-9]+/g, "-")
.replace(/^-+|-+$/g, "");
return base || `ewaluacja-${Date.now()}`;
};
