import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { queryClient } from "./query-client";
import {
	realtimeStatus,
	startRealtime,
	stopRealtime,
	subscribeRealtime,
} from "./realtime";

/**
 * `EventSource` falso.
 *
 * O jsdom não implementa SSE — o dublê deixa o teste mandar `open` e `error`
 * na mão e observar o que o cliente faz.
 */
class FakeEventSource {
	static instancias: FakeEventSource[] = [];

	onopen: (() => void) | null = null;
	onerror: (() => void) | null = null;
	readonly url: string;
	readonly withCredentials: boolean;
	fechado = false;
	private readonly ouvintes = new Map<
		string,
		((evento: MessageEvent) => void)[]
	>();

	constructor(url: string, init?: EventSourceInit) {
		this.url = url;
		this.withCredentials = init?.withCredentials ?? false;
		FakeEventSource.instancias.push(this);
	}

	addEventListener(tipo: string, ouvinte: (evento: MessageEvent) => void) {
		const lista = this.ouvintes.get(tipo) ?? [];

		lista.push(ouvinte);
		this.ouvintes.set(tipo, lista);
	}

	close() {
		this.fechado = true;
	}

	/** Dispara um evento como se o servidor tivesse enviado. */
	emitir(tipo: string, payload: unknown) {
		const evento = new MessageEvent(tipo, {
			data: JSON.stringify(payload),
		});

		for (const ouvinte of this.ouvintes.get(tipo) ?? []) {
			ouvinte(evento);
		}
	}
}

describe("cliente de tempo real", () => {
	beforeEach(() => {
		FakeEventSource.instancias = [];
		vi.stubGlobal("EventSource", FakeEventSource);
	});

	afterEach(() => {
		stopRealtime();
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it("abre o fluxo com o cookie da sessão @spec:AC-273", () => {
		startRealtime();

		const fonte = FakeEventSource.instancias[0];

		expect(fonte.url).toContain("/events");
		expect(fonte.withCredentials).toBe(true);
	});

	it("entrega o evento para quem assinou @spec:AC-273", () => {
		startRealtime();

		const recebidos: unknown[] = [];
		subscribeRealtime("notification", (payload) => recebidos.push(payload));

		FakeEventSource.instancias[0].emitir("notification", { id: "ntf-1" });

		expect(recebidos).toEqual([{ id: "ntf-1" }]);
	});

	it("avisa que a atualização ao vivo está pausada quando o fluxo cai @spec:AC-289", () => {
		startRealtime();

		FakeEventSource.instancias[0].onopen?.();
		expect(realtimeStatus()).toBe("ao-vivo");

		FakeEventSource.instancias[0].onerror?.();
		expect(realtimeStatus()).toBe("alternativo");
	});

	it("mantém os dados chegando pelo caminho alternativo @spec:AC-289", () => {
		vi.useFakeTimers();

		const invalida = vi.spyOn(queryClient, "invalidateQueries");

		startRealtime();
		FakeEventSource.instancias[0].onerror?.();

		vi.advanceTimersByTime(30_000);

		expect(invalida).toHaveBeenCalled();
	});

	it("reconecta o SSE e revalida agenda e tarefas ao voltar para primeiro plano", () => {
		const invalida = vi.spyOn(queryClient, "invalidateQueries");
		startRealtime();

		const primeira = FakeEventSource.instancias[0];
		primeira.onerror?.();

		Object.defineProperty(document, "visibilityState", {
			configurable: true,
			value: "visible",
		});
		document.dispatchEvent(new Event("visibilitychange"));

		expect(FakeEventSource.instancias.length).toBeGreaterThanOrEqual(2);
		expect(invalida).toHaveBeenCalledWith({ queryKey: ["agenda"] });
		expect(invalida).toHaveBeenCalledWith({ queryKey: ["tasks"] });
	});

	it("invalida notificações ao reconectar após queda", () => {
		vi.useFakeTimers();
		const invalida = vi.spyOn(queryClient, "invalidateQueries");
		startRealtime();

		FakeEventSource.instancias[0].onerror?.();
		expect(realtimeStatus()).toBe("alternativo");

		vi.advanceTimersByTime(1_000);
		expect(FakeEventSource.instancias.length).toBeGreaterThanOrEqual(2);

		FakeEventSource.instancias[1].onopen?.();
		expect(realtimeStatus()).toBe("ao-vivo");
		expect(invalida).toHaveBeenCalledWith({ queryKey: ["notifications"] });
	});
});
