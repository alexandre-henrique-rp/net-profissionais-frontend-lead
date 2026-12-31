/**
 * Cliente de aviso no aparelho (Web Push).
 *
 * Três regras que o navegador cobra e que este arquivo respeita:
 *
 * 1. **Gesto**: `pushManager.subscribe()` só funciona dentro do clique. Qualquer
 *    `await` antes dele gasta a ativação e o iOS rejeita com `NotAllowedError`.
 *    Por isso `preparePush()` carrega chave e service worker antes, e
 *    `subscribePush()` chama o `subscribe()` na primeira linha.
 * 2. **Sem service worker não há push**: o registro acontece na rota
 *    autenticada (`initPush()`), nunca na tela de login.
 * 3. **O iOS descarta o service worker** de site pouco usado e a assinatura vai
 *    junto: `syncPushSubscription()` registra de novo a assinatura que o
 *    navegador ainda tem, sem pedir nada à pessoa.
 */

import { apiFetch } from "./api";

/** URL do service worker — sempre na raiz, para o escopo cobrir o app todo. */
export const SERVICE_WORKER_URL = "/sw.js";

/** URL do manifesto do app. */
export const MANIFEST_URL = "/manifest.webmanifest";

/** Plataforma do aparelho — só rótulo de tela. */
export type PushPlatform = "android" | "ios" | "desktop" | "unknown";

/** O que o navegador oferece hoje para o aviso no aparelho. */
export interface PushSupport {
	secureContext: boolean;
	serviceWorker: boolean;
	pushManager: boolean;
	notification: boolean;
	/** `granted` | `denied` | `default` | `unsupported`. */
	permission: string;
	standalone: boolean;
	ios: boolean;
	/** Falta adicionar o site à Tela de Início (sem isso o iOS não tem push). */
	needsHomeScreenInstall: boolean;
	supported: boolean;
}

/** Aparelho registrado no servidor. */
export interface PushDevice {
	id: string;
	endpoint: string;
	platform: string;
	user_agent: string | null;
	created_at: string;
	last_delivery: PushDelivery | null;
}

/** Última entrega registrada para o aparelho. */
export interface PushDelivery {
	status: string;
	http_status: number | null;
	error_message: string | null;
	endpoint_host: string;
	created_at: string;
}

