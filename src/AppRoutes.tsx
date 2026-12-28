import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { lazy, Suspense, useEffect, useState } from "react";
import Onboarding from "@/pages/Onboarding/Onboarding";
import { logger } from "@/utils/logger";
import api from "@/api/axios";
import MyTeam from "./pages/myTeam/MyTeam";
import Newsletter from "./pages/Newsletter/Newsletter";
import NewsletterConfirm from "./pages/Newsletter/NewsletterConfirm";
import NewsletterUnsubscribe from "./pages/Newsletter/NewsletterUnsubscribe";
import Requests from "./pages/Requests/Requests";
import NotFound from "@/pages/404";
const RiceMarioGame = lazy(() => import("@/pages/Game/RiceMarioGame"));

const DashboardLayout = lazy(() => import("@/layouts/DashboardLayout"));
const Login = lazy(() => import("@/pages/Login/Login"));
const Dashboard = lazy(() => import("@/pages/Dashboard/Dashboard"));
const Admin = lazy(() => import("@/pages/Admin/Admin"));
const Structure = lazy(() => import("@/pages/Structure/Structure"));
const Projects = lazy(() => import("@/pages/Projects/Projects"));
const Tutorials = lazy(() => import("@/pages/Tutorials/Tutorials"));
const FAQ = lazy(() => import("@/pages/FAQ/Faq"));
const Members = lazy(() => import("@/pages/Members/Members"));
const Vacancies = lazy(() => import("@/pages/Vacancies/Vacancies"));
const Contributions = lazy(() => import("@/pages/Contributions/Contributions"));
const SocialMedia = lazy(() => import("@/pages/SocialMedia/SocialMedia"));
const Profile = lazy(() => import("@/pages/Profile/Profile"));
const Calendar = lazy(() => import("@/pages/Calendar/Calendar"));
const EKonfident = lazy(() => import("@/pages/EKonfident/EKonfident"));
const Grants = lazy(() => import("@/pages/Grants/Grants"));
const Tasks = lazy(() => import("@/pages/Tasks/Tasks"));
const TrialPeriods = lazy(() => import("@/pages/TrialPeriods/TrialPeriods"));
const Ideas = lazy(() => import("@/pages/Ideas/Ideas"));
const Attendance = lazy(() => import("@/pages/Attendance/AttendancePage"));
const Maintenance = lazy(() => import("@/pages/Maintenance/Maintenance"));

const MAINTENANCE_BYPASS_EMAILS = ["maksym.marczak@silamlodych.pl"];

const LoadingSpinner = () => (
	<div
		style={{
			display: "flex",
			justifyContent: "center",
			alignItems: "center",
			height: "100vh",
			background: "#f8f9fa",
		}}
	>
		<div
			style={{
				width: "48px",
				height: "48px",
				border: "4px solid #e5e7eb",
				borderTopColor: "#4A6FE8",
				borderRadius: "50%",
				animation: "spin 0.8s linear infinite",
			}}
		/>
		<style>{`
			@keyframes spin {
				to { transform: rotate(360deg); }
			}
		`}</style>
	</div>
);

