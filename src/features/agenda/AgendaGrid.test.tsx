import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type AgendaEventWithDay, AgendaGrid, partesDoDia } from "./AgendaGrid";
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
		/>,
	);
}

afterEach(() => {
	vi.useRealTimers();
});

describe("AgendaGrid — seleção e relógio", () => {
	it("@spec:AC-301 destaca a seleção e não exibe linhas de horário nem timeline", () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date(AGORA));
		grade([]);

		expect(
			screen.getByRole("button", { name: "Selecionar sex. 27" }),
		).toHaveAttribute("aria-pressed", "true");
		expect(
			screen.getByRole("button", { name: "Selecionar sáb. 28" }),
		).toHaveAttribute("aria-pressed", "false");
		expect(screen.queryByTestId("agenda-now")).not.toBeInTheDocument();
		expect(screen.queryByText("06:00")).not.toBeInTheDocument();
		expect(screen.queryByText("22:00")).not.toBeInTheDocument();
	});

	it("exibe horário de início e fim, título, participantes e prévia da descrição no card", () => {
		const completo: AgendaEventWithDay = {
			...evento(
				"detalhado",
				"2099-11-28T17:00:00.000Z",
				"2099-11-28T18:30:00.000Z",
			),
			day: "2099-11-28",
			title: "Apresentação Comercial",
			description: "Revisar proposta anual e condições de pagamento",
			participants: [
				{
					id: "owner-1",
					name: "Ana Vendedora",
					color_hex: "#4f46e5",
					operational_role: "VENDEDOR",
				},
				{
					id: "admin-1",
					name: "Carlos Gestor",
					color_hex: "#2563eb",
					operational_role: "ADMIN",
				},
			],
		};

		const { unmount } = render(
			<AgendaGrid days={["2099-11-28"]} events={[completo]} />,
		);

		expect(screen.getByText("14:00 – 15:30")).toBeInTheDocument();
		expect(screen.getByText("Apresentação Comercial")).toBeInTheDocument();
		expect(
			screen.getByText(/Ana Vendedora, Carlos Gestor/),
		).toBeInTheDocument();
		expect(
			screen.getByText("Revisar proposta anual e condições de pagamento"),
		).toBeInTheDocument();
		unmount();

		render(<AgendaMonth monthStart="2099-11-01" events={[completo]} />);

		expect(screen.getByText("14:00–15:30")).toBeInTheDocument();
		expect(screen.getByText("Apresentação Comercial")).toBeInTheDocument();
		expect(
			screen.getByText("Ana Vendedora, Carlos Gestor"),
		).toBeInTheDocument();
		expect(
			screen.getByText("Revisar proposta anual e condições de pagamento"),
		).toBeInTheDocument();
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
			"bg-urgent",
		);
		expect(screen.getByText("Atenção").closest("button")).toHaveClass(
			"bg-attention",
		);
		expect(screen.getByText("Normal").closest("button")).toHaveClass(
			"bg-surface",
		);
	});
});

