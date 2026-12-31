import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stopRealtime } from "#/lib/realtime";
import { envelope, installApiMock } from "#/test/apiMock";
import { renderRoute } from "#/test/renderRoute";

/**
 * `EventSource` falso — o jsdom não implementa SSE e o sino precisa do
 * **status** da conexão e da entrega de eventos para reagir ao tempo real.
 */
class FakeEventSource {
	static instancias: FakeEventSource[] = [];

	onopen: (() => void) | null = null;
	onerror: (() => void) | null = null;
	private readonly ouvintes = new Map<
		string,
		((evento: MessageEvent) => void)[]
	>();

	constructor() {
		FakeEventSource.instancias.push(this);
	}

	addEventListener(tipo: string, ouvinte: (evento: MessageEvent) => void) {
		const lista = this.ouvintes.get(tipo) ?? [];
		lista.push(ouvinte);
		this.ouvintes.set(tipo, lista);
	}

	close() {}

	emitir(tipo: string, payload: unknown) {
		const evento = new MessageEvent(tipo, {
			data: JSON.stringify(payload),
		});
		for (const ouvinte of this.ouvintes.get(tipo) ?? []) {
			ouvinte(evento);
		}
	}
}

describe("sino de alertas", () => {
	beforeEach(() => {
		FakeEventSource.instancias = [];
	});

	afterEach(() => {
		stopRealtime();
		vi.useRealTimers();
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

	it("com SSE ao vivo, não dispara polling periódico em /notifications/unread-count", async () => {
		vi.stubGlobal("EventSource", FakeEventSource);
		vi.useFakeTimers({ shouldAdvanceTime: true });
		const api = installApiMock();
		const { container } = renderRoute("/leads-pool");

		await waitFor(() => {
			expect(FakeEventSource.instancias.length).toBeGreaterThan(0);
			expect(container.querySelector("[aria-live='polite']")?.textContent).toBe(
				"3 notificações não lidas",
			);
		});

		FakeEventSource.instancias[0].onopen?.();

		const chamadasIniciais = api.calls.filter(
			(registro) =>
				registro.method === "GET" &&
				registro.path === "/notifications/unread-count",
		).length;
		expect(chamadasIniciais).toBe(1);

		await vi.advanceTimersByTimeAsync(120_000);

		const chamadasAposEspera = api.calls.filter(
			(registro) =>
				registro.method === "GET" &&
				registro.path === "/notifications/unread-count",
		).length;
		expect(chamadasAposEspera).toBe(1);
	});

	it("atualiza o contador em tempo real ao receber evento SSE notification", async () => {
		vi.stubGlobal("EventSource", FakeEventSource);
		let contagem = 3;
		installApiMock({
			"GET /notifications/unread-count": () => envelope(contagem),
		});
		const { container } = renderRoute("/leads-pool");

		await waitFor(() => {
			expect(FakeEventSource.instancias.length).toBeGreaterThan(0);
			expect(container.querySelector("[aria-live='polite']")?.textContent).toBe(
				"3 notificações não lidas",
			);
		});

		FakeEventSource.instancias[0].onopen?.();
		contagem = 4;
		FakeEventSource.instancias[0].emitir("notification", { id: "ntf-novo" });

		await waitFor(() => {
			expect(container.querySelector("[aria-live='polite']")?.textContent).toBe(
				"4 notificações não lidas",
			);
		});
	});

	it("não faz retry em erro 401 no contador de não lidas", async () => {
		vi.stubGlobal("EventSource", FakeEventSource);
		const api = installApiMock({
			"GET /notifications/unread-count": () => ({
				status: 401,
				body: {
					success: false,
					error: {
						code: "UNAUTHORIZED",
						message: "Sessão expirada.",
						timestamp: "2026-10-26T12:00:00.000Z",
						path: "/api/v1/notifications/unread-count",
					},
				},
			}),
		});
		renderRoute("/leads-pool");

		await waitFor(() => {
			expect(
				api.calls.some(
					(registro) =>
						registro.method === "GET" &&
						registro.path === "/notifications/unread-count",
				),
			).toBe(true);
		});

		// Aguarda um ciclo para garantir que o TanStack Query não repete em 401.
		await new Promise((resolve) => setTimeout(resolve, 150));

		const chamadas = api.calls.filter(
			(registro) =>
				registro.method === "GET" &&
				registro.path === "/notifications/unread-count",
		).length;
		expect(chamadas).toBe(1);
	});
});
