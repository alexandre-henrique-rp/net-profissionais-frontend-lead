import { QueryClientProvider } from "@tanstack/react-query";
import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AgendaEventDialog } from "#/features/agenda/AgendaEventDialog";
import type { AgendaEvent } from "#/features/agenda/api";
import { queryClient } from "#/lib/query-client";
import { installApiMock } from "#/test/apiMock";

const EVENTO: AgendaEvent = {
	id: "evt-1",
	title: "Reunião com Solar Villa",
	description: null,
	location: null,
	video_url: "https://meet.google.com/abc-defg-hij",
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

function renderDialog(
	props: Partial<React.ComponentProps<typeof AgendaEventDialog>> = {},
) {
	return render(
		<QueryClientProvider client={queryClient}>
			<AgendaEventDialog
				open
				event={null}
				date="2026-11-28"
				onClose={() => {}}
				{...props}
			/>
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

		expect(
			await within(dialog).findByText(/Lead vinculado:/),
		).toHaveTextContent("Solar Villa Comércio");

		fireEvent.change(within(dialog).getByLabelText("Título"), {
			target: { value: "Reunião de fechamento" },
		});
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
			within(dialog).getByRole("button", { name: "Excluir evento" }),
		).toBeInTheDocument();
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

	it("@spec:AC-297 envia admins fixos e os participantes escolhidos", async () => {
		const api = installApiMock({
			"POST /agenda": () => ({
				status: 201,
				body: { success: true, data: EVENTO },
			}),
		});
		renderDialog();

		const dialog = await screen.findByRole("dialog", { name: "Novo evento" });
		const admin = await within(dialog).findByRole("checkbox", {
			name: /Alexandre Henrique · Administrador · automático/i,
		});
		expect(admin).toBeChecked();
		expect(admin).toBeDisabled();

		const vendedor = within(dialog).getByRole("checkbox", {
			name: /Ana Vendedora · Vendedor/i,
		});
		fireEvent.click(vendedor);
		fireEvent.change(within(dialog).getByLabelText("Título"), {
			target: { value: "Reunião com o time" },
		});
		fireEvent.click(
			within(dialog).getByRole("button", { name: "Criar evento" }),
		);

		await waitFor(() => {
			const criacao = api.calls.find(
				(call) => call.method === "POST" && call.path === "/agenda",
			);
			expect(criacao?.body).toMatchObject({
				participant_ids: ["user-admin", "user-seller"],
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
		await within(dialog).findByRole("checkbox", {
			name: /Alexandre Henrique · Administrador · automático/i,
		});
		fireEvent.change(within(dialog).getByLabelText("Título"), {
			target: { value: "Reunião por vídeo" },
		});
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

	it("evento novo nasce com 30 minutos e o término acompanha o início", async () => {
		installApiMock();
		renderDialog();

		const dialog = await screen.findByRole("dialog", { name: "Novo evento" });
		expect(within(dialog).getByLabelText(/^Início/)).toHaveValue("09:00");
		expect(within(dialog).getByLabelText("Término")).toHaveValue("09:30");

		fireEvent.change(within(dialog).getByLabelText(/^Início/), {
			target: { value: "14:00" },
		});

		expect(within(dialog).getByLabelText("Término")).toHaveValue("14:30");
	});

	it("reunião que já terminou abre só os dados essenciais, sem editar", async () => {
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
});
