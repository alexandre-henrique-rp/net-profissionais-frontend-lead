/**
 * Hooks de dados do módulo Tarefas (Módulo 08).
 *
 * As chamadas passam pelo `apiFetch` (envelope + `ApiError`). A lista de páginas
 * só é consultada quando a pessoa tem acesso ao módulo: sem acesso o backend
 * responde 403, e a sidebar não precisa provocar esse erro para saber que o
 * menu não deve aparecer.
 *
 * Mover um card é a única escrita com atualização otimista do projeto: a tela
 * muda na hora e, se o servidor recusar, o quadro anterior volta.
 */

import {
	queryOptions,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { triggerCompletionCelebration } from "#/components/ui/CompletionCelebration";
import { apiDownload, apiFetch, saveDownloadedFile } from "#/lib/api";
import {
	moverCardNoBoard,
	reordenarColunaNoBoard,
	type TaskAccessItem,
	type TaskAttachmentItem,
	type TaskAttachmentTextPreview,
	type TaskBoard,
	type TaskBoardCard,
	type TaskColumn,
	type TaskCommentItem,
	type TaskLabelItem,
	type TaskPageMember,
	type TaskPerson,
	type TaskPriority,
	type TaskViewItem,
} from "./data";

/** Resposta de `GET /tasks/access/me`. */
export interface TaskAccess {
	has_access: boolean;
}

/** Página de tarefas como o backend devolve. */
export interface TaskPage {
	id: string;
	name: string;
	description: string | null;
	position: number;
	archived_at: string | null;
	created_at: string;
	created_by: { id: string; name: string } | null;
	members_count: number;
}

export const taskAccessQueryKey = ["tasks", "access", "me"] as const;

export function taskAccessQueryOptions() {
	return queryOptions({
		queryKey: taskAccessQueryKey,
		queryFn: () => apiFetch<TaskAccess>("/tasks/access/me"),
		// Sem acesso é resposta válida; falha de rede não repete e o menu some.
		retry: false,
	});
}

export const taskPagesQueryKey = ["tasks", "pages"] as const;

export function taskPagesQueryOptions() {
	return queryOptions({
		queryKey: taskPagesQueryKey,
		queryFn: () => apiFetch<TaskPage[]>("/tasks/pages"),
		retry: false,
	});
}

/** A pessoa tem acesso ao módulo Tarefas? */
export function useTaskAccess() {
	return useQuery(taskAccessQueryOptions());
}

/** Páginas de que a pessoa é membro (o Admin recebe todas). */
export function useTaskPages(hasAccess: boolean) {
	return useQuery({ ...taskPagesQueryOptions(), enabled: hasAccess });
}

/** Corpo de `POST /tasks/pages`. */
export interface CreateTaskPageInput {
	name: string;
	description?: string | null;
}

/** Cria uma página e recarrega a lista do menu. */
export function useCreateTaskPage() {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (input: CreateTaskPageInput) =>
			apiFetch<TaskPage>("/tasks/pages", {
				method: "POST",
				body: {
					name: input.name,
					description: input.description ?? null,
				},
			}),
		onSuccess: () => client.invalidateQueries({ queryKey: taskPagesQueryKey }),
	});
}

// --------------------------------------------------------------------- quadro

export const taskBoardQueryKey = (pageId: string) =>
	["tasks", "board", pageId] as const;

export function taskBoardQueryOptions(pageId: string) {
	return queryOptions({
		queryKey: taskBoardQueryKey(pageId),
		queryFn: () => apiFetch<TaskBoard>(`/tasks/pages/${pageId}/board`),
		retry: false,
	});
}

/** Quadro da página: colunas, tarefas e contadores numa consulta só. */
export function useTaskBoard(pageId: string, enabled = true) {
	return useQuery({ ...taskBoardQueryOptions(pageId), enabled });
}

function invalidateBoard(
	client: ReturnType<typeof useQueryClient>,
	pageId: string,
) {
	return client.invalidateQueries({ queryKey: taskBoardQueryKey(pageId) });
}

/** `POST /tasks/pages/:id/columns`. */
export function useCreateTaskColumn(pageId: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (input: { name: string; is_done?: boolean }) =>
			apiFetch<TaskColumn>(`/tasks/pages/${pageId}/columns`, {
				method: "POST",
				body: { name: input.name, is_done: input.is_done ?? false },
			}),
		onSuccess: () => invalidateBoard(client, pageId),
	});
}

/** `PATCH /tasks/columns/:id` — renomear, reordenar e marcar como concluído. */
export function useUpdateTaskColumn(pageId: string) {
	const client = useQueryClient();
	const key = taskBoardQueryKey(pageId);

	return useMutation({
		mutationFn: (input: {
			id: string;
			name?: string;
			position?: number;
			is_done?: boolean;
		}) => {
			const { id, ...body } = input;

			return apiFetch<TaskColumn>(`/tasks/columns/${id}`, {
				method: "PATCH",
				body,
			});
		},
		onMutate: async (input) => {
			if (input.position === undefined && input.name === undefined) {
				return undefined;
			}

			const cancelamento = client.cancelQueries({ queryKey: key });
			const anterior = client.getQueryData<TaskBoard>(key);

			if (anterior) {
				client.setQueryData<TaskBoard>(
					key,
					reordenarColunaNoBoard(anterior, input),
				);
			}

			await cancelamento;

			return { anterior };
		},
		onError: (_erro, _input, contexto) => {
			if (contexto?.anterior) {
				client.setQueryData(key, contexto.anterior);
			}
		},
		onSettled: (_data, _error, input) => {
			void invalidateBoard(client, pageId);
			void client.invalidateQueries({ queryKey: taskDetailQueryKey(input.id) });
		},
	});
}

