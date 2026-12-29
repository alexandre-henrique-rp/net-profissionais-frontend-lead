import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Button } from "#/components/ui/Button";
import { Card } from "#/components/ui/Card";
import { AgendaEventDialog } from "#/features/agenda/AgendaEventDialog";
import { AgendaGrid } from "#/features/agenda/AgendaGrid";
import { AgendaMonth } from "#/features/agenda/AgendaMonth";
import {
	AGENDA_EVENTS_QUERY_KEY,
	AGENDA_TIMEZONE,
	type AgendaEvent,
	type AgendaOperationalRole,
	type AgendaScope,
	addDays,
	addMonths,
	countOpenAgendaEvents,
	dayKey,
	formatDayAgendaCount,
	startOfWeek,
	useAgendaEvents,
	useAgendaPeople,
	useUpdateAgendaEvent,
	weekDays,
} from "#/features/agenda/api";
import { rescheduleError, rescheduleRange } from "#/features/agenda/time";
import { subscribeRealtime } from "#/lib/realtime";
import { useSession } from "#/lib/session";

const ROLE_LABELS_AGENDA: Record<AgendaOperationalRole, string> = {
	ADMIN: "Administrador",
	VENDEDOR: "Vendedor",
	CAPTADOR: "Captador",
	FINANCEIRO: "Financeiro",
};

