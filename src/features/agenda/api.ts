/**
 * Cliente de dados da agenda compartilhada.
 *
 * A agenda é do **time**: todos veem todos os eventos, e a cor do evento é a
 * do dono (ADR-007). O instante chega em UTC e a tela o mostra no **fuso do
 * navegador**: a linha do "agora", a grade e os horários digitados usam o
 * mesmo relógio que o usuário vê.
 */

import {
	keepPreviousData,
	type QueryClient,
	queryOptions,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import type { CommentViewItem } from "#/components/ui/CommentViewsBar";
import { triggerCompletionCelebration } from "#/components/ui/CompletionCelebration";
import { apiDownload, apiFetch, saveDownloadedFile } from "#/lib/api";

/** Fuso do navegador (cai em `UTC` se o ambiente não informar). */
export const AGENDA_TIMEZONE =
	Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

/** Limite máximo de caracteres da descrição/observação do evento. */
export const AGENDA_DESCRIPTION_MAX_LENGTH = 500;

/** Limite máximo de caracteres de cada subtarefa. */
export const AGENDA_SUBTASK_MAX_LENGTH = 200;

/** Limite máximo de caracteres de cada comentário. */
export const AGENDA_COMMENT_MAX_LENGTH = 1000;

/** Limite máximo de caracteres do título exibido no card da grade (Dia/Semana). */
export const AGENDA_CARD_TITLE_MAX_CHARS = 45;

/** Limite máximo de caracteres da prévia de descrição no card da grade (Dia/Semana). */
export const AGENDA_CARD_DESCRIPTION_MAX_CHARS = 50;

/** Limite máximo de caracteres do título exibido no card da visão mensal. */
export const AGENDA_MONTH_TITLE_MAX_CHARS = 35;

/** Limite máximo de caracteres da prévia de descrição no card da visão mensal. */
export const AGENDA_MONTH_DESCRIPTION_MAX_CHARS = 50;

/**
 * Normaliza espaços/quebras de linha e trunca textos longos para exibição
 * compacta nos cards da agenda, evitando distorção das colunas.
 */
export function truncateCardText(
	text: string | null | undefined,
	maxChars: number,
): string {
	const limpo = (text ?? "").trim().replace(/\s+/g, " ");

	if (!limpo || maxChars <= 0) return "";
	if (limpo.length <= maxChars) return limpo;

	return `${limpo.slice(0, maxChars).trimEnd()}…`;
}

/** Tamanho máximo por anexo (10 MB). */
export const AGENDA_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;

/** Extensões aceitas no seletor de arquivos da agenda. */
export const AGENDA_ATTACHMENT_ACCEPT =
	".pdf,.png,.jpg,.jpeg,.webp,.gif,.txt,.csv,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip,.odt,.ods";

/** Duração padrão de um evento novo, em minutos. */
export const DEFAULT_EVENT_MINUTES = 30;

export type AgendaOperationalRole =
	| "ADMIN"
	| "VENDEDOR"
	| "CAPTADOR"
	| "FINANCEIRO";

/** Prioridade do evento: define a cor de fundo do card. */
export type AgendaPriority = "NORMAL" | "ATENCAO" | "URGENTE";

/** Escopo do agendamento: agenda geral do time ou agenda pessoal do dono. */
export type AgendaScope = "GENERAL" | "PERSONAL";

export const PRIORITY_LABELS: Record<AgendaPriority, string> = {
	NORMAL: "Normal",
	ATENCAO: "Atenção",
	URGENTE: "Urgente",
};

/** Tipo do agendamento: define o ícone do card (não mexe na prioridade). */
export type AgendaKind = "EVENTO" | "CONTATO" | "SUPORTE" | "LEMBRETE";

export const AGENDA_KINDS: AgendaKind[] = [
	"EVENTO",
	"CONTATO",
	"SUPORTE",
	"LEMBRETE",
];

export const AGENDA_KIND_LABELS: Record<AgendaKind, string> = {
	EVENTO: "Compromisso",
	CONTATO: "Contato",
	SUPORTE: "Suporte",
	LEMBRETE: "Lembrete",
};

/** Tipo efetivo do evento: ausente ou desconhecido cai no calendário. */
export function normalizeAgendaKind(
	kind: string | null | undefined,
): AgendaKind {
	return kind === "CONTATO" || kind === "SUPORTE" || kind === "LEMBRETE"
		? kind
		: "EVENTO";
}

/** Intervalos aceitos do lembrete repetitivo até concluir (minutos). */
export const AGENDA_REMINDER_INTERVALS = [5, 10, 15, 30];

/** Intervalo inicial do lembrete repetitivo no modal (minutos). */
export const DEFAULT_REMINDER_INTERVAL = 10;

/** O evento tem lembrete repetitivo ativo (ligado e ainda não concluído). */
export function hasActiveRepeatingReminder(
	event: Pick<AgendaEvent, "reminder_interval_minutes" | "completed_at">,
): boolean {
	return (
		event.reminder_interval_minutes != null && !isCompletedAgendaEvent(event)
	);
}

/** Classes do card ativo por prioridade (fundo + borda + hover). */
export const PRIORITY_CARD_CLASSES: Record<AgendaPriority, string> = {
	NORMAL: "bg-surface border-line hover:border-line-strong",
	ATENCAO: "bg-attention border-attention-line hover:border-ink-strong",
	URGENTE: "bg-urgent border-urgent-line hover:border-ink-strong",
};

/** Cores de texto do card: no tema claro, cartão vermelho ou amarelo usa letra preta para leitura limpa. */
export function priorityInk(priority: AgendaPriority | undefined): {
	title: string;
	muted: string;
} | null {
	if (priority === "URGENTE") {
		return { title: "text-urgent-ink", muted: "text-urgent-ink-muted" };
	}

	if (priority === "ATENCAO") {
		return { title: "text-priority-ink", muted: "text-priority-ink-muted" };
	}

	return null;
}

/** Card de evento concluído (legado): mantido para compatibilidade caso seja importado externamente. */
export const COMPLETED_CARD_CLASSES =
	"bg-success-50 border-success-500 hover:border-success-600";

/** Visual desativado aplicado quando o evento já foi concluído ou passou do horário de término. */
export const INACTIVE_CARD_CLASSES = "opacity-55 saturate-50";

/** O evento foi marcado como concluído. */
export function isCompletedAgendaEvent(
	event: Pick<AgendaEvent, "completed_at">,
): boolean {
	return Boolean(event.completed_at);
}

/** Quantidade de agendamentos ainda em aberto (não concluídos). */
export function countOpenAgendaEvents(
	events: Pick<AgendaEvent, "completed_at">[],
): number {
	return events.filter((event) => !isCompletedAgendaEvent(event)).length;
}

/** Rótulo da contagem diária da agenda (`X em aberto · Y total`). */
export function formatDayAgendaCount(
	openCount: number,
	totalCount: number,
): string {
	return `${openCount} em aberto · ${totalCount} total`;
}

export interface AgendaPerson {
	id: string;
	name: string;
	color_hex: string;
	operational_role: AgendaOperationalRole;
}

export interface AgendaEventParticipant {
	id: string;
	name: string;
	color_hex?: string;
	operational_role?: AgendaOperationalRole;
}

export interface AgendaEvent {
	id: string;
	scope?: AgendaScope;
	title: string;
	description: string | null;
	location?: string | null;
	video_url?: string | null;
	/** Padrão `NORMAL`. */
	priority: AgendaPriority;
	/** Tipo do agendamento (ícone do card). Ausente = `EVENTO`. */
	kind?: AgendaKind;
	/** Lembrete repetitivo até concluir: intervalo em minutos; nulo/ausente = desligado. */
	reminder_interval_minutes?: number | null;
	/** ISO 8601 em UTC. */
	starts_at: string;
	ends_at: string;
	/** Quando foi concluído (ISO); `null` ou ausente = não concluído. */
	completed_at?: string | null;
	owner: { id: string; name: string; color_hex: string };
	participants: AgendaEventParticipant[];
	/** Quantidade de subtarefas cadastradas. */
	subtasks_count?: number;
	/** Quantidade de comentários cadastrados. */
	comments_count?: number;
	/** Quantidade de arquivos anexados. */
	attachments_count?: number;
	/** Lead vinculado (opcional) — o clique abre a ficha do lead. */
	tenant_lead_id: string | null;
}

export interface AgendaSubtask {
	id: string;
	title: string;
	completed: boolean;
	position: number;
	created_at: string;
}

export interface AgendaComment {
	id: string;
	content: string;
	author_id: string | null;
	author_name: string;
	author_avatar_url?: string | null;
	created_at: string;
	updated_at: string;
	views?: CommentViewItem[];
}

export interface AgendaAttachment {
	id: string;
	file_name: string;
	mime_type: string;
	size_bytes: number;
	author_id: string | null;
	author_name: string;
	created_at: string;
}

export interface AgendaEventDetailsData {
	event?: {
		description: string | null;
		location: string | null;
		video_url: string | null;
	};
	subtasks: AgendaSubtask[];
	comments: AgendaComment[];
	attachments: AgendaAttachment[];
}

/** Formata o tamanho do anexo em B, KB ou MB para exibição legível. */
export function formatFileSize(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export interface AgendaEventInput {
	scope?: AgendaScope;
	title: string;
	description?: string | null;
	location?: string | null;
	video_url?: string | null;
	priority?: AgendaPriority;
	kind?: AgendaKind;
	reminder_interval_minutes?: number | null;
	/** ISO 8601 em UTC. */
	starts_at: string;
	ends_at: string;
	tenant_lead_id?: string;
	participant_ids?: string[];
	/** O cliente do lead recebe o lembrete? Só na criação; ausente = ligado. */
	notify_client?: boolean;
}

/** Lista formatada dos participantes do evento (cai no dono se vier vazia). */
export function formatEventParticipants(
	event: Pick<AgendaEvent, "participants" | "owner">,
): string {
	return event.participants.length > 0
		? event.participants.map((participant) => participant.name).join(", ")
		: event.owner.name;
}

/** Prefixo de cache exclusivo da listagem de eventos (isolado de `people` e `details`). */
export const AGENDA_EVENTS_QUERY_KEY = ["agenda", "events"] as const;

/** Chave de cache isolada do diretório de pessoas da agenda. */
export const AGENDA_PEOPLE_QUERY_KEY = ["agenda-people"] as const;

/** Chave de cache da agenda — o período, o escopo e o dono entram na chave. */
export function agendaQueryKey(period: {
	from: string;
	to: string;
	scope?: AgendaScope;
	ownerUserId?: string;
}) {
	return [
		...AGENDA_EVENTS_QUERY_KEY,
		period.from,
		period.to,
		period.scope ?? "GENERAL",
		period.ownerUserId ?? "",
	] as const;
}

function patchAgendaEventCount(
	client: QueryClient,
	eventId: string,
	field: "subtasks_count" | "comments_count" | "attachments_count",
	delta: number,
) {
	client.setQueriesData<AgendaEvent[]>(
		{ queryKey: AGENDA_EVENTS_QUERY_KEY },
		(events) =>
			events?.map((item) =>
				item.id === eventId
					? { ...item, [field]: Math.max(0, (item[field] ?? 0) + delta) }
					: item,
			),
	);
}

/** `YYYY-MM-DD` do dia do instante, no fuso do navegador. */
export function dayKey(iso: string): string {
	return new Intl.DateTimeFormat("en-CA", {
		timeZone: AGENDA_TIMEZONE,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(new Date(iso));
}

/** Minutos desde a meia-noite do dia, no fuso do navegador. */
export function minutesInDay(iso: string): number {
	const partes = new Intl.DateTimeFormat("en-GB", {
		timeZone: AGENDA_TIMEZONE,
		hour: "2-digit",
		minute: "2-digit",
		hour12: false,
	}).formatToParts(new Date(iso));

	const hora = Number(partes.find((p) => p.type === "hour")?.value ?? 0);
	const minuto = Number(partes.find((p) => p.type === "minute")?.value ?? 0);

	return hora * 60 + minuto;
}

/** Hora `HH:MM` de um instante, no fuso do navegador. */
export function timeInDay(iso: string): string {
	const partes = new Intl.DateTimeFormat("en-GB", {
		timeZone: AGENDA_TIMEZONE,
		hour: "2-digit",
		minute: "2-digit",
		hourCycle: "h23",
	}).formatToParts(new Date(iso));
	const hora = partes.find((parte) => parte.type === "hour")?.value ?? "00";
	const minuto = partes.find((parte) => parte.type === "minute")?.value ?? "00";

	return `${hora}:${minuto}`;
}

/** `YYYY-MM-DD` + `HH:MM` no relógio do navegador → instante UTC (ISO). */
export function localToIso(date: string, time: string): string {
	return new Date(`${date}T${time}:00`).toISOString();
}

/** Soma minutos a um `HH:MM` (limitado a 23:59). */
export function addMinutesToTime(time: string, minutes: number): string {
	const [hora, minuto] = time.split(":").map(Number);
	const total = Math.min(
		23 * 60 + 59,
		Math.max(0, (hora || 0) * 60 + (minuto || 0) + minutes),
	);
	const pad = (n: number) => String(n).padStart(2, "0");

	return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

/** Soma dias a uma data `YYYY-MM-DD`. */
export function addDays(date: string, days: number): string {
	const base = new Date(`${date}T12:00:00Z`);
	base.setUTCDate(base.getUTCDate() + days);

	return base.toISOString().slice(0, 10);
}

/** Segunda-feira da semana da data `YYYY-MM-DD`. */
export function startOfWeek(date: string): string {
	const base = new Date(`${date}T12:00:00Z`);
	const dia = base.getUTCDay();
	const diferenca = dia === 0 ? -6 : 1 - dia;

	return addDays(date, diferenca);
}

/** Os 7 dias da semana que começa em `start`. */
export function weekDays(start: string): string[] {
	return Array.from({ length: 7 }, (_, indice) => addDays(start, indice));
}

/**
 * Soma meses a uma data `YYYY-MM-DD`, mantendo o dia do mês quando possível.
 *
 * `31 de janeiro + 1 mês` vira `28 de fevereiro` (o último dia do mês), não
 * uma data inválida.
 */
export function addMonths(date: string, months: number): string {
	const base = new Date(`${date}T12:00:00Z`);
	const alvo = new Date(
		Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + months, 1),
	);
	const ultimoDia = new Date(
		Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0),
	).getUTCDate();

	alvo.setUTCDate(Math.min(base.getUTCDate(), ultimoDia));

	return alvo.toISOString().slice(0, 10);
}

/** Último dia do mês de `YYYY-MM-DD`, em `YYYY-MM-DD`. */
export function lastDayOfMonth(date: string): string {
	const base = new Date(`${date}T12:00:00Z`);
	const ultimo = new Date(
		Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0),
	);

	return ultimo.toISOString().slice(0, 10);
}

/** `GET /agenda` — eventos do período (mantém período anterior visível durante troca). */
export function useAgendaEvents(period: {
	from: string;
	to: string;
	scope?: AgendaScope;
	ownerUserId?: string;
}) {
	return useQuery({
		queryKey: agendaQueryKey(period),
		queryFn: () =>
			apiFetch<AgendaEvent[]>("/agenda", {
				query: {
					from: period.from,
					to: period.to,
					...(period.scope ? { scope: period.scope } : {}),
					...(period.ownerUserId ? { owner_user_id: period.ownerUserId } : {}),
				},
			}),
		staleTime: 60_000,
		placeholderData: keepPreviousData,
	});
}

/** `GET /agenda/people` — diretório com a cor de cada pessoa (carregado sob demanda). */
export function useAgendaPeople(enabled = true) {
	return useQuery({
		queryKey: AGENDA_PEOPLE_QUERY_KEY,
		queryFn: () => apiFetch<AgendaPerson[]>("/agenda/people"),
		staleTime: 5 * 60_000,
		enabled,
	});
}

/** `POST /agenda` — cria um evento. */
export function useCreateAgendaEvent() {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (input: AgendaEventInput) =>
			apiFetch<AgendaEvent>("/agenda", { method: "POST", body: input }),
		onSuccess: () => {
			void client.invalidateQueries({ queryKey: AGENDA_EVENTS_QUERY_KEY });
		},
	});
}

