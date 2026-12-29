import { useIsMobile } from "#/lib/useMediaQuery";
import { AgendaKindIcon } from "./AgendaKindIcon";
import {
	AGENDA_CARD_DESCRIPTION_MAX_CHARS,
	AGENDA_CARD_TITLE_MAX_CHARS,
	type AgendaEvent,
	countOpenAgendaEvents,
	formatDayAgendaCount,
	formatEventParticipants,
	hasActiveRepeatingReminder,
	INACTIVE_CARD_CLASSES,
	isCompletedAgendaEvent,
	minutesInDay,
	normalizeAgendaKind,
	PRIORITY_CARD_CLASSES,
	priorityInk,
	timeInDay,
	truncateCardText,
} from "./api";
import { isPastAgendaEvent, useAgendaNow } from "./time";

/** Evento com o dia (`YYYY-MM-DD`) já calculado, no fuso do navegador. */
export interface AgendaEventWithDay extends AgendaEvent {
	day: string;
}

/** Tipo do dado carregado pelo arrastar-e-soltar de um evento. */
export const DRAG_MIME = "application/x-agenda-event";

/** A hora mínima aceita pelos formulários da agenda (00:00). */
export const GRID_START_HOUR = 0;

/** A hora máxima aceita pelos formulários da agenda (23:59). */
export const GRID_END_HOUR = 23;

/** Horário mais cedo do dia na agenda, em `HH:MM`. */
export const HORA_MINIMA = `${String(GRID_START_HOUR).padStart(2, "0")}:00`;

/** Horário mais tardio do dia na agenda, em `HH:MM`. */
export const HORA_MAXIMA = `${String(GRID_END_HOUR).padStart(2, "0")}:59`;

/** Largura mínima de cada coluna na visão semanal para evitar distorção dos cards. */
export const WEEK_COLUMN_MIN_WIDTH_PX = 210;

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

/** Ordena eventos do dia colocando os concluídos no topo e mantendo ordem cronológica nos demais. */
export function ordenarEventosDoDia<
	T extends Pick<AgendaEvent, "starts_at" | "ends_at" | "completed_at">,
