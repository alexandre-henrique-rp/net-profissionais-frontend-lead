import { QueryClientProvider } from "@tanstack/react-query";
import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { ToastProvider } from "#/components/ui/Toast";
import { LeadDrawer } from "#/features/leads/LeadDrawer";
import { queryClient } from "#/lib/query-client";
import { mockSession, sessionQueryKey } from "#/lib/session";
import { installApiMock, LEAD_DETAIL } from "#/test/apiMock";
import { todayISO } from "./data";

function abrirGaveta() {
	return render(
		<QueryClientProvider client={queryClient}>
			<ToastProvider>
				<LeadDrawer
					leadId={LEAD_DETAIL.id}
					onClose={() => {}}
					onEditTerms={() => {}}
					onMarkLost={() => {}}
					onUnlinked={() => {}}
				/>
			</ToastProvider>
		</QueryClientProvider>,
	);
}

async function secaoFaturamento() {
	return within(
		await screen.findByRole("region", { name: "Faturamento do negócio" }),
	);
}

describe("faturamento na gaveta do lead", () => {
	beforeEach(() => {
		queryClient.setQueryData(sessionQueryKey, {
			...mockSession,
			role: "USUARIO",
			operationalRole: "FINANCEIRO",
		});
	});

	it("@spec:AC-455 o Financeiro vê o faturamento e não vê as ações de venda", async () => {
		installApiMock();
		abrirGaveta();
		const secao = await secaoFaturamento();

		expect(await secao.findByText(/PAGA 01\/11/)).toBeInTheDocument();
		expect(secao.getByText("EM ABERTO")).toBeInTheDocument();
		expect(secao.getByText("● Sem comissão (0%)")).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Editar dados" }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Marcar como perdido" }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Devolver ao pool" }),
		).not.toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Editar valor" }),
		).toBeInTheDocument();
	});

	it("@spec:AC-453 registra o pagamento e confirma quando o valor difere da parcela", async () => {
		const api = installApiMock();
		abrirGaveta();
		const secao = await secaoFaturamento();
		fireEvent.click(
			await secao.findByRole("button", {
				name: "Registrar pagamento da parcela 2/2",
			}),
		);

		const valor = await screen.findByLabelText("Valor recebido (R$) *");
		expect(valor).toHaveValue("16000.00");
		fireEvent.change(valor, { target: { value: "15800" } });
		fireEvent.click(
			screen.getByRole("button", { name: /Confirmar pagamento/ }),
		);

		expect(
			await screen.findByRole("button", { name: "Confirmar mesmo assim" }),
		).toBeInTheDocument();
		const pagamentos = () =>
			api.calls.filter((call) => call.path === "/finance/invoices/inv-2/pay");
		expect(pagamentos()).toHaveLength(0);

		fireEvent.click(
			screen.getByRole("button", { name: "Confirmar mesmo assim" }),
		);
		await waitFor(() => expect(pagamentos()).toHaveLength(1));
		expect(pagamentos()[0].body).toEqual({
			paid_at: todayISO(),
			paid_amount: 15800,
		});
	});

	it("@spec:AC-454 cancelar a parcela exige o motivo", async () => {
		const api = installApiMock();
		abrirGaveta();
		const secao = await secaoFaturamento();
		fireEvent.click(
			await secao.findByRole("button", { name: "Cancelar parcela 2/2" }),
		);

		const enviar = await screen.findByRole("button", {
			name: "✕ Cancelar parcela",
		});
		fireEvent.click(enviar);
		expect(
			await screen.findByText("Informe o motivo do cancelamento."),
		).toBeInTheDocument();
		const cancelamentos = () =>
			api.calls.filter(
				(call) => call.path === "/finance/invoices/inv-2/cancel",
			);
		expect(cancelamentos()).toHaveLength(0);

		fireEvent.change(screen.getByLabelText("Motivo do cancelamento *"), {
			target: { value: "NF substituída por erro no valor" },
		});
		fireEvent.click(enviar);
		await waitFor(() => expect(cancelamentos()).toHaveLength(1));
		expect(cancelamentos()[0].body).toEqual({
			reason: "NF substituída por erro no valor",
		});
	});
});
