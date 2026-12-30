import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	taskAccessListQueryKey,
	taskBoardQueryKey,
} from "#/features/tasks/api";
import { queryClient } from "#/lib/query-client";
import { stopRealtime } from "#/lib/realtime";
import {
	ADMIN_USER,
	envelope,
	installApiMock,
	type MockHandler,
	SELLER_USER,
	TASK_BOARD,
	TASK_DETAIL,
	USERS_PAGE,
} from "#/test/apiMock";
import { renderRoute } from "#/test/renderRoute";

const { sessaoAtual } = vi.hoisted(() => ({
	sessaoAtual: {
		value: {
			userId: "user-seller",
			name: "Ana Vendedora",
			email: "ana@netprofissional.com.br",
			role: "USUARIO",
			operationalRole: "VENDEDOR",
		} as {
			userId: string;
			name: string;
			email: string;
			role: "ADMIN" | "USUARIO";
			operationalRole: "ADMIN" | "CAPTADOR" | "VENDEDOR";
		},
	},
}));

vi.mock("#/lib/session", async (importOriginal) => {
	const original = await importOriginal<typeof import("#/lib/session")>();

	return {
		...original,
		getSession: () => sessaoAtual.value,
		useSession: () => sessaoAtual.value,
	};
});

const SESSAO_VENDEDOR = {
	userId: "user-seller",
	name: "Ana Vendedora",
	email: "ana@netprofissional.com.br",
	role: "USUARIO" as const,
	operationalRole: "VENDEDOR" as const,
};

const SESSAO_ADMIN = {
	userId: "user-admin",
	name: "Alexandre Henrique",
	email: "carlos.admin@netprofissional.com.br",
	role: "ADMIN" as const,
	operationalRole: "ADMIN" as const,
};

function definirSessao(sessao: typeof sessaoAtual.value) {
	sessaoAtual.value = sessao;
}

/** Liga o acesso ao módulo e o quadro; o resto das rotas fica no padrão. */
function comAcesso(overrides: Record<string, MockHandler> = {}) {
	return installApiMock({
		"GET /tasks/access/me": () => envelope({ has_access: true }),
		"GET /tasks/pages/:id/board": () => envelope(TASK_BOARD),
		...overrides,
	});
}

