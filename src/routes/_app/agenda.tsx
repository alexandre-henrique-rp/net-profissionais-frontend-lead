import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { z } from "zod";
import { Button } from "#/components/ui/Button";
import { Card } from "#/components/ui/Card";
import { AgendaEventDialog } from "#/features/agenda/AgendaEventDialog";
import { AgendaGrid } from "#/features/agenda/AgendaGrid";
import { AgendaMonth } from "#/features/agenda/AgendaMonth";
import {
	type AgendaEvent,
	addDays,
	dayKey,
	startOfWeek,
	useAgendaEvents,
	weekDays,
} from "#/features/agenda/api";
import { useSession } from "#/lib/session";

/** Hoje, no fuso do produto. */
function hoje(): string {
	return new Intl.DateTimeFormat("en-CA", {
		timeZone: "America/Sao_Paulo",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(new Date());
}

/** Rótulo de um dia, em pt-BR ("28 de novembro"). */
function rotuloDia(dia: string): string {
	return new Intl.DateTimeFormat("pt-BR", {
		timeZone: "UTC",
		day: "2-digit",
		month: "long",
	}).format(new Date(`${dia}T12:00:00Z`));
}

/** Rótulo do mês, em pt-BR ("novembro de 2026"). */
function rotuloMes(mes: string): string {
	return new Intl.DateTimeFormat("pt-BR", {
		timeZone: "UTC",
		month: "long",
		year: "numeric",
	}).format(new Date(`${mes}T12:00:00Z`));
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
	const session = useSession();

	const [dialogOpen, setDialogOpen] = useState(false);
	const [selected, setSelected] = useState<AgendaEvent | null>(null);
	/** Dia escolhido numa faixa vazia da grade (o modal abre nele). */
	const [slotDate, setSlotDate] = useState<string | undefined>(undefined);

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

	const periodo = useMemo(() => {
		if (view === "mes") {
			const primeiro = `${diaAtual.slice(0, 8)}01`;

			return {
				from: new Date(`${primeiro}T00:00:00-03:00`).toISOString(),
				to: new Date(`${primeiro}T00:00:00-03:00`).toISOString(),
				monthStart: primeiro,
			};
		}

		if (view === "dia") {
			return {
				from: new Date(`${diaAtual}T00:00:00-03:00`).toISOString(),
				to: new Date(`${addDays(diaAtual, 1)}T00:00:00-03:00`).toISOString(),
				monthStart: `${diaAtual.slice(0, 8)}01`,
			};
		}

		return {
			from: new Date(`${inicioSemana}T00:00:00-03:00`).toISOString(),
			to: new Date(`${addDays(inicioSemana, 7)}T00:00:00-03:00`).toISOString(),
			monthStart: `${inicioSemana.slice(0, 8)}01`,
		};
	}, [view, diaAtual, inicioSemana]);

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
				? addDays(diaAtual, diasDelta * 30)
				: addDays(diaAtual, diasDelta);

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

	/**
	 * Período em texto, para o aviso de "nada agendado".
	 *
	 * O contrato do fallback (`AGENDA_VAZIA`) fala em "entre {de} e {até}" —
	 * o usuário precisa saber **onde** está vazio, não só que está vazio.
	 */
	const periodoEmTexto = useMemo(() => {
		if (view === "mes") return `em ${rotuloMes(periodo.monthStart)}`;
		if (view === "dia") return `em ${rotuloDia(diaAtual)}`;

		return `entre ${rotuloDia(inicioSemana)} e ${rotuloDia(addDays(inicioSemana, 6))}`;
	}, [view, diaAtual, inicioSemana, periodo.monthStart]);

	return (
		<div className="flex min-h-full flex-col">
			{/*
			 * Faixa de abertura — o bloco do board `Tela 07-A`: emblema,
			 * frase de apoio e a ação principal do módulo.
			 */}
			<div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-info-200 bg-info-50 px-5 py-3">
				<div className="min-w-0">
					<h1 className="text-[12px] font-bold tracking-wide text-info-700">
						📅 Agenda compartilhada do time
					</h1>
					<p className="mt-1 text-[11px] text-ink-muted">
						Reuniões e compromissos de toda a equipe — a cor do evento é a cor
						de quem é o dono.
					</p>
				</div>
				<Button
					variant="primary"
					size="sm"
					className="font-bold shadow-xs"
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
			<div className="mb-3 flex items-center gap-2 rounded-md border border-info-200 bg-info-50 px-3 py-1.5">
				<p className="text-[11px] font-semibold text-info-700">
					💡 Clique em qualquer evento para abrir a ficha do lead. A grade do
					dia e da semana trabalha em intervalos de 30 minutos.
				</p>
			</div>

			{/*
			 * Barra de ferramentas: navegação do período à esquerda, troca de
			 * visão e rótulo do período à direita.
			 */}
			<div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2">
				<div className="flex items-center gap-2">
					<Button size="sm" variant="outline" onClick={() => mover(-1)}>
						‹
					</Button>
					<Button
						size="sm"
						variant="outline"
						onClick={() => void navigate({ search: { view, date: hoje() } })}
					>
						Hoje
					</Button>
					<Button size="sm" variant="outline" onClick={() => mover(1)}>
						›
					</Button>
				</div>

				<div className="flex flex-wrap items-center gap-4">
					<div className="flex overflow-hidden rounded-md bg-ink-soft p-0.5">
						{(["mes", "semana", "dia"] as const).map((opcao) => (
							<button
								key={opcao}
								type="button"
								className={`rounded-sm px-3 py-1.5 text-[11px] font-bold transition-colors ${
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
					<span className="text-[12px] font-semibold text-ink-strong">
						{titulo}
					</span>
				</div>
			</div>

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

			{/*
			 * O estado vazio é um **aviso em cima** da grade, não a grade
			 * substituta: um período sem reunião ainda é um calendário — o
			 * usuário vê a linha do tempo (a coluna de horários), escolhe um
			 * horário e marca o evento sem passar pelo botão.
			 *
			 * O aviso **não** repete o botão: a ação de criar já está no
			 * cabeçalho da tela ("+ Novo evento"), e dois botões iguais na
			 * mesma tela confundem.
			 */}
			{events.isSuccess && visiveis.length === 0 ? (
				<Card className="mb-3 p-4">
					<p className="text-[13px] font-bold text-ink-strong">
						Nada agendado neste período
					</p>
					<p className="mt-1 text-[12px] text-ink-muted">
						Nenhuma reunião marcada {periodoEmTexto}. Crie um evento para
						reservar o horário — ou clique numa faixa da grade.
					</p>
				</Card>
			) : null}

			{events.isSuccess ? (
				view === "mes" ? (
					<AgendaMonth
						monthStart={periodo.monthStart}
						events={eventsComDia}
						onEventClick={(event) => {
							setSelected(event);
							setDialogOpen(true);
						}}
					/>
				) : (
					<AgendaGrid
						events={visiveis}
						days={dias}
						showNow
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
				Cor do evento = cor do dono · grade em intervalos de 30 minutos · hoje:{" "}
				{rotuloDia(hoje())}
			</p>
			<p className="mt-1 text-[11px] text-ink-subtle">
				Você vê a agenda de toda a equipe. Só o dono do evento (ou o
				Administrador) pode alterá-lo.
				{session.operationalRole === "ADMIN"
					? " Você está como Administrador."
					: ""}
			</p>
		</div>
	);
}
