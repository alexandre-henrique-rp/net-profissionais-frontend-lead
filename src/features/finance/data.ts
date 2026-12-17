/**
 * Perfil Financeiro — tipos do contrato, status derivados e textos de estado.
 *
 * Contrato de layout: `doc/mvp/09-plano-perfil-financeiro-wireframes.md`
 * (ADR-011). O status do negócio e o "Vencida" da parcela **não** são gravados:
 * saem das parcelas e da data de hoje (ASM-176).
 */
import { finiteNumberOr } from "#/lib/display";

// --------------------------------------------------------------- contrato

/** Status do negócio ganho, derivado das parcelas ativas. */
export type DealBillingStatus =
	| "A_FATURAR"
	| "PARCIAL"
	| "FATURADO"
	| "VENCIDO"
	| "PAGO";

/** Status gravado da parcela; "Vencida" é derivado (`invoiceStatusOf`). */
export type InvoiceStatus = "EM_ABERTO" | "PAGA" | "CANCELADA";

export interface FinancePerson {
	id: string;
	name: string;
}

/** Comissão do negócio: `ticket_value × percentual` (Q-074). */
export interface DealCommission {
	rate: number;
	amount: number;
	/** `DEFAULT` = padrão da corporação; `USER` = percentual próprio. */
	source: "DEFAULT" | "USER";
	/** O mês da comissão já foi marcado como pago (valor congelado). */
	paid: boolean;
}

/** Linha de `GET /finance/deals` (um negócio ganho). */
export interface WonDeal {
	/** `TenantLead.id`: o mesmo id da gaveta do lead. */
	id: string;
	version: number;
	company_name: string;
	person_type: "PJ" | "PF";
	document: string | null;
	seller: FinancePerson | null;
	won_at: string;
	ticket_value: number | null;
	/** Parcelas ativas (não canceladas). */
	invoices_total: number;
	invoices_paid: number;
	invoiced_amount: number;
	received_amount: number;
	/** Vencimento da parcela em aberto mais próxima (`AAAA-MM-DD`). */
	next_due_date: string | null;
	commission: DealCommission;
}

export interface WonDealsPage {
	items: WonDeal[];
	meta: { total: number; page: number; per_page: number };
	totals: { won_amount: number; received_amount: number };
	/** Contagem por aba (`ALL` = todos). */
	counts: Partial<Record<DealBillingStatus | "ALL", number>>;
	/** Vendedores com negócio ganho — opções do filtro. */
	sellers: FinancePerson[];
}

export interface FinanceInvoice {
	id: string;
	installment: number;
	invoice_number: string;
	issued_at: string;
	due_date: string;
	amount: number;
	status: InvoiceStatus;
	paid_at: string | null;
	paid_amount: number | null;
	cancel_reason: string | null;
	notes: string | null;
}

/** `GET /finance/deals/:id/invoices`. */
export interface DealInvoices {
	deal: WonDeal;
	invoices: FinanceInvoice[];
}

/** Linha de vendedor do dashboard e da tela de comissões. */
export interface CommissionPayout {
	paid_at: string;
	amount: number;
	rate: number;
	base_amount: number;
}

export interface CommissionRow {
	user: FinancePerson;
	rate: number;
	rate_source: "DEFAULT" | "USER";
	goal_amount: number | null;
	won_amount: number;
	commission_amount: number;
	payout: CommissionPayout | null;
	/** Valor atual diferente do valor pago (FIN_COMISSAO_DIVERGENTE). */
	diverged: boolean;
}

/** `GET /finance/commissions?month=AAAA-MM`. */
export interface CommissionsMonth {
	month: string;
	default_rate: number;
	team_goal: number | null;
	rows: CommissionRow[];
	totals: {
		goal_amount: number;
		won_amount: number;
		commission_amount: number;
		pending_amount: number;
	};
}

/** `GET /dashboard/finance`. */
export interface FinanceDashboard {
	period: { from: string; to: string; label: string };
	kpis: {
		won_amount: number;
		won_count: number;
		to_bill_amount: number;
		to_bill_without_invoice: number;
		partial_count: number;
		receivable_amount: number;
		overdue_installments: number;
		received_amount: number;
		received_installments: number;
	};
	team_goal: { amount: number | null; achieved: number };
	default_rate: number;
	sellers: CommissionRow[];
	commissions: { pending_amount: number; pending_count: number };
	recent: WonDeal[];
}

// --------------------------------------------------------------- datas

