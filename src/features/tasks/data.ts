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
	avatar_url?: string | null;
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
	tarefas.splice(posicao, 0, {
		...card,
		column_id: destino.id,
		// Entrar numa coluna de concluído marca; sair limpa — o mesmo que o
		// backend faz (ASM-098), para o card não parecer pendente na hora.
		completed_at: destino.is_done
			? (card.completed_at ?? new Date().toISOString())
			: null,
	});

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

/**
 * Reordena (ou renomeia) uma coluna no quadro local, sem tocar no servidor.
 *
 * Espelha `ordenarColunas` do backend: reinsere a coluna na posição pedida e
 * normaliza `position` em `0..n-1` para dar resposta imediata ao arrasto.
 */
export function reordenarColunaNoBoard(
	board: TaskBoard,
	input: { id: string; position?: number; name?: string },
): TaskBoard {
	const indiceAtual = board.columns.findIndex(
		(coluna) => coluna.id === input.id,
	);

	if (indiceAtual < 0) return board;

	const atualizada = {
		...board.columns[indiceAtual],
		...(input.name !== undefined ? { name: input.name } : {}),
	};

	if (input.position === undefined) {
		return {
			...board,
			columns: board.columns.map((coluna, index) =>
				index === indiceAtual ? atualizada : coluna,
			),
		};
	}

	const semMovida = board.columns.filter((coluna) => coluna.id !== input.id);
	const posicao = Math.min(Math.max(input.position, 0), semMovida.length);
	const reordenadas = [...semMovida];
	reordenadas.splice(posicao, 0, atualizada);

	return {
		...board,
		columns: reordenadas.map((coluna, index) => ({
			...coluna,
			position: index,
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

import type { CommentViewItem } from "#/components/ui/CommentViewsBar";

/** Comentário como o painel exibe. */
export interface TaskCommentItem {
	id: string;
	author_id: string | null;
	author_name: string;
	author_avatar_url?: string | null;
	content: string;
	created_at: string;
	updated_at: string;
	views?: CommentViewItem[];
}

/** Quem já abriu a tarefa, com a primeira e a última vez. */
export interface TaskViewItem {
	user_id: string;
	name: string;
	avatar_url?: string | null;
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

/** Paleta de cores para marcadores de tarefas. */
export const PALETA_MARCADORES = [
	{ hex: "#8b5cf6", nome: "Roxo" },
	{ hex: "#d99b0e", nome: "Âmbar" },
	{ hex: "#dc2626", nome: "Vermelho" },
	{ hex: "#db2777", nome: "Rosa" },
	{ hex: "#92400e", nome: "Marrom" },
	{ hex: "#059669", nome: "Verde" },
	{ hex: "#2563eb", nome: "Azul" },
	{ hex: "#ea580c", nome: "Laranja" },
	{ hex: "#0891b2", nome: "Ciano" },
	{ hex: "#64748b", nome: "Cinza" },
] as const;

/** Limite de marcadores lembrados na seção "Recentemente usado por mim". */
export const MAX_MARCADORES_RECENTES = 6;

/**
 * Escolhe texto escuro ou claro conforme a luminância perceptiva do fundo
 * hexadecimal para manter contraste legível nas pílulas de marcadores.
 */
export function corTextoEtiqueta(hex: string): "#0f172a" | "#ffffff" {
	const limpo = hex.trim();

	if (!/^#[0-9a-fA-F]{6}$/.test(limpo)) {
		return "#ffffff";
	}

	const r = Number.parseInt(limpo.slice(1, 3), 16);
	const g = Number.parseInt(limpo.slice(3, 5), 16);
	const b = Number.parseInt(limpo.slice(5, 7), 16);
	const luminancia = (r * 299 + g * 587 + b * 114) / 1000;

	return luminancia >= 186 ? "#0f172a" : "#ffffff";
}

/** Chave do `localStorage` para marcadores recentes do usuário na página. */
export function chaveMarcadoresRecentes(
	userId: string,
	pageId: string,
): string {
	return `np:task-recent-labels:${userId}:${pageId}`;
}

/** Lê os IDs de marcadores recentemente usados pelo usuário nesta página. */
export function lerMarcadoresRecentes(
	userId: string,
	pageId: string,
): string[] {
	if (!userId || !pageId || typeof window === "undefined") return [];

	try {
		const bruto = window.localStorage.getItem(
			chaveMarcadoresRecentes(userId, pageId),
		);
		if (!bruto) return [];

		const parsed: unknown = JSON.parse(bruto);
		if (!Array.isArray(parsed)) return [];

		return parsed
			.filter((item): item is string => typeof item === "string" && item !== "")
			.slice(0, MAX_MARCADORES_RECENTES);
	} catch {
		return [];
	}
}

/** Registra um marcador como usado recentemente pelo usuário na página. */
export function registrarMarcadorRecente(
	userId: string,
	pageId: string,
	labelId: string,
	atual?: string[],
): string[] {
	const base = atual ?? lerMarcadoresRecentes(userId, pageId);
	const proximos = [labelId, ...base.filter((item) => item !== labelId)].slice(
		0,
		MAX_MARCADORES_RECENTES,
	);

	if (userId && pageId && typeof window !== "undefined") {
		try {
			window.localStorage.setItem(
				chaveMarcadoresRecentes(userId, pageId),
				JSON.stringify(proximos),
			);
		} catch {
			// Ignora falha de armazenamento (ex.: modo privado ou cota cheia).
		}
	}

	return proximos;
}

/** Tamanho máximo por anexo de tarefa (10 MB). */
export const TASK_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;

/** Extensões aceitas no seletor de arquivos das tarefas. */
export const TASK_ATTACHMENT_ACCEPT =
	".pdf,.png,.jpg,.jpeg,.webp,.gif,.txt,.csv,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip,.odt,.ods";

/** Arquivo anexado à tarefa. */
export interface TaskAttachmentItem {
	id: string;
	file_name: string;
	mime_type: string;
	size_bytes: number;
	author_id: string | null;
	author_name: string;
	created_at: string;
}

/** Prévia textual da primeira página de documentos retornada pelo backend. */
export interface TaskAttachmentTextPreview {
	kind: "text" | "csv";
	text: string;
	truncated: boolean;
}

/** Formata o tamanho de um arquivo em B, KB ou MB. */
export function formatarTamanhoArquivo(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Extrai a extensão em maiúsculas (`PDF`, `DOCX`, etc.) para selos visuais. */
export function extensaoArquivo(fileName: string): string {
	const ponto = fileName.lastIndexOf(".");
	if (ponto < 0 || ponto === fileName.length - 1) return "ARQ";
	return fileName.slice(ponto + 1).toUpperCase();
}

/** Classifica como a prévia do anexo deve ser renderizada na aba Arquivos. */
export function tipoPreviewAnexo(
	item: Pick<TaskAttachmentItem, "file_name" | "mime_type">,
): "image" | "pdf" | "document-text" | "other" {
	const mime = item.mime_type.split(";")[0].trim().toLowerCase();
	const ext = extensaoArquivo(item.file_name).toLowerCase();

	if (
		mime.startsWith("image/") ||
		["png", "jpg", "jpeg", "webp", "gif"].includes(ext)
	) {
		return "image";
	}

	if (mime === "application/pdf" || ext === "pdf") {
		return "pdf";
	}

	if (
		mime === "text/plain" ||
		mime === "text/csv" ||
		mime ===
			"application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
		mime === "application/vnd.oasis.opendocument.text" ||
		["txt", "csv", "docx", "odt"].includes(ext)
	) {
		return "document-text";
	}

	return "other";
}

/** Quebra linhas CSV simples (vírgula ou ponto-e-vírgula) para exibição em tabela. */
export function parsearLinhasCsv(texto: string): string[][] {
	const linhas = texto
		.split(/\r?\n/)
		.map((linha) => linha.trim())
		.filter(Boolean);

	if (linhas.length === 0) return [];

	const separador =
		(linhas[0].match(/;/g)?.length ?? 0) > (linhas[0].match(/,/g)?.length ?? 0)
			? ";"
			: ",";

	return linhas.map((linha) =>
		linha.split(separador).map((celula) => celula.replace(/^"|"$/g, "").trim()),
	);
}