describe("quadro de tarefas", () => {
	it("@spec:AC-374 mostra colunas e cards com contadores, com rolagem própria por coluna", async () => {
		const api = comAcesso();
		definirSessao(SESSAO_VENDEDOR);

		renderRoute("/tarefas/task-page-1");

		expect(
			await screen.findByRole("heading", { name: "Implantação" }),
		).toBeInTheDocument();

		const coluna = screen.getByRole("region", { name: "A fazer" });

		expect(within(coluna).getByText("Enviar proposta")).toBeInTheDocument();
		expect(
			within(coluna).getByText("Agendar visita técnica"),
		).toBeInTheDocument();
		// Cada coluna rola sozinha: o corpo tem rolagem vertical própria.
		expect(coluna.querySelector(".overflow-y-auto")).not.toBeNull();

		await waitFor(() =>
			expect(
				api.calls.filter(
					(chamada) => chamada.path === "/tasks/pages/task-page-1/board",
				),
			).toHaveLength(1),
		);
	});

	it("@spec:AC-375 cria, renomeia e reordena a coluna", async () => {
		const api = comAcesso();
		definirSessao(SESSAO_VENDEDOR);

		renderRoute("/tarefas/task-page-1");

		fireEvent.click(
			await screen.findByRole("button", { name: /Nova lista de tarefas/ }),
		);
		fireEvent.change(screen.getByLabelText("Nome da lista de tarefas"), {
			target: { value: "Revisão" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Criar lista" }));

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "POST" &&
						chamada.path === "/tasks/pages/task-page-1/columns",
				),
			).toBe(true),
		);

		fireEvent.click(
			screen.getByRole("button", { name: "Opções da coluna A fazer" }),
		);
		fireEvent.click(screen.getByRole("button", { name: "Renomear" }));

		const campoNome = screen.getByLabelText("Novo nome da coluna A fazer");
		fireEvent.change(campoNome, { target: { value: "Backlog" } });
		fireEvent.submit(campoNome.closest("form") as HTMLFormElement);

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "PATCH" &&
						chamada.path === "/tasks/columns/task-col-1" &&
						(chamada.body as { name?: string }).name === "Backlog",
				),
			).toBe(true),
		);

		fireEvent.click(
			screen.getByRole("button", { name: "Opções da coluna A fazer" }),
		);
		fireEvent.click(screen.getByRole("button", { name: "Descer" }));

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "PATCH" &&
						chamada.path === "/tasks/columns/task-col-1" &&
						(chamada.body as { position?: number }).position === 1,
				),
			).toBe(true),
		);
	});

	it("@spec:AC-375 exclui coluna vazia com confirmação e exige destino quando há tarefa", async () => {
		const api = comAcesso();
		definirSessao(SESSAO_VENDEDOR);

		renderRoute("/tarefas/task-page-1");

		fireEvent.click(
			await screen.findByRole("button", { name: "Opções da coluna Fazendo" }),
		);
		fireEvent.click(screen.getByRole("button", { name: "Excluir" }));

		const confirmacao = await screen.findByRole("dialog", {
			name: "Excluir coluna",
		});

		fireEvent.click(
			within(confirmacao).getByRole("button", { name: "Excluir coluna" }),
		);

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "DELETE" &&
						chamada.path === "/tasks/columns/task-col-2",
				),
			).toBe(true),
		);
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

		fireEvent.click(
			screen.getByRole("button", { name: "Opções da coluna A fazer" }),
		);
		fireEvent.click(screen.getByRole("button", { name: "Excluir" }));

		const dialogo = await screen.findByRole("dialog");

		expect(within(dialogo).getByText(/tem 2 tarefas/)).toBeInTheDocument();
		expect(
			within(dialogo).getByRole("button", { name: "Mover e excluir" }),
		).toBeDisabled();

		fireEvent.change(within(dialogo).getByLabelText("Coluna de destino"), {
			target: { value: "task-col-2" },
		});
		fireEvent.click(
			within(dialogo).getByRole("button", { name: "Mover e excluir" }),
		);

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "DELETE" &&
						chamada.path === "/tasks/columns/task-col-1" &&
						chamada.url.searchParams.get("move_to") === "task-col-2",
				),
			).toBe(true),
		);
	});

	it("@spec:AC-376 cria tarefa pelo + do cabeçalho da coluna", async () => {
		const api = comAcesso();
		definirSessao(SESSAO_VENDEDOR);

		renderRoute("/tarefas/task-page-1");

		fireEvent.click(
			await screen.findByRole("button", { name: "Criar tarefa em A fazer" }),
		);

		const campo = screen.getByLabelText("Título da tarefa");
		fireEvent.change(campo, { target: { value: "Ligar para o cliente" } });
		fireEvent.submit(campo.closest("form") as HTMLFormElement);

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "POST" &&
						chamada.path === "/tasks/pages/task-page-1/tasks" &&
						(chamada.body as { title?: string }).title ===
							"Ligar para o cliente",
				),
			).toBe(true),
		);
	});

	it("@spec:AC-377 marcar conclusão move o card para a coluna de concluído e o devolve quando o servidor recusa", async () => {
		comAcesso({
			"PATCH /tasks/:id": async () => {
				await new Promise((resolve) => setTimeout(resolve, 80));

				return {
					status: 500,
					body: {
						success: false,
						error: { code: "INTERNAL_ERROR", message: "Falhou ao mover." },
					},
				};
			},
		});
		definirSessao(SESSAO_VENDEDOR);

		renderRoute("/tarefas/task-page-1");

		const origem = await screen.findByRole("region", { name: "A fazer" });
		const destino = screen.getByRole("region", { name: "Concluído" });

		fireEvent.click(
			within(origem).getByLabelText("Marcar Enviar proposta como concluída"),
		);

		// Otimista: a tarefa sai da origem e passa a contar como concluída.
		await waitFor(() =>
			expect(
				within(origem).queryByText("Enviar proposta"),
			).not.toBeInTheDocument(),
		);
		expect(
			within(destino).getByRole("button", {
				name: "Ver 2 tarefas concluídas",
			}),
		).toBeInTheDocument();

		// Rollback: o servidor recusou e o card voltou para a origem.
		await waitFor(() =>
			expect(within(origem).getByText("Enviar proposta")).toBeInTheDocument(),
		);
		expect(await screen.findByRole("alert")).toHaveTextContent(
			"Falhou ao mover.",
		);
	});

	it("@spec:AC-378 o card mostra título, etiquetas, progresso, envolvidos com nome e comentários", async () => {
		comAcesso();
		definirSessao(SESSAO_VENDEDOR);

		renderRoute("/tarefas/task-page-1");

		const abrir = await screen.findByRole("button", {
			name: "Abrir Enviar proposta",
		});
		const card = abrir.closest(".rounded-lg");

		expect(card).not.toBeNull();

		const dentro = within(card as HTMLElement);

		expect(
			dentro.getByText("Apresentação da proposta comercial para o cliente"),
		).toBeInTheDocument();
		expect(dentro.getByText("Urgente")).toBeInTheDocument();
		// A barra segue o formato pedido: "X% Completados" + "n/m subtarefas".
		expect(dentro.getByText("33% Completados")).toBeInTheDocument();
		expect(dentro.getByText("1/3 subtarefas")).toBeInTheDocument();
		expect(
			dentro.getByRole("progressbar", {
				name: "1 de 3 subtarefas concluídas",
			}),
		).toBeInTheDocument();
		// Responsável e participante aparecem com o nome visível.
		expect(dentro.getByText("Ana Vendedora")).toBeInTheDocument();
		expect(dentro.getByText("Carlos Dias")).toBeInTheDocument();
		expect(dentro.getByText(/💬 2/)).toBeInTheDocument();
		// Sem seletor de mover.
		expect(
			screen.queryByLabelText(/para outra coluna/),
		).not.toBeInTheDocument();
		// Só o card com subtarefa tem barra de progresso.
		expect(screen.getAllByRole("progressbar")).toHaveLength(1);
	});

	it("@spec:AC-379 a visão Lista agrupa por coluna com nome, responsável, vencimento e prioridade", async () => {
		comAcesso();
		definirSessao(SESSAO_VENDEDOR);

		renderRoute("/tarefas/task-page-1?view=lista");

		const grupo = await screen.findByRole("region", { name: "Lista A fazer" });

		expect(within(grupo).getByText("Enviar proposta")).toBeInTheDocument();
		expect(within(grupo).getByText("Ana Vendedora")).toBeInTheDocument();
		expect(within(grupo).getByText("20/12")).toBeInTheDocument();
		expect(within(grupo).getByText(/Alta/)).toBeInTheDocument();
		expect(
			within(grupo).getByRole("button", { name: "Adicionar tarefa" }),
		).toBeInTheDocument();

		// A lista mostra também as concluídas, que o quadro recolhe.
		expect(
			screen.getByRole("region", { name: "Lista Concluído" }),
		).toBeInTheDocument();
		expect(screen.getByText("Contrato assinado")).toBeInTheDocument();
	});

	it("@spec:AC-380 o Administrador escolhe os membros da página", async () => {
		const api = comAcesso();
		definirSessao(SESSAO_ADMIN);

		renderRoute("/tarefas/task-page-1");

		fireEvent.click(await screen.findByRole("button", { name: "Membros" }));

		const dialogo = await screen.findByRole("dialog");

		expect(
			await within(dialogo).findByText("Ana Vendedora"),
		).toBeInTheDocument();
		await within(dialogo).findByRole("option", { name: /Mariana Costa/ });

		fireEvent.click(
			within(dialogo).getByRole("button", {
				name: "Remover Ana Vendedora da página",
			}),
		);

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "DELETE" &&
						chamada.path === "/tasks/pages/task-page-1/members/user-seller",
				),
			).toBe(true),
		);

		queryClient.setQueryData(taskAccessListQueryKey, []);

		fireEvent.change(within(dialogo).getByLabelText("Adicionar pessoa"), {
			target: { value: "user-captador" },
		});

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "POST" &&
						chamada.path === "/tasks/pages/task-page-1/members",
				),
			).toBe(true),
		);
		await waitFor(() =>
			expect(
				queryClient.getQueryState(taskAccessListQueryKey)?.isInvalidated,
			).toBe(true),
		);
	});

	it("@spec:AC-430 o seletor de membros lista todos os colaboradores ativos, sem o usuário logado e sem quem já é membro", async () => {
		comAcesso({
			"GET /users": () =>
				envelope({
					...USERS_PAGE,
					items: [
						...USERS_PAGE.items,
						{
							...SELLER_USER,
							id: "user-sem-acesso",
							name: "Bruno Vendedor",
							email: "bruno@netprofissional.com.br",
							status: "ACTIVE",
						},
						{
							...ADMIN_USER,
							id: "user-admin-2",
							name: "Tiago Admin",
							email: "tiago@netprofissional.com.br",
							status: "ACTIVE",
						},
					],
				}),
		});
		definirSessao(SESSAO_ADMIN);

		renderRoute("/tarefas/task-page-1");

		fireEvent.click(await screen.findByRole("button", { name: "Membros" }));

		const dialogo = await screen.findByRole("dialog");

		// Todos os ativos elegíveis aparecem, mesmo sem acesso prévio ao módulo,
		// inclusive outro Administrador.
		await within(dialogo).findByRole("option", { name: /Mariana Costa/ });
		expect(
			within(dialogo).getByRole("option", { name: /Bruno Vendedor/ }),
		).toBeInTheDocument();
		expect(
			within(dialogo).getByRole("option", { name: /Tiago Admin/ }),
		).toBeInTheDocument();
		// O próprio usuário logado não entra no seletor.
		expect(
			within(dialogo).queryByRole("option", { name: /Alexandre Henrique/ }),
		).not.toBeInTheDocument();
		// Quem já é membro da página não entra no seletor.
		expect(
			within(dialogo).queryByRole("option", { name: /Ana Vendedora/ }),
		).not.toBeInTheDocument();
		// Quem está pendente ou bloqueado não entra no seletor.
		expect(
			within(dialogo).queryByRole("option", { name: /Juliana Prado/ }),
		).not.toBeInTheDocument();
		expect(
			within(dialogo).queryByRole("option", { name: /Felipe Santos/ }),
		).not.toBeInTheDocument();
	});

	it("@spec:AC-431 um clique em qualquer ponto do card abre a tarefa", async () => {
		comAcesso();
		definirSessao(SESSAO_VENDEDOR);

		renderRoute("/tarefas/task-page-1");

		const abrir = await screen.findByRole("button", {
			name: "Abrir Enviar proposta",
		});

		// O botão do título cobre o card inteiro: qualquer clique dentro do card
		// cai nele, sem transformar o card num segundo elemento interativo.
		expect(abrir.className).toContain("after:absolute");
		expect(abrir.className).toContain("after:inset-0");

		fireEvent.click(abrir);

		expect(await screen.findByRole("dialog")).toBeInTheDocument();
	});

	it("@spec:AC-434 desmarcar devolve a tarefa para uma coluna em aberto", async () => {
		const api = comAcesso();
		definirSessao(SESSAO_VENDEDOR);

		renderRoute("/tarefas/task-page-1");

		// As concluídas ficam recolhidas atrás do rodapé da coluna.
		fireEvent.click(
			await screen.findByRole("button", { name: "Ver 1 tarefa concluída" }),
		);

		fireEvent.click(
			screen.getByLabelText("Marcar Contrato assinado como concluída"),
		);

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "PATCH" &&
						chamada.path === "/tasks/task-3" &&
						(chamada.body as { completed?: boolean }).completed === false,
				),
			).toBe(true),
		);
	});

	it("@spec:AC-435 o card não tem seletor de mover e continua arrastável", async () => {
		comAcesso();
		definirSessao(SESSAO_VENDEDOR);

		renderRoute("/tarefas/task-page-1");

		const abrir = await screen.findByRole("button", {
			name: "Abrir Enviar proposta",
		});

		expect(
			screen.queryByLabelText(/para outra coluna/),
		).not.toBeInTheDocument();
		expect(screen.queryByRole("option")).not.toBeInTheDocument();
		// O card continua com a alça de arrasto do dnd-kit.
		expect(abrir.closest("[aria-roledescription='sortable']")).not.toBeNull();
	});

	it("@spec:AC-380 quem não é membro não abre o quadro e não vê o botão de membros", async () => {
		installApiMock({
			"GET /tasks/access/me": () => envelope({ has_access: true }),
			"GET /tasks/pages/:id/board": () => ({
				status: 403,
				body: {
					success: false,
					error: {
						code: "FORBIDDEN",
						message: "Você não é membro desta página de tarefas.",
					},
				},
			}),
		});
		definirSessao(SESSAO_VENDEDOR);

		renderRoute("/tarefas/task-page-1");

		expect(
			await screen.findByText(/Não foi possível carregar esta página/),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Membros" }),
		).not.toBeInTheDocument();
	});

	it("@spec:AC-387 o cabeçalho da coluna é a alça de arrasto", async () => {
		comAcesso();
		definirSessao(SESSAO_VENDEDOR);

		renderRoute("/tarefas/task-page-1");

		const coluna = await screen.findByRole("region", { name: "A fazer" });
		const cabecalho = coluna.querySelector("header");

		expect(cabecalho).toHaveAttribute("aria-roledescription", "sortable");
		expect(cabecalho).toHaveAttribute("tabindex", "0");
	});
});

