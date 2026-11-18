// src/pages/Newsletter/Newsletter.tsx
import { useEffect, useMemo, useRef, useState } from "react";
import {
	listCampaigns,
	createCampaign,
	sendCampaign,
	deleteCampaign,
	listSubscribers,
	addSubscriber,
	removeSubscriber,
	importSubscribersCsv,
	type Campaign,
	type Subscriber,
} from "../../api/newsletter.api";
import styles from "./Newsletter.module.css";
import {
	Search,
	Plus,
	Eye,
	Copy,
	Send,
	Trash2,
	RefreshCw,
	X,
	Mail,
	Users,
	BarChart3,
	CheckCircle2,
	FileEdit,
	AlertCircle,
	Calendar,
	UserPlus,
	Upload,
} from "lucide-react";

type Tab = "campaigns" | "subscribers";
type SortKey = "created_desc" | "created_asc" | "name" | "status";
type StatusFilter = "all" | "draft" | "sent" | "failed" | "sending";

export default function Newsletter() {
	const [campaigns, setCampaigns] = useState<Campaign[]>([]);
	const [subscribers, setSubscribers] = useState<Subscriber[]>([]);
	const [loading, setLoading] = useState(true);
	const [loadingSubs, setLoadingSubs] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [success, setSuccess] = useState<string | null>(null);
	const [sendingId, setSendingId] = useState<number | null>(null);
	const [deletingId, setDeletingId] = useState<number | null>(null);
	const [showForm, setShowForm] = useState(false);
	const [tab, setTab] = useState<Tab>("campaigns");
	const [preview, setPreview] = useState<Campaign | null>(null);
	const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
	const [sortKey, setSortKey] = useState<SortKey>("created_desc");
	const [search, setSearch] = useState("");

	// Subskrybenci — ręczne dodawanie/usuwanie/import
	const [newEmail, setNewEmail] = useState("");
	const [adding, setAdding] = useState(false);
	const [deletingSubId, setDeletingSubId] = useState<number | null>(null);
	const [importing, setImporting] = useState(false);
	const fileInputRef = useRef<HTMLInputElement>(null);

	const [form, setForm] = useState({
		name: "",
		subject: "",
		preheader: "",
		html_content: "",
	});

	async function load() {
		setLoading(true);
		setError(null);
		try {
			const data = await listCampaigns();
			setCampaigns(data);
		} catch (e: any) {
			setError(e?.response?.data?.error || "Nie udało się pobrać kampanii");
		} finally {
			setLoading(false);
		}
	}

	async function loadSubscribers() {
		setLoadingSubs(true);
		try {
			const data = await listSubscribers();
			setSubscribers(data);
		} catch (e: any) {
			setError(
				e?.response?.data?.error || "Nie udało się pobrać subskrybentów",
			);
		} finally {
			setLoadingSubs(false);
		}
	}

	useEffect(() => {
		load();
	}, []);

	useEffect(() => {
		if (tab === "subscribers" && subscribers.length === 0) {
			loadSubscribers();
		}
	}, [tab]);

	const stats = useMemo(() => {
		const total = campaigns.length;
		const sent = campaigns.filter((c) => c.status === "sent").length;
		const drafts = campaigns.filter((c) => c.status === "draft").length;
		const failed = campaigns.filter((c) => c.status === "failed").length;
		const totalRecipients = campaigns.reduce(
			(acc, c) => acc + (c.sent_count || 0),
			0,
		);
		const lastSent = campaigns
			.filter((c) => c.sent_at)
			.sort(
				(a, b) =>
					new Date(b.sent_at!).getTime() - new Date(a.sent_at!).getTime(),
			)[0];
		return { total, sent, drafts, failed, totalRecipients, lastSent };
	}, [campaigns]);

	const filteredCampaigns = useMemo(() => {
		let list = [...campaigns];
		if (statusFilter !== "all") {
			list = list.filter((c) => c.status === statusFilter);
		}
		if (search.trim()) {
			const q = search.toLowerCase();
			list = list.filter(
				(c) =>
					c.name.toLowerCase().includes(q) ||
					c.subject.toLowerCase().includes(q),
			);
		}
		list.sort((a, b) => {
			switch (sortKey) {
				case "created_asc":
					return (
						new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
					);
				case "name":
					return a.name.localeCompare(b.name, "pl");
				case "status":
					return a.status.localeCompare(b.status);
				case "created_desc":
				default:
					return (
						new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
					);
			}
		});
		return list;
	}, [campaigns, statusFilter, sortKey, search]);

	async function handleCreate(e: React.FormEvent) {
		e.preventDefault();
		setError(null);
		setSuccess(null);
		try {
			await createCampaign({
				name: form.name,
				subject: form.subject,
				preheader: form.preheader || undefined,
				html_content: form.html_content,
			});
			setForm({ name: "", subject: "", preheader: "", html_content: "" });
			setShowForm(false);
			setSuccess("Kampania utworzona jako szkic.");
			await load();
		} catch (e: any) {
			setError(e?.response?.data?.error || "Nie udało się utworzyć kampanii");
		}
	}

	async function handleSend(id: number) {
		if (!confirm("Wysłać tę kampanię do wszystkich subskrybentów?")) return;
		setError(null);
		setSuccess(null);
		setSendingId(id);
		try {
			const res = await sendCampaign(id);
			setSuccess(
				`Kampania wysłana do ${res.recipients} odbiorców (Brevo ID: ${res.brevoCampaignId}).`,
			);
			await load();
		} catch (e: any) {
			setError(e?.response?.data?.error || "Nie udało się wysłać kampanii");
		} finally {
			setSendingId(null);
		}
	}

	async function handleDelete(id: number) {
		if (!confirm("Usunąć tę kampanię (szkic)?")) return;
		setError(null);
		setSuccess(null);
		setDeletingId(id);
		try {
			await deleteCampaign(id);
			setSuccess("Kampania usunięta.");
			await load();
		} catch (e: any) {
			setError(e?.response?.data?.error || "Nie udało się usunąć kampanii");
		} finally {
			setDeletingId(null);
		}
	}

	function handleDuplicate(c: Campaign) {
		setForm({
			name: `${c.name} (kopia)`,
			subject: c.subject,
			preheader: c.preheader || "",
			html_content: c.html_content,
		});
		setShowForm(true);
		setTab("campaigns");
		window.scrollTo({ top: 0, behavior: "smooth" });
	}

	async function handleAddSubscriber(e: React.FormEvent) {
		e.preventDefault();
		if (!newEmail.trim()) return;
		setAdding(true);
		setError(null);
		setSuccess(null);
		try {
			await addSubscriber(newEmail.trim());
			setNewEmail("");
			setSuccess("Subskrybent dodany.");
			await loadSubscribers();
		} catch (e: any) {
			setError(e?.response?.data?.error || "Nie udało się dodać subskrybenta");
		} finally {
			setAdding(false);
		}
	}

	async function handleRemoveSubscriber(id: number) {
		if (!confirm("Usunąć tego subskrybenta?")) return;
		setDeletingSubId(id);
		setError(null);
		setSuccess(null);
		try {
			await removeSubscriber(id);
			setSuccess("Subskrybent usunięty.");
			await loadSubscribers();
		} catch (e: any) {
			setError(e?.response?.data?.error || "Nie udało się usunąć subskrybenta");
		} finally {
			setDeletingSubId(null);
		}
	}

	async function handleImportCsv(e: React.ChangeEvent<HTMLInputElement>) {
		const file = e.target.files?.[0];
		if (!file) return;
		setImporting(true);
		setError(null);
		setSuccess(null);
		try {
			const res = await importSubscribersCsv(file);
			setSuccess(
				`Zaimportowano ${res.added ?? 0} nowych, pominięto ${res.skipped ?? 0}.`,
			);
			await loadSubscribers();
		} catch (e: any) {
			setError(e?.response?.data?.error || "Nie udało się zaimportować CSV");
		} finally {
			setImporting(false);
			if (fileInputRef.current) fileInputRef.current.value = "";
		}
	}

	function statusBadge(c: Campaign) {
		const map: Record<string, { label: string; cls: string }> = {
			draft: { label: "Szkic", cls: styles.badgeDraft },
			sent: { label: "Wysłana", cls: styles.badgeSent },
			failed: { label: "Błąd", cls: styles.badgeFailed },
			sending: { label: "Wysyłanie", cls: styles.badgeSending },
		};
		const s = map[c.status] || map.draft;
		return <span className={`${styles.badge} ${s.cls}`}>{s.label}</span>;
	}

	return (
		<div className={styles.container}>
			{/* HEADER */}
			<div className={styles.header}>
				<div>
					<h1 className={styles.title}>Newsletter</h1>
					<p className={styles.subtitle}>
						Zarządzaj kampaniami, subskrybentami i wysyłką e-maili
					</p>
				</div>
				<button
					className={`${styles.btn} ${styles.btnPrimary}`}
					onClick={() => setShowForm((v) => !v)}
				>
					{showForm ? (
						<>
							<X size={16} /> Anuluj
						</>
					) : (
						<>
							<Plus size={16} /> Nowa kampania
						</>
					)}
				</button>
			</div>

			{/* ALERTY */}
			{error && <div className={styles.error}>{error}</div>}
			{success && <div className={styles.success}>{success}</div>}

			{/* STATYSTYKI */}
			<div className={styles.statsGrid}>
				<div className={styles.statCard}>
					<BarChart3 size={20} className={styles.statIcon} />
					<div className={styles.statValue}>{stats.total}</div>
					<div className={styles.statLabel}>Wszystkie kampanie</div>
				</div>
				<div className={styles.statCard}>
					<CheckCircle2 size={20} className={styles.statIcon} />
					<div className={styles.statValue}>{stats.sent}</div>
					<div className={styles.statLabel}>Wysłane</div>
				</div>
				<div className={styles.statCard}>
					<FileEdit size={20} className={styles.statIcon} />
					<div className={styles.statValue}>{stats.drafts}</div>
					<div className={styles.statLabel}>Szkice</div>
				</div>
				<div className={styles.statCard}>
					<AlertCircle size={20} className={styles.statIcon} />
					<div className={styles.statValue}>{stats.failed}</div>
					<div className={styles.statLabel}>Błędy</div>
				</div>
				<div className={styles.statCard}>
					<Users size={20} className={styles.statIcon} />
					<div className={styles.statValue}>{stats.totalRecipients}</div>
					<div className={styles.statLabel}>Łącznie odbiorców</div>
				</div>
				<div className={styles.statCard}>
					<Calendar size={20} className={styles.statIcon} />
					<div className={styles.statValue}>
						{stats.lastSent?.sent_at
							? new Date(stats.lastSent.sent_at).toLocaleDateString("pl-PL")
							: "—"}
					</div>
					<div className={styles.statLabel}>Ostatnia wysyłka</div>
				</div>
			</div>

			{/* FORMULARZ */}
			{showForm && (
				<div className={styles.card}>
					<h2 className={styles.cardTitle}>Nowa kampania</h2>
					<form className={styles.form} onSubmit={handleCreate}>
						<div className={styles.formRow}>
							<div className={styles.field}>
								<label className={styles.label}>
									Nazwa kampanii (wewnętrzna)
								</label>
								<input
									className={styles.input}
									value={form.name}
									onChange={(e) => setForm({ ...form, name: e.target.value })}
									placeholder="np. Newsletter listopadowy"
									required
								/>
							</div>
							<div className={styles.field}>
								<label className={styles.label}>Temat (subject)</label>
								<input
									className={styles.input}
									value={form.subject}
									onChange={(e) =>
										setForm({ ...form, subject: e.target.value })
									}
									placeholder="np. Nowości w Siłach Młodych"
									required
								/>
							</div>
						</div>
						<div className={styles.field}>
							<label className={styles.label}>Preheader (opcjonalnie)</label>
							<input
								className={styles.input}
								value={form.preheader}
								onChange={(e) =>
									setForm({ ...form, preheader: e.target.value })
								}
								placeholder="Krótki tekst widoczny w kliencie poczty obok tematu"
							/>
						</div>
						<div className={styles.field}>
							<label className={styles.label}>Treść (HTML)</label>
							<textarea
								className={styles.textarea}
								value={form.html_content}
								onChange={(e) =>
									setForm({ ...form, html_content: e.target.value })
								}
								placeholder="<h1>Cześć!</h1><p>Treść newslettera...</p>"
								required
							/>
						</div>
						<div className={styles.actions}>
							<button
								type="button"
								className={`${styles.btn} ${styles.btnSecondary}`}
								onClick={() => setShowForm(false)}
							>
								<X size={16} /> Anuluj
							</button>
							<button
								type="submit"
								className={`${styles.btn} ${styles.btnPrimary}`}
							>
								<FileEdit size={16} /> Zapisz jako szkic
							</button>
						</div>
					</form>
				</div>
			)}

			{/* ZAKŁADKI */}
			<div className={styles.tabs}>
				<button
					className={`${styles.tab} ${tab === "campaigns" ? styles.tabActive : ""}`}
					onClick={() => setTab("campaigns")}
				>
					<Mail size={16} /> Kampanie ({stats.total})
				</button>
				<button
					className={`${styles.tab} ${tab === "subscribers" ? styles.tabActive : ""}`}
					onClick={() => setTab("subscribers")}
				>
					<Users size={16} /> Subskrybenci ({subscribers.length})
				</button>
			</div>

			{/* KAMPANIE */}
			{tab === "campaigns" && (
				<>
					<div className={styles.toolbar}>
						<div className={styles.searchWrapper}>
							<Search size={16} className={styles.searchIcon} />
							<input
								className={styles.searchInput}
								placeholder="Szukaj po nazwie lub temacie..."
								value={search}
								onChange={(e) => setSearch(e.target.value)}
							/>
						</div>
						<select
							className={styles.select}
							value={statusFilter}
							onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
						>
							<option value="all">Wszystkie statusy</option>
							<option value="draft">Szkice</option>
							<option value="sent">Wysłane</option>
							<option value="failed">Błędy</option>
							<option value="sending">Wysyłanie</option>
						</select>
						<select
							className={styles.select}
							value={sortKey}
							onChange={(e) => setSortKey(e.target.value as SortKey)}
						>
							<option value="created_desc">Najnowsze</option>
							<option value="created_asc">Najstarsze</option>
							<option value="name">Nazwa A–Z</option>
							<option value="status">Status</option>
						</select>
						<button
							className={`${styles.btn} ${styles.btnSecondary}`}
							onClick={load}
						>
							<RefreshCw size={16} /> Odśwież
						</button>
					</div>

					{loading ? (
						<div className={styles.empty}>Ładowanie...</div>
					) : filteredCampaigns.length === 0 ? (
						<div className={styles.empty}>
							{stats.total === 0
								? "Nie ma jeszcze żadnych kampanii. Kliknij „+ Nowa kampania”, żeby utworzyć pierwszą."
								: "Brak kampanii spełniających kryteria."}
						</div>
					) : (
						<div className={styles.campaignList}>
							{filteredCampaigns.map((c) => (
								<div key={c.id} className={styles.campaignItem}>
									<div className={styles.campaignInfo}>
										<div className={styles.campaignSubject}>{c.subject}</div>
										<div className={styles.campaignMeta}>
											{c.name} ·{" "}
											{new Date(c.created_at).toLocaleString("pl-PL")}
											{c.status === "sent" && c.sent_at && (
												<>
													{" "}
													· wysłano{" "}
													{new Date(c.sent_at).toLocaleString("pl-PL")}
												</>
											)}
											{c.status === "sent" && ` · ${c.sent_count} odbiorców`}
											{c.brevo_campaign_id && (
												<> · Brevo ID: {c.brevo_campaign_id}</>
											)}
										</div>
									</div>
									<div className={styles.campaignActions}>
										{statusBadge(c)}
										<button
											className={`${styles.btn} ${styles.btnSecondary}`}
											onClick={() => setPreview(c)}
										>
											<Eye size={16} /> Podgląd
										</button>
										<button
											className={`${styles.btn} ${styles.btnSecondary}`}
											onClick={() => handleDuplicate(c)}
										>
											<Copy size={16} /> Duplikuj
										</button>
										{c.status === "draft" && (
											<>
												<button
													className={`${styles.btn} ${styles.btnPrimary}`}
													onClick={() => handleSend(c.id)}
													disabled={sendingId === c.id}
												>
													<Send size={16} />{" "}
													{sendingId === c.id ? "Wysyłanie..." : "Wyślij"}
												</button>
												<button
													className={`${styles.btn} ${styles.btnDanger}`}
													onClick={() => handleDelete(c.id)}
													disabled={deletingId === c.id}
												>
													<Trash2 size={16} />{" "}
													{deletingId === c.id ? "Usuwanie..." : "Usuń"}
												</button>
											</>
										)}
									</div>
								</div>
							))}
						</div>
					)}
				</>
			)}

			{/* SUBSKRYBENCI */}
			{tab === "subscribers" && (
				<>
					{/* Pasek akcji — dodaj / import */}
					<form
						className={styles.subscriberAddForm}
						onSubmit={handleAddSubscriber}
					>
						<input
							className={styles.input}
							type="email"
							placeholder="nowy@email.pl"
							value={newEmail}
							onChange={(e) => setNewEmail(e.target.value)}
							required
						/>
						<button
							type="submit"
							className={`${styles.btn} ${styles.btnPrimary}`}
							disabled={adding}
						>
							<UserPlus size={16} />{" "}
							{adding ? "Dodawanie..." : "Dodaj subskrybenta"}
						</button>
						<input
							ref={fileInputRef}
							type="file"
							accept=".csv"
							style={{ display: "none" }}
							onChange={handleImportCsv}
						/>
						<button
							type="button"
							className={`${styles.btn} ${styles.btnSecondary}`}
							onClick={() => fileInputRef.current?.click()}
							disabled={importing}
						>
							<Upload size={16} />{" "}
							{importing ? "Importowanie..." : "Importuj CSV"}
						</button>
					</form>

					{loadingSubs ? (
						<div className={styles.empty}>Ładowanie subskrybentów...</div>
					) : subscribers.length === 0 ? (
						<div className={styles.empty}>
							Brak subskrybentów. Dodaj pierwszego powyżej albo zaimportuj CSV z
							Google Forms.
						</div>
					) : (
						<div className={styles.subscriberList}>
							<div className={styles.subscriberHeader}>
								<span>E-mail</span>
								<span>Status</span>
								<span>Zapisano</span>
								<span>Potwierdzono</span>
								<span></span>
							</div>
							{subscribers.map((s) => (
								<div key={s.id} className={styles.subscriberRow}>
									<span className={styles.subscriberEmail}>{s.email}</span>
									<span>
										<span
											className={`${styles.badge} ${
												s.status === "active"
													? styles.badgeSent
													: s.status === "pending"
														? styles.badgeSending
														: styles.badgeFailed
											}`}
										>
											{s.status === "active"
												? "Aktywny"
												: s.status === "pending"
													? "Oczekuje"
													: "Wypisany"}
										</span>
									</span>
									<span className={styles.subscriberDate}>
										{new Date(s.created_at).toLocaleDateString("pl-PL")}
									</span>
									<span className={styles.subscriberDate}>
										{s.confirmed_at
											? new Date(s.confirmed_at).toLocaleDateString("pl-PL")
											: "—"}
									</span>
									<span>
										<button
											className={`${styles.btn} ${styles.btnDanger}`}
											onClick={() => handleRemoveSubscriber(s.id)}
											disabled={deletingSubId === s.id}
											title="Usuń subskrybenta"
										>
											<Trash2 size={14} />
										</button>
									</span>
								</div>
							))}
						</div>
					)}
				</>
			)}

			{/* MODAL PODGLĄDU */}
			{preview && (
				<div className={styles.modalOverlay} onClick={() => setPreview(null)}>
					<div className={styles.modal} onClick={(e) => e.stopPropagation()}>
						<div className={styles.modalHeader}>
							<div>
								<h2 className={styles.modalTitle}>{preview.subject}</h2>
								<p className={styles.modalSubtitle}>{preview.name}</p>
							</div>
							<button
								className={styles.modalClose}
								onClick={() => setPreview(null)}
							>
								<X size={20} />
							</button>
						</div>
						<div className={styles.modalMeta}>
							{statusBadge(preview)}
							{preview.brevo_campaign_id && (
								<span className={styles.metaItem}>
									Brevo ID: {preview.brevo_campaign_id}
								</span>
							)}
							{preview.sent_at && (
								<span className={styles.metaItem}>
									Wysłano: {new Date(preview.sent_at).toLocaleString("pl-PL")}
								</span>
							)}
							{preview.sent_count > 0 && (
								<span className={styles.metaItem}>
									Odbiorcy: {preview.sent_count}
								</span>
							)}
						</div>
						{preview.preheader && (
							<div className={styles.previewPreheader}>
								<strong>Preheader:</strong> {preview.preheader}
							</div>
						)}
						<div className={styles.previewFrame}>
							<iframe
								title="Podgląd kampanii"
								srcDoc={preview.html_content}
								className={styles.previewIframe}
								sandbox=""
							/>
						</div>
						<div className={styles.modalActions}>
							<button
								className={`${styles.btn} ${styles.btnSecondary}`}
								onClick={() => setPreview(null)}
							>
								<X size={16} /> Zamknij
							</button>
						</div>
					</div>
				</div>
			)}
		</div>
	);
}
