import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CompletionCelebrationHost } from "#/components/ui/CompletionCelebration";
import { envelope, installApiMock } from "#/test/apiMock";
import { LeadTaskList } from "./LeadTaskList";

describe("LeadTaskList — celebração ao concluir tarefa", () => {
	it("dispara a animação de celebração quando a tarefa do lead é concluída", async () => {
		installApiMock({
			"GET /leads/:id/tasks": () =>
				envelope([
					{
						id: "lt-1",
						tenant_lead_id: "lead-1",
						title: "Retornar ligação",
						due_at: "2099-12-30T15:00:00.000Z",
						done_at: null,
					},
				]),
			"PATCH /leads/:id/tasks/:taskId": () =>
				envelope({
					id: "lt-1",
					tenant_lead_id: "lead-1",
					title: "Retornar ligação",
					due_at: "2099-12-30T15:00:00.000Z",
					done_at: "2026-12-30T15:00:00.000Z",
				}),
		});

		const client = new QueryClient({
			defaultOptions: { queries: { retry: false } },
		});

		render(
			<QueryClientProvider client={client}>
				<CompletionCelebrationHost />
				<LeadTaskList leadId="lead-1" />
			</QueryClientProvider>,
		);

		fireEvent.click(await screen.findByRole("button", { name: "Concluir" }));
		expect(
			await screen.findByTestId("completion-celebration"),
		).toBeInTheDocument();
	});
});
