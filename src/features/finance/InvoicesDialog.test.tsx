import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { queryClient } from "#/lib/query-client";
import { mockSession, sessionQueryKey } from "#/lib/session";
import { installApiMock, mockFailures, WON_DEALS } from "#/test/apiMock";
import type { WonDeal } from "./data";
import { InvoicesDialog } from "./InvoicesDialog";

const DEAL = WON_DEALS[0] as unknown as WonDeal;

function abrir() {
	return render(
		<QueryClientProvider client={queryClient}>
			<InvoicesDialog
				open
				deal={DEAL}
				invoices={[]}
				onClose={() => {}}
				onSaved={() => {}}
				onStale={() => {}}
			/>
		</QueryClientProvider>,
	);
}

/** Gera 3 parcelas com 1º vencimento no futuro (independe da data de hoje). */
function gerarTres() {
	fireEvent.change(screen.getByLabelText("Parcelas"), {
		target: { value: "3" },
	});
	fireEvent.change(screen.getByLabelText("1º vencimento"), {
		target: { value: "2099-01-31" },
	});
	fireEvent.change(screen.getByLabelText("NF das parcelas"), {
		target: { value: "1.291" },
	});
	fireEvent.click(screen.getByRole("button", { name: "Gerar parcelas" }));
}

function chamadasPut(api: ReturnType<typeof installApiMock>) {
	return api.calls.filter(
		(call) =>
			call.method === "PUT" &&
			call.path === `/finance/deals/${DEAL.id}/invoices`,
	);
}

describe("faturar negócio em parcelas", () => {
	beforeEach(() => {
		queryClient.setQueryData(sessionQueryKey, {
			...mockSession,
			role: "USUARIO",
			operationalRole: "FINANCEIRO",
		});
	});

	it("@spec:AC-450 gera parcelas iguais com vencimentos mensais e salva com a versão", async () => {
		const api = installApiMock();
		abrir();
		gerarTres();

		expect(screen.getByLabelText("Parcela 1 de 3, valor")).toHaveValue(
			"14000.00",
		);
		expect(screen.getByLabelText("Parcela 3 de 3, valor")).toHaveValue(
			"14000.00",
		);
		expect(screen.getByLabelText("Parcela 1 de 3, vencimento")).toHaveValue(
			"2099-01-31",
		);
		expect(screen.getByLabelText("Parcela 2 de 3, vencimento")).toHaveValue(
			"2099-02-28",
		);
		expect(screen.getByLabelText("Parcela 3 de 3, vencimento")).toHaveValue(
			"2099-03-31",
		);
		expect(
			screen.getByText(/Parcelas somam R\$\s42\.000,00 de R\$\s42\.000,00/),
		).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: /Salvar faturamento/ }));
		await waitFor(() => expect(chamadasPut(api)).toHaveLength(1));
		const body = chamadasPut(api)[0].body as {
			version: number;
			invoices: Array<{
				installment: number;
				amount: number;
				due_date: string;
				invoice_number: string;
			}>;
		};
		expect(body.version).toBe(DEAL.version);
		expect(body.invoices.map((i) => i.amount)).toEqual([14000, 14000, 14000]);
		expect(body.invoices.map((i) => i.installment)).toEqual([1, 2, 3]);
		expect(body.invoices.every((i) => i.invoice_number === "1.291")).toBe(true);
	});

	it("@spec:AC-451 parcelas que não fecham o valor só salvam depois de confirmar", async () => {
		const api = installApiMock();
		abrir();
		gerarTres();
		fireEvent.change(screen.getByLabelText("Parcela 3 de 3, valor"), {
			target: { value: "1000" },
		});

		expect(
			screen.getByText("As parcelas não fecham o valor do negócio"),
		).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: /Salvar faturamento/ }));
		expect(
			await screen.findByRole("button", { name: "Salvar mesmo assim" }),
		).toBeInTheDocument();
		expect(chamadasPut(api)).toHaveLength(0);

		fireEvent.click(screen.getByRole("button", { name: "Salvar mesmo assim" }));
		await waitFor(() => expect(chamadasPut(api)).toHaveLength(1));
	});

	it("@spec:AC-452 vencimento antes da emissão bloqueia e NF repetida mostra o aviso", async () => {
		const api = installApiMock({
			"PUT /finance/deals/:id/invoices": () =>
				mockFailures.conflict("INVOICE_NUMBER_TAKEN", "NF já usada."),
		});
		abrir();
		gerarTres();
		fireEvent.change(screen.getByLabelText("Parcela 2 de 3, vencimento"), {
			target: { value: "2000-01-01" },
		});
		fireEvent.click(screen.getByRole("button", { name: /Salvar faturamento/ }));

		expect(await screen.findByText("Vencimento inválido")).toBeInTheDocument();
		expect(chamadasPut(api)).toHaveLength(0);

		fireEvent.change(screen.getByLabelText("Parcela 2 de 3, vencimento"), {
			target: { value: "2099-02-28" },
		});
		fireEvent.click(screen.getByRole("button", { name: /Salvar faturamento/ }));
		expect(
			await screen.findByText("Nota fiscal já registrada"),
		).toBeInTheDocument();
		expect(chamadasPut(api)).toHaveLength(1);
	});
});
