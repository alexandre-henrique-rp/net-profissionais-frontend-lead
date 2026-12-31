import { describe, expect, it } from "vitest";
import {
	buildAndroidHttpShortcutsConfig,
	resolveSiriShortcutUrl,
	resolveVoiceCommandUrl,
	serializeAndroidHttpShortcutsConfig,
} from "./assistantTemplates";

describe("assistantTemplates", () => {
	it("resolve URLs absolutas e relativas para /voice/command e /voice/command/plain", () => {
		expect(
			resolveVoiceCommandUrl({
				apiBaseUrl: "https://api.exemplo.com/api/v1/",
				plain: false,
			}),
		).toBe("https://api.exemplo.com/api/v1/voice/command");

		expect(
			resolveVoiceCommandUrl({
				apiBaseUrl: "https://api.exemplo.com/api/v1/",
				plain: true,
			}),
		).toBe("https://api.exemplo.com/api/v1/voice/command/plain");

		expect(
			resolveVoiceCommandUrl({
				apiBaseUrl: "/api/v1",
				origin: "https://app.exemplo.com/",
				plain: true,
			}),
		).toBe("https://app.exemplo.com/api/v1/voice/command/plain");
	});

	it("valida a URL do atalho oficial da Siri aceitando apenas https://", () => {
		expect(
			resolveSiriShortcutUrl("https://www.icloud.com/shortcuts/abc123"),
		).toBe("https://www.icloud.com/shortcuts/abc123");
		expect(
			resolveSiriShortcutUrl("http://www.icloud.com/shortcuts/abc123"),
		).toBeNull();
		expect(resolveSiriShortcutUrl("nao-e-url")).toBeNull();
		expect(resolveSiriShortcutUrl("   ")).toBeNull();
		expect(resolveSiriShortcutUrl("")).toBeNull();
	});

	it("gera configuração JSON do HTTP Shortcuts com 3 atalhos e placeholder quando sem token", () => {
		const endpoint = "https://api.exemplo.com/api/v1/voice/command/plain";
		const config = buildAndroidHttpShortcutsConfig({ endpointUrl: endpoint });

		expect(config.version).toBe(91);
		expect(config.compatibilityVersion).toBe(90);
		expect(config.variables).toEqual([
			{
				id: "var_np_token",
				key: "np_token",
				type: "constant",
				title: "Chave NetProfissionais",
				value: "COLE_SUA_CHAVE_AQUI",
			},
			{
				id: "var_np_comando",
				key: "np_comando",
				type: "text",
				title: "O que deseja registrar?",
				rememberValue: false,
			},
		]);

		expect(config.categories).toHaveLength(1);
		expect(config.categories[0]?.name).toBe("NetProfissionais");
		const shortcuts = config.categories[0]?.shortcuts ?? [];
		expect(shortcuts).toHaveLength(3);

		for (const shortcut of shortcuts) {
			expect(shortcut.method).toBe("POST");
			expect(shortcut.url).toBe(endpoint);
			expect(shortcut.requestBodyType).toBe("custom_text");
			expect(shortcut.contentType).toBe("application/json");
			expect(shortcut.headers).toEqual([
				expect.objectContaining({
					key: "Authorization",
					value: "Bearer {{np_token}}",
				}),
			]);
			expect(shortcut.responseHandling).toEqual({
				uiType: "toast",
				successOutput: "response",
				failureOutput: "detailed",
			});
		}

		expect(shortcuts.map((s) => s.id)).toEqual([
			"sc_np_auto",
			"sc_np_agenda",
			"sc_np_tarefa",
		]);
		expect(shortcuts[0]?.bodyContent).toBe('{"transcript":"{{np_comando}}"}');
		expect(shortcuts[1]?.bodyContent).toBe(
			'{"mode":"agenda","transcript":"{{np_comando}}"}',
		);
		expect(shortcuts[2]?.bodyContent).toBe(
			'{"mode":"task","transcript":"{{np_comando}}"}',
		);
	});

	it("preenche o token gerado na variável np_token ao serializar", () => {
		const raw = serializeAndroidHttpShortcutsConfig({
			endpointUrl: "https://api.exemplo.com/api/v1/voice/command/plain",
			token: "  tok-meu-123  ",
		});
		const parsed = JSON.parse(raw) as ReturnType<
			typeof buildAndroidHttpShortcutsConfig
		>;

		expect(parsed.variables[0]?.value).toBe("tok-meu-123");
	});
});