/** `PATCH /agenda/{id}` — edita um evento. */
export function useUpdateAgendaEvent() {
	const client = useQueryClient();

	return useMutation({
		mutationFn: ({ id, ...input }: { id: string } & AgendaEventInput) =>
			apiFetch<AgendaEvent>(`/agenda/${id}`, { method: "PATCH", body: input }),
		onSuccess: (updated) => {
			client.setQueriesData<AgendaEvent[]>(
				{ queryKey: AGENDA_EVENTS_QUERY_KEY },
				(events) =>
					events?.map((item) => (item.id === updated.id ? updated : item)),
			);
			client.setQueryData<AgendaEventDetailsData>(
				["agenda", "details", updated.id],
				(current) =>
					current
						? {
								...current,
								event: {
									description: updated.description,
									location: updated.location ?? null,
									video_url: updated.video_url ?? null,
								},
							}
						: current,
			);
			void client.invalidateQueries({ queryKey: AGENDA_EVENTS_QUERY_KEY });
		},
	});
}

/** `DELETE /agenda/{id}` — apaga um evento. */
export function useDeleteAgendaEvent() {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (id: string) =>
			apiFetch<{ deleted: true; id: string }>(`/agenda/${id}`, {
				method: "DELETE",
			}),
		onSuccess: (_result, id) => {
			client.setQueriesData<AgendaEvent[]>(
				{ queryKey: AGENDA_EVENTS_QUERY_KEY },
				(events) => events?.filter((item) => item.id !== id),
			);
			client.removeQueries({ queryKey: ["agenda", "details", id] });
		},
	});
}

