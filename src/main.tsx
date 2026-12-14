import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import ReactDOM from "react-dom/client";
import { captureInstallPrompt } from "./lib/push";
import { getRouter, queryClient } from "./router";

// O navegador oferece a instalação logo depois que a página carrega — na tela
// de login, antes de a pessoa entrar. O ouvinte precisa existir aqui; o botão
// de instalar só aparece na área autenticada.
captureInstallPrompt();

const router = getRouter();

const rootElement = document.getElementById("app");

if (!rootElement) {
	throw new Error("Elemento #app não encontrado no index.html");
}

ReactDOM.createRoot(rootElement).render(
	<StrictMode>
		<QueryClientProvider client={queryClient}>
			<RouterProvider router={router} />
		</QueryClientProvider>
	</StrictMode>,
);
