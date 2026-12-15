/**
 * Hooks de dados do módulo Tarefas (Módulo 08).
 *
 * As chamadas passam pelo `apiFetch` (envelope + `ApiError`). A lista de páginas
 * só é consultada quando a pessoa tem acesso ao módulo: sem acesso o backend
 * responde 403, e a sidebar não precisa provocar esse erro para saber que o
 * menu não deve aparecer.
 */

import {
	queryOptions,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { apiFetch } from "#/lib/api";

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