/** `POST /agenda/{id}/restore` — o "Desfazer" da exclusão do evento. */
export function useRestoreAgendaEvent() {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (id: string) =>
			apiFetch<AgendaEvent>(`/agenda/${id}/restore`, { method: "POST" }),
		onSuccess: () => {
			void client.invalidateQueries({ queryKey: AGENDA_EVENTS_QUERY_KEY });
		},
	});
}

/** `POST /agenda/{id}/complete` ou `/reopen` — conclui ou desfaz a conclusão. */
export function useSetAgendaEventCompleted() {
	const client = useQueryClient();

	return useMutation({
		mutationFn: ({ id, completed }: { id: string; completed: boolean }) =>
			apiFetch<AgendaEvent>(
				`/agenda/${id}/${completed ? "complete" : "reopen"}`,
				{
					method: "POST",
				},
			),
		onSuccess: (updated) => {
			client.setQueriesData<AgendaEvent[]>(
				{ queryKey: AGENDA_EVENTS_QUERY_KEY },
				(events) =>
					events?.map((item) =>
						item.id === updated.id
							? { ...item, completed_at: updated.completed_at }
							: item,
					),
			);
		},
	});
}

/** Chave estável do detalhe colaborativo de um evento. */
export const agendaEventDetailsQueryKey = (eventId: string) =>
	["agenda", "details", eventId] as const;

