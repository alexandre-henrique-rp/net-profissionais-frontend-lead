import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "#/components/ui/Toast";
import { queryClient } from "#/lib/query-client";
import { installApiMock, LEAD_DETAIL } from "#/test/apiMock";
import { LeadDrawer } from "./LeadDrawer";

/**
 * Sessão do teste.
 *
 * O padrão é o **Administrador** (o `mockSession` do app), que edita qualquer
 * anotação. O teste do vendedor comum troca o papel para checar que a anotação
 * alheia não ganha o botão "Editar".
 */
const testSession = vi.hoisted(() => ({
	operationalRole: "ADMIN" as "ADMIN" | "VENDEDOR",
	userId: "user-seller",
}));

vi.mock("#/lib/session", async (importOriginal) => {
	const actual = await importOriginal<typeof import("#/lib/session")>();

	return {
		...actual,
		useSession: () => ({
			...actual.mockSession,
			userId: testSession.userId,
			role: testSession.operationalRole === "ADMIN" ? "ADMIN" : "USUARIO",
			operationalRole: testSession.operationalRole,
		}),
	};
});

function renderGaveta() {
	return render(
		<QueryClientProvider client={queryClient}>
			<ToastProvider>
				<LeadDrawer
					leadId={LEAD_DETAIL.id}
					onClose={() => {}}
					onEditTerms={() => {}}
					onMarkLost={() => {}}
					onUnlinked={() => {}}
				/>
			</ToastProvider>
		</QueryClientProvider>,
	);
}

describe("edição de anotação na linha do tempo", () => {
	beforeEach(() => {
		testSession.operationalRole = "ADMIN";
		testSession.userId = "user-seller";
	});

	it("@spec:AC-278 salva o texto novo sem recarregar a página", async () => {
		const api = installApiMock();
		renderGaveta();

		await screen.findByText("Cliente pediu proposta revisada.");

		fireEvent.click(screen.getByRole("button", { name: "Editar" }));
		fireEvent.change(screen.getByLabelText("Editar anotação"), {
			target: { value: "Cliente pediu para voltar quinta." },
		});
		fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

		await waitFor(() => {
			const chamada = api.calls.find(
				(registro) =>
					registro.method === "PATCH" &&
					registro.path === `/leads/${LEAD_DETAIL.id}/timeline-notes/note-1`,
			);
			expect(chamada).toBeDefined();
			expect(chamada?.body).toMatchObject({
				content: "Cliente pediu para voltar quinta.",
			});
		});

		expect(
			await screen.findByText("Cliente pediu para voltar quinta."),
		).toBeInTheDocument();
		expect(
			screen.queryByText("Cliente pediu proposta revisada."),
		).not.toBeInTheDocument();
	});

	it("@spec:AC-291 a anotação editada mostra quando foi editada", async () => {
		installApiMock({
			"GET /leads/:id": () => ({
				body: {
					success: true,
					data: {
						...LEAD_DETAIL,
						timeline: [
							{
								...LEAD_DETAIL.timeline[0],
								content: "Cliente pediu para voltar quinta.",
								updated_at: "2026-10-28T09:00:00.000Z",
							},
						],
					},
				},
			}),
		});
		renderGaveta();

		expect(await screen.findByText(/editado em/)).toBeInTheDocument();
		expect(
			screen.queryByText("Cliente pediu proposta revisada."),
		).not.toBeInTheDocument();
	});

	it("@spec:AC-275 anotação de outra pessoa não tem botão de editar", async () => {
		testSession.operationalRole = "VENDEDOR";
		testSession.userId = "outro-vendedor";

		installApiMock();
		renderGaveta();

		await screen.findByText("Cliente pediu proposta revisada.");

		expect(
			screen.queryByRole("button", { name: "Editar" }),
		).not.toBeInTheDocument();
	});

	it("@spec:AC-278 avisa quando o salvamento falha", async () => {
		installApiMock({
			"PATCH /leads/:id/timeline-notes/:noteId": () => ({
				status: 500,
				body: {
					success: false,
					error: { code: "INTERNAL", message: "Falhou ao salvar" },
				},
			}),
		});
		renderGaveta();

		await screen.findByText("Cliente pediu proposta revisada.");

		fireEvent.click(screen.getByRole("button", { name: "Editar" }));
		fireEvent.change(screen.getByLabelText("Editar anotação"), {
			target: { value: "Cliente pediu para voltar quinta." },
		});
		fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

		expect(await screen.findByText("Falhou ao salvar")).toBeInTheDocument();
	});
});

