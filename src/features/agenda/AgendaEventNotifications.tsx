import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { Button } from "#/components/ui/Button";
import { ApiError } from "#/lib/api";
import { sessionQueryOptions } from "#/lib/session";
import {
	type AgendaEvent,
	useAgendaEventNotifications,
	useSetAgendaEventNotifyClient,
	useUpdateAgendaEventNotifications,
} from "./api";

export interface AgendaEventNotificationsProps {
	/** Evento já salvo; `null` quando o diálogo está criando um evento novo. */
	event: AgendaEvent | null;
	open: boolean;
	/** Há lead vinculado? Sem lead não existe cliente a avisar. */
	hasLead: boolean;
	/** Evento novo: o toggle do cliente é controlado pelo diálogo. */
	notifyClient?: boolean;
	onNotifyClientChange?: (value: boolean) => void;
	disabled?: boolean;
}

/** Erro de negócio da API (mensagem pronta para a tela). */
function errorMessage(error: unknown, fallback: string): string {
	if (error && typeof error === "object" && "message" in error) {
		const message = (error as { message?: unknown }).message;

		if (typeof message === "string" && message.length > 0) {
			return message;
		}
	}

	return fallback;
}

/**
 * Bloco de notificações do evento: a minha preferência e o aviso ao cliente.
 *
 * Os dois toggles salvam na hora — a preferência é pessoal e não pode se
 * perder ao fechar o diálogo sem clicar em "Salvar". No evento novo só existe
 * o toggle do cliente, que é local e vai no corpo do `POST /agenda`.
 */
export function AgendaEventNotifications({
	event,
	open,
	hasLead,
	notifyClient = true,
	onNotifyClientChange,
	disabled = false,
}: AgendaEventNotificationsProps) {
	const { data: session, isPending: sessionLoading } = useQuery(
		sessionQueryOptions(),
	);
	const canSeeNotifications =
		!event ||
		session?.operationalRole === "ADMIN" ||
		session?.userId === event.owner.id ||
		event.participants.some(
			(participant) => participant.id === session?.userId,
		);
	const notifications = useAgendaEventNotifications(
		event?.id,
		open && !sessionLoading && Boolean(session) && canSeeNotifications,
	);
	const updateMine = useUpdateAgendaEventNotifications(event?.id ?? "");
	const setNotifyClient = useSetAgendaEventNotifyClient(event?.id ?? "");
	const [erro, setErro] = useState<string | null>(null);
	const headingId = useId();

	const semAcessoOuInexistente =
		notifications.error instanceof ApiError &&
		(notifications.error.status === 403 || notifications.error.status === 404);

	if (
		event &&
		(sessionLoading || !canSeeNotifications || semAcessoOuInexistente)
	) {
		return null;
	}

	// No evento novo quem cria é o dono; no evento salvo, só o dono ou o Admin.
	const canManageClient =
		!event ||
		session?.operationalRole === "ADMIN" ||
		session?.userId === event.owner.id;

	const carregando = Boolean(event) && notifications.isPending;
	const falhou = Boolean(event) && notifications.isError;
	const pronto = Boolean(event) && notifications.isSuccess;
	const clientEnabled = event
		? (notifications.data?.notify_client ?? true)
		: notifyClient;
	const clientEmail = notifications.data?.client_email ?? null;

	function alternarMinha(enabled: boolean) {
		if (!event) return;

		setErro(null);
		updateMine.mutate(enabled, {
			onError: (error) =>
				setErro(
					errorMessage(error, "Não foi possível salvar a sua preferência."),
				),
		});
	}

	function alternarCliente(value: boolean) {
		setErro(null);

		if (!event) {
			onNotifyClientChange?.(value);
			return;
		}

		setNotifyClient.mutate(value, {
			onError: (error) =>
				setErro(
					errorMessage(error, "Não foi possível salvar o aviso ao cliente."),
				),
		});
	}

	let clientHint = "O lembrete vai para o e-mail do contato principal do lead.";

	if (!canManageClient) {
		clientHint = "Só o dono do evento ou um Administrador pode alterar.";
	} else if (event) {
		clientHint = clientEmail
			? `O lembrete vai para ${clientEmail}.`
			: "Cliente sem e-mail: o contato principal deste lead não tem e-mail.";
	}

	return (
		<section
			aria-labelledby={headingId}
			className="grid gap-2 rounded-md border border-line bg-canvas p-3"
		>
			<h3 id={headingId} className="text-[12px] font-bold text-ink-strong">
				Notificações
			</h3>

			{carregando ? (
				<output className="text-[12px] text-ink-muted">
					Carregando notificações…
				</output>
			) : null}

			{falhou ? (
				<div
					role="alert"
					className="rounded-md border border-brand-500 bg-brand-50 p-3"
				>
					<p className="text-[12px] font-semibold text-brand-600">
						Não foi possível carregar as notificações deste evento.
					</p>
					<Button
						type="button"
						size="sm"
						variant="outline"
						className="mt-2"
						onClick={() => void notifications.refetch()}
					>
						Tentar novamente
					</Button>
				</div>
			) : null}

			{pronto ? (
				<label className="flex min-h-10 items-start gap-2 text-[12px] font-semibold text-ink">
					<input
						type="checkbox"
						className="mt-0.5"
						checked={notifications.data?.enabled ?? true}
						disabled={updateMine.isPending}
						onChange={(change) => alternarMinha(change.target.checked)}
					/>
					<span>
						Receber notificações deste evento
						<span className="block text-[11px] font-normal text-ink-muted">
							Só para você: os avisos de 30 e 5 minutos chegam no app e por
							e-mail.
						</span>
					</span>
				</label>
			) : null}

			{!event ? (
				<p className="text-[11px] text-ink-muted">
					Você entra como dono e já recebe os avisos deste evento. Dá para
					desligar depois de criar.
				</p>
			) : null}

			{hasLead && (!event || pronto) ? (
				<label className="flex min-h-10 items-start gap-2 text-[12px] font-semibold text-ink">
					<input
						type="checkbox"
						className="mt-0.5"
						checked={clientEnabled}
						disabled={disabled || !canManageClient || setNotifyClient.isPending}
						onChange={(change) => alternarCliente(change.target.checked)}
					/>
					<span>
						Notificar o cliente por e-mail
						<span className="block text-[11px] font-normal text-ink-muted">
							{clientHint}
						</span>
					</span>
				</label>
			) : null}

			{erro ? (
				<p role="alert" className="text-[12px] font-semibold text-brand-600">
					{erro}
				</p>
			) : null}
		</section>
	);
}
