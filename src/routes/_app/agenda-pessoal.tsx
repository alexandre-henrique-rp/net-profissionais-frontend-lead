import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { AgendaWorkspace } from "#/features/agenda/AgendaWorkspace";

export const Route = createFileRoute("/_app/agenda-pessoal")({
	validateSearch: z.object({
		view: z.enum(["mes", "semana", "dia"]).catch("semana"),
		date: z.string().optional(),
		owner: z.string().optional(),
	}),
	component: AgendaPessoalPage,
});

/**
 * Agenda pessoal: cada usuário gerencia apenas os próprios compromissos.
 *
 * O Administrador visualiza a própria agenda pessoal por padrão e pode alternar
 * para visualizar (em modo somente leitura) a agenda pessoal de outros usuários.
 */
function AgendaPessoalPage() {
	const { view, date, owner } = Route.useSearch();
	const navigate = Route.useNavigate();

	return (
		<AgendaWorkspace
			scope="PERSONAL"
			view={view}
			date={date}
			owner={owner}
			onNavigateSearch={(search) => {
				void navigate({ search });
			}}
		/>
	);
}