/** Hoje no fuso do produto (America/Sao_Paulo), em `AAAA-MM-DD`. */
export function todayISO(now: Date = new Date()): string {
	return new Intl.DateTimeFormat("en-CA", {
		timeZone: "America/Sao_Paulo",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(now);
}

/** Mês corrente (`AAAA-MM`). */
export function currentMonth(now: Date = new Date()): string {
	return todayISO(now).slice(0, 7);
}

/** `2026-10` + 1 → `2026-11`. */
export function shiftMonth(month: string, delta: number): string {
	const [year, monthNumber] = month.split("-").map(Number);
	const date = new Date(Date.UTC(year, monthNumber - 1 + delta, 1));
	return date.toISOString().slice(0, 7);
}

/** `2026-01-31` + 1 mês → `2026-02-28` (o dia é limitado ao fim do mês). */
export function addMonthsISO(iso: string, months: number): string {
	const [year, month, day] = iso.split("-").map(Number);
	const target = new Date(Date.UTC(year, month - 1 + months, 1));
	const lastDay = new Date(
		Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
	).getUTCDate();
	target.setUTCDate(Math.min(day, lastDay));
	return target.toISOString().slice(0, 10);
}

/** Dias entre duas datas `AAAA-MM-DD` (positivo quando `to` é depois). */
export function daysBetween(from: string, to: string): number {
	const start = Date.parse(`${from}T00:00:00Z`);
	const end = Date.parse(`${to}T00:00:00Z`);
	return Math.round((end - start) / 86_400_000);
}

const DATE_BR = new Intl.DateTimeFormat("pt-BR", {
	day: "2-digit",
	month: "2-digit",
	year: "numeric",
	timeZone: "UTC",
});

/** `2026-10-14` (ou ISO completo) → `14/10/2026`; vazio → `—`. */
export function formatDateBR(value: string | null | undefined): string {
	if (!value) return "—";
	const date = new Date(value.length === 10 ? `${value}T12:00:00Z` : value);
	return Number.isNaN(date.getTime()) ? "—" : DATE_BR.format(date);
}

/** `2026-11-05` → `05/11`. */
export function formatDayMonth(value: string | null | undefined): string {
	return formatDateBR(value).slice(0, 5);
}

const MONTH_LABEL = new Intl.DateTimeFormat("pt-BR", {
	month: "long",
	year: "numeric",
	timeZone: "UTC",
});

/** `2026-10` → `Outubro 2026`. */
export function formatMonthLabel(month: string): string {
	const label = MONTH_LABEL.format(new Date(`${month}-15T12:00:00Z`));
	const clean = label.replace(" de ", " ");
	return clean.charAt(0).toUpperCase() + clean.slice(1);
}

// --------------------------------------------------------------- dinheiro

const BRL = new Intl.NumberFormat("pt-BR", {
	style: "currency",
	currency: "BRL",
	minimumFractionDigits: 2,
	maximumFractionDigits: 2,
});

/** `42000` → `R$ 42.000,00`; inválido → `R$ 0,00`. */
export function formatBRL(value: number | null | undefined): string {
	return BRL.format(finiteNumberOr(value ?? 0, 0));
}

const RATE = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });

/** `2` → `2%`; `2.5` → `2,5%`. */
export function formatRate(rate: number): string {
	return `${RATE.format(finiteNumberOr(rate, 0))}%`;
}

/** Centavos inteiros (evita somar ponto flutuante). */
export function toCents(value: number): number {
	return Math.round(finiteNumberOr(value, 0) * 100);
}

/** `"14.000,00"`, `"14000.5"` ou `"14000"` → `14000.5`; inválido → `NaN`. */
export function parseMoney(input: string): number {
	const text = input.trim().replace(/^R\$\s*/, "");
	if (!text) return Number.NaN;
	const normalized = text.includes(",")
		? text.replace(/\./g, "").replace(",", ".")
		: text;
	return /^\d+(\.\d{1,2})?$/.test(normalized) ? Number(normalized) : Number.NaN;
}

/**
 * Percentual de comissão: 0 a 100, até duas casas (FIN_PERCENTUAL_INVALIDO).
 * Devolve `null` quando o texto não é um percentual válido.
 */
export function parseRate(input: string): number | null {
	const normalized = input.trim().replace(",", ".");
	if (!/^\d{1,3}(\.\d{1,2})?$/.test(normalized)) return null;
	const value = Number(normalized);
	return value >= 0 && value <= 100 ? value : null;
}

// --------------------------------------------------------------- status

/** Status do negócio a partir do resumo das parcelas (ASM-176). */
export function dealBillingStatusOf(
	deal: Pick<
		WonDeal,
		| "invoices_total"
		| "invoices_paid"
		| "invoiced_amount"
		| "ticket_value"
		| "next_due_date"
	>,
	today: string = todayISO(),
): DealBillingStatus {
	if (deal.invoices_total === 0) return "A_FATURAR";
	const hasOpen = deal.invoices_paid < deal.invoices_total;
	if (hasOpen && deal.next_due_date && deal.next_due_date < today) {
		return "VENCIDO";
	}
	if (toCents(deal.invoiced_amount) < toCents(deal.ticket_value ?? 0)) {
		return "PARCIAL";
	}
	return hasOpen ? "FATURADO" : "PAGO";
}

