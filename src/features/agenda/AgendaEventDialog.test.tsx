import { QueryClientProvider } from "@tanstack/react-query";
import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { subscribeCompletionCelebration } from "#/components/ui/CompletionCelebration";
import { ToastProvider } from "#/components/ui/Toast";
import { AgendaEventDialog } from "#/features/agenda/AgendaEventDialog";
import type { AgendaEvent } from "#/features/agenda/api";
import { queryClient } from "#/lib/query-client";
import {
	CAPTADOR_USER,
	envelope,
	installApiMock,
	meResponse,
	SELLER_USER,
} from "#/test/apiMock";

const EVENTO: AgendaEvent = {
	id: "evt-1",
	title: "Reunião com Solar Villa",
	description: null,
	location: null,
	video_url: "https://meet.google.com/abc-defg-hij",
	priority: "NORMAL",
	starts_at: "2099-11-28T17:00:00.000Z",
	ends_at: "2099-11-28T18:00:00.000Z",
	owner: { id: "user-seller", name: "Ana Vendedora", color_hex: "#4f46e5" },
	participants: [
		{
			id: "user-admin",
			name: "Alexandre Henrique",
			color_hex: "#2563eb",
			operational_role: "ADMIN",
		},
		{
			id: "user-seller",
			name: "Ana Vendedora",
			color_hex: "#4f46e5",
			operational_role: "VENDEDOR",
		},
	],
	tenant_lead_id: "tenant-lead-1",
};

function abrirAba(dialog: HTMLElement, nome: string) {
	fireEvent.click(within(dialog).getByRole("tab", { name: nome }));
}

function renderDialog(
	props: Partial<React.ComponentProps<typeof AgendaEventDialog>> = {},
) {
	return render(
		<QueryClientProvider client={queryClient}>
			<ToastProvider>
				<AgendaEventDialog
					open
					event={null}
					date="2026-11-28"
					onClose={() => {}}
					{...props}
				/>
			</ToastProvider>
		</QueryClientProvider>,
	);
}

