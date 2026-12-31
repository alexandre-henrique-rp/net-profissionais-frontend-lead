import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Button } from "#/components/ui/Button";
import { Dialog } from "#/components/ui/Dialog";
import { Field, TextInput } from "#/components/ui/Field";
import {
	AGENDA_KIND_LABELS,
	AGENDA_KINDS,
	type AgendaKind,
	type AgendaPriority,
	type AgendaScope,
	dayKey,
	PRIORITY_LABELS,
} from "#/features/agenda/api";
import { useTaskAccess, useTaskPages } from "#/features/tasks/api";
import type { TaskPriority } from "#/features/tasks/data";
import { API_BASE_URL, ApiError } from "#/lib/api";
import { useSession } from "#/lib/session";
import {
	type ParsedVoiceCommand,
	useExecuteVoiceCommand,
	useParseVoiceCommand,
	type VoiceCommandExecutionResult,
	type VoiceIntent,
	type VoiceMode,
} from "./api";
import {
	createSpeechSession,
	isSpeechRecognitionSupported,
	type SpeechSession,
} from "./speech";

export interface VoiceCommandDialogProps {
	open: boolean;
	initialMode?: VoiceMode;
	/** Contador incrementado a cada reabertura via atalho/Launch Handler para resetar o rascunho mesmo se o diálogo já estiver aberto. */
	launchNonce?: number;
	onClose: () => void;
}

const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
	BAIXA: "Baixa",
	NORMAL: "Normal",
	ALTA: "Alta",
	URGENTE: "Urgente",
};

const MODE_LABELS: Record<VoiceMode, string> = {
	auto: "Automático",
	task: "Tarefa",
	agenda: "Agendamento",
};

