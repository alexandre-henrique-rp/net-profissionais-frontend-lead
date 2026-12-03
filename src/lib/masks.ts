/**
 * Máscaras de exibição. O banco guarda **só dígitos**; a tela sempre mostra
 * com máscara, e o que vai para a API volta a ser só dígitos (`onlyDigits`).
 *
 * `mask*` serve para campos em digitação (parcial); `format*` serve para
 * exibir um valor guardado (devolve o original se não reconhecer o tamanho).
 */
import {
	formatCnpj,
	formatCpf,
	maskCnpj,
	maskCpf,
	onlyDigits,
} from "#/features/leads-pool/data";

export { formatCnpj, formatCpf, maskCnpj, maskCpf, onlyDigits };

/** CEP em digitação: `01310-100`. */
export function maskCep(value: string): string {
	const digits = onlyDigits(value).slice(0, 8);

	return digits.length <= 5
		? digits
		: `${digits.slice(0, 5)}-${digits.slice(5)}`;
}

/** CEP guardado → `01310-100`; devolve o original se não tiver 8 dígitos. */
export function formatCep(value: string | null | undefined): string {
	if (!value) return "";

	return onlyDigits(value).length === 8 ? maskCep(value) : value;
}

/**
 * Telefone em digitação: `(11) 98888-7777`. Com DDI 55 e mais de 11 dígitos,
 * mostra `+55 (11) 98888-7777`.
 */
export function maskPhone(value: string): string {
	let digits = onlyDigits(value);
	let prefix = "";

	if (digits.length > 11 && digits.startsWith("55")) {
		prefix = "+55 ";
		digits = digits.slice(2);
	}

	digits = digits.slice(0, 11);

	if (digits.length === 0) return prefix.trim();
	if (digits.length <= 2) return `${prefix}(${digits}`;

	const ddd = digits.slice(0, 2);
	const rest = digits.slice(2);
	const split = digits.length > 10 ? 5 : 4;

	if (rest.length <= split) return `${prefix}(${ddd}) ${rest}`;

	return `${prefix}(${ddd}) ${rest.slice(0, split)}-${rest.slice(split)}`;
}

/** Telefone guardado → máscara; devolve o original se não parecer telefone BR. */
export function formatPhone(value: string | null | undefined): string {
	if (!value) return "";

	const digits = onlyDigits(value);
	const nacional = digits.length > 11 && digits.startsWith("55");
	const tamanho = nacional ? digits.length - 2 : digits.length;

	return tamanho === 10 || tamanho === 11 ? maskPhone(digits) : value;
}

/** CNPJ ou CPF guardado → com máscara (pelo tamanho). */
export function formatDocument(value: string | null | undefined): string {
	if (!value) return "";

	const digits = onlyDigits(value);

	if (digits.length === 14) return formatCnpj(digits);
	if (digits.length === 11) return formatCpf(digits);

	return value;
}
