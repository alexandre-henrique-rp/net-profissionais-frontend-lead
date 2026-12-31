/**
 * Cliente de dados das notificações (sino) e dos alertas de lead.
 *
 * A notificação é **pessoal**; o alerta de lead é privado de quem criou (o
 * Administrador enxerga todos). Nada disso entra na agenda: a tarefa é uma
 * linha da ficha do lead que vira notificação quando o prazo vence.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { triggerCompletionCelebration } from "#/components/ui/CompletionCelebration";
import { ApiError, apiFetch } from "#/lib/api";
import type { PushDevice } from "#/lib/push";

// ---------------------------------------------------------------------------
// Contrato
// ---------------------------------------------------------------------------

export interface Notification {
	id: string;
	type: string;
	title: string;
	body: string | null;
	link: string | null;
	read_at: string | null;
	created_at: string;
}

/** Resposta de `GET /notifications` — a lista e o contador de não lidas. */
export interface NotificationList {
	items: Notification[];
	unread_count: number;
}

export interface LeadTask {
	id: string;
	tenant_lead_id: string;
	title: string;
	due_at: string;
	done_at: string | null;
}

export interface LeadTaskInput {
	title: string;
	/** ISO 8601 em UTC. */
	due_at: string;
}

/** Chave de cache das notificações da pessoa. */
export function notificationsQueryKey() {
	return ["notifications"] as const;
}

/** Chave de cache dos alertas de um lead. */
export function leadTasksQueryKey(leadId: string) {
	return ["lead-tasks", leadId] as const;
}

/**
 * Não repete requisições de notificação quando a sessão expirou (401) ou não
 * tem permissão (403); para erros transitórios, tenta no máximo mais uma vez.
 */
function deveTentarNovamenteNotificacao(
	failureCount: number,
	error: unknown,
): boolean {
	if (
		error instanceof ApiError &&
		(error.status === 401 || error.status === 403)
	) {
		return false;
	}
	return failureCount < 1;
}

/**
 * `GET /notifications` — a central do sino.
 *
 * `unreadOnly` traz só as não lidas (o filtro da página "Ver todas").
 */
export function useNotifications(unreadOnly = false) {
	return useQuery({
		queryKey: [...notificationsQueryKey(), unreadOnly ? "unread" : "all"],
		queryFn: () =>
			apiFetch<NotificationList>("/notifications", {
				query: unreadOnly ? { unread_only: true } : undefined,
			}),
		staleTime: 60_000,
		refetchOnWindowFocus: false,
		retry: deveTentarNovamenteNotificacao,
	});
}

/**
 * `GET /notifications/unread-count` — o número do badge do sino.
 *
 * Não faz polling periódico com o SSE ao vivo: atualiza via evento SSE
 * `"notification"`, nas mutações de leitura e pelo fallback de 30 s em
 * `realtime.ts` caso a conexão SSE caia.
 */
export function useUnreadCount() {
	return useQuery({
		queryKey: [...notificationsQueryKey(), "count"],
		queryFn: () => apiFetch<number>("/notifications/unread-count"),
		refetchInterval: false,
		staleTime: 60_000,
		refetchOnWindowFocus: false,
		retry: deveTentarNovamenteNotificacao,
	});
}

/** `POST /notifications/:id/read` — marca uma como lida. */
export function useMarkNotificationRead() {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (id: string) =>
			apiFetch<Notification>(`/notifications/${id}/read`, { method: "POST" }),
		onSuccess: () => {
			void client.invalidateQueries({ queryKey: notificationsQueryKey() });
		},
	});
}

/** `POST /notifications/read-all` — limpa o contador. */
export function useMarkAllNotificationsRead() {
	const client = useQueryClient();

	return useMutation({
		mutationFn: () =>
			apiFetch<{ updated: number }>("/notifications/read-all", {
				method: "POST",
			}),
		onSuccess: () => {
			void client.invalidateQueries({ queryKey: notificationsQueryKey() });
		},
	});
}

/** `GET /leads/:id/tasks` — os alertas do lead. */
export function useLeadTasks(leadId: string | null | undefined) {
	return useQuery({
		queryKey: leadTasksQueryKey(leadId ?? ""),
		queryFn: () => apiFetch<LeadTask[]>(`/leads/${leadId}/tasks`),
		enabled: Boolean(leadId),
	});
}

