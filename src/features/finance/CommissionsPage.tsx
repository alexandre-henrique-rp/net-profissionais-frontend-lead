import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { PageHeader } from "#/components/layout/PageHeader";
import { Avatar } from "#/components/ui/Avatar";
import { Badge } from "#/components/ui/Badge";
import { Button } from "#/components/ui/Button";
import { Card } from "#/components/ui/Card";
import { ConfirmDialog } from "#/components/ui/ConfirmDialog";
import { DataTable } from "#/components/ui/DataTable";
import { TextInput } from "#/components/ui/Field";
import {
	financeErrorStatus,
	useCommissions,
	useSaveDefaultRate,
	useSaveGoal,
	useUndoCommissionPayout,
} from "./api";
import { MarkPaidDialog, RateDialog } from "./CommissionDialogs";
import { PayoutSeal } from "./DealParts";
import {
	type CommissionRow,
	type CommissionsMonth,
	fillFallback,
	formatBRL,
	formatMonthLabel,
	formatRate,
	parseMoney,
	parseRate,
	shiftMonth,
} from "./data";
import { FinanceFallbackCard } from "./FinanceFallbackCard";
import { formatGoalPct, GoalBar } from "./GoalBar";

export interface CommissionsPageProps {
	/** Mês em `AAAA-MM`. */
	month: string;
	onMonthChange: (month: string) => void;
}

/** F5 — Comissões & Metas do time (board `Tela 09-B-L`, doc 09 §11). */
export function CommissionsPage({
	month,
	onMonthChange,
}: CommissionsPageProps) {
	const commissions = useCommissions(month);
	const navigate = useNavigate();
	const [notice, setNotice] = useState("");
	const monthLabel = formatMonthLabel(month);

	return (
		<>
			<PageHeader
				eyebrow="🎯 COMISSÕES & METAS DO TIME"
				title="Comissões e metas"
				actions={
					<nav aria-label="Mês" className="flex items-center gap-1">
						<Button
							size="sm"
							variant="outline"
							aria-label="Mês anterior"
							onClick={() => onMonthChange(shiftMonth(month, -1))}
						>
							◀
						</Button>
						<span className="min-w-32 rounded-md border border-line-strong bg-surface px-3 py-2 text-center text-xs font-bold text-ink-strong">
							{monthLabel}
						</span>
						<Button
							size="sm"
							variant="outline"
							aria-label="Próximo mês"
							onClick={() => onMonthChange(shiftMonth(month, 1))}
						>
							▶
						</Button>
					</nav>
				}
			/>
			<p className="mb-4 text-[13px] text-ink-muted">
				Percentual de comissão, meta do time e meta de cada vendedor. 0% = sem
				comissão.
			</p>
			{notice ? (
				<output className="block mb-3 rounded-md bg-success-50 px-3 py-2 text-xs font-bold text-success-600">
					{notice}
				</output>
			) : null}

			{commissions.isPending ? (
				<Card className="p-8 text-center">
					<output className="block text-sm text-ink-muted">
						Carregando comissões e metas…
					</output>
				</Card>
			) : null}
			{commissions.isError ? (
				financeErrorStatus(commissions.error) === 403 ? (
					<FinanceFallbackCard
						state="FIN_SEM_PERMISSAO"
						tone="accent"
						onAction={() => void navigate({ to: "/dashboard" })}
					/>
				) : (
					<FinanceFallbackCard
						state="FIN_LISTA_ERRO"
						onAction={() => void commissions.refetch()}
					/>
				)
			) : null}
			{commissions.data ? (
				<CommissionsBody
					data={commissions.data}
					month={month}
					onNotice={setNotice}
				/>
			) : null}
		</>
	);
}

