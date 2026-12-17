import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
	DASHBOARD_FINANCE,
	envelope,
	FINANCE_USER,
	installApiMock,
	meResponse,
	mockFailures,
} from "#/test/apiMock";
import { renderRoute } from "#/test/renderRoute";

function comoFinanceiro(overrides: Parameters<typeof installApiMock>[0] = {}) {
	return installApiMock({
		"GET /auth/me": () => envelope(meResponse(FINANCE_USER)),
		...overrides,
	});
}

describe("dashboard do Financeiro", () => {
	it("@spec:AC-445 o Financeiro vê o próprio painel com os quatro indicadores", async () => {
		const api = comoFinanceiro();
		renderRoute("/dashboard");

		expect(
			await screen.findByRole("heading", { name: "Dashboard Financeiro" }),
		).toBeInTheDocument();
		expect(await screen.findByText("Receita ganha")).toBeInTheDocument();
		expect(screen.getByText("A faturar")).toBeInTheDocument();
		expect(screen.getByText("A receber")).toBeInTheDocument();
		expect(screen.getByText("Recebido no período")).toBeInTheDocument();
		expect(screen.getAllByText(/492\.500,00/).length).toBeGreaterThan(0);
		expect(
			screen.queryByRole("heading", { name: /Dashboard Gerencial/ }),
		).not.toBeInTheDocument();
		expect(api.calls.some((call) => call.path === "/dashboard/finance")).toBe(
			true,
		);
		expect(api.calls.some((call) => call.path === "/dashboard/admin")).toBe(
			false,
		);
	});

	it("@spec:AC-446 sem percentual mostra Sem comissão e a falha oferece Tentar novamente", async () => {
		comoFinanceiro({
			"GET /dashboard/finance": () =>
				envelope({
					...DASHBOARD_FINANCE,
					sellers: DASHBOARD_FINANCE.sellers.map((row) => ({
						...row,
						rate: 0,
						commission_amount: 0,
						payout: null,
					})),
				}),
		});
		renderRoute("/dashboard");
		expect(await screen.findByText("● Sem comissão (0%)")).toBeInTheDocument();
	});

	it("@spec:AC-446 a falha do painel mostra o estado de erro e refaz a consulta", async () => {
		let tentativas = 0;
		comoFinanceiro({
			"GET /dashboard/finance": () => {
				tentativas += 1;
				return tentativas === 1
					? mockFailures.serverError()
					: envelope(DASHBOARD_FINANCE);
			},
		});
		renderRoute("/dashboard");

		expect(
			await screen.findByText("Não foi possível carregar o painel financeiro"),
		).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
		await waitFor(() => expect(tentativas).toBe(2));
		expect(await screen.findByText("Receita ganha")).toBeInTheDocument();
	});
});
