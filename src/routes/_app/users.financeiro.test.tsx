import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { installApiMock } from "#/test/apiMock";
import { renderRoute } from "#/test/renderRoute";

describe("convite com o perfil Financeiro", () => {
	it("@spec:AC-459 o convite oferece a função Financeiro e envia FINANCEIRO", async () => {
		// Sessão padrão do mock: Administrador.
		const api = installApiMock();
		renderRoute("/users");

		fireEvent.click(
			await screen.findByRole("button", { name: "+ Convidar por e-mail" }),
		);
		fireEvent.change(screen.getByLabelText("Nome completo"), {
			target: { value: "Ana Vieira" },
		});
		fireEvent.change(screen.getByLabelText("E-mail corporativo"), {
			target: { value: "ana.vieira@netprofissional.com.br" },
		});
		const funcao = screen.getByLabelText("Função operacional");
		expect(
			screen.getByRole("option", { name: "Financeiro" }),
		).toBeInTheDocument();
		fireEvent.change(funcao, { target: { value: "FINANCEIRO" } });
		fireEvent.click(screen.getByRole("button", { name: "Enviar convite" }));

		await waitFor(() =>
			expect(
				api.calls.some(
					(call) => call.method === "POST" && call.path === "/users/invite",
				),
			).toBe(true),
		);
		const convite = api.calls.find(
			(call) => call.method === "POST" && call.path === "/users/invite",
		);
		expect(convite?.body).toMatchObject({
			email: "ana.vieira@netprofissional.com.br",
			operational_role: "FINANCEIRO",
			role: "USUARIO",
		});
	});
});
