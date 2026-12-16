import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
	envelope,
	installApiMock,
	type MockHandler,
	TASK_BOARD,
} from "#/test/apiMock";
import { renderRoute } from "#/test/renderRoute";

const { sessaoAtual } = vi.hoisted(() => ({
	sessaoAtual: {
		value: {
			name: "Ana Vendedora",
			email: "ana@netprofissional.com.br",
			role: "USUARIO",
			operationalRole: "VENDEDOR",
		} as {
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
	name: "Ana Vendedora",
	email: "ana@netprofissional.com.br",
	role: "USUARIO" as const,
	operationalRole: "VENDEDOR" as const,
};

const SESSAO_ADMIN = {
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

	it("@spec:AC-377 move o card na hora e o devolve quando o servidor recusa", async () => {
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
		const destino = screen.getByRole("region", { name: "Fazendo" });

		fireEvent.change(
			within(origem).getByLabelText("Mover Enviar proposta para outra coluna"),
			{ target: { value: "task-col-2" } },
		);

		// Otimista: o card já está na coluna de destino.
		await waitFor(() =>
			expect(within(destino).getByText("Enviar proposta")).toBeInTheDocument(),
		);
		// Rollback: o servidor recusou e o card voltou para a origem.
		await waitFor(() =>
			expect(within(origem).getByText("Enviar proposta")).toBeInTheDocument(),
		);
		expect(await screen.findByRole("alert")).toHaveTextContent(
			"Falhou ao mover.",
		);
	});

	it("@spec:AC-378 o card mostra título, descrição, envolvidos, etiquetas, contadores e progresso", async () => {
		comAcesso();
		definirSessao(SESSAO_VENDEDOR);

		renderRoute("/tarefas/task-page-1");

		expect(await screen.findByText("Enviar proposta")).toBeInTheDocument();
		expect(
			screen.getByText("Apresentação da proposta comercial para o cliente"),
		).toBeInTheDocument();
		expect(screen.getByText("Urgente")).toBeInTheDocument();
		expect(screen.getByTitle("Ana Vendedora")).toBeInTheDocument();
		expect(screen.getByTitle("Carlos Dias")).toBeInTheDocument();
		expect(screen.getByText(/☑ 1\/3/)).toBeInTheDocument();
		expect(screen.getByText(/💬 2/)).toBeInTheDocument();
		expect(
			screen.getByRole("progressbar", {
				name: "1 de 3 subtarefas concluídas",
			}),
		).toBeInTheDocument();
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
		// A lista de quem pode entrar vem de `GET /tasks/access`.
		await within(dialogo).findByRole("option", { name: "Mariana Costa" });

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

		fireEvent.change(within(dialogo).getByLabelText("Adicionar pessoa"), {
			target: { value: "user-captador" },
		});
		fireEvent.click(within(dialogo).getByRole("button", { name: "Adicionar" }));

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "POST" &&
						chamada.path === "/tasks/pages/task-page-1/members",
				),
			).toBe(true),
		);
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
		expect(within(dialogo).getByText("Revisar valores")).toBeInTheDocument();
		expect(within(dialogo).getByText("Anexar cronograma")).toBeInTheDocument();
		expect(
			within(dialogo).getByRole("progressbar", {
				name: "1 de 2 subtarefas concluídas",
			}),
		).toBeInTheDocument();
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

		fireEvent.change(within(dialogo).getByLabelText("Nova etiqueta"), {
			target: { value: "Crítico" },
		});
		fireEvent.click(
			within(dialogo).getByRole("button", { name: "Criar etiqueta" }),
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
		fireEvent.click(within(dialogo).getByRole("button", { name: "Adicionar" }));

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
		fireEvent.click(within(dialogo).getByRole("button", { name: "Comentar" }));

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
});
