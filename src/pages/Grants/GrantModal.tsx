import { useEffect, useState } from "react";
import { ClipboardPaste, FileJson, Save, Sparkles, X } from "lucide-react";
import toast from "react-hot-toast";
import type { Grant } from "./GrantCard";
import { logger } from "@/utils/logger";
import styles from "./Grants.module.css";

interface TeamMember {
	id: string;
	firstName: string;
	lastName: string;
	email: string | null;
	roleInTeam: string;
	isLeader: boolean;
}

interface Props {
	isOpen: boolean;
	grant?: Grant;
	onClose: () => void;
	onSaved: () => void | Promise<void>;
}

type GrantFormState = {
	name: string;
	description: string;
	category: string;
	workStatus: string;
	amountMin: string;
	amountMax: string;
	submissionDeadline: string;
	projectStartDate: string;
	projectEndDate: string;
	websiteUrl: string;
	regulationsUrl: string;
	applicationFormUrl: string;
	thematicArea: string;
	requirements: string;
	ownContribution: string;
	eligibleCosts: string;
	targetGroup: string;
	eligibleApplicants: string;
	requiredPartners: string;
	requiredDocuments: string;
	projectResults: string;
	responsibleUserId: string;
};

const EMPTY_FORM: GrantFormState = {
	name: "",
	description: "",
	category: "current",
	workStatus: "analyzed",
	amountMin: "",
	amountMax: "",
	submissionDeadline: "",
	projectStartDate: "",
	projectEndDate: "",
	websiteUrl: "",
	regulationsUrl: "",
	applicationFormUrl: "",
	thematicArea: "",
	requirements: "",
	ownContribution: "",
	eligibleCosts: "",
	targetGroup: "",
	eligibleApplicants: "",
	requiredPartners: "",
	requiredDocuments: "",
	projectResults: "",
	responsibleUserId: "",
};

const FIELD_ALIASES: Record<string, keyof GrantFormState> = {
	name: "name",
	nazwa: "name",
	nazwagrant: "name",
	nazwagrantu: "name",
	title: "name",
	description: "description",
	opis: "description",
	krotkiopis: "description",
	category: "category",
	kategoria: "category",
	workstatus: "workStatus",
	status: "workStatus",
	statuspracy: "workStatus",
	amountmin: "amountMin",
	kwotamin: "amountMin",
	kwotaminimalna: "amountMin",
	min: "amountMin",
	amountmax: "amountMax",
	kwotamax: "amountMax",
	kwotamaksymalna: "amountMax",
	max: "amountMax",
	submissiondeadline: "submissionDeadline",
	deadline: "submissionDeadline",
	termin: "submissionDeadline",
	terminnaboru: "submissionDeadline",
	projectstartdate: "projectStartDate",
	start: "projectStartDate",
	startprojektu: "projectStartDate",
	przewidywanyostartprojektu: "projectStartDate",
	przewidywanyStartprojektu: "projectStartDate",
	projectenddate: "projectEndDate",
	koniec: "projectEndDate",
	koniecprojektu: "projectEndDate",
	websiteurl: "websiteUrl",
	strona: "websiteUrl",
	oficjalnastrona: "websiteUrl",
	url: "websiteUrl",
	regulationsurl: "regulationsUrl",
	regulamin: "regulationsUrl",
	regulaminurl: "regulationsUrl",
	applicationformurl: "applicationFormUrl",
	formularz: "applicationFormUrl",
	wniosek: "applicationFormUrl",
	formularzwniosku: "applicationFormUrl",
	thematicarea: "thematicArea",
	obszar: "thematicArea",
	obszartematyczny: "thematicArea",
	requirements: "requirements",
	wymagania: "requirements",
	owncontribution: "ownContribution",
	wkladwlasny: "ownContribution",
	wymaganywkladwlasny: "ownContribution",
	eligiblecosts: "eligibleCosts",
	koszty: "eligibleCosts",
	kosztykwalifikowalne: "eligibleCosts",
	targetgroup: "targetGroup",
	grupadocelowa: "targetGroup",
	eligibleapplicants: "eligibleApplicants",
	wnioskodawcy: "eligibleApplicants",
	uprawnieniwnioskodawcy: "eligibleApplicants",
	requiredpartners: "requiredPartners",
	partnerzy: "requiredPartners",
	wymaganipartnerzy: "requiredPartners",
	requireddocuments: "requiredDocuments",
	dokumenty: "requiredDocuments",
	wymaganedokumenty: "requiredDocuments",
	projectresults: "projectResults",
	rezultaty: "projectResults",
	rezultatyprojektu: "projectResults",
	responsibleuserid: "responsibleUserId",
	odpowiedzialny: "responsibleUserId",
	osobaodpowiedzialna: "responsibleUserId",
};

