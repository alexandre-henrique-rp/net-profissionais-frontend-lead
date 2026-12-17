import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { todayISO } from "#/features/finance/data";
import {
	envelope,
	FINANCE_USER,
	installApiMock,
	meResponse,
} from "#/test/apiMock";
import { renderRoute } from "#/test/renderRoute";

function comoFinanceiro() {
	return installApiMock({
		"GET /auth/me": () => envelope(meResponse(FINANCE_USER)),
	});
}

function formDo(campo: HTMLElement) {
	const form = campo.closest("form");
	if (!form) throw new Error("formulário não encontrado");
	return within(form);
}

async function linhaDe(nome: string) {
	const tabela = await screen.findByRole("table");
	const tr = within(tabela).getByText(nome).closest("tr");
	if (!tr) throw new Error(`linha de ${nome} não encontrada`);
	return within(tr);
}

describe("comissões e metas (/comissoes)", () => {
	it("@spec:AC-456 percentual padrão 0% mostra Sem comissão e valida a faixa antes de salvar", async () => {
		const api = comoFinanceiro();
		renderRoute("/comissoes?month=2026-10");

		const campo = await screen.findByLabelText(
			"Percentual padrão da corporação",
		);
		expect(screen.getByText("● Sem comissão (0%)")).toBeInTheDocument();
		const form = formDo(campo);

		fireEvent.change(campo, { target: { value: "120" } });
		fireEvent.click(form.getByRole("button", { name: /Salvar/ }));
		expect(
			await screen.findByText(
				"Use um valor entre 0 e 100, com até duas casas decimais.",
			),
		).toBeInTheDocument();
		const salvamentos = () =>
			api.calls.filter((call) => call.path === "/finance/commission-settings");
		expect(salvamentos()).toHaveLength(0);

		fireEvent.change(campo, { target: { value: "2,5" } });
		fireEvent.click(form.getByRole("button", { name: /Salvar/ }));
		await waitFor(() => expect(salvamentos()).toHaveLength(1));
		expect(salvamentos()[0].body).toEqual({ default_rate: 2.5 });
	});

	it("@spec:AC-457 salva a meta do time e a meta do vendedor com o mês", async () => {
		const api = comoFinanceiro();
		renderRoute("/comissoes?month=2026-10");

		const meta = await screen.findByRole("textbox", { name: /Meta do time/ });
		fireEvent.change(meta, { target: { value: "600000" } });
		fireEvent.click(formDo(meta).getByRole("button", { name: /Salvar/ }));
		await waitFor(() =>
			expect(
				api.calls.some((call) => call.path === "/finance/goals/team"),
			).toBe(true),
		);
		const time = api.calls.find((call) => call.path === "/finance/goals/team");
		expect(time?.method).toBe("PUT");
		expect(time?.url.searchParams.get("month")).toBe("2026-10");
		expect(time?.body).toEqual({ amount: 600000 });

		const rafael = await linhaDe("Rafael Nunes");
		fireEvent.click(
			rafael.getByRole("button", { name: "Editar meta de Rafael Nunes" }),
		);
		const campo = screen.getByRole("textbox", { name: "Meta de Rafael Nunes" });
		fireEvent.change(campo, { target: { value: "250000" } });
		fireEvent.keyDown(campo, { key: "Enter" });
		await waitFor(() =>
			expect(
				api.calls.some((call) => call.path === "/finance/goals/user-seller"),
			).toBe(true),
		);
		const vendedor = api.calls.find(
			(call) => call.path === "/finance/goals/user-seller",
		);
		expect(vendedor?.url.searchParams.get("month")).toBe("2026-10");
		expect(vendedor?.body).toEqual({ amount: 250000 });
	});

	it("@spec:AC-458 marca a comissão como paga e desfaz o pagamento com confirmação", async () => {
		const api = comoFinanceiro();
		renderRoute("/comissoes?month=2026-10");

		const mariana = await linhaDe("Mariana Costa");
		expect(mariana.getByText("⏳ PENDENTE")).toBeInTheDocument();
		fireEvent.click(mariana.getByRole("button", { name: "✓ Marcar paga" }));
		fireEvent.click(
			await screen.findByRole("button", { name: "✓ Marcar como paga" }),
		);
		await waitFor(() =>
			expect(
				api.calls.some(
					(call) =>
						call.method === "POST" &&
						call.path === "/finance/commissions/user-mariana/payouts",
				),
			).toBe(true),
		);
		const pagamento = api.calls.find(
			(call) => call.path === "/finance/commissions/user-mariana/payouts",
		);
		expect(pagamento?.body).toEqual({ month: "2026-10", paid_at: todayISO() });

		const vitor = await linhaDe("Vitor Santos");
		expect(vitor.getByText("✓ PAGA 05/11")).toBeInTheDocument();
		fireEvent.click(vitor.getByRole("button", { name: "Desfazer" }));
		fireEvent.click(
			await screen.findByRole("button", { name: "Desfazer pagamento" }),
		);
		await waitFor(() =>
			expect(
				api.calls.some(
					(call) =>
						call.method === "DELETE" &&
						call.path === "/finance/commissions/user-vitor/payouts/2026-10",
				),
			).toBe(true),
		);
	});
});