describe("AgendaGrid — evento concluído", () => {
	it("@spec:AC-322 fica verde nas visões Dia/Semana e Mês, acima da prioridade", () => {
		const base = evento(
			"c",
			"2099-11-28T12:00:00.000Z",
			"2099-11-28T12:30:00.000Z",
		);
		const concluido: AgendaEventWithDay = {
			...base,
			day: "2099-11-28",
			title: "Feito",
			priority: "URGENTE",
			completed_at: "2099-11-28T12:40:00.000Z",
		};
		const pendente: AgendaEventWithDay = {
			...base,
			day: "2099-11-28",
			id: "p",
			title: "Pendente",
		};

		const { unmount } = render(
			<AgendaGrid days={["2099-11-28"]} events={[concluido, pendente]} />,
		);

		const cartao = screen.getByText("Feito").closest("button");
		expect(cartao).toHaveAttribute("data-completed", "true");
		expect(cartao).toHaveClass("bg-success-50");
		expect(cartao).not.toHaveClass("bg-urgent");
		expect(screen.getByText("Pendente").closest("button")).toHaveAttribute(
			"data-completed",
			"false",
		);
		unmount();

		render(
			<AgendaMonth monthStart="2099-11-01" events={[concluido, pendente]} />,
		);

		const mes = screen.getByText("Feito").closest("button");
		expect(mes).toHaveAttribute("data-completed", "true");
		expect(mes).toHaveClass("bg-success-50");
		expect(screen.getByText("Pendente").closest("button")).toHaveAttribute(
			"data-completed",
			"false",
		);
	});

	it("@spec:AC-323 concluído e encerrado fica verde atenuado; não concluído encerrado segue cinza", () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date(AGORA));
		const passado = evento(
			"x",
			"2026-11-28T12:00:00.000Z",
			"2026-11-28T13:00:00.000Z",
		);
		const concluido: AgendaEventWithDay = {
			...passado,
			title: "Feito",
			completed_at: "2026-11-28T13:10:00.000Z",
		};
		const cinza: AgendaEventWithDay = { ...passado, id: "g", title: "Cinza" };

		const { unmount } = render(
			<AgendaGrid days={["2026-11-28"]} events={[concluido, cinza]} />,
		);

		const cartao = screen.getByText("Feito").closest("button");
		expect(cartao).toHaveAttribute("data-past", "true");
		expect(cartao).toHaveAttribute("data-completed", "true");
		expect(cartao).toHaveClass("bg-success-50", "opacity-60");
		expect(screen.getByText("Cinza").closest("button")).toHaveClass(
			"bg-ink-soft",
		);
		unmount();

		render(<AgendaMonth monthStart="2026-11-01" events={[concluido, cinza]} />);

		expect(screen.getByText("Feito").closest("button")).toHaveClass(
			"bg-success-50",
			"opacity-60",
		);
	});
});

describe("AgendaGrid — concluído não arrasta", () => {
	it("@spec:AC-325 card concluído não é arrastável nas três visões e o drop é ignorado", () => {
		const base = evento(
			"c",
			"2099-11-28T12:00:00.000Z",
			"2099-11-28T12:30:00.000Z",
		);
		const concluido: AgendaEventWithDay = {
			...base,
			day: "2099-11-28",
			title: "Feito",
			completed_at: "2099-11-28T12:40:00.000Z",
		};
		const livre: AgendaEventWithDay = {
			...base,
			day: "2099-11-28",
			id: "l",
			title: "Livre",
		};
		const onEventDrop = vi.fn();

		const { container, unmount } = render(
			<AgendaGrid
				days={["2099-11-28"]}
				events={[concluido, livre]}
				onEventDrop={onEventDrop}
			/>,
		);

		expect(screen.getByText("Feito").closest("button")).toHaveAttribute(
			"draggable",
			"false",
		);
		expect(screen.getByText("Livre").closest("button")).toHaveAttribute(
			"draggable",
			"true",
		);

		const coluna = container.querySelector(
			'[data-day="2099-11-28"]',
		) as HTMLElement;
		fireEvent.drop(coluna, {
			dataTransfer: { getData: () => "c" },
		});
		expect(onEventDrop).not.toHaveBeenCalled();
		unmount();

		render(
			<AgendaMonth
				monthStart="2099-11-01"
				events={[concluido, livre]}
				onEventDrop={onEventDrop}
			/>,
		);

		expect(screen.getByText("Feito").closest("button")).toHaveAttribute(
			"draggable",
			"false",
		);
		expect(screen.getByText("Livre").closest("button")).toHaveAttribute(
			"draggable",
			"true",
		);
	});
});

describe("AgendaGrid e AgendaMonth — responsividade", () => {
	it("expõe região rolável acessível na grade semanal e alinha cabeçalho mensal em 7 colunas", () => {
		const { unmount } = render(
			<AgendaGrid
				days={[
					"2026-11-23",
					"2026-11-24",
					"2026-11-25",
					"2026-11-26",
					"2026-11-27",
					"2026-11-28",
					"2026-11-29",
				]}
				events={[]}
			/>,
		);

		const weekRegion = screen.getByRole("region", {
			name: "Grade semanal da agenda",
		});
		expect(weekRegion).toHaveAttribute("tabindex", "0");
		unmount();

		render(<AgendaMonth monthStart="2026-11-01" events={[]} />);

		const monthRegion = screen.getByRole("region", {
			name: "Calendário mensal da agenda",
		});
		expect(monthRegion).toHaveAttribute("tabindex", "0");
		const headerRow = monthRegion.querySelector(".grid-cols-7");
		expect(headerRow).not.toBeNull();
	});
});

