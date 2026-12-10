import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { Button } from "#/components/ui/Button";
import { Card } from "#/components/ui/Card";
import { AgendaEventDialog } from "#/features/agenda/AgendaEventDialog";
import { AgendaGrid } from "#/features/agenda/AgendaGrid";
import { AgendaMonth } from "#/features/agenda/AgendaMonth";
import {
	AGENDA_EVENTS_QUERY_KEY,
	AGENDA_TIMEZONE,
	type AgendaEvent,
	addDays,
	addMonths,
	dayKey,
	startOfWeek,
	useAgendaEvents,
	useUpdateAgendaEvent,
	weekDays,
} from "#/features/agenda/api";
import { rescheduleError, rescheduleRange } from "#/features/agenda/time";
import { subscribeRealtime } from "#/lib/realtime";

/** Hoje, no fuso do navegador. */
function hoje(): string {
	return new Intl.DateTimeFormat("en-CA", {
		timeZone: AGENDA_TIMEZONE,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(new Date());
}

export const Route = createFileRoute("/_app/agenda")({
	validateSearch: z.object({
		view: z.enum(["mes", "semana", "dia"]).catch("semana"),
		date: z.string().optional(),
	}),
	component: AgendaPage,
});

/**
 * Agenda compartilhada do time (`Tela 07-A` do Penpot).
 *
 * Três visões — mês, semana e dia — com o estado na URL (`?view=&date=`), para
 * que o link da agenda possa ser compartilhado. Todos veem todos os eventos; a
 * cor do evento é a do dono.
 */
function AgendaPage() {
	const { view, date } = Route.useSearch();
	const navigate = Route.useNavigate();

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

	/** Arrastar um evento (inclusive encerrado) reagenda e o reativa. */
	function reagendar(event: AgendaEvent, day: string, startMinutes?: number) {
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

	const events = useAgendaEvents({ from: periodo.from, to: periodo.to });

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

	function trocarVista(proxima: "mes" | "semana" | "dia") {
		void navigate({ search: { view: proxima, date: diaAtual } });
	}

	function mover(diasDelta: number) {
		const nova =
			view === "mes"
				? addMonths(diaAtual, diasDelta)
				: addDays(diaAtual, view === "semana" ? diasDelta * 7 : diasDelta);

		void navigate({ search: { view, date: nova } });
	}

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
		<div className="flex h-full min-h-0 flex-col">
			{/*
			 * Faixa de abertura — o bloco do board `Tela 07-A`: emblema,
			 * frase de apoio e a ação principal do módulo.
			 */}
			<div className="mb-1 flex flex-wrap items-end justify-between gap-3 rounded-lg border border-info-200 bg-info-50 px-4 py-3 sm:px-5 sm:pt-2 sm:pb-1.5">
				<div className="min-w-0">
					<h1 className="text-[12px] leading-[15px] font-bold tracking-wide text-info-700">
						📅 AGENDA COMPARTILHADA DO TIME
					</h1>
					<p className="mt-1 text-[11px] leading-[14px] text-ink-muted">
						Reuniões e compromissos de toda a equipe — participantes veem o
						evento e recebem os avisos.
					</p>
				</div>
				<Button
					variant="primary"
					size="sm"
					className="w-full font-bold shadow-xs sm:w-[170px]"
					onClick={() => {
						setSelected(null);
						setSlotDate(undefined);
						setDialogOpen(true);
					}}
				>
					+ Novo evento
				</Button>
			</div>

			{/* Faixa de dica — o que o usuário pode fazer com a grade. */}
			<div className="mb-3 flex items-center gap-2 rounded-md border border-info-200 bg-info-50 px-3.5 py-1">
				<p className="text-[11px] leading-[14px] font-semibold text-info-700">
					💡 Clique no dia para selecioná-lo. As setas mudam{" "}
					{view === "semana"
						? "uma semana"
						: view === "mes"
							? "um mês"
							: "um dia"}
					; eventos concluídos ou encerrados ficam desativados.
				</p>
			</div>

			{/*
			 * Barra de ferramentas: navegação do período à esquerda, troca de
			 * visão e rótulo do período à direita.
			 */}
			<div className="mb-3 grid grid-cols-1 gap-2 rounded-lg border border-line-strong bg-surface p-2.5 sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:px-3 sm:py-[7px]">
				<div className="flex items-center justify-between gap-2 sm:justify-start">
					<Button
						size="sm"
						variant="outline"
						className="min-h-9 flex-1 sm:h-7! sm:min-h-0 sm:flex-initial"
						onClick={() => mover(-1)}
					>
						‹
					</Button>
					<Button
						size="sm"
						variant="outline"
						className="min-h-9 flex-1 sm:h-7! sm:min-h-0 sm:flex-initial"
						onClick={() => void navigate({ search: { view, date: hoje() } })}
					>
						Hoje
					</Button>
					<Button
						size="sm"
						variant="outline"
						className="min-h-9 flex-1 sm:h-7! sm:min-h-0 sm:flex-initial"
						onClick={() => mover(1)}
					>
						›
					</Button>
				</div>

				<div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4">
					<div className="flex w-full overflow-hidden rounded-md bg-ink-soft p-1 sm:w-auto">
						{(["mes", "semana", "dia"] as const).map((opcao) => (
							<button
								key={opcao}
								type="button"
								className={`flex min-h-8 flex-1 items-center justify-center rounded-sm px-3 text-[11px] leading-[14px] font-bold transition-colors sm:h-5 sm:min-h-0 sm:flex-initial ${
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
					<span className="text-center text-[12px] font-semibold text-ink-strong sm:text-left">
						{titulo}
						{events.isFetching && !events.isPending ? (
							<span className="ml-2 text-[11px] font-normal text-ink-muted">
								Atualizando…
							</span>
						) : null}
					</span>
				</div>
			</div>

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
						onEventDrop={(event, day) => reagendar(event, day)}
						onEventClick={(event) => {
							setSelected(event);
							setDialogOpen(true);
						}}
					/>
				) : (
					<AgendaGrid
						events={visiveis}
						days={dias}
						onEventDrop={(event, day) => reagendar(event, day)}
						selectedDate={diaAtual}
						onDayClick={(day) => {
							void navigate({ search: { view, date: day } });
						}}
						onEventClick={(event) => {
							setSelected(event);
							setDialogOpen(true);
						}}
						onSlotClick={(day) => {
							setSelected(null);
							setSlotDate(day);
							setDialogOpen(true);
						}}
					/>
				)
			) : null}

			<AgendaEventDialog
				open={dialogOpen}
				event={selected}
				date={slotDate ?? diaAtual}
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
