import { createFileRoute, redirect } from "@tanstack/react-router";
import { z } from "zod";
import { AgendaWorkspace } from "#/features/agenda/AgendaWorkspace";
import { getSession } from "#/lib/session";

export const Route = createFileRoute("/_app/agenda")({
	validateSearch: z.object({
		view: z.enum(["mes", "semana", "dia"]).catch("semana"),
		date: z.string().optional(),
	}),
	beforeLoad: async ({ search }) => {
		const session = await getSession();
		// Financeiro não acessa a agenda geral: é direcionado para a sua agenda pessoal.
		if (session?.operationalRole === "FINANCEIRO") {
			throw redirect({
				to: "/agenda-pessoal",
				search: {
					view: search.view,
					...(search.date ? { date: search.date } : {}),
				},
			});
		}
	},
	component: AgendaPage,
});

/**
 * Agenda compartilhada do time (`Tela 07-A` do Penpot).
 *
 * Três visões — mês, semana e dia — com o estado na URL (`?view=&date=`), para
 * que o link da agenda possa ser compartilhado. Todos veem todos os eventos; a
 * cor do evento é a do dono.
 */
function AgendaPage() {
	const { view, date } = Route.useSearch();
	const navigate = Route.useNavigate();

	return (
		<AgendaWorkspace
			scope="GENERAL"
			view={view}
			date={date}
			onNavigateSearch={(search) => {
				void navigate({ search: { view: search.view, date: search.date } });
			}}
		/>
	);
}
