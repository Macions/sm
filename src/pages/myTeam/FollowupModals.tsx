import type React from "react";
import { RotateCcw, Save, X } from "lucide-react";
import styles from "./MyTeam.module.css";
import {
	fullName,
	type FollowupAnswerType,
	type FollowupFormState,
	type FollowupQuestionItem,
	type FollowupResponsesPayload,
	type Member,
} from "./myTeam.types";

interface EditorProps {
	isOpen: boolean;
	editingQuestion: FollowupQuestionItem | null;
	teamName?: string | null;
	selectedTeamId: number | null;
	members: Member[];
	form: FollowupFormState;
	saving: boolean;
	onChangeForm: (next: FollowupFormState) => void;
	onClose: () => void;
	onSubmit: (e: React.FormEvent) => void;
}

export function FollowupEditorModal({
	isOpen,
	editingQuestion,
	teamName,
	selectedTeamId,
	members,
	form,
	saving,
	onChangeForm,
	onClose,
	onSubmit,
}: EditorProps) {
	if (!isOpen) return null;

	return (
		<div
			className={styles.modalOverlay}
			role="dialog"
			aria-modal="true"
			aria-labelledby="followup-editor-title"
			onClick={onClose}
		>
			<form
				className={styles.modal}
				onSubmit={onSubmit}
				onClick={(e) => e.stopPropagation()}
			>
				<div className={styles.modalHeader}>
					<div>
						<h2 id="followup-editor-title" className={styles.modalTitle}>
							{editingQuestion
								? "Edytuj pytanie dodatkowe"
								: "Nowe pytanie dodatkowe"}
						</h2>
						<div className={styles.modalSubtitle}>
							Zespół: {teamName || `#${selectedTeamId}`}
						</div>
					</div>
					<button
						type="button"
						className={styles.modalClose}
						onClick={onClose}
						aria-label="Zamknij"
					>
						<X size={18} aria-hidden="true" />
					</button>
				</div>

				<div className={styles.modalBody}>
					<div className={styles.modalBlock}>
						<label className={styles.fieldLabel} htmlFor="fu-title">
							Tytuł *
						</label>
						<input
							id="fu-title"
							className={styles.fieldInput}
							required
							value={form.title}
							onChange={(e) => onChangeForm({ ...form, title: e.target.value })}
						/>
					</div>

					<div className={styles.modalBlock}>
						<label className={styles.fieldLabel} htmlFor="fu-body">
							Treść pytania *
						</label>
						<textarea
							id="fu-body"
							className={styles.fieldTextarea}
							rows={3}
							required
							value={form.body}
							onChange={(e) => onChangeForm({ ...form, body: e.target.value })}
						/>
					</div>

					<div className={styles.modalStats}>
						<div className={styles.modalStat}>
							<label className={styles.fieldLabel} htmlFor="fu-type">
								Typ odpowiedzi
							</label>
							<select
								id="fu-type"
								className={styles.fieldSelect}
								value={form.answer_type}
								onChange={(e) =>
									onChangeForm({
										...form,
										answer_type: e.target.value as FollowupAnswerType,
									})
								}
							>
								<option value="TEXT">Tekst</option>
								<option value="NUMBER">Liczba</option>
								<option value="SINGLE_CHOICE">Jednokrotny wybór</option>
								<option value="MULTI_CHOICE">Wielokrotny wybór</option>
							</select>
						</div>

						<div className={styles.modalStat}>
							<label className={styles.fieldLabel} htmlFor="fu-snooze">
								Odłożenie (min)
							</label>
							<input
								id="fu-snooze"
								className={styles.fieldInput}
								type="number"
								min={1}
								value={form.snooze_minutes}
								onChange={(e) =>
									onChangeForm({
										...form,
										snooze_minutes: Number(e.target.value) || 20,
									})
								}
							/>
						</div>
					</div>

					{(form.answer_type === "SINGLE_CHOICE" ||
						form.answer_type === "MULTI_CHOICE") && (
						<div className={styles.modalBlock}>
							<label className={styles.fieldLabel} htmlFor="fu-options">
								Opcje (każda w nowej linii lub po przecinku)
							</label>
							<textarea
								id="fu-options"
								className={styles.fieldTextarea}
								rows={3}
								value={form.optionsText}
								onChange={(e) =>
									onChangeForm({ ...form, optionsText: e.target.value })
								}
							/>
						</div>
					)}

					<div className={styles.modalStats}>
						<div className={styles.modalStat}>
							<label className={styles.fieldLabel} htmlFor="fu-audience">
								Odbiorcy w zespole
							</label>
							<select
								id="fu-audience"
								className={styles.fieldSelect}
								value={form.audience_type}
								onChange={(e) =>
									onChangeForm({
										...form,
										audience_type: e.target.value as "ALL" | "USER",
										audience_value: "",
									})
								}
							>
								<option value="ALL">Wszyscy w zespole</option>
								<option value="USER">Konkretna osoba z zespołu</option>
							</select>
						</div>

						{form.audience_type === "USER" && (
							<div className={styles.modalStat}>
								<label className={styles.fieldLabel} htmlFor="fu-member">
									Członek zespołu *
								</label>
								<select
									id="fu-member"
									className={styles.fieldSelect}
									value={form.audience_value}
									onChange={(e) =>
										onChangeForm({ ...form, audience_value: e.target.value })
									}
								>
									<option value="">— wybierz osobę —</option>
									{members.map((m) => (
										<option key={m.id} value={String(m.id)}>
											{fullName(m)} ({m.email})
										</option>
									))}
								</select>
							</div>
						)}
					</div>

					<div className={styles.modalStats}>
						<div className={styles.modalStat}>
							<label className={styles.fieldLabel} htmlFor="fu-batch">
								Klucz serii
							</label>
							<input
								id="fu-batch"
								className={styles.fieldInput}
								value={form.batch_key}
								onChange={(e) =>
									onChangeForm({ ...form, batch_key: e.target.value })
								}
							/>
						</div>
						<div className={styles.modalStat}>
							<label className={styles.fieldLabel} htmlFor="fu-order">
								Kolejność
							</label>
							<input
								id="fu-order"
								className={styles.fieldInput}
								type="number"
								value={form.batch_order}
								onChange={(e) =>
									onChangeForm({
										...form,
										batch_order: Number(e.target.value) || 0,
									})
								}
							/>
						</div>
					</div>

					<div className={styles.modalBlock}>
						<label className={styles.fieldLabel} htmlFor="fu-expires">
							Wygasa
						</label>
						<input
							id="fu-expires"
							className={styles.fieldInput}
							type="datetime-local"
							value={form.expires_at}
							onChange={(e) =>
								onChangeForm({ ...form, expires_at: e.target.value })
							}
						/>
					</div>

					<div className={styles.checkRow}>
						<label className={styles.checkLabel}>
							<input
								type="checkbox"
								checked={form.is_required}
								onChange={(e) =>
									onChangeForm({ ...form, is_required: e.target.checked })
								}
							/>
							<span>Wymagane</span>
						</label>
						<label className={styles.checkLabel}>
							<input
								type="checkbox"
								checked={form.is_active}
								onChange={(e) =>
									onChangeForm({ ...form, is_active: e.target.checked })
								}
							/>
							<span>Aktywne od razu</span>
						</label>
					</div>
				</div>

				<footer className={styles.modalFooter}>
					<button
						type="button"
						className={styles.secondaryBtn}
						onClick={onClose}
					>
						Anuluj
					</button>
					<button type="submit" className={styles.primaryBtn} disabled={saving}>
						<Save size={15} aria-hidden="true" />
						{saving ? "Zapisywanie…" : "Zapisz"}
					</button>
				</footer>
			</form>
		</div>
	);
}

