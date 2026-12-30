import type { VoiceMode } from "./api";

/** Chave usada em `sessionStorage` para preservar atalhos de voz através de redirects (ex.: `/` → `/dashboard` ou `/login`). */
export const PENDING_VOICE_STORAGE_KEY = "np:pending-voice-mode";

/** Converte o parâmetro `?voz=...` em um modo de comando suportado. */
export function parseVoiceQueryParam(value: string | null): VoiceMode | null {
	if (!value) return null;
	const normalized = value.trim().toLowerCase();
	if (normalized === "tarefa" || normalized === "task") return "task";
	if (normalized === "agenda") return "agenda";
	if (normalized === "1" || normalized === "true" || normalized === "auto") {
		return "auto";
	}
	return null;
}

/** Extrai o modo de voz de uma URL absoluta ou relativa. */
export function extractVoiceModeFromUrl(rawUrl: string): VoiceMode | null {
	if (!rawUrl) return null;
	try {
		const base =
			typeof window !== "undefined"
				? window.location.origin
				: "https://app.local";
		const url = new URL(rawUrl, base);
		return parseVoiceQueryParam(url.searchParams.get("voz"));
	} catch {
		return null;
	}
}

/** Salva temporariamente o modo de voz pendente (seguro mesmo com storage bloqueado). */
export function stashPendingVoiceMode(mode: VoiceMode): void {
	if (typeof window === "undefined") return;
	try {
		window.sessionStorage.setItem(PENDING_VOICE_STORAGE_KEY, mode);
	} catch {
		// Sem acesso ao sessionStorage: ignora silenciosamente.
	}
}

/** Lê e remove o modo de voz pendente salvo antes de redirect/login. */
export function consumePendingVoiceMode(): VoiceMode | null {
	if (typeof window === "undefined") return null;
	try {
		const raw = window.sessionStorage.getItem(PENDING_VOICE_STORAGE_KEY);
		if (!raw) return null;
		window.sessionStorage.removeItem(PENDING_VOICE_STORAGE_KEY);
		return parseVoiceQueryParam(raw);
	} catch {
		return null;
	}
}
