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
			"GET /integrations/cnpj-capture/cnaes": () =>
				envelope([
					{
						codigo: "6203100",
						descricao: "Desenvolvimento e licenciamento de software",
					},
				]),
			"POST /integrations/cnpj-capture/search": ({ body }) => {
				const input = body as { cursor?: string };
				if (input.cursor === "cursor-p2") {
					return envelope({
						items: [makeCandidate("33333333000133", "Empresa Página 2")],
						pagination: {
							limite: 20,
							total: 100000,
							total_limitado: true,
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
						total: 100000,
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

		// Seleciona CNAE principal via catálogo
		fireEvent.change(
			screen.getByPlaceholderText("Buscar CNAE por nome ou prefixo"),
			{ target: { value: "6203" } },
		);
		fireEvent.click(await screen.findByText("6203100"));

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

		fireEvent.click(screen.getByRole("button", { name: "Buscar empresas" }));

		expect(await screen.findByText("Empresa Já No Pool")).toBeInTheDocument();
		expect(
			api.calls.some(
				(call) =>
					call.method === "POST" &&
					call.path === "/integrations/cnpj-capture/search" &&
					(call.body as { cidade_id?: string })?.cidade_id === "7107,6001" &&
					(call.body as { atividade_principal_id?: string })
						?.atividade_principal_id === "6203100",
			),
		).toBe(true);
		expect(screen.getByText("Cache 304")).toBeInTheDocument();
		expect(screen.getByText("Já no Pool")).toBeInTheDocument();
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

		// Avança usando proximo_cursor
		fireEvent.click(screen.getByRole("button", { name: "Próxima página →" }));
		expect(await screen.findByText("Empresa Página 2")).toBeInTheDocument();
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
});