/** `DELETE /tasks/columns/:id?move_to=` — com tarefa, o destino é obrigatório. */
export function useDeleteTaskColumn(pageId: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (input: { id: string; moveTo?: string }) =>
			apiFetch<{ deleted: true; id: string; moved: number }>(
				`/tasks/columns/${input.id}`,
				{ method: "DELETE", query: { move_to: input.moveTo } },
			),
		onSuccess: () => invalidateBoard(client, pageId),
	});
}

/** `POST /tasks/columns/:id/restore` — o "Desfazer" da exclusão da coluna. */
export function useRestoreTaskColumn(pageId: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (columnId: string) =>
			apiFetch<TaskColumn>(`/tasks/columns/${columnId}/restore`, {
				method: "POST",
			}),
		onSuccess: () => invalidateBoard(client, pageId),
	});
}

/** `POST /tasks/pages/:id/tasks` — criação rápida: só o título, já inserida no topo da coluna. */
export function useCreateTask(pageId: string) {
	const client = useQueryClient();
	const key = taskBoardQueryKey(pageId);

	return useMutation({
		mutationFn: (input: { column_id: string; title: string }) =>
			apiFetch<TaskBoardCard>(`/tasks/pages/${pageId}/tasks`, {
				method: "POST",
				body: input,
			}),
		onSuccess: (criada, input) => {
			client.setQueryData<TaskBoard>(key, (atual) => {
				if (!atual) return atual;

				return {
					...atual,
					columns: atual.columns.map((coluna) => {
						if (coluna.id !== input.column_id) return coluna;

						const restantes = coluna.tasks.filter(
							(tarefa) => tarefa.id !== criada.id,
						);

						return {
							...coluna,
							tasks: [criada, ...restantes].map((tarefa, index) => ({
								...tarefa,
								position: index,
							})),
						};
					}),
				};
			});
			void invalidateBoard(client, pageId);
		},
	});
}

/**
 * `PATCH /tasks/:id` — mover o card, com atualização otimista e rollback.
 *
 * É a primeira atualização otimista do projeto: o quadro muda antes da
 * resposta e volta ao estado anterior se o servidor recusar.
 */
export function useMoveTask(pageId: string) {
	const client = useQueryClient();
	const key = taskBoardQueryKey(pageId);

	return useMutation({
		mutationFn: (input: { id: string; column_id: string; position: number }) =>
			apiFetch<{
				id: string;
				column_id: string;
				position: number;
				completed_at: string | null;
			}>(`/tasks/${input.id}`, {
				method: "PATCH",
				body: { column_id: input.column_id, position: input.position },
			}),
		onMutate: async (input) => {
			const cancelamento = client.cancelQueries({ queryKey: key });
			const anterior = client.getQueryData<TaskBoard>(key);
			const wasCompleted =
				anterior?.columns
					.flatMap((coluna) => coluna.tasks)
					.find((tarefa) => tarefa.id === input.id)?.completed_at != null;

			if (anterior) {
				client.setQueryData<TaskBoard>(key, moverCardNoBoard(anterior, input));
			}

			await cancelamento;

			return { anterior, wasCompleted };
		},
		onSuccess: (updated, _input, contexto) => {
			if (contexto && !contexto.wasCompleted && Boolean(updated.completed_at)) {
				triggerCompletionCelebration();
			}
		},
		onError: (_erro, _input, contexto) => {
			if (contexto?.anterior) {
				client.setQueryData(key, contexto.anterior);
			}
		},
		onSettled: (_data, _error, input) => {
			void invalidateBoard(client, pageId);
			void client.invalidateQueries({ queryKey: taskDetailQueryKey(input.id) });
		},
	});
}

// ------------------------------------------------------------------- membros

export const taskPageMembersQueryKey = (pageId: string) =>
	["tasks", "pages", pageId, "members"] as const;

/** `GET /tasks/pages/:id/members`. */
export function useTaskPageMembers(pageId: string, enabled = true) {
	return useQuery({
		queryKey: taskPageMembersQueryKey(pageId),
		queryFn: () => apiFetch<TaskPageMember[]>(`/tasks/pages/${pageId}/members`),
		enabled,
		retry: false,
	});
}

