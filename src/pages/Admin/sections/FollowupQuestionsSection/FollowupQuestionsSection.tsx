import React, { useState, useEffect, useCallback } from "react";
import toast from "react-hot-toast";
import {
	Plus,
	Edit,
	Trash2,
	RefreshCw,
	X,
	Save,
	Power,
	Eye,
	RotateCcw,
} from "lucide-react";
import { logger } from "@/utils/logger";
import styles from "../../Admin.module.css";
import { SectionLoader } from "../../components/SectionLoader";
import type {
	AdminSectionProps,
	AvailableUser,
	FollowupAnswerType,
	FollowupAudienceType,
	FollowupQuestionAdmin,
	FollowupResponsesPayload,
	Team,
} from "../../types/admin.types";

export function FollowupQuestionsSection({
	isOpen,
	onLoaded,
	canManage = false,
}: AdminSectionProps) {
	const [questions, setQuestions] = useState<FollowupQuestionAdmin[]>([]);
	const [users, setUsers] = useState<AvailableUser[]>([]);
	const [teams, setTeams] = useState<Team[]>([]);
	const [loading, setLoading] = useState(false);
	const [hasFetched, setHasFetched] = useState(false);

	const [editorOpen, setEditorOpen] = useState(false);
	const [editingQuestion, setEditingQuestion] =
		useState<FollowupQuestionAdmin | null>(null);
	const [savingQuestion, setSavingQuestion] = useState(false);
	const [form, setForm] = useState({
		title: "",
		body: "",
		answer_type: "TEXT" as FollowupAnswerType,
		optionsText: "",
		audience_type: "ALL" as FollowupAudienceType,
		audience_value: "",
		batch_key: "",
		batch_order: 0,
		is_required: true,
		is_active: true,
		snooze_minutes: 20,
		expires_at: "",
	});

	const [responsesModalQuestion, setResponsesModalQuestion] =
		useState<FollowupQuestionAdmin | null>(null);
	const [responsesLoading, setResponsesLoading] = useState(false);
	const [responsesStatus, setResponsesStatus] = useState<
		"ALL" | "ANSWERED" | "SNOOZED" | "PENDING"
	>("ALL");
	const [responsesSearch, setResponsesSearch] = useState("");
	const [responsesPage, setResponsesPage] = useState(1);
	const [responsesData, setResponsesData] =
		useState<FollowupResponsesPayload | null>(null);

	const fetchFollowupData = useCallback(async () => {
		try {
			setLoading(true);
			const token = localStorage.getItem("accessToken");
			const headers = { Authorization: `Bearer ${token}` };
			const [qRes, uRes, tRes] = await Promise.all([
				fetch("/api/followup-questions/admin", { headers }),
				fetch("/api/admin/available-users", { headers }),
				fetch("/api/admin/teams", { headers }),
			]);
			if (!qRes.ok) throw new Error("Błąd pobierania pytań uzupełniających");
			const qData = await qRes.json();
			setQuestions(Array.isArray(qData?.questions) ? qData.questions : []);
			if (uRes.ok) setUsers(await uRes.json());
			if (tRes.ok) setTeams(await tRes.json());
			setHasFetched(true);
			onLoaded();
		} catch (e: any) {
			logger.error(e);
			toast.error(e?.message || "Nie udało się pobrać pytań uzupełniających");
		} finally {
			setLoading(false);
		}
	}, [onLoaded]);

	useEffect(() => {
		if (isOpen && !hasFetched && !loading) fetchFollowupData();
	}, [isOpen, hasFetched, loading, fetchFollowupData]);

	const fetchResponsesPage = useCallback(
		async (
			questionId: number,
			statusFilter: "ALL" | "ANSWERED" | "SNOOZED" | "PENDING",
			search: string,
			pageNum: number,
		) => {
			try {
				setResponsesLoading(true);
				const token = localStorage.getItem("accessToken");
				const params = new URLSearchParams({
					page: String(pageNum),
					limit: "20",
					status: statusFilter,
				});
				if (search.trim()) params.set("search", search.trim());
				const res = await fetch(
					`/api/followup-questions/admin/${questionId}/responses?${params.toString()}`,
					{
						headers: { Authorization: `Bearer ${token}` },
					},
				);
				if (!res.ok) throw new Error("Błąd pobierania odpowiedzi");
				setResponsesData(await res.json());
			} catch (e: any) {
				toast.error(e?.message || "Nie udało się pobrać odpowiedzi");
			} finally {
				setResponsesLoading(false);
			}
		},
		[],
	);

	const openResponsesModal = (q: FollowupQuestionAdmin) => {
		setResponsesModalQuestion(q);
		setResponsesStatus("ALL");
		setResponsesSearch("");
		setResponsesPage(1);
		fetchResponsesPage(q.id, "ALL", "", 1);
	};

	useEffect(() => {
		if (!responsesModalQuestion) return;
		const timer = setTimeout(() => {
			fetchResponsesPage(
				responsesModalQuestion.id,
				responsesStatus,
				responsesSearch,
				responsesPage,
			);
		}, 200);
		return () => clearTimeout(timer);
	}, [
		responsesModalQuestion,
		responsesStatus,
		responsesSearch,
		responsesPage,
		fetchResponsesPage,
	]);

	const openCreateModal = () => {
		setEditingQuestion(null);
		setForm({
			title: "",
			body: "",
			answer_type: "TEXT",
			optionsText: "",
			audience_type: "ALL",
			audience_value: "",
			batch_key: "",
			batch_order: 0,
			is_required: true,
			is_active: true,
			snooze_minutes: 20,
			expires_at: "",
		});
		setEditorOpen(true);
	};

	const openEditModal = (q: FollowupQuestionAdmin) => {
		setEditingQuestion(q);
		setForm({
			title: q.title,
			body: q.body,
			answer_type: q.answer_type,
			optionsText: Array.isArray(q.options) ? q.options.join("\n") : "",
			audience_type: q.audience_type,
			audience_value: q.audience_value || "",
			batch_key: q.batch_key || "",
			batch_order: q.batch_order || 0,
			is_required: q.is_required,
			is_active: q.is_active,
			snooze_minutes: q.snooze_minutes || 20,
			expires_at: q.expires_at ? q.expires_at.slice(0, 16) : "",
		});
		setEditorOpen(true);
	};

	const handleSaveQuestion = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!form.title.trim() || !form.body.trim())
			return toast.error("Podaj tytuł i treść pytania");
		if (form.audience_type !== "ALL" && !form.audience_value.trim())
			return toast.error("Wybierz odbiorcę");

		const options =
			form.answer_type === "SINGLE_CHOICE" ||
			form.answer_type === "MULTI_CHOICE"
				? form.optionsText
						.split(/\r?\n|,/)
						.map((s) => s.trim())
						.filter(Boolean)
				: [];

		if (
			(form.answer_type === "SINGLE_CHOICE" ||
				form.answer_type === "MULTI_CHOICE") &&
			options.length < 2
		) {
			return toast.error("Dla pytania wyboru podaj co najmniej 2 opcje");
		}

		try {
			setSavingQuestion(true);
			const token = localStorage.getItem("accessToken");
			const url = editingQuestion
				? `/api/followup-questions/admin/${editingQuestion.id}`
				: "/api/followup-questions/admin";
			const method = editingQuestion ? "PATCH" : "POST";
			const res = await fetch(url, {
				method,
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					title: form.title.trim(),
					body: form.body.trim(),
					answer_type: form.answer_type,
					options,
					audience_type: form.audience_type,
					audience_value:
						form.audience_type === "ALL" ? null : form.audience_value.trim(),
					batch_key: form.batch_key.trim() || null,
					batch_order: Number(form.batch_order) || 0,
					is_required: form.is_required,
					is_active: form.is_active,
					snooze_minutes: Number(form.snooze_minutes) || 20,
					expires_at: form.expires_at
						? new Date(form.expires_at).toISOString()
						: null,
				}),
			});
			if (!res.ok)
				throw new Error(
					(await res.json().catch(() => ({}))).error || "Błąd zapisu pytania",
				);
			toast.success(
				editingQuestion ? "Pytanie zaktualizowane" : "Pytanie dodane",
			);
			setEditorOpen(false);
			await fetchFollowupData();
		} catch (err: any) {
			toast.error(err?.message || "Nie udało się zapisać pytania");
		} finally {
			setSavingQuestion(false);
		}
	};

	const handleToggleActive = async (q: FollowupQuestionAdmin) => {
		try {
			const token = localStorage.getItem("accessToken");
			const res = await fetch(`/api/followup-questions/admin/${q.id}`, {
				method: "PATCH",
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ is_active: !q.is_active }),
			});
			if (!res.ok) throw new Error("Błąd zmiany statusu");
			toast.success(!q.is_active ? "Pytanie włączone" : "Pytanie wyłączone");
			await fetchFollowupData();
		} catch {
			toast.error("Nie udało się zmienić statusu pytania");
		}
	};

	const handleDeleteQuestion = async (q: FollowupQuestionAdmin) => {
		if (!confirm(`Usunąć pytanie "${q.title}" wraz z odpowiedziami?`)) return;
		try {
			const token = localStorage.getItem("accessToken");
			const res = await fetch(`/api/followup-questions/admin/${q.id}`, {
				method: "DELETE",
				headers: { Authorization: `Bearer ${token}` },
			});
			if (!res.ok) throw new Error("Błąd usuwania pytania");
			toast.success("Pytanie usunięte");
			if (responsesModalQuestion?.id === q.id) setResponsesModalQuestion(null);
			await fetchFollowupData();
		} catch {
			toast.error("Nie udało się usunąć pytania");
		}
	};

	const handleResetSnooze = async (questionId: number, userId: number) => {
		try {
			const token = localStorage.getItem("accessToken");
			const res = await fetch(
				`/api/followup-questions/admin/${questionId}/responses/${userId}/reset-snooze`,
				{
					method: "POST",
					headers: { Authorization: `Bearer ${token}` },
				},
			);
			if (!res.ok) throw new Error("Błąd resetowania odłożenia");
			toast.success("Odłożenie zresetowane");
			await fetchResponsesPage(
				questionId,
				responsesStatus,
				responsesSearch,
				responsesPage,
			);
			await fetchFollowupData();
		} catch {
			toast.error("Nie udało się zresetować odłożenia");
		}
	};

	if (loading && !hasFetched)
		return <SectionLoader text="Ładowanie pytań uzupełniających..." />;

	const activeCount = questions.filter((q) => q.is_active).length;
	const totalAnswered = questions.reduce(
		(acc, q) => acc + (q.stats?.answeredCount || 0),
		0,
	);
	const totalSnoozed = questions.reduce(
		(acc, q) => acc + (q.stats?.snoozedCount || 0),
		0,
	);

	const audienceLabel = (q: FollowupQuestionAdmin) => {
		if (q.audience_type === "ALL") return "Wszyscy";
		if (q.audience_type === "TEAM") {
			const t = teams.find(
				(item) => String(item.id) === String(q.audience_value),
			);
			return `Zespół: ${t?.name || `#${q.audience_value}`}`;
		}
		const u = users.find(
			(item) => String(item.id) === String(q.audience_value),
		);
		return u
			? `Osoba: ${u.first_name} ${u.last_name}`
			: `Osoba #${q.audience_value}`;
	};

	return (
		<>
			<div className={styles.accordion__toolbar}>
				<span className={styles.accordion__desc}>
					Pytań: <strong>{questions.length}</strong> • Aktywnych:{" "}
					<strong>{activeCount}</strong> • Odpowiedzi:{" "}
					<strong>{totalAnswered}</strong> • Odłożonych:{" "}
					<strong>{totalSnoozed}</strong>
				</span>
				<div className={styles.accordion__toolbarRight}>
					<button
						type="button"
						className={styles.iconBtn}
						onClick={fetchFollowupData}
						disabled={loading}
					>
						<RefreshCw size={15} className={loading ? styles.spinning : ""} />
					</button>
					{canManage && (
						<button
							type="button"
							className={`${styles.btn} ${styles["btn--primary"]}`}
							onClick={openCreateModal}
						>
							<Plus size={16} />
							Nowe pytanie
						</button>
					)}
				</div>
			</div>

			{questions.length === 0 ? (
				<div className={styles.stateBox}>Brak pytań uzupełniających.</div>
			) : (
				<div className={styles.cardsGrid}>
					{questions.map((q) => {
						const stats = q.stats;
						const answered = stats?.answeredCount ?? 0;
						const total = stats?.audienceTotal ?? 0;
						return (
							<div key={q.id} className={styles.itemCard}>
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
											<h3 className={styles.itemCard__title}>{q.title}</h3>
											<span
												className={`${styles.badge} ${q.is_active ? styles["badge--success"] : styles["badge--danger"]}`}
											>
												{q.is_active ? "Aktywne" : "Wyłączone"}
											</span>
											<span className={styles.tag}>{q.answer_type}</span>
											{q.batch_key && (
												<span className={styles.tag}>
													Seria: {q.batch_key} #{q.batch_order}
												</span>
											)}
										</div>
										<p className={styles.itemCard__sub}>{audienceLabel(q)}</p>
									</div>
									{canManage && (
										<div style={{ display: "flex", gap: 6 }}>
											<button
												type="button"
												className={styles.iconBtn}
												onClick={() => openEditModal(q)}
											>
												<Edit size={15} />
											</button>
											<button
												type="button"
												className={styles.iconBtn}
												onClick={() => handleToggleActive(q)}
											>
												<Power size={15} />
											</button>
											<button
												type="button"
												className={`${styles.iconBtn} ${styles["iconBtn--danger"]}`}
												onClick={() => handleDeleteQuestion(q)}
											>
												<Trash2 size={15} />
											</button>
										</div>
									)}
								</div>
								<p
									style={{
										margin: 0,
										fontSize: 13,
										color: "var(--text-secondary)",
									}}
								>
									{q.body}
								</p>
								<div
									style={{
										display: "flex",
										alignItems: "center",
										justifyContent: "space-between",
										gap: 10,
										flexWrap: "wrap",
										paddingTop: 6,
										borderTop: "1px solid var(--border-color)",
									}}
								>
									<span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
										Odpowiedzi:{" "}
										<strong>
											{total > 0 ? `${answered} / ${total}` : answered}
										</strong>
										{stats ? ` • Odłożone: ${stats.snoozedCount}` : ""}
									</span>
									<button
										type="button"
										className={`${styles.btn} ${styles["btn--secondary"]}`}
										onClick={() => openResponsesModal(q)}
									>
										<Eye size={14} />
										Odpowiedzi i statusy
									</button>
								</div>
							</div>
						);
					})}
				</div>
			)}

			{editorOpen && (
				<div
					className={styles.modalBackdrop}
					onClick={() => setEditorOpen(false)}
				>
					<form
						className={styles.modalCard}
						onSubmit={handleSaveQuestion}
						onClick={(e) => e.stopPropagation()}
					>
						<div className={styles.modalCard__header}>
							<h3 className={styles.modalCard__title}>
								{editingQuestion
									? "Edytuj pytanie uzupełniające"
									: "Nowe pytanie uzupełniające"}
							</h3>
							<button
								type="button"
								className={styles.iconBtn}
								onClick={() => setEditorOpen(false)}
							>
								<X size={16} />
							</button>
						</div>
						<div className={styles.modalCard__body}>
							<div className={styles.field}>
								<label>Tytuł *</label>
								<input
									className={styles.input}
									required
									value={form.title}
									onChange={(e) => setForm({ ...form, title: e.target.value })}
								/>
							</div>
							<div className={styles.field}>
								<label>Treść pytania *</label>
								<textarea
									className={styles.textarea}
									required
									rows={3}
									value={form.body}
									onChange={(e) => setForm({ ...form, body: e.target.value })}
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
									<label>Typ odpowiedzi</label>
									<select
										className={styles.select}
										value={form.answer_type}
										onChange={(e) =>
											setForm({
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
								<div className={styles.field}>
									<label>Odłożenie (min)</label>
									<input
										className={styles.input}
										type="number"
										min={1}
										value={form.snooze_minutes}
										onChange={(e) =>
											setForm({
												...form,
												snooze_minutes: Number(e.target.value) || 20,
											})
										}
									/>
								</div>
							</div>
							{(form.answer_type === "SINGLE_CHOICE" ||
								form.answer_type === "MULTI_CHOICE") && (
								<div className={styles.field}>
									<label>Opcje</label>
									<textarea
										className={styles.textarea}
										rows={3}
										value={form.optionsText}
										onChange={(e) =>
											setForm({ ...form, optionsText: e.target.value })
										}
									/>
								</div>
							)}
							<div
								style={{
									display: "grid",
									gridTemplateColumns: "1fr 1fr",
									gap: 10,
								}}
							>
								<div className={styles.field}>
									<label>Odbiorcy</label>
									<select
										className={styles.select}
										value={form.audience_type}
										onChange={(e) =>
											setForm({
												...form,
												audience_type: e.target.value as FollowupAudienceType,
												audience_value: "",
											})
										}
									>
										<option value="ALL">Wszyscy użytkownicy</option>
										<option value="TEAM">Wybrany zespół</option>
										<option value="USER">Konkretna osoba</option>
									</select>
								</div>
								{form.audience_type === "TEAM" && (
									<div className={styles.field}>
										<label>Zespół *</label>
										<select
											className={styles.select}
											value={form.audience_value}
											onChange={(e) =>
												setForm({ ...form, audience_value: e.target.value })
											}
										>
											<option value="">— wybierz zespół —</option>
											{teams.map((t) => (
												<option key={t.id} value={String(t.id)}>
													{t.name}
												</option>
											))}
										</select>
									</div>
								)}
								{form.audience_type === "USER" && (
									<div className={styles.field}>
										<label>Użytkownik *</label>
										<select
											className={styles.select}
											value={form.audience_value}
											onChange={(e) =>
												setForm({ ...form, audience_value: e.target.value })
											}
										>
											<option value="">— wybierz osobę —</option>
											{users.map((u) => (
												<option key={u.id} value={String(u.id)}>
													{u.first_name} {u.last_name} ({u.email})
												</option>
											))}
										</select>
									</div>
								)}
							</div>
							<div
								style={{
									display: "grid",
									gridTemplateColumns: "2fr 1fr",
									gap: 10,
								}}
							>
								<div className={styles.field}>
									<label>Klucz serii</label>
									<input
										className={styles.input}
										value={form.batch_key}
										onChange={(e) =>
											setForm({ ...form, batch_key: e.target.value })
										}
									/>
								</div>
								<div className={styles.field}>
									<label>Kolejność</label>
									<input
										className={styles.input}
										type="number"
										value={form.batch_order}
										onChange={(e) =>
											setForm({
												...form,
												batch_order: Number(e.target.value) || 0,
											})
										}
									/>
								</div>
							</div>
							<div className={styles.field}>
								<label>Wygasa</label>
								<input
									className={styles.input}
									type="datetime-local"
									value={form.expires_at}
									onChange={(e) =>
										setForm({ ...form, expires_at: e.target.value })
									}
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
										checked={form.is_required}
										onChange={(e) =>
											setForm({ ...form, is_required: e.target.checked })
										}
									/>
									Wymagane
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
										checked={form.is_active}
										onChange={(e) =>
											setForm({ ...form, is_active: e.target.checked })
										}
									/>
									Aktywne od razu
								</label>
							</div>
						</div>
						<div className={styles.modalCard__footer}>
							<button
								type="button"
								className={`${styles.btn} ${styles["btn--secondary"]}`}
								onClick={() => setEditorOpen(false)}
							>
								Anuluj
							</button>
							<button
								type="submit"
								className={`${styles.btn} ${styles["btn--primary"]}`}
								disabled={savingQuestion}
							>
								<Save size={15} />
								{savingQuestion ? "Zapisywanie..." : "Zapisz"}
							</button>
						</div>
					</form>
				</div>
			)}

			{responsesModalQuestion && (
				<div
					className={styles.modalBackdrop}
					onClick={() => setResponsesModalQuestion(null)}
				>
					<div
						className={styles.modalCard}
						style={{ maxWidth: 760 }}
						onClick={(e) => e.stopPropagation()}
					>
						<div className={styles.modalCard__header}>
							<div>
								<h3 className={styles.modalCard__title}>
									{responsesModalQuestion.title}
								</h3>
								<p className={styles.itemCard__sub} style={{ margin: 0 }}>
									Podgląd statusów z wyszukiwaniem i paginacją
								</p>
							</div>
							<button
								type="button"
								className={styles.iconBtn}
								onClick={() => setResponsesModalQuestion(null)}
							>
								<X size={16} />
							</button>
						</div>
						<div className={styles.modalCard__body}>
							{responsesData?.summary && (
								<div className={styles.kpiGrid}>
									<div className={styles.kpiCard}>
										<div className={styles.kpiCard__label}>Grupa</div>
										<div className={styles.kpiCard__value}>
											{responsesData.summary.audienceTotal}
										</div>
									</div>
									<div className={styles.kpiCard}>
										<div className={styles.kpiCard__label}>Odpowiedzieli</div>
										<div
											className={styles.kpiCard__value}
											style={{ color: "var(--success)" }}
										>
											{responsesData.summary.answeredCount}
										</div>
									</div>
									<div className={styles.kpiCard}>
										<div className={styles.kpiCard__label}>Odłożyli</div>
										<div
											className={styles.kpiCard__value}
											style={{ color: "var(--warning)" }}
										>
											{responsesData.summary.snoozedCount}
										</div>
									</div>
									<div className={styles.kpiCard}>
										<div className={styles.kpiCard__label}>Czekają</div>
										<div className={styles.kpiCard__value}>
											{responsesData.summary.pendingCount}
										</div>
									</div>
								</div>
							)}
							<div className={styles.filtersRow}>
								<div className={styles.filtersRow__search}>
									<input
										className={styles.input}
										placeholder="Szukaj konkretnej osoby lub e-maila..."
										value={responsesSearch}
										onChange={(e) => {
											setResponsesSearch(e.target.value);
											setResponsesPage(1);
										}}
									/>
								</div>
								<select
									className={styles.select}
									style={{ width: "auto" }}
									value={responsesStatus}
									onChange={(e) => {
										setResponsesStatus(e.target.value as any);
										setResponsesPage(1);
									}}
								>
									<option value="ALL">Wszystkie statusy</option>
									<option value="ANSWERED">Odpowiedzieli</option>
									<option value="SNOOZED">Odłożyli</option>
									<option value="PENDING">Czekają</option>
								</select>
							</div>
							{responsesLoading ? (
								<SectionLoader text="Ładowanie wpisów..." />
							) : !responsesData || responsesData.items.length === 0 ? (
								<div className={styles.stateBox}>
									Brak wpisów dla wybranego filtra.
								</div>
							) : (
								<>
									<div
										style={{ display: "flex", flexDirection: "column", gap: 8 }}
									>
										{responsesData.items.map((item) => (
											<div key={item.id} className={styles.itemCard}>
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
															<strong>{item.fullName}</strong>
															<span
																className={`${styles.badge} ${item.status === "ANSWERED" ? styles["badge--success"] : item.status === "SNOOZED" ? styles["badge--warning"] : styles["badge--danger"]}`}
															>
																{item.status === "ANSWERED"
																	? "Odpowiedział"
																	: item.status === "SNOOZED"
																		? `Odłożył (${item.skipCount}x)`
																		: "Czeka"}
															</span>
														</div>
														<div className={styles.itemCard__sub}>
															{item.email}
														</div>
													</div>
													{canManage && item.status === "SNOOZED" && (
														<button
															type="button"
															className={`${styles.btn} ${styles["btn--secondary"]}`}
															onClick={() =>
																handleResetSnooze(
																	responsesModalQuestion.id,
																	item.userId,
																)
															}
														>
															<RotateCcw size={13} />
															Cofnij snooze
														</button>
													)}
												</div>
												{item.answerText && (
													<div
														style={{
															fontSize: 13,
															padding: "8px 10px",
															borderRadius: 8,
															background: "var(--bg-subtle)",
														}}
													>
														{item.answerText}
													</div>
												)}
											</div>
										))}
									</div>
									<div className={styles.pagination}>
										<span>
											Strona {responsesData.page} z {responsesData.totalPages} (
											{responsesData.total} wyników)
										</span>
										<div className={styles.pagination__actions}>
											<button
												type="button"
												className={`${styles.btn} ${styles["btn--secondary"]}`}
												disabled={responsesPage <= 1}
												onClick={() => setResponsesPage((p) => p - 1)}
											>
												Poprzednia
											</button>
											<button
												type="button"
												className={`${styles.btn} ${styles["btn--secondary"]}`}
												disabled={responsesPage >= responsesData.totalPages}
												onClick={() => setResponsesPage((p) => p + 1)}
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
			)}
		</>
	);
}
