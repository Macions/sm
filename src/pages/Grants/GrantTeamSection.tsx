import { useEffect, useState } from "react";
import { Crown, Mail, Users } from "lucide-react";
import { useNavigate } from "react-router-dom";
import styles from "./Grants.module.css";

interface Member {
	id: string;
	firstName: string;
	lastName: string;
	email: string | null;
	functionalRole?: string | null;
	roleInTeam: string | null;
	isLeader: boolean;
}

interface Props {
	members?: Member[];
	teamName?: string;
}

export function GrantTeamSection({
	members: externalMembers,
	teamName: externalTeamName,
}: Props) {
	const [members, setMembers] = useState<Member[]>(externalMembers ?? []);
	const [teamName, setTeamName] = useState<string>(
		externalTeamName ?? "Zespół grantowy",
	);
	const [loading, setLoading] = useState(!externalMembers);
	const navigate = useNavigate();

	useEffect(() => {
		if (externalMembers) {
			setMembers(externalMembers);
			if (externalTeamName) setTeamName(externalTeamName);
			setLoading(false);
			return;
		}

		const controller = new AbortController();
		const token = localStorage.getItem("accessToken");
		const headers: Record<string, string> = token
			? { Authorization: `Bearer ${token}` }
			: {};

		fetch("/api/grant-team/members", { headers, signal: controller.signal })
			.then((r) => (r.ok ? r.json() : { members: [] }))
			.then((d) => {
				if (controller.signal.aborted) return;
				setMembers(Array.isArray(d.members) ? d.members : []);
				if (d.teamName) setTeamName(d.teamName);
			})
			.catch((err) => {
				if (err?.name !== "AbortError") setMembers([]);
			})
			.finally(() => {
				if (!controller.signal.aborted) setLoading(false);
			});

		return () => controller.abort();
	}, [externalMembers, externalTeamName]);

	if (loading || members.length === 0) return null;

	const getInitials = (m: Member) =>
		((m.firstName?.[0] || "") + (m.lastName?.[0] || "")).toUpperCase() || "?";

	const sorted = [...members].sort((a, b) => {
		if (a.isLeader && !b.isLeader) return -1;
		if (!a.isLeader && b.isLeader) return 1;
		return (a.lastName || "").localeCompare(b.lastName || "", "pl");
	});

	return (
		<section className={styles.teamSection}>
			<header className={styles.teamSection__header}>
				<div className={styles.teamSection__titleWrap}>
					<div className={styles.teamSection__icon}>
						<Users size={18} aria-hidden="true" />
					</div>
					<div>
						<h2 className={styles.teamSection__title}>{teamName}</h2>
						<p className={styles.teamSection__subtitle}>
							{members.length}{" "}
							{members.length === 1
								? "osoba pracuje"
								: members.length < 5
									? "osoby pracują"
									: "osób pracuje"}{" "}
							nad grantami
						</p>
					</div>
				</div>

				<span className={styles.teamSection__count}>{members.length}</span>
			</header>

			<div className={styles.teamSection__grid}>
				{sorted.map((m) => (
					<button
						key={m.id}
						type="button"
						className={styles.teamMember}
						onClick={() => navigate(`/members/${m.id}`)}
						title={`Zobacz profil: ${m.firstName} ${m.lastName}`}
					>
						<span className={styles.teamMember__avatar}>
							{getInitials(m)}
							{m.isLeader && (
								<span
									className={styles.teamMember__crown}
									title="Lider zespołu"
								>
									<Crown size={11} aria-hidden="true" />
								</span>
							)}
						</span>

						<span className={styles.teamMember__body}>
							<span className={styles.teamMember__name}>
								{m.firstName} {m.lastName}
							</span>

							{m.functionalRole && (
								<span className={styles.teamMember__role}>
									{m.functionalRole}
								</span>
							)}

							{m.email && (
								<span className={styles.teamMember__email}>
									<Mail size={11} aria-hidden="true" />
									{m.email}
								</span>
							)}
						</span>
					</button>
				))}
			</div>
		</section>
	);
}
