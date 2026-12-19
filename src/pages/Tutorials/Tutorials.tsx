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
	new_member: <Users size={16} />,
	project_guidelines: <FileText size={16} />,
	contributions: <File size={16} />,
	statute: <BookOpen size={16} />,
	regulations: <FileText size={16} />,
	distinctions: <BadgeCheck size={16} />,
	coordinator: <UserCog size={16} />,
	functional: <UserCheck size={16} />,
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

const isRecent = (iso: string) =>
	(Date.now() - new Date(iso).getTime()) / 86_400_000 <= 7;

const fmtDate = (iso: string) =>
	new Date(iso).toLocaleDateString("pl-PL", {
		year: "numeric",
		month: "short",
		day: "numeric",
	});

const downloadAttachment = async (att: Attachment) => {
	try {
		const url = att.url.startsWith("http")
			? att.url
			: `/api${att.url.startsWith("/uploads") ? att.url : `/uploads/${att.url}`}`;
		const res = await fetch(url, { headers: authHeaders() });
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
				<div key={`${file.name}-${i}`} className={styles.attachmentRow}>
					<File size={14} />
					<span className={styles.attachmentName}>{file.name}</span>
					<span className={styles.attachmentSize}>{file.size || "0 MB"}</span>
					<button
						type="button"
						className={styles.iconBtn}
						onClick={() => downloadAttachment(file)}
						title="Pobierz"
					>
						<Download size={14} />
					</button>
					{onRemove && (
						<button
							type="button"
							className={styles.iconBtnDanger}
							onClick={() => onRemove(i)}
							title="Usuń załącznik"
						>
							<X size={14} />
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
				attachments: form.attachments.filter((a) => a.id),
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
		<div className={styles.overlay} onClick={onClose}>
			<div className={styles.modal} onClick={(e) => e.stopPropagation()}>
				<div className={styles.modalHeader}>
					<h2>{isEdit ? "Edytuj poradnik" : "Nowy poradnik"}</h2>
					<button type="button" className={styles.iconBtn} onClick={onClose}>
						<X size={18} />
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
											if (newRole.trim()) {
												setForm((p) => ({
													...p,
													functionalRoles: [
														...new Set([...p.functionalRoles, newRole.trim()]),
													],
												}));
												setNewRole("");
											}
										}
									}}
								/>
								<button
									type="button"
									className={styles.secondaryBtn}
									onClick={() => {
										if (!newRole.trim()) return;
										setForm((p) => ({
											...p,
											functionalRoles: [
												...new Set([...p.functionalRoles, newRole.trim()]),
											],
										}));
										setNewRole("");
									}}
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
										>
											<X size={12} />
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
									if (!linkName.trim() || !linkUrl.trim()) return;
									setForm((p) => ({
										...p,
										attachments: [
											...p.attachments,
											{
												name: linkName.trim(),
												url: linkUrl.trim(),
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

	const fetchTutorials = useCallback(async () => {
		try {
			setLoading(true);
			const res = await fetch("/api/tutorials", { headers: authHeaders() });
			if (!res.ok) throw new Error("Błąd pobierania");
			const data = await res.json();
			setTutorials(Array.isArray(data) ? data : []);
		} catch (err) {
			logger.error("[Tutorials] Błąd:", err);
			setTutorials([]);
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		fetchTutorials();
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
		const u = user as any;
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
			fullName: `${u.firstName || ""} ${u.lastName || ""}`.trim(),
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
						<BookOpen size={20} />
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
						onClick={fetchTutorials}
					>
						<RefreshCw size={15} />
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
							<Plus size={16} />
							Dodaj poradnik
						</button>
					)}
				</div>
			</header>

			<section className={styles.panel}>
				<div className={styles.tabs} role="tablist">
					<button
						type="button"
						className={`${styles.tab} ${category === "all" ? styles.tabActive : ""}`}
						onClick={() => setCategory("all")}
					>
						Wszystkie
					</button>
					{(Object.keys(CATEGORY_LABELS) as TutorialCategory[]).map((key) => (
						<button
							key={key}
							type="button"
							className={`${styles.tab} ${category === key ? styles.tabActive : ""}`}
							onClick={() => setCategory(key)}
						>
							{CATEGORY_LABELS[key]}
						</button>
					))}
				</div>

				<div className={styles.toolbar}>
					<div className={styles.searchBox}>
						<Search size={16} />
						<input
							value={search}
							onChange={(e) => setSearch(e.target.value)}
							placeholder="Szukaj po tytule, opisie lub autorze..."
						/>
						{search && (
							<button type="button" onClick={() => setSearch("")}>
								<X size={14} />
							</button>
						)}
					</div>

					<select
						className={styles.select}
						value={access}
						onChange={(e) =>
							setAccess(e.target.value as TutorialAccess | "all")
						}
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
										<Calendar size={13} />
										{fmtDate(t.updatedAt)}
									</span>
								</div>

								<div className={styles.cardFooter}>
									<button
										type="button"
										className={styles.secondaryBtn}
										onClick={() => setReaderTutorial(t)}
									>
										<Eye size={14} />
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
											>
												<Edit size={15} />
											</button>
											<button
												type="button"
												className={styles.iconBtnDanger}
												onClick={() =>
													setDeleteTarget({ id: t.id, title: t.title })
												}
												title="Usuń"
											>
												<Trash2 size={15} />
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
					<div className={styles.modal} onClick={(e) => e.stopPropagation()}>
						<div className={styles.modalHeader}>
							<h2>{readerTutorial.title}</h2>
							<button
								type="button"
								className={styles.iconBtn}
								onClick={() => setReaderTutorial(null)}
							>
								<X size={18} />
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
					onSaved={fetchTutorials}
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
