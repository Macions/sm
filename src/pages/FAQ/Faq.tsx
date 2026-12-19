import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
	AlertCircle,
	ChevronDown,
	ChevronsDownUp,
	ChevronsUpDown,
	HelpCircle,
	Inbox,
	Pencil,
	Plus,
	RefreshCw,
	Search,
	Settings2,
	Trash2,
	X,
} from "lucide-react";
import api from "@/api/axios";
import { logger } from "@/utils/logger";
import styles from "./FAQ.module.css";

interface FAQItem {
	id: string;
	question: string;
	answer: string;
	category: string;
	createdAt: string;
	updatedAt: string;
}

interface FAQCategory {
	id: string;
	name: string;
}

type UserRole = "board" | "admin" | "member" | "guest";

const getUserRole = (): UserRole => {
	try {
		const raw = localStorage.getItem("user");
		if (!raw) return "guest";
		const user = JSON.parse(raw);
		return (user?.role as UserRole) ?? "guest";
	} catch {
		return "guest";
	}
};

function useModalLock(onClose: () => void) {
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") onClose();
		};
		const prevOverflow = document.body.style.overflow;
		document.body.style.overflow = "hidden";
		window.addEventListener("keydown", onKey);
		return () => {
			document.body.style.overflow = prevOverflow;
			window.removeEventListener("keydown", onKey);
		};
	}, [onClose]);
}

interface CategoriesModalProps {
	categories: FAQCategory[];
	countsByCategory: Record<string, number>;
	onClose: () => void;
	onCreated: (cat: FAQCategory) => void;
	onDeleted: (id: string) => void;
}

const CategoriesModal = ({
	categories,
	countsByCategory,
	onClose,
	onCreated,
	onDeleted,
}: CategoriesModalProps) => {
	const [newName, setNewName] = useState("");
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");

	useModalLock(onClose);

	const handleAdd = async () => {
		if (!newName.trim()) {
			setError("Wpisz nazwę kategorii.");
			return;
		}
		setError("");
		setSaving(true);
		try {
			const res = await api.post<FAQCategory>("/faq/categories", {
				name: newName.trim(),
			});
			onCreated(res.data);
			setNewName("");
		} catch (e: any) {
			logger.error("[FAQ] Błąd dodawania kategorii", e);
			setError(e?.response?.data?.error ?? "Nie udało się dodać kategorii.");
		} finally {
			setSaving(false);
		}
	};

	const handleDelete = async (id: string) => {
		if (
			!confirm(
				"Usunąć tę kategorię? Pytania w niej pozostaną, ale stracą przypisanie.",
			)
		) {
			return;
		}
		try {
			await api.delete(`/faq/categories/${id}`);
			onDeleted(id);
		} catch (e: any) {
			logger.error("[FAQ] Błąd usuwania kategorii", e);
			alert(e?.response?.data?.error ?? "Nie udało się usunąć kategorii.");
		}
	};

	return createPortal(
		<div className={styles.modalOverlay} onClick={onClose}>
			<div className={styles.modal} onClick={(e) => e.stopPropagation()}>
				<div className={styles.modalHeader}>
					<h3 className={styles.modalTitle}>Zarządzaj kategoriami</h3>
					<button
						className={styles.modalClose}
						onClick={onClose}
						aria-label="Zamknij"
						type="button"
					>
						<X size={18} />
					</button>
				</div>

				<div className={styles.modalBody}>
					<div className={styles.field}>
						<label className={styles.label}>Nowa kategoria</label>
						<div className={styles.inlineRow}>
							<input
								className={styles.input}
								value={newName}
								onChange={(e) => setNewName(e.target.value)}
								onKeyDown={(e) => {
									if (e.key === "Enter") handleAdd();
								}}
								placeholder="Nazwa kategorii..."
							/>
							<button
								className={`${styles.btn} ${styles.btnPrimary}`}
								onClick={handleAdd}
								type="button"
								disabled={saving}
							>
								{saving ? "..." : "Dodaj"}
							</button>
						</div>
						{error && <span className={styles.error}>{error}</span>}
					</div>

					<div className={styles.field}>
						<label className={styles.label}>
							Istniejące kategorie ({categories.length})
						</label>
						{categories.length === 0 ? (
							<div className={styles.mutedHint}>
								Brak kategorii. Dodaj pierwszą powyżej.
							</div>
						) : (
							<ul className={styles.categoryList}>
								{categories.map((c) => (
									<li key={c.id} className={styles.categoryRow}>
										<div className={styles.categoryRowMeta}>
											<span>{c.name}</span>
											<span className={styles.countPill}>
												{countsByCategory[c.id] ?? 0}
											</span>
										</div>
										<button
											className={`${styles.btn} ${styles.btnDanger} ${styles.btnSm}`}
											onClick={() => handleDelete(c.id)}
											type="button"
										>
											<Trash2 size={13} />
											Usuń
										</button>
									</li>
								))}
							</ul>
						)}
					</div>
				</div>

				<div className={styles.modalFooter}>
					<button
						className={`${styles.btn} ${styles.btnSecondary}`}
						onClick={onClose}
						type="button"
					>
						Zamknij
					</button>
				</div>
			</div>
		</div>,
		document.body,
	);
};