/** Opções da consulta de detalhes colaborativos (subtarefas, comentários e anexos). */
export function agendaEventDetailsQueryOptions(eventId: string) {
	return queryOptions({
		queryKey: agendaEventDetailsQueryKey(eventId),
		queryFn: () =>
			apiFetch<AgendaEventDetailsData>(`/agenda/${eventId}/details`),
		staleTime: 30_000,
	});
}

/** `GET /agenda/:id/details` — carrega subtarefas, comentários e anexos do evento. */
export function useAgendaEventDetails(
	eventId: string | undefined,
	enabled = true,
) {
	return useQuery({
		...agendaEventDetailsQueryOptions(eventId ?? ""),
		enabled: Boolean(eventId) && enabled,
	});
}

/** Helper imperativo para criar subtarefa (usado também após criar novo evento). */
export function createAgendaSubtask(eventId: string, title: string) {
	return apiFetch<AgendaSubtask>(`/agenda/${eventId}/subtasks`, {
		method: "POST",
		body: { title },
	});
}

/** `POST /agenda/:id/subtasks` — adiciona subtarefa ao agendamento. */
export function useCreateAgendaSubtask(eventId: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (title: string) => createAgendaSubtask(eventId, title),
		onSuccess: (created) => {
			client.setQueryData<AgendaEventDetailsData>(
				["agenda", "details", eventId],
				(current) =>
					current
						? { ...current, subtasks: [...current.subtasks, created] }
						: current,
			);
			patchAgendaEventCount(client, eventId, "subtasks_count", 1);
		},
	});
}

