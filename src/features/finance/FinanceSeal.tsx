import { Badge } from "#/components/ui/Badge";
import {
	DEAL_STATUS_SEAL,
	type DealBillingStatus,
	daysBetween,
	INVOICE_STATUS_SEAL,
	type InvoiceStatus,
	todayISO,
} from "./data";

export interface DealStatusSealProps {
	status: DealBillingStatus;
	/** Vencimento mais antigo em aberto — vira "VENCIDO Nd". */
	overdueSince?: string | null;
	/** "1/2" no selo de parcial. */
	detail?: string;
}

/** Selo do negócio: ícone + texto, nunca só cor (doc 09 §16). */
export function DealStatusSeal({
	status,
	overdueSince,
	detail,
}: DealStatusSealProps) {
	const seal = DEAL_STATUS_SEAL[status];
	let suffix = detail ? ` ${detail}` : "";
	if (status === "VENCIDO" && overdueSince) {
		suffix = ` ${Math.max(1, daysBetween(overdueSince, todayISO()))}d`;
	}
	return (
		<Badge tone={seal.tone} className="gap-1 whitespace-nowrap">
			<span aria-hidden="true">{seal.icon}</span>
			<span>
				{seal.label}
				{suffix}
			</span>
		</Badge>
	);
}

export interface InvoiceStatusSealProps {
	status: InvoiceStatus | "VENCIDA";
	/** Data do pagamento — "PAGA 01/11". */
	paidOn?: string;
}

export function InvoiceStatusSeal({ status, paidOn }: InvoiceStatusSealProps) {
	const seal = INVOICE_STATUS_SEAL[status];
	return (
		<Badge tone={seal.tone} className="gap-1 whitespace-nowrap">
			<span aria-hidden="true">{seal.icon}</span>
			<span>
				{seal.label}
				{paidOn ? ` ${paidOn}` : ""}
			</span>
		</Badge>
	);
}
