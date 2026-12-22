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

type RawOrgNode = {
	id: string | number;
	name: string;
	role: string;
	icon?: string;
	description?: string;
	status?: "active" | "inactive";
	children?: RawOrgNode[];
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
		node.children.reduce((sum, child) => sum + countPeople(child), 0)
	);
}

function getDepth(node: OrgNode, id: string, depth = 0): number {
	if (node.id === id) return depth;
	for (const child of node.children) {
		const found = getDepth(child, id, depth + 1);
		if (found !== -1) return found;
	}
	return -1;
}

function matchesSearch(node: OrgNode, query: string): boolean {
	if (!query) return true;
	const needle = query.toLowerCase();

	if (
		node.name.toLowerCase().includes(needle) ||
		node.role.toLowerCase().includes(needle) ||
		node.description.toLowerCase().includes(needle)
	) {
		return true;
	}

	if (
		node.people?.some((person) =>
			`${person.firstName} ${person.lastName} ${person.role} ${person.province || ""}`
				.toLowerCase()
				.includes(needle),
		)
	) {
		return true;
	}

	return node.children.some((child) => matchesSearch(child, needle));
}

function findNodeById(node: OrgNode, id: string): OrgNode | null {
	if (node.id === id) return node;
	for (const child of node.children) {
		const found = findNodeById(child, id);
		if (found) return found;
	}
	return null;
}

function convertRawNode(raw: RawOrgNode): OrgNode {
	const IconComp = (raw.icon && ICON_MAP[raw.icon]) || Users;
	return {
		id: String(raw.id),
		name: raw.name,
		role: raw.role,
		icon: <IconComp size={18} aria-hidden="true" />,
		description: raw.description ?? "",
		status: raw.status ?? "active",
		email: raw.email,
		people: raw.people ?? [],
		children: (raw.children ?? []).map(convertRawNode),
	};
}