/** `POST /tasks/pages/:id/members`. */
export function useAddTaskPageMembers(pageId: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (userIds: string[]) =>
			apiFetch<TaskPageMember[]>(`/tasks/pages/${pageId}/members`, {
				method: "POST",
				body: { user_ids: userIds },
			}),
		onSuccess: () => {
			void client.invalidateQueries({
				queryKey: taskPageMembersQueryKey(pageId),
			});
			void client.invalidateQueries({ queryKey: taskPagesQueryKey });
			void client.invalidateQueries({ queryKey: taskAccessListQueryKey });
		},
	});
}

/** `DELETE /tasks/pages/:id/members/:userId`. */
export function useRemoveTaskPageMember(pageId: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (userId: string) =>
			apiFetch<{ deleted: true; page_id: string; user_id: string }>(
				`/tasks/pages/${pageId}/members/${userId}`,
				{ method: "DELETE" },
			),
		onSuccess: () => {
			void client.invalidateQueries({
				queryKey: taskPageMembersQueryKey(pageId),
			});
			void client.invalidateQueries({ queryKey: taskPagesQueryKey });
			void client.invalidateQueries({ queryKey: taskAccessListQueryKey });
		},
	});
}

export const taskAccessListQueryKey = ["tasks", "access"] as const;

/** `GET /tasks/access` — quem tem acesso ao módulo (Administrador). */
export function useTaskAccessList(enabled = true) {
	return useQuery({
		queryKey: taskAccessListQueryKey,
		queryFn: () => apiFetch<TaskAccessItem[]>("/tasks/access"),
		enabled,
		retry: false,
	});
}

/** `POST /tasks/access` — concede acesso ao módulo (Administrador). */
export function useGrantTaskAccess() {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (userId: string) =>
			apiFetch<TaskAccessItem>("/tasks/access", {
				method: "POST",
				body: { user_id: userId },
			}),
		onSuccess: () => {
			void client.invalidateQueries({ queryKey: taskAccessListQueryKey });
			void client.invalidateQueries({ queryKey: taskAccessQueryKey });
			void client.invalidateQueries({ queryKey: taskPagesQueryKey });
		},
	});
}

/** `DELETE /tasks/access/:userId` — revoga o acesso e os vínculos de membro. */
export function useRevokeTaskAccess() {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (userId: string) =>
			apiFetch<{
				deleted: true;
				user_id: string;
				memberships_removed: number;
			}>(`/tasks/access/${userId}`, { method: "DELETE" }),
		onSuccess: () => {
			void client.invalidateQueries({ queryKey: taskAccessListQueryKey });
			void client.invalidateQueries({ queryKey: taskPagesQueryKey });
		},
	});
}

// ------------------------------------------------------------------- painel

/** Subtarefa como o painel a exibe. */
export interface TaskDetailSubtask {
	id: string;
	title: string;
	completed: boolean;
	position: number;
}

/** Tarefa completa: o que o painel mostra. */
export interface TaskDetail {
	id: string;
	page_id: string;
	column_id: string;
	title: string;
	description: string | null;
	priority: TaskPriority;
	due_at: string | null;
	completed_at: string | null;
	position: number;
	created_at: string;
	created_by: { id: string; name: string } | null;
	assignee: TaskPerson | null;
	participants: TaskPerson[];
	labels: TaskLabelItem[];
	subtasks: TaskDetailSubtask[];
	subtasks_total: number;
	subtasks_done: number;
	comments: TaskCommentItem[];
	views: TaskViewItem[];
	attachments?: TaskAttachmentItem[];
}

export const taskDetailQueryKey = (taskId: string) =>
	["tasks", "detail", taskId] as const;

/** `GET /tasks/:id` — a tarefa aberta no painel. */
export function useTaskDetail(taskId: string | null) {
	return useQuery({
		queryKey: taskDetailQueryKey(taskId ?? "nenhuma"),
		queryFn: () => apiFetch<TaskDetail>(`/tasks/${taskId}`),
		enabled: taskId !== null,
		retry: false,
	});
}

/** Campos editáveis no painel. */
export interface UpdateTaskInput {
	title?: string;
	description?: string | null;
	assignee_id?: string | null;
	due_at?: string | null;
	priority?: TaskPriority;
	completed?: boolean;
}

/**
 * Conclui ou reabre uma tarefa com atualização otimista no quadro e no painel,
 * garantindo feedback imediato em card, lista e detalhe.
 */
