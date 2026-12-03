import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

/**
 * Config de testes do frontend.
 *
 * Mantida separada da `vite.config.ts` de propósito: os testes não precisam do
 * plugin de roteamento (o routeTree gerado já está versionado) nem do devtools.
 */
export default defineConfig({
	plugins: [react()],
	resolve: {
		// Mesmo atalho do `tsconfig.json`: `#/components/...` → `src/components/...`.
		tsconfigPaths: true,
	},
	test: {
		environment: "jsdom",
		// A agenda usa o fuso do navegador; os testes fixam um para serem estáveis.
		env: { TZ: "America/Sao_Paulo" },
		setupFiles: ["./src/test/setup.ts"],
		include: ["src/**/*.test.{ts,tsx}"],
		/**
		 * Os testes de tela renderizam a rota inteira em jsdom — é o jeito de
		 * garantir que o que está na tela é o que a rota monta de verdade.
		 *
		 * O padrão do Vitest (5 s por teste) estourava quando a máquina está
		 * carregada (o `onp-spec verify` roda as duas suítes seguidas): o
		 * teste era interrompido no meio, sem nenhuma asserção quebrada. 30 s
		 * dá folga para a máquina lenta sem esconder falha de verdade — uma
		 * asserção que falha, falha.
		 */
		testTimeout: 30_000,
		hookTimeout: 30_000,
		coverage: {
			provider: "v8",
			reporter: ["text", "html"],
			include: ["src/**/*.{ts,tsx}"],
			exclude: ["src/routeTree.gen.ts", "src/test/**"],
		},
	},
});
