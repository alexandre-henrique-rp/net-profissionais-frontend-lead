import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { PageHeader } from "#/components/layout/PageHeader";
import { Avatar } from "#/components/ui/Avatar";
import { Button } from "#/components/ui/Button";
import { Card } from "#/components/ui/Card";
import { DataTable } from "#/components/ui/DataTable";
import { LeadDrawer } from "#/features/leads/LeadDrawer";
import type { TermosComerciais } from "#/features/pipeline/data";
import {
	downloadWonDeals,
	type FinanceExportFormat,
	financeErrorStatus,
	useWonDeals,
	type WonDealsFilters,
} from "./api";
import { DealActionButton, DealName, DealSeal } from "./DealParts";
import { DealTermsDialog } from "./DealTermsDialog";
import {
	DEAL_TABS,
	type DealBillingStatus,
	dealBillingStatusOf,
	formatBRL,
	formatDateBR,
	formatMonthLabel,
	formatRate,
	type WonDeal,
} from "./data";
import { FinanceFallbackCard } from "./FinanceFallbackCard";

export interface WonDealsSearch {
	status: DealBillingStatus | "ALL";
	seller?: string;
	month?: string;
	q?: string;
	page: number;
	/** Negócio com a gaveta aberta. */
	deal?: string;
}

export interface WonDealsPageProps {
	search: WonDealsSearch;
	onSearchChange: (patch: Partial<WonDealsSearch>) => void;
}

const PER_PAGE = 20;

