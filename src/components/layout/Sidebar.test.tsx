import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { taskBoardQueryKey } from "#/features/tasks/api";
import { queryClient } from "#/lib/query-client";
import { stopRealtime } from "#/lib/realtime";
import {
	envelope,
	installApiMock,
	POOL_PAGE,
	TASK_BOARD,
	TASK_PAGES,
	USERS_PAGE,
} from "#/test/apiMock";
import { renderRoute } from "#/test/renderRoute";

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

const { sessaoAtual } = vi.hoisted(() => ({
	sessaoAtual: {
		value: {
			name: "Alexandre Henrique",
			email: "carlos.admin@netprofissional.com.br",
			role: "ADMIN",
			operationalRole: "ADMIN",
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

function definirSessao(sessao: typeof sessaoAtual.value) {
	sessaoAtual.value = sessao;
}

describe("sidebar da aplicação", () => {
	it("@spec:AC-016 administrador vê as rotas dele e a rota atual destacada", async () => {
		definirSessao({
			name: "Alexandre Henrique",
			email: "carlos.admin@netprofissional.com.br",
			role: "ADMIN",
			operationalRole: "ADMIN",
		});

		renderRoute("/leads-pool");

		expect(await screen.findByText("OPERAÇÃO COMERCIAL")).toBeInTheDocument();
		expect(screen.getByText("Dashboard Comercial")).toBeInTheDocument();
		expect(screen.getByText("Funil de Vendas")).toBeInTheDocument();
		expect(screen.getByText("Usuários & Permissões")).toBeInTheDocument();

		const atual = screen.getByRole("link", { name: /Pool de Leads/ });
		expect(atual).toHaveAttribute("aria-current", "page");
		expect(atual).toHaveClass("border-accent-200", "bg-accent-50");
	});

	it("@spec:AC-016 vendedor vê as duas visões do funil e não vê gestão de equipe", async () => {
		definirSessao({
			name: "Rafael Nunes",
			email: "rafael.nunes@netprofissional.com.br",
			role: "USUARIO",
			operationalRole: "VENDEDOR",
		});

		renderRoute("/dashboard");

		expect(
			await screen.findByText("Dashboard do Vendedor"),
		).toBeInTheDocument();
		expect(screen.getByText("Meu Funil (Kanban)")).toBeInTheDocument();
		expect(screen.getByText("Lista de Leads")).toBeInTheDocument();
		expect(screen.queryByText("Usuários & Permissões")).not.toBeInTheDocument();
	});

	it("@spec:AC-016 @spec:AC-211 captador vê a entrada por busca de CNPJ", async () => {
		definirSessao({
			name: "Mariana Costa",
			email: "mariana.costa@netprofissional.com.br",
			role: "USUARIO",
			operationalRole: "CAPTADOR",
		});

		renderRoute("/dashboard");

		expect(
			await screen.findByText("Dashboard do Captador"),
		).toBeInTheDocument();
		expect(screen.getByText("Pool de Leads")).toBeInTheDocument();
		expect(screen.getByText("Novo Lead (Busca CNPJ)")).toBeInTheDocument();
		expect(screen.queryByText("Gestão da Equipe")).not.toBeInTheDocument();
		expect(screen.queryByText("Usuários & Permissões")).not.toBeInTheDocument();
		expect(screen.queryByText("Funil de Vendas")).not.toBeInTheDocument();
		expect(screen.queryByText("Meu Funil (Kanban)")).not.toBeInTheDocument();
		expect(screen.queryByText("Lista de Leads")).not.toBeInTheDocument();
	});
});

it("@spec:AC-222 badge do Pool mostra o total real e some quando é zero", async () => {
	definirSessao({
		name: "Alexandre Henrique",
		email: "carlos.admin@netprofissional.com.br",
		role: "ADMIN",
		operationalRole: "ADMIN",
	});

	renderRoute("/dashboard");

	const pool = await screen.findByRole("link", { name: /Pool de Leads/ });
	await waitFor(() =>
		expect(pool.textContent).toContain(String(POOL_PAGE.meta.total)),
	);
});

it("@spec:AC-222 badge do Pool some quando o total é zero", async () => {
	installApiMock({
		"GET /leads/pool": () => ({
			body: {
				success: true,
				data: {
					items: [],
					meta: { page: 1, limit: 1, total: 0, has_more: false },
				},
			},
		}),
	});
	definirSessao({
		name: "Alexandre Henrique",
		email: "carlos.admin@netprofissional.com.br",
		role: "ADMIN",
		operationalRole: "ADMIN",
	});

	renderRoute("/dashboard");

	const poolVazio = await screen.findByRole("link", {
		name: /Pool de Leads/,
	});
	await new Promise((resolve) => setTimeout(resolve, 50));
	expect(poolVazio.querySelector(".ml-auto")).toBeNull();
});

it("@spec:AC-304 badge do Kanban mostra a quantidade real da carteira do vendedor", async () => {
	installApiMock({
		"GET /leads/pipeline": () => ({
			body: {
				success: true,
				data: {
					stages: [],
					totals: { count: 1, total_value: 0 },
				},
			},
		}),
	});
	definirSessao({
		name: "Rafael Nunes",
		email: "rafael.nunes@netprofissional.com.br",
		role: "USUARIO",
		operationalRole: "VENDEDOR",
	});

	renderRoute("/dashboard");

	const kanban = await screen.findByRole("link", {
		name: /Meu Funil \(Kanban\)/,
	});
	await waitFor(() => expect(kanban.textContent).toContain("1"));
	expect(kanban.textContent).not.toContain("16");
});

it("@spec:AC-304 badge do Kanban some quando a carteira está vazia", async () => {
	const api = installApiMock({
		"GET /leads/pipeline": () => ({
			body: {
				success: true,
				data: {
					stages: [],
					totals: { count: 0, total_value: 0 },
				},
			},
		}),
	});
	definirSessao({
		name: "Rafael Nunes",
		email: "rafael.nunes@netprofissional.com.br",
		role: "USUARIO",
		operationalRole: "VENDEDOR",
	});

	renderRoute("/dashboard");

	const kanban = await screen.findByRole("link", {
		name: /Meu Funil \(Kanban\)/,
	});
	await waitFor(() =>
		expect(api.calls.some((call) => call.path === "/leads/pipeline")).toBe(
			true,
		),
	);
	expect(kanban.querySelector(".ml-auto")).toBeNull();
});

it("@spec:AC-223 badge de Usuários conta pendentes e some quando é zero", async () => {
	definirSessao({
		name: "Alexandre Henrique",
		email: "carlos.admin@netprofissional.com.br",
		role: "ADMIN",
		operationalRole: "ADMIN",
	});

	renderRoute("/dashboard");

	const usuarios = await screen.findByRole("link", {
		name: /Usuários & Permissões/,
	});
	await waitFor(() =>
		expect(usuarios.textContent).toContain(String(USERS_PAGE.meta.total)),
	);
});

describe("navegação mobile (bottom nav + gaveta)", () => {
	it("exibe os atalhos móveis corretos para ADMIN, VENDEDOR e CAPTADOR e abre/fecha a gaveta", async () => {
		definirSessao({
			name: "Alexandre Henrique",
			email: "carlos.admin@netprofissional.com.br",
			role: "ADMIN",
			operationalRole: "ADMIN",
		});

		const adminRender = renderRoute("/dashboard");
		const adminMobileNav = await screen.findByRole("navigation", {
			name: "Navegação rápida mobile",
		});
		expect(
			within(adminMobileNav).getByRole("link", { name: /Início/ }),
		).toBeInTheDocument();
		expect(
			within(adminMobileNav).getByRole("link", { name: /Pool/ }),
		).toBeInTheDocument();
		expect(
			within(adminMobileNav).getByRole("link", { name: /Funil/ }),
		).toBeInTheDocument();
		expect(
			within(adminMobileNav).getByRole("link", { name: /Agenda/ }),
		).toBeInTheDocument();

		const menuBtn = within(adminMobileNav).getByRole("button", {
			name: "Mais opções",
		});
		expect(menuBtn).toHaveTextContent("Mais");
		fireEvent.click(menuBtn);
		expect(
			await screen.findByRole("button", { name: "✕ Fechar" }),
		).toBeInTheDocument();

		const sidebar = screen.getByRole("complementary");
		expect(
			within(sidebar)
				.getByRole("link", { name: /Pool de Leads/ })
				.closest("li"),
		).toHaveClass("hidden", "lg:block");
		expect(
			within(sidebar)
				.getByRole("link", { name: /Usuários & Permissões/ })
				.closest("li"),
		).not.toHaveClass("hidden");

		fireEvent.keyDown(document, { key: "Escape" });
		await waitFor(() => {
			expect(
				screen.queryByRole("button", { name: "✕ Fechar" }),
			).not.toBeInTheDocument();
		});
		adminRender.unmount();

		definirSessao({
			name: "Rafael Nunes",
			email: "rafael.nunes@netprofissional.com.br",
			role: "USUARIO",
			operationalRole: "VENDEDOR",
		});
		const sellerRender = renderRoute("/dashboard");
		const sellerMobileNav = await screen.findByRole("navigation", {
			name: "Navegação rápida mobile",
		});
		expect(
			within(sellerMobileNav).getByRole("link", { name: /Kanban/ }),
		).toBeInTheDocument();
		const sellerSidebar = screen.getByRole("complementary");
		expect(
			within(sellerSidebar)
				.getByRole("link", { name: /Meu Funil \(Kanban\)/ })
				.closest("li"),
		).toHaveClass("hidden", "lg:block");
		expect(
			within(sellerSidebar)
				.getByRole("link", { name: /Lista de Leads/ })
				.closest("li"),
		).not.toHaveClass("hidden");
		sellerRender.unmount();

		definirSessao({
			name: "Mariana Costa",
			email: "mariana.costa@netprofissional.com.br",
			role: "USUARIO",
			operationalRole: "CAPTADOR",
		});
		renderRoute("/dashboard");
		const captorMobileNav = await screen.findByRole("navigation", {
			name: "Navegação rápida mobile",
		});
		expect(
			within(captorMobileNav).getByRole("link", { name: /Captar/ }),
		).toBeInTheDocument();
		const captorSidebar = screen.getByRole("complementary");
		expect(
			within(captorSidebar)
				.getByRole("link", { name: /Agenda Pessoal/ })
				.closest("li"),
		).not.toHaveClass("hidden");
	});
});

describe("menu Tarefa (módulo Tarefas)", () => {
	const SESSAO_ADMIN = {
		name: "Alexandre Henrique",
		email: "carlos.admin@netprofissional.com.br",
		role: "ADMIN" as const,
		operationalRole: "ADMIN" as const,
	};

	const SESSAO_VENDEDOR = {
		name: "Rafael Nunes",
		email: "rafael.nunes@netprofissional.com.br",
		role: "USUARIO" as const,
		operationalRole: "VENDEDOR" as const,
	};

	it("@spec:AC-370 quem tem acesso ao módulo vê o item Tarefas", async () => {
		installApiMock({
			"GET /tasks/access/me": () => envelope({ has_access: true }),
			"GET /tasks/pages": () => envelope(TASK_PAGES),
		});
		definirSessao(SESSAO_VENDEDOR);

		renderRoute("/dashboard");

		const botao = await screen.findByRole("button", { name: /Tarefas/ });
		expect(botao).toBeInTheDocument();
		expect(botao).toHaveTextContent("Tarefas");
	});

	it("@spec:AC-370 quem não tem acesso ao módulo não vê o item Tarefa", async () => {
		definirSessao(SESSAO_VENDEDOR);

		renderRoute("/dashboard");

		expect(
			await screen.findByText("Dashboard do Vendedor"),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: /Tarefa/ }),
		).not.toBeInTheDocument();
	});

	it("@spec:AC-371 o menu expande, lista só as páginas da pessoa e abre a página escolhida", async () => {
		installApiMock({
			"GET /tasks/access/me": () => envelope({ has_access: true }),
			"GET /tasks/pages": () => envelope([TASK_PAGES[0]]),
		});
		definirSessao(SESSAO_VENDEDOR);

		renderRoute("/dashboard");

		const botao = await screen.findByRole("button", { name: /Tarefa/ });
		expect(botao).toHaveAttribute("aria-expanded", "false");

		fireEvent.click(botao);

		expect(botao).toHaveAttribute("aria-expanded", "true");
		const pagina = await screen.findByRole("link", { name: "Implantação" });
		expect(
			screen.queryByRole("link", { name: "Outro projeto" }),
		).not.toBeInTheDocument();

		fireEvent.click(pagina);

		expect(
			await screen.findByRole("heading", { name: "Implantação" }),
		).toBeInTheDocument();
		expect(screen.getByRole("button", { name: /Tarefa/ })).toHaveClass(
			"border-accent-200",
		);
	});

	it("@spec:AC-372 só o Administrador vê o botão de criar página e a página criada entra na lista", async () => {
		let paginas = [...TASK_PAGES];

		installApiMock({
			"GET /tasks/access/me": () => envelope({ has_access: true }),
			"GET /tasks/pages": () => envelope(paginas),
			"POST /tasks/pages": ({ body }) => {
				const nova = {
					...TASK_PAGES[0],
					id: "task-page-3",
					name: (body as { name?: string } | undefined)?.name ?? "Nova página",
				};
				paginas = [...paginas, nova];

				return { status: 201, ...envelope(nova) };
			},
		});
		definirSessao(SESSAO_ADMIN);

		renderRoute("/dashboard");

		fireEvent.click(await screen.findByRole("button", { name: /Tarefa/ }));
		fireEvent.click(
			await screen.findByRole("button", { name: "Criar página de tarefas" }),
		);

		const campo = await screen.findByLabelText("Nome da página");
		fireEvent.change(campo, { target: { value: "Nova página" } });
		fireEvent.click(screen.getByRole("button", { name: "Criar página" }));

		expect(
			await screen.findByRole("link", { name: "Nova página" }),
		).toBeInTheDocument();
		await waitFor(() =>
			expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
		);
	});

	it("@spec:AC-372 quem não é Administrador não vê o botão de criar página", async () => {
		installApiMock({
			"GET /tasks/access/me": () => envelope({ has_access: true }),
			"GET /tasks/pages": () => envelope(TASK_PAGES),
		});
		definirSessao(SESSAO_VENDEDOR);

		renderRoute("/dashboard");

		fireEvent.click(await screen.findByRole("button", { name: /Tarefa/ }));

		expect(
			await screen.findByRole("link", { name: "Implantação" }),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Criar página de tarefas" }),
		).not.toBeInTheDocument();
	});

	it("@spec:AC-373 no celular o menu de tarefas fica na gaveta e a barra inferior não muda", async () => {
		installApiMock({
			"GET /tasks/access/me": () => envelope({ has_access: true }),
			"GET /tasks/pages": () => envelope(TASK_PAGES),
		});
		definirSessao(SESSAO_VENDEDOR);

		renderRoute("/dashboard");

		const mobileNav = await screen.findByRole("navigation", {
			name: "Navegação rápida mobile",
		});
		expect(
			within(mobileNav).queryByRole("button", { name: /Tarefa/ }),
		).not.toBeInTheDocument();

		fireEvent.click(
			within(mobileNav).getByRole("button", { name: "Mais opções" }),
		);

		const sidebar = screen.getByRole("complementary");
		fireEvent.click(within(sidebar).getByRole("button", { name: /Tarefa/ }));

		expect(
			await within(sidebar).findByRole("link", { name: "Implantação" }),
		).toBeInTheDocument();
	});

	it("@spec:AC-388 o Administrador renomeia e exclui a página pelo menu", async () => {
		const api = installApiMock({
			"GET /tasks/access/me": () => envelope({ has_access: true }),
			"GET /tasks/pages": () => envelope(TASK_PAGES),
		});
		definirSessao(SESSAO_ADMIN);

		renderRoute("/dashboard");

		fireEvent.click(await screen.findByRole("button", { name: /Tarefa/ }));
		fireEvent.click(
			await screen.findByRole("button", {
				name: "Opções da página Implantação",
			}),
		);
		fireEvent.click(screen.getByRole("button", { name: "Renomear" }));

		const campo = await screen.findByLabelText("Nome da página");
		fireEvent.change(campo, { target: { value: "Implantação 2027" } });
		fireEvent.click(screen.getByRole("button", { name: "Salvar nome" }));

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "PATCH" &&
						chamada.path === "/tasks/pages/task-page-1" &&
						(chamada.body as { name?: string }).name === "Implantação 2027",
				),
			).toBe(true),
		);

		fireEvent.click(
			screen.getByRole("button", { name: "Opções da página Implantação" }),
		);
		fireEvent.click(screen.getByRole("button", { name: "Excluir" }));
		fireEvent.click(
			await screen.findByRole("button", { name: "Excluir página" }),
		);

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "DELETE" &&
						chamada.path === "/tasks/pages/task-page-1",
				),
			).toBe(true),
		);
	});

	it("@spec:AC-423 a página excluída mostra o aviso com Desfazer, que a restaura", async () => {
		const api = installApiMock({
			"GET /tasks/access/me": () => envelope({ has_access: true }),
			"GET /tasks/pages": () => envelope(TASK_PAGES),
		});
		definirSessao(SESSAO_ADMIN);

		renderRoute("/dashboard");

		fireEvent.click(await screen.findByRole("button", { name: /Tarefa/ }));
		fireEvent.click(
			await screen.findByRole("button", {
				name: "Opções da página Implantação",
			}),
		);
		fireEvent.click(screen.getByRole("button", { name: "Excluir" }));
		fireEvent.click(
			await screen.findByRole("button", { name: "Excluir página" }),
		);

		expect(
			await screen.findByText(/Página "Implantação" excluída/),
		).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "POST" &&
						chamada.path === "/tasks/pages/task-page-1/restore",
				),
			).toBe(true),
		);
	});

	it("@spec:AC-388 quem não é Administrador não vê o menu da página", async () => {
		installApiMock({
			"GET /tasks/access/me": () => envelope({ has_access: true }),
			"GET /tasks/pages": () => envelope(TASK_PAGES),
		});
		definirSessao(SESSAO_VENDEDOR);

		renderRoute("/dashboard");

		fireEvent.click(await screen.findByRole("button", { name: /Tarefa/ }));

		expect(
			await screen.findByRole("link", { name: "Implantação" }),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Opções da página Implantação" }),
		).not.toBeInTheDocument();
	});

	afterEach(() => {
		stopRealtime();
		FakeEventSource.instancias = [];
		vi.unstubAllGlobals();
	});

	it("atualiza acesso e exibe nova subpágina na sidebar quando chega o evento SSE tasks.changed", async () => {
		FakeEventSource.instancias = [];
		vi.stubGlobal("EventSource", FakeEventSource);

		let temAcesso = false;
		let paginas: typeof TASK_PAGES = [];

		installApiMock({
			"GET /tasks/access/me": () => envelope({ has_access: temAcesso }),
			"GET /tasks/pages": () => envelope(paginas),
		});
		definirSessao(SESSAO_VENDEDOR);

		renderRoute("/dashboard");

		expect(
			await screen.findByText("Dashboard do Vendedor"),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: /Tarefa/ }),
		).not.toBeInTheDocument();

		await waitFor(() =>
			expect(FakeEventSource.instancias.length).toBeGreaterThan(0),
		);

		temAcesso = true;
		paginas = [TASK_PAGES[0]];
		FakeEventSource.instancias[0].emitir("tasks.changed", {
			scope: "members",
			action: "added",
			page_id: TASK_PAGES[0].id,
		});

		const botao = await screen.findByRole("button", { name: /Tarefa/ });
		fireEvent.click(botao);

		expect(
			await screen.findByRole("link", { name: "Implantação" }),
		).toBeInTheDocument();
	});

	it("revalida as subpáginas ao expandir o menu Tarefa para refletir membro adicionado", async () => {
		let paginas: typeof TASK_PAGES = [];

		installApiMock({
			"GET /tasks/access/me": () => envelope({ has_access: true }),
			"GET /tasks/pages": () => envelope(paginas),
		});
		definirSessao(SESSAO_VENDEDOR);

		renderRoute("/dashboard");

		const botao = await screen.findByRole("button", { name: /Tarefa/ });
		await waitFor(() =>
			expect(botao).toHaveAttribute("aria-expanded", "false"),
		);

		paginas = [TASK_PAGES[0]];
		fireEvent.click(botao);

		expect(
			await screen.findByRole("link", { name: "Implantação" }),
		).toBeInTheDocument();
	});

	it("redireciona para o dashboard, limpa o cache do quadro e mantém o Desfazer ao excluir uma subpágina", async () => {
		const api = installApiMock({
			"GET /tasks/access/me": () => envelope({ has_access: true }),
			"GET /tasks/pages": () => envelope(TASK_PAGES),
			"GET /tasks/pages/:id/board": () => envelope(TASK_BOARD),
		});
		definirSessao(SESSAO_ADMIN);

		renderRoute("/tarefas/task-page-1");

		expect(
			await screen.findByRole("heading", { name: "Implantação" }),
		).toBeInTheDocument();
		expect(
			queryClient.getQueryData(taskBoardQueryKey("task-page-1")),
		).toBeDefined();

		fireEvent.click(
			await screen.findByRole("button", {
				name: "Opções da página Implantação",
			}),
		);
		fireEvent.click(screen.getByRole("button", { name: "Excluir" }));
		fireEvent.click(
			await screen.findByRole("button", { name: "Excluir página" }),
		);

		await waitFor(() =>
			expect(
				api.calls.some(
					(chamada) =>
						chamada.method === "DELETE" &&
						chamada.path === "/tasks/pages/task-page-1",
				),
			).toBe(true),
		);

		expect(await screen.findByText("Dashboard Comercial")).toBeInTheDocument();
		expect(
			queryClient.getQueryData(taskBoardQueryKey("task-page-1")),
		).toBeUndefined();
		expect(
			await screen.findByText(/Página "Implantação" excluída/),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Desfazer" }),
		).toBeInTheDocument();
	});
});
