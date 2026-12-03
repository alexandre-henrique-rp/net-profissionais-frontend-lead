/** Treats missing and whitespace-only text as absent, returning trimmed text. */
export function firstNonBlankText(
	...values: Array<string | null | undefined>
): string | null {
	for (const value of values) {
		const normalized = value?.trim();
		if (normalized) {
			return normalized;
		}
	}

	return null;
}

export function displayText(
	value: string | null | undefined,
	fallback: string,
): string {
	return firstNonBlankText(value) ?? fallback;
}

/** Preserves zero; invalid/non-finite numbers use the supplied fallback. */
export function finiteNumberOr(
	value: number | null | undefined,
	fallback: number,
): number {
	return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function finiteNumberOrNull(
	value: number | null | undefined,
): number | null {
	return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * Nome de exibição de um lead. Pessoa jurídica: razão social, senão fantasia.
 * Pessoa física (CPF) não tem nenhum dos dois, então mostra o nome do contato
 * principal.
 */
export function leadDisplayName(input: {
	person_type?: string | null;
	company_name?: string | null;
	trade_name?: string | null;
	contact_name?: string | null;
}): string {
	const empresa = firstNonBlankText(input.company_name, input.trade_name);
	const contato = firstNonBlankText(input.contact_name);

	if (input.person_type === "PF") {
		return contato ?? empresa ?? "Lead sem nome";
	}

	return empresa ?? contato ?? "Empresa sem nome";
}
