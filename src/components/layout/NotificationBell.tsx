import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
	type Notification,
	notificationsQueryKey,
	resolveNotificationLink,
	unreadCountBadge,
	unreadCountLabel,
	useMarkAllNotificationsRead,
	useMarkNotificationRead,
	useNotifications,
	useUnreadCount,
} from "#/features/notifications/api";
import { syncAppBadge } from "#/lib/push";
import { subscribeRealtime, useRealtimeStatus } from "#/lib/realtime";
import { Button } from "../ui/Button";

export interface NotificationBellProps {
	/** Abre a central já com a lista carregada (o sino também carrega). */
	className?: string;
}

/** Emoji por tipo de notificação (convenção do app). */
const ICONES: Record<string, string> = {
	AGENDA_REMINDER: "📅",
	LEAD_TASK_DUE: "✓",
	PIPELINE_CHANGED: "↔",
	AGENDA_CHANGED: "📅",
};

/** "há 1 min", "ontem" — o tempo relativo do wireframe. */
function tempoRelativo(iso: string): string {
	const instantes = Date.now() - new Date(iso).getTime();
	const minutos = Math.round(instantes / 60_000);

	if (minutos < 1) return "agora";
	if (minutos < 60) return `há ${minutos} min`;

	const horas = Math.round(minutos / 60);

	if (horas < 24) return `há ${horas} h`;

	const dias = Math.round(horas / 24);

	if (dias === 1) return "ontem";

	return `há ${dias} dias`;
}

/**
 * Sino de alertas (`Tela 07-B` do Penpot).
 *
 * O badge mostra o número de não lidas — mas o **leitor de tela ouve a frase**
 * ("3 notificações não lidas"), nunca o número solto (AC-288).
 *
 * Quando o tempo real cai, o chip "Atualização ao vivo pausada" avisa — e os
 * dados continuam chegando pelo caminho alternativo (AC-289).
 */
