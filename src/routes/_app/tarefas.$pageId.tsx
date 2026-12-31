import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { PageHeader } from "#/components/layout/PageHeader";
import { Button } from "#/components/ui/Button";
import { Card } from "#/components/ui/Card";
import { TextInput } from "#/components/ui/Field";
import {
	taskBoardQueryKey,
	useTaskAccess,
	useTaskBoard,
} from "#/features/tasks/api";
import { TaskBoard } from "#/features/tasks/TaskBoard";
import { TaskDrawer } from "#/features/tasks/TaskDrawer";
import { TaskListView } from "#/features/tasks/TaskListView";
import { TaskPageMembersDialog } from "#/features/tasks/TaskPageMembersDialog";
import { subscribeRealtime } from "#/lib/realtime";
import { useSession } from "#/lib/session";

const tarefasSearchSchema = z.object({
	view: z.enum(["quadro", "lista"]).catch("quadro"),
	/** Tarefa aberta pelo link da notificação de lembrete. */
	task: z.string().optional(),
});

/**
 * Página de tarefas: o quadro (colunas e cards) e a visão Lista, com a busca
 * interna e o botão de membros (Administrador). O guard de acesso ao módulo é
 * o da casca (`tarefas.tsx`).
 */
export const Route = createFileRoute("/_app/tarefas/$pageId")({
	validateSearch: tarefasSearchSchema,
	component: TarefasPagina,
});

function TarefasPagina() {
	const { pageId } = Route.useParams();
	const { view, task } = Route.useSearch();
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const session = useSession();
	const acesso = useTaskAccess();
	const board = useTaskBoard(pageId, acesso.data?.has_access === true);
	const [busca, setBusca] = useState("");
	const [membrosAbertos, setMembrosAbertos] = useState(false);
	const [tarefaAberta, setTarefaAberta] = useState<string | null>(task ?? null);
	const isAdmin = session.operationalRole === "ADMIN";

	// A notificação de lembrete abre a tarefa direto pelo link.
	useEffect(() => {
		if (task) setTarefaAberta(task);
	}, [task]);

	// Se a página aberta for excluída em outra sessão, limpa o quadro e volta ao dashboard.
	useEffect(() => {
		return subscribeRealtime("tasks.changed", (payload) => {
			if (
				typeof payload === "object" &&
				payload !== null &&
				"scope" in payload &&
				"action" in payload &&
				"page_id" in payload &&
				payload.scope === "pages" &&
				payload.action === "deleted" &&
				payload.page_id === pageId
			) {
				queryClient.removeQueries({ queryKey: taskBoardQueryKey(pageId) });
				void navigate({ to: "/dashboard", replace: true });
			}
		});
	}, [navigate, pageId, queryClient]);

	if (board.isPending) {
		return <p className="text-sm text-ink-muted">Carregando o quadro…</p>;
	}

	if (board.isError || !board.data) {
		return (
			<Card className="p-6">
				<p className="text-sm text-ink-muted">
					Não foi possível carregar esta página. Ela pode não existir ou não
					estar disponível para você.
				</p>
				<Link
					to="/dashboard"
					className="mt-3 inline-block text-xs font-bold text-accent-500 hover:underline"
				>
					Voltar ao painel
				</Link>
			</Card>
		);
	}

	const quadro = board.data;

	return (
		<div
			className={
				view === "quadro"
					? "flex h-[calc(100dvh-10.5rem-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] min-h-[28rem] min-w-0 flex-col gap-3 lg:h-full lg:min-h-0"
					: "flex min-h-full min-w-0 flex-col gap-3 lg:h-full lg:min-h-0"
			}
		>
			<PageHeader
				eyebrow="✅ TAREFAS"
				title={quadro.page.name}
				actions={
					isAdmin ? (
						<Button variant="outline" onClick={() => setMembrosAbertos(true)}>
							Membros
						</Button>
					) : undefined
				}
			/>

			<div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
				<TextInput
					value={busca}
					onChange={(event) => setBusca(event.target.value)}
					aria-label="Buscar tarefas"
					placeholder="Buscar tarefas"
					className="h-9 w-full sm:max-w-xs"
				/>

				<div className="flex w-full gap-1 sm:ml-auto sm:w-auto">
					<Button
						size="sm"
						className="flex-1 sm:flex-initial"
						variant={view === "quadro" ? "primary" : "outline"}
						onClick={() =>
							void navigate({
								to: "/tarefas/$pageId",
								params: { pageId },
								search: { view: "quadro" },
								replace: true,
							})
						}
					>
						Quadro
					</Button>
					<Button
						size="sm"
						className="flex-1 sm:flex-initial"
						variant={view === "lista" ? "primary" : "outline"}
						onClick={() =>
							void navigate({
								to: "/tarefas/$pageId",
								params: { pageId },
								search: { view: "lista" },
								replace: true,
							})
						}
					>
						Lista
					</Button>
				</div>
			</div>

			{view === "quadro" ? (
				<TaskBoard
					pageId={pageId}
					board={quadro}
					busca={busca}
					onOpenTask={setTarefaAberta}
				/>
			) : (
				<TaskListView
					pageId={pageId}
					board={quadro}
					busca={busca}
					onOpenTask={setTarefaAberta}
				/>
			)}

			<TaskDrawer
				taskId={tarefaAberta}
				pageId={pageId}
				onClose={() => {
					setTarefaAberta(null);
					if (task) {
						void navigate({
							to: "/tarefas/$pageId",
							params: { pageId },
							search: { view },
							replace: true,
						});
					}
				}}
			/>

			<TaskPageMembersDialog
				pageId={pageId}
				open={membrosAbertos}
				onClose={() => setMembrosAbertos(false)}
			/>
		</div>
	);
}
