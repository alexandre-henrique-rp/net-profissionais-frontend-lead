import { useState } from "react";
import { Badge } from "#/components/ui/Badge";
import { Button } from "#/components/ui/Button";
import { financeErrorCode, financeErrorStatus, useDealInvoices } from "./api";
import { CancelInvoiceDialog } from "./CancelInvoiceDialog";
import {
	daysBetween,
	dealBillingStatusOf,
	type FinanceInvoice,
	fillFallback,
	formatBRL,
	formatDateBR,
	formatDayMonth,
	formatRate,
	invoiceStatusOf,
	toCents,
	todayISO,
} from "./data";
import { DealStatusSeal, InvoiceStatusSeal } from "./FinanceSeal";
import { InvoicesDialog } from "./InvoicesDialog";
import { PayInvoiceDialog } from "./PayInvoiceDialog";

export interface BillingSectionProps {
	/** `TenantLead.id` do negócio ganho. */
	leadId: string;
	/** Abre o diálogo de termos comerciais (valor do negócio). */
	onEditValue: () => void;
}

/**
 * F3 — Faturamento do negócio ganho, dentro da gaveta do lead (doc 09 §9):
 * status, parcelas, comissão e as ações de faturar, pagar e cancelar.
 */
export function BillingSection({ leadId, onEditValue }: BillingSectionProps) {
	const billing = useDealInvoices(leadId);
	const [invoicesOpen, setInvoicesOpen] = useState(false);
	const [paying, setPaying] = useState<FinanceInvoice | null>(null);
	const [cancelling, setCancelling] = useState<FinanceInvoice | null>(null);
	const [notice, setNotice] = useState("");
	const today = todayISO();

	return (
		<section
			aria-label="Faturamento do negócio"
			className="rounded-xl border border-line bg-canvas p-4 shadow-xs"
		>
			<h3 className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-ink-strong uppercase">
				<span aria-hidden="true">💰</span>
				<span>Faturamento</span>
			</h3>

			{billing.isPending ? (
				<p className="mt-3 text-xs text-ink-muted">Carregando o faturamento…</p>
			) : null}

			{billing.isError ? (
				<BillingError
					error={billing.error}
					onRetry={() => void billing.refetch()}
				/>
			) : null}

			{billing.data
				? (() => {
						const { deal, invoices } = billing.data;
						const active = invoices.filter((i) => i.status !== "CANCELADA");
						const status = dealBillingStatusOf(deal, today);
						const missingCents =
							toCents(deal.ticket_value ?? 0) - toCents(deal.invoiced_amount);
						const overdue = active.filter(
							(i) => invoiceStatusOf(i, today) === "VENCIDA",
						);
						return (
							<div className="mt-3 grid gap-3">
								<div className="flex flex-wrap items-start justify-between gap-3">
									<div className="grid gap-1">
										<span className="text-[10px] font-bold text-ink-muted uppercase">
											Status
										</span>
										<DealStatusSeal
											status={status}
											overdueSince={deal.next_due_date}
											detail={
												status === "PARCIAL"
													? `${deal.invoices_paid}/${deal.invoices_total}`
													: undefined
											}
										/>
									</div>
									<div className="grid gap-1 text-right">
										<span className="text-[10px] font-bold text-ink-muted uppercase">
											Valor do negócio
										</span>
										<span className="text-base font-bold text-ink-strong">
											{formatBRL(deal.ticket_value)}
										</span>
									</div>
								</div>
								<p className="text-[11px] text-ink">
									Ganho em {formatDateBR(deal.won_at)} · Vendedor:{" "}
									{deal.seller?.name ?? "—"}
								</p>

								{deal.ticket_value === null || deal.ticket_value <= 0 ? (
									<div
										aria-live="polite"
										data-state="FIN_GANHO_SEM_VALOR"
										className="grid gap-2 rounded-md border border-warning-200 bg-warning-50 px-3 py-2 text-[11px] text-brand-ink"
									>
										<p className="font-bold">
											{fillFallback("FIN_GANHO_SEM_VALOR").title}
										</p>
										<p>
											{
												fillFallback("FIN_GANHO_SEM_VALOR", {
													empresa: deal.company_name,
												}).message
											}
										</p>
										<div>
											<Button size="sm" onClick={onEditValue}>
												{fillFallback("FIN_GANHO_SEM_VALOR").action}
											</Button>
										</div>
									</div>
								) : (
									<p className="rounded-md bg-surface px-3 py-2 text-[11px] text-ink-muted">
										<strong className="text-ink-strong">
											Faturado {formatBRL(deal.invoiced_amount)} de{" "}
											{formatBRL(deal.ticket_value)}
										</strong>{" "}
										· Recebido {formatBRL(deal.received_amount)}
										{missingCents > 0
											? ` · Falta faturar ${formatBRL(missingCents / 100)}`
											: ""}
									</p>
								)}

								{overdue.map((invoice) => (
									<output
										key={`vencida-${invoice.id}`}
										data-state="FIN_PAGAMENTO_VENCIDO"
										className="block rounded-md border border-brand-500 bg-brand-50 px-3 py-2 text-[11px] font-semibold text-brand-600"
									>
										{
											fillFallback("FIN_PAGAMENTO_VENCIDO", {
												parcela: `${invoice.installment}/${active.length}`,
												dias: daysBetween(invoice.due_date, today),
												vencimento: formatDateBR(invoice.due_date),
											}).message
										}
									</output>
								))}

								{invoices.length > 0 ? (
									<ul className="grid gap-2" aria-label="Parcelas">
										{invoices.map((invoice) => {
											const shown = invoiceStatusOf(invoice, today);
											const open = invoice.status === "EM_ABERTO";
											const label = `${invoice.installment}/${active.length}`;
											return (
												<li
													key={invoice.id}
													className="grid gap-2 rounded-lg border border-line bg-surface p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
												>
													<div className="grid gap-0.5 text-[11px] text-ink">
														<span className="font-bold text-ink-strong">
															{label} · NF {invoice.invoice_number} ·{" "}
															{formatBRL(invoice.amount)}
														</span>
														<span className="text-ink-muted">
															Emissão {formatDateBR(invoice.issued_at)} · vence{" "}
															{formatDateBR(invoice.due_date)}
															{invoice.cancel_reason
																? ` · ${invoice.cancel_reason}`
																: ""}
														</span>
													</div>
													<div className="flex flex-wrap items-center gap-2">
														<InvoiceStatusSeal
															status={shown}
															paidOn={
																invoice.paid_at
																	? formatDayMonth(invoice.paid_at)
																	: undefined
															}
														/>
														{open ? (
															<>
																<Button
																	size="sm"
																	aria-label={`Registrar pagamento da parcela ${label}`}
																	onClick={() => setPaying(invoice)}
																>
																	💵 Pagamento
																</Button>
																<Button
																	size="sm"
																	variant="outline"
																	aria-label={`Cancelar parcela ${label}`}
																	onClick={() => setCancelling(invoice)}
																>
																	✕ Cancelar
																</Button>
															</>
														) : null}
													</div>
												</li>
											);
										})}
									</ul>
								) : null}

								<div className="grid gap-1">
									<span className="text-[10px] font-bold text-ink-muted uppercase">
										Comissão
									</span>
									{deal.commission.rate === 0 ? (
										<span className="flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
											<Badge tone="info">● Sem comissão (0%)</Badge>
											{deal.commission.source === "DEFAULT"
												? "Padrão da corporação"
												: "Percentual do vendedor"}
										</span>
									) : (
										<span className="text-[11px] text-ink">
											{formatRate(deal.commission.rate)} (
											{deal.commission.source === "DEFAULT"
												? "padrão da corporação"
												: "próprio do vendedor"}
											) · {formatBRL(deal.commission.amount)}
											{deal.commission.paid ? " · paga" : " · pendente"}
										</span>
									)}
								</div>

								{notice ? (
									<output className="block rounded-md bg-success-50 px-3 py-2 text-[11px] font-bold text-success-600">
										{notice}
									</output>
								) : null}

								{deal.ticket_value && missingCents > 0 ? (
									<div className="flex justify-end">
										<Button onClick={() => setInvoicesOpen(true)}>
											🧾 {active.length > 0 ? "Faturar o restante" : "Faturar"}
										</Button>
									</div>
								) : null}

								<InvoicesDialog
									open={invoicesOpen}
									deal={deal}
									invoices={invoices}
									onClose={() => setInvoicesOpen(false)}
									onSaved={setNotice}
									onStale={() => void billing.refetch()}
								/>
								<PayInvoiceDialog
									dealId={deal.id}
									companyName={deal.company_name}
									invoice={paying}
									totalInstallments={active.length}
									onClose={() => setPaying(null)}
									onSaved={setNotice}
								/>
								<CancelInvoiceDialog
									dealId={deal.id}
									companyName={deal.company_name}
									invoice={cancelling}
									totalInstallments={active.length}
									onClose={() => setCancelling(null)}
									onSaved={setNotice}
								/>
							</div>
						);
					})()
				: null}
		</section>
	);
}

function BillingError({
	error,
	onRetry,
}: {
	error: unknown;
	onRetry: () => void;
}) {
	// O negócio saiu de Ganho: as parcelas ficam guardadas (Q-076).
	const reopened =
		financeErrorCode(error) === "DEAL_NOT_WON" ||
		financeErrorStatus(error) === 404;
	const text = reopened
		? fillFallback("FIN_NEGOCIO_REABERTO")
		: {
				title: "Não foi possível carregar o faturamento",
				message: "As parcelas continuam salvas. Tente de novo.",
				action: "Tentar novamente",
			};
	return (
		<div
			role="alert"
			className="mt-3 grid gap-2 rounded-md border border-brand-500 bg-brand-50 px-3 py-2 text-xs text-brand-600"
		>
			<p className="font-bold">{text.title}</p>
			<p>{text.message}</p>
			{reopened ? null : (
				<div>
					<Button size="sm" variant="outline" onClick={onRetry}>
						{text.action}
					</Button>
				</div>
			)}
		</div>
	);
}
