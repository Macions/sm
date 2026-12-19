import React, { useState, useMemo, useEffect, useRef } from "react";
import {
	Users,
	UserCog,
	Megaphone,
	Briefcase,
	GraduationCap,
	Building2,
	ChevronDown,
	ChevronRight,
	Mail,
	Search,
	X,
} from "lucide-react";
import styles from "./Structure.module.css";
import { logger } from "@/utils/logger";

type Person = {
	id: string;
	firstName: string;
	lastName: string;
	role: string;
	email: string;
	avatar?: string;
	province?: string;
	responsibilities?: string | null;
	boardRoleTitle?: string | null;
};

type OrgNode = {
	id: string;
	name: string;
	role: string;
	icon: React.ReactNode;
	description: string;
	status: "active" | "inactive";
	children: OrgNode[];
	people?: Person[];
	email?: string;
};

const ICON_MAP: Record<string, React.ComponentType<{ size?: number }>> = {
	Users,
	UserCog,
	Building2,
	Briefcase,
	Megaphone,
	GraduationCap,
};

function countPeople(node: OrgNode): number {
	return (
		(node.people?.length || 0) +
		node.children.reduce((sum, c) => sum + countPeople(c), 0)
	);
}

function getDepth(node: OrgNode, id: string, depth = 0): number {
	if (node.id === id) return depth;
	for (const c of node.children) {
		const found = getDepth(c, id, depth + 1);
		if (found !== -1) return found;
	}
	return -1;
}

function matchesSearch(node: OrgNode, q: string): boolean {
	if (!q) return true;
	const s = q.toLowerCase();
	if (
		node.name.toLowerCase().includes(s) ||
		node.role.toLowerCase().includes(s) ||
		node.description.toLowerCase().includes(s)
	) {
		return true;
	}
	if (
		node.people?.some((p) =>
			`${p.firstName} ${p.lastName} ${p.role} ${p.province || ""}`
				.toLowerCase()
				.includes(s),
		)
	) {
		return true;
	}
	return node.children.some((c) => matchesSearch(c, s));
}

