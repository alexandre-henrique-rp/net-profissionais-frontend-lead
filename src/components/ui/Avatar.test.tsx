import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Avatar } from "./Avatar";

describe("Avatar", () => {
	it("exibe iniciais quando não há foto de perfil", () => {
		const { container } = render(<Avatar name="Ana Vendedora" />);
		expect(container.querySelector("img")).toBeNull();
		expect(container.textContent).toBe("AV");
	});

	it("renderiza imagem quando src é fornecido e cai para iniciais se o carregamento falhar", () => {
		const { container } = render(
			<Avatar name="Ana Vendedora" src="/users/u1/avatar?v=123" />,
		);

		const img = container.querySelector("img");
		expect(img).not.toBeNull();
		expect(img?.getAttribute("src")).toContain("/users/u1/avatar?v=123");

		fireEvent.error(img as HTMLImageElement);

		expect(container.querySelector("img")).toBeNull();
		expect(container.textContent).toBe("AV");
		expect(screen.queryByRole("img")).toBeNull();
	});
});
