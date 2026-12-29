import { useMutation, useQueryClient } from "@tanstack/react-query";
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
