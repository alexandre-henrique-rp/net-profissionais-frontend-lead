import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Dialog } from "./Dialog";
import { Drawer } from "./Drawer";
import { Field, TextInput } from "./Field";

function DialogHarness() {
	const [open, setOpen] = useState(false);
	return (
		<>
			<button type="button" onClick={() => setOpen(true)}>
				Abrir diálogo
			</button>
			<Dialog open={open} title="Confirmar ação" onClose={() => setOpen(false)}>
				<button type="button">Confirmar</button>
				<button type="button">Cancelar</button>
			</Dialog>
		</>
	);
}

/**
 * Diálogo aninhado: a gaveta (de baixo) abre um modal (de cima).
 *
 * É a situação real do produto — a gaveta do lead é um `Dialog` e, dentro
 * dela, abrem-se "Editar dados", "Novo evento" e "Nova tarefa".
 */
function GavetaComModal() {
	const [modalAberto, setModalAberto] = useState(false);
	const [texto, setTexto] = useState("");

	return (
		<Dialog open title="Gaveta do lead" onClose={() => {}}>
			<button type="button" onClick={() => setModalAberto(true)}>
				Abrir modal
			</button>

			<Dialog
				open={modalAberto}
				title="Modal de cima"
				onClose={() => setModalAberto(false)}
			>
				<Field label="Título">
					<TextInput
						value={texto}
						onChange={(event) => setTexto(event.target.value)}
					/>
				</Field>
			</Dialog>
		</Dialog>
	);
}

describe("Dialog", () => {
	it("@spec:AC-032 fecha com Escape e devolve o foco ao controle de abertura", () => {
		render(<DialogHarness />);
		const opener = screen.getByRole("button", { name: "Abrir diálogo" });
		opener.focus();
		fireEvent.click(opener);

		expect(screen.getByRole("button", { name: "Fechar" })).toHaveFocus();
		fireEvent.keyDown(document, { key: "Escape" });

		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		expect(opener).toHaveFocus();
	});

	it("@spec:AC-032 mantém o foco dentro do diálogo e permite fechar pelo botão", () => {
		render(<DialogHarness />);
		fireEvent.click(screen.getByRole("button", { name: "Abrir diálogo" }));

		const close = screen.getByRole("button", { name: "Fechar" });
		const cancel = screen.getByRole("button", { name: "Cancelar" });
		cancel.focus();
		fireEvent.keyDown(document, { key: "Tab" });
		expect(close).toHaveFocus();

		fireEvent.click(close);
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});

	it("não renderiza quando fechado", () => {
		const onClose = vi.fn();
		render(
			<Dialog open={false} title="Fechado" onClose={onClose}>
				<p>Conteúdo</p>
			</Dialog>,
		);
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});
});

/**
 * A pilha de diálogos: quem está **em cima** manda no foco e no `Esc`.
 *
 * Sem ela, o diálogo de baixo rouba o foco do de cima e o campo do modal
 * aninhado fica bloqueado (o clique no input é desfeito na hora).
 */
describe("diálogo aninhado", () => {
	it("o campo do diálogo de cima aceita digitação", async () => {
		const usuario = userEvent.setup();
		render(<GavetaComModal />);

		await usuario.click(screen.getByRole("button", { name: "Abrir modal" }));

		const campo = await screen.findByLabelText("Título");
		await usuario.click(campo);
		await usuario.type(campo, "Reunião");

		expect(campo).toHaveValue("Reunião");
		// O foco fica no campo: o diálogo de baixo não pode roubá-lo.
		expect(document.activeElement).toBe(campo);
	});

	it("o Esc fecha só o diálogo de cima", async () => {
		const usuario = userEvent.setup();
		render(<GavetaComModal />);

		await usuario.click(screen.getByRole("button", { name: "Abrir modal" }));
		expect(await screen.findByText("Modal de cima")).toBeInTheDocument();

		await usuario.keyboard("{Escape}");

		expect(screen.queryByText("Modal de cima")).not.toBeInTheDocument();
		// A gaveta continua aberta: o Esc pertence ao diálogo do topo.
		expect(screen.getByText("Gaveta do lead")).toBeInTheDocument();
	});

	it("light-dismiss fecha apenas o diálogo do topo ao clicar no backdrop", () => {
		const fecharBaixo = vi.fn();
		const fecharCima = vi.fn();

		render(
			<>
				<Dialog open title="Gaveta base" onClose={fecharBaixo}>
					<p>Base</p>
				</Dialog>
				<Dialog open title="Modal topo" onClose={fecharCima}>
					<p>Conteúdo</p>
				</Dialog>
			</>,
		);

		const dialogs = screen.getAllByRole("dialog");
		const baseBackdrop = dialogs[0].parentElement as HTMLElement;
		const topBackdrop = dialogs[1].parentElement as HTMLElement;

		// Clicar no backdrop do diálogo abaixo não deve fechá-lo.
		fireEvent.mouseDown(baseBackdrop);
		fireEvent.click(baseBackdrop);
		expect(fecharBaixo).not.toHaveBeenCalled();

		// Clicar no backdrop do diálogo do topo fecha apenas o do topo.
		fireEvent.mouseDown(topBackdrop);
		fireEvent.click(topBackdrop);
		expect(fecharCima).toHaveBeenCalledTimes(1);
		expect(fecharBaixo).not.toHaveBeenCalled();
	});

	it("Drawer renderiza com painel de down-drawer no mobile e gaveta ampla no desktop", () => {
		render(
			<Drawer open title="Ficha lateral" onClose={() => {}}>
				<p>Detalhes</p>
			</Drawer>,
		);

		const dialog = screen.getByRole("dialog", { name: "Ficha lateral" });
		expect(dialog).toHaveAttribute("data-variant", "sheet");
		expect(dialog).toHaveClass("sm:h-dvh", "w-full", "sm:max-w-[600px]");
	});

	it("bottom-sheet exibe alça de arraste, botão fechar ampliado e fecha ao arrastar para baixo", () => {
		const onClose = vi.fn();
		render(
			<Dialog open variant="bottom-sheet" title="Detalhes" onClose={onClose}>
				<p>Conteúdo do evento</p>
			</Dialog>,
		);

		const dialog = screen.getByRole("dialog", { name: "Detalhes" });
		expect(dialog).toHaveAttribute("data-variant", "bottom-sheet");

		const closeBtn = screen.getByRole("button", { name: "Fechar" });
		expect(closeBtn).toHaveClass("size-11");
		expect(closeBtn.querySelector("svg")).not.toBeNull();

		const handle = screen.getByTestId("dialog-drag-handle");
		fireEvent.touchStart(handle, { touches: [{ clientY: 100 }] });
		fireEvent.touchMove(handle, { touches: [{ clientY: 220 }] });
		fireEvent.touchEnd(handle);

		expect(onClose).toHaveBeenCalledTimes(1);
	});
});
