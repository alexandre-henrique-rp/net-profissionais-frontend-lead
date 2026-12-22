/**
 * Dublê de API para os testes de tela.
 *
 * O frontend fala com o backend por `fetch`; nos testes esse `fetch` é
 * substituído por uma tabela de rotas com respostas determinísticas. Cada
 * teste pode sobrescrever só a rota que precisa — o resto continua igual.
 *
 * As fixtures imitam o contrato real (mesmos nomes de campo e mesmos valores
 * de enum), para que um erro de integração apareça no teste e não na tela.
 */

import { vi } from "vitest";
import { API_BASE_URL } from "#/lib/api";

export interface MockResponse {
	status?: number;
	/** Corpo JSON: entra no envelope `{ success, data }` automaticamente. */
	body?: unknown;
	/** Corpo cru (arquivos, texto) — não recebe envelope. */
	raw?: BodyInit;
	headers?: Record<string, string>;
}

export interface MockContext {
	url: URL;
	method: string;
	body: unknown;
	params: Record<string, string>;
}

export type MockHandler = (
	context: MockContext,
) => MockResponse | Promise<MockResponse>;

const API_PATH = (() => {
	try {
		return new URL(API_BASE_URL).pathname.replace(/\/+$/, "");
	} catch {
		return "/api/v1";
	}
})();

/** `/api/v1/leads/pool?x=1` → `/leads/pool`. */
function relativePath(pathname: string): string {
	const withoutBase = pathname.startsWith(API_PATH)
		? pathname.slice(API_PATH.length)
		: pathname;

	return withoutBase === "" ? "/" : withoutBase;
}

/** Casa `/leads/:id/claim` com `/leads/abc/claim` e devolve os parâmetros. */
function matchPath(
	pattern: string,
	pathname: string,
): Record<string, string> | null {
	const expected = pattern.split("/").filter(Boolean);
	const actual = pathname.split("/").filter(Boolean);

	if (expected.length !== actual.length) {
		return null;
	}

	const params: Record<string, string> = {};

	for (let index = 0; index < expected.length; index += 1) {
		const segment = expected[index];

		if (segment.startsWith(":")) {
			params[segment.slice(1)] = decodeURIComponent(actual[index]);
			continue;
		}

		if (segment !== actual[index]) {
			return null;
		}
	}

	return params;
}

export function envelope(data: unknown): MockResponse {
	return {
		body: {
			success: true,
			data,
			meta: { timestamp: "2026-10-26T12:00:00.000Z", version: "v1" },
		},
	};
}

