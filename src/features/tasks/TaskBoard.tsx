import {
	type CollisionDetection,
	closestCenter,
	closestCorners,
	DndContext,
	type DragEndEvent,
	type DragOverEvent,
	DragOverlay,
	type DragStartEvent,
	type DropAnimation,
	defaultDropAnimationSideEffects,
	KeyboardSensor,
	MeasuringStrategy,
	MouseSensor,
	pointerWithin,
	TouchSensor,
	useSensor,
	useSensors,
} from "@dnd-kit/core";
import {
	horizontalListSortingStrategy,
	SortableContext,
	sortableKeyboardCoordinates,
	useSortable,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import type { CSSProperties, FormEvent, WheelEvent } from "react";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Avatar } from "#/components/ui/Avatar";
import { Button } from "#/components/ui/Button";
import { Card } from "#/components/ui/Card";
import { ConfirmDialog } from "#/components/ui/ConfirmDialog";
import { Dialog } from "#/components/ui/Dialog";
import { TextInput } from "#/components/ui/Field";
import { ProgressBar } from "#/components/ui/ProgressBar";
import { useToast } from "#/components/ui/Toast";
import { ApiError } from "#/lib/api";
import {
	useCreateTask,
	useCreateTaskColumn,
	useDeleteTaskColumn,
	useMoveTask,
	useRestoreTaskColumn,
	useToggleTaskCompleted,
	useUpdateTaskColumn,
} from "./api";
import {
	corTextoEtiqueta,
	envolvidos,
	formatarDataCurta,
	moverCardNoBoard,
	PRIORITY_CLASS,
	PRIORITY_LABEL,
	type TaskBoardCard,
	type TaskBoardColumn,
	type TaskBoard as TaskBoardData,
	tarefasVisiveis,
	totalConcluidas,
} from "./data";

export interface TaskBoardProps {
	pageId: string;
	board: TaskBoardData;
	/** Busca interna: filtra as tarefas já carregadas. */
	busca: string;
	/** Abre o painel da tarefa. */
	onOpenTask?: (taskId: string) => void;
}

function mensagemDeErro(erro: unknown, padrao: string): string {
	return erro instanceof ApiError ? erro.message : padrao;
}

/**
 * Detecção de colisão separada por tipo de item arrastado:
 * - Ao arrastar uma coluna pelo cabeçalho, considera apenas outras colunas
 *   (evita que cards internos em quadros importados do CSV capturem o `over.id`).
 * - Ao arrastar um card, prioriza o card sob o ponteiro e aceita a coluna como
 *   destino quando o ponteiro está na área vazia (com fallback `closestCorners`).
 */
export const detectarColisaoNoQuadro: CollisionDetection = (args) => {
	if (args.active.data.current?.tipo === "coluna") {
		const apenasColunas = args.droppableContainers.filter(
			(container) => container.data.current?.tipo === "coluna",
		);

		return closestCenter({ ...args, droppableContainers: apenasColunas });
	}

	const porPonteiro = pointerWithin(args);

	if (porPonteiro.length > 0) {
		const porId = new Map(
			args.droppableContainers.map((container) => [container.id, container]),
		);
		const cards = porPonteiro.filter(
			(colisao) => porId.get(colisao.id)?.data.current?.tipo === "card",
		);

		return cards.length > 0 ? cards : porPonteiro;
	}

	return closestCorners(args);
};

/**
 * Resolve o índice da coluna de destino mesmo quando `alvoId` vier de um card
 * interno (defesa em profundidade para quadros com muitas tarefas, como CSV).
 */
export function resolverDestinoColuna(
	colunas: TaskBoardColumn[],
	alvoId: string,
): number {
	return colunas.findIndex(
		(coluna) =>
			coluna.id === alvoId ||
			coluna.tasks.some((tarefa) => tarefa.id === alvoId),
	);
}

/**
 * Calcula o estado temporário do quadro enquanto um card cruza para outra
 * coluna durante o arrasto (`onDragOver`). Na mesma coluna retorna `null` para
 * o `verticalListSortingStrategy` animar via GPU sem mutar a lista.
 */
export function calcularPreviewArrastoCard(
	board: TaskBoardData,
	ativoId: string,
	alvoId: string,
	abaixoDoCentro: boolean,
): TaskBoardData | null {
	const colunaOrigem = board.columns.find((coluna) =>
		coluna.tasks.some((tarefa) => tarefa.id === ativoId),
	);
	const colunaDestino = board.columns.find(
		(coluna) =>
			coluna.id === alvoId ||
			coluna.tasks.some((tarefa) => tarefa.id === alvoId),
	);

	if (!colunaOrigem || !colunaDestino || colunaOrigem.id === colunaDestino.id) {
		return null;
	}

	let posicao = colunaDestino.tasks.length;
	if (alvoId !== colunaDestino.id) {
		const indice = colunaDestino.tasks.findIndex(
			(tarefa) => tarefa.id === alvoId,
		);
		if (indice >= 0) {
			posicao = abaixoDoCentro ? indice + 1 : indice;
		}
	}

	return moverCardNoBoard(board, {
		id: ativoId,
		column_id: colunaDestino.id,
		position: posicao,
	});
}

/**
 * Calcula a coluna e a posição exatas ao soltar um card, cobrindo tanto a
 * reordenação dentro da mesma coluna (cima→baixo e baixo→cima, mesmo com
 * tarefas concluídas ocultas) quanto a movimentação entre colunas.
 */
