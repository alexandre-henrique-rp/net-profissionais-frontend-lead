import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { envelope, installApiMock } from "#/test/apiMock";
import { CnpjCapturePage } from "./CnpjCapturePage";

const navigateMock = vi.fn();

vi.mock("@tanstack/react-router", async () => {
	const actual = await vi.importActual<typeof import("@tanstack/react-router")>(
		"@tanstack/react-router",
	);
	return {
		...actual,
		useNavigate: () => navigateMock,
	};
});

const QUOTA = {
	quotaLimit: 1000000,
	quotaRemaining: 999500,
	rateLimitLimit: 600,
	rateLimitRemaining: 599,
};

function makeCandidate(
	cnpj: string,
	name: string,
	overrides: Record<string, unknown> = {},
) {
	return {
		cnpj,
		companyName: name,
		tradeName: name,
		situacaoCadastral: "Ativa",
		openingDate: "2021-05-10",
		primaryCnae: "6201501",
		cnaeDescription: "Desenvolvimento de programas de computador",
		capitalSocial: 100000,
		companySize: "ME",
		companySizeLabel: "Micro Empresa",
		naturezaJuridica: "Sociedade Empresária Limitada",
		sector: "OUTROS",
		phone1: "3132220000",
		phone2: null,
		email: "contato@empresa.test",
		postalCode: "30140071",
		street: "AV BRASIL",
		number: "100",
		complement: null,
		neighborhood: "FUNCIONARIOS",
		city: "BELO HORIZONTE",
		state: "MG",
		simplesOptante: true,
		meiOptante: false,
		socios: [
			{
				name: "MARIA SILVA",
				role: "Sócio-Administrador",
				ageRange: null,
				entryDate: null,
			},
		],
		alreadyInPool: false,
		cached304: false,
		...overrides,
	};
}

function renderPage() {
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	return render(
		<QueryClientProvider client={client}>
			<CnpjCapturePage />
		</QueryClientProvider>,
	);
}