/** Evento de instalação do Chrome/Edge — não existe na tipagem do DOM. */
interface BeforeInstallPromptEvent extends Event {
	prompt(): Promise<void>;
	userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface PreparedPush {
	publicKey: string;
	registration: ServiceWorkerRegistration;
}

let iniciado = false;
let capturaIniciada = false;
let eventoInstalacao: BeforeInstallPromptEvent | undefined;
let preparado: PreparedPush | null = null;
const ouvintes = new Set<() => void>();

function notificar(): void {
	for (const ouvinte of ouvintes) {
		ouvinte();
	}
}

/** Assina as mudanças de estado (evento de instalação, assinatura). */
export function subscribePushState(ouvinte: () => void): () => void {
	ouvintes.add(ouvinte);

	return () => {
		ouvintes.delete(ouvinte);
	};
}

/** Zera o estado do módulo — só os testes usam. */
export function resetPushState(): void {
	iniciado = false;
	capturaIniciada = false;
	eventoInstalacao = undefined;
	preparado = null;
	ouvintes.clear();
}

/** Plataforma do aparelho, para a lista mostrar "Android", "iOS", "Computador". */
export function detectPushPlatform(): PushPlatform {
	if (typeof navigator === "undefined") return "unknown";

	const agente = navigator.userAgent ?? "";
	const ios =
		/iphone|ipad|ipod/i.test(agente) ||
		(/macintosh/i.test(agente) && (navigator.maxTouchPoints ?? 0) > 1);

	if (ios) return "ios";
	if (/android/i.test(agente)) return "android";

	return "desktop";
}

/** Detecta o navegador Brave (que desativa o serviço de push do Google por padrão). */
export function isBraveBrowser(): boolean {
	return (
		typeof navigator !== "undefined" &&
		Boolean((navigator as { brave?: unknown }).brave)
	);
}

/** Traduz erros de ativação de Web Push para mensagens acionáveis em pt-BR. */
export function formatPushActivationError(erro: unknown): string {
	if (erro instanceof Error) {
		const name = erro.name ?? "";
		const message = erro.message ?? "";

		if (name === "NotAllowedError") {
			return "As notificações estão bloqueadas para este site. Libere a permissão no ícone ao lado do endereço e tente novamente.";
		}

		if (
			name === "AbortError" ||
			/push service error|registration failed/i.test(message)
		) {
			if (isBraveBrowser()) {
				return "No Brave, ative “Usar serviços do Google para mensagens push” em brave://settings/privacy, reinicie o navegador e tente novamente.";
			}
			return "O serviço de notificações do navegador recusou o registro. Verifique VPN, firewall ou permissões de privacidade (no Brave, ative “Usar serviços do Google para mensagens push” em brave://settings/privacy) e tente novamente.";
		}

		return `Não foi possível ativar: ${name ? `${name} — ` : ""}${message}`;
	}

	return "Não foi possível ativar os avisos neste aparelho.";
}

/** O que falta para o aviso funcionar neste navegador. */
export function describePushSupport(): PushSupport {
	const nav = typeof navigator === "undefined" ? undefined : navigator;
	const win = typeof window === "undefined" ? undefined : window;

	const ios = detectPushPlatform() === "ios";
	const standalone =
		Boolean(win?.matchMedia?.("(display-mode: standalone)")?.matches) ||
		(nav as { standalone?: boolean } | undefined)?.standalone === true;

	const serviceWorker = Boolean(nav && "serviceWorker" in nav);
	const pushManager = Boolean(win && "PushManager" in win);
	const notification = typeof Notification !== "undefined";
	const permission = notification ? Notification.permission : "unsupported";
	const secureContext = Boolean(win?.isSecureContext);
	const needsHomeScreenInstall = ios && !standalone;

	return {
		secureContext,
		serviceWorker,
		pushManager,
		notification,
		permission,
		standalone,
		ios,
		needsHomeScreenInstall,
		supported:
			secureContext &&
			serviceWorker &&
			pushManager &&
			notification &&
			!needsHomeScreenInstall,
	};
}

/**
 * Captura o pedido de instalação do navegador.
 *
 * Precisa rodar **antes** de a página terminar de carregar: o Chrome dispara o
 * `beforeinstallprompt` logo depois do `load`, e quem registra o ouvinte depois
 * — por exemplo, só depois do login — perde o evento e fica sem botão de
 * instalar. Capturar cedo não mostra nada na tela: o botão só aparece na área
 * autenticada.
 */
export function captureInstallPrompt(): void {
	if (capturaIniciada || typeof window === "undefined") return;

	capturaIniciada = true;

	window.addEventListener("beforeinstallprompt", (evento) => {
		// Sem `preventDefault` o Chrome mostra o banner sozinho; aqui a pessoa
		// decide quando instalar, pelo botão da tela.
		evento.preventDefault();
		eventoInstalacao = evento as BeforeInstallPromptEvent;
		notificar();
	});

	window.addEventListener("appinstalled", () => {
		eventoInstalacao = undefined;
		notificar();
	});
}

/**
 * Liga o push: registra o service worker.
 *
 * Só é chamado pela rota autenticada — antes do login não há service worker
 * nem oferta de instalação.
 */
export function initPush(): void {
	if (iniciado || typeof window === "undefined") return;

	iniciado = true;

	if ("serviceWorker" in navigator) {
		void navigator.serviceWorker
			.register(SERVICE_WORKER_URL, { scope: "/" })
			.catch(() => undefined);
	}
}

/** `true` quando o navegador ofereceu instalar o app e a pessoa ainda não decidiu. */
export function canInstallApp(): boolean {
	return eventoInstalacao !== undefined;
}

/**
 * Coloca o manifesto do app na página.
 *
 * **Só com sessão ativa.** Sem manifesto o navegador não considera o site
 * instalável, então quem não entrou na conta não consegue instalar — nem pelo
 * menu do navegador. O servidor já injeta o link no `index.html` de quem está
 * logado; isto aqui cobre o caminho em que a pessoa entra sem recarregar a
 * página.
 */
export function showManifest(): void {
	if (typeof document === "undefined") return;
	if (document.querySelector('link[rel="manifest"]')) return;

	const link = document.createElement("link");
	link.rel = "manifest";
	link.href = MANIFEST_URL;
	document.head.appendChild(link);
}

/** Tira o manifesto da página — ao sair da conta. */
export function hideManifest(): void {
	if (typeof document === "undefined") return;

	for (const link of document.querySelectorAll('link[rel="manifest"]')) {
		link.remove();
	}
}

/** Abre a pergunta de instalação do navegador. */
export async function promptInstallApp(): Promise<
	"accepted" | "dismissed" | "unavailable"
> {
	if (!eventoInstalacao) return "unavailable";

	const evento = eventoInstalacao;
	eventoInstalacao = undefined;

	await evento.prompt();
	const escolha = await evento.userChoice;

	notificar();

	return escolha.outcome;
}

/**
 * Carrega a chave pública e deixa o service worker pronto **antes** do clique.
 *
 * Roda na montagem da tela: se a pessoa tocar em "Ativar" logo em seguida, o
 * gesto ainda vale.
 */
export async function preparePush(): Promise<boolean> {
	if (!describePushSupport().supported) {
		preparado = null;
		return false;
	}

	try {
		const [chave, registration] = await Promise.all([
			apiFetch<{ public_key: string | null; enabled: boolean }>(
				"/push/vapid-public-key",
			),
			navigator.serviceWorker.register(SERVICE_WORKER_URL, { scope: "/" }),
		]);

		if (!chave.enabled || !chave.public_key) {
			preparado = null;
			return false;
		}

		// O WebKit só assina com um worker **ativo**.
		const pronto = await navigator.serviceWorker.ready;

		preparado = {
			publicKey: chave.public_key,
			registration: pronto ?? registration,
		};
		notificar();

		return true;
	} catch {
		preparado = null;
		return false;
	}
}

/** Tempo máximo de espera pelo service worker ativo. */
const PRONTO_TIMEOUT_MS = 8_000;

/** Espera com prazo: devolve `null` se estourar, em vez de travar a tela. */
function comTimeout<T>(promessa: Promise<T>, ms: number): Promise<T | null> {
	return Promise.race([
		promessa,
		new Promise<null>((resolve) => {
			setTimeout(() => resolve(null), ms);
		}),
	]);
}

/** Chave pública em bytes — o que o `subscribe()` espera. */
function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
	const preenchimento = "=".repeat((4 - (base64.length % 4)) % 4);
	const normalizado = (base64 + preenchimento)
		.replace(/-/g, "+")
		.replace(/_/g, "/");
	const bruto = atob(normalizado);
	const saida = new Uint8Array(bruto.length);

