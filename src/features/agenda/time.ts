import { useEffect, useState } from "react";
import {
	type AgendaEvent,
	addDays,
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

/**
 * Dia e hora iniciais de um evento novo.
 *
 * Sempre parte de `agora + 30 min` (horário mais próximo do atual respeitando
 * a antecedência mínima), aceitando qualquer horário do dia (00:00–23:59).
 * Em hoje, se `agora + 30 min` já virar o dia (ou atingir 23:59 sem margem
 * para término), avança para o dia seguinte no horário resultante. Em outro
 * dia futuro, mantém o dia escolhido e usa o mesmo horário mais próximo.
 */
export function nextEventSlot(
	now: Date,
	preferredDay?: string,
): { date: string; start: string } {
	const today = dayKey(now.toISOString());
	const day = preferredDay && preferredDay > today ? preferredDay : today;

	const earliest = new Date(now.getTime() + MIN_NOTICE_MINUTES * 60_000);
	const earliestDay = dayKey(earliest.toISOString());
	const time = timeInDay(earliest.toISOString());

	if (day !== today) {
		return { date: day, start: time >= "23:59" ? "00:00" : time };
	}

	if (earliestDay !== today) {
		return { date: earliestDay, start: time };
	}

	if (time >= "23:59") {
		return { date: addDays(today, 1), start: "00:00" };
	}

	return { date: today, start: time };
}

/** Menor `HH:MM` aceito para um evento novo em `day` (vazio = sem mínimo). */
export function earliestStartFor(now: Date, day: string): string {
	if (day !== dayKey(now.toISOString())) return "";

	const earliest = new Date(now.getTime() + MIN_NOTICE_MINUTES * 60_000);
	if (dayKey(earliest.toISOString()) !== day) return "24:00";

	return timeInDay(earliest.toISOString());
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
