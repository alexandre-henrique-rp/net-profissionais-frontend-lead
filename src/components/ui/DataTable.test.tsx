import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DataTable, type TableColumn } from "./DataTable";

interface RowItem {
	id: string;
	name: string;
	status: string;
}

const COLUMNS: TableColumn<RowItem>[] = [
	{
		key: "nome",
		header: "Nome",
		render: (row) => <span>{row.name}</span>,
	},
	{
		key: "status",
		header: "Status",
		render: (row) => <span>{row.status}</span>,
	},
	{
		key: "acoes",
		header: "Ações",
		isAction: true,
		render: () => <button type="button">Abrir</button>,
	},
];

describe("DataTable", () => {
	it("expõe região rolável acessível e marca rótulos para o modo card mobile", () => {
		const { container } = render(
			<DataTable
				ariaLabel="Lista de itens"
				columns={COLUMNS}
				rows={[{ id: "1", name: "Empresa Alpha", status: "Ativo" }]}
				rowKey={(row) => row.id}
			/>,
		);

		const region = screen.getByRole("region", { name: "Lista de itens" });
		expect(region).toHaveAttribute("tabindex", "0");
		expect(region).toHaveClass("responsive-table-wrapper");

		const cells = container.querySelectorAll("tbody td");
		expect(cells).toHaveLength(3);
		expect(cells[0]).toHaveAttribute("data-label", "Nome");
		expect(cells[0]).not.toHaveAttribute("data-actions");
		expect(cells[1]).toHaveAttribute("data-label", "Status");
		expect(cells[2]).toHaveAttribute("data-label", "Ações");
		expect(cells[2]).toHaveAttribute("data-actions", "true");
	});
});
