import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resetPushState } from "#/lib/push";
import {
	envelope,
	installApiMock,
	meResponse,
	SELLER_USER,
} from "#/test/apiMock";
import { renderRoute } from "#/test/renderRoute";

afterEach(() => {
	vi.unstubAllGlobals();
	resetPushState();
});

describe("página de notificações", () => {
	it("não oferece instalar nem ativar antes do login @spec:AC-338", async () => {
		installApiMock();
		renderRoute("/login");

		await screen.findByRole("heading", { name: "Bem-vindo de volta" });

		expect(screen.queryByRole("button", { name: "Instalar app" })).toBeNull();
		expect(
			screen.queryByRole("button", { name: "Ativar neste aparelho" }),
		).toBeNull();
		expect(
			screen.queryByRole("heading", { name: "Notificações no aparelho" }),
		).toBeNull();
	});

	it("esconde o comunicado de quem não é Administrador @spec:AC-337", async () => {
		installApiMock({
			"GET /auth/me": () => envelope(meResponse(SELLER_USER)),
		});

		renderRoute("/notificacoes");

		await screen.findByRole("heading", { name: "Notificações" });

		expect(
			screen.queryByRole("button", { name: "Comunicado para o time" }),
		).toBeNull();
	});

	it("envia o comunicado do Administrador para o time @spec:AC-336", async () => {
		const api = installApiMock();

		renderRoute("/notificacoes");

		fireEvent.click(
			await screen.findByRole("button", { name: "Comunicado para o time" }),
		);

		fireEvent.change(await screen.findByLabelText("Título"), {
			target: { value: "Novo horário de atendimento" },
		});
		fireEvent.change(screen.getByLabelText("Mensagem"), {
			target: { value: "A partir de segunda, das 9h às 18h." },
		});
		fireEvent.click(screen.getByRole("button", { name: "Enviar para o time" }));

		await waitFor(() => {
			expect(
				api.calls.some(
					(item) =>
						item.method === "POST" && item.path === "/notifications/broadcast",
				),
			).toBe(true);
		});

		const chamada = api.calls.find(
			(item) =>
				item.method === "POST" && item.path === "/notifications/broadcast",
		);

		expect(chamada?.body).toEqual({
			title: "Novo horário de atendimento",
			body: "A partir de segunda, das 9h às 18h.",
		});
		expect(
			await screen.findByText(/Comunicado enviado para 3 pessoa/),
		).toBeInTheDocument();
	});
});
