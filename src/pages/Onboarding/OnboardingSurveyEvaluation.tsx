import { logger } from "@/utils/logger";
import { safeNavigate } from "@/utils/safeNavigation";
import { useNavigate } from "react-router-dom";
import React, { useState, useEffect, useMemo, useRef } from "react";
import toast from "react-hot-toast";
import {
	CheckCircle,
	ArrowRight,
	ArrowLeft,
	BookOpen,
	Clock,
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
}

export interface StoredSurveyAnswer {
	question_id: number;
	value_text: string | null;
}

type SurveyAnswerValue = string | number | boolean | string[];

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
	const [survey, setSurvey] = useState<ActiveOnboardingSurvey | null>(null);
	const [answers, setAnswers] = useState<Record<number, SurveyAnswerValue>>({});
	const [pageIndex, setPageIndex] = useState(0);
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [isSkipping, setIsSkipping] = useState(false);
	const [statusMessage, setStatusMessage] = useState<string | null>(null);

	useEffect(() => {
		overlayRef.current?.scrollTo({
			top: 0,
			behavior: "instant" as ScrollBehavior,
		});
	}, [pageIndex, isLoading]);

	useEffect(() => {
		if (initializedRef.current) return;
		initializedRef.current = true;

		const loadSurvey = async () => {
			try {
				const token = localStorage.getItem("accessToken");
				if (!token) {
					setStatusMessage("Brak aktywnej sesji. Zaloguj się ponownie.");
					setIsLoading(false);
					return;
				}

				const res = await fetch("/api/onboarding/survey/active", {
					headers: { Authorization: `Bearer ${token}` },
				});

				if (res.status === 204) {
					setSurvey(null);
					setStatusMessage("Obecnie brak aktywnej ankiety ewaluacyjnej.");
					setIsLoading(false);
					return;
				}

				if (!res.ok) {
					throw new Error("Nie udało się pobrać ankiety ewaluacyjnej");
				}

				const data: {
					survey: ActiveOnboardingSurvey | null;
					answers?: StoredSurveyAnswer[];
					reason?: "NOT_ACTIVE" | "COMPLETED" | "SNOOZED" | "NO_QUESTIONS";
					snoozed_until?: string | null;
				} = await res.json();

				if (!data.survey) {
					setSurvey(null);
					if (data.reason === "COMPLETED") {
						setStatusMessage("Ta ankieta ewaluacyjna została już wypełniona.");
					} else if (data.reason === "SNOOZED" && data.snoozed_until) {
						setStatusMessage(
							`Ankieta została odłożona do ${formatDatePl(data.snoozed_until)}.`,
						);
					} else {
						setStatusMessage("Obecnie brak aktywnej ankiety ewaluacyjnej.");
					}
					setIsLoading(false);
					return;
				}

				const activeQuestions = (data.survey.questions || [])
					.filter((q) => q.is_active)
					.sort((a, b) => a.sort_order - b.sort_order);

				const initialAnswers: Record<number, SurveyAnswerValue> = {};
				activeQuestions.forEach((q) => {
					if (q.type === "MULTIPLE_CHOICE") {
						initialAnswers[q.id] = [];
					} else if (q.type === "BOOLEAN") {
						initialAnswers[q.id] = false;
					} else if (q.type === "SCALE") {
						const opts = parseOptions(q.options);
						initialAnswers[q.id] = opts.min ?? 1;
					} else {
						initialAnswers[q.id] = "";
					}
				});

				(data.answers || []).forEach((ans) => {
					const q = activeQuestions.find((item) => item.id === ans.question_id);
					if (!q) return;

					if (q.type === "MULTIPLE_CHOICE") {
						initialAnswers[q.id] = parseMultiAnswer(ans.value_text);
					} else if (q.type === "BOOLEAN") {
						initialAnswers[q.id] = ans.value_text === "true";
					} else if (q.type === "NUMBER" || q.type === "SCALE") {
						const num = Number(ans.value_text);
						initialAnswers[q.id] =
							Number.isFinite(num) && ans.value_text !== ""
								? num
								: (ans.value_text ?? "");
					} else {
						initialAnswers[q.id] = ans.value_text ?? "";
					}
				});

				setSurvey({ ...data.survey, questions: activeQuestions });
				setAnswers(initialAnswers);
			} catch (err) {
				logger.error("Błąd ładowania ankiety ewaluacyjnej:", err);
				toast.error("Nie udało się załadować ankiety ewaluacyjnej");
				setStatusMessage("Wystąpił błąd podczas pobierania ankiety.");
			} finally {
				setIsLoading(false);
			}
		};

		loadSurvey();
	}, []);

	const questions = survey?.questions ?? [];
	const totalPages = Math.max(
		1,
		Math.ceil(questions.length / questionsPerPage),
	);
	const pageQuestions = useMemo(() => {
		const start = pageIndex * questionsPerPage;
		return questions.slice(start, start + questionsPerPage);
	}, [questions, pageIndex, questionsPerPage]);

	const skipCount = survey?.userState?.skip_count ?? 0;
	const maxSkips = survey?.max_skips ?? null;
	const remainingSkips =
		maxSkips === null ? null : Math.max(0, maxSkips - skipCount);
	const canSkip =
		Boolean(survey?.allow_skip) &&
		(remainingSkips === null || remainingSkips > 0);

	const setAnswer = (questionId: number, value: SurveyAnswerValue) => {
		setAnswers((prev) => ({ ...prev, [questionId]: value }));
	};

	const toggleChoice = (questionId: number, choice: string) => {
		const current = Array.isArray(answers[questionId])
			? (answers[questionId] as string[])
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
		const val = answers[q.id];
		if (Array.isArray(val)) return val.length > 0;
		if (q.type === "BOOLEAN") return typeof val === "boolean";
		if (typeof val === "number") return Number.isFinite(val);
		return String(val ?? "").trim().length > 0;
	};

	const isPageValid = useMemo(
		() => pageQuestions.every((q) => isQuestionAnswered(q)),
		[pageQuestions, answers],
	);

	const missingRequiredQuestions = useMemo(
		() => questions.filter((q) => !isQuestionAnswered(q)),
		[questions, answers],
	);

	const serializeAnswers = () =>
		questions.map((q) => {
			const val = answers[q.id];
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

	const handleSkip = async () => {
		if (!survey || !canSkip) return;
		setIsSkipping(true);
		try {
			const token = localStorage.getItem("accessToken");
			const res = await fetch(`/api/onboarding/survey/${survey.id}/skip`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${token}`,
				},
			});
			const data = await res.json();
			if (!res.ok) {
				throw new Error(data.error || "Nie udało się pominąć ankiety");
			}

			toast.success(`Ankieta odłożona na ${survey.skip_snooze_mins} min`);
			if (onSkip) {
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
		if (!survey) return;
		if (missingRequiredQuestions.length > 0) {
			toast.error(
				`Uzupełnij wymagane pytania (pozostało: ${missingRequiredQuestions.length})`,
			);
			return;
		}

		setIsSubmitting(true);
		try {
			const token = localStorage.getItem("accessToken");
			const res = await fetch(`/api/onboarding/survey/${survey.id}/submit`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${token}`,
				},
				body: JSON.stringify({ answers: serializeAnswers() }),
			});
			const data = await res.json();
			if (!res.ok) {
				throw new Error(data.error || "Nie udało się zapisać ankiety");
			}

			toast.success("Ankieta ewaluacyjna została zapisana");
			if (onComplete) {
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
		const value = answers[q.id];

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
						<p>Ładowanie sekcji i pytań…</p>
					</div>
				</div>
			</div>
		);
	}

	if (!survey || questions.length === 0) {
		return (
			<div ref={overlayRef} className={styles.onboarding} style={overlayStyle}>
				<div className={styles.container} style={containerStyle}>
					<div className={styles.loader}>
						<p>{statusMessage || "Brak pytań w aktywnej ankiecie."}</p>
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

	return (
		<div ref={overlayRef} className={styles.onboarding} style={overlayStyle}>
			<div className={styles.container} style={containerStyle}>
				<div className={styles.header}>
					<h1 className={styles.title}>{survey.title}</h1>
					<p className={styles.subtitle}>
						{survey.description ||
							"Wypełnij poniższe pytania, aby zakończyć etap ewaluacji."}
					</p>
				</div>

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
							{pageIndex + 1} / {totalPages}
						</span>
					</div>
				</div>

				<div className={styles.form}>
					<div className={styles.step}>
						<h2 className={styles.step__title}>
							<BookOpen size={20} />
							Ankieta ewaluacyjna
						</h2>
						<p className={styles.step__description}>
							Okres aktywności: {formatDatePl(survey.starts_at)} –{" "}
							{formatDatePl(survey.ends_at)}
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
								onClick={() => setPageIndex((p) => p - 1)}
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
									: `Pomiń (${survey.skip_snooze_mins} min)`}
							</button>
						) : (
							<span />
						)}

						{!isLastPage ? (
							<button
								type="button"
								className={styles.btnPrimary}
								disabled={!isPageValid || isSubmitting || isSkipping}
								onClick={() => setPageIndex((p) => p + 1)}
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
								{isSubmitting ? "Zapisywanie…" : "Zakończ ewaluację"}
								<CheckCircle size={15} />
							</button>
						)}
					</div>
				</div>
			</div>
		</div>
	);
}
