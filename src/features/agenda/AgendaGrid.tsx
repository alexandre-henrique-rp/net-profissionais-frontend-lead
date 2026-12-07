import {
	AGENDA_TIMEZONE,
	type AgendaEvent,
	COMPLETED_CARD_CLASSES,
	isCompletedAgendaEvent,
	minutesInDay,
	PRIORITY_CARD_CLASSES,
	priorityInk,
} from "./api";
import { isPastAgendaEvent, useAgendaNow } from "./time";

/** Evento com o dia (`YYYY-MM-DD`) já calculado, no fuso do navegador. */
export interface AgendaEventWithDay extends AgendaEvent {
	day: string;
}

/** Tipo do dado carregado pelo arrastar-e-soltar de um evento. */
export const DRAG_MIME = "application/x-agenda-event";

/** Altura de um slot de 30 minutos, em pixels. */
export const SLOT_HEIGHT = 32;

/** Minutos por slot. */
const SLOT_MINUTES = 30;

/** A hora da grade começa às 06:00 (o dia de 24 h não cabe na tela). */
export const GRID_START_HOUR = 6;

/** A grade vai até as 22:00 (a última linha é a das 22:00). */
export const GRID_END_HOUR = 22;

/** Horário mais cedo que a agenda aceita, em `HH:MM`. */
export const HORA_MINIMA = `${String(GRID_START_HOUR).padStart(2, "0")}:00`;

/** Horário mais tardio que a agenda aceita, em `HH:MM`. */
export const HORA_MAXIMA = `${String(GRID_END_HOUR).padStart(2, "0")}:00`;

/** Largura da coluna de horários, em pixels (medida do board `Tela 07-A`). */
const LARGURA_DOS_HORARIOS = 60;

/** Margem lateral do bloco de evento dentro da coluna, em pixels. */
const MARGEM_DO_EVENTO = 8;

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
	/** Chamado ao clicar em um evento (abre a ficha do lead). */
	onEventClick?: (event: AgendaEvent) => void;
	/** Chamado ao clicar em uma faixa vazia da grade. */
	onSlotClick?: (day: string, minutes: number) => void;
	/** Evento arrastado e solto numa faixa de `day` às `minutes`. */
	onEventDrop?: (event: AgendaEvent, day: string, minutes: number) => void;
	/** Mostra a linha do "agora" somente no dia real. */
	showNow?: boolean;
	/** Data da URL que recebe o destaque de seleção. */
	selectedDate?: string;
	/** Seleciona outro dia sem trocar a semana exibida. */
	onDayClick?: (day: string) => void;
}

/** Evento com a faixa (coluna) que ele ocupa dentro do dia. */
interface EventoPosicionado {
	evento: AgendaEventWithDay;
	/** Faixa dentro do grupo de sobrepostos (0 = a primeira). */
	faixa: number;
	/** Quantas faixas o grupo de sobrepostos usa. */
	faixas: number;
}

/**
 * Distribui os eventos do dia em **faixas lado a lado**.
 *
 * Dois eventos no mesmo horário não podem ficar empilhados (um tapa o
 * outro): o grupo de sobrepostos vira colunas de largura igual — com dois
 * eventos, cada um ocupa 50% da coluna.
 */
function distribuirFaixas(eventos: AgendaEventWithDay[]): EventoPosicionado[] {
	const ordenados = [...eventos].sort(
		(a, b) =>
			minutesInDay(a.starts_at) - minutesInDay(b.starts_at) ||
			minutesInDay(a.ends_at) - minutesInDay(b.ends_at),
	);

	const resultado: EventoPosicionado[] = [];
	let grupo: AgendaEventWithDay[] = [];
	let fimDoGrupo = -1;

	function fecharGrupo() {
		if (grupo.length === 0) return;

		// Cada evento ocupa a primeira faixa cuja última reunião já acabou.
		const fimDasFaixas: number[] = [];
		const faixaDe = new Map<string, number>();

		for (const evento of grupo) {
			const inicio = minutesInDay(evento.starts_at);
			let faixa = fimDasFaixas.findIndex((fim) => fim <= inicio);

			if (faixa < 0) {
				faixa = fimDasFaixas.length;
				fimDasFaixas.push(inicio);
			}

			fimDasFaixas[faixa] = minutesInDay(evento.ends_at);
			faixaDe.set(evento.id, faixa);
		}

		for (const evento of grupo) {
			resultado.push({
				evento,
				faixa: faixaDe.get(evento.id) ?? 0,
				faixas: fimDasFaixas.length,
			});
		}

		grupo = [];
		fimDoGrupo = -1;
	}

	for (const evento of ordenados) {
		const inicio = minutesInDay(evento.starts_at);
		const fim = minutesInDay(evento.ends_at);

		// Um evento que começa depois de o grupo terminar abre um grupo novo.
		if (grupo.length > 0 && inicio >= fimDoGrupo) {
			fecharGrupo();
		}

		grupo.push(evento);
		fimDoGrupo = Math.max(fimDoGrupo, fim);
	}

	fecharGrupo();

	return resultado;
}

/**
 * Grade de dia/semana com **intervalos de 30 minutos**.
 *
 * O evento é posicionado pela diferença entre o início e a meia-noite do dia,
 * no fuso do navegador — a cor do dono entra como **borda de 3 px**, nunca como
 * fundo saturado (texto branco sobre cor quebraria o contraste).
 */
