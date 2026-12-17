import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";
import { z } from "zod";
import { canUseFinance } from "#/features/finance/data";
import {
	WonDealsPage,
	type WonDealsSearch,
} from "#/features/finance/WonDealsPage";
import { getSession } from "#/lib/session";

export const Route = createFileRoute("/_app/faturamento")({
	beforeLoad: async () => {
		const session = await getSession();
		if (!session || !canUseFinance(session.operationalRole)) {
			throw redirect({ to: "/dashboard" });
		}
	},
	validateSearch: z.object({
		status: z
			.enum(["ALL", "A_FATURAR", "PARCIAL", "FATURADO", "VENCIDO", "PAGO"])
			.optional()
			.catch(undefined),
		seller: z.string().optional(),
		month: z
			.string()
			.regex(/^\d{4}-\d{2}$/)
			.optional()
			.catch(undefined),
		q: z.string().optional(),
		page: z.number().int().min(1).optional().catch(undefined),
		deal: z.string().optional(),
	}),
	component: FaturamentoRoute,
});

function FaturamentoRoute() {
	const search = Route.useSearch();
	const navigate = useNavigate({ from: Route.fullPath });
	const onSearchChange = useCallback(
		(patch: Partial<WonDealsSearch>) =>
			void navigate({ search: (prev) => ({ ...prev, ...patch }) }),
		[navigate],
	);
	return (
		<WonDealsPage
			search={{
				...search,
				status: search.status ?? "ALL",
				page: search.page ?? 1,
			}}
			onSearchChange={onSearchChange}
		/>
	);
}
