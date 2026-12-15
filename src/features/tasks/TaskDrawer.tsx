import { type FormEvent, useEffect, useState } from "react";
import { Button } from "#/components/ui/Button";
import { Dialog } from "#/components/ui/Dialog";
import { Field, TextInput } from "#/components/ui/Field";
import { ProgressBar } from "#/components/ui/ProgressBar";
import { ApiError } from "#/lib/api";
import { useSession } from "#/lib/session";
import {
	useAddTaskParticipant,
	useCreateTaskPageLabel,
	useCreateTaskSubtask,
	useDeleteTask,
	useDeleteTaskPageLabel,
	useDeleteTaskSubtask,
	useLinkTaskLabel,
	useRemoveTaskParticipant,
	useReorderTaskSubtasks,
	useTaskDetail,
	useTaskPageLabels,
	useTaskPageMembers,
	useUnlinkTaskLabel,
	useUpdateTask,
	useUpdateTaskSubtask,
} from "./api";
import { PRIORITY_LABEL, type TaskPriority } from "./data";

export interface TaskDrawerProps {
	/** Tarefa aberta; `null` fecha o painel. */
	taskId: string | null;
	pageId: string;
	onClose: () => void;
}

const PRIORIDADES: TaskPriority[] = ["BAIXA", "NORMAL", "ALTA", "URGENTE"];

const CORES = [
	"#ef4444",
	"#f97316",
	"#eab308",
	"#10b981",
	"#2563eb",
	"#7c3aed",
	"#64748b",
];

function mensagemDeErro(erro: unknown, padrao: string): string {
	return erro instanceof ApiError ? erro.message : padrao;
}

/** Data do input (`YYYY-MM-DD`) → instante em UTC ao meio-dia, sem pular dia. */
function dataParaIso(valor: string): string | null {
	return valor === "" ? null : new Date(`${valor}T12:00:00.000Z`).toISOString();
}

function isoParaData(iso: string | null): string {
	return iso ? iso.slice(0, 10) : "";
}

function dataHoraCurta(iso: string): string {
	const data = new Date(iso);

	if (Number.isNaN(data.getTime())) return "";

	return data.toLocaleString("pt-BR", {
		day: "2-digit",
		month: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		timeZone: "America/Sao_Paulo",
	});
}

/**
 * Painel da tarefa: lateral no desktop e folha de baixo no celular.
 *
 * Os campos salvam ao sair do campo; subtarefas, etiquetas e participantes
 * salvam na hora. O progresso das subtarefas é a mesma barra que aparece no
 * card.
 */
