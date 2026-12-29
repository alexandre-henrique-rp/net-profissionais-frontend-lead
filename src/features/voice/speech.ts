/**
 * Wrapper tipado para Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`).
 *
 * Mantém o contrato isolado do navegador para facilitar testes unitários e
 * oferecer mensagens claras em português Brasileiro quando o recurso não está
 * disponível (ex.: Firefox ou WebView restrito) ou quando a permissão é negada.
 */

export interface SpeechRecognitionResultItem {
	transcript: string;
	confidence: number;
}

export interface SpeechRecognitionResultLike {
	isFinal: boolean;
	length: number;
	[index: number]: SpeechRecognitionResultItem;
}

export interface SpeechRecognitionEventLike {
	resultIndex: number;
	results: {
		length: number;
		[index: number]: SpeechRecognitionResultLike;
	};
}

export interface SpeechRecognitionErrorEventLike {
	error: string;
	message?: string;
}

export interface SpeechRecognitionLike {
	lang: string;
	continuous: boolean;
	interimResults: boolean;
	maxAlternatives: number;
	onstart: (() => void) | null;
	onend: (() => void) | null;
	onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
	onresult: ((event: SpeechRecognitionEventLike) => void) | null;
	start: () => void;
	stop: () => void;
	abort: () => void;
}

export type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

type WindowWithSpeech = Window & {
	SpeechRecognition?: SpeechRecognitionConstructor;
	webkitSpeechRecognition?: SpeechRecognitionConstructor;
};

export interface SpeechSessionCallbacks {
	onStart?: () => void;
	onEnd?: () => void;
	onTranscript: (transcript: string, isFinal: boolean) => void;
	onError: (message: string, code: string) => void;
}

export interface SpeechSession {
	start: () => void;
	stop: () => void;
	abort: () => void;
}

function getSpeechConstructor(): SpeechRecognitionConstructor | null {
	if (typeof window === "undefined") return null;
	const win = window as WindowWithSpeech;
	return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

/** Retorna `true` quando o navegador suporta reconhecimento de voz nativo. */
export function isSpeechRecognitionSupported(): boolean {
	return getSpeechConstructor() !== null;
}

/** Traduz códigos de erro da Web Speech API para mensagens claras em pt-BR. */
export function translateSpeechError(code: string): string {
	switch (code) {
		case "not-allowed":
		case "service-not-allowed":
			return "Permissão de microfone negada. Libere o microfone nas configurações do navegador ou use o microfone do teclado abaixo.";
		case "no-speech":
			return "Não ouvimos nenhuma fala. Toque no microfone e tente novamente.";
		case "audio-capture":
			return "Nenhum microfone foi detectado neste dispositivo.";
		case "network":
			return "Falha de rede durante o reconhecimento de voz. Você pode ditar usando o teclado do celular.";
		case "aborted":
			return "Gravação interrompida.";
		default:
			return "Não foi possível capturar o áudio agora. Você pode ditar usando o teclado do celular.";
	}
}

/** Cria uma sessão controlada de reconhecimento de voz em `pt-BR`. */
export function createSpeechSession(
	callbacks: SpeechSessionCallbacks,
): SpeechSession | null {
	const Constructor = getSpeechConstructor();
	if (!Constructor) return null;

	const recognition = new Constructor();
	recognition.lang = "pt-BR";
	recognition.continuous = false;
	recognition.interimResults = true;
	recognition.maxAlternatives = 1;

	recognition.onstart = () => {
		callbacks.onStart?.();
	};

	recognition.onend = () => {
		callbacks.onEnd?.();
	};

	recognition.onerror = (event) => {
		const code = event.error || "unknown";
		callbacks.onError(translateSpeechError(code), code);
	};

	recognition.onresult = (event) => {
		let finalText = "";
		let interimText = "";

		for (let i = 0; i < event.results.length; i += 1) {
			const result = event.results[i];
			const piece = result?.[0]?.transcript ?? "";
			if (!piece) continue;
			if (result.isFinal) {
				finalText += `${piece} `;
			} else {
				interimText += `${piece} `;
			}
		}

		const combined = `${finalText}${interimText}`.replace(/\s+/g, " ").trim();
		const hasFinal = finalText.trim().length > 0 && interimText.trim() === "";
		if (combined) {
			callbacks.onTranscript(combined, hasFinal);
		}
	};

	return {
		start: () => recognition.start(),
		stop: () => recognition.stop(),
		abort: () => recognition.abort(),
	};
}
