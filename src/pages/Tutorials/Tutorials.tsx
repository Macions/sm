import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
	BadgeCheck,
	BookOpen,
	Calendar,
	Download,
	Edit,
	Eye,
	File,
	FileText,
	Plus,
	RefreshCw,
	Search,
	Trash2,
	UserCheck,
	UserCog,
	Users,
	X,
} from "lucide-react";
import { toast } from "react-hot-toast";
import { useUser } from "@/context/UserContext";
import { hasPermission } from "../../utils/permissions";
import { logger } from "@/utils/logger";
import { ConfirmDialog } from "../../components/common/ConfirmDialog";
import styles from "./Tutorials.module.css";

type TutorialCategory =
	| "new_member"
	| "project_guidelines"
	| "contributions"
	| "statute"
	| "regulations"
	| "distinctions"
	| "coordinator"
	| "functional";

type TutorialAccess = "all" | "coordinator" | "functional" | "board";

type Attachment = {
	id?: string;
	name: string;
	url: string;
	size: string;
	file?: File;
};

type Tutorial = {
	id: string;
	title: string;
	description: string;
	category: TutorialCategory;
	access: TutorialAccess;
	author: string;
	createdAt: string;
	updatedAt: string;
	content: string;
	attachments?: Attachment[];
	functionalRoles?: string[];
};

const CATEGORY_LABELS: Record<TutorialCategory, string> = {
	new_member: "Dla nowych",
	project_guidelines: "Projekty",
	contributions: "Składki",
	statute: "Statut",
	regulations: "Regulamin",
	distinctions: "Wyróżnienia",
	coordinator: "Koordynatorzy",
	functional: "Funkcyjni",
};

const ACCESS_LABELS: Record<TutorialAccess, string> = {
	all: "Wszyscy",
	coordinator: "Koordynatorzy",
	functional: "Funkcyjni",
	board: "Zarząd",
};

const CATEGORY_ICONS: Record<TutorialCategory, React.ReactNode> = {
	new_member: <Users size={16} aria-hidden="true" />,
	project_guidelines: <FileText size={16} aria-hidden="true" />,
	contributions: <File size={16} aria-hidden="true" />,
	statute: <BookOpen size={16} aria-hidden="true" />,
	regulations: <FileText size={16} aria-hidden="true" />,
	distinctions: <BadgeCheck size={16} aria-hidden="true" />,
	coordinator: <UserCog size={16} aria-hidden="true" />,
	functional: <UserCheck size={16} aria-hidden="true" />,
};

const EMPTY_FORM = {
	title: "",
	description: "",
	category: "new_member" as TutorialCategory,
	access: "all" as TutorialAccess,
	author: "",
	content: "",
	attachments: [] as Attachment[],
	functionalRoles: [] as string[],
};

const authHeaders = (): Record<string, string> => {
	const token = localStorage.getItem("accessToken");
	return token ? { Authorization: `Bearer ${token}` } : {};
};

const isRecent = (iso: string) => {
	const ts = new Date(iso).getTime();
	return !Number.isNaN(ts) && (Date.now() - ts) / 86_400_000 <= 7;
};

const fmtDate = (iso: string) => {
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return "—";
	return d.toLocaleDateString("pl-PL", {
		year: "numeric",
		month: "short",
		day: "numeric",
	});
};

const safeAttachmentUrl = (rawUrl: string): string | null => {
	const trimmed = rawUrl.trim();
	if (!trimmed) return null;
	if (trimmed.startsWith("blob:")) return trimmed;
	if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
		try {
			const parsed = new URL(trimmed);
			return parsed.protocol === "http:" || parsed.protocol === "https:"
				? parsed.toString()
				: null;
		} catch {
			return null;
		}
	}
	const cleanPath = trimmed.startsWith("/uploads")
		? trimmed
		: `/uploads/${trimmed.replace(/^\/+/, "")}`;
	return `/api${cleanPath}`;
};

