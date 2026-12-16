import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { PageHeader } from "#/components/layout/PageHeader";
import { Button } from "#/components/ui/Button";
import { Card } from "#/components/ui/Card";
import {
	resolveNotificationLink,
	useMarkAllNotificationsRead,
	useMarkNotificationRead,
	useNotifications,
} from "#/features/notifications/api";
import { BroadcastDialog } from "#/features/notifications/BroadcastDialog";
import { PushSettings } from "#/features/notifications/PushSettings";
import { useRealtimeStatus } from "#/lib/realtime";
import { useSession } from "#/lib/session";

export const Route = createFileRoute("/_app/notificacoes")({
	component: NotificationsPage,
});

/** "há 1 min", "ontem" — o tempo relativo da central. */
function tempoRelativo(iso: string): string {
	const minutos = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);

	if (minutos < 1) return "agora";
	if (minutos < 60) return `há ${minutos} min`;

	const horas = Math.round(minutos / 60);

	if (horas < 24) return `há ${horas} h`;

	const dias = Math.round(horas / 24);

	return dias === 1 ? "ontem" : `há ${dias} dias`;
}

/**
 * Página "Ver todas as notificações" (`Tela 07-B` do Penpot).
 *
 * A mesma lista do popover do sino, com o filtro "Não lidas / Todas".
 */
function NotificationsPage() {
	const navigate = useNavigate();
	const sessao = useSession();
	const [somenteNaoLidas, setSomenteNaoLidas] = useState(false);
	const [comunicadoAberto, setComunicadoAberto] = useState(false);
	const notificacoes = useNotifications(somenteNaoLidas);
	const marcarLida = useMarkNotificationRead();
	const marcarTodas = useMarkAllNotificationsRead();
	const statusTempoReal = useRealtimeStatus();

	const lista = notificacoes.data?.items ?? [];
	const administrador = sessao.operationalRole === "ADMIN";

	return (
		<div className="flex min-h-full flex-col">
			<PageHeader
				eyebrow="🔔 ALERTAS"
				title="Notificações"
				actions={
					<div className="flex w-full flex-wrap items-center gap-2 md:w-auto md:gap-3">
						<div className="flex w-full overflow-hidden rounded-md border border-line bg-surface p-0.5 shadow-xs sm:w-auto">
							{(
								[
									{ chave: "nao-lidas", rotulo: "Não lidas" },
									{ chave: "todas", rotulo: "Todas" },
								] as const
							).map((opcao) => (
								<button
									key={opcao.chave}
									type="button"
									onClick={() =>
										setSomenteNaoLidas(opcao.chave === "nao-lidas")
									}
									className={`flex-1 rounded-sm px-3 py-1.5 text-xs font-bold transition-colors sm:flex-initial ${
										(somenteNaoLidas && opcao.chave === "nao-lidas") ||
										(!somenteNaoLidas && opcao.chave === "todas")
											? "bg-brand-500 text-white shadow-xs"
											: "text-ink hover:text-ink-strong"
									}`}
								>
									{opcao.rotulo}
								</button>
							))}
						</div>
						<Button
							size="sm"
							variant="outline"
							className="flex-1 sm:flex-initial"
							disabled={marcarTodas.isPending}
							onClick={() => marcarTodas.mutate()}
						>
							Marcar todas como lidas
						</Button>
						{administrador ? (
							<Button
								size="sm"
								variant="brand"
								className="flex-1 sm:flex-initial"
								onClick={() => setComunicadoAberto(true)}
							>
								Comunicado para o time
							</Button>
						) : null}
					</div>
				}
			/>

			{statusTempoReal === "alternativo" ? (
				<p className="mb-3 rounded-md border border-warning-200 bg-warning-50 px-3 py-2 text-xs font-semibold text-warning-500">
					Atualização ao vivo pausada — você continua recebendo alertas, só o
					tempo real está pausado.
				</p>
			) : null}

			{notificacoes.isPending ? (
				<p className="py-10 text-center text-sm text-ink-muted">
					Carregando as notificações…
				</p>
			) : null}

			{notificacoes.isError ? (
				<Card className="border-brand-500 bg-brand-50 p-4">
					<p className="text-sm font-semibold text-brand-600">
						Não foi possível carregar as notificações
					</p>
					<Button
						size="sm"
						variant="outline"
						className="mt-3"
						onClick={() => void notificacoes.refetch()}
					>
						Tentar novamente
					</Button>
				</Card>
			) : null}

			{notificacoes.isSuccess && lista.length === 0 ? (
				<Card className="p-6 text-center">
					<p className="text-[13px] font-bold text-ink-strong">
						Nenhuma notificação
					</p>
					<p className="mt-1 text-[12px] text-ink-muted">
						Avisos de reunião e tarefas aparecem aqui.
					</p>
				</Card>
			) : null}

			{notificacoes.isSuccess && lista.length > 0 ? (
				<ul className="grid gap-2">
					{lista.map((notificacao) => (
						<li
							key={notificacao.id}
							className={`grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-2 rounded-xl border border-line bg-surface p-3 text-xs sm:flex sm:items-start ${
								notificacao.read_at ? "" : "bg-accent-50"
							}`}
						>
							<span aria-hidden="true" className="mt-0.5">
								{notificacao.read_at ? "○" : "●"}
							</span>
							<div className="min-w-0 flex-1">
								<p className="font-bold text-ink-strong">{notificacao.title}</p>
								{notificacao.body ? (
									<p className="mt-0.5 text-[11px] text-ink-muted">
										{notificacao.body}
									</p>
								) : null}
								<p className="mt-1 text-[10px] text-ink-subtle">
									{tempoRelativo(notificacao.created_at)}
								</p>
							</div>
							{notificacao.link || !notificacao.read_at ? (
								<div className="col-span-2 flex flex-wrap justify-end gap-2 sm:col-span-1 sm:shrink-0">
									{notificacao.link ? (
										<Button
											size="sm"
											variant="outline"
											onClick={() => {
												const destino = notificacao.link;
												if (!destino) return;
												if (!notificacao.read_at)
													marcarLida.mutate(notificacao.id);
												void navigate(resolveNotificationLink(destino));
											}}
										>
											Abrir
										</Button>
									) : null}
									{notificacao.read_at ? null : (
										<Button
											size="sm"
											variant="outline"
											disabled={marcarLida.isPending}
											onClick={() => marcarLida.mutate(notificacao.id)}
										>
											Marcar como lida
										</Button>
									)}
								</div>
							) : null}
						</li>
					))}
				</ul>
			) : null}

			<PushSettings />

			{administrador ? (
				<BroadcastDialog
					open={comunicadoAberto}
					onClose={() => setComunicadoAberto(false)}
				/>
			) : null}
		</div>
	);
}
