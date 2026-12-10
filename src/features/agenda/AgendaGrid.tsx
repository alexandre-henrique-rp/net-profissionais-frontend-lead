import {
	type AgendaEvent,
	COMPLETED_CARD_CLASSES,
	formatEventParticipants,
	isCompletedAgendaEvent,
	minutesInDay,
	PRIORITY_CARD_CLASSES,
	priorityInk,
	timeInDay,
} from "./api";
import { isPastAgendaEvent, useAgendaNow } from "./time";

/** Evento com o dia (`YYYY-MM-DD`) já calculado, no fuso do navegador. */
export interface AgendaEventWithDay extends AgendaEvent {
	day: string;
}

/** Tipo do dado carregado pelo arrastar-e-soltar de um evento. */
export const DRAG_MIME = "application/x-agenda-event";

/** A hora mínima aceita pelos formulários da agenda (06:00). */
export const GRID_START_HOUR = 6;

/** A hora máxima aceita pelos formulários da agenda (22:00). */
export const GRID_END_HOUR = 22;

/** Horário mais cedo que a agenda aceita, em `HH:MM`. */
export const HORA_MINIMA = `${String(GRID_START_HOUR).padStart(2, "0")}:00`;

/** Horário mais tardio que a agenda aceita, em `HH:MM`. */
export const HORA_MAXIMA = `${String(GRID_END_HOUR).padStart(2, "0")}:00`;

/**
 * Rótulo curto de um dia, em pt-BR: "seg 24".
 *
 * O `Intl` do pt-BR separa o dia da semana com **vírgula** ("seg, 24"); o
 * design pede o dia grudado ("seg 24"), então a formatação é feita à mão.
 */
export function rotuloDiaCurto(dia: string): string {
	const data = new Date(`${dia}T12:00:00Z`);
	const semana = new Intl.DateTimeFormat("pt-BR", {
		timeZone: "UTC",
		weekday: "short",
	}).format(data);
	const numero = String(data.getUTCDate()).padStart(2, "0");

	return `${semana} ${numero}`;
}

export interface AgendaGridProps {
	/** Eventos já filtrados para os dias exibidos. */
	events: AgendaEventWithDay[];
	/** Dias exibidos, em `YYYY-MM-DD`. */
	days: string[];
	/** Chamado ao clicar em um evento (abre o modal do evento). */
	onEventClick?: (event: AgendaEvent) => void;
	/** Chamado ao clicar para agendar em um dia da grade. */
	onSlotClick?: (day: string) => void;
	/** Evento arrastado e solto na coluna de `day` (mantém o horário original). */
	onEventDrop?: (event: AgendaEvent, day: string) => void;
	/** Data da URL que recebe o destaque de seleção. */
	selectedDate?: string;
	/** Seleciona outro dia sem trocar a semana exibida. */
	onDayClick?: (day: string) => void;
}

/**
 * Grade de dia/semana em colunas por dia (sem linhas de horário nem timeline).
 *
 * Os eventos do dia são listados em ordem cronológica; a cor do dono entra como
 * **borda de 3 px**, nunca como fundo saturado (texto branco sobre cor quebraria o contraste).
 */
