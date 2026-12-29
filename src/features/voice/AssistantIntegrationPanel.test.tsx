import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { envelope, installApiMock } from "#/test/apiMock";
import { AssistantIntegrationPanel } from "./AssistantIntegrationPanel";

function renderPanel() {
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	return render(
		<QueryClientProvider client={client}>
			<AssistantIntegrationPanel />
		</QueryClientProvider>,
	);
}

describe("AssistantIntegrationPanel", () => {
	it("mostra status desconectado, gera chave, alterna guias e revoga acesso", async () => {
		let connected = false;
		const api = installApiMock({
			"GET /voice/assistant-token": () =>
				envelope(
					connected
						? {
								connected: true,
								created_at: "2026-12-29T18:00:00.000Z",
								expires_at: "2027-12-29T18:00:00.000Z",
							}
						: { connected: false, created_at: null, expires_at: null },
				),
			"POST /voice/assistant-token": () => {
				connected = true;
				return {
					status: 201,
					...envelope({
						token: "tok-siri-google-123",
						token_type: "Bearer",
						created_at: "2026-12-29T18:00:00.000Z",
						expires_at: "2027-12-29T18:00:00.000Z",
					}),
				};
			},
			"DELETE /voice/assistant-token": () => {
				connected = false;
				return envelope({ revoked: true });
			},
		});

		renderPanel();

		expect(await screen.findByText("Não conectado")).toBeInTheDocument();

		fireEvent.click(
			screen.getByRole("button", { name: "Gerar chave de conexão" }),
		);

		expect(await screen.findByText("tok-siri-google-123")).toBeInTheDocument();
		expect(await screen.findByText("Conectado")).toBeInTheDocument();

		// Alterna guias Siri / Android / Outros
		expect(screen.getByText(/Obter conteúdo de URL/i)).toBeInTheDocument();
		fireEvent.click(screen.getByRole("tab", { name: /Android · Ok Google/i }));
		expect(screen.getByText(/HTTP Shortcuts/i)).toBeInTheDocument();
		fireEvent.click(screen.getByRole("tab", { name: "Outros" }));
		expect(screen.getByText(/Copilot/i)).toBeInTheDocument();

		// Revoga acesso
		fireEvent.click(screen.getByRole("button", { name: "Revogar acesso" }));
		await waitFor(() =>
			expect(
				api.calls.some(
					(call) =>
						call.method === "DELETE" && call.path === "/voice/assistant-token",
				),
			).toBe(true),
		);
		expect(await screen.findByText("Não conectado")).toBeInTheDocument();
	});

	it("testa frase de comando via POST /voice/parse", async () => {
		installApiMock({
			"GET /voice/assistant-token": () =>
				envelope({ connected: false, created_at: null, expires_at: null }),
			"POST /voice/parse": () =>
				envelope({
					intent: "task",
					title: "Enviar proposta",
					transcript: "Criar tarefa enviar proposta prioridade alta",
					starts_at: null,
					ends_at: null,
					due_at: null,
					duration_minutes: 30,
					agenda_kind: "EVENTO",
					agenda_priority: "NORMAL",
					agenda_scope: "GENERAL",
					task_priority: "ALTA",
					confidence: "high",
					warnings: [],
				}),
		});

		renderPanel();

		fireEvent.change(screen.getByPlaceholderText(/Ex\.: Criar tarefa/i), {
			target: { value: "Criar tarefa enviar proposta prioridade alta" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Testar" }));

		const preview = await screen.findByTestId("assistant-parse-preview");
		expect(preview).toHaveTextContent("Tarefa");
		expect(preview).toHaveTextContent("Enviar proposta");
		expect(preview).toHaveTextContent("ALTA");
	});
});
