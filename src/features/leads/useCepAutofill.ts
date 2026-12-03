import { useCallback, useRef, useState } from "react";
import { onlyDigits } from "#/lib/masks";
import { type CepAddress, lookupCep } from "#/lib/viacep";

export type CepStatus = "idle" | "loading" | "found" | "not-found";

/**
 * Preenche o endereço quando o CEP chega a 8 dígitos. Só sugere: os campos
 * continuam editáveis, e uma resposta atrasada de um CEP antigo é descartada.
 */
export function useCepAutofill(onFound: (address: CepAddress) => void) {
	const [status, setStatus] = useState<CepStatus>("idle");
	const lastLookup = useRef("");

	const check = useCallback(
		(value: string) => {
			const digits = onlyDigits(value);
			lastLookup.current = digits;

			if (digits.length !== 8) {
				setStatus("idle");
				return;
			}

			setStatus("loading");
			void lookupCep(digits).then((address) => {
				if (lastLookup.current !== digits) return;

				if (!address) {
					setStatus("not-found");
					return;
				}

				setStatus("found");
				onFound(address);
			});
		},
		[onFound],
	);

	const reset = useCallback(() => {
		lastLookup.current = "";
		setStatus("idle");
	}, []);

	return { status, check, reset };
}
