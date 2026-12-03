import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type AgendaEventWithDay, AgendaGrid } from "./AgendaGrid";
import { AgendaMonth } from "./AgendaMonth";
import type { AgendaEvent } from "./api";

const AGORA = "2026-11-28T13:30:00.000Z";

function evento(
	id: string,
	starts_at: string,
	ends_at: string,
): AgendaEventWithDay {
	return {
		id,
		title: `Evento ${id}`,
		description: null,
		location: null,
		video_url: null,
		priority: "NORMAL",
		starts_at,
		ends_at,
		day: "2026-11-28",
		owner: { id: "owner-1", name: "Ana Vendedora", color_hex: "#4f46e5" },
		participants: [],
		tenant_lead_id: null,
	};
}

function grade(events: AgendaEventWithDay[]) {
	return render(
		<AgendaGrid
			days={["2026-11-27", "2026-11-28"]}
			events={events}
			selectedDate="2026-11-27"
			showNow
		/>,
	);
}

afterEach(() => {
	vi.useRealTimers();
});

describe("AgendaGrid — seleção e relógio", () => {
	it("@spec:AC-301 destaca a seleção e mantém a linha do agora no dia real", () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date(AGORA));
		grade([]);

		expect(
			screen.getByRole("button", { name: "Selecionar sex. 27" }),
		).toHaveAttribute("aria-pressed", "true");
		expect(
			screen.getByRole("button", { name: "Selecionar sáb. 28" }),
		).toHaveAttribute("aria-pressed", "false");
		expect(screen.getByTestId("agenda-now").parentElement).toHaveAttribute(
			"data-day",
			"2026-11-28",
		);
	});

	it("@spec:AC-303 diferencia encerrado, em andamento e futuro sem bloquear o clique", () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date(AGORA));
		const onEventClick = vi.fn();
		const encerrado = evento(
			"encerrado",
			"2026-11-28T12:00:00.000Z",
			"2026-11-28T13:00:00.000Z",
		);
		const andamento = evento(
			"andamento",
			"2026-11-28T13:00:00.000Z",
			"2026-11-28T14:00:00.000Z",
		);
		const futuro = evento(
			"futuro",
			"2026-11-28T14:00:00.000Z",
			"2026-11-28T15:00:00.000Z",
		);

		render(
			<AgendaGrid
				days={["2026-11-28"]}
				events={[encerrado, andamento, futuro]}
				selectedDate="2026-11-28"
				onEventClick={onEventClick}
			/>,
		);

		const botaoEncerrado = screen
			.getByText("Evento encerrado")
			.closest("button") as HTMLElement;
		expect(botaoEncerrado).toHaveAttribute("data-past", "true");
		expect(botaoEncerrado).toHaveClass("bg-ink-soft");
		expect(botaoEncerrado).toBeEnabled();
		expect(
			screen.getByText("Evento andamento").closest("button"),
		).toHaveAttribute("data-past", "false");
		expect(screen.getByText("Evento futuro").closest("button")).toHaveAttribute(
			"data-past",
			"false",
		);

		fireEvent.click(botaoEncerrado);
		expect(onEventClick).toHaveBeenCalledWith(encerrado);
	});

	it("@spec:AC-303 fica cinza ao passar do término sem remontar a grade", () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date(AGORA));
		const terminando = evento("terminando", "2026-11-28T13:00:00.000Z", AGORA);
		grade([terminando]);

		const bloco = screen.getByText("Evento terminando").closest("button");
		expect(bloco).toHaveAttribute("data-past", "false");

		act(() => {
			vi.advanceTimersByTime(60_000);
		});

		expect(bloco).toHaveAttribute("data-past", "true");
	});

	it("@spec:AC-303 aplica o mesmo cinza aos encerrados na visão Mês", () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date(AGORA));
		const encerrado: AgendaEvent = evento(
			"encerrado",
			"2026-11-28T12:00:00.000Z",
			"2026-11-28T13:00:00.000Z",
		);
		const futuro = evento(
			"futuro",
			"2026-11-28T14:00:00.000Z",
			"2026-11-28T15:00:00.000Z",
		);

		render(
			<AgendaMonth monthStart="2026-11-01" events={[encerrado, futuro]} />,
		);

		expect(
			screen.getByText("Evento encerrado").closest("button"),
		).toHaveAttribute("data-past", "true");
		expect(screen.getByText("Evento futuro").closest("button")).toHaveAttribute(
			"data-past",
			"false",
		);
	});
});

describe("AgendaGrid — prioridade", () => {
	it("urgente fica vermelho, atenção amarelo e normal sem cor", () => {
		const base = evento(
			"n",
			"2099-11-28T12:00:00.000Z",
			"2099-11-28T12:30:00.000Z",
		);
		render(
			<AgendaGrid
				days={["2026-11-28"]}
				events={[
					{ ...base, id: "u", title: "Urgente", priority: "URGENTE" },
					{ ...base, id: "a", title: "Atenção", priority: "ATENCAO" },
					{ ...base, id: "n", title: "Normal", priority: "NORMAL" },
				]}
			/>,
		);

		expect(screen.getByText("Urgente").closest("button")).toHaveClass(
			"bg-brand-50",
		);
		expect(screen.getByText("Atenção").closest("button")).toHaveClass(
			"bg-warning-50",
		);
		expect(screen.getByText("Normal").closest("button")).toHaveClass(
			"bg-surface",
		);
	});
});
