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

	it("@spec:AC-375 exclui coluna vazia direto e exige destino quando há tarefa", async () => {
		const api = comAcesso();
		definirSessao(SESSAO_VENDEDOR);

		renderRoute("/tarefas/task-page-1");

		fireEvent.click(
			await screen.findByRole("button", { name: "Opções da coluna Fazendo" }),
		);
		fireEvent.click(screen.getByRole("button", { name: "Excluir" }));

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
});
