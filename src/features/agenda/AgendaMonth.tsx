import type { AgendaEvent } from "./api";

export interface AgendaMonthProps {
	/** Primeiro dia do mês exibido, em `YYYY-MM-DD`. */
	monthStart: string;
	/** Eventos do mês, com o dia já calculado. */
	events: (AgendaEvent & { day: string })[];
	onEventClick?: (event: AgendaEvent) => void;
}

/**
 * Visão **mês** da agenda.
 *
 * Cada dia mostra até 3 eventos (com a cor do dono como ponto) e o resto
 * vira "+N" — a visão mês é de relance, o detalhe fica nas outras duas.
 */
export function AgendaMonth({
	monthStart,
	events,
	onEventClick,
}: AgendaMonthProps) {
	const primeiro = new Date(`${monthStart}T12:00:00Z`);
	const diasNoMes = new Date(
		Date.UTC(primeiro.getUTCFullYear(), primeiro.getUTCMonth() + 1, 0),
	).getUTCDate();
	const primeiroDiaSemana = primeiro.getUTCDay();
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
		<div className="overflow-hidden rounded-lg border border-line-strong bg-surface">
			<div className="grid grid-cols-7 border-b border-line bg-canvas">
				{["dom", "seg", "ter", "qua", "qui", "sex", "sáb"].map((dia) => (
					<div
						key={dia}
						className="px-2 py-2 text-center text-[11px] font-bold text-ink-muted"
					>
						{dia}
					</div>
				))}
			</div>

			<div className="grid grid-cols-7">
				{celulas.map(({ chave, dia }) => {
					const doDia = dia ? events.filter((event) => event.day === dia) : [];

					return (
						<div
							key={chave}
							className="min-h-[92px] border-b border-r border-line p-1.5 last:border-r-0"
						>
							{dia ? (
								<>
									<p className="text-[11px] font-bold text-ink-strong">
										{Number(dia.slice(-2))}
									</p>
									{doDia.slice(0, 3).map((event) => (
										<button
											key={event.id}
											type="button"
											onClick={() => onEventClick?.(event)}
											className="mt-0.5 flex w-full items-center gap-1 truncate text-left text-[10px] text-ink hover:underline"
										>
											<span
												aria-hidden="true"
												className="size-1.5 shrink-0 rounded-full"
												style={{ backgroundColor: event.owner.color_hex }}
											/>
											<span className="truncate">{event.title}</span>
										</button>
									))}
									{doDia.length > 3 ? (
										<p className="mt-0.5 text-[10px] text-ink-muted">
											+{doDia.length - 3}
										</p>
									) : null}
								</>
							) : null}
						</div>
					);
				})}
			</div>
		</div>
	);
}