function failure(status: number, code: string, message: string): MockResponse {
	return {
		status,
		body: {
			success: false,
			error: {
				code,
				message,
				timestamp: "2026-10-26T12:00:00.000Z",
				...(status === 429 ? { retry_after_seconds: 900 } : {}),
			},
		},
	};
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

export const TENANT = {
	id: "tenant-1",
	name: "NetProfissional",
	tradeName: "NetProfissional",
};

export const ADMIN_USER = {
	id: "user-admin",
	name: "Alexandre Henrique",
	email: "carlos.admin@netprofissional.com.br",
	role: "ADMIN",
	operationalRole: "ADMIN",
	status: "ACTIVE",
	lastLoginAt: null,
	createdAt: "2026-08-12T12:00:00.000Z",
};

export const SELLER_USER = {
	...ADMIN_USER,
	id: "user-seller",
	name: "Rafael Nunes",
	email: "rafael.nunes@netprofissional.com.br",
	role: "USUARIO",
	operationalRole: "VENDEDOR",
};

export const CAPTADOR_USER = {
	...ADMIN_USER,
	id: "user-captador",
	name: "Mariana Costa",
	email: "mariana.costa@netprofissional.com.br",
	role: "USUARIO",
	operationalRole: "CAPTADOR",
};

export const FINANCE_USER = {
	...ADMIN_USER,
	id: "user-finance",
	name: "Ana Vieira",
	email: "ana.vieira@netprofissional.com.br",
	role: "USUARIO",
	operationalRole: "FINANCEIRO",
};

/** Eventos da agenda compartilhada (Módulo 07). */
export const AGENDA_EVENTS = [
	{
		id: "evt-1",
		title: "Reunião com Solar Villa",
		description: "Apresentação da proposta",
		location: "Escritório — Sala 3",
		video_url: "https://meet.google.com/abc-defg-hij",
		kind: "EVENTO",
		reminder_interval_minutes: null,
		starts_at: "2026-11-28T17:00:00.000Z",
		ends_at: "2026-11-28T18:00:00.000Z",
		owner: { id: "user-seller", name: "Ana Vendedora", color_hex: "#4f46e5" },
		participants: [
			{
				id: "user-admin",
				name: "Alexandre Henrique",
				color_hex: "#2563eb",
				operational_role: "ADMIN",
			},
			{
				id: "user-seller",
				name: "Ana Vendedora",
				color_hex: "#4f46e5",
				operational_role: "VENDEDOR",
			},
		],
		tenant_lead_id: null,
	},
];

/** Diretório de pessoas da agenda, com a cor de cada uma. */
export const AGENDA_PEOPLE = [
	{
		id: "user-admin",
		name: "Alexandre Henrique",
		color_hex: "#2563eb",
		operational_role: "ADMIN",
	},
	{
		id: "user-seller",
		name: "Ana Vendedora",
		color_hex: "#4f46e5",
		operational_role: "VENDEDOR",
	},
	{
		id: "user-captador",
		name: "Carlos Dias",
		color_hex: "#059669",
		operational_role: "CAPTADOR",
	},
];

/** Notificações do sino (Módulo 07). */
export const NOTIFICATIONS = [
	{
		id: "ntf-1",
		type: "AGENDA_REMINDER",
		title: "Reunião em 30 minutos",
		body: "Reunião com Solar Villa · 14:00",
		link: "/agenda",
		read_at: null,
		created_at: "2026-11-28T12:00:00.000Z",
	},
	{
		id: "ntf-2",
		type: "LEAD_TASK_DUE",
		title: "Tarefa vencida",
		body: "Enviar proposta · Solar Villa",
		link: "/leads/lead-1",
		read_at: "2026-11-28T13:00:00.000Z",
		created_at: "2026-11-27T12:00:00.000Z",
	},
];

/** Alertas (tarefas) de um lead. */
export const LEAD_TASKS = [
	{
		id: "task-1",
		tenant_lead_id: "lead-1",
		title: "Enviar proposta",
		due_at: "2026-11-28T21:00:00.000Z",
		done_at: null,
	},
];

/** Aparelhos com aviso no aparelho (Web Push). */
export const PUSH_DEVICES = [
	{
		id: "push-1",
		endpoint: "https://fcm.googleapis.com/fcm/send/abc123",
		platform: "android",
		user_agent: "Mozilla/5.0 (Linux; Android 14)",
		created_at: "2026-12-14T10:00:00.000Z",
		last_delivery: {
			status: "SENT",
			http_status: 201,
			error_message: null,
			endpoint_host: "fcm.googleapis.com",
			created_at: "2026-12-14T11:00:00.000Z",
		},
	},
];

/** Resultado de `POST /push/test`, por aparelho. */
export const PUSH_TEST_RESULTS = [
	{
		subscription_id: "push-1",
		endpoint_host: "fcm.googleapis.com",
		status: "SENT",
		http_status: 201,
		error_message: null,
	},
];

export function meResponse(user: typeof ADMIN_USER = ADMIN_USER): {
	user: typeof ADMIN_USER;
	tenant: typeof TENANT;
} {
	return { user, tenant: TENANT };
}

const STAGES = [
	{
		id: "stage-1",
		name: "1. Novo Lead / Recebido",
		code: "1_novo_lead",
		position: 1,
		color_hex: "#38BDF8",
		is_lost_stage: false,
	},
	{
		id: "stage-2",
		name: "2. Qualificação",
		code: "2_qualificacao",
		position: 2,
		color_hex: "#8B5CF6",
		is_lost_stage: false,
	},
	{
		id: "stage-3",
		name: "3. Apresentação / Reunião",
		code: "3_apresentacao",
		position: 3,
		color_hex: "#F59E0B",
		is_lost_stage: false,
	},
	{
		id: "stage-4",
		name: "4. Envio de Proposta",
		code: "4_proposta",
		position: 4,
		color_hex: "#EB3A42",
		is_lost_stage: false,
	},
	{
		id: "stage-5",
		name: "5. Negociação",
		code: "5_negociacao",
		position: 5,
		color_hex: "#D60037",
		is_lost_stage: false,
	},
	{
		id: "stage-6",
		name: "6. Fechado / Ganho",
		code: "6_fechado_ganho",
		position: 6,
		color_hex: "#10B981",
		is_lost_stage: false,
	},
	{
		id: "stage-7",
		name: "7. Perdido",
		code: "7_perdido",
		position: 7,
		color_hex: "#737887",
		is_lost_stage: true,
	},
];

export const DASHBOARD_ADMIN = {
	kpis: {
		total_leads: 486,
		leads_in_pool: 144,
		leads_claimed: 342,
		leads_won: 41,
		leads_lost: 23,
		conversion_rate: 8.4,
		conversion_rate_basis: "won_over_total",
		pipeline_total_value: 1420000,
		won_total_value: 492500,
		average_ticket: 28400,
		inactivity_alerts: 4,
	},
	funnel: STAGES.map((stage, index) => ({
		stage_id: stage.id,
		stage_name: stage.name,
		code: stage.code,
		position: stage.position,
		color_hex: stage.color_hex,
		count: [86, 64, 42, 28, 17, 41, 23][index],
		total_value: [1200000, 980000, 760000, 540000, 320000, 492500, 180000][
			index
		],
	})),
	loss_reasons: [
		{ code: "preco", label: "Preço", count: 12, percentage: 52.2 },
		{ code: "concorrencia", label: "Concorrência", count: 7, percentage: 30.4 },
		{ code: "timing", label: "Timing", count: 4, percentage: 17.4 },
	],
	sellers: [
		{
			user_id: "user-seller",
			name: "Rafael Nunes",
			claimed_count: 42,
			won_count: 9,
			total_value: 312000,
		},
		{
			user_id: "user-captador",
			name: "Mariana Costa",
			claimed_count: 31,
			won_count: 6,
			total_value: 204000,
		},
	],
	period: {
		from: "2026-10-01T03:00:00.000Z",
		to: "2026-11-01T02:59:59.999Z",
		label: "Este mês",
	},
};

export const DASHBOARD_SELLER = {
	kpis: {
		my_leads: 37,
		my_won: 5,
		my_lost: 3,
		my_conversion_rate: 13.5,
		my_conversion_rate_basis: "won_over_total",
		my_pipeline_value: 320000,
		my_won_value: 96000,
		today_tasks: 3,
		today_tasks_total: 7,
	},
	my_funnel: DASHBOARD_ADMIN.funnel,
	today_tasks: [
		{
			tenant_lead_id: "tenant-lead-1",
			company_name: "Solar Tech Engenharia",
			stage_name: "2. Qualificação",
			reason: "Sem contato há mais de 48h",
		},
		{
			tenant_lead_id: "tenant-lead-2",
			company_name: "Construtora Aliança Minas",
			stage_name: "3. Apresentação / Reunião",
			reason: "Previsão de fechamento vencida",
		},
	],
	birthdays: [
		{
			lead_id: "lead-6",
			company_name: "Clínica Vida Plena",
			contact_name: "Ana Beatriz",
			date_type: "ANIVERSARIO_CLIENTE",
			day_month: "29/10",
			days_until: 3,
			is_today: false,
		},
	],
};

export const DASHBOARD_CAPTADOR = {
	kpis: {
		captured_total: 52,
		captured_in_pool: 18,
		captured_claimed: 24,
		captured_won: 10,
		conversion_rate: 19.2,
		conversion_rate_basis: "won_over_total",
		captured_total_value: 890000,
	},
	by_status: [
		{ status: "AVAILABLE", count: 18 },
		{ status: "CLAIMED", count: 24 },
		{ status: "LOST", count: 0 },
	],
	recent: [
		{
			tenant_lead_id: "tenant-lead-1",
			company_name: "Solar Tech Engenharia LTDA",
			created_at: "2026-10-26T09:14:00.000Z",
			status: "AVAILABLE",
		},
	],
};

interface PoolLeadInput {
	id: string;
	name: string;
	tradeName: string;
	cnpj: string;
	sector: string;
	customSector?: string;
	city: string;
	state: string;
	companySize: string;
	ticket: number;
	contactName: string;
	contactRole: string;
	phone: string;
	birthday: string | null;
	temperature: string;
}

const POOL_LEADS: PoolLeadInput[] = [
	{
		id: "tenant-lead-1",
		name: "Solar Tech Engenharia LTDA",
		tradeName: "Solar Tech",
		cnpj: "33456789000102",
		sector: "SOLAR",
		customSector: "Instaladores",
		city: "Belo Horizonte",
		state: "MG",
		companySize: "EPP",
		ticket: 42000,
		contactName: "Marcelo Dias",
		contactRole: "Sócio",
		phone: "31988887777",
		birthday: "1982-11-14T00:00:00.000Z",
		temperature: "QUENTE",
	},
	{
		id: "tenant-lead-2",
		name: "Construtora Aliança Minas LTDA",
		tradeName: "Aliança Minas",
		cnpj: "44987654000111",
		sector: "CONSTRUCAO",
		city: "Uberlândia",
		state: "MG",
		companySize: "DEMAIS",
		ticket: 85000,
		contactName: "Renata Duarte",
		contactRole: "Engenheira",
		phone: "31991112233",
		birthday: "1979-04-08T00:00:00.000Z",
		temperature: "MORNO",
	},
	{
		id: "tenant-lead-3",
		name: "Agropecuária Triângulo Mineiro S/A",
		tradeName: "Triângulo Agro",
		cnpj: "11222333000144",
		sector: "OUTROS",
		city: "Uberaba",
		state: "MG",
		companySize: "DEMAIS",
		ticket: 130000,
		contactName: "Geraldo Magela",
		contactRole: "Diretor",
		phone: "31981112233",
		birthday: "1970-10-25T00:00:00.000Z",
		temperature: "QUENTE",
	},
	{
		id: "tenant-lead-4",
		name: "Indústria Química Horizonte LTDA",
		tradeName: "Química Horizonte",
		cnpj: "77888999000112",
		sector: "SERVICOS",
		city: "Contagem",
		state: "MG",
		companySize: "EPP",
		ticket: 55000,
		contactName: "Fernando Rocha",
		contactRole: "Gerente",
		phone: "31977776611",
		birthday: null,
		temperature: "FRIO",
	},
];

function poolItem(input: PoolLeadInput, index: number) {
	const contact = {
		id: `contact-${index + 1}`,
		name: input.contactName,
		role: input.contactRole,
		phone: input.phone,
		email: null,
		birthday: input.birthday,
		isPrimary: true,
		isDecisionMaker: true,
	};

	return {
		id: input.id,
		tenantId: TENANT.id,
		leadId: `lead-${index + 1}`,
		stageId: "stage-1",
		assignedUserId: null,
		creatorUserId: CAPTADOR_USER.id,
		status: "AVAILABLE",
		ticketValue: input.ticket,
		closeProbability: null,
		expectedCloseDate: null,
		proposalScope: null,
		customSector: input.customSector ?? null,
		lossReasonCode: null,
		lossReasonNotes: null,
		version: 1,
		lastContactAt: null,
		createdAt: "2026-10-20T12:00:00.000Z",
		updatedAt: "2026-10-20T12:00:00.000Z",
		lead: {
			id: `lead-${index + 1}`,
			personType: "PJ",
			cnpj: input.cnpj,
			cpf: null,
			companyName: input.name,
			tradeName: input.tradeName,
			primaryCnae: "4321500",
			cnaeDescription: "Instalação e manutenção elétrica",
			capitalSocial: 150000,
			postalCode: "30130-110",
			street: "Av. Afonso Pena",
			number: "1500",
			complement: "Sala 402",
			neighborhood: "Centro",
			city: input.city,
			state: input.state,
			sector: input.sector,
			companySize: input.companySize,
			temperature: input.temperature,
			temperatureScore: 88,
			createdAt: "2026-10-20T12:00:00.000Z",
			updatedAt: "2026-10-20T12:00:00.000Z",
			contacts: [contact],
		},
		stage: STAGES[0],
		contacts: [contact],
	};
}

export const POOL_ITEMS = POOL_LEADS.map(poolItem);

export const POOL_PAGE = {
	items: POOL_ITEMS,
	meta: { page: 1, limit: 20, total: POOL_ITEMS.length, has_more: false },
};

function pipelineCard(
	index: number,
	input: PoolLeadInput,
	stageIndex: number,
	extra: Record<string, unknown> = {},
) {
	return {
		id: input.id,
		stage_id: STAGES[stageIndex].id,
		status: "CLAIMED",
		lead: {
			company_name: input.name.replace(/ LTDA$/, ""),
			trade_name: input.tradeName,
			cnpj: input.cnpj,
			city: input.city,
			state: input.state,
		},
		assigned_user: {
			id: index % 2 === 0 ? SELLER_USER.id : CAPTADOR_USER.id,
			name: index % 2 === 0 ? "Alexandre Henrique" : "Mariana Costa",
		},
		ticket_value: input.ticket,
		close_probability: 60,
		expected_close_date: "2026-11-30T00:00:00.000Z",
		proposal_scope: null,
		loss_reason_code: null,
		loss_reason_notes: null,
		last_contact_at: "2026-10-25T12:00:00.000Z",
		version: 3,
		has_alert: false,
		...extra,
	};
}

const CARD_SOLAR = pipelineCard(0, POOL_LEADS[0], 0);
const CARD_ALIANCA = pipelineCard(1, POOL_LEADS[1], 1);
const CARD_HORIZONTE = pipelineCard(2, POOL_LEADS[3], 1, {
	has_alert: true,
	last_contact_at: null,
});
const CARD_AGRO = pipelineCard(3, POOL_LEADS[2], 2);
const CARD_CLINICA = {
	...pipelineCard(4, POOL_LEADS[0], 5),
	id: "tenant-lead-5",
	lead: {
		company_name: "Clínica Vida Plena",
		trade_name: "Vida Plena",
		cnpj: null,
		city: "Belo Horizonte",
		state: "MG",
	},
	ticket_value: 64000,
};
const CARD_METALURGICA = {
	...pipelineCard(5, POOL_LEADS[1], 6),
	id: "tenant-lead-6",
	lead: {
		company_name: "Metalúrgica São Jorge",
		trade_name: "São Jorge",
		cnpj: null,
		city: "Betim",
		state: "MG",
	},
	ticket_value: 22000,
	loss_reason_code: "preco",
	loss_reason_notes: "Concorrente com preço menor.",
};

export const PIPELINE = {
	stages: STAGES.map((stage, index) => {
		const cards = [
			[CARD_SOLAR],
			[CARD_ALIANCA, CARD_HORIZONTE],
			[CARD_AGRO],
			[],
			[],
			[CARD_CLINICA],
			[CARD_METALURGICA],
		][index];

		return {
			stage,
			cards,
			count: cards.length,
			total_value: cards.reduce(
				(total, card) => total + (card.ticket_value ?? 0),
				0,
			),
		};
	}),
	totals: { count: 6, total_value: 398000 },
};

export const LEAD_DETAIL = {
	id: "tenant-lead-1",
	version: 3,
	status: "CLAIMED",
	ticket_value: 42000,
	close_probability: 60,
	expected_close_date: "2026-11-30T00:00:00.000Z",
	proposal_scope: null,
	loss_reason_code: null,
	loss_reason_notes: null,
	last_contact_at: "2026-10-26T12:00:00.000Z",
	stage: STAGES[1],
	assigned_user: {
		id: SELLER_USER.id,
		name: "Alexandre Henrique",
		email: SELLER_USER.email,
	},
	lead: {
		id: "lead-1",
		person_type: "PJ",
		cnpj: "33456789000102",
		cpf: null,
		company_name: "Solar Tech Engenharia",
		trade_name: "Solar Tech",
		primary_cnae: "4321500",
		cnae_description: "Instalação e manutenção elétrica",
		capital_social: 150000,
		postal_code: "30130-110",
		street: "Av. Afonso Pena",
		number: "1500",
		complement: "Sala 402",
		neighborhood: "Centro",
		city: "Belo Horizonte",
		state: "MG",
		sector: "SOLAR",
		company_size: "EPP",
		temperature: "QUENTE",
		temperature_score: 88,
	},
	timeline: [
		{
			id: "note-1",
			type: "NOTE",
			title: "Ligação realizada",
			content: "Cliente pediu proposta revisada.",
			created_at: "2026-10-26T12:00:00.000Z",
			updated_at: null,
			user: { id: SELLER_USER.id, name: "Alexandre Henrique" },
		},
	],
	contacts: [
		{
			id: "contact-1",
			name: "Marcelo Dias",
			role: "Sócio",
			phone: "31988887777",
			email: "marcelo@solartech.com.br",
			birthday: "1982-11-14T00:00:00.000Z",
			is_primary: true,
			is_decision_maker: true,
			whatsapp_url:
				"https://web.whatsapp.com/send?phone=5531988887777&text=Ol%C3%A1%2C%20Marcelo!",
		},
	],
	special_dates: [
		{
			id: "date-1",
			date_type: "ANIVERSARIO_SOCIO",
			day_month: "14/11",
			description: "Aniversário do decisor em 14/11",
		},
	],
	fiscal: {
		cnpj: "33456789000102",
		company_name: "Solar Tech Engenharia",
		trade_name: "Solar Tech",
		primary_cnae: "4321500",
		cnae_description: "Instalação e manutenção elétrica",
		capital_social: 150000,
		company_size: "EPP",
		state: "MG",
		city: "Belo Horizonte",
		sector: "SOLAR",
	},
};

export const USERS_PAGE = {
	items: [
		ADMIN_USER,
		CAPTADOR_USER,
		SELLER_USER,
		{
			...ADMIN_USER,
			id: "user-4",
			name: "Juliana Prado",
			email: "juliana.prado@netprofissional.com.br",
			role: "USUARIO",
			operationalRole: "VENDEDOR",
			status: "PENDING",
		},
		{
			...ADMIN_USER,
			id: "user-5",
			name: "Felipe Santos",
			email: "felipe.santos@netprofissional.com.br",
			role: "USUARIO",
			operationalRole: "VENDEDOR",
			status: "BLOCKED",
		},
	],
	meta: { page: 1, limit: 20, total: 5, has_more: false },
};

/** Páginas de tarefas do módulo Tarefas (Módulo 08). */
export const TASK_PAGES = [
	{
		id: "task-page-1",
		name: "Implantação",
		description: "Tarefas do projeto de implantação",
		position: 0,
		archived_at: null,
		created_at: "2026-12-15T10:00:00.000Z",
		created_by: { id: ADMIN_USER.id, name: ADMIN_USER.name },
		members_count: 2,
	},
	{
		id: "task-page-2",
		name: "Outro projeto",
		description: null,
		position: 1,
		archived_at: null,
		created_at: "2026-12-15T11:00:00.000Z",
		created_by: { id: ADMIN_USER.id, name: ADMIN_USER.name },
		members_count: 1,
	},
];

/** Resumo que o backend devolve depois de importar um CSV de tarefas. */
export const TASK_IMPORT_SUMMARY = {
	page_id: "task-page-imported",
	page_name: "01b-Congelados",
	columns: 3,
	tasks: 51,
	subtasks: 4,
	comments: 25,
	skipped: [{ line: 12, reason: "sem título" }],
};

/** Quadro da página de tarefas (Módulo 08): 3 colunas, 3 tarefas. */
export const TASK_BOARD = {
	page: {
		id: "task-page-1",
		name: "Implantação",
		description: "Tarefas do projeto de implantação",
	},
	columns: [
		{
			id: "task-col-1",
			name: "A fazer",
			position: 0,
			color_hex: null,
			is_done: false,
			tasks: [
				{
					id: "task-1",
					column_id: "task-col-1",
					title: "Enviar proposta",
					description: "Apresentação da proposta comercial para o cliente",
					priority: "ALTA",
					due_at: "2026-12-20T12:00:00.000Z",
					completed_at: null,
					position: 0,
					assignee: { id: "user-seller", name: "Ana Vendedora" },
					participants: [{ id: "user-admin", name: "Carlos Dias" }],
					labels: [{ id: "label-1", name: "Urgente", color_hex: "#ef4444" }],
					subtasks_total: 3,
					subtasks_done: 1,
					comments_total: 2,
				},
				{
					id: "task-2",
					column_id: "task-col-1",
					title: "Agendar visita técnica",
					description: null,
					priority: "NORMAL",
					due_at: null,
					completed_at: null,
					position: 1,
					assignee: null,
					participants: [],
					labels: [],
					subtasks_total: 0,
					subtasks_done: 0,
					comments_total: 0,
				},
			],
		},
		{
			id: "task-col-2",
			name: "Fazendo",
			position: 1,
			color_hex: "#4f46e5",
			is_done: false,
			tasks: [],
		},
		{
			id: "task-col-3",
			name: "Concluído",
			position: 2,
			color_hex: "#10b981",
			is_done: true,
			tasks: [
				{
					id: "task-3",
					column_id: "task-col-3",
					title: "Contrato assinado",
					description: null,
					priority: "BAIXA",
					due_at: null,
					completed_at: "2026-12-14T18:00:00.000Z",
					position: 0,
					assignee: null,
					participants: [],
					labels: [],
					subtasks_total: 0,
					subtasks_done: 0,
					comments_total: 0,
				},
			],
		},
	],
};

/** Membros da página de tarefas. */
export const TASK_PAGE_MEMBERS = [
	{
		user_id: "user-seller",
		name: "Ana Vendedora",
		email: "ana@netprofissional.com.br",
		added_at: "2026-12-15T10:00:00.000Z",
	},
];

/** Quem tem acesso ao módulo Tarefas. */
export const TASK_ACCESS_LIST = [
	{
		user_id: "user-seller",
		name: "Ana Vendedora",
		email: "ana@netprofissional.com.br",
		granted_by: { id: "user-admin", name: "Alexandre Henrique" },
		created_at: "2026-12-15T10:00:00.000Z",
	},
	{
		user_id: "user-captador",
		name: "Mariana Costa",
		email: "mariana@netprofissional.com.br",
		granted_by: { id: "user-admin", name: "Alexandre Henrique" },
		created_at: "2026-12-15T10:05:00.000Z",
	},
];

/** Tarefa completa do painel (Módulo 08). */
export const TASK_DETAIL = {
	id: "task-1",
	page_id: "task-page-1",
	column_id: "task-col-1",
	title: "Enviar proposta",
	description: "Apresentação da proposta comercial para o cliente",
	priority: "ALTA",
	due_at: "2026-12-20T12:00:00.000Z",
	completed_at: null,
	position: 0,
	created_at: "2026-12-15T10:00:00.000Z",
	created_by: { id: "user-seller", name: "Ana Vendedora" },
	assignee: { id: "user-seller", name: "Ana Vendedora" },
	participants: [{ id: "user-admin", name: "Carlos Dias" }],
	labels: [{ id: "label-1", name: "Urgente", color_hex: "#ef4444" }],
	subtasks: [
		{ id: "sub-1", title: "Revisar valores", completed: true, position: 0 },
		{ id: "sub-2", title: "Anexar cronograma", completed: false, position: 1 },
	],
	subtasks_total: 2,
	subtasks_done: 1,
	comments: [
		{
			id: "comment-1",
			author_id: "user-seller",
			author_name: "Ana Vendedora",
			content: "Cliente pediu para revisar os valores.",
			created_at: "2026-12-14T13:00:00.000Z",
			updated_at: "2026-12-14T13:00:00.000Z",
		},
		{
			id: "comment-2",
			author_id: "user-admin",
			author_name: "Carlos Dias",
			content: "Revisei e está ok.",
			created_at: "2026-12-15T10:30:00.000Z",
			updated_at: "2026-12-15T10:45:00.000Z",
		},
	],
	views: [
		{
			user_id: "user-seller",
			name: "Ana Vendedora",
			first_viewed_at: "2026-12-14T13:00:00.000Z",
			last_viewed_at: "2026-12-15T09:00:00.000Z",
		},
	],
	attachments: [],
};

/** Resultado da busca geral (`GET /search`). */
export const SEARCH_RESULT = {
	leads: [
		{
			id: "tenant-lead-1",
			company_name: "Solar Tech Engenharia",
			trade_name: "Solar Tech",
			contact_name: "Marcelo Dias",
			stage_name: "2. Qualificação",
			assigned_user_name: "Ana Vendedora",
		},
	],
	agenda: [
		{
			id: "evt-1",
			title: "Reunião com Solar Villa",
			starts_at: "2026-11-28T17:00:00.000Z",
			owner_name: "Ana Vendedora",
		},
	],
	tarefas: [
		{
			id: "task-1",
			title: "Enviar proposta",
			page_id: "task-page-1",
			page_name: "Implantação",
			due_at: "2026-12-20T12:00:00.000Z",
		},
	],
};

/** Etiquetas da página de tarefas. */
export const TASK_LABELS = [
	{
		id: "label-1",
		page_id: "task-page-1",
		name: "Urgente",
		color_hex: "#ef4444",
	},
	{
		id: "label-2",
		page_id: "task-page-1",
		name: "Revisão",
		color_hex: "#2563eb",
	},
];

export const CNPJ_LOOKUP = {
	companyName: "Empresa de demonstração",
	tradeName: "Demonstração",
	primaryCnae: "4321500",
	cnaeDescription: "Serviços profissionais",
	capitalSocial: 250000,
	postalCode: "30130-110",
	street: "Av. Afonso Pena",
	number: "1500",
	complement: "Sala 402",
	neighborhood: "Centro",
	city: "Belo Horizonte",
	state: "MG",
	sector: "CONSTRUCAO",
	companySize: "EPP",
	contacts: [
		{ name: "Marcelo Dias", role: "Sócio", isDecisionMaker: true },
		{ name: "Ana Souza", role: "Financeiro", isDecisionMaker: false },
	],
};

// ---------------------------------------------------------------------------
// Rotas padrão
// ---------------------------------------------------------------------------

/** Rotas que existem em qualquer teste. Ordem: específicas antes das genéricas. */
// ---------------------------------------------------------------------------
// Financeiro (doc/mvp/09 — ADR-011)
// ---------------------------------------------------------------------------

function wonDeal(
	id: string,
	company: string,
	overrides: Record<string, unknown> = {},
) {
	return {
		id,
		version: 3,
		company_name: company,
		person_type: "PJ",
		document: "33.456.789/0001-02",
		seller: { id: "user-seller", name: "Rafael Nunes" },
		won_at: "2026-10-14T15:00:00.000Z",
		ticket_value: 42000,
		invoices_total: 0,
		invoices_paid: 0,
		invoiced_amount: 0,
		received_amount: 0,
		next_due_date: null,
		commission: { rate: 0, amount: 0, source: "DEFAULT", paid: false },
		...overrides,
	};
}

export const WON_DEALS = [
	wonDeal("deal-1", "Solar Tech Engenharia LTDA"),
	wonDeal("deal-2", "Galpão Logístico BR", {
		ticket_value: 74000,
		invoices_total: 2,
		invoices_paid: 0,
		invoiced_amount: 74000,
		next_due_date: "2026-10-20",
		commission: { rate: 2, amount: 1480, source: "USER", paid: false },
	}),
	wonDeal("deal-3", "Construtora Alfa S/A", {
		ticket_value: 48000,
		invoices_total: 2,
		invoices_paid: 1,
		invoiced_amount: 32000,
		received_amount: 16000,
		next_due_date: "2099-12-02",
	}),
	wonDeal("deal-4", "Metalúrgica Sul LTDA", {
		ticket_value: 31000,
		invoices_total: 2,
		invoices_paid: 2,
		invoiced_amount: 31000,
		received_amount: 31000,
	}),
];

export const WON_DEALS_PAGE = {
	items: WON_DEALS,
	meta: { total: 3, page: 1, per_page: 20 },
	totals: { won_amount: 195000, received_amount: 47000 },
	counts: {
		ALL: 4,
		A_FATURAR: 3,
		PARCIAL: 1,
		FATURADO: 0,
		VENCIDO: 1,
		PAGO: 1,
	},
	sellers: [{ id: "user-seller", name: "Rafael Nunes" }],
};

export const DEAL_INVOICES = {
	deal: WON_DEALS[2],
	invoices: [
		{
			id: "inv-1",
			installment: 1,
			invoice_number: "1.270",
			issued_at: "2026-10-02",
			due_date: "2026-11-02",
			amount: 16000,
			status: "PAGA",
			paid_at: "2026-11-01",
			paid_amount: 16000,
			cancel_reason: null,
			notes: null,
		},
		{
			id: "inv-2",
			installment: 2,
			invoice_number: "1.270",
			issued_at: "2026-10-02",
			due_date: "2099-12-02",
			amount: 16000,
			status: "EM_ABERTO",
			paid_at: null,
			paid_amount: null,
			cancel_reason: null,
			notes: null,
		},
	],
};

const COMMISSION_ROWS = [
	{
		user: { id: "user-seller", name: "Rafael Nunes" },
		rate: 0,
		rate_source: "DEFAULT",
		goal_amount: 200000,
		won_amount: 190000,
		commission_amount: 0,
		payout: null,
		diverged: false,
	},
	{
		user: { id: "user-mariana", name: "Mariana Costa" },
		rate: 2,
		rate_source: "USER",
		goal_amount: 150000,
		won_amount: 142500,
		commission_amount: 2850,
		payout: null,
		diverged: false,
	},
	{
		user: { id: "user-vitor", name: "Vitor Santos" },
		rate: 3,
		rate_source: "USER",
		goal_amount: null,
		won_amount: 64000,
		commission_amount: 1920,
		payout: {
			paid_at: "2026-11-05",
			amount: 1920,
			rate: 3,
			base_amount: 64000,
		},
		diverged: false,
	},
];

export const COMMISSIONS_MONTH = {
	month: "2026-10",
	default_rate: 0,
	team_goal: 500000,
	rows: COMMISSION_ROWS,
	totals: {
		goal_amount: 350000,
		won_amount: 396500,
		commission_amount: 4770,
		pending_amount: 2850,
	},
};

export const DASHBOARD_FINANCE = {
	period: { from: "2026-10-01", to: "2026-10-31", label: "Outubro de 2026" },
	kpis: {
		won_amount: 492500,
		won_count: 18,
		to_bill_amount: 84000,
		to_bill_without_invoice: 3,
		partial_count: 1,
		receivable_amount: 212000,
		overdue_installments: 2,
		received_amount: 196500,
		received_installments: 11,
	},
	team_goal: { amount: 500000, achieved: 492500 },
	default_rate: 0,
	sellers: COMMISSION_ROWS,
	commissions: { pending_amount: 2850, pending_count: 1 },
	recent: WON_DEALS,
};

export function defaultHandlers(): Record<string, MockHandler> {
	return {
		"GET /auth/me": () => envelope(meResponse()),
		"POST /auth/login": () =>
			envelope({ user: ADMIN_USER, token: "token-de-teste" }),
		"POST /auth/logout": () => envelope({ loggedOut: true }),
		"POST /auth/forgot-password": () => envelope({ sent: true }),
		"POST /auth/reset-password": () => envelope({ reset: true }),
		"POST /auth/activate-account": () => envelope({ activated: true }),

		"GET /dashboard/admin": () => envelope(DASHBOARD_ADMIN),
		"GET /dashboard/seller": () => envelope(DASHBOARD_SELLER),
		"GET /dashboard/captador": () => envelope(DASHBOARD_CAPTADOR),
		"GET /dashboard/finance": () => envelope(DASHBOARD_FINANCE),

		"GET /finance/deals": () => envelope(WON_DEALS_PAGE),
		"GET /finance/deals/:id/invoices": () => envelope(DEAL_INVOICES),
		"PUT /finance/deals/:id/invoices": () => envelope(DEAL_INVOICES),
		"POST /finance/invoices/:id/pay": () => envelope(DEAL_INVOICES),
		"POST /finance/invoices/:id/cancel": () => envelope(DEAL_INVOICES),
		"GET /finance/commissions": () => envelope(COMMISSIONS_MONTH),
		"PUT /finance/commission-settings": () => envelope({ default_rate: 0 }),
		"PUT /finance/commissions/:userId/rate": () => envelope({ ok: true }),
		"POST /finance/commissions/:userId/payouts": () => ({
			status: 201,
			...envelope({ ok: true }),
		}),
		"DELETE /finance/commissions/:userId/payouts/:month": () =>
			envelope({ ok: true }),
		"PUT /finance/goals/:userId": () => envelope({ ok: true }),

		"GET /leads/pool": () => envelope(POOL_PAGE),
		"POST /leads/manual": () => ({ status: 201, ...envelope(POOL_ITEMS[0]) }),
		"POST /leads/pool/:id/claim": () =>
			envelope({
				...POOL_ITEMS[0],
				assignedUserId: SELLER_USER.id,
				status: "CLAIMED",
			}),

		"GET /notifications": () =>
			envelope({ items: NOTIFICATIONS, unread_count: 3 }),
		"GET /notifications/unread-count": () => envelope(3),
		"POST /notifications/:id/read": () =>
			envelope({ ...NOTIFICATIONS[0], read_at: new Date().toISOString() }),
		"POST /notifications/read-all": () => envelope({ updated: 3 }),
		"POST /notifications/broadcast": () => envelope({ created: 3 }),

		"GET /push/vapid-public-key": () =>
			envelope({ public_key: "chave-publica-de-teste", enabled: true }),
		"GET /push/subscriptions": () => envelope(PUSH_DEVICES),
		"POST /push/subscriptions": () => ({
			status: 201,
			...envelope(PUSH_DEVICES[0]),
		}),
		"DELETE /push/subscriptions/:id": () => envelope({ removed: true }),
		"POST /push/test": () => envelope(PUSH_TEST_RESULTS),
		"GET /leads/:id/tasks": () => envelope(LEAD_TASKS),
		"POST /leads/:id/tasks": () => ({
			status: 201,
			...envelope({
				...LEAD_TASKS[0],
				title: "Ligar para confirmar prazo",
			}),
		}),
		"PATCH /leads/:id/tasks/:taskId": () =>
			envelope({ ...LEAD_TASKS[0], done_at: new Date().toISOString() }),
		"GET /agenda": () => envelope(AGENDA_EVENTS),
		"GET /agenda/people": () => envelope(AGENDA_PEOPLE),
		"GET /agenda/:id/details": () =>
			envelope({ subtasks: [], comments: [], attachments: [] }),
		"GET /agenda/:id/notifications": () =>
			envelope({ enabled: true, notify_client: true, client_email: null }),
		"PATCH /agenda/:id/notifications": ({ body }) =>
			envelope({
				enabled: Boolean((body as { enabled?: boolean } | undefined)?.enabled),
				notify_client: true,
				client_email: null,
			}),
		"POST /agenda/:id/complete": () =>
			envelope({
				...AGENDA_EVENTS[0],
				completed_at: "2026-12-05T13:00:00.000Z",
			}),
		"POST /agenda/:id/restore": ({ params }) =>
			envelope({ ...AGENDA_EVENTS[0], id: params.id }),
		"DELETE /agenda/:id": ({ params }) =>
			envelope({ deleted: true, id: params.id }),
		"POST /agenda/:id/reopen": () =>
			envelope({ ...AGENDA_EVENTS[0], completed_at: null }),
		"POST /agenda": () => ({ status: 201, ...envelope(AGENDA_EVENTS[0]) }),
		"GET /leads/pipeline": () => envelope(PIPELINE),
		"GET /search": () => envelope(SEARCH_RESULT),
		"PATCH /leads/:id/stage": () =>
			envelope({ ...CARD_SOLAR, stage_id: STAGES[1].id, version: 4 }),
		"PUT /leads/:id/commercial-terms": () =>
			envelope({ ...CARD_SOLAR, ticket_value: 60000, version: 4 }),
		"POST /leads/:id/mark-as-lost": () =>
			envelope({
				...CARD_SOLAR,
				stage_id: STAGES[6].id,
				status: "LOST",
				loss_reason_code: "preco",
				version: 4,
			}),
		"GET /leads/:id": () => envelope(LEAD_DETAIL),
		"PATCH /leads/:id/timeline-notes/:noteId": () =>
			envelope({
				...LEAD_DETAIL.timeline[0],
				content: "Cliente pediu para voltar quinta.",
				updated_at: "2026-10-28T09:00:00.000Z",
			}),
		// Como o servidor: devolve a nota criada, com o texto enviado e id novo.
		"POST /leads/:id/timeline-notes": ({ body }) => {
			const payload = (body ?? {}) as { content?: string; type?: string };
			return {
				status: 201,
				...envelope({
					...LEAD_DETAIL.timeline[0],
					id: "note-new",
					type: payload.type ?? "NOTE",
					title: "Nota",
					content: payload.content ?? null,
					created_at: "2026-10-28T09:00:00.000Z",
					updated_at: null,
				}),
			};
		},
		"POST /leads/:id/unlink": () =>
			envelope({
				...CARD_SOLAR,
				status: "RETURNED_TO_POOL",
				assigned_user: null,
				version: 4,
			}),

		"GET /leads/export": () => ({
			raw: "razao_social;cnpj\nSolar Tech;33456789000102\n",
			headers: {
				"content-type": "text/csv; charset=utf-8",
				"content-disposition": 'attachment; filename="leads.csv"',
			},
		}),

		"GET /users": () => envelope(USERS_PAGE),
		"POST /users/invite": () => ({
			status: 201,
			...envelope({
				invite_id: "invite-1",
				email: "novo@netprofissional.com.br",
				role: "USUARIO",
				operational_role: "VENDEDOR",
				expires_at: "2026-10-28T12:00:00.000Z",
				message: "Convite enviado.",
			}),
		}),
		"PATCH /users/:id": () => envelope(SELLER_USER),
		"POST /users/:id/block": () =>
			envelope({
				blocked: true,
				reassigned: 4,
				user_id: "user-5",
				status: "BLOCKED",
				transferred_to: SELLER_USER.id,
				message: "Colaborador bloqueado.",
			}),

		"GET /integrations/cnpj/:cnpj": () => envelope(CNPJ_LOOKUP),

		// Módulo Tarefas: sem acesso por padrão — cada teste liga o que precisa.
		"GET /tasks/access/me": () => envelope({ has_access: false }),
		"GET /tasks/pages": () => envelope([]),
		"POST /tasks/import": () => ({
			status: 201,
			...envelope(TASK_IMPORT_SUMMARY),
		}),
		"POST /tasks/pages": ({ body }) => ({
			status: 201,
			...envelope({
				...TASK_PAGES[0],
				name: (body as { name?: string } | undefined)?.name ?? "Nova página",
			}),
		}),
		"GET /tasks/pages/:id/board": () => envelope(TASK_BOARD),
		"POST /tasks/pages/:id/columns": ({ body }) => ({
			status: 201,
			...envelope({
				id: "task-col-4",
				page_id: "task-page-1",
				name: (body as { name?: string } | undefined)?.name ?? "Nova lista",
				position: 3,
				color_hex: null,
				is_done: false,
			}),
		}),
		"PATCH /tasks/columns/:id": ({ params, body }) => {
			const payload = (body ?? {}) as {
				name?: string;
				position?: number;
				is_done?: boolean;
			};

			return envelope({
				id: params.id,
				page_id: "task-page-1",
				name: payload.name ?? "Coluna",
				position: payload.position ?? 0,
				color_hex: null,
				is_done: payload.is_done ?? false,
			});
		},
		"DELETE /tasks/columns/:id": ({ params }) =>
			envelope({ deleted: true, id: params.id, moved: 0 }),
		"POST /tasks/pages/:id/tasks": ({ body }) => {
			const payload = (body ?? {}) as { column_id?: string; title?: string };

			return {
				status: 201,
				...envelope({
					...TASK_BOARD.columns[0].tasks[0],
					id: "task-nova",
					column_id: payload.column_id ?? "task-col-1",
					title: payload.title ?? "Nova tarefa",
				}),
			};
		},
		"PATCH /tasks/:id": ({ params, body }) =>
			envelope({
				id: params.id,
				column_id: "task-col-2",
				position: 0,
				completed_at: null,
				...(body as Record<string, unknown> | undefined),
			}),
		"GET /tasks/:id": () => envelope(TASK_DETAIL),
		"POST /tasks/:id/restore": () => envelope(TASK_DETAIL),
		"POST /tasks/columns/:id/restore": ({ params }) =>
			envelope({
				id: params.id,
				page_id: "task-page-1",
				name: "Coluna restaurada",
				position: 3,
				color_hex: null,
				is_done: false,
			}),
		"POST /tasks/pages/:id/restore": ({ params }) =>
			envelope({ ...TASK_PAGES[0], id: params.id }),
		"GET /tasks/:id/reminders": () => envelope([]),
		"POST /tasks/:id/reminders": ({ body }) =>
			envelope([
				{
					id: "reminder-1",
					task_id: "task-1",
					remind_at:
						(body as { remind_at?: string } | undefined)?.remind_at ??
						new Date().toISOString(),
					sent_at: null,
				},
			]),
		"DELETE /tasks/:id/reminders/:reminderId": ({ params }) =>
			envelope({ deleted: true, id: params.reminderId }),
		"DELETE /tasks/:id": ({ params }) =>
			envelope({ deleted: true, id: params.id }),
		"POST /tasks/:id/participants": () => ({
			status: 201,
			...envelope(TASK_DETAIL.participants),
		}),
		"DELETE /tasks/:id/participants/:userId": ({ params }) =>
			envelope({
				deleted: true,
				task_id: "task-1",
				user_id: params.userId,
			}),
		"POST /tasks/:id/subtasks": ({ body }) => ({
			status: 201,
			...envelope({
				id: "sub-3",
				task_id: "task-1",
				title: (body as { title?: string } | undefined)?.title ?? "Nova",
				completed: false,
				position: 2,
			}),
		}),
		"PATCH /tasks/:id/subtasks/reorder": () => envelope(TASK_DETAIL.subtasks),
		"PATCH /tasks/:id/subtasks/:subtaskId": ({ params, body }) =>
			envelope({
				...TASK_DETAIL.subtasks[0],
				id: params.subtaskId,
				...(body as Record<string, unknown> | undefined),
			}),
		"DELETE /tasks/:id/subtasks/:subtaskId": ({ params }) =>
			envelope({ deleted: true, id: params.subtaskId }),
		"POST /tasks/:id/comments": ({ body }) => ({
			status: 201,
			...envelope({
				id: "comment-3",
				author_id: "user-seller",
				author_name: "Ana Vendedora",
				content: (body as { content?: string } | undefined)?.content ?? "",
				created_at: "2026-12-15T15:00:00.000Z",
				updated_at: "2026-12-15T15:00:00.000Z",
			}),
		}),
		"PATCH /tasks/:id/comments/:commentId": ({ params, body }) =>
			envelope({
				id: params.commentId,
				author_id: "user-seller",
				author_name: "Ana Vendedora",
				content: (body as { content?: string } | undefined)?.content ?? "",
				created_at: "2026-12-14T13:00:00.000Z",
				updated_at: "2026-12-15T16:00:00.000Z",
			}),
		"DELETE /tasks/:id/comments/:commentId": ({ params }) =>
			envelope({ deleted: true, id: params.commentId }),
		"POST /tasks/:id/view": () =>
			envelope({
				task_id: "task-1",
				first_viewed_at: "2026-12-15T15:00:00.000Z",
				last_viewed_at: "2026-12-15T15:00:00.000Z",
			}),
		"GET /tasks/pages/:id/labels": () => envelope(TASK_LABELS),
		"POST /tasks/pages/:id/labels": ({ body }) => ({
			status: 201,
			...envelope({
				id: "label-3",
				page_id: "task-page-1",
				...(body as Record<string, unknown> | undefined),
			}),
		}),
		"PATCH /tasks/labels/:id": ({ params, body }) =>
			envelope({
				...TASK_LABELS[0],
				id: params.id,
				...(body as Record<string, unknown> | undefined),
			}),
		"DELETE /tasks/labels/:id": ({ params }) =>
			envelope({ deleted: true, id: params.id }),
		"POST /tasks/:id/labels": () => ({
			status: 201,
			...envelope(TASK_DETAIL.labels),
		}),
		"DELETE /tasks/:id/labels/:labelId": ({ params }) =>
			envelope({
				deleted: true,
				task_id: "task-1",
				label_id: params.labelId,
			}),
		"GET /tasks/:id/attachments": () => envelope(TASK_DETAIL.attachments),
		"POST /tasks/:id/attachments": () => ({
			status: 201,
			...envelope({
				id: "att-1",
				file_name: "proposta.pdf",
				mime_type: "application/pdf",
				size_bytes: 2048,
				author_id: "user-seller",
				author_name: "Ana Vendedora",
				created_at: "2026-12-16T00:10:00.000Z",
			}),
		}),
		"GET /tasks/:id/attachments/:attachmentId/preview": () => ({
			status: 200,
			body: "preview",
			headers: { "content-type": "application/octet-stream" },
		}),
		"GET /tasks/:id/attachments/:attachmentId/preview-text": () =>
			envelope({
				preview: {
					kind: "text",
					text: "Prévia da primeira página do documento.",
					truncated: false,
				},
			}),
		"GET /tasks/:id/attachments/:attachmentId/download": () => ({
			status: 200,
			body: "arquivo",
			headers: {
				"content-type": "application/octet-stream",
				"content-disposition": 'attachment; filename="proposta.pdf"',
			},
		}),
		"DELETE /tasks/:id/attachments/:attachmentId": ({ params }) =>
			envelope({ deleted: true, id: params.attachmentId }),
		"PATCH /tasks/pages/:id": ({ params, body }) =>
			envelope({
				...TASK_PAGES[0],
				id: params.id,
				...(body as Record<string, unknown> | undefined),
			}),
		"DELETE /tasks/pages/:id": ({ params }) =>
			envelope({ deleted: true, id: params.id }),
		"GET /tasks/pages/:id/members": () => envelope(TASK_PAGE_MEMBERS),
		"POST /tasks/pages/:id/members": () => ({
			status: 201,
			...envelope(TASK_PAGE_MEMBERS),
		}),
		"DELETE /tasks/pages/:id/members/:userId": ({ params }) =>
			envelope({
				deleted: true,
				page_id: "task-page-1",
				user_id: params.userId,
			}),
		"GET /tasks/access": () => envelope(TASK_ACCESS_LIST),
		"POST /tasks/access": ({ body }) =>
			envelope({
				user_id: (body as { user_id?: string } | undefined)?.user_id ?? "",
				name: "Pessoa",
				email: "pessoa@netprofissional.com.br",
				granted_by: { id: ADMIN_USER.id, name: ADMIN_USER.name },
				created_at: "2026-12-15T12:00:00.000Z",
			}),
		"DELETE /tasks/access/:userId": ({ params }) =>
			envelope({
				deleted: true,
				user_id: params.userId,
				memberships_removed: 1,
			}),
		"GET /integrations/aisa/config": () =>
			envelope({
				hasAisaApiKey: true,
				aisaApiKeyHint: "sk-...9876",
				aisaBaseUrl: "https://api.aisa.one",
				llmProvider: "AISA",
				llmModel: "gpt-4o-mini",
				llmBaseUrl: null,
				hasLlmApiKey: false,
				llmApiKeyHint: null,
				updatedAt: "2026-11-24T22:00:00.000Z",
			}),
		"PUT /integrations/aisa/config": ({ body }) => {
			const payload = (body ?? {}) as Record<string, unknown>;
			return envelope({
				hasAisaApiKey: true,
				aisaApiKeyHint: "sk-...9876",
				aisaBaseUrl:
					typeof payload.aisa_base_url === "string"
						? payload.aisa_base_url
						: "https://api.aisa.one",
				llmProvider:
					typeof payload.llm_provider === "string"
						? payload.llm_provider
						: "AISA",
				llmModel:
					typeof payload.llm_model === "string"
						? payload.llm_model
						: "gpt-4o-mini",
				llmBaseUrl:
					typeof payload.llm_base_url === "string"
						? payload.llm_base_url
						: null,
				hasLlmApiKey: Boolean(payload.llm_api_key),
				llmApiKeyHint: payload.llm_api_key ? "key...1234" : null,
				updatedAt: "2026-11-24T22:00:00.000Z",
			});
		},
		"POST /integrations/aisa/search": () =>
			envelope({
				query: "empresas Energia Solar Belo Horizonte MG",
				engineUsed: "tavily",
				llmProvider: "AISA",
				llmModel: "gpt-4o-mini",
				llmUsed: true,
				totalSources: 2,
				warnings: [],
				leads: [
					{
						companyName: "Helios Energia Solar LTDA",
						tradeName: "Helios Solar",
						cnpj: "11222333000144",
						website: "https://heliossolar.com.br",
						city: "Belo Horizonte",
						state: "MG",
						customSector: "Energia Solar",
						companySize: "EPP",
						temperature: "QUENTE",
						fitScore: 92,
						summary: "Integradora B2B de usinas fotovoltaicas em MG.",
						sourceUrl: "https://heliossolar.com.br",
						sourceEngine: "tavily",
						contact: {
							name: "Lucas Andrade",
							role: "Diretor Comercial",
							phone: "31999991111",
							email: "comercial@heliossolar.com.br",
						},
					},
				],
			}),
		"POST /integrations/aisa/import": ({ body }) => {
			const payload = (body ?? {}) as { leads?: unknown[] };
			const count = Array.isArray(payload.leads) ? payload.leads.length : 1;
			return {
				status: 201,
				...envelope({
					importedCount: count,
					skippedCount: 0,
					items: [POOL_ITEMS[0]],
					skipped: [],
				}),
			};
		},
	};
}

// ---------------------------------------------------------------------------
// Instalação
// ---------------------------------------------------------------------------

export interface ApiMock {
	/** Função instalada em `globalThis.fetch`. */
	fetch: ReturnType<typeof vi.fn>;
	/** Requisições recebidas, na ordem. */
	calls: Array<{ method: string; path: string; url: URL; body: unknown }>;
	/** Sobrescreve uma rota só neste teste. */
	set: (key: string, handler: MockHandler) => void;
}

function orderHandlers(
	handlers: Record<string, MockHandler>,
): Array<[string, MockHandler]> {
	const weight = (key: string) =>
		key.split("/").filter((part) => part.startsWith(":")).length;

	return Object.entries(handlers).sort(([a], [b]) => weight(a) - weight(b));
}

/**
 * Instala o `fetch` simulado e devolve o controlador do teste.
 *
 * Sobrescrever uma rota: `api.set("GET /leads/pool", () => ({ status: 500 }))`.
 */
export function installApiMock(
	overrides: Record<string, MockHandler> = {},
): ApiMock {
	const handlers = { ...defaultHandlers(), ...overrides };
	const calls: ApiMock["calls"] = [];

	const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
		const rawUrl = typeof input === "string" ? input : input.toString();
		const url = new URL(rawUrl, "http://localhost");
		const method = (init?.method ?? "GET").toUpperCase();
		const path = relativePath(url.pathname);
		const body =
			typeof init?.body === "string"
				? safeJson(init.body)
				: typeof FormData !== "undefined" && init?.body instanceof FormData
					? init.body
					: undefined;

		calls.push({ method, path, url, body });

		for (const [key, handler] of orderHandlers(handlers)) {
			const [expectedMethod, pattern] = key.split(" ");
			if (expectedMethod !== method) {
				continue;
			}

			const params = matchPath(pattern, path);
			if (!params) {
				continue;
			}

			const response = await handler({ url, method, body, params });
			const status = response.status ?? 200;
			const headers = {
				"content-type": "application/json",
				...response.headers,
			};

			if (response.raw !== undefined) {
				return new Response(response.raw, { status, headers });
			}

			return new Response(JSON.stringify(response.body ?? null), {
				status,
				headers,
			});
		}

		return new Response(
			JSON.stringify({
				success: false,
				error: {
					code: "NOT_FOUND",
					message: `Rota de teste não mapeada: ${method} ${path}`,
					timestamp: "2026-10-26T12:00:00.000Z",
				},
			}),
			{ status: 404, headers: { "content-type": "application/json" } },
		);
	});

	globalThis.fetch = mock as unknown as typeof fetch;

	return {
		fetch: mock,
		calls,
		set: (key, handler) => {
			handlers[key] = handler;
		},
	};
}

function safeJson(value: string): unknown {
	try {
		return JSON.parse(value);
	} catch {
		return value;
	}
}

/** Erros prontos para os testes de falha. */
export const mockFailures = {
	unauthorized: () => failure(401, "UNAUTHORIZED", "Sessão expirada."),
	invalidCredentials: () =>
		failure(401, "INVALID_CREDENTIALS", "E-mail ou senha inválidos."),
	rateLimit: () =>
		failure(429, "RATE_LIMIT_EXCEEDED", "Muitas tentativas de login."),
	conflict: (
		code = "CONFLICT",
		message = "Registro alterado por outra pessoa.",
	) => failure(409, code, message),
	validation: (message = "Dados inválidos.") =>
		failure(400, "VALIDATION_ERROR", message),
	serverError: () =>
		failure(500, "INTERNAL_ERROR", "Erro interno do servidor."),
};