const JSON_TEMPLATE = `{
  "name": "Rządowy Fundusz Młodzieży 2026",
  "description": "Krótki opis programu grantowego.",
  "category": "current",
  "workStatus": "analyzed",
  "amountMin": 5000,
  "amountMax": 50000,
  "submissionDeadline": "2026-05-15",
  "projectStartDate": "2026-07-01",
  "projectEndDate": "2026-12-31",
  "websiteUrl": "[https://example.org](https://example.org)",
  "regulationsUrl": "[https://example.org/regulamin.pdf](https://example.org/regulamin.pdf)",
  "applicationFormUrl": "[https://example.org/wniosek](https://example.org/wniosek)",
  "thematicArea": "Edukacja, Aktywność obywatelska",
  "requirements": "Wymagania formalne...",
  "ownContribution": "0% lub 10% wkładu własnego",
  "eligibleCosts": "Wynajem sali, materiały, promocja",
  "targetGroup": "Młodzież 16-26 lat",
  "eligibleApplicants": "Fundacje, stowarzyszenia",
  "requiredPartners": "Opcjonalnie JST",
  "requiredDocuments": "Statut, KRS, budżet",
  "projectResults": "Warsztaty, raport końcowy"
}`;

function normalizeKey(raw: string): string {
	return raw
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]/g, "");
}

function normalizeCategory(value: unknown): string {
	const v = normalizeKey(String(value ?? ""));
	if (["upcoming", "przyszy", "przyszly", "future"].includes(v)) {
		return "upcoming";
	}
	if (["archived", "archiwum", "archiwalny", "archive"].includes(v)) {
		return "archived";
	}
	return "current";
}

function normalizeWorkStatus(value: unknown): string {
	const v = normalizeKey(String(value ?? ""));
	if (["inpreparation", "wprzygotowaniu", "draft"].includes(v)) {
		return "in_preparation";
	}
	if (["submitted", "zlozony", "wyslany"].includes(v)) return "submitted";
	if (["accepted", "zaakceptowany", "przyjetty"].includes(v)) return "accepted";
	if (["rejected", "odrzucony"].includes(v)) return "rejected";
	if (["noapplication", "bezaplikacji"].includes(v)) return "no_application";
	return "analyzed";
}

function normalizeNumberString(value: unknown): string {
	if (value == null || value === "") return "";
	const cleaned = String(value)
		.replace(/\s+/g, "")
		.replace(/zl|pln/gi, "")
		.replace(",", ".");
	const num = Number(cleaned);
	return Number.isFinite(num) ? String(num) : "";
}

function normalizeDateString(value: unknown): string {
	if (!value) return "";
	const raw = String(value).trim();
	const isoMatch = raw.match(/^(\d{4}-\d{2}-\d{2})/);
	if (isoMatch) return isoMatch[1];
	const plMatch = raw.match(/^(\d{2})[./-](\d{2})[./-](\d{4})$/);
	if (plMatch) return `${plMatch[3]}-${plMatch[2]}-${plMatch[1]}`;
	return "";
}