interface FormModalProps {
	initial?: FAQItem | null;
	categories: FAQCategory[];
	onClose: () => void;
	onSave: (
		data: Omit<FAQItem, "id" | "createdAt" | "updatedAt">,
	) => Promise<void>;
	onCategoryCreated: (cat: FAQCategory) => void;
}

const FormModal = ({
	initial,
	categories,
	onClose,
	onSave,
	onCategoryCreated,
}: FormModalProps) => {
	const [question, setQuestion] = useState(initial?.question ?? "");
	const [answer, setAnswer] = useState(initial?.answer ?? "");
	const [category, setCategory] = useState(
		initial?.category ?? categories[0]?.id ?? "",
	);
	const [newCategoryName, setNewCategoryName] = useState("");
	const [showNewCategory, setShowNewCategory] = useState(false);
	const [creatingCategory, setCreatingCategory] = useState(false);
	const [error, setError] = useState("");
	const [saving, setSaving] = useState(false);

	useModalLock(onClose);

	const handleCreateCategory = async () => {
		if (!newCategoryName.trim()) return;
		setCreatingCategory(true);
		try {
			const res = await api.post<FAQCategory>("/faq/categories", {
				name: newCategoryName.trim(),
			});
			onCategoryCreated(res.data);
			setCategory(res.data.id);
			setNewCategoryName("");
			setShowNewCategory(false);
		} catch (e: any) {
			logger.error("[FAQ] Błąd tworzenia kategorii", e);
			setError(e?.response?.data?.error ?? "Nie udało się dodać kategorii.");
		} finally {
			setCreatingCategory(false);
		}
	};

	const handleSubmit = async () => {
		if (!question.trim() || !answer.trim()) {
			setError("Pytanie i odpowiedź są wymagane.");
			return;
		}
		if (!category) {
			setError("Wybierz kategorię.");
			return;
		}

		setError("");
		setSaving(true);
		try {
			await onSave({
				question: question.trim(),
				answer: answer.trim(),
				category,
			});
		} catch (e: any) {
			logger.error("[FAQ] Błąd zapisu", e);
			setError(
				e?.response?.data?.message ??
					"Nie udało się zapisać. Spróbuj ponownie.",
			);
		} finally {
			setSaving(false);
		}
	};

	return createPortal(
		<div className={styles.modalOverlay} onClick={onClose}>
			<div className={styles.modal} onClick={(e) => e.stopPropagation()}>
				<div className={styles.modalHeader}>
					<h3 className={styles.modalTitle}>
						{initial ? "Edytuj pytanie" : "Dodaj pytanie"}
					</h3>
					<button
						className={styles.modalClose}
						onClick={onClose}
						aria-label="Zamknij"
						type="button"
					>
						<X size={18} />
					</button>
				</div>

				<div className={styles.modalBody}>
					<div className={styles.field}>
						<label className={styles.label}>Kategoria</label>
						{!showNewCategory ? (
							<div className={styles.inlineRow}>
								<select
									className={styles.select}
									value={category}
									onChange={(e) => setCategory(e.target.value)}
								>
									<option value="" disabled>
										— wybierz kategorię —
									</option>
									{categories.map((c) => (
										<option key={c.id} value={c.id}>
											{c.name}
										</option>
									))}
								</select>
								<button
									className={`${styles.btn} ${styles.btnSecondary}`}
									onClick={() => setShowNewCategory(true)}
									type="button"
									title="Dodaj nową kategorię"
								>
									<Plus size={15} />
								</button>
							</div>
						) : (
							<div className={styles.inlineRow}>
								<input
									className={styles.input}
									value={newCategoryName}
									onChange={(e) => setNewCategoryName(e.target.value)}
									onKeyDown={(e) => {
										if (e.key === "Enter") handleCreateCategory();
										if (e.key === "Escape") setShowNewCategory(false);
									}}
									placeholder="Nazwa nowej kategorii..."
									autoFocus
								/>
								<button
									className={`${styles.btn} ${styles.btnPrimary}`}
									onClick={handleCreateCategory}
									type="button"
									disabled={creatingCategory || !newCategoryName.trim()}
								>
									{creatingCategory ? "..." : "Dodaj"}
								</button>
								<button
									className={`${styles.btn} ${styles.btnSecondary}`}
									onClick={() => {
										setShowNewCategory(false);
										setNewCategoryName("");
									}}
									type="button"
								>
									<X size={15} />
								</button>
							</div>
						)}
					</div>

					<div className={styles.field}>
						<label className={styles.label}>Pytanie</label>
						<input
							className={styles.input}
							value={question}
							onChange={(e) => setQuestion(e.target.value)}
							placeholder="Wpisz treść pytania..."
						/>
					</div>

					<div className={styles.field}>
						<label className={styles.label}>Odpowiedź</label>
						<textarea
							className={styles.textarea}
							value={answer}
							onChange={(e) => setAnswer(e.target.value)}
							placeholder="Wpisz odpowiedź..."
						/>
					</div>

					{error && <span className={styles.error}>{error}</span>}
				</div>

				<div className={styles.modalFooter}>
					<button
						className={`${styles.btn} ${styles.btnSecondary}`}
						onClick={onClose}
						type="button"
						disabled={saving}
					>
						Anuluj
					</button>
					<button
						className={`${styles.btn} ${styles.btnPrimary}`}
						onClick={handleSubmit}
						type="button"
						disabled={saving}
					>
						{saving ? "Zapisywanie..." : initial ? "Zapisz zmiany" : "Dodaj"}
					</button>
				</div>
			</div>
		</div>,
		document.body,
	);
};

