import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	CELEBRATION_DURATION_MS,
	CompletionCelebrationHost,
	triggerCompletionCelebration,
} from "./CompletionCelebration";

afterEach(() => {
	vi.useRealTimers();
});

describe("CompletionCelebrationHost", () => {
	it("exibe o overlay ao disparar e remove automaticamente após o tempo da animação", () => {
		vi.useFakeTimers();
		render(<CompletionCelebrationHost />);

		expect(
			screen.queryByTestId("completion-celebration"),
		).not.toBeInTheDocument();

		act(() => {
			triggerCompletionCelebration();
		});

		const overlay = screen.getByTestId("completion-celebration");
		expect(overlay).toBeInTheDocument();
		expect(overlay).toHaveAttribute("aria-hidden", "true");
		expect(overlay).toHaveClass("pointer-events-none");
		expect(screen.getByTestId("high-five-backdrop")).toBeInTheDocument();
		expect(screen.getByTestId("high-five-hand-left")).toHaveAttribute(
			"src",
			"/celebration/hand-left.webp",
		);
		expect(screen.getByTestId("high-five-hand-right")).toHaveAttribute(
			"src",
			"/celebration/hand-right.webp",
		);
		expect(screen.getByTestId("high-five-badge")).toBeInTheDocument();

		act(() => {
			vi.advanceTimersByTime(CELEBRATION_DURATION_MS - 1);
		});
		expect(screen.getByTestId("completion-celebration")).toBeInTheDocument();

		act(() => {
			vi.advanceTimersByTime(1);
		});
		expect(
			screen.queryByTestId("completion-celebration"),
		).not.toBeInTheDocument();
	});

	it("suporta múltiplos disparos consecutivos sem erro", () => {
		vi.useFakeTimers();
		render(<CompletionCelebrationHost />);

		act(() => {
			triggerCompletionCelebration();
			triggerCompletionCelebration();
		});

		expect(screen.getAllByTestId("completion-celebration")).toHaveLength(2);

		act(() => {
			vi.advanceTimersByTime(CELEBRATION_DURATION_MS);
		});

		expect(
			screen.queryByTestId("completion-celebration"),
		).not.toBeInTheDocument();
	});
});
