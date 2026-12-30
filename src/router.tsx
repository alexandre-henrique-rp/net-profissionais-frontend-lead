import type { RouterHistory } from "@tanstack/react-router";
import { createRouter as createTanStackRouter } from "@tanstack/react-router";
import { Button } from "./components/ui/Button";
import { routeTree } from "./routeTree.gen";

// O cliente de dados vive em `lib/query-client.ts` (a sessão o usa nos guards);
// reexportado aqui para os testes continuarem importando de `#/router`.
export { createQueryClient, queryClient } from "./lib/query-client";

function DefaultRouteError({ reset }: { error: unknown; reset: () => void }) {
	return (
		<div
			role="alert"
			className="flex min-h-dvh items-center justify-center bg-canvas p-6"
		>
			<div className="flex w-full max-w-md flex-col gap-3 rounded-2xl border border-line bg-surface p-6 text-center shadow-lg">
				<h1 className="text-lg font-bold text-ink-strong">
					Algo inesperado aconteceu
				</h1>
				<p className="text-sm text-ink-muted">
					Sua sessão continua ativa. Tente novamente ou recarregue a página.
				</p>
				<div className="mt-2 flex flex-wrap justify-center gap-2">
					<Button type="button" onClick={reset}>
						Tentar novamente
					</Button>
					<Button
						type="button"
						variant="outline"
						onClick={() => window.location.reload()}
					>
						Recarregar página
					</Button>
				</div>
			</div>
		</div>
	);
}

/**
 * Cria o router com as opções do app.
 *
 * Aceita `history` para os testes rodarem em memória, sem navegador real.
 */
export function createAppRouter(history?: RouterHistory) {
	return createTanStackRouter({
		routeTree,
		history,
		scrollRestoration: true,
		defaultErrorComponent: DefaultRouteError,
		// Pré-carrega a rota de destino quando o ponteiro passa pelo link.
		defaultPreload: "intent",
		defaultPreloadStaleTime: 30_000,
	});
}

export function getRouter() {
	return createAppRouter();
}

declare module "@tanstack/react-router" {
	interface Register {
		router: ReturnType<typeof createAppRouter>;
	}
}