/**
 * A gaveta é um diálogo e, dentro dela, abrem-se outros (editar dados, novo
 * evento). O diálogo de baixo não pode roubar o foco do de cima — senão o
 * campo fica **bloqueado**: o clique no input é desfeito e nada é digitado.
 */
describe("diálogos abertos de dentro da gaveta", () => {
	it('o campo de "Editar dados" aceita digitação', async () => {
		const usuario = userEvent.setup();
		installApiMock();
		renderGaveta();

		await screen.findByText("Cliente pediu proposta revisada.");

		await usuario.click(screen.getByRole("button", { name: "Editar dados" }));

		const campo = await screen.findByLabelText("Razão social");
		await usuario.click(campo);
		await usuario.type(campo, " X");

		expect(campo).toHaveValue("Solar Tech Engenharia X");
		expect(document.activeElement).toBe(campo);
	});

	it('o campo de "Novo evento" aceita digitação', async () => {
		const usuario = userEvent.setup();
		installApiMock();
		renderGaveta();

		await screen.findByText("Cliente pediu proposta revisada.");

		await usuario.click(screen.getByRole("button", { name: /Novo evento/ }));

		const campo = await screen.findByLabelText("Título");
		await usuario.click(campo);
		await usuario.type(campo, "Reunião de alinhamento");

		expect(campo).toHaveValue("Reunião de alinhamento");
		expect(document.activeElement).toBe(campo);
	});

	it("exibe as seções na ordem Descrição → Comentários → Subtarefas → Demais", async () => {
		installApiMock();
		renderGaveta();

		const descricao = await screen.findByTestId("lead-section-description");
		const comentarios = screen.getByTestId("lead-section-comments");
		const subtarefas = screen.getByTestId("lead-section-subtasks");
		const demais = screen.getByTestId("lead-section-others");

		expect(
			descricao.compareDocumentPosition(comentarios) &
				Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
		expect(
			comentarios.compareDocumentPosition(subtarefas) &
				Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
		expect(
			subtarefas.compareDocumentPosition(demais) &
				Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
	});

	it("exibe stepper de progresso, tarefas e agendamentos vinculados", async () => {
		installApiMock({
			"GET /leads/:id": () => ({
				status: 200,
				body: {
					success: true,
					data: {
						...LEAD_DETAIL,
						claimed_at: "2026-12-10T10:00:00.000Z",
						stages_progress: [
							{
								id: "st-1",
								name: "Novo",
								code: "1_novo",
								position: 1,
								color_hex: "#64748b",
								is_lost_stage: false,
								is_current: false,
								is_completed: true,
							},
							{
								id: "st-2",
								name: "Proposta",
								code: "4_proposta",
								position: 2,
								color_hex: "#2563eb",
								is_lost_stage: false,
								is_current: true,
								is_completed: false,
							},
						],
						linked_tasks: [
							{
								id: "task-lead-1",
								page_id: "page-1",
								title: "Revisar anexo do cliente",
								column_name: "A fazer",
								completed_at: null,
								due_at: null,
								priority: "ALTA",
								assignee: null,
							},
						],
						agenda_events: [
							{
								id: "evt-lead-1",
								title: "Call de negociação",
								starts_at: "2026-12-30T15:00:00.000Z",
								ends_at: "2026-12-30T16:00:00.000Z",
								completed_at: null,
								kind: "CONTATO",
								owner: {
									id: "usr-1",
									name: "Ana Vendedora",
									avatar_url: null,
								},
							},
						],
					},
				},
			}),
		});
		renderGaveta();

		expect(
			await screen.findByTestId("lead-stages-progress"),
		).toBeInTheDocument();
		expect(screen.getByText(/Revisar anexo do cliente/)).toBeInTheDocument();
		expect(screen.getByTestId("lead-agenda-events")).toBeInTheDocument();
		expect(screen.getByText("Call de negociação")).toBeInTheDocument();
	});
});
