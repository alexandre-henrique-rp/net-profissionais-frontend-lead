import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AgendaKindIcon } from "./AgendaKindIcon";

describe("AgendaKindIcon", () => {
	it("@spec:AC-499 cada tipo tem ícone e rótulo próprios", () => {
		const casos = [
			["EVENTO", "Compromisso"],
			["CONTATO", "Contato"],
			["SUPORTE", "Suporte"],
			["LEMBRETE", "Lembrete"],
		] as const;
		const svgs = new Set<string>();

		for (const [kind, rotulo] of casos) {
			const { container, unmount } = render(<AgendaKindIcon kind={kind} />);
			const icone = screen.getByRole("img", { name: rotulo });

			expect(icone).toHaveAttribute("data-kind", kind);
			expect(icone).toHaveAttribute("title", rotulo);
			const svg = container.querySelector("svg");
			expect(svg).not.toBeNull();
			svgs.add(svg?.innerHTML ?? "");
			unmount();
		}

		expect(svgs.size).toBe(4);
	});

	it("@spec:AC-500 evento legado sem tipo cai no calendário", () => {
		render(<AgendaKindIcon kind={undefined} />);

		const icone = screen.getByRole("img", { name: "Compromisso" });
		expect(icone).toHaveAttribute("data-kind", "EVENTO");
	});

	it("@spec:AC-499 mantém tamanho padronizado de 18px mesmo com classe de cor", () => {
		render(<AgendaKindIcon kind="CONTATO" className="text-urgent-ink-muted" />);

		const icone = screen.getByRole("img", { name: "Contato" });
		expect(icone).toHaveClass("size-[18px]");
		expect(icone).toHaveClass("text-urgent-ink-muted");
		expect(icone).toHaveStyle({ width: "18px", height: "18px" });
		expect(icone.querySelector("svg")).toHaveAttribute("width", "18");
		expect(icone.querySelector("svg")).toHaveAttribute("height", "18");
	});
});