export function calcularDestinoSolturaCard(
	board: TaskBoardData,
	ativoId: string,
	alvoId: string,
	origemOriginal?: { columnId: string; position: number } | null,
): { column_id: string; position: number } | null {
	const colunaDestino =
		board.columns.find((coluna) => coluna.id === alvoId) ??
		board.columns.find((coluna) =>
			coluna.tasks.some((tarefa) => tarefa.id === alvoId),
		);

	if (!colunaDestino) return null;

	const semCard = colunaDestino.tasks.filter((tarefa) => tarefa.id !== ativoId);
	const indiceAtual = colunaDestino.tasks.findIndex(
		(tarefa) => tarefa.id === ativoId,
	);
	const indiceAlvo = colunaDestino.tasks.findIndex(
		(tarefa) => tarefa.id === alvoId,
	);

	let posicao: number;
	if (alvoId === colunaDestino.id) {
		posicao = semCard.length;
	} else if (alvoId === ativoId && indiceAtual >= 0) {
		posicao = indiceAtual;
	} else if (indiceAlvo < 0) {
		posicao = semCard.length;
	} else {
		// Quando o card já pertence à mesma coluna e o índice do alvo é real no
		// array completo (incluindo concluídos ocultos), usar `indiceAlvo` mantém
		// o comportamento exato de arrayMove tanto subindo quanto descendo.
		posicao = Math.min(indiceAlvo, semCard.length);
	}

	const mudouDeLugar = origemOriginal
		? colunaDestino.id !== origemOriginal.columnId ||
			posicao !== origemOriginal.position
		: indiceAtual < 0 || posicao !== indiceAtual;

	if (!mudouDeLugar) return null;

	return { column_id: colunaDestino.id, position: posicao };
}

const MEDICAO_DROPPABLE = {
	droppable: { strategy: MeasuringStrategy.Always },
} as const;

const ANIMACAO_SOLTURA: DropAnimation = {
	duration: 180,
	easing: "cubic-bezier(0.22, 1, 0.36, 1)",
	sideEffects: defaultDropAnimationSideEffects({
		styles: { active: { opacity: "0.35" } },
	}),
};

type ItemArrastado =
	| { tipo: "card"; id: string }
	| { tipo: "coluna"; id: string }
	| null;

/**
 * Quadro da página: colunas com rolagem própria, criação rápida pelo `+` do
 * cabeçalho, card arrastável e o menu da coluna (renomear, subir, descer,
 * excluir). A coluna de concluído recolhe as tarefas prontas atrás do rodapé.
 */
