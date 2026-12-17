import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { CommissionsPage } from "#/features/finance/CommissionsPage";
import { canUseFinance, currentMonth } from "#/features/finance/data";
import { getSession } from "#/lib/session";

export const Route = createFileRoute("/_app/comissoes")({
	beforeLoad: async () => {
		const session = await getSession();
		if (!session || !canUseFinance(session.operationalRole)) {
			throw redirect({ to: "/dashboard" });
		}
	},
	validateSearch: z.object({
		month: z
			.string()
			.regex(/^\d{4}-\d{2}$/)
			.optional()
			.catch(undefined),
	}),
	component: ComissoesRoute,
});

function ComissoesRoute() {
	const { month } = Route.useSearch();
	const navigate = useNavigate({ from: Route.fullPath });
	return (
		<CommissionsPage
			month={month ?? currentMonth()}
			onMonthChange={(next) => void navigate({ search: { month: next } })}
		/>
	);
}