/** Status exibido da parcela: em aberto com vencimento passado = vencida. */
export function invoiceStatusOf(
	invoice: Pick<FinanceInvoice, "status" | "due_date">,
	today: string = todayISO(),
): InvoiceStatus | "VENCIDA" {
	if (invoice.status === "EM_ABERTO" && invoice.due_date < today) {
		return "VENCIDA";
	}
	return invoice.status;
}

export type SealTone = "warning" | "accent" | "info" | "brand" | "success";

export const DEAL_STATUS_SEAL: Record<
	DealBillingStatus,
	{ icon: string; label: string; tone: SealTone }
> = {
	A_FATURAR: { icon: "⏳", label: "A FATURAR", tone: "warning" },
	PARCIAL: { icon: "🧩", label: "PARCIAL", tone: "accent" },
	FATURADO: { icon: "🧾", label: "FATURADO", tone: "info" },
	VENCIDO: { icon: "⚠", label: "VENCIDO", tone: "brand" },
	PAGO: { icon: "✓", label: "PAGO", tone: "success" },
};

export const INVOICE_STATUS_SEAL: Record<
	InvoiceStatus | "VENCIDA",
	{ icon: string; label: string; tone: SealTone | "neutral" }
> = {
	EM_ABERTO: { icon: "●", label: "EM ABERTO", tone: "info" },
	VENCIDA: { icon: "⚠", label: "VENCIDA", tone: "brand" },
	PAGA: { icon: "✓", label: "PAGA", tone: "success" },
	CANCELADA: { icon: "✕", label: "CANCELADA", tone: "neutral" },
};

/** Abas da tela de negócios ganhos, na ordem do board `Tela 09-A-L`. */
export const DEAL_TABS: Array<{
	value: DealBillingStatus | "ALL";
	label: string;
}> = [
	{ value: "ALL", label: "Todos" },
	{ value: "A_FATURAR", label: "⏳ A faturar" },
	{ value: "PARCIAL", label: "🧩 Parcial" },
	{ value: "FATURADO", label: "🧾 Faturado" },
	{ value: "VENCIDO", label: "⚠ Vencido" },
	{ value: "PAGO", label: "✓ Pago" },
];

// --------------------------------------------------------------- parcelas

export interface InstallmentDraft {
	/** Parcela já gravada (edição) ou nova (`undefined`). */
	id?: string;
	installment: number;
	invoice_number: string;
	issued_at: string;
	due_date: string;
	/** Texto do campo monetário (aceita `14000`, `14000.50` ou `14.000,50`). */
	amount: string;
}

/**
 * Divide o valor restante em `count` parcelas iguais. O centavo que sobra vai
 * na última; os vencimentos são mensais a partir do primeiro (doc 09 §10.1).
 */
export function splitInstallments(
	remaining: number,
	count: number,
	firstDue: string,
	issuedAt: string,
	invoiceNumber = "",
	startAt = 1,
): InstallmentDraft[] {
	const total = toCents(remaining);
	if (count < 1 || total <= 0) return [];
	const base = Math.floor(total / count);
	return Array.from({ length: count }, (_, index) => {
		const cents = index === count - 1 ? total - base * (count - 1) : base;
		return {
			installment: startAt + index,
			invoice_number: invoiceNumber,
			issued_at: issuedAt,
			due_date: addMonthsISO(firstDue, index),
			amount: (cents / 100).toFixed(2),
		};
	});
}

/** Soma das parcelas em centavos (linhas com valor inválido contam zero). */
export function draftsTotalCents(drafts: InstallmentDraft[]): number {
	return drafts.reduce((sum, draft) => {
		const value = parseMoney(draft.amount);
		return sum + (Number.isNaN(value) ? 0 : toCents(value));
	}, 0);
}

// --------------------------------------------------------------- acesso

/** Telas de faturamento, comissões e metas: Financeiro e Administrador (ASM-173). */
export function canUseFinance(role: string | null | undefined): boolean {
	return role === "FINANCEIRO" || role === "ADMIN";
}

// --------------------------------------------------------------- etapas

/** Mesma regra de `backend/src/dashboard/stages.ts`: o código manda. */
export function isWonStageCode(code: string | null | undefined): boolean {
	return typeof code === "string" && /fechado_ganho|ganho/.test(code);
}

// --------------------------------------------------------------- fallbacks

export interface FinanceFallback {
	title: string;
	message: string;
	action: string;
}

/**
 * Textos dos estados de exceção (doc 09 §15). Campos `{x}` são trocados por
 * `fillFallback` com o dado real.
 */