const downloadAttachment = async (att: Attachment) => {
	try {
		const url = safeAttachmentUrl(att.url);
		if (!url) throw new Error("Niepoprawny adres załącznika");
		const res = await fetch(url, {
			headers: url.startsWith("blob:") ? {} : authHeaders(),
		});
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		const blob = await res.blob();
		const objectUrl = URL.createObjectURL(blob);
		const a = document.createElement("a");
		a.href = objectUrl;
		a.download = att.name;
		document.body.appendChild(a);
		a.click();
		a.remove();
		setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
		toast.success("Pobrano plik");
	} catch (err) {
		logger.error("[Tutorials] Błąd pobierania:", err);
		toast.error("Nie udało się pobrać pliku");
	}
};

function AttachmentList({
	items,
	onRemove,
}: {
	items: Attachment[];
	onRemove?: (index: number) => void;
}) {
	if (!items.length) return null;
	return (
		<div className={styles.attachments}>
			{items.map((file, i) => (
				<div
					key={`${file.id ?? file.name}-${i}`}
					className={styles.attachmentRow}
				>
					<File size={14} aria-hidden="true" />
					<span className={styles.attachmentName}>{file.name}</span>
					<span className={styles.attachmentSize}>{file.size || "0 MB"}</span>
					<button
						type="button"
						className={styles.iconBtn}
						onClick={() => downloadAttachment(file)}
						title="Pobierz"
						aria-label={`Pobierz ${file.name}`}
					>
						<Download size={14} aria-hidden="true" />
					</button>
					{onRemove && (
						<button
							type="button"
							className={styles.iconBtnDanger}
							onClick={() => onRemove(i)}
							title="Usuń załącznik"
							aria-label={`Usuń załącznik ${file.name}`}
						>
							<X size={14} aria-hidden="true" />
						</button>
					)}
				</div>
			))}
		</div>
	);
}

