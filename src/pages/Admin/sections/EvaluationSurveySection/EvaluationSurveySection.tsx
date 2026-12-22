import React, { useState, useEffect, useCallback, useMemo } from "react";
import toast from "react-hot-toast";
import {
	Plus,
	Edit,
	Trash2,
	RefreshCw,
	Power,
	ArrowUp,
	ArrowDown,
	Eye,
	Play,
	CheckSquare,
	Square,
} from "lucide-react";
import { logger } from "@/utils/logger";
import styles from "../../Admin.module.css";
import { SectionLoader } from "../../components/SectionLoader";
import {
	parseEvaluationOptions,
	type AdminSectionProps,
	type EvaluationQuestionAdmin,
	type EvaluationQuestionOptions,
	type EvaluationQuestionType,
	type EvaluationSurveyAdmin,
} from "../../types/admin.types";
import { SurveyFormModal, type SurveyFormSubmitData } from "./SurveyFormModal";
import { SurveyQuestionModal } from "./SurveyQuestionModal";
import { SurveyPreviewModal } from "./SurveyPreviewModal";
import { SurveyResponsesModal } from "./SurveyResponsesModal";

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

const EXEMPT_SURVEY_EMAILS = new Set(["admin@silamlodych.pl"]);

export function isExemptFromEvaluationSurvey(email?: string | null): boolean {
	return EXEMPT_SURVEY_EMAILS.has((email ?? "").trim().toLowerCase());
}

const getAuthHeaders = (json = false): HeadersInit => {
	const token = localStorage.getItem("accessToken");
	return {
		Authorization: `Bearer ${token}`,
		...(json ? { "Content-Type": "application/json" } : {}),
	};
};