export function NotificationBell({ className = "" }: NotificationBellProps) {
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const [aberto, setAberto] = useState(false);
	const containerRef = useRef<HTMLDivElement>(null);

	const notificacoes = useNotifications();
	const contador = useUnreadCount();
	const marcarLida = useMarkNotificationRead();
	const marcarTodas = useMarkAllNotificationsRead();
	const statusTempoReal = useRealtimeStatus();

	const naoLidas = contador.data ?? 0;
	const badge = unreadCountBadge(naoLidas);

	// O selo do ícone do app instalado acompanha o contador do sino: é o mesmo
	// número, sincronizado sempre que a pessoa lê ou chega notificação nova.
	useEffect(() => {
		void syncAppBadge(naoLidas);
	}, [naoLidas]);

	// O evento de tempo real invalida a lista e o contador — o sino atualiza sozinho.
	useEffect(() => {
		return subscribeRealtime("notification", () => {
			void queryClient.invalidateQueries({ queryKey: notificationsQueryKey() });
		});
	}, [queryClient]);

	useEffect(() => {
		if (!aberto) return;

		function fechar(event: MouseEvent) {
			if (!containerRef.current?.contains(event.target as Node)) {
				setAberto(false);
			}
		}

		function aoTeclar(event: KeyboardEvent) {
			if (event.key === "Escape") {
				setAberto(false);
			}
		}

		document.addEventListener("mousedown", fechar);
		document.addEventListener("keydown", aoTeclar);

		return () => {
			document.removeEventListener("mousedown", fechar);
			document.removeEventListener("keydown", aoTeclar);
		};
	}, [aberto]);

	function aoClicar(notificacao: Notification) {
		if (!notificacao.read_at) {
			marcarLida.mutate(notificacao.id);
		}

		if (notificacao.link) {
			setAberto(false);
			void navigate(resolveNotificationLink(notificacao.link));
		}
	}

	return (
		<div className={`relative ${className}`} ref={containerRef}>
			<button
				type="button"
				aria-label={`Notificações${naoLidas > 0 ? ` (${naoLidas} não lidas)` : ""}`}
				aria-expanded={aberto}
				onClick={() => setAberto((valor) => !valor)}
				className="touch-target relative flex size-10 items-center justify-center rounded-lg text-lg text-ink-muted hover:bg-ink-soft hover:text-ink-strong focus-visible:outline-2 focus-visible:outline-primary-500 sm:size-9"
			>
				🔔
				{badge ? (
					<span
						aria-hidden="true"
						className="absolute -right-0.5 -top-0.5 min-w-[18px] rounded-full bg-brand-500 px-1 text-[10px] font-bold leading-[18px] text-white"
					>
						{badge}
					</span>
				) : null}
			</button>

			{/* O leitor de tela ouve a frase, não o número solto. */}
			<output aria-live="polite" aria-atomic="true" className="sr-only">
				{unreadCountLabel(naoLidas)}
			</output>

			{aberto ? (
				<div className="fixed inset-x-3 top-[calc(3.5rem+env(safe-area-inset-top,0px)+0.5rem)] z-40 flex max-h-[calc(100dvh-6rem)] flex-col overflow-hidden rounded-xl border border-line-strong bg-surface shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-11 sm:w-[360px] sm:rounded-lg">
					<div className="flex items-center justify-between border-b border-line px-3 py-2">
						<p className="text-[13px] font-bold text-ink-strong">
							Notificações
						</p>
						<Button
							size="sm"
							variant="ghost"
							className="text-[11px]"
							disabled={marcarTodas.isPending}
							onClick={() => marcarTodas.mutate()}
						>
							Marcar todas
						</Button>
					</div>

					{statusTempoReal === "alternativo" ? (
						<p className="border-b border-line bg-warning-50 px-3 py-1.5 text-[11px] font-semibold text-warning-500">
							Atualização ao vivo pausada
						</p>
					) : null}

					{notificacoes.isPending ? (
						<p className="px-3 py-6 text-center text-xs text-ink-muted">
							Carregando as notificações…
						</p>
					) : null}

					{notificacoes.isError ? (
						<div className="px-3 py-4 text-center">
							<p className="text-xs font-semibold text-brand-600">
								Não foi possível carregar as notificações
							</p>
							<Button
								size="sm"
								variant="outline"
								className="mt-2"
								onClick={() => void notificacoes.refetch()}
							>
								Tentar novamente
							</Button>
						</div>
					) : null}

					{notificacoes.isSuccess &&
					(notificacoes.data?.items.length ?? 0) === 0 ? (
						<div className="px-3 py-6 text-center">
							<p className="text-xs font-bold text-ink-strong">
								Nenhuma notificação
							</p>
							<p className="mt-1 text-[11px] text-ink-muted">
								Avisos de reunião e tarefas aparecem aqui.
							</p>
						</div>
					) : null}

					{notificacoes.isSuccess &&
					(notificacoes.data?.items.length ?? 0) > 0 ? (
						<ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain sm:max-h-[320px]">
							{notificacoes.data?.items.map((notificacao) => (
								<li key={notificacao.id}>
									<button
										type="button"
										onClick={() => aoClicar(notificacao)}
										className={`flex w-full gap-2 px-3 py-2 text-left hover:bg-canvas ${
											notificacao.read_at ? "" : "bg-accent-50"
										}`}
									>
										<span aria-hidden="true" className="mt-0.5 text-xs">
											{notificacao.read_at ? "○" : "●"}
										</span>
										<span className="min-w-0 flex-1">
											<span className="flex items-center gap-1.5">
												<span aria-hidden="true" className="text-xs">
													{ICONES[notificacao.type] ?? "•"}
												</span>
												<span className="truncate text-[12px] font-bold text-ink-strong">
													{notificacao.title}
												</span>
											</span>
											{notificacao.body ? (
												<span className="mt-0.5 block truncate text-[11px] text-ink-muted">
													{notificacao.body}
												</span>
											) : null}
											<span className="mt-0.5 block text-[10px] text-ink-subtle">
												{tempoRelativo(notificacao.created_at)}
											</span>
										</span>
									</button>
								</li>
							))}
						</ul>
					) : null}

					<button
						type="button"
						onClick={() => {
							setAberto(false);
							void navigate({ to: "/notificacoes" });
						}}
						className="flex w-full items-center justify-between border-t border-line px-3 py-2 text-[12px] font-bold text-accent-500 hover:bg-canvas"
					>
						Ver todas as notificações <span aria-hidden="true">→</span>
					</button>
				</div>
			) : null}
		</div>
	);
}
