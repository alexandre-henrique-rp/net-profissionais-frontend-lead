import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { envelope, installApiMock } from "#/test/apiMock";
import {
	AssistantIntegrationPanel,
	type AssistantIntegrationPanelProps,
} from "./AssistantIntegrationPanel";

function renderPanel(props: AssistantIntegrationPanelProps = {}) {
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	return render(
		<QueryClientProvider client={client}>
			<AssistantIntegrationPanel {...props} />
		</QueryClientProvider>,
	);
}

describe("AssistantIntegrationPanel", () => {
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	});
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
		expect(screen.getAllByText(/HTTP Shortcuts/i).length).toBeGreaterThan(0);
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

	it("exibe link de instalação em 1 toque da Siri quando siriShortcutUrl é informado", async () => {
		installApiMock({
			"GET /voice/assistant-token": () =>
				envelope({ connected: false, created_at: null, expires_at: null }),
		});

		renderPanel({
			siriShortcutUrl: "https://www.icloud.com/shortcuts/abc123",
		});

		const link = await screen.findByRole("link", {
			name: "Instalar Atalho na Siri (1 toque)",
		});
		expect(link).toHaveAttribute(
			"href",
			"https://www.icloud.com/shortcuts/abc123",
		);
		expect(link).toHaveAttribute("target", "_blank");
		expect(link).toHaveAttribute("rel", "noopener noreferrer");
	});

	it("baixa o arquivo JSON pronto do HTTP Shortcuts na aba Android", async () => {
		const createObjectURL = vi.fn(() => "blob:np-shortcuts");
		const revokeObjectURL = vi.fn();
		Object.defineProperty(URL, "createObjectURL", {
			configurable: true,
			writable: true,
			value: createObjectURL,
		});
		Object.defineProperty(URL, "revokeObjectURL", {
			configurable: true,
			writable: true,
			value: revokeObjectURL,
		});
		const clickSpy = vi
			.spyOn(HTMLAnchorElement.prototype, "click")
			.mockImplementation(() => {});

		installApiMock({
			"GET /voice/assistant-token": () =>
				envelope({ connected: false, created_at: null, expires_at: null }),
		});

		renderPanel();

		fireEvent.click(
			await screen.findByRole("tab", { name: /Android · Ok Google/i }),
		);
		fireEvent.click(
			screen.getByRole("button", {
				name: "Baixar atalho pronto (.json) para Android",
			}),
		);

		expect(createObjectURL).toHaveBeenCalledTimes(1);
		expect(clickSpy).toHaveBeenCalledTimes(1);
		expect(await screen.findByText(/Arquivo baixado!/i)).toBeInTheDocument();
	});
});
