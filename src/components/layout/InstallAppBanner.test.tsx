import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InstallAppBanner } from "#/components/layout/InstallAppBanner";
import { captureInstallPrompt, resetPushState } from "#/lib/push";

beforeEach(() => {
	sessionStorage.clear();
});

afterEach(() => {
	vi.unstubAllGlobals();
	resetPushState();
});

describe("faixa de instalação do app", () => {
	it("explica o caminho manual quando o navegador não oferece o botão @spec:AC-351", () => {
		render(<InstallAppBanner />);

		expect(screen.getByText(/menu do navegador/)).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: "Instalar app" })).toBeNull();
	});

	it("oferece a instalação quando o navegador dispara o evento @spec:AC-351", () => {
		captureInstallPrompt();
		window.dispatchEvent(
			new Event("beforeinstallprompt", { cancelable: true }),
		);

		render(<InstallAppBanner />);

		expect(
			screen.getByRole("button", { name: "Instalar app" }),
		).toBeInTheDocument();
	});

	it("some quando a pessoa dispensa e volta na próxima sessão @spec:AC-351", () => {
		const { container, unmount } = render(<InstallAppBanner />);

		fireEvent.click(screen.getByRole("button", { name: "Agora não" }));

		expect(container).toBeEmptyDOMElement();
		expect(sessionStorage.getItem("np-install-banner-dismissed")).toBe("1");

		// Nova sessão: a dispensa não vale mais.
		sessionStorage.clear();
		unmount();
		render(<InstallAppBanner />);

		expect(screen.getByText(/menu do navegador/)).toBeInTheDocument();
	});

	it("não aparece no app já instalado @spec:AC-351", () => {
		vi.stubGlobal("matchMedia", (query: string) => ({
			matches: query.includes("standalone"),
		}));

		const { container } = render(<InstallAppBanner />);

		expect(container).toBeEmptyDOMElement();
	});
});
