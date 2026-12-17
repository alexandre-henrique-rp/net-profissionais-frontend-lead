import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { PageHeader } from "#/components/layout/PageHeader";
import { Avatar } from "#/components/ui/Avatar";
import { Badge } from "#/components/ui/Badge";
import { Button } from "#/components/ui/Button";
import { Card } from "#/components/ui/Card";
import { DataTable } from "#/components/ui/DataTable";
import type { PeriodSelection } from "#/features/dashboard/api";
import { PeriodFilter } from "#/features/dashboard/PeriodFilter";
import {
	downloadWonDeals,
	type FinanceExportFormat,
	financeErrorStatus,
	useFinanceDashboard,
} from "./api";
import { DealActionButton, DealName, DealSeal, PayoutSeal } from "./DealParts";
import {
	type CommissionRow,
	type FinanceDashboard,
	formatBRL,
	formatDateBR,
	formatRate,
	type WonDeal,
} from "./data";
import { FinanceFallbackCard } from "./FinanceFallbackCard";
import { formatGoalPct, GoalBar } from "./GoalBar";

const DEFAULT_PERIOD: PeriodSelection = { period: "this_month" };

/** F1 — Dashboard Financeiro (board `Tela 02-D-L`, doc 09 §7). */
export function FinanceDashboardPage() {
	const [period, setPeriod] = useState<PeriodSelection>(DEFAULT_PERIOD);
	const [exportError, setExportError] = useState(false);
	const [exporting, setExporting] = useState<FinanceExportFormat | null>(null);
	const { data, isPending, isError, error, refetch } =
		useFinanceDashboard(period);
	const navigate = useNavigate();

	async function handleExport(format: FinanceExportFormat) {
		setExportError(false);
		setExporting(format);
		try {
			await downloadWonDeals(format, {}, period);
		} catch {
			setExportError(true);
		} finally {
			setExporting(null);
		}
	}

	return (
		<>
			<PageHeader
				eyebrow="💰 PAINEL FINANCEIRO DOS NEGÓCIOS GANHOS"
				title="Dashboard Financeiro"
				actions={
					<>
						<PeriodFilter value={period} onChange={setPeriod} />
						<Button
							size="sm"
							variant="outline"
							disabled={exporting !== null}
							onClick={() => void handleExport("csv")}
						>
							⬇ CSV
						</Button>
						<Button
							size="sm"
							disabled={exporting !== null}
							onClick={() => void handleExport("pdf")}
						>
							⬇ Exportar PDF
						</Button>
					</>
				}
			/>
			<p className="mb-5 text-[13px] text-ink-muted">
				Faturamento, recebimentos, comissões e metas dos negócios ganhos no
				período.
			</p>
			{exportError ? (
				<FinanceFallbackCard
					state="FIN_EXPORT_ERRO"
					className="mb-4"
					onAction={() => setExportError(false)}
				/>
			) : null}
			{isPending ? (
				<Card className="p-8 text-center">
					<output className="block text-sm text-ink-muted">
						Carregando o painel financeiro…
					</output>
				</Card>
			) : null}
			{isError ? (
				financeErrorStatus(error) === 403 ? (
					<FinanceFallbackCard
						state="FIN_SEM_PERMISSAO"
						tone="accent"
						onAction={() => void navigate({ to: "/dashboard" })}
					/>
				) : (
					<FinanceFallbackCard
						state="FIN_DASHBOARD_ERRO"
						onAction={() => void refetch()}
					/>
				)
			) : null}
			{data ? (
				<FinanceDashboardBody
					data={data}
					onOpenDeal={(deal) =>
						void navigate({ to: "/faturamento", search: { deal: deal.id } })
					}
				/>
			) : null}
		</>
	);
}

interface KpiProps {
	label: string;
	value: string;
	hint: string;
	bar: string;
	hintClassName: string;
}

