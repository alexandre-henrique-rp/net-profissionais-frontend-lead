import { describe, expect, it } from "vitest";
import { leadDisplayName } from "./display";
import {
	formatCep,
	formatDocument,
	formatPhone,
	maskCep,
	maskPhone,
	onlyDigits,
} from "./masks";

describe("máscaras de exibição", () => {
	it("CEP: digita e mostra com traço; guardado vira 00000-000", () => {
		expect(maskCep("01310100")).toBe("01310-100");
		expect(maskCep("01310")).toBe("01310");
		expect(formatCep("01310100")).toBe("01310-100");
		expect(onlyDigits("01310-100")).toBe("01310100");
	});

	it("telefone: fixo, celular e DDI 55", () => {
		expect(maskPhone("1133334444")).toBe("(11) 3333-4444");
		expect(maskPhone("11988887777")).toBe("(11) 98888-7777");
		expect(maskPhone("5511988887777")).toBe("+55 (11) 98888-7777");
		expect(formatPhone("31988887777")).toBe("(31) 98888-7777");
		expect(formatPhone("123")).toBe("123");
	});

	it("documento: CNPJ ou CPF pelo tamanho @spec:AC-307", () => {
		expect(formatDocument("33456789000102")).toBe("33.456.789/0001-02");
		expect(formatDocument("12345678901")).toBe("123.456.789-01");
		expect(formatDocument(null)).toBe("");
	});
});

describe("nome de exibição do lead", () => {
	it("PJ usa razão social, depois fantasia", () => {
		expect(
			leadDisplayName({
				person_type: "PJ",
				company_name: "Solar LTDA",
				trade_name: "Solar",
				contact_name: "Ana",
			}),
		).toBe("Solar LTDA");
		expect(leadDisplayName({ person_type: "PJ", trade_name: "Solar" })).toBe(
			"Solar",
		);
	});

	it("PF (CPF) mostra o nome do contato @spec:AC-309", () => {
		expect(
			leadDisplayName({
				person_type: "PF",
				company_name: null,
				trade_name: null,
				contact_name: "Maria da Silva",
			}),
		).toBe("Maria da Silva");
	});
});