export function EvaluationSurveySection({
	isOpen,
	onLoaded,
	canManage = false,
}: AdminSectionProps) {
	const [surveys, setSurveys] = useState<EvaluationSurveyAdmin[]>([]);
	const [selectedSurveyId, setSelectedSurveyId] = useState<number | null>(null);
	const [checkedSurveyIds, setCheckedSurveyIds] = useState<number[]>([]);
	const [loading, setLoading] = useState(false);
	const [hasFetched, setHasFetched] = useState(false);
	const [bulkBusy, setBulkBusy] = useState(false);

	const [surveyModalState, setSurveyModalState] = useState<{
		open: boolean;
		mode: "create" | "edit";
		survey: EvaluationSurveyAdmin | null;
	}>({ open: false, mode: "edit", survey: null });

	const [questionModalState, setQuestionModalState] = useState<{
		open: boolean;
		editing: EvaluationQuestionAdmin | null;
	}>({ open: false, editing: null });

	const [previewSurvey, setPreviewSurvey] =
		useState<EvaluationSurveyAdmin | null>(null);
	const [responsesSurvey, setResponsesSurvey] =
		useState<EvaluationSurveyAdmin | null>(null);

	const fetchSurveys = useCallback(async () => {
		try {
			setLoading(true);
			const res = await fetch("/api/onboarding/admin/surveys", {
				headers: getAuthHeaders(),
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
			setCheckedSurveyIds((prev) =>
				prev.filter((id) => normalized.some((s) => s.id === id)),
			);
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

	const activeSurvey = useMemo(
		() => surveys.find((s) => s.id === selectedSurveyId) ?? surveys[0] ?? null,
		[surveys, selectedSurveyId],
	);

	const questionsList = useMemo(
		() => activeSurvey?.questions ?? [],
		[activeSurvey],
	);

	const toggleSurveyChecked = (surveyId: number) => {
		setCheckedSurveyIds((prev) =>
			prev.includes(surveyId)
				? prev.filter((id) => id !== surveyId)
				: [...prev, surveyId],
		);
	};

	const toggleSelectAllSurveys = () => {
		if (checkedSurveyIds.length === surveys.length) {
			setCheckedSurveyIds([]);
		} else {
			setCheckedSurveyIds(surveys.map((s) => s.id));
		}
	};

	const handleSubmitSurveyModal = async (payload: SurveyFormSubmitData) => {
		try {
			if (surveyModalState.mode === "create") {
				const res = await fetch("/api/onboarding/admin/surveys", {
					method: "POST",
					headers: getAuthHeaders(true),
					body: JSON.stringify(payload),
				});
				if (!res.ok) {
					const err = await res.json().catch(() => ({}));
					throw new Error(err.error || "Błąd tworzenia ankiety");
				}
				const created = await res.json().catch(() => null);
				const createdId = created?.survey?.id ?? created?.id ?? null;

				if (payload.copyQuestionsFromSurveyId && createdId) {
					const source = surveys.find(
						(s) => s.id === payload.copyQuestionsFromSurveyId,
					);
					if (source?.questions?.length) {
						await Promise.allSettled(
							source.questions.map((q) =>
								fetch(`/api/onboarding/admin/surveys/${createdId}/questions`, {
									method: "POST",
									headers: getAuthHeaders(true),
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
				}

				toast.success("Utworzono nową ankietę");
				if (createdId) setSelectedSurveyId(createdId);
			} else if (surveyModalState.survey) {
				const targetId = surveyModalState.survey.id;
				const res = await fetch(`/api/onboarding/admin/surveys/${targetId}`, {
					method: "PATCH",
					headers: getAuthHeaders(true),
					body: JSON.stringify({
						title: payload.title,
						description: payload.description || null,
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
					throw new Error(err.error || "Błąd zapisu ankiety");
				}
				toast.success("Zapisano ustawienia ankiety");
			}
			await fetchSurveys();
		} catch (e: any) {
			toast.error(e?.message || "Nie udało się zapisać ankiety");
			throw e;
		}
	};

	const handleToggleSurveyActive = async (s: EvaluationSurveyAdmin) => {
		try {
			const res = await fetch(`/api/onboarding/admin/surveys/${s.id}`, {
				method: "PATCH",
				headers: getAuthHeaders(true),
				body: JSON.stringify({ is_active: !s.is_active }),
			});
			if (!res.ok) throw new Error("Błąd zmiany statusu ankiety");
			toast.success(!s.is_active ? "Ankieta włączona" : "Ankieta wyłączona");
			await fetchSurveys();
		} catch {
			toast.error("Nie udało się zmienić statusu ankiety");
		}
	};

	const handleDeleteSurvey = async (s: EvaluationSurveyAdmin) => {
		if (!confirm(`Usunąć ankietę "${s.title}" wraz z pytaniami?`)) return;
		try {
			const res = await fetch(`/api/onboarding/admin/surveys/${s.id}`, {
				method: "DELETE",
				headers: getAuthHeaders(),
			});
			if (!res.ok) throw new Error("Błąd usuwania ankiety");
			toast.success("Ankieta usunięta");
			setCheckedSurveyIds((prev) => prev.filter((id) => id !== s.id));
			await fetchSurveys();
		} catch {
			toast.error("Nie udało się usunąć ankiety");
		}
	};

	const handleBulkSurveysActive = async (nextActive: boolean) => {
		if (checkedSurveyIds.length === 0) return;
		try {
			setBulkBusy(true);
			const results = await Promise.allSettled(
				checkedSurveyIds.map((id) =>
					fetch(`/api/onboarding/admin/surveys/${id}`, {
						method: "PATCH",
						headers: getAuthHeaders(true),
						body: JSON.stringify({ is_active: nextActive }),
					}).then((r) => {
						if (!r.ok) throw new Error(String(id));
					}),
				),
			);
			const ok = results.filter((r) => r.status === "fulfilled").length;
			toast.success(
				nextActive
					? `Włączono ankiet: ${ok}/${checkedSurveyIds.length}`
					: `Wyłączono ankiet: ${ok}/${checkedSurveyIds.length}`,
			);
			await fetchSurveys();
		} finally {
			setBulkBusy(false);
		}
	};

	const handleBulkDeleteSurveys = async () => {
		if (checkedSurveyIds.length === 0) return;
		if (
			!confirm(
				`Usunąć zaznaczone ankiety (${checkedSurveyIds.length})? Tej operacji nie można cofnąć.`,
			)
		) {
			return;
		}
		try {
			setBulkBusy(true);
			const results = await Promise.allSettled(
				checkedSurveyIds.map((id) =>
					fetch(`/api/onboarding/admin/surveys/${id}`, {
						method: "DELETE",
						headers: getAuthHeaders(),
					}).then((r) => {
						if (!r.ok) throw new Error(String(id));
					}),
				),
			);
			const ok = results.filter((r) => r.status === "fulfilled").length;
			toast.success(`Usunięto ankiet: ${ok}/${checkedSurveyIds.length}`);
			setCheckedSurveyIds([]);
			await fetchSurveys();
		} finally {
			setBulkBusy(false);
		}
	};

	const handleSaveQuestion = async (payload: {
		prompt: string;
		help_text: string | null;
		type: EvaluationQuestionType;
		is_required: boolean;
		is_active: boolean;
		sort_order: number;
		options: EvaluationQuestionOptions;
	}) => {
		if (!activeSurvey) return;
		if (!payload.prompt.trim()) {
			toast.error("Podaj treść pytania");
			throw new Error("Brak treści pytania");
		}
		if (
			(payload.type === "SINGLE_CHOICE" ||
				payload.type === "MULTIPLE_CHOICE") &&
			(!payload.options.choices || payload.options.choices.length < 2)
		) {
			toast.error("Podaj co najmniej 2 opcje wyboru");
			throw new Error("Za mało opcji");
		}

		const editing = questionModalState.editing;
		const url = editing
			? `/api/onboarding/admin/surveys/questions/${editing.id}`
			: `/api/onboarding/admin/surveys/${activeSurvey.id}/questions`;
		const method = editing ? "PATCH" : "POST";

		const res = await fetch(url, {
			method,
			headers: getAuthHeaders(true),
			body: JSON.stringify(payload),
		});
		if (!res.ok) {
			const err = await res.json().catch(() => ({}));
			const msg = err.error || "Błąd zapisu pytania";
			toast.error(msg);
			throw new Error(msg);
		}
		toast.success(editing ? "Pytanie zaktualizowane" : "Pytanie dodane");
		await fetchSurveys();
	};

	const handleToggleQuestionActive = async (q: EvaluationQuestionAdmin) => {
		try {
			const res = await fetch(
				`/api/onboarding/admin/surveys/questions/${q.id}`,
				{
					method: "PATCH",
					headers: getAuthHeaders(true),
					body: JSON.stringify({ is_active: !q.is_active }),
				},
			);
			if (!res.ok) throw new Error();
			toast.success(!q.is_active ? "Pytanie włączone" : "Pytanie wyłączone");
			await fetchSurveys();
		} catch {
			toast.error("Nie udało się zmienić statusu pytania");
		}
	};

	const handleToggleQuestionRequired = async (q: EvaluationQuestionAdmin) => {
		try {
			const res = await fetch(
				`/api/onboarding/admin/surveys/questions/${q.id}`,
				{
					method: "PATCH",
					headers: getAuthHeaders(true),
					body: JSON.stringify({ is_required: !q.is_required }),
				},
			);
			if (!res.ok) throw new Error();
			toast.success(!q.is_required ? "Pytanie wymagane" : "Pytanie opcjonalne");
			await fetchSurveys();
		} catch {
			toast.error("Nie udało się zmienić wymagalności pytania");
		}
	};

	const handleMoveQuestion = async (
		index: number,
		direction: "up" | "down",
	) => {
		if (!activeSurvey) return;
		const list = [...questionsList];
		const targetIndex = direction === "up" ? index - 1 : index + 1;
		if (targetIndex < 0 || targetIndex >= list.length) return;

		const current = list[index];
		const swapWith = list[targetIndex];
		try {
			const headers = getAuthHeaders(true);
			const [r1, r2] = await Promise.all([
				fetch(`/api/onboarding/admin/surveys/questions/${current.id}`, {
					method: "PATCH",
					headers,
					body: JSON.stringify({ sort_order: swapWith.sort_order }),
				}),
				fetch(`/api/onboarding/admin/surveys/questions/${swapWith.id}`, {
					method: "PATCH",
					headers,
					body: JSON.stringify({ sort_order: current.sort_order }),
				}),
			]);
			if (!r1.ok || !r2.ok) throw new Error();
			toast.success("Kolejność pytań zaktualizowana");
			await fetchSurveys();
		} catch {
			toast.error("Nie udało się zmienić kolejności pytań");
		}
	};

	const handleDeleteQuestion = async (q: EvaluationQuestionAdmin) => {
		if (!confirm(`Usunąć pytanie "${q.prompt}"?`)) return;
		try {
			const res = await fetch(
				`/api/onboarding/admin/surveys/questions/${q.id}`,
				{
					method: "DELETE",
					headers: getAuthHeaders(),
				},
			);
			if (!res.ok) throw new Error();
			toast.success("Pytanie usunięte");
			await fetchSurveys();
		} catch {
			toast.error("Nie udało się usunąć pytania");
		}
	};

	if (loading && !hasFetched)
		return <SectionLoader text="Ładowanie ankiet ewaluacyjnych..." />;

	const activeSurveysCount = surveys.filter((s) => s.is_active).length;
	const enabledQuestionsCount = questionsList.filter((q) => q.is_active).length;
	const nextQuestionOrder =
		questionsList.reduce((max, q) => Math.max(max, q.sort_order), 0) + 1;

	return (
		<>
			<div className={styles.accordion__toolbar}>
				<div
					style={{
						display: "flex",
						alignItems: "center",
						gap: 10,
						flexWrap: "wrap",
					}}
				>
					<span className={styles.accordion__desc}>
						Ankiet: <strong>{surveys.length}</strong> • Aktywnych:{" "}
						<strong>{activeSurveysCount}</strong> • Pytań w wybranej:{" "}
						<strong>{questionsList.length}</strong> (wł.{" "}
						<strong>{enabledQuestionsCount}</strong>)
					</span>
				</div>

				<div className={styles.accordion__toolbarRight}>
					<button
						type="button"
						className={styles.iconBtn}
						onClick={fetchSurveys}
						disabled={loading || bulkBusy}
						title="Odśwież"
					>
						<RefreshCw size={15} className={loading ? styles.spinning : ""} />
					</button>
					{canManage && (
						<button
							type="button"
							className={`${styles.btn} ${styles["btn--primary"]}`}
							onClick={() =>
								setSurveyModalState({
									open: true,
									mode: "create",
									survey: null,
								})
							}
						>
							<Plus size={16} />
							Nowa ankieta
						</button>
					)}
				</div>
			</div>

			{/* Lista ankiet z obsługą wielu aktywnych i akcji zbiorczych */}
			{surveys.length > 0 && (
				<div
					className={styles.itemCard}
					style={{ marginBottom: 12, padding: 12 }}
				>
					<div
						style={{
							display: "flex",
							justifyContent: "space-between",
							alignItems: "center",
							gap: 8,
							flexWrap: "wrap",
							marginBottom: 10,
						}}
					>
						<button
							type="button"
							className={`${styles.btn} ${styles["btn--secondary"]}`}
							style={{ padding: "5px 10px", fontSize: 12 }}
							onClick={toggleSelectAllSurveys}
						>
							{checkedSurveyIds.length === surveys.length ? (
								<CheckSquare size={14} />
							) : (
								<Square size={14} />
							)}
							{checkedSurveyIds.length === surveys.length
								? "Odznacz wszystkie"
								: "Zaznacz wszystkie"}
						</button>

						{canManage && checkedSurveyIds.length > 0 && (
							<div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
								<button
									type="button"
									className={`${styles.btn} ${styles["btn--secondary"]}`}
									style={{ padding: "5px 10px", fontSize: 12 }}
									disabled={bulkBusy}
									onClick={() => handleBulkSurveysActive(true)}
								>
									Włącz ({checkedSurveyIds.length})
								</button>
								<button
									type="button"
									className={`${styles.btn} ${styles["btn--secondary"]}`}
									style={{ padding: "5px 10px", fontSize: 12 }}
									disabled={bulkBusy}
									onClick={() => handleBulkSurveysActive(false)}
								>
									Wyłącz ({checkedSurveyIds.length})
								</button>
								<button
									type="button"
									className={`${styles.btn} ${styles["btn--danger"]}`}
									style={{ padding: "5px 10px", fontSize: 12 }}
									disabled={bulkBusy}
									onClick={handleBulkDeleteSurveys}
								>
									Usuń ({checkedSurveyIds.length})
								</button>
							</div>
						)}
					</div>

					<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
						{surveys.map((s) => {
							const isSelected = activeSurvey?.id === s.id;
							const isChecked = checkedSurveyIds.includes(s.id);
							return (
								<div
									key={s.id}
									className={styles.itemCard}
									style={{
										borderColor: isSelected
											? "var(--primary, #4f46e5)"
											: undefined,
										background: isSelected ? "var(--bg-subtle)" : undefined,
									}}
								>
									<div className={styles.itemCard__top}>
										<div
											style={{
												display: "flex",
												alignItems: "center",
												gap: 10,
												flexWrap: "wrap",
												minWidth: 0,
											}}
										>
											{canManage && (
												<input
													type="checkbox"
													checked={isChecked}
													onChange={() => toggleSurveyChecked(s.id)}
													aria-label={`Zaznacz ankietę ${s.title}`}
												/>
											)}
											<button
												type="button"
												className={`${styles.btn} ${
													isSelected
														? styles["btn--primary"]
														: styles["btn--secondary"]
												}`}
												style={{ padding: "4px 10px", fontSize: 12 }}
												onClick={() => setSelectedSurveyId(s.id)}
											>
												{isSelected ? "Edytowana" : "Wybierz"}
											</button>
											<strong style={{ fontSize: 14 }}>{s.title}</strong>
											<span
												className={`${styles.badge} ${
													s.is_active
														? styles["badge--success"]
														: styles["badge--danger"]
												}`}
											>
												{s.is_active ? "Aktywna" : "Wyłączona"}
											</span>
											<span className={styles.tag}>
												Pytań: {s.questions?.length ?? 0}
											</span>
										</div>

										<div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
											<button
												type="button"
												className={styles.iconBtn}
												onClick={() => setPreviewSurvey(s)}
												title="Podgląd"
											>
												<Play size={14} />
											</button>
											{canManage && (
												<>
													<button
														type="button"
														className={styles.iconBtn}
														onClick={() => setResponsesSurvey(s)}
														title="Odpowiedzi"
													>
														<Eye size={14} />
													</button>
													<button
														type="button"
														className={styles.iconBtn}
														onClick={() => handleToggleSurveyActive(s)}
														title={s.is_active ? "Wyłącz" : "Włącz"}
													>
														<Power size={14} />
													</button>
													<button
														type="button"
														className={styles.iconBtn}
														onClick={() =>
															setSurveyModalState({
																open: true,
																mode: "edit",
																survey: s,
															})
														}
														title="Ustawienia"
													>
														<Edit size={14} />
													</button>
													<button
														type="button"
														className={`${styles.iconBtn} ${styles["iconBtn--danger"]}`}
														onClick={() => handleDeleteSurvey(s)}
														title="Usuń ankietę"
													>
														<Trash2 size={14} />
													</button>
												</>
											)}
										</div>
									</div>
								</div>
							);
						})}
					</div>
				</div>
			)}

			{/* Szczegóły i pytania wybranej ankiety */}
			{!activeSurvey ? (
				<div className={styles.stateBox}>
					Brak ankiet ewaluacyjnych w bazie.
				</div>
			) : (
				<div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
					<div className={styles.itemCard}>
						<div className={styles.itemCard__top}>
							<div>
								<div
									style={{
										display: "flex",
										alignItems: "center",
										gap: 8,
										flexWrap: "wrap",
									}}
								>
									<h3 className={styles.itemCard__title}>
										{activeSurvey.title}
									</h3>
									<span className={styles.tag}>
										{activeSurvey.allow_skip
											? `Pomijanie: ${activeSurvey.skip_snooze_mins} min${
													activeSurvey.max_skips !== null
														? ` (max ${activeSurvey.max_skips})`
														: ""
												}`
											: "Bez pomijania"}
									</span>
								</div>
								{activeSurvey.description && (
									<p className={styles.itemCard__sub}>
										{activeSurvey.description}
									</p>
								)}
							</div>
							{canManage && (
								<button
									type="button"
									className={`${styles.btn} ${styles["btn--primary"]}`}
									onClick={() =>
										setQuestionModalState({ open: true, editing: null })
									}
								>
									<Plus size={16} />
									Dodaj pytanie
								</button>
							)}
						</div>
					</div>

					{questionsList.length === 0 ? (
						<div className={styles.stateBox}>
							Brak pytań w tej ankiecie. Kliknij „Dodaj pytanie”.
						</div>
					) : (
						<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
							{questionsList.map((q, idx) => {
								const opts = parseEvaluationOptions(q.options);
								return (
									<div
										key={q.id}
										className={styles.itemCard}
										style={{ opacity: q.is_active ? 1 : 0.65 }}
									>
										<div className={styles.itemCard__top}>
											<div style={{ minWidth: 0 }}>
												<div
													style={{
														display: "flex",
														alignItems: "center",
														gap: 8,
														flexWrap: "wrap",
													}}
												>
													<strong>
														#{q.sort_order} {q.prompt}
													</strong>
													<span className={styles.tag}>
														{EVALUATION_TYPE_LABELS[q.type] ?? q.type}
													</span>
													<span
														className={`${styles.badge} ${
															q.is_active
																? styles["badge--success"]
																: styles["badge--danger"]
														}`}
													>
														{q.is_active ? "Włączone" : "Wyłączone"}
													</span>
													{q.is_required && (
														<span
															className={`${styles.badge} ${styles["badge--warning"]}`}
														>
															Wymagane
														</span>
													)}
												</div>
												{q.help_text && (
													<div className={styles.itemCard__sub}>
														{q.help_text}
													</div>
												)}
												{Array.isArray(opts.choices) &&
													opts.choices.length > 0 && (
														<div
															style={{
																fontSize: 12,
																color: "var(--text-muted)",
																marginTop: 4,
															}}
														>
															Opcje: {opts.choices.join(", ")}
														</div>
													)}
											</div>
											{canManage && (
												<div
													style={{ display: "flex", gap: 6, flexWrap: "wrap" }}
												>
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
														disabled={idx === questionsList.length - 1}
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
													<button
														type="button"
														className={styles.iconBtn}
														onClick={() => handleToggleQuestionActive(q)}
													>
														<Power size={14} />
													</button>
													<button
														type="button"
														className={styles.iconBtn}
														onClick={() =>
															setQuestionModalState({
																open: true,
																editing: q,
															})
														}
													>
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

			{surveyModalState.open && (
				<SurveyFormModal
					mode={surveyModalState.mode}
					initialSurvey={surveyModalState.survey}
					surveys={surveys}
					onClose={() =>
						setSurveyModalState({ open: false, mode: "edit", survey: null })
					}
					onSubmit={handleSubmitSurveyModal}
				/>
			)}

			{questionModalState.open && activeSurvey && (
				<SurveyQuestionModal
					editingQuestion={questionModalState.editing}
					nextSortOrder={nextQuestionOrder}
					onClose={() => setQuestionModalState({ open: false, editing: null })}
					onSubmit={handleSaveQuestion}
				/>
			)}

			{previewSurvey && (
				<SurveyPreviewModal
					survey={previewSurvey}
					onClose={() => setPreviewSurvey(null)}
				/>
			)}

			{responsesSurvey && (
				<SurveyResponsesModal
					survey={responsesSurvey}
					onClose={() => setResponsesSurvey(null)}
				/>
			)}
		</>
	);
}
