import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	installApiMock,
	LEAD_DETAIL,
	mockFailures,
	PIPELINE,
} from "#/test/apiMock";
import { renderRoute } from "#/test/renderRoute";

const testRole = vi.hoisted(() => ({ current: "VENDEDOR" }));

vi.mock("#/lib/session", async (importOriginal) => {
	const actual = await importOriginal<typeof import("#/lib/session")>();
	const currentSession = () => ({
		...actual.mockSession,
		role: testRole.current === "ADMIN" ? "ADMIN" : "USUARIO",
		operationalRole: testRole.current,
	});
	return {
		...actual,
		getSession: currentSession,
		useSession: currentSession,
	};
});

function pipelineCalls(api: ReturnType<typeof installApiMock>) {
	return api.calls.filter(
		(call) => call.method === "GET" && call.path === "/leads/pipeline",
	);
}

function emptyPipelineResponse() {
	return {
		...PIPELINE,
		stages: PIPELINE.stages.map((group) => ({
			...group,
			cards: [],
			count: 0,
			total_value: 0,
		})),
		totals: { count: 0, total_value: 0 },
	};
}

async function abrirSolar() {
	fireEvent.click(
		await screen.findByRole("button", {
			name: "Abrir Solar Tech Engenharia",
		}),
	);
	await screen.findByRole("dialog", { name: "Solar Tech Engenharia" });
	// Espera a ficha chegar: só então os campos existem.
	await screen.findByRole("button", { name: "Editar valor" });
}

