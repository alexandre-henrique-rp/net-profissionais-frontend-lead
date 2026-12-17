import { useEffect, useId, useState } from "react";
import { Button } from "#/components/ui/Button";
import { Dialog } from "#/components/ui/Dialog";
import { Field, TextInput } from "#/components/ui/Field";
import { financeErrorCode, useSaveDealInvoices } from "./api";
import {
	addMonthsISO,
	draftsTotalCents,
	type FinanceInvoice,
	fillFallback,
	formatBRL,
	formatDateBR,
	type InstallmentDraft,
	parseMoney,
	splitInstallments,
	toCents,
	todayISO,
	type WonDeal,
} from "./data";

export interface InvoicesDialogProps {
	open: boolean;
	deal: WonDeal;
	/** Todas as parcelas do negócio (pagas e canceladas ficam fora da edição). */
	invoices: FinanceInvoice[];
	onClose: () => void;
	onSaved: (message: string) => void;
	/** O negócio mudou ou saiu de Ganho: quem abriu recarrega a ficha. */
	onStale: () => void;
}

/**
 * F4 — Faturar negócio (doc 09 §10.1): divide o valor restante em parcelas,
 * cada uma com NF, emissão, vencimento e valor. Abre sobre a gaveta, usando o
 * `Dialog` da pilha.
 */