/** `POST /leads/:id/tasks` — cria um alerta sobre o lead. */
export function useCreateLeadTask(leadId: string | null | undefined) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (input: LeadTaskInput) =>
			apiFetch<LeadTask>(`/leads/${leadId}/tasks`, {
				method: "POST",
				body: input,
			}),
		onSuccess: () => {
			void client.invalidateQueries({
				queryKey: leadTasksQueryKey(leadId ?? ""),
			});
		},
	});
}

/** `PATCH /leads/:id/tasks/:taskId` — conclui (ou reabre) o alerta. */
export function useCompleteLeadTask(leadId: string | null | undefined) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (taskId: string) =>
			apiFetch<LeadTask>(`/leads/${leadId}/tasks/${taskId}`, {
				method: "PATCH",
			}),
		onSuccess: (updated) => {
			if (updated?.done_at) {
				triggerCompletionCelebration();
			}
			void client.invalidateQueries({
				queryKey: leadTasksQueryKey(leadId ?? ""),
			});
		},
	});
}

/** Resultado de `POST /push/test`, por aparelho. */
export interface PushTestResult {
	subscription_id: string;
	endpoint_host: string;
	status: string;
	http_status: number | null;
	error_message: string | null;
}

/** Chave de cache dos aparelhos com aviso no aparelho. */
export function pushDevicesQueryKey() {
	return ["push-devices"] as const;
}

/** `GET /push/vapid-public-key` — se o servidor consegue enviar aviso. */
export function usePushServerStatus() {
	return useQuery({
		queryKey: ["push-server-status"] as const,
		queryFn: () =>
			apiFetch<{ public_key: string | null; enabled: boolean }>(
				"/push/vapid-public-key",
			),
		// A chave não muda em tempo de execução: não precisa reverificar.
		staleTime: Number.POSITIVE_INFINITY,
	});
}

/** `GET /push/subscriptions` — os aparelhos da pessoa, com a última entrega. */
export function usePushDevices() {
	return useQuery({
		queryKey: pushDevicesQueryKey(),
		queryFn: () => apiFetch<PushDevice[]>("/push/subscriptions"),
	});
}

/** `POST /push/test` — envia um aviso de teste e devolve o resultado. */
export function useSendPushTest() {
	const client = useQueryClient();

	return useMutation({
		mutationFn: () =>
			apiFetch<PushTestResult[]>("/push/test", { method: "POST" }),
		onSuccess: () => {
			void client.invalidateQueries({ queryKey: pushDevicesQueryKey() });
		},
	});
}

/** `POST /notifications/broadcast` — o comunicado do Administrador. */
export function useBroadcastNotification() {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (input: { title: string; body: string }) =>
			apiFetch<{ created: number }>("/notifications/broadcast", {
				method: "POST",
				body: input,
			}),
		onSuccess: () => {
			void client.invalidateQueries({ queryKey: notificationsQueryKey() });
		},
	});
}

/** Frase do leitor de tela do badge do sino (AC-288). */
export function unreadCountLabel(count: number): string {
	if (count === 0) return "Nenhuma notificação não lida";
	if (count === 1) return "1 notificação não lida";

	return `${count} notificações não lidas`;
}

/** Texto do badge — o número vai no visual, a frase vai no leitor de tela. */
export function unreadCountBadge(count: number): string {
	if (count <= 0) return "";
	if (count > 99) return "99+";

	return String(count);
}

/** Destino de navegação de uma notificação. */
export interface NotificationTarget {
	to: string;
	search?: Record<string, string>;
}

/**
 * Converte o `link` da notificação num destino do roteador.
 *
 * Alerta de lead abre o funil com a gaveta do lead (`/pipeline?lead=<id>`).
 * O formato antigo `/leads/<id>` (notificações já gravadas) cai no mesmo lugar.
 */
export function resolveNotificationLink(link: string): NotificationTarget {
	const antigo = /^\/leads\/([^/?#]+)/.exec(link);
	const leadId =
		antigo?.[1] ??
		(link.startsWith("/pipeline?")
			? new URLSearchParams(link.split("?")[1]).get("lead")
			: null);

	if (leadId) {
		return { to: "/pipeline", search: { view: "kanban", lead: leadId } };
	}

	return { to: link };
}
