import { type FormEvent, useState } from "react";
import { Badge } from "#/components/ui/Badge";
import { Button } from "#/components/ui/Button";
import { Field, TextInput } from "#/components/ui/Field";
import { ApiError } from "#/lib/api";
import {
	useAssistantTokenStatus,
	useGenerateAssistantToken,
	useParseVoiceCommand,
	useRevokeAssistantToken,
} from "./api";
import {
	downloadAndroidHttpShortcutsFile,
	resolveSiriShortcutUrl,
	resolveVoiceCommandUrl,
} from "./assistantTemplates";

type PlatformTab = "siri" | "android" | "other";

export interface AssistantIntegrationPanelProps {
	/** Link público do Atalho oficial no iCloud (permite sobrescrever em testes). */
	siriShortcutUrl?: string | null;
}

function formatDatePtBr(iso: string | null | undefined): string {
	if (!iso) return "—";
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return "—";
	return new Intl.DateTimeFormat("pt-BR", {
		day: "2-digit",
		month: "2-digit",
		year: "numeric",
	}).format(date);
}

function errorText(error: unknown, fallback: string): string {
	if (error instanceof ApiError) return error.message;
	if (error instanceof Error && error.message) return error.message;
	return fallback;
}

/**
 * Painel de integração com os assistentes do celular e desktop
 * (Siri / iPhone, "Ok Google" / Android e outros via webhook HTTP Bearer).
 */