export function InvoicesDialog({
	open,
	deal,
	invoices,
	onClose,
	onSaved,
	onStale,
}: InvoicesDialogProps) {
	const save = useSaveDealInvoices();
	const formId = useId();
	const today = todayISO();
	const paidCents = invoices
		.filter((invoice) => invoice.status === "PAGA")
		.reduce((sum, invoice) => sum + toCents(invoice.amount), 0);
	const lockedCount = invoices.filter(
		(invoice) => invoice.status === "PAGA",
	).length;
	const ticketCents = toCents(deal.ticket_value ?? 0);

	const [count, setCount] = useState("3");
	const [firstDue, setFirstDue] = useState(addMonthsISO(today, 1));
	const [invoiceNumber, setInvoiceNumber] = useState("");
	const [drafts, setDrafts] = useState<InstallmentDraft[]>([]);
	const [notes, setNotes] = useState("");
	const [error, setError] = useState<{ title: string; message: string } | null>(
		null,
	);
	const [invalidRow, setInvalidRow] = useState<number | null>(null);
	const [confirmDiff, setConfirmDiff] = useState(false);

	// Cada abertura começa das parcelas em aberto gravadas no servidor.
	useEffect(() => {
		if (!open) return;
		setDrafts(
			invoices
				.filter((invoice) => invoice.status === "EM_ABERTO")
				.map((invoice) => ({
					id: invoice.id,
					installment: invoice.installment,
					invoice_number: invoice.invoice_number,
					issued_at: invoice.issued_at,
					due_date: invoice.due_date,
					amount: invoice.amount.toFixed(2),
				})),
		);
		setNotes("");
		setError(null);
		setInvalidRow(null);
		setConfirmDiff(false);
	}, [open, invoices]);

	const totalCents = paidCents + draftsTotalCents(drafts);
	const remainingCents = Math.max(
		0,
		ticketCents - paidCents - draftsTotalCents(drafts.filter((d) => d.id)),
	);
	const sumMatches = totalCents === ticketCents;
	const totalInstallments = lockedCount + drafts.length;

	function generate() {
		const n = Number(count);
		if (!Number.isInteger(n) || n < 1 || n > 36) {
			setError({
				title: "Quantidade inválida",
				message: "Divida em 1 a 36 parcelas.",
			});
			return;
		}
		setError(null);
		const kept = drafts.filter((draft) => draft.id);
		const start = lockedCount + kept.length + 1;
		setDrafts([
			...kept,
			...splitInstallments(
				remainingCents / 100,
				n,
				firstDue,
				today,
				invoiceNumber.trim(),
				start,
			),
		]);
		setConfirmDiff(false);
	}

	function addRow() {
		const last = drafts.at(-1);
		setDrafts([
			...drafts,
			{
				installment: lockedCount + drafts.length + 1,
				invoice_number: last?.invoice_number ?? invoiceNumber.trim(),
				issued_at: last?.issued_at ?? today,
				due_date: last ? addMonthsISO(last.due_date, 1) : firstDue,
				amount: "",
			},
		]);
		setConfirmDiff(false);
	}

	function updateRow(index: number, patch: Partial<InstallmentDraft>) {
		setDrafts(drafts.map((d, i) => (i === index ? { ...d, ...patch } : d)));
		setConfirmDiff(false);
		if (invalidRow === index) setInvalidRow(null);
	}

	function removeRow(index: number) {
		setDrafts(
			drafts
				.filter((_, i) => i !== index)
				.map((draft, i) => ({ ...draft, installment: lockedCount + i + 1 })),
		);
		setConfirmDiff(false);
	}

	function validate(): boolean {
		for (const [index, draft] of drafts.entries()) {
			const amount = parseMoney(draft.amount);
			if (
				!draft.invoice_number.trim() ||
				!draft.issued_at ||
				!draft.due_date ||
				Number.isNaN(amount) ||
				amount <= 0
			) {
				setInvalidRow(index);
				setError({
					title: "Parcela incompleta",
					message: `Preencha NF, emissão, vencimento e valor da parcela ${draft.installment}.`,
				});
				return false;
			}
			if (draft.due_date < draft.issued_at) {
				setInvalidRow(index);
				setError(
					fillFallback("FIN_PARCELA_DATA_INVALIDA", {
						parcela: draft.installment,
					}),
				);
				return false;
			}
		}
		return true;
	}

	function submit(event?: React.FormEvent) {
		event?.preventDefault();
		setError(null);
		if (drafts.length === 0) {
			setError({
				title: "Nenhuma parcela",
				message: "Gere ou adicione pelo menos uma parcela.",
			});
			return;
		}
		if (!validate()) return;
		if (!sumMatches && !confirmDiff) {
			setConfirmDiff(true);
			return;
		}
		save.mutate(
			{
				dealId: deal.id,
				version: deal.version,
				notes: notes.trim() || undefined,
				invoices: drafts.map((draft) => ({
					id: draft.id,
					installment: draft.installment,
					invoice_number: draft.invoice_number.trim(),
					issued_at: draft.issued_at,
					due_date: draft.due_date,
					amount: parseMoney(draft.amount),
				})),
			},
			{
				onSuccess: () => {
					onSaved(`Faturamento de ${deal.company_name} salvo.`);
					onClose();
				},
				onError: (failure) => {
					const code = financeErrorCode(failure);
					if (code === "INVOICE_NUMBER_TAKEN") {
						const numero =
							drafts.find((d) => d.invoice_number.trim())?.invoice_number ?? "";
						setError(fillFallback("FIN_NF_DUPLICADA", { numero }));
						return;
					}
					if (code === "VERSION_CONFLICT") {
						setError(fillFallback("FIN_CONFLITO_VERSAO"));
						return;
					}
					if (code === "DEAL_NOT_WON") {
						setError(fillFallback("FIN_NEGOCIO_REABERTO"));
						return;
					}
					setError({
						title: "Não foi possível salvar o faturamento",
						message:
							failure instanceof Error
								? failure.message
								: "Tente de novo em instantes.",
					});
				},
			},
		);
	}

	const stale =
		error?.title === fillFallback("FIN_CONFLITO_VERSAO").title ||
		error?.title === fillFallback("FIN_NEGOCIO_REABERTO").title;

	return (
		<Dialog
			open={open}
			title={`🧾 Faturar negócio • ${deal.company_name}`}
			description={`Ganho em ${formatDateBR(deal.won_at)} · Valor ${formatBRL(deal.ticket_value)} · Vendedor ${deal.seller?.name ?? "—"}`}
			onClose={onClose}
			className="sm:max-w-[760px]"
		>
			<form id={formId} onSubmit={submit} className="grid gap-4" noValidate>
				<fieldset className="grid gap-3 rounded-md border border-line bg-canvas p-3 sm:grid-cols-[90px_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
					<legend className="px-1 text-[10px] font-bold tracking-wide text-ink-muted uppercase">
						Dividir em parcelas
					</legend>
					<Field label="Parcelas">
						<TextInput
							type="number"
							min="1"
							max="36"
							value={count}
							onChange={(e) => setCount(e.target.value)}
						/>
					</Field>
					<Field label="1º vencimento">
						<TextInput
							type="date"
							value={firstDue}
							onChange={(e) => setFirstDue(e.target.value)}
						/>
					</Field>
					<Field label="NF das parcelas">
						<TextInput
							value={invoiceNumber}
							onChange={(e) => setInvoiceNumber(e.target.value)}
							placeholder="Ex.: 1.291"
						/>
					</Field>
					<Button variant="outline" onClick={generate}>
						Gerar parcelas
					</Button>
				</fieldset>

				{invoices.some((invoice) => invoice.status === "PAGA") ? (
					<p className="text-[11px] text-ink-muted">
						{lockedCount} parcela(s) já paga(s): {formatBRL(paidCents / 100)}{" "}
						ficam fora da edição.
					</p>
				) : null}

				{drafts.length > 0 ? (
					<ol className="grid gap-3" aria-label="Parcelas do faturamento">
						{drafts.map((draft, index) => {
							const label = `Parcela ${draft.installment} de ${totalInstallments}`;
							const invalid = invalidRow === index;
							return (
								<li
									key={draft.id ?? `nova-${index}`}
									className={`grid gap-2 rounded-md border p-3 sm:grid-cols-[48px_repeat(4,minmax(0,1fr))_auto] sm:items-end ${invalid ? "border-brand-500 bg-brand-50" : "border-line"}`}
								>
									<span className="text-xs font-bold text-ink-strong sm:pb-3">
										{draft.installment}/{totalInstallments}
									</span>
									<div className="grid gap-1 text-[10px] font-bold text-ink-muted uppercase">
										<span aria-hidden="true">NF *</span>
										<TextInput
											aria-label={`${label}, NF`}
											value={draft.invoice_number}
											invalid={invalid && !draft.invoice_number.trim()}
											onChange={(e) =>
												updateRow(index, { invoice_number: e.target.value })
											}
										/>
									</div>
									<div className="grid gap-1 text-[10px] font-bold text-ink-muted uppercase">
										<span aria-hidden="true">Emissão *</span>
										<TextInput
											type="date"
											aria-label={`${label}, emissão`}
											value={draft.issued_at}
											onChange={(e) =>
												updateRow(index, { issued_at: e.target.value })
											}
										/>
									</div>
									<div className="grid gap-1 text-[10px] font-bold text-ink-muted uppercase">
										<span aria-hidden="true">Vencimento *</span>
										<TextInput
											type="date"
											aria-label={`${label}, vencimento`}
											value={draft.due_date}
											invalid={invalid && draft.due_date < draft.issued_at}
											onChange={(e) =>
												updateRow(index, { due_date: e.target.value })
											}
										/>
									</div>
									<div className="grid gap-1 text-[10px] font-bold text-ink-muted uppercase">
										<span aria-hidden="true">Valor (R$) *</span>
										<TextInput
											inputMode="decimal"
											aria-label={`${label}, valor`}
											value={draft.amount}
											onChange={(e) =>
												updateRow(index, { amount: e.target.value })
											}
										/>
									</div>
									{draft.id ? (
										<span className="text-[10px] text-ink-subtle sm:pb-3">
											gravada
										</span>
									) : (
										<Button
											variant="ghost"
											size="sm"
											aria-label={`Remover ${label.toLowerCase()}`}
											onClick={() => removeRow(index)}
										>
											🗑
										</Button>
									)}
								</li>
							);
						})}
					</ol>
				) : (
					<p className="rounded-md border border-dashed border-line px-3 py-4 text-center text-xs text-ink-muted">
						Nenhuma parcela em aberto. Gere as parcelas ou adicione uma.
					</p>
				)}

				<div>
					<Button variant="ghost" size="sm" onClick={addRow}>
						+ Adicionar parcela
					</Button>
				</div>

				{sumMatches ? (
					<output className="block rounded-md bg-success-50 px-3 py-2 text-[11px] font-bold text-success-600">
						✓ Parcelas somam {formatBRL(totalCents / 100)} de{" "}
						{formatBRL(ticketCents / 100)}
					</output>
				) : (
					<div
						aria-live="polite"
						data-state="FIN_PARCELAS_SOMA_DIFERENTE"
						className="grid gap-2 rounded-md border border-warning-200 bg-warning-50 px-3 py-2 text-[11px] font-semibold text-brand-ink"
					>
						<p className="font-bold">
							{fillFallback("FIN_PARCELAS_SOMA_DIFERENTE").title}
						</p>
						<p>
							{
								fillFallback("FIN_PARCELAS_SOMA_DIFERENTE", {
									soma: formatBRL(totalCents / 100),
									valor: formatBRL(ticketCents / 100),
								}).message
							}
						</p>
						{confirmDiff ? (
							<div>
								<Button size="sm" onClick={() => submit()}>
									Salvar mesmo assim
								</Button>
							</div>
						) : null}
					</div>
				)}

				<label className="grid gap-1.5 text-xs font-bold text-ink-strong">
					Observações
					<textarea
						value={notes}
						onChange={(e) => setNotes(e.target.value)}
						rows={2}
						className="rounded-md border border-line-strong bg-canvas px-3 py-2 text-sm font-normal"
						placeholder="Boleto mensal, condição negociada pelo vendedor…"
					/>
				</label>
				<p className="text-[10px] text-ink-muted">
					ℹ A mesma NF pode repetir nas parcelas deste negócio. Em outro
					negócio, o número é recusado.
				</p>

				{error ? (
					<div
						role="alert"
						className="grid gap-2 rounded-md border border-brand-500 bg-brand-50 px-3 py-2 text-xs text-brand-600"
					>
						<p className="font-bold">{error.title}</p>
						<p>{error.message}</p>
						{stale ? (
							<div>
								<Button
									size="sm"
									variant="outline"
									onClick={() => {
										onStale();
										onClose();
									}}
								>
									{fillFallback("FIN_CONFLITO_VERSAO").action}
								</Button>
							</div>
						) : null}
					</div>
				) : null}

				<div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">
					<Button variant="outline" onClick={onClose}>
						Cancelar
					</Button>
					<Button type="submit" disabled={save.isPending}>
						💾 Salvar faturamento
					</Button>
				</div>
			</form>
		</Dialog>
	);
}
