import React, { useState, useEffect } from "react";
import { X, Save } from "lucide-react";
import styles from "../../Admin.module.css";
import type { EvaluationSurveyAdmin } from "../../types/admin.types";

export interface SurveyFormSubmitData {
	title: string;
	description: string;
	is_active: boolean;
	allow_skip: boolean;
	max_skips: number | null;
	skip_snooze_mins: number;
	starts_at: string;
	ends_at: string;
	copyQuestionsFromSurveyId?: number | null;
}

interface Props {
	mode: "create" | "edit";
	initialSurvey?: EvaluationSurveyAdmin | null;
	surveys: EvaluationSurveyAdmin[];
	onClose: () => void;
	onSubmit: (data: SurveyFormSubmitData) => Promise<void>;
}

export function SurveyFormModal({
	mode,
	initialSurvey,
	surveys,
	onClose,
	onSubmit,
}: Props) {
	const [saving, setSaving] = useState(false);
	const [form, setForm] = useState({
		title: "",
		description: "",
		is_active: true,
		allow_skip: true,
		max_skips: "",
		skip_snooze_mins: 20,
		starts_at: "",
		ends_at: "",
		copyQuestionsFromSurveyId: "",
	});

	useEffect(() => {
		if (mode === "edit" && initialSurvey) {
			setForm({
				title: initialSurvey.title,
				description: initialSurvey.description || "",
				is_active: initialSurvey.is_active,
				allow_skip: initialSurvey.allow_skip,
				max_skips:
					initialSurvey.max_skips === null
						? ""
						: String(initialSurvey.max_skips),
				skip_snooze_mins: initialSurvey.skip_snooze_mins || 20,
				starts_at: initialSurvey.starts_at
					? new Date(initialSurvey.starts_at).toISOString().slice(0, 16)
					: "",
				ends_at: initialSurvey.ends_at
					? new Date(initialSurvey.ends_at).toISOString().slice(0, 16)
					: "",
				copyQuestionsFromSurveyId: "",
			});
		} else {
			const now = new Date();
			const monthEnd = new Date(
				now.getFullYear(),
				now.getMonth() + 1,
				0,
				23,
				59,
			);
			setForm({
				title: "",
				description: "",
				is_active: true,
				allow_skip: true,
				max_skips: "",
				skip_snooze_mins: 20,
				starts_at: now.toISOString().slice(0, 16),
				ends_at: monthEnd.toISOString().slice(0, 16),
				copyQuestionsFromSurveyId: surveys[0] ? String(surveys[0].id) : "",
			});
		}
	}, [mode, initialSurvey, surveys]);

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!form.title.trim()) return;
		setSaving(true);
		try {
			await onSubmit({
				title: form.title.trim(),
				description: form.description.trim(),
				is_active: form.is_active,
				allow_skip: form.allow_skip,
				max_skips:
					form.max_skips.trim() === ""
						? null
						: Math.max(0, Number(form.max_skips) || 0),
				skip_snooze_mins: Math.max(1, Number(form.skip_snooze_mins) || 20),
				starts_at: form.starts_at
					? new Date(form.starts_at).toISOString()
					: new Date().toISOString(),
				ends_at: form.ends_at
					? new Date(form.ends_at).toISOString()
					: new Date(Date.now() + 30 * 86400000).toISOString(),
				copyQuestionsFromSurveyId:
					mode === "create" && form.copyQuestionsFromSurveyId
						? Number(form.copyQuestionsFromSurveyId)
						: null,
			});
			onClose();
		} finally {
			setSaving(false);
		}
	};

	return (
		<div className={styles.modalBackdrop} onClick={onClose}>
			<form
				className={styles.modalCard}
				onSubmit={handleSubmit}
				onClick={(e) => e.stopPropagation()}
			>
				<div className={styles.modalCard__header}>
					<h3 className={styles.modalCard__title}>
						{mode === "create"
							? "Nowa ankieta ewaluacyjna"
							: "Ustawienia ankiety ewaluacyjnej"}
					</h3>
					<button type="button" className={styles.iconBtn} onClick={onClose}>
						<X size={16} />
					</button>
				</div>

				<div className={styles.modalCard__body}>
					<div className={styles.field}>
						<label>Nazwa ankiety *</label>
						<input
							className={styles.input}
							required
							placeholder="np. Ewaluacja styczeń 2027"
							value={form.title}
							onChange={(e) => setForm({ ...form, title: e.target.value })}
						/>
					</div>

					{mode === "create" && surveys.length > 0 && (
						<div className={styles.field}>
							<label>Skopiuj pytania z innej ankiety</label>
							<select
								className={styles.select}
								value={form.copyQuestionsFromSurveyId}
								onChange={(e) =>
									setForm({
										...form,
										copyQuestionsFromSurveyId: e.target.value,
									})
								}
							>
								<option value="">Nie kopiuj (pusta ankieta)</option>
								{surveys.map((s) => (
									<option key={s.id} value={String(s.id)}>
										{s.title} ({s.questions?.length || 0} pytań)
									</option>
								))}
							</select>
						</div>
					)}

					<div className={styles.field}>
						<label>Opis</label>
						<textarea
							className={styles.textarea}
							rows={3}
							value={form.description}
							onChange={(e) =>
								setForm({ ...form, description: e.target.value })
							}
						/>
					</div>

					<div
						style={{
							display: "grid",
							gridTemplateColumns: "1fr 1fr",
							gap: 10,
						}}
					>
						<div className={styles.field}>
							<label>Początek</label>
							<input
								type="datetime-local"
								className={styles.input}
								value={form.starts_at}
								onChange={(e) =>
									setForm({ ...form, starts_at: e.target.value })
								}
							/>
						</div>
						<div className={styles.field}>
							<label>Koniec</label>
							<input
								type="datetime-local"
								className={styles.input}
								value={form.ends_at}
								onChange={(e) => setForm({ ...form, ends_at: e.target.value })}
							/>
						</div>
					</div>

					<div
						style={{
							display: "grid",
							gridTemplateColumns: "1fr 1fr",
							gap: 10,
						}}
					>
						<div className={styles.field}>
							<label>Odłożenie (min)</label>
							<input
								type="number"
								min={1}
								className={styles.input}
								value={form.skip_snooze_mins}
								onChange={(e) =>
									setForm({
										...form,
										skip_snooze_mins: Number(e.target.value) || 20,
									})
								}
							/>
						</div>
						<div className={styles.field}>
							<label>Limit pominięć (puste = brak)</label>
							<input
								type="number"
								min={0}
								className={styles.input}
								value={form.max_skips}
								onChange={(e) =>
									setForm({ ...form, max_skips: e.target.value })
								}
							/>
						</div>
					</div>

					<div style={{ display: "flex", gap: 18, flexWrap: "wrap" }}>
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
								checked={form.is_active}
								onChange={(e) =>
									setForm({ ...form, is_active: e.target.checked })
								}
							/>
							Ankieta aktywna (może działać równolegle z innymi)
						</label>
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
								checked={form.allow_skip}
								onChange={(e) =>
									setForm({ ...form, allow_skip: e.target.checked })
								}
							/>
							Pozwalaj na pominięcie
						</label>
					</div>
				</div>

				<div className={styles.modalCard__footer}>
					<button
						type="button"
						className={`${styles.btn} ${styles["btn--secondary"]}`}
						onClick={onClose}
					>
						Anuluj
					</button>
					<button
						type="submit"
						className={`${styles.btn} ${styles["btn--primary"]}`}
						disabled={saving}
					>
						<Save size={15} />
						{saving ? "Zapisywanie..." : "Zapisz"}
					</button>
				</div>
			</form>
		</div>
	);
}