/** Hoje, no fuso do navegador. */
function hoje(): string {
	return new Intl.DateTimeFormat("en-CA", {
		timeZone: AGENDA_TIMEZONE,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(new Date());
}

export interface AgendaWorkspaceSearch {
	view: "mes" | "semana" | "dia";
	date?: string;
	owner?: string;
}

export interface AgendaWorkspaceProps {
	scope: AgendaScope;
	view: "mes" | "semana" | "dia";
	date?: string;
	owner?: string;
	onNavigateSearch: (search: AgendaWorkspaceSearch) => void;
}

/**
 * Área principal da Agenda compartilhada (`GENERAL`) e da Agenda Pessoal (`PERSONAL`).
 *
 * Mantém exatamente a mesma experiência visual nas visões mês, semana e dia.
 * Na Agenda Pessoal, o Administrador pode selecionar qualquer colaborador via
 * `<select>` em modo estritamente somente leitura.
 */
export function AgendaWorkspace({
	scope,
	view,
	date,
	owner,
	onNavigateSearch,
}: AgendaWorkspaceProps) {
	const session = useSession();
	const isPersonal = scope === "PERSONAL";
	const isAdmin = session.operationalRole === "ADMIN";
	const people = useAgendaPeople(isPersonal && isAdmin);

	const [dialogOpen, setDialogOpen] = useState(false);
	const [selected, setSelected] = useState<AgendaEvent | null>(null);
	/** Dia escolhido numa faixa vazia da grade (o modal abre nele). */
	const [slotDate, setSlotDate] = useState<string | undefined>(undefined);

	const queryClient = useQueryClient();
	const updateEvent = useUpdateAgendaEvent();
	const [aviso, setAviso] = useState<{
		tipo: "ok" | "erro";
		texto: string;
	} | null>(null);

	useEffect(() => {
		return subscribeRealtime("agenda.changed", () => {
			void queryClient.invalidateQueries({ queryKey: AGENDA_EVENTS_QUERY_KEY });
		});
	}, [queryClient]);

	const selectedOwnerId =
		isPersonal && isAdmin && owner ? owner : session.userId;
	const readOnly = isPersonal && isAdmin && selectedOwnerId !== session.userId;

	/** Arrastar um evento (inclusive encerrado) reagenda e o reativa. */
	function reagendar(event: AgendaEvent, day: string, startMinutes?: number) {
		if (readOnly) return;

		const faixa = rescheduleRange(event, day, startMinutes);
		const erro = rescheduleError(faixa.starts_at, new Date());

		if (erro) {
			setAviso({ tipo: "erro", texto: erro });
			return;
		}

		setAviso(null);
		updateEvent.mutate(
			{ id: event.id, title: event.title, ...faixa },
			{
				onSuccess: () =>
					setAviso({ tipo: "ok", texto: `“${event.title}” foi reagendado.` }),
				onError: (error) =>
					setAviso({
						tipo: "erro",
						texto:
							error instanceof Error && error.message
								? error.message
								: "Não foi possível reagendar o evento.",
					}),
			},
		);
	}

	const diaAtual = date ?? hoje();
	const inicioSemana = startOfWeek(diaAtual);

	const dias = useMemo(() => {
		if (view === "mes") {
			return [];
		}

		if (view === "dia") {
			return [diaAtual];
		}

		return weekDays(inicioSemana);
	}, [view, diaAtual, inicioSemana]);

	const referenciaPeriodo = view === "semana" ? inicioSemana : diaAtual;

	const periodo = useMemo(() => {
		if (view === "mes") {
			const primeiro = `${referenciaPeriodo.slice(0, 8)}01`;

			return {
				from: new Date(`${primeiro}T00:00:00`).toISOString(),
				to: new Date(`${addMonths(primeiro, 1)}T00:00:00`).toISOString(),
				monthStart: primeiro,
			};
		}

		if (view === "dia") {
			return {
				from: new Date(`${referenciaPeriodo}T00:00:00`).toISOString(),
				to: new Date(`${addDays(referenciaPeriodo, 1)}T00:00:00`).toISOString(),
				monthStart: `${referenciaPeriodo.slice(0, 8)}01`,
			};
		}

		return {
			from: new Date(`${referenciaPeriodo}T00:00:00`).toISOString(),
			to: new Date(`${addDays(referenciaPeriodo, 7)}T00:00:00`).toISOString(),
			monthStart: `${referenciaPeriodo.slice(0, 8)}01`,
		};
	}, [view, referenciaPeriodo]);

	const events = useAgendaEvents(
		isPersonal
			? {
					from: periodo.from,
					to: periodo.to,
					scope: "PERSONAL",
					...(readOnly ? { ownerUserId: selectedOwnerId } : {}),
				}
			: { from: periodo.from, to: periodo.to },
	);

	const eventsComDia = useMemo(
		() =>
			(events.data ?? []).map((event) => ({
				...event,
				day: dayKey(event.starts_at),
			})),
		[events.data],
	);

	const visiveis =
		view === "mes"
			? eventsComDia
			: eventsComDia.filter((event) => dias.includes(event.day));
	const openCount = countOpenAgendaEvents(visiveis);

	function trocarVista(proxima: "mes" | "semana" | "dia") {
		onNavigateSearch({
			view: proxima,
			date: diaAtual,
			...(isPersonal && owner ? { owner } : {}),
		});
	}

	function mover(diasDelta: number) {
		const nova =
			view === "mes"
				? addMonths(diaAtual, diasDelta)
				: addDays(diaAtual, view === "semana" ? diasDelta * 7 : diasDelta);

		onNavigateSearch({
			view,
			date: nova,
			...(isPersonal && owner ? { owner } : {}),
		});
	}

	const outrosUsuarios = (people.data ?? []).filter(
		(person) => person.id !== session.userId,
	);
	const donoSelecionado = outrosUsuarios.find(
		(person) => person.id === selectedOwnerId,
	);

	const titulo =
		view === "mes"
			? new Intl.DateTimeFormat("pt-BR", {
					timeZone: "UTC",
					month: "long",
					year: "numeric",
				}).format(new Date(`${periodo.monthStart}T12:00:00Z`))
			: view === "dia"
				? new Intl.DateTimeFormat("pt-BR", {
						timeZone: "UTC",
						day: "2-digit",
						month: "long",
					}).format(new Date(`${diaAtual}T12:00:00Z`))
				: `${new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", day: "2-digit", month: "short" }).format(new Date(`${inicioSemana}T12:00:00Z`))} – ${new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", day: "2-digit", month: "short" }).format(new Date(`${addDays(inicioSemana, 6)}T12:00:00Z`))}`;

	return (
		<div className="block lg:flex lg:h-full lg:min-h-0 lg:flex-col">
			<h1 className="sr-only">{isPersonal ? "Agenda Pessoal" : "Agenda"}</h1>

			{/*
			 * Barra de ferramentas: navegação do período à esquerda; troca de
			 * visão, seletor do dono (Admin na Agenda Pessoal), rótulo do período e
			 * a ação principal "+ Novo evento" à direita.
			 */}
			<div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line-strong bg-surface p-2.5 sm:px-3 sm:py-[7px]">
				<div className="order-1 flex items-center gap-1.5 sm:gap-2">
					<Button
						size="sm"
						variant="outline"
						className="min-h-9 min-w-9 px-2.5 sm:h-7! sm:min-h-0 sm:min-w-0"
						onClick={() => mover(-1)}
					>
						‹
					</Button>
					<Button
						size="sm"
						variant="outline"
						className="min-h-9 px-3 sm:h-7! sm:min-h-0"
						onClick={() =>
							onNavigateSearch({
								view,
								date: hoje(),
								...(isPersonal && owner ? { owner } : {}),
							})
						}
					>
						Hoje
					</Button>
					<Button
						size="sm"
						variant="outline"
						className="min-h-9 min-w-9 px-2.5 sm:h-7! sm:min-h-0 sm:min-w-0"
						onClick={() => mover(1)}
					>
						›
					</Button>
				</div>

				<div className="order-3 flex w-full flex-col gap-2 sm:order-2 sm:ml-auto sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:gap-4">
					{isPersonal && isAdmin ? (
						<label className="flex w-full items-center gap-2 sm:w-auto">
							<span className="sr-only">Agenda pessoal de</span>
							<select
								aria-label="Agenda pessoal de"
								value={selectedOwnerId}
								onChange={(change) => {
									const proximo = change.target.value;
									onNavigateSearch({
										view,
										date: diaAtual,
										owner: proximo === session.userId ? undefined : proximo,
									});
								}}
								className="min-h-9 w-full rounded-md border border-line-strong bg-canvas px-2.5 text-[12px] font-semibold text-ink-strong outline-none transition-colors focus:border-accent-500 sm:h-7 sm:min-h-0 sm:w-auto"
							>
								<option value={session.userId}>
									Minha agenda ({session.name})
								</option>
								{outrosUsuarios.map((person) => (
									<option key={person.id} value={person.id}>
										{`${person.name} · ${ROLE_LABELS_AGENDA[person.operational_role]}`}
									</option>
								))}
							</select>
						</label>
					) : null}

					<div className="flex w-full overflow-hidden rounded-md bg-ink-soft p-1 sm:w-auto">
						{(["mes", "semana", "dia"] as const).map((opcao) => (
							<button
								key={opcao}
								type="button"
								className={`flex min-h-9 flex-1 items-center justify-center rounded-sm px-3 text-[12px] leading-[14px] font-bold transition-colors sm:h-5 sm:min-h-0 sm:flex-initial sm:text-[11px] ${
									view === opcao
										? "bg-surface text-ink-strong shadow-xs"
										: "text-ink hover:text-ink-strong"
								}`}
								onClick={() => trocarVista(opcao)}
							>
								{opcao === "mes"
									? "Mês"
									: opcao === "semana"
										? "Semana"
										: "Dia"}
							</button>
						))}
					</div>
					<span className="text-center text-[13px] font-bold capitalize text-ink-strong sm:text-left sm:text-[12px] sm:font-semibold sm:normal-case">
						{titulo}
						{events.isFetching && !events.isPending ? (
							<span className="ml-2 text-[11px] font-normal text-ink-muted">
								Atualizando…
							</span>
						) : null}
					</span>
					{events.isSuccess ? (
						<span
							data-testid="agenda-open-count"
							title={formatDayAgendaCount(openCount, visiveis.length)}
							className="inline-flex shrink-0 items-center justify-center rounded-full border border-accent-200 bg-accent-50 px-2.5 py-0.5 text-[11px] font-bold text-accent-500"
						>
							{formatDayAgendaCount(openCount, visiveis.length)}
						</span>
					) : null}
				</div>

				{readOnly ? null : (
					<Button
						variant="primary"
						size="sm"
						className="order-2 min-h-9 shrink-0 whitespace-nowrap font-bold shadow-xs sm:order-3 sm:h-7! sm:min-h-0"
						onClick={() => {
							setSelected(null);
							setSlotDate(undefined);
							setDialogOpen(true);
						}}
					>
						+ Novo evento
					</Button>
				)}
			</div>

			{readOnly ? (
				<output className="mb-3 block rounded-md border border-info-200 bg-info-50 px-3 py-2 text-xs font-semibold text-info-700">
					Visualizando a agenda pessoal de{" "}
					{donoSelecionado ? donoSelecionado.name : "outro usuário"} em modo
					somente leitura. Apenas o dono pode criar, editar ou excluir eventos.
				</output>
			) : null}

			{aviso ? (
				<p
					role={aviso.tipo === "erro" ? "alert" : "status"}
					className={`mb-3 rounded-md border px-3 py-2 text-xs font-semibold ${
						aviso.tipo === "erro"
							? "border-brand-500 bg-brand-50 text-brand-600"
							: "border-info-200 bg-info-50 text-info-700"
					}`}
				>
					{aviso.texto}
				</p>
			) : null}

			{events.isPending ? (
				<p className="py-10 text-center text-sm text-ink-muted">
					Carregando a agenda…
				</p>
			) : null}

			{events.isError ? (
				<Card className="border-brand-500 bg-brand-50 p-4">
					<p className="text-sm font-semibold text-brand-600">
						Não foi possível carregar a agenda. Seus eventos continuam salvos.
					</p>
					<Button
						size="sm"
						variant="outline"
						className="mt-3"
						onClick={() => void events.refetch()}
					>
						Tentar novamente
					</Button>
				</Card>
			) : null}

			{events.isSuccess ? (
				view === "mes" ? (
					<AgendaMonth
						monthStart={periodo.monthStart}
						events={eventsComDia}
						selectedDate={diaAtual}
						onDayClick={(day) => {
							onNavigateSearch({
								view,
								date: day,
								...(isPersonal && owner ? { owner } : {}),
							});
						}}
						onSlotClick={
							readOnly
								? undefined
								: (day) => {
										setSelected(null);
										setSlotDate(day);
										setDialogOpen(true);
									}
						}
						onEventDrop={
							readOnly ? undefined : (event, day) => reagendar(event, day)
						}
						onEventClick={(event) => {
							setSelected(event);
							setDialogOpen(true);
						}}
					/>
				) : (
					<AgendaGrid
						events={visiveis}
						days={dias}
						onEventDrop={
							readOnly ? undefined : (event, day) => reagendar(event, day)
						}
						selectedDate={diaAtual}
						onDayClick={(day) => {
							onNavigateSearch({
								view,
								date: day,
								...(isPersonal && owner ? { owner } : {}),
							});
						}}
						onEventClick={(event) => {
							setSelected(event);
							setDialogOpen(true);
						}}
						onSlotClick={
							readOnly
								? undefined
								: (day) => {
										setSelected(null);
										setSlotDate(day);
										setDialogOpen(true);
									}
						}
					/>
				)
			) : null}

			<AgendaEventDialog
				open={dialogOpen}
				event={selected}
				date={slotDate ?? diaAtual}
				scope={scope}
				readOnly={readOnly}
				onClose={() => {
					setDialogOpen(false);
					setSelected(null);
					setSlotDate(undefined);
				}}
			/>

			<p className="mt-3 text-[11px] text-ink-subtle">
				Destaque = dia selecionado · esmaecido = encerrado/concluído · check
				verde = concluído
			</p>
		</div>
	);
}