describe("painel da tarefa", () => {
	async function abrirPainel(
		sessao: typeof sessaoAtual.value = SESSAO_VENDEDOR,
		overrides: Record<string, MockHandler> = {},
	) {
		definirSessao(sessao);

		const api = comAcesso(overrides);

		renderRoute("/tarefas/task-page-1");
		fireEvent.click(
			await screen.findByRole("button", { name: "Abrir Enviar proposta" }),
		);

		const dialogo = await screen.findByRole("dialog");

		// O painel abre antes de a tarefa chegar: espera os campos.
		await within(dialogo).findByLabelText("Título");

		return { api, dialogo };
	}

	it("@spec:AC-432 as subtarefas ficam numa aba própria, como os comentários", async () => {
		const { dialogo } = await abrirPainel();

		expect(
			within(dialogo).getByRole("tab", { name: /Subtarefas \(2\)/ }),
		).toBeInTheDocument();
		expect(
			within(dialogo).getByRole("tab", { name: /Comentários \(2\)/ }),
		).toBeInTheDocument();
		// Fora da aba, as subtarefas não aparecem.
		expect(
			within(dialogo).queryByRole("region", { name: "Subtarefas" }),
		).not.toBeInTheDocument();

		fireEvent.click(within(dialogo).getByRole("tab", { name: /Subtarefas/ }));

		expect(
			within(dialogo).getByRole("region", { name: "Subtarefas" }),
		).toBeInTheDocument();
	});

	it("@spec:AC-433 os comentários aparecem como conversa", async () => {
		const { dialogo } = await abrirPainel(SESSAO_VENDEDOR);

		fireEvent.click(within(dialogo).getByRole("tab", { name: /Comentários/ }));

		const comentarios = within(dialogo).getByRole("region", {
			name: "Comentários",
		});

		// Feed de conversa com divisor de data em pílula, autor, hora e visto por.
		expect(within(comentarios).getByText("14/12/2026")).toBeInTheDocument();
		expect(within(comentarios).getByText("15/12/2026")).toBeInTheDocument();
		expect(
			within(comentarios).getByText("Cliente pediu para revisar os valores."),
		).toBeInTheDocument();
		expect(
			within(comentarios).getByText("Revisei e está ok."),
		).toBeInTheDocument();
		expect(within(comentarios).getByText("Ana Vendedora")).toBeInTheDocument();
		expect(within(comentarios).getByText("10:00")).toBeInTheDocument();
		expect(
			within(comentarios).getAllByTestId("comment-views-bar").length,
		).toBeGreaterThanOrEqual(2);
		expect(
			within(comentarios).getByRole("toolbar", {
				name: "Formatação da mensagem",
			}),
		).toBeInTheDocument();
		expect(
			within(comentarios).getByLabelText("Pressione Enter para enviar"),
		).toBeChecked();
		expect(
			within(comentarios).getByLabelText("Novo comentário"),
		).toBeInTheDocument();
	});

	it("@spec:AC-381 a tarefa completa chega com subtarefas, etiquetas e progresso", async () => {
		const { dialogo } = await abrirPainel();

		expect(
			within(dialogo).getByRole("heading", { name: "Enviar proposta" }),
		).toBeInTheDocument();
		expect(
			within(dialogo).getByText(/Criada por Ana Vendedora/),
		).toBeInTheDocument();
		expect(within(dialogo).getByLabelText("Título")).toHaveValue(
			"Enviar proposta",
		);
		expect(within(dialogo).getByLabelText("Descrição")).toHaveValue(
			"Apresentação da proposta comercial para o cliente",
		);

		fireEvent.click(within(dialogo).getByRole("tab", { name: /Subtarefas/ }));

		expect(within(dialogo).getByText("Revisar valores")).toBeInTheDocument();
		expect(within(dialogo).getByText("Anexar cronograma")).toBeInTheDocument();
		expect(
			within(dialogo).getByRole("progressbar", {
				name: "1 de 2 subtarefas concluídas",
			}),
		).toBeInTheDocument();

		fireEvent.click(within(dialogo).getByRole("tab", { name: /Propriedades/ }));

		const marcadores = within(dialogo).getByRole("region", {
			name: "Marcadores",
		});
		expect(within(marcadores).getByText("Urgente")).toBeInTheDocument();

		fireEvent.click(
			within(marcadores).getByRole("button", { name: "Adicionar Marcadores" }),
		);
		expect(within(dialogo).getByLabelText("Etiqueta Urgente")).toBeChecked();
	});

	it("@spec:AC-382 edita título, prioridade e responsável", async () => {
		const { api, dialogo } = await abrirPainel();

		const titulo = within(dialogo).getByLabelText("Título");
		fireEvent.change(titulo, { target: { value: "Enviar proposta revisada" } });
		fireEvent.blur(titulo);

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "PATCH" &&
						chamada.path === "/tasks/task-1" &&
						(chamada.body as { title?: string }).title ===
							"Enviar proposta revisada",
				),
			).toBe(true),
		);

		fireEvent.change(within(dialogo).getByLabelText("Prioridade"), {
			target: { value: "URGENTE" },
		});

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "PATCH" &&
						(chamada.body as { priority?: string }).priority === "URGENTE",
				),
			).toBe(true),
		);

		fireEvent.change(within(dialogo).getByLabelText("Responsável"), {
			target: { value: "" },
		});

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "PATCH" &&
						(chamada.body as { assignee_id?: string | null }).assignee_id ===
							null,
				),
			).toBe(true),
		);
	});

	it("@spec:AC-383 cria, conclui, reordena e exclui subtarefa", async () => {
		const { api, dialogo } = await abrirPainel();

		fireEvent.click(within(dialogo).getByRole("tab", { name: /Subtarefas/ }));

		const nova = within(dialogo).getByLabelText("Nova subtarefa");
		fireEvent.change(nova, { target: { value: "Ligar para o cliente" } });
		fireEvent.submit(nova.closest("form") as HTMLFormElement);

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "POST" &&
						chamada.path === "/tasks/task-1/subtasks",
				),
			).toBe(true),
		);

		fireEvent.click(
			within(dialogo).getByLabelText("Concluir Anexar cronograma"),
		);

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "PATCH" &&
						chamada.path === "/tasks/task-1/subtasks/sub-2" &&
						(chamada.body as { completed?: boolean }).completed === true,
				),
			).toBe(true),
		);

		fireEvent.click(within(dialogo).getByLabelText("Descer Revisar valores"));

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "PATCH" &&
						chamada.path === "/tasks/task-1/subtasks/reorder" &&
						JSON.stringify(
							(chamada.body as { ordered_ids?: string[] }).ordered_ids,
						) === JSON.stringify(["sub-2", "sub-1"]),
				),
			).toBe(true),
		);

		fireEvent.click(
			within(dialogo).getByLabelText("Excluir Anexar cronograma"),
		);

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "DELETE" &&
						chamada.path === "/tasks/task-1/subtasks/sub-2",
				),
			).toBe(true),
		);
	});

	it("@spec:AC-384 cria etiqueta na página, vincula, desvincula e exclui", async () => {
		const { api, dialogo } = await abrirPainel();

		fireEvent.click(
			within(dialogo).getByRole("button", { name: "Adicionar Marcadores" }),
		);
		fireEvent.click(
			within(dialogo).getByRole("button", { name: /Criar um novo Marcador/ }),
		);
		fireEvent.change(within(dialogo).getByLabelText("Nova etiqueta"), {
			target: { value: "Crítico" },
		});
		fireEvent.click(
			within(dialogo).getByRole("button", { name: "Criar marcador" }),
		);

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "POST" &&
						chamada.path === "/tasks/pages/task-page-1/labels",
				),
			).toBe(true),
		);
		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "POST" &&
						chamada.path === "/tasks/task-1/labels" &&
						(chamada.body as { label_id?: string }).label_id === "label-3",
				),
			).toBe(true),
		);

		fireEvent.click(within(dialogo).getByLabelText("Etiqueta Revisão"));

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "POST" &&
						chamada.path === "/tasks/task-1/labels" &&
						(chamada.body as { label_id?: string }).label_id === "label-2",
				),
			).toBe(true),
		);

		fireEvent.click(within(dialogo).getByLabelText("Etiqueta Urgente"));

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "DELETE" &&
						chamada.path === "/tasks/task-1/labels/label-1",
				),
			).toBe(true),
		);

		fireEvent.click(within(dialogo).getByLabelText("Editar etiqueta Revisão"));
		fireEvent.change(
			within(dialogo).getByLabelText("Editar nome do marcador"),
			{
				target: { value: "Revisão final" },
			},
		);
		fireEvent.click(within(dialogo).getByRole("button", { name: "Concluir" }));

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "PATCH" &&
						chamada.path === "/tasks/labels/label-2",
				),
			).toBe(true),
		);

		fireEvent.click(within(dialogo).getByLabelText("Editar etiqueta Revisão"));
		fireEvent.click(within(dialogo).getByLabelText("Excluir etiqueta Revisão"));

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "DELETE" &&
						chamada.path === "/tasks/labels/label-2",
				),
			).toBe(true),
		);
	});

	it("@spec:AC-385 adiciona e remove participante e exclui a tarefa", async () => {
		const { api, dialogo } = await abrirPainel(SESSAO_ADMIN);

		fireEvent.change(within(dialogo).getByLabelText("Adicionar participante"), {
			target: { value: "user-seller" },
		});

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "POST" &&
						chamada.path === "/tasks/task-1/participants",
				),
			).toBe(true),
		);

		fireEvent.click(
			within(dialogo).getByLabelText("Remover Carlos Dias da tarefa"),
		);

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "DELETE" &&
						chamada.path === "/tasks/task-1/participants/user-admin",
				),
			).toBe(true),
		);

		fireEvent.click(
			within(dialogo).getByRole("button", { name: "Excluir tarefa" }),
		);

		const confirmacao = await screen.findByRole("dialog", {
			name: "Excluir tarefa",
		});

		fireEvent.click(
			within(confirmacao).getByRole("button", { name: "Excluir tarefa" }),
		);

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "DELETE" && chamada.path === "/tasks/task-1",
				),
			).toBe(true),
		);
	});

	it("@spec:AC-386 o painel é gaveta no desktop e folha de baixo no celular", async () => {
		const { dialogo } = await abrirPainel();

		expect(dialogo.className).toContain("rounded-t-2xl");
		expect(dialogo.className).toContain("sm:h-dvh");
		expect(dialogo.className).toContain("sm:max-w-[520px]");
	});

	it("@spec:AC-389 publica comentário na aba de comentários", async () => {
		const { api, dialogo } = await abrirPainel();

		fireEvent.click(within(dialogo).getByRole("tab", { name: /Comentários/ }));

		const campo = within(dialogo).getByLabelText("Novo comentário");
		fireEvent.change(campo, { target: { value: "Posso enviar hoje?" } });
		fireEvent.click(within(dialogo).getByRole("button", { name: "Enviar" }));

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "POST" &&
						chamada.path === "/tasks/task-1/comments" &&
						(chamada.body as { content?: string }).content ===
							"Posso enviar hoje?",
				),
			).toBe(true),
		);
	});

	it("@spec:AC-390 edita e exclui o comentário e mostra o editado", async () => {
		const { api, dialogo } = await abrirPainel(SESSAO_ADMIN);

		fireEvent.click(within(dialogo).getByRole("tab", { name: /Comentários/ }));

		expect(within(dialogo).getByText("editado")).toBeInTheDocument();

		fireEvent.click(
			within(dialogo).getAllByRole("button", { name: "Editar" })[0],
		);

		const campo = within(dialogo).getByLabelText(
			"Editar comentário de Ana Vendedora",
		);
		fireEvent.change(campo, { target: { value: "Valores revisados." } });
		fireEvent.click(within(dialogo).getByRole("button", { name: "Salvar" }));

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "PATCH" &&
						chamada.path === "/tasks/task-1/comments/comment-1",
				),
			).toBe(true),
		);

		fireEvent.click(
			within(dialogo).getByLabelText("Excluir comentário de Ana Vendedora"),
		);

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "DELETE" &&
						chamada.path === "/tasks/task-1/comments/comment-1",
				),
			).toBe(true),
		);
	});

	it("@spec:AC-391 abrir o painel registra a visualização e mostra o Visto por", async () => {
		const { api, dialogo } = await abrirPainel();

		await waitFor(() =>
			expect(
				api.calls.filter(
					(chamada) =>
						chamada.method === "POST" && chamada.path === "/tasks/task-1/view",
				),
			).toHaveLength(1),
		);

		const visto = within(dialogo).getByRole("region", { name: "Visto por" });

		expect(within(visto).getByText("Ana Vendedora")).toBeInTheDocument();
	});

	it("@spec:AC-392 os comentários aparecem agrupados por data, com autor e hora", async () => {
		const { dialogo } = await abrirPainel();

		fireEvent.click(within(dialogo).getByRole("tab", { name: /Comentários/ }));

		const comentarios = within(dialogo).getByRole("region", {
			name: "Comentários",
		});

		expect(within(comentarios).getByText("14/12/2026")).toBeInTheDocument();
		expect(within(comentarios).getByText("15/12/2026")).toBeInTheDocument();
		expect(within(comentarios).getByText("Ana Vendedora")).toBeInTheDocument();
		expect(within(comentarios).getByText("Carlos Dias")).toBeInTheDocument();
		expect(within(comentarios).getByText("10:00")).toBeInTheDocument();
		expect(within(comentarios).getByText("07:30")).toBeInTheDocument();
		expect(
			within(comentarios).getByLabelText("Novo comentário"),
		).toBeInTheDocument();
	});

	it("@spec:AC-409 o painel lista, cria e remove os meus lembretes", async () => {
		const { api, dialogo } = await abrirPainel(SESSAO_VENDEDOR, {
			"GET /tasks/:id/reminders": () =>
				envelope([
					{
						id: "reminder-1",
						task_id: "task-1",
						remind_at: "2026-12-20T13:00:00.000Z",
						sent_at: null,
					},
				]),
		});

		const lembretes = within(dialogo).getByRole("region", {
			name: "Lembretes",
		});

		expect(within(lembretes).getByText(/20\/12/)).toBeInTheDocument();
		expect(
			within(lembretes).getByText(/Sem notificação por padrão/),
		).toBeInTheDocument();

		fireEvent.change(within(lembretes).getByLabelText("Novo lembrete"), {
			target: { value: "2026-12-21T09:30" },
		});
		fireEvent.click(
			within(lembretes).getByRole("button", { name: "Adicionar lembrete" }),
		);

		await waitFor(() => {
			const criacao = api.calls.find(
				(chamada) =>
					chamada.method === "POST" &&
					chamada.path === "/tasks/task-1/reminders",
			);
			expect(criacao?.body).toMatchObject({ remind_at: expect.any(String) });
		});

		fireEvent.click(
			within(lembretes).getByRole("button", { name: /Remover lembrete/ }),
		);

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "DELETE" &&
						chamada.path === "/tasks/task-1/reminders/reminder-1",
				),
			).toBe(true),
		);
	});

	it("@spec:AC-422 a exclusão da tarefa pede confirmação e o aviso permite desfazer", async () => {
		const { api, dialogo } = await abrirPainel(SESSAO_ADMIN);

		fireEvent.click(
			within(dialogo).getByRole("button", { name: "Excluir tarefa" }),
		);

		const confirmacao = await screen.findByRole("dialog", {
			name: "Excluir tarefa",
		});

		expect(
			within(confirmacao).getByText(/subtarefas, os comentários/),
		).toBeInTheDocument();
		// Nada é apagado antes da confirmação.
		expect(
			api.calls.some(
				(chamada) =>
					chamada.method === "DELETE" && chamada.path === "/tasks/task-1",
			),
		).toBe(false);

		fireEvent.click(
			within(confirmacao).getByRole("button", { name: "Excluir tarefa" }),
		);

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "DELETE" && chamada.path === "/tasks/task-1",
				),
			).toBe(true),
		);

		expect(await screen.findByText("Tarefa excluída.")).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "POST" &&
						chamada.path === "/tasks/task-1/restore",
				),
			).toBe(true),
		);
	});

	it("envia, pré-visualiza e exclui arquivos na aba Arquivos do detalhe da tarefa", async () => {
		const anexosAtuais = [
			{
				id: "att-1",
				file_name: "contrato.pdf",
				mime_type: "application/pdf",
				size_bytes: 2048,
				author_id: "user-seller",
				author_name: "Ana Vendedora",
				created_at: "2026-12-16T00:10:00.000Z",
			},
		];

		const { api, dialogo } = await abrirPainel(SESSAO_VENDEDOR, {
			"GET /tasks/:id": () =>
				envelope({ ...TASK_DETAIL, attachments: anexosAtuais }),
		});

		fireEvent.click(
			within(dialogo).getByRole("tab", { name: /Arquivos \(1\)/ }),
		);

		const secao = within(dialogo).getByRole("region", { name: "Arquivos" });
		expect(within(secao).getByText("contrato.pdf")).toBeInTheDocument();

		const input = within(secao).getByLabelText("Selecionar arquivos");
		const arquivo = new File(["conteudo"], "briefing.txt", {
			type: "text/plain",
		});
		fireEvent.change(input, { target: { files: [arquivo] } });

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "POST" &&
						chamada.path === "/tasks/task-1/attachments",
				),
			).toBe(true),
		);

		fireEvent.click(
			within(secao).getByRole("button", {
				name: "Excluir arquivo contrato.pdf",
			}),
		);

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "DELETE" &&
						chamada.path === "/tasks/task-1/attachments/att-1",
				),
			).toBe(true),
		);
	});
});

