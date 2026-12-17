export interface GoalBarProps {
	/** Realizado. */
	value: number;
	/** Meta. Sem meta, a barra não aparece. */
	goal: number;
	label: string;
	className?: string;
}

/**
 * Barra de meta (board `09-D-L.Palette-Finance`): verde na meta ou acima,
 * azul no ritmo (70% a 99%) e âmbar abaixo do ritmo. O percentual também é
 * texto, para não depender só da cor.
 */
export function GoalBar({ value, goal, label, className = "" }: GoalBarProps) {
	const pct = goal > 0 ? (value / goal) * 100 : 0;
	const width = Math.max(2, Math.min(100, pct));
	const color =
		pct >= 100
			? "bg-success-500"
			: pct >= 70
				? "bg-primary-500"
				: "bg-warning-500";
	return (
		<div
			role="progressbar"
			aria-label={label}
			aria-valuenow={Math.round(pct * 10) / 10}
			aria-valuemin={0}
			aria-valuemax={100}
			className={`h-2 w-full overflow-hidden rounded-full border border-line bg-canvas ${className}`}
		>
			<div
				className={`h-full rounded-full ${color}`}
				style={{ width: `${width}%` }}
			/>
		</div>
	);
}

/** `98.5` → `98,5%`. */
export function formatGoalPct(value: number, goal: number | null): string {
	if (!goal || goal <= 0) return "—";
	const pct = (value / goal) * 100;
	return `${pct.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
}