/** F2 — Negócios Ganhos & Faturamento (board `Tela 09-A-L`, doc 09 §8). */
export function WonDealsPage({ search, onSearchChange }: WonDealsPageProps) {
	const [query, setQuery] = useState(search.q ?? "");
	const [terms, setTerms] = useState<TermosComerciais | null>(null);
	const [notice, setNotice] = useState("");
	const [exportError, setExportError] = useState(false);
	const navigate = useNavigate();
	const filters: WonDealsFilters = {
		status: search.status,
		sellerId: search.seller,
		month: search.month,
		q: search.q,
		page: search.page,
		perPage: PER_PAGE,
	};
	const deals = useWonDeals(filters);

	// A busca vai para a URL depois de uma pausa na digitação.
	useEffect(() => {
		const timer = window.setTimeout(() => {
			if ((search.q ?? "") !== query) {
				onSearchChange({ q: query || undefined, page: 1 });
			}
		}, 350);
		return () => window.clearTimeout(timer);
	}, [query, search.q, onSearchChange]);

	const data = deals.data;
	const totalPages = data
		? Math.max(1, Math.ceil(data.meta.total / PER_PAGE))
		: 1;

	async function handleExport(format: FinanceExportFormat) {
		setExportError(false);
		try {
			await downloadWonDeals(format, filters);
		} catch {
			setExportError(true);
		}
	}

	function openDeal(deal: WonDeal) {
		onSearchChange({ deal: deal.id });
	}

	return (
		<>
			<PageHeader
				eyebrow="🧾 NEGÓCIOS GANHOS & FATURAMENTO"
				title="Negócios ganhos da corporação"
				actions={
					<>
						<Button
							size="sm"
							variant="outline"
							onClick={() => void handleExport("csv")}
						>
							⬇ CSV
						</Button>
						<Button size="sm" onClick={() => void handleExport("pdf")}>
							⬇ Exportar PDF
						</Button>
					</>
				}
			/>
			<p className="mb-3 rounded-sm border border-info-200 bg-info-50 px-3 py-1.5 text-[11px] font-semibold text-info-700">
				💡 Clique no nome da empresa para abrir a ficha completa com o
				faturamento. A ação de cada linha muda conforme o status.
			</p>

			{exportError ? (
				<FinanceFallbackCard
					state="FIN_EXPORT_ERRO"
					className="mb-3"
					onAction={() => setExportError(false)}
				/>
			) : null}
			{notice ? (
				<output className="block mb-3 rounded-md bg-success-50 px-3 py-2 text-xs font-bold text-success-600">
					{notice}
				</output>
			) : null}

			<Card className="mb-4 flex flex-col gap-3 p-3 lg:flex-row lg:items-center lg:justify-between">
				<div
					role="tablist"
					aria-label="Status do faturamento"
					className="flex flex-wrap gap-1.5"
				>
					{DEAL_TABS.map((tab) => {
						const active = search.status === tab.value;
						const count = data?.counts[tab.value];
						return (
							<button
								key={tab.value}
								type="button"
								role="tab"
								aria-selected={active}
								onClick={() => onSearchChange({ status: tab.value, page: 1 })}
								className={`h-8 rounded-sm px-3 text-[11px] font-semibold focus-visible:outline-2 focus-visible:outline-accent-500 ${
									active
										? "border border-accent-200 bg-accent-50 font-bold text-accent-500"
										: "text-ink hover:bg-canvas"
								}`}
							>
								{tab.label}
								{typeof count === "number" ? ` ${count}` : ""}
							</button>
						);
					})}
				</div>
				<div className="grid gap-2 sm:grid-cols-3 lg:flex">
					<label className="sr-only" htmlFor="won-seller">
						Vendedor
					</label>
					<select
						id="won-seller"
						value={search.seller ?? ""}
						onChange={(e) =>
							onSearchChange({ seller: e.target.value || undefined, page: 1 })
						}
						className="h-9 rounded-md border border-line-strong bg-canvas px-2 text-xs font-semibold"
					>
						<option value="">Vendedor: todos</option>
						{(data?.sellers ?? []).map((seller) => (
							<option key={seller.id} value={seller.id}>
								{seller.name}
							</option>
						))}
					</select>
					<label className="sr-only" htmlFor="won-month">
						Ganho em (mês)
					</label>
					<input
						id="won-month"
						type="month"
						value={search.month ?? ""}
						onChange={(e) =>
							onSearchChange({ month: e.target.value || undefined, page: 1 })
						}
						className="h-9 rounded-md border border-line-strong bg-canvas px-2 text-xs"
					/>
					<label className="sr-only" htmlFor="won-q">
						Buscar empresa, CNPJ ou NF
					</label>
					<input
						id="won-q"
						type="search"
						value={query}
						onChange={(e) => setQuery(e.target.value)}
						placeholder="🔍 Empresa, CNPJ ou NF"
						className="h-9 rounded-md border border-line-strong bg-canvas px-3 text-xs"
					/>
				</div>
			</Card>

			{deals.isPending ? (
				<Card className="p-8 text-center">
					<output className="block text-sm text-ink-muted">
						Carregando os negócios ganhos…
					</output>
				</Card>
			) : null}

			{deals.isError ? (
				financeErrorStatus(deals.error) === 403 ? (
					<FinanceFallbackCard
						state="FIN_SEM_PERMISSAO"
						tone="accent"
						onAction={() => void navigate({ to: "/dashboard" })}
					/>
				) : (
					<FinanceFallbackCard
						state="FIN_LISTA_ERRO"
						onAction={() => void deals.refetch()}
					/>
				)
			) : null}

			{data && data.items.length === 0 ? (
				<FinanceFallbackCard
					state="FIN_SEM_GANHOS"
					values={{
						periodo: search.month
							? formatMonthLabel(search.month).toLowerCase()
							: "este período",
					}}
					tone="info"
					role="status"
					onAction={() =>
						onSearchChange({ month: undefined, status: "ALL", page: 1 })
					}
				/>
			) : null}

			{data && data.items.length > 0 ? (
				<Card className="overflow-hidden">
					<DataTable
						ariaLabel="Negócios ganhos"
						rows={data.items}
						rowKey={(deal) => deal.id}
						rowClassName={(deal) =>
							dealBillingStatusOf(deal) === "VENCIDO" ? "bg-brand-50/40" : ""
						}
						columns={[
							{
								key: "empresa",
								header: "Empresa / CNPJ",
								render: (deal) => <DealName deal={deal} onOpen={openDeal} />,
							},
							{
								key: "vendedor",
								header: "Vendedor",
								render: (deal) =>
									deal.seller ? (
										<span className="flex items-center gap-2 text-xs text-ink">
											<Avatar name={deal.seller.name} size="xs" />
											{deal.seller.name}
										</span>
									) : (
										<span className="text-xs text-ink-subtle">—</span>
									),
							},
							{
								key: "ganho",
								header: "Ganho em",
								render: (deal) => (
									<span className="text-xs text-ink">
										{formatDateBR(deal.won_at)}
									</span>
								),
							},
							{
								key: "valor",
								header: "Valor",
								render: (deal) => (
									<span className="text-xs font-bold text-ink-strong">
										{formatBRL(deal.ticket_value)}
									</span>
								),
							},
							{
								key: "parcelas",
								header: "Parcelas",
								render: (deal) => (
									<span className="text-xs text-ink">
										{deal.invoices_total > 0
											? `${deal.invoices_paid}/${deal.invoices_total} pagas`
											: "—"}
									</span>
								),
							},
							{
								key: "vencimento",
								header: "Próx. venc.",
								render: (deal) => (
									<span
										className={`text-xs ${dealBillingStatusOf(deal) === "VENCIDO" ? "font-bold text-brand-600" : "text-ink"}`}
									>
										{formatDateBR(deal.next_due_date)}
									</span>
								),
							},
							{
								key: "status",
								header: "Status",
								render: (deal) => <DealSeal deal={deal} />,
							},
							{
								key: "comissao",
								header: "Comissão",
								render: (deal) => (
									<span
										className={`text-xs ${deal.commission.rate === 0 ? "text-ink-subtle" : "text-ink"}`}
									>
										{formatBRL(deal.commission.amount)} (
										{formatRate(deal.commission.rate)})
									</span>
								),
							},
							{
								key: "acoes",
								header: "Ação",
								render: (deal) => (
									<DealActionButton deal={deal} onOpen={openDeal} />
								),
							},
						]}
					/>
					<div className="flex flex-col gap-3 border-t border-line px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
						<p className="text-[11px] font-bold text-ink">
							{data.meta.total} negócios · {formatBRL(data.totals.won_amount)}{" "}
							ganhos · {formatBRL(data.totals.received_amount)} recebidos
						</p>
						<nav aria-label="Paginação" className="flex items-center gap-1">
							<Button
								size="sm"
								variant="outline"
								aria-label="Página anterior"
								disabled={search.page <= 1}
								onClick={() => onSearchChange({ page: search.page - 1 })}
							>
								◀
							</Button>
							<span className="px-2 text-[11px] font-bold text-ink">
								{search.page} / {totalPages}
							</span>
							<Button
								size="sm"
								variant="outline"
								aria-label="Próxima página"
								disabled={search.page >= totalPages}
								onClick={() => onSearchChange({ page: search.page + 1 })}
							>
								▶
							</Button>
						</nav>
					</div>
				</Card>
			) : null}

			<LeadDrawer
				leadId={search.deal ?? null}
				onClose={() => onSearchChange({ deal: undefined })}
				onEditTerms={setTerms}
				onMarkLost={() => {}}
				onUnlinked={() => {}}
			/>
			<DealTermsDialog
				target={terms}
				onClose={() => setTerms(null)}
				onSaved={setNotice}
			/>
		</>
	);
}