	for (let indice = 0; indice < bruto.length; indice += 1) {
		saida[indice] = bruto.charCodeAt(indice);
	}

	return saida;
}

/** Corpo que o backend espera em `POST /push/subscriptions`. */
function corpoDaAssinatura(inscricao: PushSubscriptionJSON) {
	return {
		endpoint: inscricao.endpoint,
		keys: {
			p256dh: inscricao.keys?.p256dh ?? "",
			auth: inscricao.keys?.auth ?? "",
		},
		platform: detectPushPlatform(),
	};
}

/**
 * Assina o aparelho e registra no servidor.
 *
 * **Chamar dentro do clique.** A primeira coisa que faz é o `subscribe()` — sem
 * `await` antes, para não gastar a ativação do gesto.
 *
 * Se já existe assinatura no navegador, ela é descartada antes: o serviço de
 * push pode ter revogado aquele endpoint (404/410) e o `subscribe()` devolveria
 * o mesmo endpoint morto.
 */
export async function subscribePush(): Promise<PushSubscriptionJSON> {
	if (!preparado) {
		throw new Error("preparePush() precisa rodar antes do clique.");
	}

	const { publicKey, registration } = preparado;

	const anterior = await registration.pushManager.getSubscription();

	if (anterior) {
		await anterior.unsubscribe();
	}

	const inscricao = await registration.pushManager.subscribe({
		userVisibleOnly: true,
		applicationServerKey: urlBase64ToUint8Array(publicKey),
	});

	const json = inscricao.toJSON();

	await apiFetch("/push/subscriptions", {
		method: "POST",
		body: corpoDaAssinatura(json),
	});

	notificar();

	return json;
}