function TutorialEditorModal({
	tutorial,
	defaultAuthor,
	onClose,
	onSaved,
}: {
	tutorial: Tutorial | null;
	defaultAuthor: string;
	onClose: () => void;
	onSaved: () => Promise<void>;
}) {
	const isEdit = Boolean(tutorial);
	const [form, setForm] = useState(EMPTY_FORM);
	const [newRole, setNewRole] = useState("");
	const [linkName, setLinkName] = useState("");
	const [linkUrl, setLinkUrl] = useState("");
	const [saving, setSaving] = useState(false);

	useEffect(() => {
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === "Escape" && !saving) onClose();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [onClose, saving]);

	useEffect(() => {
		setForm({
			title: tutorial?.title ?? "",
			description: tutorial?.description ?? "",
			category: tutorial?.category ?? "new_member",
			access: tutorial?.access ?? "all",
			author: tutorial?.author ?? defaultAuthor,
			content: tutorial?.content ?? "",
			attachments: tutorial?.attachments ? [...tutorial.attachments] : [],
			functionalRoles: tutorial?.functionalRoles
				? [...tutorial.functionalRoles]
				: [],
		});
	}, [tutorial, defaultAuthor]);

	const handleFiles = (files: FileList | null) => {
		if (!files?.length) return;
		const added: Attachment[] = [];
		for (const file of Array.from(files)) {
			if (file.size > 10 * 1024 * 1024) {
				toast.error(`${file.name} przekracza 10 MB`);
				continue;
			}
			added.push({
				name: file.name,
				url: URL.createObjectURL(file),
				size: `${(file.size / (1024 * 1024)).toFixed(1)} MB`,
				file,
			});
		}
		if (added.length) {
			setForm((prev) => ({
				...prev,
				attachments: [...prev.attachments, ...added],
			}));
		}
	};

	const removeAttachment = async (index: number) => {
		const target = form.attachments[index];
		if (target?.id) {
			const res = await fetch(`/api/tutorials/attachments/${target.id}`, {
				method: "DELETE",
				headers: authHeaders(),
			});
			if (!res.ok) {
				toast.error("Nie udało się usunąć załącznika");
				return;
			}
		}
		setForm((prev) => ({
			...prev,
			attachments: prev.attachments.filter((_, i) => i !== index),
		}));
	};

	const addRole = () => {
		const clean = newRole.trim();
		if (!clean) return;
		setForm((p) => ({
			...p,
			functionalRoles: [...new Set([...p.functionalRoles, clean])],
		}));
		setNewRole("");
	};

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		setSaving(true);
		try {
			const now = new Date().toISOString().split("T")[0];
			const payload = {
				id: tutorial?.id ?? `tutorial-${Date.now()}`,
				...form,
				createdAt: tutorial?.createdAt ?? now,
				updatedAt: now,
				attachments: form.attachments.filter((a) => a.id || !a.file),
			};

			const fd = new FormData();
			fd.append("data", JSON.stringify(payload));
			form.attachments
				.filter((a) => a.file)
				.forEach((a) => fd.append("files", a.file!));

			const res = await fetch(
				isEdit ? `/api/tutorials/${tutorial!.id}` : "/api/tutorials",
				{
					method: isEdit ? "PUT" : "POST",
					headers: authHeaders(),
					body: fd,
				},
			);
			if (!res.ok) throw new Error(await res.text());
			toast.success(isEdit ? "Zapisano poradnik" : "Dodano poradnik");
			onClose();
			await onSaved();
		} catch (err) {
			logger.error("[Tutorials] Błąd zapisu:", err);
			toast.error("Nie udało się zapisać poradnika");
		} finally {
			setSaving(false);
		}
	};

	return (
		<div className={styles.overlay} onClick={() => !saving && onClose()}>
			<div
				role="dialog"
				aria-modal="true"
				aria-labelledby="tutorial-editor-title"
				className={styles.modal}
				onClick={(e) => e.stopPropagation()}
			>
				<div className={styles.modalHeader}>
					<h2 id="tutorial-editor-title">
						{isEdit ? "Edytuj poradnik" : "Nowy poradnik"}
					</h2>
					<button
						type="button"
						className={styles.iconBtn}
						onClick={onClose}
						disabled={saving}
						aria-label="Zamknij"
					>
						<X size={18} aria-hidden="true" />
					</button>
				</div>

				<form onSubmit={handleSubmit} className={styles.modalBody}>
					<label className={styles.field}>
						<span>Tytuł *</span>
						<input
							required
							value={form.title}
							onChange={(e) => setForm({ ...form, title: e.target.value })}
						/>
					</label>

					<label className={styles.field}>
						<span>Krótki opis *</span>
						<textarea
							required
							rows={2}
							value={form.description}
							onChange={(e) =>
								setForm({ ...form, description: e.target.value })
							}
						/>
					</label>

					<div className={styles.row2}>
						<label className={styles.field}>
							<span>Kategoria</span>
							<select
								value={form.category}
								onChange={(e) =>
									setForm({
										...form,
										category: e.target.value as TutorialCategory,
									})
								}
							>
								{Object.entries(CATEGORY_LABELS).map(([k, label]) => (
									<option key={k} value={k}>
										{label}
									</option>
								))}
							</select>
						</label>

						<label className={styles.field}>
							<span>Dostępność</span>
							<select
								value={form.access}
								onChange={(e) =>
									setForm({
										...form,
										access: e.target.value as TutorialAccess,
									})
								}
							>
								{Object.entries(ACCESS_LABELS).map(([k, label]) => (
									<option key={k} value={k}>
										{label}
									</option>
								))}
							</select>
						</label>
					</div>

					<label className={styles.field}>
						<span>Autor *</span>
						<input
							required
							value={form.author}
							onChange={(e) => setForm({ ...form, author: e.target.value })}
						/>
					</label>

					{form.category === "functional" && (
						<div className={styles.field}>
							<span>Stanowiska</span>
							<div className={styles.inlineRow}>
								<input
									value={newRole}
									placeholder="np. Skarbnik"
									onChange={(e) => setNewRole(e.target.value)}
									onKeyDown={(e) => {
										if (e.key === "Enter") {
											e.preventDefault();
											addRole();
										}
									}}
								/>
								<button
									type="button"
									className={styles.secondaryBtn}
									onClick={addRole}
								>
									Dodaj
								</button>
							</div>
							<div className={styles.chips}>
								{form.functionalRoles.map((r) => (
									<span key={r} className={styles.chip}>
										{r}
										<button
											type="button"
											onClick={() =>
												setForm((p) => ({
													...p,
													functionalRoles: p.functionalRoles.filter(
														(x) => x !== r,
													),
												}))
											}
											aria-label={`Usuń stanowisko ${r}`}
										>
											<X size={12} aria-hidden="true" />
										</button>
									</span>
								))}
							</div>
						</div>
					)}

					<label className={styles.field}>
						<span>Treść poradnika</span>
						<textarea
							rows={6}
							value={form.content}
							onChange={(e) => setForm({ ...form, content: e.target.value })}
						/>
					</label>

					<div className={styles.field}>
						<span>Załączniki</span>
						<div className={styles.inlineRow}>
							<input
								type="file"
								multiple
								onChange={(e) => handleFiles(e.target.files)}
							/>
						</div>
						<div className={styles.inlineRow}>
							<input
								placeholder="Nazwa linku"
								value={linkName}
								onChange={(e) => setLinkName(e.target.value)}
							/>
							<input
								placeholder="https://..."
								value={linkUrl}
								onChange={(e) => setLinkUrl(e.target.value)}
							/>
							<button
								type="button"
								className={styles.secondaryBtn}
								onClick={() => {
									const cleanUrl = safeAttachmentUrl(linkUrl);
									if (!linkName.trim() || !cleanUrl) {
										toast.error("Podaj nazwę oraz poprawny link http(s)");
										return;
									}
									setForm((p) => ({
										...p,
										attachments: [
											...p.attachments,
											{
												name: linkName.trim(),
												url: cleanUrl,
												size: "Link",
											},
										],
									}));
									setLinkName("");
									setLinkUrl("");
								}}
							>
								Link
							</button>
						</div>
						<AttachmentList
							items={form.attachments}
							onRemove={removeAttachment}
						/>
					</div>

					<div className={styles.modalFooter}>
						<button
							type="button"
							className={styles.secondaryBtn}
							onClick={onClose}
							disabled={saving}
						>
							Anuluj
						</button>
						<button
							type="submit"
							className={styles.primaryBtn}
							disabled={saving}
						>
							{saving ? "Zapisywanie..." : "Zapisz"}
						</button>
					</div>
				</form>
			</div>
		</div>
	);
}

