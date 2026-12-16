import { type FormEvent, useEffect, useRef, useState } from "react";
import { Button } from "#/components/ui/Button";
import { ConfirmDialog } from "#/components/ui/ConfirmDialog";
import { Dialog } from "#/components/ui/Dialog";
import { Field, TextInput } from "#/components/ui/Field";
import { ProgressBar } from "#/components/ui/ProgressBar";
import { Tabs } from "#/components/ui/Tabs";
import { useToast } from "#/components/ui/Toast";
import { ApiError } from "#/lib/api";
import { useSession } from "#/lib/session";
import {
	useAddTaskParticipant,
	useCreateTaskComment,
	useCreateTaskPageLabel,
	useCreateTaskReminder,
	useCreateTaskSubtask,
	useDeleteTask,
	useDeleteTaskComment,
	useDeleteTaskPageLabel,
	useDeleteTaskReminder,
	useDeleteTaskSubtask,
	useLinkTaskLabel,
	useRegisterTaskView,
	useRemoveTaskParticipant,
	useReorderTaskSubtasks,
	useRestoreTask,
	useTaskDetail,
	useTaskPageLabels,
	useTaskPageMembers,
	useTaskReminders,
	useUnlinkTaskLabel,
	useUpdateTask,
	useUpdateTaskComment,
	useUpdateTaskPageLabel,
	useUpdateTaskSubtask,
} from "./api";
import {
	agruparComentariosPorData,
	dataHoraCurta,
	horaCurta,
	PRIORITY_LABEL,
	type TaskPriority,
} from "./data";
import { TaskLabelPicker } from "./TaskLabelPicker";

export interface TaskDrawerProps {
	/** Tarefa aberta; `null` fecha o painel. */
	taskId: string | null;
	pageId: string;
	onClose: () => void;
}

const PRIORIDADES: TaskPriority[] = ["BAIXA", "NORMAL", "ALTA", "URGENTE"];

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