function CommissionsBody({
	data,
	month,
	onNotice,
}: {
	data: CommissionsMonth;
	month: string;
	onNotice: (message: string) => void;
}) {
	const [rateRow, setRateRow] = useState<CommissionRow | null>(null);
	const [paidRow, setPaidRow] = useState<CommissionRow | null>(null);
	const [undoRow, setUndoRow] = useState<CommissionRow | null>(null);
	const undo = useUndoCommissionPayout();
	const monthLabel = formatMonthLabel(month);

	return (
		<>
			<section className="grid gap-4 lg:grid-cols-2">
				<DefaultRateCard defaultRate={data.default_rate} onNotice={onNotice} />
				<TeamGoalCard
					month={month}
					goal={data.team_goal}
					achieved={data.totals.won_amount}
					onNotice={onNotice}
				/>
			</section>

			<Card className="mt-4 overflow-hidden">
				<DataTable
					ariaLabel={`Comissões e metas de ${monthLabel}`}
					rows={data.rows}
					rowKey={(row) => row.user.id}
					emptyLabel="Nenhum vendedor com negócio ganho ou meta neste mês."
					columns={[
						{
							key: "vendedor",
							header: "Vendedor",
							render: (row) => (
								<span className="flex items-center gap-2 text-xs font-semibold text-ink-strong">
									<Avatar name={row.user.name} size="sm" />
									{row.user.name}
								</span>
							),
						},
						{
							key: "percentual",
							header: "Percentual",
							render: (row) => (
								<span className="flex items-center gap-1">
									<Badge
										tone={row.rate_source === "DEFAULT" ? "neutral" : "accent"}
									>
										{row.rate_source === "DEFAULT" ? "Padrão" : "Próprio"} ·{" "}
										{formatRate(row.rate)}
									</Badge>
									<Button
										size="sm"
										variant="ghost"
										aria-label={`Editar percentual de ${row.user.name}`}
										onClick={() => setRateRow(row)}
									>
										✏
									</Button>
								</span>
							),
						},
						{
							key: "meta",
							header: "Meta do mês",
							render: (row) => (
								<GoalCell row={row} month={month} onNotice={onNotice} />
							),
						},
						{
							key: "realizado",
							header: "Realizado",
							render: (row) => (
								<span className="text-xs font-semibold text-ink">
									{formatBRL(row.won_amount)}
								</span>
							),
						},
						{
							key: "pct",
							header: "% da meta",
							render: (row) =>
								row.goal_amount ? (
									<span className="flex items-center gap-2">
										<GoalBar
											value={row.won_amount}
											goal={row.goal_amount}
											label={`Meta de ${row.user.name}`}
											className="w-16"
										/>
										<span className="text-[11px] font-bold text-ink">
											{formatGoalPct(row.won_amount, row.goal_amount)}
										</span>
									</span>
								) : (
									<span className="text-[11px] text-ink-subtle">—</span>
								),
						},
						{
							key: "comissao",
							header: "Comissão",
							render: (row) => (
								<span
									className={`text-xs font-bold ${row.commission_amount > 0 ? "text-ink-strong" : "text-ink-subtle"}`}
								>
									{formatBRL(row.commission_amount)}
								</span>
							),
						},
						{
							key: "acoes",
							header: "Pagamento",
							render: (row) => (
								<div className="grid gap-1">
									<span className="flex flex-wrap items-center gap-2">
										<PayoutSeal row={row} />
										{row.payout ? (
											<Button
												size="sm"
												variant="ghost"
												className="text-primary-500"
												onClick={() => setUndoRow(row)}
											>
												Desfazer
											</Button>
										) : row.commission_amount > 0 ? (
											<Button
												size="sm"
												variant="success"
												onClick={() => setPaidRow(row)}
											>
												✓ Marcar paga
											</Button>
										) : null}
									</span>
									{row.diverged && row.payout ? (
										<span
											aria-live="polite"
											data-state="FIN_COMISSAO_DIVERGENTE"
											className="text-[10px] font-semibold text-brand-ink"
										>
											{
												fillFallback("FIN_COMISSAO_DIVERGENTE", {
													vendedor: row.user.name,
													pago: formatBRL(row.payout.amount),
													mes: monthLabel.toLowerCase(),
													atual: formatBRL(row.commission_amount),
												}).message
											}
										</span>
									) : null}
								</div>
							),
						},
					]}
				/>
				<div className="grid gap-1 border-t border-line bg-canvas px-5 py-3 text-[11px] font-bold text-ink sm:grid-cols-4">
					<span className="text-ink-muted uppercase">Total dos vendedores</span>
					<span>Metas {formatBRL(data.totals.goal_amount)}</span>
					<span>Realizado {formatBRL(data.totals.won_amount)}</span>
					<span>
						Comissão {formatBRL(data.totals.commission_amount)} ·{" "}
						<span className="text-brand-ink">
							{formatBRL(data.totals.pending_amount)} pendente
						</span>
					</span>
				</div>
			</Card>

			<p className="mt-3 rounded-sm border border-info-200 bg-info-50 px-3 py-1.5 text-[11px] font-semibold text-info-700">
				💡 Marcar paga congela base, percentual e valor do mês. Mudança depois
				do pagamento aparece como divergência.
			</p>

			<RateDialog
				row={rateRow}
				month={month}
				defaultRate={data.default_rate}
				onClose={() => setRateRow(null)}
				onSaved={onNotice}
			/>
			<MarkPaidDialog
				row={paidRow}
				month={month}
				onClose={() => setPaidRow(null)}
				onSaved={onNotice}
			/>
			<ConfirmDialog
				open={Boolean(undoRow)}
				title="Desfazer o pagamento da comissão?"
				description={
					undoRow
						? `${undoRow.user.name} · ${monthLabel}: a comissão volta para pendente e deixa de estar congelada.`
						: undefined
				}
				confirmLabel="Desfazer pagamento"
				pending={undo.isPending}
				onClose={() => setUndoRow(null)}
				onConfirm={() => {
					if (!undoRow) return;
					undo.mutate(
						{ userId: undoRow.user.id, month },
						{
							onSuccess: () => {
								onNotice(`Pagamento de ${undoRow.user.name} desfeito.`);
								setUndoRow(null);
							},
						},
					);
				}}
			/>
		</>
	);
}

