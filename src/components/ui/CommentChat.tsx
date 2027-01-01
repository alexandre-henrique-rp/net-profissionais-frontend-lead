import {
	type FormEvent,
	type ReactNode,
	useEffect,
	useRef,
	useState,
} from "react";
import { Avatar } from "#/components/ui/Avatar";
import { Button } from "#/components/ui/Button";
import {
	type CommentViewItem,
	CommentViewsBar,
} from "#/components/ui/CommentViewsBar";

export interface CommentItem {
	id: string;
	author_id: string | null;
	author_name: string;
	author_avatar_url?: string | null;
	content: string;
	created_at: string;
	updated_at: string;
	views?: CommentViewItem[];
}

interface CommentGroup {
	date: string;
	comments: CommentItem[];
}

function shortTime(iso: string): string {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return "";

	return date.toLocaleTimeString("pt-BR", {
		hour: "2-digit",
		minute: "2-digit",
		timeZone: "America/Sao_Paulo",
	});
}

function groupCommentsByDate(comments: CommentItem[]): CommentGroup[] {
	const groups = new Map<string, CommentItem[]>();

	for (const comment of comments) {
		const date = new Date(comment.created_at);
		if (Number.isNaN(date.getTime())) continue;

		const key = date.toLocaleDateString("pt-BR", {
			day: "2-digit",
			month: "2-digit",
			year: "numeric",
			timeZone: "America/Sao_Paulo",
		});
		const current = groups.get(key);
		if (current) current.push(comment);
		else groups.set(key, [comment]);
	}

	return [...groups.entries()].map(([date, items]) => ({
		date,
		comments: items,
	}));
}

export type FormatoChat =
	| "negrito"
	| "italico"
	| "tachado"
	| "codigo"
	| "citacao"
	| "lista"
	| "lista-numerada";

export const COMENTARIO_MAX_CHARS = 1000;

export interface CommentChatProps {
	comments: CommentItem[];
	currentUserId?: string;
	creating: boolean;
	canCreate?: boolean;
	canModify: (authorId: string | null) => boolean;
	onCreate: (content: string, callbacks?: { onSuccess?: () => void }) => void;
	onUpdate: (
		input: { id: string; content: string },
		callbacks?: { onSuccess?: () => void },
	) => void;
	onDelete: (commentId: string) => void;
	onMarkViewed?: (commentIds: string[]) => void;
}

/**
 * Aplica formatação leve no texto selecionado do compositor, respeitando o
 * limite máximo de caracteres aceito pelo backend.
 */
export function aplicarFormatacaoTexto(
	valor: string,
	inicio: number,
	fim: number,
	tipo: FormatoChat,
): { texto: string; selecaoInicio: number; selecaoFim: number } {
	const start = Math.max(0, Math.min(inicio, fim, valor.length));
	const end = Math.max(start, Math.min(Math.max(inicio, fim), valor.length));
	const antes = valor.slice(0, start);
	const selecionado = valor.slice(start, end);
	const depois = valor.slice(end);

	let resultado: string;
	let novoInicio: number;
	let novoFim: number;

	if (
		tipo === "negrito" ||
		tipo === "italico" ||
		tipo === "tachado" ||
		tipo === "codigo"
	) {
		const marca =
			tipo === "negrito"
				? "**"
				: tipo === "italico"
					? "*"
					: tipo === "tachado"
						? "~~"
						: "`";
		const miolo = selecionado || "texto";
		const trecho = `${marca}${miolo}${marca}`;
		resultado = `${antes}${trecho}${depois}`;
		novoInicio = start + marca.length;
		novoFim = novoInicio + miolo.length;
	} else {
		const bloco = selecionado || "item";
		const linhas = bloco.split("\n");
		const formatadas = linhas.map((linha, indice) => {
			if (tipo === "citacao") return `> ${linha}`;
			if (tipo === "lista") return `- ${linha}`;
			return `${indice + 1}. ${linha}`;
		});
		const trecho = formatadas.join("\n");
		const precisaQuebraAntes = antes.length > 0 && !antes.endsWith("\n");
		const prefixo = precisaQuebraAntes ? "\n" : "";
		resultado = `${antes}${prefixo}${trecho}${depois}`;
		novoInicio = start + prefixo.length;
		novoFim = novoInicio + trecho.length;
	}

	if (resultado.length > COMENTARIO_MAX_CHARS) {
		return { texto: valor, selecaoInicio: start, selecaoFim: end };
	}

	return {
		texto: resultado,
		selecaoInicio: novoInicio,
		selecaoFim: novoFim,
	};
}

