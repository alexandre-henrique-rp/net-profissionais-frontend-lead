import { afterEach, describe, expect, it } from "vitest";
import {
	consumePendingVoiceMode,
	extractVoiceModeFromUrl,
	PENDING_VOICE_STORAGE_KEY,
	parseVoiceQueryParam,
	stashPendingVoiceMode,
} from "./shortcut";

describe("voice shortcut helpers", () => {
	afterEach(() => {
		window.sessionStorage.clear();
	});

	it("normaliza os valores válidos do parâmetro ?voz=", () => {
		expect(parseVoiceQueryParam("tarefa")).toBe("task");
		expect(parseVoiceQueryParam("TASK")).toBe("task");
		expect(parseVoiceQueryParam("agenda")).toBe("agenda");
		expect(parseVoiceQueryParam("auto")).toBe("auto");
		expect(parseVoiceQueryParam("1")).toBe("auto");
		expect(parseVoiceQueryParam("invalido")).toBeNull();
		expect(parseVoiceQueryParam(null)).toBeNull();
	});

	it("extrai o modo de URLs absolutas e relativas", () => {
		expect(
			extractVoiceModeFromUrl("https://teste.kingdevtec.com/?voz=agenda"),
		).toBe("agenda");
		expect(extractVoiceModeFromUrl("/?voz=tarefa")).toBe("task");
		expect(extractVoiceModeFromUrl("/dashboard")).toBeNull();
	});

	it("salva e consome uma única vez o modo pendente no sessionStorage", () => {
		stashPendingVoiceMode("agenda");
		expect(window.sessionStorage.getItem(PENDING_VOICE_STORAGE_KEY)).toBe(
			"agenda",
		);
		expect(consumePendingVoiceMode()).toBe("agenda");
		expect(consumePendingVoiceMode()).toBeNull();
	});
});