/** `PATCH /agenda/:id/subtasks/:subtaskId` — marca ou edita subtarefa. */
export function useUpdateAgendaSubtask(eventId: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: ({
			subtaskId,
			...body
		}: {
			subtaskId: string;
			title?: string;
			completed?: boolean;
		}) =>
			apiFetch<AgendaSubtask>(`/agenda/${eventId}/subtasks/${subtaskId}`, {
				method: "PATCH",
				body,
			}),
		onSuccess: (updated, variables) => {
			client.setQueryData<AgendaEventDetailsData>(
				["agenda", "details", eventId],
				(current) =>
					current
						? {
								...current,
								subtasks: current.subtasks.map((item) =>
									item.id === updated.id ? updated : item,
								),
							}
						: current,
			);
			if (variables.completed === true && updated.completed) {
				triggerCompletionCelebration();
			}
		},
	});
}

/** `DELETE /agenda/:id/subtasks/:subtaskId` — remove subtarefa. */
export function useDeleteAgendaSubtask(eventId: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (subtaskId: string) =>
			apiFetch<{ deleted: true; id: string }>(
				`/agenda/${eventId}/subtasks/${subtaskId}`,
				{ method: "DELETE" },
			),
		onSuccess: (_result, subtaskId) => {
			client.setQueryData<AgendaEventDetailsData>(
				["agenda", "details", eventId],
				(current) =>
					current
						? {
								...current,
								subtasks: current.subtasks.filter(
									(item) => item.id !== subtaskId,
								),
							}
						: current,
			);
			patchAgendaEventCount(client, eventId, "subtasks_count", -1);
		},
	});
}

