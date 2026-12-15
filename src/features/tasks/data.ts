/**
 * Tipos e regras puras do quadro de tarefas.
 *
 * Aqui mora o que a tela precisa saber sem falar com o servidor: o formato do
 * quadro, o vocabulário de prioridade e a função que move um card no quadro
 * local — é ela que faz a atualização otimista e o rollback.
 */

export type TaskPriority = "BAIXA" | "NORMAL" | "ALTA" | "URGENTE";

export interface TaskPerson {
	id: string;
	name: string;
}

export interface TaskLabelItem {
	id: string;
	name: string;
	color_hex: string;
}

/** Card do quadro — o mesmo dado da visão Lista. */
export interface TaskBoardCard {
	id: string;
	column_id: string;
	title: string;
	description: string | null;
	priority: TaskPriority;
	due_at: string | null;
	completed_at: string | null;
	position: number;
	assignee: TaskPerson | null;
	participants: TaskPerson[];
	labels: TaskLabelItem[];
	subtasks_total: number;
	subtasks_done: number;
	comments_total: number;
}

export interface TaskBoardColumn {
	id: string;
	name: string;
	position: number;
	color_hex: string | null;
	is_done: boolean;
	tasks: TaskBoardCard[];
}

export interface TaskBoard {
	page: { id: string; name: string; description: string | null };
	columns: TaskBoardColumn[];
}

/** Coluna como `POST`/`PATCH` devolvem. */
export interface TaskColumn {
	id: string;
	page_id: string;
	name: string;
	position: number;
	color_hex: string | null;
	is_done: boolean;
}

/** Membro da página. */
export interface TaskPageMember {
	user_id: string;
	name: string;
	email: string;
	added_at: string;
}

/** Pessoa com acesso ao módulo (`GET /tasks/access`). */
export interface TaskAccessItem {
	user_id: string;
	name: string;
	email: string;
	granted_by: { id: string; name: string } | null;
	created_at: string;
}

export const PRIORITY_LABEL: Record<TaskPriority, string> = {
	BAIXA: "Baixa",
	NORMAL: "Normal",
	ALTA: "Alta",
	URGENTE: "Urgente",
};

export const PRIORITY_CLASS: Record<TaskPriority, string> = {
	BAIXA: "text-ink-muted",
	NORMAL: "text-sky-600 dark:text-sky-400",
	ALTA: "text-amber-600 dark:text-amber-400",
	URGENTE: "text-rose-600 dark:text-rose-400",
};

/** Data curta no padrão brasileiro (`DD/MM`), ou `null` quando não há data. */
export function formatarDataCurta(iso: string | null): string | null {
	if (!iso) return null;

	const data = new Date(iso);

	if (Number.isNaN(data.getTime())) return null;

	return data.toLocaleDateString("pt-BR", {
		day: "2-digit",
		month: "2-digit",
		timeZone: "America/Sao_Paulo",
	});
}

/** A tarefa está concluída? (entrar numa coluna de concluído marca; sair limpa) */
export function tarefaConcluida(tarefa: TaskBoardCard): boolean {
	return tarefa.completed_at !== null;
}

/**
 * Move um card no quadro local, sem tocar no servidor.
 *
 * É a atualização otimista: a tela muda na hora e, se a chamada falhar, o
 * `useMoveTask` devolve o quadro anterior. A posição das duas colunas é
 * normalizada, como o backend faz.
 */
export function moverCardNoBoard(
	board: TaskBoard,
	input: { id: string; column_id: string; position: number },
): TaskBoard {
	const card = board.columns
		.flatMap((coluna) => coluna.tasks)
		.find((tarefa) => tarefa.id === input.id);

	if (!card) return board;

	const semCard = board.columns.map((coluna) => ({
		...coluna,
		tasks: coluna.tasks.filter((tarefa) => tarefa.id !== input.id),
	}));

	const destino = semCard.find((coluna) => coluna.id === input.column_id);

	if (!destino) return board;

	const posicao = Math.min(Math.max(input.position, 0), destino.tasks.length);
	const tarefas = [...destino.tasks];
	tarefas.splice(posicao, 0, { ...card, column_id: destino.id });

	const colunas = semCard.map((coluna) =>
		coluna.id === destino.id ? { ...coluna, tasks: tarefas } : coluna,
	);

	return {
		...board,
		columns: colunas.map((coluna) => ({
			...coluna,
			tasks: coluna.tasks.map((tarefa, index) => ({
				...tarefa,
				position: index,
			})),
		})),
	};
}

/** Tarefas da coluna depois da busca e do recolhimento das concluídas. */
export function tarefasVisiveis(
	coluna: TaskBoardColumn,
	busca: string,
	mostrarConcluidas: boolean,
): TaskBoardCard[] {
	const termo = busca.trim().toLowerCase();

	return coluna.tasks.filter((tarefa) => {
		if (!mostrarConcluidas && tarefaConcluida(tarefa)) return false;
		if (termo === "") return true;

		return (
			tarefa.title.toLowerCase().includes(termo) ||
			(tarefa.description ?? "").toLowerCase().includes(termo)
		);
	});
}

/** Quantas tarefas concluídas a coluna esconde. */
export function totalConcluidas(coluna: TaskBoardColumn): number {
	return coluna.tasks.filter(tarefaConcluida).length;
}

/** As pessoas envolvidas: responsável primeiro, depois os participantes. */
export function envolvidos(tarefa: TaskBoardCard): TaskPerson[] {
	const pessoas: TaskPerson[] = [];

	if (tarefa.assignee) pessoas.push(tarefa.assignee);

	for (const participante of tarefa.participants) {
		if (!pessoas.some((pessoa) => pessoa.id === participante.id)) {
			pessoas.push(participante);
		}
	}

	return pessoas;
}

/** Comentário como o painel exibe. */
export interface TaskCommentItem {
	id: string;
	author_id: string | null;
	author_name: string;
	content: string;
	created_at: string;
	updated_at: string;
}

/** Quem já abriu a tarefa, com a primeira e a última vez. */
export interface TaskViewItem {
	user_id: string;
	name: string;
	first_viewed_at: string;
	last_viewed_at: string;
}

export interface GrupoDeComentarios {
	/** Data do grupo no formato brasileiro (`DD/MM/AAAA`). */
	data: string;
	comentarios: TaskCommentItem[];
}

/** Data e hora curtas no fuso fixo do produto. */
export function dataHoraCurta(iso: string): string {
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

/** Só a hora, no fuso fixo do produto. */
export function horaCurta(iso: string): string {
	const data = new Date(iso);

	if (Number.isNaN(data.getTime())) return "";

	return data.toLocaleTimeString("pt-BR", {
		hour: "2-digit",
		minute: "2-digit",
		timeZone: "America/Sao_Paulo",
	});
}

/** Comentários agrupados por dia, na ordem em que foram escritos. */
export function agruparComentariosPorData(
	comentarios: TaskCommentItem[],
): GrupoDeComentarios[] {
	const grupos = new Map<string, TaskCommentItem[]>();

	for (const comentario of comentarios) {
		const data = new Date(comentario.created_at);

		if (Number.isNaN(data.getTime())) continue;

		const chave = data.toLocaleDateString("pt-BR", {
			day: "2-digit",
			month: "2-digit",
			year: "numeric",
			timeZone: "America/Sao_Paulo",
		});
		const lista = grupos.get(chave);

		if (lista) {
			lista.push(comentario);
		} else {
			grupos.set(chave, [comentario]);
		}
	}

	return [...grupos.entries()].map(([data, itens]) => ({
		data,
		comentarios: itens,
	}));
}
