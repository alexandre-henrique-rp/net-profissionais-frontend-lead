import { Button } from "#/components/ui/Button";
import { Card } from "#/components/ui/Card";
import { type FinanceFallbackState, fillFallback, type SealTone } from "./data";

export interface FinanceFallbackCardProps {
	state: FinanceFallbackState;
	values?: Record<string, string | number>;
	/** Sem ação: o estado é só informativo. */
	onAction?: () => void;
	tone?: SealTone;
	/** `alert` para erro; `status` para vazio/aviso. */
	role?: "alert" | "status";
	className?: string;
}

const TONE_BAR: Record<SealTone, string> = {
	warning: "bg-warning-500",
	accent: "bg-accent-500",
	info: "bg-info-500",
	brand: "bg-brand-500",
	success: "bg-success-500",
};

/**
 * Estado de exceção do Financeiro (board `09-E-L.Fallbacks`): barra de
 * severidade, título, mensagem e uma ação de recuperação.
 */
export function FinanceFallbackCard({
	state,
	values,
	onAction,
	tone = "brand",
	role = "alert",
	className = "",
}: FinanceFallbackCardProps) {
	const text = fillFallback(state, values);
	return (
		<Card className={`p-5 ${className}`}>
			<div role={role} data-state={state} className="grid gap-2">
				<span
					aria-hidden="true"
					className={`h-1.5 w-24 rounded-full ${TONE_BAR[tone]}`}
				/>
				<p className="text-sm font-bold text-ink-strong">{text.title}</p>
				<p className="text-xs text-ink-muted">{text.message}</p>
				{onAction ? (
					<div>
						<Button size="sm" className="mt-1" onClick={onAction}>
							{text.action}
						</Button>
					</div>
				) : null}
			</div>
		</Card>
	);
}
