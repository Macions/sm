import React, { useState } from "react";
import { X } from "lucide-react";
import styles from "../../Admin.module.css";
import {
	parseEvaluationOptions,
	type EvaluationSurveyAdmin,
} from "../../types/admin.types";

export function SurveyPreviewModal({
	survey,
	onClose,
}: {
	survey: EvaluationSurveyAdmin;
	onClose: () => void;
}) {
	const [answers, setAnswers] = useState<Record<number, unknown>>({});
	const activeQuestions = (survey.questions || []).filter((q) => q.is_active);

	return (
		<div className={styles.modalBackdrop} onClick={onClose}>
			<div
				className={styles.modalCard}
				style={{ maxWidth: 680 }}
				onClick={(e) => e.stopPropagation()}
			>
				<div className={styles.modalCard__header}>
					<div>
						<h3 className={styles.modalCard__title}>Podgląd: {survey.title}</h3>
						<p className={styles.itemCard__sub} style={{ margin: 0 }}>
							Widok testowy — odpowiedzi nie są zapisywane w bazie
						</p>
					</div>
					<button type="button" className={styles.iconBtn} onClick={onClose}>
						<X size={16} />
					</button>
				</div>

				<div className={styles.modalCard__body}>
					{activeQuestions.length === 0 ? (
						<div className={styles.stateBox}>Brak włączonych pytań.</div>
					) : (
						activeQuestions.map((q) => {
							const opts = parseEvaluationOptions(q.options);
							const val = answers[q.id];
							return (
								<div key={q.id} className={styles.field}>
									<label>
										{q.prompt} {q.is_required && "*"}
									</label>

									{q.type === "TEXTAREA" && (
										<textarea
											className={styles.textarea}
											rows={3}
											placeholder={opts.placeholder || "Wpisz odpowiedź…"}
											value={String(val ?? "")}
											onChange={(e) =>
												setAnswers((p) => ({ ...p, [q.id]: e.target.value }))
											}
										/>
									)}

									{(q.type === "TEXT" ||
										q.type === "NUMBER" ||
										q.type === "DATE") && (
										<input
											type={
												q.type === "NUMBER"
													? "number"
													: q.type === "DATE"
														? "date"
														: "text"
											}
											className={styles.input}
											placeholder={opts.placeholder || "Wpisz odpowiedź…"}
											value={String(val ?? "")}
											onChange={(e) =>
												setAnswers((p) => ({ ...p, [q.id]: e.target.value }))
											}
										/>
									)}

									{q.type === "BOOLEAN" && (
										<label
											style={{
												display: "flex",
												gap: 8,
												alignItems: "center",
												fontSize: 13,
											}}
										>
											<input
												type="checkbox"
												checked={Boolean(val)}
												onChange={(e) =>
													setAnswers((p) => ({
														...p,
														[q.id]: e.target.checked,
													}))
												}
											/>
											<span>{opts.placeholder || "Tak / potwierdzam"}</span>
										</label>
									)}

									{q.type === "SINGLE_CHOICE" && (
										<div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
											{(opts.choices || []).map((choice) => (
												<button
													key={choice}
													type="button"
													className={`${styles.btn} ${
														val === choice
															? styles["btn--primary"]
															: styles["btn--secondary"]
													}`}
													onClick={() =>
														setAnswers((p) => ({ ...p, [q.id]: choice }))
													}
												>
													{choice}
												</button>
											))}
										</div>
									)}

									{q.type === "MULTIPLE_CHOICE" && (
										<div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
											{(opts.choices || []).map((choice) => {
												const arr: string[] = Array.isArray(val) ? val : [];
												const selected = arr.includes(choice);
												return (
													<button
														key={choice}
														type="button"
														className={`${styles.btn} ${
															selected
																? styles["btn--primary"]
																: styles["btn--secondary"]
														}`}
														onClick={() =>
															setAnswers((p) => {
																const curr: string[] = Array.isArray(p[q.id])
																	? (p[q.id] as string[])
																	: [];
																return {
																	...p,
																	[q.id]: selected
																		? curr.filter((x) => x !== choice)
																		: [...curr, choice],
																};
															})
														}
													>
														{choice}
													</button>
												);
											})}
										</div>
									)}

									{q.type === "SCALE" && (
										<div>
											<div
												style={{ display: "flex", gap: 6, flexWrap: "wrap" }}
											>
												{Array.from(
													{
														length:
															Math.floor(
																((opts.max ?? 5) - (opts.min ?? 1)) /
																	(opts.step ?? 1),
															) + 1,
													},
													(_, idx) => (opts.min ?? 1) + idx * (opts.step ?? 1),
												).map((num) => (
													<button
														key={num}
														type="button"
														className={`${styles.btn} ${
															Number(val) === num
																? styles["btn--primary"]
																: styles["btn--secondary"]
														}`}
														onClick={() =>
															setAnswers((p) => ({ ...p, [q.id]: num }))
														}
													>
														{num}
													</button>
												))}
											</div>
											{(opts.minLabel || opts.maxLabel) && (
												<div
													style={{
														display: "flex",
														justifyContent: "space-between",
														fontSize: 12,
														color: "var(--text-muted)",
														marginTop: 4,
													}}
												>
													<span>{opts.minLabel || ""}</span>
													<span>{opts.maxLabel || ""}</span>
												</div>
											)}
										</div>
									)}

									{q.help_text && (
										<span className={styles.itemCard__sub}>{q.help_text}</span>
									)}
								</div>
							);
						})
					)}
				</div>

				<div className={styles.modalCard__footer}>
					<button
						type="button"
						className={`${styles.btn} ${styles["btn--primary"]}`}
						onClick={onClose}
					>
						Zamknij podgląd
					</button>
				</div>
			</div>
		</div>
	);
}