export function AssistantIntegrationPanel({
	siriShortcutUrl,
}: AssistantIntegrationPanelProps = {}) {
	const statusQuery = useAssistantTokenStatus(true);
	const generateMutation = useGenerateAssistantToken();
	const revokeMutation = useRevokeAssistantToken();
	const parseMutation = useParseVoiceCommand();

	const [platform, setPlatform] = useState<PlatformTab>("siri");
	const [plainToken, setPlainToken] = useState<string | null>(null);
	const [copiedKey, setCopiedKey] = useState<"" | "url" | "token" | "header">(
		"",
	);
	const [notice, setNotice] = useState("");
	const [error, setError] = useState("");
	const [testPhrase, setTestPhrase] = useState("");

	const plainEndpointUrl = resolveVoiceCommandUrl({ plain: true });
	const jsonEndpointUrl = resolveVoiceCommandUrl({ plain: false });
	const effectiveSiriUrl =
		siriShortcutUrl === undefined
			? resolveSiriShortcutUrl()
			: resolveSiriShortcutUrl(siriShortcutUrl);
	const connected = statusQuery.data?.connected === true;
	const busy = generateMutation.isPending || revokeMutation.isPending;

	async function copyText(value: string, kind: "url" | "token" | "header") {
		try {
			await navigator.clipboard.writeText(value);
			setCopiedKey(kind);
			window.setTimeout(() => setCopiedKey(""), 2000);
		} catch {
			setError(
				"Não foi possível copiar automaticamente. Selecione e copie manualmente.",
			);
		}
	}

	function handleGenerate() {
		setError("");
		setNotice("");
		generateMutation.mutate(undefined, {
			onSuccess: (result) => {
				setPlainToken(result.token);
				setNotice(
					"Chave gerada! Copie agora — por segurança ela não será exibida novamente.",
				);
			},
			onError: (err) => {
				setError(errorText(err, "Não foi possível gerar a chave de conexão."));
			},
		});
	}

	function handleRevoke() {
		setError("");
		setNotice("");
		revokeMutation.mutate(undefined, {
			onSuccess: () => {
				setPlainToken(null);
				setNotice("Acesso dos assistentes revogado.");
			},
			onError: (err) => {
				setError(errorText(err, "Não foi possível revogar a chave."));
			},
		});
	}

	function handleDownloadAndroid() {
		setError("");
		downloadAndroidHttpShortcutsFile({
			endpointUrl: plainEndpointUrl,
			token: plainToken,
		});
		setNotice(
			plainToken
				? "Arquivo baixado com sua chave preenchida na variável np_token. Importe no HTTP Shortcuts."
				: "Arquivo baixado! Ao importar no HTTP Shortcuts, cole sua chave na variável np_token.",
		);
	}

	function handleTestPhrase(event: FormEvent) {
		event.preventDefault();
		const cleaned = testPhrase.trim();
		if (cleaned.length < 2) return;
		setError("");
		parseMutation.mutate({ transcript: cleaned });
	}

	return (
		<div className="flex flex-col gap-4">
			{/* Status e geração de chave Bearer */}
			<div className="rounded-xl border border-line bg-canvas p-4">
				<div className="flex flex-wrap items-start justify-between gap-2">
					<div>
						<h3 className="text-sm font-bold text-ink-strong">
							Chave de conexão para assistentes
						</h3>
						<p className="mt-0.5 text-xs text-ink-muted">
							Conecte Siri (iPhone), &ldquo;Ok Google&rdquo; (Android) ou outros
							assistentes para criar tarefas e agendamentos falando.
						</p>
					</div>
					<Badge tone={connected ? "success" : "neutral"}>
						{connected ? "Conectado" : "Não conectado"}
					</Badge>
				</div>

				{connected && statusQuery.data ? (
					<p className="mt-2 text-[11px] text-ink-muted">
						Criada em {formatDatePtBr(statusQuery.data.created_at)} · Válida até{" "}
						{formatDatePtBr(statusQuery.data.expires_at)}
					</p>
				) : null}

				<div className="mt-3 flex flex-wrap gap-2">
					<Button
						type="button"
						variant="primary"
						size="sm"
						disabled={busy}
						onClick={handleGenerate}
					>
						{generateMutation.isPending
							? "Gerando…"
							: connected
								? "Gerar nova chave"
								: "Gerar chave de conexão"}
					</Button>
					{connected ? (
						<Button
							type="button"
							variant="ghost"
							size="sm"
							disabled={busy}
							className="text-brand-600 hover:bg-brand-50"
							onClick={handleRevoke}
						>
							{revokeMutation.isPending ? "Revogando…" : "Revogar acesso"}
						</Button>
					) : null}
				</div>

				{plainToken ? (
					<div className="mt-3 flex flex-col gap-2 rounded-lg border border-emerald-400 bg-emerald-50 p-3 dark:border-emerald-700 dark:bg-emerald-950/40">
						<p className="text-[11px] font-bold text-emerald-900 dark:text-emerald-200">
							Copie sua chave agora (exibida uma única vez):
						</p>
						<code className="block max-w-full overflow-x-auto rounded bg-surface px-2.5 py-1.5 text-[11px] text-ink-strong">
							{plainToken}
						</code>
						<div className="flex flex-wrap gap-2">
							<Button
								type="button"
								variant="outline"
								size="sm"
								onClick={() => void copyText(plainToken, "token")}
							>
								{copiedKey === "token" ? "Token copiado!" : "Copiar token"}
							</Button>
							<Button
								type="button"
								variant="outline"
								size="sm"
								onClick={() => void copyText(`Bearer ${plainToken}`, "header")}
							>
								{copiedKey === "header"
									? "Header copiado!"
									: "Copiar header Authorization"}
							</Button>
						</div>
					</div>
				) : null}

				{/* Endpoint HTTP (texto puro pronto para voz) */}
				<div className="mt-3 border-t border-line pt-3">
					<p className="text-[11px] font-bold text-ink-strong">
						URL do endpoint (POST) — texto pronto para voz
					</p>
					<div className="mt-1 flex items-center gap-2">
						<code className="min-w-0 flex-1 truncate rounded border border-line bg-surface px-2.5 py-1.5 text-[11px] text-ink-strong">
							{plainEndpointUrl}
						</code>
						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={() => void copyText(plainEndpointUrl, "url")}
						>
							{copiedKey === "url" ? "Copiado!" : "Copiar URL"}
						</Button>
					</div>
					<p className="mt-1 text-[11px] text-ink-muted">
						Devolve a confirmação em texto puro, pronta para leitura pela Siri
						ou exibição no Android.
					</p>
				</div>
			</div>

			{error ? (
				<p
					role="alert"
					className="rounded-md border border-brand-500 bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-600"
				>
					{error}
				</p>
			) : null}

			{notice ? (
				<output className="block rounded-md border border-success-500 bg-success-50 px-3 py-2 text-xs font-semibold text-success-600">
					{notice}
				</output>
			) : null}

			{/* Guias por plataforma */}
			<div className="flex flex-col gap-2">
				<div
					role="tablist"
					aria-label="Assistentes compatíveis"
					className="grid grid-cols-3 gap-1 rounded-lg bg-ink-soft p-1"
				>
					{(
						[
							{ id: "siri", label: "iPhone · Siri" },
							{ id: "android", label: "Android · Ok Google" },
							{ id: "other", label: "Outros" },
						] as const
					).map((item) => (
						<button
							key={item.id}
							type="button"
							role="tab"
							aria-selected={platform === item.id}
							onClick={() => setPlatform(item.id)}
							className={`rounded-md px-2 py-1.5 text-xs font-semibold transition-colors ${
								platform === item.id
									? "bg-surface text-ink-strong shadow-xs"
									: "text-ink-muted hover:text-ink-strong"
							}`}
						>
							{item.label}
						</button>
					))}
				</div>

				<div className="rounded-lg border border-line bg-surface p-3.5 text-xs leading-relaxed text-ink">
					{platform === "siri" ? (
						<div className="flex flex-col gap-3">
							{effectiveSiriUrl ? (
								<div className="flex flex-col gap-2 rounded-lg border border-accent-200 bg-accent-50 p-3">
									<p className="font-bold text-ink-strong">
										Instalação rápida no iPhone
									</p>
									<p className="text-[11px] text-ink">
										Toque abaixo, cole sua chave pessoal quando o iPhone
										perguntar e fale{" "}
										<em>
											&ldquo;E aí Siri, registrar no NetProfissionais&rdquo;
										</em>
										.
									</p>
									<div>
										<a
											href={effectiveSiriUrl}
											target="_blank"
											rel="noopener noreferrer"
											className="inline-flex items-center justify-center rounded-md bg-primary-500 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition-colors hover:brightness-95"
										>
											Instalar Atalho na Siri (1 toque)
										</a>
									</div>
								</div>
							) : null}

							<ol className="list-decimal space-y-1.5 pl-4">
								<li>
									No app <strong>Atalhos</strong>, toque em <strong>+</strong>,
									dê o nome <em>&ldquo;Registrar no NetProfissionais&rdquo;</em>{" "}
									e adicione a ação <strong>Ditar texto</strong>.
								</li>
								<li>
									Adicione <strong>Obter conteúdo de URL</strong> com método{" "}
									<strong>POST</strong> para a URL acima (
									<code>/voice/command/plain</code>), cabeçalho{" "}
									<code>Authorization: Bearer &lt;sua chave&gt;</code> e corpo
									JSON <code>{'{ "transcript": "[Texto ditado]" }'}</code>.
								</li>
								<li>
									Adicione <strong>Falar texto</strong> usando{" "}
									<code>[Conteúdo de URL]</code> para a Siri confirmar o
									agendamento ou tarefa em voz alta.
								</li>
							</ol>

							<details className="rounded-md border border-line bg-canvas px-3 py-2 text-[11px] text-ink-muted">
								<summary className="cursor-pointer font-semibold text-ink-strong">
									Dica para o administrador: gerar link de 1 toque para a equipe
								</summary>
								<p className="mt-1.5 leading-relaxed">
									Crie o atalho uma única vez no iPhone usando uma variável de
									texto para o token, ative{" "}
									<strong>Perguntas de Importação (Import Questions)</strong>{" "}
									nesse campo (assim o iPhone remove sua chave pessoal ao
									compartilhar), gere o link público do iCloud e configure{" "}
									<code>VITE_SIRI_SHORTCUT_URL</code> no ambiente do frontend.
								</p>
							</details>
						</div>
					) : platform === "android" ? (
						<div className="flex flex-col gap-3">
							<div className="flex flex-col gap-2 rounded-lg border border-accent-200 bg-accent-50 p-3">
								<p className="font-bold text-ink-strong">
									Atalho pronto para importar no Android
								</p>
								<p className="text-[11px] text-ink">
									Baixe o arquivo com 3 atalhos prontos (automático, agendamento
									e tarefa) para importar no app <strong>HTTP Shortcuts</strong>
									.
								</p>
								<div>
									<Button
										type="button"
										variant="primary"
										size="sm"
										onClick={handleDownloadAndroid}
									>
										Baixar atalho pronto (.json) para Android
									</Button>
								</div>
							</div>

							<ol className="list-decimal space-y-1.5 pl-4">
								<li>
									Instale o app gratuito <strong>HTTP Shortcuts</strong> na Play
									Store, abra o menu <strong>Importar / Exportar</strong> e
									importe o arquivo baixado.
								</li>
								<li>
									Confira a variável <code>np_token</code> com sua chave pessoal
									e teste qualquer um dos 3 atalhos (funciona por toque ou
									disparado por rotina no{" "}
									<strong>Google Assistente / Gemini</strong>).
								</li>
								<li>
									<strong>Sem app extra (PWA):</strong> crie um atalho ou rotina
									abrindo <code>/?voz=agenda</code> ou <code>/?voz=tarefa</code>{" "}
									para abrir direto no registro por voz dentro do app.
								</li>
							</ol>
						</div>
					) : (
						<div className="flex flex-col gap-2">
							<p>
								Compatível com qualquer assistente ou automação
								(Windows/Copilot, Cortana, Zapier, n8n, Make) que faça uma
								requisição HTTP <strong>POST</strong>.
							</p>
							<pre className="overflow-x-auto rounded bg-canvas p-2.5 text-[11px] text-ink-strong">
								{`POST ${jsonEndpointUrl}
Authorization: Bearer <sua chave>
Content-Type: application/json

{ "comando": "Agendar reunião com Solar Villa amanhã às 15h" }`}
							</pre>
							<p className="text-[11px] text-ink-muted">
								Os campos <code>transcript</code>, <code>text</code> e{" "}
								<code>comando</code> são todos aceitos. Para receber apenas a
								mensagem de confirmação em texto puro, use{" "}
								<code>{plainEndpointUrl}</code>.
							</p>
						</div>
					)}
				</div>
			</div>

			{/* Testador rápido de interpretação */}
			<form
				onSubmit={handleTestPhrase}
				className="flex flex-col gap-2 rounded-lg border border-line bg-canvas p-3"
			>
				<Field
					label="Testar frase de comando"
					hint="Valida como o sistema interpreta sua frase (sem criar nenhum item)."
				>
					<div className="flex gap-2">
						<TextInput
							value={testPhrase}
							onChange={(e) => setTestPhrase(e.target.value)}
							placeholder="Ex.: Criar tarefa enviar proposta amanhã prioridade alta"
						/>
						<Button
							type="submit"
							variant="outline"
							disabled={parseMutation.isPending || testPhrase.trim().length < 2}
						>
							{parseMutation.isPending ? "Testando…" : "Testar"}
						</Button>
					</div>
				</Field>

				{parseMutation.data ? (
					<output
						data-testid="assistant-parse-preview"
						className="flex flex-wrap items-center gap-2 rounded-md border border-line bg-surface px-3 py-2 text-xs text-ink"
					>
						<Badge
							tone={parseMutation.data.intent === "agenda" ? "info" : "success"}
						>
							{parseMutation.data.intent === "agenda"
								? "Agendamento"
								: "Tarefa"}
						</Badge>
						<strong className="text-ink-strong">
							{parseMutation.data.title}
						</strong>
						{parseMutation.data.intent === "agenda" &&
						parseMutation.data.starts_at &&
						!Number.isNaN(new Date(parseMutation.data.starts_at).getTime()) ? (
							<span className="text-ink-muted">
								·{" "}
								{new Intl.DateTimeFormat("pt-BR", {
									dateStyle: "short",
									timeStyle: "short",
								}).format(new Date(parseMutation.data.starts_at))}
							</span>
						) : null}
						{parseMutation.data.intent === "task" &&
						parseMutation.data.task_priority !== "NORMAL" ? (
							<span className="text-ink-muted">
								· Prioridade {parseMutation.data.task_priority}
							</span>
						) : null}
					</output>
				) : null}
			</form>
		</div>
	);
}
