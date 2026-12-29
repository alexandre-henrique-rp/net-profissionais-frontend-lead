import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
	AgendaKind,
	AgendaPriority,
	AgendaScope,
} from "#/features/agenda/api";
import type { TaskPriority } from "#/features/tasks/data";
import { apiFetch } from "#/lib/api";

export type VoiceMode = "auto" | "task" | "agenda";
export type VoiceIntent = "task" | "agenda";

export interface ParsedVoiceCommand {
	intent: VoiceIntent;
	title: string;
	transcript: string;
	starts_at: string | null;
	ends_at: string | null;
	due_at: string | null;
	duration_minutes: number;
	agenda_kind: AgendaKind;
	agenda_priority: AgendaPriority;
	agenda_scope: AgendaScope;
	task_priority: TaskPriority;
	confidence: "high" | "medium" | "low";
	warnings: string[];
}

export interface ParseVoiceCommandInput {
	transcript: string;
	mode?: VoiceMode;
}

export interface ExecuteVoiceCommandInput {
	transcript?: string;
	mode?: VoiceMode;
	intent?: VoiceIntent;
	title?: string;
	description?: string | null;
	starts_at?: string | null;
	ends_at?: string | null;
	due_at?: string | null;
	duration_minutes?: number;
	agenda_kind?: AgendaKind;
	agenda_priority?: AgendaPriority;
	agenda_scope?: AgendaScope;
	task_priority?: TaskPriority;
	page_id?: string;
	column_id?: string;
}

export type VoiceCommandExecutionResult =
	| {
			intent: "agenda";
			message: string;
			parsed: ParsedVoiceCommand;
			event: {
				id: string;
				title: string;
				scope: AgendaScope;
				starts_at: string;
			};
	  }
	| {
			intent: "task";
			message: string;
			parsed: ParsedVoiceCommand;
			page_id: string;
			page_name: string;
			task: {
				id: string;
				title: string;
			};
	  };

/** Interpreta uma frase falada em rascunho de tarefa ou agendamento. */
export function useParseVoiceCommand() {
	return useMutation({
		mutationFn: (input: ParseVoiceCommandInput) =>
			apiFetch<ParsedVoiceCommand>("/voice/parse", {
				method: "POST",
				body: {
					transcript: input.transcript,
					...(input.mode ? { mode: input.mode } : {}),
				},
			}),
	});
}

/** Cria a tarefa ou agendamento a partir do comando por voz confirmado. */
export function useExecuteVoiceCommand() {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (input: ExecuteVoiceCommandInput) =>
			apiFetch<VoiceCommandExecutionResult>("/voice/command", {
				method: "POST",
				body: input,
			}),
		onSuccess: () => {
			void client.invalidateQueries({ queryKey: ["agenda"] });
			void client.invalidateQueries({ queryKey: ["tasks"] });
		},
	});
}

export interface AssistantTokenStatus {
	connected: boolean;
	created_at: string | null;
	expires_at: string | null;
}

export interface GeneratedAssistantToken {
	token: string;
	token_type: "Bearer";
	created_at: string;
	expires_at: string;
}

export const assistantTokenStatusQueryKey = [
	"voice",
	"assistant-token",
] as const;

export function useAssistantTokenStatus(enabled = true) {
	return useQuery({
		queryKey: assistantTokenStatusQueryKey,
		queryFn: () => apiFetch<AssistantTokenStatus>("/voice/assistant-token"),
		enabled,
		retry: false,
	});
}

export function useGenerateAssistantToken() {
	const client = useQueryClient();

	return useMutation({
		mutationFn: () =>
			apiFetch<GeneratedAssistantToken>("/voice/assistant-token", {
				method: "POST",
			}),
		onSuccess: (data) => {
			client.setQueryData<AssistantTokenStatus>(assistantTokenStatusQueryKey, {
				connected: true,
				created_at: data.created_at,
				expires_at: data.expires_at,
			});
			void client.invalidateQueries({ queryKey: assistantTokenStatusQueryKey });
		},
	});
}

export function useRevokeAssistantToken() {
	const client = useQueryClient();

	return useMutation({
		mutationFn: () =>
			apiFetch<{ revoked: true }>("/voice/assistant-token", {
				method: "DELETE",
			}),
		onSuccess: () => {
			client.setQueryData<AssistantTokenStatus>(assistantTokenStatusQueryKey, {
				connected: false,
				created_at: null,
				expires_at: null,
			});
			void client.invalidateQueries({ queryKey: assistantTokenStatusQueryKey });
		},
	});
}