describe("AgendaGrid — cabeçalho limpo, botão de agendamento e contraste", () => {
	it("divide a data em dia da semana curto e número sem zero à esquerda e destaca o selecionado em azul", () => {
		expect(partesDoDia("2026-12-07")).toEqual({ semana: "seg", numero: "7" });

		render(
			<AgendaGrid
				days={["2026-12-07", "2026-12-08"]}
				events={[]}
				selectedDate="2026-12-07"
				onSlotClick={vi.fn()}
			/>,
		);

		const botaoSelecionado = screen.getByRole("button", {
			name: "Selecionar seg. 07",
		});
		expect(botaoSelecionado).toHaveTextContent("seg7");
		expect(
			botaoSelecionado.querySelector(".bg-primary-500.text-white"),
		).toHaveTextContent("7");

		const botaoOutroDia = screen.getByRole("button", {
			name: "Selecionar ter. 08",
		});
		expect(botaoOutroDia.querySelector(".bg-primary-500")).toBeNull();

		const botoesAdicionar = screen.getAllByText("Adicionar agendamento");
		expect(botoesAdicionar).toHaveLength(2);
		expect(
			screen.getByRole("button", { name: "Agendar em 2026-12-07" }),
		).toBeInTheDocument();
	});

	it("aplica classes de texto escuro nos cartões vermelho (URGENTE) e amarelo (ATENCAO)", () => {
		const urgente: AgendaEventWithDay = {
			...evento("u", "2099-12-07T13:00:00.000Z", "2099-12-07T14:00:00.000Z"),
			day: "2099-12-07",
			title: "Ligação crítica",
			description: "Confirmar assinatura urgente",
			priority: "URGENTE",
		};
		const atencao: AgendaEventWithDay = {
			...evento("a", "2099-12-07T15:00:00.000Z", "2099-12-07T16:00:00.000Z"),
			day: "2099-12-07",
			title: "Retorno comercial",
			description: "Validar proposta",
			priority: "ATENCAO",
		};

		render(<AgendaGrid days={["2099-12-07"]} events={[urgente, atencao]} />);

		const cardUrgente = screen.getByText("Ligação crítica").closest("button");
		expect(cardUrgente).toHaveClass("bg-urgent");
		expect(screen.getByText("Ligação crítica")).toHaveClass("text-urgent-ink");
		expect(screen.getByText("Confirmar assinatura urgente")).toHaveClass(
			"text-urgent-ink-muted",
		);

		const cardAtencao = screen.getByText("Retorno comercial").closest("button");
		expect(cardAtencao).toHaveClass("bg-attention");
		expect(screen.getByText("Retorno comercial")).toHaveClass(
			"text-priority-ink",
		);
		expect(screen.getByText("Validar proposta")).toHaveClass(
			"text-priority-ink-muted",
		);
	});

	it("exibe os contadores de subtarefas, comentários e arquivos no card quando maiores que zero", () => {
		const completo: AgendaEventWithDay = {
			...evento("ext", "2099-12-07T13:00:00.000Z", "2099-12-07T14:00:00.000Z"),
			day: "2099-12-07",
			title: "Reunião completa",
			subtasks_count: 3,
			comments_count: 2,
			attachments_count: 1,
		};

		render(<AgendaGrid days={["2099-12-07"]} events={[completo]} />);

		expect(screen.getByTitle("3 subtarefa(s)")).toHaveTextContent("☑ 3");
		expect(screen.getByTitle("2 comentário(s)")).toHaveTextContent("💬 2");
		expect(screen.getByTitle("1 arquivo(s)")).toHaveTextContent("📎 1");
	});
});