export function useToggleTaskCompleted(pageId: string) {
	const client = useQueryClient();
	const boardKey = taskBoardQueryKey(pageId);

	return useMutation({
		mutationFn: (input: { id: string; completed: boolean }) =>
			apiFetch<TaskDetail>(`/tasks/${input.id}`, {
				method: "PATCH",
				body: { completed: input.completed },
			}),
		onMutate: async (input) => {
			const detailKey = taskDetailQueryKey(input.id);
			await Promise.all([
				client.cancelQueries({ queryKey: boardKey }),
				client.cancelQueries({ queryKey: detailKey }),
			]);

			const previousBoard = client.getQueryData<TaskBoard>(boardKey);
			const previousDetail = client.getQueryData<TaskDetail>(detailKey);
			const completedAt = input.completed ? new Date().toISOString() : null;

			if (previousBoard) {
				const doneColumn = previousBoard.columns.find((col) => col.is_done);
				const firstOpenColumn = previousBoard.columns.find(
					(col) => !col.is_done,
				);
				const currentColumn = previousBoard.columns.find((col) =>
					col.tasks.some((task) => task.id === input.id),
				);

				if (
					input.completed &&
					doneColumn &&
					currentColumn?.id !== doneColumn.id
				) {
					client.setQueryData<TaskBoard>(
						boardKey,
						moverCardNoBoard(previousBoard, {
							id: input.id,
							column_id: doneColumn.id,
							position: 0,
						}),
					);
				} else if (
					!input.completed &&
					currentColumn?.is_done &&
					firstOpenColumn
				) {
					client.setQueryData<TaskBoard>(
						boardKey,
						moverCardNoBoard(previousBoard, {
							id: input.id,
							column_id: firstOpenColumn.id,
							position: 0,
						}),
					);
				} else {
					client.setQueryData<TaskBoard>(boardKey, {
						...previousBoard,
						columns: previousBoard.columns.map((col) => ({
							...col,
							tasks: col.tasks.map((task) =>
								task.id === input.id
									? { ...task, completed_at: completedAt }
									: task,
							),
						})),
					});
				}
			}

			if (previousDetail) {
				client.setQueryData<TaskDetail>(detailKey, {
					...previousDetail,
					completed_at: completedAt,
				});
			}

			return { previousBoard, previousDetail, detailKey };
		},
		onSuccess: (updated, input) => {
			if (input.completed && Boolean(updated.completed_at)) {
				triggerCompletionCelebration();
			}
		},
		onError: (_erro, _input, contexto) => {
			if (contexto?.previousBoard) {
				client.setQueryData(boardKey, contexto.previousBoard);
			}
			if (contexto?.previousDetail && contexto.detailKey) {
				client.setQueryData(contexto.detailKey, contexto.previousDetail);
			}
		},
		onSettled: (_data, _error, input) => {
			void invalidateBoard(client, pageId);
			void client.invalidateQueries({ queryKey: taskDetailQueryKey(input.id) });
		},
	});
}

/** `PATCH /tasks/:id` — salva um campo com atualização otimista e rollback. */
export function useUpdateTask(pageId: string, taskId: string) {
	const client = useQueryClient();
	const detailKey = taskDetailQueryKey(taskId);
	const boardKey = taskBoardQueryKey(pageId);

	return useMutation({
		mutationFn: (input: UpdateTaskInput) =>
			apiFetch<TaskDetail>(`/tasks/${taskId}`, {
				method: "PATCH",
				body: input,
			}),
		onMutate: async (input) => {
			await Promise.all([
				client.cancelQueries({ queryKey: detailKey }),
				client.cancelQueries({ queryKey: boardKey }),
			]);

			const previousDetail = client.getQueryData<TaskDetail>(detailKey);
			const previousBoard = client.getQueryData<TaskBoard>(boardKey);
			const membros = client.getQueryData<TaskPageMember[]>(
				taskPageMembersQueryKey(pageId),
			);

			const resolveAssignee = (): TaskPerson | null | undefined => {
				if (input.assignee_id === undefined) return undefined;
				if (input.assignee_id === null) return null;
				const membro = membros?.find(
					(item) => item.user_id === input.assignee_id,
				);
				if (membro) {
					return {
						id: membro.user_id,
						name: membro.name,
						avatar_url: membro.avatar_url ?? null,
					};
				}
				return previousDetail?.assignee?.id === input.assignee_id
					? previousDetail.assignee
					: undefined;
			};

			const nextAssignee = resolveAssignee();

			if (previousDetail) {
				client.setQueryData<TaskDetail>(detailKey, {
					...previousDetail,
					...(input.title !== undefined ? { title: input.title } : {}),
					...(input.description !== undefined
						? { description: input.description }
						: {}),
					...(input.priority !== undefined ? { priority: input.priority } : {}),
					...(input.due_at !== undefined ? { due_at: input.due_at } : {}),
					...(nextAssignee !== undefined ? { assignee: nextAssignee } : {}),
				});
			}

			if (previousBoard) {
				client.setQueryData<TaskBoard>(boardKey, {
					...previousBoard,
					columns: previousBoard.columns.map((coluna) => ({
						...coluna,
						tasks: coluna.tasks.map((task) =>
							task.id === taskId
								? {
										...task,
										...(input.title !== undefined
											? { title: input.title }
											: {}),
										...(input.description !== undefined
											? { description: input.description }
											: {}),
										...(input.priority !== undefined
											? { priority: input.priority }
											: {}),
										...(input.due_at !== undefined
											? { due_at: input.due_at }
											: {}),
										...(nextAssignee !== undefined
											? { assignee: nextAssignee }
											: {}),
									}
								: task,
						),
					})),
				});
			}

			return { previousDetail, previousBoard };
		},
		onError: (_erro, _input, contexto) => {
			if (contexto?.previousDetail) {
				client.setQueryData(detailKey, contexto.previousDetail);
			}
			if (contexto?.previousBoard) {
				client.setQueryData(boardKey, contexto.previousBoard);
			}
		},
		onSettled: () => {
			void client.invalidateQueries({ queryKey: detailKey });
			void client.invalidateQueries({ queryKey: boardKey });
		},
	});
}

