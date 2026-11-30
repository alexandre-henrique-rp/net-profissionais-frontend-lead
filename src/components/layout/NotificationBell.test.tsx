import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { installApiMock } from "#/test/apiMock";
import { renderRoute } from "#/test/renderRoute";

/**
 * `EventSource` falso — o jsdom não implementa SSE e o sino só precisa do
 * **status** da conexão para avisar que a atualização ao vivo está pausada.
 */
class FakeEventSource {
	static instancias: FakeEventSource[] = [];

	onopen: (() => void) | null = null;
	onerror: (() => void) | null = null;

	constructor() {
		FakeEventSource.instancias.push(this);
	}

	addEventListener() {}

	close() {}
}

describe("sino de alertas", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("@spec:AC-288 anuncia o número de notificações não lidas", async () => {
		installApiMock();
		const { container } = renderRoute("/leads-pool");

		// O leitor de tela ouve a frase — nunca o número solto.
		await waitFor(() => {
			expect(container.querySelector("[aria-live='polite']")?.textContent).toBe(
				"3 notificações não lidas",
			);
		});
	});

	it("@spec:AC-272 abre a central e marca todas como lidas", async () => {
		const api = installApiMock();
		renderRoute("/leads-pool");

		fireEvent.click(
			await screen.findByRole("button", { name: /Notificações/ }),
		);

		expect(await screen.findByText("Notificações")).toBeInTheDocument();
		expect(screen.getByText("Reunião em 30 minutos")).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "Marcar todas" }));

		await waitFor(() => {
			const chamada = api.calls.find(
				(registro) =>
					registro.method === "POST" &&
					registro.path === "/notifications/read-all",
			);
			expect(chamada).toBeDefined();
		});
	});

	it("@spec:AC-289 avisa que a atualização ao vivo está pausada", async () => {
		vi.stubGlobal("EventSource", FakeEventSource);
		installApiMock();
		renderRoute("/leads-pool");

		// O fluxo cai assim que a casca abre.
		await waitFor(() => {
			expect(FakeEventSource.instancias.length).toBeGreaterThan(0);
		});
		FakeEventSource.instancias[0].onerror?.();

		fireEvent.click(
			await screen.findByRole("button", { name: /Notificações/ }),
		);

		expect(
			await screen.findByText("Atualização ao vivo pausada"),
		).toBeInTheDocument();
	});
});