export default function Tutorials() {
	const { user } = useUser();
	const [tutorials, setTutorials] = useState<Tutorial[]>([]);
	const [loading, setLoading] = useState(true);
	const [search, setSearch] = useState("");
	const [category, setCategory] = useState<TutorialCategory | "all">("all");
	const [access, setAccess] = useState<TutorialAccess | "all">("all");

	const [readerTutorial, setReaderTutorial] = useState<Tutorial | null>(null);
	const [editorOpen, setEditorOpen] = useState(false);
	const [editingTutorial, setEditingTutorial] = useState<Tutorial | null>(null);
	const [deleteTarget, setDeleteTarget] = useState<{
		id: string;
		title: string;
	} | null>(null);

	useEffect(() => {
		if (!readerTutorial) return;
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === "Escape") setReaderTutorial(null);
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [readerTutorial]);

	const fetchTutorials = useCallback(async (signal?: AbortSignal) => {
		try {
			setLoading(true);
			const res = await fetch("/api/tutorials", {
				headers: authHeaders(),
				signal,
			});
			if (!res.ok) throw new Error("Błąd pobierania");
			const data = await res.json();
			if (!signal?.aborted) {
				setTutorials(Array.isArray(data) ? data : []);
			}
		} catch (err) {
			if ((err as Error)?.name === "AbortError") return;
			logger.error("[Tutorials] Błąd:", err);
			if (!signal?.aborted) setTutorials([]);
		} finally {
			if (!signal?.aborted) setLoading(false);
		}
	}, []);

	useEffect(() => {
		const controller = new AbortController();
		fetchTutorials(controller.signal);
		return () => controller.abort();
	}, [fetchTutorials]);

	const roleMeta = useMemo(() => {
		if (!user) {
			return {
				role: "member",
				functionalRole: "",
				isElevated: false,
				isCoordinator: false,
				canManage: false,
				fullName: "",
			};
		}
		const u = user as Record<string, unknown>;
		const role = String(u.role || "member");
		const functionalRole = String(
			u.function || u.functional_role || u.functionalRole || "",
		);
		const isElevated = role === "admin" || role === "board";
		const isCoordinator =
			isElevated ||
			role === "coordinator" ||
			u.isTeamCoordinator === true ||
			u.isPillarCoordinator === true ||
			functionalRole.toLowerCase().includes("koordynator");
		const canManage = isCoordinator || hasPermission(role, "canManageGuides");

		return {
			role,
			functionalRole,
			isElevated,
			isCoordinator,
			canManage,
			fullName:
				`${String(u.firstName || "")} ${String(u.lastName || "")}`.trim(),
		};
	}, [user]);

	const visibleTutorials = useMemo(() => {
		const q = search.trim().toLowerCase();
		return tutorials.filter((t) => {
			if (category !== "all" && t.category !== category) return false;
			if (access !== "all" && t.access !== access) return false;

			if (!roleMeta.isElevated && t.access !== "all") {
				if (t.access === "board") return false;
				if (t.access === "coordinator" && !roleMeta.isCoordinator) return false;
				if (
					t.access === "functional" &&
					!roleMeta.isCoordinator &&
					t.functionalRoles?.length &&
					!t.functionalRoles.includes(roleMeta.functionalRole)
				) {
					return false;
				}
			}

			if (!q) return true;
			return (
				t.title.toLowerCase().includes(q) ||
				t.description.toLowerCase().includes(q) ||
				t.author.toLowerCase().includes(q)
			);
		});
	}, [tutorials, search, category, access, roleMeta]);

	const confirmDelete = async () => {
		if (!deleteTarget) return;
		try {
			const res = await fetch(`/api/tutorials/${deleteTarget.id}`, {
				method: "DELETE",
				headers: authHeaders(),
			});
			if (!res.ok) throw new Error("Błąd usuwania");
			toast.success(`Usunięto „${deleteTarget.title}”`);
			await fetchTutorials();
		} catch (err) {
			logger.error("[Tutorials] Błąd usuwania:", err);
			toast.error("Nie udało się usunąć poradnika");
		} finally {
			setDeleteTarget(null);
		}
	};

	return (
		<div className={styles.page}>
			<header className={styles.header}>
				<div className={styles.titleWrap}>
					<span className={styles.titleIcon}>
						<BookOpen size={20} aria-hidden="true" />
					</span>
					<div>
						<h1>Poradniki i dokumenty</h1>
						<p>Baza wiedzy, regulaminy oraz instrukcje dla zespołu.</p>
					</div>
				</div>

				<div className={styles.headerActions}>
					<button
						type="button"
						className={styles.secondaryBtn}
						onClick={() => fetchTutorials()}
					>
						<RefreshCw size={15} aria-hidden="true" />
						Odśwież
					</button>
					{roleMeta.canManage && (
						<button
							type="button"
							className={styles.primaryBtn}
							onClick={() => {
								setEditingTutorial(null);
								setEditorOpen(true);
							}}
						>
							<Plus size={16} aria-hidden="true" />
							Dodaj poradnik
						</button>
					)}
				</div>
			</header>

			<section className={styles.panel}>
				<div
					className={styles.tabs}
					role="tablist"
					aria-label="Kategorie poradników"
				>
					<button
						type="button"
						role="tab"
						aria-selected={category === "all"}
						className={`${styles.tab} ${category === "all" ? styles.tabActive : ""}`}
						onClick={() => setCategory("all")}
					>
						Wszystkie
					</button>
					{(Object.keys(CATEGORY_LABELS) as TutorialCategory[]).map((key) => (
						<button
							key={key}
							type="button"
							role="tab"
							aria-selected={category === key}
							className={`${styles.tab} ${category === key ? styles.tabActive : ""}`}
							onClick={() => setCategory(key)}
						>
							{CATEGORY_LABELS[key]}
						</button>
					))}
				</div>

				<div className={styles.toolbar}>
					<div className={styles.searchBox}>
						<Search size={16} aria-hidden="true" />
						<input
							value={search}
							onChange={(e) => setSearch(e.target.value)}
							placeholder="Szukaj po tytule, opisie lub autorze..."
							aria-label="Szukaj poradnika"
						/>
						{search && (
							<button
								type="button"
								onClick={() => setSearch("")}
								aria-label="Wyczyść wyszukiwanie"
							>
								<X size={14} aria-hidden="true" />
							</button>
						)}
					</div>

					<select
						className={styles.select}
						value={access}
						onChange={(e) =>
							setAccess(e.target.value as TutorialAccess | "all")
						}
						aria-label="Filtruj po poziomie dostępu"
					>
						<option value="all">Wszystkie poziomy dostępu</option>
						{(Object.keys(ACCESS_LABELS) as TutorialAccess[]).map((k) => (
							<option key={k} value={k}>
								{ACCESS_LABELS[k]}
							</option>
						))}
					</select>
				</div>

				{loading ? (
					<div className={styles.empty}>Ładowanie poradników...</div>
				) : visibleTutorials.length === 0 ? (
					<div className={styles.empty}>
						Brak poradników spełniających kryteria.
					</div>
				) : (
					<div className={styles.grid}>
						{visibleTutorials.map((t) => (
							<article key={t.id} className={styles.card}>
								<div className={styles.cardTop}>
									<span className={styles.categoryBadge}>
										{CATEGORY_ICONS[t.category]}
										{CATEGORY_LABELS[t.category]}
									</span>
									<div className={styles.badges}>
										{isRecent(t.updatedAt) && (
											<span className={styles.badgeNew}>Nowy</span>
										)}
										<span className={styles.accessBadge}>
											{ACCESS_LABELS[t.access]}
										</span>
									</div>
								</div>

								<h3 className={styles.cardTitle}>{t.title}</h3>
								<p className={styles.cardDesc}>{t.description}</p>

								<div className={styles.cardMeta}>
									<span>{t.author}</span>
									<span>
										<Calendar size={13} aria-hidden="true" />
										{fmtDate(t.updatedAt)}
									</span>
								</div>

								<div className={styles.cardFooter}>
									<button
										type="button"
										className={styles.secondaryBtn}
										onClick={() => setReaderTutorial(t)}
									>
										<Eye size={14} aria-hidden="true" />
										Czytaj
									</button>

									{roleMeta.canManage && (
										<div className={styles.cardActions}>
											<button
												type="button"
												className={styles.iconBtn}
												onClick={() => {
													setEditingTutorial(t);
													setEditorOpen(true);
												}}
												title="Edytuj"
												aria-label={`Edytuj ${t.title}`}
											>
												<Edit size={15} aria-hidden="true" />
											</button>
											<button
												type="button"
												className={styles.iconBtnDanger}
												onClick={() =>
													setDeleteTarget({ id: t.id, title: t.title })
												}
												title="Usuń"
												aria-label={`Usuń ${t.title}`}
											>
												<Trash2 size={15} aria-hidden="true" />
											</button>
										</div>
									)}
								</div>
							</article>
						))}
					</div>
				)}
			</section>

			{readerTutorial && (
				<div className={styles.overlay} onClick={() => setReaderTutorial(null)}>
					<div
						role="dialog"
						aria-modal="true"
						aria-labelledby="tutorial-reader-title"
						className={styles.modal}
						onClick={(e) => e.stopPropagation()}
					>
						<div className={styles.modalHeader}>
							<h2 id="tutorial-reader-title">{readerTutorial.title}</h2>
							<button
								type="button"
								className={styles.iconBtn}
								onClick={() => setReaderTutorial(null)}
								aria-label="Zamknij"
							>
								<X size={18} aria-hidden="true" />
							</button>
						</div>
						<div className={styles.modalBody}>
							<p className={styles.readerLead}>{readerTutorial.description}</p>
							{readerTutorial.content && (
								<div className={styles.readerContent}>
									{readerTutorial.content}
								</div>
							)}
							<AttachmentList items={readerTutorial.attachments || []} />
						</div>
					</div>
				</div>
			)}

			{editorOpen && (
				<TutorialEditorModal
					tutorial={editingTutorial}
					defaultAuthor={roleMeta.fullName}
					onClose={() => {
						setEditorOpen(false);
						setEditingTutorial(null);
					}}
					onSaved={() => fetchTutorials()}
				/>
			)}

			<ConfirmDialog
				isOpen={Boolean(deleteTarget)}
				title="Usuń poradnik"
				message={`Czy na pewno chcesz usunąć „${deleteTarget?.title ?? ""}”?`}
				confirmText="Usuń"
				cancelText="Anuluj"
				onConfirm={confirmDelete}
				onCancel={() => setDeleteTarget(null)}
			/>
		</div>
	);
}
