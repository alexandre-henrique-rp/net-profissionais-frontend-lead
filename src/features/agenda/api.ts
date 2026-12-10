/**
 * Cliente de dados da agenda compartilhada.
 *
 * A agenda é do **time**: todos veem todos os eventos, e a cor do evento é a
 * do dono (ADR-007). O instante chega em UTC e a tela o mostra no **fuso do
 * navegador**: a linha do "agora", a grade e os horários digitados usam o
 * mesmo relógio que o usuário vê.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "#/lib/api";

/** Fuso do navegador (cai em `UTC` se o ambiente não informar). */
export const AGENDA_TIMEZONE =
	Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

/** Limite máximo de caracteres da descrição/observação do evento. */
export const AGENDA_DESCRIPTION_MAX_LENGTH = 500;

/** Duração padrão de um evento novo, em minutos. */
export const DEFAULT_EVENT_MINUTES = 30;

export type AgendaOperationalRole = "ADMIN" | "VENDEDOR" | "CAPTADOR";

/** Prioridade do evento: define a cor de fundo do card. */
export type AgendaPriority = "NORMAL" | "ATENCAO" | "URGENTE";

export const PRIORITY_LABELS: Record<AgendaPriority, string> = {
	NORMAL: "Normal",
	ATENCAO: "Atenção",
	URGENTE: "Urgente",
};

/** Classes do card ativo por prioridade (fundo + borda + hover). */
export const PRIORITY_CARD_CLASSES: Record<AgendaPriority, string> = {
	NORMAL: "bg-surface border-grid-strong hover:border-accent-500",
	ATENCAO: "bg-attention border-attention-line hover:border-ink-strong",
	URGENTE: "bg-urgent border-urgent-line hover:border-ink-strong",
};

/** Cores de texto do card: prioridade tem fundo fixo (igual nos dois temas), então o texto também. */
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

/** Card de evento concluído: verde, acima da cor de prioridade. */
export const COMPLETED_CARD_CLASSES =
	"bg-success-50 border-success-500 hover:border-success-600";

/** O evento foi marcado como concluído. */
export function isCompletedAgendaEvent(
	event: Pick<AgendaEvent, "completed_at">,
): boolean {
	return Boolean(event.completed_at);
}

export interface AgendaPerson {
	id: string;
	name: string;
	color_hex: string;
	operational_role: AgendaOperationalRole;
}

export interface AgendaEvent {
	id: string;
	title: string;
	description: string | null;
	location: string | null;
	video_url: string | null;
	/** Padrão `NORMAL`. */
	priority: AgendaPriority;
	/** ISO 8601 em UTC. */
	starts_at: string;
	ends_at: string;
	/** Quando foi concluído (ISO); `null` ou ausente = não concluído. */
	completed_at?: string | null;
	owner: { id: string; name: string; color_hex: string };
	participants: AgendaPerson[];
	/** Lead vinculado (opcional) — o clique abre a ficha do lead. */
	tenant_lead_id: string | null;
}

export interface AgendaEventInput {
	title: string;
	description?: string | null;
	location?: string | null;
	video_url?: string | null;
	priority?: AgendaPriority;
	/** ISO 8601 em UTC. */
	starts_at: string;
	ends_at: string;
	tenant_lead_id?: string;
	participant_ids?: string[];
}

/** Lista formatada dos participantes do evento (cai no dono se vier vazia). */
export function formatEventParticipants(
	event: Pick<AgendaEvent, "participants" | "owner">,
): string {
	return event.participants.length > 0
		? event.participants.map((participant) => participant.name).join(", ")
		: event.owner.name;
}

/** Chave de cache da agenda — o período entra na chave. */
export function agendaQueryKey(period: { from: string; to: string }) {
	return ["agenda", period.from, period.to] as const;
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

/** `GET /agenda` — eventos do período. */
export function useAgendaEvents(period: { from: string; to: string }) {
	return useQuery({
		queryKey: agendaQueryKey(period),
		queryFn: () =>
			apiFetch<AgendaEvent[]>("/agenda", {
				query: { from: period.from, to: period.to },
			}),
	});
}

/** `GET /agenda/people` — diretório com a cor de cada pessoa. */
export function useAgendaPeople() {
	return useQuery({
		queryKey: ["agenda", "people"],
		queryFn: () => apiFetch<AgendaPerson[]>("/agenda/people"),
	});
}

/** `POST /agenda` — cria um evento. */
export function useCreateAgendaEvent() {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (input: AgendaEventInput) =>
			apiFetch<AgendaEvent>("/agenda", { method: "POST", body: input }),
		onSuccess: () => {
			void client.invalidateQueries({ queryKey: ["agenda"] });
		},
	});
}

/** `PATCH /agenda/{id}` — edita um evento. */
export function useUpdateAgendaEvent() {
	const client = useQueryClient();

	return useMutation({
		mutationFn: ({ id, ...input }: { id: string } & AgendaEventInput) =>
			apiFetch<AgendaEvent>(`/agenda/${id}`, { method: "PATCH", body: input }),
		onSuccess: () => {
			void client.invalidateQueries({ queryKey: ["agenda"] });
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
		onSuccess: () => {
			void client.invalidateQueries({ queryKey: ["agenda"] });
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
		onSuccess: () => {
			void client.invalidateQueries({ queryKey: ["agenda"] });
		},
	});
}
