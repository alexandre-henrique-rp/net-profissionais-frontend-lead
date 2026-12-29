import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mockSession, sessionQueryKey } from "#/lib/session";
import { envelope, installApiMock } from "#/test/apiMock";
import { ProfileDialog } from "./ProfileDialog";

const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;

afterEach(() => {
	URL.createObjectURL = originalCreateObjectURL;
	URL.revokeObjectURL = originalRevokeObjectURL;
});

function renderProfileDialog(avatarUrl: string | null = null) {
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	const session = { ...mockSession, avatarUrl };
	client.setQueryData(sessionQueryKey, session);

	return render(
		<QueryClientProvider client={client}>
			<ProfileDialog open session={session} onClose={() => {}} />
		</QueryClientProvider>,
	);
}

describe("ProfileDialog", () => {
	it("permite selecionar e salvar nova foto de perfil", async () => {
		URL.createObjectURL = vi.fn(() => "blob:preview-avatar");
		URL.revokeObjectURL = vi.fn();

		const api = installApiMock({
			"PUT /auth/me/avatar": () =>
				envelope({ avatar_url: "/users/u1/avatar?v=999" }),
		});

		renderProfileDialog(null);

		const input = screen.getByLabelText("Selecionar foto de perfil");
		const file = new File(["pngbytes"], "perfil.png", { type: "image/png" });
		fireEvent.change(input, { target: { files: [file] } });

		const saveBtn = await screen.findByRole("button", { name: "Salvar foto" });
		fireEvent.click(saveBtn);

		await waitFor(() =>
			expect(
				api.calls.some(
					(call) => call.method === "PUT" && call.path === "/auth/me/avatar",
				),
			).toBe(true),
		);
		expect(
			await screen.findByText("Foto de perfil atualizada."),
		).toBeInTheDocument();
	});

	it("aceita selecionar imagem maior que 2 MB sem erro", async () => {
		URL.createObjectURL = vi.fn(() => "blob:preview-large-avatar");
		URL.revokeObjectURL = vi.fn();
		installApiMock();

		renderProfileDialog(null);

		const input = screen.getByLabelText("Selecionar foto de perfil");
		const file = new File(["pngbytes"], "perfil-grande.png", {
			type: "image/png",
		});
		Object.defineProperty(file, "size", { value: 5 * 1024 * 1024 });
		fireEvent.change(input, { target: { files: [file] } });

		expect(screen.queryByRole("alert")).not.toBeInTheDocument();
		expect(
			await screen.findByRole("button", { name: "Salvar foto" }),
		).toBeEnabled();
	});

	it("permite remover a foto de perfil existente", async () => {
		const api = installApiMock({
			"DELETE /auth/me/avatar": () => envelope({ avatar_url: null }),
		});

		renderProfileDialog("/users/u1/avatar?v=123");

		fireEvent.click(screen.getByRole("button", { name: "Remover foto" }));

		await waitFor(() =>
			expect(
				api.calls.some(
					(call) => call.method === "DELETE" && call.path === "/auth/me/avatar",
				),
			).toBe(true),
		);
		expect(
			await screen.findByText(/Foto removida\. Suas iniciais voltaram/),
		).toBeInTheDocument();
	});
});