export function TaskBoard({
	pageId,
	board,
	busca,
	onOpenTask,
}: TaskBoardProps) {
	const createTask = useCreateTask(pageId);
	const moveTask = useMoveTask(pageId);
	const toggleCompleted = useToggleTaskCompleted(pageId);
	const createColumn = useCreateTaskColumn(pageId);
	const updateColumn = useUpdateTaskColumn(pageId);
	const deleteColumn = useDeleteTaskColumn(pageId);
	const restoreColumn = useRestoreTaskColumn(pageId);
	const toast = useToast();

	const [criandoEm, setCriandoEm] = useState<string | null>(null);
	const [menuAberto, setMenuAberto] = useState<string | null>(null);
	const [novaColuna, setNovaColuna] = useState(false);
	const [excluindo, setExcluindo] = useState<TaskBoardColumn | null>(null);
	const [confirmando, setConfirmando] = useState<TaskBoardColumn | null>(null);
	const [destino, setDestino] = useState("");
	const [falha, setFalha] = useState("");
	const [itemAtivo, setItemAtivo] = useState<ItemArrastado>(null);
	const [rascunhoBoard, setRascunhoBoard] = useState<TaskBoardData | null>(
		null,
	);
	const scrollContainerRef = useRef<HTMLDivElement>(null);
	const [canScrollLeft, setCanScrollLeft] = useState(false);
	const [canScrollRight, setCanScrollRight] = useState(false);
	const origemCardRef = useRef<{
		cardId: string;
		columnId: string;
		position: number;
	} | null>(null);
	const boardRef = useRef(board);
	boardRef.current = board;

	const quadroExibido = rascunhoBoard ?? board;
	const colunas = quadroExibido.columns;

	const atualizarEstadoRolagem = useCallback(() => {
		const el = scrollContainerRef.current;
		if (!el) return;
		const maxScroll = el.scrollWidth - el.clientWidth;
		setCanScrollLeft(el.scrollLeft > 2);
		setCanScrollRight(maxScroll - el.scrollLeft > 2);
	}, []);

	useEffect(() => {
		atualizarEstadoRolagem();
		const el = scrollContainerRef.current;
		if (!el) return;

		window.addEventListener("resize", atualizarEstadoRolagem);
		const observer =
			typeof ResizeObserver !== "undefined"
				? new ResizeObserver(atualizarEstadoRolagem)
				: null;
		observer?.observe(el);

		return () => {
			window.removeEventListener("resize", atualizarEstadoRolagem);
			observer?.disconnect();
		};
	}, [atualizarEstadoRolagem]);

	// Reavalia quando colunas são adicionadas/removidas.
	const totalColunas = colunas.length;
	useEffect(() => {
		if (totalColunas >= 0) {
			atualizarEstadoRolagem();
		}
	}, [totalColunas, atualizarEstadoRolagem]);

	function rolarHorizontal(delta: number) {
		const el = scrollContainerRef.current;
		if (!el) return;
		el.scrollBy({ left: delta, behavior: "smooth" });
	}

	function handleWheelHorizontal(event: WheelEvent<HTMLDivElement>) {
		if (!event.shiftKey) return;
		if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
		const el = scrollContainerRef.current;
		if (!el || el.scrollWidth <= el.clientWidth) return;
		el.scrollLeft += event.deltaY;
	}
	const arrastando = itemAtivo !== null;
	const temColunaConcluida = useMemo(
		() => colunas.some((coluna) => coluna.is_done),
		[colunas],
	);
	const sensors = useSensors(
		useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
		useSensor(TouchSensor, {
			activationConstraint: { delay: 250, tolerance: 8 },
		}),
		useSensor(KeyboardSensor, {
			coordinateGetter: sortableKeyboardCoordinates,
		}),
	);

	const moveMutate = moveTask.mutate;
	const mover = useCallback(
		(cardId: string, colunaId: string, posicao: number) => {
			setFalha("");
			moveMutate(
				{ id: cardId, column_id: colunaId, position: posicao },
				{
					onError: (erro: unknown) =>
						setFalha(mensagemDeErro(erro, "Não foi possível mover a tarefa.")),
				},
			);
		},
		[moveMutate],
	);

	const toggleMutate = toggleCompleted.mutate;
	const alternarConclusaoCard = useCallback(
		(tarefa: TaskBoardCard) => {
			setFalha("");
			toggleMutate(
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
		},
		[toggleMutate],
	);

	function handleDragStart(event: DragStartEvent) {
		const ativoId = String(event.active.id);

		if (event.active.data.current?.tipo === "coluna") {
			setItemAtivo({ tipo: "coluna", id: ativoId });
			return;
		}

		for (const coluna of board.columns) {
			const indice = coluna.tasks.findIndex((tarefa) => tarefa.id === ativoId);
			if (indice >= 0) {
				origemCardRef.current = {
					cardId: ativoId,
					columnId: coluna.id,
					position: indice,
				};
				break;
			}
		}

		setItemAtivo({ tipo: "card", id: ativoId });
	}

	function handleDragOver(event: DragOverEvent) {
		const { active, over } = event;
		if (!over || active.data.current?.tipo === "coluna") return;

		const rectAtivo = active.rect.current.translated;
		const rectAlvo = over.rect;
		const abaixoDoCentro = rectAtivo
			? rectAtivo.top + rectAtivo.height / 2 >
				rectAlvo.top + rectAlvo.height / 2
			: false;

		setRascunhoBoard((atual) => {
			const proximo = calcularPreviewArrastoCard(
				atual ?? board,
				String(active.id),
				String(over.id),
				abaixoDoCentro,
			);

			return proximo ?? atual;
		});
	}

	function handleDragCancel() {
		setItemAtivo(null);
		setRascunhoBoard(null);
		origemCardRef.current = null;
	}

	function handleDragEnd(event: DragEndEvent) {
		const { active, over } = event;
		const origemOriginal = origemCardRef.current;
		const quadroAtual = rascunhoBoard ?? board;

		setItemAtivo(null);
		origemCardRef.current = null;

		if (!over) {
			setRascunhoBoard(null);
			return;
		}

		const ativoId = String(active.id);
		const alvoId = String(over.id);

		// Arrasto de coluna: o cabeçalho é a alça.
		if (active.data.current?.tipo === "coluna") {
			setRascunhoBoard(null);

			const origem = quadroAtual.columns.findIndex(
				(coluna) => coluna.id === ativoId,
			);
			const destino = resolverDestinoColuna(quadroAtual.columns, alvoId);

			if (origem < 0 || destino < 0 || origem === destino) return;

			setFalha("");
			updateColumn.mutate(
				{ id: ativoId, position: destino },
				{
					onError: (erro: unknown) =>
						setFalha(
							mensagemDeErro(erro, "Não foi possível reordenar a coluna."),
						),
				},
			);

			return;
		}

		const cardId = ativoId;
		const card = quadroAtual.columns
			.flatMap((coluna) => coluna.tasks)
			.find((tarefa) => tarefa.id === cardId);

		if (!card) {
			setRascunhoBoard(null);
			return;
		}

		const destinoSoltura = calcularDestinoSolturaCard(
			quadroAtual,
			cardId,
			alvoId,
			origemOriginal,
		);

		setRascunhoBoard(null);

		if (!destinoSoltura) return;

		mover(cardId, destinoSoltura.column_id, destinoSoltura.position);
	}

	function criarTarefa(colunaId: string, titulo: string) {
		setFalha("");
		createTask.mutate(
			{ column_id: colunaId, title: titulo },
			{
				onError: (erro: unknown) =>
					setFalha(mensagemDeErro(erro, "Não foi possível criar a tarefa.")),
			},
		);
	}

	function renomearColuna(colunaId: string, nome: string) {
		setFalha("");
		updateColumn.mutate(
			{ id: colunaId, name: nome },
			{
				onError: (erro: unknown) =>
					setFalha(mensagemDeErro(erro, "Não foi possível renomear a coluna.")),
			},
		);
	}

	function moverColuna(coluna: TaskBoardColumn, direcao: -1 | 1) {
		const atual = colunas.findIndex((item) => item.id === coluna.id);
		const alvo = atual + direcao;

		if (alvo < 0 || alvo >= colunas.length) return;

		setFalha("");
		updateColumn.mutate(
			{ id: coluna.id, position: alvo },
			{
				onError: (erro: unknown) =>
					setFalha(
						mensagemDeErro(erro, "Não foi possível reordenar a coluna."),
					),
			},
		);
	}

	function pedirExclusao(coluna: TaskBoardColumn) {
		setMenuAberto(null);
		setDestino("");

		// Coluna vazia não precisa escolher destino, mas ainda pede confirmação.
		if (coluna.tasks.length === 0) {
			setConfirmando(coluna);
			return;
		}

		setExcluindo(coluna);
	}

	function excluirColuna(colunaId: string, moveTo?: string) {
		setFalha("");
		deleteColumn.mutate(
			{ id: colunaId, moveTo },
			{
				onSuccess: () => {
					setExcluindo(null);
					setConfirmando(null);
					toast.show({
						message: "Coluna excluída.",
						action: {
							label: "Desfazer",
							onClick: () => restoreColumn.mutate(colunaId),
						},
					});
				},
				onError: (erro: unknown) =>
					setFalha(mensagemDeErro(erro, "Não foi possível excluir a coluna.")),
			},
		);
	}

	function criarColuna(nome: string) {
		setFalha("");
		createColumn.mutate(
			{ name: nome },
			{
				onSuccess: () => setNovaColuna(false),
				onError: (erro: unknown) =>
					setFalha(mensagemDeErro(erro, "Não foi possível criar a coluna.")),
			},
		);
	}

	const tarefaAtiva =
		itemAtivo?.tipo === "card"
			? (colunas
					.flatMap((coluna) => coluna.tasks)
					.find((tarefa) => tarefa.id === itemAtivo.id) ?? null)
			: null;
	const colunaAtiva =
		itemAtivo?.tipo === "coluna"
			? (colunas.find((coluna) => coluna.id === itemAtivo.id) ?? null)
			: null;

	return (
		<div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
			{falha ? (
				<p role="alert" className="text-xs font-semibold text-brand-600">
					{falha}
				</p>
			) : null}

			<DndContext
				sensors={sensors}
				collisionDetection={detectarColisaoNoQuadro}
				measuring={MEDICAO_DROPPABLE}
				onDragStart={handleDragStart}
				onDragOver={handleDragOver}
				onDragCancel={handleDragCancel}
				onDragEnd={handleDragEnd}
			>
				<nav
					aria-label="Atalhos das listas de tarefas"
					className="flex shrink-0 gap-1.5 overflow-x-auto pb-1 lg:hidden"
				>
					{colunas.map((coluna) => (
						<button
							key={`jump-${coluna.id}`}
							type="button"
							onClick={() => {
								document
									.getElementById(`task-col-${coluna.id}`)
									?.scrollIntoView({
										behavior: "smooth",
										inline: "start",
										block: "nearest",
									});
							}}
							className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-[11px] font-bold text-ink shadow-xs hover:border-accent-200 hover:text-accent-500"
						>
							<span>{coluna.name}</span>
							<span className="rounded-full bg-ink-soft px-1.5 py-0.5 text-[10px] font-bold text-ink-strong">
								{coluna.tasks.length}
							</span>
						</button>
					))}
				</nav>

				<div className="relative flex min-h-0 min-w-0 flex-1">
					{canScrollLeft ? (
						<button
							type="button"
							aria-label="Rolar listas para a esquerda"
							onClick={() => rolarHorizontal(-300)}
							className="hidden lg:flex absolute top-1/2 left-2 z-20 size-9 -translate-y-1/2 items-center justify-center rounded-full border border-line-strong bg-surface/95 text-lg font-bold text-ink-strong shadow-md backdrop-blur-xs transition-colors hover:border-accent-400 hover:text-accent-500 focus-visible:outline-2 focus-visible:outline-accent-500"
						>
							‹
						</button>
					) : null}

					<div
						ref={scrollContainerRef}
						data-testid="task-board-scroll"
						onScroll={atualizarEstadoRolagem}
						onWheel={handleWheelHorizontal}
						className={`flex min-h-0 min-w-0 flex-1 items-stretch ${
							arrastando ? "" : "snap-x snap-mandatory"
						} scroll-px-3 gap-3 overflow-x-auto overflow-y-hidden overscroll-x-contain pb-2 sm:snap-none`}
					>
						<SortableContext
							items={colunas.map((coluna) => coluna.id)}
							strategy={horizontalListSortingStrategy}
						>
							{colunas.map((coluna) => (
								<TaskColumnView
									key={coluna.id}
									coluna={coluna}
									colunas={colunas}
									busca={busca}
									criando={criandoEm === coluna.id}
									menuAberto={menuAberto === coluna.id}
									onAbrirCriacao={() => setCriandoEm(coluna.id)}
									onFecharCriacao={() => setCriandoEm(null)}
									onCriarTarefa={(titulo) => criarTarefa(coluna.id, titulo)}
									onAlternarMenu={() =>
										setMenuAberto(menuAberto === coluna.id ? null : coluna.id)
									}
									onRenomear={(nome) => renomearColuna(coluna.id, nome)}
									onMoverColuna={(direcao) => moverColuna(coluna, direcao)}
									onExcluir={() => pedirExclusao(coluna)}
									arrastandoCard={itemAtivo?.tipo === "card"}
									temColunaConcluida={temColunaConcluida}
									onAlternarConclusao={alternarConclusaoCard}
									onOpenTask={onOpenTask}
								/>
							))}
						</SortableContext>

						<div className="w-[min(85vw,300px)] shrink-0 snap-start self-start sm:w-[280px]">
							{novaColuna ? (
								<NovaColunaForm
									onCriar={criarColuna}
									onCancelar={() => setNovaColuna(false)}
								/>
							) : (
								<button
									type="button"
									onClick={() => setNovaColuna(true)}
									className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-dashed border-line-strong px-3 text-[13px] font-semibold text-ink-muted transition-colors hover:border-accent-200 hover:text-accent-500"
								>
									<span aria-hidden>+</span>
									<span>Nova lista de tarefas</span>
								</button>
							)}
						</div>
					</div>

					{canScrollRight ? (
						<button
							type="button"
							aria-label="Rolar listas para a direita"
							onClick={() => rolarHorizontal(300)}
							className="hidden lg:flex absolute top-1/2 right-2 z-20 size-9 -translate-y-1/2 items-center justify-center rounded-full border border-line-strong bg-surface/95 text-lg font-bold text-ink-strong shadow-md backdrop-blur-xs transition-colors hover:border-accent-400 hover:text-accent-500 focus-visible:outline-2 focus-visible:outline-accent-500"
						>
							›
						</button>
					) : null}
				</div>

				<DragOverlay dropAnimation={ANIMACAO_SOLTURA}>
					{tarefaAtiva ? <TaskCardOverlay tarefa={tarefaAtiva} /> : null}
					{colunaAtiva ? <TaskColumnOverlay coluna={colunaAtiva} /> : null}
				</DragOverlay>
			</DndContext>

			<Dialog
				open={excluindo !== null}
				title="Excluir coluna"
				description={
					excluindo
						? `A coluna "${excluindo.name}" tem ${excluindo.tasks.length} ${
								excluindo.tasks.length === 1 ? "tarefa" : "tarefas"
							}. Escolha para onde elas vão.`
						: undefined
				}
				onClose={() => setExcluindo(null)}
			>
				<div className="flex flex-col gap-4">
					<label className="block">
						<span className="mb-1.5 block text-[12px] font-bold text-ink-strong">
							Coluna de destino
						</span>
						<select
							aria-label="Coluna de destino"
							value={destino}
							onChange={(event) => setDestino(event.target.value)}
							className="h-11 w-full rounded-md border border-line-strong bg-canvas px-3 text-[13px] font-semibold text-ink-strong"
						>
							<option value="">Escolha uma coluna…</option>
							{colunas
								.filter((coluna) => coluna.id !== excluindo?.id)
								.map((coluna) => (
									<option key={coluna.id} value={coluna.id}>
										{coluna.name}
									</option>
								))}
						</select>
					</label>

					<div className="flex justify-end gap-2">
						<Button variant="outline" onClick={() => setExcluindo(null)}>
							Cancelar
						</Button>
						<Button
							disabled={destino === "" || deleteColumn.isPending}
							onClick={() => excluindo && excluirColuna(excluindo.id, destino)}
						>
							Mover e excluir
						</Button>
					</div>
				</div>
			</Dialog>

			<ConfirmDialog
				open={confirmando !== null}
				title="Excluir coluna"
				description={
					confirmando
						? `A coluna "${confirmando.name}" sai do quadro. Você pode desfazer logo depois.`
						: undefined
				}
				confirmLabel="Excluir coluna"
				pending={deleteColumn.isPending}
				onConfirm={() => confirmando && excluirColuna(confirmando.id)}
				onClose={() => setConfirmando(null)}
			/>
		</div>
	);
}

interface TaskColumnViewProps {
	coluna: TaskBoardColumn;
	colunas: TaskBoardColumn[];
	busca: string;
	criando: boolean;
	menuAberto: boolean;
	onAbrirCriacao: () => void;
	onFecharCriacao: () => void;
	onCriarTarefa: (titulo: string) => void;
	onAlternarMenu: () => void;
	onRenomear: (nome: string) => void;
	onMoverColuna: (direcao: -1 | 1) => void;
	onExcluir: () => void;
	arrastandoCard: boolean;
	temColunaConcluida: boolean;
	onAlternarConclusao: (tarefa: TaskBoardCard) => void;
	onOpenTask?: (taskId: string) => void;
}

function TaskColumnView({
	coluna,
	colunas,
	busca,
	criando,
	menuAberto,
	onAbrirCriacao,
	onFecharCriacao,
	onCriarTarefa,
	onAlternarMenu,
	onRenomear,
	onMoverColuna,
	onExcluir,
	arrastandoCard,
	temColunaConcluida,
	onAlternarConclusao,
	onOpenTask,
}: TaskColumnViewProps) {
	const {
		attributes,
		listeners,
		setNodeRef,
		transform,
		transition,
		isDragging,
		isOver,
	} = useSortable({
		id: coluna.id,
		data: { tipo: "coluna" },
	});
	// Com DragOverlay o slot original permanece fixo como placeholder enquanto
	// apenas as colunas vizinhas animam a troca de posição.
	const estilo: CSSProperties = isDragging
		? {}
		: {
				...(transform
					? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
					: {}),
				...(transition ? { transition } : {}),
			};
	const [mostrarConcluidas, setMostrarConcluidas] = useState(false);
	const [renomeando, setRenomeando] = useState<string | null>(null);
	const cancelouRenomeacaoRef = useRef(false);

	const visiveis = tarefasVisiveis(coluna, busca, mostrarConcluidas);
	const concluidas = totalConcluidas(coluna);
	const ids = useMemo(() => visiveis.map((tarefa) => tarefa.id), [visiveis]);
	const indice = colunas.findIndex((item) => item.id === coluna.id);

	function salvarRenomeacaoColuna() {
		if (cancelouRenomeacaoRef.current) {
			cancelouRenomeacaoRef.current = false;
			setRenomeando(null);
			return;
		}
		if (renomeando === null) return;

		const nome = renomeando.trim();

		if (nome !== "" && nome !== coluna.name) onRenomear(nome);

		setRenomeando(null);
	}

	function confirmarRenomeacao(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		salvarRenomeacaoColuna();
	}

	return (
		<section
			id={`task-col-${coluna.id}`}
			ref={setNodeRef}
			style={estilo}
			aria-label={coluna.name}
			className={`flex h-full min-h-0 w-[min(85vw,300px)] shrink-0 snap-start flex-col rounded-xl border sm:w-[280px] ${
				isDragging
					? "border-dashed border-accent-400 bg-accent-50/30 opacity-35 dark:bg-accent-950/20"
					: "border-line bg-ink-soft/40"
			}`}
		>
			<header
				{...listeners}
				{...attributes}
				className="flex shrink-0 cursor-grab touch-manipulation select-none items-center gap-2 border-b border-line px-3 py-2.5 active:cursor-grabbing lg:touch-none"
			>
				{renomeando === null ? (
					<h2 className="truncate text-[12px] font-black tracking-wider text-ink-strong uppercase">
						{coluna.name}
					</h2>
				) : (
					<form
						onSubmit={confirmarRenomeacao}
						onPointerDown={(event) => event.stopPropagation()}
						className="min-w-0 flex-1"
					>
						<TextInput
							autoFocus
							value={renomeando}
							onChange={(event) => setRenomeando(event.target.value)}
							onBlur={salvarRenomeacaoColuna}
							onKeyDown={(event) => {
								if (event.key === "Escape") {
									cancelouRenomeacaoRef.current = true;
									setRenomeando(null);
								}
							}}
							aria-label={`Novo nome da coluna ${coluna.name}`}
							maxLength={60}
							className="h-8 px-2 text-[12px]"
						/>
					</form>
				)}

				<span className="rounded-full bg-line px-2 py-0.5 text-[11px] font-bold text-ink">
					{coluna.tasks.length}
				</span>

				<button
					type="button"
					aria-label={`Criar tarefa em ${coluna.name}`}
					onPointerDown={(event) => event.stopPropagation()}
					onClick={onAbrirCriacao}
					className="ml-auto flex size-8 items-center justify-center rounded-md text-base font-bold text-ink transition-colors hover:bg-canvas hover:text-ink-strong"
				>
					+
				</button>
				<button
					type="button"
					aria-label={`Opções da coluna ${coluna.name}`}
					aria-expanded={menuAberto}
					onPointerDown={(event) => event.stopPropagation()}
					onClick={onAlternarMenu}
					className="flex size-8 items-center justify-center rounded-md text-base font-bold text-ink transition-colors hover:bg-canvas hover:text-ink-strong"
				>
					⋮
				</button>
			</header>

			{menuAberto ? (
				<div className="flex shrink-0 flex-col gap-1 border-b border-line bg-surface px-2 py-2">
					<button
						type="button"
						onClick={() => {
							cancelouRenomeacaoRef.current = false;
							setRenomeando(coluna.name);
							onAlternarMenu();
						}}
						className="rounded-md px-2 py-1.5 text-left text-[12px] font-semibold text-ink hover:bg-canvas"
					>
						Renomear
					</button>
					<button
						type="button"
						disabled={indice <= 0}
						onClick={() => onMoverColuna(-1)}
						className="rounded-md px-2 py-1.5 text-left text-[12px] font-semibold text-ink hover:bg-canvas disabled:opacity-40"
					>
						Subir
					</button>
					<button
						type="button"
						disabled={indice >= colunas.length - 1}
						onClick={() => onMoverColuna(1)}
						className="rounded-md px-2 py-1.5 text-left text-[12px] font-semibold text-ink hover:bg-canvas disabled:opacity-40"
					>
						Descer
					</button>
					<button
						type="button"
						onClick={onExcluir}
						className="rounded-md px-2 py-1.5 text-left text-[12px] font-semibold text-brand-600 hover:bg-canvas"
					>
						Excluir
					</button>
				</div>
			) : null}

			{criando ? (
				<CriacaoRapida onCriar={onCriarTarefa} onCancelar={onFecharCriacao} />
			) : null}

			<div
				className={`min-h-0 flex-1 overflow-y-auto overscroll-y-contain p-2.5 transition-colors ${
					arrastandoCard && isOver
						? "bg-accent-50/50 ring-2 ring-inset ring-accent-400/70 dark:bg-accent-950/20"
						: isOver
							? "bg-accent-50/40"
							: ""
				}`}
			>
				<SortableContext items={ids} strategy={verticalListSortingStrategy}>
					{visiveis.map((tarefa) => (
						<TaskCardView
							key={tarefa.id}
							tarefa={tarefa}
							temColunaConcluida={temColunaConcluida}
							onAlternarConclusao={onAlternarConclusao}
							onOpenTask={onOpenTask}
						/>
					))}
				</SortableContext>

				{visiveis.length === 0 ? (
					<p className="rounded-md border border-dashed border-line-strong p-4 text-center text-xs text-ink-muted">
						Nenhuma tarefa nesta coluna.
					</p>
				) : null}
			</div>

			<footer className="flex shrink-0 items-center justify-between gap-2 border-t border-line px-3 py-2 text-[11px] text-ink-muted">
				<span>
					{coluna.tasks.length}{" "}
					{coluna.tasks.length === 1 ? "tarefa" : "tarefas"}
				</span>
				{concluidas > 0 ? (
					<button
						type="button"
						onClick={() => setMostrarConcluidas((valor) => !valor)}
						className="font-semibold text-accent-500 hover:underline"
					>
						{mostrarConcluidas
							? "Ocultar tarefas concluídas"
							: `Ver ${concluidas} ${
									concluidas === 1 ? "tarefa concluída" : "tarefas concluídas"
								}`}
					</button>
				) : null}
			</footer>
		</section>
	);
}

function CriacaoRapida({
	onCriar,
	onCancelar,
}: {
	onCriar: (titulo: string) => void;
	onCancelar: () => void;
}) {
	const [titulo, setTitulo] = useState("");

	function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();

		const limpo = titulo.trim();

		if (limpo === "") return;

		onCriar(limpo);
		setTitulo("");
	}

	return (
		<form onSubmit={submit} className="shrink-0 border-b border-line px-3 py-2">
			<TextInput
				autoFocus
				value={titulo}
				onChange={(event) => setTitulo(event.target.value)}
				onKeyDown={(event) => {
					if (event.key === "Escape") onCancelar();
				}}
				aria-label="Título da tarefa"
				placeholder="Título da tarefa"
				maxLength={200}
			/>
		</form>
	);
}

