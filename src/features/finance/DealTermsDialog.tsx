import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Button } from "#/components/ui/Button";
import { Dialog } from "#/components/ui/Dialog";
import { Field, TextInput } from "#/components/ui/Field";
import { errorMessage, useSaveCommercialTerms } from "#/features/pipeline/api";
import type { TermosComerciais } from "#/features/pipeline/data";
import { financeKeys } from "./api";

export interface DealTermsDialogProps {
	/** Negócio ganho em edição; `null` fecha. */
	target: TermosComerciais | null;
	onClose: () => void;
	onSaved: (message: string) => void;
}

/**
 * Valor do negócio ganho (resposta 2 do ADR-011): o Financeiro corrige valor,
 * probabilidade e escopo pelo mesmo `PUT /leads/:id/commercial-terms` do
 * funil, sem o campo de etapa.
 */
export function DealTermsDialog({
	target,
	onClose,
	onSaved,
}: DealTermsDialogProps) {
	const save = useSaveCommercialTerms();
	const client = useQueryClient();
	const [ticket, setTicket] = useState("");
	const [probability, setProbability] = useState("");
	const [scope, setScope] = useState("");
	const [error, setError] = useState("");

	useEffect(() => {
		if (!target) return;
		setTicket(target.ticketValue === null ? "" : String(target.ticketValue));
		setProbability(
			target.closeProbability === null ? "" : String(target.closeProbability),
		);
		setScope(target.proposalScope ?? "");
		setError("");
	}, [target]);

	function submit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!target) return;
		setError("");
		save.mutate(
			{
				id: target.id,
				version: target.version,
				ticket_value: ticket === "" ? undefined : Number(ticket),
				close_probability: probability === "" ? undefined : Number(probability),
				proposal_scope: scope.trim() || undefined,
			},
			{
				onSuccess: () => {
					void client.invalidateQueries({ queryKey: financeKeys.all });
					onSaved(`Valor de ${target.companyName} atualizado.`);
					onClose();
				},
				onError: (failure) => setError(errorMessage(failure)),
			},
		);
	}

	return (
		<Dialog
			open={Boolean(target)}
			title="✏ Editar valor do negócio ganho"
			description={target?.companyName}
			onClose={onClose}
		>
			<form onSubmit={submit} className="grid gap-4">
				<Field label="Valor do negócio (R$)">
					<TextInput
						type="number"
						min="0"
						step="0.01"
						value={ticket}
						onChange={(e) => setTicket(e.target.value)}
					/>
				</Field>
				<Field
					label="Probabilidade de fechamento (%)"
					hint="Aceita valores de 0 a 100."
				>
					<TextInput
						type="number"
						min="0"
						max="100"
						value={probability}
						onChange={(e) => setProbability(e.target.value)}
					/>
				</Field>
				<Field label="Escopo da proposta">
					<TextInput value={scope} onChange={(e) => setScope(e.target.value)} />
				</Field>
				{error ? (
					<p
						role="alert"
						className="rounded-md border border-brand-500 bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-600"
					>
						{error}
					</p>
				) : null}
				<div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
					<Button variant="outline" onClick={onClose}>
						Cancelar
					</Button>
					<Button type="submit" disabled={save.isPending}>
						Salvar valor
					</Button>
				</div>
			</form>
		</Dialog>
	);
}
