import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "#/components/ui/Button";
import { CommentChat } from "#/components/ui/CommentChat";
import { sessionQueryOptions } from "#/lib/session";
import {
	AGENDA_COMMENT_MAX_LENGTH,
	type AgendaEvent,
	useAgendaEventDetails,
	useCreateAgendaComment,
	useDeleteAgendaComment,
	useMarkAgendaCommentsViewed,
	useUpdateAgendaComment,
} from "./api";

function errorMessage(error: unknown, fallback: string): string {
	if (error && typeof error === "object" && "message" in error) {
		const message = (error as { message?: unknown }).message;
		if (typeof message === "string" && message.length > 0) return message;
	}

	return fallback;
}

export interface AgendaEventCommentsProps {
	event: AgendaEvent;
	open: boolean;
	readOnly?: boolean;
}

/** Conversa do agendamento com a mesma experiência usada em Tarefas. */
export function AgendaEventComments({
	event,
	open,
	readOnly = false,
}: AgendaEventCommentsProps) {
	const { data: session } = useQuery(sessionQueryOptions());
	const details = useAgendaEventDetails(event.id, open);
	const createComment = useCreateAgendaComment(event.id);
	const updateComment = useUpdateAgendaComment(event.id);
	const deleteComment = useDeleteAgendaComment(event.id);
	const markCommentsViewed = useMarkAgendaCommentsViewed(event.id);
	const [failure, setFailure] = useState("");

	const canModify = (authorId: string | null) =>
		!readOnly &&
		Boolean(session) &&
		(session?.operationalRole === "ADMIN" ||
			session?.userId === event.owner.id ||
			(authorId !== null && authorId === session?.userId));

	if (details.isPending) {
		return (
			<output className="text-[12px] text-ink-muted">
				Carregando comentários…
			</output>
		);
	}

	if (details.isError) {
		return (
			<div
				role="alert"
				className="rounded-md border border-brand-500 bg-brand-50 p-3"
			>
				<p className="text-[12px] font-semibold text-brand-600">
					Não foi possível carregar os comentários do agendamento.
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
		);
	}

	const comments = (details.data?.comments ?? []).map((comment) => ({
		...comment,
		updated_at: comment.updated_at ?? comment.created_at,
	}));

	return (
		<div className="grid gap-3">
			{failure ? (
				<p
					role="alert"
					className="rounded-md border border-brand-500 bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-600"
				>
					{failure}
				</p>
			) : null}

			<CommentChat
				comments={comments}
				currentUserId={session?.userId}
				creating={createComment.isPending}
				canCreate={!readOnly}
				canModify={canModify}
				onMarkViewed={(ids) => markCommentsViewed.mutate(ids)}
				onCreate={(content, callbacks) => {
					setFailure("");
					createComment.mutate(content, {
						onSuccess: () => callbacks?.onSuccess?.(),
						onError: (error) =>
							setFailure(
								errorMessage(error, "Não foi possível publicar o comentário."),
							),
					});
				}}
				onUpdate={(input, callbacks) => {
					setFailure("");
					updateComment.mutate(input, {
						onSuccess: () => callbacks?.onSuccess?.(),
						onError: (error) =>
							setFailure(
								errorMessage(error, "Não foi possível editar o comentário."),
							),
					});
				}}
				onDelete={(commentId) => {
					setFailure("");
					deleteComment.mutate(commentId, {
						onError: (error) =>
							setFailure(
								errorMessage(error, "Não foi possível excluir o comentário."),
							),
					});
				}}
			/>
		</div>
	);
}

export interface AgendaEventCommentDraftProps {
	comment: string;
	onCommentChange: (next: string) => void;
	disabled?: boolean;
}

/** Comentário inicial do evento novo, isolado na aba Comentários. */
export function AgendaEventCommentDraft({
	comment,
	onCommentChange,
	disabled = false,
}: AgendaEventCommentDraftProps) {
	return (
		<div className="grid gap-2 rounded-lg border border-line bg-canvas/50 p-3.5">
			<label
				htmlFor="agenda-initial-comment"
				className="text-[12px] font-bold text-ink-strong"
			>
				Comentário inicial (opcional)
			</label>
			<textarea
				id="agenda-initial-comment"
				rows={5}
				disabled={disabled}
				maxLength={AGENDA_COMMENT_MAX_LENGTH}
				value={comment}
				onChange={(change) => onCommentChange(change.target.value)}
				placeholder="Deixe um comentário ou instrução para a equipe…"
				className="min-h-32 w-full resize-y rounded-md border border-line-strong bg-surface px-3 py-2 text-[12px] font-medium text-ink-strong outline-none placeholder:text-ink-muted focus:border-accent-500"
			/>
			<span className="text-right text-[10px] text-ink-muted">
				{comment.length}/{AGENDA_COMMENT_MAX_LENGTH} caracteres
			</span>
		</div>
	);
}
