import { QueryClientProvider } from "@tanstack/react-query";
import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LeadEditDialog } from "#/features/leads/LeadEditDialog";
import { type LeadDetail, leadQueryKey } from "#/features/pipeline/api";
import { queryClient } from "#/lib/query-client";
import { CNPJ_LOOKUP, installApiMock, LEAD_DETAIL } from "#/test/apiMock";

/** Ficha da gaveta com o shape que o diálogo consome. */
function ficha(overrides: Record<string, unknown> = {}): LeadDetail {
	return {
		...(LEAD_DETAIL as unknown as LeadDetail),
		...overrides,
	} as LeadDetail;
}

function renderDialog(lead: LeadDetail = ficha()) {
	return render(
		<QueryClientProvider client={queryClient}>
			<LeadEditDialog open lead={lead} onClose={() => {}} />
		</QueryClientProvider>,
	);
}

describe("Diálogo de edição dos dados do lead", () => {
	it("@spec:AC-246 abre com os dados do lead e salva as alterações do vendedor", async () => {
		const api = installApiMock({
			"PATCH /leads/:id": () => ({
				body: {
					success: true,
					data: { ...LEAD_DETAIL, version: 4 },
				},
			}),
		});
		renderDialog();

		const dialog = await screen.findByRole("dialog", {
			name: "Editar dados do lead",
		});

		const razao = within(dialog).getByLabelText("Razão social");
		expect(razao).toHaveValue("Solar Tech Engenharia");

		fireEvent.change(razao, {
			target: { value: "Solar Villa Comércio LTDA" },
		});
		fireEvent.change(within(dialog).getByLabelText("Cidade"), {
			target: { value: "São Paulo" },
		});
		fireEvent.click(within(dialog).getByRole("button", { name: "Quente" }));
		fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));

		await waitFor(() => {
			const chamada = api.calls.find(
				(call) =>
					call.method === "PATCH" && call.path === "/leads/tenant-lead-1",
			);
			expect(chamada).toBeDefined();
			expect(chamada?.body).toMatchObject({
				version: 3,
				lead: {
					company_name: "Solar Villa Comércio LTDA",
					city: "São Paulo",
					temperature: "QUENTE",
				},
			});
		});
	});

	it("@spec:AC-249 atualiza a ficha em cache para a gaveta e o card mostrarem a razão social nova", async () => {
		installApiMock({
			"PATCH /leads/:id": () => ({
				body: {
					success: true,
					data: {
						...LEAD_DETAIL,
						version: 4,
						lead: {
							...(LEAD_DETAIL as unknown as LeadDetail).lead,
							company_name: "Solar Villa Comércio LTDA",
						},
					},
				},
			}),
		});
		renderDialog();

		const dialog = await screen.findByRole("dialog", {
			name: "Editar dados do lead",
		});
		fireEvent.change(within(dialog).getByLabelText("Razão social"), {
			target: { value: "Solar Villa Comércio LTDA" },
		});
		fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));

		await waitFor(() => {
			const atualizado = queryClient.getQueryData(
				leadQueryKey("tenant-lead-1"),
			) as LeadDetail | undefined;
			expect(atualizado?.lead.company_name).toBe("Solar Villa Comércio LTDA");
			expect(atualizado?.version).toBe(4);
		});
	});

	it("@spec:AC-248 mantém o documento travado e fora do payload", async () => {
		const api = installApiMock({
			"PATCH /leads/:id": () => ({
				body: { success: true, data: { ...LEAD_DETAIL, version: 4 } },
			}),
		});
		renderDialog();

		const dialog = await screen.findByRole("dialog", {
			name: "Editar dados do lead",
		});
		const documento = within(dialog).getByLabelText(/^CNPJ/);

		expect(documento).toBeDisabled();
		expect(documento).toHaveValue("33.456.789/0001-02");

		fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));

		await waitFor(() => {
			const chamada = api.calls.find((call) => call.method === "PATCH");
			expect(chamada).toBeDefined();
			expect(chamada?.body).not.toHaveProperty("cnpj");
			expect(chamada?.body).not.toHaveProperty("cpf");
		});
	});

	it("@spec:AC-279 avisa que o documento identifica o lead e não muda por edição", async () => {
		installApiMock();
		renderDialog();

		const dialog = await screen.findByRole("dialog", {
			name: "Editar dados do lead",
		});

		expect(
			await within(dialog).findByText(
				"O documento identifica o lead e não muda por edição.",
			),
		).toBeInTheDocument();
	});

	it("@spec:AC-280 convida a adicionar contato quando o lead não tem nenhum", async () => {
		installApiMock();
		renderDialog(ficha({ contacts: [] }));

		const dialog = await screen.findByRole("dialog", {
			name: "Editar dados do lead",
		});
		fireEvent.click(within(dialog).getByRole("tab", { name: "Contatos (0)" }));

		expect(
			await within(dialog).findByText(/Nenhum contato cadastrado/),
		).toBeInTheDocument();
		expect(
			within(dialog).getByRole("button", { name: "+ Adicionar contato" }),
		).toBeInTheDocument();
	});

	it("mostra o erro da API sem fechar o diálogo", async () => {
		installApiMock({
			"PATCH /leads/:id": () => ({
				status: 409,
				body: {
					success: false,
					error: {
						code: "VERSION_CONFLICT",
						message: "A ficha deste lead mudou em outra aba.",
					},
				},
			}),
		});
		renderDialog();

		const dialog = await screen.findByRole("dialog", {
			name: "Editar dados do lead",
		});
		fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));

		expect(
			await within(dialog).findByText("A ficha deste lead mudou em outra aba."),
		).toBeInTheDocument();
	});

	it("CEP completo preenche o endereço pelo ViaCEP, mas segue editável, e salva só dígitos @spec:AC-308", async () => {
		const api = installApiMock({
			"PATCH /leads/:id": () => ({
				body: { success: true, data: { ...LEAD_DETAIL, version: 4 } },
			}),
		});
		const viacep = vi.fn(
			async () =>
				new Response(
					JSON.stringify({
						logradouro: "Avenida Paulista",
						bairro: "Bela Vista",
						localidade: "São Paulo",
						uf: "SP",
					}),
				),
		);
		const fetchOriginal = globalThis.fetch;
		globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) =>
			String(input).includes("viacep.com.br")
				? viacep()
				: fetchOriginal(input, init)) as typeof fetch;

		try {
			renderDialog();
			const dialog = await screen.findByRole("dialog", {
				name: "Editar dados do lead",
			});

			fireEvent.change(within(dialog).getByLabelText(/^CEP/), {
				target: { value: "01310100" },
			});

			await waitFor(() =>
				expect(within(dialog).getByLabelText("Rua")).toHaveValue(
					"Avenida Paulista",
				),
			);
			expect(within(dialog).getByLabelText(/^CEP/)).toHaveValue("01310-100");
			expect(within(dialog).getByLabelText("Cidade")).toHaveValue("São Paulo");

			// Edição manual depois do preenchimento automático.
			fireEvent.change(within(dialog).getByLabelText("Rua"), {
				target: { value: "Av. Paulista, lado par" },
			});
			fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));

			await waitFor(() => {
				const chamada = api.calls.find((call) => call.method === "PATCH");
				expect(chamada?.body).toMatchObject({
					lead: { postal_code: "01310100", street: "Av. Paulista, lado par" },
				});
			});
		} finally {
			globalThis.fetch = fetchOriginal;
		}
	});

	it("telefone aparece com máscara e vai para a API só com dígitos @spec:AC-307", async () => {
		const api = installApiMock({
			"PATCH /leads/:id": () => ({
				body: { success: true, data: { ...LEAD_DETAIL, version: 4 } },
			}),
		});
		renderDialog();
		const dialog = await screen.findByRole("dialog", {
			name: "Editar dados do lead",
		});

		fireEvent.click(within(dialog).getByRole("tab", { name: /Contatos/ }));
		const telefone = within(dialog).getAllByLabelText("Telefone")[0];
		fireEvent.change(telefone, { target: { value: "31999998888" } });
		expect(telefone).toHaveValue("(31) 99999-8888");

		fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));

		await waitFor(() => {
			const chamada = api.calls.find((call) => call.method === "PATCH");
			expect(
				(chamada?.body as { contacts: Array<{ phone: string }> }).contacts[0]
					.phone,
			).toBe("31999998888");
		});
	});

	it("Atualizar pela Receita mostra as diferenças e só preenche o formulário ao aplicar @spec:AC-311", async () => {
		const api = installApiMock({
			"GET /integrations/cnpj/:cnpj": () => ({
				body: {
					success: true,
					data: {
						...CNPJ_LOOKUP,
						companyName: "Solar Tech Engenharia S.A.",
						city: "Belo Horizonte",
					},
				},
			}),
		});
		renderDialog();
		const dialog = await screen.findByRole("dialog", {
			name: "Editar dados do lead",
		});

		fireEvent.click(
			within(dialog).getByRole("button", { name: /Atualizar pela Receita/ }),
		);

		expect(
			await within(dialog).findByText(/A Receita informa/),
		).toBeInTheDocument();
		expect(
			api.calls.some(
				(call) => call.path === "/integrations/cnpj/33456789000102",
			),
		).toBe(true);
		// Nada foi alterado nem gravado até aplicar.
		expect(within(dialog).getByLabelText("Razão social")).toHaveValue(
			"Solar Tech Engenharia",
		);
		expect(api.calls.some((call) => call.method === "PATCH")).toBe(false);

		fireEvent.click(
			within(dialog).getByRole("button", { name: "Aplicar no formulário" }),
		);

		expect(within(dialog).getByLabelText("Razão social")).toHaveValue(
			"Solar Tech Engenharia S.A.",
		);
		expect(api.calls.some((call) => call.method === "PATCH")).toBe(false);
	});

	it("Atualizar pela Receita mostra o erro da consulta e deixa o formulário como está @spec:AC-312", async () => {
		installApiMock({
			"GET /integrations/cnpj/:cnpj": () => ({
				status: 502,
				body: {
					success: false,
					error: {
						code: "CNPJ_PROVIDER_UNAVAILABLE",
						message: "A Receita não respondeu. Tente de novo.",
					},
				},
			}),
		});
		renderDialog();
		const dialog = await screen.findByRole("dialog", {
			name: "Editar dados do lead",
		});

		fireEvent.click(
			within(dialog).getByRole("button", { name: /Atualizar pela Receita/ }),
		);

		expect(
			await within(dialog).findByText(
				"A Receita não respondeu. Tente de novo.",
			),
		).toBeInTheDocument();
		expect(within(dialog).getByLabelText("Razão social")).toHaveValue(
			"Solar Tech Engenharia",
		);
	});

	it("lead CPF não mostra o botão da Receita @spec:AC-312", async () => {
		installApiMock();
		const pf = ficha();
		renderDialog({
			...pf,
			lead: { ...pf.lead, person_type: "PF", cnpj: null, cpf: "12345678901" },
		});
		const dialog = await screen.findByRole("dialog", {
			name: "Editar dados do lead",
		});

		expect(
			within(dialog).queryByRole("button", { name: /Atualizar pela Receita/ }),
		).not.toBeInTheDocument();
	});
});