/**
 * Sincroniza o selo do ícone do app com a quantidade de não lidas.
 *
 * `navigator.setAppBadge()` só desenha em app instalado: iPhone e iPad (web app
 * na Tela de Início, com a permissão de notificação), Windows e macOS. No
 * Android o método existe e resolve, mas quem desenha o selo é o próprio
 * sistema, enquanto houver notificação não lida na bandeja.
 */
export async function syncAppBadge(count: number): Promise<void> {
	if (typeof navigator === "undefined" || !("setAppBadge" in navigator)) {
		return;
	}

	try {
		if (count > 0) {
			await navigator.setAppBadge(count);
		} else {
			await navigator.clearAppBadge();
		}
	} catch {
		// O selo é um extra: uma falha aqui não pode derrubar a tela.
	}
}

/** Endpoint da assinatura deste navegador, ou `null`. */
export async function currentPushEndpoint(): Promise<string | null> {
	if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
		return null;
	}

	const registration = await navigator.serviceWorker.getRegistration();
	const inscricao = await registration?.pushManager.getSubscription();

	return inscricao?.endpoint ?? null;
}

/** Cancela a assinatura no navegador e remove o aparelho do servidor. */
export async function unsubscribePush(): Promise<void> {
	if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
		return;
	}

	const registration = await navigator.serviceWorker.getRegistration();
	const inscricao = await registration?.pushManager.getSubscription();
	const endpoint = inscricao?.endpoint;

	if (inscricao) {
		await inscricao.unsubscribe();
	}

	if (!endpoint) {
		notificar();
		return;
	}

	const aparelhos = await apiFetch<PushDevice[]>("/push/subscriptions");
	const aparelho = aparelhos.find((item) => item.endpoint === endpoint);

	if (aparelho) {
		await apiFetch(`/push/subscriptions/${aparelho.id}`, { method: "DELETE" });
	}

	notificar();
}

/**
 * Registra o aparelho sozinho na abertura do app.
 *
 * Dois casos, e só um deles pode ser automático:
 *
 * - **Permissão já concedida** (a pessoa autorizou antes): o navegador não
 *   exige gesto, então o app assina e registra o aparelho sem perguntar nada.
 * - **Assinatura que o servidor não conhece mais** (o iOS descarta o service
 *   worker de site pouco usado e a assinatura vai junto): o app registra de
 *   novo a que o navegador ainda tem.
 *
 * Com a permissão em `default` não há o que fazer: o navegador exige um gesto
 * para perguntar, e o gesto é o botão "Ativar avisos" da faixa do topo.
 */
export async function syncPushSubscription(): Promise<void> {
	const suporte = describePushSupport();

	// Sem permissão concedida não há assinatura possível — e o navegador exige
	// um gesto para perguntar, que é o botão "Ativar avisos".
	if (!suporte.supported || suporte.permission !== "granted") {
		return;
	}

	try {
		const registration = await comTimeout(
			navigator.serviceWorker.ready,
			PRONTO_TIMEOUT_MS,
		);

		if (!registration) {
			return;
		}

		let inscricao = await registration.pushManager.getSubscription();

		if (!inscricao && suporte.permission === "granted") {
			const chave = await apiFetch<{
				public_key: string | null;
				enabled: boolean;
			}>("/push/vapid-public-key");

			if (!chave.enabled || !chave.public_key) {
				return;
			}

			// Permissão já concedida: o `subscribe()` não precisa de gesto.
			inscricao = await registration.pushManager.subscribe({
				userVisibleOnly: true,
				applicationServerKey: urlBase64ToUint8Array(chave.public_key),
			});
		}

		if (!inscricao) {
			return;
		}

		await apiFetch("/push/subscriptions", {
			method: "POST",
			body: corpoDaAssinatura(inscricao.toJSON()),
		});

		notificar();
	} catch {
		// Sincronizar é oportunista: uma falha aqui não pode derrubar a tela.
	}
}