function NovaColunaForm({
	onCriar,
	onCancelar,
}: {
	onCriar: (nome: string) => void;
	onCancelar: () => void;
}) {
	const [nome, setNome] = useState("");

	function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();

		const limpo = nome.trim();

		if (limpo === "") return;

		onCriar(limpo);
	}

	return (
		<form
			onSubmit={submit}
			className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-3"
		>
			<TextInput
				autoFocus
				value={nome}
				onChange={(event) => setNome(event.target.value)}
				onKeyDown={(event) => {
					if (event.key === "Escape") onCancelar();
				}}
				aria-label="Nome da lista de tarefas"
				placeholder="Nome da lista"
				maxLength={60}
			/>
			<div className="flex gap-2">
				<Button type="submit">Criar lista</Button>
				<Button variant="outline" onClick={onCancelar}>
					Cancelar
				</Button>
			</div>
		</form>
	);
}

const TaskCardView = memo(function TaskCardView({
	tarefa,
	temColunaConcluida,
	onAlternarConclusao,
	onOpenTask,
}: {
	tarefa: TaskBoardCard;
	temColunaConcluida: boolean;
	onAlternarConclusao: (tarefa: TaskBoardCard) => void;
	onOpenTask?: (taskId: string) => void;
}) {
	const {
		attributes,
		listeners,
		setNodeRef,
		transform,
		transition,
		isDragging,
	} = useSortable({
		id: tarefa.id,
		data: { tipo: "card", columnId: tarefa.column_id },
	});
	// Com DragOverlay o card original vira placeholder fixo; só os cards
	// vizinhos recebem transform/transition para abrir espaço suavemente.
	const style: CSSProperties = isDragging
		? {}
		: {
				...(transform
					? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
					: {}),
				...(transition ? { transition } : {}),
			};
	const inicioPonteiro = useRef<{ x: number; y: number } | null>(null);

	return (
		<div
			ref={setNodeRef}
			style={style}
			{...listeners}
			{...attributes}
			className="mb-2 cursor-grab touch-manipulation select-none last:mb-0 active:cursor-grabbing"
		>
			<Card
				className={`relative cursor-pointer p-3 ${
					isDragging
						? "border-dashed border-accent-400 bg-accent-50/40 opacity-30 shadow-none dark:bg-accent-950/30"
						: "shadow-xs transition-shadow hover:shadow-sm"
				}`}
			>
				<TaskCardBody
					tarefa={tarefa}
					temColunaConcluida={temColunaConcluida}
					onAlternarConclusao={() => onAlternarConclusao(tarefa)}
					onPointerDown={(event) => {
						inicioPonteiro.current = { x: event.clientX, y: event.clientY };
					}}
					onClick={(event) => {
						const inicio = inicioPonteiro.current;

						// Arrastar o card não abre a tarefa: só o clique parado abre.
						if (
							inicio &&
							Math.hypot(event.clientX - inicio.x, event.clientY - inicio.y) > 6
						) {
							return;
						}

						onOpenTask?.(tarefa.id);
					}}
				/>
			</Card>
		</div>
	);
});

