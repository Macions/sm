import { logger } from "@/utils/logger";
import { safeNavigate } from "@/utils/safeNavigation";
import { useNavigate } from "react-router-dom";
import React, { useState, useEffect, useMemo, useRef } from "react";
import toast from "react-hot-toast";
import {
	User,
	Briefcase,
	Calendar,
	CheckCircle,
	ArrowRight,
	ArrowLeft,
	Shield,
	Camera,
	Settings,
	Users,
	Award,
	Eye,
	Edit,
	BookOpen,
	Plus,
	X,
} from "lucide-react";
import styles from "./Onboarding.module.css";

type QuestionType =
	| "TEXT"
	| "TEXTAREA"
	| "EMAIL"
	| "PHONE"
	| "NUMBER"
	| "SELECT"
	| "MULTISELECT"
	| "TAGS"
	| "BOOLEAN"
	| "DATE_YM";

interface QuestionOption {
	id: number;
	questionId: number;
	value: string;
	label: string;
	icon?: string | null;
	orderIndex: number;
	isActive?: boolean;
}

interface OnboardingQuestion {
	id: number;
	sectionId: number;
	key: string;
	label: string;
	placeholder?: string | null;
	helpText?: string | null;
	type: QuestionType;
	isRequired: boolean;
	maxSelect?: number | null;
	orderIndex: number;
	isActive?: boolean;
	options: QuestionOption[];
}

interface OnboardingSection {
	id: number;
	key: string;
	title: string;
	description?: string | null;
	icon?: string | null;
	orderIndex: number;
	isActive?: boolean;
	questions: OnboardingQuestion[];
}

interface StoredAnswer {
	questionId: number;
	textValue: string | null;
	numValue: number | null;
	boolValue: boolean | null;
	jsonValues: string[] | string | null;
}

type AnswerValue = string | number | boolean | string[];

const ICON_MAP: Record<string, React.ReactNode> = {
	User: <User size={22} />,
	BookOpen: <BookOpen size={22} />,
	Shield: <Shield size={22} />,
	Briefcase: <Briefcase size={16} />,
	Calendar: <Calendar size={16} />,
	Settings: <Settings size={16} />,
	Users: <Users size={16} />,
	Award: <Award size={16} />,
	Eye: <Eye size={16} />,
	Edit: <Edit size={16} />,
	Camera: <Camera size={16} />,
};

const renderIcon = (name?: string | null, fallback?: React.ReactNode) => {
	if (name && ICON_MAP[name]) return ICON_MAP[name];
	return fallback || <BookOpen size={20} />;
};

const formatPhoneNumber = (rawPhone: string | null | undefined): string => {
	if (!rawPhone) return "";
	const digits = rawPhone.toString().replace(/\D/g, "");
	if (!digits) return "";

	let number = digits.startsWith("48") ? digits.substring(2) : digits;
	if (number.length > 9) {
		number = number.substring(number.length - 9);
	}

	if (number.length === 9) {
		return `+48 ${number.slice(0, 3)} ${number.slice(3, 6)} ${number.slice(6, 9)}`;
	}
	return `+48 ${number}`;
};

const normalizeEmailPrefix = (firstName: string, lastName: string): string => {
	const fullName = `${firstName.trim()} ${lastName.trim()}`
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.replace(/ł/g, "l")
		.replace(/Ł/g, "L")
		.toLowerCase();

	return fullName
		.replace(/[^a-z0-9\s.]/g, "")
		.trim()
		.replace(/\s+/g, ".")
		.replace(/\.+/g, ".");
};

const parseJsonValues = (
	raw: string[] | string | null | undefined,
): string[] => {
	if (!raw) return [];
	if (Array.isArray(raw)) return raw.map(String).filter(Boolean);
	try {
		const parsed = JSON.parse(raw);
		return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
	} catch {
		return [];
	}
};

