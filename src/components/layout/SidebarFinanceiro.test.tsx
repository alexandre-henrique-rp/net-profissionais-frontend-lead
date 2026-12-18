import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
	envelope,
	FINANCE_USER,
	installApiMock,
	meResponse,
	WON_DEALS_PAGE,
} from "#/test/apiMock";
import { renderRoute } from "#/test/renderRoute";

/** Sessão real do Financeiro: o guard e a sidebar leem o mesmo `/auth/me`. */
function comoFinanceiro(overrides: Parameters<typeof installApiMock>[0] = {}) {
	return installApiMock({
		"GET /auth/me": () => envelope(meResponse(FINANCE_USER)),
		...overrides,
	});
}

describe("sidebar do Financeiro", () => {
	it("@spec:AC-443 mostra só o menu do Financeiro, com o rótulo do papel", async () => {
		comoFinanceiro();
		renderRoute("/dashboard");

		expect(
			await screen.findByRole("link", { name: /Dashboard Financeiro/ }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: /Negócios Ganhos/ }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: /Comissões & Metas/ }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: /Pool de Leads/ }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: /Agenda Pessoal/ }),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("link", { name: /Agenda do Time/ }),
		).not.toBeInTheDocument();
		expect(screen.getAllByText(/Analista Financeiro/).length).toBeGreaterThan(
			0,
		);
		expect(
			screen.queryByRole("link", { name: /Funil de Vendas/ }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("link", { name: /Usuários & Permissões/ }),
		).not.toBeInTheDocument();
	});

	it("@spec:AC-444 o contador de Negócios Ganhos é o total real a faturar", async () => {
		const api = comoFinanceiro({
			"GET /finance/deals": ({ url }) =>
				envelope({
					...WON_DEALS_PAGE,
					meta: {
						...WON_DEALS_PAGE.meta,
						total: url.searchParams.get("status") === "A_FATURAR" ? 7 : 3,
					},
				}),
		});
		renderRoute("/dashboard");

		const link = await screen.findByRole("link", { name: /Negócios Ganhos/ });
		await waitFor(() => expect(link.textContent).toContain("7"));
		const consulta = api.calls.find(
			(call) =>
				call.path === "/finance/deals" &&
				call.url.searchParams.get("status") === "A_FATURAR",
		);
		expect(consulta).toBeDefined();
	});

	it("@spec:AC-444 o contador some quando não há negócio a faturar", async () => {
		comoFinanceiro({
			"GET /finance/deals": () =>
				envelope({
					...WON_DEALS_PAGE,
					meta: { ...WON_DEALS_PAGE.meta, total: 0 },
				}),
		});
		renderRoute("/dashboard");

		const link = await screen.findByRole("link", { name: /Negócios Ganhos/ });
		await waitFor(() =>
			expect(
				screen.getByRole("link", { name: /Pool de Leads/ }),
			).toBeInTheDocument(),
		);
		expect(link.textContent?.replace("Negócios Ganhos", "")).not.toMatch(/\d/);
	});
});