describe("Modal de evento da agenda", () => {
	it("@spec:AC-292 cria o evento já vinculado ao lead da gaveta", async () => {
		const api = installApiMock({
			"POST /agenda": () => ({
				status: 201,
				body: { success: true, data: EVENTO },
			}),
		});
		renderDialog({
			tenantLeadId: "tenant-lead-1",
			tenantLeadLabel: "Solar Villa Comércio",
		});

		const dialog = await screen.findByRole("dialog", { name: "Novo evento" });

		fireEvent.change(within(dialog).getByLabelText("Título"), {
			target: { value: "Reunião de fechamento" },
		});
		abrirAba(dialog, "Detalhes");
		expect(
			await within(dialog).findByText(/Lead vinculado:/),
		).toHaveTextContent("Solar Villa Comércio");

		fireEvent.click(
			within(dialog).getByRole("button", { name: "Criar evento" }),
		);

		await waitFor(() => {
			const criacao = api.calls.find(
				(call) => call.method === "POST" && call.path === "/agenda",
			);
			expect(criacao).toBeDefined();
			expect(criacao?.body).toMatchObject({
				title: "Reunião de fechamento",
				tenant_lead_id: "tenant-lead-1",
			});
		});
	});

	it("@spec:AC-266 mostra o erro quando o evento é de outra pessoa", async () => {
		installApiMock({
			"PATCH /agenda/:id": () => ({
				status: 403,
				body: {
					success: false,
					error: {
						code: "FORBIDDEN",
						message: "Só o dono do evento ou um Administrador pode alterá-lo.",
					},
				},
			}),
		});
		renderDialog({ event: EVENTO });

		const dialog = await screen.findByRole("dialog", { name: "Editar evento" });
		fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));

		expect(
			await within(dialog).findByText(
				"Só o dono do evento ou um Administrador pode alterá-lo.",
				{},
				{ timeout: 5000 },
			),
		).toBeInTheDocument();
	});

	it("@spec:AC-265 abre com os dados do evento em edição", async () => {
		installApiMock();
		renderDialog({ event: EVENTO });

		const dialog = await screen.findByRole("dialog", { name: "Editar evento" });

		expect(within(dialog).getByLabelText("Título")).toHaveValue(
			"Reunião com Solar Villa",
		);
		expect(
			await within(dialog).findByRole("button", { name: "Excluir evento" }),
		).toBeInTheDocument();
	});

	it("inclui descrição/observação com contador e limite máximo de 500 caracteres", async () => {
		const api = installApiMock({
			"POST /agenda": () => ({
				status: 201,
				body: { success: true, data: EVENTO },
			}),
		});
		renderDialog();

		const dialog = await screen.findByRole("dialog", { name: "Novo evento" });
		fireEvent.change(within(dialog).getByLabelText("Título"), {
			target: { value: "Reunião de alinhamento" },
		});
		abrirAba(dialog, "Detalhes");
		const campoDescricao = within(dialog).getByLabelText(
			"Descrição / Observações",
		);
		expect(campoDescricao).toHaveAttribute("maxLength", "500");
		expect(within(dialog).getByText("0/500 caracteres")).toBeInTheDocument();

		fireEvent.change(campoDescricao, {
			target: { value: "x".repeat(501) },
		});
		expect(within(dialog).getByText("501/500 caracteres")).toBeInTheDocument();

		fireEvent.click(
			within(dialog).getByRole("button", { name: "Criar evento" }),
		);
		expect(
			await within(dialog).findByText(
				"A descrição pode ter no máximo 500 caracteres.",
			),
		).toBeInTheDocument();
		expect(
			api.calls.some(
				(call) => call.method === "POST" && call.path === "/agenda",
			),
		).toBe(false);

		const textoValido = "Apresentar proposta comercial e revisar cronograma.";
		fireEvent.change(campoDescricao, {
			target: { value: textoValido },
		});
		expect(
			within(dialog).getByText(`${textoValido.length}/500 caracteres`),
		).toBeInTheDocument();

		fireEvent.click(
			within(dialog).getByRole("button", { name: "Criar evento" }),
		);

		await waitFor(() => {
			const criacao = api.calls.find(
				(call) => call.method === "POST" && call.path === "/agenda",
			);
			expect(criacao?.body).toMatchObject({
				title: "Reunião de alinhamento",
				description: textoValido,
			});
		});
	});

	it("@spec:AC-296 mantém o horário de São Paulo ao editar", async () => {
		const api = installApiMock({
			"PATCH /agenda/:id": () => ({
				body: { success: true, data: EVENTO },
			}),
		});
		renderDialog({ event: EVENTO });

		const dialog = await screen.findByRole("dialog", { name: "Editar evento" });
		expect(within(dialog).getByLabelText(/^Início/)).toHaveValue("14:00");
		expect(within(dialog).getByLabelText(/^Término/)).toHaveValue("15:00");

		fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));

		await waitFor(() => {
			const edicao = api.calls.find(
				(call) => call.method === "PATCH" && call.path === "/agenda/evt-1",
			);
			expect(edicao?.body).toMatchObject({
				starts_at: EVENTO.starts_at,
				ends_at: EVENTO.ends_at,
			});
		});
	});

	it("@spec:AC-297 permite adicionar e remover vários participantes no select sem pré-selecionar admins", async () => {
		const api = installApiMock({
			"POST /agenda": () => ({
				status: 201,
				body: { success: true, data: EVENTO },
			}),
		});
		renderDialog({ date: "2099-11-28" });

		const dialog = await screen.findByRole("dialog", { name: "Novo evento" });
		fireEvent.change(within(dialog).getByLabelText("Título"), {
			target: { value: "Reunião com o time" },
		});
		abrirAba(dialog, "Equipe");
		const select = await within(dialog).findByRole("combobox", {
			name: "Adicionar participante",
		});

		expect(
			within(dialog).getByText("Nenhum participante selecionado."),
		).toBeInTheDocument();
		expect(
			within(select).getByRole("option", {
				name: "Alexandre Henrique · Administrador",
			}),
		).toBeInTheDocument();

		fireEvent.change(select, { target: { value: "user-admin" } });
		fireEvent.change(select, { target: { value: "user-seller" } });
		fireEvent.change(select, { target: { value: "user-captador" } });

		const lista = within(dialog).getByRole("list", {
			name: "Participantes selecionados",
		});
		expect(within(lista).getByText("Alexandre Henrique")).toBeInTheDocument();
		expect(within(lista).getByText("Ana Vendedora")).toBeInTheDocument();
		expect(within(lista).getByText("Carlos Dias")).toBeInTheDocument();

		fireEvent.click(
			within(lista).getByRole("button", { name: "Remover Alexandre Henrique" }),
		);
		expect(
			within(lista).queryByText("Alexandre Henrique"),
		).not.toBeInTheDocument();
		expect(
			within(select).getByRole("option", {
				name: "Alexandre Henrique · Administrador",
			}),
		).toBeInTheDocument();

		fireEvent.click(
			within(dialog).getByRole("button", { name: "Criar evento" }),
		);

		await waitFor(() => {
			const criacao = api.calls.find(
				(call) => call.method === "POST" && call.path === "/agenda",
			);
			expect(criacao?.body).toMatchObject({
				participant_ids: ["user-seller", "user-captador"],
			});
		});
	});

	it("permite remover administrador ao editar evento mantendo apenas o dono fixo", async () => {
		const api = installApiMock({
			"PATCH /agenda/:id": () => ({
				status: 200,
				body: { success: true, data: EVENTO },
			}),
		});
		renderDialog({ event: EVENTO });

		const dialog = await screen.findByRole("dialog", { name: "Editar evento" });
		abrirAba(dialog, "Equipe");
		const lista = await within(dialog).findByRole("list", {
			name: "Participantes selecionados",
		});

		expect(within(lista).getByText("Ana Vendedora")).toBeInTheDocument();
		expect(within(lista).getByText("(dono)")).toBeInTheDocument();
		expect(
			within(lista).queryByRole("button", { name: "Remover Ana Vendedora" }),
		).not.toBeInTheDocument();

		fireEvent.click(
			within(lista).getByRole("button", { name: "Remover Alexandre Henrique" }),
		);
		fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));

		await waitFor(() => {
			const edicao = api.calls.find(
				(call) => call.method === "PATCH" && call.path === "/agenda/evt-1",
			);
			expect(edicao?.body).toMatchObject({
				participant_ids: ["user-seller"],
			});
		});
	});

	it("@spec:AC-300 salva endereço/vídeo e abre o cartão em outra aba", async () => {
		const api = installApiMock({
			"POST /agenda": () => ({
				status: 201,
				body: { success: true, data: EVENTO },
			}),
		});
		renderDialog();

		const dialog = await screen.findByRole("dialog", { name: "Novo evento" });
		fireEvent.change(within(dialog).getByLabelText("Título"), {
			target: { value: "Reunião por vídeo" },
		});
		abrirAba(dialog, "Detalhes");
		fireEvent.change(within(dialog).getByLabelText("Endereço (opcional)"), {
			target: { value: "Sala 3" },
		});
		fireEvent.change(
			within(dialog).getByLabelText("Link de vídeo (opcional)"),
			{
				target: { value: EVENTO.video_url },
			},
		);

		const link = within(dialog).getByRole("link", {
			name: /Abrir videoconferência/i,
		});
		expect(link).toHaveAttribute("href", EVENTO.video_url);
		expect(link).toHaveAttribute("target", "_blank");
		expect(link).toHaveAttribute("rel", "noopener noreferrer");

		fireEvent.click(
			within(dialog).getByRole("button", { name: "Criar evento" }),
		);

		await waitFor(() => {
			const criacao = api.calls.find(
				(call) => call.method === "POST" && call.path === "/agenda",
			);
			expect(criacao?.body).toMatchObject({
				location: "Sala 3",
				video_url: EVENTO.video_url,
			});
		});
	});

	it("evento novo em dia futuro nasce no horário mais próximo do atual com 30 minutos @spec:AC-314", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		// 10:12 em São Paulo (fuso fixado no vitest.config).
		vi.setSystemTime(new Date("2026-12-03T13:12:00.000Z"));

		try {
			installApiMock();
			renderDialog({ date: "2099-11-28" });

			const dialog = await screen.findByRole("dialog", { name: "Novo evento" });
			expect(within(dialog).getByLabelText("Data")).toHaveValue("2099-11-28");
			expect(within(dialog).getByLabelText(/^Início/)).toHaveValue("10:42");
			expect(within(dialog).getByLabelText("Término")).toHaveValue("11:12");

			fireEvent.change(within(dialog).getByLabelText(/^Início/), {
				target: { value: "14:00" },
			});

			expect(within(dialog).getByLabelText("Término")).toHaveValue("14:30");
		} finally {
			vi.useRealTimers();
		}
	});

	it("evento novo hoje começa 30 minutos depois de agora @spec:AC-315", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		// 10:12 em São Paulo (fuso fixado no vitest.config).
		vi.setSystemTime(new Date("2026-12-03T13:12:00.000Z"));

		try {
			installApiMock();
			renderDialog({ date: "2026-12-03" });

			const dialog = await screen.findByRole("dialog", {
				name: "Novo evento",
			});
			expect(within(dialog).getByLabelText("Data")).toHaveValue("2026-12-03");
			expect(within(dialog).getByLabelText(/^Início/)).toHaveValue("10:42");
			expect(within(dialog).getByLabelText("Término")).toHaveValue("11:12");

			fireEvent.change(within(dialog).getByLabelText(/^Início/), {
				target: { value: "10:20" },
			});
			fireEvent.change(within(dialog).getByLabelText("Título"), {
				target: { value: "Reunião em cima da hora" },
			});
			fireEvent.click(
				within(dialog).getByRole("button", { name: "Criar evento" }),
			);

			expect(
				await within(dialog).findByText(
					"Um evento novo precisa começar pelo menos 30 minutos depois de agora.",
				),
			).toBeInTheDocument();
		} finally {
			vi.useRealTimers();
		}
	});

	it("aceita qualquer horário do dia sem limite das 06:00 às 22:00 @spec:AC-315", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });

		try {
			// Às 21:50 em SP, 30 min depois é 22:20 do mesmo dia (não pula mais para amanhã).
			vi.setSystemTime(new Date("2026-12-04T00:50:00.000Z"));
			installApiMock();
			const primeira = renderDialog({ date: "2026-12-03" });

			const dialogNoite = await screen.findByRole("dialog", {
				name: "Novo evento",
			});
			expect(within(dialogNoite).getByLabelText("Data")).toHaveValue(
				"2026-12-03",
			);
			expect(within(dialogNoite).getByLabelText(/^Início/)).toHaveValue(
				"22:20",
			);
			expect(within(dialogNoite).getByLabelText("Término")).toHaveValue(
				"22:50",
			);
			primeira.unmount();

			// Às 01:00 em SP, 30 min depois é 01:30 da madrugada no mesmo dia.
			vi.setSystemTime(new Date("2026-12-03T04:00:00.000Z"));
			const segunda = renderDialog({ date: "2026-12-03" });

			const dialogMadrugada = await screen.findByRole("dialog", {
				name: "Novo evento",
			});
			expect(within(dialogMadrugada).getByLabelText("Data")).toHaveValue(
				"2026-12-03",
			);
			expect(within(dialogMadrugada).getByLabelText(/^Início/)).toHaveValue(
				"01:30",
			);
			expect(within(dialogMadrugada).getByLabelText("Término")).toHaveValue(
				"02:00",
			);
			segunda.unmount();

			// Às 23:40 em SP, 30 min depois vira a meia-noite para 00:10 do dia seguinte.
			vi.setSystemTime(new Date("2026-12-04T02:40:00.000Z"));
			renderDialog({ date: "2026-12-03" });

			const dialogVirada = await screen.findByRole("dialog", {
				name: "Novo evento",
			});
			expect(within(dialogVirada).getByLabelText("Data")).toHaveValue(
				"2026-12-04",
			);
			expect(within(dialogVirada).getByLabelText(/^Início/)).toHaveValue(
				"00:10",
			);
			expect(within(dialogVirada).getByLabelText("Término")).toHaveValue(
				"00:40",
			);
		} finally {
			vi.useRealTimers();
		}
	});

	it("permite criar eventos na madrugada (02:00) e após 22:00 (23:15)", async () => {
		const api = installApiMock({
			"POST /agenda": () => ({
				status: 201,
				body: { success: true, data: EVENTO },
			}),
		});

		const primeira = renderDialog({ date: "2099-11-28" });
		const dialogMadrugada = await screen.findByRole("dialog", {
			name: "Novo evento",
		});

		fireEvent.change(within(dialogMadrugada).getByLabelText("Título"), {
			target: { value: "Plantão madrugada" },
		});
		fireEvent.change(within(dialogMadrugada).getByLabelText(/^Início/), {
			target: { value: "02:00" },
		});
		fireEvent.click(
			within(dialogMadrugada).getByRole("button", { name: "Criar evento" }),
		);

		await waitFor(() => {
			expect(
				api.calls.some(
					(call) =>
						call.method === "POST" &&
						call.path === "/agenda" &&
						(call.body as { title?: string })?.title === "Plantão madrugada",
				),
			).toBe(true);
		});
		primeira.unmount();

		renderDialog({ date: "2099-11-28" });
		const dialogNoite = await screen.findByRole("dialog", {
			name: "Novo evento",
		});

		fireEvent.change(within(dialogNoite).getByLabelText("Título"), {
			target: { value: "Reunião tarde da noite" },
		});
		fireEvent.change(within(dialogNoite).getByLabelText(/^Início/), {
			target: { value: "23:15" },
		});
		fireEvent.click(
			within(dialogNoite).getByRole("button", { name: "Criar evento" }),
		);

		await waitFor(() => {
			expect(
				api.calls.some(
					(call) =>
						call.method === "POST" &&
						call.path === "/agenda" &&
						(call.body as { title?: string })?.title ===
							"Reunião tarde da noite",
				),
			).toBe(true);
		});
	});

	it("reunião que já terminou abre só os dados essenciais, sem editar @spec:AC-316", async () => {
		const api = installApiMock({
			"GET /auth/me": () => envelope(meResponse(CAPTADOR_USER)),
		});
		renderDialog({
			event: {
				...EVENTO,
				starts_at: "2020-01-10T17:00:00.000Z",
				ends_at: "2020-01-10T18:00:00.000Z",
			},
		});

		const dialog = await screen.findByRole("dialog", {
			name: "Reunião com Solar Villa",
		});

		await waitFor(() =>
			expect(api.calls.some((call) => call.path === "/auth/me")).toBe(true),
		);

		expect(within(dialog).getByText(/Evento encerrado/)).toBeInTheDocument();
		expect(within(dialog).getByText(/14:00 às 15:00/)).toBeInTheDocument();
		expect(within(dialog).queryByLabelText("Título")).not.toBeInTheDocument();
		expect(
			within(dialog).queryByRole("button", { name: "Salvar" }),
		).not.toBeInTheDocument();
		expect(
			within(dialog).queryByRole("button", { name: "Excluir evento" }),
		).not.toBeInTheDocument();
	});

	it("Administrador exclui qualquer agendamento antigo (inclusive concluído) com confirmação e desfazer @spec:AC-316", async () => {
		const api = installApiMock({
			"DELETE /agenda/:id": () => envelope({ deleted: true, id: EVENTO.id }),
			"POST /agenda/:id/restore": () => envelope(EVENTO),
		});
		const onClose = vi.fn();
		renderDialog({
			event: {
				...EVENTO,
				starts_at: "2020-01-10T17:00:00.000Z",
				ends_at: "2020-01-10T18:00:00.000Z",
				completed_at: "2020-01-10T19:00:00.000Z",
			},
			onClose,
		});

		const dialog = await screen.findByRole("dialog", {
			name: "Reunião com Solar Villa",
		});

		fireEvent.click(
			await within(dialog).findByRole("button", { name: "Excluir evento" }),
		);

		const confirmacao = await screen.findByRole("dialog", {
			name: "Excluir evento",
		});
		fireEvent.click(
			within(confirmacao).getByRole("button", { name: "Excluir evento" }),
		);

		await waitFor(() =>
			expect(
				api.calls.some(
					(call) =>
						call.method === "DELETE" && call.path === `/agenda/${EVENTO.id}`,
				),
			).toBe(true),
		);
		expect(onClose).toHaveBeenCalled();

		expect(await screen.findByText("Evento excluído.")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));

		await waitFor(() =>
			expect(
				api.calls.some(
					(call) =>
						call.method === "POST" &&
						call.path === `/agenda/${EVENTO.id}/restore`,
				),
			).toBe(true),
		);
	});

	it("criador do evento antigo também pode excluí-lo @spec:AC-316", async () => {
		const api = installApiMock({
			"GET /auth/me": () => envelope(meResponse(SELLER_USER)),
			"DELETE /agenda/:id": () => envelope({ deleted: true, id: EVENTO.id }),
		});
		renderDialog({
			event: {
				...EVENTO,
				starts_at: "2020-01-10T17:00:00.000Z",
				ends_at: "2020-01-10T18:00:00.000Z",
			},
		});

		const dialog = await screen.findByRole("dialog", {
			name: "Reunião com Solar Villa",
		});

		fireEvent.click(
			await within(dialog).findByRole("button", { name: "Excluir evento" }),
		);

		const confirmacao = await screen.findByRole("dialog", {
			name: "Excluir evento",
		});
		fireEvent.click(
			within(confirmacao).getByRole("button", { name: "Excluir evento" }),
		);

		await waitFor(() =>
			expect(
				api.calls.some(
					(call) =>
						call.method === "DELETE" && call.path === `/agenda/${EVENTO.id}`,
				),
			).toBe(true),
		);
	});

	it("outro colaborador não vê o botão Excluir evento em agendamento futuro", async () => {
		const api = installApiMock({
			"GET /auth/me": () => envelope(meResponse(CAPTADOR_USER)),
		});
		renderDialog({ event: EVENTO });

		const dialog = await screen.findByRole("dialog", { name: "Editar evento" });

		await waitFor(() =>
			expect(api.calls.some((call) => call.path === "/auth/me")).toBe(true),
		);

		expect(
			within(dialog).queryByRole("button", { name: "Excluir evento" }),
		).not.toBeInTheDocument();
	});

	it("evento encerrado tem o botão Reagendar com data e hora novas", async () => {
		installApiMock();
		renderDialog({
			event: {
				...EVENTO,
				starts_at: "2020-01-10T17:00:00.000Z",
				ends_at: "2020-01-10T18:00:00.000Z",
			},
		});

		const dialog = await screen.findByRole("dialog", {
			name: "Reunião com Solar Villa",
		});

		fireEvent.click(within(dialog).getByRole("button", { name: "Reagendar" }));

		expect(within(dialog).getByLabelText("Nova data")).toBeInTheDocument();
		const campoNovoInicio = within(dialog).getByLabelText(
			"Novo horário de início",
		);
		expect(campoNovoInicio).toBeInTheDocument();
		expect(campoNovoInicio).not.toHaveAttribute("min");
		expect(campoNovoInicio).not.toHaveAttribute("max");
		fireEvent.change(within(dialog).getByLabelText("Nova data"), {
			target: { value: "2020-02-01" },
		});
		fireEvent.click(
			within(dialog).getByRole("button", { name: "Confirmar reagendamento" }),
		);

		expect(
			await within(dialog).findByText(/data e hora futuras/),
		).toBeInTheDocument();
	});
	describe("Concluir evento", () => {
		const ENCERRADO: AgendaEvent = {
			...EVENTO,
			starts_at: "2020-01-10T17:00:00.000Z",
			ends_at: "2020-01-10T18:00:00.000Z",
		};

		it("@spec:AC-320 o dono conclui pelo cabeçalho do modal de edição e desfaz depois", async () => {
			const api = installApiMock({
				"GET /auth/me": () => envelope(meResponse(SELLER_USER)),
			});
			renderDialog({ event: EVENTO });

			const dialog = await screen.findByRole("dialog", {
				name: "Editar evento",
			});
			const botao = await within(dialog).findByRole("button", {
				name: "Marcar como concluída",
			});

			expect(botao.closest("header")).not.toBeNull();

			fireEvent.click(botao);

			expect(
				await within(dialog).findByRole("button", {
					name: "Desfazer conclusão",
				}),
			).toBeInTheDocument();
			expect(
				within(dialog).queryByRole("button", {
					name: "Marcar como concluída",
				}),
			).not.toBeInTheDocument();
			expect(
				api.calls.some(
					(call) =>
						call.method === "POST" && call.path === "/agenda/evt-1/complete",
				),
			).toBe(true);

			fireEvent.click(
				within(dialog).getByRole("button", { name: "Desfazer conclusão" }),
			);

			expect(
				await within(dialog).findByRole("button", {
					name: "Marcar como concluída",
				}),
			).toBeInTheDocument();
			expect(
				api.calls.some(
					(call) =>
						call.method === "POST" && call.path === "/agenda/evt-1/reopen",
				),
			).toBe(true);
		});

		it("dispara a animação de celebração só ao concluir (não ao desfazer)", async () => {
			const onCelebrate = vi.fn();
			const unsubscribe = subscribeCompletionCelebration(onCelebrate);

			try {
				installApiMock({
					"GET /auth/me": () => envelope(meResponse(SELLER_USER)),
				});
				renderDialog({ event: EVENTO });

				const dialog = await screen.findByRole("dialog", {
					name: "Editar evento",
				});
				fireEvent.click(
					await within(dialog).findByRole("button", {
						name: "Marcar como concluída",
					}),
				);

				await within(dialog).findByRole("button", {
					name: "Desfazer conclusão",
				});
				expect(onCelebrate).toHaveBeenCalledTimes(1);

				fireEvent.click(
					within(dialog).getByRole("button", { name: "Desfazer conclusão" }),
				);
				await within(dialog).findByRole("button", {
					name: "Marcar como concluída",
				});
				expect(onCelebrate).toHaveBeenCalledTimes(1);
			} finally {
				unsubscribe();
			}
		});

		it("@spec:AC-320 quem não é dono nem Administrador não vê o botão", async () => {
			installApiMock({
				"GET /auth/me": () => envelope(meResponse(CAPTADOR_USER)),
			});
			renderDialog({ event: EVENTO });

			const dialog = await screen.findByRole("dialog", {
				name: "Editar evento",
			});

			await waitFor(() => {
				expect(queryClient.getQueryData(["auth", "me"])).toBeDefined();
			});

			expect(
				within(dialog).queryByRole("button", {
					name: /Marcar como concluída|Desfazer conclusão/,
				}),
			).not.toBeInTheDocument();
		});

		it("@spec:AC-321 o Administrador conclui pelo cabeçalho da visão de leitura", async () => {
			const api = installApiMock();
			renderDialog({ event: ENCERRADO });

			const dialog = await screen.findByRole("dialog", {
				name: "Reunião com Solar Villa",
			});
			const botao = await within(dialog).findByRole("button", {
				name: "Marcar como concluída",
			});

			expect(botao.closest("header")).not.toBeNull();
			expect(within(dialog).getByText(/Evento encerrado/)).toBeInTheDocument();

			fireEvent.click(botao);

			expect(
				await within(dialog).findByRole("button", {
					name: "Desfazer conclusão",
				}),
			).toBeInTheDocument();
			expect(
				api.calls.some(
					(call) =>
						call.method === "POST" && call.path === "/agenda/evt-1/complete",
				),
			).toBe(true);
		});

		it("@spec:AC-321 evento já concluído abre com Desfazer conclusão", async () => {
			installApiMock();
			renderDialog({
				event: { ...ENCERRADO, completed_at: "2020-01-10T19:00:00.000Z" },
			});

			const dialog = await screen.findByRole("dialog", {
				name: "Reunião com Solar Villa",
			});

			expect(
				await within(dialog).findByRole("button", {
					name: "Desfazer conclusão",
				}),
			).toBeInTheDocument();
		});
		it("@spec:AC-326 evento concluído não tem Reagendar e trava data e horários", async () => {
			installApiMock();
			const { unmount } = renderDialog({
				event: { ...ENCERRADO, completed_at: "2020-01-10T19:00:00.000Z" },
			});

			const leitura = await screen.findByRole("dialog", {
				name: "Reunião com Solar Villa",
			});

			expect(
				within(leitura).queryByRole("button", { name: "Reagendar" }),
			).not.toBeInTheDocument();
			expect(
				within(leitura).getByText(/não pode ser reagendado/),
			).toBeInTheDocument();
			unmount();

			renderDialog({
				event: { ...EVENTO, completed_at: "2099-11-28T10:00:00.000Z" },
			});

			const edicao = await screen.findByRole("dialog", {
				name: "Editar evento",
			});

			expect(within(edicao).getByLabelText("Data")).toBeDisabled();
			expect(within(edicao).getByLabelText(/^Início/)).toBeDisabled();
			expect(within(edicao).getByLabelText("Término")).toBeDisabled();
		});
	});

	describe("Notificações do evento", () => {
		const PARTICIPANTE = {
			...SELLER_USER,
			id: "user-participante",
			name: "Paula Participante",
		};

		const EVENTO_COM_PARTICIPANTE: AgendaEvent = {
			...EVENTO,
			participants: [
				...EVENTO.participants,
				{ id: PARTICIPANTE.id, name: PARTICIPANTE.name },
			],
		};

		it("@spec:AC-400 carrega a minha preferência e desliga na hora", async () => {
			const api = installApiMock({
				"GET /auth/me": () => envelope(meResponse(SELLER_USER)),
				"GET /agenda/:id/notifications": () =>
					envelope({
						enabled: true,
						notify_client: true,
						client_email: "contato@solarvilla.test",
					}),
				"PATCH /agenda/:id/notifications": ({ body }) =>
					envelope({
						enabled: Boolean(
							(body as { enabled?: boolean } | undefined)?.enabled,
						),
						notify_client: true,
						client_email: "contato@solarvilla.test",
					}),
			});
			renderDialog({ event: EVENTO });

			const dialog = await screen.findByRole("dialog", {
				name: "Editar evento",
			});
			abrirAba(dialog, "Lembretes");
			const toggle = await within(dialog).findByRole("checkbox", {
				name: /Receber notificações deste evento/,
			});

			expect(toggle).toBeChecked();

			fireEvent.click(toggle);

			await waitFor(() => {
				const chamada = api.calls.find(
					(call) =>
						call.method === "PATCH" &&
						call.path === "/agenda/evt-1/notifications",
				);
				expect(chamada?.body).toMatchObject({ enabled: false });
			});
			await waitFor(() => expect(toggle).not.toBeChecked());
		});

		it("@spec:AC-401 o dono desliga o aviso ao cliente e vê o e-mail do contato", async () => {
			const api = installApiMock({
				"GET /auth/me": () => envelope(meResponse(SELLER_USER)),
				"GET /agenda/:id/notifications": () =>
					envelope({
						enabled: true,
						notify_client: true,
						client_email: "contato@solarvilla.test",
					}),
				"PATCH /agenda/:id": () => envelope(EVENTO),
			});
			renderDialog({ event: EVENTO });

			const dialog = await screen.findByRole("dialog", {
				name: "Editar evento",
			});
			abrirAba(dialog, "Lembretes");
			const toggle = await within(dialog).findByRole("checkbox", {
				name: /Notificar o cliente por e-mail/,
			});

			expect(toggle).toBeChecked();
			expect(toggle).toBeEnabled();
			expect(
				within(dialog).getByText(/contato@solarvilla\.test/),
			).toBeInTheDocument();

			fireEvent.click(toggle);

			await waitFor(() => {
				const chamada = api.calls.find(
					(call) => call.method === "PATCH" && call.path === "/agenda/evt-1",
				);
				expect(chamada?.body).toMatchObject({ notify_client: false });
			});
		});

		it("@spec:AC-401 participante vê o aviso ao cliente travado", async () => {
			installApiMock({
				"GET /auth/me": () => envelope(meResponse(PARTICIPANTE)),
				"GET /agenda/:id/notifications": () =>
					envelope({
						enabled: true,
						notify_client: true,
						client_email: "contato@solarvilla.test",
					}),
			});
			renderDialog({ event: EVENTO_COM_PARTICIPANTE });

			const dialog = await screen.findByRole("dialog", {
				name: "Editar evento",
			});
			abrirAba(dialog, "Lembretes");
			const toggle = await within(dialog).findByRole("checkbox", {
				name: /Notificar o cliente por e-mail/,
			});

			expect(toggle).toBeDisabled();
			expect(
				within(dialog).getByText(
					/Só o dono do evento ou um Administrador pode alterar/,
				),
			).toBeInTheDocument();
		});

		it("@spec:AC-401 avisa quando o cliente não tem e-mail", async () => {
			installApiMock({
				"GET /auth/me": () => envelope(meResponse(SELLER_USER)),
				"GET /agenda/:id/notifications": () =>
					envelope({
						enabled: true,
						notify_client: true,
						client_email: null,
					}),
			});
			renderDialog({ event: EVENTO });

			const dialog = await screen.findByRole("dialog", {
				name: "Editar evento",
			});
			abrirAba(dialog, "Lembretes");

			expect(
				await within(dialog).findByText(/Cliente sem e-mail/),
			).toBeInTheDocument();
		});

		it("@spec:AC-402 evento novo já nasce com a escolha do cliente", async () => {
			const api = installApiMock({
				"POST /agenda": () => ({
					status: 201,
					body: { success: true, data: EVENTO },
				}),
			});
			renderDialog({
				tenantLeadId: "tenant-lead-1",
				tenantLeadLabel: "Solar Villa Comércio",
			});

			const dialog = await screen.findByRole("dialog", {
				name: "Novo evento",
			});
			fireEvent.change(within(dialog).getByLabelText("Título"), {
				target: { value: "Reunião de fechamento" },
			});
			abrirAba(dialog, "Lembretes");
			const toggle = await within(dialog).findByRole("checkbox", {
				name: /Notificar o cliente por e-mail/,
			});

			expect(toggle).toBeChecked();
			// Sem evento salvo não existe preferência pessoal a gravar.
			expect(
				within(dialog).queryByRole("checkbox", {
					name: /Receber notificações deste evento/,
				}),
			).not.toBeInTheDocument();

			fireEvent.click(toggle);
			fireEvent.click(
				within(dialog).getByRole("button", { name: "Criar evento" }),
			);

			await waitFor(() => {
				const criacao = api.calls.find(
					(call) => call.method === "POST" && call.path === "/agenda",
				);
				expect(criacao?.body).toMatchObject({ notify_client: false });
			});
		});

		it("não exibe o bloco de notificações nem consulta a API quando o usuário não participa do evento", async () => {
			const api = installApiMock({
				"GET /auth/me": () => envelope(meResponse(CAPTADOR_USER)),
			});
			renderDialog({ event: EVENTO });

			const dialog = await screen.findByRole("dialog", {
				name: "Editar evento",
			});
			abrirAba(dialog, "Lembretes");

			await waitFor(() =>
				expect(api.calls.some((call) => call.path === "/auth/me")).toBe(true),
			);

			expect(
				within(dialog).queryByRole("heading", { name: "Notificações" }),
			).not.toBeInTheDocument();
			expect(
				within(dialog).queryByText(
					"Não foi possível carregar as notificações deste evento.",
				),
			).not.toBeInTheDocument();
			expect(
				api.calls.some((call) =>
					call.path.endsWith(`/agenda/${EVENTO.id}/notifications`),
				),
			).toBe(false);
		});

		it("oculta o bloco de notificações quando o backend responde 403", async () => {
			installApiMock({
				"GET /auth/me": () => envelope(meResponse(SELLER_USER)),
				"GET /agenda/:id/notifications": () => ({
					status: 403,
					body: {
						success: false,
						error: {
							code: "FORBIDDEN",
							message:
								"Só o dono, os participantes ou o Administrador podem ver as notificações deste evento.",
						},
					},
				}),
			});
			renderDialog({ event: EVENTO });

			const dialog = await screen.findByRole("dialog", {
				name: "Editar evento",
			});
			abrirAba(dialog, "Lembretes");

			await waitFor(() => {
				expect(
					within(dialog).queryByRole("heading", { name: "Notificações" }),
				).not.toBeInTheDocument();
			});
			expect(
				within(dialog).queryByText(
					"Não foi possível carregar as notificações deste evento.",
				),
			).not.toBeInTheDocument();
		});
	});

	describe("Tipo do agendamento no modal", () => {
		it("@spec:AC-498 escolhe o tipo no modal e envia no payload", async () => {
			const api = installApiMock({
				"POST /agenda": () => ({
					status: 201,
					body: { success: true, data: { ...EVENTO, kind: "CONTATO" } },
				}),
			});
			renderDialog({ date: "2099-11-28" });

			const dialog = await screen.findByRole("dialog", { name: "Novo evento" });
			fireEvent.change(within(dialog).getByLabelText("Título"), {
				target: { value: "Ligar para cliente" },
			});
			fireEvent.click(within(dialog).getByRole("radio", { name: "Contato" }));
			fireEvent.click(
				within(dialog).getByRole("button", { name: "Criar evento" }),
			);

			await waitFor(() => {
				const criacao = api.calls.find(
					(call) => call.method === "POST" && call.path === "/agenda",
				);
				expect(criacao?.body).toMatchObject({ kind: "CONTATO" });
			});
		});

		it("@spec:AC-498 edição carrega o tipo atual e envia o novo", async () => {
			const api = installApiMock({
				"PATCH /agenda/:id": () => envelope({ ...EVENTO, kind: "SUPORTE" }),
			});
			renderDialog({ event: { ...EVENTO, kind: "LEMBRETE" } });

			const dialog = await screen.findByRole("dialog", {
				name: "Editar evento",
			});
			expect(
				within(dialog).getByRole("radio", { name: "Lembrete" }),
			).toBeChecked();

			fireEvent.click(within(dialog).getByRole("radio", { name: "Suporte" }));
			fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));

			await waitFor(() => {
				const edicao = api.calls.find(
					(call) => call.method === "PATCH" && call.path === "/agenda/evt-1",
				);
				expect(edicao?.body).toMatchObject({ kind: "SUPORTE" });
			});
		});

		it("@spec:AC-498 detalhe em leitura mostra o tipo do evento", async () => {
			installApiMock({
				"GET /auth/me": () => envelope(meResponse(CAPTADOR_USER)),
			});
			renderDialog({
				event: {
					...EVENTO,
					kind: "CONTATO",
					starts_at: "2020-01-10T17:00:00.000Z",
					ends_at: "2020-01-10T18:00:00.000Z",
				},
			});

			const dialog = await screen.findByRole("dialog", {
				name: "Reunião com Solar Villa",
			});

			expect(
				within(dialog).getByTestId("agenda-details-kind"),
			).toHaveTextContent("Contato");
		});
	});

	describe("Lembrete repetitivo no modal", () => {
		it("@spec:AC-509 liga a opção, escolhe o intervalo e envia no payload", async () => {
			const api = installApiMock({
				"POST /agenda": () => ({
					status: 201,
					body: { success: true, data: EVENTO },
				}),
			});
			renderDialog({ date: "2099-11-28" });

			const dialog = await screen.findByRole("dialog", { name: "Novo evento" });
			fireEvent.change(within(dialog).getByLabelText("Título"), {
				target: { value: "Ligar para cliente" },
			});
			abrirAba(dialog, "Lembretes");

			const toggle = within(dialog).getByRole("checkbox", {
				name: "Lembrar até concluir",
			});
			const intervalo = within(dialog).getByLabelText("Intervalo do lembrete");

			expect(toggle).not.toBeChecked();
			expect(intervalo).toBeDisabled();

			fireEvent.click(toggle);
			expect(intervalo).toBeEnabled();
			fireEvent.change(intervalo, { target: { value: "15" } });

			fireEvent.click(
				within(dialog).getByRole("button", { name: "Criar evento" }),
			);

			await waitFor(() => {
				const criacao = api.calls.find(
					(call) => call.method === "POST" && call.path === "/agenda",
				);
				expect(criacao?.body).toMatchObject({ reminder_interval_minutes: 15 });
			});
		});

		it("@spec:AC-509 desligado envia null e a edição carrega o valor atual", async () => {
			const api = installApiMock({
				"PATCH /agenda/:id": () => envelope(EVENTO),
			});
			renderDialog({
				event: { ...EVENTO, reminder_interval_minutes: 30 },
			});

			const dialog = await screen.findByRole("dialog", {
				name: "Editar evento",
			});
			abrirAba(dialog, "Lembretes");

			const toggle = within(dialog).getByRole("checkbox", {
				name: "Lembrar até concluir",
			});
			expect(toggle).toBeChecked();
			expect(
				within(dialog).getByLabelText("Intervalo do lembrete"),
			).toHaveValue("30");

			fireEvent.click(toggle);
			fireEvent.click(within(dialog).getByRole("button", { name: "Salvar" }));

			await waitFor(() => {
				const edicao = api.calls.find(
					(call) => call.method === "PATCH" && call.path === "/agenda/evt-1",
				);
				expect(edicao?.body).toMatchObject({ reminder_interval_minutes: null });
			});
		});
	});

	describe("Modal de agendamento em abas", () => {
		it("@spec:AC-511 mostra as abas com Agendamento selecionada e os campos agrupados", async () => {
			installApiMock();
			renderDialog({ date: "2099-11-28" });

			const dialog = await screen.findByRole("dialog", { name: "Novo evento" });
			const abas = within(dialog).getAllByRole("tab");

			expect(abas.map((aba) => aba.textContent)).toEqual([
				"Agendamento",
				"Detalhes",
				"Comentários",
				"Equipe",
				"Lembretes",
			]);
			expect(
				within(dialog).getByRole("tab", { name: "Agendamento" }),
			).toHaveAttribute("aria-selected", "true");
			expect(
				within(dialog).getByRole("tabpanel", { name: "Agendamento" }),
			).toBeInTheDocument();

			const painel = within(dialog).getByRole("tabpanel", {
				name: "Agendamento",
			});
			expect(within(painel).getByLabelText("Título")).toBeInTheDocument();
			expect(within(painel).getByLabelText("Data")).toBeInTheDocument();
			expect(within(painel).getByLabelText(/^Início/)).toBeInTheDocument();
			expect(within(painel).getByLabelText("Término")).toBeInTheDocument();
			expect(
				within(painel).getByRole("radio", { name: "Normal" }),
			).toBeInTheDocument();
			expect(
				within(painel).getByRole("radio", { name: "Compromisso" }),
			).toBeInTheDocument();

			abrirAba(dialog, "Detalhes");
			const painelDetalhes = within(dialog).getByRole("tabpanel", {
				name: "Detalhes",
			});
			expect(
				within(painelDetalhes).getByLabelText("Descrição / Observações"),
			).toBeInTheDocument();
			expect(
				within(painelDetalhes).getByLabelText("Endereço (opcional)"),
			).toBeInTheDocument();
			expect(
				within(painelDetalhes).getByLabelText("Link de vídeo (opcional)"),
			).toBeInTheDocument();

			abrirAba(dialog, "Equipe");
			const painelEquipe = within(dialog).getByRole("tabpanel", {
				name: "Equipe",
			});
			expect(
				await within(painelEquipe).findByRole("combobox", {
					name: "Adicionar participante",
				}),
			).toBeInTheDocument();

			abrirAba(dialog, "Lembretes");
			const painelLembretes = within(dialog).getByRole("tabpanel", {
				name: "Lembretes",
			});
			expect(
				within(painelLembretes).getByRole("checkbox", {
					name: "Lembrar até concluir",
				}),
			).toBeInTheDocument();
		});

		it("@spec:AC-512 agenda pessoal não mostra a aba Equipe", async () => {
			installApiMock();
			renderDialog({ date: "2099-11-28", scope: "PERSONAL" });

			const dialog = await screen.findByRole("dialog", { name: "Novo evento" });

			expect(
				within(dialog).getByRole("tab", { name: "Agendamento" }),
			).toBeInTheDocument();
			expect(
				within(dialog).getByRole("tab", { name: "Detalhes" }),
			).toBeInTheDocument();
			expect(
				within(dialog).getByRole("tab", { name: "Comentários" }),
			).toBeInTheDocument();
			expect(
				within(dialog).getByRole("tab", { name: "Lembretes" }),
			).toBeInTheDocument();
			expect(
				within(dialog).queryByRole("tab", { name: "Equipe" }),
			).not.toBeInTheDocument();
		});

		it("@spec:AC-513 erro de validação leva à aba do campo", async () => {
			installApiMock();
			renderDialog({ date: "2099-11-28" });

			const dialog = await screen.findByRole("dialog", { name: "Novo evento" });

			abrirAba(dialog, "Lembretes");
			fireEvent.click(
				within(dialog).getByRole("button", { name: "Criar evento" }),
			);

			expect(
				within(dialog).getByRole("tab", { name: "Agendamento" }),
			).toHaveAttribute("aria-selected", "true");
			expect(
				within(dialog).getByText("Dê um título para o evento."),
			).toBeInTheDocument();

			fireEvent.change(within(dialog).getByLabelText("Título"), {
				target: { value: "Reunião remota" },
			});
			abrirAba(dialog, "Detalhes");
			fireEvent.change(
				within(dialog).getByLabelText("Link de vídeo (opcional)"),
				{
					target: { value: "meet.google.com/sem-protocolo" },
				},
			);
			abrirAba(dialog, "Lembretes");
			fireEvent.click(
				within(dialog).getByRole("button", { name: "Criar evento" }),
			);

			expect(
				within(dialog).getByRole("tab", { name: "Detalhes" }),
			).toHaveAttribute("aria-selected", "true");
			expect(
				within(dialog).getByText(
					"Informe um link de vídeo completo, começando com http:// ou https://.",
				),
			).toBeInTheDocument();
		});

		it("@spec:AC-514 trocar de aba preserva os valores e envia tudo no payload", async () => {
			const api = installApiMock({
				"POST /agenda": () => ({
					status: 201,
					body: { success: true, data: EVENTO },
				}),
			});
			renderDialog({ date: "2099-11-28" });

			const dialog = await screen.findByRole("dialog", { name: "Novo evento" });

			fireEvent.change(within(dialog).getByLabelText("Título"), {
				target: { value: "Planejamento trimestral" },
			});
			abrirAba(dialog, "Detalhes");
			fireEvent.change(
				within(dialog).getByLabelText("Descrição / Observações"),
				{ target: { value: "Revisar metas do trimestre." } },
			);
			fireEvent.change(within(dialog).getByLabelText("Endereço (opcional)"), {
				target: { value: "Sala 4" },
			});

			abrirAba(dialog, "Equipe");
			const select = await within(dialog).findByRole("combobox", {
				name: "Adicionar participante",
			});
			fireEvent.change(select, { target: { value: "user-admin" } });

			abrirAba(dialog, "Lembretes");
			fireEvent.click(
				within(dialog).getByRole("checkbox", { name: "Lembrar até concluir" }),
			);
			fireEvent.change(within(dialog).getByLabelText("Intervalo do lembrete"), {
				target: { value: "5" },
			});

			abrirAba(dialog, "Agendamento");
			expect(within(dialog).getByLabelText("Título")).toHaveValue(
				"Planejamento trimestral",
			);
			fireEvent.click(
				within(dialog).getByRole("button", { name: "Criar evento" }),
			);

			await waitFor(() => {
				const criacao = api.calls.find(
					(call) => call.method === "POST" && call.path === "/agenda",
				);
				expect(criacao?.body).toMatchObject({
					title: "Planejamento trimestral",
					description: "Revisar metas do trimestre.",
					location: "Sala 4",
					participant_ids: ["user-admin"],
					kind: "EVENTO",
					reminder_interval_minutes: 5,
				});
			});
		});

		it("@spec:AC-515 mantém extras fora do formulário e o rodapé visível na edição", async () => {
			installApiMock();
			renderDialog({ event: EVENTO });

			const dialog = await screen.findByRole("dialog", {
				name: "Editar evento",
			});
			abrirAba(dialog, "Detalhes");
			const subtarefas = await within(dialog).findByRole("heading", {
				name: "Subtarefas",
			});

			expect(subtarefas.closest("form")).toBeNull();
			expect(
				within(dialog).getByRole("tab", { name: "Comentários" }),
			).toBeInTheDocument();
			expect(
				within(dialog).getByRole("heading", { name: "Arquivos anexados" }),
			).toBeInTheDocument();
			expect(
				within(dialog).getByRole("button", { name: "Excluir evento" }),
			).toBeInTheDocument();
			expect(
				within(dialog).getByRole("button", { name: "Cancelar" }),
			).toBeInTheDocument();
			expect(
				within(dialog).getByRole("button", { name: "Salvar" }),
			).toBeInTheDocument();
		});

		it("@spec:AC-517 separa comentários da aba Detalhes em evento salvo e novo", async () => {
			installApiMock({
				"GET /agenda/:id/details": () =>
					envelope({
						event: {
							description: "Descrição",
							location: null,
							video_url: null,
						},
						subtasks: [],
						comments: [
							{
								id: "comment-tab-1",
								content: "Conversa em aba própria",
								author_id: SELLER_USER.id,
								author_name: SELLER_USER.name,
								created_at: "2026-12-10T10:00:00.000Z",
								updated_at: "2026-12-10T10:00:00.000Z",
								views: [],
							},
						],
						attachments: [],
					}),
			});
			const saved = renderDialog({ event: EVENTO });
			const dialog = await screen.findByRole("dialog", {
				name: "Editar evento",
			});

			abrirAba(dialog, "Detalhes");
			expect(
				within(dialog).queryByText("Conversa em aba própria"),
			).not.toBeInTheDocument();
			abrirAba(dialog, "Comentários");
			expect(
				await within(dialog).findByText("Conversa em aba própria"),
			).toBeInTheDocument();

			saved.unmount();
			queryClient.clear();
			installApiMock();
			renderDialog({ date: "2099-11-28" });
			const newDialog = await screen.findByRole("dialog", {
				name: "Novo evento",
			});
			abrirAba(newDialog, "Detalhes");
			expect(
				within(newDialog).queryByLabelText("Comentário inicial (opcional)"),
			).not.toBeInTheDocument();
			abrirAba(newDialog, "Comentários");
			expect(
				within(newDialog).getByLabelText("Comentário inicial (opcional)"),
			).toBeInTheDocument();
		});

		it("@spec:AC-521 oculta ações do evento só na aba Comentários de evento salvo", async () => {
			installApiMock();
			const saved = renderDialog({ event: EVENTO });
			const dialog = await screen.findByRole("dialog", {
				name: "Editar evento",
			});

			abrirAba(dialog, "Comentários");
			expect(
				within(dialog).queryByRole("button", { name: "Excluir evento" }),
			).not.toBeInTheDocument();
			expect(
				within(dialog).queryByRole("button", { name: "Cancelar" }),
			).not.toBeInTheDocument();
			expect(
				within(dialog).queryByRole("button", { name: "Salvar" }),
			).not.toBeInTheDocument();
			expect(
				within(dialog).getByRole("button", { name: "Enviar" }),
			).toBeInTheDocument();

			saved.unmount();
			queryClient.clear();
			installApiMock();
			renderDialog({ date: "2099-11-28" });
			const newDialog = await screen.findByRole("dialog", {
				name: "Novo evento",
			});
			abrirAba(newDialog, "Comentários");
			expect(
				within(newDialog).getByRole("button", { name: "Cancelar" }),
			).toBeInTheDocument();
			expect(
				within(newDialog).getByRole("button", { name: "Criar evento" }),
			).toBeInTheDocument();
		});

		it("@spec:AC-516 concentra subtarefas e arquivos na aba Detalhes antes do rodapé", async () => {
			installApiMock();
			renderDialog({ event: EVENTO });

			const dialog = await screen.findByRole("dialog", {
				name: "Editar evento",
			});
			expect(
				within(dialog).queryByRole("heading", { name: "Subtarefas" }),
			).not.toBeInTheDocument();

			abrirAba(dialog, "Lembretes");
			expect(
				within(dialog).queryByRole("heading", { name: "Subtarefas" }),
			).not.toBeInTheDocument();

			abrirAba(dialog, "Detalhes");
			const subtarefas = await within(dialog).findByRole("heading", {
				name: "Subtarefas",
			});
			const salvar = within(dialog).getByRole("button", { name: "Salvar" });

			expect(
				subtarefas.compareDocumentPosition(salvar) &
					Node.DOCUMENT_POSITION_FOLLOWING,
			).toBeTruthy();
		});
	});
});
