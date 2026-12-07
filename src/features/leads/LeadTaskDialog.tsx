import { type FormEvent, useEffect, useState } from "react";
import { Button } from "#/components/ui/Button";
import { Dialog } from "#/components/ui/Dialog";
import { Field, TextInput } from "#/components/ui/Field";
import {
	type LeadTaskInput,
	useCreateLeadTask,
} from "#/features/notifications/api";

export interface LeadTaskDialogProps {
	open: boolean;
	/** Lead ao qual a tarefa pertence. */
	leadId: string;
	onClose: () => void;
}

/** Data/hora em UTC → `YYYY-MM-DDTHH:mm` no fuso do produto (UTC-3). */
function paraLocal(iso: string): string {
	const data = new Date(iso);
	const deslocado = new Date(data.getTime() + 3 * 60 * 60 * 1000);

	return deslocado.toISOString().slice(0, 16);
}

/** `YYYY-MM-DDTHH:mm` no fuso do produto → instante em UTC. */
function paraUtc(local: string): string {
	return new Date(`${local}:00-03:00`).toISOString();
}

/**
 * Modal de criação de tarefa (alerta) do lead (`Tela 07-D.Overlays`).
 *
 * A tarefa **não** entra na agenda: ela fica na ficha do lead e vira
 * notificação quando o prazo vence (AC-271).
 */
export function LeadTaskDialog({ open, leadId, onClose }: LeadTaskDialogProps) {
	const criar = useCreateLeadTask(leadId);
	const [title, setTitle] = useState("");
	const [prazo, setPrazo] = useState("");
	const [formError, setFormError] = useState<string | null>(null);

	useEffect(() => {
		if (!open) return;

		setTitle("");
		setPrazo("");
		setFormError(null);
	}, [open]);

	function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setFormError(null);

		if (!title.trim()) {
			setFormError("Dê um título para a tarefa.");
			return;
		}

		if (!prazo) {
			setFormError("Escolha a data e a hora do prazo.");
			return;
		}

		const payload: LeadTaskInput = {
			title: title.trim(),
			due_at: paraUtc(prazo),
		};

		criar.mutate(payload, {
			onSuccess: () => onClose(),
			onError: (error) =>
				setFormError(
					error instanceof Error
						? error.message
						: "Não foi possível criar a tarefa. Tente de novo.",
				),
		});
	}

	return (
		<Dialog
			open={open}
			title="Nova tarefa"
			description="Um lembrete sobre este lead. Ele vira notificação quando o prazo vencer."
			onClose={onClose}
		>
			<form className="grid gap-4" onSubmit={submit}>
				<Field label="Título">
					<TextInput
						value={title}
						onChange={(event) => setTitle(event.target.value)}
						placeholder="Enviar proposta"
					/>
				</Field>

				<Field label="Prazo">
					<TextInput
						type="datetime-local"
						value={prazo}
						onChange={(event) => setPrazo(event.target.value)}
					/>
				</Field>

				{formError ? (
					<p
						role="alert"
						className="rounded-md border border-brand-500 bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-600"
					>
						{formError}
					</p>
				) : null}

				<div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">
					<Button type="button" variant="ghost" onClick={onClose}>
						Cancelar
					</Button>
					<Button type="submit" disabled={criar.isPending}>
						{criar.isPending ? "Salvando…" : "Criar tarefa"}
					</Button>
				</div>
			</form>
		</Dialog>
	);
}

export { paraLocal };
