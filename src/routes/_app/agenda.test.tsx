import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AGENDA_EVENTS, envelope, installApiMock } from "#/test/apiMock";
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

	it("@spec:AC-262 mostra o evento com horário, título, participantes, prévia da descrição e cor do dono", async () => {
		installApiMock();
		renderRoute("/agenda?view=semana&date=2026-11-28");

		expect(
			await screen.findByText("Reunião com Solar Villa"),
		).toBeInTheDocument();
		expect(screen.getByText("14:00 – 15:00")).toBeInTheDocument();
		expect(
			screen.getByText(/Alexandre Henrique, Ana Vendedora/),
		).toBeInTheDocument();
		expect(screen.getByText("Apresentação da proposta")).toBeInTheDocument();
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

	it("@spec:AC-285 o período sem evento mantém os dias sem linhas de horário nem timeline", async () => {
		installApiMock({
			"GET /agenda": () => ({ body: { success: true, data: [] } }),
		});
		renderRoute("/agenda?view=semana&date=2026-11-28");

		expect(
			await screen.findByRole("button", { name: "Selecionar sáb. 28" }),
		).toBeInTheDocument();
		expect(screen.queryByText("06:00")).not.toBeInTheDocument();
		expect(screen.queryByText("22:00")).not.toBeInTheDocument();
		expect(screen.queryByTestId("agenda-now")).not.toBeInTheDocument();

		// A ação de criar fica no cabeçalho — e **uma vez só**.
		expect(
			screen.getByRole("button", { name: "+ Novo evento" }),
		).toBeInTheDocument();
		expect(screen.getAllByRole("button", { name: /Novo evento/ })).toHaveLength(
			1,
		);

		// E dá para marcar o evento direto na coluna do dia.
		fireEvent.click(
			screen.getByRole("button", { name: "Agendar em 2026-11-28" }),
		);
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

	it("@spec:AC-293 dois eventos no mesmo horário ficam visíveis na coluna sem sobreposição", async () => {
		installApiMock({
			"GET /agenda": () => ({
				body: {
					success: true,
					data: [
						{
							id: "evt-1",
							title: "Reunião com Solar Villa",
							description: "Proposta inicial",
							location: null,
							// 14:00–15:00 (fuso do produto)
							starts_at: "2026-11-28T17:00:00.000Z",
							ends_at: "2026-11-28T18:00:00.000Z",
							owner: {
								id: "user-seller",
								name: "Ana Vendedora",
								color_hex: "#4f46e5",
							},
							participants: [],
							tenant_lead_id: null,
						},
						{
							id: "evt-2",
							title: "Align com o time",
							description: "Alinhamento semanal",
							location: null,
							// 14:30–15:30 — se sobrepõe ao primeiro
							starts_at: "2026-11-28T17:30:00.000Z",
							ends_at: "2026-11-28T18:30:00.000Z",
							owner: {
								id: "user-captador",
								name: "Carlos Dias",
								color_hex: "#059669",
							},
							participants: [],
							tenant_lead_id: null,
						},
					],
				},
			}),
		});
		renderRoute("/agenda?view=semana&date=2026-11-28");

		const primeiro = await screen.findByText("Reunião com Solar Villa");
		const segundo = await screen.findByText("Align com o time");

		const blocoPrimeiro = primeiro.closest("button") as HTMLElement;
		const blocoSegundo = segundo.closest("button") as HTMLElement;

		expect(blocoPrimeiro).toBeInTheDocument();
		expect(blocoSegundo).toBeInTheDocument();
		expect(blocoPrimeiro.parentElement).toBe(blocoSegundo.parentElement);
		expect(blocoPrimeiro.style.position).not.toBe("absolute");
		expect(blocoSegundo.style.position).not.toBe("absolute");
	});

	it("@spec:AC-294 a janela de horários do modal continua das 06:00 às 22:00 sem linhas na grade", async () => {
		installApiMock();
		renderRoute("/agenda?view=semana&date=2026-11-28");

		expect(
			await screen.findByText("Reunião com Solar Villa"),
		).toBeInTheDocument();
		expect(screen.queryByText("06:00")).not.toBeInTheDocument();
		expect(screen.queryByText("22:00")).not.toBeInTheDocument();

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
						call.url.searchParams.get("from") === "2026-11-30T03:00:00.000Z" &&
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
						call.url.searchParams.get("from") === "2026-11-29T03:00:00.000Z" &&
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
						call.url.searchParams.get("from") === "2026-02-01T03:00:00.000Z" &&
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
				/Clique no dia para selecioná-lo\. As setas mudam uma semana; eventos concluídos ou encerrados ficam desativados\./,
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

	it("só carrega GET /agenda/people sob demanda quando o modal do evento é aberto", async () => {
		const api = installApiMock();
		renderRoute("/agenda?view=semana&date=2026-11-28");

		expect(
			await screen.findByText("Reunião com Solar Villa"),
		).toBeInTheDocument();
		expect(
			api.calls.filter((call) => call.path === "/agenda/people"),
		).toHaveLength(0);

		fireEvent.click(screen.getByRole("button", { name: "+ Novo evento" }));

		await waitFor(() => {
			expect(
				api.calls.filter((call) => call.path === "/agenda/people"),
			).toHaveLength(1);
		});
	});

	it("@spec:AC-422 a exclusão do evento pede confirmação e o aviso permite desfazer", async () => {
		const api = installApiMock({
			"GET /agenda": () =>
				envelope([
					{
						...AGENDA_EVENTS[0],
						starts_at: "2027-03-10T17:00:00.000Z",
						ends_at: "2027-03-10T18:00:00.000Z",
					},
				]),
		});
		renderRoute("/agenda?view=dia&date=2027-03-10");

		const cartao = (await screen.findByText("Reunião com Solar Villa")).closest(
			"button",
		) as HTMLElement;

		fireEvent.click(cartao);

		fireEvent.click(
			await screen.findByRole("button", { name: "Excluir evento" }),
		);

		const confirmacao = await screen.findByRole("dialog", {
			name: "Excluir evento",
		});

		// Nada é apagado antes da confirmação.
		expect(
			api.calls.some(
				(chamada) =>
					chamada.method === "DELETE" && chamada.path === "/agenda/evt-1",
			),
		).toBe(false);

		fireEvent.click(
			within(confirmacao).getByRole("button", { name: "Excluir evento" }),
		);

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "DELETE" && chamada.path === "/agenda/evt-1",
				),
			).toBe(true),
		);

		expect(await screen.findByText("Evento excluído.")).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "POST" &&
						chamada.path === "/agenda/evt-1/restore",
				),
			).toBe(true),
		);
	});
});