>(eventos: T[]): T[] {
	return [...eventos].sort(
		(a, b) =>
			Number(isCompletedAgendaEvent(b)) - Number(isCompletedAgendaEvent(a)) ||
			minutesInDay(a.starts_at) - minutesInDay(b.starts_at) ||
			minutesInDay(a.ends_at) - minutesInDay(b.ends_at),
	);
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

/** Formata `YYYY-MM-DD` por extenso para o cabeçalho do dia no celular. */
export function formatDayHeading(dia: string): string {
	return new Intl.DateTimeFormat("pt-BR", {
		timeZone: "UTC",
		weekday: "long",
		day: "2-digit",
		month: "short",
	}).format(new Date(`${dia}T12:00:00Z`));
}

export interface AgendaEventCardProps {
	evento: AgendaEvent;
	agora: Date;
	draggableEnabled: boolean;
	onEventClick?: (event: AgendaEvent) => void;
}

/** Card reutilizável de evento da agenda nas visões de dia, semana e painel mobile. */
export function AgendaEventCard({
	evento,
	agora,
	draggableEnabled,
	onEventClick,
}: AgendaEventCardProps) {
	const encerrado = isPastAgendaEvent(evento, agora);
	const concluido = isCompletedAgendaEvent(evento);
	const desativado = concluido || encerrado;
	const tinta = priorityInk(evento.priority);
	const horario = `${timeInDay(evento.starts_at)} – ${timeInDay(evento.ends_at)}`;
	const participantes = formatEventParticipants(evento);
	const tituloCompleto = evento.title.trim();
	const tituloExibido = truncateCardText(
		tituloCompleto,
		AGENDA_CARD_TITLE_MAX_CHARS,
	);
	const descricaoCompleta = evento.description?.trim() ?? "";
	const previaDescricao = truncateCardText(
		descricaoCompleta,
		AGENDA_CARD_DESCRIPTION_MAX_CHARS,
	);
	const kind = normalizeAgendaKind(evento.kind);
	const lembreteAtivo = hasActiveRepeatingReminder(evento);

	return (
		<button
			type="button"
			data-past={encerrado}
			data-completed={concluido}
			data-inactive={desativado}
			data-kind={kind}
			data-reminder={lembreteAtivo ? "true" : undefined}
			draggable={draggableEnabled && !concluido}
			title={
				draggableEnabled && !concluido ? "Arraste para reagendar" : undefined
			}
			onDragStart={(drag) => {
				drag.dataTransfer.setData(DRAG_MIME, evento.id);
				drag.dataTransfer.effectAllowed = "move";
			}}
			onClick={() => onEventClick?.(evento)}
			data-priority={evento.priority}
			className={`flex w-full min-w-0 max-w-full shrink-0 flex-col gap-1 overflow-hidden rounded-lg border px-2.5 py-2 text-left shadow-xs transition-colors ${
				PRIORITY_CARD_CLASSES[evento.priority ?? "NORMAL"]
			} ${desativado ? INACTIVE_CARD_CLASSES : ""}`}
			style={{
				borderLeft: `3px solid ${evento.owner.color_hex}`,
			}}
		>
			<span className="flex w-full min-w-0 items-center justify-between gap-1.5">
				<span className="flex min-w-0 items-center gap-1">
					<AgendaKindIcon
						kind={kind}
						className={
							tinta
								? tinta.muted
								: desativado
									? "text-ink-muted"
									: "text-accent-500"
						}
					/>
					<span
						className={`block min-w-0 truncate whitespace-nowrap text-[12px] font-bold tracking-wide ${
							tinta
								? tinta.muted
								: desativado
									? "text-ink-muted"
									: "text-accent-500"
						}`}
					>
						{horario}
					</span>
				</span>
				{lembreteAtivo ? (
					<span
						title="Lembrete repetitivo ativo"
						data-testid="agenda-reminder-marker"
						className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-warning-50 text-warning-500"
					>
						<span aria-hidden="true" className="text-[12px] leading-none">
							⟳
						</span>
						<span className="sr-only">Lembrete repetitivo ativo</span>
					</span>
				) : null}
				{concluido ? (
					<span
						title="Concluído"
						data-testid="agenda-completed-check"
						className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-success-600 text-white shadow-xs ring-2 ring-white/80"
					>
						<svg
							aria-hidden="true"
							viewBox="0 0 16 16"
							fill="none"
							className="size-3.5"
						>
							<path
								d="M3.5 8.5 6.5 11.5 12.5 4.5"
								stroke="currentColor"
								strokeWidth="2.2"
								strokeLinecap="round"
								strokeLinejoin="round"
							/>
						</svg>
						<span className="sr-only">Concluído</span>
					</span>
				) : null}
			</span>
			<span
				title={tituloExibido !== tituloCompleto ? tituloCompleto : undefined}
				className={`line-clamp-2 block w-full min-w-0 break-words [overflow-wrap:anywhere] text-[14px] leading-snug font-bold ${
					tinta
						? tinta.title
						: desativado
							? "text-ink-muted"
							: "text-ink-strong"
				}`}
			>
				{tituloExibido}
			</span>
			<span
				title={participantes}
				className={`block w-full min-w-0 truncate text-[12px] font-medium ${
					tinta ? tinta.muted : "text-ink-muted"
				}`}
			>
				👥 {participantes}
			</span>
			{previaDescricao ? (
				<span
					title={
						previaDescricao !== descricaoCompleta
							? descricaoCompleta
							: undefined
					}
					className={`line-clamp-1 block w-full min-w-0 break-words [overflow-wrap:anywhere] text-[12px] leading-snug ${
						tinta ? tinta.muted : "text-ink-muted"
					}`}
				>
					{previaDescricao}
				</span>
			) : null}
			{(evento.subtasks_count ?? 0) > 0 ||
			(evento.comments_count ?? 0) > 0 ||
			(evento.attachments_count ?? 0) > 0 ? (
				<span
					className={`mt-0.5 flex w-full min-w-0 flex-wrap items-center gap-2 text-[11px] font-semibold ${
						tinta ? tinta.muted : "text-ink-muted"
					}`}
				>
					{(evento.subtasks_count ?? 0) > 0 ? (
						<span
							className="whitespace-nowrap"
							title={`${evento.subtasks_count} subtarefa(s)`}
						>
							☑ {evento.subtasks_count}
						</span>
					) : null}
					{(evento.comments_count ?? 0) > 0 ? (
						<span
							className="whitespace-nowrap"
							title={`${evento.comments_count} comentário(s)`}
						>
							💬 {evento.comments_count}
						</span>
					) : null}
					{(evento.attachments_count ?? 0) > 0 ? (
						<span
							className="whitespace-nowrap"
							title={`${evento.attachments_count} arquivo(s)`}
						>
							📎 {evento.attachments_count}
						</span>
					) : null}
				</span>
			) : null}
		</button>
	);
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
	const isMobile = useIsMobile();

	if (isMobile && days.length > 1) {
		const diaAtivo =
			selectedDate && days.includes(selectedDate) ? selectedDate : days[0];
		const doDia = ordenarEventosDoDia(
			events.filter((event) => event.day === diaAtivo),
		);
		const abertosNoDia = countOpenAgendaEvents(doDia);

		return (
			<section
				// biome-ignore lint/a11y/noNoninteractiveTabindex: região acessível da grade semanal no celular
				tabIndex={0}
				aria-label="Grade semanal da agenda"
				className="block rounded-xl border border-line bg-surface"
			>
				{/* Tira semanal de 7 dias 100% contida na largura da tela do celular (sem zoom/scroll horizontal) */}
				<div className="grid grid-cols-7 overflow-hidden rounded-t-xl border-b border-line/70 bg-surface">
					{days.map((day) => {
						const { semana, numero } = partesDoDia(day);
						const selecionado = day === diaAtivo;
						const eventosDia = events.filter((event) => event.day === day);

						return (
							<button
								key={day}
								type="button"
								aria-label={`Selecionar ${rotuloDiaCurto(day)}`}
								aria-pressed={selecionado}
								onClick={() => onDayClick?.(day)}
								className={`flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 border-r border-line/60 px-1 py-2 text-center outline-none transition-colors last:border-r-0 hover:bg-canvas/70 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent-500 ${
									selecionado ? "bg-today/40" : ""
								}`}
							>
								<span className="text-[10px] font-semibold capitalize text-ink-muted">
									{semana}
								</span>
								<span
									className={`inline-flex size-7 items-center justify-center rounded-lg text-sm leading-none font-bold ${
										selecionado
											? "bg-primary-500 text-white shadow-xs"
											: "text-ink-strong"
									}`}
								>
									{numero}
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
								</span>
							</button>
						);
					})}
				</div>

				{/* Lista vertical completa do dia selecionado em 100% de largura */}
				<div data-day={diaAtivo} className="flex flex-col">
					<div className="flex items-center justify-between gap-2 border-b border-line/50 bg-canvas/50 px-3 py-2">
						<span className="text-xs font-bold capitalize text-ink-strong">
							{formatDayHeading(diaAtivo)}
						</span>
						<span className="text-[11px] font-semibold text-ink-muted">
							{formatDayAgendaCount(abertosNoDia, doDia.length)}
						</span>
					</div>

					<div data-day-cards={diaAtivo} className="flex flex-col gap-2 p-2.5">
						{doDia.length === 0 ? (
							<p className="rounded-lg border border-dashed border-line bg-canvas/50 px-3 py-5 text-center text-xs text-ink-muted">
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
								aria-label={`Agendar em ${diaAtivo}`}
								onClick={() => onSlotClick(diaAtivo)}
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
			// biome-ignore lint/a11y/noNoninteractiveTabindex: grade rolável horizontalmente por teclado no mobile
			tabIndex={0}
			aria-label={
				days.length > 1 ? "Grade semanal da agenda" : "Grade diária da agenda"
			}
			className="flex min-h-0 flex-1 flex-col overflow-x-auto overscroll-x-contain rounded-xl border border-line bg-surface"
		>
			<div
				className="flex min-h-0 w-full flex-1 flex-col"
				style={
					days.length > 1
						? { minWidth: `${days.length * WEEK_COLUMN_MIN_WIDTH_PX}px` }
						: undefined
				}
			>
				<div
					className="grid shrink-0 border-b border-line/70 bg-surface"
					style={{
						gridTemplateColumns: `repeat(${Math.max(days.length, 1)}, minmax(0, 1fr))`,
					}}
				>
					{days.map((day) => {
						const { semana, numero } = partesDoDia(day);
						const selecionado = day === selectedDate;
						const eventosDoDia = events.filter((event) => event.day === day);
						const totalNoDia = eventosDoDia.length;
						const abertosNoDia = countOpenAgendaEvents(eventosDoDia);
						const rotuloContagem = formatDayAgendaCount(
							abertosNoDia,
							totalNoDia,
						);

						return (
							<button
								key={day}
								type="button"
								aria-label={`Selecionar ${rotuloDiaCurto(day)}`}
								aria-pressed={selecionado}
								onClick={() => onDayClick?.(day)}
								className="flex min-w-0 flex-col items-start gap-1.5 border-r border-line/70 px-3 py-2.5 text-left outline-none transition-colors last:border-r-0 hover:bg-canvas/70 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent-500"
							>
								<span className="text-[11px] font-semibold capitalize text-ink-muted">
									{semana}
								</span>
								<div className="flex w-full items-center justify-between gap-2">
									<span
										className={`inline-flex size-8 items-center justify-center rounded-lg text-lg leading-none font-bold ${
											selecionado
												? "bg-primary-500 text-white shadow-xs"
												: "text-ink-strong"
										}`}
									>
										{numero}
									</span>
									{totalNoDia > 0 ? (
										<span
											data-testid={`agenda-day-open-count-${day}`}
											title={rotuloContagem}
											className={`inline-flex min-w-0 max-w-full items-center truncate rounded-full px-2 py-0.5 text-[10px] font-bold ${
												abertosNoDia > 0
													? "bg-accent-50 text-accent-500"
													: "bg-ink-soft text-ink-muted"
											}`}
										>
											{rotuloContagem}
										</span>
									) : null}
								</div>
							</button>
						);
					})}
				</div>

				<div
					className={`grid min-h-0 flex-1 ${
						days.length > 1
							? "min-h-[320px] sm:h-[calc(100dvh-190px)]"
							: "min-h-[320px]"
					}`}
					style={{
						gridTemplateColumns: `repeat(${Math.max(days.length, 1)}, minmax(0, 1fr))`,
					}}
				>
					{days.map((day) => {
						const doDia = ordenarEventosDoDia(
							events.filter((event) => event.day === day),
						);

						return (
							// biome-ignore lint/a11y/noStaticElementInteractions: alvo de soltar do arrastar-e-soltar; o reagendamento por teclado é o botão "Reagendar" do evento
							<div
								key={day}
								data-day={day}
								className={`flex min-h-0 min-w-0 flex-col border-r border-line/70 last:border-r-0 ${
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
								<div
									data-day-cards={day}
									className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-y-auto p-2 lg:overscroll-y-contain"
								>
									{doDia.map((evento) => (
										<AgendaEventCard
											key={evento.id}
											evento={evento}
											agora={agora}
											draggableEnabled={Boolean(onEventDrop)}
											onEventClick={onEventClick}
										/>
									))}
								</div>

								{onSlotClick ? (
									<div className="shrink-0 border-t border-line/40 px-2.5 py-2">
										<button
											type="button"
											aria-label={`Agendar em ${day}`}
											onClick={() => onSlotClick(day)}
											className="flex min-h-10 w-full min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-[12px] font-medium text-ink-muted transition-colors hover:bg-canvas hover:text-ink-strong sm:min-h-0"
										>
											<span
												aria-hidden="true"
												className="shrink-0 text-[14px] leading-none"
											>
												+
											</span>
											<span className="truncate">Adicionar agendamento</span>
										</button>
									</div>
								) : null}
							</div>
						);
					})}
				</div>
			</div>
		</section>
	);
}
