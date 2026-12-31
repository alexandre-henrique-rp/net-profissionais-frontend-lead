import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "#/lib/api";

export type CnpjCaptureTemperature = "QUENTE" | "MORNO" | "FRIO";

export interface CnpjApiQuotaInfo {
	quotaLimit: number | null;
	quotaRemaining: number | null;
	rateLimitLimit: number | null;
	rateLimitRemaining: number | null;
}

export interface CnpjApiPagination {
	limite: number;
	total: number | null;
	total_limitado: boolean | null;
	tem_proxima_pagina: boolean;
	tem_pagina_anterior: boolean;
	cursor_consulta_atual: string | null;
	cursor_pagina_atual: string | null;
	proximo_cursor: string | null;
	cursor_anterior: string | null;
}

export interface CnpjCaptureSocio {
	name: string;
	role: string | null;
	ageRange: string | null;
	entryDate: string | null;
}

export interface CnpjCaptureCandidate {
	cnpj: string;
	companyName: string | null;
	tradeName: string | null;
	situacaoCadastral: string | null;
	openingDate: string | null;
	establishmentType?: "MATRIZ" | "FILIAL" | null;
	primaryCnae: string | null;
	cnaeDescription: string | null;
	capitalSocial: number | null;
	companySize: "ME" | "EPP" | "DEMAIS" | null;
	companySizeLabel: string | null;
	naturezaJuridica: string | null;
	sector: string;
	phone1: string | null;
	phone2: string | null;
	email: string | null;
	postalCode: string | null;
	street: string | null;
	number: string | null;
	complement: string | null;
	neighborhood: string | null;
	city: string | null;
	state: string | null;
	simplesOptante: boolean | null;
	meiOptante: boolean | null;
	socios: CnpjCaptureSocio[];
	alreadyInPool: boolean;
	cached304: boolean;
	enrichmentFailed?: boolean;
}

export interface CnpjApiHealth {
	status: string;
	versao?: string;
	verificado_em?: string;
	bases?: {
		cnpj?: {
			ok: boolean;
			estabelecimentos?: number;
			mes_dump?: string;
		};
	};
}

export interface CnpjStateOption {
	id: string;
	nome: string;
}

export interface CnpjCityOption {
	id: string;
	nome: string;
}

export interface CnpjCnaeOption {
	codigo: string;
	descricao: string;
	divisao?: string;
	grupo?: string;
	classe?: string;
}

export interface CnpjLegalNatureOption {
	id: string;
	descricao: string;
}

export interface CnpjSituationOption {
	id: string;
	descricao: string;
}

export interface CnpjCaptureStatus {
	enabled: boolean;
	baseUrl: string;
	quota: CnpjApiQuotaInfo | null;
	health?: CnpjApiHealth | null;
}

export interface CnpjCaptureLookupResponse {
	item: CnpjCaptureCandidate;
	quota: CnpjApiQuotaInfo;
}

export interface CnpjCaptureFiltersInput {
	termo?: string;
	atividade_principal_id?: string;
	atividade_secundaria_id?: string;
	atividade_id?: string;
	natureza_juridica_id?: string;
	razao_social?: string;
	nome_fantasia?: string;
	pais_id?: string;
	estado_id?: string;
	cidade_id?: string;
	cep?: string;
	bairro?: string;
	ddd?: string;
	capital_social_min?: number;
	capital_social_max?: number;
	somente_mei?: boolean;
	excluir_mei?: boolean;
	mei?: boolean;
	somente_simples?: boolean;
	excluir_simples?: boolean;
	somente_matriz?: boolean;
	somente_filial?: boolean;
	com_telefone?: boolean;
	somente_fixo?: boolean;
	somente_celular?: boolean;
	com_email?: boolean;
	situacao_cadastral?: string;
	data_situacao_cadastral_de?: string;
	data_situacao_cadastral_ate?: string;
	porte_id?: string;
	socio_nome?: string;
	socio_cpf_cnpj?: string;
	data_inicio_atividade_de?: string;
	data_inicio_atividade_ate?: string;
}

export interface CnpjCaptureSearchInput extends CnpjCaptureFiltersInput {
	limite?: number;
	cursor?: string;
	enrich?: boolean;
}

export interface CnpjCaptureSearchResult {
	items: CnpjCaptureCandidate[];
	pagination: CnpjApiPagination;
	filtersApplied: Record<string, string | string[]>;
	quota: CnpjApiQuotaInfo;
	warnings: string[];
}

export interface CnpjCaptureImportInput {
	cnpjs: string[];
	custom_sector?: string;
	temperature?: CnpjCaptureTemperature;
}

export interface CnpjCaptureImportResult {
	importedCount: number;
	skippedCount: number;
	failedCount: number;
	items: Array<{ id: string }>;
	skipped: Array<{ cnpj: string; reason: string }>;
	failed: Array<{ cnpj: string; reason: string }>;
}

export interface CnpjCaptureBatchImportInput extends CnpjCaptureFiltersInput {
	max_leads?: number;
	cursor?: string;
	custom_sector?: string;
	temperature?: CnpjCaptureTemperature;
}

export interface CnpjCaptureBatchImportResult extends CnpjCaptureImportResult {
	pagesVisited: number;
	nextCursor: string | null;
	hasMore: boolean;
	quota: CnpjApiQuotaInfo | null;
}

export const cnpjCaptureStatusQueryKey = [
	"integrations",
	"cnpj-capture",
	"status",
] as const;

export function useCnpjCaptureStatus() {
	return useQuery({
		queryKey: cnpjCaptureStatusQueryKey,
		queryFn: () =>
			apiFetch<CnpjCaptureStatus>("/integrations/cnpj-capture/status"),
		retry: false,
	});
}

