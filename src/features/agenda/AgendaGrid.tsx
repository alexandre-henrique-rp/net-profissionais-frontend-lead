import { type AgendaEvent, minutesInDay } from "./api";

/** Evento com o dia (`YYYY-MM-DD`) já calculado, no fuso do produto. */
export interface AgendaEventWithDay extends AgendaEvent {
	day: string;
}

/** Altura de um slot de 30 minutos, em pixels. */
export const SLOT_HEIGHT = 32;

/** Minutos por slot. */
const SLOT_MINUTES = 30;

/** A hora da grade começa às 08:00 (o dia de 24 h não cabe na tela). */
export const GRID_START_HOUR = 8;

/** A grade vai até as 19:00. */
export const GRID_END_HOUR = 19;

export interface AgendaGridProps {
	/** Eventos já filtrados para os dias exibidos. */
	events: AgendaEventWithDay[];
	/** Dias exibidos, em `YYYY-MM-DD`. */
	days: string[];
	/** Chamado ao clicar em um evento (abre a ficha do lead). */
	onEventClick?: (event: AgendaEvent) => void;
	/** Chamado ao clicar em uma faixa vazia da grade. */
	onSlotClick?: (day: string, minutes: number) => void;
	/** Mostra a linha do "agora". */
	showNow?: boolean;
}

/**
 * Grade de dia/semana com **intervalos de 30 minutos**.
 *
 * O evento é posicionado pela diferença entre o início e a meia-noite do dia,
 * no fuso do produto — a cor do dono entra como **borda de 3 px**, nunca como
 * fundo saturado (texto branco sobre cor quebraria o contraste).
 */
export function AgendaGrid({
	events,
	days,
	onEventClick,
	onSlotClick,
	showNow = false,
}: AgendaGridProps) {
	const slots: number[] = [];
	for (
		let minuto = GRID_START_HOUR * 60;
		minuto < GRID_END_HOUR * 60;
		minuto += SLOT_MINUTES
	) {
		slots.push(minuto);
	}

	const agora = new Date();
	const hoje = new Intl.DateTimeFormat("en-CA", {
		timeZone: "America/Sao_Paulo",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(agora);
	const minutoAgora = minutesInDay(agora.toISOString());

	return (
		<div className="overflow-hidden rounded-lg border border-line-strong bg-surface">
			<div className="flex border-b border-line bg-canvas">
				<div className="w-14 shrink-0 border-r border-line" />
				{days.map((day) => (
					<div
						key={day}
						className={`flex-1 px-2 py-2 text-center text-[12px] font-bold ${
							day === hoje ? "text-accent-500" : "text-ink-strong"
						}`}
					>
						{new Intl.DateTimeFormat("pt-BR", {
							timeZone: "UTC",
							weekday: "short",
							day: "2-digit",
						}).format(new Date(`${day}T12:00:00Z`))}
					</div>
				))}
			</div>

			<div className="flex">
				<div className="w-14 shrink-0 border-r border-line">
					{slots.map((minuto) => (
						<div
							key={minuto}
							className="relative border-b border-line text-right text-[10px] text-ink-muted"
							style={{ height: SLOT_HEIGHT }}
						>
							{minuto % 60 === 0 ? (
								<span className="absolute -top-1.5 right-1.5 bg-surface px-0.5">
									{String(Math.floor(minuto / 60)).padStart(2, "0")}:00
								</span>
							) : null}
						</div>
					))}
				</div>

				{days.map((day) => {
					const doDia = events.filter((event) => event.day === day);

					return (
						<div
							key={day}
							className="relative flex-1 border-r border-line last:border-r-0"
						>
							{slots.map((minuto) => (
								<button
									key={minuto}
									type="button"
									aria-label={`${day} ${String(Math.floor(minuto / 60)).padStart(2, "0")}:${String(minuto % 60).padStart(2, "0")}`}
									className="block w-full border-b border-line hover:bg-canvas"
									style={{ height: SLOT_HEIGHT }}
									onClick={() => onSlotClick?.(day, minuto)}
								/>
							))}

							{doDia.map((event) => {
								const inicio = minutesInDay(event.starts_at);
								const fim = minutesInDay(event.ends_at);
								const topo =
									((inicio - GRID_START_HOUR * 60) / SLOT_MINUTES) *
									SLOT_HEIGHT;
								const altura = Math.max(
									SLOT_HEIGHT,
									((fim - inicio) / SLOT_MINUTES) * SLOT_HEIGHT,
								);

								return (
									<button
										key={event.id}
										type="button"
										onClick={() => onEventClick?.(event)}
										className="absolute left-0.5 right-0.5 overflow-hidden rounded-md border border-line bg-surface px-1.5 py-0.5 text-left shadow-xs hover:border-accent-500"
										style={{
											top: topo,
											height: altura,
											borderLeft: `3px solid ${event.owner.color_hex}`,
										}}
									>
										<span className="block truncate text-[11px] font-bold text-ink-strong">
											{event.title}
										</span>
										{altura >= SLOT_HEIGHT * 2 ? (
											<span className="block truncate text-[10px] text-ink-muted">
												{event.owner.name}
											</span>
										) : null}
									</button>
								);
							})}

							{showNow &&
							hoje === day &&
							minutoAgora >= GRID_START_HOUR * 60 ? (
								<div
									className="pointer-events-none absolute left-0 right-0 border-t-2 border-brand-500"
									style={{
										top:
											((minutoAgora - GRID_START_HOUR * 60) / SLOT_MINUTES) *
											SLOT_HEIGHT,
									}}
								/>
							) : null}
						</div>
					);
				})}
			</div>
		</div>
	);
}
