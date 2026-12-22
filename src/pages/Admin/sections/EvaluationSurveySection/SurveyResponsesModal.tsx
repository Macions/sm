import React, { useState, useEffect, useMemo } from "react";
import { X, Download, ChevronDown, ChevronRight } from "lucide-react";
import toast from "react-hot-toast";
import styles from "../../Admin.module.css";
import { SectionLoader } from "../../components/SectionLoader";
import { logger } from "@/utils/logger";
import type {
	EvaluationQuestionAdmin,
	EvaluationQuestionType,
	EvaluationSurveyAdmin,
} from "../../types/admin.types";

type ResponsesTab = "SUMMARY" | "BY_QUESTION" | "BY_PERSON";

interface SurveyAnswerItem {
	question_id: number;
	prompt?: string;
	question_type?: EvaluationQuestionType;
	value: unknown;
}

interface SurveySubmissionAdmin {
	id: number | string;
	submitted_at?: string;
	created_at?: string;
	status?: string;
	answers: SurveyAnswerItem[];
}

const isEmptyAnswerValue = (value: unknown): boolean =>
	value === null ||
	value === undefined ||
	value === "" ||
	(Array.isArray(value) && value.length === 0);

const formatAnswerValue = (value: unknown): string => {
	if (isEmptyAnswerValue(value)) return "—";
	if (typeof value === "boolean") return value ? "Tak" : "Nie";
	if (Array.isArray(value)) return value.join(", ");
	if (typeof value === "object") return JSON.stringify(value);
	return String(value);
};

const getAnonymousRespondentLabel = (
	sub: SurveySubmissionAdmin,
	questions: EvaluationQuestionAdmin[],
	index: number,
): string => {
	const nameQuestion =
		questions.find((q) => /imi[eę]\s*(i|oraz)?\s*nazwisko/i.test(q.prompt)) ??
		questions.find((q) => q.type === "TEXT" && q.sort_order <= 2);

	if (nameQuestion) {
		const ans = (sub.answers || []).find(
			(a) => a.question_id === nameQuestion.id,
		);
		const raw = formatAnswerValue(ans?.value).trim();
		if (raw && raw !== "—") return raw;
	}

	return `Anonim #${index + 1}`;
};

