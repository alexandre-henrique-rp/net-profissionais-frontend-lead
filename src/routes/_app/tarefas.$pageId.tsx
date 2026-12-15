import { createFileRoute, Link } from "@tanstack/react-router";
import { PageHeader } from "#/components/layout/PageHeader";
import { Card } from "#/components/ui/Card";
import { useTaskAccess, useTaskPages } from "#/features/tasks/api";

/**
 * Página de tarefas. O quadro (colunas e cards) entra na etapa 4; por enquanto
 * a rota existe para o link do menu ter destino — o guard de acesso ao módulo
 * é o da casca (`tarefas.tsx`).
 */
export const Route = createFileRoute("/_app/tarefas/$pageId")({
	component: TarefasPagina,
});

function TarefasPagina() {
	const { pageId } = Route.useParams();
	const acesso = useTaskAccess();
	const paginas = useTaskPages(acesso.data?.has_access === true);
	const pagina = (paginas.data ?? []).find((item) => item.id === pageId);

	if (paginas.isPending) {
		return <p className="text-sm text-ink-muted">Carregando a página…</p>;
	}

	if (paginas.isError) {
		return (
			<Card className="p-6">
				<p className="text-sm text-ink-muted">
					Não foi possível carregar esta página. Tente de novo.
				</p>
			</Card>
		);
	}

	if (!pagina) {
		return (
			<Card className="p-6">
				<p className="text-sm text-ink-muted">
					Esta página não existe ou não está disponível para você.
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

	return (
		<>
			<PageHeader eyebrow="✅ TAREFAS" title={pagina.name} />
			<Card className="p-6">
				<p className="text-sm text-ink-muted">
					Esta página ainda não tem tarefas.
				</p>
			</Card>
		</>
	);
}
