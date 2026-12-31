import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { queryClient } from "#/lib/query-client";
import { createAppRouter } from "#/router";
import { envelope, installApiMock, mockFailures } from "#/test/apiMock";
import { renderRoute } from "#/test/renderRoute";

/** Renderiza a rota guardando o router, para conferir para onde a busca navegou. */
function renderComRouter(pathname: string) {
	const router = createAppRouter(
		createMemoryHistory({ initialEntries: [pathname] }),
	);

	render(
		<QueryClientProvider client={queryClient}>
			<RouterProvider router={router} />
		</QueryClientProvider>,
	);

	return router;
}

describe("topbar da aplicação", () => {
	it("@spec:AC-017 tem busca global com atalho, ação de novo lead, tema e corporação", async () => {
		renderRoute("/leads-pool");

		const busca = await screen.findByPlaceholderText(/Ctrl\+K/);
		expect(busca).toHaveAttribute("type", "search");

		expect(
			screen.getByRole("button", { name: "+ Novo Lead" }),
		).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "☀️ Light" })).toBeInTheDocument();
		expect(screen.getByText(/Corporação: NetProfissional/)).toBeInTheDocument();
	});

	it("@spec:AC-018 o perfil mostra as iniciais, o nome e o papel", async () => {
		renderRoute("/leads-pool");

		// O nome aparece duas vezes de propósito: cartão da sidebar e perfil da topbar.
		const nomes = await screen.findAllByText("Alexandre Henrique");
		expect(nomes).toHaveLength(2);

		expect(screen.getAllByText("AH")).toHaveLength(2);
		expect(screen.getAllByText(/● Administrador Geral/)).toHaveLength(2);
	});

	it("o botão + Novo Lead abre o mesmo formulário de cadastro do Pool", async () => {
		renderRoute("/leads-pool");

		fireEvent.click(await screen.findByRole("button", { name: "+ Novo Lead" }));

		expect(
			await screen.findByRole("dialog", { name: "Novo lead" }),
		).toBeInTheDocument();
		expect(screen.getByLabelText("CNPJ")).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "🔍 Buscar CNPJ" }),
		).toBeInTheDocument();
	});

	it("alterna o tema entre claro e escuro ao clicar no botão da topbar", async () => {
		renderRoute("/leads-pool");

		const lightButton = await screen.findByRole("button", { name: "☀️ Light" });
		expect(lightButton).toHaveAttribute("aria-pressed", "false");

		fireEvent.click(lightButton);

		const darkButton = await screen.findByRole("button", { name: "🌙 Dark" });
		expect(darkButton).toHaveAttribute("aria-pressed", "true");
		expect(
			document.head
				.querySelector('meta[name="color-scheme"]')
				?.getAttribute("content"),
		).toBe("dark");

		fireEvent.click(darkButton);

		expect(
			await screen.findByRole("button", { name: "☀️ Light" }),
		).toHaveAttribute("aria-pressed", "false");
		expect(
			document.head
				.querySelector('meta[name="color-scheme"]')
				?.getAttribute("content"),
		).toBe("light dark");
	});

	it("não exibe menu hambúrguer redundante na topbar e expande a busca global no mobile", async () => {
		renderRoute("/leads-pool");

		const searchToggle = await screen.findByRole("button", {
			name: "Abrir busca global",
		});
		expect(searchToggle).toHaveAttribute("aria-expanded", "false");
		expect(
			screen.queryByRole("button", { name: "Abrir menu" }),
		).not.toBeInTheDocument();

		fireEvent.click(searchToggle);
		expect(searchToggle).toHaveAttribute("aria-expanded", "true");
		expect(screen.getByPlaceholderText(/Ctrl\+K/)).toHaveFocus();
	});

	it("@spec:AC-418 a busca global espera a digitação parar, agrupa e navega", async () => {
		const api = installApiMock();
		const router = renderComRouter("/leads-pool");

		const campo = await screen.findByPlaceholderText(/Ctrl\+K/);

		fireEvent.change(campo, { target: { value: "s" } });

		expect(
			await screen.findByText(/Digite ao menos 2 caracteres/),
		).toBeInTheDocument();
		expect(api.calls.some((chamada) => chamada.path === "/search")).toBe(false);

		fireEvent.change(campo, { target: { value: "solar" } });

		const lista = await screen.findByRole("listbox", {
			name: "Resultados da busca",
		});

		expect(
			await within(lista).findByRole("group", { name: "Leads" }),
		).toBeInTheDocument();
		expect(
			await within(lista).findByRole("group", { name: "Agenda" }),
		).toBeInTheDocument();
		expect(
			await within(lista).findByRole("group", { name: "Tarefas" }),
		).toBeInTheDocument();
		expect(
			api.calls.some(
				(chamada) =>
					chamada.path === "/search" &&
					chamada.url.searchParams.get("q") === "solar",
			),
		).toBe(true);

		fireEvent.click(
			await within(lista).findByRole("option", {
				name: /Solar Tech Engenharia/,
			}),
		);

		await waitFor(() => {
			expect(router.state.location.pathname).toBe("/pipeline");
			expect(router.state.location.search).toMatchObject({
				lead: "tenant-lead-1",
			});
		});
	});

	it("@spec:AC-418 a busca global leva ao dia do evento e à tarefa", async () => {
		installApiMock();
		const router = renderComRouter("/leads-pool");

		const campo = await screen.findByPlaceholderText(/Ctrl\+K/);
		fireEvent.change(campo, { target: { value: "solar" } });

		const lista = await screen.findByRole("listbox", {
			name: "Resultados da busca",
		});

		fireEvent.click(
			await within(lista).findByRole("option", {
				name: /Reunião com Solar Villa/,
			}),
		);

		await waitFor(() => {
			expect(router.state.location.pathname).toBe("/agenda");
			expect(router.state.location.search).toMatchObject({
				date: "2026-11-28",
			});
		});

		fireEvent.change(await screen.findByPlaceholderText(/Ctrl\+K/), {
			target: { value: "proposta" },
		});

		const listaDeNovo = await screen.findByRole("listbox", {
			name: "Resultados da busca",
		});

		fireEvent.click(
			await within(listaDeNovo).findByRole("option", {
				name: /Enviar proposta/,
			}),
		);

		await waitFor(() => {
			expect(router.state.location.pathname).toBe("/tarefas/task-page-1");
			expect(router.state.location.search).toMatchObject({ task: "task-1" });
		});
	});

	it("@spec:AC-418 a busca global avisa quando não há resultado", async () => {
		installApiMock({
			"GET /search": () => envelope({ leads: [], agenda: [], tarefas: [] }),
		});
		renderRoute("/leads-pool");

		fireEvent.change(await screen.findByPlaceholderText(/Ctrl\+K/), {
			target: { value: "inexistente" },
		});

		expect(await screen.findByText(/Nenhum resultado/)).toBeInTheDocument();
	});

	it("@spec:AC-418 a busca global avisa a falha e tenta de novo", async () => {
		const api = installApiMock({
			"GET /search": () => mockFailures.serverError(),
		});
		renderRoute("/leads-pool");

		fireEvent.change(await screen.findByPlaceholderText(/Ctrl\+K/), {
			target: { value: "solar" },
		});

		expect(await screen.findByRole("alert")).toHaveTextContent(
			"Não foi possível buscar agora.",
		);

		fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));

		await waitFor(() => {
			const consultas = api.calls.filter(
				(chamada) => chamada.path === "/search",
			);
			expect(consultas.length).toBeGreaterThan(1);
		});
	});

	it("exibe o botão de microfone e abre o diálogo de comando por voz", async () => {
		renderRoute("/leads-pool");

		const voiceButton = await screen.findByRole("button", {
			name: "Comando por voz",
		});
		expect(voiceButton).toBeInTheDocument();

		fireEvent.click(voiceButton);

		expect(
			await screen.findByRole("dialog", { name: "Comando por voz" }),
		).toBeInTheDocument();
	});
});