function DefaultRateCard({
	defaultRate,
	onNotice,
}: {
	defaultRate: number;
	onNotice: (message: string) => void;
}) {
	const save = useSaveDefaultRate();
	const [value, setValue] = useState(String(defaultRate).replace(".", ","));
	const [error, setError] = useState("");

	useEffect(() => {
		setValue(String(defaultRate).replace(".", ","));
	}, [defaultRate]);

	function submit(event: React.FormEvent) {
		event.preventDefault();
		const rate = parseRate(value);
		if (rate === null) {
			setError(fillFallback("FIN_PERCENTUAL_INVALIDO").message);
			return;
		}
		setError("");
		save.mutate(rate, {
			onSuccess: () => onNotice("Percentual padrão da corporação salvo."),
			onError: (failure) =>
				setError(
					failure instanceof Error
						? failure.message
						: "Não foi possível salvar o percentual.",
				),
		});
	}

	return (
		<Card className="p-5">
			<form onSubmit={submit} className="grid gap-3" noValidate>
				<label
					htmlFor="default-rate"
					className="text-[10px] font-bold tracking-wide text-ink-muted uppercase"
				>
					Percentual padrão da corporação
				</label>
				<div className="flex items-center gap-2">
					<TextInput
						id="default-rate"
						inputMode="decimal"
						className="max-w-28"
						value={value}
						invalid={Boolean(error)}
						onChange={(e) => {
							setValue(e.target.value);
							setError("");
						}}
					/>
					<span className="text-sm font-bold text-ink-muted">%</span>
					<Button type="submit" className="ml-auto" disabled={save.isPending}>
						💾 Salvar
					</Button>
				</div>
				{defaultRate === 0 ? (
					<p
						data-state="FIN_COMISSAO_ZERO"
						className="flex flex-wrap items-center gap-2 text-[11px] text-ink-muted"
					>
						<Badge tone="info">● Sem comissão (0%)</Badge>
						Os ganhos contam para a meta; nenhuma comissão é calculada.
					</p>
				) : null}
				{error ? (
					<p
						role="alert"
						data-state="FIN_PERCENTUAL_INVALIDO"
						className="text-[11px] font-semibold text-brand-600"
					>
						{error}
					</p>
				) : null}
			</form>
		</Card>
	);
}

