import React, { useState, useEffect } from "react";
import { X, Save } from "lucide-react";
import styles from "../../Admin.module.css";
import {
	EVALUATION_QUESTION_TYPES,
	parseEvaluationOptions,
	type EvaluationQuestionAdmin,
	type EvaluationQuestionOptions,
	type EvaluationQuestionType,
} from "../../types/admin.types";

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

interface Props {
	editingQuestion: EvaluationQuestionAdmin | null;
	nextSortOrder: number;
	onClose: () => void;
	onSubmit: (payload: {
		prompt: string;
		help_text: string | null;
		type: EvaluationQuestionType;
		is_required: boolean;
		is_active: boolean;
		sort_order: number;
		options: EvaluationQuestionOptions;
	}) => Promise<void>;
}

export function SurveyQuestionModal({
	editingQuestion,
	nextSortOrder,
	onClose,
	onSubmit,
}: Props) {
	const [saving, setSaving] = useState(false);
	const [form, setForm] = useState({
		prompt: "",
		help_text: "",
		type: "TEXT" as EvaluationQuestionType,
		is_required: true,
		is_active: true,
		sort_order: nextSortOrder,
		placeholder: "",
		choicesText: "",
		min: "1",
		max: "5",
		step: "1",
		minLabel: "",
		maxLabel: "",
	});

	useEffect(() => {
		if (editingQuestion) {
			const opts = parseEvaluationOptions(editingQuestion.options);
			setForm({
				prompt: editingQuestion.prompt,
				help_text: editingQuestion.help_text || "",
				type: editingQuestion.type,
				is_required: editingQuestion.is_required,
				is_active: editingQuestion.is_active,
				sort_order: editingQuestion.sort_order,
				placeholder: opts.placeholder || "",
				choicesText: Array.isArray(opts.choices) ? opts.choices.join("\n") : "",
				min: opts.min !== undefined ? String(opts.min) : "1",
				max: opts.max !== undefined ? String(opts.max) : "5",
				step: opts.step !== undefined ? String(opts.step) : "1",
				minLabel: opts.minLabel || "",
				maxLabel: opts.maxLabel || "",
			});
		} else {
			setForm({
				prompt: "",
				help_text: "",
				type: "TEXT",
				is_required: true,
				is_active: true,
				sort_order: nextSortOrder,
				placeholder: "",
				choicesText: "",
				min: "1",
				max: "5",
				step: "1",
				minLabel: "",
				maxLabel: "",
			});
		}
	}, [editingQuestion, nextSortOrder]);

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		const options: EvaluationQuestionOptions = {};
		if (form.placeholder.trim()) options.placeholder = form.placeholder.trim();
		if (form.type === "SINGLE_CHOICE" || form.type === "MULTIPLE_CHOICE") {
			options.choices = form.choicesText
				.split(/\r?\n|,/)
				.map((s) => s.trim())
				.filter(Boolean);
		}
		if (form.type === "SCALE" || form.type === "NUMBER") {
			if (form.min.trim() !== "") options.min = Number(form.min);
			if (form.max.trim() !== "") options.max = Number(form.max);
			if (form.step.trim() !== "") options.step = Number(form.step);
			if (form.minLabel.trim()) options.minLabel = form.minLabel.trim();
			if (form.maxLabel.trim()) options.maxLabel = form.maxLabel.trim();
		}

		setSaving(true);
		try {
			await onSubmit({
				prompt: form.prompt.trim(),
				help_text: form.help_text.trim() || null,
				type: form.type,
				is_required: form.is_required,
				is_active: form.is_active,
				sort_order: Number(form.sort_order) || 0,
				options,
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
						{editingQuestion
							? "Edytuj pytanie ewaluacyjne"
							: "Nowe pytanie ewaluacyjne"}
					</h3>
					<button type="button" className={styles.iconBtn} onClick={onClose}>
						<X size={16} />
					</button>
				</div>

				<div className={styles.modalCard__body}>
					<div className={styles.field}>
						<label>Treść pytania *</label>
						<textarea
							className={styles.textarea}
							required
							rows={2}
							value={form.prompt}
							onChange={(e) => setForm({ ...form, prompt: e.target.value })}
						/>
					</div>

					<div
						style={{
							display: "grid",
							gridTemplateColumns: "2fr 1fr",
							gap: 10,
						}}
					>
						<div className={styles.field}>
							<label>Typ odpowiedzi</label>
							<select
								className={styles.select}
								value={form.type}
								onChange={(e) =>
									setForm({
										...form,
										type: e.target.value as EvaluationQuestionType,
									})
								}
							>
								{EVALUATION_QUESTION_TYPES.map((t) => (
									<option key={t} value={t}>
										{EVALUATION_TYPE_LABELS[t]}
									</option>
								))}
							</select>
						</div>
						<div className={styles.field}>
							<label>Kolejność</label>
							<input
								type="number"
								className={styles.input}
								value={form.sort_order}
								onChange={(e) =>
									setForm({
										...form,
										sort_order: Number(e.target.value) || 0,
									})
								}
							/>
						</div>
					</div>

					{(form.type === "SINGLE_CHOICE" ||
						form.type === "MULTIPLE_CHOICE") && (
						<div className={styles.field}>
							<label>Opcje (każda w nowej linii lub po przecinku)</label>
							<textarea
								className={styles.textarea}
								rows={3}
								value={form.choicesText}
								onChange={(e) =>
									setForm({ ...form, choicesText: e.target.value })
								}
							/>
						</div>
					)}

					{(form.type === "SCALE" || form.type === "NUMBER") && (
						<>
							<div
								style={{
									display: "grid",
									gridTemplateColumns: "1fr 1fr 1fr",
									gap: 10,
								}}
							>
								<div className={styles.field}>
									<label>Min</label>
									<input
										type="number"
										className={styles.input}
										value={form.min}
										onChange={(e) => setForm({ ...form, min: e.target.value })}
									/>
								</div>
								<div className={styles.field}>
									<label>Max</label>
									<input
										type="number"
										className={styles.input}
										value={form.max}
										onChange={(e) => setForm({ ...form, max: e.target.value })}
									/>
								</div>
								<div className={styles.field}>
									<label>Skok</label>
									<input
										type="number"
										className={styles.input}
										value={form.step}
										onChange={(e) => setForm({ ...form, step: e.target.value })}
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
									<label>Podpis min</label>
									<input
										className={styles.input}
										value={form.minLabel}
										onChange={(e) =>
											setForm({ ...form, minLabel: e.target.value })
										}
									/>
								</div>
								<div className={styles.field}>
									<label>Podpis max</label>
									<input
										className={styles.input}
										value={form.maxLabel}
										onChange={(e) =>
											setForm({ ...form, maxLabel: e.target.value })
										}
									/>
								</div>
							</div>
						</>
					)}

					<div className={styles.field}>
						<label>Podpowiedź w pustym polu (opcjonalnie)</label>
						<input
							className={styles.input}
							value={form.placeholder}
							onChange={(e) =>
								setForm({ ...form, placeholder: e.target.value })
							}
						/>
					</div>

					<div className={styles.field}>
						<label>Dodatkowe wyjaśnienie pod pytaniem</label>
						<input
							className={styles.input}
							value={form.help_text}
							onChange={(e) => setForm({ ...form, help_text: e.target.value })}
						/>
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
							Pytanie włączone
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
								checked={form.is_required}
								onChange={(e) =>
									setForm({ ...form, is_required: e.target.checked })
								}
							/>
							Pytanie wymagane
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
