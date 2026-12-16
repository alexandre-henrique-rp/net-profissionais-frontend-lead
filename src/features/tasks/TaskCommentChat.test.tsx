import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { TaskCommentItem, TaskViewItem } from "./data";
import {
	aplicarFormatacaoTexto,
	TaskCommentChat,
	type TaskCommentChatProps,
} from "./TaskCommentChat";

const COMENTARIOS: TaskCommentItem[] = [
	{
		id: "c-1",
		author_id: "user-1",
		author_name: "Tiago Freire",
		content:
			"**VPS24GBM** com *desconto*\n> Aprovado pelo cliente\n- Item A\n- Item B\n~~antigo~~ `ssh`",
		created_at: "2026-12-10T19:08:00.000Z",
		updated_at: "2026-12-10T19:10:00.000Z",
	},
];

const VISUALIZACOES: TaskViewItem[] = [
	{
		user_id: "user-1",
		name: "Tiago Freire",
		first_viewed_at: "2026-12-10T19:00:00.000Z",
		last_viewed_at: "2026-12-10T19:12:00.000Z",
	},
];

function montar(overrides: Partial<TaskCommentChatProps> = {}) {
	const props: TaskCommentChatProps = {
		comments: COMENTARIOS,
		views: VISUALIZACOES,
		creating: false,
		canModify: () => true,
		onCreate: vi.fn(),
		onUpdate: vi.fn(),
		onDelete: vi.fn(),
		...overrides,
	};

	const view = render(<TaskCommentChat {...props} />);
	return { ...view, props };
}

describe("aplicarFormatacaoTexto", () => {
	it("aplica negrito, itálico, tachado, código, citação e lista no texto selecionado ou padrão", () => {
		expect(aplicarFormatacaoTexto("olá mundo", 4, 9, "negrito").texto).toBe(
			"olá **mundo**",
		);
		expect(aplicarFormatacaoTexto("olá", 0, 3, "italico").texto).toBe("*olá*");
		expect(aplicarFormatacaoTexto("olá", 0, 3, "tachado").texto).toBe(
			"~~olá~~",
		);
		expect(aplicarFormatacaoTexto("", 0, 0, "codigo").texto).toBe("`texto`");
		expect(
			aplicarFormatacaoTexto("linha 1\nlinha 2", 0, 15, "citacao").texto,
		).toBe("> linha 1\n> linha 2");
		expect(aplicarFormatacaoTexto("item 1\nitem 2", 0, 13, "lista").texto).toBe(
			"- item 1\n- item 2",
		);
		expect(
			aplicarFormatacaoTexto("item 1\nitem 2", 0, 13, "lista-numerada").texto,
		).toBe("1. item 1\n2. item 2");
	});
});

describe("TaskCommentChat", () => {
	it("renderiza divisor de data, autor, hora, badge editado, formatação segura e visto por", () => {
		const { container } = montar();

		expect(screen.getByText("10/12/2026")).toBeInTheDocument();
		expect(screen.getByText("Tiago Freire")).toBeInTheDocument();
		expect(screen.getByText("16:08")).toBeInTheDocument();
		expect(screen.getByText("editado")).toBeInTheDocument();
		expect(screen.getByText("Visto por")).toBeInTheDocument();

		expect(container.querySelector("strong")?.textContent).toBe("VPS24GBM");
		expect(container.querySelector("em")?.textContent).toBe("desconto");
		expect(container.querySelector("blockquote")?.textContent).toContain(
			"Aprovado pelo cliente",
		);
		expect(container.querySelectorAll("ul li")).toHaveLength(2);
		expect(container.querySelector("s")?.textContent).toBe("antigo");
		expect(container.querySelector("code")?.textContent).toBe("ssh");
	});

	it("aplica formatação ao clicar nos botões da barra de ferramentas", () => {
		montar({ comments: [] });

		const campo = screen.getByLabelText(
			"Novo comentário",
		) as HTMLTextAreaElement;
		fireEvent.change(campo, { target: { value: "Importante" } });
		campo.setSelectionRange(0, 10);

		const toolbar = screen.getByRole("toolbar", {
			name: "Formatação da mensagem",
		});
		fireEvent.click(within(toolbar).getByRole("button", { name: "Negrito" }));
		expect(campo.value).toBe("**Importante**");

		campo.setSelectionRange(2, 12);
		fireEvent.click(within(toolbar).getByRole("button", { name: "Código" }));
		expect(campo.value).toBe("**`Importante`**");
	});

	it("respeita o checkbox Pressione Enter para enviar", () => {
		const onCreate = vi.fn();
		montar({ onCreate });

		const campo = screen.getByLabelText("Novo comentário");
		const checkbox = screen.getByLabelText("Pressione Enter para enviar");
		expect(checkbox).toBeChecked();

		fireEvent.change(campo, { target: { value: "Mensagem com Enter" } });
		fireEvent.keyDown(campo, { key: "Enter" });
		expect(onCreate).toHaveBeenCalledWith(
			"Mensagem com Enter",
			expect.any(Object),
		);

		onCreate.mockClear();
		fireEvent.click(checkbox);
		expect(checkbox).not.toBeChecked();

		fireEvent.change(campo, { target: { value: "Mensagem manual" } });
		fireEvent.keyDown(campo, { key: "Enter" });
		expect(onCreate).not.toHaveBeenCalled();

		fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
		expect(onCreate).toHaveBeenCalledWith(
			"Mensagem manual",
			expect.any(Object),
		);
	});

	it("permite editar e excluir comentário inline", () => {
		const onUpdate = vi.fn(
			(
				_input: { id: string; content: string },
				callbacks?: { onSuccess?: () => void },
			) => {
				callbacks?.onSuccess?.();
			},
		);
		const onDelete = vi.fn();

		montar({ onUpdate, onDelete });

		fireEvent.click(screen.getByRole("button", { name: "Editar" }));
		fireEvent.change(
			screen.getByLabelText("Editar comentário de Tiago Freire"),
			{
				target: { value: "Texto atualizado" },
			},
		);
		fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

		expect(onUpdate).toHaveBeenCalledWith(
			{ id: "c-1", content: "Texto atualizado" },
			expect.any(Object),
		);

		fireEvent.click(
			screen.getByRole("button", {
				name: "Excluir comentário de Tiago Freire",
			}),
		);
		expect(onDelete).toHaveBeenCalledWith("c-1");
	});
});
