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

/** Divide `YYYY-MM-DD` em dia da semana curto (sem ponto) e número sem zero à esquerda. */
export function partesDoDia(dia: string): { semana: string; numero: string } {
	const data = new Date(`${dia}T12:00:00Z`);
	const semana = new Intl.DateTimeFormat("pt-BR", {
		timeZone: "UTC",
		weekday: "short",
	})
		.format(data)
		.replace(/\.$/, "");

	return { semana, numero: String(data.getUTCDate()) };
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
			className="overflow-x-auto overscroll-x-contain rounded-xl border border-line bg-surface"
		>
			<div className={days.length > 1 ? "min-w-[840px]" : "w-full"}>
				<div
					className="grid border-b border-line/70 bg-surface"
					style={{
						gridTemplateColumns: `repeat(${Math.max(days.length, 1)}, minmax(0, 1fr))`,
					}}
				>
					{days.map((day) => {
						const { semana, numero } = partesDoDia(day);
						const selecionado = day === selectedDate;

						return (
							<button
								key={day}
								type="button"
								aria-label={`Selecionar ${rotuloDiaCurto(day)}`}
								aria-pressed={selecionado}
								onClick={() => onDayClick?.(day)}
								className="flex flex-col items-start gap-1.5 border-r border-line/70 px-3 py-2.5 text-left outline-none transition-colors last:border-r-0 hover:bg-canvas/70 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent-500"
							>
								<span className="text-[11px] font-semibold capitalize text-ink-muted">
									{semana}
								</span>
								<span
									className={`inline-flex size-8 items-center justify-center rounded-lg text-lg leading-none font-bold ${
										selecionado
											? "bg-primary-500 text-white shadow-xs"
											: "text-ink-strong"
									}`}
								>
									{numero}
								</span>
							</button>
						);
					})}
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
								className={`flex min-h-[340px] flex-col gap-2.5 border-r border-line/70 p-2.5 last:border-r-0 ${
									day === selectedDate ? "bg-today/35" : ""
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
											className={`flex w-full flex-col gap-1 rounded-lg border px-3 py-2.5 text-left shadow-xs transition-colors ${
												concluido
													? `${COMPLETED_CARD_CLASSES} ${encerrado ? "opacity-60" : ""}`
													: encerrado
														? "border-line bg-ink-soft hover:border-ink-muted"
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
											{(evento.subtasks_count ?? 0) > 0 ||
											(evento.comments_count ?? 0) > 0 ||
											(evento.attachments_count ?? 0) > 0 ? (
												<span
													className={`mt-0.5 flex flex-wrap items-center gap-2.5 text-[10px] font-semibold ${
														encerrado && !concluido
															? "text-ink-subtle"
															: (tinta?.muted ?? "text-ink-muted")
													}`}
												>
													{(evento.subtasks_count ?? 0) > 0 ? (
														<span
															title={`${evento.subtasks_count} subtarefa(s)`}
														>
															☑ {evento.subtasks_count}
														</span>
													) : null}
													{(evento.comments_count ?? 0) > 0 ? (
														<span
															title={`${evento.comments_count} comentário(s)`}
														>
															💬 {evento.comments_count}
														</span>
													) : null}
													{(evento.attachments_count ?? 0) > 0 ? (
														<span
															title={`${evento.attachments_count} arquivo(s)`}
														>
															📎 {evento.attachments_count}
														</span>
													) : null}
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
										className="mt-1 inline-flex items-center gap-1.5 self-start rounded-md px-1.5 py-1 text-left text-[12px] font-medium text-ink-muted transition-colors hover:bg-canvas hover:text-ink-strong"
									>
										<span
											aria-hidden="true"
											className="text-[14px] leading-none"
										>
											+
										</span>
										<span>Adicionar agendamento</span>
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
