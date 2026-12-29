import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockSession, sessionQueryKey } from "#/lib/session";
import { envelope, installApiMock } from "#/test/apiMock";
import { VoiceCommandDialog } from "./VoiceCommandDialog";

const navigateMock = vi.fn();

vi.mock("@tanstack/react-router", async () => {
	const actual = await vi.importActual<typeof import("@tanstack/react-router")>(
		"@tanstack/react-router",
	);
	return {
		...actual,
		useNavigate: () => navigateMock,
	};
});

function renderVoiceDialog(initialMode: "auto" | "task" | "agenda" = "auto") {
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	client.setQueryData(sessionQueryKey, mockSession);

	return render(
		<QueryClientProvider client={client}>
			<VoiceCommandDialog open initialMode={initialMode} onClose={() => {}} />
		</QueryClientProvider>,
	);
}

describe("VoiceCommandDialog", () => {
	beforeEach(() => {
		navigateMock.mockReset();
		delete (window as { SpeechRecognition?: unknown }).SpeechRecognition;
		delete (window as { webkitSpeechRecognition?: unknown })
			.webkitSpeechRecognition;
	});

	it("mostra fallback quando Web Speech API não é suportada e exibe guia Siri/Android", () => {
		installApiMock();
		renderVoiceDialog();

		expect(
			screen.getByText(/não oferece captura de voz direta/i),
		).toBeInTheDocument();
		expect(
			screen.getByText(
				/Usar com Siri \(iPhone\) e Google Assistente \(Android\)/i,
			),
		).toBeInTheDocument();
	});

	it("interpreta frase digitada/ditada, permite editar a prévia e cria agendamento", async () => {
		const api = installApiMock({
			"POST /voice/parse": () =>
				envelope({
					intent: "agenda",
					title: "Reunião com Solar Villa",
					transcript: "Agendar reunião com Solar Villa amanhã às 15h",
					starts_at: "2026-12-30T18:00:00.000Z",
					ends_at: "2026-12-30T18:30:00.000Z",
					due_at: null,
					duration_minutes: 30,
					agenda_kind: "EVENTO",
					agenda_priority: "NORMAL",
					agenda_scope: "GENERAL",
					task_priority: "NORMAL",
					confidence: "high",
					warnings: [],
				}),
			"POST /voice/command": () =>
				envelope({
					intent: "agenda",
					message:
						'Agendamento "Reunião Solar Villa (Editado)" criado com sucesso.',
					parsed: {
						intent: "agenda",
						title: "Reunião Solar Villa (Editado)",
						transcript: "Agendar reunião com Solar Villa amanhã às 15h",
						starts_at: "2026-12-30T18:00:00.000Z",
						ends_at: "2026-12-30T18:30:00.000Z",
						due_at: null,
						duration_minutes: 30,
						agenda_kind: "EVENTO",
						agenda_priority: "NORMAL",
						agenda_scope: "GENERAL",
						task_priority: "NORMAL",
						confidence: "high",
						warnings: [],
					},
					event: {
						id: "evt-voice-1",
						title: "Reunião Solar Villa (Editado)",
						scope: "GENERAL",
						starts_at: "2026-12-30T18:00:00.000Z",
					},
				}),
		});

		renderVoiceDialog("auto");

		const textarea = screen.getByPlaceholderText(/Ex\.: Ligar para Carlos/i);
		fireEvent.change(textarea, {
			target: { value: "Agendar reunião com Solar Villa amanhã às 15h" },
		});

		fireEvent.click(screen.getByRole("button", { name: "Interpretar" }));

		const preview = await screen.findByTestId("voice-preview");
		expect(preview).toBeInTheDocument();

		const titleInput = screen.getByDisplayValue("Reunião com Solar Villa");
		fireEvent.change(titleInput, {
			target: { value: "Reunião Solar Villa (Editado)" },
		});

		fireEvent.click(screen.getByRole("button", { name: "Criar agendamento" }));

		await waitFor(() =>
			expect(
				api.calls.some(
					(call) =>
						call.method === "POST" &&
						call.path === "/voice/command" &&
						(call.body as { title?: string })?.title ===
							"Reunião Solar Villa (Editado)",
				),
			).toBe(true),
		);

		expect(await screen.findByText(/criado com sucesso/i)).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Abrir na Agenda" }),
		).toBeInTheDocument();
	});

	it("permite criar tarefa quando interpretado no modo tarefa", async () => {
		const api = installApiMock({
			"GET /tasks/access/me": () => envelope({ has_access: true }),
			"GET /tasks/pages": () =>
				envelope([
					{
						id: "page-voice-1",
						name: "Comercial",
						description: null,
						position: 0,
						archived_at: null,
						created_at: "2026-12-01T10:00:00.000Z",
						created_by: null,
						members_count: 2,
					},
				]),
			"POST /voice/parse": () =>
				envelope({
					intent: "task",
					title: "Enviar proposta revisada",
					transcript: "Criar tarefa enviar proposta revisada",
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
			"POST /voice/command": () =>
				envelope({
					intent: "task",
					message: 'Tarefa "Enviar proposta revisada" criada em "Comercial".',
					parsed: {
						intent: "task",
						title: "Enviar proposta revisada",
						transcript: "Criar tarefa enviar proposta revisada",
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
					},
					page_id: "page-voice-1",
					page_name: "Comercial",
					task: { id: "task-voice-1", title: "Enviar proposta revisada" },
				}),
		});

		renderVoiceDialog("task");

		fireEvent.change(screen.getByPlaceholderText(/Ex\.: Ligar para Carlos/i), {
			target: { value: "Criar tarefa enviar proposta revisada" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Interpretar" }));

		await screen.findByDisplayValue("Enviar proposta revisada");
		const createBtn = await screen.findByRole("button", {
			name: "Criar tarefa",
		});
		await waitFor(() => expect(createBtn).toBeEnabled());
		fireEvent.click(createBtn);

		await waitFor(() =>
			expect(
				api.calls.some(
					(call) =>
						call.method === "POST" &&
						call.path === "/voice/command" &&
						(call.body as { page_id?: string })?.page_id === "page-voice-1",
				),
			).toBe(true),
		);

		expect(
			await screen.findByRole("button", { name: "Abrir Tarefa" }),
		).toBeInTheDocument();
	});
});
