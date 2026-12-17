import { useEffect, useState } from "react";
import { Button } from "#/components/ui/Button";
import { Dialog } from "#/components/ui/Dialog";
import { Field, TextInput } from "#/components/ui/Field";
import { usePayInvoice } from "./api";
import {
	type FinanceInvoice,
	fillFallback,
	formatBRL,
	formatDateBR,
	parseMoney,
	toCents,
	todayISO,
} from "./data";

export interface PayInvoiceDialogProps {
	dealId: string;
	companyName: string;
	/** Parcela em aberto; `null` fecha o diálogo. */
	invoice: FinanceInvoice | null;
	totalInstallments: number;
	onClose: () => void;
	onSaved: (message: string) => void;
}

/** F4 — Registrar pagamento da parcela (doc 09 §10.2). */
export function PayInvoiceDialog({
	dealId,
	companyName,
	invoice,
	totalInstallments,
	onClose,
	onSaved,
}: PayInvoiceDialogProps) {
	const pay = usePayInvoice();
	const [paidAt, setPaidAt] = useState(todayISO());
	const [amount, setAmount] = useState("");
	const [notes, setNotes] = useState("");
	const [confirmDiff, setConfirmDiff] = useState(false);
	const [error, setError] = useState("");

	useEffect(() => {
		if (!invoice) return;
		setPaidAt(todayISO());
		setAmount(invoice.amount.toFixed(2));
		setNotes("");
		setConfirmDiff(false);
		setError("");
	}, [invoice]);

	if (!invoice) return null;

	const received = parseMoney(amount);
	const differs =
		!Number.isNaN(received) && toCents(received) !== toCents(invoice.amount);
	const label = `${invoice.installment}/${totalInstallments}`;

	function submit(event?: React.FormEvent) {
		event?.preventDefault();
		if (!invoice) return;
		setError("");
		if (!paidAt || Number.isNaN(received) || received <= 0) {
			setError("Informe a data do pagamento e o valor recebido.");
			return;
		}
		if (differs && !confirmDiff) {
			setConfirmDiff(true);
			return;
		}
		pay.mutate(
			{
				dealId,
				invoiceId: invoice.id,
				paid_at: paidAt,
				paid_amount: received,
				notes: notes.trim() || undefined,
			},
			{
				onSuccess: () => {
					onSaved(`Pagamento da parcela ${label} registrado.`);
					onClose();
				},
				onError: (failure) =>
					setError(
						failure instanceof Error
							? failure.message
							: "Não foi possível registrar o pagamento.",
					),
			},
		);
	}

	const warning = fillFallback("FIN_RECEBIDO_DIFERENTE", {
		recebido: Number.isNaN(received) ? "—" : formatBRL(received),
		valor: formatBRL(invoice.amount),
	});

	return (
		<Dialog
			open
			title={`💵 Registrar pagamento • Parcela ${label}`}
			description={`${companyName} · NF ${invoice.invoice_number} · vence ${formatDateBR(invoice.due_date)}`}
			onClose={onClose}
		>
			<form onSubmit={submit} className="grid gap-4" noValidate>
				<p className="rounded-md bg-canvas px-3 py-2 text-xs font-bold text-ink-strong">
					Valor da parcela {formatBRL(invoice.amount)}
				</p>
				<div className="grid gap-3 sm:grid-cols-2">
					<Field label="Data do pagamento *">
						<TextInput
							type="date"
							value={paidAt}
							onChange={(e) => setPaidAt(e.target.value)}
						/>
					</Field>
					<Field label="Valor recebido (R$) *">
						<TextInput
							inputMode="decimal"
							value={amount}
							onChange={(e) => {
								setAmount(e.target.value);
								setConfirmDiff(false);
							}}
						/>
					</Field>
				</div>
				<Field label="Observações">
					<TextInput
						value={notes}
						onChange={(e) => setNotes(e.target.value)}
						placeholder="Pix recebido na conta principal"
					/>
				</Field>
				{differs ? (
					<div
						aria-live="polite"
						data-state="FIN_RECEBIDO_DIFERENTE"
						className="grid gap-2 rounded-md border border-warning-200 bg-warning-50 px-3 py-2 text-[11px] font-semibold text-brand-ink"
					>
						<p className="font-bold">{warning.title}</p>
						<p>{warning.message}</p>
						{confirmDiff ? (
							<div>
								<Button size="sm" onClick={() => submit()}>
									{warning.action}
								</Button>
							</div>
						) : null}
					</div>
				) : null}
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
						Cancelar
					</Button>
					<Button type="submit" disabled={pay.isPending}>
						💵 Confirmar pagamento
					</Button>
				</div>
			</form>
		</Dialog>
	);
}
