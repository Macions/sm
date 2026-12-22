import { useEffect } from "react";
import { AlertTriangle, X } from "lucide-react";
import styles from "./Ideas.module.css";

interface Props {
	isOpen: boolean;
	title?: string;
	message: string;
	confirmLabel?: string;
	cancelLabel?: string;
	variant?: "default" | "danger";
	busy?: boolean;
	onConfirm: () => void;
	onCancel: () => void;
}

export function ConfirmModal({
	isOpen,
	title = "Potwierdź",
	message,
	confirmLabel = "Tak",
	cancelLabel = "Anuluj",
	variant = "default",
	busy = false,
	onConfirm,
	onCancel,
}: Props) {
	useEffect(() => {
		if (!isOpen) return;
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === "Escape" && !busy) onCancel();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [isOpen, busy, onCancel]);

	if (!isOpen) return null;

	return (
		<div
			className={styles.overlay}
			role="dialog"
			aria-modal="true"
			onClick={busy ? undefined : onCancel}
		>
			<div
				className={`${styles.modal} ${styles.confirmModal}`}
				onClick={(e) => e.stopPropagation()}
			>
				<div className={styles.modalHeader}>
					<h2 className={styles.confirmTitle}>
						<AlertTriangle
							size={18}
							aria-hidden="true"
							className={
								variant === "danger"
									? styles.confirmIconDanger
									: styles.confirmIcon
							}
						/>
						{title}
					</h2>
					<button
						type="button"
						className={styles.closeBtn}
						onClick={onCancel}
						disabled={busy}
						aria-label="Zamknij"
					>
						<X size={20} aria-hidden="true" />
					</button>
				</div>

				<div className={styles.modalBody}>
					<p className={styles.confirmMessage}>{message}</p>
				</div>

				<div className={styles.modalFooter}>
					<button
						type="button"
						className={styles.cancelBtn}
						onClick={onCancel}
						disabled={busy}
					>
						{cancelLabel}
					</button>
					<button
						type="button"
						className={
							variant === "danger"
								? `${styles.saveBtn} ${styles.danger}`
								: styles.saveBtn
						}
						onClick={onConfirm}
						disabled={busy}
					>
						{busy ? "…" : confirmLabel}
					</button>
				</div>
			</div>
		</div>
	);
}
