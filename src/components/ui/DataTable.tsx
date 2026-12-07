import type { ReactNode } from "react";

export interface TableColumn<T> {
	key: string;
	header: string;
	render: (row: T) => ReactNode;
	className?: string;
	/** Marca coluna de ação para receber estilo específico no modo card mobile. */
	isAction?: boolean;
}

export interface DataTableProps<T> {
	columns: TableColumn<T>[];
	rows: T[];
	rowKey: (row: T) => string;
	emptyLabel?: string;
	rowClassName?: (row: T) => string;
	ariaLabel?: string;
}

/** Tabela do Penpot: cabeçalho cinza-claro, linhas brancas com divisória e cards em containers estreitos. */
export function DataTable<T>({
	columns,
	rows,
	rowKey,
	emptyLabel = "Nada por aqui.",
	rowClassName,
	ariaLabel = "Tabela de dados",
}: DataTableProps<T>) {
	return (
		<section
			// biome-ignore lint/a11y/noNoninteractiveTabindex: região rolável por teclado para tabelas e cards largos
			tabIndex={0}
			aria-label={ariaLabel}
			className="responsive-table-wrapper"
		>
			<table className="w-full border-collapse text-left">
				<thead>
					<tr className="border-b border-line bg-canvas">
						{columns.map((column) => (
							<th
								key={column.key}
								className={`px-4 py-3 text-[11px] font-bold tracking-wide text-ink-muted uppercase sm:px-5 ${column.className ?? ""}`}
							>
								{column.header}
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					{rows.length === 0 ? (
						<tr>
							<td
								colSpan={columns.length}
								className="px-5 py-10 text-center text-[12px] text-ink-subtle"
							>
								{emptyLabel}
							</td>
						</tr>
					) : (
						rows.map((row) => (
							<tr
								key={rowKey(row)}
								className={`border-b border-line last:border-b-0 hover:bg-canvas/60 ${rowClassName?.(row) ?? ""}`}
							>
								{columns.map((column) => {
									const isAction =
										column.isAction ||
										column.key === "acoes" ||
										column.key === "abrir";

									return (
										<td
											key={column.key}
											data-label={column.header}
											data-actions={isAction ? "true" : undefined}
											className={`px-4 py-3.5 align-middle sm:px-5 sm:py-4 ${column.className ?? ""}`}
										>
											{column.render(row)}
										</td>
									);
								})}
							</tr>
						))
					)}
				</tbody>
			</table>
		</section>
	);
}
