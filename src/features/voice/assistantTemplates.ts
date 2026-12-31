import { API_BASE_URL } from "#/lib/api";

export const ANDROID_HTTP_SHORTCUTS_FILENAME =
	"netprofissionais-http-shortcuts.json";

export interface ResolveVoiceCommandUrlOptions {
	plain?: boolean;
	apiBaseUrl?: string;
	origin?: string;
}

export interface AndroidHttpShortcutsHeader {
	id: string;
	key: string;
	value: string;
}

export interface AndroidHttpShortcutsShortcut {
	id: string;
	name: string;
	description: string;
	method: "POST";
	url: string;
	requestBodyType: "custom_text";
	contentType: "application/json";
	bodyContent: string;
	headers: AndroidHttpShortcutsHeader[];
	responseHandling: {
		uiType: "toast";
		successOutput: "response";
		failureOutput: "detailed";
	};
}

export interface AndroidHttpShortcutsVariable {
	id: string;
	key: string;
	type: "constant" | "text";
	title: string;
	value?: string;
	rememberValue?: boolean;
}

export interface AndroidHttpShortcutsConfig {
	version: number;
	compatibilityVersion: number;
	variables: AndroidHttpShortcutsVariable[];
	categories: Array<{
		id: string;
		name: string;
		shortcuts: AndroidHttpShortcutsShortcut[];
	}>;
}

export interface BuildAndroidHttpShortcutsOptions {
	endpointUrl: string;
	token?: string | null;
}

/**
 * Monta a URL absoluta de execução de comando por voz.
 * Quando `plain` é `true`, aponta para `/voice/command/plain` (texto puro).
 */
export function resolveVoiceCommandUrl(
	options: ResolveVoiceCommandUrlOptions = {},
): string {
	const rawBase = (options.apiBaseUrl ?? API_BASE_URL).replace(/\/+$/, "");
	const suffix = options.plain ? "/voice/command/plain" : "/voice/command";

	if (/^https?:\/\//i.test(rawBase)) {
		return `${rawBase}${suffix}`;
	}

	const origin = (
		options.origin ??
		(typeof window !== "undefined" ? window.location.origin : "https://seu-app")
	).replace(/\/+$/, "");

	return `${origin}${rawBase.startsWith("/") ? rawBase : `/${rawBase}`}${suffix}`;
}

/**
 * Valida a URL pública do Atalho oficial da Siri no iCloud (`https://...`).
 * Retorna `null` quando vazia ou inválida para manter o painel em modo manual.
 */
export function resolveSiriShortcutUrl(raw?: string | null): string | null {
	const candidate = (
		raw ??
		import.meta.env.VITE_SIRI_SHORTCUT_URL ??
		""
	).trim();
	if (!candidate) return null;

	try {
		const parsed = new URL(candidate);
		if (parsed.protocol !== "https:") return null;
		return parsed.toString();
	} catch {
		return null;
	}
}

function makeShortcut(
	slug: "auto" | "agenda" | "tarefa",
	name: string,
	description: string,
	endpointUrl: string,
	bodyContent: string,
): AndroidHttpShortcutsShortcut {
	return {
		id: `sc_np_${slug}`,
		name,
		description,
		method: "POST",
		url: endpointUrl,
		requestBodyType: "custom_text",
		contentType: "application/json",
		bodyContent,
		headers: [
			{
				id: `hdr_auth_${slug}`,
				key: "Authorization",
				value: "Bearer {{np_token}}",
			},
		],
		responseHandling: {
			uiType: "toast",
			successOutput: "response",
			failureOutput: "detailed",
		},
	};
}

/**
 * Gera a configuração JSON pronta para importação no app HTTP Shortcuts (Android),
 * com 3 atalhos (automático, agendamento e tarefa) usando variáveis globais.
 */
export function buildAndroidHttpShortcutsConfig(
	options: BuildAndroidHttpShortcutsOptions,
): AndroidHttpShortcutsConfig {
	const tokenValue = options.token?.trim() || "COLE_SUA_CHAVE_AQUI";

	return {
		version: 91,
		compatibilityVersion: 90,
		variables: [
			{
				id: "var_np_token",
				key: "np_token",
				type: "constant",
				title: "Chave NetProfissionais",
				value: tokenValue,
			},
			{
				id: "var_np_comando",
				key: "np_comando",
				type: "text",
				title: "O que deseja registrar?",
				rememberValue: false,
			},
		],
		categories: [
			{
				id: "cat_netprofissionais",
				name: "NetProfissionais",
				shortcuts: [
					makeShortcut(
						"auto",
						"Registrar no NetProfissionais",
						"Cria tarefa ou agendamento automaticamente por voz.",
						options.endpointUrl,
						'{"transcript":"{{np_comando}}"}',
					),
					makeShortcut(
						"agenda",
						"Novo agendamento (NP)",
						"Cria um novo agendamento na agenda.",
						options.endpointUrl,
						'{"mode":"agenda","transcript":"{{np_comando}}"}',
					),
					makeShortcut(
						"tarefa",
						"Nova tarefa (NP)",
						"Cria uma nova tarefa no quadro.",
						options.endpointUrl,
						'{"mode":"task","transcript":"{{np_comando}}"}',
					),
				],
			},
		],
	};
}

/** Serializa a configuração do HTTP Shortcuts com indentação legível. */
export function serializeAndroidHttpShortcutsConfig(
	options: BuildAndroidHttpShortcutsOptions,
): string {
	return JSON.stringify(buildAndroidHttpShortcutsConfig(options), null, 2);
}

/** Dispara o download do arquivo `.json` pronto para o HTTP Shortcuts no Android. */
export function downloadAndroidHttpShortcutsFile(
	options: BuildAndroidHttpShortcutsOptions,
): void {
	const json = serializeAndroidHttpShortcutsConfig(options);
	const blob = new Blob([json], { type: "application/json;charset=utf-8" });
	const objectUrl = URL.createObjectURL(blob);

	try {
		const link = document.createElement("a");
		link.href = objectUrl;
		link.download = ANDROID_HTTP_SHORTCUTS_FILENAME;
		link.rel = "noopener";
		document.body.append(link);
		link.click();
		link.remove();
	} finally {
		window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
	}
}
