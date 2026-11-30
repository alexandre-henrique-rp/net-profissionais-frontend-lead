import { type FormEvent, useEffect, useState } from "react";
import { Button } from "#/components/ui/Button";
import { Dialog } from "#/components/ui/Dialog";
import { Field, TextInput } from "#/components/ui/Field";
import { HORA_MAXIMA, HORA_MINIMA } from "./AgendaGrid";
import {
	type AgendaEvent,
	type AgendaEventInput,
	useCreateAgendaEvent,
	useDeleteAgendaEvent,
	useUpdateAgendaEvent,
} from "./api";

export interface AgendaEventDialogProps {
	open: boolean;
	/** Evento em edição; `null` cria um novo. */
	event: AgendaEvent | null;
	/** Dia inicial do formulário, em `YYYY-MM-DD` (fuso do produto). */
	date?: string;
	/** Lead já vinculado — o caso do botão "Novo evento" na gaveta. */
	tenantLeadId?: string | null;
	/** Nome do lead vinculado, para o texto do campo. */
	tenantLeadLabel?: string;
	onClose: () => void;
}

/** Erro de negócio da API (mensagem pronta para a tela). */
function errorMessage(error: unknown): string {
	if (error && typeof error === "object" && "message" in error) {
		const message = (error as { message?: unknown }).message;

		if (typeof message === "string" && message.length > 0) {
			return message;
		}
	}

	return "Não foi possível salvar o evento. Tente de novo.";
}

/**
 * Modal de criação/edição de evento da agenda (`Tela 07-H` do Penpot).
 *
 * Chamado de dois lugares: o botão **"+ Novo evento"** da agenda (com o dia
 * pré-preenchido) e o botão **"📅 Novo evento"** da gaveta do lead (com o
 * lead já vinculado).
 */
export function AgendaEventDialog({
	open,
	event,
	date,
	tenantLeadId,
	tenantLeadLabel,
	onClose,
}: AgendaEventDialogProps) {
	const createEvent = useCreateAgendaEvent();
	const updateEvent = useUpdateAgendaEvent();
	const deleteEvent = useDeleteAgendaEvent();

	const [title, setTitle] = useState("");
	const [description, setDescription] = useState("");
	const [location, setLocation] = useState("");
	const [start, setStart] = useState("09:00");
	const [end, setEnd] = useState("10:00");
	const [leadId, setLeadId] = useState("");
	const [formError, setFormError] = useState<string | null>(null);

	useEffect(() => {
		if (!open) return;

		if (event) {
			setTitle(event.title);
			setDescription(event.description ?? "");
			setLocation(event.location ?? "");
			setStart(event.starts_at.slice(11, 16));
			setEnd(event.ends_at.slice(11, 16));
			setLeadId(event.tenant_lead_id ?? "");
		} else {
			setTitle("");
			setDescription("");
			setLocation("");
			setStart("09:00");
			setEnd("10:00");
			setLeadId(tenantLeadId ?? "");
		}

		setFormError(null);
	}, [open, event, tenantLeadId]);

	const pending =
		createEvent.isPending || updateEvent.isPending || deleteEvent.isPending;

	function toIso(hora: string): string {
		const dia = event ? event.starts_at.slice(0, 10) : (date ?? "");

		return new Date(`${dia}T${hora}:00-03:00`).toISOString();
	}

	function submit(formEvent: FormEvent<HTMLFormElement>) {
		formEvent.preventDefault();
		setFormError(null);

		if (!title.trim()) {
			setFormError("Dê um título para o evento.");
			return;
		}

		const payload: AgendaEventInput = {
			title: title.trim(),
			...(description.trim() ? { description: description.trim() } : {}),
			...(location.trim() ? { location: location.trim() } : {}),
			starts_at: toIso(start),
			ends_at: toIso(end),
			...(leadId ? { tenant_lead_id: leadId } : {}),
		};

		if (event) {
			updateEvent.mutate(
				{ id: event.id, ...payload },
				{
					onSuccess: () => onClose(),
					onError: (error) => setFormError(errorMessage(error)),
				},
			);

			return;
		}

		createEvent.mutate(payload, {
			onSuccess: () => onClose(),
			onError: (error) => setFormError(errorMessage(error)),
		});
	}

	function remove() {
		if (!event) return;

		deleteEvent.mutate(event.id, {
			onSuccess: () => onClose(),
			onError: (error) => setFormError(errorMessage(error)),
		});
	}

	return (
		<Dialog
			open={open}
			title={event ? "Editar evento" : "Novo evento"}
			description={
				event
					? `Criado por ${event.owner.name}`
					: tenantLeadLabel
						? `a partir da ficha de ${tenantLeadLabel}`
						: undefined
			}
			onClose={onClose}
		>
			<form className="grid gap-4" onSubmit={submit}>
				<Field label="Título">
					<TextInput
						value={title}
						onChange={(event) => setTitle(event.target.value)}
						placeholder="Reunião com Solar Villa"
					/>
				</Field>

				<Field label="Descrição">
					<TextInput
						value={description}
						onChange={(event) => setDescription(event.target.value)}
						placeholder="Apresentação da proposta comercial"
					/>
				</Field>

				<div className="grid gap-3 sm:grid-cols-2">
					<Field
						label="Início"
						hint={`A agenda cobre das ${HORA_MINIMA} às ${HORA_MAXIMA}.`}
					>
						<TextInput
							type="time"
							value={start}
							min={HORA_MINIMA}
							max={HORA_MAXIMA}
							onChange={(event) => setStart(event.target.value)}
						/>
					</Field>
					<Field label="Término">
						<TextInput
							type="time"
							value={end}
							min={HORA_MINIMA}
							max={HORA_MAXIMA}
							onChange={(event) => setEnd(event.target.value)}
						/>
					</Field>
				</div>

				<Field label="Local">
					<TextInput
						value={location}
						onChange={(event) => setLocation(event.target.value)}
						placeholder="Escritório — Sala 3"
					/>
				</Field>

				{tenantLeadLabel ? (
					<p className="rounded-md border border-line bg-canvas px-3 py-2 text-[12px] text-ink-muted">
						Lead vinculado: <strong>{tenantLeadLabel}</strong>
					</p>
				) : null}

				{formError ? (
					<p
						role="alert"
						className="rounded-md border border-brand-500 bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-600"
					>
						{formError}
					</p>
				) : null}

				<div className="flex items-center justify-between gap-2 border-t border-line pt-4">
					{event ? (
						<Button
							type="button"
							variant="ghost"
							className="text-brand-600 hover:underline"
							disabled={pending}
							onClick={remove}
						>
							Excluir evento
						</Button>
					) : (
						<span />
					)}

					<div className="flex gap-2">
						<Button type="button" variant="ghost" onClick={onClose}>
							Cancelar
						</Button>
						<Button type="submit" disabled={pending}>
							{pending ? "Salvando…" : event ? "Salvar" : "Criar evento"}
						</Button>
					</div>
				</div>
			</form>
		</Dialog>
	);
}
