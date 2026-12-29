import type { OperationalRole } from "./session";

/**
 * Rotas do MVP por papel.
 *
 * Fonte: board `00-L.Navigation` da página `04. Ligth` do Penpot. O MVP tem
 * **4 rotas de tela** — Dashboard, Pool de Leads, Funil e Usuários — e o
 * Vendedor ainda tem as duas visões do funil (Kanban e Lista) na mesma rota,
 * diferenciadas pelo parâmetro `view` da URL.
 */
export interface NavItem {
	to: string;
	label: string;
	icon: string;
	badge?: number;
	/**
	 * Chave de contador real resolvida pela sidebar (pool, leads do meu funil,
	 * usuários pendentes, negócios ganhos a faturar).
	 */
	badgeKey?: "pool" | "my-pipeline" | "users-pending" | "to-bill";
	/** Parâmetros de URL que o item exige para contar como ativo. */
	search?: Record<string, string>;
	/**
	 * Item expansível: os filhos vêm do servidor, não de uma lista estática.
	 * `task-pages` = páginas de tarefas de que a pessoa é membro.
	 */
	submenuKey?: "task-pages";
}

export interface NavGroup {
	title: string;
	items: NavItem[];
}

export const NAVIGATION: Record<OperationalRole, NavGroup[]> = {
	ADMIN: [
		{
			title: "OPERAÇÃO COMERCIAL",
			items: [
				{ to: "/dashboard", label: "Dashboard Comercial", icon: "📈" },
				{
					to: "/leads-pool",
					label: "Pool de Leads",
					icon: "📥",
					badgeKey: "pool",
				},
				{ to: "/captura-cnpj", label: "Captura CNPJ", icon: "🏢" },
				{ to: "/pipeline", label: "Funil de Vendas", icon: "📊" },
				{ to: "/agenda", label: "Agenda do Time", icon: "📅" },
				{ to: "/agenda-pessoal", label: "Agenda Pessoal", icon: "🗓️" },
				{
					to: "/tarefas",
					label: "Tarefas",
					icon: "✅",
					submenuKey: "task-pages",
				},
			],
		},
		{
			// Faturamento, comissões e metas (ADR-011, ASM-173).
			title: "FINANCEIRO",
			items: [
				{
					to: "/faturamento",
					label: "Negócios Ganhos",
					icon: "🧾",
					badgeKey: "to-bill",
				},
				{ to: "/comissoes", label: "Comissões & Metas", icon: "🎯" },
			],
		},
		{
			title: "GESTÃO DA EQUIPE",
			items: [
				{
					to: "/users",
					label: "Usuários & Permissões",
					icon: "👥",
					badgeKey: "users-pending",
				},
			],
		},
	],
	VENDEDOR: [
		{
			title: "OPERAÇÃO COMERCIAL",
			items: [
				{ to: "/dashboard", label: "Dashboard do Vendedor", icon: "📊" },
				{
					to: "/leads-pool",
					label: "Pool de Leads",
					icon: "📥",
					badgeKey: "pool",
				},
				{ to: "/captura-cnpj", label: "Captura CNPJ", icon: "🏢" },
				{
					to: "/pipeline",
					label: "Meu Funil (Kanban)",
					icon: "📋",
					badgeKey: "my-pipeline",
					search: { view: "kanban" },
				},
				{
					to: "/pipeline",
					label: "Lista de Leads",
					icon: "📑",
					search: { view: "lista" },
				},
				{ to: "/agenda", label: "Agenda do Time", icon: "📅" },
				{ to: "/agenda-pessoal", label: "Agenda Pessoal", icon: "🗓️" },
				{
					to: "/tarefas",
					label: "Tarefas",
					icon: "✅",
					submenuKey: "task-pages",
				},
			],
		},
	],
	CAPTADOR: [
		{
			title: "PROSPECÇÃO & ENTRADA",
			items: [
				{ to: "/dashboard", label: "Dashboard do Captador", icon: "📈" },
				{
					to: "/leads-pool",
					label: "Pool de Leads",
					icon: "📥",
					badgeKey: "pool",
				},
				{ to: "/captura-cnpj", label: "Captura CNPJ", icon: "🏢" },
				{ to: "/agenda", label: "Agenda do Time", icon: "📅" },
				{ to: "/agenda-pessoal", label: "Agenda Pessoal", icon: "🗓️" },
				{
					to: "/tarefas",
					label: "Tarefas",
					icon: "✅",
					submenuKey: "task-pages",
				},
				{
					to: "/leads-pool",
					label: "Novo Lead (Busca CNPJ)",
					icon: "🏢",
					search: { novo: "1" },
				},
			],
		},
	],
	FINANCEIRO: [
		{
			// Board `09-D-L.Palette-Finance` (F0) — doc/mvp/09 §6.
			title: "FINANCEIRO",
			items: [
				{ to: "/dashboard", label: "Dashboard Financeiro", icon: "💰" },
				{
					to: "/faturamento",
					label: "Negócios Ganhos",
					icon: "🧾",
					badgeKey: "to-bill",
				},
				{ to: "/comissoes", label: "Comissões & Metas", icon: "🎯" },
			],
		},
		{
			title: "OPERAÇÃO COMERCIAL",
			items: [
				{
					to: "/leads-pool",
					label: "Pool de Leads",
					icon: "📥",
					badgeKey: "pool",
				},
				{ to: "/agenda-pessoal", label: "Agenda Pessoal", icon: "🗓️" },
				{
					to: "/tarefas",
					label: "Tarefas",
					icon: "✅",
					submenuKey: "task-pages",
				},
			],
		},
	],
};