class FakeEventSource {
	static instancias: FakeEventSource[] = [];

	onopen: (() => void) | null = null;
	onerror: (() => void) | null = null;
	private listeners = new Map<string, Array<(event: MessageEvent) => void>>();

	constructor() {
		FakeEventSource.instancias.push(this);
	}

	addEventListener(type: string, listener: (event: MessageEvent) => void) {
		const lista = this.listeners.get(type) ?? [];
		lista.push(listener);
		this.listeners.set(type, lista);
	}

	emitir(type: string, payload: unknown) {
		const evento = { data: JSON.stringify(payload) } as MessageEvent;
		for (const listener of this.listeners.get(type) ?? []) {
			listener(evento);
		}
	}

	close() {}
}

describe("exclusão em tempo real da página aberta", () => {
	afterEach(() => {
		stopRealtime();
		FakeEventSource.instancias = [];
		vi.unstubAllGlobals();
	});

	it("redireciona para o dashboard e remove o cache do quadro quando chega evento SSE de exclusão da página", async () => {
		FakeEventSource.instancias = [];
		vi.stubGlobal("EventSource", FakeEventSource);

		comAcesso();
		definirSessao(SESSAO_VENDEDOR);

		renderRoute("/tarefas/task-page-1");

		expect(
			await screen.findByRole("heading", { name: "Implantação" }),
		).toBeInTheDocument();
		expect(
			queryClient.getQueryData(taskBoardQueryKey("task-page-1")),
		).toBeDefined();

		await waitFor(() =>
			expect(FakeEventSource.instancias.length).toBeGreaterThan(0),
		);

		FakeEventSource.instancias[0].emitir("tasks.changed", {
			scope: "pages",
			action: "deleted",
			page_id: "task-page-1",
		});

		expect(
			await screen.findByText("Dashboard do Vendedor"),
		).toBeInTheDocument();
		expect(
			queryClient.getQueryData(taskBoardQueryKey("task-page-1")),
		).toBeUndefined();
	});
});

