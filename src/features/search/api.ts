import { queryOptions, useQuery } from "@tanstack/react-query";
import { apiFetch } from "#/lib/api";

/** Lead encontrado: `id` é o da oportunidade, que é o que o funil abre. */
export interface SearchLead {
	id: string;
	company_name: string | null;
	trade_name: string | null;
	contact_name: string | null;
	stage_name: string;
	assigned_user_name: string | null;
}

/** Evento da agenda encontrado. */
export interface SearchAgendaEvent {
	id: string;
	title: string;
	starts_at: string;
	owner_name: string;
	scope?: "GENERAL" | "PERSONAL";
	owner_user_id?: string;
}

/** Tarefa encontrada, com a página para o link. */
export interface SearchTask {
	id: string;
	title: string;
	page_id: string;
	page_name: string;
	due_at: string | null;
}

/** Os três grupos da busca geral. */
export interface SearchResult {
	leads: SearchLead[];
	agenda: SearchAgendaEvent[];
	tarefas: SearchTask[];
}

/** Abaixo disso a consulta não sai — nem no servidor. */
export const SEARCH_MIN_CHARS = 2;

/** Espera a digitação parar antes de consultar (plano §6.5). */
export const SEARCH_DEBOUNCE_MS = 300;

export const searchQueryKey = (term: string) => ["search", term] as const;

export function searchQueryOptions(term: string) {
	return queryOptions({
		queryKey: searchQueryKey(term),
		queryFn: () => apiFetch<SearchResult>("/search", { query: { q: term } }),
		enabled: term.trim().length >= SEARCH_MIN_CHARS,
		retry: false,
	});
}

/** `GET /search` — só consulta com dois ou mais caracteres. */
export function useSearch(term: string) {
	return useQuery(searchQueryOptions(term));
}