/** `DELETE /tasks/:id` — só quem criou ou o Administrador. */
export function useDeleteTask(pageId: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (taskId: string) =>
			apiFetch<{ deleted: true; id: string }>(`/tasks/${taskId}`, {
				method: "DELETE",
			}),
		onSuccess: () => invalidateBoard(client, pageId),
	});
}

/** `POST /tasks/:id/restore` — o "Desfazer" da exclusão. */
export function useRestoreTask(pageId: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (taskId: string) =>
			apiFetch<TaskDetail>(`/tasks/${taskId}/restore`, { method: "POST" }),
		onSuccess: () => invalidateBoard(client, pageId),
	});
}

function invalidateDetail(
	client: ReturnType<typeof useQueryClient>,
	taskId: string,
	pageId?: string,
) {
	void client.invalidateQueries({ queryKey: taskDetailQueryKey(taskId) });
	if (pageId)
		void client.invalidateQueries({ queryKey: taskBoardQueryKey(pageId) });
}

/** `POST /tasks/:id/participants`. */
export function useAddTaskParticipant(taskId: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (userId: string) =>
			apiFetch<TaskPerson[]>(`/tasks/${taskId}/participants`, {
				method: "POST",
				body: { user_id: userId },
			}),
		onSuccess: () => invalidateDetail(client, taskId),
	});
}

/** `DELETE /tasks/:id/participants/:userId`. */
export function useRemoveTaskParticipant(taskId: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (userId: string) =>
			apiFetch<{ deleted: true; task_id: string; user_id: string }>(
				`/tasks/${taskId}/participants/${userId}`,
				{ method: "DELETE" },
			),
		onSuccess: () => invalidateDetail(client, taskId),
	});
}

/** `POST /tasks/:id/subtasks`. */
export function useCreateTaskSubtask(taskId: string, pageId: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (title: string) =>
			apiFetch<TaskDetailSubtask>(`/tasks/${taskId}/subtasks`, {
				method: "POST",
				body: { title },
			}),
		onSuccess: () => invalidateDetail(client, taskId, pageId),
	});
}

/** `PATCH /tasks/:id/subtasks/:subtaskId` — com atualização otimista e celebração. */
export function useUpdateTaskSubtask(taskId: string, pageId: string) {
	const client = useQueryClient();
	const detailKey = taskDetailQueryKey(taskId);
	const boardKey = taskBoardQueryKey(pageId);

	return useMutation({
		mutationFn: (input: {
			id: string;
			title?: string;
			completed?: boolean;
		}) => {
			const { id, ...body } = input;

			return apiFetch<TaskDetailSubtask>(`/tasks/${taskId}/subtasks/${id}`, {
				method: "PATCH",
				body,
			});
		},
		onMutate: async (input) => {
			await Promise.all([
				client.cancelQueries({ queryKey: detailKey }),
				client.cancelQueries({ queryKey: boardKey }),
			]);

			const previousDetail = client.getQueryData<TaskDetail>(detailKey);
			const previousBoard = client.getQueryData<TaskBoard>(boardKey);

			if (previousDetail) {
				const subtasks = previousDetail.subtasks.map((item) =>
					item.id === input.id
						? {
								...item,
								...(input.title !== undefined ? { title: input.title } : {}),
								...(input.completed !== undefined
									? { completed: input.completed }
									: {}),
							}
						: item,
				);
				const subtasksDone = subtasks.filter((item) => item.completed).length;
				const subtasksTotal = subtasks.length;

				client.setQueryData<TaskDetail>(detailKey, {
					...previousDetail,
					subtasks,
					subtasks_done: subtasksDone,
					subtasks_total: subtasksTotal,
				});

				if (previousBoard) {
					client.setQueryData<TaskBoard>(boardKey, {
						...previousBoard,
						columns: previousBoard.columns.map((coluna) => ({
							...coluna,
							tasks: coluna.tasks.map((task) =>
								task.id === taskId
									? {
											...task,
											subtasks_done: subtasksDone,
											subtasks_total: subtasksTotal,
										}
									: task,
							),
						})),
					});
				}
			}

			return { previousDetail, previousBoard };
		},
		onSuccess: (updated, input) => {
			if (input.completed === true && updated.completed) {
				triggerCompletionCelebration();
			}
		},
		onError: (_erro, _input, contexto) => {
			if (contexto?.previousDetail) {
				client.setQueryData(detailKey, contexto.previousDetail);
			}
			if (contexto?.previousBoard) {
				client.setQueryData(boardKey, contexto.previousBoard);
			}
		},
		onSettled: () => {
			invalidateDetail(client, taskId, pageId);
		},
	});
}

/** `PATCH /tasks/:id/subtasks/reorder` — um pedido por arrasto. */
export function useReorderTaskSubtasks(taskId: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (orderedIds: string[]) =>
			apiFetch<TaskDetailSubtask[]>(`/tasks/${taskId}/subtasks/reorder`, {
				method: "PATCH",
				body: { ordered_ids: orderedIds },
			}),
		onSuccess: () => invalidateDetail(client, taskId),
	});
}

