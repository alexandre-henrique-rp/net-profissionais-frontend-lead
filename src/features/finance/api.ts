/**
 * Perfil Financeiro — cliente do contrato `doc/mvp/09-…` §7–§11 (ADR-011).
 *
 * Endpoints com `@Roles('FINANCEIRO', 'ADMIN')`. Nenhum componente chama
 * `fetch`: tudo passa por `apiFetch`/`apiDownload`.
 */
import {
	type QueryClient,
	queryOptions,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import type { PeriodSelection } from "#/features/dashboard/api";
import { leadQueryKey } from "#/features/pipeline/api";
import {
	ApiError,
	apiDownload,
	apiFetch,
	type DownloadedFile,
	saveDownloadedFile,
} from "#/lib/api";
import type {
	CommissionsMonth,
	DealBillingStatus,
	DealInvoices,
	FinanceDashboard,
	WonDealsPage,
} from "./data";

// --------------------------------------------------------------- chaves

export interface WonDealsFilters {
	status?: DealBillingStatus | "ALL";
	sellerId?: string;
	/** Mês do ganho (`AAAA-MM`). */
	month?: string;
	q?: string;
	page?: number;
	perPage?: number;
}

export const financeKeys = {
	all: ["finance"] as const,
	dashboard: (selection: PeriodSelection) =>
		[
			"finance",
			"dashboard",
			selection.period,
			selection.startDate,
			selection.endDate,
		] as const,
	deals: (filters: WonDealsFilters) => ["finance", "deals", filters] as const,
	invoices: (dealId: string) => ["finance", "invoices", dealId] as const,
	commissions: (month: string) => ["finance", "commissions", month] as const,
};

function periodQuery(selection: PeriodSelection) {
	return {
		period: selection.period,
		start_date: selection.period === "custom" ? selection.startDate : undefined,
		end_date: selection.period === "custom" ? selection.endDate : undefined,
	};
}

function dealsQuery(filters: WonDealsFilters) {
	return {
		status:
			filters.status && filters.status !== "ALL" ? filters.status : undefined,
		seller_id: filters.sellerId || undefined,
		month: filters.month || undefined,
		q: filters.q?.trim() || undefined,
		page: filters.page,
		per_page: filters.perPage,
	};
}

// --------------------------------------------------------------- leituras

export function financeDashboardQueryOptions(selection: PeriodSelection) {
	return queryOptions({
		queryKey: financeKeys.dashboard(selection),
		queryFn: () =>
			apiFetch<FinanceDashboard>("/dashboard/finance", {
				query: periodQuery(selection),
			}),
		retry: false,
	});
}

export function useFinanceDashboard(selection: PeriodSelection) {
	return useQuery(financeDashboardQueryOptions(selection));
}

export function wonDealsQueryOptions(filters: WonDealsFilters) {
	return queryOptions({
		queryKey: financeKeys.deals(filters),
		queryFn: () =>
			apiFetch<WonDealsPage>("/finance/deals", { query: dealsQuery(filters) }),
		retry: false,
	});
}

export function useWonDeals(filters: WonDealsFilters) {
	return useQuery(wonDealsQueryOptions(filters));
}

export function useDealInvoices(dealId: string | null, enabled = true) {
	return useQuery({
		queryKey: financeKeys.invoices(dealId ?? "none"),
		queryFn: () => apiFetch<DealInvoices>(`/finance/deals/${dealId}/invoices`),
		enabled: Boolean(dealId) && enabled,
		retry: false,
	});
}

export function commissionsQueryOptions(month: string) {
	return queryOptions({
		queryKey: financeKeys.commissions(month),
		queryFn: () =>
			apiFetch<CommissionsMonth>("/finance/commissions", { query: { month } }),
		retry: false,
	});
}

export function useCommissions(month: string) {
	return useQuery(commissionsQueryOptions(month));
}

// --------------------------------------------------------------- escritas

/** Toda escrita do Financeiro mexe em lista, dashboard, parcelas e comissões. */
function invalidateFinance(client: QueryClient, dealId?: string) {
	void client.invalidateQueries({ queryKey: financeKeys.all });
	if (dealId) {
		void client.invalidateQueries({ queryKey: leadQueryKey(dealId) });
	}
}

export interface InvoiceInput {
	id?: string;
	installment: number;
	invoice_number: string;
	issued_at: string;
	due_date: string;
	amount: number;
}

export interface SaveInvoicesInput {
	dealId: string;
	version: number;
	invoices: InvoiceInput[];
	notes?: string;
}

/** `PUT /finance/deals/:id/invoices` — cria e edita as parcelas em aberto. */
export function useSaveDealInvoices() {
	const client = useQueryClient();
	return useMutation({
		mutationFn: ({ dealId, ...body }: SaveInvoicesInput) =>
			apiFetch<DealInvoices>(`/finance/deals/${dealId}/invoices`, {
				method: "PUT",
				body,
			}),
		onSettled: (_data, _error, input) =>
			invalidateFinance(client, input.dealId),
	});
}

export interface PayInvoiceInput {
	dealId: string;
	invoiceId: string;
	paid_at: string;
	paid_amount: number;
	notes?: string;
}

/** `POST /finance/invoices/:id/pay`. */
export function usePayInvoice() {
	const client = useQueryClient();
	return useMutation({
		mutationFn: ({ dealId: _dealId, invoiceId, ...body }: PayInvoiceInput) =>
			apiFetch<DealInvoices>(`/finance/invoices/${invoiceId}/pay`, {
				method: "POST",
				body,
			}),
		onSettled: (_data, _error, input) =>
			invalidateFinance(client, input.dealId),
	});
}

export interface CancelInvoiceInput {
	dealId: string;
	invoiceId: string;
	reason: string;
}

/** `POST /finance/invoices/:id/cancel`. */
export function useCancelInvoice() {
	const client = useQueryClient();
	return useMutation({
		mutationFn: ({ dealId: _dealId, invoiceId, reason }: CancelInvoiceInput) =>
			apiFetch<DealInvoices>(`/finance/invoices/${invoiceId}/cancel`, {
				method: "POST",
				body: { reason },
			}),
		onSettled: (_data, _error, input) =>
			invalidateFinance(client, input.dealId),
	});
}

/** `PUT /finance/commission-settings` — percentual padrão (0% = sem comissão). */
export function useSaveDefaultRate() {
	const client = useQueryClient();
	return useMutation({
		mutationFn: (defaultRate: number) =>
			apiFetch<{ default_rate: number }>("/finance/commission-settings", {
				method: "PUT",
				body: { default_rate: defaultRate },
			}),
		onSettled: () => invalidateFinance(client),
	});
}

/** `PUT /finance/commissions/:userId/rate` — `null` volta ao padrão. */
export function useSaveSellerRate() {
	const client = useQueryClient();
	return useMutation({
		mutationFn: ({ userId, rate }: { userId: string; rate: number | null }) =>
			apiFetch<unknown>(`/finance/commissions/${userId}/rate`, {
				method: "PUT",
				body: { rate },
			}),
		onSettled: () => invalidateFinance(client),
	});
}

/** `PUT /finance/goals/team?month=` ou `/finance/goals/:userId?month=`. */
export function useSaveGoal() {
	const client = useQueryClient();
	return useMutation({
		mutationFn: ({
			userId,
			month,
			amount,
		}: {
			/** `undefined` = meta do time. */
			userId?: string;
			month: string;
			amount: number | null;
		}) =>
			apiFetch<unknown>(`/finance/goals/${userId ?? "team"}`, {
				method: "PUT",
				query: { month },
				body: { amount },
			}),
		onSettled: () => invalidateFinance(client),
	});
}

/** `POST /finance/commissions/:userId/payouts` — congela o mês (Q-078). */
export function useMarkCommissionPaid() {
	const client = useQueryClient();
	return useMutation({
		mutationFn: ({
			userId,
			month,
			paidAt,
		}: {
			userId: string;
			month: string;
			paidAt: string;
		}) =>
			apiFetch<unknown>(`/finance/commissions/${userId}/payouts`, {
				method: "POST",
				body: { month, paid_at: paidAt },
			}),
		onSettled: () => invalidateFinance(client),
	});
}

/** `DELETE /finance/commissions/:userId/payouts/:month` — desfaz o pagamento. */
export function useUndoCommissionPayout() {
	const client = useQueryClient();
	return useMutation({
		mutationFn: ({ userId, month }: { userId: string; month: string }) =>
			apiFetch<unknown>(`/finance/commissions/${userId}/payouts/${month}`, {
				method: "DELETE",
			}),
		onSettled: () => invalidateFinance(client),
	});
}

// --------------------------------------------------------------- exportação

export type FinanceExportFormat = "csv" | "pdf";

/** Exporta os ganhos pelos filtros da lista ou pelo período do dashboard. */
export function exportWonDeals(
	format: FinanceExportFormat,
	filters: WonDealsFilters,
	period?: PeriodSelection,
): Promise<DownloadedFile> {
	return apiDownload("/finance/deals/export", {
		query: {
			format,
			...dealsQuery({ ...filters, page: undefined, perPage: undefined }),
			...(period ? periodQuery(period) : {}),
		},
		fallbackFilename: `negocios-ganhos.${format}`,
	});
}

export async function downloadWonDeals(
	format: FinanceExportFormat,
	filters: WonDealsFilters,
	period?: PeriodSelection,
): Promise<void> {
	saveDownloadedFile(await exportWonDeals(format, filters, period));
}

// --------------------------------------------------------------- erros

/** Código de negócio do erro (`INVOICE_NUMBER_TAKEN`, `VERSION_CONFLICT`…). */
export function financeErrorCode(error: unknown): string | null {
	return error instanceof ApiError ? (error.code ?? null) : null;
}

export function financeErrorStatus(error: unknown): number | null {
	return error instanceof ApiError ? error.status : null;
}
