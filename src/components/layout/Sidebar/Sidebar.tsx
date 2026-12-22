import { useEffect, useMemo } from "react";
import { NAV_ITEMS } from "../../../data/navigation";
import styles from "./Sidebar.module.css";
import { LogOut, X } from "lucide-react";

interface SidebarProps {
	activeKey: string;
	onSelect: (key: string) => void;
	collapsed?: boolean;
	isSocialMember?: boolean;
	userRole?: string;
	isLeader?: boolean;
	isAttendanceCoordinator?: boolean;
	onToggleCollapse?: () => void;
	pageTitle?: string;
	isMobileMenuOpen?: boolean;
	onMobileMenuToggle?: () => void;
}

const ADMIN_OR_BOARD_ROLES = new Set(["admin", "board", "zarząd"]);

function readTrialCoordinatorFlag(): boolean {
	try {
		const raw = localStorage.getItem("user");
		if (!raw) return false;
		const parsed = JSON.parse(raw) as { id?: unknown };
		return String(parsed?.id ?? "") === "294";
	} catch {
		return false;
	}
}

export default function Sidebar({
	activeKey,
	onSelect,
	collapsed = false,
	isSocialMember = false,
	userRole,
	isLeader = false,
	isAttendanceCoordinator = false,
	isMobileMenuOpen = false,
	onMobileMenuToggle,
}: SidebarProps) {
	const normalizedRole = userRole?.toLowerCase() ?? "";
	const isAdminOrBoard = ADMIN_OR_BOARD_ROLES.has(normalizedRole);
	const isCoordinator = normalizedRole === "coordinator";
	const isTrialCoordinator = useMemo(() => readTrialCoordinatorFlag(), []);

	const filteredNavItems = useMemo(
		() =>
			NAV_ITEMS.filter((item) => {
				switch (item.key) {
					case "social":
						return isSocialMember || isAdminOrBoard;
					case "admin":
						return isAdminOrBoard;
					case "myTeam":
						return isAdminOrBoard || isCoordinator || isLeader;
					case "trial-periods":
						return isAdminOrBoard || isTrialCoordinator;
					case "attendance":
						return isAdminOrBoard || isAttendanceCoordinator;
					default:
						return true;
				}
			}),
		[
			isSocialMember,
			isAdminOrBoard,
			isCoordinator,
			isLeader,
			isTrialCoordinator,
			isAttendanceCoordinator,
		],
	);

	useEffect(() => {
		if (!isMobileMenuOpen) return;

		const prevOverflow = document.body.style.overflow;
		document.body.style.overflow = "hidden";

		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				onMobileMenuToggle?.();
			}
		};

		window.addEventListener("keydown", handleKeyDown);
		return () => {
			document.body.style.overflow = prevOverflow;
			window.removeEventListener("keydown", handleKeyDown);
		};
	}, [isMobileMenuOpen, onMobileMenuToggle]);

	const handleLogout = () => {
		localStorage.removeItem("user");
		window.location.href = "/login";
	};

	const handleMobileNav = (key: string) => {
		onSelect(key);
		onMobileMenuToggle?.();
	};

	return (
		<>
			{isMobileMenuOpen && (
				<div
					className={styles.overlay}
					onClick={onMobileMenuToggle}
					aria-hidden="true"
				/>
			)}

			<div
				className={`${styles.mobileMenu} ${
					isMobileMenuOpen ? styles.mobileMenuOpen : ""
				}`}
				role="dialog"
				aria-modal="true"
				aria-label="Nawigacja mobilna"
			>
				<div className={styles.mobileMenuHeader}>
					<div className={styles.brand}>
						<img
							src="/assets/images/sm-logo.png"
							alt="Siła Młodych logo"
							className={styles.brand__logo}
						/>
						<span className={styles.brand__text}>Siła Młodych</span>
					</div>
					<button
						type="button"
						className={styles.mobileMenuClose}
						onClick={onMobileMenuToggle}
						aria-label="Zamknij menu"
					>
						<X size={22} aria-hidden="true" />
					</button>
				</div>

				<div className={styles.mobileNavWrapper}>
					<nav className={styles.mobileNav} aria-label="Menu główne">
						{filteredNavItems.map(({ key, label, icon: Icon }) => {
							const isActive = activeKey === key;
							return (
								<button
									key={key}
									type="button"
									aria-current={isActive ? "page" : undefined}
									className={`${styles.mobileNav__item} ${
										isActive ? styles.active : ""
									}`}
									onClick={() => handleMobileNav(key)}
								>
									<Icon size={20} aria-hidden="true" />
									<span className={styles.mobileNav__label}>{label}</span>
								</button>
							);
						})}
					</nav>
				</div>

				<div className={styles.mobileLogout}>
					<button
						type="button"
						className={styles.mobileNav__item}
						onClick={handleLogout}
					>
						<LogOut size={20} aria-hidden="true" />
						<span className={styles.mobileNav__label}>Wyloguj</span>
					</button>
				</div>
			</div>

			<aside
				aria-label="Pasek boczny"
				className={`${styles.sidebar} ${
					collapsed ? styles.sidebarCollapsed : ""
				}`}
			>
				<div className={styles.brandRow}>
					<img
						src="/assets/images/sm-logo.png"
						alt="Siła Młodych logo"
						className={styles.brand__logo}
					/>
					{!collapsed && (
						<span className={styles.brand__text}>Siła Młodych</span>
					)}
				</div>

				<nav className={styles.nav} aria-label="Menu główne">
					{filteredNavItems.map(({ key, label, icon: Icon }) => {
						const isActive = activeKey === key;
						return (
							<button
								key={key}
								type="button"
								aria-current={isActive ? "page" : undefined}
								className={`${styles.nav__item} ${
									isActive ? styles.active : ""
								}`}
								onClick={() => onSelect(key)}
								title={collapsed ? label : undefined}
							>
								<Icon size={19} aria-hidden="true" />
								{!collapsed && (
									<span className={styles.nav__label}>{label}</span>
								)}
							</button>
						);
					})}
				</nav>

				<div className={styles.logout}>
					<button
						type="button"
						className={styles.nav__item}
						onClick={handleLogout}
						title={collapsed ? "Wyloguj" : undefined}
					>
						<LogOut size={19} aria-hidden="true" />
						{!collapsed && <span className={styles.nav__label}>Wyloguj</span>}
					</button>
				</div>

				<footer
					className={`${styles.footer} ${
						collapsed ? styles.footerCollapsed : ""
					}`}
				>
					{collapsed ? (
						<>
							<span className={styles.footer__line}>SM</span>
							<span className={styles.footer__line}>© 2026</span>
						</>
					) : (
						<>
							<span className={styles.footer__line}>Siła Młodych</span>
							<span className={styles.footer__line}>
								© 2026 Wszelkie prawa zastrzeżone
							</span>
						</>
					)}
				</footer>
			</aside>
		</>
	);
}