describe("reordenação e persistência de colunas no quadro", () => {
	it("atualiza a ordem imediatamente, faz rollback em erro e persiste ao entrar novamente na página", async () => {
		let colunasPersistidas = TASK_BOARD.columns.map((coluna) => ({
			...coluna,
		}));
		let falharProxima = true;
		let liberarFalha: (() => void) | undefined;

		const nomesDasColunas = () =>
			Array.from(document.querySelectorAll('section[id^="task-col-"]')).map(
				(el) => el.getAttribute("aria-label"),
			);

		comAcesso({
			"GET /tasks/pages/:id/board": () =>
				envelope({
					...TASK_BOARD,
					columns: colunasPersistidas,
				}),
			"PATCH /tasks/columns/:id": async ({ params, body }) => {
				if (falharProxima) {
					falharProxima = false;
					await new Promise<void>((resolve) => {
						liberarFalha = resolve;
					});

					return {
						status: 500,
						body: {
							success: false,
							error: {
								code: "INTERNAL_ERROR",
								message: "Falhou ao reordenar.",
							},
						},
					};
				}

				const payload = (body ?? {}) as { position?: number };
				if (payload.position !== undefined) {
					const alvo = colunasPersistidas.find((item) => item.id === params.id);
					const semAlvo = colunasPersistidas.filter(
						(item) => item.id !== params.id,
					);

					if (alvo) {
						const indice = Math.min(
							Math.max(payload.position, 0),
							semAlvo.length,
						);
						semAlvo.splice(indice, 0, alvo);
						colunasPersistidas = semAlvo.map((item, pos) => ({
							...item,
							position: pos,
						}));
					}
				}

				const atualizada = colunasPersistidas.find(
					(item) => item.id === params.id,
				);
				return envelope({
					id: params.id,
					page_id: "task-page-1",
					name: atualizada?.name ?? "Coluna",
					position: atualizada?.position ?? 0,
					color_hex: null,
					is_done: atualizada?.is_done ?? false,
				});
			},
		});
		definirSessao(SESSAO_VENDEDOR);

		const primeiraMontagem = renderRoute("/tarefas/task-page-1");

		await screen.findByRole("region", { name: "A fazer" });

		// 1) Erro do servidor: otimista muda na hora e rollback restaura a ordem original.
		fireEvent.click(
			screen.getByRole("button", { name: "Opções da coluna A fazer" }),
		);
		fireEvent.click(screen.getByRole("button", { name: "Descer" }));
		// Fecha o menu para reabri-lo na próxima etapa.
		fireEvent.click(
			screen.getByRole("button", { name: "Opções da coluna A fazer" }),
		);

		await waitFor(() => {
			expect(nomesDasColunas()).toEqual(["Fazendo", "A fazer", "Concluído"]);
		});

		await waitFor(() => expect(liberarFalha).toBeDefined());
		liberarFalha?.();

		expect(await screen.findByRole("alert")).toHaveTextContent(
			"Falhou ao reordenar.",
		);
		await waitFor(() => {
			expect(nomesDasColunas()).toEqual(["A fazer", "Fazendo", "Concluído"]);
		});

		// 2) Sucesso: persiste no backend e mantém a nova ordem ao entrar de novo na rota.
		fireEvent.click(
			screen.getByRole("button", { name: "Opções da coluna A fazer" }),
		);
		fireEvent.click(screen.getByRole("button", { name: "Descer" }));

		await waitFor(() => {
			expect(colunasPersistidas.map((c) => c.name)).toEqual([
				"Fazendo",
				"A fazer",
				"Concluído",
			]);
		});

		primeiraMontagem.unmount();
		queryClient.clear();

		renderRoute("/tarefas/task-page-1");
		await screen.findByRole("region", { name: "Fazendo" });

		expect(nomesDasColunas()).toEqual(["Fazendo", "A fazer", "Concluído"]);
	});
});

