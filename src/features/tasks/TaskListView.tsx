import { type FormEvent, useState } from "react";
import { Button } from "#/components/ui/Button";
import { Card } from "#/components/ui/Card";
import { TextInput } from "#/components/ui/Field";
import { ApiError } from "#/lib/api";
import { useCreateTask } from "./api";
import {
	formatarDataCurta,
	PRIORITY_CLASS,
	PRIORITY_LABEL,
	type TaskBoard as TaskBoardData,
	tarefasVisiveis,
} from "./data";

export interface TaskListViewProps {
	pageId: string;
	board: TaskBoardData;
	/** Busca interna: filtra as tarefas já carregadas. */
	busca: string;
	/** Abre o painel da tarefa. */
	onOpenTask?: (taskId: string) => void;
}

const COLUNAS = "grid-cols-[minmax(0,1fr)_140px_110px_100px]";

/**
 * Visão Lista: o mesmo dado do quadro, agrupado por coluna.
 *
 * Cada grupo tem nome, responsável, vencimento e prioridade, e o "Adicionar
 * tarefa" no fim — como na referência do cliente.
 */
export function TaskListView({
	pageId,
	board,
	busca,
	onOpenTask,
}: TaskListViewProps) {
	const createTask = useCreateTask(pageId);
	const [recolhidos, setRecolhidos] = useState<Record<string, boolean>>({});
	const [adicionandoEm, setAdicionandoEm] = useState<string | null>(null);
	const [titulo, setTitulo] = useState("");
	const [falha, setFalha] = useState("");

	function adicionar(colunaId: string) {
		const limpo = titulo.trim();

		if (limpo === "") return;

		setFalha("");
		createTask.mutate(
			{ column_id: colunaId, title: limpo },
			{
				onSuccess: () => {
					setTitulo("");
					setAdicionandoEm(null);
				},
				onError: (erro: unknown) =>
					setFalha(
						erro instanceof ApiError
							? erro.message
							: "Não foi possível criar a tarefa.",
					),
			},
		);
	}

	function submit(event: FormEvent<HTMLFormElement>, colunaId: string) {
		event.preventDefault();
		adicionar(colunaId);
	}

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-2">
			{falha ? (
				<p role="alert" className="text-xs font-semibold text-brand-600">
					{falha}
				</p>
			) : null}

			<Card className="min-h-0 flex-1 overflow-auto p-0">
				<div
					className={`grid ${COLUNAS} gap-2 border-b border-line bg-canvas px-4 py-2 text-[11px] font-bold tracking-wide text-ink-muted uppercase`}
				>
					<span>Nome</span>
					<span>Responsável</span>
					<span>Vencimento</span>
					<span>Prioridade</span>
				</div>

				{board.columns.map((coluna) => {
					const recolhido = recolhidos[coluna.id] === true;
					const tarefas = tarefasVisiveis(coluna, busca, true);

					return (
						<section key={coluna.id} aria-label={`Lista ${coluna.name}`}>
							<header className="flex items-center gap-2 border-b border-line px-4 py-2">
								<button
									type="button"
									aria-expanded={!recolhido}
									aria-label={`${recolhido ? "Expandir" : "Recolher"} ${coluna.name}`}
									onClick={() =>
										setRecolhidos((atual) => ({
											...atual,
											[coluna.id]: !recolhido,
										}))
									}
									className="flex size-6 items-center justify-center rounded-md text-xs font-bold text-ink hover:bg-canvas"
								>
									{recolhido ? "▸" : "▾"}
								</button>
								<span className="text-[11px] font-black tracking-wider text-ink-strong uppercase">
									{coluna.name}
								</span>
								<span className="rounded-full bg-line px-2 py-0.5 text-[10px] font-bold text-ink">
									{coluna.tasks.length}
								</span>
							</header>

							{recolhido ? null : (
								<>
									{tarefas.map((tarefa) => (
										<div
											key={tarefa.id}
											className={`grid ${COLUNAS} items-center gap-2 border-b border-line/60 px-4 py-2 text-[12px]`}
										>
											<span className="flex min-w-0 items-center gap-2">
												<span
													aria-hidden
													className="size-4 shrink-0 rounded-full border border-line-strong"
												/>
												<button
													type="button"
													onClick={() => onOpenTask?.(tarefa.id)}
													aria-label={`Abrir ${tarefa.title}`}
													className="truncate text-left font-semibold text-ink-strong hover:underline"
												>
													{tarefa.title}
												</button>
											</span>
											<span className="truncate text-ink-muted">
												{tarefa.assignee?.name ?? "Sem responsável"}
											</span>
											<span className="text-ink-muted">
												{formatarDataCurta(tarefa.due_at) ?? "—"}
											</span>
											<span
												className={`font-semibold ${PRIORITY_CLASS[tarefa.priority]}`}
											>
												⚑ {PRIORITY_LABEL[tarefa.priority]}
											</span>
										</div>
									))}

									{adicionandoEm === coluna.id ? (
										<form
											onSubmit={(event) => submit(event, coluna.id)}
											className="flex items-center gap-2 border-b border-line/60 px-4 py-2"
										>
											<TextInput
												autoFocus
												value={titulo}
												onChange={(event) => setTitulo(event.target.value)}
												aria-label={`Nova tarefa em ${coluna.name}`}
												placeholder="Título da tarefa"
												maxLength={200}
											/>
											<Button type="submit">Adicionar</Button>
											<Button
												variant="outline"
												onClick={() => setAdicionandoEm(null)}
											>
												Cancelar
											</Button>
										</form>
									) : (
										<button
											type="button"
											onClick={() => {
												setTitulo("");
												setAdicionandoEm(coluna.id);
											}}
											className="flex w-full items-center gap-2 px-4 py-2 text-left text-[12px] font-semibold text-ink-muted hover:text-accent-500"
										>
											<span aria-hidden>+</span>
											<span>Adicionar tarefa</span>
										</button>
									)}
								</>
							)}
						</section>
					);
				})}
			</Card>
		</div>
	);
}