/**
 * Renderiza formatação inline segura (`**negrito**`, `*itálico*`, `~~tachado~~`,
 * `` `código` ``) usando apenas elementos React.
 */
function renderInline(linha: string, prefixoKey: string): ReactNode[] {
	const padrao = /(\*\*[^*\n]+\*\*|~~[^~\n]+~~|`[^`\n]+`|\*[^*\n]+\*)/g;
	const nos: ReactNode[] = [];
	let ultimoIndice = 0;
	let contador = 0;

	for (const match of linha.matchAll(padrao)) {
		const indice = match.index ?? 0;

		if (indice > ultimoIndice) {
			nos.push(linha.slice(ultimoIndice, indice));
		}

		const token = match[0];
		const key = `${prefixoKey}-${contador}`;
		contador += 1;

		if (token.startsWith("**") && token.endsWith("**")) {
			nos.push(<strong key={key}>{token.slice(2, -2)}</strong>);
		} else if (token.startsWith("~~") && token.endsWith("~~")) {
			nos.push(<s key={key}>{token.slice(2, -2)}</s>);
		} else if (token.startsWith("`") && token.endsWith("`")) {
			nos.push(
				<code
					key={key}
					className="rounded bg-ink-soft px-1 py-0.5 font-mono text-[12px] text-ink-strong"
				>
					{token.slice(1, -1)}
				</code>,
			);
		} else if (token.startsWith("*") && token.endsWith("*")) {
			nos.push(<em key={key}>{token.slice(1, -1)}</em>);
		}

		ultimoIndice = indice + token.length;
	}

	if (ultimoIndice < linha.length) {
		nos.push(linha.slice(ultimoIndice));
	}

	return nos.length > 0 ? nos : [linha];
}

/** Renderiza quebras de linha, citações e listas sem HTML cru. */
function ConteudoFormatado({ texto }: { texto: string }) {
	const linhas = texto.split("\n");
	const blocos: ReactNode[] = [];
	let i = 0;

	while (i < linhas.length) {
		const linha = linhas[i];

		if (linha.startsWith("> ")) {
			const citadas: { linha: number; texto: string }[] = [];
			const inicio = i;

			while (i < linhas.length && linhas[i].startsWith("> ")) {
				citadas.push({ linha: i, texto: linhas[i].slice(2) });
				i += 1;
			}

			blocos.push(
				<blockquote
					key={`q-${inicio}`}
					className="border-l-2 border-line-strong pl-2.5 text-[13px] italic text-ink-muted"
				>
					{citadas.map((item) => (
						<p
							key={`ql-${item.linha}`}
							className="whitespace-pre-wrap break-words"
						>
							{renderInline(item.texto, `q-${item.linha}`)}
						</p>
					))}
				</blockquote>,
			);
			continue;
		}

		if (linha.startsWith("- ")) {
			const itens: { linha: number; texto: string }[] = [];
			const inicio = i;

			while (i < linhas.length && linhas[i].startsWith("- ")) {
				itens.push({ linha: i, texto: linhas[i].slice(2) });
				i += 1;
			}

			blocos.push(
				<ul
					key={`ul-${inicio}`}
					className="list-disc space-y-0.5 pl-5 text-[13px] text-ink-strong"
				>
					{itens.map((item) => (
						<li key={`uli-${item.linha}`} className="break-words">
							{renderInline(item.texto, `ul-${item.linha}`)}
						</li>
					))}
				</ul>,
			);
			continue;
		}

		if (/^\d+\.\s/.test(linha)) {
			const itens: { linha: number; texto: string }[] = [];
			const inicio = i;

			while (i < linhas.length && /^\d+\.\s/.test(linhas[i])) {
				itens.push({ linha: i, texto: linhas[i].replace(/^\d+\.\s/, "") });
				i += 1;
			}

			blocos.push(
				<ol
					key={`ol-${inicio}`}
					className="list-decimal space-y-0.5 pl-5 text-[13px] text-ink-strong"
				>
					{itens.map((item) => (
						<li key={`oli-${item.linha}`} className="break-words">
							{renderInline(item.texto, `ol-${item.linha}`)}
						</li>
					))}
				</ol>,
			);
			continue;
		}

		const paragrafo: { linha: number; texto: string }[] = [];
		const inicio = i;

		while (
			i < linhas.length &&
			!linhas[i].startsWith("> ") &&
			!linhas[i].startsWith("- ") &&
			!/^\d+\.\s/.test(linhas[i])
		) {
			paragrafo.push({ linha: i, texto: linhas[i] });
			i += 1;
		}

		blocos.push(
			<div
				key={`p-${inicio}`}
				className="space-y-1 text-[13px] leading-relaxed text-ink-strong"
			>
				{paragrafo.map((parte) => (
					<p
						key={`pl-${parte.linha}`}
						className="min-h-[1em] whitespace-pre-wrap break-words"
					>
						{parte.texto === ""
							? "\u00A0"
							: renderInline(parte.texto, `p-${parte.linha}`)}
					</p>
				))}
			</div>,
		);
	}

	return <div className="flex flex-col gap-1.5">{blocos}</div>;
}

/**
 * Aba Comentários no formato de chat com divisores de data em pílula, feed
 * alinhado por autor com avatar, indicador "Visto por" e compositor fixo com
 * barra de formatação e opção "Pressione Enter para enviar".
 */
export function CommentChat({
	comments,
	currentUserId,
	creating,
	canCreate = true,
	canModify,
	onCreate,
	onUpdate,
	onDelete,
	onMarkViewed,
}: CommentChatProps) {
	const [novoComentario, setNovoComentario] = useState("");
	const [enterEnvia, setEnterEnvia] = useState(true);
	const [editando, setEditando] = useState<{
		id: string;
		texto: string;
	} | null>(null);
	const listaRef = useRef<HTMLDivElement>(null);
	const textareaRef = useRef<HTMLTextAreaElement>(null);
	const markedRef = useRef<Set<string>>(new Set());
	const onMarkViewedRef = useRef(onMarkViewed);
	onMarkViewedRef.current = onMarkViewed;

	const grupos = groupCommentsByDate(comments);
	const ultimoId = comments.at(-1)?.id;

	useEffect(() => {
		const lista = listaRef.current;

		if (lista && ultimoId !== undefined) {
			lista.scrollTop = lista.scrollHeight;
		}
	}, [ultimoId]);

	// Registra automaticamente quais comentários o usuário visualizou.
	useEffect(() => {
		if (!onMarkViewedRef.current || comments.length === 0) return;

		const pendentes = comments.filter((comentario) => {
			if (markedRef.current.has(comentario.id)) return false;
			if (!currentUserId) return false;
			return !(comentario.views ?? []).some(
				(view) => view.user_id === currentUserId,
			);
		});

		if (pendentes.length === 0) return;

		const registrar = (ids: string[]) => {
			const novos = ids.filter((id) => !markedRef.current.has(id));
			if (novos.length === 0) return;
			for (const id of novos) markedRef.current.add(id);
			onMarkViewedRef.current?.(novos);
		};

		if (typeof IntersectionObserver === "undefined") {
			registrar(pendentes.map((item) => item.id));
			return;
		}

		const pendentesSet = new Set(pendentes.map((item) => item.id));
		const observer = new IntersectionObserver(
			(entries) => {
				const visiveis = entries
					.filter((entry) => entry.isIntersecting)
					.map((entry) =>
						(entry.target as HTMLElement).getAttribute("data-comment-id"),
					)
					.filter((id): id is string => Boolean(id && pendentesSet.has(id)));
				if (visiveis.length > 0) registrar(visiveis);
			},
			{ root: listaRef.current, threshold: 0.25 },
		);

		const nos =
			listaRef.current?.querySelectorAll<HTMLElement>("[data-comment-id]") ??
			[];
		for (const no of nos) {
			const id = no.getAttribute("data-comment-id");
			if (id && pendentesSet.has(id)) observer.observe(no);
		}

		return () => observer.disconnect();
	}, [comments, currentUserId]);

	function aplicarFormato(tipo: FormatoChat) {
		const campo = textareaRef.current;
		const inicio = campo?.selectionStart ?? novoComentario.length;
		const fim = campo?.selectionEnd ?? novoComentario.length;
		const proximo = aplicarFormatacaoTexto(novoComentario, inicio, fim, tipo);

		setNovoComentario(proximo.texto);

		if (campo) {
			window.requestAnimationFrame(() => {
				campo.focus();
				campo.setSelectionRange(proximo.selecaoInicio, proximo.selecaoFim);
			});
		}
	}

	function publicar(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();

		const limpo = novoComentario.trim();

		if (limpo === "") return;

		onCreate(limpo, {
			onSuccess: () => setNovoComentario(""),
		});
	}

	function salvarEdicao(comentarioId: string) {
		const texto = (editando?.texto ?? "").trim();

		if (texto === "") return;

		onUpdate(
			{ id: comentarioId, content: texto },
			{
				onSuccess: () => setEditando(null),
			},
		);
	}

	const botoesToolbar: {
		tipo: FormatoChat;
		rotulo: string;
		conteudo: ReactNode;
		extraClass?: string;
	}[] = [
		{
			tipo: "negrito",
			rotulo: "Negrito",
			conteudo: "B",
			extraClass: "font-black",
		},
		{
			tipo: "italico",
			rotulo: "Itálico",
			conteudo: "I",
			extraClass: "italic font-serif",
		},
		{
			tipo: "tachado",
			rotulo: "Tachado",
			conteudo: "S",
			extraClass: "line-through",
		},
		{
			tipo: "citacao",
			rotulo: "Citação",
			conteudo: "❞",
		},
		{
			tipo: "lista",
			rotulo: "Lista com marcadores",
			conteudo: "•≡",
		},
		{
			tipo: "lista-numerada",
			rotulo: "Lista numerada",
			conteudo: "1.",
		},
		{
			tipo: "codigo",
			rotulo: "Código",
			conteudo: "<>",
			extraClass: "font-mono text-[11px]",
		},
	];

	return (
		<section
			aria-label="Comentários"
			className="flex min-h-[420px] flex-1 flex-col overflow-hidden rounded-xl border border-line bg-canvas"
		>
			<div
				ref={listaRef}
				className="flex flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-4 py-4"
			>
				{grupos.length === 0 ? (
					<div className="flex flex-1 items-center justify-center py-8">
						<p className="text-center text-xs text-ink-muted">
							Nenhum comentário ainda. Comece a conversa.
						</p>
					</div>
				) : null}

				{grupos.map((grupo) => (
					<div key={grupo.date} className="flex flex-col gap-3">
						<div className="flex items-center gap-3">
							<span className="h-px flex-1 bg-line" aria-hidden="true" />
							<h3 className="rounded-full border border-line bg-surface px-3 py-0.5 text-[11px] font-semibold text-ink-muted shadow-2xs">
								{grupo.date}
							</h3>
							<span className="h-px flex-1 bg-line" aria-hidden="true" />
						</div>

						{grupo.comments.map((comentario) => {
							const emEdicao = editando?.id === comentario.id;

							return (
								<article
									key={comentario.id}
									data-comment-id={comentario.id}
									className="group flex items-start gap-3"
								>
									<Avatar
										name={comentario.author_name}
										src={comentario.author_avatar_url}
										size="sm"
										className="mt-0.5 !size-8 !text-[11px]"
									/>
									<div className="min-w-0 flex-1">
										<div className="mb-1 flex flex-wrap items-center justify-between gap-2">
											<div className="flex flex-wrap items-baseline gap-2">
												<span className="text-[13px] font-bold text-ink-strong">
													{comentario.author_name}
												</span>
												<span className="text-[11px] text-ink-muted">
													{shortTime(comentario.created_at)}
												</span>
												{comentario.updated_at !== comentario.created_at ? (
													<span className="text-[11px] text-ink-subtle">
														editado
													</span>
												) : null}
											</div>

											{canModify(comentario.author_id) && !emEdicao ? (
												<div className="flex items-center gap-2.5">
													<button
														type="button"
														onClick={() =>
															setEditando({
																id: comentario.id,
																texto: comentario.content,
															})
														}
														className="text-[11px] font-semibold text-ink-muted hover:text-ink-strong"
													>
														Editar
													</button>
													<button
														type="button"
														aria-label={`Excluir comentário de ${comentario.author_name}`}
														onClick={() => onDelete(comentario.id)}
														className="text-[11px] font-semibold text-ink-muted hover:text-brand-600"
													>
														Excluir
													</button>
												</div>
											) : null}
										</div>

										{emEdicao ? (
											<div className="flex flex-col gap-2">
												<textarea
													aria-label={`Editar comentário de ${comentario.author_name}`}
													value={editando?.texto ?? ""}
													onChange={(event) =>
														setEditando({
															id: comentario.id,
															texto: event.target.value,
														})
													}
													rows={3}
													maxLength={COMENTARIO_MAX_CHARS}
													className="w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-[13px] text-ink-strong outline-none focus:border-accent-500"
												/>
												<div className="flex gap-2">
													<Button
														size="sm"
														onClick={() => salvarEdicao(comentario.id)}
													>
														Salvar
													</Button>
													<Button
														size="sm"
														variant="outline"
														onClick={() => setEditando(null)}
													>
														Cancelar
													</Button>
												</div>
											</div>
										) : (
											<ConteudoFormatado texto={comentario.content} />
										)}

										<CommentViewsBar
											views={comentario.views ?? []}
											authorId={comentario.author_id}
											authorName={comentario.author_name}
											authorAvatarUrl={comentario.author_avatar_url}
											createdAt={comentario.created_at}
										/>
									</div>
								</article>
							);
						})}
					</div>
				))}
			</div>

			{canCreate ? (
				<form
					onSubmit={publicar}
					className="shrink-0 border-t border-line bg-surface"
				>
					<div
						role="toolbar"
						aria-label="Formatação da mensagem"
						className="flex flex-wrap items-center gap-0.5 border-b border-line/70 px-2.5 py-1.5"
					>
						{botoesToolbar.map((botao) => (
							<button
								key={botao.tipo}
								type="button"
								aria-label={botao.rotulo}
								title={botao.rotulo}
								onClick={() => aplicarFormato(botao.tipo)}
								className={`flex h-7 min-w-7 items-center justify-center rounded px-1.5 text-[12px] font-semibold text-ink-muted transition-colors hover:bg-canvas hover:text-ink-strong ${
									botao.extraClass ?? ""
								}`}
							>
								{botao.conteudo}
							</button>
						))}
					</div>

					<div className="px-3 pt-2">
						<label htmlFor="novo-comentario" className="sr-only">
							Novo comentário
						</label>
						<textarea
							ref={textareaRef}
							id="novo-comentario"
							aria-label="Novo comentário"
							value={novoComentario}
							onChange={(event) => setNovoComentario(event.target.value)}
							onKeyDown={(event) => {
								if (enterEnvia && event.key === "Enter" && !event.shiftKey) {
									event.preventDefault();
									event.currentTarget.form?.requestSubmit();
								} else if (
									!enterEnvia &&
									(event.ctrlKey || event.metaKey) &&
									event.key === "Enter"
								) {
									event.preventDefault();
									event.currentTarget.form?.requestSubmit();
								}
							}}
							rows={3}
							maxLength={COMENTARIO_MAX_CHARS}
							placeholder="Escreva uma mensagem..."
							className="w-full resize-none bg-transparent text-[13px] text-ink-strong placeholder:text-ink-muted outline-none"
						/>
					</div>

					<div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/70 px-3 py-2">
						<span className="text-[11px] text-ink-subtle">
							{novoComentario.length > 0
								? `${novoComentario.length}/${COMENTARIO_MAX_CHARS}`
								: ""}
						</span>

						<div className="flex flex-wrap items-center gap-3">
							<label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-ink-muted select-none">
								<input
									type="checkbox"
									checked={enterEnvia}
									onChange={(event) => setEnterEnvia(event.target.checked)}
									className="size-3.5 rounded border-line-strong accent-accent-500"
								/>
								<span>Pressione Enter para enviar</span>
							</label>
							<Button
								type="submit"
								size="sm"
								disabled={novoComentario.trim() === "" || creating}
							>
								Enviar
							</Button>
						</div>
					</div>
				</form>
			) : null}
		</section>
	);
}
