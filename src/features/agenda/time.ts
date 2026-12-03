import { useEffect, useState } from "react";
import {
	type AgendaEvent,
	addDays,
	addMinutesToTime,
	dayKey,
	localToIso,
	minutesInDay,
	timeInDay,
} from "./api";

const CLOCK_INTERVAL_MS = 60_000;

/** Encerrado somente depois do término; evento em andamento não fica cinza. */
export function isPastAgendaEvent(
	event: Pick<AgendaEvent, "ends_at">,
	now: Date,
): boolean {
	return new Date(event.ends_at).getTime() < now.getTime();
}

/** Relógio compartilhado pela linha do agora e pela cor dos eventos. */
export function useAgendaNow(): Date {
	const [now, setNow] = useState(() => new Date());

	useEffect(() => {
		const timer = setInterval(() => {
			setNow(new Date());
		}, CLOCK_INTERVAL_MS);

		return () => clearInterval(timer);
	}, []);

	return now;
}

/** Antecedência mínima de um evento novo, para a equipe se organizar. */
export const MIN_NOTICE_MINUTES = 30;

/** Janela da grade (mesma de `AgendaGrid`: 06:00–22:00). */
const JANELA_INICIO = "06:00";
const JANELA_FIM = "22:00";

/** Início padrão quando o dia escolhido não é hoje. */
const DEFAULT_START = "09:00";

/**
 * Dia e hora iniciais de um evento novo.
 *
 * Hoje: sempre `agora + 30 min`, limitado à janela da grade (06:00–22:00).
 * Se não sobra janela hoje, vai para as 09:00 do dia seguinte. Outro dia
 * futuro: 09:00 daquele dia.
 */
export function nextEventSlot(
	now: Date,
	preferredDay?: string,
): { date: string; start: string } {
	const today = dayKey(now.toISOString());
	const day = preferredDay && preferredDay > today ? preferredDay : today;

	if (day !== today) return { date: day, start: DEFAULT_START };

	const earliest = new Date(now.getTime() + MIN_NOTICE_MINUTES * 60_000);
	const earliestDay = dayKey(earliest.toISOString());
	const time = timeInDay(earliest.toISOString());

	if (earliestDay !== today || time > JANELA_FIM) {
		return { date: addDays(today, 1), start: DEFAULT_START };
	}

	return { date: today, start: time < JANELA_INICIO ? JANELA_INICIO : time };
}

/** Menor `HH:MM` aceito para um evento novo em `day` (vazio = sem mínimo). */
export function earliestStartFor(now: Date, day: string): string {
	if (day !== dayKey(now.toISOString())) return "";

	return addMinutesToTime(timeInDay(now.toISOString()), MIN_NOTICE_MINUTES);
}

/**
 * Novo intervalo de um evento movido para `day` (e, se informado, `startMinutes`
 * desde a meia-noite). A duração original é mantida; sem `startMinutes` o
 * horário do dia também é mantido (arrastar no mês só troca o dia).
 */
export function rescheduleRange(
	event: Pick<AgendaEvent, "starts_at" | "ends_at">,
	day: string,
	startMinutes?: number,
): { starts_at: string; ends_at: string } {
	const duracao =
		new Date(event.ends_at).getTime() - new Date(event.starts_at).getTime();
	const minutos = startMinutes ?? minutesInDay(event.starts_at);
	const pad = (n: number) => String(n).padStart(2, "0");
	const inicio = localToIso(
		day,
		`${pad(Math.floor(minutos / 60))}:${pad(minutos % 60)}`,
	);

	return {
		starts_at: inicio,
		ends_at: new Date(new Date(inicio).getTime() + duracao).toISOString(),
	};
}

/** Erro da regra "não reagendar para o passado" (`null` = tudo certo). */
export function rescheduleError(startsAt: string, now: Date): string | null {
	return new Date(startsAt).getTime() < now.getTime()
		? "Escolha uma data e hora futuras para reagendar."
		: null;
}
