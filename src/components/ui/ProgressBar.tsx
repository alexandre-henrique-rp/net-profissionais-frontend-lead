export interface ProgressBarProps {
	/** Valor atual (subtarefas concluídas). */
	value: number;
	/** Total (subtarefas da tarefa). */
	max: number;
	/** Nome acessível da barra. */
	label?: string;
	className?: string;
}

/**
 * Barra de progresso das subtarefas — o mesmo sinal que aparece no card e no
 * drawer da tarefa.
 */
export function ProgressBar({
	value,
	max,
	label = "Progresso",
	className = "",
}: ProgressBarProps) {
	const percentual =
		max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;

	return (
		<div
			role="progressbar"
			aria-label={label}
			aria-valuenow={value}
			aria-valuemin={0}
			aria-valuemax={max}
			className={`h-1.5 w-full overflow-hidden rounded-full bg-line ${className}`}
		>
			<div
				className="h-full rounded-full bg-accent-500 transition-[width]"
				style={{ width: `${percentual}%` }}
			/>
		</div>
	);
}