export default function Onboarding() {
	const navigate = useNavigate();
	const hasInitializedRef = useRef(false);

	const [isLoading, setIsLoading] = useState(true);
	const [sections, setSections] = useState<OnboardingSection[]>([]);
	const [answers, setAnswers] = useState<Record<string, AnswerValue>>({});
	const [tagDrafts, setTagDrafts] = useState<Record<string, string>>({});
	const [stepIndex, setStepIndex] = useState(0);
	const [isEmailManuallyEdited, setIsEmailManuallyEdited] = useState(false);
	const [isSubmitting, setIsSubmitting] = useState(false);

	useEffect(() => {
		if (hasInitializedRef.current) return;
		hasInitializedRef.current = true;

		const init = async () => {
			try {
				const token = localStorage.getItem("accessToken");
				if (!token) {
					setIsLoading(false);
					return;
				}

				const formRes = await fetch("/api/onboarding/form", {
					headers: { Authorization: `Bearer ${token}` },
				});
				if (!formRes.ok) {
					throw new Error("Nie udało się pobrać konfiguracji formularza");
				}

				const formData: {
					sections: OnboardingSection[];
					answers: StoredAnswer[];
				} = await formRes.json();

				const loadedSections = (formData.sections || []).map((sec) => ({
					...sec,
					questions: (sec.questions || []).map((q) => ({
						...q,
						options: q.options || [],
					})),
				}));
				setSections(loadedSections);

				const idToQuestion = new Map<number, OnboardingQuestion>();
				const initialAnswers: Record<string, AnswerValue> = {};

				loadedSections.forEach((sec) => {
					sec.questions.forEach((q) => {
						idToQuestion.set(q.id, q);
						if (q.type === "MULTISELECT" || q.type === "TAGS") {
							initialAnswers[q.key] = [];
						} else if (q.type === "BOOLEAN") {
							initialAnswers[q.key] = false;
						} else {
							initialAnswers[q.key] = "";
						}
					});
				});

				// Wartości domyślne z profilu użytkownika w localStorage (jeśli dany klucz istnieje w pytaniach)
				const rawUser = localStorage.getItem("user");
				if (rawUser) {
					try {
						const u = JSON.parse(rawUser);
						if (
							"firstName" in initialAnswers &&
							(u.firstName || u.first_name)
						) {
							initialAnswers.firstName = u.firstName || u.first_name;
						}
						if (
							"first_name" in initialAnswers &&
							(u.firstName || u.first_name)
						) {
							initialAnswers.first_name = u.firstName || u.first_name;
						}
						if ("lastName" in initialAnswers && (u.lastName || u.last_name)) {
							initialAnswers.lastName = u.lastName || u.last_name;
						}
						if ("last_name" in initialAnswers && (u.lastName || u.last_name)) {
							initialAnswers.last_name = u.lastName || u.last_name;
						}
						if ("email" in initialAnswers && u.email) {
							initialAnswers.email = u.email;
						}
						if ("province" in initialAnswers && u.province) {
							initialAnswers.province = u.province;
						}
						if ("phone" in initialAnswers && (u.phone || u.phone_number)) {
							initialAnswers.phone = formatPhoneNumber(
								u.phone || u.phone_number,
							);
						}
					} catch {
						// pomijamy błąd parsowania profilu
					}
				}

				// Nadpisanie zapisanymi odpowiedziami z bazy (OnboardingAnswer)
				(formData.answers || []).forEach((ans) => {
					const question = idToQuestion.get(ans.questionId);
					if (!question) return;

					if (question.type === "MULTISELECT" || question.type === "TAGS") {
						initialAnswers[question.key] = parseJsonValues(ans.jsonValues);
					} else if (question.type === "BOOLEAN") {
						initialAnswers[question.key] = Boolean(ans.boolValue);
					} else if (question.type === "NUMBER") {
						initialAnswers[question.key] =
							ans.numValue !== null && ans.numValue !== undefined
								? ans.numValue
								: (ans.textValue ?? "");
					} else {
						initialAnswers[question.key] = ans.textValue ?? "";
					}
				});

				setAnswers(initialAnswers);
			} catch (err) {
				logger.error("Błąd inicjalizacji onboardingu:", err);
				toast.error("Nie udało się załadować formularza onboardingu");
			} finally {
				setIsLoading(false);
			}
		};

		init();
	}, []);

	// Automatyczny adres @silamlodych.pl po wpisaniu imienia i nazwiska
	useEffect(() => {
		if (isEmailManuallyEdited) return;
		const firstName = String(
			answers.firstName ?? answers.first_name ?? "",
		).trim();
		const lastName = String(answers.lastName ?? answers.last_name ?? "").trim();
		if (!firstName || !lastName) return;

		const prefix = normalizeEmailPrefix(firstName, lastName);
		if (!prefix) return;

		setAnswers((prev) => {
			if (!("email" in prev)) return prev;
			return { ...prev, email: `${prefix}@silamlodych.pl` };
		});
	}, [
		answers.firstName,
		answers.first_name,
		answers.lastName,
		answers.last_name,
		isEmailManuallyEdited,
	]);

	const setAnswer = (key: string, value: AnswerValue) => {
		if (key === "email") {
			setIsEmailManuallyEdited(true);
		}
		setAnswers((prev) => ({ ...prev, [key]: value }));
	};

	const toggleMultiValue = (
		key: string,
		value: string,
		maxSelect?: number | null,
	) => {
		const current = Array.isArray(answers[key])
			? (answers[key] as string[])
			: [];

		if (current.includes(value)) {
			setAnswer(
				key,
				current.filter((item) => item !== value),
			);
			return;
		}

		if (maxSelect && maxSelect > 0 && current.length >= maxSelect) {
			toast.error(`Możesz wybrać maksymalnie ${maxSelect} opcji`);
			return;
		}

		setAnswer(key, [...current, value]);
	};

	const addTag = (key: string) => {
		const draft = (tagDrafts[key] || "").trim();
		if (!draft) return;

		const current = Array.isArray(answers[key])
			? (answers[key] as string[])
			: [];
		if (!current.includes(draft)) {
			setAnswer(key, [...current, draft]);
		}
		setTagDrafts((prev) => ({ ...prev, [key]: "" }));
	};

	const removeTag = (key: string, tagToRemove: string) => {
		const current = Array.isArray(answers[key])
			? (answers[key] as string[])
			: [];
		setAnswer(
			key,
			current.filter((t) => t !== tagToRemove),
		);
	};

	const currentSection = sections[stepIndex];
	const totalSteps = sections.length;

	const isCurrentStepValid = useMemo(() => {
		if (!currentSection) return false;
		return currentSection.questions.every((q) => {
			if (!q.isRequired) return true;
			const val = answers[q.key];
			if (Array.isArray(val)) return val.length > 0;
			if (typeof val === "boolean") return val === true;
			return String(val ?? "").trim().length > 0;
		});
	}, [currentSection, answers]);

	const handleSubmit = async () => {
		setIsSubmitting(true);
		try {
			const token = localStorage.getItem("accessToken");
			const res = await fetch("/api/onboarding/save", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${token}`,
				},
				body: JSON.stringify({ answers }),
			});

			const data = await res.json();
			if (!res.ok) {
				throw new Error(data.error || "Błąd zapisu onboardingu");
			}

			localStorage.setItem("onboardingCompleted", "true");
			localStorage.setItem("onboardingData", JSON.stringify(answers));

			toast.success("Onboarding zapisany");
			safeNavigate("/dashboard", navigate);
		} catch (err) {
			logger.error("Błąd zapisu onboardingu:", err);
			toast.error(
				err instanceof Error ? err.message : "Nie udało się zapisać danych",
			);
		} finally {
			setIsSubmitting(false);
		}
	};

	if (isLoading) {
		return (
			<div className={styles.onboarding}>
				<div className={styles.container}>
					<div className={styles.loader}>
						<p>Ładowanie sekcji i pytań…</p>
					</div>
				</div>
			</div>
		);
	}

	if (sections.length === 0) {
		return (
			<div className={styles.onboarding}>
				<div className={styles.container}>
					<div className={styles.loader}>
						<p>Brak skonfigurowanych sekcji onboardingu w bazie.</p>
					</div>
				</div>
			</div>
		);
	}

	const renderQuestion = (q: OnboardingQuestion) => {
		const value = answers[q.key];

		switch (q.type) {
			case "TEXTAREA":
				return (
					<textarea
						className={styles.form__textarea}
						value={String(value ?? "")}
						onChange={(e) => setAnswer(q.key, e.target.value)}
						placeholder={q.placeholder || ""}
						rows={4}
					/>
				);

			case "SELECT":
				return (
					<select
						className={styles.form__select}
						value={String(value ?? "")}
						onChange={(e) => setAnswer(q.key, e.target.value)}
					>
						<option value="">{q.placeholder || "Wybierz opcję…"}</option>
						{q.options.map((opt) => (
							<option key={opt.id} value={opt.value}>
								{opt.label}
							</option>
						))}
					</select>
				);

			case "MULTISELECT": {
				const selectedList = Array.isArray(value) ? value : [];
				return (
					<div className={styles.areas__grid}>
						{q.options.map((opt) => {
							const isSelected = selectedList.includes(opt.value);
							return (
								<button
									key={opt.id}
									type="button"
									className={`${styles.area__btn} ${
										isSelected ? styles.area__btnSelected : ""
									}`}
									onClick={() =>
										toggleMultiValue(q.key, opt.value, q.maxSelect)
									}
								>
									{renderIcon(opt.icon, null)}
									<span>{opt.label}</span>
									{isSelected && <CheckCircle size={14} />}
								</button>
							);
						})}
					</div>
				);
			}

			case "TAGS": {
				const tags = Array.isArray(value) ? value : [];
				const draft = tagDrafts[q.key] || "";
				return (
					<>
						<div className={styles.tags__input}>
							<input
								type="text"
								className={styles.form__input}
								value={draft}
								onChange={(e) =>
									setTagDrafts((prev) => ({ ...prev, [q.key]: e.target.value }))
								}
								placeholder={q.placeholder || "Wpisz i dodaj…"}
								onKeyDown={(e) => {
									if (e.key === "Enter") {
										e.preventDefault();
										addTag(q.key);
									}
								}}
							/>
							<button
								type="button"
								className={styles.tags__addBtn}
								onClick={() => addTag(q.key)}
							>
								<Plus size={14} />
								Dodaj
							</button>
						</div>
						{tags.length > 0 && (
							<div className={styles.tags__list}>
								{tags.map((item) => (
									<span key={item} className={styles.tag}>
										{item}
										<button
											type="button"
											className={styles.tag__remove}
											onClick={() => removeTag(q.key, item)}
											aria-label={`Usuń ${item}`}
										>
											<X size={12} />
										</button>
									</span>
								))}
							</div>
						)}
					</>
				);
			}

			case "BOOLEAN":
				return (
					<label className={styles.form__checkbox}>
						<input
							type="checkbox"
							checked={Boolean(value)}
							onChange={(e) => setAnswer(q.key, e.target.checked)}
						/>
						<span>{q.placeholder || q.label}</span>
					</label>
				);

			case "DATE_YM": {
				const strVal = String(value ?? "");
				const [yearPart = "", monthPart = ""] = strVal.split("-");
				return (
					<div className={styles.form__grid}>
						<select
							className={styles.form__select}
							value={monthPart}
							onChange={(e) =>
								setAnswer(
									q.key,
									`${yearPart || new Date().getFullYear()}-${e.target.value}`,
								)
							}
						>
							<option value="">Miesiąc</option>
							{Array.from({ length: 12 }, (_, idx) => {
								const m = String(idx + 1).padStart(2, "0");
								const label = new Date(2000, idx, 1).toLocaleString("pl-PL", {
									month: "long",
								});
								return (
									<option key={m} value={m}>
										{label}
									</option>
								);
							})}
						</select>

						<select
							className={styles.form__select}
							value={yearPart}
							onChange={(e) =>
								setAnswer(q.key, `${e.target.value}-${monthPart || "01"}`)
							}
						>
							<option value="">Rok</option>
							{Array.from(
								{ length: Math.max(1, new Date().getFullYear() - 2023) },
								(_, i) => 2024 + i,
							)
								.reverse()
								.map((y) => (
									<option key={y} value={String(y)}>
										{y}
									</option>
								))}
						</select>
					</div>
				);
			}

			case "PHONE":
				return (
					<input
						type="tel"
						className={styles.form__input}
						value={String(value ?? "")}
						onChange={(e) => setAnswer(q.key, e.target.value)}
						onBlur={(e) => {
							const formatted = formatPhoneNumber(e.target.value);
							if (formatted) setAnswer(q.key, formatted);
						}}
						placeholder={q.placeholder || "+48 123 456 789"}
					/>
				);

			case "EMAIL":
				return (
					<input
						type="email"
						className={styles.form__input}
						value={String(value ?? "")}
						onChange={(e) => setAnswer(q.key, e.target.value)}
						placeholder={q.placeholder || "imie.nazwisko@silamlodych.pl"}
					/>
				);

			case "NUMBER":
				return (
					<input
						type="number"
						className={styles.form__input}
						value={String(value ?? "")}
						onChange={(e) => setAnswer(q.key, e.target.value)}
						placeholder={q.placeholder || ""}
					/>
				);

			case "TEXT":
			default:
				return (
					<input
						type="text"
						className={styles.form__input}
						value={String(value ?? "")}
						onChange={(e) => setAnswer(q.key, e.target.value)}
						placeholder={q.placeholder || ""}
					/>
				);
		}
	};

	const isLastStep = stepIndex === totalSteps - 1;

	return (
		<div className={styles.onboarding}>
			<div className={styles.container}>
				<div className={styles.header}>
					<h1 className={styles.title}>Onboarding</h1>
					<p className={styles.subtitle}>
						Wypełnij poniższe sekcje, abyśmy mogli dopasować działania do
						Twojego profilu.
					</p>
				</div>

				<div className={styles.progress}>
					<div className={styles.progress__bar}>
						<div
							className={styles.progress__fill}
							style={{
								width: `${((stepIndex + 1) / totalSteps) * 100}%`,
							}}
						/>
					</div>
					<div className={styles.progress__steps}>
						<span className={styles.progress__step}>
							{stepIndex + 1} / {totalSteps}
						</span>
					</div>
				</div>

				{currentSection && (
					<div className={styles.form}>
						<div className={styles.step}>
							<h2 className={styles.step__title}>
								{renderIcon(currentSection.icon)}
								{currentSection.title}
							</h2>
							{currentSection.description && (
								<p className={styles.step__description}>
									{currentSection.description}
								</p>
							)}

							{currentSection.questions.map((q) => (
								<div key={q.id} className={styles.form__field}>
									<label className={styles.form__label}>
										{q.label} {q.isRequired && "*"}
									</label>
									{renderQuestion(q)}
									{q.helpText && (
										<span className={styles.form__help}>{q.helpText}</span>
									)}
								</div>
							))}
						</div>

						<div className={styles.actions}>
							{stepIndex > 0 ? (
								<button
									type="button"
									className={styles.btnSecondary}
									onClick={() => setStepIndex((prev) => prev - 1)}
									disabled={isSubmitting}
								>
									<ArrowLeft size={15} />
									Wstecz
								</button>
							) : (
								<span />
							)}

							{!isLastStep ? (
								<button
									type="button"
									className={styles.btnPrimary}
									onClick={() => setStepIndex((prev) => prev + 1)}
									disabled={!isCurrentStepValid || isSubmitting}
								>
									Dalej
									<ArrowRight size={15} />
								</button>
							) : (
								<button
									type="button"
									className={styles.btnPrimary}
									onClick={handleSubmit}
									disabled={!isCurrentStepValid || isSubmitting}
								>
									{isSubmitting ? "Zapisywanie…" : "Zakończ onboarding"}
									<CheckCircle size={15} />
								</button>
							)}
						</div>
					</div>
				)}
			</div>
		</div>
	);
}