function TreeRow({
	node,
	selectedId,
	onSelect,
	search,
	depth = 0,
}: {
	node: OrgNode;
	selectedId: string;
	onSelect: (id: string) => void;
	search: string;
	depth?: number;
}) {
	const [open, setOpen] = useState(depth < 2);
	const hasChildren = node.children.length > 0;
	const isSelected = node.id === selectedId;
	const total = countPeople(node);

	if (!matchesSearch(node, search)) return null;

	return (
		<div className={styles.treeBranch}>
			<div
				className={`${styles.treeItem} ${isSelected ? styles["treeItem--active"] : ""}`}
				style={{ paddingLeft: `${14 + depth * 18}px` }}
				onClick={() => onSelect(node.id)}
			>
				{hasChildren ? (
					<button
						type="button"
						className={styles.caret}
						onClick={(e) => {
							e.stopPropagation();
							setOpen((v) => !v);
						}}
						aria-label={open ? "Zwiń" : "Rozwiń"}
					>
						{open ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
					</button>
				) : (
					<span className={styles.caretSpacer} />
				)}
				<span className={styles.treeItem__icon}>{node.icon}</span>
				<span className={styles.treeItem__name}>{node.name}</span>
				<span className={styles.treeItem__count}>{total}</span>
			</div>

			{open &&
				hasChildren &&
				node.children.map((child) => (
					<TreeRow
						key={child.id}
						node={child}
						selectedId={selectedId}
						onSelect={onSelect}
						search={search}
						depth={depth + 1}
					/>
				))}
		</div>
	);
}

function findNodeById(node: OrgNode, id: string): OrgNode | null {
	if (node.id === id) return node;
	for (const c of node.children) {
		const found = findNodeById(c, id);
		if (found) return found;
	}
	return null;
}

export default function Structure() {
	const [root, setRoot] = useState<OrgNode | null>(null);
	const [loading, setLoading] = useState(true);
	const [selectedId, setSelectedId] = useState("1");
	const [search, setSearch] = useState("");
	const [slideDir, setSlideDir] = useState<"forward" | "backward">("forward");
	const prevDepthRef = useRef(0);

	useEffect(() => {
		let cancelled = false;
		(async () => {
			try {
				setLoading(true);
				const token = localStorage.getItem("accessToken");
				const res = await fetch("/api/structure", {
					headers: {
						Authorization: `Bearer ${token}`,
						"Content-Type": "application/json",
					},
				});
				if (!res.ok) throw new Error("Błąd pobierania struktury");
				const data = await res.json();

				const convert = (node: any): OrgNode => {
					const IconComp = ICON_MAP[node.icon] || Users;
					return {
						...node,
						id: String(node.id),
						icon: <IconComp size={19} />,
						children: (node.children || []).map(convert),
					};
				};

				if (!cancelled) {
					const converted = convert(data);
					setRoot(converted);
					setSelectedId(converted.id);
					prevDepthRef.current = 0;
				}
			} catch (err) {
				logger.error("Błąd pobierania struktury:", err);
			} finally {
				if (!cancelled) setLoading(false);
			}
		})();
		return () => {
			cancelled = true;
		};
	}, []);

	const handleSelect = (id: string) => {
		if (!root) {
			setSelectedId(id);
			return;
		}
		const nextDepth = getDepth(root, id);
		const currDepth = prevDepthRef.current;
		if (nextDepth !== -1 && currDepth !== -1) {
			setSlideDir(nextDepth >= currDepth ? "forward" : "backward");
			prevDepthRef.current = nextDepth;
		}
		setSelectedId(id);
	};

	const selectedNode = useMemo(() => {
		if (!root) return null;
		return findNodeById(root, selectedId) || root;
	}, [root, selectedId]);

	const stats = useMemo(() => {
		if (!root) return { teams: 0, people: 0 };
		const countTeams = (n: OrgNode): number =>
			1 + n.children.reduce((s, c) => s + countTeams(c), 0);
		return { teams: countTeams(root), people: countPeople(root) };
	}, [root]);

	if (loading) {
		return <div className={styles.state}>Ładowanie struktury...</div>;
	}

	if (!root || !selectedNode) {
		return <div className={styles.state}>Brak danych struktury.</div>;
	}

	return (
		<div className={styles.structure}>
			<div className={styles.topBar}>
				<div>
					<h1 className={styles.title}>Struktura Siły Młodych</h1>
					<p className={styles.meta}>
						{stats.teams} zespołów · {stats.people} osób
					</p>
				</div>
				<div className={styles.search}>
					<Search size={19} />
					<input
						value={search}
						onChange={(e) => setSearch(e.target.value)}
						placeholder="Szukaj zespołu lub osoby..."
					/>
					{search && (
						<button
							type="button"
							onClick={() => setSearch("")}
							aria-label="Wyczyść"
						>
							<X size={16} />
						</button>
					)}
				</div>
			</div>

			<div className={styles.layout}>
				<main className={styles.detailStage}>
					<div
						key={selectedNode.id}
						className={`${styles.detailPane} ${
							slideDir === "forward"
								? styles["detailPane--forward"]
								: styles["detailPane--backward"]
						}`}
					>
						<div className={styles.detailHeader}>
							<h2>{selectedNode.name}</h2>
							<span className={styles.roleBadge}>{selectedNode.role}</span>
							{selectedNode.email && (
								<a
									href={`mailto:${selectedNode.email}`}
									className={styles.mail}
								>
									<Mail size={16} />
									{selectedNode.email}
								</a>
							)}
						</div>
						{selectedNode.description && (
							<p className={styles.desc}>{selectedNode.description}</p>
						)}

						<h3 className={styles.peopleHeading}>
							Osoby w zespole ({selectedNode.people?.length || 0})
						</h3>

						{!selectedNode.people?.length ? (
							<p className={styles.empty}>Brak przypisanych osób.</p>
						) : (
							<div className={styles.peopleList}>
								{selectedNode.people.map((p, index) => (
									<div
										key={p.id}
										className={styles.personRow}
										style={{ animationDelay: `${Math.min(index, 8) * 35}ms` }}
									>
										<div className={styles.avatar}>
											{p.avatar ||
												`${p.firstName[0] || ""}${p.lastName[0] || ""}`}
										</div>
										<div className={styles.personMain}>
											<strong>
												{p.firstName} {p.lastName}
											</strong>
											<span>{p.boardRoleTitle || p.role}</span>
											{p.responsibilities && (
												<small>{p.responsibilities}</small>
											)}
										</div>
										{p.email && (
											<a
												href={`mailto:${p.email}`}
												className={styles.personMail}
											>
												<Mail size={18} />
											</a>
										)}
									</div>
								))}
							</div>
						)}
					</div>
				</main>

				<aside className={styles.treePane}>
					<TreeRow
						node={root}
						selectedId={selectedNode.id}
						onSelect={handleSelect}
						search={search}
					/>
				</aside>
			</div>
		</div>
	);
}