interface FAQProps {
	title?: string;
	userRole?: UserRole;
}

const FAQ = ({ title = "Najczęstsze pytania", userRole }: FAQProps) => {
	const [items, setItems] = useState<FAQItem[]>([]);
	const [categories, setCategories] = useState<FAQCategory[]>([]);
	const [loading, setLoading] = useState(true);
	const [refreshing, setRefreshing] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const [openIds, setOpenIds] = useState<Set<string>>(() => new Set());
	const [search, setSearch] = useState("");
	const [activeCategory, setActiveCategory] = useState<string>("all");

	const [modalOpen, setModalOpen] = useState(false);
	const [editing, setEditing] = useState<FAQItem | null>(null);
	const [categoriesModalOpen, setCategoriesModalOpen] = useState(false);

	const role: UserRole = userRole ?? getUserRole();
	const canManage = role === "board" || role === "admin";

	const loadAll = useCallback(async (isRefresh = false) => {
		if (isRefresh) setRefreshing(true);
		else setLoading(true);
		setError(null);

		try {
			const [catRes, itemsRes] = await Promise.all([
				api.get<FAQCategory[]>("/faq/categories").catch(() => ({ data: [] })),
				api.get<FAQItem[]>("/faq"),
			]);

			setCategories(Array.isArray(catRes.data) ? catRes.data : []);

			const rawData = itemsRes.data;
			if (Array.isArray(rawData)) {
				setItems(rawData);
			} else if (typeof rawData === "string") {
				try {
					const parsed = JSON.parse(rawData);
					setItems(Array.isArray(parsed) ? parsed : []);
				} catch {
					setItems([]);
				}
			} else {
				setItems([]);
			}
		} catch (e: any) {
			logger.error("[FAQ] Błąd pobierania danych", e);
			setError(
				e?.response?.data?.message ?? "Nie udało się pobrać listy pytań.",
			);
			setItems([]);
		} finally {
			setLoading(false);
			setRefreshing(false);
		}
	}, []);

	useEffect(() => {
		loadAll(false);
	}, [loadAll]);

	const countsByCategory = useMemo(() => {
		const map: Record<string, number> = {};
		for (const item of items) {
			map[item.category] = (map[item.category] ?? 0) + 1;
		}
		return map;
	}, [items]);

	const filtered = useMemo(() => {
		const q = search.trim().toLowerCase();
		return items.filter((item) => {
			const matchesCategory =
				activeCategory === "all" || item.category === activeCategory;
			const matchesSearch =
				!q ||
				item.question.toLowerCase().includes(q) ||
				item.answer.toLowerCase().includes(q);
			return matchesCategory && matchesSearch;
		});
	}, [items, search, activeCategory]);

	const toggleItem = (id: string) => {
		setOpenIds((prev) => {
			const next = new Set(prev);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});
	};

	const expandAll = () => setOpenIds(new Set(filtered.map((i) => i.id)));
	const collapseAll = () => setOpenIds(new Set());

	const handleDelete = async (id: string) => {
		if (!confirm("Czy na pewno usunąć to pytanie?")) return;
		try {
			await api.delete(`/faq/${id}`);
			setItems((prev) => prev.filter((i) => i.id !== id));
			setOpenIds((prev) => {
				const next = new Set(prev);
				next.delete(id);
				return next;
			});
		} catch (e: any) {
			logger.error("[FAQ] Błąd usuwania", e);
			alert(e?.response?.data?.message ?? "Nie udało się usunąć pytania.");
		}
	};

	const handleSave = async (
		data: Omit<FAQItem, "id" | "createdAt" | "updatedAt">,
	) => {
		if (editing) {
			const res = await api.put<FAQItem>(`/faq/${editing.id}`, data);
			setItems((prev) => prev.map((i) => (i.id === editing.id ? res.data : i)));
		} else {
			const res = await api.post<FAQItem>("/faq", data);
			setItems((prev) => [res.data, ...prev]);
		}
		setModalOpen(false);
		setEditing(null);
	};

	const getCategoryName = (id: string) =>
		categories.find((c) => c.id === id)?.name ?? "Ogólne";

	return (
		<div className={styles.page}>
			<header className={styles.header}>
				<div className={styles.titleWrap}>
					<span className={styles.titleIcon}>
						<HelpCircle size={22} />
					</span>
					<div>
						<h1 className={styles.title}>{title}</h1>
						<p className={styles.subtitle}>
							Baza odpowiedzi na najczęściej zadawane pytania zespołu.
						</p>
					</div>
				</div>

				<div className={styles.headerActions}>
					<button
						className={`${styles.btn} ${styles.btnSecondary}`}
						onClick={() => loadAll(true)}
						disabled={refreshing}
						type="button"
					>
						<RefreshCw
							size={15}
							className={refreshing ? styles.spinIcon : undefined}
						/>
						Odśwież
					</button>
					{canManage && (
						<>
							<button
								className={`${styles.btn} ${styles.btnSecondary}`}
								onClick={() => setCategoriesModalOpen(true)}
								type="button"
							>
								<Settings2 size={15} />
								Kategorie
							</button>
							<button
								className={`${styles.btn} ${styles.btnPrimary}`}
								onClick={() => {
									setEditing(null);
									setModalOpen(true);
								}}
								type="button"
							>
								<Plus size={16} />
								Dodaj pytanie
							</button>
						</>
					)}
				</div>
			</header>

			<section className={styles.kpiRow}>
				<div className={styles.kpiCard}>
					<span className={styles.kpiLabel}>Wszystkie pytania</span>
					<strong className={styles.kpiValue}>{items.length}</strong>
				</div>
				<div className={styles.kpiCard}>
					<span className={styles.kpiLabel}>Kategorie</span>
					<strong className={styles.kpiValue}>{categories.length}</strong>
				</div>
				<div className={styles.kpiCard}>
					<span className={styles.kpiLabel}>Wyniki w widoku</span>
					<strong className={styles.kpiValue}>{filtered.length}</strong>
				</div>
			</section>

			<section className={styles.panel}>
				<div className={styles.toolbar}>
					<div className={styles.searchBox}>
						<Search size={17} className={styles.searchIcon} />
						<input
							className={styles.searchInput}
							placeholder="Szukaj pytania lub odpowiedzi..."
							value={search}
							onChange={(e) => setSearch(e.target.value)}
						/>
						{search && (
							<button
								type="button"
								className={styles.searchClear}
								onClick={() => setSearch("")}
								aria-label="Wyczyść wyszukiwanie"
							>
								<X size={14} />
							</button>
						)}
					</div>

					{filtered.length > 0 && (
						<div className={styles.accordionControls}>
							<button
								type="button"
								className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}
								onClick={expandAll}
							>
								<ChevronsUpDown size={14} />
								Rozwiń
							</button>
							<button
								type="button"
								className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}
								onClick={collapseAll}
							>
								<ChevronsDownUp size={14} />
								Zwiń
							</button>
						</div>
					)}
				</div>

				{categories.length > 0 && (
					<div className={styles.categoryFilters} role="tablist">
						<button
							className={`${styles.categoryChip} ${
								activeCategory === "all" ? styles.categoryChipActive : ""
							}`}
							onClick={() => setActiveCategory("all")}
							type="button"
						>
							Wszystkie
							<span className={styles.countPill}>{items.length}</span>
						</button>
						{categories.map((c) => (
							<button
								key={c.id}
								className={`${styles.categoryChip} ${
									activeCategory === c.id ? styles.categoryChipActive : ""
								}`}
								onClick={() => setActiveCategory(c.id)}
								type="button"
							>
								{c.name}
								<span className={styles.countPill}>
									{countsByCategory[c.id] ?? 0}
								</span>
							</button>
						))}
					</div>
				)}

				{loading ? (
					<div className={styles.empty}>
						<HelpCircle size={38} strokeWidth={1.5} />
						<span>Ładowanie pytań...</span>
					</div>
				) : error ? (
					<div className={styles.empty}>
						<AlertCircle size={38} strokeWidth={1.5} />
						<span>{error}</span>
						<button
							className={`${styles.btn} ${styles.btnSecondary}`}
							onClick={() => loadAll(true)}
							type="button"
						>
							Spróbuj ponownie
						</button>
					</div>
				) : filtered.length === 0 ? (
					<div className={styles.empty}>
						<Inbox size={38} strokeWidth={1.5} />
						<span>Brak pytań spełniających kryteria.</span>
					</div>
				) : (
					<div className={styles.list}>
						{filtered.map((item) => {
							const isOpen = openIds.has(item.id);
							return (
								<article
									key={item.id}
									className={`${styles.item} ${isOpen ? styles.itemOpen : ""}`}
								>
									<button
										className={styles.itemHeader}
										onClick={() => toggleItem(item.id)}
										aria-expanded={isOpen}
										type="button"
									>
										<span className={styles.categoryBadge}>
											{getCategoryName(item.category)}
										</span>
										<span className={styles.question}>{item.question}</span>
										<span
											className={`${styles.chevron} ${
												isOpen ? styles.chevronOpen : ""
											}`}
										>
											<ChevronDown size={18} />
										</span>
									</button>

									{isOpen && (
										<div className={styles.answerInner}>
											<div className={styles.answer}>{item.answer}</div>

											{canManage && (
												<div className={styles.itemActions}>
													<button
														className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}
														onClick={() => {
															setEditing(item);
															setModalOpen(true);
														}}
														type="button"
													>
														<Pencil size={13} />
														Edytuj
													</button>
													<button
														className={`${styles.btn} ${styles.btnDanger} ${styles.btnSm}`}
														onClick={() => handleDelete(item.id)}
														type="button"
													>
														<Trash2 size={13} />
														Usuń
													</button>
												</div>
											)}
										</div>
									)}
								</article>
							);
						})}
					</div>
				)}
			</section>

			{modalOpen && (
				<FormModal
					initial={editing}
					categories={categories}
					onClose={() => {
						setModalOpen(false);
						setEditing(null);
					}}
					onSave={handleSave}
					onCategoryCreated={(cat) => setCategories((prev) => [...prev, cat])}
				/>
			)}

			{categoriesModalOpen && (
				<CategoriesModal
					categories={categories}
					countsByCategory={countsByCategory}
					onClose={() => setCategoriesModalOpen(false)}
					onCreated={(cat) => setCategories((prev) => [...prev, cat])}
					onDeleted={(id) =>
						setCategories((prev) => prev.filter((c) => c.id !== id))
					}
				/>
			)}
		</div>
	);
};

export default FAQ;
