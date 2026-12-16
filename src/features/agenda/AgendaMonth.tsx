import { DRAG_MIME, ordenarEventosDoDia } from "./AgendaGrid";
import {
	AGENDA_MONTH_DESCRIPTION_MAX_CHARS,
	AGENDA_MONTH_TITLE_MAX_CHARS,
	AGENDA_TIMEZONE,
	type AgendaEvent,
	formatEventParticipants,
	INACTIVE_CARD_CLASSES,
	isCompletedAgendaEvent,
	lastDayOfMonth,
	PRIORITY_CARD_CLASSES,
	priorityInk,
	timeInDay,
	truncateCardText,
} from "./api";
import { isPastAgendaEvent, useAgendaNow } from "./time";

export interface AgendaMonthProps {
	/** Primeiro dia do mês exibido, em `YYYY-MM-DD`. */
	monthStart: string;
	/** Eventos do mês, com o dia já calculado. */
	events: (AgendaEvent & { day: string })[];
	onEventClick?: (event: AgendaEvent) => void;
	/** Evento arrastado e solto em outro dia (o horário é mantido). */
	onEventDrop?: (event: AgendaEvent, day: string) => void;
}

/** Os dias da semana começam na **segunda** — como a semana da visão semanal. */
const DIAS_DA_SEMANA = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"];

/** Quantos eventos cabem numa célula antes de virar "+N". */
const EVENTOS_POR_CELULA = 4;

/**
 * Visão **mês** da agenda.
 *
 * Cada dia mostra até 4 eventos (com a cor do dono como ponto) e o resto
 * vira "+N" — a visão mês é de relance, o detalhe fica nas outras duas.
 *
 * A grade ocupa **toda a altura** disponível: as linhas dividem o espaço
 * igualmente (`grid-auto-rows-fr`), e o dia de hoje recebe o mesmo destaque
 * da visão semanal.
 */