/** Helper imperativo para enviar comentário inicial ao criar um novo evento. */
export function createAgendaComment(eventId: string, content: string) {
	return apiFetch<AgendaComment>(`/agenda/${eventId}/comments`, {
		method: "POST",
		body: { content },
	});
}

/** `POST /agenda/:id/comments` — publica um comentário no agendamento. */
export function useCreateAgendaComment(eventId: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (content: string) => createAgendaComment(eventId, content),
		onSuccess: (created) => {
			client.setQueryData<AgendaEventDetailsData>(
				["agenda", "details", eventId],
				(current) =>
					current
						? { ...current, comments: [...current.comments, created] }
						: current,
			);
			patchAgendaEventCount(client, eventId, "comments_count", 1);
		},
	});
}

/** `PATCH /agenda/:id/comments/:commentId` — edita comentário conforme as permissões da Agenda. */
export function useUpdateAgendaComment(eventId: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (input: { id: string; content: string }) =>
			apiFetch<AgendaComment>(`/agenda/${eventId}/comments/${input.id}`, {
				method: "PATCH",
				body: { content: input.content },
			}),
		onSuccess: (updated) => {
			client.setQueryData<AgendaEventDetailsData>(
				agendaEventDetailsQueryKey(eventId),
				(current) =>
					current
						? {
								...current,
								comments: current.comments.map((item) =>
									item.id === updated.id ? updated : item,
								),
							}
						: current,
			);
		},
	});
}

/** `DELETE /agenda/:id/comments/:commentId` — remove um comentário. */
export function useDeleteAgendaComment(eventId: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (commentId: string) =>
			apiFetch<{ deleted: true; id: string }>(
				`/agenda/${eventId}/comments/${commentId}`,
				{ method: "DELETE" },
			),
		onSuccess: (_result, commentId) => {
			client.setQueryData<AgendaEventDetailsData>(
				["agenda", "details", eventId],
				(current) =>
					current
						? {
								...current,
								comments: current.comments.filter(
									(item) => item.id !== commentId,
								),
							}
						: current,
			);
			patchAgendaEventCount(client, eventId, "comments_count", -1);
		},
	});
}

/** Helper imperativo para enviar um arquivo multipart ao agendamento. */
export function uploadAgendaAttachment(eventId: string, file: File) {
	const formData = new FormData();
	formData.append("file", file);

	return apiFetch<AgendaAttachment>(`/agenda/${eventId}/attachments`, {
		method: "POST",
		body: formData,
	});
}

/** `POST /agenda/:id/attachments` — envia arquivo para o agendamento. */
export function useUploadAgendaAttachment(eventId: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (file: File) => uploadAgendaAttachment(eventId, file),
		onSuccess: (created) => {
			client.setQueryData<AgendaEventDetailsData>(
				["agenda", "details", eventId],
				(current) =>
					current
						? { ...current, attachments: [...current.attachments, created] }
						: current,
			);
			patchAgendaEventCount(client, eventId, "attachments_count", 1);
		},
	});
}

