import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InstallAppBanner } from "#/components/layout/InstallAppBanner";
import { captureInstallPrompt, resetPushState } from "#/lib/push";
import { queryClient } from "#/lib/query-client";
import { envelope, installApiMock } from "#/test/apiMock";

const ENDPOINT = "https://fcm.googleapis.com/fcm/send/abc123";
const OUTRO_ENDPOINT = "https://fcm.googleapis.com/fcm/send/outro";

/** Assinatura como o navegador entrega. */
function inscricaoFalsa(endpoint = ENDPOINT) {
	return {
		endpoint,
		toJSON: () => ({
			endpoint,
			keys: { p256dh: "p256dh", auth: "auth" },
		}),
		unsubscribe: vi.fn().mockResolvedValue(true),
	};
}

/** Service worker com um aparelho ainda **sem** assinatura. */
function serviceWorkerFalso(jaAssinado = false) {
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
	};
}

/** Navegador com push disponível (o que o jsdom não traz). */
function navegadorComPush(jaAssinado = false) {
	Object.defineProperty(window, "isSecureContext", {
		value: true,
		configurable: true,
	});
	vi.stubGlobal("PushManager", class PushManager {});
	vi.stubGlobal("Notification", { permission: "default" });
	vi.stubGlobal("matchMedia", () => ({ matches: false }));
	Object.defineProperty(navigator, "serviceWorker", {
		value: serviceWorkerFalso(jaAssinado),
		configurable: true,
	});
}

function renderizar() {
	return render(
		<QueryClientProvider client={queryClient}>
			<InstallAppBanner />
		</QueryClientProvider>,
	);
}

beforeEach(() => {
	sessionStorage.clear();
});

afterEach(() => {
	vi.unstubAllGlobals();
	Reflect.deleteProperty(navigator, "serviceWorker");
	resetPushState();
});

describe("faixa de instalação do app", () => {
	it("explica o caminho manual quando o navegador não oferece o botão @spec:AC-351", async () => {
		renderizar();

		expect(await screen.findByText(/menu do navegador/)).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Instalar app" })).toBeNull();
	});

	it("oferece a instalação quando o navegador dispara o evento @spec:AC-351", async () => {
		captureInstallPrompt();
		window.dispatchEvent(
			new Event("beforeinstallprompt", { cancelable: true }),
		);

		renderizar();

		expect(
			await screen.findByRole("button", { name: "Instalar app" }),
		).toBeInTheDocument();
	});

	it("some quando a pessoa dispensa e volta na próxima sessão @spec:AC-351", async () => {
		const { container, unmount } = renderizar();

		fireEvent.click(await screen.findByRole("button", { name: "Agora não" }));

		expect(container).toBeEmptyDOMElement();
		expect(sessionStorage.getItem("np-install-banner-dismissed")).toBe("1");

		// Nova sessão: a dispensa não vale mais.
		sessionStorage.clear();
		unmount();
		renderizar();

		expect(await screen.findByText(/menu do navegador/)).toBeInTheDocument();
	});

	it("não aparece no app já instalado @spec:AC-351", async () => {
		vi.stubGlobal("matchMedia", (query: string) => ({
			matches: query.includes("standalone"),
		}));

		const { container } = renderizar();

		await waitFor(() => expect(container).toBeEmptyDOMElement());
	});
});

describe("atalho para ativar os avisos", () => {
	it("oferece ativar quando o aparelho ainda não tem assinatura @spec:AC-353", async () => {
		navegadorComPush(false);
		installApiMock();

		renderizar();

		expect(
			await screen.findByRole("button", { name: "Ativar avisos" }),
		).toBeInTheDocument();
	});

	it("registra o aparelho ao tocar em ativar avisos @spec:AC-353", async () => {
		navegadorComPush(false);
		const api = installApiMock();

		renderizar();

		const botao = await screen.findByRole("button", { name: "Ativar avisos" });

		await waitFor(() => expect(botao).toBeEnabled());
		fireEvent.click(botao);

		await waitFor(() => {
			expect(
				api.calls.some(
					(item) =>
						item.method === "POST" && item.path === "/push/subscriptions",
				),
			).toBe(true);
		});

		expect(await screen.findByText(/Aparelho registrado/)).toBeInTheDocument();
	});

	it("oferece ativar de novo quando o servidor descartou o aparelho @spec:AC-355", async () => {
		navegadorComPush(true);
		installApiMock({
			"GET /push/subscriptions": () =>
				envelope([
					{
						id: "push-1",
						endpoint: OUTRO_ENDPOINT,
						platform: "android",
						user_agent: null,
						created_at: "2026-12-14T10:00:00.000Z",
						last_delivery: null,
					},
				]),
		});

		renderizar();

		expect(
			await screen.findByRole("button", { name: "Ativar avisos" }),
		).toBeInTheDocument();
	});
});
