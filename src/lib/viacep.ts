/**
 * Consulta de CEP no ViaCEP (https://viacep.com.br). É API pública de terceiro,
 * chamada direto do navegador (por isso não passa pelo `apiFetch`, que é do
 * nosso backend). Qualquer falha devolve `null`: o formulário segue editável.
 */

export interface CepAddress {
	street: string;
	neighborhood: string;
	city: string;
	state: string;
}

interface ViaCepResponse {
	erro?: boolean | string;
	logradouro?: string;
	bairro?: string;
	localidade?: string;
	uf?: string;
}

const TIMEOUT_MS = 8_000;

/** `null` = CEP inválido, inexistente ou serviço fora do ar. */
export async function lookupCep(cep: string): Promise<CepAddress | null> {
	const digits = cep.replace(/\D/g, "");
	if (digits.length !== 8) return null;

	try {
		const response = await fetch(`https://viacep.com.br/ws/${digits}/json/`, {
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		if (!response.ok) return null;

		const data = (await response.json()) as ViaCepResponse;
		if (!data || data.erro) return null;

		return {
			street: data.logradouro?.trim() ?? "",
			neighborhood: data.bairro?.trim() ?? "",
			city: data.localidade?.trim() ?? "",
			state: data.uf?.trim().toUpperCase() ?? "",
		};
	} catch {
		return null;
	}
}
