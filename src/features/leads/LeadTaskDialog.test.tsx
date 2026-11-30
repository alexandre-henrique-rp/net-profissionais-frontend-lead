import { QueryClientProvider } from "@tanstack/react-query";
import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { queryClient } from "#/lib/query-client";
import { installApiMock } from "#/test/apiMock";
import { LeadTaskList } from "./LeadTaskList";

const LEAD_ID = "lead-1";

function renderLista() {
	return render(
		<QueryClientProvider client={queryClient}>
			<LeadTaskList leadId={LEAD_ID} />
		</QueryClientProvider>,
	);
}

describe("tarefas (alertas) do lead", () => {
	it("@spec:AC-290 lead sem tarefa mostra o convite para criar a primeira", async () => {
		installApiMock({
			"GET /leads/:id/tasks": () => ({
				body: { success: true, data: [] },
			}),
		});
		renderLista();

		expect(
			await screen.findByText("Nenhuma tarefa neste lead"),
		).toBeInTheDocument();
		expect(
			screen.getByText("Crie um lembrete para não esquecer o próximo passo."),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Nova tarefa" }),
		).toBeInTheDocument();
	});

	it("@spec:AC-271 cria o alerta com título e prazo", async () => {
		const api = installApiMock();
		renderLista();

		fireEvent.click(
			await screen.findByRole("button", { name: "+ Nova tarefa" }),
		);

		const dialog = await screen.findByRole("dialog", { name: "Nova tarefa" });

		fireEvent.change(within(dialog).getByLabelText("Título"), {
			target: { value: "Ligar para confirmar prazo" },
		});
		fireEvent.change(within(dialog).getByLabelText("Prazo"), {
			target: { value: "2026-11-30T09:00" },
		});
		fireEvent.click(
			within(dialog).getByRole("button", { name: "Criar tarefa" }),
		);

		await waitFor(() => {
			const criacao = api.calls.find(
				(registro) =>
					registro.method === "POST" &&
					registro.path === `/leads/${LEAD_ID}/tasks`,
			);
			expect(criacao).toBeDefined();
			expect(criacao?.body).toMatchObject({
				title: "Ligar para confirmar prazo",
			});
		});
	});

	it("@spec:AC-271 a tarefa do lead não entra na agenda", async () => {
		const api = installApiMock();
		renderLista();

		expect(await screen.findByText("Enviar proposta")).toBeInTheDocument();

		// A tarefa é da ficha do lead: a agenda não é consultada por causa dela.
		const chamadaAgenda = api.calls.find((registro) =>
			registro.path.startsWith("/agenda"),
		);
		expect(chamadaAgenda).toBeUndefined();
	});
});
