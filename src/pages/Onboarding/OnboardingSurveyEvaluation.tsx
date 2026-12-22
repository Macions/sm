import { logger } from "@/utils/logger";
import { safeNavigate } from "@/utils/safeNavigation";
import { useNavigate } from "react-router-dom";
import React, {
	useState,
	useEffect,
	useMemo,
	useRef,
	useCallback,
} from "react";
import toast from "react-hot-toast";
import {
	CheckCircle,
	ArrowRight,
	ArrowLeft,
	BookOpen,
	Clock,
	ListChecks,
} from "lucide-react";
import styles from "./Onboarding.module.css";

export type SurveyQuestionType =
	| "TEXT"
	| "TEXTAREA"
	| "SINGLE_CHOICE"
	| "MULTIPLE_CHOICE"
	| "NUMBER"
	| "BOOLEAN"
	| "DATE"
	| "SCALE";

export const SURVEY_QUESTION_TYPE_LABELS: Record<SurveyQuestionType, string> = {
	TEXT: "Krótki tekst",
	TEXTAREA: "Długi tekst",
	SINGLE_CHOICE: "Jednego wyboru",
	MULTIPLE_CHOICE: "Wielokrotnego wyboru",
	NUMBER: "Liczba",
	BOOLEAN: "Tak / Nie",
	DATE: "Data",
	SCALE: "Skala",
};

export interface SurveyQuestionOptions {
	choices?: string[];
	min?: number;
	max?: number;
	step?: number;
	minLabel?: string;
	maxLabel?: string;
	placeholder?: string;
}

export interface SurveyQuestion {
	id: number;
	survey_id: number;
	prompt: string;
	help_text?: string | null;
	type: SurveyQuestionType;
	options?: SurveyQuestionOptions | string | null;
	is_required: boolean;
	is_active: boolean;
	sort_order: number;
}

export interface SurveyUserState {
	skip_count: number;
	last_skipped_at?: string | null;
	snoozed_until?: string | null;
	completed_at?: string | null;
}

export interface ActiveOnboardingSurvey {
	id: number;
	slug: string;
	title: string;
	description?: string | null;
	is_active: boolean;
	starts_at: string;
	ends_at: string;
	allow_skip: boolean;
	max_skips: number | null;
	skip_snooze_mins: number;
	questions: SurveyQuestion[];
	userState?: SurveyUserState | null;
	answers?: StoredSurveyAnswer[];
}

export interface StoredSurveyAnswer {
	question_id: number;
	value_text: string | null;
}

type SurveyAnswerValue = string | number | boolean | string[];
type AnswersBySurvey = Record<number, Record<number, SurveyAnswerValue>>;

interface ActiveSurveysApiResponse {
	surveys?: ActiveOnboardingSurvey[];
	survey?: ActiveOnboardingSurvey | null;
	answers?: StoredSurveyAnswer[];
	answersBySurveyId?: Record<number, StoredSurveyAnswer[]>;
	reason?: "NOT_ACTIVE" | "COMPLETED" | "SNOOZED" | "NO_QUESTIONS";
	snoozed_until?: string | null;
}

interface EvaluationPageProps {
	questionsPerPage?: number;
	redirectTo?: string;
	onComplete?: () => void;
	onSkip?: () => void;
	fullScreenOverlay?: boolean;
}

