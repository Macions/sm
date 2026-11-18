// src/pages/Newsletter/NewsletterUnsubscribe.tsx
import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { unsubscribe } from "../../api/newsletter.api";

export default function NewsletterUnsubscribe() {
	const { token } = useParams<{ token: string }>();
	const [status, setStatus] = useState<"loading" | "ok" | "error">("loading");
	const [message, setMessage] = useState("");

	useEffect(() => {
		if (!token) {
			setStatus("error");
			setMessage("Brak tokenu w linku.");
			return;
		}
		unsubscribe(token)
			.then(() => {
				setStatus("ok");
				setMessage("Zostałeś wypisany z newslettera.");
			})
			.catch((e) => {
				setStatus("error");
				setMessage(
					e?.response?.data?.error || "Link jest nieprawidłowy lub wygasł.",
				);
			});
	}, [token]);

	return (
		<div
			style={{
				minHeight: "100vh",
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				background: "#f4f4f7",
				padding: 24,
			}}
		>
			<div
				style={{
					maxWidth: 480,
					background: "#fff",
					padding: 40,
					borderRadius: 12,
					textAlign: "center",
					boxShadow: "0 2px 12px rgba(0,0,0,0.08)",
				}}
			>
				<h1 style={{ fontSize: 22, marginBottom: 16, color: "#1a1a2e" }}>
					{status === "loading"
						? "Przetwarzanie..."
						: status === "ok"
							? "Gotowe"
							: "Błąd"}
				</h1>
				<p style={{ color: "#555", marginBottom: 24 }}>{message}</p>
				<Link to="/" style={{ color: "#1a1a2e", fontWeight: 600 }}>
					← Wróć
				</Link>
			</div>
		</div>
	);
}
