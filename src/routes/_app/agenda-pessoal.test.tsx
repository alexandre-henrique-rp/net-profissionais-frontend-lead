import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
	ADMIN_USER,
	AGENDA_EVENTS,
	AGENDA_PEOPLE,
	envelope,
	FINANCE_USER,
	installApiMock,
	meResponse,
	SELLER_USER,
} from "#/test/apiMock";
import { renderRoute } from "#/test/renderRoute";

const EVENTO_PESSOAL_ADMIN = {
	...AGENDA_EVENTS[0],
	id: "evt-personal-admin",
	scope: "PERSONAL" as const,
	title: "Revisar metas da diretoria",
	starts_at: "2099-11-28T14:00:00.000Z",
	ends_at: "2099-11-28T15:00:00.000Z",
	owner: { id: ADMIN_USER.id, name: ADMIN_USER.name, color_hex: "#2563eb" },
	participants: [
		{
			id: ADMIN_USER.id,
			name: ADMIN_USER.name,
			color_hex: "#2563eb",
			operational_role: "ADMIN",
		},
	],
};

const EVENTO_PESSOAL_VENDEDORA = {
	...AGENDA_EVENTS[0],
	id: "evt-personal-seller",
	scope: "PERSONAL" as const,
	title: "Follow-up pessoal Ana",
	starts_at: "2099-11-28T16:00:00.000Z",
	ends_at: "2099-11-28T17:00:00.000Z",
	owner: { id: SELLER_USER.id, name: SELLER_USER.name, color_hex: "#4f46e5" },
	participants: [
		{
			id: SELLER_USER.id,
			name: SELLER_USER.name,
			color_hex: "#4f46e5",
			operational_role: "VENDEDOR",
		},
	],
};

const EVENTO_PESSOAL_FINANCEIRO = {
	...AGENDA_EVENTS[0],
	id: "evt-personal-fin",
	scope: "PERSONAL" as const,
	title: "Fechamento de notas fiscais",
	starts_at: "2099-11-28T13:00:00.000Z",
	ends_at: "2099-11-28T14:00:00.000Z",
	owner: { id: FINANCE_USER.id, name: FINANCE_USER.name, color_hex: "#0284c7" },
	participants: [
		{
			id: FINANCE_USER.id,
			name: FINANCE_USER.name,
			color_hex: "#0284c7",
			operational_role: "FINANCEIRO",
		},
	],
};

