import { QueryClientProvider } from "@tanstack/react-query";
import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CompletionCelebrationHost } from "#/components/ui/CompletionCelebration";
import { ToastProvider } from "#/components/ui/Toast";
import { AgendaEventComments } from "#/features/agenda/AgendaEventComments";
import { AgendaEventDialog } from "#/features/agenda/AgendaEventDialog";
import { AgendaEventExtras } from "#/features/agenda/AgendaEventExtras";
import {
	AGENDA_ATTACHMENT_MAX_BYTES,
	type AgendaEvent,
} from "#/features/agenda/api";
import { queryClient } from "#/lib/query-client";
import { envelope, installApiMock, SELLER_USER } from "#/test/apiMock";

const EVENTO_FUTURO: AgendaEvent = {
	id: "evt-extras-1",
	title: "Alinhamento comercial",
	description: "Revisar proposta",
	location: null,
	video_url: null,
	priority: "NORMAL",
	starts_at: "2099-12-10T17:00:00.000Z",
	ends_at: "2099-12-10T18:00:00.000Z",
	owner: { id: SELLER_USER.id, name: SELLER_USER.name, color_hex: "#4f46e5" },
	participants: [
		{
			id: SELLER_USER.id,
			name: SELLER_USER.name,
			color_hex: "#4f46e5",
			operational_role: "VENDEDOR",
		},
	],
	tenant_lead_id: null,
};

