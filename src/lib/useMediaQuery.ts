import { useEffect, useState } from "react";

export const MOBILE_MEDIA_QUERY = "(max-width: 767px)";

function readMediaMatch(query: string): boolean {
	if (
		typeof window === "undefined" ||
		typeof window.matchMedia !== "function"
	) {
		return false;
	}

	return window.matchMedia(query).matches;
}

/**
 * Observa uma media query de forma reativa e segura para SSR/jsdom e iOS Safari.
 */
export function useMediaQuery(query: string): boolean {
	const [matches, setMatches] = useState(() => readMediaMatch(query));

	useEffect(() => {
		if (
			typeof window === "undefined" ||
			typeof window.matchMedia !== "function"
		) {
			return;
		}

		const media = window.matchMedia(query);
		setMatches(media.matches);

		const onChange = (event: MediaQueryListEvent) => {
			setMatches(event.matches);
		};

		if (typeof media.addEventListener === "function") {
			media.addEventListener("change", onChange);

			return () => {
				media.removeEventListener("change", onChange);
			};
		}

		// Fallback para Safari mais antigo (iOS <= 13).
		if (typeof media.addListener === "function") {
			media.addListener(onChange);

			return () => {
				media.removeListener(onChange);
			};
		}
	}, [query]);

	return matches;
}

/** Retorna `true` em viewports mobile (< 768px). */
export function useIsMobile(): boolean {
	return useMediaQuery(MOBILE_MEDIA_QUERY);
}
