import { useEffect, useState } from "react";
import { Button } from "#/components/ui/Button";
import { Dialog } from "#/components/ui/Dialog";
import { Field, TextInput } from "#/components/ui/Field";
import { useCancelInvoice } from "./api";
import { type FinanceInvoice, formatBRL, formatDateBR } from "./data";

export interface CancelInvoiceDialogProps {
	dealId: string;
	companyName: string;
	/** Parcela em aberto; `null` fecha o diálogo. */
	invoice: FinanceInvoice | null;
	totalInstallments: number;
	onClose: () => void;
	onSaved: (message: string) => void;
}

/** F4 — Cancelar parcela (doc 09 §10.3): o motivo é obrigatório. */
export function CancelInvoiceDialog({
	dealId,
	companyName,
	invoice,
	totalInstallments,
	onClose,
	onSaved,
}: CancelInvoiceDialogProps) {
	const cancel = useCancelInvoice();
	const [reason, setReason] = useState("");
	const [error, setError] = useState("");

	useEffect(() => {
		if (!invoice) return;
		setReason("");
		setError("");
	}, [invoice]);

	const label = invoice ? `${invoice.installment}/${totalInstallments}` : "";

	function submit(event: React.FormEvent) {
		event.preventDefault();
		if (!invoice) return;
		if (!reason.trim()) {
			setError("Informe o motivo do cancelamento.");
			return;
		}
		cancel.mutate(
			{ dealId, invoiceId: invoice.id, reason: reason.trim() },
			{
				onSuccess: () => {
					onSaved(`Parcela ${label} cancelada.`);
					onClose();
				},
				onError: (failure) =>
					setError(
						failure instanceof Error
							? failure.message
							: "Não foi possível cancelar a parcela.",
					),
			},
		);
	}

	return (
		<Dialog
			open={Boolean(invoice)}
			title={`✕ Cancelar parcela ${label} • ${companyName}`}
			description={
				invoice
					? `NF ${invoice.invoice_number} · ${formatBRL(invoice.amount)} · vence ${formatDateBR(invoice.due_date)}`
					: undefined
			}
			onClose={onClose}
		>
			<form onSubmit={submit} className="grid gap-4" noValidate>
				<Field label="Motivo do cancelamento *">
					<TextInput
						value={reason}
						invalid={Boolean(error) && !reason.trim()}
						onChange={(e) => setReason(e.target.value)}
						placeholder="NF substituída por erro no valor"
					/>
				</Field>
				<p className="rounded-md border border-info-200 bg-info-50 px-3 py-2 text-[11px] font-semibold text-info-700">
					ℹ A parcela fica no histórico como cancelada e o valor volta para
					&quot;a faturar&quot;.
				</p>
				{error ? (
					<p
						role="alert"
						className="rounded-md border border-brand-500 bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-600"
					>
						{error}
					</p>
				) : null}
				<div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">
					<Button variant="outline" onClick={onClose}>
						Voltar
					</Button>
					<Button variant="brand" type="submit" disabled={cancel.isPending}>
						✕ Cancelar parcela
					</Button>
				</div>
			</form>
		</Dialog>
	);
}