interface ResponsesProps {
	question: FollowupQuestionItem | null;
	teamName?: string | null;
	selectedTeamId: number | null;
	loading: boolean;
	statusFilter: "ALL" | "ANSWERED" | "SNOOZED" | "PENDING";
	search: string;
	page: number;
	data: FollowupResponsesPayload | null;
	onStatusChange: (status: "ALL" | "ANSWERED" | "SNOOZED" | "PENDING") => void;
	onSearchChange: (value: string) => void;
	onPageChange: (nextPage: number) => void;
	onResetSnooze: (questionId: number, userId: number) => void;
	onClose: () => void;
}

export function FollowupResponsesModal({
	question,
	teamName,
	selectedTeamId,
	loading,
	statusFilter,
	search,
	page,
	data,
	onStatusChange,
	onSearchChange,
	onPageChange,
	onResetSnooze,
	onClose,
}: ResponsesProps) {
	if (!question || !selectedTeamId) return null;

	return (
		<div
			className={styles.modalOverlay}
			role="dialog"
			aria-modal="true"
			aria-labelledby="followup-responses-title"
			onClick={onClose}
		>
			<div className={styles.modal} onClick={(e) => e.stopPropagation()}>
				<div className={styles.modalHeader}>
					<div>
						<h2 id="followup-responses-title" className={styles.modalTitle}>
							{question.title}
						</h2>
						<div className={styles.modalSubtitle}>
							Podgląd statusów · {teamName || `#${selectedTeamId}`}
						</div>
					</div>
					<button
						type="button"
						className={styles.modalClose}
						onClick={onClose}
						aria-label="Zamknij"
					>
						<X size={18} aria-hidden="true" />
					</button>
				</div>

				<div className={styles.modalBody}>
					{data?.summary && (
						<div className={styles.modalStats}>
							<div className={styles.modalStat}>
								<span className={styles.modalStatLabel}>Grupa</span>
								<span className={styles.modalStatValue}>
									{data.summary.audienceTotal}
								</span>
							</div>
							<div className={styles.modalStat}>
								<span className={styles.modalStatLabel}>Odpowiedzieli</span>
								<span className={styles.modalStatValue}>
									{data.summary.answeredCount}
								</span>
							</div>
							<div className={styles.modalStat}>
								<span className={styles.modalStatLabel}>Odłożyli</span>
								<span className={styles.modalStatValue}>
									{data.summary.snoozedCount}
								</span>
							</div>
							<div className={styles.modalStat}>
								<span className={styles.modalStatLabel}>Czekają</span>
								<span className={styles.modalStatValue}>
									{data.summary.pendingCount}
								</span>
							</div>
						</div>
					)}

					<div className={styles.filterToolbar}>
						<input
							className={styles.fieldInput}
							placeholder="Szukaj osoby lub e-maila…"
							value={search}
							onChange={(e) => onSearchChange(e.target.value)}
						/>
						<select
							className={styles.fieldSelect}
							value={statusFilter}
							onChange={(e) =>
								onStatusChange(
									e.target.value as "ALL" | "ANSWERED" | "SNOOZED" | "PENDING",
								)
							}
						>
							<option value="ALL">Wszystkie statusy</option>
							<option value="ANSWERED">Odpowiedzieli</option>
							<option value="SNOOZED">Odłożyli</option>
							<option value="PENDING">Czekają</option>
						</select>
					</div>

					{loading ? (
						<div className={styles.stateBox}>Ładowanie wpisów…</div>
					) : !data || data.items.length === 0 ? (
						<div className={styles.stateBox}>
							Brak wpisów dla wybranego filtra.
						</div>
					) : (
						<>
							<div className={styles.modalBlock}>
								{data.items.map((item) => (
									<div key={item.id} className={styles.taskCard}>
										<div className={styles.taskTop}>
											<div>
												<strong>{item.fullName}</strong>
												<div className={styles.taskMeta}>{item.email}</div>
											</div>
											<div className={styles.rowActions}>
												<span className={styles.tagNeutral}>
													{item.status === "ANSWERED"
														? "Odpowiedział"
														: item.status === "SNOOZED"
															? `Odłożył (${item.skipCount}x)`
															: "Czeka"}
												</span>
												{item.status === "SNOOZED" && (
													<button
														type="button"
														className={styles.secondaryBtn}
														onClick={() =>
															onResetSnooze(question.id, item.userId)
														}
													>
														<RotateCcw size={13} aria-hidden="true" />
														Cofnij snooze
													</button>
												)}
											</div>
										</div>
										{item.answerText && (
											<p className={styles.taskDesc}>{item.answerText}</p>
										)}
									</div>
								))}
							</div>

							<div className={styles.sectionHeaderRow}>
								<span className={styles.mutedCell}>
									Strona {data.page} z {data.totalPages} ({data.total} wyników)
								</span>
								<div className={styles.rowActions}>
									<button
										type="button"
										className={styles.secondaryBtn}
										disabled={page <= 1}
										onClick={() => onPageChange(page - 1)}
									>
										Poprzednia
									</button>
									<button
										type="button"
										className={styles.secondaryBtn}
										disabled={page >= data.totalPages}
										onClick={() => onPageChange(page + 1)}
									>
										Następna
									</button>
								</div>
							</div>
						</>
					)}
				</div>
			</div>
		</div>
	);
}
