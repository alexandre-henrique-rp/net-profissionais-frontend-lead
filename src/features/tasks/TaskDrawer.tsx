import { type FormEvent, useEffect, useRef, useState } from "react";
import { Avatar } from "#/components/ui/Avatar";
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
	downloadTaskAttachment,
	useAddTaskParticipant,
	useCreateTaskComment,
	useCreateTaskPageLabel,
	useCreateTaskReminder,
	useCreateTaskSubtask,
	useDeleteTask,
	useDeleteTaskAttachment,
	useDeleteTaskComment,
	useDeleteTaskPageLabel,
	useDeleteTaskReminder,
	useDeleteTaskSubtask,
	useLinkTaskLabel,
	useMarkTaskCommentsViewed,
	useRegisterTaskView,
	useRemoveTaskParticipant,
	useReorderTaskSubtasks,
	useRestoreTask,
	useTaskDetail,
	useTaskPageLabels,
	useTaskPageMembers,
	useTaskReminders,
	useToggleTaskCompleted,
	useUnlinkTaskLabel,
	useUpdateTask,
	useUpdateTaskComment,
	useUpdateTaskPageLabel,
	useUpdateTaskSubtask,
	useUploadTaskAttachment,
} from "./api";
import { dataHoraCurta, PRIORITY_LABEL, type TaskPriority } from "./data";
import { TaskAttachmentsTab } from "./TaskAttachmentsTab";
import { TaskCommentChat } from "./TaskCommentChat";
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
	const toggleCompleted = useToggleTaskCompleted(pageId);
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
	const marcarComentariosVistos = useMarkTaskCommentsViewed(id);
	const registrarVisualizacao = useRegisterTaskView(id);
	const lembretes = useTaskReminders(id, aberto);
	const criarLembrete = useCreateTaskReminder(id);
	const removerLembrete = useDeleteTaskReminder(id);
	const enviarAnexo = useUploadTaskAttachment(id, pageId);
	const excluirAnexo = useDeleteTaskAttachment(id, pageId);
	const registrarRef = useRef(registrarVisualizacao.mutate);
	registrarRef.current = registrarVisualizacao.mutate;
	const visualizadoRef = useRef<string | null>(null);

	const [aba, setAba] = useState<
		"propriedades" | "subtarefas" | "comentarios" | "arquivos"
	>("propriedades");
	const [titulo, setTitulo] = useState("");
	const [descricao, setDescricao] = useState("");
	const [novaSubtarefa, setNovaSubtarefa] = useState("");
	const [editandoSubtarefaId, setEditandoSubtarefaId] = useState<string | null>(
		null,
	);
	const [tituloSubtarefaEdit, setTituloSubtarefaEdit] = useState("");
	const [novoLembrete, setNovoLembrete] = useState("");
	const [falha, setFalha] = useState("");
	const [confirmandoExclusao, setConfirmandoExclusao] = useState(false);
	const [statusSalvamento, setStatusSalvamento] = useState<
		"idle" | "salvando" | "salvo"
	>("idle");

	const tarefaIdRef = useRef<string | null>(null);
	const tituloRef = useRef("");
	const descricaoRef = useRef("");
	const tituloDirtyRef = useRef(false);
	const descricaoDirtyRef = useRef(false);
	const ultimoTituloEnviadoRef = useRef("");
	const ultimaDescricaoEnviadaRef = useRef("");
	const tituloTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const descricaoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const salvoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const cancelouEdicaoSubtarefaRef = useRef(false);

	tituloRef.current = titulo;
	descricaoRef.current = descricao;

	const tarefa = detalhe.data;

	// Abrir o painel registra a visualização uma vez por abertura.
	useEffect(() => {
		if (!taskId) {
			visualizadoRef.current = null;
			return;
		}
		if (visualizadoRef.current === taskId) return;

		visualizadoRef.current = taskId;
		registrarRef.current();
	}, [taskId]);

	useEffect(() => {
		if (!tarefa) return;

		const mudouTarefa = tarefaIdRef.current !== tarefa.id;
		tarefaIdRef.current = tarefa.id;

		if (mudouTarefa) {
			if (tituloTimerRef.current) clearTimeout(tituloTimerRef.current);
			if (descricaoTimerRef.current) clearTimeout(descricaoTimerRef.current);
			tituloTimerRef.current = null;
			descricaoTimerRef.current = null;
			tituloDirtyRef.current = false;
			descricaoDirtyRef.current = false;
			ultimoTituloEnviadoRef.current = tarefa.title;
			ultimaDescricaoEnviadaRef.current = tarefa.description ?? "";
			setTitulo(tarefa.title);
			setDescricao(tarefa.description ?? "");
			setEditandoSubtarefaId(null);
			setNovoLembrete("");
			setFalha("");
			setStatusSalvamento("idle");
			return;
		}

		// Evita sobrescrever o que a pessoa está digitando durante refetches/SSE.
		if (!tituloDirtyRef.current) {
			ultimoTituloEnviadoRef.current = tarefa.title;
			setTitulo(tarefa.title);
		}
		if (!descricaoDirtyRef.current) {
			ultimaDescricaoEnviadaRef.current = tarefa.description ?? "";
			setDescricao(tarefa.description ?? "");
		}
	}, [tarefa]);

	useEffect(() => {
		return () => {
			if (tituloTimerRef.current) clearTimeout(tituloTimerRef.current);
			if (descricaoTimerRef.current) clearTimeout(descricaoTimerRef.current);
			if (salvoTimerRef.current) clearTimeout(salvoTimerRef.current);
		};
	}, []);

	function marcarSalvo() {
		setStatusSalvamento("salvo");
		if (salvoTimerRef.current) clearTimeout(salvoTimerRef.current);
		salvoTimerRef.current = setTimeout(() => {
			setStatusSalvamento("idle");
			salvoTimerRef.current = null;
		}, 2000);
	}

	function salvar(campos: Parameters<typeof atualizar.mutate>[0]) {
		setFalha("");
		setStatusSalvamento("salvando");
		atualizar.mutate(campos, {
			onSuccess: () => {
				if (
					campos.title !== undefined &&
					tituloRef.current.trim() === campos.title
				) {
					tituloDirtyRef.current = false;
				}
				if (
					campos.description !== undefined &&
					descricaoRef.current === (campos.description ?? "")
				) {
					descricaoDirtyRef.current = false;
				}
				marcarSalvo();
			},
			onError: (erro: unknown) => {
				setStatusSalvamento("idle");
				setFalha(mensagemDeErro(erro, "Não foi possível salvar a alteração."));
			},
		});
	}

	function flushTextFields() {
		if (tituloTimerRef.current) {
			clearTimeout(tituloTimerRef.current);
			tituloTimerRef.current = null;
		}
		if (descricaoTimerRef.current) {
			clearTimeout(descricaoTimerRef.current);
			descricaoTimerRef.current = null;
		}
		if (!tarefa) return;

		const tituloLimpo = tituloRef.current.trim();
		if (
			tituloDirtyRef.current &&
			tituloLimpo !== "" &&
			tituloLimpo !== ultimoTituloEnviadoRef.current
		) {
			ultimoTituloEnviadoRef.current = tituloLimpo;
			salvar({ title: tituloLimpo });
		}

		const descAtual = descricaoRef.current;
		if (
			descricaoDirtyRef.current &&
			descAtual !== ultimaDescricaoEnviadaRef.current
		) {
			ultimaDescricaoEnviadaRef.current = descAtual;
			salvar({ description: descAtual });
		}
	}

	function agendarTitulo(valor: string) {
		setTitulo(valor);
		tituloRef.current = valor;
		tituloDirtyRef.current = true;
		if (tituloTimerRef.current) clearTimeout(tituloTimerRef.current);
		const limpo = valor.trim();
		if (limpo === "" || limpo === ultimoTituloEnviadoRef.current) {
			tituloTimerRef.current = null;
			return;
		}
		tituloTimerRef.current = setTimeout(() => {
			tituloTimerRef.current = null;
			const atual = tituloRef.current.trim();
			if (atual !== "" && atual !== ultimoTituloEnviadoRef.current) {
				ultimoTituloEnviadoRef.current = atual;
				salvar({ title: atual });
			}
		}, 600);
	}

	function agendarDescricao(valor: string) {
		setDescricao(valor);
		descricaoRef.current = valor;
		descricaoDirtyRef.current = true;
		if (descricaoTimerRef.current) clearTimeout(descricaoTimerRef.current);
		if (valor === ultimaDescricaoEnviadaRef.current) {
			descricaoTimerRef.current = null;
			return;
		}
		descricaoTimerRef.current = setTimeout(() => {
			descricaoTimerRef.current = null;
			const atual = descricaoRef.current;
			if (atual !== ultimaDescricaoEnviadaRef.current) {
				ultimaDescricaoEnviadaRef.current = atual;
				salvar({ description: atual });
			}
		}, 600);
	}

	function handleClose() {
		flushTextFields();
		onClose();
	}

	function confirmarEdicaoSubtarefa(subtarefaId: string, original: string) {
		if (cancelouEdicaoSubtarefaRef.current) {
			cancelouEdicaoSubtarefaRef.current = false;
			setEditandoSubtarefaId(null);
			return;
		}
		const limpo = tituloSubtarefaEdit.trim();
		setEditandoSubtarefaId(null);
		if (limpo === "" || limpo === original) return;

		setFalha("");
		setStatusSalvamento("salvando");
		atualizarSubtarefa.mutate(
			{ id: subtarefaId, title: limpo },
			{
				onSuccess: () => marcarSalvo(),
				onError: (erro: unknown) => {
					setStatusSalvamento("idle");
					setFalha(
						mensagemDeErro(erro, "Não foi possível atualizar a subtarefa."),
					);
				},
			},
		);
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

	function podeAlterarComentario(authorId: string | null): boolean {
		return session.operationalRole === "ADMIN" || authorId === session.userId;
	}

	function podeExcluirAnexo(authorId: string | null): boolean {
		return (
			session.operationalRole === "ADMIN" ||
			authorId === session.userId ||
			(tarefa?.created_by?.id !== undefined &&
				tarefa.created_by.id === session.userId)
		);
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
				headerAction={
					tarefa ? (
						<Button
							type="button"
							size="sm"
							variant={tarefa.completed_at ? "success" : "outline"}
							disabled={toggleCompleted.isPending}
							onClick={() => {
								setFalha("");
								toggleCompleted.mutate(
									{ id: tarefa.id, completed: tarefa.completed_at === null },
									{
										onError: (erro: unknown) =>
											setFalha(
												mensagemDeErro(
													erro,
													"Não foi possível atualizar a conclusão da tarefa.",
												),
											),
									},
								);
							}}
						>
							{tarefa.completed_at ? "Concluída ✓" : "Concluir tarefa"}
						</Button>
					) : undefined
				}
				onClose={handleClose}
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
					<div className="flex min-h-full flex-col gap-4">
						{falha ? (
							<p role="alert" className="text-xs font-semibold text-brand-600">
								{falha}
							</p>
						) : statusSalvamento !== "idle" ? (
							<output
								aria-live="polite"
								className="text-[11px] font-semibold text-ink-muted"
							>
								{statusSalvamento === "salvando"
									? "Salvando alterações…"
									: "Salvo automaticamente"}
							</output>
						) : null}

						<section
							aria-label="Visto por"
							className="flex flex-wrap items-center gap-2 border-b border-line/70 pb-3"
						>
							<h3 className="text-[11px] font-bold text-ink-muted">
								Visto por
							</h3>
							{tarefa.views.length === 0 ? (
								<p className="text-xs text-ink-muted">
									Ninguém abriu esta tarefa ainda.
								</p>
							) : (
								<ul className="flex flex-wrap items-center gap-1.5">
									{tarefa.views.map((visualizacao) => (
										<li
											key={visualizacao.user_id}
											title={`${visualizacao.name} · ${dataHoraCurta(visualizacao.last_viewed_at)}`}
											className="inline-flex items-center gap-1.5 rounded-full border border-line bg-canvas px-2 py-0.5 text-[11px]"
										>
											<Avatar
												name={visualizacao.name}
												src={visualizacao.avatar_url}
												size="xs"
											/>
											<span className="font-semibold text-ink-strong">
												{visualizacao.name}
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
								{
									value: "arquivos",
									label: `Arquivos (${(tarefa.attachments ?? []).length})`,
								},
							]}
							value={aba}
							onChange={(proximaAba) => {
								flushTextFields();
								setAba(proximaAba);
							}}
						/>

						{aba === "propriedades" ? (
							<>
								<Field label="Título">
									<TextInput
										value={titulo}
										onChange={(event) => agendarTitulo(event.target.value)}
										onBlur={flushTextFields}
										maxLength={200}
									/>
								</Field>

								<label className="block">
									<span className="mb-1.5 block text-[12px] font-bold text-ink-strong">
										Descrição
									</span>
									<textarea
										value={descricao}
										onChange={(event) => agendarDescricao(event.target.value)}
										onBlur={flushTextFields}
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

									<div>
										<label className="block">
											<span className="sr-only">Adicionar participante</span>
											<select
												aria-label="Adicionar participante"
												value=""
												disabled={
													adicionarParticipante.isPending ||
													disponiveis.length === 0
												}
												onChange={(event) => {
													const userId = event.target.value;
													if (!userId) return;
													setFalha("");
													setStatusSalvamento("salvando");
													adicionarParticipante.mutate(userId, {
														onSuccess: () => marcarSalvo(),
														onError: (erro: unknown) => {
															setStatusSalvamento("idle");
															setFalha(
																mensagemDeErro(
																	erro,
																	"Não foi possível adicionar o participante.",
																),
															);
														},
													});
												}}
												className="h-11 w-full rounded-md border border-line-strong bg-canvas px-3 text-[13px] font-semibold text-ink-strong disabled:cursor-not-allowed disabled:opacity-60"
											>
												<option value="">
													{disponiveis.length === 0
														? "Todos os membros já estão nesta tarefa"
														: "Adicionar participante…"}
												</option>
												{disponiveis.map((membro) => (
													<option key={membro.user_id} value={membro.user_id}>
														{membro.name}
													</option>
												))}
											</select>
										</label>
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
											{editandoSubtarefaId === subtarefa.id ? (
												<input
													type="text"
													autoFocus
													aria-label={`Editar título de ${subtarefa.title}`}
													value={tituloSubtarefaEdit}
													maxLength={200}
													onChange={(event) =>
														setTituloSubtarefaEdit(event.target.value)
													}
													onKeyDown={(event) => {
														if (event.key === "Enter") {
															event.preventDefault();
															event.currentTarget.blur();
														} else if (event.key === "Escape") {
															event.stopPropagation();
															cancelouEdicaoSubtarefaRef.current = true;
															setEditandoSubtarefaId(null);
														}
													}}
													onBlur={() =>
														confirmarEdicaoSubtarefa(
															subtarefa.id,
															subtarefa.title,
														)
													}
													className="min-w-0 flex-1 rounded border border-accent-500 bg-surface px-2 py-0.5 text-[13px] font-semibold text-ink-strong outline-none"
												/>
											) : (
												<button
													type="button"
													onClick={() => {
														cancelouEdicaoSubtarefaRef.current = false;
														setEditandoSubtarefaId(subtarefa.id);
														setTituloSubtarefaEdit(subtarefa.title);
													}}
													className={`min-w-0 flex-1 truncate text-left text-[13px] hover:underline ${
														subtarefa.completed
															? "text-ink-muted line-through"
															: "font-semibold text-ink-strong"
													}`}
												>
													{subtarefa.title}
												</button>
											)}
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
							<TaskCommentChat
								comments={tarefa.comments}
								views={tarefa.views}
								currentUserId={session.userId}
								creating={criarComentario.isPending}
								canModify={podeAlterarComentario}
								onMarkViewed={(commentIds) =>
									marcarComentariosVistos.mutate(commentIds)
								}
								onCreate={(content, callbacks) => {
									setFalha("");
									criarComentario.mutate(content, {
										onSuccess: () => callbacks?.onSuccess?.(),
										onError: (erro: unknown) =>
											setFalha(
												mensagemDeErro(
													erro,
													"Não foi possível publicar o comentário.",
												),
											),
									});
								}}
								onUpdate={(input, callbacks) => {
									setFalha("");
									atualizarComentario.mutate(input, {
										onSuccess: () => callbacks?.onSuccess?.(),
										onError: (erro: unknown) =>
											setFalha(
												mensagemDeErro(
													erro,
													"Não foi possível editar o comentário.",
												),
											),
									});
								}}
								onDelete={(commentId) => {
									setFalha("");
									excluirComentario.mutate(commentId, {
										onError: (erro: unknown) =>
											setFalha(
												mensagemDeErro(
													erro,
													"Não foi possível excluir o comentário.",
												),
											),
									});
								}}
							/>
						) : null}

						{aba === "arquivos" ? (
							<TaskAttachmentsTab
								taskId={tarefa.id}
								attachments={tarefa.attachments ?? []}
								uploading={enviarAnexo.isPending}
								deleting={excluirAnexo.isPending}
								canDelete={podeExcluirAnexo}
								onUpload={(arquivos) => {
									setFalha("");
									void (async () => {
										for (const arquivo of arquivos) {
											try {
												await enviarAnexo.mutateAsync(arquivo);
											} catch (erro: unknown) {
												setFalha(
													mensagemDeErro(
														erro,
														"Não foi possível enviar o arquivo.",
													),
												);
											}
										}
									})();
								}}
								onDelete={(attachmentId) => {
									setFalha("");
									excluirAnexo.mutate(attachmentId, {
										onError: (erro: unknown) =>
											setFalha(
												mensagemDeErro(
													erro,
													"Não foi possível excluir o arquivo.",
												),
											),
									});
								}}
								onDownload={(anexo) => {
									setFalha("");
									void downloadTaskAttachment(tarefa.id, anexo).catch(
										(erro: unknown) =>
											setFalha(
												mensagemDeErro(
													erro,
													"Não foi possível baixar o arquivo.",
												),
											),
									);
								}}
							/>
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