const parseOptions = (
	raw: SurveyQuestionOptions | string | null | undefined,
): SurveyQuestionOptions => {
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

const parseMultiAnswer = (raw: string | null | undefined): string[] => {
	if (!raw) return [];
	try {
		const parsed = JSON.parse(raw);
		return Array.isArray(parsed) ? parsed.map(String) : [];
	} catch {
		return raw
			.split(",")
			.map((s) => s.trim())
			.filter(Boolean);
	}
};

const formatDatePl = (iso: string): string => {
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return iso;
	return d.toLocaleString("pl-PL", {
		day: "2-digit",
		month: "2-digit",
		year: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	});
};

const normalizeSurveyQuestions = (
	survey: ActiveOnboardingSurvey,
): ActiveOnboardingSurvey => {
	const activeQuestions = (survey.questions || [])
		.filter((q) => q.is_active)
		.sort((a, b) => a.sort_order - b.sort_order);
	return { ...survey, questions: activeQuestions };
};

const buildInitialAnswersForSurvey = (
	survey: ActiveOnboardingSurvey,
	storedAnswers?: StoredSurveyAnswer[],
): Record<number, SurveyAnswerValue> => {
	const initial: Record<number, SurveyAnswerValue> = {};

	survey.questions.forEach((q) => {
		if (q.type === "MULTIPLE_CHOICE") {
			initial[q.id] = [];
		} else if (q.type === "BOOLEAN") {
			initial[q.id] = false;
		} else if (q.type === "SCALE") {
			const opts = parseOptions(q.options);
			initial[q.id] = opts.min ?? 1;
		} else {
			initial[q.id] = "";
		}
	});

	(storedAnswers || []).forEach((ans) => {
		const q = survey.questions.find((item) => item.id === ans.question_id);
		if (!q) return;

		if (q.type === "MULTIPLE_CHOICE") {
			initial[q.id] = parseMultiAnswer(ans.value_text);
		} else if (q.type === "BOOLEAN") {
			initial[q.id] = ans.value_text === "true";
		} else if (q.type === "NUMBER" || q.type === "SCALE") {
			const num = Number(ans.value_text);
			initial[q.id] =
				Number.isFinite(num) && ans.value_text !== ""
					? num
					: (ans.value_text ?? "");
		} else {
			initial[q.id] = ans.value_text ?? "";
		}
	});

	return initial;
};

export default function OnboardingSurveyEvaluation({
	questionsPerPage = 4,
	redirectTo = "/dashboard",
	onComplete,
	onSkip,
	fullScreenOverlay = false,
}: EvaluationPageProps) {
	const navigate = useNavigate();
	const initializedRef = useRef(false);
	const overlayRef = useRef<HTMLDivElement | null>(null);

	const [isLoading, setIsLoading] = useState(true);
	const [surveys, setSurveys] = useState<ActiveOnboardingSurvey[]>([]);
	const [activeSurveyId, setActiveSurveyId] = useState<number | null>(null);
	const [completedSurveyIds, setCompletedSurveyIds] = useState<number[]>([]);
	const [answersBySurvey, setAnswersBySurvey] = useState<AnswersBySurvey>({});
	const [pageBySurvey, setPageBySurvey] = useState<Record<number, number>>({});
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [isSkipping, setIsSkipping] = useState(false);
	const [statusMessage, setStatusMessage] = useState<string | null>(null);

	const activeSurvey = useMemo(
		() => surveys.find((s) => s.id === activeSurveyId) ?? surveys[0] ?? null,
		[surveys, activeSurveyId],
	);

	const currentSurveyId = activeSurvey?.id ?? null;
	const pageIndex = currentSurveyId ? (pageBySurvey[currentSurveyId] ?? 0) : 0;

	useEffect(() => {
		overlayRef.current?.scrollTo({
			top: 0,
			behavior: "instant" as ScrollBehavior,
		});
	}, [pageIndex, currentSurveyId, isLoading]);

	const fetchSurveysPayload = async (
		token: string,
	): Promise<{
		list: ActiveOnboardingSurvey[];
		answersMap: Record<number, StoredSurveyAnswer[]>;
		reason?: ActiveSurveysApiResponse["reason"];
		snoozedUntil?: string | null;
	}> => {
		let res = await fetch("/api/onboarding/surveys/active", {
			headers: { Authorization: `Bearer ${token}` },
		});

		if (res.status === 404) {
			res = await fetch("/api/onboarding/survey/active", {
				headers: { Authorization: `Bearer ${token}` },
			});
		}

		if (res.status === 204) {
			return { list: [], answersMap: {} };
		}

		if (!res.ok) {
			throw new Error("Nie udało się pobrać ankiet ewaluacyjnych");
		}

		const data: ActiveSurveysApiResponse = await res.json();
		const answersMap: Record<number, StoredSurveyAnswer[]> = {
			...(data.answersBySurveyId || {}),
		};

		let list: ActiveOnboardingSurvey[] = [];
		if (Array.isArray(data.surveys)) {
			list = data.surveys.map(normalizeSurveyQuestions);
			list.forEach((s) => {
				if (s.answers) {
					answersMap[s.id] = s.answers;
				}
			});
		} else if (data.survey) {
			const normalized = normalizeSurveyQuestions(data.survey);
			list = [normalized];
			if (data.answers) {
				answersMap[normalized.id] = data.answers;
			} else if (normalized.answers) {
				answersMap[normalized.id] = normalized.answers;
			}
		}

		return {
			list,
			answersMap,
			reason: data.reason,
			snoozedUntil: data.snoozed_until,
		};
	};

	const loadSurveys = useCallback(async (preferredSurveyId?: number | null) => {
		try {
			const token = localStorage.getItem("accessToken");
			if (!token) {
				setStatusMessage("Brak aktywnej sesji. Zaloguj się ponownie.");
				setSurveys([]);
				setIsLoading(false);
				return;
			}

			const { list, answersMap, reason, snoozedUntil } =
				await fetchSurveysPayload(token);

			const pendingSurveys = list.filter(
				(s) => !s.userState?.completed_at && s.questions.length > 0,
			);

			if (pendingSurveys.length === 0) {
				setSurveys([]);
				setActiveSurveyId(null);
				if (reason === "COMPLETED") {
					setStatusMessage("Wszystkie ankiety ewaluacyjne zostały wypełnione.");
				} else if (reason === "SNOOZED" && snoozedUntil) {
					setStatusMessage(
						`Ankiety zostały odłożone do ${formatDatePl(snoozedUntil)}.`,
					);
				} else {
					setStatusMessage("Obecnie brak aktywnej ankiety ewaluacyjnej.");
				}
				setIsLoading(false);
				return;
			}

			setAnswersBySurvey((prev) => {
				const next: AnswersBySurvey = { ...prev };
				pendingSurveys.forEach((s) => {
					const built = buildInitialAnswersForSurvey(s, answersMap[s.id]);
					next[s.id] = prev[s.id] ? { ...built, ...prev[s.id] } : built;
				});
				return next;
			});

			setSurveys(pendingSurveys);
			setActiveSurveyId((prev) => {
				const targetId = preferredSurveyId ?? prev;
				if (targetId && pendingSurveys.some((s) => s.id === targetId)) {
					return targetId;
				}
				return pendingSurveys[0].id;
			});
			setStatusMessage(null);
		} catch (err) {
			logger.error("Błąd ładowania ankiet ewaluacyjnych:", err);
			toast.error("Nie udało się załadować ankiet ewaluacyjnych");
			setStatusMessage("Wystąpił błąd podczas pobierania ankiet.");
		} finally {
			setIsLoading(false);
		}
	}, []);

	useEffect(() => {
		if (initializedRef.current) return;
		initializedRef.current = true;
		loadSurveys();
	}, [loadSurveys]);

	const questions = activeSurvey?.questions ?? [];
	const currentAnswers = currentSurveyId
		? (answersBySurvey[currentSurveyId] ?? {})
		: {};

	const totalPages = Math.max(
		1,
		Math.ceil(questions.length / questionsPerPage),
	);
	const pageQuestions = useMemo(() => {
		const start = pageIndex * questionsPerPage;
		return questions.slice(start, start + questionsPerPage);
	}, [questions, pageIndex, questionsPerPage]);

	const skipCount = activeSurvey?.userState?.skip_count ?? 0;
	const maxSkips = activeSurvey?.max_skips ?? null;
	const remainingSkips =
		maxSkips === null ? null : Math.max(0, maxSkips - skipCount);
	const canSkip =
		Boolean(activeSurvey?.allow_skip) &&
		(remainingSkips === null || remainingSkips > 0);

	const setPageForCurrentSurvey = (nextPage: number) => {
		if (!currentSurveyId) return;
		setPageBySurvey((prev) => ({ ...prev, [currentSurveyId]: nextPage }));
	};

	const setAnswer = (questionId: number, value: SurveyAnswerValue) => {
		if (!currentSurveyId) return;
		setAnswersBySurvey((prev) => ({
			...prev,
			[currentSurveyId]: {
				...(prev[currentSurveyId] ?? {}),
				[questionId]: value,
			},
		}));
	};

	const toggleChoice = (questionId: number, choice: string) => {
		const current = Array.isArray(currentAnswers[questionId])
			? (currentAnswers[questionId] as string[])
			: [];
		if (current.includes(choice)) {
			setAnswer(
				questionId,
				current.filter((c) => c !== choice),
			);
		} else {
			setAnswer(questionId, [...current, choice]);
		}
	};

	const isQuestionAnswered = (q: SurveyQuestion): boolean => {
		if (!q.is_required) return true;
		const val = currentAnswers[q.id];
		if (Array.isArray(val)) return val.length > 0;
		if (q.type === "BOOLEAN") return typeof val === "boolean";
		if (typeof val === "number") return Number.isFinite(val);
		return String(val ?? "").trim().length > 0;
	};

	const isPageValid = useMemo(
		() => pageQuestions.every((q) => isQuestionAnswered(q)),
		[pageQuestions, currentAnswers],
	);

	const missingRequiredQuestions = useMemo(
		() => questions.filter((q) => !isQuestionAnswered(q)),
		[questions, currentAnswers],
	);

	const serializeAnswers = (survey: ActiveOnboardingSurvey) => {
		const surveyAnswers = answersBySurvey[survey.id] ?? {};
		return survey.questions.map((q) => {
			const val = surveyAnswers[q.id];
			let valueText: string | null = null;
			if (Array.isArray(val)) {
				valueText = JSON.stringify(val);
			} else if (typeof val === "boolean") {
				valueText = val ? "true" : "false";
			} else if (
				val === undefined ||
				val === null ||
				String(val).trim() === ""
			) {
				valueText = null;
			} else {
				valueText = String(val);
			}
			return { question_id: q.id, value_text: valueText };
		});
	};

	const handleSelectSurvey = (surveyId: number) => {
		if (isSubmitting || isSkipping) return;
		setActiveSurveyId(surveyId);
	};

	const handleSkip = async () => {
		if (!activeSurvey || !canSkip) return;
		const skippedSurvey = activeSurvey;
		setIsSkipping(true);
		try {
			const token = localStorage.getItem("accessToken");
			const res = await fetch(
				`/api/onboarding/survey/${skippedSurvey.id}/skip`,
				{
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						Authorization: `Bearer ${token}`,
					},
				},
			);
			const data = await res.json();
			if (!res.ok) {
				throw new Error(data.error || "Nie udało się pominąć ankiety");
			}

			toast.success(
				`Ankieta „${skippedSurvey.title}” odłożona na ${skippedSurvey.skip_snooze_mins} min`,
			);

			const remaining = surveys.filter((s) => s.id !== skippedSurvey.id);
			if (remaining.length > 0) {
				setSurveys(remaining);
				setActiveSurveyId(remaining[0].id);
				await loadSurveys(remaining[0].id);
			} else if (onSkip) {
				onSkip();
			} else {
				safeNavigate(redirectTo, navigate);
			}
		} catch (err) {
			logger.error("Błąd pominięcia ankiety:", err);
			toast.error(
				err instanceof Error ? err.message : "Nie udało się pominąć ankiety",
			);
		} finally {
			setIsSkipping(false);
		}
	};

	const handleSubmit = async () => {
		if (!activeSurvey) return;
		if (missingRequiredQuestions.length > 0) {
			toast.error(
				`Uzupełnij wymagane pytania (pozostało: ${missingRequiredQuestions.length})`,
			);
			return;
		}

		const submittedSurvey = activeSurvey;
		setIsSubmitting(true);
		try {
			const token = localStorage.getItem("accessToken");
			const res = await fetch(
				`/api/onboarding/survey/${submittedSurvey.id}/submit`,
				{
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						Authorization: `Bearer ${token}`,
					},
					body: JSON.stringify({ answers: serializeAnswers(submittedSurvey) }),
				},
			);
			const data = await res.json();
			if (!res.ok) {
				throw new Error(data.error || "Nie udało się zapisać ankiety");
			}

			toast.success(`Ankieta „${submittedSurvey.title}” została zapisana`);

			const updatedCompleted = Array.from(
				new Set([...completedSurveyIds, submittedSurvey.id]),
			);
			setCompletedSurveyIds(updatedCompleted);

			const remaining = surveys.filter((s) => s.id !== submittedSurvey.id);
			if (remaining.length > 0) {
				setSurveys(remaining);
				setActiveSurveyId(remaining[0].id);
				await loadSurveys(remaining[0].id);
			} else if (onComplete) {
				onComplete();
			} else {
				safeNavigate(redirectTo, navigate);
			}
		} catch (err) {
			logger.error("Błąd wysyłania ankiety:", err);
			toast.error(
				err instanceof Error ? err.message : "Błąd zapisu odpowiedzi",
			);
		} finally {
			setIsSubmitting(false);
		}
	};

	const overlayStyle: React.CSSProperties | undefined = fullScreenOverlay
		? {
				position: "fixed",
				inset: 0,
				zIndex: 2000,
				height: "100vh",
				justifyContent: "flex-start",
				overflowY: "auto",
			}
		: undefined;

	const containerStyle: React.CSSProperties | undefined = fullScreenOverlay
		? {
				marginTop: "auto",
				marginBottom: "auto",
				flexShrink: 0,
			}
		: undefined;

	const renderQuestionInput = (q: SurveyQuestion) => {
		const opts = parseOptions(q.options);
		const value = currentAnswers[q.id];

		switch (q.type) {
			case "TEXTAREA":
				return (
					<textarea
						className={styles.form__textarea}
						rows={4}
						value={String(value ?? "")}
						placeholder={opts.placeholder || "Wpisz odpowiedź…"}
						onChange={(e) => setAnswer(q.id, e.target.value)}
					/>
				);

			case "NUMBER":
				return (
					<input
						type="number"
						className={styles.form__input}
						value={value === "" ? "" : Number(value)}
						min={opts.min}
						max={opts.max}
						step={opts.step ?? 1}
						placeholder={opts.placeholder || "0"}
						onChange={(e) =>
							setAnswer(
								q.id,
								e.target.value === "" ? "" : Number(e.target.value),
							)
						}
					/>
				);

			case "DATE":
				return (
					<input
						type="date"
						className={styles.form__input}
						value={String(value ?? "")}
						onChange={(e) => setAnswer(q.id, e.target.value)}
					/>
				);

			case "BOOLEAN":
				return (
					<label className={styles.form__checkbox}>
						<input
							type="checkbox"
							checked={Boolean(value)}
							onChange={(e) => setAnswer(q.id, e.target.checked)}
						/>
						<span>{opts.placeholder || q.prompt}</span>
					</label>
				);

			case "SINGLE_CHOICE": {
				const choices = opts.choices ?? [];
				return (
					<div className={styles.areas__grid}>
						{choices.map((choice) => {
							const selected = String(value ?? "") === choice;
							return (
								<button
									key={choice}
									type="button"
									className={`${styles.area__btn} ${
										selected ? styles.area__btnSelected : ""
									}`}
									onClick={() => setAnswer(q.id, choice)}
								>
									<span>{choice}</span>
									{selected && <CheckCircle size={14} />}
								</button>
							);
						})}
					</div>
				);
			}

			case "MULTIPLE_CHOICE": {
				const choices = opts.choices ?? [];
				const selectedList = Array.isArray(value) ? value : [];
				return (
					<div className={styles.areas__grid}>
						{choices.map((choice) => {
							const selected = selectedList.includes(choice);
							return (
								<button
									key={choice}
									type="button"
									className={`${styles.area__btn} ${
										selected ? styles.area__btnSelected : ""
									}`}
									onClick={() => toggleChoice(q.id, choice)}
								>
									<span>{choice}</span>
									{selected && <CheckCircle size={14} />}
								</button>
							);
						})}
					</div>
				);
			}

			case "SCALE": {
				const min = opts.min ?? 1;
				const max = opts.max ?? 5;
				const step = opts.step ?? 1;
				const current = Number(value ?? min);
				const scaleValues: number[] = [];
				for (let v = min; v <= max; v += step) {
					scaleValues.push(v);
				}

				return (
					<>
						<div className={styles.areas__grid}>
							{scaleValues.map((num) => (
								<button
									key={num}
									type="button"
									className={`${styles.area__btn} ${
										current === num ? styles.area__btnSelected : ""
									}`}
									onClick={() => setAnswer(q.id, num)}
								>
									<span>{num}</span>
								</button>
							))}
						</div>
						{(opts.minLabel || opts.maxLabel) && (
							<span className={styles.form__help}>
								{opts.minLabel ?? ""}
								{opts.minLabel && opts.maxLabel ? " — " : ""}
								{opts.maxLabel ?? ""}
							</span>
						)}
					</>
				);
			}

			case "TEXT":
			default:
				return (
					<input
						type="text"
						className={styles.form__input}
						value={String(value ?? "")}
						placeholder={opts.placeholder || "Wpisz odpowiedź…"}
						onChange={(e) => setAnswer(q.id, e.target.value)}
					/>
				);
		}
	};

	if (isLoading) {
		return (
			<div ref={overlayRef} className={styles.onboarding} style={overlayStyle}>
				<div className={styles.container} style={containerStyle}>
					<div className={styles.loader}>
						<p>Ładowanie ankiet i pytań…</p>
					</div>
				</div>
			</div>
		);
	}

	if (!activeSurvey || questions.length === 0) {
		return (
			<div ref={overlayRef} className={styles.onboarding} style={overlayStyle}>
				<div className={styles.container} style={containerStyle}>
					<div className={styles.loader}>
						<p>{statusMessage || "Brak pytań w aktywnych ankietach."}</p>
						<button
							type="button"
							className={styles.btnPrimary}
							onClick={() =>
								onComplete ? onComplete() : safeNavigate(redirectTo, navigate)
							}
						>
							Przejdź do panelu
							<ArrowRight size={15} />
						</button>
					</div>
				</div>
			</div>
		);
	}

	const isLastPage = pageIndex === totalPages - 1;
	const totalSurveysCount = surveys.length + completedSurveyIds.length;
	const remainingSurveysCount = surveys.length;

	return (
		<div ref={overlayRef} className={styles.onboarding} style={overlayStyle}>
			<div className={styles.container} style={containerStyle}>
				<div className={styles.header}>
					<h1 className={styles.title}>{activeSurvey.title}</h1>
					<p className={styles.subtitle}>
						{activeSurvey.description ||
							"Wypełnij poniższe pytania, aby zakończyć etap ewaluacji."}
					</p>
				</div>

				{surveys.length > 1 && (
					<div className={styles.areas__grid} style={{ marginBottom: 16 }}>
						{surveys.map((item, idx) => {
							const isCurrent = item.id === activeSurvey.id;
							const isDone = completedSurveyIds.includes(item.id);
							return (
								<button
									key={item.id}
									type="button"
									className={`${styles.area__btn} ${
										isCurrent ? styles.area__btnSelected : ""
									}`}
									onClick={() => handleSelectSurvey(item.id)}
								>
									<ListChecks size={14} />
									<span>
										{idx + 1}. {item.title}
									</span>
									{isDone && <CheckCircle size={14} />}
								</button>
							);
						})}
					</div>
				)}

				<div className={styles.progress}>
					<div className={styles.progress__bar}>
						<div
							className={styles.progress__fill}
							style={{
								width: `${((pageIndex + 1) / totalPages) * 100}%`,
							}}
						/>
					</div>
					<div className={styles.progress__steps}>
						<span className={styles.progress__step}>
							Ankieta {completedSurveyIds.length + 1} z {totalSurveysCount}{" "}
							(pozostało: {remainingSurveysCount}) · Strona {pageIndex + 1} /{" "}
							{totalPages}
						</span>
					</div>
				</div>

				<div className={styles.form}>
					<div className={styles.step}>
						<h2 className={styles.step__title}>
							<BookOpen size={20} />
							{activeSurvey.title}
						</h2>
						<p className={styles.step__description}>
							Okres aktywności: {formatDatePl(activeSurvey.starts_at)} –{" "}
							{formatDatePl(activeSurvey.ends_at)}
							{maxSkips !== null
								? ` · Pominięcia: ${skipCount}/${maxSkips}`
								: ""}
						</p>

						{pageQuestions.map((q) => (
							<div key={q.id} className={styles.form__field}>
								<label className={styles.form__label}>
									{q.prompt} {q.is_required && "*"}
									<span className={styles.form__help}>
										{" "}
										({SURVEY_QUESTION_TYPE_LABELS[q.type]})
									</span>
								</label>
								{renderQuestionInput(q)}
								{q.help_text && (
									<span className={styles.form__help}>{q.help_text}</span>
								)}
							</div>
						))}
					</div>

					<div className={styles.actions}>
						{pageIndex > 0 ? (
							<button
								type="button"
								className={styles.btnSecondary}
								disabled={isSubmitting || isSkipping}
								onClick={() => setPageForCurrentSurvey(pageIndex - 1)}
							>
								<ArrowLeft size={15} />
								Wstecz
							</button>
						) : canSkip ? (
							<button
								type="button"
								className={styles.btnSecondary}
								disabled={isSubmitting || isSkipping}
								onClick={handleSkip}
							>
								<Clock size={15} />
								{isSkipping
									? "Odkładanie…"
									: `Pomiń (${activeSurvey.skip_snooze_mins} min)`}
							</button>
						) : (
							<span />
						)}

						{!isLastPage ? (
							<button
								type="button"
								className={styles.btnPrimary}
								disabled={!isPageValid || isSubmitting || isSkipping}
								onClick={() => setPageForCurrentSurvey(pageIndex + 1)}
							>
								Dalej
								<ArrowRight size={15} />
							</button>
						) : (
							<button
								type="button"
								className={styles.btnPrimary}
								disabled={isSubmitting || isSkipping}
								onClick={handleSubmit}
							>
								{isSubmitting
									? "Zapisywanie…"
									: surveys.length > 1
										? "Wyślij i przejdź dalej"
										: "Zakończ ewaluację"}
								<CheckCircle size={15} />
							</button>
						)}
					</div>
				</div>
			</div>
		</div>
	);
}
