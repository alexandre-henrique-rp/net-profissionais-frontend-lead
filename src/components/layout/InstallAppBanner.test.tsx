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
function navegadorComPush(jaAssinado = false, permissao = "default") {
	Object.defineProperty(window, "isSecureContext", {
		value: true,
		configurable: true,
	});
	vi.stubGlobal("PushManager", class PushManager {});
	vi.stubGlobal("Notification", { permission: permissao });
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
	localStorage.clear();
});

afterEach(() => {
	vi.unstubAllGlobals();
	Reflect.deleteProperty(navigator, "serviceWorker");
	Reflect.deleteProperty(navigator, "brave");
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

	it("some quando a pessoa dispensa e não volta nas próximas sessões @spec:AC-351", async () => {
		const { container, unmount } = renderizar();

		fireEvent.click(await screen.findByRole("button", { name: "Agora não" }));

		expect(container).toBeEmptyDOMElement();
		expect(localStorage.getItem("np-install-banner-dismissed")).toBe("1");

		// Nova sessão no mesmo navegador: a dispensa continua valendo.
		sessionStorage.clear();
		unmount();
		const recarregado = renderizar();

		await waitFor(() => expect(recarregado.container).toBeEmptyDOMElement());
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
		expect(
			screen.queryByRole("button", { name: "Ativar avisos" }),
		).not.toBeInTheDocument();
	});

	it("não volta a oferecer ativar depois de registrar o aparelho @spec:AC-353", async () => {
		navegadorComPush(false);
		installApiMock();

		const primeira = renderizar();
		const botao = await screen.findByRole("button", { name: "Ativar avisos" });
		await waitFor(() => expect(botao).toBeEnabled());
		fireEvent.click(botao);
		await screen.findByText(/Aparelho registrado/);
		primeira.unmount();

		renderizar();

		await waitFor(() => {
			expect(
				screen.queryByRole("button", { name: "Ativar avisos" }),
			).not.toBeInTheDocument();
		});
	});

	it("não oferece ativar quando a permissão do navegador está negada @spec:AC-353", async () => {
		navegadorComPush(false, "denied");
		installApiMock();

		renderizar();

		await waitFor(() => {
			expect(
				screen.queryByRole("button", { name: "Ativar avisos" }),
			).not.toBeInTheDocument();
		});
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

	it("permite fechar a mensagem de aviso exibida no banner", async () => {
		navegadorComPush(false);
		installApiMock();

		renderizar();

		const botao = await screen.findByRole("button", { name: "Ativar avisos" });
		await waitFor(() => expect(botao).toBeEnabled());
		fireEvent.click(botao);

		expect(await screen.findByText(/Aparelho registrado/)).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Fechar aviso" }));
		expect(screen.queryByText(/Aparelho registrado/)).not.toBeInTheDocument();
	});

	it("exibe instrução amigável em português quando o Brave recusa o serviço push", async () => {
		navegadorComPush(false);
		Object.defineProperty(navigator, "brave", {
			value: {},
			configurable: true,
		});
		const erroBrave = new Error("Registration failed - push service error");
		erroBrave.name = "AbortError";
		const sw = navigator.serviceWorker as unknown as {
			ready: Promise<{
				pushManager: { subscribe: ReturnType<typeof vi.fn> };
			}>;
		};
		const reg = await sw.ready;
		reg.pushManager.subscribe.mockRejectedValueOnce(erroBrave);

		installApiMock();
		renderizar();

		const botao = await screen.findByRole("button", { name: "Ativar avisos" });
		await waitFor(() => expect(botao).toBeEnabled());
		fireEvent.click(botao);

		expect(
			await screen.findByText(/brave:\/\/settings\/privacy/i),
		).toBeInTheDocument();
		expect(
			screen.getByText(/Usar serviços do Google para mensagens push/i),
		).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "Fechar aviso" }));
		expect(
			screen.queryByText(/brave:\/\/settings\/privacy/i),
		).not.toBeInTheDocument();
	});
});
