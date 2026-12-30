import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	chaveMarcadoresRecentes,
	corTextoEtiqueta,
	type TaskLabelItem,
} from "./data";
import { TaskLabelPicker, type TaskLabelPickerProps } from "./TaskLabelPicker";

const ETIQUETAS: TaskLabelItem[] = [
	{ id: "lbl-1", name: "já-pode-fazer", color_hex: "#d99b0e" },
	{ id: "lbl-2", name: "tem-detalhes-nos-comentarios", color_hex: "#8b5cf6" },
	{ id: "lbl-3", name: "cancelado-no-datacenter", color_hex: "#dc2626" },
	{ id: "lbl-4", name: "Revisão Urgente", color_hex: "#2563eb" },
];

function montar(overrides: Partial<TaskLabelPickerProps> = {}) {
	const props: TaskLabelPickerProps = {
		pageLabels: ETIQUETAS,
		selectedLabels: [ETIQUETAS[0]],
		userId: "user-1",
		pageId: "page-1",
		onLink: vi.fn(),
		onUnlink: vi.fn(),
		onCreate: vi.fn(),
		onUpdate: vi.fn(),
		onDelete: vi.fn(),
		...overrides,
	};

	const view = render(<TaskLabelPicker {...props} />);
	return { ...view, props };
}

beforeEach(() => {
	window.localStorage.clear();
});

afterEach(() => {
	window.localStorage.clear();
});

describe("corTextoEtiqueta", () => {
	it("usa texto escuro em cores claras e texto branco em cores escuras ou inválidas", () => {
		expect(corTextoEtiqueta("#facc15")).toBe("#0f172a");
		expect(corTextoEtiqueta("#8b5cf6")).toBe("#ffffff");
		expect(corTextoEtiqueta("#dc2626")).toBe("#ffffff");
		expect(corTextoEtiqueta("invalido")).toBe("#ffffff");
	});
});

describe("TaskLabelPicker", () => {
	it("mostra marcadores vinculados como pílulas e permite remover pelo ×", () => {
		const { props } = montar();

		expect(screen.getByText("já-pode-fazer")).toBeInTheDocument();
		fireEvent.click(
			screen.getByRole("button", { name: "Remover marcador já-pode-fazer" }),
		);
		expect(props.onUnlink).toHaveBeenCalledWith("lbl-1");
	});

	it("abre o painel, busca ignorando acentos/caixa e alterna marcadores existentes e recentes", () => {
		window.localStorage.setItem(
			chaveMarcadoresRecentes("user-1", "page-1"),
			JSON.stringify(["lbl-3"]),
		);
		const { props } = montar({ selectedLabels: [ETIQUETAS[0]] });

		fireEvent.click(
			screen.getByRole("button", { name: "Adicionar Marcadores" }),
		);

		const painel = screen.getByRole("region", {
			name: "Painel Adicionar Marcadores",
		});

		expect(
			within(painel).getByText("Recentemente usado por mim"),
		).toBeInTheDocument();

		// Reaproveita um marcador da seção de recentes clicando na pílula
		fireEvent.click(
			within(painel).getByRole("button", { name: "cancelado-no-datacenter" }),
		);
		expect(props.onLink).toHaveBeenCalledWith("lbl-3");

		// Busca ignorando acento e maiúsculas
		fireEvent.change(within(painel).getByLabelText("Buscar Etiquetas"), {
			target: { value: "revisao" },
		});
		expect(
			within(painel).getByLabelText("Etiqueta Revisão Urgente"),
		).toBeInTheDocument();
		expect(
			within(painel).queryByLabelText("Etiqueta já-pode-fazer"),
		).not.toBeInTheDocument();

		fireEvent.click(within(painel).getByLabelText("Etiqueta Revisão Urgente"));
		expect(props.onLink).toHaveBeenCalledWith("lbl-4");
	});

	it("cria novo marcador com cor escolhida, vincula automaticamente e registra nos recentes", () => {
		const onCreate = vi.fn(
			(
				input: { name: string; color_hex: string },
				callbacks?: { onSuccess?: (created: TaskLabelItem) => void },
			) => {
				callbacks?.onSuccess?.({
					id: "lbl-novo",
					name: input.name,
					color_hex: input.color_hex,
				});
			},
		);
		const { props } = montar({ onCreate, selectedLabels: [] });

		fireEvent.click(
			screen.getByRole("button", { name: "Adicionar Marcadores" }),
		);

		const painel = screen.getByRole("region", {
			name: "Painel Adicionar Marcadores",
		});

		fireEvent.click(
			within(painel).getByRole("button", { name: /Criar um novo Marcador/ }),
		);
		fireEvent.change(within(painel).getByLabelText("Nova etiqueta"), {
			target: { value: "Prioridade Alta" },
		});
		fireEvent.click(within(painel).getByRole("button", { name: "Cor Verde" }));
		fireEvent.click(
			within(painel).getByRole("button", { name: "Criar marcador" }),
		);

		expect(onCreate).toHaveBeenCalledWith(
			{ name: "Prioridade Alta", color_hex: "#059669" },
			expect.any(Object),
		);
		expect(props.onLink).toHaveBeenCalledWith("lbl-novo");
		expect(
			window.localStorage.getItem(chaveMarcadoresRecentes("user-1", "page-1")),
		).toContain("lbl-novo");
	});

	it("edita cor imediatamente e nome automaticamente sem botão Salvar, e exclui marcador inline", () => {
		const onUpdate = vi.fn(
			(
				_input: { id: string; name: string; color_hex: string },
				callbacks?: { onSuccess?: () => void },
			) => {
				callbacks?.onSuccess?.();
			},
		);
		const onDelete = vi.fn(
			(_id: string, callbacks?: { onSuccess?: () => void }) => {
				callbacks?.onSuccess?.();
			},
		);

		montar({ onUpdate, onDelete });

		fireEvent.click(
			screen.getByRole("button", { name: "Adicionar Marcadores" }),
		);

		const painel = screen.getByRole("region", {
			name: "Painel Adicionar Marcadores",
		});

		fireEvent.click(
			within(painel).getByRole("button", {
				name: "Editar etiqueta já-pode-fazer",
			}),
		);
		expect(
			within(painel).queryByRole("button", { name: "Salvar" }),
		).not.toBeInTheDocument();

		// Trocar a cor já persiste imediatamente.
		fireEvent.click(within(painel).getByRole("button", { name: "Cor Azul" }));
		expect(onUpdate).toHaveBeenCalledWith({
			id: "lbl-1",
			name: "já-pode-fazer",
			color_hex: "#2563eb",
		});

		// Alterar o nome e sair do campo persiste automaticamente.
		const campoNome = within(painel).getByLabelText("Editar nome do marcador");
		fireEvent.change(campoNome, { target: { value: "Pronto para fazer" } });
		fireEvent.blur(campoNome);

		expect(onUpdate).toHaveBeenCalledWith({
			id: "lbl-1",
			name: "Pronto para fazer",
			color_hex: "#2563eb",
		});

		fireEvent.click(within(painel).getByRole("button", { name: "Concluir" }));

		fireEvent.click(
			within(painel).getByRole("button", {
				name: "Editar etiqueta Revisão Urgente",
			}),
		);
		fireEvent.click(
			within(painel).getByRole("button", {
				name: "Excluir etiqueta Revisão Urgente",
			}),
		);

		expect(onDelete).toHaveBeenCalledWith("lbl-4", expect.any(Object));
	});
});