/** `DELETE /tasks/:id/subtasks/:subtaskId`. */
export function useDeleteTaskSubtask(taskId: string, pageId: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (subtaskId: string) =>
			apiFetch<{ deleted: true; id: string }>(
				`/tasks/${taskId}/subtasks/${subtaskId}`,
				{ method: "DELETE" },
			),
		onSuccess: () => invalidateDetail(client, taskId, pageId),
	});
}

export const taskPageLabelsQueryKey = (pageId: string) =>
	["tasks", "pages", pageId, "labels"] as const;

/** `GET /tasks/pages/:id/labels` — etiquetas da página. */
export function useTaskPageLabels(pageId: string, enabled = true) {
	return useQuery({
		queryKey: taskPageLabelsQueryKey(pageId),
		queryFn: () => apiFetch<TaskLabelItem[]>(`/tasks/pages/${pageId}/labels`),
		enabled,
		retry: false,
	});
}

/** `POST /tasks/pages/:id/labels`. */
export function useCreateTaskPageLabel(pageId: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (input: { name: string; color_hex: string }) =>
			apiFetch<TaskLabelItem>(`/tasks/pages/${pageId}/labels`, {
				method: "POST",
				body: input,
			}),
		onSuccess: () =>
			client.invalidateQueries({ queryKey: taskPageLabelsQueryKey(pageId) }),
	});
}

/** `PATCH /tasks/labels/:id` — renomeia ou troca a cor da etiqueta. */
export function useUpdateTaskPageLabel(pageId: string, taskId?: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (input: { id: string; name?: string; color_hex?: string }) => {
			const { id, ...body } = input;

			return apiFetch<TaskLabelItem>(`/tasks/labels/${id}`, {
				method: "PATCH",
				body,
			});
		},
		onSuccess: () => {
			void client.invalidateQueries({
				queryKey: taskPageLabelsQueryKey(pageId),
			});
			void client.invalidateQueries({ queryKey: taskBoardQueryKey(pageId) });
			if (taskId) {
				void client.invalidateQueries({
					queryKey: taskDetailQueryKey(taskId),
				});
			}
		},
	});
}

/** `DELETE /tasks/labels/:id` — os vínculos com as tarefas vão junto. */
export function useDeleteTaskPageLabel(pageId: string, taskId?: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (labelId: string) =>
			apiFetch<{ deleted: true; id: string }>(`/tasks/labels/${labelId}`, {
				method: "DELETE",
			}),
		onSuccess: () => {
			void client.invalidateQueries({
				queryKey: taskPageLabelsQueryKey(pageId),
			});
			void client.invalidateQueries({ queryKey: taskBoardQueryKey(pageId) });
			if (taskId) {
				void client.invalidateQueries({
					queryKey: taskDetailQueryKey(taskId),
				});
			}
		},
	});
}

/** `POST /tasks/:id/labels` — vínculo otimista imediato. */
export function useLinkTaskLabel(taskId: string, pageId: string) {
	const client = useQueryClient();
	const detailKey = taskDetailQueryKey(taskId);
	const boardKey = taskBoardQueryKey(pageId);

	return useMutation({
		mutationFn: (labelId: string) =>
			apiFetch<TaskLabelItem[]>(`/tasks/${taskId}/labels`, {
				method: "POST",
				body: { label_id: labelId },
			}),
		onMutate: async (labelId) => {
			await Promise.all([
				client.cancelQueries({ queryKey: detailKey }),
				client.cancelQueries({ queryKey: boardKey }),
			]);

			const previousDetail = client.getQueryData<TaskDetail>(detailKey);
			const previousBoard = client.getQueryData<TaskBoard>(boardKey);
			const pageLabels = client.getQueryData<TaskLabelItem[]>(
				taskPageLabelsQueryKey(pageId),
			);
			const label = pageLabels?.find((item) => item.id === labelId);

			if (label) {
				if (
					previousDetail &&
					!previousDetail.labels.some((item) => item.id === labelId)
				) {
					client.setQueryData<TaskDetail>(detailKey, {
						...previousDetail,
						labels: [...previousDetail.labels, label],
					});
				}
				if (previousBoard) {
					client.setQueryData<TaskBoard>(boardKey, {
						...previousBoard,
						columns: previousBoard.columns.map((coluna) => ({
							...coluna,
							tasks: coluna.tasks.map((task) =>
								task.id === taskId &&
								!task.labels.some((item) => item.id === labelId)
									? { ...task, labels: [...task.labels, label] }
									: task,
							),
						})),
					});
				}
			}

			return { previousDetail, previousBoard };
		},
		onError: (_erro, _labelId, contexto) => {
			if (contexto?.previousDetail) {
				client.setQueryData(detailKey, contexto.previousDetail);
			}
			if (contexto?.previousBoard) {
				client.setQueryData(boardKey, contexto.previousBoard);
			}
		},
		onSettled: () => invalidateDetail(client, taskId, pageId),
	});
}