function parseQuickImportText(
	rawText: string,
	members: TeamMember[],
): { patch: Partial<GrantFormState>; matchedCount: number } {
	const trimmed = rawText.trim();
	if (!trimmed) return { patch: {}, matchedCount: 0 };

	const rawEntries: Array<[string, unknown]> = [];

	const jsonCandidate = trimmed
		.replace(/^```(?:json)?\s*/i, "")
		.replace(/\s*```$/i, "")
		.trim();

	if (jsonCandidate.startsWith("{")) {
		const parsed = JSON.parse(jsonCandidate) as Record<string, unknown>;
		for (const [k, v] of Object.entries(parsed)) {
			rawEntries.push([k, v]);
		}
	} else {
		let currentKey: string | null = null;
		const lines = trimmed.split(/\r?\n/);

		for (const line of lines) {
			const match = line.match(
				/^\s*([A-Za-z0-9ąćęłńóśźżĄĆĘŁŃÓŚŹŻ _/()-]{2,45}?)\s*:\s*(.*)$/,
			);
			if (match && FIELD_ALIASES[normalizeKey(match[1])]) {
				currentKey = match[1];
				rawEntries.push([currentKey, match[2]]);
			} else if (currentKey && rawEntries.length > 0) {
				const prev = rawEntries[rawEntries.length - 1];
				prev[1] = `${String(prev[1] ?? "")}\n${line}`.trim();
			}
		}
	}

	const patch: Partial<GrantFormState> = {};
	let matchedCount = 0;

	for (const [rawKey, rawVal] of rawEntries) {
		const field = FIELD_ALIASES[normalizeKey(rawKey)];
		if (!field || rawVal == null) continue;

		if (field === "category") {
			patch.category = normalizeCategory(rawVal);
			matchedCount += 1;
			continue;
		}
		if (field === "workStatus") {
			patch.workStatus = normalizeWorkStatus(rawVal);
			matchedCount += 1;
			continue;
		}
		if (field === "amountMin" || field === "amountMax") {
			const numStr = normalizeNumberString(rawVal);
			if (numStr !== "") {
				patch[field] = numStr;
				matchedCount += 1;
			}
			continue;
		}
		if (
			field === "submissionDeadline" ||
			field === "projectStartDate" ||
			field === "projectEndDate"
		) {
			const dateStr = normalizeDateString(rawVal);
			if (dateStr) {
				patch[field] = dateStr;
				matchedCount += 1;
			}
			continue;
		}
		if (field === "responsibleUserId") {
			const valStr = String(rawVal).trim().toLowerCase();
			const byId = members.find((m) => m.id === String(rawVal).trim());
			const byName = members.find((m) =>
				`${m.firstName} ${m.lastName}`.toLowerCase().includes(valStr),
			);
			const chosen = byId || byName;
			if (chosen) {
				patch.responsibleUserId = chosen.id;
				matchedCount += 1;
			}
			continue;
		}

		const textVal = Array.isArray(rawVal)
			? rawVal.map(String).join(", ")
			: String(rawVal).trim();
		if (textVal) {
			patch[field] = textVal;
			matchedCount += 1;
		}
	}

	return { patch, matchedCount };
}

function dateForInput(iso: string | null | undefined): string {
	if (!iso) return "";
	return iso.slice(0, 10);
}

