import { QueryClientProvider } from "@tanstack/react-query";
import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AgendaEventDialog } from "#/features/agenda/AgendaEventDialog";
import type { AgendaEvent } from "#/features/agenda/api";
import { queryClient } from "#/lib/query-client";
import { installApiMock } from "#/test/apiMock";

const EVENTO: AgendaEvent = {
	id: "evt-1",
	title: "Reunião com Solar Villa",
	description: null,
	location: null,
	starts_at: "2026-11-28T17:00:00.000Z",
	ends_at: "2026-11-28T18:00:00.000Z",
	owner: { id: "user-seller", name: "Ana Vendedora", color_hex: "#4f46e5" },
	tenant_lead_id: "tenant-lead-1",
};

function renderDialog(
	props: Partial<React.ComponentProps<typeof AgendaEventDialog>> = {},
) {
	return render(
		<QueryClientProvider client={queryClient}>
			<AgendaEventDialog
				open
				event={null}
				date="2026-11-28"
				onClose={() => {}}
				{...props}
			/>
		</QueryClientProvider>,
	);
}

describe("Modal de evento da agenda", () => {
	it("@spec:AC-292 cria o evento já vinculado ao lead da gaveta", async () => {
		const api = installApiMock({
			"POST /agenda": () => ({
				status: 201,
				body: { success: true, data: EVENTO },
			}),
		});
		renderDialog({
			tenantLeadId: "tenant-lead-1",
			tenantLeadLabel: "Solar Villa Comércio",
		});

		const dialog = await screen.findByRole("dialog", { name: "Novo evento" });

		expect(
			await within(dialog).findByText(/Lead vinculado:/),
		).toHaveTextContent("Solar Villa Comércio");

		fireEvent.change(within(dialog).getByLabelText("Título"), {
			target: { value: "Reunião de fechamento" },
		});
		fireEvent.click(
			within(dialog).getByRole("button", { name: "Criar evento" }),
		);

		await waitFor(() => {
			const criacao = api.calls.find(
				(call) => call.method === "POST" && call.path === "/agenda",
			);
			expect(criacao).toBeDefined();
			expect(criacao?.body).toMatchObject({
				title: "Reunião de fechamento",
				tenant_lead_id: "tenant-lead-1",
			});
		});
	});

	it("@spec:AC-266 mostra o erro quando o evento é de outra pessoa", async () => {
		installApiMock({
			"PATCH /agenda/:id": () => ({
				status: 403,
				body: {
					success: false,
					error: {
						code: "FORBIDDEN",
						message: "Só o dono do evento ou um Administrador pode alterá-lo.",
					},
				},
			}),
		});
		renderDialog({ event: EVENTO });

		const dialog = await screen.findByRole("dialog", { name: "Editar evento" });
		fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));

		expect(
			await within(dialog).findByText(
				"Só o dono do evento ou um Administrador pode alterá-lo.",
				{},
				{ timeout: 5000 },
			),
		).toBeInTheDocument();
	});

	it("@spec:AC-265 abre com os dados do evento em edição", async () => {
		installApiMock();
		renderDialog({ event: EVENTO });

		const dialog = await screen.findByRole("dialog", { name: "Editar evento" });

		expect(within(dialog).getByLabelText("Título")).toHaveValue(
			"Reunião com Solar Villa",
		);
		expect(
			within(dialog).getByRole("button", { name: "Excluir evento" }),
		).toBeInTheDocument();
	});
});
