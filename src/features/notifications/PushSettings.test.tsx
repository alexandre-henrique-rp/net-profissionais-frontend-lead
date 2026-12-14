import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PushSettings } from "#/features/notifications/PushSettings";
import { resetPushState } from "#/lib/push";
import { queryClient } from "#/lib/query-client";
import { envelope, installApiMock } from "#/test/apiMock";

const IPHONE =
	"Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15";
const ANDROID = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36";
const ENDPOINT = "https://fcm.googleapis.com/fcm/send/abc123";

function inscricaoFalsa() {
	return {
		endpoint: ENDPOINT,
		toJSON: () => ({
			endpoint: ENDPOINT,
			keys: { p256dh: "p256dh", auth: "auth" },
		}),
		unsubscribe: vi.fn().mockResolvedValue(true),
	};
}

function serviceWorkerFalso(jaAssinado = true) {
	const inscricao = inscricaoFalsa();
	let assinado = jaAssinado;

	const registration = {
		pushManager: {
			subscribe: vi.fn(async () => {
				assinado = true;
				return inscricao;
			}),
			getSubscription: vi.fn(async () => (assinado ? inscricao : null)),
		},
	};

	return {
		register: vi.fn().mockResolvedValue(registration),
		ready: Promise.resolve(registration),
		getRegistration: vi.fn().mockResolvedValue(registration),
		inscricao,
	};
}

/** Monta o navegador do teste: o que o jsdom não traz. */
function ambiente(opcoes: {
	userAgent?: string;
	standalone?: boolean;
	permission?: string;
	jaAssinado?: boolean;
}) {
	Object.defineProperty(navigator, "userAgent", {
		value: opcoes.userAgent ?? ANDROID,
		configurable: true,
	});
	Object.defineProperty(window, "isSecureContext", {
		value: true,
		configurable: true,
	});
	vi.stubGlobal("PushManager", class PushManager {});
	vi.stubGlobal("Notification", { permission: opcoes.permission ?? "granted" });
	vi.stubGlobal("matchMedia", (query: string) => ({
		matches: query.includes("standalone") && Boolean(opcoes.standalone),
	}));
	Object.defineProperty(navigator, "serviceWorker", {
		value: serviceWorkerFalso(opcoes.jaAssinado ?? true),
		configurable: true,
	});
}

function renderizar() {
	return render(
		<QueryClientProvider client={queryClient}>
			<PushSettings />
		</QueryClientProvider>,
	);
}

afterEach(() => {
	vi.unstubAllGlobals();
	Reflect.deleteProperty(navigator, "serviceWorker");
	resetPushState();
});

describe("notificações no aparelho", () => {
	it("avisa que o servidor não tem chave de envio e não oferece o botão @spec:AC-331", async () => {
		ambiente({});
		installApiMock({
			"GET /push/vapid-public-key": () =>
				envelope({ public_key: null, enabled: false }),
		});

		renderizar();

		expect(
			await screen.findByText(/não está configurado neste servidor/i),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Ativar neste aparelho" }),
		).toBeNull();
	});

	it("explica a Tela de Início no iPhone e não oferece o botão @spec:AC-332", async () => {
		ambiente({ userAgent: IPHONE, standalone: false });
		installApiMock();

		renderizar();

		expect(
			await screen.findByText(/Adicionar à Tela de Início/i),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Ativar neste aparelho" }),
		).toBeNull();
	});

	it("registra o aparelho ao clicar em ativar @spec:AC-327", async () => {
		ambiente({ jaAssinado: false });
		const api = installApiMock();

		renderizar();

		fireEvent.click(
			await screen.findByRole("button", { name: "Ativar neste aparelho" }),
		);

		await waitFor(() => {
			expect(
				api.calls.some(
					(item) =>
						item.method === "POST" && item.path === "/push/subscriptions",
				),
			).toBe(true);
		});
		expect(await screen.findByText(/Aparelho registrado/)).toBeInTheDocument();
		expect(
			await screen.findByRole("button", { name: "Desativar neste aparelho" }),
		).toBeInTheDocument();
	});

	it("remove o aparelho ao clicar em desativar @spec:AC-330", async () => {
		ambiente({});
		const api = installApiMock();

		renderizar();

		fireEvent.click(
			await screen.findByRole("button", { name: "Desativar neste aparelho" }),
		);

		await waitFor(() => {
			expect(
				api.calls.some(
					(item) =>
						item.method === "DELETE" &&
						item.path === "/push/subscriptions/push-1",
				),
			).toBe(true);
		});
		expect(await screen.findByText("Aparelho removido.")).toBeInTheDocument();
	});

	it("mostra o aviso de teste enviado e a última entrega @spec:AC-333", async () => {
		ambiente({});
		installApiMock();

		renderizar();

		fireEvent.click(
			await screen.findByRole("button", { name: "Testar notificação" }),
		);

		expect(
			await screen.findByText(/Aviso de teste enviado/),
		).toBeInTheDocument();
		expect(screen.getByText(/Último envio: entregue/)).toBeInTheDocument();
	});

	it("mostra a falha devolvida pelo serviço de push @spec:AC-333", async () => {
		ambiente({});
		installApiMock({
			"POST /push/test": () =>
				envelope([
					{
						subscription_id: "push-1",
						endpoint_host: "fcm.googleapis.com",
						status: "FAILED",
						http_status: 403,
						error_message: "BadJwtToken",
					},
				]),
		});

		renderizar();

		fireEvent.click(
			await screen.findByRole("button", { name: "Testar notificação" }),
		);

		expect(
			await screen.findByText(/Falha no envio: BadJwtToken/),
		).toBeInTheDocument();
	});
});
