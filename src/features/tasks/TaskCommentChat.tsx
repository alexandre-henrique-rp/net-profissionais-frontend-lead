import {
	CommentChat,
	type CommentChatProps,
} from "#/components/ui/CommentChat";
import type { TaskViewItem } from "./data";

export type { FormatoChat } from "#/components/ui/CommentChat";
export {
	aplicarFormatacaoTexto,
	COMENTARIO_MAX_CHARS,
} from "#/components/ui/CommentChat";

export interface TaskCommentChatProps extends CommentChatProps {
	/** Mantido por compatibilidade; as visualizações relevantes são por comentário. */
	views?: TaskViewItem[];
}

/** Compatibilidade do módulo Tarefas com o chat compartilhado. */
export function TaskCommentChat({
	views: _views,
	...props
}: TaskCommentChatProps) {
	return <CommentChat {...props} />;
}
