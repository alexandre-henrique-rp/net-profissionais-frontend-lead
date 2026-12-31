import { afterEach, describe, expect, it, vi } from "vitest";
import {
	canInstallApp,
	captureInstallPrompt,
	describePushSupport,
	formatPushActivationError,
	hideManifest,
	initPush,
	preparePush,
	resetPushState,
	showManifest,
	subscribePush,
	syncAppBadge,
	syncPushSubscription,
	unsubscribePush,
} from "#/lib/push";
import { envelope, installApiMock } from "#/test/apiMock";

const IPHONE =
	"Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15";
const ANDROID = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36";
const ENDPOINT = "https://fcm.googleapis.com/fcm/send/abc123";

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

/** Registro do service worker com o `pushManager`. */
function registroFalso(inscricao: ReturnType<typeof inscricaoFalsa>) {
	return {
		pushManager: {
			subscribe: vi.fn().mockResolvedValue(inscricao),
			getSubscription: vi.fn().mockResolvedValue(inscricao),
		},
	};
}

function serviceWorkerFalso(registration: ReturnType<typeof registroFalso>) {
	return {
		register: vi.fn().mockResolvedValue(registration),
		ready: Promise.resolve(registration),
		getRegistration: vi.fn().mockResolvedValue(registration),
	};
}

