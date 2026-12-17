import { describe, expect, it } from "vitest";
import {
	addMonthsISO,
	dealBillingStatusOf,
	draftsTotalCents,
	invoiceStatusOf,
	parseMoney,
	parseRate,
	splitInstallments,
} from "./data";

describe("regras do faturamento", () => {
	it("@spec:AC-450 divide o valor em parcelas iguais com o centavo na última e vencimentos mensais", () => {
		const iguais = splitInstallments(
			42000,
			3,
			"2026-11-17",
			"2026-10-17",
			"1.291",
		);
		expect(iguais.map((p) => p.amount)).toEqual([
			"14000.00",
			"14000.00",
			"14000.00",
		]);
		expect(iguais.map((p) => p.due_date)).toEqual([
			"2026-11-17",
			"2026-12-17",
			"2027-01-17",
		]);
		expect(iguais.every((p) => p.invoice_number === "1.291")).toBe(true);

		const quebrado = splitInstallments(100, 3, "2026-01-31", "2026-01-10");
		expect(quebrado.map((p) => p.amount)).toEqual(["33.33", "33.33", "33.34"]);
		expect(draftsTotalCents(quebrado)).toBe(10000);
		// 31/01 + 1 mês = 28/02: o dia é limitado ao fim do mês.
		expect(quebrado[1].due_date).toBe("2026-02-28");
		expect(addMonthsISO("2026-03-31", 1)).toBe("2026-04-30");
	});

	it("@spec:AC-447 deriva o status do negócio e da parcela pelas parcelas e pela data de hoje", () => {
		const hoje = "2026-10-23";
		const base = {
			invoices_total: 0,
			invoices_paid: 0,
			invoiced_amount: 0,
			ticket_value: 42000,
			next_due_date: null,
		};
		expect(dealBillingStatusOf(base, hoje)).toBe("A_FATURAR");
		expect(
			dealBillingStatusOf(
				{
					...base,
					invoices_total: 2,
					invoiced_amount: 42000,
					next_due_date: "2026-10-20",
				},
				hoje,
			),
		).toBe("VENCIDO");
		expect(
			dealBillingStatusOf(
				{
					...base,
					invoices_total: 2,
					invoices_paid: 1,
					invoiced_amount: 28000,
					next_due_date: "2026-12-01",
				},
				hoje,
			),
		).toBe("PARCIAL");
		expect(
			dealBillingStatusOf(
				{
					...base,
					invoices_total: 3,
					invoiced_amount: 42000,
					next_due_date: "2026-11-17",
				},
				hoje,
			),
		).toBe("FATURADO");
		expect(
			dealBillingStatusOf(
				{
					...base,
					invoices_total: 2,
					invoices_paid: 2,
					invoiced_amount: 42000,
				},
				hoje,
			),
		).toBe("PAGO");
		expect(
			invoiceStatusOf({ status: "EM_ABERTO", due_date: "2026-10-01" }, hoje),
		).toBe("VENCIDA");
		expect(
			invoiceStatusOf({ status: "PAGA", due_date: "2026-10-01" }, hoje),
		).toBe("PAGA");
	});

	it("@spec:AC-456 aceita percentual de 0 a 100 com até duas casas e lê valores em reais", () => {
		expect(parseRate("0")).toBe(0);
		expect(parseRate("2,5")).toBe(2.5);
		expect(parseRate("100")).toBe(100);
		expect(parseRate("120")).toBeNull();
		expect(parseRate("1,234")).toBeNull();
		expect(parseRate("abc")).toBeNull();
		expect(parseMoney("14.000,50")).toBe(14000.5);
		expect(parseMoney("14000.5")).toBe(14000.5);
		expect(Number.isNaN(parseMoney("catorze"))).toBe(true);
	});
});
