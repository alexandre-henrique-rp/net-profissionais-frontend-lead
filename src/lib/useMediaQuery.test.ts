import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	MOBILE_MEDIA_QUERY,
	useIsMobile,
	useMediaQuery,
} from "./useMediaQuery";

const originalMatchMedia = window.matchMedia;

afterEach(() => {
	window.matchMedia = originalMatchMedia;
});

describe("useMediaQuery", () => {
	it("@spec:AC-465 retorna false com segurança quando matchMedia não existe", () => {
		Object.defineProperty(window, "matchMedia", {
			writable: true,
			configurable: true,
			value: undefined,
		});

		const { result } = renderHook(() => useIsMobile());
		expect(result.current).toBe(false);
	});

	it("@spec:AC-465 lê o estado inicial e acompanha mudanças de viewport", () => {
		let matches = true;
		const listeners = new Set<(event: MediaQueryListEvent) => void>();

		window.matchMedia = vi.fn().mockImplementation((query: string) => ({
			matches,
			media: query,
			onchange: null,
			addEventListener: (
				_type: string,
				cb: (event: MediaQueryListEvent) => void,
			) => listeners.add(cb),
			removeEventListener: (
				_type: string,
				cb: (event: MediaQueryListEvent) => void,
			) => listeners.delete(cb),
			addListener: vi.fn(),
			removeListener: vi.fn(),
			dispatchEvent: vi.fn(),
		}));

		const { result } = renderHook(() => useMediaQuery(MOBILE_MEDIA_QUERY));
		expect(result.current).toBe(true);

		act(() => {
			matches = false;
			for (const listener of listeners) {
				listener({ matches: false } as MediaQueryListEvent);
			}
		});

		expect(result.current).toBe(false);
	});
});