function TaskCardOverlay({ tarefa }: { tarefa: TaskBoardCard }) {
	return (
		<Card className="pointer-events-none relative w-[258px] rotate-[1.5deg] cursor-grabbing p-3 shadow-2xl ring-2 ring-accent-500">
			<TaskCardBody tarefa={tarefa} temColunaConcluida={false} />
		</Card>
	);
}

function TaskColumnOverlay({ coluna }: { coluna: TaskBoardColumn }) {
	const amostra = coluna.tasks
		.filter((tarefa) => tarefa.completed_at === null)
		.slice(0, 3);
	const restantes = Math.max(0, coluna.tasks.length - amostra.length);

	return (
		<section
			aria-hidden="true"
			className="pointer-events-none flex w-[min(85vw,300px)] rotate-[1deg] cursor-grabbing flex-col rounded-xl border border-accent-500 bg-surface/95 shadow-2xl ring-2 ring-accent-500 sm:w-[280px]"
		>
			<header className="flex items-center gap-2 border-b border-line px-3 py-2.5">
				<h2 className="truncate text-[12px] font-black tracking-wider text-ink-strong uppercase">
					{coluna.name}
				</h2>
				<span className="rounded-full bg-line px-2 py-0.5 text-[11px] font-bold text-ink">
					{coluna.tasks.length}
				</span>
			</header>
			<div className="flex flex-col gap-2 p-2.5">
				{amostra.map((tarefa) => (
					<Card key={tarefa.id} className="p-2.5 shadow-xs">
						<p className="truncate text-[13px] font-bold text-ink-strong">
							{tarefa.title}
						</p>
					</Card>
				))}
				{restantes > 0 ? (
					<p className="text-center text-[11px] font-semibold text-ink-muted">
						+{restantes} {restantes === 1 ? "tarefa" : "tarefas"}
					</p>
				) : null}
			</div>
		</section>
	);
}