describe("Agenda Pessoal", () => {
	it("redireciona o perfil Financeiro de /agenda para /agenda-pessoal", async () => {
		const api = installApiMock({
			"GET /auth/me": () => envelope(meResponse(FINANCE_USER)),
			"GET /agenda": () => envelope([EVENTO_PESSOAL_FINANCEIRO]),
		});

		renderRoute("/agenda?view=semana&date=2099-11-28");

		expect(
			await screen.findByText("Fechamento de notas fiscais"),
		).toBeInTheDocument();
		expect(
			screen.getByRole("heading", { level: 1, name: "Agenda Pessoal" }),
		).toBeInTheDocument();
		expect(
			api.calls.some(
				(call) =>
					call.method === "GET" &&
					call.path === "/agenda" &&
					call.url.searchParams.get("scope") === "PERSONAL",
			),
		).toBe(true);
	});

	it("permite ao Financeiro criar evento pessoal sem selecionar outros usuários nem chamar /agenda/people", async () => {
		const api = installApiMock({
			"GET /auth/me": () => envelope(meResponse(FINANCE_USER)),
			"GET /agenda": () => envelope([EVENTO_PESSOAL_FINANCEIRO]),
			"POST /agenda": () => ({
				status: 201,
				...envelope(EVENTO_PESSOAL_FINANCEIRO),
			}),
		});

		renderRoute("/agenda-pessoal?view=semana&date=2099-11-28");

		expect(
			await screen.findByText("Fechamento de notas fiscais"),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("combobox", { name: "Agenda pessoal de" }),
		).not.toBeInTheDocument();

		await waitFor(() => {
			expect(
				api.calls.some(
					(call) =>
						call.method === "GET" &&
						call.path === "/agenda" &&
						call.url.searchParams.get("scope") === "PERSONAL" &&
						!call.url.searchParams.has("owner_user_id"),
				),
			).toBe(true);
		});

		fireEvent.click(screen.getByRole("button", { name: "+ Novo evento" }));
		const dialog = await screen.findByRole("dialog", { name: "Novo evento" });

		expect(within(dialog).queryByText("Participantes")).not.toBeInTheDocument();

		fireEvent.change(within(dialog).getByLabelText("Título"), {
			target: { value: "Conferência bancária" },
		});
		fireEvent.click(
			within(dialog).getByRole("button", { name: "Criar evento" }),
		);

		await waitFor(() => {
			const post = api.calls.find(
				(call) => call.method === "POST" && call.path === "/agenda",
			);
			expect(post).toBeDefined();
			expect(post?.body).toMatchObject({
				scope: "PERSONAL",
				title: "Conferência bancária",
				participant_ids: [],
			});
		});

		expect(api.calls.some((call) => call.path === "/agenda/people")).toBe(
			false,
		);
	});

	it("Admin vê sua própria agenda pessoal por padrão e visualiza a de outro usuário em modo somente leitura", async () => {
		const api = installApiMock({
			"GET /auth/me": () => envelope(meResponse(ADMIN_USER)),
			"GET /agenda/people": () => envelope(AGENDA_PEOPLE),
			"GET /agenda": ({ url }) => {
				const ownerId = url.searchParams.get("owner_user_id");
				if (ownerId === SELLER_USER.id) {
					return envelope([EVENTO_PESSOAL_VENDEDORA]);
				}
				return envelope([EVENTO_PESSOAL_ADMIN]);
			},
			"GET /agenda/:id/details": () =>
				envelope({
					event: {
						description: "Detalhes privados",
						location: "Sala 1",
						video_url: null,
					},
					subtasks: [
						{
							id: "sub-1",
							title: "Enviar contrato",
							completed: false,
							position: 0,
							created_at: "2099-11-28T10:00:00.000Z",
						},
					],
					comments: [
						{
							id: "cmt-1",
							content: "Anotação pessoal",
							author_id: SELLER_USER.id,
							author_name: SELLER_USER.name,
							created_at: "2099-11-28T10:05:00.000Z",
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
							created_at: "2099-11-28T10:10:00.000Z",
						},
					],
				}),
		});

		renderRoute("/agenda-pessoal?view=semana&date=2099-11-28");

		// Por padrão carrega a agenda pessoal do próprio Admin com permissão de criar/editar.
		expect(
			await screen.findByText("Revisar metas da diretoria"),
		).toBeInTheDocument();
		const seletor = screen.getByRole("combobox", {
			name: "Agenda pessoal de",
		});
		expect(seletor).toHaveValue(ADMIN_USER.id);
		expect(
			screen.getByRole("button", { name: "+ Novo evento" }),
		).toBeInTheDocument();

		// Ao selecionar outro usuário, consulta owner_user_id e entra em somente leitura.
		fireEvent.change(seletor, { target: { value: SELLER_USER.id } });

		expect(
			await screen.findByText("Follow-up pessoal Ana"),
		).toBeInTheDocument();
		expect(screen.getByText(/modo somente leitura/i)).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "+ Novo evento" }),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: /Agendar em/ }),
		).not.toBeInTheDocument();

		await waitFor(() => {
			expect(
				api.calls.some(
					(call) =>
						call.method === "GET" &&
						call.path === "/agenda" &&
						call.url.searchParams.get("scope") === "PERSONAL" &&
						call.url.searchParams.get("owner_user_id") === SELLER_USER.id,
				),
			).toBe(true);
		});

		// Abrir evento pessoal de outro usuário mostra tudo bloqueado para edição.
		fireEvent.click(screen.getByText("Follow-up pessoal Ana"));
		const dialog = await screen.findByRole("dialog", {
			name: "Follow-up pessoal Ana",
		});

		expect(
			within(dialog).getByText(
				"Somente leitura — agenda pessoal de outro usuário.",
			),
		).toBeInTheDocument();
		expect(
			await within(dialog).findByText("Enviar contrato"),
		).toBeInTheDocument();
		expect(within(dialog).getByText("Anotação pessoal")).toBeInTheDocument();
		expect(within(dialog).getByText("proposta.pdf")).toBeInTheDocument();

		expect(
			within(dialog).queryByRole("button", { name: "Salvar" }),
		).not.toBeInTheDocument();
		expect(
			within(dialog).queryByRole("button", { name: "Marcar como concluída" }),
		).not.toBeInTheDocument();
		expect(
			within(dialog).queryByRole("button", { name: "Reagendar" }),
		).not.toBeInTheDocument();
		expect(
			within(dialog).queryByRole("button", { name: "Excluir evento" }),
		).not.toBeInTheDocument();
		expect(
			within(dialog).queryByLabelText("Nova subtarefa"),
		).not.toBeInTheDocument();
		expect(
			within(dialog).queryByLabelText("Novo comentário"),
		).not.toBeInTheDocument();
		expect(
			within(dialog).queryByText("+ Anexar arquivo"),
		).not.toBeInTheDocument();
		expect(within(dialog).queryByText(/Notificações/i)).not.toBeInTheDocument();
		expect(within(dialog).getByRole("checkbox")).toBeDisabled();
	});

	it("Vendedor não vê seletor de outros usuários na Agenda Pessoal", async () => {
		installApiMock({
			"GET /auth/me": () => envelope(meResponse(SELLER_USER)),
			"GET /agenda": () => envelope([EVENTO_PESSOAL_VENDEDORA]),
		});

		renderRoute("/agenda-pessoal?view=semana&date=2099-11-28");

		expect(
			await screen.findByText("Follow-up pessoal Ana"),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("combobox", { name: "Agenda pessoal de" }),
		).not.toBeInTheDocument();
	});
});