describe("CnpjCapturePage", () => {
	beforeEach(() => {
		navigateMock.mockReset();
	});

	it("mostra saúde da base, busca catálogos (cidades múltiplas + CNAE), alerta e importa selecionados", async () => {
		const api = installApiMock({
			"GET /integrations/cnpj-capture/status": () =>
				envelope({
					enabled: true,
					baseUrl: "https://cnpj.kingdevtec.com",
					quota: QUOTA,
					health: {
						status: "ok",
						bases: {
							cnpj: {
								ok: true,
								estabelecimentos: 74791846,
								mes_dump: "2026-12",
							},
						},
					},
				}),
			"GET /integrations/cnpj-capture/states": () =>
				envelope([
					{ id: "MG", nome: "Minas Gerais" },
					{ id: "SP", nome: "São Paulo" },
				]),
			"GET /integrations/cnpj-capture/situations": () =>
				envelope([
					{ id: "01", descricao: "Nula" },
					{ id: "02", descricao: "Ativa" },
					{ id: "03", descricao: "Suspensa" },
					{ id: "04", descricao: "Inapta" },
					{ id: "08", descricao: "Baixada" },
				]),
			"GET /integrations/cnpj-capture/legal-natures": () =>
				envelope([
					{ id: "2062", descricao: "Sociedade Empresaria Limitada" },
					{ id: "2135", descricao: "Empresario (Individual)" },
				]),
			"GET /integrations/cnpj-capture/cities": ({ url }) => {
				const uf = url.searchParams.get("estado_id");
				if (uf === "SP") {
					return envelope([
						{ id: "7107", nome: "SAO PAULO" },
						{ id: "6001", nome: "CAMPINAS" },
					]);
				}
				return envelope([
					{ id: "7107", nome: "SAO PAULO" },
					{ id: "6001", nome: "CAMPINAS" },
					{ id: "4123", nome: "BELO HORIZONTE" },
				]);
			},
			"GET /integrations/cnpj-capture/cnaes": ({ url }) => {
				const q = (url.searchParams.get("q") ?? "").toLowerCase();
				const all = [
					{
						codigo: "6201501",
						descricao:
							"Desenvolvimento de programas de computador sob encomenda",
					},
					{
						codigo: "6203100",
						descricao: "Desenvolvimento e licenciamento de software",
					},
					{
						codigo: "6204000",
						descricao: "Consultoria em tecnologia da informação",
					},
				];
				if (q === "ti") {
					return envelope(all);
				}
				return envelope(
					all.filter(
						(c) =>
							c.codigo.includes(q) || c.descricao.toLowerCase().includes(q),
					),
				);
			},
			"POST /integrations/cnpj-capture/search": ({ body }) => {
				const input = body as { cursor?: string };
				if (input.cursor === "cursor-p2") {
					return envelope({
						items: [makeCandidate("33333333000133", "Empresa Página 2")],
						pagination: {
							limite: 20,
							total: null,
							total_limitado: null,
							tem_proxima_pagina: false,
							tem_pagina_anterior: true,
							cursor_consulta_atual: "cursor-p2",
							cursor_pagina_atual: "p2",
							proximo_cursor: null,
							cursor_anterior: "p1",
						},
						filtersApplied: { situacao_cadastral: "02" },
						quota: QUOTA,
						warnings: [],
					});
				}
				return envelope({
					items: [
						makeCandidate("11111111000111", "Empresa Já No Pool", {
							alreadyInPool: true,
							cached304: true,
						}),
						makeCandidate("22222222000122", "Empresa Nova LTDA"),
					],
					pagination: {
						limite: 20,
						total: 10000,
						total_limitado: true,
						tem_proxima_pagina: true,
						tem_pagina_anterior: false,
						cursor_consulta_atual: null,
						cursor_pagina_atual: "p1",
						proximo_cursor: "cursor-p2",
						cursor_anterior: null,
					},
					filtersApplied: { situacao_cadastral: "02" },
					quota: QUOTA,
					warnings: [],
				});
			},
			"POST /integrations/cnpj-capture/import": () => ({
				status: 201,
				body: {
					success: true,
					data: {
						importedCount: 1,
						skippedCount: 0,
						failedCount: 0,
						items: [{ id: "tl-new" }],
						skipped: [],
						failed: [],
					},
				},
			}),
		});

		renderPage();

		expect(await screen.findByText("API Conectada")).toBeInTheDocument();
		expect(screen.getByText(/Base 2026-12/i)).toBeInTheDocument();
		expect(screen.getByText(/999\.500/)).toBeInTheDocument();
		// Bloco antigo "Filtros avançados" foi removido
		expect(screen.queryByText("Filtros avançados")).not.toBeInTheDocument();

		// Adiciona termo em Razão Social ou Nome Fantasia
		const termInput = screen.getByLabelText("Razão Social ou Nome Fantasia");
		fireEvent.change(termInput, { target: { value: "SOLAR" } });
		fireEvent.keyDown(termInput, { key: "Enter" });
		expect(
			screen.getByRole("button", { name: "Remover termo SOLAR" }),
		).toBeInTheDocument();

		// Seleciona Natureza Jurídica via catálogo
		const legalNatureInput = screen.getByLabelText("Natureza Jurídica");
		fireEvent.focus(legalNatureInput);
		fireEvent.click(await screen.findByRole("option", { name: /2062/ }));
		expect(
			screen.getByRole("button", { name: "Remover natureza jurídica" }),
		).toBeInTheDocument();

		// Carrega todas as cidades inicialmente (sem estado_id)
		const citySelect = screen.getByLabelText("Cidade");
		expect(
			await screen.findByRole("option", { name: "BELO HORIZONTE (4123)" }),
		).toBeInTheDocument();
		expect(
			api.calls.some(
				(call) =>
					call.method === "GET" &&
					call.path === "/integrations/cnpj-capture/cities" &&
					!call.url.searchParams.get("estado_id"),
			),
		).toBe(true);

		// Seleciona UF = SP e confirma filtro de cidades por estado
		fireEvent.change(screen.getByLabelText("UF"), { target: { value: "SP" } });
		await waitFor(() => {
			expect(
				screen.queryByRole("option", { name: "BELO HORIZONTE (4123)" }),
			).not.toBeInTheDocument();
		});
		expect(
			api.calls.some(
				(call) =>
					call.method === "GET" &&
					call.path === "/integrations/cnpj-capture/cities" &&
					call.url.searchParams.get("estado_id") === "SP",
			),
		).toBe(true);

		// Seleciona dois CNAEs principais buscando por "ti"
		const primaryInput = screen.getByLabelText("Buscar CNAE principal");
		fireEvent.focus(primaryInput);
		fireEvent.change(primaryInput, { target: { value: "ti" } });
		fireEvent.click(await screen.findByRole("option", { name: /6201501/ }));
		fireEvent.change(primaryInput, { target: { value: "ti" } });
		fireEvent.click(await screen.findByRole("option", { name: /6203100/ }));

		// Seleciona CNAE secundário (Sub-CNAE) separado
		fireEvent.keyDown(primaryInput, { key: "Escape" });
		const secondaryInput = screen.getByLabelText("Buscar CNAE secundário");
		fireEvent.focus(secondaryInput);
		fireEvent.change(secondaryInput, { target: { value: "ti" } });
		fireEvent.click(await screen.findByRole("option", { name: /6204000/ }));

		expect(
			screen.getByRole("button", { name: "Remover CNAE 6201501" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Remover CNAE 6203100" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Remover CNAE 6204000" }),
		).toBeInTheDocument();

		// Seleciona duas cidades no select e verifica aviso de múltiplas cidades + CNAE
		fireEvent.change(citySelect, { target: { value: "7107" } });
		fireEvent.change(citySelect, { target: { value: "6001" } });

		expect(
			screen.getByRole("button", { name: "Remover cidade SAO PAULO" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Remover cidade CAMPINAS" }),
		).toBeInTheDocument();
		expect(screen.getByTestId("multicity-cnae-warning")).toBeInTheDocument();

		// Preenche bairro, CEP, DDD, capital social e toggles adicionais
		const bairroInput = screen.getByLabelText("Bairro");
		fireEvent.change(bairroInput, { target: { value: "centro" } });
		fireEvent.keyDown(bairroInput, { key: "Enter" });
		expect(
			screen.getByRole("button", { name: "Remover bairro CENTRO" }),
		).toBeInTheDocument();

		const cepInput = screen.getByLabelText("CEP");
		fireEvent.change(cepInput, { target: { value: "01001-000" } });
		fireEvent.keyDown(cepInput, { key: "Enter" });
		expect(
			screen.getByRole("button", { name: "Remover cep 01001000" }),
		).toBeInTheDocument();

		const dddInput = screen.getByLabelText("DDD");
		fireEvent.change(dddInput, { target: { value: "11" } });
		fireEvent.keyDown(dddInput, { key: "Enter" });
		expect(
			screen.getByRole("button", { name: "Remover ddd 11" }),
		).toBeInTheDocument();

		fireEvent.change(screen.getByLabelText("Capital social mínimo (R$)"), {
			target: { value: "50000" },
		});
		fireEvent.change(screen.getByLabelText("Capital social máximo (R$)"), {
			target: { value: "500000" },
		});

		const excluirMei = screen.getByRole("switch", { name: "Excluir MEI" });
		const somenteMei = screen.getByRole("switch", { name: "Somente MEI" });
		fireEvent.click(excluirMei);
		expect(excluirMei).toHaveAttribute("aria-checked", "true");
		// Exclusividade mútua
		fireEvent.click(somenteMei);
		expect(somenteMei).toHaveAttribute("aria-checked", "true");
		expect(excluirMei).toHaveAttribute("aria-checked", "false");

		fireEvent.click(screen.getByRole("switch", { name: "Somente matriz" }));
		fireEvent.click(screen.getByRole("switch", { name: "Com e-mail" }));

		fireEvent.click(screen.getByRole("button", { name: "Buscar empresas" }));

		expect(await screen.findByText("Empresa Já No Pool")).toBeInTheDocument();
		expect(
			api.calls.some(
				(call) =>
					call.method === "POST" &&
					call.path === "/integrations/cnpj-capture/search" &&
					(call.body as { termo?: string })?.termo === "SOLAR" &&
					(call.body as { natureza_juridica_id?: string })
						?.natureza_juridica_id === "2062" &&
					(call.body as { cidade_id?: string })?.cidade_id === "7107,6001" &&
					(call.body as { bairro?: string })?.bairro === "CENTRO" &&
					(call.body as { cep?: string })?.cep === "01001000" &&
					(call.body as { ddd?: string })?.ddd === "11" &&
					(call.body as { capital_social_min?: number })?.capital_social_min ===
						50000 &&
					(call.body as { capital_social_max?: number })?.capital_social_max ===
						500000 &&
					(call.body as { somente_mei?: boolean })?.somente_mei === true &&
					(call.body as { somente_matriz?: boolean })?.somente_matriz ===
						true &&
					(call.body as { com_email?: boolean })?.com_email === true &&
					(call.body as { atividade_principal_id?: string })
						?.atividade_principal_id === "6201501,6203100" &&
					(call.body as { atividade_secundaria_id?: string })
						?.atividade_secundaria_id === "6204000",
			),
		).toBe(true);
		expect(screen.getByText("Cache 304")).toBeInTheDocument();
		expect(screen.getByText("Já no Pool")).toBeInTheDocument();
		expect(
			screen.queryByLabelText("Categoria interna"),
		).not.toBeInTheDocument();
		expect(
			screen.queryByLabelText("Temperatura dos leads"),
		).not.toBeInTheDocument();
		expect(
			screen.getByLabelText("Selecionar Empresa Já No Pool"),
		).toBeDisabled();

		// Seleciona a empresa disponível e importa
		fireEvent.click(screen.getByLabelText("Selecionar Empresa Nova LTDA"));
		fireEvent.click(
			screen.getByRole("button", {
				name: "Importar selecionados para o Pool (1)",
			}),
		);

		expect(
			await screen.findByText(/1 lead\(s\) importado\(s\) para o Pool/i),
		).toBeInTheDocument();
		expect(
			api.calls.some(
				(call) =>
					call.method === "POST" &&
					call.path === "/integrations/cnpj-capture/import" &&
					(call.body as { cnpjs?: string[] })?.cnpjs?.[0] === "22222222000122",
			),
		).toBe(true);

		// Avança usando proximo_cursor (página 2 com total: null NÃO exibe o total anterior)
		expect(screen.getByText("+10.000")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Próxima página →" }));
		expect(await screen.findByText("Empresa Página 2")).toBeInTheDocument();
		expect(screen.queryByText("+10.000")).not.toBeInTheDocument();
		expect(screen.getAllByText(/Página 2/).length).toBeGreaterThanOrEqual(1);
		expect(
			api.calls.some(
				(call) =>
					call.method === "POST" &&
					call.path === "/integrations/cnpj-capture/search" &&
					(call.body as { cursor?: string })?.cursor === "cursor-p2",
			),
		).toBe(true);
	});

	it("exibe link de upgrade quando cota mensal é esgotada (429 quota_exceeded)", async () => {
		installApiMock({
			"GET /integrations/cnpj-capture/status": () =>
				envelope({
					enabled: true,
					baseUrl: "https://cnpj.kingdevtec.com",
					quota: null,
				}),
			"POST /integrations/cnpj-capture/search": () => ({
				status: 429,
				body: {
					success: false,
					error: {
						code: "CNPJ_API_QUOTA_EXCEEDED",
						message: "cota mensal do plano esgotada",
						details: { upgrade_url: "https://cnpj.kingdevtec.com/planos" },
					},
				},
			}),
		});

		renderPage();
		fireEvent.click(screen.getByRole("button", { name: "Buscar empresas" }));

		const alert = await screen.findByRole("alert");
		expect(alert).toHaveTextContent(/cota mensal/i);
		const link = screen.getByRole("link", { name: "Ver planos" });
		expect(link).toHaveAttribute("href", "https://cnpj.kingdevtec.com/planos");
	});

	it("exibe mensagem clara para erro 503 (consulta_demorou_demais)", async () => {
		installApiMock({
			"GET /integrations/cnpj-capture/status": () =>
				envelope({
					enabled: true,
					baseUrl: "https://cnpj.kingdevtec.com",
					quota: null,
				}),
			"POST /integrations/cnpj-capture/search": () => ({
				status: 503,
				body: {
					success: false,
					error: {
						code: "CNPJ_API_TIMEOUT",
						message: "A consulta demorou demais na API de CNPJ.",
					},
				},
			}),
		});

		renderPage();
		fireEvent.click(screen.getByRole("button", { name: "Buscar empresas" }));

		expect(await screen.findByRole("alert")).toHaveTextContent(
			/demorou demais/i,
		);
	});

	it("consulta CNPJ único e exibe indicação de Cache 304", async () => {
		installApiMock({
			"GET /integrations/cnpj-capture/status": () =>
				envelope({
					enabled: true,
					baseUrl: "https://cnpj.kingdevtec.com",
					quota: QUOTA,
				}),
			"GET /integrations/cnpj-capture/cnpj/:cnpj": () =>
				envelope({
					item: makeCandidate("00000000000191", "BANCO DO BRASIL SA", {
						cached304: true,
					}),
					quota: QUOTA,
				}),
		});

		renderPage();
		fireEvent.click(screen.getByRole("tab", { name: "Consultar CNPJ único" }));
		fireEvent.change(screen.getByPlaceholderText("00.000.000/0001-91"), {
			target: { value: "00000000000191" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Consultar" }));

		await waitFor(() =>
			expect(screen.getByText("BANCO DO BRASIL SA")).toBeInTheDocument(),
		);
		expect(
			screen.getByText(/Cache 304 — sem consumo de cota/i),
		).toBeInTheDocument();
	});

	it("limpa chips de CNAE e cidades ao clicar em Limpar filtros", async () => {
		installApiMock({
			"GET /integrations/cnpj-capture/status": () =>
				envelope({
					enabled: true,
					baseUrl: "https://cnpj.kingdevtec.com",
					quota: QUOTA,
				}),
			"GET /integrations/cnpj-capture/cities": () =>
				envelope([{ id: "7107", nome: "SAO PAULO" }]),
			"GET /integrations/cnpj-capture/cnaes": () =>
				envelope([
					{ codigo: "6201501", descricao: "Desenvolvimento de software" },
				]),
			"GET /integrations/cnpj-capture/legal-natures": () =>
				envelope([{ id: "2062", descricao: "Sociedade Empresaria Limitada" }]),
		});

		renderPage();

		const termInput = screen.getByLabelText("Razão Social ou Nome Fantasia");
		fireEvent.change(termInput, { target: { value: "SOLAR" } });
		fireEvent.keyDown(termInput, { key: "Enter" });

		const legalNatureInput = screen.getByLabelText("Natureza Jurídica");
		fireEvent.focus(legalNatureInput);
		fireEvent.click(await screen.findByRole("option", { name: /2062/ }));

		const citySelect = screen.getByLabelText("Cidade");
		await screen.findByRole("option", { name: "SAO PAULO (7107)" });
		fireEvent.change(citySelect, { target: { value: "7107" } });

		const primaryInput = screen.getByLabelText("Buscar CNAE principal");
		fireEvent.focus(primaryInput);
		fireEvent.click(await screen.findByRole("option", { name: /6201501/ }));

		const bairroInput = screen.getByLabelText("Bairro");
		fireEvent.change(bairroInput, { target: { value: "centro" } });
		fireEvent.keyDown(bairroInput, { key: "Enter" });
		fireEvent.click(screen.getByRole("switch", { name: "Somente MEI" }));

		expect(
			screen.getByRole("button", { name: "Remover termo SOLAR" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Remover natureza jurídica" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Remover cidade SAO PAULO" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Remover CNAE 6201501" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Remover bairro CENTRO" }),
		).toBeInTheDocument();
		expect(screen.getByRole("switch", { name: "Somente MEI" })).toHaveAttribute(
			"aria-checked",
			"true",
		);

		fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));

		expect(
			screen.queryByRole("button", { name: "Remover termo SOLAR" }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Remover natureza jurídica" }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Remover cidade SAO PAULO" }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Remover CNAE 6201501" }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Remover bairro CENTRO" }),
		).not.toBeInTheDocument();
		expect(screen.getByRole("switch", { name: "Somente MEI" })).toHaveAttribute(
			"aria-checked",
			"false",
		);
	});

	it("mostra mensagem da API em 422 filtro_invalido e dica de acentos no bairro", async () => {
		installApiMock({
			"GET /integrations/cnpj-capture/status": () =>
				envelope({
					enabled: true,
					baseUrl: "https://cnpj.kingdevtec.com",
					quota: null,
				}),
			"POST /integrations/cnpj-capture/search": () => ({
				status: 422,
				body: {
					success: false,
					error: {
						code: "CNPJ_FILTER_INVALID",
						message: "somente_fixo e somente_celular não combinam",
					},
				},
			}),
		});

		renderPage();
		expect(screen.getByText(/diferencia acentos/i)).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "Buscar empresas" }));
		expect(await screen.findByRole("alert")).toHaveTextContent(
			"somente_fixo e somente_celular não combinam",
		);
	});

	it("valida capital mínimo > máximo e limites de termos/bairros/CEPs/DDDs antes de chamar a API", async () => {
		const api = installApiMock({
			"GET /integrations/cnpj-capture/status": () =>
				envelope({
					enabled: true,
					baseUrl: "https://cnpj.kingdevtec.com",
					quota: QUOTA,
				}),
		});

		renderPage();

		// Capital mínimo > máximo bloqueia sem chamar API
		fireEvent.change(screen.getByLabelText("Capital social mínimo (R$)"), {
			target: { value: "100000" },
		});
		fireEvent.change(screen.getByLabelText("Capital social máximo (R$)"), {
			target: { value: "50000" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Buscar empresas" }));
		expect(await screen.findByRole("alert")).toHaveTextContent(
			/capital social mínimo não pode ser maior/i,
		);
		expect(
			api.calls.some(
				(call) =>
					call.method === "POST" &&
					call.path === "/integrations/cnpj-capture/search",
			),
		).toBe(false);

		// Limite de 10 termos
		const termInput = screen.getByLabelText("Razão Social ou Nome Fantasia");
		for (let i = 1; i <= 11; i += 1) {
			fireEvent.change(termInput, { target: { value: `SOLAR${i}` } });
			fireEvent.keyDown(termInput, { key: "Enter" });
		}
		expect(await screen.findByRole("alert")).toHaveTextContent(
			"Máximo de 10 termos por busca.",
		);

		// Limite de 20 bairros
		const bairroInput = screen.getByLabelText("Bairro");
		for (let i = 1; i <= 21; i += 1) {
			fireEvent.change(bairroInput, { target: { value: `BAIRRO${i}` } });
			fireEvent.keyDown(bairroInput, { key: "Enter" });
		}
		expect(await screen.findByRole("alert")).toHaveTextContent(
			"Máximo de 20 bairros por busca.",
		);

		// Limite de 10 CEPs
		const cepInput = screen.getByLabelText("CEP");
		for (let i = 0; i < 11; i += 1) {
			fireEvent.change(cepInput, {
				target: { value: String(1001000 + i).padStart(8, "0") },
			});
			fireEvent.keyDown(cepInput, { key: "Enter" });
		}
		expect(await screen.findByRole("alert")).toHaveTextContent(
			"Máximo de 10 CEPs por busca.",
		);

		// Limite de 20 DDDs
		const dddInput = screen.getByLabelText("DDD");
		for (let i = 10; i <= 30; i += 1) {
			fireEvent.change(dddInput, { target: { value: String(i) } });
			fireEvent.keyDown(dddInput, { key: "Enter" });
		}
		expect(await screen.findByRole("alert")).toHaveTextContent(
			"Máximo de 20 DDDs por busca.",
		);
	});
});
