import { type ReactNode, useEffect, useState } from "react";
import { startRealtime, stopRealtime } from "../../lib/realtime";
import { useSession } from "../../lib/session";
import { CompletionCelebrationHost } from "../ui/CompletionCelebration";
import { ToastProvider } from "../ui/Toast";
import { InstallAppBanner } from "./InstallAppBanner";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";

export interface AppShellProps {
	children: ReactNode;
	/** Abre o único diálogo de comando por voz montado na rota `_app`. */
	onOpenVoice?: () => void;
}

/**
 * Casca das telas autenticadas: topbar + sidebar + área de conteúdo.
 *
 * Todas as rotas do MVP usam esta casca — por isso o layout é um componente
 * só, e não código repetido em cada tela.
 */
export function AppShell({ children, onOpenVoice }: AppShellProps) {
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
			<CompletionCelebrationHost />
			<div className="grid h-dvh w-full max-w-full grid-rows-[auto_minmax(0,1fr)] overflow-hidden overflow-x-clip bg-canvas">
				<Topbar session={session} onOpenVoice={onOpenVoice} />
				<div className="grid min-h-0 min-w-0 grid-cols-1 grid-rows-[minmax(0,1fr)] overflow-hidden lg:grid-cols-[250px_minmax(0,1fr)]">
					<Sidebar
						session={session}
						mobileOpen={mobileMenuOpen}
						onMobileOpen={() => setMobileMenuOpen(true)}
						onMobileClose={() => setMobileMenuOpen(false)}
					/>
					{/* No mobile o main fica em block para o padding-bottom acima da barra
					    inferior sempre valer em páginas longas (ex.: Agenda no iOS/PWA).
					    A partir de lg: vira flex-col com wrapper flex-1 min-h-0 para o banner
					    não empurrar a rolagem horizontal do Quadro de Tarefas. */}
					<main className="block h-full min-h-0 min-w-0 overflow-x-hidden overflow-y-auto overscroll-contain pl-[calc(0.75rem+env(safe-area-inset-left,0px))] pr-[calc(0.75rem+env(safe-area-inset-right,0px))] pt-3 pb-[calc(6rem+env(safe-area-inset-bottom,0px))] scroll-pb-[calc(6rem+env(safe-area-inset-bottom,0px))] sm:pl-[calc(1.5rem+env(safe-area-inset-left,0px))] sm:pr-[calc(1.5rem+env(safe-area-inset-right,0px))] sm:pt-4 lg:flex lg:flex-col lg:pl-7 lg:pr-7 lg:py-4 lg:pb-6 lg:scroll-pb-6">
						<InstallAppBanner />
						<div className="min-w-0 lg:min-h-0 lg:flex-1">{children}</div>
					</main>
				</div>
			</div>
		</ToastProvider>
	);
}