function AppRoutes() {
	const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
	const [isLoading, setIsLoading] = useState(true);
	const [isMaintenance, setIsMaintenance] = useState(false);
	const [isAdmin, setIsAdmin] = useState(false);
	const location = useLocation();

	useEffect(() => {
		const refreshAuthAndMaintenance = () => {
			try {
				const u = JSON.parse(localStorage.getItem("user") || "{}");
				const email = (u?.email || "").toLowerCase().trim();
				const bypassByEmail = MAINTENANCE_BYPASS_EMAILS.includes(email);
				setIsAdmin(u?.role === "admin" || bypassByEmail);
			} catch {
				setIsAdmin(false);
			}
			api
				.get("/status/maintenance")
				.then(({ data }) => setIsMaintenance(data?.enabled === true))
				.catch(() => setIsMaintenance(false));
		};

		refreshAuthAndMaintenance();

		const handleStorageChange = (e: StorageEvent) => {
			if (e.key === "user" || e.key === "maintenance") {
				refreshAuthAndMaintenance();
			}
		};
		const handleCustom = () => refreshAuthAndMaintenance();

		window.addEventListener("storage", handleStorageChange);
		window.addEventListener("maintenance-change", handleCustom);

		const interval = setInterval(refreshAuthAndMaintenance, 30_000);

		return () => {
			window.removeEventListener("storage", handleStorageChange);
			window.removeEventListener("maintenance-change", handleCustom);
			clearInterval(interval);
		};
	}, []);

	useEffect(() => {
		const verifyToken = async () => {
			const user = localStorage.getItem("user");
			if (!user) {
				logger.debug("[Auth] Brak użytkownika");
				setIsAuthenticated(false);
				setIsLoading(false);
				return;
			}

			try {
				logger.debug("[Auth] Weryfikacja tokena...");
				await api.get("/auth/me");
				logger.debug("[Auth] Token ważny");
				setIsAuthenticated(true);
			} catch (error: any) {
				const status = error?.response?.status ?? error?.message ?? "unknown";
				logger.warn(
					"[Auth] Token wygasł lub jest nieprawidłowy:",
					String(status),
				);
				localStorage.removeItem("user");
				setIsAuthenticated(false);
			} finally {
				setIsLoading(false);
			}
		};
		verifyToken();
	}, []);

	if (isLoading) return <LoadingSpinner />;

	if (isMaintenance && !isAdmin) {
		const showLogin =
			location.pathname === "/login" && location.search.includes("admin=1");

		return (
			<Suspense fallback={<LoadingSpinner />}>
				<Routes>
					<Route
						path="/login"
						element={showLogin ? <Login /> : <Maintenance />}
					/>
					<Route path="*" element={<Maintenance />} />
				</Routes>
			</Suspense>
		);
	}

	if (!isAuthenticated) {
		return (
			<Suspense fallback={<LoadingSpinner />}>
				<Routes>
					<Route path="/login" element={<Login />} />
					<Route
						path="/newsletter/confirm/:token"
						element={<NewsletterConfirm />}
					/>
					<Route
						path="/newsletter/unsubscribe/:token"
						element={<NewsletterUnsubscribe />}
					/>
					<Route path="*" element={<Navigate to="/login" replace />} />
				</Routes>
			</Suspense>
		);
	}

	return (
		<Suspense fallback={<LoadingSpinner />}>
			<Routes>
				<Route path="/login" element={<Navigate to="/dashboard" replace />} />
				<Route path="/onboarding" element={<Onboarding />} />
				<Route path="/404" element={<NotFound />} />
				<Route
					path="/newsletter/confirm/:token"
					element={<NewsletterConfirm />}
				/>
				<Route
					path="/newsletter/unsubscribe/:token"
					element={<NewsletterUnsubscribe />}
				/>
				<Route element={<DashboardLayout />}>
					<Route path="/" element={<Dashboard />} />
					<Route path="/dashboard" element={<Dashboard />} />
					<Route path="/admin" element={<Admin />} />
					<Route path="/structure" element={<Structure />} />
					<Route path="/projects" element={<Projects />} />
					<Route path="/myTeam" element={<MyTeam />} />
					<Route path="/guides" element={<Tutorials />} />
					<Route path="/newsletter" element={<Newsletter />} />
					<Route path="/faq" element={<FAQ title="Najczęstsze pytania" />} />
					<Route path="/members" element={<Members />} />
					<Route path="/vacancies" element={<Vacancies />} />
					<Route path="/contributions" element={<Contributions />} />
					<Route path="/requests" element={<Requests />} />
					<Route
						path="/leave"
						element={<Navigate to="/requests?tab=leave" replace />}
					/>
					<Route path="/social" element={<SocialMedia />} />
					<Route path="/profile" element={<Profile />} />
					<Route path="/ekonfident" element={<EKonfident />} />
					<Route path="/calendar" element={<Calendar />} />
					<Route path="/tasks" element={<Tasks />} />
					<Route path="/trial-periods" element={<TrialPeriods />} />
					<Route path="/attendance" element={<Attendance />} />
					<Route path="/ideas" element={<Ideas />} />
					<Route path="/grants" element={<Grants />} />
					<Route path="/game" element={<RiceMarioGame />} />
				</Route>
				<Route path="*" element={<NotFound />} />
			</Routes>
		</Suspense>
	);
}

export default AppRoutes;