function getInitials(person: Person): string {
	if (person.avatar) return person.avatar;
	return `${person.firstName?.[0] || ""}${person.lastName?.[0] || ""}` || "?";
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
				className={`${styles.treeItem} ${
					isSelected ? styles["treeItem--active"] : ""
				}`}
				style={{ paddingLeft: `${12 + depth * 18}px` }}
			>
				{hasChildren ? (
					<button
						type="button"
						className={styles.caret}
						onClick={(e) => {
							e.stopPropagation();
							setOpen((prev) => !prev);
						}}
						aria-expanded={open}
						aria-label={open ? `Zwiń ${node.name}` : `Rozwiń ${node.name}`}
					>
						{open ? (
							<ChevronDown size={17} aria-hidden="true" />
						) : (
							<ChevronRight size={17} aria-hidden="true" />
						)}
					</button>
				) : (
					<span className={styles.caretSpacer} aria-hidden="true" />
				)}

				<button
					type="button"
					className={styles.treeItem__select}
					aria-current={isSelected ? "true" : undefined}
					onClick={() => onSelect(node.id)}
				>
					<span className={styles.treeItem__icon}>{node.icon}</span>
					<span className={styles.treeItem__name}>{node.name}</span>
					<span className={styles.treeItem__count}>{total}</span>
				</button>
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

export default function Structure() {
	const [root, setRoot] = useState<OrgNode | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [selectedId, setSelectedId] = useState("1");
	const [search, setSearch] = useState("");
	const [slideDir, setSlideDir] = useState<"forward" | "backward">("forward");
	const prevDepthRef = useRef(0);

	useEffect(() => {
		const controller = new AbortController();

		const loadStructure = async () => {
			try {
				setLoading(true);
				setError(null);
				const token = localStorage.getItem("accessToken");
				const res = await fetch("/api/structure", {
					signal: controller.signal,
					headers: {
						Authorization: `Bearer ${token}`,
						"Content-Type": "application/json",
					},
				});
				if (!res.ok) throw new Error("Błąd pobierania struktury");

				const data = (await res.json()) as RawOrgNode;
				const converted = convertRawNode(data);
				setRoot(converted);
				setSelectedId(converted.id);
				prevDepthRef.current = 0;
			} catch (err) {
				if (err instanceof Error && err.name === "AbortError") return;
				logger.error("Błąd pobierania struktury:", err);
				setError("Nie udało się pobrać struktury organizacji.");
			} finally {
				if (!controller.signal.aborted) setLoading(false);
			}
		};

		loadStructure();
		return () => controller.abort();
	}, []);

	const handleSelect = (id: string) => {
		if (root) {
			const nextDepth = getDepth(root, id);
			const currDepth = prevDepthRef.current;
			if (nextDepth !== -1 && currDepth !== -1) {
				setSlideDir(nextDepth >= currDepth ? "forward" : "backward");
				prevDepthRef.current = nextDepth;
			}
		}
		setSelectedId(id);
	};

	const selectedNode = useMemo(() => {
		if (!root) return null;
		return findNodeById(root, selectedId) || root;
	}, [root, selectedId]);

	const stats = useMemo(() => {
		if (!root) return { teams: 0, people: 0 };
		const countTeams = (node: OrgNode): number =>
			1 + node.children.reduce((sum, child) => sum + countTeams(child), 0);
		return { teams: countTeams(root), people: countPeople(root) };
	}, [root]);

	if (loading) {
		return (
			<div className={styles.state} role="status" aria-live="polite">
				Ładowanie struktury…
			</div>
		);
	}

	if (error) {
		return (
			<div className={styles.state} role="alert">
				{error}
			</div>
		);
	}

	if (!root || !selectedNode) {
		return <div className={styles.state}>Brak danych struktury.</div>;
	}

	const people = selectedNode.people ?? [];

	return (
		<div className={styles.structure}>
			<header className={styles.topBar}>
				<div className={styles.topBar__meta}>
					<h1 className={styles.title}>Struktura Siły Młodych</h1>
					<p className={styles.meta}>
						{stats.teams} zespołów · {stats.people} osób
					</p>
				</div>

				<label className={styles.search}>
					<Search size={18} aria-hidden="true" />
					<input
						type="search"
						value={search}
						onChange={(e) => setSearch(e.target.value)}
						placeholder="Szukaj zespołu lub osoby…"
						aria-label="Szukaj zespołu lub osoby"
					/>
					{search && (
						<button
							type="button"
							className={styles.search__clear}
							onClick={() => setSearch("")}
							aria-label="Wyczyść wyszukiwanie"
						>
							<X size={16} aria-hidden="true" />
						</button>
					)}
				</label>
			</header>

			<div className={styles.layout}>
				<aside className={styles.treePane} aria-label="Drzewo zespołów">
					<TreeRow
						node={root}
						selectedId={selectedNode.id}
						onSelect={handleSelect}
						search={search}
					/>
				</aside>

				<main className={styles.detailStage}>
					<article
						key={selectedNode.id}
						className={`${styles.detailPane} ${
							slideDir === "forward"
								? styles["detailPane--forward"]
								: styles["detailPane--backward"]
						}`}
					>
						<div className={styles.detailHeader}>
							<div className={styles.detailHeader__titleGroup}>
								<h2 className={styles.detailTitle}>{selectedNode.name}</h2>
								<span className={styles.roleBadge}>{selectedNode.role}</span>
							</div>

							{selectedNode.email && (
								<a
									href={`mailto:${selectedNode.email}`}
									className={styles.mail}
								>
									<Mail size={16} aria-hidden="true" />
									<span>{selectedNode.email}</span>
								</a>
							)}
						</div>

						{selectedNode.description && (
							<p className={styles.desc}>{selectedNode.description}</p>
						)}

						<h3 className={styles.peopleHeading}>
							Osoby w zespole ({people.length})
						</h3>

						{people.length === 0 ? (
							<p className={styles.empty}>Brak przypisanych osób.</p>
						) : (
							<div className={styles.peopleList}>
								{people.map((person) => (
									<div key={person.id} className={styles.personRow}>
										<div className={styles.avatar} aria-hidden="true">
											{getInitials(person)}
										</div>
										<div className={styles.personMain}>
											<strong className={styles.personName}>
												{person.firstName} {person.lastName}
											</strong>
											<span className={styles.personRole}>
												{person.boardRoleTitle || person.role}
											</span>
											{person.responsibilities && (
												<small className={styles.personResp}>
													{person.responsibilities}
												</small>
											)}
										</div>
										{person.email && (
											<a
												href={`mailto:${person.email}`}
												className={styles.personMail}
												aria-label={`Wyślij e-mail do ${person.firstName} ${person.lastName}`}
											>
												<Mail size={18} aria-hidden="true" />
											</a>
										)}
									</div>
								))}
							</div>
						)}
					</article>
				</main>
			</div>
		</div>
	);
}
