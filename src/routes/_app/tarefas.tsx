import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { taskAccessQueryOptions } from "#/features/tasks/api";
import { queryClient } from "#/lib/query-client";

/**
 * Casca das rotas de tarefas.
 *
 * O guard de acesso ao módulo vale para o índice e para a página: sem acesso,
 * qualquer `/tarefas…` volta para o dashboard. O quadro (colunas e cards)
 * entra na etapa 4.
 */
export const Route = createFileRoute("/_app/tarefas")({
	beforeLoad: async () => {
		const acesso = await queryClient
			.ensureQueryData(taskAccessQueryOptions())
			.catch(() => ({ has_access: false }));

		if (!acesso.has_access) {
			throw redirect({ to: "/dashboard" });
		}
	},
	component: () => <Outlet />,
});