describe("AgendaEventExtras — subtarefas, comentários e arquivos", () => {
	it("carrega e interage com subtarefas e anexos em evento existente @spec:AC-343", async () => {
		const origCreateObjectURL = URL.createObjectURL;
		const origRevokeObjectURL = URL.revokeObjectURL;
		const createUrlMock = vi.fn(() => "blob:mock-url");
		const revokeUrlMock = vi.fn();
		URL.createObjectURL = createUrlMock;
		URL.revokeObjectURL = revokeUrlMock;
		const anchorClickSpy = vi
			.spyOn(HTMLAnchorElement.prototype, "click")
			.mockImplementation(() => {});

		try {
			const api = installApiMock({
				"GET /agenda/:id/details": () =>
					envelope({
						subtasks: [
							{
								id: "sub-1",
								title: "Confirmar contrato",
								completed: false,
								position: 0,
								created_at: "2026-12-10T10:00:00.000Z",
							},
						],
						comments: [
							{
								id: "cmt-1",
								content: "Cliente pediu revisão de prazo.",
								author_id: SELLER_USER.id,
								author_name: SELLER_USER.name,
								created_at: "2026-12-10T10:05:00.000Z",
							},
						],
						attachments: [
							{
								id: "att-1",
								file_name: "proposta.pdf",
								mime_type: "application/pdf",
								size_bytes: 2048,
								author_id: SELLER_USER.id,
								author_name: SELLER_USER.name,
								created_at: "2026-12-10T10:10:00.000Z",
							},
						],
					}),
				"POST /agenda/:id/subtasks": ({ body }) => ({
					status: 201,
					...envelope({
						id: "sub-2",
						title: (body as { title: string }).title,
						completed: false,
						position: 1,
						created_at: "2026-12-10T10:15:00.000Z",
					}),
				}),
				"PATCH /agenda/:id/subtasks/:subtaskId": ({ body }) =>
					envelope({
						id: "sub-1",
						title: "Confirmar contrato",
						completed: Boolean((body as { completed?: boolean }).completed),
						position: 0,
						created_at: "2026-12-10T10:00:00.000Z",
					}),
				"POST /agenda/:id/comments": ({ body }) => ({
					status: 201,
					...envelope({
						id: "cmt-2",
						content: (body as { content: string }).content,
						author_id: SELLER_USER.id,
						author_name: SELLER_USER.name,
						created_at: "2026-12-10T10:20:00.000Z",
					}),
				}),
				"DELETE /agenda/:id/comments/:commentId": () =>
					envelope({ deleted: true, id: "cmt-1" }),
				"POST /agenda/:id/attachments": () => ({
					status: 201,
					...envelope({
						id: "att-2",
						file_name: "anexo.png",
						mime_type: "image/png",
						size_bytes: 120,
						author_id: SELLER_USER.id,
						author_name: SELLER_USER.name,
						created_at: "2026-12-10T10:25:00.000Z",
					}),
				}),
				"GET /agenda/:id/attachments/:attachmentId/download": () => ({
					raw: "conteudo-pdf",
					headers: {
						"content-type": "application/pdf",
						"content-disposition": 'attachment; filename="proposta.pdf"',
					},
				}),
				"DELETE /agenda/:id/attachments/:attachmentId": () =>
					envelope({ deleted: true, id: "att-1" }),
			});

			render(
				<QueryClientProvider client={queryClient}>
					<AgendaEventExtras event={EVENTO_FUTURO} open />
				</QueryClientProvider>,
			);

			expect(await screen.findByText("Confirmar contrato")).toBeInTheDocument();
			expect(screen.getByText("0/1 concluídas")).toBeInTheDocument();
			expect(screen.getByText("proposta.pdf")).toBeInTheDocument();

			// Concluir subtarefa existente
			fireEvent.click(
				screen.getByRole("checkbox", { name: "Confirmar contrato" }),
			);
			await waitFor(() => {
				expect(api.calls).toContainEqual(
					expect.objectContaining({
						method: "PATCH",
						path: "/agenda/evt-extras-1/subtasks/sub-1",
						body: { completed: true },
					}),
				);
			});

			// Adicionar nova subtarefa
			fireEvent.change(screen.getByLabelText("Nova subtarefa"), {
				target: { value: "Enviar link de reunião" },
			});
			fireEvent.click(screen.getByRole("button", { name: "Adicionar" }));
			await waitFor(() => {
				expect(api.calls).toContainEqual(
					expect.objectContaining({
						method: "POST",
						path: "/agenda/evt-extras-1/subtasks",
						body: { title: "Enviar link de reunião" },
					}),
				);
			});

			// Arquivo maior que 10 MB é barrado no cliente sem chamar API
			const inputArquivo = screen.getByLabelText("+ Anexar arquivo");
			const arquivoGigante = new File(["x"], "grande.pdf", {
				type: "application/pdf",
			});
			Object.defineProperty(arquivoGigante, "size", {
				value: AGENDA_ATTACHMENT_MAX_BYTES + 1,
			});
			fireEvent.change(inputArquivo, { target: { files: [arquivoGigante] } });
			expect(
				await screen.findByText(/excede o limite de 10 MB/i),
			).toBeInTheDocument();

			// Upload válido em multipart/form-data
			const arquivoValido = new File(["img"], "anexo.png", {
				type: "image/png",
			});
			fireEvent.change(inputArquivo, { target: { files: [arquivoValido] } });
			await waitFor(() => {
				const upload = api.calls.find(
					(call) =>
						call.method === "POST" &&
						call.path === "/agenda/evt-extras-1/attachments",
				);
				expect(upload?.body).toBeInstanceOf(FormData);
			});

			// Download e exclusão do primeiro anexo
			fireEvent.click(screen.getAllByRole("button", { name: "Baixar" })[0]);
			await waitFor(() => {
				expect(anchorClickSpy).toHaveBeenCalled();
			});

			fireEvent.click(
				screen.getByRole("button", { name: "Excluir arquivo proposta.pdf" }),
			);
			await waitFor(() => {
				expect(api.calls).toContainEqual(
					expect.objectContaining({
						method: "DELETE",
						path: "/agenda/evt-extras-1/attachments/att-1",
					}),
				);
			});
		} finally {
			URL.createObjectURL = origCreateObjectURL;
			URL.revokeObjectURL = origRevokeObjectURL;
			anchorClickSpy.mockRestore();
		}
	});

	it("usa o mesmo chat de Tarefas com agrupamento, formatação e edição @spec:AC-518", async () => {
		const api = installApiMock({
			"GET /agenda/:id/details": () =>
				envelope({
					subtasks: [],
					comments: [
						{
							id: "cmt-chat-1",
							content: "**Prazo** confirmado",
							author_id: SELLER_USER.id,
							author_name: SELLER_USER.name,
							created_at: "2026-12-10T10:00:00.000Z",
							updated_at: "2026-12-10T10:05:00.000Z",
							views: [],
						},
						{
							id: "cmt-chat-2",
							content: "Segundo dia",
							author_id: "user-admin",
							author_name: "Administrador",
							created_at: "2026-12-11T11:00:00.000Z",
							updated_at: "2026-12-11T11:00:00.000Z",
							views: [],
						},
					],
					attachments: [],
				}),
			"POST /agenda/:id/comments/views": () => envelope([]),
			"PATCH /agenda/:id/comments/:commentId": ({ body }) =>
				envelope({
					id: "cmt-chat-1",
					content: (body as { content: string }).content,
					author_id: SELLER_USER.id,
					author_name: SELLER_USER.name,
					created_at: "2026-12-10T10:00:00.000Z",
					updated_at: "2026-12-10T10:10:00.000Z",
					views: [],
				}),
		});

		render(
			<QueryClientProvider client={queryClient}>
				<AgendaEventComments event={EVENTO_FUTURO} open />
			</QueryClientProvider>,
		);

		expect(await screen.findByText("10/12/2026")).toBeInTheDocument();
		expect(screen.getByText("11/12/2026")).toBeInTheDocument();
		expect(screen.getByText("editado")).toBeInTheDocument();
		expect(screen.getByText("Prazo").tagName).toBe("STRONG");

		fireEvent.click(screen.getAllByRole("button", { name: "Editar" })[0]);
		fireEvent.change(
			screen.getByLabelText(`Editar comentário de ${SELLER_USER.name}`),
			{ target: { value: "Prazo revisado" } },
		);
		fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

		await waitFor(() => {
			expect(api.calls).toContainEqual(
				expect.objectContaining({
					method: "PATCH",
					path: "/agenda/evt-extras-1/comments/cmt-chat-1",
					body: { content: "Prazo revisado" },
				}),
			);
		});
	});

	it("mantém visualizações e registro de leitura independentes por comentário @spec:AC-519", async () => {
		queryClient.clear();
		queryClient.setQueryData(["auth", "me"], {
			userId: SELLER_USER.id,
			tenantId: "tenant-1",
			tenantName: "NetProfissional",
			name: SELLER_USER.name,
			email: SELLER_USER.email,
			role: SELLER_USER.role,
			operationalRole: SELLER_USER.operationalRole,
		});
		vi.stubGlobal("IntersectionObserver", undefined);
		const api = installApiMock({
			"GET /agenda/:id/details": () =>
				envelope({
					subtasks: [],
					comments: [
						{
							id: "cmt-view-1",
							content: "Já visualizado",
							author_id: SELLER_USER.id,
							author_name: SELLER_USER.name,
							created_at: "2026-12-10T10:00:00.000Z",
							updated_at: "2026-12-10T10:00:00.000Z",
							views: [
								{
									user_id: SELLER_USER.id,
									name: SELLER_USER.name,
									viewed_at: "2026-12-10T10:00:00.000Z",
								},
							],
						},
						{
							id: "cmt-view-2",
							content: "Ainda não visualizado",
							author_id: "user-admin",
							author_name: "Administrador",
							created_at: "2026-12-10T11:00:00.000Z",
							updated_at: "2026-12-10T11:00:00.000Z",
							views: [
								{
									user_id: "user-admin",
									name: "Administrador",
									viewed_at: "2026-12-10T11:00:00.000Z",
								},
							],
						},
					],
					attachments: [],
				}),
			"POST /agenda/:id/comments/views": ({ body }) =>
				envelope(
					(body as { comment_ids: string[] }).comment_ids.map((id) => ({
						comment_id: id,
						views: [],
					})),
				),
		});

		render(
			<QueryClientProvider client={queryClient}>
				<AgendaEventComments event={EVENTO_FUTURO} open />
			</QueryClientProvider>,
		);

		expect(await screen.findAllByTestId("comment-views-bar")).toHaveLength(2);
		await waitFor(() => {
			expect(api.calls).toContainEqual(
				expect.objectContaining({
					method: "POST",
					path: "/agenda/evt-extras-1/comments/views",
					body: { comment_ids: ["cmt-view-2"] },
				}),
			);
		});
		vi.unstubAllGlobals();
	});

	it("envia subtarefa, comentário inicial e arquivo preparados ao criar novo evento @spec:AC-344", async () => {
		const api = installApiMock({
			"POST /agenda": () => ({
				status: 201,
				...envelope({
					...EVENTO_FUTURO,
					id: "evt-novo-99",
				}),
			}),
			"POST /agenda/:id/subtasks": () => ({
				status: 201,
				...envelope({
					id: "sub-novo",
					title: "Preparar apresentação",
					completed: false,
					position: 0,
					created_at: "2026-12-10T10:00:00.000Z",
				}),
			}),
			"POST /agenda/:id/comments": () => ({
				status: 201,
				...envelope({
					id: "cmt-novo",
					content: "Levar contrato impresso.",
					author_id: SELLER_USER.id,
					author_name: SELLER_USER.name,
					created_at: "2026-12-10T10:01:00.000Z",
				}),
			}),
			"POST /agenda/:id/attachments": () => ({
				status: 201,
				...envelope({
					id: "att-novo",
					file_name: "escopo.pdf",
					mime_type: "application/pdf",
					size_bytes: 120,
					author_id: SELLER_USER.id,
					author_name: SELLER_USER.name,
					created_at: "2026-12-10T10:02:00.000Z",
				}),
			}),
		});

		const onClose = vi.fn();

		render(
			<QueryClientProvider client={queryClient}>
				<ToastProvider>
					<AgendaEventDialog
						open
						event={null}
						date="2099-12-10"
						onClose={onClose}
					/>
				</ToastProvider>
			</QueryClientProvider>,
		);

		const dialog = await screen.findByRole("dialog", { name: "Novo evento" });
		fireEvent.change(within(dialog).getByLabelText("Título"), {
			target: { value: "Apresentação final" },
		});
		fireEvent.click(within(dialog).getByRole("tab", { name: "Detalhes" }));

		fireEvent.change(within(dialog).getByLabelText("Nova subtarefa inicial"), {
			target: { value: "Preparar apresentação" },
		});
		fireEvent.click(
			within(dialog).getByRole("button", { name: "Adicionar subtarefa" }),
		);

		fireEvent.click(within(dialog).getByRole("tab", { name: "Comentários" }));
		fireEvent.change(
			within(dialog).getByLabelText("Comentário inicial (opcional)"),
			{
				target: { value: "Levar contrato impresso." },
			},
		);

		fireEvent.click(within(dialog).getByRole("tab", { name: "Detalhes" }));
		const arquivo = new File(["pdf"], "escopo.pdf", {
			type: "application/pdf",
		});
		fireEvent.change(within(dialog).getByLabelText("+ Selecionar arquivos"), {
			target: { files: [arquivo] },
		});

		fireEvent.click(
			within(dialog).getByRole("button", { name: "Criar evento" }),
		);

		await waitFor(() => {
			expect(onClose).toHaveBeenCalled();
		});

		expect(api.calls).toContainEqual(
			expect.objectContaining({
				method: "POST",
				path: "/agenda/evt-novo-99/subtasks",
				body: { title: "Preparar apresentação" },
			}),
		);
		expect(api.calls).toContainEqual(
			expect.objectContaining({
				method: "POST",
				path: "/agenda/evt-novo-99/comments",
				body: { content: "Levar contrato impresso." },
			}),
		);
		const anexoEnviado = api.calls.find(
			(call) =>
				call.method === "POST" &&
				call.path === "/agenda/evt-novo-99/attachments",
		);
		expect(anexoEnviado?.body).toBeInstanceOf(FormData);
	});

	it("atualiza subtarefa e comentário direto no cache sem refazer GET /agenda ou GET /agenda/:id/details e hidrata campos completos @spec:AC-345", async () => {
		const api = installApiMock({
			"GET /agenda/:id/details": () =>
				envelope({
					event: {
						description: "Descrição completa hidratada",
						location: "Sala Executiva 4",
						video_url: "https://meet.google.com/xyz-1234-abc",
					},
					subtasks: [],
					comments: [],
					attachments: [],
				}),
			"POST /agenda/:id/subtasks": ({ body }) => ({
				status: 201,
				...envelope({
					id: "sub-cache-1",
					title: (body as { title: string }).title,
					completed: false,
					position: 0,
					created_at: "2026-12-10T11:00:00.000Z",
				}),
			}),
			"POST /agenda/:id/comments": ({ body }) => ({
				status: 201,
				...envelope({
					id: "cmt-cache-1",
					content: (body as { content: string }).content,
					author_id: SELLER_USER.id,
					author_name: SELLER_USER.name,
					created_at: "2026-12-10T11:05:00.000Z",
				}),
			}),
		});

		const eventoResumido: AgendaEvent = {
			...EVENTO_FUTURO,
			id: "evt-resumido-1",
			description: null,
			location: undefined,
			video_url: undefined,
		};

		render(
			<QueryClientProvider client={queryClient}>
				<ToastProvider>
					<AgendaEventDialog
						open
						event={eventoResumido}
						date="2099-12-10"
						onClose={() => {}}
					/>
				</ToastProvider>
			</QueryClientProvider>,
		);

		const dialog = await screen.findByRole("dialog", { name: "Editar evento" });
		fireEvent.click(within(dialog).getByRole("tab", { name: "Detalhes" }));

		await waitFor(() => {
			expect(within(dialog).getByLabelText("Endereço (opcional)")).toHaveValue(
				"Sala Executiva 4",
			);
			expect(
				within(dialog).getByLabelText("Link de vídeo (opcional)"),
			).toHaveValue("https://meet.google.com/xyz-1234-abc");
		});

		const chamadasIniciaisDetails = api.calls.filter(
			(call) => call.path === "/agenda/evt-resumido-1/details",
		).length;
		expect(chamadasIniciaisDetails).toBe(1);

		fireEvent.change(within(dialog).getByLabelText("Nova subtarefa"), {
			target: { value: "Enviar ata" },
		});
		fireEvent.click(within(dialog).getByRole("button", { name: "Adicionar" }));
		expect(await within(dialog).findByText("Enviar ata")).toBeInTheDocument();

		fireEvent.click(within(dialog).getByRole("tab", { name: "Comentários" }));
		fireEvent.change(within(dialog).getByLabelText("Novo comentário"), {
			target: { value: "Ata encaminhada." },
		});
		fireEvent.click(within(dialog).getByRole("button", { name: "Enviar" }));
		expect(
			await within(dialog).findByText("Ata encaminhada."),
		).toBeInTheDocument();

		expect(api.calls.filter((call) => call.path === "/agenda")).toHaveLength(0);
		expect(
			api.calls.filter(
				(call) => call.path === "/agenda/evt-resumido-1/details",
			),
		).toHaveLength(1);
		expect(
			api.calls.filter((call) => call.path === "/agenda/people"),
		).toHaveLength(1);
	});

	it("dispara celebração ao marcar subtarefa da agenda como concluída e não dispara ao desmarcar", async () => {
		installApiMock({
			"GET /agenda/:id/details": () =>
				envelope({
					subtasks: [
						{
							id: "sub-cel-1",
							title: "Confirmar sala",
							completed: false,
							position: 0,
							created_at: "2026-12-10T10:00:00.000Z",
						},
					],
					comments: [],
					attachments: [],
				}),
			"PATCH /agenda/:id/subtasks/:subtaskId": ({ body }) =>
				envelope({
					id: "sub-cel-1",
					title: "Confirmar sala",
					completed: Boolean((body as { completed?: boolean }).completed),
					position: 0,
					created_at: "2026-12-10T10:00:00.000Z",
				}),
		});

		render(
			<QueryClientProvider client={queryClient}>
				<CompletionCelebrationHost />
				<AgendaEventExtras event={EVENTO_FUTURO} open />
			</QueryClientProvider>,
		);

		const checkbox = await screen.findByRole("checkbox", {
			name: "Confirmar sala",
		});
		fireEvent.click(checkbox);

		expect(
			await screen.findByTestId("completion-celebration"),
		).toBeInTheDocument();

		// Desmarcar não cria uma segunda animação.
		fireEvent.click(checkbox);
		await waitFor(() => expect(checkbox).not.toBeChecked());
		expect(screen.getAllByTestId("completion-celebration")).toHaveLength(1);
	});
});