function TaskCardBody({
	tarefa,
	temColunaConcluida: _temColunaConcluida,
	onAlternarConclusao,
	onPointerDown,
	onClick,
}: {
	tarefa: TaskBoardCard;
	temColunaConcluida: boolean;
	onAlternarConclusao?: () => void;
	onPointerDown?: React.PointerEventHandler<HTMLButtonElement>;
	onClick?: React.MouseEventHandler<HTMLButtonElement>;
}) {
	const pessoas = envolvidos(tarefa);
	const vencimento = formatarDataCurta(tarefa.due_at);
	const concluida = tarefa.completed_at !== null;
	const percentual =
		tarefa.subtasks_total > 0
			? Math.min(
					100,
					Math.round((tarefa.subtasks_done / tarefa.subtasks_total) * 100),
				)
			: 0;

	return (
		<>
			<div className="flex items-start gap-2">
				<label
					onPointerDown={(event) => event.stopPropagation()}
					className="relative z-10 mt-0.5 flex size-5 shrink-0 items-center justify-center"
				>
					<input
						type="checkbox"
						checked={concluida}
						disabled={!onAlternarConclusao}
						aria-label={`Marcar ${tarefa.title} como concluída`}
						onChange={onAlternarConclusao}
						className="peer size-5 cursor-pointer appearance-none rounded-full border-2 border-line-strong bg-surface transition-colors checked:border-success-500 checked:bg-success-500 disabled:cursor-not-allowed disabled:opacity-40"
					/>
					<span
						aria-hidden
						className="pointer-events-none absolute text-[10px] font-black text-white opacity-0 peer-checked:opacity-100"
					>
						✓
					</span>
				</label>

				{/* O botão do título cobre o card inteiro: um clique em qualquer
				    ponto abre a tarefa, sem transformar o card num elemento
				    interativo aninhado. */}
				<button
					type="button"
					onPointerDown={onPointerDown}
					onClick={onClick}
					aria-label={`Abrir ${tarefa.title}`}
					className="block min-w-0 flex-1 touch-manipulation text-left after:absolute after:inset-0 after:content-[]"
				>
					<p className="text-[13px] font-bold leading-tight text-ink-strong">
						{tarefa.title}
					</p>

					{tarefa.description ? (
						<p className="mt-1 line-clamp-2 text-[11px] text-ink-muted">
							{tarefa.description}
						</p>
					) : null}
				</button>
			</div>

			{tarefa.labels.length > 0 ? (
				<div className="mt-2 flex flex-wrap gap-1">
					{tarefa.labels.map((etiqueta) => (
						<span
							key={etiqueta.id}
							title={etiqueta.name}
							className="max-w-[160px] truncate rounded-full px-2 py-0.5 text-[10px] font-bold"
							style={{
								backgroundColor: etiqueta.color_hex,
								color: corTextoEtiqueta(etiqueta.color_hex),
							}}
						>
							{etiqueta.name}
						</span>
					))}
				</div>
			) : null}

			{tarefa.subtasks_total > 0 ? (
				<div className="mt-2">
					<div className="flex items-baseline justify-between gap-2 text-[11px]">
						<span className="font-bold text-ink-strong">
							{percentual}% Completados
						</span>
						<span className="font-semibold text-ink-muted">
							{tarefa.subtasks_done}/{tarefa.subtasks_total} subtarefas
						</span>
					</div>
					<ProgressBar
						className="mt-1"
						tone="success"
						value={tarefa.subtasks_done}
						max={tarefa.subtasks_total}
						label={`${tarefa.subtasks_done} de ${tarefa.subtasks_total} subtarefas concluídas`}
					/>
				</div>
			) : null}

			<div className="mt-2.5 flex items-center gap-2 border-t border-line/60 pt-2 text-[11px] text-ink-muted">
				<span className={`font-semibold ${PRIORITY_CLASS[tarefa.priority]}`}>
					⚑ {PRIORITY_LABEL[tarefa.priority]}
				</span>
				{vencimento ? <span>📅 {vencimento}</span> : null}
				{tarefa.comments_total > 0 ? (
					<span className="ml-auto">💬 {tarefa.comments_total}</span>
				) : null}
			</div>

			{pessoas.length > 0 ? (
				<div className="mt-2 flex flex-wrap items-center gap-1">
					{pessoas.slice(0, 3).map((pessoa) => (
						<span
							key={pessoa.id}
							className="flex max-w-full items-center gap-1 rounded-full border border-line bg-canvas py-0.5 pl-0.5 pr-2 text-[10px] font-semibold text-ink"
						>
							<Avatar name={pessoa.name} src={pessoa.avatar_url} size="xs" />
							<span className="truncate">{pessoa.name}</span>
						</span>
					))}
					{pessoas.length > 3 ? (
						<span className="text-[10px] font-bold text-ink-muted">
							+{pessoas.length - 3}
						</span>
					) : null}
				</div>
			) : null}
		</>
	);
}
