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
import { apiFetch } from "#/lib/api";
import {
	moverCardNoBoard,
	type TaskAccessItem,
	type TaskBoard,
	type TaskBoardCard,
	type TaskColumn,
	type TaskPageMember,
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
		staleTime: 60_000,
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
		onSuccess: () => invalidateBoard(client, pageId),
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

/** `POST /tasks/pages/:id/tasks` — criação rápida: só o título. */
export function useCreateTask(pageId: string) {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (input: { column_id: string; title: string }) =>
			apiFetch<TaskBoardCard>(`/tasks/pages/${pageId}/tasks`, {
				method: "POST",
				body: input,
			}),
		onSuccess: () => invalidateBoard(client, pageId),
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
			await client.cancelQueries({ queryKey: key });

			const anterior = client.getQueryData<TaskBoard>(key);

			if (anterior) {
				client.setQueryData<TaskBoard>(key, moverCardNoBoard(anterior, input));
			}

			return { anterior };
		},
		onError: (_erro, _input, contexto) => {
			if (contexto?.anterior) {
				client.setQueryData(key, contexto.anterior);
			}
		},
		onSettled: () => invalidateBoard(client, pageId),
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
		onSuccess: () =>
			client.invalidateQueries({ queryKey: taskPageMembersQueryKey(pageId) }),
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
		onSuccess: () =>
			client.invalidateQueries({ queryKey: taskPageMembersQueryKey(pageId) }),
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
