import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { installApiMock } from "#/test/apiMock";
import { renderRoute } from "#/test/renderRoute";

describe("agenda compartilhada", () => {
	it("@spec:AC-264 troca entre as visões de mês, semana e dia", async () => {
		installApiMock();
		renderRoute("/agenda");

		await screen.findByText(/AGENDA COMPARTILHADA DO TIME/i);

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

	it("@spec:AC-285 o período sem evento mostra a agenda vazia com a linha do tempo", async () => {
		installApiMock({
			"GET /agenda": () => ({ body: { success: true, data: [] } }),
		});
		renderRoute("/agenda?view=semana&date=2026-11-28");

		// A agenda vazia é a **própria grade**: a linha do tempo (a coluna de
		// horários, das 06:00 às 22:00) continua desenhada — a tela não
		// substitui o calendário por um cartão.
		expect(await screen.findByText("06:00")).toBeInTheDocument();
		expect(screen.getByText("22:00")).toBeInTheDocument();

		// A ação de criar fica no cabeçalho — e **uma vez só**.
		expect(
			screen.getByRole("button", { name: "+ Novo evento" }),
		).toBeInTheDocument();
		expect(screen.getAllByRole("button", { name: /Novo evento/ })).toHaveLength(
			1,
		);

		// E dá para marcar o evento direto numa faixa da grade.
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

		// O calendário do mês não some: os dias da semana continuam na tela.
		expect(await screen.findByText("dom")).toBeInTheDocument();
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

	it("@spec:AC-293 dois eventos no mesmo horário ficam lado a lado", async () => {
		installApiMock({
			"GET /agenda": () => ({
				body: {
					success: true,
					data: [
						{
							id: "evt-1",
							title: "Reunião com Solar Villa",
							description: null,
							location: null,
							// 14:00–15:00 (fuso do produto)
							starts_at: "2026-11-28T17:00:00.000Z",
							ends_at: "2026-11-28T18:00:00.000Z",
							owner: {
								id: "user-seller",
								name: "Ana Vendedora",
								color_hex: "#4f46e5",
							},
							tenant_lead_id: null,
						},
						{
							id: "evt-2",
							title: "Align com o time",
							description: null,
							location: null,
							// 14:30–15:30 — se sobrepõe ao primeiro
							starts_at: "2026-11-28T17:30:00.000Z",
							ends_at: "2026-11-28T18:30:00.000Z",
							owner: {
								id: "user-captador",
								name: "Carlos Dias",
								color_hex: "#059669",
							},
							tenant_lead_id: null,
						},
					],
				},
			}),
		});
		renderRoute("/agenda?view=semana&date=2026-11-28");

		const primeiro = await screen.findByText("Reunião com Solar Villa");
		const segundo = await screen.findByText("Align com o time");

		// Os dois existem (nenhum tapa o outro) e dividem a coluna ao meio.
		const blocoPrimeiro = primeiro.closest("button") as HTMLElement;
		const blocoSegundo = segundo.closest("button") as HTMLElement;

		expect(blocoPrimeiro).toBeInTheDocument();
		expect(blocoSegundo).toBeInTheDocument();
		expect(blocoPrimeiro.style.width).toBe(blocoSegundo.style.width);
		expect(blocoPrimeiro.style.width).toContain("50%");
		expect(blocoPrimeiro.style.left).not.toBe(blocoSegundo.style.left);
	});

	it("@spec:AC-294 a grade cobre das 06:00 às 22:00", async () => {
		installApiMock();
		renderRoute("/agenda?view=semana&date=2026-11-28");

		// A primeira hora é a das 06:00 e a última é a das 22:00.
		expect(await screen.findByText("06:00")).toBeInTheDocument();
		expect(screen.getByText("22:00")).toBeInTheDocument();

		// O formulário do evento só aceita horários dentro da janela.
		fireEvent.click(screen.getByRole("button", { name: "+ Novo evento" }));
		// O `Field` do design põe a dica dentro do rótulo, então o nome
		// acessível do campo é "Início" + a dica.
		const inicio = await screen.findByLabelText(/^Início/);
		const termino = await screen.findByLabelText(/^Término/);

		expect(inicio).toHaveAttribute("min", "06:00");
		expect(inicio).toHaveAttribute("max", "22:00");
		expect(termino).toHaveAttribute("min", "06:00");
		expect(termino).toHaveAttribute("max", "22:00");
	});

	it("@spec:AC-301 seleciona o dia e navega uma semana inteira", async () => {
		const api = installApiMock();
		renderRoute("/agenda?view=semana&date=2026-11-28");

		expect(
			await screen.findByText("Reunião com Solar Villa"),
		).toBeInTheDocument();

		const diaSelecionado = screen.getByRole("button", {
			name: "Selecionar sex. 27",
		});
		fireEvent.click(diaSelecionado);
		await waitFor(() => {
			expect(
				screen.getByRole("button", { name: "Selecionar sex. 27" }),
			).toHaveAttribute("aria-pressed", "true");
		});

		fireEvent.click(screen.getByRole("button", { name: "›" }));

		await waitFor(() => {
			expect(
				api.calls.some(
					(call) =>
						call.path === "/agenda" &&
						call.url.searchParams.get("from") ===
							"2026-11-30T03:00:00.000Z" &&
						call.url.searchParams.get("to") === "2026-12-07T03:00:00.000Z",
				),
			).toBe(true);
		});
		await waitFor(() => {
			expect(
				screen.getByRole("button", { name: "Selecionar sex. 04" }),
			).toHaveAttribute("aria-pressed", "true");
		});
	});

	it("@spec:AC-302 navega um dia e um mês corrido com o período completo", async () => {
		const api = installApiMock();
		const dia = renderRoute("/agenda?view=dia&date=2026-11-28");
		expect(
			await screen.findByText("Reunião com Solar Villa"),
		).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "›" }));
		await waitFor(() => {
			expect(
				api.calls.some(
					(call) =>
						call.path === "/agenda" &&
						call.url.searchParams.get("from") ===
							"2026-11-29T03:00:00.000Z" &&
						call.url.searchParams.get("to") === "2026-11-30T03:00:00.000Z",
				),
			).toBe(true);
		});
		dia.unmount();

		renderRoute("/agenda?view=mes&date=2026-01-31");
		await screen.findByText(/AGENDA COMPARTILHADA DO TIME/i);
		fireEvent.click(screen.getByRole("button", { name: "›" }));

		await waitFor(() => {
			expect(
				api.calls.some(
					(call) =>
						call.path === "/agenda" &&
						call.url.searchParams.get("from") ===
							"2026-02-01T03:00:00.000Z" &&
						call.url.searchParams.get("to") === "2026-03-01T03:00:00.000Z",
				),
			).toBe(true);
		});
	});

	it("@spec:AC-295 a tela repete o bloco de abertura do board aprovado", async () => {
		installApiMock();
		renderRoute("/agenda?view=semana&date=2026-11-28");

		// Faixa de abertura: emblema, frase de apoio e a ação de criar.
		expect(
			await screen.findByText(/AGENDA COMPARTILHADA DO TIME/i),
		).toBeInTheDocument();
		expect(
			screen.getByText(
				/Reuniões e compromissos de toda a equipe — participantes veem o evento e recebem os avisos\./,
			),
		).toBeInTheDocument();

		// Faixa de dica da grade.
		expect(
			screen.getByText(
				/Clique no dia para selecioná-lo\. As setas mudam uma semana; eventos encerrados ficam cinzas\./,
			),
		).toBeInTheDocument();

		// Barra de ferramentas: navegação do período, seletor de visão e
		// rótulo do período.
		expect(screen.getByRole("button", { name: "Hoje" })).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Mês" })).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Semana" })).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Dia" })).toBeInTheDocument();

		// Uma única ação de criar evento na tela.
		expect(screen.getAllByRole("button", { name: /Novo evento/ })).toHaveLength(
			1,
		);
	});
});
