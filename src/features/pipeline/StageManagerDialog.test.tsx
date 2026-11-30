import { QueryClientProvider } from "@tanstack/react-query";
import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StageManagerDialog } from "#/features/pipeline/StageManagerDialog";
import { queryClient } from "#/lib/query-client";
import { installApiMock } from "#/test/apiMock";

const COLUNAS = {
	personal: [
		{
			id: "col-1",
			name: "Minhas anotações",
			code: "PROSPECCAO@222222222222",
			canonical_code: null,
			position: 6,
			color_hex: "#10b981",
			is_lost_stage: false,
			is_personal: true,
			owner_id: "user-seller",
		},
	],
	pattern: [
		{
			id: "pat-1",
			name: "Prospecção",
			code: "PROSPECCAO",
			canonical_code: "PROSPECCAO",
			position: 1,
			color_hex: "#4f46e5",
			is_lost_stage: false,
			is_personal: false,
			owner_id: null,
		},
	],
};

function renderDialog(mode: "personal" | "pattern") {
	return render(
		<QueryClientProvider client={queryClient}>
			<StageManagerDialog open mode={mode} onClose={() => {}} />
		</QueryClientProvider>,
	);
}

describe("Gerenciador de colunas do Kanban", () => {
	it("@spec:AC-256 cria uma coluna pessoal ancorada no padrão", async () => {
		const api = installApiMock({
			"GET /stages": () => ({
				body: { success: true, data: COLUNAS },
			}),
			"POST /stages": () => ({
				status: 201,
				body: { success: true, data: COLUNAS.personal[0] },
			}),
		});
		renderDialog("personal");

		const dialog = await screen.findByRole("dialog", {
			name: "Minhas colunas",
		});
		await within(dialog).findByText("Minhas anotações");

		fireEvent.change(within(dialog).getByLabelText("Nome da coluna"), {
			target: { value: "Follow-up" },
		});
		fireEvent.change(
			within(dialog).getByLabelText(/Ancorar em uma coluna do padrão/),
			{ target: { value: "PROSPECCAO" } },
		);
		fireEvent.click(
			within(dialog).getByRole("button", { name: "+ Nova coluna" }),
		);

		await waitFor(() => {
			const criacao = api.calls.find((call) => call.method === "POST");
			expect(criacao).toBeDefined();
			expect(criacao?.path).toBe("/stages");
			expect(criacao?.body).toMatchObject({
				name: "Follow-up",
				canonical_code: "PROSPECCAO",
			});
		});
	});

	it("@spec:AC-283 identifica a coluna do padrão e a coluna pessoal", async () => {
		installApiMock({
			"GET /stages": () => ({
				body: { success: true, data: COLUNAS },
			}),
		});
		renderDialog("personal");

		const dialog = await screen.findByRole("dialog", {
			name: "Minhas colunas",
		});

		expect(await within(dialog).findByText("só minha")).toBeInTheDocument();
	});

	it("@spec:AC-258 mostra a orientação quando a exclusão é recusada por haver card", async () => {
		installApiMock({
			"GET /stages": () => ({
				body: { success: true, data: COLUNAS },
			}),
			"DELETE /stages/:id": () => ({
				status: 422,
				body: {
					success: false,
					error: {
						code: "STAGE_NOT_EMPTY",
						message:
							"Esta coluna ainda tem 3 cards. Mova-os para outra coluna antes de excluir.",
					},
				},
			}),
		});
		renderDialog("personal");

		const dialog = await screen.findByRole("dialog", {
			name: "Minhas colunas",
		});
		await within(dialog).findByText("Minhas anotações");

		const excluir = within(dialog).getAllByRole("button", {
			name: "Excluir",
		})[0];
		window.confirm = () => true;
		fireEvent.click(excluir);

		expect(
			await within(dialog).findByText(
				"Esta coluna ainda tem 3 cards. Mova-os para outra coluna antes de excluir.",
			),
		).toBeInTheDocument();
	});

	it("@spec:AC-259 o Administrador cria uma coluna do padrão com código canônico", async () => {
		const api = installApiMock({
			"GET /stages": () => ({
				body: { success: true, data: COLUNAS },
			}),
			"POST /stages/pattern": () => ({
				status: 201,
				body: { success: true, data: COLUNAS.pattern[0] },
			}),
		});
		renderDialog("pattern");

		const dialog = await screen.findByRole("dialog", {
			name: "Padrão de colunas do funil",
		});

		fireEvent.change(
			within(dialog).getByLabelText(/^Nome da coluna do padrão/),
			{ target: { value: "Negociação" } },
		);
		fireEvent.change(within(dialog).getByLabelText(/^Código canônico/), {
			target: { value: "NEGOCIACAO" },
		});
		fireEvent.click(
			within(dialog).getByRole("button", { name: "+ Nova coluna" }),
		);

		await waitFor(() => {
			const criacao = api.calls.find(
				(call) => call.method === "POST" && call.path === "/stages/pattern",
			);
			expect(criacao).toBeDefined();
			expect(criacao?.body).toMatchObject({
				name: "Negociação",
				code: "NEGOCIACAO",
			});
		});
	});
});
