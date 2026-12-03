import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";

const rota = process.argv[2] ?? "/agenda?view=semana&date=2026-11-24";
const saida = process.argv[3] ?? "/tmp/opencode/app.png";
const tema = process.argv[4] ?? "light";

const env = readFileSync(
	"/home/kingdev/Documentos/GitHub/NetProfisionais/gerenciadordelead/backend/.env",
	"utf-8",
);
const senha = env.match(/SEED_E2E_PASSWORD=(.*)/)?.[1]?.trim().replace(/^["']|["']$/g, "");

const navegador = await chromium.launch({ executablePath: "/opt/google/chrome/chrome" });
const contexto = await navegador.newContext({
	viewport: { width: 1440, height: 900 },
	deviceScaleFactor: 1,
	locale: "pt-BR",
	timezoneId: "America/Sao_Paulo",
});
await contexto.addInitScript(([t]) => window.localStorage.setItem("color-scheme", t), [tema]);
const pagina = await contexto.newPage();
const r = await pagina.request.post("http://localhost:7070/api/v1/auth/login", {
	data: { email: "admin@e2e.netprofissional.test", password: senha },
});
if (!r.ok()) throw new Error(`login falhou: ${r.status()}`);
await pagina.goto(`http://localhost:5173${rota}`, { waitUntil: "networkidle" });
await pagina.waitForTimeout(1200);
await pagina.screenshot({ path: saida });
await navegador.close();
console.log("ok", rota, tema);
