import { useEffect, useState } from "react";
import type { AgendaEvent } from "./api";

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