export function AgendaGrid({
	events,
	days,
	onEventClick,
	onSlotClick,
	onEventDrop,
	showNow = false,
	selectedDate,
	onDayClick,
}: AgendaGridProps) {
	const slots: number[] = [];
	for (
		let minuto = GRID_START_HOUR * 60;
		minuto <= GRID_END_HOUR * 60;
		minuto += SLOT_MINUTES
	) {
		slots.push(minuto);
	}

	const agora = useAgendaNow();
	const hoje = new Intl.DateTimeFormat("en-CA", {
		timeZone: AGENDA_TIMEZONE,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(agora);
	const minutoAgora = minutesInDay(agora.toISOString());

	return (
		<section
			// biome-ignore lint/a11y/noNoninteractiveTabindex: grade rolável horizontalmente por teclado no mobile
			tabIndex={0}
			aria-label={
				days.length > 1 ? "Grade semanal da agenda" : "Grade diária da agenda"
			}
			className="overflow-x-auto overscroll-x-contain rounded-lg border border-grid-strong bg-surface"
		>
			<div className={days.length > 1 ? "min-w-[740px]" : "w-full"}>
				<div className="flex h-11 border-b border-grid bg-surface">
					<div
						className="sticky left-0 z-10 shrink-0 border-r border-grid bg-surface"
						style={{ width: LARGURA_DOS_HORARIOS }}
					/>
					{days.map((day) => (
						<button
							key={day}
							type="button"
							aria-label={`Selecionar ${rotuloDiaCurto(day)}`}
							aria-pressed={day === selectedDate}
							onClick={() => onDayClick?.(day)}
							className={`flex-1 px-2 py-2 text-center text-[12px] font-bold outline-none hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent-500 ${
								day === selectedDate ? "text-accent-500" : "text-ink-strong"
							}`}
						>
							{rotuloDiaCurto(day)}
						</button>
					))}
				</div>

				<div className="flex">
					<div
						className="sticky left-0 z-10 shrink-0 border-r border-grid bg-surface"
						style={{ width: LARGURA_DOS_HORARIOS }}
					>
						{slots.map((minuto) => (
							<div
								key={minuto}
								className="relative border-b border-grid text-right text-[10px] text-ink-muted"
								style={{ height: SLOT_HEIGHT }}
							>
								{minuto % 60 === 0 ? (
									<span className="absolute -top-1 left-3 bg-surface px-0.5">
										{String(Math.floor(minuto / 60)).padStart(2, "0")}:00
									</span>
								) : null}
							</div>
						))}
					</div>

					{days.map((day) => {
						const doDia = events.filter((event) => event.day === day);
						const posicionados = distribuirFaixas(doDia);

						return (
							<div
								key={day}
								data-day={day}
								className={`relative flex-1 border-r border-grid last:border-r-0 ${
									day === selectedDate ? "bg-today" : ""
								}`}
							>
								{slots.map((minuto) => (
									<button
										key={minuto}
										type="button"
										aria-label={`${day} ${String(Math.floor(minuto / 60)).padStart(2, "0")}:${String(minuto % 60).padStart(2, "0")}`}
										className="block w-full border-b border-grid hover:bg-canvas"
										style={{ height: SLOT_HEIGHT }}
										onClick={() => onSlotClick?.(day, minuto)}
										onDragOver={(drag) => {
											if (onEventDrop) drag.preventDefault();
										}}
										onDrop={(drag) => {
											const id = drag.dataTransfer.getData(DRAG_MIME);
											const arrastado = events.find((item) => item.id === id);

											if (!arrastado || isCompletedAgendaEvent(arrastado))
												return;

											drag.preventDefault();
											onEventDrop?.(arrastado, day, minuto);
										}}
									/>
								))}

								{posicionados.map(({ evento, faixa, faixas }) => {
									const inicio = minutesInDay(evento.starts_at);
									const fim = minutesInDay(evento.ends_at);
									const topo =
										((inicio - GRID_START_HOUR * 60) / SLOT_MINUTES) *
										SLOT_HEIGHT;
									const altura = Math.max(
										SLOT_HEIGHT,
										((fim - inicio) / SLOT_MINUTES) * SLOT_HEIGHT,
									);
									const largura = 100 / faixas;
									const encerrado = isPastAgendaEvent(evento, agora);
									const concluido = isCompletedAgendaEvent(evento);
									const tinta = concluido ? null : priorityInk(evento.priority);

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
											className={`absolute overflow-hidden rounded-md border px-3 pt-1.5 text-left shadow-xs ${
												concluido
													? `${COMPLETED_CARD_CLASSES} ${encerrado ? "opacity-60" : ""}`
													: encerrado
														? "border-grid-strong bg-ink-soft hover:border-ink-muted"
														: PRIORITY_CARD_CLASSES[evento.priority ?? "NORMAL"]
											}`}
											style={{
												top: topo,
												height: altura,
												// Faixas lado a lado: cada grupo de sobrepostos
												// divide a coluna em partes iguais.
												left: `calc(${faixa * largura}% + ${MARGEM_DO_EVENTO}px)`,
												width: `calc(${largura}% - ${MARGEM_DO_EVENTO * 2}px)`,
												borderLeft: `3px solid ${encerrado && !concluido ? "var(--color-ink-subtle)" : evento.owner.color_hex}`,
											}}
										>
											<span
												className={`block truncate text-[11px] font-bold ${
													encerrado && !concluido
														? "text-ink-muted"
														: (tinta?.title ?? "text-ink-strong")
												}`}
											>
												{evento.title}
											</span>
											{altura >= 44 ? (
												<span
													className={`mt-0.5 block truncate text-[10px] ${
														encerrado && !concluido
															? "text-ink-subtle"
															: (tinta?.muted ?? "text-ink-muted")
													}`}
												>
													{evento.owner.name}
												</span>
											) : null}
										</button>
									);
								})}

								{showNow &&
								hoje === day &&
								minutoAgora >= GRID_START_HOUR * 60 ? (
									<div
										data-testid="agenda-now"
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
		</section>
	);
}
