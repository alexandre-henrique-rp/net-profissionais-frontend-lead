import { useEffect, useState } from "react";
import { Button } from "#/components/ui/Button";
import { Dialog } from "#/components/ui/Dialog";
import { Field, TextInput } from "#/components/ui/Field";
import { useMarkCommissionPaid, useSaveSellerRate } from "./api";
import {
	type CommissionRow,
	fillFallback,
	formatBRL,
	formatMonthLabel,
	formatRate,
	parseRate,
	todayISO,
} from "./data";

export interface RateDialogProps {
	row: CommissionRow | null;
	month: string;
	defaultRate: number;
	onClose: () => void;
	onSaved: (message: string) => void;
}

/**
 * Percentual do vendedor (popover do board `09-D-L.Palette-Finance`): usar o
 * padrão da corporação ou um percentual próprio (ASM-174).
 */
export function RateDialog({
	row,
	month,
	defaultRate,
	onClose,
	onSaved,
}: RateDialogProps) {
	const save = useSaveSellerRate();
	const [useDefault, setUseDefault] = useState(true);
	const [rate, setRate] = useState("");
	const [error, setError] = useState("");

	useEffect(() => {
		if (!row) return;
		setUseDefault(row.rate_source === "DEFAULT");
		setRate(String(row.rate).replace(".", ","));
		setError("");
	}, [row]);

	function submit(event: React.FormEvent) {
		event.preventDefault();
		if (!row) return;
		const value = useDefault ? null : parseRate(rate);
		if (!useDefault && value === null) {
			setError(fillFallback("FIN_PERCENTUAL_INVALIDO").message);
			return;
		}
		save.mutate(
			{ userId: row.user.id, rate: value },
			{
				onSuccess: () => {
					onSaved(`Percentual de ${row.user.name} atualizado.`);
					onClose();
				},
				onError: (failure) =>
					setError(
						failure instanceof Error
							? failure.message
							: "Não foi possível salvar o percentual.",
					),
			},
		);
	}

	const alreadyPaid = fillFallback("FIN_COMISSAO_JA_PAGA", {
		mes: formatMonthLabel(month).toLowerCase(),
		vendedor: row?.user.name ?? "",
	});

	return (
		<Dialog
			open={Boolean(row)}
			title="Percentual de comissão"
			description={row?.user.name}
			onClose={onClose}
		>
			<form onSubmit={submit} className="grid gap-4" noValidate>
				<fieldset className="grid gap-3">
					<legend className="sr-only">Origem do percentual</legend>
					<label className="flex items-center gap-2 text-sm text-ink">
						<input
							type="radio"
							name="rate-source"
							checked={useDefault}
							onChange={() => setUseDefault(true)}
						/>
						Usar o padrão da corporação ({formatRate(defaultRate)})
					</label>
					<label className="flex items-center gap-2 text-sm font-semibold text-ink-strong">
						<input
							type="radio"
							name="rate-source"
							checked={!useDefault}
							onChange={() => setUseDefault(false)}
						/>
						Percentual próprio
					</label>
				</fieldset>
				{useDefault ? null : (
					<Field label="Percentual próprio (%)" hint="0 a 100, até duas casas.">
						<TextInput
							inputMode="decimal"
							value={rate}
							invalid={Boolean(error)}
							onChange={(e) => {
								setRate(e.target.value);
								setError("");
							}}
						/>
					</Field>
				)}
				{row?.payout ? (
					<output
						data-state="FIN_COMISSAO_JA_PAGA"
						className="block rounded-md border border-accent-200 bg-accent-50 px-3 py-2 text-[11px] font-semibold text-accent-500"
					>
						{alreadyPaid.message}
					</output>
				) : null}
				{error ? (
					<p
						role="alert"
						data-state="FIN_PERCENTUAL_INVALIDO"
						className="rounded-md border border-brand-500 bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-600"
					>
						{error}
					</p>
				) : null}
				<div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">
					<Button variant="outline" onClick={onClose}>
						Cancelar
					</Button>
					<Button type="submit" disabled={save.isPending}>
						Aplicar
					</Button>
				</div>
			</form>
		</Dialog>
	);
}

export interface MarkPaidDialogProps {
	row: CommissionRow | null;
	month: string;
	onClose: () => void;
	onSaved: (message: string) => void;
}

/** F5-C — Marcar comissão como paga: congela base, percentual e valor (Q-078). */
export function MarkPaidDialog({
	row,
	month,
	onClose,
	onSaved,
}: MarkPaidDialogProps) {
	const mark = useMarkCommissionPaid();
	const [paidAt, setPaidAt] = useState(todayISO());
	const [error, setError] = useState("");

	useEffect(() => {
		if (!row) return;
		setPaidAt(todayISO());
		setError("");
	}, [row]);

	function submit(event: React.FormEvent) {
		event.preventDefault();
		if (!row) return;
		if (!paidAt) {
			setError("Informe a data do pagamento.");
			return;
		}
		mark.mutate(
			{ userId: row.user.id, month, paidAt },
			{
				onSuccess: () => {
					onSaved(`Comissão de ${row.user.name} marcada como paga.`);
					onClose();
				},
				onError: (failure) =>
					setError(
						failure instanceof Error
							? failure.message
							: "Não foi possível marcar a comissão.",
					),
			},
		);
	}

	return (
		<Dialog
			open={Boolean(row)}
			title="✓ Marcar comissão como paga"
			description={
				row ? `${row.user.name} · ${formatMonthLabel(month)}` : undefined
			}
			onClose={onClose}
		>
			{row ? (
				<form onSubmit={submit} className="grid gap-4" noValidate>
					<dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 text-xs">
						<dt className="text-ink-muted">Base (negócios ganhos)</dt>
						<dd className="font-semibold text-ink-strong">
							{formatBRL(row.won_amount)}
						</dd>
						<dt className="text-ink-muted">Percentual</dt>
						<dd className="font-semibold text-ink-strong">
							{formatRate(row.rate)} (
							{row.rate_source === "DEFAULT" ? "padrão" : "próprio"})
						</dd>
						<dt className="text-ink-muted">Comissão</dt>
						<dd className="font-bold text-ink-strong">
							{formatBRL(row.commission_amount)}
						</dd>
					</dl>
					<Field label="Data do pagamento *">
						<TextInput
							type="date"
							value={paidAt}
							onChange={(e) => setPaidAt(e.target.value)}
						/>
					</Field>
					<p className="text-[11px] text-ink-muted">
						ℹ Os valores ficam congelados. Mudanças depois deste pagamento
						aparecem como divergência.
					</p>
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
						<Button variant="success" type="submit" disabled={mark.isPending}>
							✓ Marcar como paga
						</Button>
					</div>
				</form>
			) : null}
		</Dialog>
	);
}
