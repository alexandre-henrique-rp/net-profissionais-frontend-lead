import { useNavigate } from "@tanstack/react-router";
import { type FormEvent, type KeyboardEvent, useMemo, useState } from "react";
import { PageHeader } from "#/components/layout/PageHeader";
import { Badge } from "#/components/ui/Badge";
import { Button } from "#/components/ui/Button";
import { Card } from "#/components/ui/Card";
import { Field, TextInput } from "#/components/ui/Field";
import { maskCnpj, onlyDigits, UF_OPTIONS } from "#/features/leads-pool/data";
import { ApiError } from "#/lib/api";
import {
	type CnpjCaptureCandidate,
	type CnpjCaptureFiltersInput,
	type CnpjCaptureSearchResult,
	type CnpjCaptureTemperature,
	type CnpjCityOption,
	type CnpjCnaeOption,
	type CnpjLegalNatureOption,
	hasHeavyMultiCityCnaeWarning,
	useCnpjCaptureImport,
	useCnpjCaptureImportBatch,
	useCnpjCaptureLookup,
	useCnpjCaptureSearch,
	useCnpjCaptureStatus,
	useCnpjCities,
	useCnpjSituations,
	useCnpjStates,
} from "./api";
import { CnaeMultiSelect } from "./CnaeMultiSelect";
import { LegalNatureSelect } from "./LegalNatureSelect";
import { COMPACT_INPUT_OVERRIDE, COMPACT_SELECT_CLASS } from "./styles";

type CaptureTab = "search" | "single";

const SITUACAO_FALLBACK_OPTIONS = [
	{ value: "", label: "Todas" },
	{ value: "01", label: "01 · Nula" },
	{ value: "02", label: "02 · Ativa" },
	{ value: "03", label: "03 · Suspensa" },
	{ value: "04", label: "04 · Inapta" },
	{ value: "08", label: "08 · Baixada" },
];

const LIMIT_OPTIONS = [10, 20, 50, 100];

const MAX_CNAES = 20;
const MAX_CEPS = 10;
const MAX_BAIRROS = 20;
const MAX_DDDS = 20;
const MAX_CITIES = 50;
const MAX_TERMS = 10;

function splitCsv(value?: string): string[] {
	if (!value) return [];
	return Array.from(
		new Set(
			value
				.split(",")
				.map((part) => part.trim())
				.filter(Boolean),
		),
	);
}

/** Valida combinações conflitantes e limites oficiais da API antes de chamar o servidor. */
function validateSearchFilters(
	filters: CnpjCaptureFiltersInput,
): string | null {
	if (Object.keys(filters).length === 0) {
		return "Informe pelo menos um filtro para pesquisar CNPJs (ex.: situação cadastral, UF, CNAE ou data de abertura).";
	}
	if (filters.somente_matriz && filters.somente_filial) {
		return "Não é possível combinar “Somente matriz” com “Somente filial”.";
	}
	if (filters.somente_simples && filters.excluir_simples) {
		return "Não é possível combinar “Somente Simples Nacional” com “Excluir Simples Nacional”.";
	}
	if (filters.somente_mei && filters.excluir_mei) {
		return "Não é possível combinar “Somente MEI” com “Excluir MEI”.";
	}
	if (filters.somente_fixo && filters.somente_celular) {
		return "Não é possível combinar “Somente telefone fixo” com “Somente celular”.";
	}
	if (
		typeof filters.capital_social_min === "number" &&
		typeof filters.capital_social_max === "number" &&
		filters.capital_social_min > filters.capital_social_max
	) {
		return "O capital social mínimo não pode ser maior que o capital social máximo.";
	}

	const terms = splitCsv(filters.termo);
	if (terms.length > MAX_TERMS) {
		return `Máximo de ${MAX_TERMS} termos por busca.`;
	}
	if (terms.some((term) => term.length < 3)) {
		return "Cada termo de razão social ou nome fantasia deve ter pelo menos 3 caracteres.";
	}

	if (splitCsv(filters.atividade_principal_id).length > MAX_CNAES) {
		return `Máximo de ${MAX_CNAES} CNAEs principais por busca.`;
	}
	if (splitCsv(filters.atividade_secundaria_id).length > MAX_CNAES) {
		return `Máximo de ${MAX_CNAES} CNAEs secundários por busca.`;
	}

	const ceps = splitCsv(filters.cep);
	if (ceps.length > MAX_CEPS) {
		return `Máximo de ${MAX_CEPS} CEPs por busca.`;
	}
	if (ceps.some((cep) => cep.length < 7 || cep.length > 8)) {
		return "Informe CEPs válidos com 7 ou 8 dígitos.";
	}

	if (splitCsv(filters.bairro).length > MAX_BAIRROS) {
		return `Máximo de ${MAX_BAIRROS} bairros por busca.`;
	}

	const ddds = splitCsv(filters.ddd);
	if (ddds.length > MAX_DDDS) {
		return `Máximo de ${MAX_DDDS} DDDs por busca.`;
	}
	if (ddds.some((ddd) => ddd.length !== 2)) {
		return "Informe DDDs válidos com 2 dígitos.";
	}

	if (splitCsv(filters.cidade_id).length > MAX_CITIES) {
		return `Máximo de ${MAX_CITIES} municípios por busca.`;
	}

	return null;
}

const CURRENCY = new Intl.NumberFormat("pt-BR", {
	style: "currency",
	currency: "BRL",
});

const NUMBER_FMT = new Intl.NumberFormat("pt-BR");

function extractErrorDetails(error: unknown): {
	message: string;
	upgradeUrl?: string;
} {
	if (error instanceof ApiError) {
		const details =
			error.details && typeof error.details === "object"
				? (error.details as {
						upgrade_url?: unknown;
						retry_after_seconds?: unknown;
					})
				: undefined;
		const upgradeUrl =
			typeof details?.upgrade_url === "string"
				? details.upgrade_url
				: undefined;
		const retryAfter =
			typeof details?.retry_after_seconds === "number"
				? details.retry_after_seconds
				: undefined;

		if (error.code === "CNPJ_API_TIMEOUT" || error.status === 503) {
			return {
				message:
					error.message ||
					"A busca demorou demais; use mais filtros ou evite combinar várias cidades com CNAE.",
			};
		}
		if (error.code === "CNPJ_FILTER_INVALID") {
			return {
				message:
					error.message ||
					"Um dos filtros informados é inválido na API de CNPJ.",
			};
		}
		if (error.code === "CNPJ_API_QUOTA_EXCEEDED") {
			return {
				message:
					error.message ||
					"Cota mensal da API de CNPJ esgotada. Faça upgrade ou aguarde a renovação.",
				upgradeUrl,
			};
		}
		if (error.code === "CNPJ_API_PLAN_NO_SEARCH") {
			return {
				message:
					error.message ||
					"Seu plano na API de CNPJ não inclui busca por filtros.",
				upgradeUrl,
			};
		}
		if (error.code === "CNPJ_API_RATE_LIMIT") {
			return {
				message: retryAfter
					? `${error.message || "Limite de requisições por minuto atingido."} Tente novamente em ${retryAfter}s.`
					: error.message || "Limite de requisições por minuto atingido.",
			};
		}
		if (error.code === "CNPJ_FILTER_REQUIRED") {
			return {
				message:
					"Informe pelo menos um filtro para pesquisar CNPJs (ex.: situação cadastral, UF, CNAE ou data de abertura).",
			};
		}
		if (error.code === "CNPJ_API_NOT_CONFIGURED") {
			return {
				message:
					"API de CNPJ não configurada no servidor. Configure CNPJ_API_CLIENT_ID e CNPJ_API_CLIENT_SECRET.",
			};
		}
		return {
			message: error.message || "Não foi possível concluir a operação.",
		};
	}
	if (error instanceof Error && error.message)
		return { message: error.message };
	return { message: "Não foi possível concluir a operação." };
}