/** `DELETE /tasks/:id/labels/:labelId` — desvínculo otimista imediato. */
export function useUnlinkTaskLabel(taskId: string, pageId: string) {
	const client = useQueryClient();
	const detailKey = taskDetailQueryKey(taskId);
	const boardKey = taskBoardQueryKey(pageId);

	return useMutation({
		mutationFn: (labelId: string) =>
			apiFetch<{ deleted: true; task_id: string; label_id: string }>(
				`/tasks/${taskId}/labels/${labelId}`,
				{ method: "DELETE" },
			),
		onMutate: async (labelId) => {
			await Promise.all([
				client.cancelQueries({ queryKey: detailKey }),
				client.cancelQueries({ queryKey: boardKey }),
			]);

			const previousDetail = client.getQueryData<TaskDetail>(detailKey);
			const previousBoard = client.getQueryData<TaskBoard>(boardKey);

			if (previousDetail) {
				client.setQueryData<TaskDetail>(detailKey, {
					...previousDetail,
					labels: previousDetail.labels.filter((item) => item.id !== labelId),
				});
			}
			if (previousBoard) {
				client.setQueryData<TaskBoard>(boardKey, {
					...previousBoard,
					columns: previousBoard.columns.map((coluna) => ({
						...coluna,
						tasks: coluna.tasks.map((task) =>
							task.id === taskId
								? {
										...task,
										labels: task.labels.filter((item) => item.id !== labelId),
									}
								: task,
						),
					})),
				});
			}

			return { previousDetail, previousBoard };
		},
		onError: (_erro, _labelId, contexto) => {
			if (contexto?.previousDetail) {
				client.setQueryData(detailKey, contexto.previousDetail);
			}
			if (contexto?.previousBoard) {
				client.setQueryData(boardKey, contexto.previousBoard);
			}
		},
		onSettled: () => invalidateDetail(client, taskId, pageId),
	});
}

// ------------------------------------------------ comentários e visualização

/** `POST /tasks/:id/comments` — só quem está vinculado à tarefa ou o Admin. */
export function useCreateTaskComment(taskId: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (content: string) =>
			apiFetch<TaskCommentItem>(`/tasks/${taskId}/comments`, {
				method: "POST",
				body: { content },
			}),
		onSuccess: () => invalidateDetail(client, taskId),
	});
}

/** `PATCH /tasks/:id/comments/:commentId` — quem escreveu ou o Admin. */
export function useUpdateTaskComment(taskId: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (input: { id: string; content: string }) =>
			apiFetch<TaskCommentItem>(`/tasks/${taskId}/comments/${input.id}`, {
				method: "PATCH",
				body: { content: input.content },
			}),
		onSuccess: () => invalidateDetail(client, taskId),
	});
}

/** `DELETE /tasks/:id/comments/:commentId` — quem escreveu ou o Admin. */
export function useDeleteTaskComment(taskId: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (commentId: string) =>
			apiFetch<{ deleted: true; id: string }>(
				`/tasks/${taskId}/comments/${commentId}`,
				{ method: "DELETE" },
			),
		onSuccess: () => invalidateDetail(client, taskId),
	});
}

/** `POST /tasks/:id/comments/views` — registra leitura em lote por comentário. */
export function useMarkTaskCommentsViewed(taskId: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (commentIds: string[]) =>
			apiFetch<
				{
					comment_id: string;
					views: {
						user_id: string;
						name: string;
						avatar_url?: string | null;
						viewed_at: string;
					}[];
				}[]
			>(`/tasks/${taskId}/comments/views`, {
				method: "POST",
				body: { comment_ids: commentIds },
			}),
		onSuccess: (updated) => {
			if (updated.length === 0) return;

			const map = new Map(updated.map((item) => [item.comment_id, item.views]));
			client.setQueryData<TaskDetail>(taskDetailQueryKey(taskId), (current) => {
				if (!current) return current;

				return {
					...current,
					comments: current.comments.map((comment) => {
						const views = map.get(comment.id);
						return views ? { ...comment, views } : comment;
					}),
				};
			});
		},
	});
}

/** `POST /tasks/:id/view` — registra que a pessoa abriu a tarefa. */
export function useRegisterTaskView(taskId: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: () =>
			apiFetch<{
				task_id: string;
				first_viewed_at: string;
				last_viewed_at: string;
			}>(`/tasks/${taskId}/view`, { method: "POST" }),
		onSuccess: () => invalidateDetail(client, taskId),
	});
}

// ------------------------------------------------------- páginas (sidebar)
/** `PATCH /tasks/pages/:id` — renomear a página (Administrador). */
export function useUpdateTaskPage() {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (input: { id: string; name: string }) =>
			apiFetch<TaskPage>(`/tasks/pages/${input.id}`, {
				method: "PATCH",
				body: { name: input.name },
			}),
		onSuccess: () => client.invalidateQueries({ queryKey: taskPagesQueryKey }),
	});
}

