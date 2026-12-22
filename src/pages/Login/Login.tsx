import React, { useState } from "react";
import { useUser } from "@/context/UserContext";
import { useGoogleLogin } from "@react-oauth/google";
import { AlertCircle, X } from "lucide-react";
import styles from "./Login.module.css";
import { logger } from "@/utils/logger";

const UNLOCK_WINDOW_MS = 3500;
const REQUIRED_CLICKS = 5;

interface AuthResponse {
	error?: string;
	accessToken?: string;
	refreshToken?: string;
	user?: unknown;
}

async function parseJsonSafe(response: Response): Promise<AuthResponse> {
	const text = await response.text();
	if (!text) return {};
	try {
		return JSON.parse(text) as AuthResponse;
	} catch {
		return { error: text };
	}
}

const Login: React.FC = () => {
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [loading, setLoading] = useState(false);
	const [unlocking, setUnlocking] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const [showEmailForm, setShowEmailForm] = useState(false);
	const [unlockPromptOpen, setUnlockPromptOpen] = useState(false);
	const [unlockCode, setUnlockCode] = useState("");
	const [clickCount, setClickCount] = useState(0);
	const [lastClickTime, setLastClickTime] = useState(0);
	const [resetHintVisible, setResetHintVisible] = useState(false);

	const { refetch } = useUser();

	const handleLogoClick = () => {
		if (showEmailForm) return;

		const now = Date.now();
		const withinWindow = now - lastClickTime <= UNLOCK_WINDOW_MS;
		const nextCount = withinWindow ? clickCount + 1 : 1;

		setLastClickTime(now);

		if (nextCount >= REQUIRED_CLICKS) {
			setClickCount(0);
			setUnlockPromptOpen(true);
			setError(null);
			logger.debug("Otwarto weryfikację kodu awaryjnego.");
			return;
		}

		setClickCount(nextCount);
	};

	const handleUnlockSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!unlockCode.trim()) return;

		setUnlocking(true);
		setError(null);

		try {
			const response = await fetch("/api/auth/emergency-check", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ code: unlockCode.trim() }),
			});

			const data = await parseJsonSafe(response);
			if (!response.ok) {
				throw new Error(data.error || "Nieprawidłowy kod awaryjny.");
			}

			setUnlockPromptOpen(false);
			setUnlockCode("");
			setShowEmailForm(true);
			logger.debug("Formularz email odblokowany.");
		} catch (err) {
			logger.error("Błąd odblokowania formularza:", err);
			setError(
				err instanceof Error ? err.message : "Nieprawidłowy kod awaryjny.",
			);
		} finally {
			setUnlocking(false);
		}
	};

	const getGreeting = () => {
		const hour = new Date().getHours();
		if (hour >= 22 || hour < 6) {
			return "Fioletowej nocy!";
		}
		return "Fioletowego dnia!";
	};

	const completeLogin = async (data: AuthResponse) => {
		if (data.accessToken) {
			localStorage.setItem("accessToken", data.accessToken);
		}
		if (data.refreshToken) {
			localStorage.setItem("refreshToken", data.refreshToken);
		}
		if (data.user !== undefined) {
			localStorage.setItem("user", JSON.stringify(data.user));
		}
		window.dispatchEvent(new Event("maintenance-change"));
		await refetch();
		window.location.assign("/dashboard");
	};

	const loginWithCalendar = useGoogleLogin({
		onSuccess: async (tokenResponse) => {
			setLoading(true);
			setError(null);

			try {
				const response = await fetch("/api/auth/google-token", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ accessToken: tokenResponse.access_token }),
				});

				const data = await parseJsonSafe(response);
				if (!response.ok) {
					throw new Error(data.error || "Błąd logowania przez Google");
				}

				await completeLogin(data);
			} catch (err) {
				logger.error("Błąd logowania Google:", err);
				setError(
					err instanceof Error
						? err.message
						: "Wystąpił błąd podczas logowania",
				);
			} finally {
				setLoading(false);
			}
		},
		onError: (err) => {
			logger.error("Błąd logowania Google:", err);
			setError(
				"Nie udało się zalogować z dostępem do kalendarza. Spróbuj ponownie.",
			);
		},
		scope: [
			"email",
			"profile",
			"https://www.googleapis.com/auth/calendar.events",
			"https://www.googleapis.com/auth/calendar.readonly",
		].join(" "),
	});

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		setLoading(true);
		setError(null);

		try {
			const response = await fetch("/api/auth/login", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ email: email.trim(), password }),
			});

			const data = await parseJsonSafe(response);
			if (!response.ok) {
				throw new Error(data.error || "Błąd logowania");
			}

			await completeLogin(data);
		} catch (err) {
			logger.error("Błąd logowania email:", err);
			setError(
				err instanceof Error ? err.message : "Wystąpił błąd podczas logowania",
			);
		} finally {
			setLoading(false);
		}
	};

	const busy = loading || unlocking;

	return (
		<main className={styles.loginContainer}>
			<div className={styles.loginCard}>
				<section
					className={styles.leftPanel}
					aria-label="Informacje o systemie"
				>
					<img
						src="/assets/images/sm-logo.png"
						alt="Siła Młodych logo"
						className={styles.clipboardImg}
						onClick={handleLogoClick}
					/>

					<div className={styles.welcomeText}>
						<h1>Drogi członku Siły Młodych!</h1>
						<p>
							Przedstawiamy Ci system, który pomoże Ci działać w Sile Młodych.
							Sprawdzisz tu m.in. swój filar, frekwencję, członków zarządu i
							komisji oraz złożysz wniosek urlopowy.
						</p>
						<p className={styles.greeting}>{getGreeting()}</p>
					</div>
				</section>

				<section className={styles.rightPanel} aria-label="Logowanie">
					<div className={styles.formContainer}>
						<h2>Zaloguj się</h2>

						<p className={styles.createAccount}>
							Nie masz konta w domenie Siły Młodych?{" "}
							<span className={styles.link}>Skontaktuj się z zespołem IT</span>.
						</p>

						{error && (
							<div className={styles.errorMessage} role="alert">
								<AlertCircle
									size={18}
									className={styles.errorIcon}
									aria-hidden="true"
								/>
								<span className={styles.errorText}>{error}</span>
								<button
									type="button"
									className={styles.errorClose}
									onClick={() => setError(null)}
									aria-label="Zamknij komunikat o błędzie"
								>
									<X size={16} aria-hidden="true" />
								</button>
							</div>
						)}

						<button
							type="button"
							onClick={() => loginWithCalendar()}
							className={styles.googleBtn}
							disabled={busy}
						>
							<img
								src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg"
								alt=""
								className={styles.googleIcon}
							/>
							<span>
								{loading
									? "Logowanie..."
									: "Zaloguj przez Google z dostępem do kalendarza"}
							</span>
						</button>

						{unlockPromptOpen && !showEmailForm && (
							<form onSubmit={handleUnlockSubmit} className={styles.unlockForm}>
								<label htmlFor="emergency-code" className={styles.unlockLabel}>
									Kod awaryjny
								</label>
								<div className={styles.unlockRow}>
									<input
										id="emergency-code"
										type="password"
										autoComplete="off"
										placeholder="Wpisz kod"
										value={unlockCode}
										onChange={(e) => setUnlockCode(e.target.value)}
										required
										disabled={busy}
									/>
									<button
										type="submit"
										className={styles.unlockBtn}
										disabled={busy}
									>
										{unlocking ? "..." : "Odblokuj"}
									</button>
									<button
										type="button"
										className={styles.cancelUnlockBtn}
										onClick={() => {
											setUnlockPromptOpen(false);
											setUnlockCode("");
											setError(null);
										}}
										disabled={busy}
									>
										Anuluj
									</button>
								</div>
							</form>
						)}

						{showEmailForm && (
							<form onSubmit={handleSubmit} className={styles.emailForm}>
								<div className={styles.inputGroup}>
									<label htmlFor="login-email" className={styles.srOnly}>
										Email
									</label>
									<input
										id="login-email"
										type="email"
										autoComplete="email"
										placeholder="Email"
										value={email}
										onChange={(e) => setEmail(e.target.value)}
										required
										disabled={busy}
									/>
								</div>

								<div className={styles.inputGroup}>
									<label htmlFor="login-password" className={styles.srOnly}>
										Hasło
									</label>
									<input
										id="login-password"
										type="password"
										autoComplete="current-password"
										placeholder="Hasło"
										value={password}
										onChange={(e) => setPassword(e.target.value)}
										required
										disabled={busy}
									/>
								</div>

								<div className={styles.formOptions}>
									<button
										type="button"
										className={styles.forgot}
										onClick={() => setResetHintVisible((prev) => !prev)}
									>
										Zapomniałeś hasła?
									</button>
								</div>

								{resetHintVisible && (
									<p className={styles.resetHint}>
										Reset hasła dla kont lokalnych realizuje zespół IT.
									</p>
								)}

								<button
									type="submit"
									className={styles.signInBtn}
									disabled={busy}
								>
									{loading ? "Logowanie..." : "Zaloguj się"}
								</button>
							</form>
						)}
					</div>
				</section>
			</div>
		</main>
	);
};

export default Login;
