import {
	type CollisionDetection,
	closestCenter,
	closestCorners,
	DndContext,
	type DragEndEvent,
	KeyboardSensor,
	PointerSensor,
	pointerWithin,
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
import type { CSSProperties, FormEvent } from "react";
import { useMemo, useRef, useState } from "react";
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
	useUpdateTaskColumn,
} from "./api";
import {
	corTextoEtiqueta,
	envolvidos,
	formatarDataCurta,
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
	const [arrastando, setArrastando] = useState(false);

	const colunas = board.columns;
	const sensors = useSensors(
		useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
		useSensor(KeyboardSensor, {
			coordinateGetter: sortableKeyboardCoordinates,
		}),
	);

	function mover(cardId: string, colunaId: string, posicao: number) {
		setFalha("");
		moveTask.mutate(
			{ id: cardId, column_id: colunaId, position: posicao },
			{
				onError: (erro: unknown) =>
					setFalha(mensagemDeErro(erro, "Não foi possível mover a tarefa.")),
			},
		);
	}

	function handleDragEnd(event: DragEndEvent) {
		const { active, over } = event;

		if (!over) return;

		const ativoId = String(active.id);
		const alvoId = String(over.id);

		// Arrasto de coluna: o cabeçalho é a alça.
		if (active.data.current?.tipo === "coluna") {
			const origem = colunas.findIndex((coluna) => coluna.id === ativoId);
			const destino = resolverDestinoColuna(colunas, alvoId);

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
		const card = colunas
			.flatMap((coluna) => coluna.tasks)
			.find((tarefa) => tarefa.id === cardId);

		if (!card) return;

		const colunaDestino =
			colunas.find((coluna) => coluna.id === alvoId) ??
			colunas.find((coluna) =>
				coluna.tasks.some((tarefa) => tarefa.id === alvoId),
			);

		if (!colunaDestino) return;

		const semCard = colunaDestino.tasks.filter(
			(tarefa) => tarefa.id !== cardId,
		);
		const indice = colunaDestino.tasks.findIndex(
			(tarefa) => tarefa.id === alvoId,
		);
		const posicao =
			alvoId === colunaDestino.id
				? semCard.length
				: Math.min(indice < 0 ? semCard.length : indice, semCard.length);
		const indiceAtual = colunaDestino.tasks.findIndex(
			(tarefa) => tarefa.id === cardId,
		);

		if (colunaDestino.id === card.column_id && posicao === indiceAtual) return;

		mover(cardId, colunaDestino.id, posicao);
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

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-2">
			{falha ? (
				<p role="alert" className="text-xs font-semibold text-brand-600">
					{falha}
				</p>
			) : null}

			<DndContext
				sensors={sensors}
				collisionDetection={detectarColisaoNoQuadro}
				onDragStart={() => setArrastando(true)}
				onDragCancel={() => setArrastando(false)}
				onDragEnd={(event) => {
					setArrastando(false);
					handleDragEnd(event);
				}}
			>
				<nav
					aria-label="Atalhos das listas de tarefas"
					className="flex gap-1.5 overflow-x-auto pb-1 lg:hidden"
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

				<div
					className={`flex min-h-0 flex-1 ${
						arrastando ? "" : "snap-x snap-mandatory"
					} scroll-px-3 gap-3 overflow-x-auto overscroll-x-contain pb-2 sm:snap-none`}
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
								onMoverCard={mover}
								onOpenTask={onOpenTask}
							/>
						))}
					</SortableContext>

					<div className="w-[min(85vw,300px)] shrink-0 snap-start sm:w-[280px]">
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
	onMoverCard: (cardId: string, colunaId: string, posicao: number) => void;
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
	onMoverCard,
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
	const estilo: CSSProperties = {
		...(transform
			? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
			: {}),
		...(transition ? { transition } : {}),
		...(isDragging ? { zIndex: 30 } : {}),
	};
	const [mostrarConcluidas, setMostrarConcluidas] = useState(false);
	const [renomeando, setRenomeando] = useState<string | null>(null);

	const visiveis = tarefasVisiveis(coluna, busca, mostrarConcluidas);
	const concluidas = totalConcluidas(coluna);
	const ids = useMemo(() => visiveis.map((tarefa) => tarefa.id), [visiveis]);
	const indice = colunas.findIndex((item) => item.id === coluna.id);

	function confirmarRenomeacao(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();

		const nome = (renomeando ?? "").trim();

		if (nome !== "" && nome !== coluna.name) onRenomear(nome);

		setRenomeando(null);
	}

	return (
		<section
			id={`task-col-${coluna.id}`}
			ref={setNodeRef}
			style={estilo}
			aria-label={coluna.name}
			className={`flex h-full min-h-[300px] max-h-[calc(100dvh-16rem)] w-[min(85vw,300px)] shrink-0 snap-start flex-col rounded-xl border border-line bg-ink-soft/40 sm:min-h-0 sm:max-h-none sm:w-[280px] ${
				isDragging ? "opacity-85 shadow-lg ring-2 ring-accent-500" : ""
			}`}
		>
			<header
				{...listeners}
				{...attributes}
				className="flex shrink-0 cursor-grab touch-none select-none items-center gap-2 border-b border-line px-3 py-2.5 active:cursor-grabbing"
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
							onKeyDown={(event) => {
								if (event.key === "Escape") setRenomeando(null);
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
				className={`min-h-0 flex-1 overflow-y-auto overscroll-contain p-2.5 transition-colors ${
					isOver ? "bg-accent-50/60" : ""
				}`}
			>
				<SortableContext items={ids} strategy={verticalListSortingStrategy}>
					{visiveis.map((tarefa) => (
						<TaskCardView
							key={tarefa.id}
							tarefa={tarefa}
							colunas={colunas}
							onMover={onMoverCard}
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

function TaskCardView({
	tarefa,
	colunas,
	onMover,
	onOpenTask,
}: {
	tarefa: TaskBoardCard;
	colunas: TaskBoardColumn[];
	onMover: (cardId: string, colunaId: string, posicao: number) => void;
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
	const style: CSSProperties = {
		...(transform
			? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
			: {}),
		...(transition ? { transition } : {}),
		...(isDragging ? { zIndex: 20 } : {}),
	};
	const pessoas = envolvidos(tarefa);
	const vencimento = formatarDataCurta(tarefa.due_at);
	const inicioPonteiro = useRef<{ x: number; y: number } | null>(null);
	const colunaConcluida = colunas.find((coluna) => coluna.is_done);
	const concluida = tarefa.completed_at !== null;
	const percentual =
		tarefa.subtasks_total > 0
			? Math.min(
					100,
					Math.round((tarefa.subtasks_done / tarefa.subtasks_total) * 100),
				)
			: 0;

	// Marcar conclusão move o card para a coluna de concluído (e volta para a
	// primeira coluna em aberto ao desmarcar) — o mesmo caminho do arrasto.
	function alternarConclusao() {
		if (!colunaConcluida) return;

		const alvo = concluida
			? colunas.find((coluna) => !coluna.is_done)
			: colunaConcluida;

		if (!alvo) return;

		const posicao = alvo.tasks.filter((item) => item.id !== tarefa.id).length;

		onMover(tarefa.id, alvo.id, posicao);
	}

	return (
		<div
			ref={setNodeRef}
			style={style}
			{...listeners}
			{...attributes}
			className="mb-2 last:mb-0"
		>
			<Card
				className={`relative cursor-pointer p-3 shadow-xs transition-all hover:shadow-sm ${
					isDragging ? "opacity-50 ring-2 ring-accent-500" : ""
				}`}
			>
				<div className="flex items-start gap-2">
					<label
						onPointerDown={(event) => event.stopPropagation()}
						className="relative z-10 mt-0.5 flex size-5 shrink-0 items-center justify-center"
					>
						<input
							type="checkbox"
							checked={concluida}
							disabled={!colunaConcluida}
							aria-label={`Marcar ${tarefa.title} como concluída`}
							onChange={alternarConclusao}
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
						onPointerDown={(event) => {
							inicioPonteiro.current = { x: event.clientX, y: event.clientY };
						}}
						onClick={(event) => {
							const inicio = inicioPonteiro.current;

							// Arrastar o card não abre a tarefa: só o clique parado abre.
							if (
								inicio &&
								Math.hypot(event.clientX - inicio.x, event.clientY - inicio.y) >
									6
							) {
								return;
							}

							onOpenTask?.(tarefa.id);
						}}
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
								<Avatar name={pessoa.name} size="xs" />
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
			</Card>
		</div>
	);
}
