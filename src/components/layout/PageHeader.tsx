import type { ReactNode } from "react";
import { Badge } from "../ui/Badge";

export interface PageHeaderProps {
	/** Emblema do módulo, como "📈 MONITORAMENTO & BI COMERCIAL". */
	eyebrow?: string;
	title: string;
	/** Ações à direita (filtro de período, exportação…). */
	actions?: ReactNode;
}

/**
 * Cabeçalho de página — o bloco que se repete nas quatro telas do MVP:
 * emblema, título e ações à direita.
 */
export function PageHeader({ eyebrow, title, actions }: PageHeaderProps) {
	return (
		<div className="mb-4 grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-start md:gap-4">
			<div className="min-w-0">
				{eyebrow ? <Badge tone="brand">{eyebrow}</Badge> : null}
				<h1 className="mt-2 text-lg leading-tight font-normal text-ink-strong sm:text-xl">
					{title}
				</h1>
			</div>
			{actions ? (
				<div className="flex w-full flex-wrap items-center gap-2 md:w-auto md:justify-end">
					{actions}
				</div>
			) : null}
		</div>
	);
}
