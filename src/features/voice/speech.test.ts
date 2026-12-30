import { afterEach, describe, expect, it, vi } from "vitest";
import {
	createSpeechSession,
	isSpeechRecognitionSupported,
	type SpeechRecognitionErrorEventLike,
	type SpeechRecognitionEventLike,
	type SpeechRecognitionLike,
	translateSpeechError,
} from "./speech";

class FakeSpeechRecognition implements SpeechRecognitionLike {
	lang = "";
	continuous = false;
	interimResults = false;
	maxAlternatives = 1;
	onstart: (() => void) | null = null;
	onend: (() => void) | null = null;
	onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null = null;
	onresult: ((event: SpeechRecognitionEventLike) => void) | null = null;

	start = vi.fn(() => {
		this.onstart?.();
	});
	stop = vi.fn(() => {
		this.onend?.();
	});
	abort = vi.fn(() => {
		this.onend?.();
	});
}

describe("speech", () => {
	const originalSpeech = (window as { SpeechRecognition?: unknown })
		.SpeechRecognition;
	const originalWebkit = (window as { webkitSpeechRecognition?: unknown })
		.webkitSpeechRecognition;

	afterEach(() => {
		(window as { SpeechRecognition?: unknown }).SpeechRecognition =
			originalSpeech;
		(window as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition =
			originalWebkit;
	});

	it("detecta quando o navegador não suporta Web Speech API", () => {
		delete (window as { SpeechRecognition?: unknown }).SpeechRecognition;
		delete (window as { webkitSpeechRecognition?: unknown })
			.webkitSpeechRecognition;

		expect(isSpeechRecognitionSupported()).toBe(false);
		expect(
			createSpeechSession({
				onTranscript: vi.fn(),
				onError: vi.fn(),
			}),
		).toBeNull();
	});

	it("configura pt-BR, emite transcrição parcial e final e trata erro", () => {
		let instance: FakeSpeechRecognition | null = null;
		(window as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition =
			class extends FakeSpeechRecognition {
				constructor() {
					super();
					instance = this;
				}
			};

		const onStart = vi.fn();
		const onEnd = vi.fn();
		const onTranscript = vi.fn();
		const onError = vi.fn();

		expect(isSpeechRecognitionSupported()).toBe(true);
		const session = createSpeechSession({
			onStart,
			onEnd,
			onTranscript,
			onError,
		});
		expect(session).not.toBeNull();

		session?.start();
		expect(onStart).toHaveBeenCalledTimes(1);
		expect(instance?.lang).toBe("pt-BR");
		expect(instance?.interimResults).toBe(true);

		instance?.onresult?.({
			resultIndex: 0,
			results: {
				length: 1,
				0: {
					isFinal: false,
					length: 1,
					0: { transcript: "Agendar reunião", confidence: 0.8 },
				},
			},
		});
		expect(onTranscript).toHaveBeenLastCalledWith("Agendar reunião", false);

		instance?.onresult?.({
			resultIndex: 0,
			results: {
				length: 1,
				0: {
					isFinal: true,
					length: 1,
					0: { transcript: "Agendar reunião amanhã", confidence: 0.95 },
				},
			},
		});
		expect(onTranscript).toHaveBeenLastCalledWith(
			"Agendar reunião amanhã",
			true,
		);

		instance?.onerror?.({ error: "not-allowed" });
		expect(onError).toHaveBeenCalledWith(
			translateSpeechError("not-allowed"),
			"not-allowed",
		);

		session?.stop();
		expect(onEnd).toHaveBeenCalledTimes(1);
	});

	it("aborta a primeira sessão ao criar uma segunda e ignora onEnd tardio após abort", () => {
		const instances: FakeSpeechRecognition[] = [];
		(window as { SpeechRecognition?: unknown }).SpeechRecognition =
			class extends FakeSpeechRecognition {
				constructor() {
					super();
					instances.push(this);
				}
			};

		const onEnd1 = vi.fn();
		const onEnd2 = vi.fn();

		const session1 = createSpeechSession({
			onEnd: onEnd1,
			onTranscript: vi.fn(),
			onError: vi.fn(),
		});
		session1?.start();

		const session2 = createSpeechSession({
			onEnd: onEnd2,
			onTranscript: vi.fn(),
			onError: vi.fn(),
		});
		expect(instances[0].abort).toHaveBeenCalledTimes(1);
		// Um `onend` tardio vindo da 1ª sessão não deve acionar callback.
		instances[0].onend?.();
		expect(onEnd1).not.toHaveBeenCalled();

		session2?.start();
		session2?.abort();
		session2?.abort();
		expect(onEnd2).not.toHaveBeenCalled();
	});
});