function formatError(error: unknown, fallback: string): string {
	return extractErrorDetails(error).message || fallback;
}

function formatEstabelecimentos(count: number | undefined): string {
	if (!count || count <= 0) return "";
	if (count >= 1_000_000) {
		return `${(count / 1_000_000).toFixed(1).replace(".", ",")}M empresas`;
	}
	return `${NUMBER_FMT.format(count)} empresas`;
}

function buildFiltersPayload(
	raw: CnpjCaptureFiltersInput,
): CnpjCaptureFiltersInput {
	const cleaned: CnpjCaptureFiltersInput = {};
	const target = cleaned as Record<string, string | number | boolean>;
	for (const [key, value] of Object.entries(raw)) {
		if (typeof value === "string") {
			const trimmed = value.trim();
			if (trimmed.length > 0) target[key] = trimmed;
		} else if (typeof value === "number" && Number.isFinite(value)) {
			target[key] = value;
		} else if (value === true) {
			target[key] = true;
		}
	}
	return cleaned;
}

function ToggleSwitch({
	id,
	label,
	checked,
	onToggle,
}: {
	id: string;
	label: string;
	checked: boolean;
	onToggle: (next: boolean) => void;
}) {
	return (
		<div
			className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 transition-colors ${
				checked
					? "border-primary-500/50 bg-info-50"
					: "border-line-strong bg-canvas hover:border-grid"
			}`}
		>
			<button
				id={id}
				type="button"
				role="switch"
				aria-checked={checked}
				onClick={() => onToggle(!checked)}
				className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
					checked
						? "border-primary-500 bg-primary-500"
						: "border-ink-subtle bg-grid"
				}`}
			>
				<span
					className={`inline-block size-3.5 rounded-full bg-white shadow-sm transition-transform ${
						checked ? "translate-x-4" : "translate-x-0.5"
					}`}
				/>
			</button>
			<label
				htmlFor={id}
				className="cursor-pointer select-none text-[12px] leading-tight font-semibold text-ink-strong"
			>
				{label}
			</label>
		</div>
	);
}

function TagListField({
	label,
	ariaLabel,
	placeholder,
	hint,
	value,
	items,
	maxLength,
	inputMode,
	onValueChange,
	onAdd,
	onRemove,
}: {
	label: string;
	ariaLabel: string;
	placeholder: string;
	hint: string;
	value: string;
	items: string[];
	maxLength?: number;
	inputMode?: "text" | "numeric";
	onValueChange: (next: string) => void;
	onAdd: (raw: string) => void;
	onRemove: (item: string) => void;
}) {
	function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
		if (event.key === "Enter") {
			event.preventDefault();
			onAdd(value);
		}
	}

	return (
		<div className="flex flex-col gap-1">
			<Field label={label}>
				<TextInput
					aria-label={ariaLabel}
					placeholder={placeholder}
					value={value}
					maxLength={maxLength}
					inputMode={inputMode}
					className={COMPACT_INPUT_OVERRIDE}
					onChange={(e) => onValueChange(e.target.value)}
					onKeyDown={handleKeyDown}
				/>
			</Field>
			<p className="text-[11px] leading-snug text-ink">{hint}</p>
			{items.length > 0 ? (
				<div className="mt-0.5 flex flex-wrap gap-1.5">
					{items.map((item) => (
						<span
							key={item}
							className="inline-flex items-center gap-1 rounded-full border border-accent-200 bg-accent-50 px-2.5 py-0.5 text-[11px] font-semibold text-accent-500"
						>
							{item}
							<button
								type="button"
								aria-label={`Remover ${label.toLowerCase()} ${item}`}
								onClick={() => onRemove(item)}
								className="ml-0.5 font-bold hover:text-brand-600"
							>
								×
							</button>
						</span>
					))}
				</div>
			) : null}
		</div>
	);
}

function CandidateCard({
	item,
	selectable,
	selected,
	onToggleSelect,
}: {
	item: CnpjCaptureCandidate;
	selectable?: boolean;
	selected?: boolean;
	onToggleSelect?: () => void;
}) {
	const address = [
		[item.street, item.number].filter(Boolean).join(", "),
		item.neighborhood,
		[item.city, item.state].filter(Boolean).join("/"),
		item.postalCode ? `CEP ${item.postalCode}` : null,
	]
		.filter(Boolean)
		.join(" · ");

	return (
		<article
			data-testid={`cnpj-candidate-${item.cnpj}`}
			className="flex flex-col gap-2.5 rounded-xl border border-line-strong bg-surface p-3.5 shadow-xs transition-colors hover:border-grid"
		>
			<div className="flex flex-wrap items-start justify-between gap-2">
				<div className="flex min-w-0 flex-1 items-start gap-3">
					{selectable ? (
						<input
							type="checkbox"
							checked={Boolean(selected)}
							disabled={item.alreadyInPool}
							aria-label={`Selecionar ${item.companyName ?? item.cnpj}`}
							onChange={onToggleSelect}
							className="mt-1 size-4 shrink-0 accent-primary-500 disabled:cursor-not-allowed disabled:opacity-50"
						/>
					) : null}
					<div className="min-w-0">
						<p className="truncate text-sm font-bold text-ink-strong">
							{item.companyName ?? `CNPJ ${maskCnpj(item.cnpj)}`}
						</p>
						{item.tradeName ? (
							<p className="truncate text-xs text-ink-muted">
								Fantasia: {item.tradeName}
							</p>
						) : null}
						<p className="mt-0.5 font-mono text-xs text-ink-muted">
							{maskCnpj(item.cnpj)}
						</p>
					</div>
				</div>
				<div className="flex flex-wrap items-center gap-1.5">
					{item.situacaoCadastral ? (
						<Badge
							tone={
								item.situacaoCadastral.toLowerCase() === "ativa"
									? "success"
									: "warning"
							}
						>
							{item.situacaoCadastral}
						</Badge>
					) : null}
					{item.establishmentType ? (
						<Badge tone="neutral">
							{item.establishmentType === "MATRIZ" ? "Matriz" : "Filial"}
						</Badge>
					) : null}
					{item.cached304 ? <Badge tone="info">Cache 304</Badge> : null}
					{item.alreadyInPool ? <Badge tone="neutral">Já no Pool</Badge> : null}
					{item.enrichmentFailed ? (
						<Badge tone="warning">Sem detalhe</Badge>
					) : null}
				</div>
			</div>

			{!item.enrichmentFailed ? (
				<div className="grid grid-cols-1 gap-2 text-xs text-ink sm:grid-cols-2 lg:grid-cols-3">
					{item.primaryCnae ? (
						<p className="min-w-0 truncate">
							<strong className="text-ink-strong">CNAE:</strong>{" "}
							{item.primaryCnae}
							{item.cnaeDescription ? ` — ${item.cnaeDescription}` : ""}
						</p>
					) : null}
					{item.companySizeLabel ? (
						<p>
							<strong className="text-ink-strong">Porte:</strong>{" "}
							{item.companySizeLabel}
						</p>
					) : null}
					{item.openingDate ? (
						<p>
							<strong className="text-ink-strong">Abertura:</strong>{" "}
							{item.openingDate}
						</p>
					) : null}
					{item.capitalSocial !== null ? (
						<p>
							<strong className="text-ink-strong">Capital:</strong>{" "}
							{CURRENCY.format(item.capitalSocial)}
						</p>
					) : null}
					{item.phone1 ? (
						<p>
							<strong className="text-ink-strong">Tel.:</strong> {item.phone1}
							{item.phone2 ? ` / ${item.phone2}` : ""}
						</p>
					) : null}
					{item.email ? (
						<p className="truncate">
							<strong className="text-ink-strong">E-mail:</strong> {item.email}
						</p>
					) : null}
					{address ? (
						<p className="sm:col-span-2 lg:col-span-3">
							<strong className="text-ink-strong">Endereço:</strong> {address}
						</p>
					) : null}
					{item.socios.length > 0 ? (
						<p className="sm:col-span-2 lg:col-span-3">
							<strong className="text-ink-strong">Sócios:</strong>{" "}
							{item.socios
								.slice(0, 4)
								.map((s) => (s.role ? `${s.name} (${s.role})` : s.name))
								.join(" · ")}
							{item.socios.length > 4 ? ` (+${item.socios.length - 4})` : ""}
						</p>
					) : null}
				</div>
			) : null}
		</article>
	);
}