export function useCnpjStates(enabled = true) {
	return useQuery({
		queryKey: ["integrations", "cnpj-capture", "states"],
		queryFn: () =>
			apiFetch<CnpjStateOption[]>("/integrations/cnpj-capture/states"),
		enabled,
		staleTime: Number.POSITIVE_INFINITY,
		retry: false,
	});
}

export function useCnpjCities(estadoId: string, enabled = true) {
	const cleanedState = estadoId.trim().toUpperCase();

	return useQuery({
		queryKey: ["integrations", "cnpj-capture", "cities", cleanedState || "ALL"],
		queryFn: () =>
			apiFetch<CnpjCityOption[]>("/integrations/cnpj-capture/cities", {
				query: cleanedState ? { estado_id: cleanedState } : undefined,
			}),
		enabled,
		staleTime: 10 * 60 * 1000,
		retry: false,
	});
}

export function useCnpjCnaes(query: string, enabled = true) {
	const cleaned = query.trim();

	return useQuery({
		queryKey: ["integrations", "cnpj-capture", "cnaes", cleaned || "ALL"],
		queryFn: () =>
			apiFetch<CnpjCnaeOption[]>("/integrations/cnpj-capture/cnaes", {
				query: {
					...(cleaned ? { q: cleaned } : {}),
					limit: 60,
				},
			}),
		enabled,
		staleTime: 5 * 60 * 1000,
		retry: false,
	});
}

export function useCnpjLegalNatures(query: string, enabled = true) {
	const cleaned = query.trim();

	return useQuery({
		queryKey: [
			"integrations",
			"cnpj-capture",
			"legal-natures",
			cleaned || "ALL",
		],
		queryFn: () =>
			apiFetch<CnpjLegalNatureOption[]>(
				"/integrations/cnpj-capture/legal-natures",
				{
					query: cleaned ? { q: cleaned } : undefined,
				},
			),
		enabled,
		staleTime: 10 * 60 * 1000,
		retry: false,
	});
}

export function useCnpjSituations(enabled = true) {
	return useQuery({
		queryKey: ["integrations", "cnpj-capture", "situations"],
		queryFn: () =>
			apiFetch<CnpjSituationOption[]>("/integrations/cnpj-capture/situations"),
		enabled,
		staleTime: Number.POSITIVE_INFINITY,
		retry: false,
	});
}

export function useCnpjCaptureLookup() {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (cnpj: string) =>
			apiFetch<CnpjCaptureLookupResponse>(
				`/integrations/cnpj-capture/cnpj/${encodeURIComponent(cnpj)}`,
			),
		onSuccess: (data) => {
			client.setQueryData<CnpjCaptureStatus>(
				cnpjCaptureStatusQueryKey,
				(current) => (current ? { ...current, quota: data.quota } : current),
			);
		},
	});
}

export function useCnpjCaptureSearch() {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (input: CnpjCaptureSearchInput) =>
			apiFetch<CnpjCaptureSearchResult>("/integrations/cnpj-capture/search", {
				method: "POST",
				body: input,
			}),
		onSuccess: (data) => {
			client.setQueryData<CnpjCaptureStatus>(
				cnpjCaptureStatusQueryKey,
				(current) => (current ? { ...current, quota: data.quota } : current),
			);
		},
	});
}

export function useCnpjCaptureImport() {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (input: CnpjCaptureImportInput) =>
			apiFetch<CnpjCaptureImportResult>("/integrations/cnpj-capture/import", {
				method: "POST",
				body: input,
			}),
		onSuccess: () => {
			void client.invalidateQueries({ queryKey: ["leads", "pool"] });
			void client.invalidateQueries({ queryKey: ["pipeline"] });
		},
	});
}

export function useCnpjCaptureImportBatch() {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (input: CnpjCaptureBatchImportInput) =>
			apiFetch<CnpjCaptureBatchImportResult>(
				"/integrations/cnpj-capture/import-batch",
				{
					method: "POST",
					body: input,
				},
			),
		onSuccess: (data) => {
			void client.invalidateQueries({ queryKey: ["leads", "pool"] });
			void client.invalidateQueries({ queryKey: ["pipeline"] });
			if (data.quota) {
				client.setQueryData<CnpjCaptureStatus>(
					cnpjCaptureStatusQueryKey,
					(current) => (current ? { ...current, quota: data.quota } : current),
				);
			}
		},
	});
}

/** Filtros que podem causar timeout 503 quando combinados com `estado_id=SP`. */
const HEAVY_SP_FIELDS: ReadonlyArray<keyof CnpjCaptureFiltersInput> = [
	"atividade_principal_id",
	"atividade_secundaria_id",
	"atividade_id",
	"cidade_id",
	"cep",
	"razao_social",
	"nome_fantasia",
	"socio_nome",
	"socio_cpf_cnpj",
	"natureza_juridica_id",
];

export function hasHeavySpWarning(filters: CnpjCaptureFiltersInput): boolean {
	if (filters.estado_id?.trim().toUpperCase() !== "SP") return false;
	return HEAVY_SP_FIELDS.some((field) => {
		const value = filters[field];
		return typeof value === "string" && value.trim().length > 0;
	});
}

/** Detecta múltiplas cidades combinadas com CNAE (pode estourar 8s / 503). */
export function hasHeavyMultiCityCnaeWarning(
	filters: CnpjCaptureFiltersInput,
): boolean {
	const cities = (filters.cidade_id ?? "")
		.split(",")
		.map((id) => id.trim())
		.filter(Boolean);
	if (cities.length < 2) return false;
	return Boolean(
		filters.atividade_principal_id?.trim() ||
			filters.atividade_secundaria_id?.trim() ||
			filters.atividade_id?.trim(),
	);
}