export function TaskDrawer({ taskId, pageId, onClose }: TaskDrawerProps) {
	const session = useSession();
	const detalhe = useTaskDetail(taskId);
	const membros = useTaskPageMembers(pageId, taskId !== null);
	const etiquetas = useTaskPageLabels(pageId, taskId !== null);
	const aberto = taskId !== null;
	const id = taskId ?? "";

	const atualizar = useUpdateTask(pageId, id);
	const excluir = useDeleteTask(pageId);
	const adicionarParticipante = useAddTaskParticipant(id);
	const removerParticipante = useRemoveTaskParticipant(id);
	const criarSubtarefa = useCreateTaskSubtask(id, pageId);
	const atualizarSubtarefa = useUpdateTaskSubtask(id, pageId);
	const reordenar = useReorderTaskSubtasks(id);
	const excluirSubtarefa = useDeleteTaskSubtask(id, pageId);
	const vincularEtiqueta = useLinkTaskLabel(id, pageId);
	const desvincularEtiqueta = useUnlinkTaskLabel(id, pageId);
	const criarEtiqueta = useCreateTaskPageLabel(pageId);
	const excluirEtiqueta = useDeleteTaskPageLabel(pageId);

	const [titulo, setTitulo] = useState("");
	const [descricao, setDescricao] = useState("");
	const [novaSubtarefa, setNovaSubtarefa] = useState("");
	const [novoParticipante, setNovoParticipante] = useState("");
	const [novaEtiqueta, setNovaEtiqueta] = useState("");
	const [corEtiqueta, setCorEtiqueta] = useState(CORES[0]);
	const [falha, setFalha] = useState("");

	const tarefa = detalhe.data;

	useEffect(() => {
		if (!tarefa) return;

		setTitulo(tarefa.title);
		setDescricao(tarefa.description ?? "");
		setFalha("");
	}, [tarefa]);

	function salvar(campos: Parameters<typeof atualizar.mutate>[0]) {
		setFalha("");
		atualizar.mutate(campos, {
			onError: (erro: unknown) =>
				setFalha(mensagemDeErro(erro, "Não foi possível salvar a alteração.")),
		});
	}

	function adicionarSubtarefa(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();

		const limpo = novaSubtarefa.trim();

		if (limpo === "") return;

		setFalha("");
		criarSubtarefa.mutate(limpo, {
			onSuccess: () => setNovaSubtarefa(""),
			onError: (erro: unknown) =>
				setFalha(mensagemDeErro(erro, "Não foi possível criar a subtarefa.")),
		});
	}

	function moverSubtarefa(indice: number, direcao: -1 | 1) {
		if (!tarefa) return;

		const destino = indice + direcao;

		if (destino < 0 || destino >= tarefa.subtasks.length) return;

		const ordem = [...tarefa.subtasks];
		const [movida] = ordem.splice(indice, 1);
		ordem.splice(destino, 0, movida);

		setFalha("");
		reordenar.mutate(
			ordem.map((subtarefa) => subtarefa.id),
			{
				onError: (erro: unknown) =>
					setFalha(
						mensagemDeErro(erro, "Não foi possível reordenar as subtarefas."),
					),
			},
		);
	}

	function criarNovaEtiqueta(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();

		const limpo = novaEtiqueta.trim();

		if (limpo === "") return;

		setFalha("");
		criarEtiqueta.mutate(
			{ name: limpo, color_hex: corEtiqueta },
			{
				onSuccess: () => setNovaEtiqueta(""),
				onError: (erro: unknown) =>
					setFalha(mensagemDeErro(erro, "Não foi possível criar a etiqueta.")),
			},
		);
	}

	const idsParticipantes = new Set(
		(tarefa?.participants ?? []).map((participante) => participante.id),
	);
	const idsEtiquetas = new Set((tarefa?.labels ?? []).map((item) => item.id));
	const disponiveis = (membros.data ?? []).filter(
		(membro) => !idsParticipantes.has(membro.user_id),
	);
	const podeExcluir =
		session.operationalRole === "ADMIN" ||
		(tarefa?.created_by?.id !== undefined &&
			tarefa?.created_by?.id === session.userId);

	return (
		<Dialog
			open={aberto}
			variant="sheet"
			title={tarefa?.title ?? "Tarefa"}
			description={
				tarefa?.created_by
					? `Criada por ${tarefa.created_by.name} em ${dataHoraCurta(tarefa.created_at)}`
					: undefined
			}
			onClose={onClose}
		>
			{detalhe.isPending ? (
				<p className="text-sm text-ink-muted">Carregando a tarefa…</p>
			) : null}

			{detalhe.isError ? (
				<p className="text-sm text-ink-muted">
					Não foi possível carregar esta tarefa.
				</p>
			) : null}

			{tarefa ? (
				<div className="flex flex-col gap-5">
					{falha ? (
						<p role="alert" className="text-xs font-semibold text-brand-600">
							{falha}
						</p>
					) : null}

					<Field label="Título">
						<TextInput
							value={titulo}
							onChange={(event) => setTitulo(event.target.value)}
							onBlur={() => {
								const limpo = titulo.trim();

								if (limpo !== "" && limpo !== tarefa.title) {
									salvar({ title: limpo });
								}
							}}
							maxLength={200}
						/>
					</Field>

					<label className="block">
						<span className="mb-1.5 block text-[12px] font-bold text-ink-strong">
							Descrição
						</span>
						<textarea
							value={descricao}
							onChange={(event) => setDescricao(event.target.value)}
							onBlur={() => {
								if (descricao !== (tarefa.description ?? "")) {
									salvar({ description: descricao });
								}
							}}
							rows={4}
							maxLength={2000}
							className="w-full rounded-md border border-line-strong bg-canvas px-4 py-2 text-[13px] font-semibold text-ink-strong outline-none transition-colors focus:border-accent-500"
						/>
					</label>

					<div className="grid gap-3 sm:grid-cols-3">
						<label className="block">
							<span className="mb-1.5 block text-[12px] font-bold text-ink-strong">
								Responsável
							</span>
							<select
								aria-label="Responsável"
								value={tarefa.assignee?.id ?? ""}
								onChange={(event) =>
									salvar({
										assignee_id:
											event.target.value === "" ? null : event.target.value,
									})
								}
								className="h-11 w-full rounded-md border border-line-strong bg-canvas px-3 text-[13px] font-semibold text-ink-strong"
							>
								<option value="">Sem responsável</option>
								{(membros.data ?? []).map((membro) => (
									<option key={membro.user_id} value={membro.user_id}>
										{membro.name}
									</option>
								))}
							</select>
						</label>

						<label className="block">
							<span className="mb-1.5 block text-[12px] font-bold text-ink-strong">
								Prioridade
							</span>
							<select
								aria-label="Prioridade"
								value={tarefa.priority}
								onChange={(event) =>
									salvar({ priority: event.target.value as TaskPriority })
								}
								className="h-11 w-full rounded-md border border-line-strong bg-canvas px-3 text-[13px] font-semibold text-ink-strong"
							>
								{PRIORIDADES.map((prioridade) => (
									<option key={prioridade} value={prioridade}>
										{PRIORITY_LABEL[prioridade]}
									</option>
								))}
							</select>
						</label>

						<label className="block">
							<span className="mb-1.5 block text-[12px] font-bold text-ink-strong">
								Vencimento
							</span>
							<input
								type="date"
								aria-label="Vencimento"
								value={isoParaData(tarefa.due_at)}
								onChange={(event) =>
									salvar({ due_at: dataParaIso(event.target.value) })
								}
								className="h-11 w-full rounded-md border border-line-strong bg-canvas px-3 text-[13px] font-semibold text-ink-strong"
							/>
						</label>
					</div>

					<section aria-label="Participantes" className="flex flex-col gap-2">
						<h3 className="text-[12px] font-bold text-ink-strong">
							Participantes
						</h3>

						{tarefa.participants.length > 0 ? (
							<ul className="flex flex-wrap gap-2">
								{tarefa.participants.map((participante) => (
									<li
										key={participante.id}
										className="flex items-center gap-2 rounded-full border border-line px-3 py-1 text-[12px] font-semibold text-ink"
									>
										<span>{participante.name}</span>
										<button
											type="button"
											aria-label={`Remover ${participante.name} da tarefa`}
											onClick={() => {
												setFalha("");
												removerParticipante.mutate(participante.id, {
													onError: (erro: unknown) =>
														setFalha(
															mensagemDeErro(
																erro,
																"Não foi possível remover o participante.",
															),
														),
												});
											}}
											className="text-ink-muted hover:text-brand-600"
										>
											×
										</button>
									</li>
								))}
							</ul>
						) : (
							<p className="text-xs text-ink-muted">Nenhum participante.</p>
						)}

						<div className="flex items-end gap-2">
							<label className="min-w-0 flex-1">
								<span className="sr-only">Adicionar participante</span>
								<select
									aria-label="Adicionar participante"
									value={novoParticipante}
									onChange={(event) => setNovoParticipante(event.target.value)}
									className="h-11 w-full rounded-md border border-line-strong bg-canvas px-3 text-[13px] font-semibold text-ink-strong"
								>
									<option value="">Adicionar participante…</option>
									{disponiveis.map((membro) => (
										<option key={membro.user_id} value={membro.user_id}>
											{membro.name}
										</option>
									))}
								</select>
							</label>
							<Button
								disabled={novoParticipante === ""}
								onClick={() => {
									setFalha("");
									adicionarParticipante.mutate(novoParticipante, {
										onSuccess: () => setNovoParticipante(""),
										onError: (erro: unknown) =>
											setFalha(
												mensagemDeErro(
													erro,
													"Não foi possível adicionar o participante.",
												),
											),
									});
								}}
							>
								Adicionar
							</Button>
						</div>
					</section>

					<section aria-label="Etiquetas" className="flex flex-col gap-2">
						<h3 className="text-[12px] font-bold text-ink-strong">Etiquetas</h3>

						<ul className="flex flex-col gap-1">
							{(etiquetas.data ?? []).map((etiqueta) => {
								const vinculada = idsEtiquetas.has(etiqueta.id);

								return (
									<li
										key={etiqueta.id}
										className="flex items-center gap-2 rounded-md border border-line px-3 py-2"
									>
										<input
											type="checkbox"
											aria-label={`Etiqueta ${etiqueta.name}`}
											checked={vinculada}
											onChange={(event) => {
												setFalha("");
												const acao = event.target.checked
													? vincularEtiqueta
													: desvincularEtiqueta;

												acao.mutate(etiqueta.id, {
													onError: (erro: unknown) =>
														setFalha(
															mensagemDeErro(
																erro,
																"Não foi possível mudar a etiqueta.",
															),
														),
												});
											}}
										/>
										<span
											className="rounded-sm px-1.5 py-0.5 text-[11px] font-bold"
											style={{
												backgroundColor: `${etiqueta.color_hex}22`,
												color: etiqueta.color_hex,
											}}
										>
											{etiqueta.name}
										</span>
										<button
											type="button"
											aria-label={`Excluir etiqueta ${etiqueta.name}`}
											onClick={() => {
												setFalha("");
												excluirEtiqueta.mutate(etiqueta.id, {
													onError: (erro: unknown) =>
														setFalha(
															mensagemDeErro(
																erro,
																"Não foi possível excluir a etiqueta.",
															),
														),
												});
											}}
											className="ml-auto text-xs font-semibold text-ink-muted hover:text-brand-600"
										>
											Excluir
										</button>
									</li>
								);
							})}
							{etiquetas.isSuccess && (etiquetas.data ?? []).length === 0 ? (
								<li className="text-xs text-ink-muted">
									Nenhuma etiqueta nesta página.
								</li>
							) : null}
						</ul>

						<form onSubmit={criarNovaEtiqueta} className="flex items-end gap-2">
							<div className="min-w-0 flex-1">
								<label htmlFor="nova-etiqueta" className="sr-only">
									Nova etiqueta
								</label>
								<TextInput
									id="nova-etiqueta"
									value={novaEtiqueta}
									onChange={(event) => setNovaEtiqueta(event.target.value)}
									aria-label="Nova etiqueta"
									placeholder="Criar um novo marcador"
									maxLength={40}
								/>
							</div>
							<label className="block">
								<span className="sr-only">Cor da etiqueta</span>
								<select
									aria-label="Cor da etiqueta"
									value={corEtiqueta}
									onChange={(event) => setCorEtiqueta(event.target.value)}
									className="h-11 rounded-md border border-line-strong bg-canvas px-2 text-[13px] font-semibold text-ink-strong"
								>
									{CORES.map((cor) => (
										<option key={cor} value={cor}>
											{cor}
										</option>
									))}
								</select>
							</label>
							<Button type="submit">Criar etiqueta</Button>
						</form>
					</section>

					<section aria-label="Subtarefas" className="flex flex-col gap-2">
						<h3 className="text-[12px] font-bold text-ink-strong">
							Subtarefas
						</h3>

						{tarefa.subtasks_total > 0 ? (
							<div>
								<ProgressBar
									value={tarefa.subtasks_done}
									max={tarefa.subtasks_total}
									label={`${tarefa.subtasks_done} de ${tarefa.subtasks_total} subtarefas concluídas`}
								/>
								<p className="mt-1 text-[11px] font-semibold text-ink-muted">
									{tarefa.subtasks_done}/{tarefa.subtasks_total} concluídas
								</p>
							</div>
						) : null}

						<ul className="flex flex-col gap-1">
							{tarefa.subtasks.map((subtarefa, indice) => (
								<li
									key={subtarefa.id}
									className="flex items-center gap-2 rounded-md border border-line px-3 py-2"
								>
									<input
										type="checkbox"
										aria-label={`Concluir ${subtarefa.title}`}
										checked={subtarefa.completed}
										onChange={(event) => {
											setFalha("");
											atualizarSubtarefa.mutate(
												{
													id: subtarefa.id,
													completed: event.target.checked,
												},
												{
													onError: (erro: unknown) =>
														setFalha(
															mensagemDeErro(
																erro,
																"Não foi possível concluir a subtarefa.",
															),
														),
												},
											);
										}}
									/>
									<span
										className={`min-w-0 flex-1 truncate text-[13px] ${
											subtarefa.completed
												? "text-ink-muted line-through"
												: "font-semibold text-ink-strong"
										}`}
									>
										{subtarefa.title}
									</span>
									<button
										type="button"
										aria-label={`Subir ${subtarefa.title}`}
										disabled={indice === 0}
										onClick={() => moverSubtarefa(indice, -1)}
										className="text-xs font-bold text-ink-muted hover:text-ink-strong disabled:opacity-30"
									>
										↑
									</button>
									<button
										type="button"
										aria-label={`Descer ${subtarefa.title}`}
										disabled={indice === tarefa.subtasks.length - 1}
										onClick={() => moverSubtarefa(indice, 1)}
										className="text-xs font-bold text-ink-muted hover:text-ink-strong disabled:opacity-30"
									>
										↓
									</button>
									<button
										type="button"
										aria-label={`Excluir ${subtarefa.title}`}
										onClick={() => {
											setFalha("");
											excluirSubtarefa.mutate(subtarefa.id, {
												onError: (erro: unknown) =>
													setFalha(
														mensagemDeErro(
															erro,
															"Não foi possível excluir a subtarefa.",
														),
													),
											});
										}}
										className="text-xs font-semibold text-ink-muted hover:text-brand-600"
									>
										Excluir
									</button>
								</li>
							))}
							{tarefa.subtasks.length === 0 ? (
								<li className="text-xs text-ink-muted">Nenhuma subtarefa.</li>
							) : null}
						</ul>

						<form
							onSubmit={adicionarSubtarefa}
							className="flex items-end gap-2"
						>
							<div className="min-w-0 flex-1">
								<label htmlFor="nova-subtarefa" className="sr-only">
									Nova subtarefa
								</label>
								<TextInput
									id="nova-subtarefa"
									value={novaSubtarefa}
									onChange={(event) => setNovaSubtarefa(event.target.value)}
									aria-label="Nova subtarefa"
									placeholder="Nova subtarefa"
									maxLength={200}
								/>
							</div>
							<Button type="submit">Adicionar subtarefa</Button>
						</form>
					</section>

					{podeExcluir ? (
						<div className="border-t border-line pt-3">
							<Button
								variant="outline"
								disabled={excluir.isPending}
								onClick={() => {
									setFalha("");
									excluir.mutate(tarefa.id, {
										onSuccess: () => onClose(),
										onError: (erro: unknown) =>
											setFalha(
												mensagemDeErro(
													erro,
													"Não foi possível excluir a tarefa.",
												),
											),
									});
								}}
							>
								Excluir tarefa
							</Button>
						</div>
					) : null}
				</div>
			) : null}
		</Dialog>
	);
}