export const FINANCE_FALLBACKS = {
	FIN_DASHBOARD_ERRO: {
		title: "Não foi possível carregar o painel financeiro",
		message:
			"Os números não responderam. Nenhum dado foi alterado. Tente de novo.",
		action: "Tentar novamente",
	},
	FIN_SEM_GANHOS: {
		title: "Nenhum negócio ganho neste período",
		message:
			"Quando um vendedor fechar um negócio em {periodo}, ele aparece aqui para faturar.",
		action: "Ver outro período",
	},
	FIN_LISTA_ERRO: {
		title: "Não foi possível carregar os negócios ganhos",
		message: "A lista não respondeu. As parcelas continuam salvas.",
		action: "Tentar novamente",
	},
	FIN_GANHO_SEM_VALOR: {
		title: "Negócio ganho sem valor",
		message:
			"{empresa} foi marcado como ganho sem valor. Informe o valor para faturar e calcular a comissão.",
		action: "Informar valor",
	},
	FIN_PAGAMENTO_VENCIDO: {
		title: "Parcela vencida",
		message: "A parcela {parcela} venceu há {dias} dias ({vencimento}).",
		action: "Registrar pagamento",
	},
	FIN_NF_DUPLICADA: {
		title: "Nota fiscal já registrada",
		message: "A NF {numero} já está em outro negócio. Confira o número.",
		action: "Corrigir número",
	},
	FIN_PARCELAS_SOMA_DIFERENTE: {
		title: "As parcelas não fecham o valor do negócio",
		message:
			"As parcelas somam {soma}; o negócio vale {valor}. O restante fica como a faturar.",
		action: "Salvar mesmo assim",
	},
	FIN_PARCELA_DATA_INVALIDA: {
		title: "Vencimento inválido",
		message:
			"O vencimento da parcela {parcela} precisa ser no dia da emissão ou depois.",
		action: "Corrigir vencimento",
	},
	FIN_CONFLITO_VERSAO: {
		title: "Este faturamento mudou",
		message:
			"Outra pessoa alterou o faturamento enquanto você editava. Recarregue para ver a versão atual.",
		action: "Recarregar",
	},
	FIN_RECEBIDO_DIFERENTE: {
		title: "Valor recebido diferente da parcela",
		message:
			"Recebido {recebido}, parcela de {valor}. Confira antes de confirmar.",
		action: "Confirmar mesmo assim",
	},
	FIN_NEGOCIO_REABERTO: {
		title: "Este negócio saiu de Ganho",
		message:
			"O negócio voltou para outra etapa. As parcelas ficam guardadas e voltam quando ele voltar a Ganho.",
		action: "Fechar",
	},
	FIN_COMISSAO_ZERO: {
		title: "Sem comissão (0%)",
		message:
			"A corporação ainda não paga comissão. Os ganhos continuam contando para a meta.",
		action: "Definir percentual",
	},
	FIN_META_NAO_DEFINIDA: {
		title: "Meta do time não definida",
		message:
			"Defina a meta de {mes} para acompanhar o realizado do time e de cada vendedor.",
		action: "Definir meta",
	},
	FIN_PERCENTUAL_INVALIDO: {
		title: "Percentual inválido",
		message: "Use um valor entre 0 e 100, com até duas casas decimais.",
		action: "Corrigir percentual",
	},
	FIN_COMISSAO_JA_PAGA: {
		title: "Este mês já foi pago",
		message:
			"A comissão de {mes} de {vendedor} já foi paga. O novo percentual vale para os meses em aberto.",
		action: "Entendi",
	},
	FIN_COMISSAO_DIVERGENTE: {
		title: "Comissão diferente do valor pago",
		message: "{vendedor} recebeu {pago} por {mes}; o valor atual é {atual}.",
		action: "Ver negócios",
	},
	FIN_EXPORT_ERRO: {
		title: "Não foi possível gerar o arquivo",
		message:
			"A exportação não terminou. Nenhum dado foi alterado. Tente de novo.",
		action: "Tentar novamente",
	},
	FIN_SEM_PERMISSAO: {
		title: "Área do financeiro",
		message: "Seu perfil não tem acesso a esta tela.",
		action: "Voltar ao dashboard",
	},
} satisfies Record<string, FinanceFallback>;

export type FinanceFallbackState = keyof typeof FINANCE_FALLBACKS;

/** Troca os campos `{x}` da mensagem pelos valores reais. */
export function fillFallback(
	state: FinanceFallbackState,
	values: Record<string, string | number> = {},
): FinanceFallback {
	const base = FINANCE_FALLBACKS[state];
	const fill = (text: string) =>
		text.replace(/\{(\w+)\}/g, (match, key: string) =>
			key in values ? String(values[key]) : match,
		);
	return {
		title: base.title,
		message: fill(base.message),
		action: base.action,
	};
}