export function AgendaGrid({
	events,
	days,
	onEventClick,
	onSlotClick,
	onEventDrop,
	selectedDate,
	onDayClick,
}: AgendaGridProps) {
	const agora = useAgendaNow();

	return (
		<section
			// biome-ignore lint/a11y/noNoninteractiveTabindex: grade rolável horizontalmente por teclado no mobile
			tabIndex={0}
			aria-label={
				days.length > 1 ? "Grade semanal da agenda" : "Grade diária da agenda"
			}
			className="overflow-x-auto overscroll-x-contain rounded-lg border border-grid-strong bg-surface"
		>
			<div className={days.length > 1 ? "min-w-[840px]" : "w-full"}>
				<div
					className="grid h-11 border-b border-grid bg-surface"
					style={{
						gridTemplateColumns: `repeat(${Math.max(days.length, 1)}, minmax(0, 1fr))`,
					}}
				>
					{days.map((day) => (
						<button
							key={day}
							type="button"
							aria-label={`Selecionar ${rotuloDiaCurto(day)}`}
							aria-pressed={day === selectedDate}
							onClick={() => onDayClick?.(day)}
							className={`border-r border-grid px-2 py-2 text-center text-[12px] font-bold outline-none last:border-r-0 hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent-500 ${
								day === selectedDate ? "text-accent-500" : "text-ink-strong"
							}`}
						>
							{rotuloDiaCurto(day)}
						</button>
					))}
				</div>

				<div
					className="grid"
					style={{
						gridTemplateColumns: `repeat(${Math.max(days.length, 1)}, minmax(0, 1fr))`,
					}}
				>
					{days.map((day) => {
						const doDia = [...events.filter((event) => event.day === day)].sort(
							(a, b) =>
								minutesInDay(a.starts_at) - minutesInDay(b.starts_at) ||
								minutesInDay(a.ends_at) - minutesInDay(b.ends_at),
						);

						return (
							// biome-ignore lint/a11y/noStaticElementInteractions: alvo de soltar do arrastar-e-soltar; o reagendamento por teclado é o botão "Reagendar" do evento
							<div
								key={day}
								data-day={day}
								className={`flex min-h-[340px] flex-col gap-2 border-r border-grid p-2 last:border-r-0 ${
									day === selectedDate ? "bg-today" : ""
								}`}
								onDragOver={(drag) => {
									if (onEventDrop) drag.preventDefault();
								}}
								onDrop={(drag) => {
									const id = drag.dataTransfer.getData(DRAG_MIME);
									const arrastado = events.find((item) => item.id === id);

									if (!arrastado || isCompletedAgendaEvent(arrastado)) return;

									drag.preventDefault();
									onEventDrop?.(arrastado, day);
								}}
							>
								{doDia.map((evento) => {
									const encerrado = isPastAgendaEvent(evento, agora);
									const concluido = isCompletedAgendaEvent(evento);
									const tinta = concluido ? null : priorityInk(evento.priority);
									const horario = `${timeInDay(evento.starts_at)} – ${timeInDay(evento.ends_at)}`;
									const participantes = formatEventParticipants(evento);
									const previaDescricao = evento.description?.trim() ?? "";

									return (
										<button
											key={evento.id}
											type="button"
											data-past={encerrado}
											data-completed={concluido}
											draggable={Boolean(onEventDrop) && !concluido}
											title={
												onEventDrop && !concluido
													? "Arraste para reagendar"
													: undefined
											}
											onDragStart={(drag) => {
												drag.dataTransfer.setData(DRAG_MIME, evento.id);
												drag.dataTransfer.effectAllowed = "move";
											}}
											onClick={() => onEventClick?.(evento)}
											data-priority={evento.priority}
											className={`flex w-full flex-col gap-1 rounded-md border px-2.5 py-2 text-left shadow-xs transition-colors ${
												concluido
													? `${COMPLETED_CARD_CLASSES} ${encerrado ? "opacity-60" : ""}`
													: encerrado
														? "border-grid-strong bg-ink-soft hover:border-ink-muted"
														: PRIORITY_CARD_CLASSES[evento.priority ?? "NORMAL"]
											}`}
											style={{
												borderLeft: `3px solid ${encerrado && !concluido ? "var(--color-ink-subtle)" : evento.owner.color_hex}`,
											}}
										>
											<span
												className={`block text-[10px] font-bold tracking-wide ${
													encerrado && !concluido
														? "text-ink-muted"
														: (tinta?.muted ?? "text-accent-500")
												}`}
											>
												{horario}
											</span>
											<span
												className={`line-clamp-2 block text-[12px] leading-snug font-bold ${
													encerrado && !concluido
														? "text-ink-muted"
														: (tinta?.title ?? "text-ink-strong")
												}`}
											>
												{evento.title}
											</span>
											<span
												className={`block truncate text-[10px] font-medium ${
													encerrado && !concluido
														? "text-ink-subtle"
														: (tinta?.muted ?? "text-ink-muted")
												}`}
											>
												👥 {participantes}
											</span>
											{previaDescricao ? (
												<span
													className={`line-clamp-2 block text-[10px] leading-snug ${
														encerrado && !concluido
															? "text-ink-subtle"
															: (tinta?.muted ?? "text-ink-muted")
													}`}
												>
													{previaDescricao}
												</span>
											) : null}
										</button>
									);
								})}

								{onSlotClick ? (
									<button
										type="button"
										aria-label={`Agendar em ${day}`}
										onClick={() => onSlotClick(day)}
										className={
											doDia.length === 0
												? "flex flex-1 items-center justify-center rounded-md border border-dashed border-grid-strong px-2 py-4 text-[11px] font-semibold text-ink-muted transition-colors hover:border-accent-500 hover:bg-canvas hover:text-accent-500"
												: "mt-auto rounded-md border border-dashed border-grid px-2 py-1.5 text-[11px] font-semibold text-ink-muted transition-colors hover:border-accent-500 hover:bg-canvas hover:text-accent-500"
										}
									>
										{doDia.length === 0 ? "+ Agendar neste dia" : "+ Agendar"}
									</button>
								) : null}
							</div>
						);
					})}
				</div>
			</div>
		</section>
	);
}
