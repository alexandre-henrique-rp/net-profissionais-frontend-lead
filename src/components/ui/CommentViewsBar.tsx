import { useId, useState } from "react";
import { Avatar } from "./Avatar";

export interface CommentViewItem {
	user_id: string;
	name: string;
	avatar_url?: string | null;
	viewed_at: string;
}

export interface CommentViewsBarProps {
	views: CommentViewItem[];
	authorId?: string | null;
	authorName?: string;
	authorAvatarUrl?: string | null;
	createdAt?: string;
}

function formatViewedAt(iso: string): string {
	const data = new Date(iso);
	if (Number.isNaN(data.getTime())) return "";

	return data.toLocaleString("pt-BR", {
		day: "2-digit",
		month: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		timeZone: "America/Sao_Paulo",
	});
}

/**
 * Barra de visualizações exibida logo abaixo de **cada comentário**:
 * - Mostra os avatares de quem visualizou aquele comentário (autor + leitores),
 *   cada um com tooltip contendo nome e data/hora da visualização.
 * - Permite expandir uma lista detalhada com avatar, nome, marcação "(autor)"
 *   e horário exato de visualização.
 */
export function CommentViewsBar({
	views,
	authorId,
	authorName,
	authorAvatarUrl,
	createdAt,
}: CommentViewsBarProps) {
	const [expanded, setExpanded] = useState(false);
	const panelId = useId();

	// Fallback visual: se o backend antigo ainda não devolver `views`, exibe
	// ao menos o autor para consistência.
	const items: CommentViewItem[] =
		views.length > 0
			? views
			: authorId && authorName && createdAt
				? [
						{
							user_id: authorId,
							name: authorName,
							avatar_url: authorAvatarUrl,
							viewed_at: createdAt,
						},
					]
				: [];

	if (items.length === 0) return null;

	return (
		<div
			className="mt-1.5 flex flex-col gap-1.5"
			data-testid="comment-views-bar"
		>
			<div className="flex flex-wrap items-center gap-2">
				<div className="flex items-center -space-x-1">
					{items.map((view) => {
						const isAuthor = Boolean(authorId && view.user_id === authorId);
						const when = formatViewedAt(view.viewed_at);
						const tooltipText = `${view.name}${isAuthor ? " (autor)" : ""}${when ? ` · ${when}` : ""}`;

						return (
							<span
								key={view.user_id}
								title={tooltipText}
								data-testid="comment-viewer-avatar"
								className="group/viewer relative inline-flex rounded-full ring-2 ring-canvas transition-transform hover:z-10 hover:scale-110"
							>
								<Avatar
									name={view.name}
									src={view.avatar_url}
									size="xs"
									className="!size-5"
								/>
								<span
									role="tooltip"
									className="pointer-events-none invisible absolute bottom-full left-1/2 z-30 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-md bg-ink-strong px-2 py-1 text-[10px] font-semibold text-surface opacity-0 shadow-md transition-opacity group-hover/viewer:visible group-hover/viewer:opacity-100"
								>
									{view.name}
									{isAuthor ? " (autor)" : ""}
								</span>
							</span>
						);
					})}
				</div>

				<button
					type="button"
					aria-expanded={expanded}
					aria-controls={panelId}
					onClick={() => setExpanded((current) => !current)}
					className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2 py-0.5 text-[10px] font-semibold text-ink-muted transition-colors hover:border-line-strong hover:text-ink-strong focus-visible:outline-2 focus-visible:outline-accent-500"
				>
					<span aria-hidden="true">👁</span>
					<span>
						{items.length}{" "}
						{items.length === 1 ? "visualização" : "visualizações"}
					</span>
				</button>
			</div>

			{expanded ? (
				<ul
					id={panelId}
					aria-label="Lista de visualizações do comentário"
					className="grid gap-1 rounded-lg border border-line bg-surface p-2 shadow-xs"
				>
					{items.map((view) => {
						const isAuthor = Boolean(authorId && view.user_id === authorId);
						const when = formatViewedAt(view.viewed_at);

						return (
							<li
								key={view.user_id}
								className="flex items-center justify-between gap-2 text-[11px]"
							>
								<span className="flex min-w-0 items-center gap-2">
									<Avatar name={view.name} src={view.avatar_url} size="xs" />
									<span className="truncate font-semibold text-ink-strong">
										{view.name}
										{isAuthor ? (
											<span className="ml-1 font-normal text-ink-muted">
												(autor)
											</span>
										) : null}
									</span>
								</span>
								{when ? (
									<span className="shrink-0 text-[10px] text-ink-muted">
										{when}
									</span>
								) : null}
							</li>
						);
					})}
				</ul>
			) : null}
		</div>
	);
}