export function AgendaMonth({
	monthStart,
	events,
	onEventClick,
	onEventDrop,
}: AgendaMonthProps) {
	const primeiro = new Date(`${monthStart}T12:00:00Z`);
	const diasNoMes = new Date(
		Date.UTC(primeiro.getUTCFullYear(), primeiro.getUTCMonth() + 1, 0),
	).getUTCDate();
	// A semana começa na segunda: a distância do dia 1 até a segunda da
	// mesma semana é `(getUTCDay() + 6) % 7`.
	const primeiroDiaSemana = (primeiro.getUTCDay() + 6) % 7;
	const agora = useAgendaNow();
	const hoje = new Intl.DateTimeFormat("en-CA", {
		timeZone: AGENDA_TIMEZONE,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(agora);

	// As células carregam a própria chave: a grade do mês é posicional, e a
	// chave estável evita reordenar a lista a cada render.
	const celulas = [
		...Array.from({ length: primeiroDiaSemana }, (_, indice) => ({
			chave: `vazio-${indice}`,
			dia: null,
		})),
		...Array.from({ length: diasNoMes }, (_, indice) => {
			const dia = String(indice + 1).padStart(2, "0");

			return { chave: `dia-${dia}`, dia: `${monthStart.slice(0, 8)}${dia}` };
		}),
	];

	return (
		<section
			// biome-ignore lint/a11y/noNoninteractiveTabindex: calendário rolável horizontalmente por teclado no mobile
			tabIndex={0}
			aria-label="Calendário mensal da agenda"
			className="flex min-h-0 flex-1 flex-col overflow-x-auto overscroll-x-contain rounded-xl border border-line bg-surface"
		>
			<div className="flex min-h-0 min-w-[980px] flex-1 flex-col">
				<div className="grid h-10 shrink-0 grid-cols-7 border-b border-line/70 bg-surface">
					{DIAS_DA_SEMANA.map((dia) => (
						<div
							key={dia}
							className="px-3 py-2.5 text-left text-[11px] font-semibold capitalize text-ink-muted"
						>
							{dia}
						</div>
					))}
				</div>

				<div className="grid min-h-0 flex-1 grid-cols-7 grid-auto-rows-fr">
					{celulas.map(({ chave, dia }) => {
						const doDia = dia
							? ordenarEventosDoDia(events.filter((event) => event.day === dia))
							: [];

						return (
							// biome-ignore lint/a11y/noStaticElementInteractions: alvo de soltar do arrastar-e-soltar; o reagendamento por teclado é o botão "Reagendar" do evento
							<div
								key={chave}
								className={`min-h-[84px] min-w-0 border-r border-b border-line/70 p-2 last:border-r-0 sm:min-h-0 ${
									dia === hoje ? "bg-today/35" : ""
								}`}
								onDragOver={(drag) => {
									if (dia && onEventDrop) drag.preventDefault();
								}}
								onDrop={(drag) => {
									const id = drag.dataTransfer.getData(DRAG_MIME);
									const arrastado = events.find((item) => item.id === id);

									if (!dia || !arrastado || isCompletedAgendaEvent(arrastado))
										return;

									drag.preventDefault();
									onEventDrop?.(arrastado, dia);
								}}
							>
								{dia ? (
									<>
										<p className="mb-1">
											<span
												className={`inline-flex size-6 items-center justify-center rounded-md text-[12px] font-bold ${
													dia === hoje
														? "bg-primary-500 text-white"
														: "text-ink-strong"
												}`}
											>
												{Number(dia.slice(-2))}
											</span>
										</p>
										{doDia.slice(0, EVENTOS_POR_CELULA).map((event) => {
											const encerrado = isPastAgendaEvent(event, agora);
											const concluido = isCompletedAgendaEvent(event);
											const desativado = concluido || encerrado;
											const tinta = priorityInk(event.priority);
											const horario = `${timeInDay(event.starts_at)}–${timeInDay(event.ends_at)}`;
											const participantes = formatEventParticipants(event);
											const tituloCompleto = event.title.trim();
											const tituloExibido = truncateCardText(
												tituloCompleto,
												AGENDA_MONTH_TITLE_MAX_CHARS,
											);
											const descricaoCompleta = event.description?.trim() ?? "";
											const previaDescricao = truncateCardText(
												descricaoCompleta,
												AGENDA_MONTH_DESCRIPTION_MAX_CHARS,
											);

											return (
												<button
													key={event.id}
													type="button"
													data-past={encerrado}
													data-completed={concluido}
													data-inactive={desativado}
													draggable={Boolean(onEventDrop) && !concluido}
													onDragStart={(drag) => {
														drag.dataTransfer.setData(DRAG_MIME, event.id);
														drag.dataTransfer.effectAllowed = "move";
													}}
													onClick={() => onEventClick?.(event)}
													data-priority={event.priority}
													className={`mt-1 flex w-full min-w-0 max-w-full flex-col gap-0.5 overflow-hidden rounded-lg border px-2 py-1.5 text-left text-[11px] hover:underline ${
														PRIORITY_CARD_CLASSES[event.priority ?? "NORMAL"]
													} ${tinta?.title ?? (desativado ? "text-ink-muted" : "text-ink")} ${
														desativado ? INACTIVE_CARD_CLASSES : ""
													}`}
												>
													<span className="flex w-full min-w-0 items-center justify-between gap-1">
														<span className="flex min-w-0 items-center gap-1">
															<span
																aria-hidden="true"
																className="size-1.5 shrink-0 rounded-full"
																style={{
																	backgroundColor: event.owner.color_hex,
																}}
															/>
															<span
																className={`truncate whitespace-nowrap font-bold ${
																	tinta ? tinta.muted : "text-ink-muted"
																}`}
															>
																{horario}
															</span>
														</span>
														{concluido ? (
															<span
																title="Concluído"
																data-testid="agenda-completed-check"
																className="inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-success-600 text-white ring-1 ring-white/80"
															>
																<svg
																	aria-hidden="true"
																	viewBox="0 0 16 16"
																	fill="none"
																	className="size-2.5"
																>
																	<path
																		d="M3.5 8.5 6.5 11.5 12.5 4.5"
																		stroke="currentColor"
																		strokeWidth="2.4"
																		strokeLinecap="round"
																		strokeLinejoin="round"
																	/>
																</svg>
																<span className="sr-only">Concluído</span>
															</span>
														) : null}
													</span>
													<span
														title={
															tituloExibido !== tituloCompleto
																? tituloCompleto
																: undefined
														}
														className="block w-full min-w-0 truncate font-bold"
													>
														{tituloExibido}
													</span>
													<span
														title={participantes}
														className={`block w-full min-w-0 truncate text-[10px] ${
															tinta ? tinta.muted : "text-ink-muted"
														}`}
													>
														{participantes}
													</span>
													{previaDescricao ? (
														<span
															title={
																previaDescricao !== descricaoCompleta
																	? descricaoCompleta
																	: undefined
															}
															className={`block w-full min-w-0 truncate text-[10px] ${
																tinta ? tinta.muted : "text-ink-muted"
															}`}
														>
															{previaDescricao}
														</span>
													) : null}
												</button>
											);
										})}
										{doDia.length > EVENTOS_POR_CELULA ? (
											<p className="mt-0.5 text-[10px] text-ink-muted">
												+{doDia.length - EVENTOS_POR_CELULA}
											</p>
										) : null}
									</>
								) : null}
							</div>
						);
					})}
				</div>
			</div>
		</section>
	);
}

/** Reexporta para os testes da agenda (o fim do mês em `YYYY-MM-DD`). */
export { lastDayOfMonth };