function toLocalDatetimeInput(iso: string | null): string {
	if (!iso) return "";
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return "";
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function fromLocalDatetimeInput(value: string): string | null {
	if (!value.trim()) return null;
	const parsed = new Date(value);
	if (Number.isNaN(parsed.getTime())) return null;
	return parsed.toISOString();
}

function getErrorMessage(error: unknown, fallback: string): string {
	if (error instanceof ApiError) return error.message;
	if (error instanceof Error && error.message) return error.message;
	return fallback;
}

export function VoiceCommandDialog({
	open,
	initialMode = "auto",
	launchNonce = 0,
	onClose,
}: VoiceCommandDialogProps) {
	const navigate = useNavigate();
	const session = useSession();
	const isFinanceiro = session.operationalRole === "FINANCEIRO";

	const taskAccess = useTaskAccess();
	const hasTaskAccess =
		session.operationalRole === "ADMIN" || taskAccess.data?.has_access === true;
	const taskPages = useTaskPages(open && hasTaskAccess);
	const activePages = (taskPages.data ?? []).filter(
		(page) => !page.archived_at,
	);

	const parseMutation = useParseVoiceCommand();
	const executeMutation = useExecuteVoiceCommand();
	const resetParse = parseMutation.reset;
	const resetExecute = executeMutation.reset;

	const speechSupported = isSpeechRecognitionSupported();
	const speechRef = useRef<SpeechSession | null>(null);
	const latestTranscriptRef = useRef("");
	const openRef = useRef(open);
	const wasOpenRef = useRef(false);
	const modeRef = useRef<VoiceMode>(initialMode);
	const speechSeqRef = useRef(0);
	const textareaRef = useRef<HTMLTextAreaElement>(null);

	const [mode, setMode] = useState<VoiceMode>(initialMode);
	const [transcript, setTranscript] = useState("");
	const [starting, setStarting] = useState(false);
	const [listening, setListening] = useState(false);
	const [speechError, setSpeechError] = useState("");
	const [copiedUrl, setCopiedUrl] = useState(false);

	// Rascunho editável depois de interpretar
	const [parsed, setParsed] = useState<ParsedVoiceCommand | null>(null);
	const [intent, setIntent] = useState<VoiceIntent>("task");
	const [title, setTitle] = useState("");
	const [startsAtLocal, setStartsAtLocal] = useState("");
	const [dueAtLocal, setDueAtLocal] = useState("");
	const [durationMinutes, setDurationMinutes] = useState(30);
	const [agendaKind, setAgendaKind] = useState<AgendaKind>("EVENTO");
	const [agendaPriority, setAgendaPriority] =
		useState<AgendaPriority>("NORMAL");
	const [agendaScope, setAgendaScope] = useState<AgendaScope>(
		isFinanceiro ? "PERSONAL" : "GENERAL",
	);
	const [taskPriority, setTaskPriority] = useState<TaskPriority>("NORMAL");
	const [pageId, setPageId] = useState("");
	const [createdResult, setCreatedResult] =
		useState<VoiceCommandExecutionResult | null>(null);

	openRef.current = open;
	modeRef.current = mode;

	const voiceEndpointUrl = `${API_BASE_URL.replace(/\/+$/, "")}/voice/command`;

	function abortSpeechSession() {
		speechSeqRef.current += 1;
		speechRef.current?.abort();
		speechRef.current = null;
		setStarting(false);
		setListening(false);
	}

	function resetCommandState(nextMode: VoiceMode) {
		abortSpeechSession();
		setMode(nextMode);
		modeRef.current = nextMode;
		setTranscript("");
		latestTranscriptRef.current = "";
		setSpeechError("");
		setParsed(null);
		setIntent(nextMode === "agenda" ? "agenda" : "task");
		setTitle("");
		setStartsAtLocal("");
		setDueAtLocal("");
		setDurationMinutes(30);
		setAgendaKind("EVENTO");
		setAgendaPriority("NORMAL");
		setAgendaScope(isFinanceiro ? "PERSONAL" : "GENERAL");
		setTaskPriority("NORMAL");
		setCreatedResult(null);
		setCopiedUrl(false);
		resetParse();
		resetExecute();
	}

	// biome-ignore lint/correctness/useExhaustiveDependencies: resetCommandState é intencionalmente disparado apenas ao abrir/fechar ou receber novo atalho PWA.
	useEffect(() => {
		if (!open) {
			if (wasOpenRef.current) {
				abortSpeechSession();
			}
			wasOpenRef.current = false;
			return;
		}
		wasOpenRef.current = true;
		resetCommandState(initialMode);
	}, [open, initialMode, launchNonce, isFinanceiro, resetParse, resetExecute]);

	useEffect(() => {
		if (!pageId && activePages.length > 0) {
			setPageId(activePages[0].id);
		}
	}, [activePages, pageId]);

	useEffect(() => {
		return () => {
			speechSeqRef.current += 1;
			speechRef.current?.abort();
			speechRef.current = null;
		};
	}, []);

	function applyParsed(result: ParsedVoiceCommand) {
		setParsed(result);
		setIntent(result.intent);
		setTitle(result.title);
		setStartsAtLocal(toLocalDatetimeInput(result.starts_at));
		setDueAtLocal(toLocalDatetimeInput(result.due_at));
		setDurationMinutes(result.duration_minutes || 30);
		setAgendaKind(result.agenda_kind);
		setAgendaPriority(result.agenda_priority);
		setAgendaScope(isFinanceiro ? "PERSONAL" : result.agenda_scope);
		setTaskPriority(result.task_priority);
	}

	function interpretarTexto(textOverride?: string, modeOverride?: VoiceMode) {
		const texto = (textOverride ?? transcript).trim();
		if (texto.length < 2) {
			setSpeechError(
				"Fale ou digite pelo menos algumas palavras antes de interpretar.",
			);
			return;
		}
		setSpeechError("");
		setCreatedResult(null);
		parseMutation.mutate(
			{ transcript: texto, mode: modeOverride ?? mode },
			{
				onSuccess: applyParsed,
			},
		);
	}

	function toggleListening() {
		if (starting) {
			return;
		}

		if (listening) {
			speechRef.current?.stop();
			return;
		}

		// Garante limpeza completa antes de abrir uma 2ª gravação consecutiva.
		speechRef.current?.abort();
		speechRef.current = null;
		const seq = ++speechSeqRef.current;

		setStarting(true);
		setSpeechError("");
		setCreatedResult(null);
		latestTranscriptRef.current = "";

		const sessionSpeech = createSpeechSession({
			onStart: () => {
				if (seq !== speechSeqRef.current || !openRef.current) return;
				setStarting(false);
				setListening(true);
			},
			onEnd: () => {
				if (seq !== speechSeqRef.current || !openRef.current) return;
				speechRef.current = null;
				setStarting(false);
				setListening(false);
				const captured = latestTranscriptRef.current.trim();
				if (captured.length >= 2) {
					interpretarTexto(captured, modeRef.current);
				}
			},
			onTranscript: (text) => {
				if (seq !== speechSeqRef.current || !openRef.current) return;
				latestTranscriptRef.current = text;
				setTranscript(text);
			},
			onError: (message, code) => {
				if (seq !== speechSeqRef.current || !openRef.current) return;
				speechRef.current = null;
				setStarting(false);
				setListening(false);
				if (code !== "aborted") {
					setSpeechError(message);
					if (
						code === "start-timeout" ||
						code === "not-allowed" ||
						code === "service-not-allowed" ||
						code === "audio-capture"
					) {
						textareaRef.current?.focus();
					}
				}
			},
		});

		if (!sessionSpeech) {
			setStarting(false);
			setSpeechError(
				"Reconhecimento de voz direto não está disponível neste navegador. Use o microfone do teclado do celular no campo abaixo.",
			);
			return;
		}

		speechRef.current = sessionSpeech;
		try {
			sessionSpeech.start();
		} catch {
			if (seq === speechSeqRef.current) {
				speechRef.current = null;
				setStarting(false);
				setListening(false);
				setSpeechError(
					"Não foi possível iniciar o microfone agora. Tente novamente ou use o microfone do teclado.",
				);
			}
		}
	}

	function confirmarCriacao() {
		const cleanTitle = title.trim();
		if (!cleanTitle) return;

		if (listening || starting) {
			abortSpeechSession();
		}

		const safeDuration =
			Number.isFinite(durationMinutes) && durationMinutes >= 5
				? Math.min(durationMinutes, 720)
				: 30;
		const startsIso =
			intent === "agenda" ? fromLocalDatetimeInput(startsAtLocal) : null;
		const endsIso =
			startsIso && safeDuration > 0
				? new Date(
						new Date(startsIso).getTime() + safeDuration * 60_000,
					).toISOString()
				: null;
		const dueIso =
			intent === "task" ? fromLocalDatetimeInput(dueAtLocal) : null;

		executeMutation.mutate(
			{
				transcript: transcript.trim() || cleanTitle,
				mode,
				intent,
				title: cleanTitle,
				starts_at: startsIso,
				ends_at: endsIso,
				due_at: dueIso,
				duration_minutes: safeDuration,
				agenda_kind: agendaKind,
				agenda_priority: agendaPriority,
				agenda_scope: isFinanceiro ? "PERSONAL" : agendaScope,
				task_priority: taskPriority,
				...(intent === "task" && pageId ? { page_id: pageId } : {}),
			},
			{
				onSuccess: (result) => {
					setCreatedResult(result);
				},
			},
		);
	}

	function abrirResultadoCriado() {
		if (!createdResult) return;
		onClose();
		if (createdResult.intent === "agenda") {
			const parsedStart = new Date(createdResult.event.starts_at);
			const targetDate = Number.isNaN(parsedStart.getTime())
				? dayKey(new Date().toISOString())
				: dayKey(createdResult.event.starts_at);
			if (createdResult.event.scope === "PERSONAL") {
				void navigate({
					to: "/agenda-pessoal",
					search: {
						view: "semana",
						date: targetDate,
					},
				});
			} else {
				void navigate({
					to: "/agenda",
					search: {
						view: "semana",
						date: targetDate,
					},
				});
			}
			return;
		}
		void navigate({
			to: "/tarefas/$pageId",
			params: { pageId: createdResult.page_id },
			search: { view: "quadro", task: createdResult.task.id },
		});
	}

	async function copiarEndpoint() {
		try {
			await navigator.clipboard.writeText(voiceEndpointUrl);
			setCopiedUrl(true);
			window.setTimeout(() => setCopiedUrl(false), 2000);
		} catch {
			setCopiedUrl(false);
		}
	}

	const taskBlocked =
		intent === "task" &&
		(!hasTaskAccess || (taskPages.isSuccess && activePages.length === 0));

	return (
		<Dialog
			open={open}
			onClose={onClose}
			title="Comando por voz"
			description="Fale para criar uma tarefa ou um agendamento rapidamente no celular ou no computador."
			variant="bottom-sheet"
			className="sm:max-w-[540px]"
		>
			<div className="flex flex-col gap-4">
				{/* Seletor de modo */}
				<div
					role="tablist"
					aria-label="Tipo de comando por voz"
					className="grid grid-cols-3 gap-1.5 rounded-lg bg-ink-soft p-1"
				>
					{(["auto", "task", "agenda"] as VoiceMode[]).map((item) => {
						const active = mode === item;
						return (
							<button
								key={item}
								type="button"
								role="tab"
								aria-selected={active}
								onClick={() => setMode(item)}
								className={`rounded-md px-2 py-2 text-xs font-semibold transition-colors ${
									active
										? "bg-surface text-ink-strong shadow-xs"
										: "text-ink-muted hover:text-ink-strong"
								}`}
							>
								{MODE_LABELS[item]}
							</button>
						);
					})}
				</div>

				{/* Botão de microfone */}
				<div className="flex flex-col items-center gap-2 rounded-xl border border-line bg-canvas p-4 text-center">
					<button
						type="button"
						onClick={toggleListening}
						disabled={starting}
						aria-label={
							listening
								? "Parar gravação de voz"
								: starting
									? "Iniciando comando por voz"
									: "Iniciar comando por voz"
						}
						aria-pressed={listening}
						className={`relative flex size-16 items-center justify-center rounded-full text-white shadow-md transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 active:scale-95 disabled:opacity-70 ${
							listening
								? "animate-pulse bg-danger-600"
								: "bg-primary-500 hover:brightness-95"
						}`}
					>
						<svg
							aria-hidden="true"
							viewBox="0 0 24 24"
							className="size-7"
							fill="none"
							stroke="currentColor"
							strokeWidth="2"
							strokeLinecap="round"
							strokeLinejoin="round"
						>
							<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
							<path d="M19 10v2a7 7 0 0 1-14 0v-2" />
							<line x1="12" x2="12" y1="19" y2="22" />
						</svg>
					</button>
					<p className="text-xs font-semibold text-ink-strong">
						{starting
							? "Iniciando microfone…"
							: listening
								? "Ouvindo… toque para parar e interpretar"
								: speechSupported
									? "Toque no microfone e fale em português"
									: "Use o microfone do teclado do celular abaixo"}
					</p>
					<p className="text-[11px] text-ink-muted">
						Ex.: &ldquo;Agendar reunião com Solar Villa amanhã às 15h&rdquo; ou
						&ldquo;Criar tarefa enviar proposta prioridade alta&rdquo;
					</p>
				</div>

				{/* Aviso se sem suporte ou erro de microfone */}
				{!speechSupported ? (
					<output className="block rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
						Seu navegador não oferece captura de voz direta. Toque no campo
						abaixo e use o ícone de microfone do teclado do iPhone (Siri/Ditado)
						ou Android.
					</output>
				) : null}

				{speechError ? (
					<p
						role="alert"
						className="rounded-lg border border-danger-300 bg-danger-50 px-3 py-2 text-xs text-danger-800 dark:border-danger-700/60 dark:bg-danger-950/40 dark:text-danger-200"
					>
						{speechError}
					</p>
				) : null}

				{/* Campo de transcrição editável */}
				<Field
					label="Texto falado (editável)"
					hint="Você também pode ditar pelo teclado ou corrigir antes de interpretar."
				>
					<div className="flex gap-2">
						<textarea
							ref={textareaRef}
							rows={2}
							value={transcript}
							onChange={(event) => setTranscript(event.target.value)}
							placeholder="Ex.: Ligar para Carlos amanhã às 14h urgente"
							className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink-strong outline-none placeholder:text-ink-muted focus:border-primary-500"
						/>
					</div>
				</Field>

				<div className="flex justify-end gap-2">
					<Button
						type="button"
						variant="secondary"
						onClick={() => interpretarTexto()}
						disabled={parseMutation.isPending || transcript.trim().length < 2}
					>
						{parseMutation.isPending ? "Interpretando…" : "Interpretar"}
					</Button>
				</div>

				{parseMutation.isError ? (
					<p
						role="alert"
						className="rounded-lg border border-danger-300 bg-danger-50 px-3 py-2 text-xs text-danger-800 dark:border-danger-700/60 dark:bg-danger-950/40 dark:text-danger-200"
					>
						{getErrorMessage(
							parseMutation.error,
							"Não foi possível interpretar este comando agora.",
						)}
					</p>
				) : null}

				{/* Prévia editável após interpretação */}
				{parsed && !createdResult ? (
					<div
						data-testid="voice-preview"
						className="flex flex-col gap-3 rounded-xl border border-line bg-canvas p-3.5"
					>
						<div className="flex items-center justify-between gap-2">
							<span className="text-xs font-bold uppercase tracking-wide text-ink-muted">
								Prévia antes de salvar
							</span>
							<div className="flex gap-1">
								<button
									type="button"
									onClick={() => setIntent("task")}
									className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
										intent === "task"
											? "bg-primary-500 text-white"
											: "border border-line bg-surface text-ink-muted"
									}`}
								>
									Tarefa
								</button>
								<button
									type="button"
									onClick={() => setIntent("agenda")}
									className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
										intent === "agenda"
											? "bg-primary-500 text-white"
											: "border border-line bg-surface text-ink-muted"
									}`}
								>
									Agendamento
								</button>
							</div>
						</div>

						{parsed.warnings.length > 0 ? (
							<ul className="list-disc space-y-0.5 pl-4 text-xs text-amber-800 dark:text-amber-200">
								{parsed.warnings.map((warning) => (
									<li key={warning}>{warning}</li>
								))}
							</ul>
						) : null}

						<Field label="Título">
							<TextInput
								value={title}
								onChange={(event) => setTitle(event.target.value)}
								placeholder="Título"
							/>
						</Field>

						{intent === "agenda" ? (
							<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
								<Field label="Início">
									<TextInput
										type="datetime-local"
										value={startsAtLocal}
										onChange={(event) => setStartsAtLocal(event.target.value)}
									/>
								</Field>
								<Field label="Duração (min)">
									<TextInput
										type="number"
										min={5}
										max={720}
										value={durationMinutes}
										onChange={(event) =>
											setDurationMinutes(Number(event.target.value) || 30)
										}
									/>
								</Field>
								<Field label="Tipo">
									<select
										value={agendaKind}
										onChange={(event) =>
											setAgendaKind(event.target.value as AgendaKind)
										}
										className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink-strong outline-none focus:border-primary-500"
									>
										{AGENDA_KINDS.map((kind) => (
											<option key={kind} value={kind}>
												{AGENDA_KIND_LABELS[kind]}
											</option>
										))}
									</select>
								</Field>
								<Field label="Prioridade">
									<select
										value={agendaPriority}
										onChange={(event) =>
											setAgendaPriority(event.target.value as AgendaPriority)
										}
										className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink-strong outline-none focus:border-primary-500"
									>
										{(["NORMAL", "ATENCAO", "URGENTE"] as AgendaPriority[]).map(
											(priority) => (
												<option key={priority} value={priority}>
													{PRIORITY_LABELS[priority]}
												</option>
											),
										)}
									</select>
								</Field>
								{!isFinanceiro ? (
									<Field label="Agenda" className="sm:col-span-2">
										<select
											value={agendaScope}
											onChange={(event) =>
												setAgendaScope(event.target.value as AgendaScope)
											}
											className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink-strong outline-none focus:border-primary-500"
										>
											<option value="GENERAL">Agenda do Time</option>
											<option value="PERSONAL">Minha Agenda Pessoal</option>
										</select>
									</Field>
								) : (
									<p className="text-xs text-ink-muted sm:col-span-2">
										O perfil Financeiro cria agendamentos diretamente na Agenda
										Pessoal.
									</p>
								)}
							</div>
						) : (
							<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
								<Field label="Prazo (opcional)">
									<TextInput
										type="datetime-local"
										value={dueAtLocal}
										onChange={(event) => setDueAtLocal(event.target.value)}
									/>
								</Field>
								<Field label="Prioridade">
									<select
										value={taskPriority}
										onChange={(event) =>
											setTaskPriority(event.target.value as TaskPriority)
										}
										className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink-strong outline-none focus:border-primary-500"
									>
										{(
											["BAIXA", "NORMAL", "ALTA", "URGENTE"] as TaskPriority[]
										).map((priority) => (
											<option key={priority} value={priority}>
												{TASK_PRIORITY_LABELS[priority]}
											</option>
										))}
									</select>
								</Field>
								<Field label="Página de tarefas" className="sm:col-span-2">
									{!hasTaskAccess ? (
										<p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
											Você ainda não tem acesso ao módulo Tarefas. Peça
											liberação ao Administrador ou altere para Agendamento.
										</p>
									) : activePages.length === 0 ? (
										<p className="text-xs text-ink-muted">
											Nenhuma página de tarefas ativa disponível.
										</p>
									) : (
										<select
											value={pageId}
											onChange={(event) => setPageId(event.target.value)}
											className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink-strong outline-none focus:border-primary-500"
										>
											{activePages.map((page) => (
												<option key={page.id} value={page.id}>
													{page.name}
												</option>
											))}
										</select>
									)}
								</Field>
							</div>
						)}

						{executeMutation.isError ? (
							<p
								role="alert"
								className="rounded-lg border border-danger-300 bg-danger-50 px-3 py-2 text-xs text-danger-800 dark:border-danger-700/60 dark:bg-danger-950/40 dark:text-danger-200"
							>
								{getErrorMessage(
									executeMutation.error,
									"Não foi possível salvar o comando por voz.",
								)}
							</p>
						) : null}

						<Button
							type="button"
							onClick={confirmarCriacao}
							disabled={
								executeMutation.isPending || !title.trim() || taskBlocked
							}
							className="w-full"
						>
							{executeMutation.isPending
								? "Salvando…"
								: intent === "agenda"
									? "Criar agendamento"
									: "Criar tarefa"}
						</Button>
					</div>
				) : null}

				{/* Feedback de sucesso */}
				{createdResult ? (
					<output className="flex flex-col gap-3 rounded-xl border border-emerald-400 bg-emerald-50 p-4 dark:border-emerald-700 dark:bg-emerald-950/40">
						<p className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
							{createdResult.message}
						</p>
						<div className="flex flex-wrap gap-2">
							<Button type="button" onClick={abrirResultadoCriado}>
								{createdResult.intent === "agenda"
									? "Abrir na Agenda"
									: "Abrir Tarefa"}
							</Button>
							<Button
								type="button"
								variant="secondary"
								onClick={() => resetCommandState(mode)}
							>
								Novo comando
							</Button>
						</div>
					</output>
				) : null}

				{/* Guia expansível Siri / Google Assistente */}
				<details className="rounded-lg border border-line bg-surface px-3 py-2.5 text-xs text-ink-muted">
					<summary className="cursor-pointer font-semibold text-ink-strong">
						Usar com Siri (iPhone) e Google Assistente (Android)
					</summary>
					<div className="mt-2.5 flex flex-col gap-2.5 leading-relaxed">
						<div>
							<p className="font-semibold text-ink-strong">
								1. Atalhos no app instalado (iOS e Android)
							</p>
							<p>
								Ao instalar o NetProfissionais na tela inicial, mantenha o ícone
								pressionado para acessar{" "}
								<strong>&ldquo;Nova tarefa por voz&rdquo;</strong> e{" "}
								<strong>&ldquo;Novo agendamento por voz&rdquo;</strong>.
							</p>
						</div>
						<div>
							<p className="font-semibold text-ink-strong">
								2. Siri / Atalhos da Apple (iPhone)
							</p>
							<p>
								No app Atalhos, adicione <em>Ditar texto</em> →{" "}
								<em>Obter conteúdo de URL</em> com método <strong>POST</strong>,
								JSON <code>{'{ "transcript": "[Texto ditado]" }'}</code> e
								cabeçalho <code>Authorization: Bearer &lt;token&gt;</code>.
							</p>
							<div className="mt-1.5 flex items-center gap-2">
								<code className="min-w-0 flex-1 truncate rounded bg-canvas px-2 py-1 text-[11px] text-ink-strong">
									{voiceEndpointUrl}
								</code>
								<button
									type="button"
									onClick={() => void copiarEndpoint()}
									className="shrink-0 rounded border border-line bg-ink-soft px-2 py-1 text-[11px] font-semibold text-ink-strong hover:bg-line"
								>
									{copiedUrl ? "Copiado!" : "Copiar URL"}
								</button>
							</div>
						</div>
						<div>
							<p className="font-semibold text-ink-strong">
								3. Android / Google Assistente
							</p>
							<p>
								Crie um atalho ou rotina abrindo <code>/?voz=tarefa</code> ou{" "}
								<code>/?voz=agenda</code> para entrar direto com o microfone
								aberto.
							</p>
						</div>
					</div>
				</details>
			</div>
		</Dialog>
	);
}