function FinanceKpi({ label, value, hint, bar, hintClassName }: KpiProps) {
	return (
		<Card className="relative overflow-hidden p-5">
			<span
				aria-hidden="true"
				className={`absolute inset-y-0 left-0 w-1 ${bar}`}
			/>
			<p className="text-[10px] font-bold tracking-wide text-ink-muted uppercase">
				{label}
			</p>
			<p className="mt-2 text-2xl font-bold text-ink-strong">{value}</p>
			<p className={`mt-2 text-[11px] font-semibold ${hintClassName}`}>
				{hint}
			</p>
		</Card>
	);
}

function FinanceDashboardBody({
	data,
	onOpenDeal,
}: {
	data: FinanceDashboard;
	onOpenDeal: (deal: WonDeal) => void;
}) {
	const { kpis, team_goal: teamGoal, sellers, commissions } = data;
	const sellersGoal = sellers.reduce(
		(sum, row) => sum + (row.goal_amount ?? 0),
		0,
	);
	const goalAmount = teamGoal.amount ?? sellersGoal;
	const noCommission =
		data.default_rate === 0 && sellers.every((row) => row.rate === 0);
	const parcialHint =
		kpis.partial_count > 0 ? ` · ${kpis.partial_count} parcial` : "";

	return (
		<>
			<section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
				<FinanceKpi
					label="Receita ganha"
					value={formatBRL(kpis.won_amount)}
					hint={`✓ ${kpis.won_count} negócios ganhos no período`}
					bar="bg-success-500"
					hintClassName="text-success-600"
				/>
				<FinanceKpi
					label="A faturar"
					value={formatBRL(kpis.to_bill_amount)}
					hint={`⏳ ${kpis.to_bill_without_invoice} sem NF${parcialHint}`}
					bar="bg-warning-500"
					hintClassName="text-brand-ink"
				/>
				<FinanceKpi
					label="A receber"
					value={formatBRL(kpis.receivable_amount)}
					hint={`⚠ ${kpis.overdue_installments} parcelas vencidas`}
					bar="bg-brand-500"
					hintClassName="text-brand-600"
				/>
				<FinanceKpi
					label="Recebido no período"
					value={formatBRL(kpis.received_amount)}
					hint={`💵 ${kpis.received_installments} parcelas pagas`}
					bar="bg-info-500"
					hintClassName="text-info-700"
				/>
			</section>

			<section className="mt-4 grid gap-4 lg:grid-cols-12">
				<Card className="p-5 lg:col-span-7">
					<h2 className="text-xs font-bold tracking-wide text-ink-strong uppercase">
						🎯 Meta do período · {data.period.label}
					</h2>
					{teamGoal.amount === null ? (
						<output
							data-state="FIN_META_NAO_DEFINIDA"
							className="block mt-2 rounded-md border border-warning-200 bg-warning-50 px-3 py-2 text-[11px] font-semibold text-brand-ink"
						>
							Meta do time não definida
							{sellersGoal > 0
								? ` — usando a soma das metas dos vendedores (${formatBRL(sellersGoal)}).`
								: "."}
						</output>
					) : null}
					<div className="mt-3 flex items-center justify-between gap-3 text-xs">
						<span className="font-semibold text-ink">
							Time: {formatBRL(teamGoal.achieved)} de{" "}
							{goalAmount > 0 ? formatBRL(goalAmount) : "—"}
						</span>
						<span className="font-bold text-success-600">
							{formatGoalPct(teamGoal.achieved, goalAmount)}
						</span>
					</div>
					{goalAmount > 0 ? (
						<GoalBar
							value={teamGoal.achieved}
							goal={goalAmount}
							label="Meta do time"
							className="mt-2"
						/>
					) : null}
					<ul className="mt-4 grid gap-3">
						{sellers.map((row) => (
							<SellerGoalLine key={row.user.id} row={row} />
						))}
					</ul>
					<div className="mt-4 text-right">
						<Link
							to="/comissoes"
							className="text-[11px] font-bold text-primary-500 hover:underline"
						>
							Definir metas →
						</Link>
					</div>
				</Card>

				<Card className="p-5 lg:col-span-5">
					<h2 className="text-xs font-bold tracking-wide text-ink-strong uppercase">
						💸 Comissões do período
					</h2>
					{noCommission ? (
						<div
							data-state="FIN_COMISSAO_ZERO"
							aria-live="polite"
							className="mt-3"
						>
							<Badge tone="info">● Sem comissão (0%)</Badge>
							<p className="mt-2 text-[11px] text-ink-muted">
								Os ganhos continuam contando para a meta.
							</p>
						</div>
					) : (
						<p className="mt-2 text-xs font-semibold text-ink">
							{formatBRL(commissions.pending_amount)} a pagar ·{" "}
							{commissions.pending_count} pendente
							{commissions.pending_count === 1 ? "" : "s"}
						</p>
					)}
					<ul className="mt-4 grid gap-3">
						{sellers.map((row) => (
							<SellerCommissionLine key={row.user.id} row={row} />
						))}
					</ul>
					<div className="mt-4 text-right">
						<Link
							to="/comissoes"
							className="text-[11px] font-bold text-primary-500 hover:underline"
						>
							Ver comissões →
						</Link>
					</div>
				</Card>
			</section>

			<Card className="mt-4 overflow-hidden">
				<div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
					<h2 className="text-xs font-bold tracking-wide text-ink-strong uppercase">
						🧾 Ganhos recentes para faturar
					</h2>
					<Link
						to="/faturamento"
						className="text-[11px] font-bold text-primary-500 hover:underline"
					>
						Ver todos →
					</Link>
				</div>
				{data.recent.length === 0 ? (
					<FinanceFallbackCard
						state="FIN_SEM_GANHOS"
						values={{ periodo: data.period.label }}
						tone="info"
						role="status"
						className="m-4 shadow-none"
					/>
				) : (
					<DataTable
						ariaLabel="Ganhos recentes para faturar"
						rows={data.recent}
						rowKey={(deal) => deal.id}
						columns={[
							{
								key: "empresa",
								header: "Empresa / CNPJ",
								render: (deal) => <DealName deal={deal} />,
							},
							{
								key: "vendedor",
								header: "Vendedor",
								render: (deal) => (
									<span className="text-xs text-ink">
										{deal.seller?.name ?? "Sem vendedor"}
									</span>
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
								key: "status",
								header: "Status",
								render: (deal) => <DealSeal deal={deal} />,
							},
							{
								key: "acoes",
								header: "Ação",
								render: (deal) => (
									<DealActionButton deal={deal} onOpen={onOpenDeal} />
								),
							},
						]}
					/>
				)}
			</Card>
		</>
	);
}

function SellerGoalLine({ row }: { row: CommissionRow }) {
	return (
		<li className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 sm:grid-cols-[auto_minmax(0,1fr)_160px_44px]">
			<Avatar name={row.user.name} size="sm" />
			<div className="min-w-0">
				<p className="truncate text-xs font-semibold text-ink-strong">
					{row.user.name}
				</p>
				<p className="text-[10px] text-ink-muted">
					{formatBRL(row.won_amount)}
					{row.goal_amount
						? ` / ${formatBRL(row.goal_amount)}`
						: " · sem meta definida"}
				</p>
			</div>
			{row.goal_amount ? (
				<GoalBar
					value={row.won_amount}
					goal={row.goal_amount}
					label={`Meta de ${row.user.name}`}
					className="hidden sm:block"
				/>
			) : (
				<span className="hidden sm:block" />
			)}
			<span className="text-right text-[11px] font-bold text-ink">
				{formatGoalPct(row.won_amount, row.goal_amount)}
			</span>
		</li>
	);
}

function SellerCommissionLine({ row }: { row: CommissionRow }) {
	return (
		<li className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
			<Avatar name={row.user.name} size="sm" />
			<div className="min-w-0">
				<p className="truncate text-xs font-semibold text-ink-strong">
					{row.user.name}
				</p>
				<p className="text-[10px] text-ink-muted">
					{formatRate(row.rate)} · {formatBRL(row.commission_amount)}
				</p>
			</div>
			<PayoutSeal row={row} />
		</li>
	);
}
