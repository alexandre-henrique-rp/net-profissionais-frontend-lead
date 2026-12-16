import { type ReactNode, useEffect, useState } from "react";
import { startRealtime, stopRealtime } from "../../lib/realtime";
import { useSession } from "../../lib/session";
import { ToastProvider } from "../ui/Toast";
import { InstallAppBanner } from "./InstallAppBanner";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";

export interface AppShellProps {
	children: ReactNode;
}

/**
 * Casca das telas autenticadas: topbar + sidebar + área de conteúdo.
 *
 * Todas as rotas do MVP usam esta casca — por isso o layout é um componente
 * só, e não código repetido em cada tela.
 */
export function AppShell({ children }: AppShellProps) {
	const session = useSession();
	const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

	// O tempo real é ligado uma vez, enquanto a casca estiver montada — é ele
	// que traz as notificações do sino e a mudança do Kanban dos outros.
	useEffect(() => {
		startRealtime();

		return () => {
			stopRealtime();
		};
	}, []);

	return (
		<ToastProvider>
			<div className="grid h-dvh w-screen grid-rows-[auto_minmax(0,1fr)] overflow-hidden bg-canvas">
				<Topbar session={session} />
				<div className="grid min-h-0 grid-cols-1 lg:grid-cols-[250px_minmax(0,1fr)]">
					<Sidebar
						session={session}
						mobileOpen={mobileMenuOpen}
						onMobileOpen={() => setMobileMenuOpen(true)}
						onMobileClose={() => setMobileMenuOpen(false)}
					/>
					<main className="h-full min-h-0 min-w-0 overflow-y-auto overscroll-contain px-3 pt-3 pb-24 scroll-pb-24 sm:px-6 sm:py-4 lg:px-7 lg:py-4 lg:pb-6 lg:scroll-pb-6">
						<InstallAppBanner />
						{children}
					</main>
				</div>
			</div>
		</ToastProvider>
	);
}
