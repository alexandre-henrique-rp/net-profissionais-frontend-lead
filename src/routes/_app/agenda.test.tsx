import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { installApiMock } from "#/test/apiMock";
import { renderRoute } from "#/test/renderRoute";

describe("agenda compartilhada", () => {
	it("@spec:AC-264 troca entre as visões de mês, semana e dia", async () => {
		installApiMock();
		renderRoute("/agenda");

		await screen.findByText("Agenda compartilhada");

		// A visão mês mostra o cabeçalho dos dias da semana.
		fireEvent.click(screen.getByRole("button", { name: "Mês" }));
		expect(await screen.findByText("dom")).toBeInTheDocument();

		// A visão dia não mostra a grade da semana.
		fireEvent.click(screen.getByRole("button", { name: "Dia" }));
		await waitFor(() => {
			expect(screen.queryByText("dom")).not.toBeInTheDocument();
		});
	});

	it("@spec:AC-262 mostra o evento do time com a cor do dono", async () => {
		installApiMock();
		renderRoute("/agenda?view=semana&date=2026-11-28");

		expect(
			await screen.findByText("Reunião com Solar Villa"),
		).toBeInTheDocument();
		expect(await screen.findByText("Ana Vendedora")).toBeInTheDocument();
	});

	it("@spec:AC-287 a visão de dia mostra só o dia escolhido", async () => {
		installApiMock();
		renderRoute("/agenda?view=dia&date=2026-11-28");

		expect(
			await screen.findByText("Reunião com Solar Villa"),
		).toBeInTheDocument();
		// A grade do dia tem uma única coluna: os dias da semana do mês
		// não aparecem (a visão mês é a que mostra a semana inteira).
		expect(screen.queryByText("dom")).not.toBeInTheDocument();
	});

	it("@spec:AC-285 mostra o estado vazio com a ação de criar", async () => {
		installApiMock({
			"GET /agenda": () => ({ body: { success: true, data: [] } }),
		});
		renderRoute("/agenda?view=semana&date=2026-11-28");

		expect(
			await screen.findByText("Nada agendado neste período"),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Novo evento" }),
		).toBeInTheDocument();

		// O período vazio continua sendo um calendário: a linha do tempo (a
		// coluna de horários) fica na tela e cada faixa abre o modal no dia
		// certo — sem precisar do botão.
		expect(screen.getByText("08:00")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "2026-11-28 10:00" }));
		expect(
			await screen.findByRole("heading", { name: "Novo evento" }),
		).toBeInTheDocument();
	});

	it("@spec:AC-285 a visão mês continua desenhada quando o mês está vazio", async () => {
		installApiMock({
			"GET /agenda": () => ({ body: { success: true, data: [] } }),
		});
		renderRoute("/agenda?view=mes&date=2026-11-28");

		expect(
			await screen.findByText("Nada agendado neste período"),
		).toBeInTheDocument();
		// O calendário do mês não some: os dias da semana continuam na tela.
		expect(screen.getByText("dom")).toBeInTheDocument();
	});

	it("@spec:AC-286 mostra o erro com a ação de tentar novamente", async () => {
		installApiMock({
			"GET /agenda": () => ({
				status: 500,
				body: {
					success: false,
					error: { code: "INTERNAL", message: "Falhou" },
				},
			}),
		});
		renderRoute("/agenda?view=semana&date=2026-11-28");

		// A query do app tenta de novo uma vez (retry: 1), então o estado de
		// erro leva alguns instantes para aparecer.
		expect(
			await screen.findByText(
				/Não foi possível carregar a agenda/,
				{},
				{ timeout: 5000 },
			),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Tentar novamente" }),
		).toBeInTheDocument();
	});
});