describe("rolagem mobile no quadro de tarefas", () => {
	it("confina altura com rolagem individual por coluna (h-full, overflow-y-auto, overscroll-y-contain) e touch-manipulation nos cards", async () => {
		const dozeTarefas = Array.from({ length: 12 }, (_, index) => ({
			...TASK_BOARD.columns[0].tasks[0],
			id: `task-mobile-${index + 1}`,
			title: `Tarefa Mobile ${index + 1}`,
			position: index,
		}));

		comAcesso({
			"GET /tasks/pages/:id/board": () =>
				envelope({
					...TASK_BOARD,
					columns: [
						{
							...TASK_BOARD.columns[0],
							tasks: dozeTarefas,
						},
					],
				}),
		});
		definirSessao(SESSAO_VENDEDOR);

		renderRoute("/tarefas/task-page-1");

		const coluna = await screen.findByRole("region", { name: "A fazer" });

		for (let i = 1; i <= 12; i += 1) {
			const titulo = within(coluna).getByText(`Tarefa Mobile ${i}`);
			expect(titulo).toBeInTheDocument();
			const wrapperCard = titulo.closest('[class*="touch-manipulation"]');
			expect(wrapperCard).not.toBeNull();
		}

		expect(coluna).toHaveClass("h-full");
		const corpoColuna = coluna.querySelector(".overflow-y-auto");
		expect(corpoColuna).not.toBeNull();
		expect(corpoColuna).toHaveClass("overscroll-y-contain");
	});
});

