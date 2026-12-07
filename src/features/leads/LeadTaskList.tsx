import { useState } from "react";
import { Button } from "#/components/ui/Button";
import {
	useCompleteLeadTask,
	useLeadTasks,
} from "#/features/notifications/api";
import { LeadTaskDialog } from "./LeadTaskDialog";

export interface LeadTaskListProps {
	/** Lead dono da lista de tarefas. */
	leadId: string;
}

/** Prazo no fuso do produto (America/Sao_Paulo). */
function formatarPrazo(iso: string): string {
	return new Intl.DateTimeFormat("pt-BR", {
		timeZone: "America/Sao_Paulo",
		day: "2-digit",
		month: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
	}).format(new Date(iso));
}

/** Hoje, no fuso do produto — separa "vence hoje" de "venceu". */
function hoje(): string {
	return new Intl.DateTimeFormat("en-CA", {
		timeZone: "America/Sao_Paulo",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(new Date());
}

/**
 * Seção "Minhas tarefas" da ficha do lead (wireframe T7).
 *
 * A tarefa é uma **linha**, não um card: `✓` quando concluída (texto
 * apagado), `●` quando pendente. O prazo fica em `warning` quando vence hoje
 * e em `brand` quando já venceu.
 *
 * Lead sem tarefa mostra o convite para criar a primeira (AC-290).
 */
export function LeadTaskList({ leadId }: LeadTaskListProps) {
	const tarefas = useLeadTasks(leadId);
	const concluir = useCompleteLeadTask(leadId);
	const [dialogOpen, setDialogOpen] = useState(false);

	const lista = tarefas.data ?? [];
	const diaDeHoje = hoje();

	return (
		<section>
			<div className="flex flex-wrap items-center justify-between gap-2">
				<h3 className="text-xs font-bold tracking-wider text-ink-strong uppercase">
					🗓 Minhas tarefas ({lista.length})
				</h3>
				<Button size="sm" variant="outline" onClick={() => setDialogOpen(true)}>
					+ Nova tarefa
				</Button>
			</div>

			{tarefas.isPending ? (
				<p className="mt-3 text-xs text-ink-muted">Carregando as tarefas…</p>
			) : null}

			{tarefas.isError ? (
				<div className="mt-3 rounded-xl border border-brand-500 bg-brand-50 p-3">
					<p className="text-xs font-semibold text-brand-600">
						Não foi possível carregar as tarefas
					</p>
					<Button
						size="sm"
						variant="outline"
						className="mt-2"
						onClick={() => void tarefas.refetch()}
					>
						Tentar novamente
					</Button>
				</div>
			) : null}

			{tarefas.isSuccess && lista.length === 0 ? (
				<div className="mt-3 rounded-xl border border-dashed border-line-strong p-4 text-center">
					<p className="text-xs font-bold text-ink-strong">
						Nenhuma tarefa neste lead
					</p>
					<p className="mt-1 text-[11px] text-ink-muted">
						Crie um lembrete para não esquecer o próximo passo.
					</p>
					<Button
						size="sm"
						variant="primary"
						className="mt-3"
						onClick={() => setDialogOpen(true)}
					>
						Nova tarefa
					</Button>
				</div>
			) : null}

			{lista.length > 0 ? (
				<ul className="mt-3 grid gap-2">
					{lista.map((tarefa) => {
						const concluida = Boolean(tarefa.done_at);
						const vencida = !concluida && new Date(tarefa.due_at) < new Date();
						const venceHoje =
							!concluida &&
							!vencida &&
							new Intl.DateTimeFormat("en-CA", {
								timeZone: "America/Sao_Paulo",
								year: "numeric",
								month: "2-digit",
								day: "2-digit",
							}).format(new Date(tarefa.due_at)) === diaDeHoje;

						return (
							<li
								key={tarefa.id}
								className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2 gap-y-1.5 rounded-xl border border-line bg-canvas px-3 py-2.5 text-xs sm:flex sm:items-center sm:gap-2"
							>
								<span
									aria-hidden="true"
									className={concluida ? "text-ink-muted" : "text-brand-500"}
								>
									{concluida ? "✓" : "●"}
								</span>
								<span
									className={`min-w-0 flex-1 break-words sm:truncate ${
										concluida
											? "text-ink-muted line-through"
											: "font-semibold text-ink-strong"
									}`}
								>
									{tarefa.title}
								</span>
								<div className="col-span-2 flex flex-wrap items-center justify-between gap-2 pl-5 sm:contents">
									<span
										className={
											vencida
												? "font-semibold text-brand-500"
												: venceHoje
													? "font-semibold text-warning-500"
													: "text-ink-muted"
										}
									>
										{vencida ? "venceu" : "vence"}{" "}
										{formatarPrazo(tarefa.due_at)}
									</span>
									{concluida ? null : (
										<Button
											size="sm"
											variant="outline"
											disabled={concluir.isPending}
											onClick={() => concluir.mutate(tarefa.id)}
										>
											Concluir
										</Button>
									)}
								</div>
							</li>
						);
					})}
				</ul>
			) : null}

			<LeadTaskDialog
				open={dialogOpen}
				leadId={leadId}
				onClose={() => setDialogOpen(false)}
			/>
		</section>
	);
}