export function GrantModal({ isOpen, grant, onClose, onSaved }: Props) {
	const isEdit = !!grant;
	const [form, setForm] = useState<GrantFormState>({ ...EMPTY_FORM });
	const [members, setMembers] = useState<TeamMember[]>([]);
	const [saving, setSaving] = useState(false);

	const [importOpen, setImportOpen] = useState(false);
	const [importText, setImportText] = useState("");
	const [overwriteFilled, setOverwriteFilled] = useState(true);

	useEffect(() => {
		if (!isOpen) return;
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === "Escape" && !saving) onClose();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [isOpen, saving, onClose]);

	useEffect(() => {
		if (!isOpen) return;

		setForm({
			name: grant?.name ?? "",
			description: grant?.description ?? "",
			category: grant?.category ?? "current",
			workStatus: grant?.workStatus ?? "analyzed",
			amountMin: grant?.amountMin != null ? String(grant.amountMin) : "",
			amountMax: grant?.amountMax != null ? String(grant.amountMax) : "",
			submissionDeadline: dateForInput(grant?.submissionDeadline),
			projectStartDate: dateForInput(grant?.projectStartDate),
			projectEndDate: dateForInput(grant?.projectEndDate),
			websiteUrl: grant?.websiteUrl ?? "",
			regulationsUrl: grant?.regulationsUrl ?? "",
			applicationFormUrl: grant?.applicationFormUrl ?? "",
			thematicArea: grant?.thematicArea ?? "",
			requirements: grant?.requirements ?? "",
			ownContribution: grant?.ownContribution ?? "",
			eligibleCosts: grant?.eligibleCosts ?? "",
			targetGroup: grant?.targetGroup ?? "",
			eligibleApplicants: grant?.eligibleApplicants ?? "",
			requiredPartners: grant?.requiredPartners ?? "",
			requiredDocuments: grant?.requiredDocuments ?? "",
			projectResults: grant?.projectResults ?? "",
			responsibleUserId: grant?.responsibleUser?.id ?? "",
		});
		setImportOpen(false);
		setImportText("");

		const controller = new AbortController();
		const token = localStorage.getItem("accessToken");
		const headers: Record<string, string> = token
			? { Authorization: `Bearer ${token}` }
			: {};

		fetch("/api/grant-team/members", { headers, signal: controller.signal })
			.then((res) => (res.ok ? res.json() : { members: [] }))
			.then((data) => {
				if (!controller.signal.aborted) setMembers(data.members || []);
			})
			.catch((e) => {
				if (e?.name !== "AbortError") logger.error(e);
			});

		return () => controller.abort();
	}, [isOpen, grant]);

	if (!isOpen) return null;

	const update = (key: keyof GrantFormState, value: string) =>
		setForm((prev) => ({ ...prev, [key]: value }));

	const handleConvertImport = () => {
		try {
			const { patch, matchedCount } = parseQuickImportText(importText, members);
			if (!matchedCount) {
				toast.error("Nie rozpoznano żadnych pól w wklejonym tekście");
				return;
			}

			setForm((prev) => {
				const next = { ...prev };
				(Object.keys(patch) as Array<keyof GrantFormState>).forEach((key) => {
					const val = patch[key];
					if (val === undefined) return;
					if (overwriteFilled || !prev[key].trim()) {
						next[key] = val;
					}
				});
				return next;
			});

			toast.success(`Wypełniono ${matchedCount} pól z tekstu`);
		} catch {
			toast.error("Niepoprawny format JSON lub tekstu");
		}
	};

	const handleSave = async () => {
		if (!form.name.trim()) {
			toast.error("Nazwa grantu jest wymagana");
			return;
		}
		setSaving(true);
		try {
			const token = localStorage.getItem("accessToken");
			const url = isEdit ? `/api/grants/${grant!.id}` : "/api/grants";
			const method = isEdit ? "PUT" : "POST";

			const payload = {
				name: form.name.trim(),
				description: form.description.trim() || null,
				category: form.category,
				workStatus: form.workStatus,
				amountMin: form.amountMin !== "" ? Number(form.amountMin) : null,
				amountMax: form.amountMax !== "" ? Number(form.amountMax) : null,
				submissionDeadline: form.submissionDeadline || null,
				projectStartDate: form.projectStartDate || null,
				projectEndDate: form.projectEndDate || null,
				websiteUrl: form.websiteUrl.trim() || null,
				regulationsUrl: form.regulationsUrl.trim() || null,
				applicationFormUrl: form.applicationFormUrl.trim() || null,
				thematicArea: form.thematicArea.trim() || null,
				requirements: form.requirements.trim() || null,
				ownContribution: form.ownContribution.trim() || null,
				eligibleCosts: form.eligibleCosts.trim() || null,
				targetGroup: form.targetGroup.trim() || null,
				eligibleApplicants: form.eligibleApplicants.trim() || null,
				requiredPartners: form.requiredPartners.trim() || null,
				requiredDocuments: form.requiredDocuments.trim() || null,
				projectResults: form.projectResults.trim() || null,
				responsibleUserId: form.responsibleUserId || null,
			};

			const headers: Record<string, string> = {
				"Content-Type": "application/json",
				...(token ? { Authorization: `Bearer ${token}` } : {}),
			};
			const res = await fetch(url, {
				method,
				headers,
				body: JSON.stringify(payload),
			});

			if (!res.ok) {
				const err = await res.json().catch(() => ({}));
				throw new Error(err.error || "Błąd zapisu");
			}

			toast.success(isEdit ? "Zapisano zmiany" : "Grant dodany");
			onClose();
			await onSaved();
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Nie udało się zapisać");
		} finally {
			setSaving(false);
		}
	};

	return (
		<div className={styles.overlay} onClick={() => !saving && onClose()}>
			<div
				role="dialog"
				aria-modal="true"
				aria-labelledby="grant-modal-title"
				className={`${styles.modal} ${styles.modalWide}`}
				onClick={(e) => e.stopPropagation()}
			>
				<div className={styles.modalHeader}>
					<h2 id="grant-modal-title">
						{isEdit ? "Edytuj grant" : "Dodaj nowy grant"}
					</h2>
					<div className={styles.headerActions ?? undefined}>
						<button
							type="button"
							className={styles.secondaryBtn ?? styles.cancelBtn}
							onClick={() => setImportOpen((prev) => !prev)}
							disabled={saving}
						>
							<ClipboardPaste aria-hidden="true" size={15} />
							{importOpen ? "Ukryj import" : "Import z tekstu / JSON"}
						</button>
						<button
							type="button"
							className={styles.closeBtn}
							onClick={onClose}
							disabled={saving}
							aria-label="Zamknij"
						>
							<X aria-hidden="true" size={20} />
						</button>
					</div>
				</div>

				<div className={styles.modalBody}>
					{importOpen && (
						<div className={styles.importBox ?? styles.field}>
							<div className={styles.modalSectionTitle}>
								Szybki import (JSON lub „Pole: wartość”)
							</div>
							<textarea
								value={importText}
								onChange={(e) => setImportText(e.target.value)}
								rows={7}
								placeholder={
									"Wklej JSON albo linie typu:\nNazwa grantu: Program X\nKwota minimalna: 10000\nTermin naboru: 2026-06-30\nWymagania: ..."
								}
							/>
							<div className={styles.row}>
								<label className={styles.checkboxLabel ?? styles.field}>
									<input
										type="checkbox"
										checked={overwriteFilled}
										onChange={(e) => setOverwriteFilled(e.target.checked)}
									/>
									<span>Nadpisz już wypełnione pola</span>
								</label>
								<div className={styles.importActions ?? undefined}>
									<button
										type="button"
										className={styles.cancelBtn}
										onClick={() => {
											setImportText(JSON_TEMPLATE);
											toast.success("Wstawiono szablon JSON");
										}}
									>
										<FileJson aria-hidden="true" size={14} />
										Szablon JSON
									</button>
									<button
										type="button"
										className={styles.saveBtn}
										onClick={handleConvertImport}
									>
										<Sparkles aria-hidden="true" size={14} />
										Konwertuj
									</button>
								</div>
							</div>
						</div>
					)}

					<div className={styles.modalSectionTitle}>Podstawowe informacje</div>

					<label className={styles.field}>
						<span>Nazwa grantu *</span>
						<input
							type="text"
							value={form.name}
							onChange={(e) => update("name", e.target.value)}
							placeholder="np. Rządowy Fundusz Młodzieży 2026"
						/>
					</label>

					<label className={styles.field}>
						<span>Krótki opis</span>
						<textarea
							value={form.description}
							onChange={(e) => update("description", e.target.value)}
							rows={3}
						/>
					</label>

					<div className={styles.row}>
						<label className={styles.field}>
							<span>Kategoria *</span>
							<select
								value={form.category}
								onChange={(e) => update("category", e.target.value)}
							>
								<option value="upcoming">Przyszły</option>
								<option value="current">Aktualny</option>
								<option value="archived">Archiwalny</option>
							</select>
						</label>
						<label className={styles.field}>
							<span>Status pracy *</span>
							<select
								value={form.workStatus}
								onChange={(e) => update("workStatus", e.target.value)}
							>
								<option value="analyzed">Analizowany</option>
								<option value="in_preparation">W przygotowaniu</option>
								<option value="submitted">Złożony</option>
								<option value="accepted">Zaakceptowany</option>
								<option value="rejected">Odrzucony</option>
								<option value="no_application">Bez aplikacji</option>
							</select>
						</label>
					</div>

					<div className={styles.modalSectionTitle}>
						Dofinansowanie i terminy
					</div>

					<div className={styles.row}>
						<label className={styles.field}>
							<span>Kwota minimalna (zł)</span>
							<input
								type="number"
								value={form.amountMin}
								onChange={(e) => update("amountMin", e.target.value)}
								min="0"
								step="0.01"
							/>
						</label>
						<label className={styles.field}>
							<span>Kwota maksymalna (zł)</span>
							<input
								type="number"
								value={form.amountMax}
								onChange={(e) => update("amountMax", e.target.value)}
								min="0"
								step="0.01"
							/>
						</label>
					</div>

					<label className={styles.field}>
						<span>Termin naboru</span>
						<input
							type="date"
							value={form.submissionDeadline}
							onChange={(e) => update("submissionDeadline", e.target.value)}
						/>
					</label>

					<div className={styles.row}>
						<label className={styles.field}>
							<span>Przewidywany start projektu</span>
							<input
								type="date"
								value={form.projectStartDate}
								onChange={(e) => update("projectStartDate", e.target.value)}
							/>
						</label>
						<label className={styles.field}>
							<span>Przewidywany koniec projektu</span>
							<input
								type="date"
								value={form.projectEndDate}
								onChange={(e) => update("projectEndDate", e.target.value)}
							/>
						</label>
					</div>

					<div className={styles.modalSectionTitle}>Linki</div>

					<label className={styles.field}>
						<span>Oficjalna strona</span>
						<input
							type="url"
							value={form.websiteUrl}
							onChange={(e) => update("websiteUrl", e.target.value)}
							placeholder="https://..."
						/>
					</label>
					<label className={styles.field}>
						<span>Regulamin</span>
						<input
							type="url"
							value={form.regulationsUrl}
							onChange={(e) => update("regulationsUrl", e.target.value)}
							placeholder="https://..."
						/>
					</label>
					<label className={styles.field}>
						<span>Formularz wniosku</span>
						<input
							type="url"
							value={form.applicationFormUrl}
							onChange={(e) => update("applicationFormUrl", e.target.value)}
							placeholder="https://..."
						/>
					</label>

					<div className={styles.modalSectionTitle}>
						Obszar tematyczny i wymagania
					</div>

					<label className={styles.field}>
						<span>Obszar tematyczny</span>
						<input
							type="text"
							value={form.thematicArea}
							onChange={(e) => update("thematicArea", e.target.value)}
							placeholder="np. Edukacja, Kultura, Sport"
						/>
					</label>

					<label className={styles.field}>
						<span>Wymagania</span>
						<textarea
							value={form.requirements}
							onChange={(e) => update("requirements", e.target.value)}
							rows={3}
						/>
					</label>

					<label className={styles.field}>
						<span>Wymagany wkład własny</span>
						<textarea
							value={form.ownContribution}
							onChange={(e) => update("ownContribution", e.target.value)}
							rows={2}
						/>
					</label>

					<label className={styles.field}>
						<span>Koszty kwalifikowalne</span>
						<textarea
							value={form.eligibleCosts}
							onChange={(e) => update("eligibleCosts", e.target.value)}
							rows={2}
						/>
					</label>

					<label className={styles.field}>
						<span>Grupa docelowa</span>
						<textarea
							value={form.targetGroup}
							onChange={(e) => update("targetGroup", e.target.value)}
							rows={2}
						/>
					</label>

					<label className={styles.field}>
						<span>Uprawnieni wnioskodawcy</span>
						<textarea
							value={form.eligibleApplicants}
							onChange={(e) => update("eligibleApplicants", e.target.value)}
							rows={2}
						/>
					</label>

					<label className={styles.field}>
						<span>Wymagani partnerzy</span>
						<textarea
							value={form.requiredPartners}
							onChange={(e) => update("requiredPartners", e.target.value)}
							rows={2}
						/>
					</label>

					<label className={styles.field}>
						<span>Wymagane dokumenty</span>
						<textarea
							value={form.requiredDocuments}
							onChange={(e) => update("requiredDocuments", e.target.value)}
							rows={2}
						/>
					</label>

					<label className={styles.field}>
						<span>Rezultaty projektu</span>
						<textarea
							value={form.projectResults}
							onChange={(e) => update("projectResults", e.target.value)}
							rows={2}
						/>
					</label>

					<div className={styles.modalSectionTitle}>Odpowiedzialność</div>

					<label className={styles.field}>
						<span>Osoba odpowiedzialna za grant</span>
						<select
							value={form.responsibleUserId}
							onChange={(e) => update("responsibleUserId", e.target.value)}
						>
							<option value="">— brak —</option>
							{members.map((m) => (
								<option key={m.id} value={m.id}>
									{m.firstName} {m.lastName}
									{m.isLeader ? " (lider)" : ""}
								</option>
							))}
						</select>
					</label>
				</div>

				<div className={styles.modalFooter}>
					<button
						type="button"
						className={styles.cancelBtn}
						onClick={onClose}
						disabled={saving}
					>
						Anuluj
					</button>
					<button
						type="button"
						className={styles.saveBtn}
						onClick={handleSave}
						disabled={saving}
					>
						<Save aria-hidden="true" size={14} />
						{saving ? "Zapisywanie..." : isEdit ? "Zapisz" : "Dodaj"}
					</button>
				</div>
			</div>
		</div>
	);
}
