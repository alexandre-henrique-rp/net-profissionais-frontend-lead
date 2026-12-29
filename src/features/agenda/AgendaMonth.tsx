import { useEffect, useState } from "react";
import { useIsMobile } from "#/lib/useMediaQuery";
import {
	AgendaEventCard,
	DRAG_MIME,
	formatDayHeading,
	ordenarEventosDoDia,
} from "./AgendaGrid";
import { AgendaKindIcon } from "./AgendaKindIcon";
import {
	AGENDA_MONTH_DESCRIPTION_MAX_CHARS,
	AGENDA_MONTH_TITLE_MAX_CHARS,
	AGENDA_TIMEZONE,
	type AgendaEvent,
	countOpenAgendaEvents,
	formatDayAgendaCount,
	formatEventParticipants,
	hasActiveRepeatingReminder,
	INACTIVE_CARD_CLASSES,
	isCompletedAgendaEvent,
	lastDayOfMonth,
	normalizeAgendaKind,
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
	/** Dia selecionado para destacar e detalhar no mobile. */
	selectedDate?: string;
	onDayClick?: (day: string) => void;
	onSlotClick?: (day: string) => void;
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
	selectedDate,
	onDayClick,
	onSlotClick,
	onEventClick,
	onEventDrop,
}: AgendaMonthProps) {
	const isMobile = useIsMobile();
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
	const prefixoMes = monthStart.slice(0, 7);
	const [diaLocal, setDiaLocal] = useState<string>(() => {
		if (selectedDate?.startsWith(prefixoMes)) return selectedDate;
		if (hoje.startsWith(prefixoMes)) return hoje;
		return monthStart;
	});

	useEffect(() => {
		if (selectedDate?.startsWith(prefixoMes)) {
			setDiaLocal(selectedDate);
		} else if (hoje.startsWith(prefixoMes)) {
			setDiaLocal(hoje);
		} else {
			setDiaLocal(monthStart);
		}
	}, [selectedDate, prefixoMes, hoje, monthStart]);

	const diaSelecionado = selectedDate?.startsWith(prefixoMes)
		? selectedDate
		: diaLocal.startsWith(prefixoMes)
			? diaLocal
			: monthStart;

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

	if (isMobile) {
		const doDia = ordenarEventosDoDia(
			events.filter((event) => event.day === diaSelecionado),
		);
		const abertosNoDia = countOpenAgendaEvents(doDia);

		return (
			<section
				// biome-ignore lint/a11y/noNoninteractiveTabindex: calendário mensal acessível no celular
				tabIndex={0}
				aria-label="Calendário mensal da agenda"
				className="block rounded-xl border border-line bg-surface"
			>
				{/* Grade mensal compacta 100% na largura da tela do celular (sem scroll horizontal) */}
				<div className="grid grid-cols-7 overflow-hidden rounded-t-xl border-b border-line/70 bg-surface">
					{DIAS_DA_SEMANA.map((dia) => (
						<div
							key={dia}
							className="py-2 text-center text-[10px] font-bold uppercase text-ink-muted"
						>
							{dia}
						</div>
					))}
				</div>

				<div className="grid grid-cols-7">
					{celulas.map(({ chave, dia }) => {
						if (!dia) {
							return (
								<div
									key={chave}
									className="min-h-12 border-r border-b border-line/50 bg-canvas/30 last:border-r-0"
								/>
							);
						}

						const eventosDia = events.filter((event) => event.day === dia);
						const selecionado = dia === diaSelecionado;
						const ehHoje = dia === hoje;

						return (
							<button
								key={chave}
								type="button"
								aria-label={`Selecionar dia ${Number(dia.slice(-2))}`}
								aria-pressed={selecionado}
								onClick={() => {
									setDiaLocal(dia);
									onDayClick?.(dia);
								}}
								className={`flex min-h-12 min-w-0 flex-col items-center justify-center gap-1 border-r border-b border-line/50 px-1 py-1.5 transition-colors last:border-r-0 hover:bg-canvas/70 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent-500 ${
									selecionado ? "bg-today/40" : ""
								}`}
							>
								<span
									className={`inline-flex size-7 items-center justify-center rounded-lg text-xs leading-none font-bold ${
										selecionado
											? "bg-primary-500 text-white shadow-xs"
											: ehHoje
												? "ring-1 ring-primary-500 text-primary-500"
												: "text-ink-strong"
									}`}
								>
									{Number(dia.slice(-2))}
								</span>
								<span className="flex h-1.5 items-center justify-center gap-0.5">
									{eventosDia.slice(0, 3).map((evt) => (
										<span
											key={evt.id}
											aria-hidden="true"
											className="size-1.5 rounded-full"
											style={{ backgroundColor: evt.owner.color_hex }}
										/>
									))}
									{eventosDia.length > 3 ? (
										<span className="text-[9px] font-bold leading-none text-ink-muted">
											+
										</span>
									) : null}
								</span>
							</button>
						);
					})}
				</div>

				{/* Painel de detalhes do dia selecionado no celular */}
				<div
					data-selected-day={diaSelecionado}
					className="flex flex-col border-t border-line bg-surface"
				>
					<div className="flex items-center justify-between gap-2 border-b border-line/50 bg-canvas/50 px-3 py-2">
						<span className="text-xs font-bold capitalize text-ink-strong">
							{formatDayHeading(diaSelecionado)}
						</span>
						<span className="text-[11px] font-semibold text-ink-muted">
							{formatDayAgendaCount(abertosNoDia, doDia.length)}
						</span>
					</div>

					<div className="flex flex-col gap-2 p-2.5">
						{doDia.length === 0 ? (
							<p className="rounded-lg border border-dashed border-line bg-canvas/50 px-3 py-4 text-center text-xs text-ink-muted">
								Nenhum agendamento neste dia.
							</p>
						) : (
							doDia.map((evento) => (
								<AgendaEventCard
									key={evento.id}
									evento={evento}
									agora={agora}
									draggableEnabled={false}
									onEventClick={onEventClick}
								/>
							))
						)}
					</div>

					{onSlotClick ? (
						<div className="border-t border-line/40 px-2.5 py-2">
							<button
								type="button"
								aria-label={`Agendar em ${diaSelecionado}`}
								onClick={() => onSlotClick(diaSelecionado)}
								className="flex min-h-11 w-full min-w-0 items-center justify-center gap-1.5 rounded-lg border border-dashed border-line-strong bg-canvas/60 px-3 py-2 text-xs font-semibold text-ink-muted transition-colors hover:bg-canvas hover:text-ink-strong"
							>
								<span aria-hidden="true" className="text-sm leading-none">
									+
								</span>
								<span>Adicionar agendamento</span>
							</button>
						</div>
					) : null}
				</div>
			</section>
		);
	}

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
						const abertosNoDia = dia ? countOpenAgendaEvents(doDia) : 0;
						const rotuloContagem = formatDayAgendaCount(
							abertosNoDia,
							doDia.length,
						);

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
										<div className="mb-1 flex items-center justify-between gap-1">
											<span
												className={`inline-flex size-6 shrink-0 items-center justify-center rounded-md text-[12px] font-bold ${
													dia === hoje
														? "bg-primary-500 text-white"
														: "text-ink-strong"
												}`}
											>
												{Number(dia.slice(-2))}
											</span>
											{doDia.length > 0 ? (
												<span
													data-testid={`agenda-month-open-count-${dia}`}
													title={rotuloContagem}
													className={`inline-flex min-w-0 max-w-full items-center truncate rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
														abertosNoDia > 0
															? "bg-accent-50 text-accent-500"
															: "bg-ink-soft text-ink-muted"
													}`}
												>
													{rotuloContagem}
												</span>
											) : null}
										</div>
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
											const kind = normalizeAgendaKind(event.kind);
											const lembreteAtivo = hasActiveRepeatingReminder(event);

											return (
												<button
													key={event.id}
													type="button"
													data-past={encerrado}
													data-completed={concluido}
													data-inactive={desativado}
													data-kind={kind}
													data-reminder={lembreteAtivo ? "true" : undefined}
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
															<AgendaKindIcon
																kind={kind}
																className={`${
																	tinta
																		? tinta.muted
																		: desativado
																			? "text-ink-muted"
																			: "text-accent-500"
																}`}
															/>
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
														{lembreteAtivo ? (
															<span
																title="Lembrete repetitivo ativo"
																data-testid="agenda-reminder-marker"
																className="shrink-0 text-[10px] leading-none text-warning-500"
															>
																⟳
															</span>
														) : null}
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
