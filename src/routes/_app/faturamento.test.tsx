import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
	CAPTADOR_USER,
	envelope,
	FINANCE_USER,
	installApiMock,
	meResponse,
	mockFailures,
	SELLER_USER,
	WON_DEALS_PAGE,
} from "#/test/apiMock";
import { renderRoute } from "#/test/renderRoute";

function comoFinanceiro(overrides: Parameters<typeof installApiMock>[0] = {}) {
	return installApiMock({
		"GET /auth/me": () => envelope(meResponse(FINANCE_USER)),
		...overrides,
	});
}

/** Linha da tabela que contém o nome da empresa. */
async function linha(nome: string) {
	const tabela = await screen.findByRole("table");
	const celula = within(tabela).getByText(nome);
	const tr = celula.closest("tr");
	if (!tr) throw new Error(`linha de ${nome} não encontrada`);
	return within(tr);
}

describe("negócios ganhos (/faturamento)", () => {
	it("@spec:AC-447 cada negócio traz o selo derivado e a ação do status", async () => {
		comoFinanceiro();
		renderRoute("/faturamento");

		const solar = await linha("Solar Tech Engenharia LTDA");
		expect(solar.getByText("A FATURAR")).toBeInTheDocument();
		expect(solar.getByRole("button", { name: /Faturar/ })).toBeInTheDocument();

		const galpao = await linha("Galpão Logístico BR");
		expect(galpao.getByText(/VENCIDO \d+d/)).toBeInTheDocument();
		expect(
			galpao.getByRole("button", { name: /Pagamento/ }),
		).toBeInTheDocument();

		const alfa = await linha("Construtora Alfa S/A");
		expect(alfa.getByText(/PARCIAL 1\/2/)).toBeInTheDocument();
		expect(alfa.getByRole("button", { name: /Faturar/ })).toBeInTheDocument();

		const metal = await linha("Metalúrgica Sul LTDA");
		expect(metal.getByText("PAGO")).toBeInTheDocument();
		expect(metal.getByRole("button", { name: "Ver" })).toBeInTheDocument();
	});

	it("@spec:AC-448 a aba refaz a consulta com o status do filtro", async () => {
		const api = comoFinanceiro();
		renderRoute("/faturamento");
		await screen.findByRole("table");

		fireEvent.click(screen.getByRole("tab", { name: /A faturar/ }));
		await waitFor(() =>
			expect(
				api.calls.some(
					(call) =>
						call.path === "/finance/deals" &&
						call.url.searchParams.get("status") === "A_FATURAR" &&
						call.url.searchParams.get("per_page") === "20",
				),
			).toBe(true),
		);
		expect(screen.getByRole("tab", { name: /A faturar/ })).toHaveAttribute(
			"aria-selected",
			"true",
		);
	});

	it("@spec:AC-448 mostra a falha com Tentar novamente e a lista vazia", async () => {
		let tentativas = 0;
		comoFinanceiro({
			"GET /finance/deals": ({ url }) => {
				if (url.searchParams.get("per_page") !== "20") {
					return envelope(WON_DEALS_PAGE);
				}
				tentativas += 1;
				return tentativas === 1
					? mockFailures.serverError()
					: envelope({
							...WON_DEALS_PAGE,
							items: [],
							meta: { ...WON_DEALS_PAGE.meta, total: 0 },
						});
			},
		});
		renderRoute("/faturamento");

		expect(
			await screen.findByText("Não foi possível carregar os negócios ganhos"),
		).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
		expect(
			await screen.findByText("Nenhum negócio ganho neste período"),
		).toBeInTheDocument();
	});

	it("@spec:AC-449 Vendedor e Captador voltam para o dashboard", async () => {
		for (const pessoa of [SELLER_USER, CAPTADOR_USER]) {
			for (const rota of ["/faturamento", "/comissoes"]) {
				const api = installApiMock({
					"GET /auth/me": () => envelope(meResponse(pessoa)),
				});
				const { unmount } = renderRoute(rota);
				await waitFor(() =>
					expect(
						api.calls.some((call) => call.path.startsWith("/dashboard/")),
					).toBe(true),
				);
				expect(
					api.calls.some(
						(call) =>
							call.path === "/finance/commissions" ||
							(call.path === "/finance/deals" &&
								call.url.searchParams.get("per_page") === "20"),
					),
				).toBe(false);
				unmount();
				const { queryClient } = await import("#/lib/query-client");
				queryClient.clear();
			}
		}
	});
});
