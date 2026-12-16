import { createFileRoute, redirect } from "@tanstack/react-router";
import { PageHeader } from "#/components/layout/PageHeader";
import { Card } from "#/components/ui/Card";
import { taskPagesQueryOptions } from "#/features/tasks/api";
import { TaskImportButton } from "#/features/tasks/TaskImportButton";
import { queryClient } from "#/lib/query-client";

/**
 * `/tarefas` não é uma tela: é o menu. Quem chega aqui com páginas é levado
 * para a primeira; quem chega sem nenhuma vê o aviso.
 */
export const Route = createFileRoute("/_app/tarefas/")({
	beforeLoad: async () => {
		const paginas = await queryClient
			.ensureQueryData(taskPagesQueryOptions())
			.catch(() => []);

		if (paginas.length > 0) {
			throw redirect({
				to: "/tarefas/$pageId",
				params: { pageId: paginas[0].id },
				search: { view: "quadro" },
			});
		}
	},
	component: TarefasSemPagina,
});

function TarefasSemPagina() {
	return (
		<>
			<PageHeader eyebrow="✅ TAREFAS" title="Tarefas" />
			<Card className="flex flex-col items-start gap-4 p-6">
				<p className="text-sm text-ink-muted">
					Nenhuma página de tarefas ainda.
				</p>
				<TaskImportButton variant="outline">
					Importar CSV do sistema antigo
				</TaskImportButton>
			</Card>
		</>
	);
}