/** `DELETE /tasks/pages/:id` — colunas, tarefas, membros e etiquetas vão junto. */
export function useDeleteTaskPage() {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (id: string) =>
			apiFetch<{ deleted: true; id: string }>(`/tasks/pages/${id}`, {
				method: "DELETE",
			}),
		onSuccess: (_result, id) => {
			client.removeQueries({ queryKey: taskBoardQueryKey(id) });
			client.removeQueries({ queryKey: taskPageMembersQueryKey(id) });
			client.removeQueries({ queryKey: taskPageLabelsQueryKey(id) });
			void client.invalidateQueries({ queryKey: taskPagesQueryKey });
			void client.invalidateQueries({ queryKey: ["tasks", "detail"] });
		},
	});
}

/** `POST /tasks/pages/:id/restore` — o "Desfazer" da exclusão da página. */
export function useRestoreTaskPage() {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (id: string) =>
			apiFetch<TaskPage>(`/tasks/pages/${id}/restore`, { method: "POST" }),
		onSuccess: (_result, id) => {
			void client.invalidateQueries({ queryKey: taskPagesQueryKey });
			void client.invalidateQueries({ queryKey: taskBoardQueryKey(id) });
		},
	});
}

// ----------------------------------------------------------------- lembretes

/** Lembrete da tarefa — cada pessoa vê só os seus. */
export interface TaskReminder {
	id: string;
	task_id: string;
	remind_at: string;
	/** Preenchido quando o lembrete já disparou. */
	sent_at: string | null;
}

export const taskRemindersQueryKey = (taskId: string) =>
	["tasks", "reminders", taskId] as const;

/** `GET /tasks/:id/reminders` — os meus lembretes nesta tarefa. */
export function useTaskReminders(taskId: string, enabled = true) {
	return useQuery({
		queryKey: taskRemindersQueryKey(taskId),
		queryFn: () => apiFetch<TaskReminder[]>(`/tasks/${taskId}/reminders`),
		enabled: enabled && taskId !== "",
		retry: false,
	});
}

/** `POST /tasks/:id/reminders` — cria um lembrete só para mim. */
export function useCreateTaskReminder(taskId: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (remindAt: string) =>
			apiFetch<TaskReminder[]>(`/tasks/${taskId}/reminders`, {
				method: "POST",
				body: { remind_at: remindAt },
			}),
		onSuccess: (lista) => {
			client.setQueryData(taskRemindersQueryKey(taskId), lista);
		},
	});
}

/** `DELETE /tasks/:id/reminders/:reminderId` — cancela o meu lembrete. */
export function useDeleteTaskReminder(taskId: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (reminderId: string) =>
			apiFetch<{ deleted: true; id: string }>(
				`/tasks/${taskId}/reminders/${reminderId}`,
				{ method: "DELETE" },
			),
		onSuccess: () => {
			void client.invalidateQueries({
				queryKey: taskRemindersQueryKey(taskId),
			});
		},
	});
}

// ------------------------------------------------------------------ arquivos

/** `POST /tasks/:id/attachments` — envia um arquivo (multipart) para a tarefa. */
export function useUploadTaskAttachment(taskId: string, pageId: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (file: File) => {
			const formData = new FormData();
			formData.append("file", file);

			return apiFetch<TaskAttachmentItem>(`/tasks/${taskId}/attachments`, {
				method: "POST",
				body: formData,
			});
		},
		onSuccess: () => invalidateDetail(client, taskId, pageId),
	});
}

/** `DELETE /tasks/:id/attachments/:attachmentId` — exclui um anexo da tarefa. */
export function useDeleteTaskAttachment(taskId: string, pageId: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (attachmentId: string) =>
			apiFetch<{ deleted: true; id: string }>(
				`/tasks/${taskId}/attachments/${attachmentId}`,
				{ method: "DELETE" },
			),
		onSuccess: () => invalidateDetail(client, taskId, pageId),
	});
}

/** `GET /tasks/:id/attachments/:attachmentId/download` — baixa o arquivo. */
export async function downloadTaskAttachment(
	taskId: string,
	attachment: Pick<TaskAttachmentItem, "id" | "file_name">,
): Promise<void> {
	const downloaded = await apiDownload(
		`/tasks/${taskId}/attachments/${attachment.id}/download`,
		{ fallbackFilename: attachment.file_name },
	);
	saveDownloadedFile(downloaded);
}

/** `GET /tasks/:id/attachments/:attachmentId/preview` — obtém blob inline para imagem/PDF. */
export async function fetchTaskAttachmentPreviewBlob(
	taskId: string,
	attachmentId: string,
	fallbackFilename: string,
): Promise<Blob> {
	const downloaded = await apiDownload(
		`/tasks/${taskId}/attachments/${attachmentId}/preview`,
		{ fallbackFilename },
	);
	return downloaded.blob;
}

/** `GET /tasks/:id/attachments/:attachmentId/preview-text` — obtém prévia da 1ª página. */
export async function fetchTaskAttachmentPreviewText(
	taskId: string,
	attachmentId: string,
): Promise<TaskAttachmentTextPreview | null> {
	const resposta = await apiFetch<{
		preview: TaskAttachmentTextPreview | null;
	}>(`/tasks/${taskId}/attachments/${attachmentId}/preview-text`);

	return resposta.preview;
}