export function CnpjCapturePage() {
	const navigate = useNavigate();
	const statusQuery = useCnpjCaptureStatus();
	const searchMutation = useCnpjCaptureSearch();
	const lookupMutation = useCnpjCaptureLookup();
	const importMutation = useCnpjCaptureImport();
	const importBatchMutation = useCnpjCaptureImportBatch();

	const [tab, setTab] = useState<CaptureTab>("search");
	const [feedback, setFeedback] = useState("");
	const [errorMsg, setErrorMsg] = useState("");
	const [errorUpgradeUrl, setErrorUpgradeUrl] = useState<string | null>(null);

	// Filtros da busca
	const [filters, setFilters] = useState<CnpjCaptureFiltersInput>({
		termo: "",
		situacao_cadastral: "02",
		data_inicio_atividade_de: "2020-01-01",
		data_inicio_atividade_ate: "",
		estado_id: "",
		atividade_principal_id: "",
		atividade_secundaria_id: "",
		atividade_id: "",
		cep: "",
		bairro: "",
		ddd: "",
		cidade_id: "",
		natureza_juridica_id: "",
		somente_mei: false,
		excluir_mei: false,
		somente_simples: false,
		excluir_simples: false,
		somente_matriz: false,
		somente_filial: false,
		com_telefone: false,
		somente_fixo: false,
		somente_celular: false,
		com_email: false,
	});
	const [termInput, setTermInput] = useState("");
	const [selectedTerms, setSelectedTerms] = useState<string[]>([]);
	const [bairroInput, setBairroInput] = useState("");
	const [selectedBairros, setSelectedBairros] = useState<string[]>([]);
	const [cepInput, setCepInput] = useState("");
	const [selectedCeps, setSelectedCeps] = useState<string[]>([]);
	const [dddInput, setDddInput] = useState("");
	const [selectedDdds, setSelectedDdds] = useState<string[]>([]);
	const [capitalMinInput, setCapitalMinInput] = useState("");
	const [capitalMaxInput, setCapitalMaxInput] = useState("");
	const [selectedLegalNature, setSelectedLegalNature] =
		useState<CnpjLegalNatureOption | null>(null);
	const [selectedPrimaryCnaes, setSelectedPrimaryCnaes] = useState<
		CnpjCnaeOption[]
	>([]);
	const [selectedSecondaryCnaes, setSelectedSecondaryCnaes] = useState<
		CnpjCnaeOption[]
	>([]);
	const [selectedCities, setSelectedCities] = useState<CnpjCityOption[]>([]);

	const apiEnabled = statusQuery.data?.enabled === true;
	const statesQuery = useCnpjStates(apiEnabled);
	const situationsQuery = useCnpjSituations(apiEnabled);
	const citiesQuery = useCnpjCities(filters.estado_id ?? "", apiEnabled);

	const cityOptions = useMemo(() => {
		const list = citiesQuery.data ?? [];
		return [...list].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
	}, [citiesQuery.data]);

	const [limite, setLimite] = useState(20);
	const [maxBatchLeads, setMaxBatchLeads] = useState(25);
	const [customSector, setCustomSector] = useState("");
	const [temperature, setTemperature] =
		useState<CnpjCaptureTemperature>("MORNO");

	// Estado de paginação por cursor
	const [searchResult, setSearchResult] =
		useState<CnpjCaptureSearchResult | null>(null);
	const [cursorStack, setCursorStack] = useState<Array<string | undefined>>([]);
	const [currentCursor, setCurrentCursor] = useState<string | undefined>(
		undefined,
	);
	const [selectedCnpjs, setSelectedCnpjs] = useState<Set<string>>(new Set());

	// Consulta individual
	const [singleCnpj, setSingleCnpj] = useState("");

	const multiCityCnaeWarning = hasHeavyMultiCityCnaeWarning(filters);
	const quota = statusQuery.data?.quota;
	const healthCnpj = statusQuery.data?.health?.bases?.cnpj;

	const stateOptions =
		statesQuery.data && statesQuery.data.length > 0
			? [
					{ value: "", label: "Todas" },
					...statesQuery.data.map((s) => ({
						value: s.id,
						label: `${s.id} — ${s.nome}`,
					})),
				]
			: UF_OPTIONS.map((opt) => ({
					value: opt.value === "all" ? "" : opt.value,
					label: opt.label,
				}));

	const situationOptions =
		situationsQuery.data && situationsQuery.data.length > 0
			? [
					{ value: "", label: "Todas" },
					...situationsQuery.data.map((s) => ({
						value: s.id,
						label: `${s.id} · ${s.descricao}`,
					})),
				]
			: SITUACAO_FALLBACK_OPTIONS;

	function setErrorFromUnknown(error: unknown, fallback: string) {
		const info = extractErrorDetails(error);
		setErrorMsg(info.message || fallback);
		setErrorUpgradeUrl(info.upgradeUrl ?? null);
	}

	function updateFilter<K extends keyof CnpjCaptureFiltersInput>(
		key: K,
		value: string,
	) {
		setFilters((prev) => ({ ...prev, [key]: value }));
	}

	function handleStateChange(nextState: string) {
		setSelectedCities([]);
		setFilters((prev) => ({
			...prev,
			estado_id: nextState,
			cidade_id: "",
		}));
	}

	function addCity(city: CnpjCityOption) {
		if (selectedCities.length >= MAX_CITIES) {
			setErrorMsg(`Máximo de ${MAX_CITIES} municípios por busca.`);
			return;
		}
		setSelectedCities((prev) => {
			if (prev.some((c) => c.id === city.id) || prev.length >= MAX_CITIES) {
				return prev;
			}
			const next = [...prev, city];
			setFilters((f) => ({
				...f,
				cidade_id: next.map((c) => c.id).join(","),
			}));
			return next;
		});
	}

	function removeCity(cityId: string) {
		setSelectedCities((prev) => {
			const next = prev.filter((c) => c.id !== cityId);
			setFilters((f) => ({
				...f,
				cidade_id: next.map((c) => c.id).join(","),
			}));
			return next;
		});
	}

	function handlePrimaryCnaesChange(next: CnpjCnaeOption[]) {
		setSelectedPrimaryCnaes(next);
		setFilters((prev) => ({
			...prev,
			atividade_principal_id: next.map((item) => item.codigo).join(","),
		}));
	}

	function handleSecondaryCnaesChange(next: CnpjCnaeOption[]) {
		setSelectedSecondaryCnaes(next);
		setFilters((prev) => ({
			...prev,
			atividade_secundaria_id: next.map((item) => item.codigo).join(","),
		}));
	}

	function addTerm(rawTerm: string) {
		const cleaned = rawTerm.trim();
		if (cleaned.length === 0) return;
		if (cleaned.length < 3) {
			setErrorMsg(
				"Cada termo de razão social ou nome fantasia deve ter pelo menos 3 caracteres.",
			);
			return;
		}
		if (selectedTerms.length >= MAX_TERMS) {
			setErrorMsg(`Máximo de ${MAX_TERMS} termos por busca.`);
			return;
		}
		setErrorMsg("");
		setSelectedTerms((prev) => {
			if (prev.some((t) => t.toLowerCase() === cleaned.toLowerCase())) {
				return prev;
			}
			const next = [...prev, cleaned];
			setFilters((f) => ({ ...f, termo: next.join(",") }));
			return next;
		});
		setTermInput("");
	}

	function removeTerm(termToRemove: string) {
		setSelectedTerms((prev) => {
			const next = prev.filter((t) => t !== termToRemove);
			setFilters((f) => ({ ...f, termo: next.join(",") }));
			return next;
		});
	}

	function addBairro(rawBairro: string) {
		const cleaned = rawBairro.trim().toUpperCase();
		if (!cleaned) return;
		if (selectedBairros.length >= MAX_BAIRROS) {
			setErrorMsg(`Máximo de ${MAX_BAIRROS} bairros por busca.`);
			return;
		}
		setErrorMsg("");
		setSelectedBairros((prev) => {
			if (prev.includes(cleaned)) return prev;
			const next = [...prev, cleaned];
			setFilters((f) => ({ ...f, bairro: next.join(",") }));
			return next;
		});
		setBairroInput("");
	}

	function removeBairro(bairroToRemove: string) {
		setSelectedBairros((prev) => {
			const next = prev.filter((b) => b !== bairroToRemove);
			setFilters((f) => ({ ...f, bairro: next.join(",") }));
			return next;
		});
	}

	function addCep(rawCep: string) {
		const digits = onlyDigits(rawCep);
		if (!digits) return;
		if (digits.length < 7 || digits.length > 8) {
			setErrorMsg("Informe um CEP válido com 7 ou 8 dígitos.");
			return;
		}
		if (selectedCeps.length >= MAX_CEPS) {
			setErrorMsg(`Máximo de ${MAX_CEPS} CEPs por busca.`);
			return;
		}
		setErrorMsg("");
		setSelectedCeps((prev) => {
			if (prev.includes(digits) || prev.length >= MAX_CEPS) return prev;
			const next = [...prev, digits];
			setFilters((f) => ({ ...f, cep: next.join(",") }));
			return next;
		});
		setCepInput("");
	}

	function removeCep(cepToRemove: string) {
		setSelectedCeps((prev) => {
			const next = prev.filter((c) => c !== cepToRemove);
			setFilters((f) => ({ ...f, cep: next.join(",") }));
			return next;
		});
	}

	function addDdd(rawDdd: string) {
		const digits = onlyDigits(rawDdd);
		if (!digits) return;
		if (digits.length !== 2) {
			setErrorMsg("Informe um DDD válido com 2 dígitos.");
			return;
		}
		if (selectedDdds.length >= MAX_DDDS) {
			setErrorMsg(`Máximo de ${MAX_DDDS} DDDs por busca.`);
			return;
		}
		setErrorMsg("");
		setSelectedDdds((prev) => {
			if (prev.includes(digits) || prev.length >= MAX_DDDS) return prev;
			const next = [...prev, digits];
			setFilters((f) => ({ ...f, ddd: next.join(",") }));
			return next;
		});
		setDddInput("");
	}

	function removeDdd(dddToRemove: string) {
		setSelectedDdds((prev) => {
			const next = prev.filter((d) => d !== dddToRemove);
			setFilters((f) => ({ ...f, ddd: next.join(",") }));
			return next;
		});
	}

	function setToggle(
		key:
			| "somente_mei"
			| "excluir_mei"
			| "somente_simples"
			| "excluir_simples"
			| "somente_matriz"
			| "somente_filial"
			| "com_telefone"
			| "somente_fixo"
			| "somente_celular"
			| "com_email",
		value: boolean,
		exclusiveKey?:
			| "somente_mei"
			| "excluir_mei"
			| "somente_simples"
			| "excluir_simples"
			| "somente_matriz"
			| "somente_filial"
			| "somente_fixo"
			| "somente_celular",
	) {
		setFilters((prev) => ({
			...prev,
			[key]: value,
			...(value && exclusiveKey ? { [exclusiveKey]: false } : {}),
		}));
	}

	function handleLegalNatureChange(next: CnpjLegalNatureOption | null) {
		setSelectedLegalNature(next);
		setFilters((prev) => ({
			...prev,
			natureza_juridica_id: next?.id ?? "",
		}));
	}

	function buildEffectiveFilters(): CnpjCaptureFiltersInput {
		const pendingTerm = termInput.trim();
		const mergedTerms = [...selectedTerms];
		if (
			pendingTerm.length > 0 &&
			!mergedTerms.some((t) => t.toLowerCase() === pendingTerm.toLowerCase())
		) {
			mergedTerms.push(pendingTerm);
		}

		const pendingBairro = bairroInput.trim().toUpperCase();
		const mergedBairros = [...selectedBairros];
		if (pendingBairro.length > 0 && !mergedBairros.includes(pendingBairro)) {
			mergedBairros.push(pendingBairro);
		}

		const pendingCep = onlyDigits(cepInput);
		const mergedCeps = [...selectedCeps];
		if (pendingCep.length > 0 && !mergedCeps.includes(pendingCep)) {
			mergedCeps.push(pendingCep);
		}

		const pendingDdd = onlyDigits(dddInput);
		const mergedDdds = [...selectedDdds];
		if (pendingDdd.length > 0 && !mergedDdds.includes(pendingDdd)) {
			mergedDdds.push(pendingDdd);
		}

		const minParsed =
			capitalMinInput.trim().length > 0 ? Number(capitalMinInput) : undefined;
		const maxParsed =
			capitalMaxInput.trim().length > 0 ? Number(capitalMaxInput) : undefined;

		return buildFiltersPayload({
			...filters,
			termo: mergedTerms.join(","),
			bairro: mergedBairros.join(","),
			cep: mergedCeps.join(","),
			ddd: mergedDdds.join(","),
			capital_social_min:
				minParsed !== undefined && Number.isFinite(minParsed)
					? minParsed
					: undefined,
			capital_social_max:
				maxParsed !== undefined && Number.isFinite(maxParsed)
					? maxParsed
					: undefined,
		});
	}

	function handleResetFilters() {
		setFilters({
			termo: "",
			situacao_cadastral: "",
			data_inicio_atividade_de: "",
			data_inicio_atividade_ate: "",
			estado_id: "",
			atividade_principal_id: "",
			atividade_secundaria_id: "",
			atividade_id: "",
			cep: "",
			bairro: "",
			ddd: "",
			cidade_id: "",
			natureza_juridica_id: "",
			somente_mei: false,
			excluir_mei: false,
			somente_simples: false,
			excluir_simples: false,
			somente_matriz: false,
			somente_filial: false,
			com_telefone: false,
			somente_fixo: false,
			somente_celular: false,
			com_email: false,
		});
		setTermInput("");
		setSelectedTerms([]);
		setBairroInput("");
		setSelectedBairros([]);
		setCepInput("");
		setSelectedCeps([]);
		setDddInput("");
		setSelectedDdds([]);
		setCapitalMinInput("");
		setCapitalMaxInput("");
		setSelectedLegalNature(null);
		setSelectedPrimaryCnaes([]);
		setSelectedSecondaryCnaes([]);
		setSelectedCities([]);
		setErrorMsg("");
		setErrorUpgradeUrl(null);
		setFeedback("");
	}

	function runSearch(
		cursorToUse: string | undefined,
		nextStack: Array<string | undefined>,
	) {
		setErrorMsg("");
		setErrorUpgradeUrl(null);
		setFeedback("");
		const cleaned = buildEffectiveFilters();
		const validationError = validateSearchFilters(cleaned);
		if (validationError) {
			setErrorMsg(validationError);
			return;
		}

		searchMutation.mutate(
			{
				...cleaned,
				limite,
				...(cursorToUse ? { cursor: cursorToUse } : {}),
				enrich: true,
			},
			{
				onSuccess: (data) => {
					setSearchResult(data);
					setCurrentCursor(cursorToUse);
					setCursorStack(nextStack);
					setSelectedCnpjs(new Set());
				},
				onError: (error) => {
					setErrorFromUnknown(error, "Não foi possível pesquisar CNPJs agora.");
				},
			},
		);
	}

	function handleSearchSubmit(event: FormEvent) {
		event.preventDefault();
		runSearch(undefined, []);
	}

	function handleNextPage() {
		const nextCursor = searchResult?.pagination.proximo_cursor;
		if (!nextCursor) return;
		runSearch(nextCursor, [...cursorStack, currentCursor]);
	}

	function handlePrevPage() {
		if (cursorStack.length === 0) return;
		const previous = cursorStack[cursorStack.length - 1];
		runSearch(previous, cursorStack.slice(0, -1));
	}

	function toggleCnpj(cnpj: string) {
		setSelectedCnpjs((prev) => {
			const next = new Set(prev);
			if (next.has(cnpj)) next.delete(cnpj);
			else next.add(cnpj);
			return next;
		});
	}

	const availableItems = (searchResult?.items ?? []).filter(
		(item) => !item.alreadyInPool,
	);
	const allAvailableSelected =
		availableItems.length > 0 &&
		availableItems.every((item) => selectedCnpjs.has(item.cnpj));

	function toggleSelectAll() {
		if (allAvailableSelected) {
			setSelectedCnpjs(new Set());
		} else {
			setSelectedCnpjs(new Set(availableItems.map((item) => item.cnpj)));
		}
	}

	function importSelected(cnpjs: string[]) {
		if (cnpjs.length === 0) return;
		setErrorMsg("");
		setFeedback("");

		importMutation.mutate(
			{
				cnpjs,
				custom_sector: customSector.trim() || undefined,
				temperature,
			},
			{
				onSuccess: (result) => {
					const importedSet = new Set(cnpjs);
					setSearchResult((prev) =>
						prev
							? {
									...prev,
									items: prev.items.map((item) =>
										importedSet.has(item.cnpj)
											? { ...item, alreadyInPool: true }
											: item,
									),
								}
							: prev,
					);
					if (
						lookupMutation.data &&
						importedSet.has(lookupMutation.data.item.cnpj)
					) {
						lookupMutation.data.item.alreadyInPool = true;
					}
					setSelectedCnpjs(new Set());
					setFeedback(
						`${result.importedCount} lead(s) importado(s) para o Pool` +
							(result.skippedCount > 0
								? ` · ${result.skippedCount} já existia(m)`
								: "") +
							(result.failedCount > 0
								? ` · ${result.failedCount} falha(s)`
								: "") +
							".",
					);
				},
				onError: (error) => {
					setErrorMsg(
						formatError(error, "Não foi possível importar os CNPJs."),
					);
				},
			},
		);
	}

	function handleBatchCapture() {
		setErrorMsg("");
		setFeedback("");
		const cleaned = buildEffectiveFilters();
		const validationError = validateSearchFilters(cleaned);
		if (validationError) {
			setErrorMsg(validationError);
			return;
		}

		importBatchMutation.mutate(
			{
				...cleaned,
				max_leads: maxBatchLeads,
				...(currentCursor ? { cursor: currentCursor } : {}),
				custom_sector: customSector.trim() || undefined,
				temperature,
			},
			{
				onSuccess: (result) => {
					setFeedback(
						`Captura em lote concluída: ${result.importedCount} importado(s) em ${result.pagesVisited} página(s)` +
							(result.skippedCount > 0
								? ` · ${result.skippedCount} ignorado(s)`
								: "") +
							(result.failedCount > 0
								? ` · ${result.failedCount} falha(s)`
								: "") +
							".",
					);
				},
				onError: (error) => {
					setErrorMsg(
						formatError(error, "Não foi possível executar a captura em lote."),
					);
				},
			},
		);
	}

	function handleSingleLookup(event: FormEvent) {
		event.preventDefault();
		const digits = onlyDigits(singleCnpj);
		if (digits.length !== 14) {
			setErrorMsg("Informe os 14 dígitos do CNPJ.");
			return;
		}
		setErrorMsg("");
		setFeedback("");
		lookupMutation.mutate(digits, {
			onError: (error) => {
				setErrorMsg(formatError(error, "Não foi possível consultar o CNPJ."));
			},
		});
	}

	const busy =
		searchMutation.isPending ||
		importMutation.isPending ||
		importBatchMutation.isPending;

	return (
		<div className="mx-auto w-full max-w-6xl">
			<PageHeader
				eyebrow="🏢 PROSPECÇÃO RECEITA FEDERAL"
				title="Captura de Leads por CNPJ"
				actions={
					<div className="flex flex-wrap items-center gap-2">
						{statusQuery.data ? (
							<Badge tone={statusQuery.data.enabled ? "success" : "warning"}>
								{statusQuery.data.enabled
									? "API Conectada"
									: "API Não configurada"}
							</Badge>
						) : null}
						{healthCnpj?.mes_dump ? (
							<Badge tone={healthCnpj.ok ? "neutral" : "warning"}>
								Base {healthCnpj.mes_dump}
								{healthCnpj.estabelecimentos
									? ` · ${formatEstabelecimentos(healthCnpj.estabelecimentos)}`
									: ""}
							</Badge>
						) : null}
						{quota?.quotaRemaining !== null &&
						quota?.quotaRemaining !== undefined ? (
							<Badge tone="info">
								Cota: {NUMBER_FMT.format(quota.quotaRemaining)}
								{quota.quotaLimit !== null
									? ` / ${NUMBER_FMT.format(quota.quotaLimit)}`
									: ""}
							</Badge>
						) : null}
						<Button
							variant="outline"
							size="sm"
							onClick={() => void navigate({ to: "/leads-pool" })}
						>
							Ir para o Pool
						</Button>
					</div>
				}
			/>

			{statusQuery.data && !statusQuery.data.enabled ? (
				<div
					role="alert"
					className="mb-4 rounded-xl border border-warning-200 bg-warning-50 px-4 py-3 text-xs text-ink-strong"
				>
					<strong>API de CNPJ não configurada no servidor.</strong> Defina{" "}
					<code>CNPJ_API_BASE</code>, <code>CNPJ_API_CLIENT_ID</code> e{" "}
					<code>CNPJ_API_CLIENT_SECRET</code> no ambiente do backend.
				</div>
			) : null}

			{/* Seletor de abas */}
			<div
				role="tablist"
				aria-label="Modos de captura por CNPJ"
				className="mb-3 inline-flex rounded-lg border border-grid bg-ink-soft p-1"
			>
				<button
					type="button"
					role="tab"
					aria-selected={tab === "search"}
					onClick={() => setTab("search")}
					className={`rounded-md px-3 py-1.5 text-xs font-bold transition-colors ${
						tab === "search"
							? "bg-primary-500 text-white shadow-xs"
							: "text-ink hover:text-ink-strong"
					}`}
				>
					Busca por filtros (Paginada)
				</button>
				<button
					type="button"
					role="tab"
					aria-selected={tab === "single"}
					onClick={() => setTab("single")}
					className={`rounded-md px-3 py-1.5 text-xs font-bold transition-colors ${
						tab === "single"
							? "bg-primary-500 text-white shadow-xs"
							: "text-ink hover:text-ink-strong"
					}`}
				>
					Consultar CNPJ único
				</button>
			</div>

			{errorMsg ? (
				<div
					role="alert"
					className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-500 bg-brand-50 px-4 py-3 text-sm font-semibold text-brand-600"
				>
					<span>{errorMsg}</span>
					{errorUpgradeUrl ? (
						<a
							href={errorUpgradeUrl}
							target="_blank"
							rel="noopener noreferrer"
							className="underline"
						>
							Ver planos
						</a>
					) : null}
				</div>
			) : null}

			{feedback ? (
				<output className="mb-4 block rounded-lg border border-success-500 bg-success-50 px-4 py-3 text-sm font-semibold text-success-600">
					{feedback}
				</output>
			) : null}

			{tab === "search" ? (
				<div className="flex flex-col gap-3">
					<Card className="border-line-strong p-3.5 shadow-xs sm:p-4">
						<form
							onSubmit={handleSearchSubmit}
							className="flex flex-col gap-3.5"
						>
							{/* Seção 1: Busca e atividade */}
							<section className="flex flex-col gap-2.5">
								<h2 className="text-[11px] font-bold uppercase tracking-wider text-ink-strong">
									Busca e atividade
								</h2>
								<div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-4">
									<div className="flex flex-col gap-1">
										<Field label="Razão Social ou Nome Fantasia">
											<TextInput
												aria-label="Razão Social ou Nome Fantasia"
												placeholder="Termo + Enter"
												value={termInput}
												className={COMPACT_INPUT_OVERRIDE}
												onChange={(e) => setTermInput(e.target.value)}
												onKeyDown={(e) => {
													if (e.key === "Enter") {
														e.preventDefault();
														addTerm(termInput);
													}
												}}
											/>
										</Field>
										<p className="text-[11px] leading-snug text-ink">
											Mín. 3 letras, até 10 termos. Enter para adicionar.
										</p>
										{selectedTerms.length > 0 ? (
											<div className="mt-0.5 flex flex-wrap gap-1.5">
												{selectedTerms.map((term) => (
													<span
														key={term}
														className="inline-flex items-center gap-1 rounded-full border border-accent-200 bg-accent-50 px-2.5 py-0.5 text-[11px] font-semibold text-accent-500"
													>
														{term}
														<button
															type="button"
															aria-label={`Remover termo ${term}`}
															onClick={() => removeTerm(term)}
															className="ml-0.5 font-bold hover:text-brand-600"
														>
															×
														</button>
													</span>
												))}
											</div>
										) : null}
									</div>
									<CnaeMultiSelect
										label="CNAE Principal"
										ariaLabel="Buscar CNAE principal"
										placeholder="Área ou código (ex.: TI, 6203)"
										hint="Busca dinâmica. Vários CNAEs."
										selected={selectedPrimaryCnaes}
										onChange={handlePrimaryCnaesChange}
										enabled={apiEnabled}
									/>
									<CnaeMultiSelect
										label="CNAE Secundário (Sub-CNAE)"
										ariaLabel="Buscar CNAE secundário"
										placeholder="Área ou código secundário"
										hint="Sub-CNAEs da empresa."
										selected={selectedSecondaryCnaes}
										onChange={handleSecondaryCnaesChange}
										enabled={apiEnabled}
									/>
									<LegalNatureSelect
										selected={selectedLegalNature}
										onChange={handleLegalNatureChange}
										enabled={apiEnabled}
									/>
								</div>
							</section>

							{/* Seção 2: Localização e situação */}
							<section className="flex flex-col gap-2.5 border-t border-line-strong pt-3.5">
								<h2 className="text-[11px] font-bold uppercase tracking-wider text-ink-strong">
									Localização e situação
								</h2>
								<div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
									<Field label="Situação Cadastral">
										<select
											aria-label="Situação cadastral"
											value={filters.situacao_cadastral ?? ""}
											onChange={(e) =>
												updateFilter("situacao_cadastral", e.target.value)
											}
											className={COMPACT_SELECT_CLASS}
										>
											{situationOptions.map((opt) => (
												<option key={opt.value} value={opt.value}>
													{opt.label}
												</option>
											))}
										</select>
									</Field>
									<Field label="Estado (UF)">
										<select
											aria-label="UF"
											value={filters.estado_id ?? ""}
											onChange={(e) => handleStateChange(e.target.value)}
											className={COMPACT_SELECT_CLASS}
										>
											{stateOptions.map((opt) => (
												<option key={opt.value} value={opt.value}>
													{opt.label}
												</option>
											))}
										</select>
									</Field>
									<div className="flex flex-col gap-1">
										<Field label="Município">
											<select
												aria-label="Cidade"
												value=""
												disabled={
													!apiEnabled ||
													citiesQuery.isLoading ||
													selectedCities.length >= 50
												}
												onChange={(e) => {
													const cityId = e.target.value;
													if (!cityId) return;
													const city = cityOptions.find((c) => c.id === cityId);
													if (city) addCity(city);
												}}
												className={COMPACT_SELECT_CLASS}
											>
												{citiesQuery.isLoading ? (
													<option value="">Carregando cidades…</option>
												) : (
													<option value="">
														{filters.estado_id
															? `Selecione uma cidade de ${filters.estado_id}`
															: "Selecione uma cidade (todas do Brasil)"}
													</option>
												)}
												{cityOptions.map((city) => (
													<option
														key={city.id}
														value={city.id}
														disabled={selectedCities.some(
															(c) => c.id === city.id,
														)}
													>
														{city.nome} ({city.id})
													</option>
												))}
											</select>
										</Field>
										{citiesQuery.isError ? (
											<p className="text-[11px] font-semibold text-brand-600">
												Não foi possível carregar a lista de cidades da API.
											</p>
										) : !citiesQuery.isLoading && cityOptions.length > 0 ? (
											<p className="text-[11px] text-ink">
												{NUMBER_FMT.format(cityOptions.length)} cidades
												disponíveis
											</p>
										) : null}
									</div>
								</div>

								{selectedCities.length > 0 ? (
									<div className="flex flex-wrap gap-1.5">
										{selectedCities.map((city) => (
											<span
												key={city.id}
												className="inline-flex items-center gap-1 rounded-full border border-accent-200 bg-accent-50 px-2.5 py-0.5 text-[11px] font-semibold text-accent-500"
											>
												{city.nome} ({city.id})
												<button
													type="button"
													aria-label={`Remover cidade ${city.nome}`}
													onClick={() => removeCity(city.id)}
													className="ml-0.5 font-bold hover:text-brand-600"
												>
													×
												</button>
											</span>
										))}
									</div>
								) : null}

								<div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
									<TagListField
										label="Bairro"
										ariaLabel="Bairro"
										placeholder="Digite o nome do bairro"
										hint="Enter para adicionar (até 20). Atenção: a busca diferencia acentos (ex.: informe com acento se houver)."
										value={bairroInput}
										items={selectedBairros}
										onValueChange={setBairroInput}
										onAdd={addBairro}
										onRemove={removeBairro}
									/>
									<TagListField
										label="CEP"
										ariaLabel="CEP"
										placeholder="Somente 8 dígitos"
										hint="7 ou 8 dígitos, até 10 CEPs. Enter para adicionar."
										value={cepInput}
										items={selectedCeps}
										maxLength={9}
										inputMode="numeric"
										onValueChange={setCepInput}
										onAdd={addCep}
										onRemove={removeCep}
									/>
									<TagListField
										label="DDD"
										ariaLabel="DDD"
										placeholder="2 dígitos"
										hint="2 dígitos, até 20 DDDs. Enter para adicionar."
										value={dddInput}
										items={selectedDdds}
										maxLength={2}
										inputMode="numeric"
										onValueChange={setDddInput}
										onAdd={addDdd}
										onRemove={removeDdd}
									/>
								</div>
							</section>

							{/* Seção 3: Data de abertura e capital social */}
							<section className="flex flex-col gap-2.5 border-t border-line-strong pt-3.5">
								<h2 className="text-[11px] font-bold uppercase tracking-wider text-ink-strong">
									Data de abertura e capital social
								</h2>
								<div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
									<Field label="Data de abertura — a partir de">
										<TextInput
											type="date"
											value={filters.data_inicio_atividade_de ?? ""}
											className={COMPACT_INPUT_OVERRIDE}
											onChange={(e) =>
												updateFilter("data_inicio_atividade_de", e.target.value)
											}
										/>
									</Field>
									<Field label="Data de abertura — até">
										<TextInput
											type="date"
											value={filters.data_inicio_atividade_ate ?? ""}
											className={COMPACT_INPUT_OVERRIDE}
											onChange={(e) =>
												updateFilter(
													"data_inicio_atividade_ate",
													e.target.value,
												)
											}
										/>
									</Field>
									<Field label="Capital social mínimo (R$)">
										<TextInput
											aria-label="Capital social mínimo (R$)"
											type="number"
											min={0}
											step="0.01"
											placeholder="A partir de"
											value={capitalMinInput}
											className={COMPACT_INPUT_OVERRIDE}
											onChange={(e) => setCapitalMinInput(e.target.value)}
										/>
									</Field>
									<Field label="Capital social máximo (R$)">
										<TextInput
											aria-label="Capital social máximo (R$)"
											type="number"
											min={0}
											step="0.01"
											placeholder="Até"
											value={capitalMaxInput}
											className={COMPACT_INPUT_OVERRIDE}
											onChange={(e) => setCapitalMaxInput(e.target.value)}
										/>
									</Field>
								</div>
							</section>

							{/* Seção 4: Filtros adicionais */}
							<section className="flex flex-col gap-2.5 border-t border-line-strong pt-3.5">
								<div className="flex flex-wrap items-center justify-between gap-2">
									<h2 className="text-[11px] font-bold uppercase tracking-wider text-ink-strong">
										Filtros adicionais
									</h2>
									<span className="text-[11px] text-ink">
										Aplicados diretamente na busca da API.
									</span>
								</div>
								<div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
									<ToggleSwitch
										id="cnpj-filter-somente-mei"
										label="Somente MEI"
										checked={Boolean(filters.somente_mei)}
										onToggle={(next) =>
											setToggle("somente_mei", next, "excluir_mei")
										}
									/>
									<ToggleSwitch
										id="cnpj-filter-excluir-mei"
										label="Excluir MEI"
										checked={Boolean(filters.excluir_mei)}
										onToggle={(next) =>
											setToggle("excluir_mei", next, "somente_mei")
										}
									/>
									<ToggleSwitch
										id="cnpj-filter-somente-simples"
										label="Somente Simples Nacional"
										checked={Boolean(filters.somente_simples)}
										onToggle={(next) =>
											setToggle("somente_simples", next, "excluir_simples")
										}
									/>
									<ToggleSwitch
										id="cnpj-filter-excluir-simples"
										label="Excluir Simples Nacional"
										checked={Boolean(filters.excluir_simples)}
										onToggle={(next) =>
											setToggle("excluir_simples", next, "somente_simples")
										}
									/>
									<ToggleSwitch
										id="cnpj-filter-somente-matriz"
										label="Somente matriz"
										checked={Boolean(filters.somente_matriz)}
										onToggle={(next) =>
											setToggle("somente_matriz", next, "somente_filial")
										}
									/>
									<ToggleSwitch
										id="cnpj-filter-somente-filial"
										label="Somente filial"
										checked={Boolean(filters.somente_filial)}
										onToggle={(next) =>
											setToggle("somente_filial", next, "somente_matriz")
										}
									/>
									<ToggleSwitch
										id="cnpj-filter-com-telefone"
										label="Com contato de telefone"
										checked={Boolean(filters.com_telefone)}
										onToggle={(next) => setToggle("com_telefone", next)}
									/>
									<ToggleSwitch
										id="cnpj-filter-somente-fixo"
										label="Somente telefone fixo"
										checked={Boolean(filters.somente_fixo)}
										onToggle={(next) =>
											setToggle("somente_fixo", next, "somente_celular")
										}
									/>
									<ToggleSwitch
										id="cnpj-filter-somente-celular"
										label="Somente celular"
										checked={Boolean(filters.somente_celular)}
										onToggle={(next) =>
											setToggle("somente_celular", next, "somente_fixo")
										}
									/>
									<ToggleSwitch
										id="cnpj-filter-com-email"
										label="Com e-mail"
										checked={Boolean(filters.com_email)}
										onToggle={(next) => setToggle("com_email", next)}
									/>
								</div>
							</section>

							{multiCityCnaeWarning ? (
								<output
									data-testid="multicity-cnae-warning"
									className="block rounded-lg border border-warning-200 bg-warning-50 px-3 py-2 text-xs text-ink-strong"
								>
									<strong>Atenção:</strong> combinar{" "}
									<strong>várias cidades</strong> com <strong>CNAE</strong> pode
									passar do tempo limite de 8 segundos (erro 503). Se falhar,
									pesquise uma cidade por vez ou use o estado (UF) com CNAE
									principal.
								</output>
							) : null}

							<div className="flex flex-wrap items-end justify-between gap-3 border-t border-line-strong pt-3">
								<div className="flex flex-wrap items-end gap-2">
									<Field label="Por página">
										<select
											aria-label="Resultados por página"
											value={limite}
											onChange={(e) => setLimite(Number(e.target.value))}
											className="h-9 rounded-md border border-grid bg-ink-soft px-3 text-[13px] font-semibold text-ink-strong outline-none transition-colors hover:border-ink-muted focus:border-primary-500 focus:bg-surface focus:ring-2 focus:ring-primary-500/20"
										>
											{LIMIT_OPTIONS.map((val) => (
												<option key={val} value={val}>
													{val} empresas
												</option>
											))}
										</select>
									</Field>
									<Field label="Capturar em lote (qtd)">
										<TextInput
											type="number"
											min={1}
											max={100}
											value={maxBatchLeads}
											onChange={(e) =>
												setMaxBatchLeads(
													Math.min(
														100,
														Math.max(1, Number(e.target.value) || 1),
													),
												)
											}
											className={`w-24 ${COMPACT_INPUT_OVERRIDE}`}
										/>
									</Field>
									<Button
										type="button"
										variant="outline"
										disabled={busy}
										onClick={handleBatchCapture}
									>
										{importBatchMutation.isPending
											? "Capturando…"
											: "Capturar em lote"}
									</Button>
								</div>
								<div className="flex flex-wrap items-center gap-2">
									<Button
										type="button"
										variant="outline"
										disabled={busy}
										onClick={handleResetFilters}
									>
										Limpar filtros
									</Button>
									<Button type="submit" variant="primary" disabled={busy}>
										{searchMutation.isPending ? "Buscando…" : "Buscar empresas"}
									</Button>
								</div>
							</div>
						</form>
					</Card>

					{searchResult ? (
						<Card className="flex flex-col gap-3.5 border-line-strong p-3.5 shadow-xs sm:p-4">
							{searchResult.warnings.length > 0 ? (
								<div className="rounded-lg border border-warning-200 bg-warning-50 px-3 py-2 text-xs text-ink-strong">
									{searchResult.warnings.map((w) => (
										<p key={w}>{w}</p>
									))}
								</div>
							) : null}

							<div className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-3">
								<div className="flex flex-wrap items-center gap-3">
									<label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink-strong">
										<input
											type="checkbox"
											checked={allAvailableSelected}
											disabled={availableItems.length === 0}
											onChange={toggleSelectAll}
											className="size-4 accent-primary-500"
										/>
										Selecionar todos disponíveis ({availableItems.length})
									</label>
									<span className="text-xs text-ink-muted">
										{searchResult.pagination.total !== null ? (
											<>
												Total:{" "}
												<strong>
													{searchResult.pagination.total_limitado ? "+" : ""}
													{NUMBER_FMT.format(searchResult.pagination.total)}
												</strong>{" "}
												·{" "}
											</>
										) : null}
										Página {cursorStack.length + 1}
									</span>
								</div>

								<div className="flex flex-wrap items-end gap-2">
									<Field label="Categoria interna">
										<TextInput
											placeholder="Opcional"
											value={customSector}
											onChange={(e) => setCustomSector(e.target.value)}
											className={`w-40 ${COMPACT_INPUT_OVERRIDE}`}
										/>
									</Field>
									<Field label="Temperatura">
										<select
											aria-label="Temperatura dos leads"
											value={temperature}
											onChange={(e) =>
												setTemperature(e.target.value as CnpjCaptureTemperature)
											}
											className="h-9 rounded-md border border-grid bg-ink-soft px-2.5 text-[13px] font-semibold text-ink-strong outline-none transition-colors hover:border-ink-muted focus:border-primary-500 focus:bg-surface focus:ring-2 focus:ring-primary-500/20"
										>
											<option value="QUENTE">Quente</option>
											<option value="MORNO">Morno</option>
											<option value="FRIO">Frio</option>
										</select>
									</Field>
									<Button
										type="button"
										variant="brand"
										disabled={selectedCnpjs.size === 0 || busy}
										onClick={() => importSelected(Array.from(selectedCnpjs))}
									>
										{importMutation.isPending
											? "Importando…"
											: `Importar selecionados para o Pool (${selectedCnpjs.size})`}
									</Button>
								</div>
							</div>

							{searchResult.items.length === 0 ? (
								<p className="py-8 text-center text-sm text-ink-muted">
									Nenhuma empresa encontrada para os filtros selecionados.
								</p>
							) : (
								<div className="grid grid-cols-1 gap-3">
									{searchResult.items.map((item) => (
										<CandidateCard
											key={item.cnpj}
											item={item}
											selectable
											selected={selectedCnpjs.has(item.cnpj)}
											onToggleSelect={() => toggleCnpj(item.cnpj)}
										/>
									))}
								</div>
							)}

							<div className="flex items-center justify-between border-t border-line pt-3">
								<Button
									type="button"
									variant="outline"
									size="sm"
									disabled={cursorStack.length === 0 || busy}
									onClick={handlePrevPage}
								>
									← Anterior
								</Button>
								<span className="text-xs text-ink-muted">
									Página {cursorStack.length + 1}
								</span>
								<Button
									type="button"
									variant="outline"
									size="sm"
									disabled={
										!searchResult.pagination.tem_proxima_pagina ||
										!searchResult.pagination.proximo_cursor ||
										busy
									}
									onClick={handleNextPage}
								>
									Próxima página →
								</Button>
							</div>
						</Card>
					) : null}
				</div>
			) : (
				<Card className="flex flex-col gap-4 border-line-strong p-3.5 shadow-xs sm:p-4">
					<form
						onSubmit={handleSingleLookup}
						className="flex flex-wrap items-end gap-3"
					>
						<div className="min-w-[220px] flex-1">
							<Field label="CNPJ">
								<TextInput
									inputMode="numeric"
									maxLength={18}
									placeholder="00.000.000/0001-91"
									className={COMPACT_INPUT_OVERRIDE}
									value={singleCnpj}
									onChange={(e) => setSingleCnpj(maskCnpj(e.target.value))}
								/>
							</Field>
						</div>
						<Button
							type="submit"
							variant="primary"
							disabled={lookupMutation.isPending}
						>
							{lookupMutation.isPending ? "Consultando…" : "Consultar"}
						</Button>
					</form>

					{lookupMutation.data ? (
						<div className="flex flex-col gap-3">
							<CandidateCard item={lookupMutation.data.item} />
							<div className="flex flex-wrap items-center justify-between gap-2">
								<span className="text-xs text-ink-muted">
									{lookupMutation.data.item.cached304
										? "Cache 304 — sem consumo de cota."
										: "Consulta atualizada diretamente da API."}
								</span>
								<Button
									type="button"
									variant="brand"
									disabled={
										lookupMutation.data.item.alreadyInPool ||
										importMutation.isPending
									}
									onClick={() =>
										importSelected([lookupMutation.data.item.cnpj])
									}
								>
									{lookupMutation.data.item.alreadyInPool
										? "Já está no Pool"
										: importMutation.isPending
											? "Importando…"
											: "Importar para o Pool"}
								</Button>
							</div>
						</div>
					) : null}
				</Card>
			)}
		</div>
	);
}