/** `DELETE /agenda/:id/attachments/:attachmentId` — exclui um arquivo anexado. */
export function useDeleteAgendaAttachment(eventId: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (attachmentId: string) =>
			apiFetch<{ deleted: true; id: string }>(
				`/agenda/${eventId}/attachments/${attachmentId}`,
				{ method: "DELETE" },
			),
		onSuccess: (_result, attachmentId) => {
			client.setQueryData<AgendaEventDetailsData>(
				["agenda", "details", eventId],
				(current) =>
					current
						? {
								...current,
								attachments: current.attachments.filter(
									(item) => item.id !== attachmentId,
								),
							}
						: current,
			);
			patchAgendaEventCount(client, eventId, "attachments_count", -1);
		},
	});
}

/** `GET /agenda/:id/attachments/:attachmentId/download` — baixa o arquivo. */
export async function downloadAgendaAttachment(
	eventId: string,
	attachment: Pick<AgendaAttachment, "id" | "file_name">,
): Promise<void> {
	const downloaded = await apiDownload(
		`/agenda/${eventId}/attachments/${attachment.id}/download`,
		{ fallbackFilename: attachment.file_name },
	);
	saveDownloadedFile(downloaded);
}

/** A minha preferência de notificação no evento + a flag do cliente. */
export interface AgendaEventNotifications {
	/** A minha escolha: vale para o app e para o e-mail. */
	enabled: boolean;
	/** O cliente do lead recebe o lembrete? Decide o dono ou um Administrador. */
	notify_client: boolean;
	/** E-mail do contato principal do lead; `null` = cliente sem e-mail. */
	client_email: string | null;
}

/** Chave de cache das notificações de um evento. */
export function agendaEventNotificationsQueryKey(eventId: string) {
	return ["agenda", "notifications", eventId] as const;
}

/** `GET /agenda/:id/notifications` — a minha preferência e a flag do cliente. */
export function useAgendaEventNotifications(
	eventId: string | undefined,
	enabled = true,
) {
	return useQuery({
		queryKey: agendaEventNotificationsQueryKey(eventId ?? ""),
		queryFn: () =>
			apiFetch<AgendaEventNotifications>(`/agenda/${eventId}/notifications`),
		staleTime: 30_000,
		retry: false,
		enabled: Boolean(eventId) && enabled,
	});
}

/** `PATCH /agenda/:id/notifications` — liga ou desliga só a minha notificação. */
export function useUpdateAgendaEventNotifications(eventId: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (enabled: boolean) =>
			apiFetch<AgendaEventNotifications>(`/agenda/${eventId}/notifications`, {
				method: "PATCH",
				body: { enabled },
			}),
		onSuccess: (updated) => {
			client.setQueryData(agendaEventNotificationsQueryKey(eventId), updated);
		},
	});
}

/**
 * `PATCH /agenda/:id` — liga ou desliga o aviso ao cliente.
 *
 * A resposta do evento não traz `notify_client` (ASM-117): o cache das
 * notificações é atualizado com o valor enviado.
 */
export function useSetAgendaEventNotifyClient(eventId: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (notifyClient: boolean) =>
			apiFetch<AgendaEvent>(`/agenda/${eventId}`, {
				method: "PATCH",
				body: { notify_client: notifyClient },
			}),
		onSuccess: (_updated, notifyClient) => {
			client.setQueryData<AgendaEventNotifications | undefined>(
				agendaEventNotificationsQueryKey(eventId),
				(current) =>
					current ? { ...current, notify_client: notifyClient } : current,
			);
		},
	});
}

/** `POST /agenda/:id/comments/views` — registra leitura em lote por comentário do evento. */
export function useMarkAgendaCommentsViewed(eventId: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (commentIds: string[]) =>
			apiFetch<{ comment_id: string; views: CommentViewItem[] }[]>(
				`/agenda/${eventId}/comments/views`,
				{ method: "POST", body: { comment_ids: commentIds } },
			),
		onSuccess: (updated) => {
			if (updated.length === 0) return;

			const map = new Map(updated.map((item) => [item.comment_id, item.views]));
			client.setQueryData<AgendaEventDetailsData>(
				agendaEventDetailsQueryKey(eventId),
				(current) => {
					if (!current) return current;

					return {
						...current,
						comments: current.comments.map((comment) => {
							const views = map.get(comment.id);
							return views ? { ...comment, views } : comment;
						}),
					};
				},
			);
		},
	});
}