function TeamGoalCard({
	month,
	goal,
	achieved,
	onNotice,
}: {
	month: string;
	goal: number | null;
	achieved: number;
	onNotice: (message: string) => void;
}) {
	const save = useSaveGoal();
	const [value, setValue] = useState(goal === null ? "" : goal.toFixed(2));
	const [error, setError] = useState("");
	const monthLabel = formatMonthLabel(month);

	useEffect(() => {
		setValue(goal === null ? "" : goal.toFixed(2));
	}, [goal]);

	function submit(event: React.FormEvent) {
		event.preventDefault();
		const amount = value.trim() ? parseMoney(value) : null;
		if (amount !== null && (Number.isNaN(amount) || amount < 0)) {
			setError("Informe a meta em reais, como 500000 ou 500.000,00.");
			return;
		}
		setError("");
		save.mutate(
			{ month, amount },
			{
				onSuccess: () => onNotice(`Meta do time de ${monthLabel} salva.`),
				onError: (failure) =>
					setError(
						failure instanceof Error
							? failure.message
							: "Não foi possível salvar a meta.",
					),
			},
		);
	}

	return (
		<Card className="p-5">
			<form onSubmit={submit} className="grid gap-3" noValidate>
				<label
					htmlFor="team-goal"
					className="text-[10px] font-bold tracking-wide text-ink-muted uppercase"
				>
					Meta do time · {monthLabel}
				</label>
				<div className="flex items-center gap-2">
					<TextInput
						id="team-goal"
						inputMode="decimal"
						className="max-w-48"
						placeholder="R$ 0,00"
						value={value}
						invalid={Boolean(error)}
						onChange={(e) => {
							setValue(e.target.value);
							setError("");
						}}
					/>
					<Button type="submit" className="ml-auto" disabled={save.isPending}>
						💾 Salvar
					</Button>
				</div>
				{goal === null ? (
					<output
						data-state="FIN_META_NAO_DEFINIDA"
						className="block text-[11px] font-semibold text-brand-ink"
					>
						{
							fillFallback("FIN_META_NAO_DEFINIDA", {
								mes: monthLabel.toLowerCase(),
							}).message
						}
					</output>
				) : (
					<>
						<p className="text-[11px] font-semibold text-ink">
							Realizado {formatBRL(achieved)} · {formatGoalPct(achieved, goal)}{" "}
							da meta do time
						</p>
						<GoalBar value={achieved} goal={goal} label="Meta do time" />
					</>
				)}
				{error ? (
					<p role="alert" className="text-[11px] font-semibold text-brand-600">
						{error}
					</p>
				) : null}
			</form>
		</Card>
	);
}

/** Meta do vendedor com edição na linha: Enter salva, Esc cancela. */
function GoalCell({
	row,
	month,
	onNotice,
}: {
	row: CommissionRow;
	month: string;
	onNotice: (message: string) => void;
}) {
	const save = useSaveGoal();
	const [editing, setEditing] = useState(false);
	const [value, setValue] = useState("");
	const [error, setError] = useState("");

	function start() {
		setValue(row.goal_amount === null ? "" : row.goal_amount.toFixed(2));
		setError("");
		setEditing(true);
	}

	function commit() {
		const amount = value.trim() ? parseMoney(value) : null;
		if (amount !== null && (Number.isNaN(amount) || amount < 0)) {
			setError("Valor inválido.");
			return;
		}
		save.mutate(
			{ userId: row.user.id, month, amount },
			{
				onSuccess: () => {
					setEditing(false);
					onNotice(`Meta de ${row.user.name} salva.`);
				},
				onError: (failure) =>
					setError(
						failure instanceof Error
							? failure.message
							: "Não foi possível salvar.",
					),
			},
		);
	}

	if (editing) {
		return (
			<span className="grid gap-1">
				<TextInput
					autoFocus
					inputMode="decimal"
					aria-label={`Meta de ${row.user.name}`}
					className="max-w-36"
					value={value}
					invalid={Boolean(error)}
					onChange={(e) => setValue(e.target.value)}
					onKeyDown={(event) => {
						if (event.key === "Enter") {
							event.preventDefault();
							commit();
						}
						if (event.key === "Escape") {
							event.stopPropagation();
							setEditing(false);
						}
					}}
				/>
				<span aria-live="polite" className="text-[10px] text-brand-600">
					{error}
				</span>
			</span>
		);
	}

	return row.goal_amount === null ? (
		<Button
			size="sm"
			variant="ghost"
			className="text-primary-500"
			onClick={start}
		>
			+ Definir meta
		</Button>
	) : (
		<span className="flex items-center gap-1 text-xs font-semibold text-ink">
			{formatBRL(row.goal_amount)}
			<Button
				size="sm"
				variant="ghost"
				aria-label={`Editar meta de ${row.user.name}`}
				onClick={start}
			>
				✏
			</Button>
		</span>
	);
}
