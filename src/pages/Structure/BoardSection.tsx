import { useEffect, useState } from "react";
import { Mail, Phone, Crown } from "lucide-react";
import styles from "./BoardSection.module.css";

interface BoardMember {
	id: number;
	role_title: string;
	responsibilities: string | null;
	order: number;
	user: {
		id: number;
		first_name: string;
		last_name: string;
		email: string;
		phone: string | null;
		avatar: string | null;
		province: string | null;
		functional_role: string | null;
	};
}

export default function BoardSection() {
	const [board, setBoard] = useState<BoardMember[]>([]);
	const [loading, setLoading] = useState(true);

	useEffect(() => {
		const controller = new AbortController();
		const token =
			localStorage.getItem("accessToken") || localStorage.getItem("token");

		fetch("/api/board", {
			signal: controller.signal,
			headers: token ? { Authorization: `Bearer ${token}` } : {},
			credentials: "include",
		})
			.then((res) => (res.ok ? res.json() : []))
			.then((data) => {
				if (!controller.signal.aborted) {
					setBoard(Array.isArray(data) ? data : []);
				}
			})
			.catch((err) => {
				if (err instanceof Error && err.name === "AbortError") return;
				if (!controller.signal.aborted) setBoard([]);
			})
			.finally(() => {
				if (!controller.signal.aborted) setLoading(false);
			});

		return () => controller.abort();
	}, []);

	if (loading || board.length === 0) return null;

	return (
		<section className={styles.section} aria-label="Zarząd Siły Młodych">
			<header className={styles.sectionHeader}>
				<span className={styles.sectionIcon} aria-hidden="true">
					<Crown size={20} />
				</span>
				<h2 className={styles.sectionTitle}>Zarząd Siły Młodych</h2>
			</header>

			<div className={styles.grid}>
				{board.map((member) => {
					const initials = `${member.user.first_name?.[0] || "?"}${
						member.user.last_name?.[0] || ""
					}`;

					return (
						<article key={member.id} className={styles.card}>
							<div className={styles.cardHeader}>
								<div className={styles.avatar} aria-hidden="true">
									{member.user.avatar ? (
										<img
											src={member.user.avatar}
											alt=""
											className={styles.avatar__img}
										/>
									) : (
										initials
									)}
								</div>
								<div className={styles.cardInfo}>
									<h3 className={styles.cardName}>
										{member.user.first_name} {member.user.last_name}
									</h3>
									<p className={styles.cardRole}>{member.role_title}</p>
								</div>
							</div>

							{member.responsibilities && (
								<p className={styles.responsibilities}>
									{member.responsibilities}
								</p>
							)}

							{(member.user.email || member.user.phone) && (
								<div className={styles.cardFooter}>
									{member.user.email && (
										<a
											href={`mailto:${member.user.email}`}
											className={styles.cardLink}
										>
											<Mail size={15} aria-hidden="true" />
											<span>{member.user.email}</span>
										</a>
									)}
									{member.user.phone && (
										<a
											href={`tel:${member.user.phone}`}
											className={styles.cardLink}
										>
											<Phone size={15} aria-hidden="true" />
											<span>{member.user.phone}</span>
										</a>
									)}
								</div>
							)}
						</article>
					);
				})}
			</div>
		</section>
	);
}