describe("funil de vendas", () => {
	beforeEach(() => {
		testRole.current = "VENDEDOR";
	});

	it("@spec:AC-022 @spec:AC-194 Vendedor abre o Kanban com as 7 etapas", async () => {
		installApiMock();
		renderRoute("/pipeline");

		expect(
			await screen.findByRole(
				"heading",
				{ name: "1. Novo Lead / Recebido" },
				{ timeout: 5_000 },
			),
		).toBeInTheDocument();

		for (let etapa = 1; etapa <= 7; etapa += 1) {
			expect(
				screen.getByRole("heading", { name: new RegExp(`^${etapa}\\.`) }),
			).toBeInTheDocument();
		}
	});

	it("@spec:AC-022 @spec:AC-194 a visão Lista apresenta as oportunidades da carteira", async () => {
		installApiMock();
		renderRoute("/pipeline?view=lista");

		const cabecalhos = await screen.findAllByRole("columnheader");
		const textos = cabecalhos.map((th) => th.textContent ?? "");

		expect(textos[0]).toContain("Cliente");
		expect(textos[1]).toContain("Localização");
		expect(textos[2]).toContain("Ticket");
		expect(textos[3]).toContain("Etapa");
		expect(textos[4]).toContain("Vendedor");
		expect(screen.queryByRole("heading", { name: /^1\./ })).toBeNull();
	});

	it("@spec:AC-204 Vendedor sem oportunidades recebe um caminho para o Pool", async () => {
		testRole.current = "VENDEDOR";
		installApiMock({
			"GET /leads/pipeline": () => ({
				body: { success: true, data: emptyPipelineResponse() },
			}),
		});
		renderRoute("/pipeline");

		expect(
			await screen.findByText("Sua carteira está vazia no momento."),
		).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: "Acessar Pool de Leads" }),
		).toBeInTheDocument();
		expect(
			screen.queryByText("Sem oportunidades nesta etapa."),
		).not.toBeInTheDocument();
	});

	it("@spec:AC-204 Admin pode limpar filtros quando a equipe não tem resultados", async () => {
		testRole.current = "ADMIN";
		installApiMock({
			"GET /leads/pipeline": ({ url }) => ({
				body: {
					success: true,
					data:
						Number(url.searchParams.get("ticket_min") ?? 0) > 0
							? emptyPipelineResponse()
							: PIPELINE,
				},
			}),
		});
		renderRoute("/pipeline");

		expect(
			await screen.findByText("Visão da equipe · Lista"),
		).toBeInTheDocument();
		await screen.findByLabelText("Filtrar por vendedor");
		expect(
			(await screen.findAllByRole("button", { name: "Abrir ficha" })).length,
		).toBeGreaterThan(0);
		fireEvent.change(screen.getByLabelText("Ticket mínimo (R$)"), {
			target: { value: "9999999" },
		});
		expect(
			await screen.findByText("Nenhuma oportunidade corresponde aos filtros."),
		).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
		await waitFor(() => {
			expect(
				screen.getAllByRole("button", { name: "Abrir ficha" }).length,
			).toBeGreaterThan(0);
		});
	});

	it("@spec:AC-022 a visão Lista carrega os leads de todas as etapas", async () => {
		installApiMock();
		renderRoute("/pipeline?view=lista");

		expect(
			await screen.findByText("Solar Tech Engenharia"),
		).toBeInTheDocument();
		expect(screen.getByText("Indústria Química Horizonte")).toBeInTheDocument();
		expect(screen.getByText("Clínica Vida Plena")).toBeInTheDocument();
		expect(screen.getByText("Metalúrgica São Jorge")).toBeInTheDocument();
	});

	it("a Lista mostra o nome da etapa mesmo para card em coluna pessoal @spec:AC-313", async () => {
		installApiMock({
			"GET /leads/pipeline": () => ({
				body: {
					success: true,
					data: {
						...PIPELINE,
						stages: PIPELINE.stages.map((group, index) =>
							index === 0
								? {
										...group,
										cards: group.cards.map((card) => ({
											...card,
											stage_id: "coluna-pessoal-do-vendedor",
										})),
									}
								: group,
						),
					},
				},
			}),
		});
		renderRoute("/pipeline?view=lista");

		await screen.findByText("Solar Tech Engenharia");
		expect(screen.queryByText("coluna-pessoal-do-vendedor")).toBeNull();
		expect(
			screen.getAllByText(PIPELINE.stages[0].stage.name).length,
		).toBeGreaterThan(0);
	});

	it("@spec:AC-157 o Kanban desenha as 7 colunas e os cards da API, com alerta e ticket", async () => {
		installApiMock();
		renderRoute("/pipeline");

		const solar = await screen.findByRole("button", {
			name: "Abrir Solar Tech Engenharia",
		});
		expect(within(solar).getByText("R$ 42.000,00")).toBeInTheDocument();

		// O card da Química Horizonte vem com `has_alert: true` da fixture.
		const alerta = await screen.findByRole("button", {
			name: "Abrir Indústria Química Horizonte",
		});
		expect(
			within(alerta).getByText("🚨 Alerta de inatividade"),
		).toBeInTheDocument();

		const colunas = screen.getAllByRole("heading", { level: 2 });
		expect(colunas).toHaveLength(7);
	});

	it("@spec:AC-158 @spec:AC-195 mover o card chama PATCH /leads/{id}/stage com stage_id e version", async () => {
		const api = installApiMock();
		renderRoute("/pipeline");

		const mover = await screen.findByLabelText(
			"Mover Solar Tech Engenharia para outra etapa",
		);
		fireEvent.change(mover, { target: { value: PIPELINE.stages[1].stage.id } });

		await waitFor(() => {
			const chamada = api.calls.find(
				(call) =>
					call.method === "PATCH" && call.path === "/leads/tenant-lead-1/stage",
			);
			expect(chamada).toBeDefined();
			expect(chamada?.body).toMatchObject({
				stage_id: PIPELINE.stages[1].stage.id,
				version: 3,
			});
		});
		expect(
			await screen.findByText(/Oportunidade movida para 2\. Qualificação/),
		).toBeInTheDocument();
	});

	it("@spec:AC-159 conflito de versão avisa e recarrega o funil", async () => {
		const api = installApiMock({
			"PATCH /leads/:id/stage": () =>
				mockFailures.conflict(
					"VERSION_CONFLICT",
					"O card foi alterado por outra pessoa.",
				),
		});
		renderRoute("/pipeline");

		await screen.findByRole("button", { name: "Abrir Solar Tech Engenharia" });
		const antes = pipelineCalls(api).length;

		fireEvent.change(
			screen.getByLabelText("Mover Solar Tech Engenharia para outra etapa"),
			{ target: { value: PIPELINE.stages[1].stage.id } },
		);

		expect(await screen.findByRole("alert")).toHaveTextContent(
			/Outra pessoa alterou esta oportunidade/,
		);
		await waitFor(() => {
			expect(pipelineCalls(api).length).toBeGreaterThan(antes);
		});
	});

	it("@spec:AC-028 abre a gaveta do lead e registra uma nota na linha do tempo", async () => {
		installApiMock();
		renderRoute("/pipeline");
		await abrirSolar();

		fireEvent.change(screen.getByLabelText("Registrar uma nota"), {
			target: { value: "Enviar proposta revisada na sexta-feira." },
		});
		fireEvent.click(screen.getByRole("button", { name: "Salvar nota" }));
		expect(
			await screen.findByText("Enviar proposta revisada na sexta-feira."),
		).toBeInTheDocument();
	});

	it("@spec:AC-029 @spec:AC-197 atualiza o ticket e exige motivo antes de marcar a oportunidade como perdida", async () => {
		installApiMock();
		renderRoute("/pipeline");
		await abrirSolar();

		fireEvent.click(screen.getByRole("button", { name: "Editar valor" }));
		fireEvent.change(screen.getByLabelText("Ticket estimado (R$)"), {
			target: { value: "60000" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Salvar valor" }));
		expect(
			await screen.findByText(/Valor da oportunidade atualizado/),
		).toBeInTheDocument();

		fireEvent.click(
			screen.getByRole("button", { name: "Marcar como perdido" }),
		);
		expect(
			await screen.findByRole("button", { name: "Confirmar perda" }),
		).toBeDisabled();
		fireEvent.change(screen.getByLabelText("Motivo da perda"), {
			target: { value: "concorrencia" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Confirmar perda" }));
		expect(await screen.findByText(/motivo registrado/)).toBeInTheDocument();
	});

	it("@spec:AC-160 @spec:AC-196 salvar os termos comerciais chama PUT /leads/{id}/commercial-terms", async () => {
		const api = installApiMock();
		renderRoute("/pipeline");
		await abrirSolar();

		fireEvent.click(screen.getByRole("button", { name: "Editar valor" }));
		fireEvent.change(screen.getByLabelText("Ticket estimado (R$)"), {
			target: { value: "60000" },
		});
		fireEvent.change(screen.getByLabelText(/Probabilidade de fechamento/), {
			target: { value: "75" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Salvar valor" }));

		await waitFor(() => {
			const chamada = api.calls.find(
				(call) =>
					call.method === "PUT" &&
					call.path === "/leads/tenant-lead-1/commercial-terms",
			);
			expect(chamada?.body).toMatchObject({
				version: 3,
				ticket_value: 60000,
				close_probability: 75,
			});
		});
	});

	it("@spec:AC-161 confirmar a perda chama POST /leads/{id}/mark-as-lost com o motivo", async () => {
		const api = installApiMock();
		renderRoute("/pipeline");
		await abrirSolar();

		fireEvent.click(
			screen.getByRole("button", { name: "Marcar como perdido" }),
		);
		fireEvent.change(screen.getByLabelText("Motivo da perda"), {
			target: { value: "concorrencia" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Confirmar perda" }));

		await waitFor(() => {
			const chamada = api.calls.find(
				(call) =>
					call.method === "POST" &&
					call.path === "/leads/tenant-lead-1/mark-as-lost",
			);
			expect(chamada?.body).toMatchObject({
				version: 3,
				loss_reason_code: "concorrencia",
			});
		});
		expect(await screen.findByText(/motivo registrado/)).toBeInTheDocument();
	});

	it("@spec:AC-162 a gaveta carrega GET /leads/{id} com contato, data especial e timeline", async () => {
		const api = installApiMock();
		renderRoute("/pipeline");
		await abrirSolar();

		expect(
			await screen.findByText("Marcelo Dias (Decisor)"),
		).toBeInTheDocument();
		expect(
			screen.getByText("Aniversário do decisor em 14/11"),
		).toBeInTheDocument();
		expect(
			screen.getByText("Cliente pediu proposta revisada."),
		).toBeInTheDocument();
		expect(
			api.calls.some(
				(call) => call.method === "GET" && call.path === "/leads/tenant-lead-1",
			),
		).toBe(true);
	});

	it("@spec:AC-200 @spec:AC-205 ficha vazia mostra fallbacks para nome e relacionamentos", async () => {
		testRole.current = "VENDEDOR";
		const emptyDetail = {
			...LEAD_DETAIL,
			lead: {
				...LEAD_DETAIL.lead,
				company_name: "   ",
				trade_name: " ",
				cnpj: " ",
			},
			contacts: [],
			special_dates: [],
			timeline: [],
			fiscal: {
				...LEAD_DETAIL.fiscal,
				cnpj: " ",
				company_size: " ",
				primary_cnae: " ",
				cnae_description: " ",
			},
		};
		installApiMock({
			"GET /leads/:id": () => ({
				body: { success: true, data: emptyDetail },
			}),
		});
		renderRoute("/pipeline");

		fireEvent.click(
			await screen.findByRole("button", {
				name: "Abrir Solar Tech Engenharia",
			}),
		);
		const ficha = await screen.findByRole("dialog", {
			name: "Empresa sem nome",
		});
		expect(within(ficha).getByText(/CNPJ: não informado/)).toBeInTheDocument();
		expect(
			within(ficha).getByText("Nenhum contato cadastrado."),
		).toBeInTheDocument();
		expect(
			within(ficha).getByText("Nenhuma data especial cadastrada."),
		).toBeInTheDocument();
		expect(
			within(ficha).getByText("Nenhuma interação registrada ainda."),
		).toBeInTheDocument();
	});

	it("@spec:AC-163 @spec:AC-198 salvar uma nota chama POST /leads/{id}/timeline-notes e mostra a nota", async () => {
		const api = installApiMock();
		renderRoute("/pipeline");
		await abrirSolar();

		fireEvent.change(screen.getByLabelText("Registrar uma nota"), {
			target: { value: "Reunião confirmada para segunda-feira." },
		});
		fireEvent.click(screen.getByRole("button", { name: "Salvar nota" }));

		await waitFor(() => {
			const chamada = api.calls.find(
				(call) =>
					call.method === "POST" &&
					call.path === "/leads/tenant-lead-1/timeline-notes",
			);
			expect(chamada?.body).toMatchObject({
				type: "NOTE",
				content: "Reunião confirmada para segunda-feira.",
			});
		});
		expect(
			await screen.findByText("Reunião confirmada para segunda-feira."),
		).toBeInTheDocument();
	});

	it("@spec:AC-036 card e ficha mostram data especial, WhatsApp e devolução ao pool", async () => {
		renderRoute("/pipeline");
		await abrirSolar();

		expect(
			await screen.findByText(/CNPJ: 33\.456\.789\/0001-02/),
		).toBeInTheDocument();
		expect(
			screen.getByText("Aniversário do decisor em 14/11"),
		).toBeInTheDocument();
		expect(screen.getByRole("link", { name: "WhatsApp Web" })).toHaveAttribute(
			"href",
			LEAD_DETAIL.contacts[0].whatsapp_url,
		);

		fireEvent.click(screen.getByRole("button", { name: "Devolver ao pool" }));
		expect(
			await screen.findByText(/foi devolvido ao pool de leads/),
		).toBeInTheDocument();
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});

	it("@spec:AC-164 @spec:AC-199 devolver ao pool chama POST /leads/{id}/unlink e fecha a gaveta", async () => {
		const api = installApiMock();
		renderRoute("/pipeline");
		await abrirSolar();

		fireEvent.click(screen.getByRole("button", { name: "Devolver ao pool" }));

		await waitFor(() => {
			expect(
				api.calls.some(
					(call) =>
						call.method === "POST" &&
						call.path === "/leads/tenant-lead-1/unlink",
				),
			).toBe(true);
		});
		await waitFor(() => {
			expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		});
	});

	it("@spec:AC-034 @spec:AC-189 mantém o Administrador na Lista e permite filtrar a equipe e abrir uma ficha", async () => {
		testRole.current = "ADMIN";
		const api = installApiMock();
		renderRoute("/pipeline");

		expect(
			await screen.findByText("Visão da equipe · Lista"),
		).toBeInTheDocument();
		expect(
			await screen.findByLabelText("Filtrar por vendedor"),
		).toBeInTheDocument();
		expect(screen.getByLabelText("Filtrar por cidade")).toBeInTheDocument();
		expect(screen.getByLabelText("Ticket mínimo (R$)")).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: /1\. Novo Lead/ }),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("heading", { name: /^1\./ }),
		).not.toBeInTheDocument();

		fireEvent.change(screen.getByLabelText("Filtrar por vendedor"), {
			target: { value: "user-seller" },
		});
		await waitFor(() => {
			expect(
				api.calls.some(
					(call) =>
						call.method === "GET" &&
						call.path === "/leads/pipeline" &&
						call.url.searchParams.get("assigned_user_id") === "user-seller",
				),
			).toBe(true);
		});

		fireEvent.click(
			(await screen.findAllByRole("button", { name: "Abrir ficha" }))[0],
		);
		expect(await screen.findByRole("dialog")).toBeInTheDocument();
	});

	it("@spec:AC-034 redireciona Captador para o dashboard sem abrir o funil", async () => {
		testRole.current = "CAPTADOR";
		installApiMock();
		renderRoute("/pipeline");

		expect(
			await screen.findByRole("heading", {
				name: "Dashboard de Produtividade do Captador",
			}),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("heading", { name: /^1\./ }),
		).not.toBeInTheDocument();
	});

	it("renderiza 8+ cards na mesma etapa do Kanban sem sm:touch-none bloqueando rolagem por toque", async () => {
		const baseCard = PIPELINE.stages[0].cards[0];
		const oitoCards = Array.from({ length: 8 }, (_, index) => ({
			...baseCard,
			id: `lead-mobile-${index + 1}`,
			lead: {
				...baseCard.lead,
				company_name: `Empresa Kanban ${index + 1}`,
				trade_name: `Empresa Kanban ${index + 1}`,
			},
		}));

		installApiMock({
			"GET /leads/pipeline": () => ({
				body: {
					success: true,
					data: {
						...PIPELINE,
						stages: [
							{
								...PIPELINE.stages[0],
								cards: oitoCards,
								count: oitoCards.length,
							},
							...PIPELINE.stages.slice(1).map((stage) => ({
								...stage,
								cards: [],
								count: 0,
							})),
						],
						totals: { count: oitoCards.length, total_value: 80_000 },
					},
				},
			}),
		});

		renderRoute("/pipeline?view=kanban");

		for (let i = 1; i <= 8; i += 1) {
			const botaoCard = await screen.findByRole("button", {
				name: `Abrir Empresa Kanban ${i}`,
			});
			expect(botaoCard).toBeInTheDocument();
			expect(botaoCard).toHaveClass("touch-manipulation");
			expect(botaoCard).not.toHaveClass("sm:touch-none");
		}
	});
});

describe("progresso do vendedor para o Administrador", () => {
	it("exibe o painel Progresso do vendedor quando o Admin acessa ?seller=<id>", async () => {
		testRole.current = "ADMIN";
		const api = installApiMock();

		renderRoute("/pipeline?view=lista&seller=usr-vendedor-1");

		const painel = await screen.findByTestId("admin-seller-progress");
		expect(painel).toBeInTheDocument();
		expect(
			api.calls.some(
				(call) =>
					call.path === "/leads/pipeline" &&
					call.url.searchParams.get("assigned_user_id") === "usr-vendedor-1" &&
					call.url.searchParams.get("seller_board") === "true",
			),
		).toBe(true);
	});
});
