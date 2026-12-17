import { Badge } from "#/components/ui/Badge";
import { Button } from "#/components/ui/Button";
import {
	type CommissionRow,
	dealBillingStatusOf,
	formatDayMonth,
	type WonDeal,
} from "./data";
import { DealStatusSeal } from "./FinanceSeal";

/** Pagamento da comissão do mês: sem comissão, pendente ou paga. */
export function PayoutSeal({ row }: { row: CommissionRow }) {
	if (row.payout) {
		return (
			<Badge tone="success">✓ PAGA {formatDayMonth(row.payout.paid_at)}</Badge>
		);
	}
	if (row.commission_amount <= 0) {
		return <span className="text-[10px] text-ink-subtle">— sem comissão</span>;
	}
	return <Badge tone="warning">⏳ PENDENTE</Badge>;
}

export function DealName({
	deal,
	onOpen,
}: {
	deal: WonDeal;
	onOpen?: (deal: WonDeal) => void;
}) {
	const name = (
		<span className="block text-xs font-semibold text-ink-strong">
			{deal.company_name}
		</span>
	);
	return (
		<div className="min-w-0">
			{onOpen ? (
				<button
					type="button"
					onClick={() => onOpen(deal)}
					className="text-left hover:underline focus-visible:outline-2 focus-visible:outline-accent-500"
				>
					{name}
				</button>
			) : (
				name
			)}
			<span className="block text-[10px] text-ink-muted">
				{deal.person_type === "PF" ? "CPF" : "CNPJ"} {deal.document ?? "—"}
			</span>
		</div>
	);
}

export function DealSeal({ deal }: { deal: WonDeal }) {
	const status = dealBillingStatusOf(deal);
	return (
		<DealStatusSeal
			status={status}
			overdueSince={deal.next_due_date}
			detail={
				status === "PARCIAL"
					? `${deal.invoices_paid}/${deal.invoices_total}`
					: undefined
			}
		/>
	);
}

/** A ação muda pelo status (doc 09 §8.1). */
export function DealActionButton({
	deal,
	onOpen,
}: {
	deal: WonDeal;
	onOpen: (deal: WonDeal) => void;
}) {
	const status = dealBillingStatusOf(deal);
	if (status === "A_FATURAR" || status === "PARCIAL") {
		return (
			<Button size="sm" onClick={() => onOpen(deal)}>
				🧾 Faturar
			</Button>
		);
	}
	if (status === "FATURADO" || status === "VENCIDO") {
		return (
			<Button size="sm" onClick={() => onOpen(deal)}>
				💵 Pagamento
			</Button>
		);
	}
	return (
		<Button size="sm" variant="outline" onClick={() => onOpen(deal)}>
			Ver
		</Button>
	);
}
