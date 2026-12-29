import { useQuery } from "@tanstack/react-query";
import {
	type ChangeEvent,
	type KeyboardEvent,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";
import { Avatar } from "#/components/ui/Avatar";
import { Button } from "#/components/ui/Button";
import { CommentViewsBar } from "#/components/ui/CommentViewsBar";
import { sessionQueryOptions } from "#/lib/session";
import {
	AGENDA_ATTACHMENT_ACCEPT,
	AGENDA_ATTACHMENT_MAX_BYTES,
	AGENDA_COMMENT_MAX_LENGTH,
	AGENDA_SUBTASK_MAX_LENGTH,
	AGENDA_TIMEZONE,
	type AgendaAttachment,
	type AgendaEvent,
	downloadAgendaAttachment,
	formatFileSize,
	useAgendaEventDetails,
	useCreateAgendaComment,
	useCreateAgendaSubtask,
	useDeleteAgendaAttachment,
	useDeleteAgendaComment,
	useDeleteAgendaSubtask,
	useMarkAgendaCommentsViewed,
	useUpdateAgendaSubtask,
	useUploadAgendaAttachment,
} from "./api";

function extractErrorMessage(error: unknown, fallback: string): string {
	if (error && typeof error === "object" && "message" in error) {
		const message = (error as { message?: unknown }).message;
		if (typeof message === "string" && message.length > 0) {
			return message;
		}
	}

	return fallback;
}

function formatDateTime(iso: string): string {
	return new Intl.DateTimeFormat("pt-BR", {
		timeZone: AGENDA_TIMEZONE,
		day: "2-digit",
		month: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
	}).format(new Date(iso));
}

export interface AgendaEventExtrasProps {
	event: AgendaEvent;
	open: boolean;
	readOnly?: boolean;
}

/**
 * Painel colaborativo de evento já salvo: subtarefas, anexos e comentários.
 *
 * Todos os botões usam `type="button"` para não acionar nenhum `<form>` pai.
 */
export function AgendaEventExtras({
	event,
	open,
	readOnly = false,
}: AgendaEventExtrasProps) {
	const { data: session } = useQuery(sessionQueryOptions());
	const details = useAgendaEventDetails(event.id, open);

	const createSubtask = useCreateAgendaSubtask(event.id);
	const updateSubtask = useUpdateAgendaSubtask(event.id);
	const deleteSubtask = useDeleteAgendaSubtask(event.id);
	const createComment = useCreateAgendaComment(event.id);
	const deleteComment = useDeleteAgendaComment(event.id);
	const markCommentsViewed = useMarkAgendaCommentsViewed(event.id);
	const uploadAttachment = useUploadAgendaAttachment(event.id);
	const markedCommentsRef = useRef<Set<string>>(new Set());
	const markCommentsMutateRef = useRef(markCommentsViewed.mutate);
	markCommentsMutateRef.current = markCommentsViewed.mutate;
	const deleteAttachment = useDeleteAgendaAttachment(event.id);

	const [subtaskTitle, setSubtaskTitle] = useState("");
	const [commentText, setCommentText] = useState("");
	const [sectionError, setSectionError] = useState<string | null>(null);
	const [downloadingId, setDownloadingId] = useState<string | null>(null);

	const subtaskInputId = useId();
	const commentInputId = useId();
	const attachmentInputId = useId();

	const canCollaborate =
		!readOnly &&
		Boolean(session) &&
		(session?.operationalRole === "ADMIN" ||
			session?.userId === event.owner.id ||
			event.participants.some((p) => p.id === session?.userId));

	const canComment = !readOnly;

	const canManageEntry = (authorId: string | null) =>
		!readOnly &&
		Boolean(session) &&
		(session?.operationalRole === "ADMIN" ||
			session?.userId === event.owner.id ||
			(authorId !== null && authorId === session?.userId));

	const subtasks = details.data?.subtasks ?? [];
	const comments = details.data?.comments ?? [];
	const attachments = details.data?.attachments ?? [];
	const completedCount = subtasks.filter((item) => item.completed).length;

	useEffect(() => {
		if (!open || !session?.userId || comments.length === 0) return;

		const pendentes = comments
			.filter(
				(comment) =>
					!markedCommentsRef.current.has(comment.id) &&
					!(comment.views ?? []).some(
						(view) => view.user_id === session.userId,
					),
			)
			.map((comment) => comment.id);

		if (pendentes.length === 0) return;
		for (const id of pendentes) markedCommentsRef.current.add(id);
		markCommentsMutateRef.current(pendentes);
	}, [open, session?.userId, comments]);

	async function handleAddSubtask() {
		const titulo = subtaskTitle.trim();
		if (!titulo) return;

		setSectionError(null);
		try {
			await createSubtask.mutateAsync(titulo);
			setSubtaskTitle("");
		} catch (error) {
			setSectionError(
				extractErrorMessage(error, "Não foi possível adicionar a subtarefa."),
			);
		}
	}

	async function handleAddComment() {
		const texto = commentText.trim();
		if (!texto) return;

		setSectionError(null);
		try {
			await createComment.mutateAsync(texto);
			setCommentText("");
		} catch (error) {
			setSectionError(
				extractErrorMessage(error, "Não foi possível enviar o comentário."),
			);
		}
	}

	async function handleFilesChange(change: ChangeEvent<HTMLInputElement>) {
		const files = Array.from(change.target.files ?? []);
		change.target.value = "";
		if (files.length === 0) return;

		setSectionError(null);

		for (const file of files) {
			if (file.size > AGENDA_ATTACHMENT_MAX_BYTES) {
				setSectionError(`O arquivo "${file.name}" excede o limite de 10 MB.`);
				continue;
			}

			try {
				await uploadAttachment.mutateAsync(file);
			} catch (error) {
				setSectionError(
					extractErrorMessage(error, `Não foi possível enviar "${file.name}".`),
				);
			}
		}
	}

	async function handleDownload(attachment: AgendaAttachment) {
		setSectionError(null);
		setDownloadingId(attachment.id);
		try {
			await downloadAgendaAttachment(event.id, attachment);
		} catch (error) {
			setSectionError(
				extractErrorMessage(error, "Não foi possível baixar o arquivo."),
			);
		} finally {
			setDownloadingId(null);
		}
	}

	function onSubtaskKeyDown(keyEvent: KeyboardEvent<HTMLInputElement>) {
		if (keyEvent.key !== "Enter") return;
		keyEvent.preventDefault();
		void handleAddSubtask();
	}

	return (
		<div className="mt-5 grid gap-5 border-t border-line pt-5">
			{sectionError ? (
				<p
					role="alert"
					className="rounded-md border border-brand-500 bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-600"
				>
					{sectionError}
				</p>
			) : null}

			{details.isPending ? (
				<output className="text-[12px] text-ink-muted">
					Carregando subtarefas, anexos e comentários…
				</output>
			) : null}

			{details.isError ? (
				<div
					role="alert"
					className="rounded-md border border-brand-500 bg-brand-50 p-3"
				>
					<p className="text-[12px] font-semibold text-brand-600">
						Não foi possível carregar os itens adicionais do agendamento.
					</p>
					<Button
						type="button"
						size="sm"
						variant="outline"
						className="mt-2"
						onClick={() => void details.refetch()}
					>
						Tentar novamente
					</Button>
				</div>
			) : null}

			{/* Subtarefas */}
			<section
				aria-labelledby={`${subtaskInputId}-heading`}
				className="grid gap-2.5"
			>
				<div className="flex items-center justify-between gap-2">
					<h3
						id={`${subtaskInputId}-heading`}
						className="text-[12px] font-bold text-ink-strong"
					>
						Subtarefas
					</h3>
					{subtasks.length > 0 ? (
						<span className="text-[11px] font-semibold text-ink-muted">
							{completedCount}/{subtasks.length} concluídas
						</span>
					) : null}
				</div>

				{subtasks.length === 0 && !details.isPending ? (
					<p className="text-[11px] text-ink-muted">
						Nenhuma subtarefa adicionada.
					</p>
				) : (
					<ul className="grid gap-1.5">
						{subtasks.map((subtask) => (
							<li
								key={subtask.id}
								className="flex items-center justify-between gap-2 rounded-md border border-line bg-canvas px-3 py-2"
							>
								<label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-[12px]">
									<input
										type="checkbox"
										checked={subtask.completed}
										disabled={!canCollaborate || updateSubtask.isPending}
										onChange={(change) =>
											updateSubtask.mutate({
												subtaskId: subtask.id,
												completed: change.target.checked,
											})
										}
										className="size-4 shrink-0 accent-accent-500"
									/>
									<span
										className={`min-w-0 flex-1 break-words font-medium ${
											subtask.completed
												? "text-ink-muted line-through"
												: "text-ink-strong"
										}`}
									>
										{subtask.title}
									</span>
								</label>
								{canCollaborate ? (
									<button
										type="button"
										aria-label={`Remover subtarefa ${subtask.title}`}
										disabled={deleteSubtask.isPending}
										onClick={() => deleteSubtask.mutate(subtask.id)}
										className="shrink-0 rounded-sm px-1.5 py-0.5 text-[11px] font-semibold text-ink-muted hover:bg-surface hover:text-brand-600"
									>
										Excluir
									</button>
								) : null}
							</li>
						))}
					</ul>
				)}

				{canCollaborate ? (
					<div className="flex flex-col gap-2 sm:flex-row">
						<input
							id={subtaskInputId}
							type="text"
							maxLength={AGENDA_SUBTASK_MAX_LENGTH}
							value={subtaskTitle}
							onChange={(change) => setSubtaskTitle(change.target.value)}
							onKeyDown={onSubtaskKeyDown}
							placeholder="Adicionar subtarefa…"
							aria-label="Nova subtarefa"
							className="h-10 min-w-0 flex-1 rounded-md border border-line-strong bg-canvas px-3 text-[12px] font-medium text-ink-strong outline-none placeholder:text-ink-muted focus:border-accent-500"
						/>
						<Button
							type="button"
							size="sm"
							variant="outline"
							disabled={createSubtask.isPending || !subtaskTitle.trim()}
							onClick={() => void handleAddSubtask()}
						>
							{createSubtask.isPending ? "Adicionando…" : "Adicionar"}
						</Button>
					</div>
				) : null}
			</section>

			{/* Arquivos */}
			<section
				aria-labelledby={`${attachmentInputId}-heading`}
				className="grid gap-2.5"
			>
				<div className="flex flex-wrap items-center justify-between gap-2">
					<h3
						id={`${attachmentInputId}-heading`}
						className="text-[12px] font-bold text-ink-strong"
					>
						Arquivos anexados
					</h3>
					{canCollaborate ? (
						<label
							htmlFor={attachmentInputId}
							className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-line-strong bg-canvas px-3 text-[11px] font-semibold text-ink-strong transition-colors hover:border-accent-500"
						>
							<input
								id={attachmentInputId}
								type="file"
								multiple
								accept={AGENDA_ATTACHMENT_ACCEPT}
								disabled={uploadAttachment.isPending}
								onChange={(change) => void handleFilesChange(change)}
								className="sr-only"
							/>
							{uploadAttachment.isPending ? "Enviando…" : "+ Anexar arquivo"}
						</label>
					) : null}
				</div>

				{attachments.length === 0 && !details.isPending ? (
					<p className="text-[11px] text-ink-muted">
						Nenhum arquivo anexado (PDF, imagem, documento ou planilha até 10
						MB).
					</p>
				) : (
					<ul className="grid gap-1.5">
						{attachments.map((attachment) => (
							<li
								key={attachment.id}
								className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-canvas px-3 py-2 text-[12px]"
							>
								<div className="min-w-0 flex-1">
									<p className="truncate font-semibold text-ink-strong">
										{attachment.file_name}
									</p>
									<p className="text-[10px] text-ink-muted">
										{formatFileSize(attachment.size_bytes)} · enviado por{" "}
										{attachment.author_name}
									</p>
								</div>
								<div className="flex shrink-0 items-center gap-1.5">
									<Button
										type="button"
										size="sm"
										variant="ghost"
										disabled={downloadingId === attachment.id}
										onClick={() => void handleDownload(attachment)}
									>
										{downloadingId === attachment.id ? "Baixando…" : "Baixar"}
									</Button>
									{canManageEntry(attachment.author_id) ? (
										<button
											type="button"
											aria-label={`Excluir arquivo ${attachment.file_name}`}
											disabled={deleteAttachment.isPending}
											onClick={() => deleteAttachment.mutate(attachment.id)}
											className="rounded-sm px-2 py-1 text-[11px] font-semibold text-ink-muted hover:bg-surface hover:text-brand-600"
										>
											Excluir
										</button>
									) : null}
								</div>
							</li>
						))}
					</ul>
				)}
			</section>

			{/* Comentários */}
			<section
				aria-labelledby={`${commentInputId}-heading`}
				className="grid gap-2.5"
			>
				<h3
					id={`${commentInputId}-heading`}
					className="text-[12px] font-bold text-ink-strong"
				>
					Comentários
				</h3>

				{comments.length === 0 && !details.isPending ? (
					<p className="text-[11px] text-ink-muted">
						Ainda não há comentários neste agendamento.
					</p>
				) : (
					<ul className="grid gap-2">
						{comments.map((comment) => (
							<li
								key={comment.id}
								className="rounded-md border border-line bg-canvas px-3 py-2.5 text-[12px]"
							>
								<div className="flex items-center justify-between gap-2">
									<span className="flex min-w-0 items-center gap-2 font-bold text-ink-strong">
										<Avatar
											name={comment.author_name}
											src={comment.author_avatar_url}
											size="xs"
										/>
										<span className="truncate">{comment.author_name}</span>
									</span>
									<div className="flex items-center gap-2">
										<span className="text-[10px] text-ink-muted">
											{formatDateTime(comment.created_at)}
										</span>
										{canManageEntry(comment.author_id) ? (
											<button
												type="button"
												aria-label={`Excluir comentário de ${comment.author_name}`}
												disabled={deleteComment.isPending}
												onClick={() => deleteComment.mutate(comment.id)}
												className="rounded-sm px-1.5 py-0.5 text-[10px] font-semibold text-ink-muted hover:bg-surface hover:text-brand-600"
											>
												Excluir
											</button>
										) : null}
									</div>
								</div>
								<p className="mt-1 whitespace-pre-line break-words text-ink">
									{comment.content}
								</p>
								<CommentViewsBar
									views={comment.views ?? []}
									authorId={comment.author_id}
									authorName={comment.author_name}
									authorAvatarUrl={comment.author_avatar_url}
									createdAt={comment.created_at}
								/>
							</li>
						))}
					</ul>
				)}

				{canComment ? (
					<div className="grid gap-2">
						<textarea
							id={commentInputId}
							rows={2}
							maxLength={AGENDA_COMMENT_MAX_LENGTH}
							value={commentText}
							onChange={(change) => setCommentText(change.target.value)}
							placeholder="Escreva um comentário sobre este agendamento…"
							aria-label="Novo comentário"
							className="min-h-16 w-full resize-y rounded-md border border-line-strong bg-canvas px-3 py-2 text-[12px] font-medium text-ink-strong outline-none placeholder:text-ink-muted focus:border-accent-500"
						/>
						<div className="flex items-center justify-between gap-2">
							<span className="text-[10px] text-ink-muted">
								{commentText.length}/{AGENDA_COMMENT_MAX_LENGTH} caracteres
							</span>
							<Button
								type="button"
								size="sm"
								variant="outline"
								disabled={createComment.isPending || !commentText.trim()}
								onClick={() => void handleAddComment()}
							>
								{createComment.isPending ? "Enviando…" : "Comentar"}
							</Button>
						</div>
					</div>
				) : null}
			</section>
		</div>
	);
}

export interface DraftSubtaskItem {
	id: string;
	title: string;
}

export interface DraftFileItem {
	id: string;
	file: File;
}

export interface AgendaEventExtrasDraftProps {
	subtasks: DraftSubtaskItem[];
	onSubtasksChange: (next: DraftSubtaskItem[]) => void;
	files: DraftFileItem[];
	onFilesChange: (next: DraftFileItem[]) => void;
	comment: string;
	onCommentChange: (next: string) => void;
	disabled?: boolean;
}

/**
 * Rascunho de subtarefas, arquivos e comentário inicial ao criar novo evento.
 * Os itens são enviados ao backend logo após a criação do agendamento.
 */
export function AgendaEventExtrasDraft({
	subtasks,
	onSubtasksChange,
	files,
	onFilesChange,
	comment,
	onCommentChange,
	disabled = false,
}: AgendaEventExtrasDraftProps) {
	const [subtaskDraft, setSubtaskDraft] = useState("");
	const [draftError, setDraftError] = useState<string | null>(null);
	const nextDraftId = useRef(0);
	const subtaskInputId = useId();
	const fileInputId = useId();
	const commentInputId = useId();

	function nextId(prefix: string): string {
		nextDraftId.current += 1;
		return `${prefix}-${nextDraftId.current}`;
	}

	function addSubtask() {
		const titulo = subtaskDraft.trim();
		if (!titulo) return;
		onSubtasksChange([...subtasks, { id: nextId("sub"), title: titulo }]);
		setSubtaskDraft("");
	}

	function handleFilePick(change: ChangeEvent<HTMLInputElement>) {
		const picked = Array.from(change.target.files ?? []);
		change.target.value = "";
		if (picked.length === 0) return;

		setDraftError(null);
		const valid: DraftFileItem[] = [];

		for (const file of picked) {
			if (file.size > AGENDA_ATTACHMENT_MAX_BYTES) {
				setDraftError(
					`O arquivo "${file.name}" excede o limite de 10 MB e não foi incluído.`,
				);
				continue;
			}
			valid.push({ id: nextId("file"), file });
		}

		if (valid.length > 0) {
			onFilesChange([...files, ...valid]);
		}
	}

	return (
		<div className="grid gap-4 rounded-lg border border-line bg-canvas/50 p-3.5">
			{draftError ? (
				<p
					role="alert"
					className="rounded-md border border-brand-500 bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-600"
				>
					{draftError}
				</p>
			) : null}

			<div className="grid gap-2">
				<label
					htmlFor={subtaskInputId}
					className="text-[12px] font-bold text-ink-strong"
				>
					Subtarefas (opcional)
				</label>
				<div className="flex flex-col gap-2 sm:flex-row">
					<input
						id={subtaskInputId}
						type="text"
						disabled={disabled}
						maxLength={AGENDA_SUBTASK_MAX_LENGTH}
						value={subtaskDraft}
						onChange={(change) => setSubtaskDraft(change.target.value)}
						onKeyDown={(keyEvent) => {
							if (keyEvent.key === "Enter") {
								keyEvent.preventDefault();
								addSubtask();
							}
						}}
						placeholder="Adicionar subtarefa inicial…"
						aria-label="Nova subtarefa inicial"
						className="h-10 min-w-0 flex-1 rounded-md border border-line-strong bg-canvas px-3 text-[12px] font-medium text-ink-strong outline-none placeholder:text-ink-muted focus:border-accent-500"
					/>
					<Button
						type="button"
						size="sm"
						variant="outline"
						disabled={disabled || !subtaskDraft.trim()}
						onClick={addSubtask}
					>
						Adicionar subtarefa
					</Button>
				</div>
				{subtasks.length > 0 ? (
					<ul className="grid gap-1.5">
						{subtasks.map((item) => (
							<li
								key={item.id}
								className="flex items-center justify-between gap-2 rounded-md border border-line bg-surface px-3 py-1.5 text-[12px]"
							>
								<span className="min-w-0 flex-1 break-words font-medium text-ink-strong">
									{item.title}
								</span>
								<button
									type="button"
									aria-label={`Remover subtarefa ${item.title}`}
									disabled={disabled}
									onClick={() =>
										onSubtasksChange(
											subtasks.filter((atual) => atual.id !== item.id),
										)
									}
									className="text-[11px] font-semibold text-ink-muted hover:text-brand-600"
								>
									Remover
								</button>
							</li>
						))}
					</ul>
				) : null}
			</div>

			<div className="grid gap-2">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<span className="text-[12px] font-bold text-ink-strong">
						Arquivos (opcional)
					</span>
					<label
						htmlFor={fileInputId}
						className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 text-[11px] font-semibold text-ink-strong transition-colors hover:border-accent-500"
					>
						<input
							id={fileInputId}
							type="file"
							multiple
							accept={AGENDA_ATTACHMENT_ACCEPT}
							disabled={disabled}
							onChange={handleFilePick}
							className="sr-only"
						/>
						+ Selecionar arquivos
					</label>
				</div>
				{files.length > 0 ? (
					<ul className="grid gap-1.5">
						{files.map((item) => (
							<li
								key={item.id}
								className="flex items-center justify-between gap-2 rounded-md border border-line bg-surface px-3 py-1.5 text-[12px]"
							>
								<span className="min-w-0 flex-1 truncate font-medium text-ink-strong">
									{item.file.name}{" "}
									<span className="text-[10px] text-ink-muted">
										({formatFileSize(item.file.size)})
									</span>
								</span>
								<button
									type="button"
									aria-label={`Remover arquivo ${item.file.name}`}
									disabled={disabled}
									onClick={() =>
										onFilesChange(files.filter((atual) => atual.id !== item.id))
									}
									className="text-[11px] font-semibold text-ink-muted hover:text-brand-600"
								>
									Remover
								</button>
							</li>
						))}
					</ul>
				) : null}
			</div>

			<div className="grid gap-1.5">
				<label
					htmlFor={commentInputId}
					className="text-[12px] font-bold text-ink-strong"
				>
					Comentário inicial (opcional)
				</label>
				<textarea
					id={commentInputId}
					rows={2}
					disabled={disabled}
					maxLength={AGENDA_COMMENT_MAX_LENGTH}
					value={comment}
					onChange={(change) => onCommentChange(change.target.value)}
					placeholder="Deixe um comentário ou instrução para a equipe…"
					className="min-h-16 w-full resize-y rounded-md border border-line-strong bg-surface px-3 py-2 text-[12px] font-medium text-ink-strong outline-none placeholder:text-ink-muted focus:border-accent-500"
				/>
			</div>
		</div>
	);
}
