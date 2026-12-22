import { useEffect, useState } from "react";
import { X, Save } from "lucide-react";
import toast from "react-hot-toast";
import type { SystemIdea } from "./Ideas";
import styles from "./Ideas.module.css";

interface Props {
	isOpen: boolean;
	idea?: SystemIdea | null;
	onClose: () => void;
	onSaved: () => void;
}

const SUGGESTED_CATEGORIES = [
	"UI / Wygląd",
	"UX / Nawigacja",
	"Funkcjonalność",
	"Wydajność",
	"Dostępność",
	"SEO",
	"Integracje / API",
	"Treści",
	"Bezpieczeństwo",
	"Mobilne",
	"Inne",
];

export function IdeaModal({ isOpen, idea, onClose, onSaved }: Props) {
	const isEdit = Boolean(idea);
	const [form, setForm] = useState({
		title: "",
		description: "",
		category: "",
	});
	const [saving, setSaving] = useState(false);

	useEffect(() => {
		if (!isOpen) return;
		setForm({
			title: idea?.title ?? "",
			description: idea?.description ?? "",
			category: idea?.category ?? "",
		});
	}, [isOpen, idea]);

	useEffect(() => {
		if (!isOpen) return;
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === "Escape" && !saving) onClose();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [isOpen, saving, onClose]);

	if (!isOpen) return null;

	const handleSave = async () => {
		if (!form.title.trim() || !form.description.trim()) {
			toast.error("Uzupełnij tytuł i opis");
			return;
		}

		setSaving(true);
		try {
			const token = localStorage.getItem("accessToken");
			const url = isEdit
				? `/api/system-ideas/${idea!.id}`
				: "/api/system-ideas";
			const method = isEdit ? "PUT" : "POST";

			const res = await fetch(url, {
				method,
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify(form),
			});

			if (!res.ok) {
				const err = await res.json().catch(() => ({}));
				throw new Error(err.error || "Błąd zapisu");
			}

			toast.success(
				isEdit ? "Zapisano zmiany" : "Pomysł na rozwój strony dodany",
			);
			onClose();
			onSaved();
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Nie udało się zapisać");
		} finally {
			setSaving(false);
		}
	};

	return (
		<div
			className={styles.overlay}
			role="dialog"
			aria-modal="true"
			onClick={saving ? undefined : onClose}
		>
			<div className={styles.modal} onClick={(e) => e.stopPropagation()}>
				<div className={styles.modalHeader}>
					<h2>
						{isEdit
							? "Edytuj pomysł na rozwój strony"
							: "Zaproponuj rozwój strony"}
					</h2>
					<button
						type="button"
						className={styles.closeBtn}
						onClick={onClose}
						disabled={saving}
						aria-label="Zamknij"
					>
						<X size={20} aria-hidden="true" />
					</button>
				</div>

				<div className={styles.modalBody}>
					{!isEdit && (
						<p className={styles.modalHint}>
							Opisz dodatek lub zmianę, którą chciałbyś zobaczyć na stronie.
						</p>
					)}

					<label className={styles.field}>
						<span>Tytuł *</span>
						<input
							type="text"
							value={form.title}
							onChange={(e) => setForm({ ...form, title: e.target.value })}
							placeholder="np. Dodanie trybu ciemnego"
							maxLength={200}
						/>
					</label>

					<label className={styles.field}>
						<span>Opis *</span>
						<textarea
							value={form.description}
							onChange={(e) =>
								setForm({ ...form, description: e.target.value })
							}
							placeholder="Co dodać / zmienić na stronie i po co?"
							rows={6}
						/>
					</label>

					<label className={styles.field}>
						<span>Kategoria</span>
						<input
							type="text"
							list="idea-categories"
							value={form.category}
							onChange={(e) => setForm({ ...form, category: e.target.value })}
							placeholder="np. UI / Wygląd"
						/>
						<datalist id="idea-categories">
							{SUGGESTED_CATEGORIES.map((c) => (
								<option key={c} value={c} />
							))}
						</datalist>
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
						<Save size={14} aria-hidden="true" />
						{saving ? "Zapisywanie…" : isEdit ? "Zapisz" : "Dodaj"}
					</button>
				</div>
			</div>
		</div>
	);
}