export function SurveyResponsesModal({
	survey,
	onClose,
}: {
	survey: EvaluationSurveyAdmin;
	onClose: () => void;
}) {
	const [loading, setLoading] = useState(false);
	const [submissions, setSubmissions] = useState<SurveySubmissionAdmin[]>([]);
	const [tab, setTab] = useState<ResponsesTab>("SUMMARY");
	const [search, setSearch] = useState("");
	const [selectedQuestionId, setSelectedQuestionId] = useState<number | "ALL">(
		"ALL",
	);
	const [expandedUserIds, setExpandedUserIds] = useState<
		Record<string, boolean>
	>({});
	const [expandedSummaryQuestionIds, setExpandedSummaryQuestionIds] = useState<
		Record<number, boolean>
	>({});

	const questionsList = useMemo(
		() =>
			[...(survey.questions || [])].sort((a, b) => a.sort_order - b.sort_order),
		[survey.questions],
	);

	useEffect(() => {
		let cancelled = false;
		(async () => {
			try {
				setLoading(true);
				const token = localStorage.getItem("accessToken");
				const res = await fetch(
					`/api/onboarding/admin/surveys/${survey.id}/responses`,
					{
						headers: { Authorization: `Bearer ${token}` },
					},
				);
				if (!res.ok) {
					throw new Error("Brak endpointu odpowiedzi lub błąd pobierania");
				}
				const data = await res.json();
				const list: SurveySubmissionAdmin[] = Array.isArray(data?.responses)
					? data.responses
					: Array.isArray(data?.submissions)
						? data.submissions
						: Array.isArray(data)
							? data
							: [];
				if (!cancelled) {
					setSubmissions(list);
					setExpandedUserIds({});
					setExpandedSummaryQuestionIds({});
				}
			} catch (e: any) {
				if (!cancelled) {
					logger.error(e);
					toast.error(e?.message || "Nie udało się pobrać odpowiedzi");
					setSubmissions([]);
				}
			} finally {
				if (!cancelled) setLoading(false);
			}
		})();
		return () => {
			cancelled = true;
		};
	}, [survey.id]);

	const labeledSubmissions = useMemo(
		() =>
			submissions.map((sub, idx) => ({
				sub,
				key: String(sub.id),
				respondentLabel: getAnonymousRespondentLabel(sub, questionsList, idx),
			})),
		[submissions, questionsList],
	);

	const questionSummaries = useMemo(() => {
		const totalSubmissions = labeledSubmissions.length;
		return questionsList.map((q) => {
			const entries: Array<{
				subId: string | number;
				respondentLabel: string;
				submittedAt?: string;
				value: unknown;
			}> = [];

			for (const { sub, respondentLabel } of labeledSubmissions) {
				const found = (sub.answers || []).find((a) => a.question_id === q.id);
				if (found && !isEmptyAnswerValue(found.value)) {
					entries.push({
						subId: sub.id,
						respondentLabel,
						submittedAt: sub.submitted_at || sub.created_at,
						value: found.value,
					});
				}
			}

			const answeredCount = entries.length;
			let avg: number | null = null;
			const distribution: Array<{ label: string; count: number; pct: number }> =
				[];

			if (q.type === "SCALE" || q.type === "NUMBER") {
				const nums = entries
					.map((e) => Number(e.value))
					.filter((n) => !Number.isNaN(n));
				if (nums.length > 0) {
					avg = nums.reduce((acc, n) => acc + n, 0) / nums.length;
					const counts = new Map<number, number>();
					for (const n of nums) counts.set(n, (counts.get(n) || 0) + 1);
					for (const k of Array.from(counts.keys()).sort((a, b) => a - b)) {
						const c = counts.get(k) || 0;
						distribution.push({
							label: String(k),
							count: c,
							pct: Math.round((c / nums.length) * 100),
						});
					}
				}
			} else if (q.type === "BOOLEAN") {
				let yes = 0;
				let no = 0;
				for (const e of entries) {
					if (e.value === true || String(e.value).toLowerCase() === "true")
						yes++;
					else no++;
				}
				if (answeredCount > 0) {
					distribution.push(
						{
							label: "Tak",
							count: yes,
							pct: Math.round((yes / answeredCount) * 100),
						},
						{
							label: "Nie",
							count: no,
							pct: Math.round((no / answeredCount) * 100),
						},
					);
				}
			} else if (q.type === "SINGLE_CHOICE" || q.type === "MULTIPLE_CHOICE") {
				const counts = new Map<string, number>();
				for (const e of entries) {
					const vals = Array.isArray(e.value)
						? e.value.map(String)
						: [String(e.value)];
					for (const v of vals) counts.set(v, (counts.get(v) || 0) + 1);
				}
				const denom =
					q.type === "SINGLE_CHOICE"
						? Math.max(1, answeredCount)
						: Math.max(1, totalSubmissions);
				for (const [label, count] of Array.from(counts.entries()).sort(
					(a, b) => b[1] - a[1],
				)) {
					distribution.push({
						label,
						count,
						pct: Math.round((count / denom) * 100),
					});
				}
			}

			return {
				question: q,
				answeredCount,
				totalSubmissions,
				avg,
				distribution,
				entries,
			};
		});
	}, [questionsList, labeledSubmissions]);

	const byQuestionRows = useMemo(() => {
		const term = search.trim().toLowerCase();
		const rows: Array<{
			key: string;
			questionId: number;
			prompt: string;
			respondentLabel: string;
			submittedAt?: string;
			valueText: string;
			isEmpty: boolean;
		}> = [];

		for (const { sub, respondentLabel } of labeledSubmissions) {
			const dateStr = sub.submitted_at || sub.created_at;
			for (const q of questionsList) {
				if (selectedQuestionId !== "ALL" && q.id !== selectedQuestionId)
					continue;
				const ans = (sub.answers || []).find((a) => a.question_id === q.id);
				const val = ans?.value;
				const empty = isEmptyAnswerValue(val);
				const valueText = formatAnswerValue(val);

				if (term) {
					const match =
						respondentLabel.toLowerCase().includes(term) ||
						q.prompt.toLowerCase().includes(term) ||
						valueText.toLowerCase().includes(term);
					if (!match) continue;
				}

				rows.push({
					key: `${sub.id}-${q.id}`,
					questionId: q.id,
					prompt: q.prompt,
					respondentLabel,
					submittedAt: dateStr,
					valueText,
					isEmpty: empty,
				});
			}
		}
		return rows;
	}, [labeledSubmissions, questionsList, selectedQuestionId, search]);

	const filteredSubmissions = useMemo(() => {
		const term = search.trim().toLowerCase();
		if (!term) return labeledSubmissions;
		return labeledSubmissions.filter(({ sub, respondentLabel }) => {
			if (respondentLabel.toLowerCase().includes(term)) return true;
			return (sub.answers || []).some((a) =>
				formatAnswerValue(a.value).toLowerCase().includes(term),
			);
		});
	}, [labeledSubmissions, search]);

	const setAllUsersExpanded = (open: boolean) => {
		const next: Record<string, boolean> = {};
		for (const item of filteredSubmissions) next[item.key] = open;
		setExpandedUserIds(next);
	};

	const handleExportCsv = () => {
		if (labeledSubmissions.length === 0) return;
		const escapeCsv = (v: unknown) =>
			`"${String(v ?? "").replaceAll('"', '""')}"`;

		const headers = [
			"Podpis (z formularza)",
			"Data wysłania",
			...questionsList.map((q) => `#${q.sort_order} ${q.prompt}`),
		];

		const rows = labeledSubmissions.map(({ sub, respondentLabel }) => {
			const answerMap = new Map<number, unknown>(
				(sub.answers || []).map((a) => [a.question_id, a.value]),
			);
			return [
				respondentLabel,
				sub.submitted_at || sub.created_at || "",
				...questionsList.map((q) => formatAnswerValue(answerMap.get(q.id))),
			];
		});

		const csv = [headers, ...rows]
			.map((row) => row.map(escapeCsv).join(";"))
			.join("\n");

		const blob = new Blob(["\uFEFF" + csv], {
			type: "text/csv;charset=utf-8;",
		});
		const url = URL.createObjectURL(blob);
		const a = document.createElement("a");
		a.href = url;
		a.download = `ankieta-${survey.id}-odpowiedzi.csv`;
		a.click();
		URL.revokeObjectURL(url);
	};

	return (
		<div className={styles.modalBackdrop} onClick={onClose}>
			<div
				className={`${styles.modalCard} ${styles["modalCard--responses"]}`}
				onClick={(e) => e.stopPropagation()}
			>
				<div className={styles.modalCard__header}>
					<div>
						<h3 className={styles.modalCard__title}>
							Odpowiedzi — {survey.title}
						</h3>
						<div className={styles.itemCard__sub}>
							Wypełnień: <strong>{submissions.length}</strong> • Pytań:{" "}
							<strong>{questionsList.length}</strong> • Podpis wyłącznie z pola
							imię i nazwisko
						</div>
					</div>
					<div className={styles.modalCard__headerActions}>
						<button
							type="button"
							className={`${styles.btn} ${styles["btn--secondary"]}`}
							onClick={handleExportCsv}
							disabled={submissions.length === 0}
						>
							<Download size={14} />
							CSV
						</button>
						<button type="button" className={styles.iconBtn} onClick={onClose}>
							<X size={16} />
						</button>
					</div>
				</div>

				<div className={styles.modalCard__body}>
					<div className={styles.responsesTabs}>
						<button
							type="button"
							className={`${styles.responsesTabBtn} ${
								tab === "SUMMARY" ? styles["responsesTabBtn--active"] : ""
							}`}
							onClick={() => setTab("SUMMARY")}
						>
							Zbiorcze (statystyki)
						</button>
						<button
							type="button"
							className={`${styles.responsesTabBtn} ${
								tab === "BY_QUESTION" ? styles["responsesTabBtn--active"] : ""
							}`}
							onClick={() => setTab("BY_QUESTION")}
						>
							Pojedyncze (po pytaniu)
						</button>
						<button
							type="button"
							className={`${styles.responsesTabBtn} ${
								tab === "BY_PERSON" ? styles["responsesTabBtn--active"] : ""
							}`}
							onClick={() => setTab("BY_PERSON")}
						>
							Po osobie ({submissions.length})
						</button>
					</div>

					<div className={styles.responsesToolbar}>
						<input
							className={`${styles.input} ${styles.responsesToolbar__search}`}
							placeholder={
								tab === "SUMMARY"
									? "Filtruj pytania..."
									: "Szukaj po podpisie z formularza, pytaniu lub treści..."
							}
							value={search}
							onChange={(e) => setSearch(e.target.value)}
						/>

						{tab === "BY_QUESTION" && (
							<select
								className={`${styles.select} ${styles.responsesToolbar__select}`}
								value={
									selectedQuestionId === "ALL"
										? "ALL"
										: String(selectedQuestionId)
								}
								onChange={(e) =>
									setSelectedQuestionId(
										e.target.value === "ALL" ? "ALL" : Number(e.target.value),
									)
								}
							>
								<option value="ALL">Wszystkie pytania</option>
								{questionsList.map((q) => (
									<option key={q.id} value={String(q.id)}>
										#{q.sort_order} {q.prompt}
									</option>
								))}
							</select>
						)}

						{tab === "BY_PERSON" && filteredSubmissions.length > 0 && (
							<div style={{ display: "flex", gap: 6 }}>
								<button
									type="button"
									className={`${styles.btn} ${styles["btn--secondary"]}`}
									style={{ padding: "6px 10px", fontSize: 12 }}
									onClick={() => setAllUsersExpanded(true)}
								>
									Rozwiń
								</button>
								<button
									type="button"
									className={`${styles.btn} ${styles["btn--secondary"]}`}
									style={{ padding: "6px 10px", fontSize: 12 }}
									onClick={() => setAllUsersExpanded(false)}
								>
									Zwiń
								</button>
							</div>
						)}
					</div>

					{loading ? (
						<SectionLoader text="Ładowanie odpowiedzi..." />
					) : submissions.length === 0 ? (
						<div className={styles.stateBox}>
							Brak odpowiedzi do wyświetlenia.
						</div>
					) : tab === "SUMMARY" ? (
						<div className={styles.responsesList}>
							{questionSummaries
								.filter((s) => {
									const t = search.trim().toLowerCase();
									if (!t) return true;
									return (
										s.question.prompt.toLowerCase().includes(t) ||
										s.entries.some(
											(e) =>
												formatAnswerValue(e.value).toLowerCase().includes(t) ||
												e.respondentLabel.toLowerCase().includes(t),
										)
									);
								})
								.map((s) => {
									const isOpen = !!expandedSummaryQuestionIds[s.question.id];
									return (
										<div key={s.question.id} className={styles.summaryCard}>
											<div className={styles.summaryCard__top}>
												<div>
													<div className={styles.summaryCard__prompt}>
														#{s.question.sort_order} {s.question.prompt}
													</div>
													<div className={styles.summaryCard__kpi}>
														<span>
															Odpowiedzi:{" "}
															<strong>
																{s.answeredCount}/{s.totalSubmissions}
															</strong>
														</span>
														{s.avg !== null && (
															<span>
																Średnia: <strong>{s.avg.toFixed(2)}</strong>
															</span>
														)}
													</div>
												</div>
												<div style={{ display: "flex", gap: 6 }}>
													<button
														type="button"
														className={`${styles.btn} ${styles["btn--secondary"]}`}
														style={{ padding: "5px 10px", fontSize: 12 }}
														onClick={() => {
															setSelectedQuestionId(s.question.id);
															setTab("BY_QUESTION");
														}}
													>
														Tabela pytania
													</button>
													{s.entries.length > 0 && (
														<button
															type="button"
															className={`${styles.btn} ${styles["btn--secondary"]}`}
															style={{ padding: "5px 10px", fontSize: 12 }}
															onClick={() =>
																setExpandedSummaryQuestionIds((prev) => ({
																	...prev,
																	[s.question.id]: !prev[s.question.id],
																}))
															}
														>
															{isOpen ? "Ukryj wpisy" : "Pokaż wpisy"}
														</button>
													)}
												</div>
											</div>

											{s.distribution.length > 0 && (
												<div
													style={{
														display: "flex",
														flexDirection: "column",
														gap: 6,
													}}
												>
													{s.distribution.map((d) => (
														<div key={d.label} className={styles.distRow}>
															<span className={styles.responseItem__prompt}>
																{d.label}
															</span>
															<div className={styles.distBarTrack}>
																<div
																	className={styles.distBarFill}
																	style={{ width: `${d.pct}%` }}
																/>
															</div>
															<span
																style={{ textAlign: "right", fontSize: 12 }}
															>
																{d.count} ({d.pct}%)
															</span>
														</div>
													))}
												</div>
											)}

											{isOpen && (
												<div className={styles.textSamples}>
													{s.entries.map((e, idx) => (
														<div
															key={`${e.subId}-${idx}`}
															className={styles.responseItem__value}
														>
															<strong>{e.respondentLabel}:</strong>{" "}
															{formatAnswerValue(e.value)}
														</div>
													))}
												</div>
											)}
										</div>
									);
								})}
						</div>
					) : tab === "BY_QUESTION" ? (
						byQuestionRows.length === 0 ? (
							<div className={styles.stateBox}>Brak pasujących odpowiedzi.</div>
						) : (
							<div className={styles.tableWrap}>
								<table className={styles.table}>
									<thead>
										<tr>
											<th>Podpis</th>
											{selectedQuestionId === "ALL" && <th>Pytanie</th>}
											<th>Odpowiedź</th>
											<th>Data</th>
										</tr>
									</thead>
									<tbody>
										{byQuestionRows.map((row) => (
											<tr key={row.key}>
												<td style={{ fontWeight: 600 }}>
													{row.respondentLabel}
												</td>
												{selectedQuestionId === "ALL" && (
													<td style={{ maxWidth: 260 }}>{row.prompt}</td>
												)}
												<td>
													<span
														className={
															row.isEmpty
																? styles["responseItem__value--empty"]
																: undefined
														}
													>
														{row.valueText}
													</span>
												</td>
												<td
													style={{
														whiteSpace: "nowrap",
														color: "var(--text-muted)",
														fontSize: 12,
													}}
												>
													{row.submittedAt
														? new Date(row.submittedAt).toLocaleString("pl-PL")
														: "—"}
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						)
					) : filteredSubmissions.length === 0 ? (
						<div className={styles.stateBox}>Brak pasujących wypełnień.</div>
					) : (
						<div className={styles.responsesList}>
							{filteredSubmissions.map(({ sub, key, respondentLabel }) => {
								const isExpanded = !!expandedUserIds[key];
								const dateRaw = sub.submitted_at || sub.created_at;
								const answeredCount = (sub.answers || []).filter(
									(a) => !isEmptyAnswerValue(a.value),
								).length;

								return (
									<div key={key} className={styles.personAccordion}>
										<button
											type="button"
											className={styles.personAccordion__btn}
											onClick={() =>
												setExpandedUserIds((prev) => ({
													...prev,
													[key]: !prev[key],
												}))
											}
										>
											<span
												style={{
													display: "inline-flex",
													alignItems: "center",
													gap: 8,
													fontWeight: 700,
												}}
											>
												{isExpanded ? (
													<ChevronDown size={15} />
												) : (
													<ChevronRight size={15} />
												)}
												{respondentLabel}
											</span>
											<span className={styles.responseCard__meta}>
												<span className={styles.tag}>
													{answeredCount}/{questionsList.length} odp.
												</span>
												{dateRaw && (
													<span>
														{new Date(dateRaw).toLocaleString("pl-PL")}
													</span>
												)}
											</span>
										</button>

										{isExpanded && (
											<div className={styles.personAccordion__body}>
												{questionsList.map((q) => {
													const ans = (sub.answers || []).find(
														(a) => a.question_id === q.id,
													);
													const val = ans?.value;
													const empty = isEmptyAnswerValue(val);
													return (
														<div key={q.id} className={styles.responseItem}>
															<div className={styles.responseItem__prompt}>
																#{q.sort_order} {q.prompt}
															</div>
															<div
																className={`${styles.responseItem__value} ${
																	empty
																		? styles["responseItem__value--empty"]
																		: ""
																}`}
															>
																{formatAnswerValue(val)}
															</div>
														</div>
													);
												})}
											</div>
										)}
									</div>
								);
							})}
						</div>
					)}
				</div>
			</div>
		</div>
	);
}
