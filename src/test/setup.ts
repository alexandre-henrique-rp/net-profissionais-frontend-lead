import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import { queryClient } from "#/lib/query-client";
import { resetColorSchemeState } from "#/lib/theme";
import { installApiMock } from "./apiMock";

/**
 * O overlay de devtools do TanStack é UI de desenvolvimento e não faz parte do
 * que os testes verificam — e ele lança no unmount do jsdom.
 */
vi.mock("@tanstack/react-devtools", () => ({
	TanStackDevtools: () => null,
}));

/**
 * Tempo de espera das consultas assíncronas do Testing Library.
 *
 * O padrão (1 s) é curto demais para uma tela que renderiza a rota inteira em
 * jsdom: em máquina carregada a busca expirava antes do paint e o teste
 * falhava sem nenhuma asserção quebrada. 10 s dão folga para a máquina lenta
 * sem esconder falha de verdade.
 */
configure({ asyncUtilTimeout: 10_000 });

// jsdom não implementa scroll; o router usa para restauração de rolagem.
Object.defineProperty(window, "scrollTo", { value: () => {}, writable: true });

// jsdom não implementa download por `URL.createObjectURL`.
if (typeof URL.createObjectURL !== "function") {
	Object.defineProperty(URL, "createObjectURL", {
		value: () => "blob:teste",
		writable: true,
	});
	Object.defineProperty(URL, "revokeObjectURL", {
		value: () => {},
		writable: true,
	});
}

/**
 * Nenhum teste fala com um servidor real: `fetch` é substituído pelo dublê de
 * `apiMock.ts` e o cache de queries é limpo para um teste não herdar a sessão
 * (ou a lista) do anterior.
 */
beforeEach(() => {
	queryClient.clear();
	resetColorSchemeState();
	installApiMock();
});

afterEach(() => {
	cleanup();
	queryClient.clear();
	resetColorSchemeState();
	vi.restoreAllMocks();
});
