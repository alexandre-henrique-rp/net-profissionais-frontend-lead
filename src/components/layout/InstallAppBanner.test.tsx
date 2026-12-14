import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InstallAppBanner } from "#/components/layout/InstallAppBanner";
import { captureInstallPrompt, resetPushState } from "#/lib/push";
import { installApiMock } from "#/test/apiMock";

const ENDPOINT = "https://fcm.googleapis.com/fcm/send/abc123";

/** Assinatura como o navegador entrega. */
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

/** Service worker com um aparelho ainda **sem** assinatura. */
function serviceWorkerFalso() {
	const inscricao = inscricaoFalsa();
	let assinado = false;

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
function navegadorComPush() {
	Object.defineProperty(window, "isSecureContext", {
		value: true,
		configurable: true,
	});
	vi.stubGlobal("PushManager", class PushManager {});
	vi.stubGlobal("Notification", { permission: "default" });
	vi.stubGlobal("matchMedia", () => ({ matches: false }));
	Object.defineProperty(navigator, "serviceWorker", {
		value: serviceWorkerFalso(),
		configurable: true,
	});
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
	it("explica o caminho manual quando o navegador não oferece o botão @spec:AC-351", () => {
		render(<InstallAppBanner />);

		expect(screen.getByText(/menu do navegador/)).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Instalar app" })).toBeNull();
	});

	it("oferece a instalação quando o navegador dispara o evento @spec:AC-351", () => {
		captureInstallPrompt();
		window.dispatchEvent(
			new Event("beforeinstallprompt", { cancelable: true }),
		);

		render(<InstallAppBanner />);

		expect(
			screen.getByRole("button", { name: "Instalar app" }),
		).toBeInTheDocument();
	});

	it("some quando a pessoa dispensa e volta na próxima sessão @spec:AC-351", () => {
		const { container, unmount } = render(<InstallAppBanner />);

		fireEvent.click(screen.getByRole("button", { name: "Agora não" }));

		expect(container).toBeEmptyDOMElement();
		expect(sessionStorage.getItem("np-install-banner-dismissed")).toBe("1");

		// Nova sessão: a dispensa não vale mais.
		sessionStorage.clear();
		unmount();
		render(<InstallAppBanner />);

		expect(screen.getByText(/menu do navegador/)).toBeInTheDocument();
	});

	it("não aparece no app já instalado @spec:AC-351", () => {
		vi.stubGlobal("matchMedia", (query: string) => ({
			matches: query.includes("standalone"),
		}));

		const { container } = render(<InstallAppBanner />);

		expect(container).toBeEmptyDOMElement();
	});
});

describe("atalho para ativar os avisos", () => {
	it("oferece ativar quando o aparelho ainda não tem assinatura @spec:AC-353", async () => {
		navegadorComPush();
		installApiMock();

		render(<InstallAppBanner />);

		expect(
			await screen.findByRole("button", { name: "Ativar avisos" }),
		).toBeInTheDocument();
	});

	it("registra o aparelho ao tocar em ativar avisos @spec:AC-353", async () => {
		navegadorComPush();
		const api = installApiMock();

		render(<InstallAppBanner />);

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
});