/** Monta o navegador do teste: o que o jsdom não traz. */
function ambiente(opcoes: {
	userAgent?: string;
	standalone?: boolean;
	permission?: string;
	serviceWorker?: ReturnType<typeof serviceWorkerFalso>;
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
	vi.stubGlobal("Notification", { permission: opcoes.permission ?? "default" });
	vi.stubGlobal("matchMedia", (query: string) => ({
		matches: query.includes("standalone") && Boolean(opcoes.standalone),
	}));

	if (opcoes.serviceWorker) {
		Object.defineProperty(navigator, "serviceWorker", {
			value: opcoes.serviceWorker,
			configurable: true,
		});
	}
}

afterEach(() => {
	vi.unstubAllGlobals();
	Reflect.deleteProperty(navigator, "serviceWorker");
	Reflect.deleteProperty(navigator, "brave");
	resetPushState();
});

describe("suporte a aviso no aparelho", () => {
	it("pede a Tela de Início no iPhone fora do app instalado @spec:AC-332", () => {
		ambiente({ userAgent: IPHONE, standalone: false });

		const suporte = describePushSupport();

		expect(suporte.ios).toBe(true);
		expect(suporte.needsHomeScreenInstall).toBe(true);
		expect(suporte.supported).toBe(false);
	});

	it("libera o push no iPhone já instalado na Tela de Início @spec:AC-332", () => {
		ambiente({
			userAgent: IPHONE,
			standalone: true,
			serviceWorker: serviceWorkerFalso(registroFalso(inscricaoFalsa())),
		});

		const suporte = describePushSupport();

		expect(suporte.needsHomeScreenInstall).toBe(false);
		expect(suporte.supported).toBe(true);
	});

	it("não prepara nada quando o servidor está sem chave de envio @spec:AC-331", async () => {
		ambiente({
			serviceWorker: serviceWorkerFalso(registroFalso(inscricaoFalsa())),
		});
		installApiMock({
			"GET /push/vapid-public-key": () =>
				envelope({ public_key: null, enabled: false }),
		});

		expect(await preparePush()).toBe(false);
		await expect(subscribePush()).rejects.toThrow(/preparePush/);
	});
});

describe("assinar e desativar o aparelho", () => {
	it("assina o aparelho e registra no servidor @spec:AC-327", async () => {
		const inscricao = inscricaoFalsa();
		const registration = registroFalso(inscricao);
		ambiente({ serviceWorker: serviceWorkerFalso(registration) });
		const api = installApiMock();

		expect(await preparePush()).toBe(true);
		await subscribePush();

		expect(registration.pushManager.subscribe).toHaveBeenCalledWith(
			expect.objectContaining({ userVisibleOnly: true }),
		);

		const chamada = api.calls.find(
			(item) => item.method === "POST" && item.path === "/push/subscriptions",
		);

		expect(chamada?.body).toMatchObject({
			endpoint: ENDPOINT,
			keys: { p256dh: "p256dh", auth: "auth" },
			platform: "android",
		});
	});

	it("cancela a assinatura e remove o aparelho do servidor @spec:AC-330", async () => {
		const inscricao = inscricaoFalsa();
		ambiente({
			permission: "granted",
			serviceWorker: serviceWorkerFalso(registroFalso(inscricao)),
		});
		const api = installApiMock();

		await unsubscribePush();

		expect(inscricao.unsubscribe).toHaveBeenCalled();
		expect(
			api.calls.some(
				(item) =>
					item.method === "DELETE" &&
					item.path === "/push/subscriptions/push-1",
			),
		).toBe(true);
	});
});

describe("sincronização na abertura do app", () => {
	it("registra de novo a assinatura que o servidor não conhece @spec:AC-334", async () => {
		ambiente({
			permission: "granted",
			serviceWorker: serviceWorkerFalso(registroFalso(inscricaoFalsa())),
		});
		const api = installApiMock();

		await syncPushSubscription();

		expect(
			api.calls.some(
				(item) => item.method === "POST" && item.path === "/push/subscriptions",
			),
		).toBe(true);
	});

	it("não faz nada sem permissão concedida @spec:AC-334", async () => {
		ambiente({
			permission: "default",
			serviceWorker: serviceWorkerFalso(registroFalso(inscricaoFalsa())),
		});
		const api = installApiMock();

		await syncPushSubscription();

		expect(api.calls.some((item) => item.path.startsWith("/push/"))).toBe(
			false,
		);
	});

	it("assina sozinho quando a permissão já foi concedida @spec:AC-354", async () => {
		const inscricao = inscricaoFalsa();
		const registration = {
			pushManager: {
				subscribe: vi.fn().mockResolvedValue(inscricao),
				getSubscription: vi.fn().mockResolvedValue(null),
			},
		};
		ambiente({
			permission: "granted",
			serviceWorker: serviceWorkerFalso(registration),
		});
		const api = installApiMock();

		await syncPushSubscription();

		expect(registration.pushManager.subscribe).toHaveBeenCalledWith(
			expect.objectContaining({ userVisibleOnly: true }),
		);
		expect(
			api.calls.some(
				(item) => item.method === "POST" && item.path === "/push/subscriptions",
			),
		).toBe(true);
	});
});

describe("selo do ícone do app", () => {
	it("marca o número de não lidas e limpa quando zera @spec:AC-356", async () => {
		const setAppBadge = vi.fn().mockResolvedValue(undefined);
		const clearAppBadge = vi.fn().mockResolvedValue(undefined);
		vi.stubGlobal("navigator", { setAppBadge, clearAppBadge });

		await syncAppBadge(3);
		expect(setAppBadge).toHaveBeenCalledWith(3);

		await syncAppBadge(0);
		expect(clearAppBadge).toHaveBeenCalled();
	});

	it("não faz nada quando o navegador não tem a API @spec:AC-356", async () => {
		vi.stubGlobal("navigator", {});

		await expect(syncAppBadge(2)).resolves.toBeUndefined();
	});
});

describe("início depois do login", () => {
	it("registra o service worker uma única vez @spec:AC-338", () => {
		const serviceWorker = serviceWorkerFalso(registroFalso(inscricaoFalsa()));
		ambiente({ serviceWorker });

		// Antes de `initPush()` — a tela de login — nada é registrado.
		expect(serviceWorker.register).not.toHaveBeenCalled();

		initPush();
		initPush();

		expect(serviceWorker.register).toHaveBeenCalledTimes(1);
		expect(serviceWorker.register).toHaveBeenCalledWith("/sw.js", {
			scope: "/",
		});
	});

	it("guarda o pedido de instalação do navegador @spec:AC-338", () => {
		ambiente({
			serviceWorker: serviceWorkerFalso(registroFalso(inscricaoFalsa())),
		});
		captureInstallPrompt();

		expect(canInstallApp()).toBe(false);

		const evento = new Event("beforeinstallprompt", { cancelable: true });
		window.dispatchEvent(evento);

		expect(canInstallApp()).toBe(true);
	});

	it("mantém a oferta de instalação depois do login @spec:AC-351", () => {
		ambiente({
			serviceWorker: serviceWorkerFalso(registroFalso(inscricaoFalsa())),
		});

		// A oferta chega na tela de login, antes de a pessoa entrar.
		captureInstallPrompt();
		window.dispatchEvent(
			new Event("beforeinstallprompt", { cancelable: true }),
		);

		// Depois do login a casca chama `initPush()` — a oferta não pode sumir.
		initPush();

		expect(canInstallApp()).toBe(true);
	});

	it("só coloca o manifesto na página com sessão ativa @spec:AC-352", () => {
		hideManifest();

		expect(document.querySelector('link[rel="manifest"]')).toBeNull();

		showManifest();
		showManifest();

		const links = document.querySelectorAll('link[rel="manifest"]');

		expect(links).toHaveLength(1);
		expect(links[0].getAttribute("href")).toBe("/manifest.webmanifest");

		hideManifest();

		expect(document.querySelector('link[rel="manifest"]')).toBeNull();
	});
});

describe("formatPushActivationError", () => {
	it("orienta ativar o serviço do Google no Brave em AbortError", () => {
		Object.defineProperty(navigator, "brave", {
			value: {},
			configurable: true,
		});
		const erro = new Error("Registration failed - push service error");
		erro.name = "AbortError";

		expect(formatPushActivationError(erro)).toBe(
			"No Brave, ative “Usar serviços do Google para mensagens push” em brave://settings/privacy, reinicie o navegador e tente novamente.",
		);
	});

	it("orienta verificar VPN, firewall e privacidade em outros navegadores", () => {
		const erro = new Error("Registration failed - push service error");
		erro.name = "AbortError";

		expect(formatPushActivationError(erro)).toBe(
			"O serviço de notificações do navegador recusou o registro. Verifique VPN, firewall ou permissões de privacidade (no Brave, ative “Usar serviços do Google para mensagens push” em brave://settings/privacy) e tente novamente.",
		);
	});

	it("orienta liberar a permissão em NotAllowedError", () => {
		const erro = new Error("Permission denied");
		erro.name = "NotAllowedError";

		expect(formatPushActivationError(erro)).toBe(
			"As notificações estão bloqueadas para este site. Libere a permissão no ícone ao lado do endereço e tente novamente.",
		);
	});

	it("trata erros genéricos e valores que não são Error", () => {
		const erro = new Error("Falha inesperada");
		erro.name = "UnknownError";

		expect(formatPushActivationError(erro)).toBe(
			"Não foi possível ativar: UnknownError — Falha inesperada",
		);
		expect(formatPushActivationError("erro-texto")).toBe(
			"Não foi possível ativar os avisos neste aparelho.",
		);
	});
});
