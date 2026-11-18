import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "@fortawesome/fontawesome-free/css/all.min.css";
import { GoogleOAuthProvider } from "@react-oauth/google";
import { UserProvider } from "./context/UserContext";
import { AuthProvider } from "./context/AuthContext";
import App from "./App";
import "./styles/reset.css";
import "./styles/variables.css";
import "./styles/globals.css";
import "@fontsource/ubuntu";
import "@fontsource/ubuntu/300.css";
import "@fontsource/ubuntu/500.css";
import "@fontsource/ubuntu/700.css";
import { logger } from "./utils/logger";

const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;

if (!clientId) {
	logger.error(" BRAKUJE VITE_GOOGLE_CLIENT_ID w env!");
}

createRoot(document.getElementById("root")!).render(
	<GoogleOAuthProvider
		clientId={clientId}
		onScriptLoadError={() => logger.error(" Google script error")}
	>
		<AuthProvider>
			<UserProvider>
				<BrowserRouter>
					<App />
				</BrowserRouter>
			</UserProvider>
		</AuthProvider>
	</GoogleOAuthProvider>,
);