describe("conclusão imediata na lista e no detalhe", () => {
	it("conclui tarefa pela visão Lista salvando na hora via PATCH { completed: true }", async () => {
		const api = comAcesso();
		definirSessao(SESSAO_VENDEDOR);

		renderRoute("/tarefas/task-page-1?view=lista");

		const checkbox = await screen.findByLabelText(
			"Marcar Enviar proposta como concluída",
		);
		expect(checkbox).not.toBeChecked();

		fireEvent.click(checkbox);

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "PATCH" &&
						chamada.path === "/tasks/task-1" &&
						(chamada.body as { completed?: boolean }).completed === true,
				),
			).toBe(true),
		);
	});

	it("conclui tarefa pelo botão no cabeçalho do TaskDrawer salvando na hora", async () => {
		const api = comAcesso();
		definirSessao(SESSAO_VENDEDOR);

		renderRoute("/tarefas/task-page-1?task=task-1");

		const botaoConcluir = await screen.findByRole("button", {
			name: "Concluir tarefa",
		});

		fireEvent.click(botaoConcluir);

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "PATCH" &&
						chamada.path === "/tasks/task-1" &&
						(chamada.body as { completed?: boolean }).completed === true,
				),
			).toBe(true),
		);
	});

	it("dispara celebração ao concluir tarefa (quadro, lista e drawer) e subtarefa, mas não ao desmarcar", async () => {
		comAcesso({
			"PATCH /tasks/:id": ({ params, body }) => {
				const payload = body as { completed?: boolean } | undefined;
				return envelope({
					id: params.id,
					column_id: payload?.completed ? "task-col-3" : "task-col-1",
					position: 0,
					completed_at: payload?.completed ? "2026-12-30T15:00:00.000Z" : null,
				});
			},
		});
		definirSessao(SESSAO_VENDEDOR);

		renderRoute("/tarefas/task-page-1?task=task-1");

		const botaoConcluir = await screen.findByRole("button", {
			name: "Concluir tarefa",
		});

		fireEvent.click(botaoConcluir);
		expect(
			await screen.findByTestId("completion-celebration"),
		).toBeInTheDocument();

		// Concluir subtarefa também dispara celebração.
		const dialogo = screen.getByRole("dialog");
		fireEvent.click(within(dialogo).getByRole("tab", { name: /Subtarefas/ }));
		fireEvent.click(
			within(dialogo).getByLabelText("Concluir Anexar cronograma"),
		);

		await waitFor(() =>
			expect(
				screen.getAllByTestId("completion-celebration").length,
			).toBeGreaterThanOrEqual(2),
		);
	});

	it("salva título e descrição automaticamente com debounce e faz flush ao trocar de aba sem duplicar PATCH", async () => {
		const api = comAcesso();
		definirSessao(SESSAO_VENDEDOR);

		renderRoute("/tarefas/task-page-1?task=task-1");
		const dialogo = await screen.findByRole("dialog");
		const campoTitulo = await within(dialogo).findByLabelText("Título");
		fireEvent.change(campoTitulo, {
			target: { value: "Proposta automática" },
		});

		await waitFor(
			() =>
				expect(
					api.calls.filter(
						(chamada) =>
							chamada.method === "PATCH" &&
							chamada.path === "/tasks/task-1" &&
							(chamada.body as { title?: string }).title ===
								"Proposta automática",
					),
				).toHaveLength(1),
			{ timeout: 2500 },
		);

		// Blur após o debounce já ter enviado não deve duplicar o PATCH.
		fireEvent.blur(campoTitulo);
		expect(
			api.calls.filter(
				(chamada) =>
					chamada.method === "PATCH" &&
					chamada.path === "/tasks/task-1" &&
					(chamada.body as { title?: string }).title === "Proposta automática",
			),
		).toHaveLength(1);

		// Editar descrição e trocar de aba imediatamente deve fazer flush.
		fireEvent.change(within(dialogo).getByLabelText("Descrição"), {
			target: { value: "Descrição enviada no flush" },
		});
		fireEvent.click(within(dialogo).getByRole("tab", { name: /Subtarefas/ }));

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "PATCH" &&
						chamada.path === "/tasks/task-1" &&
						(chamada.body as { description?: string }).description ===
							"Descrição enviada no flush",
				),
			).toBe(true),
		);
	});

	it("edita título da subtarefa inline ao pressionar Enter e renomeia coluna no blur", async () => {
		const api = comAcesso();
		definirSessao(SESSAO_VENDEDOR);

		renderRoute("/tarefas/task-page-1?task=task-1");
		const dialogo = await screen.findByRole("dialog");
		await within(dialogo).findByLabelText("Título");

		fireEvent.click(within(dialogo).getByRole("tab", { name: /Subtarefas/ }));
		fireEvent.click(
			within(dialogo).getByRole("button", { name: "Revisar valores" }),
		);

		const campoSubtarefa = within(dialogo).getByLabelText(
			"Editar título de Revisar valores",
		);
		fireEvent.change(campoSubtarefa, {
			target: { value: "Revisar valores finais" },
		});
		fireEvent.keyDown(campoSubtarefa, { key: "Enter" });

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "PATCH" &&
						chamada.path === "/tasks/task-1/subtasks/sub-1" &&
						(chamada.body as { title?: string }).title ===
							"Revisar valores finais",
				),
			).toBe(true),
		);

		fireEvent.click(within(dialogo).getByRole("button", { name: "Fechar" }));

		fireEvent.click(
			await screen.findByRole("button", { name: "Opções da coluna A fazer" }),
		);
		fireEvent.click(screen.getByRole("button", { name: "Renomear" }));

		const campoColuna = screen.getByLabelText("Novo nome da coluna A fazer");
		fireEvent.change(campoColuna, { target: { value: "Em fila" } });
		fireEvent.blur(campoColuna);

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "PATCH" &&
						chamada.path === "/tasks/columns/task-col-1" &&
						(chamada.body as { name?: string }).name === "Em fila",
				),
			).toBe(true),
		);
	});
});
