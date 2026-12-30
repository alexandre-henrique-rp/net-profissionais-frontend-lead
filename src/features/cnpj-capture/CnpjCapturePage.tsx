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
					"A busca passou do tempo limite (8s); use mais filtros ou evite combinar várias cidades com CNAE.",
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
	for (const [key, value] of Object.entries(raw)) {
		if (typeof value === "string" && value.trim().length > 0) {
			cleaned[key as keyof CnpjCaptureFiltersInput] = value.trim();
		}
	}
	return cleaned;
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
			className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4 shadow-xs transition-colors hover:border-line-strong"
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
		cidade_id: "",
		natureza_juridica_id: "",
	});
	const [termInput, setTermInput] = useState("");
	const [selectedTerms, setSelectedTerms] = useState<string[]>([]);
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
		setSelectedCities((prev) => {
			if (prev.some((c) => c.id === city.id) || prev.length >= 50) return prev;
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

	function handleTermKeyDown(event: KeyboardEvent<HTMLInputElement>) {
		if (event.key === "Enter") {
			event.preventDefault();
			addTerm(termInput);
		}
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
		return buildFiltersPayload({
			...filters,
			termo: mergedTerms.join(","),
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
			cidade_id: "",
			natureza_juridica_id: "",
		});
		setTermInput("");
		setSelectedTerms([]);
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
		<>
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
				className="mb-4 inline-flex rounded-lg border border-line bg-surface p-1"
			>
				<button
					type="button"
					role="tab"
					aria-selected={tab === "search"}
					onClick={() => setTab("search")}
					className={`rounded-md px-3 py-1.5 text-xs font-bold transition-colors ${
						tab === "search"
							? "bg-primary-500 text-white"
							: "text-ink-muted hover:text-ink-strong"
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
							? "bg-primary-500 text-white"
							: "text-ink-muted hover:text-ink-strong"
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
				<div className="flex flex-col gap-4">
					<Card className="p-4 sm:p-5">
						<form onSubmit={handleSearchSubmit} className="flex flex-col gap-5">
							{/* Seção 1: Busca e atividade */}
							<section className="flex flex-col gap-3">
								<h2 className="text-xs font-bold uppercase tracking-wide text-ink-strong">
									Busca e atividade
								</h2>
								<div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
									<div className="flex flex-col gap-1">
										<Field label="Razão Social ou Nome Fantasia">
											<TextInput
												aria-label="Razão Social ou Nome Fantasia"
												placeholder="Digite o termo e pressione Enter"
												value={termInput}
												onChange={(e) => setTermInput(e.target.value)}
												onKeyDown={handleTermKeyDown}
											/>
										</Field>
										<p className="text-[11px] text-ink-muted">
											Adicione um ou mais termos de busca (mín. 3 letras).
											Pressione Enter para adicionar.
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
									<LegalNatureSelect
										selected={selectedLegalNature}
										onChange={handleLegalNatureChange}
										enabled={apiEnabled}
									/>
								</div>

								<div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
									<CnaeMultiSelect
										label="CNAE Principal"
										ariaLabel="Buscar CNAE principal"
										placeholder="Digite área ou código (ex.: TI, software, 6203)..."
										hint="Busca dinâmica por código ou proximidade terminológica. Adicione vários CNAEs."
										selected={selectedPrimaryCnaes}
										onChange={handlePrimaryCnaesChange}
										enabled={apiEnabled}
									/>
									<CnaeMultiSelect
										label="CNAE Secundário (Sub-CNAE)"
										ariaLabel="Buscar CNAE secundário"
										placeholder="Digite área ou código secundário (ex.: TI, consultoria)..."
										hint="Filtra empresas que possuem qualquer um destes sub-CNAEs."
										selected={selectedSecondaryCnaes}
										onChange={handleSecondaryCnaesChange}
										enabled={apiEnabled}
									/>
								</div>
							</section>

							{/* Seção 2: Localização e situação */}
							<section className="flex flex-col gap-3 border-t border-line pt-4">
								<h2 className="text-xs font-bold uppercase tracking-wide text-ink-strong">
									Localização e situação
								</h2>
								<div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
									<Field label="Situação Cadastral">
										<select
											aria-label="Situação cadastral"
											value={filters.situacao_cadastral ?? ""}
											onChange={(e) =>
												updateFilter("situacao_cadastral", e.target.value)
											}
											className="h-10 w-full rounded-md border border-line-strong bg-surface px-3 text-sm"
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
											className="h-10 w-full rounded-md border border-line-strong bg-surface px-3 text-sm"
										>
											{stateOptions.map((opt) => (
												<option key={opt.value} value={opt.value}>
													{opt.label}
												</option>
											))}
										</select>
									</Field>
									<Field label="CEP">
										<TextInput
											placeholder="Somente 8 dígitos"
											value={filters.cep ?? ""}
											onChange={(e) => updateFilter("cep", e.target.value)}
										/>
									</Field>
									<Field label="Por página">
										<select
											aria-label="Resultados por página"
											value={limite}
											onChange={(e) => setLimite(Number(e.target.value))}
											className="h-10 w-full rounded-md border border-line-strong bg-surface px-3 text-sm"
										>
											{LIMIT_OPTIONS.map((val) => (
												<option key={val} value={val}>
													{val} empresas
												</option>
											))}
										</select>
									</Field>
								</div>

								<div className="flex flex-col gap-1">
									<Field label="Município (até 50, catálogo sem cota)">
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
											className="h-10 w-full rounded-md border border-line-strong bg-surface px-3 text-sm disabled:cursor-not-allowed disabled:opacity-60"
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
										<p className="text-[11px] text-ink-muted">
											{NUMBER_FMT.format(cityOptions.length)} cidades
											disponíveis
										</p>
									) : null}
									{selectedCities.length > 0 ? (
										<div className="mt-1 flex flex-wrap gap-1.5">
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
								</div>
							</section>

							{/* Seção 3: Data de abertura */}
							<section className="flex flex-col gap-3 border-t border-line pt-4">
								<h2 className="text-xs font-bold uppercase tracking-wide text-ink-strong">
									Data de abertura
								</h2>
								<div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
									<Field label="Data de abertura — a partir de">
										<TextInput
											type="date"
											value={filters.data_inicio_atividade_de ?? ""}
											onChange={(e) =>
												updateFilter("data_inicio_atividade_de", e.target.value)
											}
										/>
									</Field>
									<Field label="Data de abertura — até">
										<TextInput
											type="date"
											value={filters.data_inicio_atividade_ate ?? ""}
											onChange={(e) =>
												updateFilter(
													"data_inicio_atividade_ate",
													e.target.value,
												)
											}
										/>
									</Field>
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

							<div className="flex flex-wrap items-end justify-between gap-3 border-t border-line pt-3">
								<div className="flex flex-wrap items-end gap-2">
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
											className="w-28"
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
						<Card className="flex flex-col gap-4 p-4 sm:p-5">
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
										Total:{" "}
										<strong>
											{searchResult.pagination.total_limitado ? "+" : ""}
											{NUMBER_FMT.format(searchResult.pagination.total)}
										</strong>{" "}
										· Página {cursorStack.length + 1}
									</span>
								</div>

								<div className="flex flex-wrap items-end gap-2">
									<Field label="Categoria interna">
										<TextInput
											placeholder="Opcional"
											value={customSector}
											onChange={(e) => setCustomSector(e.target.value)}
											className="w-40"
										/>
									</Field>
									<Field label="Temperatura">
										<select
											aria-label="Temperatura dos leads"
											value={temperature}
											onChange={(e) =>
												setTemperature(e.target.value as CnpjCaptureTemperature)
											}
											className="h-10 rounded-md border border-line-strong bg-surface px-2.5 text-sm"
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
				<Card className="flex flex-col gap-4 p-4 sm:p-5">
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
		</>
	);
}
