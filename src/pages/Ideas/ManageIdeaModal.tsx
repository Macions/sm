import { useEffect, useState } from "react";
import { X, Save } from "lucide-react";
import toast from "react-hot-toast";
import type { SystemIdea } from "./Ideas";
import styles from "./Ideas.module.css";

interface Props {
	idea: SystemIdea;
	onClose: () => void;
	onSaved: () => void;
}

export function ManageIdeaModal({ idea, onClose, onSaved }: Props) {
	const [status, setStatus] = useState(idea.status);
	const [adminNote, setAdminNote] = useState(idea.adminNote ?? "");
	const [saving, setSaving] = useState(false);

	useEffect(() => {
		setStatus(idea.status);
		setAdminNote(idea.adminNote ?? "");
	}, [idea]);

	useEffect(() => {
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === "Escape" && !saving) onClose();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [saving, onClose]);

	const handleSave = async () => {
		setSaving(true);
		try {
			const token = localStorage.getItem("accessToken");
			const res = await fetch(`/api/system-ideas/${idea.id}`, {
				method: "PUT",
				headers: {
					Authorization: `Bearer ${token}`,
					"Content-Type": "application/json",
				},
				body: JSON.stringify({ status, adminNote }),
			});

			if (!res.ok) {
				const err = await res.json().catch(() => ({}));
				throw new Error(err.error || "Błąd zapisu");
			}

			toast.success("Zaktualizowano");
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
					<h2>Zarządzaj pomysłem</h2>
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
					<div className={styles.ideaPreview}>
						<strong>{idea.title}</strong>
						<p>{idea.description}</p>
						<small>
							Autor: {idea.author.firstName} {idea.author.lastName}
						</small>
					</div>

					<label className={styles.field}>
						<span>Status</span>
						<select value={status} onChange={(e) => setStatus(e.target.value)}>
							<option value="pending">Oczekuje</option>
							<option value="planned">W planach</option>
							<option value="in_progress">W trakcie</option>
							<option value="done">Wykonany</option>
							<option value="rejected">Odrzucony</option>
						</select>
					</label>

					<label className={styles.field}>
						<span>Notatka od IT (widoczna dla autora)</span>
						<textarea
							value={adminNote}
							onChange={(e) => setAdminNote(e.target.value)}
							placeholder="np. Świetny pomysł, wdrażamy w przyszłym miesiącu..."
							rows={4}
						/>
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
						{saving ? "Zapisywanie…" : "Zapisz"}
					</button>
				</div>
			</div>
		</div>
	);
}