/**
 * Painel da tarefa: lateral no desktop e folha de baixo no celular.
 *
 * Os campos salvam ao sair do campo; subtarefas, etiquetas, participantes e
 * comentários salvam na hora. O progresso das subtarefas é a mesma barra que
 * aparece no card.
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
	const restaurar = useRestoreTask(pageId);
	const toast = useToast();
	const adicionarParticipante = useAddTaskParticipant(id);
	const removerParticipante = useRemoveTaskParticipant(id);
	const criarSubtarefa = useCreateTaskSubtask(id, pageId);
	const atualizarSubtarefa = useUpdateTaskSubtask(id, pageId);
	const reordenar = useReorderTaskSubtasks(id);
	const excluirSubtarefa = useDeleteTaskSubtask(id, pageId);
	const vincularEtiqueta = useLinkTaskLabel(id, pageId);
	const desvincularEtiqueta = useUnlinkTaskLabel(id, pageId);
	const criarEtiqueta = useCreateTaskPageLabel(pageId);
	const atualizarEtiqueta = useUpdateTaskPageLabel(pageId, id);
	const excluirEtiqueta = useDeleteTaskPageLabel(pageId, id);
	const criarComentario = useCreateTaskComment(id);
	const atualizarComentario = useUpdateTaskComment(id);
	const excluirComentario = useDeleteTaskComment(id);
	const registrarVisualizacao = useRegisterTaskView(id);
	const lembretes = useTaskReminders(id, aberto);
	const criarLembrete = useCreateTaskReminder(id);
	const removerLembrete = useDeleteTaskReminder(id);
	const registrarRef = useRef(registrarVisualizacao.mutate);
	registrarRef.current = registrarVisualizacao.mutate;
	const visualizadoRef = useRef<string | null>(null);

	const [aba, setAba] = useState<"propriedades" | "subtarefas" | "comentarios">(
		"propriedades",
	);
	const [titulo, setTitulo] = useState("");
	const [descricao, setDescricao] = useState("");
	const [novaSubtarefa, setNovaSubtarefa] = useState("");
	const [novoParticipante, setNovoParticipante] = useState("");
	const [novoComentario, setNovoComentario] = useState("");
	const [novoLembrete, setNovoLembrete] = useState("");
	const [editando, setEditando] = useState<{
		id: string;
		texto: string;
	} | null>(null);
	const listaRef = useRef<HTMLDivElement>(null);
	const [falha, setFalha] = useState("");
	const [confirmandoExclusao, setConfirmandoExclusao] = useState(false);

	const tarefa = detalhe.data;

	// Chat: a conversa abre na última mensagem, como num mensageiro.
	useEffect(() => {
		if (aba !== "comentarios") return;

		const lista = listaRef.current;
		const ultima = tarefa?.comments.at(-1)?.id;

		if (lista && ultima !== undefined) lista.scrollTop = lista.scrollHeight;
	}, [aba, tarefa?.comments]);

	// Abrir o painel registra a visualização uma vez por abertura.
	useEffect(() => {
		if (!taskId || visualizadoRef.current === taskId) return;

		visualizadoRef.current = taskId;
		registrarRef.current();
	}, [taskId]);

	useEffect(() => {
		if (!tarefa) return;

		setTitulo(tarefa.title);
		setDescricao(tarefa.description ?? "");
		setNovoLembrete("");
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

	function adicionarLembrete(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();

		if (novoLembrete === "") return;

		const instante = new Date(novoLembrete);

		if (Number.isNaN(instante.getTime())) {
			setFalha("Informe uma data e uma hora válidas para o lembrete.");
			return;
		}

		setFalha("");
		criarLembrete.mutate(instante.toISOString(), {
			onSuccess: () => setNovoLembrete(""),
			onError: (erro: unknown) =>
				setFalha(mensagemDeErro(erro, "Não foi possível criar o lembrete.")),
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

	const idsParticipantes = new Set(
		(tarefa?.participants ?? []).map((participante) => participante.id),
	);
	const disponiveis = (membros.data ?? []).filter(
		(membro) => !idsParticipantes.has(membro.user_id),
	);
	const podeExcluir =
		session.operationalRole === "ADMIN" ||
		(tarefa?.created_by?.id !== undefined &&
			tarefa?.created_by?.id === session.userId);
	const grupos = agruparComentariosPorData(tarefa?.comments ?? []);

	function podeAlterarComentario(authorId: string | null): boolean {
		return session.operationalRole === "ADMIN" || authorId === session.userId;
	}

	function publicarComentario(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();

		const limpo = novoComentario.trim();

		if (limpo === "") return;

		setFalha("");
		criarComentario.mutate(limpo, {
			onSuccess: () => setNovoComentario(""),
			onError: (erro: unknown) =>
				setFalha(
					mensagemDeErro(erro, "Não foi possível publicar o comentário."),
				),
		});
	}

	function salvarEdicaoComentario(comentarioId: string) {
		const texto = (editando?.texto ?? "").trim();

		if (texto === "") return;

		setFalha("");
		atualizarComentario.mutate(
			{ id: comentarioId, content: texto },
			{
				onSuccess: () => setEditando(null),
				onError: (erro: unknown) =>
					setFalha(
						mensagemDeErro(erro, "Não foi possível editar o comentário."),
					),
			},
		);
	}

	function removerComentario(comentarioId: string) {
		setFalha("");
		excluirComentario.mutate(comentarioId, {
			onError: (erro: unknown) =>
				setFalha(
					mensagemDeErro(erro, "Não foi possível excluir o comentário."),
				),
		});
	}

	/** Confirma a exclusão: o painel fecha e o aviso oferece o "Desfazer". */
	function confirmarExclusao() {
		if (!tarefa) return;

		setFalha("");
		excluir.mutate(tarefa.id, {
			onSuccess: () => {
				setConfirmandoExclusao(false);
				onClose();
				toast.show({
					message: "Tarefa excluída.",
					action: {
						label: "Desfazer",
						onClick: () => restaurar.mutate(tarefa.id),
					},
				});
			},
			onError: (erro: unknown) => {
				setConfirmandoExclusao(false);
				setFalha(mensagemDeErro(erro, "Não foi possível excluir a tarefa."));
			},
		});
	}

	return (
		<>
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

						<section aria-label="Visto por" className="flex flex-col gap-1">
							<h3 className="text-[12px] font-bold text-ink-strong">
								Visto por
							</h3>
							{tarefa.views.length === 0 ? (
								<p className="text-xs text-ink-muted">
									Ninguém abriu esta tarefa ainda.
								</p>
							) : (
								<ul className="flex flex-wrap gap-2">
									{tarefa.views.map((visualizacao) => (
										<li
											key={visualizacao.user_id}
											className="flex items-center gap-2 rounded-full border border-line px-2.5 py-1 text-[11px]"
										>
											<span className="font-semibold text-ink-strong">
												{visualizacao.name}
											</span>
											<span className="text-ink-muted">
												{dataHoraCurta(visualizacao.last_viewed_at)}
											</span>
										</li>
									))}
								</ul>
							)}
						</section>

						<Tabs
							items={[
								{ value: "propriedades", label: "Propriedades" },
								{
									value: "subtarefas",
									label: `Subtarefas (${tarefa.subtasks.length})`,
								},
								{
									value: "comentarios",
									label: `Comentários (${tarefa.comments.length})`,
								},
							]}
							value={aba}
							onChange={setAba}
						/>

						{aba === "propriedades" ? (
							<>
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
														event.target.value === ""
															? null
															: event.target.value,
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

								<section
									aria-label="Participantes"
									className="flex flex-col gap-2"
								>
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
										<p className="text-xs text-ink-muted">
											Nenhum participante.
										</p>
									)}

									<div className="flex items-end gap-2">
										<label className="min-w-0 flex-1">
											<span className="sr-only">Adicionar participante</span>
											<select
												aria-label="Adicionar participante"
												value={novoParticipante}
												onChange={(event) =>
													setNovoParticipante(event.target.value)
												}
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

								<TaskLabelPicker
									pageLabels={etiquetas.data ?? []}
									selectedLabels={tarefa.labels}
									loading={etiquetas.isPending}
									userId={session.userId}
									pageId={pageId}
									creating={criarEtiqueta.isPending}
									updating={atualizarEtiqueta.isPending}
									onLink={(labelId) => {
										setFalha("");
										vincularEtiqueta.mutate(labelId, {
											onError: (erro: unknown) =>
												setFalha(
													mensagemDeErro(
														erro,
														"Não foi possível vincular o marcador.",
													),
												),
										});
									}}
									onUnlink={(labelId) => {
										setFalha("");
										desvincularEtiqueta.mutate(labelId, {
											onError: (erro: unknown) =>
												setFalha(
													mensagemDeErro(
														erro,
														"Não foi possível remover o marcador.",
													),
												),
										});
									}}
									onCreate={(input, callbacks) => {
										setFalha("");
										criarEtiqueta.mutate(input, {
											onSuccess: (criada) => callbacks?.onSuccess?.(criada),
											onError: (erro: unknown) =>
												setFalha(
													mensagemDeErro(
														erro,
														"Não foi possível criar o marcador.",
													),
												),
										});
									}}
									onUpdate={(input, callbacks) => {
										setFalha("");
										atualizarEtiqueta.mutate(input, {
											onSuccess: () => callbacks?.onSuccess?.(),
											onError: (erro: unknown) =>
												setFalha(
													mensagemDeErro(
														erro,
														"Não foi possível atualizar o marcador.",
													),
												),
										});
									}}
									onDelete={(labelId, callbacks) => {
										setFalha("");
										excluirEtiqueta.mutate(labelId, {
											onSuccess: () => callbacks?.onSuccess?.(),
											onError: (erro: unknown) =>
												setFalha(
													mensagemDeErro(
														erro,
														"Não foi possível excluir o marcador.",
													),
												),
										});
									}}
								/>

								<section aria-label="Lembretes" className="flex flex-col gap-2">
									<h3 className="text-[12px] font-bold text-ink-strong">
										Lembretes
									</h3>
									<p className="text-xs text-ink-muted">
										Sem notificação por padrão: o aviso só dispara se você criar
										um lembrete.
									</p>

									<ul className="flex flex-col gap-1">
										{(lembretes.data ?? []).map((lembrete) => (
											<li
												key={lembrete.id}
												className="flex items-center justify-between gap-2 text-xs"
											>
												<span className="font-semibold text-ink-strong">
													{dataHoraCurta(lembrete.remind_at)}
													{lembrete.sent_at ? " · enviado" : ""}
												</span>
												<button
													type="button"
													aria-label={`Remover lembrete de ${dataHoraCurta(lembrete.remind_at)}`}
													disabled={removerLembrete.isPending}
													onClick={() => {
														setFalha("");
														removerLembrete.mutate(lembrete.id, {
															onError: (erro: unknown) =>
																setFalha(
																	mensagemDeErro(
																		erro,
																		"Não foi possível remover o lembrete.",
																	),
																),
														});
													}}
													className="text-xs font-semibold text-ink-muted hover:text-brand-600"
												>
													Remover
												</button>
											</li>
										))}
										{(lembretes.data ?? []).length === 0 ? (
											<li className="text-xs text-ink-muted">
												Nenhum lembrete.
											</li>
										) : null}
									</ul>

									<form
										onSubmit={adicionarLembrete}
										className="flex items-end gap-2"
									>
										<div className="min-w-0 flex-1">
											<label htmlFor="novo-lembrete" className="sr-only">
												Novo lembrete
											</label>
											<TextInput
												id="novo-lembrete"
												type="datetime-local"
												value={novoLembrete}
												onChange={(event) =>
													setNovoLembrete(event.target.value)
												}
												aria-label="Novo lembrete"
											/>
										</div>
										<Button type="submit" disabled={criarLembrete.isPending}>
											Adicionar lembrete
										</Button>
									</form>
								</section>

								{podeExcluir ? (
									<div className="border-t border-line pt-3">
										<Button
											variant="outline"
											disabled={excluir.isPending}
											onClick={() => setConfirmandoExclusao(true)}
										>
											Excluir tarefa
										</Button>
									</div>
								) : null}
							</>
						) : null}

						{aba === "subtarefas" ? (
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
										<li className="text-xs text-ink-muted">
											Nenhuma subtarefa.
										</li>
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
						) : null}

						{aba === "comentarios" ? (
							<section aria-label="Comentários" className="flex flex-col gap-3">
								<div
									ref={listaRef}
									className="flex max-h-[380px] flex-col gap-3 overflow-y-auto pr-1"
								>
									{grupos.length === 0 ? (
										<p className="py-4 text-center text-xs text-ink-muted">
											Nenhum comentário ainda. Comece a conversa.
										</p>
									) : null}

									{grupos.map((grupo) => (
										<div key={grupo.data} className="flex flex-col gap-2">
											<h3 className="text-center text-[11px] font-bold tracking-wider text-ink-muted uppercase">
												{grupo.data}
											</h3>

											{grupo.comentarios.map((comentario) => {
												const emEdicao = editando?.id === comentario.id;
												const meu = comentario.author_id === session.userId;

												return (
													<div
														key={comentario.id}
														className={`flex max-w-[85%] flex-col gap-1 ${
															meu ? "self-end" : "self-start"
														}`}
													>
														<div
															className={`flex flex-wrap items-center gap-2 text-[11px] text-ink-muted ${
																meu ? "justify-end" : ""
															}`}
														>
															<span className="font-bold text-ink-strong">
																{comentario.author_name}
															</span>
															<span>{horaCurta(comentario.created_at)}</span>
															{comentario.updated_at !==
															comentario.created_at ? (
																<span>editado</span>
															) : null}
														</div>

														{emEdicao ? (
															<div className="flex flex-col gap-2">
																<textarea
																	aria-label={`Editar comentário de ${comentario.author_name}`}
																	value={editando?.texto ?? ""}
																	onChange={(event) =>
																		setEditando({
																			id: comentario.id,
																			texto: event.target.value,
																		})
																	}
																	rows={3}
																	maxLength={1000}
																	className="w-full rounded-md border border-line-strong bg-canvas px-3 py-2 text-[13px] text-ink-strong outline-none focus:border-accent-500"
																/>
																<div className="flex gap-2">
																	<Button
																		onClick={() =>
																			salvarEdicaoComentario(comentario.id)
																		}
																	>
																		Salvar
																	</Button>
																	<Button
																		variant="outline"
																		onClick={() => setEditando(null)}
																	>
																		Cancelar
																	</Button>
																</div>
															</div>
														) : (
															<p
																className={`rounded-2xl px-3 py-2 text-[13px] ${
																	meu
																		? "bg-accent-500 text-white"
																		: "border border-line bg-surface text-ink"
																}`}
															>
																{comentario.content}
															</p>
														)}

														{podeAlterarComentario(comentario.author_id) &&
														!emEdicao ? (
															<div
																className={`flex gap-3 ${meu ? "justify-end" : ""}`}
															>
																<button
																	type="button"
																	onClick={() =>
																		setEditando({
																			id: comentario.id,
																			texto: comentario.content,
																		})
																	}
																	className="text-[11px] font-semibold text-ink-muted hover:text-ink-strong"
																>
																	Editar
																</button>
																<button
																	type="button"
																	aria-label={`Excluir comentário de ${comentario.author_name}`}
																	onClick={() =>
																		removerComentario(comentario.id)
																	}
																	className="text-[11px] font-semibold text-ink-muted hover:text-brand-600"
																>
																	Excluir
																</button>
															</div>
														) : null}
													</div>
												);
											})}
										</div>
									))}
								</div>

								<form
									onSubmit={publicarComentario}
									className="flex items-end gap-2 border-t border-line pt-3"
								>
									<div className="min-w-0 flex-1">
										<label htmlFor="novo-comentario" className="sr-only">
											Novo comentário
										</label>
										<textarea
											id="novo-comentario"
											aria-label="Novo comentário"
											value={novoComentario}
											onChange={(event) =>
												setNovoComentario(event.target.value)
											}
											onKeyDown={(event) => {
												// Enter envia; Shift+Enter quebra a linha — o padrão de um chat.
												if (event.key === "Enter" && !event.shiftKey) {
													event.preventDefault();
													event.currentTarget.form?.requestSubmit();
												}
											}}
											rows={2}
											maxLength={1000}
											placeholder="Escreva uma mensagem"
											className="w-full rounded-md border border-line-strong bg-canvas px-3 py-2 text-[13px] text-ink-strong outline-none focus:border-accent-500"
										/>
									</div>
									<Button
										type="submit"
										disabled={
											novoComentario.trim() === "" || criarComentario.isPending
										}
									>
										Comentar
									</Button>
								</form>
							</section>
						) : null}
					</div>
				) : null}
			</Dialog>

			<ConfirmDialog
				open={confirmandoExclusao && aberto}
				title="Excluir tarefa"
				description="A tarefa sai do quadro com as subtarefas, os comentários, as etiquetas, os participantes e os lembretes. Você pode desfazer logo depois."
				confirmLabel="Excluir tarefa"
				pending={excluir.isPending}
				onConfirm={confirmarExclusao}
				onClose={() => setConfirmandoExclusao(false)}
			/>
		</>
	);
}
