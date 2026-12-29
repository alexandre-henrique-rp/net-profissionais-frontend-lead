import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	type AgendaEventWithDay,
	AgendaGrid,
	partesDoDia,
	WEEK_COLUMN_MIN_WIDTH_PX,
} from "./AgendaGrid";
import { AgendaMonth } from "./AgendaMonth";
import {
	AGENDA_CARD_DESCRIPTION_MAX_CHARS,
	AGENDA_CARD_TITLE_MAX_CHARS,
	AGENDA_MONTH_DESCRIPTION_MAX_CHARS,
	AGENDA_MONTH_TITLE_MAX_CHARS,
	countOpenAgendaEvents,
	truncateCardText,
} from "./api";

const AGORA = "2026-11-28T13:30:00.000Z";
const originalMatchMedia = window.matchMedia;

function mockMobileViewport(matches: boolean) {
	window.matchMedia = vi.fn().mockImplementation((query: string) => ({
		matches,
		media: query,
		onchange: null,
		addEventListener: vi.fn(),
		removeEventListener: vi.fn(),
		addListener: vi.fn(),
		removeListener: vi.fn(),
		dispatchEvent: vi.fn(),
	}));
}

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
	window.matchMedia = originalMatchMedia;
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
		expect(botaoEncerrado).toHaveAttribute("data-inactive", "true");
		expect(botaoEncerrado).toHaveClass(
			"bg-surface",
			"opacity-55",
			"saturate-50",
		);
		expect(botaoEncerrado).toBeEnabled();
		expect(
			screen.getByText("Evento andamento").closest("button"),
		).toHaveAttribute("data-inactive", "false");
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

	it("@spec:AC-303 fica desativado mantendo a cor ao passar do término sem remontar a grade", () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date(AGORA));
		const terminando: AgendaEventWithDay = {
			...evento("terminando", "2026-11-28T13:00:00.000Z", AGORA),
			priority: "URGENTE",
		};
		grade([terminando]);

		const bloco = screen.getByText("Evento terminando").closest("button");
		expect(bloco).toHaveAttribute("data-past", "false");
		expect(bloco).toHaveAttribute("data-inactive", "false");
		expect(bloco).toHaveClass("bg-urgent");

		act(() => {
			vi.advanceTimersByTime(60_000);
		});

		expect(bloco).toHaveAttribute("data-past", "true");
		expect(bloco).toHaveAttribute("data-inactive", "true");
		expect(bloco).toHaveClass("bg-urgent", "opacity-55", "saturate-50");
	});

	it("@spec:AC-303 aplica o visual desativado mantendo a cor na visão Mês", () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date(AGORA));
		const encerrado: AgendaEventWithDay = {
			...evento(
				"encerrado",
				"2026-11-28T12:00:00.000Z",
				"2026-11-28T13:00:00.000Z",
			),
			priority: "ATENCAO",
		};
		const futuro = evento(
			"futuro",
			"2026-11-28T14:00:00.000Z",
			"2026-11-28T15:00:00.000Z",
		);

		render(
			<AgendaMonth monthStart="2026-11-01" events={[encerrado, futuro]} />,
		);

		const cartaoEncerrado = screen
			.getByText("Evento encerrado")
			.closest("button");
		expect(cartaoEncerrado).toHaveAttribute("data-past", "true");
		expect(cartaoEncerrado).toHaveAttribute("data-inactive", "true");
		expect(cartaoEncerrado).toHaveClass(
			"bg-attention",
			"opacity-55",
			"saturate-50",
		);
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
	it("@spec:AC-322 mantém cor da prioridade como desativada, vai ao topo e exibe check verde nas visões Dia/Semana e Mês", () => {
		const pendenteAntes = evento(
			"p",
			"2099-11-28T12:00:00.000Z",
			"2099-11-28T12:30:00.000Z",
		);
		const concluidoMaisTarde: AgendaEventWithDay = {
			...evento("c", "2099-11-28T15:00:00.000Z", "2099-11-28T15:30:00.000Z"),
			day: "2099-11-28",
			title: "Feito",
			priority: "URGENTE",
			completed_at: "2099-11-28T12:40:00.000Z",
		};
		const pendente: AgendaEventWithDay = {
			...pendenteAntes,
			day: "2099-11-28",
			id: "p",
			title: "Pendente",
		};

		const { container, unmount } = render(
			<AgendaGrid
				days={["2099-11-28"]}
				events={[pendente, concluidoMaisTarde]}
			/>,
		);

		const cardsContainer = container.querySelector(
			'[data-day-cards="2099-11-28"]',
		) as HTMLElement;
		const botoes = Array.from(cardsContainer.querySelectorAll("button"));
		expect(botoes.map((btn) => btn.getAttribute("data-completed"))).toEqual([
			"true",
			"false",
		]);

		const cartao = screen.getByText("Feito").closest("button") as HTMLElement;
		expect(cartao).toHaveAttribute("data-completed", "true");
		expect(cartao).toHaveAttribute("data-inactive", "true");
		expect(cartao).toHaveClass("bg-urgent", "opacity-55", "saturate-50");
		expect(
			cartao.querySelector('[data-testid="agenda-completed-check"]'),
		).toHaveClass("bg-success-600");
		expect(screen.getByText("Feito")).toHaveClass("text-urgent-ink");

		expect(screen.getByText("Pendente").closest("button")).toHaveAttribute(
			"data-completed",
			"false",
		);
		expect(
			(
				screen.getByText("Pendente").closest("button") as HTMLElement
			).querySelector('[data-testid="agenda-completed-check"]'),
		).toBeNull();
		unmount();

		const mesRender = render(
			<AgendaMonth
				monthStart="2099-11-01"
				events={[pendente, concluidoMaisTarde]}
			/>,
		);

		const mes = screen.getByText("Feito").closest("button") as HTMLElement;
		expect(mes).toHaveAttribute("data-completed", "true");
		expect(mes).toHaveAttribute("data-inactive", "true");
		expect(mes).toHaveClass("bg-urgent", "opacity-55", "saturate-50");
		expect(
			mes.querySelector('[data-testid="agenda-completed-check"]'),
		).toHaveClass("bg-success-600");
		const cardsMes = Array.from(
			mesRender.container.querySelectorAll("button[data-completed]"),
		);
		expect(cardsMes.map((btn) => btn.getAttribute("data-completed"))).toEqual([
			"true",
			"false",
		]);
		expect(screen.getByText("Pendente").closest("button")).toHaveAttribute(
			"data-completed",
			"false",
		);
	});

	it("@spec:AC-323 concluído e encerrado mantém fundo original desativado e check verde; não concluído encerrado mantém cor desativada", () => {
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
			priority: "ATENCAO",
			completed_at: "2026-11-28T13:10:00.000Z",
		};
		const encerradoUrgente: AgendaEventWithDay = {
			...passado,
			id: "g",
			title: "Encerrado urgente",
			priority: "URGENTE",
		};

		const { unmount } = render(
			<AgendaGrid
				days={["2026-11-28"]}
				events={[encerradoUrgente, concluido]}
			/>,
		);

		const cartao = screen.getByText("Feito").closest("button") as HTMLElement;
		expect(cartao).toHaveAttribute("data-past", "true");
		expect(cartao).toHaveAttribute("data-completed", "true");
		expect(cartao).toHaveAttribute("data-inactive", "true");
		expect(cartao).toHaveClass("bg-attention", "opacity-55", "saturate-50");
		expect(
			cartao.querySelector('[data-testid="agenda-completed-check"]'),
		).toHaveClass("bg-success-600");

		const cardEncerrado = screen
			.getByText("Encerrado urgente")
			.closest("button") as HTMLElement;
		expect(cardEncerrado).toHaveAttribute("data-inactive", "true");
		expect(cardEncerrado).toHaveClass("bg-urgent", "opacity-55", "saturate-50");
		expect(screen.getByText("Encerrado urgente")).toHaveClass(
			"text-urgent-ink",
		);
		unmount();

		render(
			<AgendaMonth
				monthStart="2026-11-01"
				events={[encerradoUrgente, concluido]}
			/>,
		);

		expect(screen.getByText("Feito").closest("button")).toHaveClass(
			"bg-attention",
			"opacity-55",
			"saturate-50",
		);
		expect(screen.getByText("Encerrado urgente").closest("button")).toHaveClass(
			"bg-urgent",
			"opacity-55",
			"saturate-50",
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

	it("mantém rolagem independente apenas na área dos cards de cada dia e aumenta a fonte do card", () => {
		const card: AgendaEventWithDay = {
			...evento("font", "2099-12-07T13:00:00.000Z", "2099-12-07T14:00:00.000Z"),
			day: "2099-12-07",
			title: "Reunião com fonte maior",
			description: "Detalhes visíveis no card",
		};

		const { container } = render(
			<AgendaGrid
				days={["2099-12-07", "2099-12-08"]}
				events={[card]}
				onSlotClick={vi.fn()}
			/>,
		);

		const areaCardsDia1 = container.querySelector(
			'[data-day-cards="2099-12-07"]',
		) as HTMLElement;
		const areaCardsDia2 = container.querySelector(
			'[data-day-cards="2099-12-08"]',
		) as HTMLElement;
		expect(areaCardsDia1).toHaveClass("overflow-y-auto");
		expect(areaCardsDia2).toHaveClass("overflow-y-auto");

		const botaoAdicionar = screen.getByRole("button", {
			name: "Agendar em 2099-12-07",
		});
		expect(areaCardsDia1.contains(botaoAdicionar)).toBe(false);

		const cabecalho = screen.getByRole("button", {
			name: "Selecionar seg. 07",
		}).parentElement;
		expect(cabecalho).toHaveClass("shrink-0");

		expect(screen.getByText("Reunião com fonte maior")).toHaveClass(
			"text-[14px]",
		);
		expect(screen.getByText("Detalhes visíveis no card")).toHaveClass(
			"text-[12px]",
		);
		expect(screen.getByText("👥 Ana Vendedora")).toHaveClass("text-[12px]");
	});
});

describe("AgendaGrid e AgendaMonth — truncamento e anti-distorção do card", () => {
	it("truncateCardText normaliza espaços, preserva textos curtos e trunca acima do limite", () => {
		expect(truncateCardText(null, 20)).toBe("");
		expect(truncateCardText(undefined, 20)).toBe("");
		expect(truncateCardText("   \n  ", 20)).toBe("");
		expect(truncateCardText("Texto curto", 0)).toBe("");
		expect(truncateCardText("  Reunião   com\ncliente  ", 40)).toBe(
			"Reunião com cliente",
		);
		expect(truncateCardText("ABCDEF ", 5)).toBe("ABCDE…");
		expect(truncateCardText("Olá   mundo bonito", 10)).toBe("Olá mundo…");
	});

	it("trunca título e descrição longos no AgendaGrid preservando o texto completo no tooltip e largura mínima das colunas", () => {
		const tituloLongo =
			"Falar com Samuel da SMS Sistemas sobre renovação do contrato anual";
		const descricaoLonga =
			"Verificar todas as pendências financeiras, enviar boleto atualizado e confirmar assinatura com a diretoria";
		const longo: AgendaEventWithDay = {
			...evento(
				"longo",
				"2099-12-07T13:00:00.000Z",
				"2099-12-07T14:00:00.000Z",
			),
			day: "2099-12-07",
			title: tituloLongo,
			description: descricaoLonga,
		};

		const tituloEsperado = truncateCardText(
			tituloLongo,
			AGENDA_CARD_TITLE_MAX_CHARS,
		);
		const descricaoEsperada = truncateCardText(
			descricaoLonga,
			AGENDA_CARD_DESCRIPTION_MAX_CHARS,
		);

		const semana = render(
			<AgendaGrid
				days={[
					"2099-12-07",
					"2099-12-08",
					"2099-12-09",
					"2099-12-10",
					"2099-12-11",
					"2099-12-12",
					"2099-12-13",
				]}
				events={[longo]}
			/>,
		);

		const tituloEl = screen.getByText(tituloEsperado);
		expect(tituloEl).toHaveAttribute("title", tituloLongo);
		expect(tituloEsperado.endsWith("…")).toBe(true);

		const descricaoEl = screen.getByText(descricaoEsperada);
		expect(descricaoEl).toHaveAttribute("title", descricaoLonga);
		expect(descricaoEsperada.endsWith("…")).toBe(true);

		const botaoCard = tituloEl.closest("button");
		expect(botaoCard).toHaveClass("min-w-0", "overflow-hidden");

		const weekRegion = screen.getByRole("region", {
			name: "Grade semanal da agenda",
		});
		const wrapperSemana = weekRegion.firstElementChild as HTMLElement;
		expect(wrapperSemana.style.minWidth).toBe(
			`${7 * WEEK_COLUMN_MIN_WIDTH_PX}px`,
		);
		semana.unmount();

		render(<AgendaGrid days={["2099-12-07"]} events={[longo]} />);
		const dayRegion = screen.getByRole("region", {
			name: "Grade diária da agenda",
		});
		const wrapperDia = dayRegion.firstElementChild as HTMLElement;
		expect(wrapperDia.style.minWidth).toBe("");
	});

	it("trunca título e descrição longos no AgendaMonth e mantém largura mínima anti-esmagamento", () => {
		const tituloLongo =
			"Atualizar cadastro completo da Jandira com todos os anexos pendentes";
		const descricaoLonga =
			"Confirmar com o financeiro se a nota fiscal e o comprovante já foram encaminhados ao cliente";
		const longo: AgendaEventWithDay = {
			...evento(
				"mes-longo",
				"2099-12-07T13:00:00.000Z",
				"2099-12-07T14:00:00.000Z",
			),
			day: "2099-12-07",
			title: tituloLongo,
			description: descricaoLonga,
		};

		const tituloEsperado = truncateCardText(
			tituloLongo,
			AGENDA_MONTH_TITLE_MAX_CHARS,
		);
		const descricaoEsperada = truncateCardText(
			descricaoLonga,
			AGENDA_MONTH_DESCRIPTION_MAX_CHARS,
		);

		render(<AgendaMonth monthStart="2099-12-01" events={[longo]} />);

		const tituloEl = screen.getByText(tituloEsperado);
		expect(tituloEl).toHaveAttribute("title", tituloLongo);
		expect(tituloEsperado.endsWith("…")).toBe(true);

		const descricaoEl = screen.getByText(descricaoEsperada);
		expect(descricaoEl).toHaveAttribute("title", descricaoLonga);
		expect(descricaoEsperada.endsWith("…")).toBe(true);

		const botaoCard = tituloEl.closest("button");
		expect(botaoCard).toHaveClass("min-w-0", "overflow-hidden");

		const monthRegion = screen.getByRole("region", {
			name: "Calendário mensal da agenda",
		});
		const wrapperMes = monthRegion.firstElementChild as HTMLElement;
		expect(wrapperMes).toHaveClass("min-w-[980px]");
	});
});

describe("AgendaGrid e AgendaMonth — modo celular sem zoom (iOS / mobile)", () => {
	it("no celular a visão Semana exibe tira de 7 dias sem minWidth forçado e foca no dia selecionado", () => {
		mockMobileViewport(true);
		const onDayClick = vi.fn();
		const onSlotClick = vi.fn();
		const eventoSexta: AgendaEventWithDay = {
			...evento("sex", "2099-11-27T13:00:00.000Z", "2099-11-27T14:00:00.000Z"),
			day: "2099-11-27",
			title: "Reunião de sexta",
		};
		const eventoSabado: AgendaEventWithDay = {
			...evento("sab", "2099-11-28T15:00:00.000Z", "2099-11-28T16:00:00.000Z"),
			day: "2099-11-28",
			title: "Reunião de sábado",
		};

		render(
			<AgendaGrid
				days={[
					"2099-11-23",
					"2099-11-24",
					"2099-11-25",
					"2099-11-26",
					"2099-11-27",
					"2099-11-28",
					"2099-11-29",
				]}
				events={[eventoSexta, eventoSabado]}
				selectedDate="2099-11-27"
				onDayClick={onDayClick}
				onSlotClick={onSlotClick}
			/>,
		);

		const weekRegion = screen.getByRole("region", {
			name: "Grade semanal da agenda",
		});
		const wrapper = weekRegion.firstElementChild as HTMLElement;
		expect(wrapper.style.minWidth).toBe("");

		expect(screen.getByText("Reunião de sexta")).toBeInTheDocument();
		expect(screen.queryByText("Reunião de sábado")).not.toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "Selecionar sáb. 28" }));
		expect(onDayClick).toHaveBeenCalledWith("2099-11-28");

		fireEvent.click(
			screen.getByRole("button", { name: "Agendar em 2099-11-27" }),
		);
		expect(onSlotClick).toHaveBeenCalledWith("2099-11-27");
	});

	it("no celular a visão Mês remove min-w-[980px] e detalha os eventos do dia tocado abaixo da grade", () => {
		mockMobileViewport(true);
		const onDayClick = vi.fn();
		const onEventClick = vi.fn();
		const eventoDia5: AgendaEventWithDay = {
			...evento("d5", "2099-12-05T14:00:00.000Z", "2099-12-05T15:00:00.000Z"),
			day: "2099-12-05",
			title: "Visita Solar",
		};
		const eventoDia12: AgendaEventWithDay = {
			...evento("d12", "2099-12-12T16:00:00.000Z", "2099-12-12T17:00:00.000Z"),
			day: "2099-12-12",
			title: "Fechamento mensal",
		};

		render(
			<AgendaMonth
				monthStart="2099-12-01"
				events={[eventoDia5, eventoDia12]}
				selectedDate="2099-12-05"
				onDayClick={onDayClick}
				onEventClick={onEventClick}
			/>,
		);

		const monthRegion = screen.getByRole("region", {
			name: "Calendário mensal da agenda",
		});
		expect(monthRegion.querySelector(".min-w-\\[980px\\]")).toBeNull();
		expect(screen.getByText("Visita Solar")).toBeInTheDocument();
		expect(screen.queryByText("Fechamento mensal")).not.toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "Selecionar dia 12" }));
		expect(onDayClick).toHaveBeenCalledWith("2099-12-12");

		fireEvent.click(screen.getByText("Visita Solar"));
		expect(onEventClick).toHaveBeenCalledWith(eventoDia5);
	});

	it("no celular exibe todos os 13 agendamentos do dia na visão Semana e Mês sem corte por flex/overflow", () => {
		mockMobileViewport(true);
		const onSlotClick = vi.fn();
		const trezeEventosSemana: AgendaEventWithDay[] = Array.from(
			{ length: 13 },
			(_, index) => {
				const hIni = String(8 + Math.floor(index / 2)).padStart(2, "0");
				const mIni = index % 2 === 0 ? "00" : "30";
				const hFim = String(8 + Math.floor((index + 1) / 2)).padStart(2, "0");
				const mFim = (index + 1) % 2 === 0 ? "00" : "30";
				return {
					...evento(
						`sem-${index + 1}`,
						`2099-11-27T${hIni}:${mIni}:00.000Z`,
						`2099-11-27T${hFim}:${mFim}:00.000Z`,
					),
					day: "2099-11-27",
					title: `Compromisso Semana ${index + 1}`,
				};
			},
		);

		const semanaRender = render(
			<AgendaGrid
				days={[
					"2099-11-23",
					"2099-11-24",
					"2099-11-25",
					"2099-11-26",
					"2099-11-27",
					"2099-11-28",
					"2099-11-29",
				]}
				events={trezeEventosSemana}
				selectedDate="2099-11-27"
				onSlotClick={onSlotClick}
			/>,
		);

		const weekRegion = screen.getByRole("region", {
			name: "Grade semanal da agenda",
		});
		expect(weekRegion).toHaveClass("block");
		expect(weekRegion).not.toHaveClass("overflow-hidden");
		expect(weekRegion).not.toHaveClass("overflow-x-clip");

		const areaCards = weekRegion.querySelector('[data-day-cards="2099-11-27"]');
		expect(areaCards).not.toBeNull();
		for (let i = 1; i <= 13; i += 1) {
			expect(
				within(areaCards as HTMLElement).getByText(`Compromisso Semana ${i}`),
			).toBeInTheDocument();
		}
		expect(
			within(weekRegion).getByRole("button", {
				name: "Agendar em 2099-11-27",
			}),
		).toHaveTextContent("Adicionar agendamento");

		semanaRender.unmount();

		const trezeEventosMes: AgendaEventWithDay[] = Array.from(
			{ length: 13 },
			(_, index) => {
				const hIni = String(8 + Math.floor(index / 2)).padStart(2, "0");
				const mIni = index % 2 === 0 ? "00" : "30";
				const hFim = String(8 + Math.floor((index + 1) / 2)).padStart(2, "0");
				const mFim = (index + 1) % 2 === 0 ? "00" : "30";
				return {
					...evento(
						`mes-${index + 1}`,
						`2099-12-05T${hIni}:${mIni}:00.000Z`,
						`2099-12-05T${hFim}:${mFim}:00.000Z`,
					),
					day: "2099-12-05",
					title: `Compromisso Mês ${index + 1}`,
				};
			},
		);

		render(
			<AgendaMonth
				monthStart="2099-12-01"
				events={trezeEventosMes}
				selectedDate="2099-12-05"
				onSlotClick={onSlotClick}
			/>,
		);

		const monthRegion = screen.getByRole("region", {
			name: "Calendário mensal da agenda",
		});
		expect(monthRegion).toHaveClass("block");
		expect(monthRegion).not.toHaveClass("overflow-hidden");
		expect(monthRegion).not.toHaveClass("overflow-x-clip");
		for (let i = 1; i <= 13; i += 1) {
			expect(screen.getByText(`Compromisso Mês ${i}`)).toBeInTheDocument();
		}
		expect(
			within(monthRegion).getByRole("button", {
				name: "Agendar em 2099-12-05",
			}),
		).toHaveTextContent("Adicionar agendamento");
	});
});

describe("Ícone de tipo e lembrete repetitivo no card", () => {
	it("@spec:AC-497 as visões Dia/Semana e Mês exibem o ícone do tipo", () => {
		const contato: AgendaEventWithDay = {
			...evento(
				"contato",
				"2099-11-28T17:00:00.000Z",
				"2099-11-28T18:00:00.000Z",
			),
			title: "Ligar para cliente",
			kind: "CONTATO",
		};
		const suporte: AgendaEventWithDay = {
			...evento(
				"suporte",
				"2099-11-28T18:00:00.000Z",
				"2099-11-28T19:00:00.000Z",
			),
			title: "Chamado de suporte",
			kind: "SUPORTE",
		};
		const padrao: AgendaEventWithDay = {
			...evento(
				"padrao",
				"2099-11-28T19:00:00.000Z",
				"2099-11-28T20:00:00.000Z",
			),
			title: "Reunião comum",
		};

		const gradeRender = grade([contato, suporte, padrao]);
		const cardContato = screen
			.getByText("Ligar para cliente")
			.closest("button");
		expect(cardContato).toHaveAttribute("data-kind", "CONTATO");
		expect(
			within(cardContato as HTMLElement).getByRole("img", { name: "Contato" }),
		).toBeInTheDocument();
		const cardSuporte = screen
			.getByText("Chamado de suporte")
			.closest("button");
		expect(cardSuporte).toHaveAttribute("data-kind", "SUPORTE");
		expect(
			within(cardSuporte as HTMLElement).getByRole("img", { name: "Suporte" }),
		).toBeInTheDocument();
		const cardPadrao = screen.getByText("Reunião comum").closest("button");
		expect(cardPadrao).toHaveAttribute("data-kind", "EVENTO");
		expect(
			within(cardPadrao as HTMLElement).getByRole("img", {
				name: "Compromisso",
			}),
		).toBeInTheDocument();
		gradeRender.unmount();

		const mesRender = render(
			<AgendaMonth
				monthStart="2026-11-01"
				selectedDate="2026-11-28"
				events={[contato, suporte, padrao]}
			/>,
		);
		const cardMesContato = screen
			.getByText("Ligar para cliente")
			.closest("button");
		expect(cardMesContato).toHaveAttribute("data-kind", "CONTATO");
		expect(
			within(cardMesContato as HTMLElement).getByRole("img", {
				name: "Contato",
			}),
		).toBeInTheDocument();
		const cardMesPadrao = screen.getByText("Reunião comum").closest("button");
		expect(cardMesPadrao).toHaveAttribute("data-kind", "EVENTO");
		mesRender.unmount();
	});

	it("@spec:AC-510 card mostra o marcador de lembrete ativo só quando não concluído", () => {
		const ativo: AgendaEventWithDay = {
			...evento(
				"ativo",
				"2099-11-28T17:00:00.000Z",
				"2099-11-28T18:00:00.000Z",
			),
			title: "Lembrete ativo",
			kind: "LEMBRETE",
			reminder_interval_minutes: 10,
		};
		const concluido: AgendaEventWithDay = {
			...evento(
				"concluido",
				"2099-11-28T18:00:00.000Z",
				"2099-11-28T19:00:00.000Z",
			),
			title: "Lembrete concluído",
			kind: "LEMBRETE",
			reminder_interval_minutes: 10,
			completed_at: "2099-11-28T18:05:00.000Z",
		};
		const semLembrete: AgendaEventWithDay = {
			...evento("sem", "2099-11-28T19:00:00.000Z", "2099-11-28T20:00:00.000Z"),
			title: "Sem lembrete",
		};

		const gradeRender = grade([ativo, concluido, semLembrete]);
		const cardAtivo = screen.getByText("Lembrete ativo").closest("button");
		expect(cardAtivo).toHaveAttribute("data-reminder", "true");
		expect(
			within(cardAtivo as HTMLElement).getByTestId("agenda-reminder-marker"),
		).toBeInTheDocument();
		const cardConcluido = screen
			.getByText("Lembrete concluído")
			.closest("button");
		expect(cardConcluido).not.toHaveAttribute("data-reminder");
		expect(
			within(cardConcluido as HTMLElement).queryByTestId(
				"agenda-reminder-marker",
			),
		).not.toBeInTheDocument();
		const cardSem = screen.getByText("Sem lembrete").closest("button");
		expect(cardSem).not.toHaveAttribute("data-reminder");
		gradeRender.unmount();

		const mesRender = render(
			<AgendaMonth
				monthStart="2026-11-01"
				selectedDate="2026-11-28"
				events={[ativo, concluido, semLembrete]}
			/>,
		);
		expect(
			screen.getByText("Lembrete ativo").closest("button"),
		).toHaveAttribute("data-reminder", "true");
		expect(
			screen.getByText("Lembrete concluído").closest("button"),
		).not.toHaveAttribute("data-reminder");
		mesRender.unmount();
	});
});

describe("Contagem de agendamentos em aberto no web", () => {
	it("conta apenas eventos não concluídos", () => {
		expect(
			countOpenAgendaEvents([
				{ completed_at: null },
				{ completed_at: "2026-11-28T10:00:00.000Z" },
				{ completed_at: undefined },
			]),
		).toBe(2);
	});

	it("exibe contagem em aberto no cabeçalho do dia no desktop (Semana e Mês)", () => {
		mockMobileViewport(false);
		const aberto1 = evento(
			"ab1",
			"2099-11-28T13:00:00.000Z",
			"2099-11-28T14:00:00.000Z",
		);
		const aberto2 = evento(
			"ab2",
			"2099-11-28T15:00:00.000Z",
			"2099-11-28T16:00:00.000Z",
		);
		const concluido: AgendaEventWithDay = {
			...evento("ok1", "2099-11-28T17:00:00.000Z", "2099-11-28T18:00:00.000Z"),
			completed_at: "2099-11-28T18:00:00.000Z",
		};

		const gradeRender = grade([aberto1, aberto2, concluido]);
		expect(
			screen.getByTestId("agenda-day-open-count-2026-11-28"),
		).toHaveTextContent("2 em aberto · 3 total");
		expect(
			screen.queryByTestId("agenda-day-open-count-2026-11-27"),
		).not.toBeInTheDocument();
		gradeRender.unmount();

		const mesRender = render(
			<AgendaMonth
				monthStart="2026-11-01"
				selectedDate="2026-11-28"
				events={[aberto1, aberto2, concluido]}
			/>,
		);
		expect(
			screen.getByTestId("agenda-month-open-count-2026-11-28"),
		).toHaveTextContent("2 em aberto · 3 total");
		mesRender.unmount();
	});

	it("exibe 0 em aberto · Y total quando todos concluídos e omite total quando todos em aberto", () => {
		mockMobileViewport(false);
		const apenasConcluido: AgendaEventWithDay = {
			...evento(
				"done-only",
				"2099-11-27T13:00:00.000Z",
				"2099-11-27T14:00:00.000Z",
			),
			day: "2099-11-27",
			completed_at: "2099-11-27T14:00:00.000Z",
		};
		const abertoA: AgendaEventWithDay = {
			...evento("a1", "2099-11-28T13:00:00.000Z", "2099-11-28T14:00:00.000Z"),
			day: "2099-11-28",
		};
		const abertoB: AgendaEventWithDay = {
			...evento("a2", "2099-11-28T15:00:00.000Z", "2099-11-28T16:00:00.000Z"),
			day: "2099-11-28",
		};

		const gradeRender = render(
			<AgendaGrid
				days={["2099-11-26", "2099-11-27", "2099-11-28"]}
				events={[apenasConcluido, abertoA, abertoB]}
				selectedDate="2099-11-27"
			/>,
		);
		expect(
			screen.queryByTestId("agenda-day-open-count-2099-11-26"),
		).not.toBeInTheDocument();
		expect(
			screen.getByTestId("agenda-day-open-count-2099-11-27"),
		).toHaveTextContent("0 em aberto · 1 total");
		expect(
			screen.getByTestId("agenda-day-open-count-2099-11-28"),
		).toHaveTextContent("2 em aberto");
		expect(
			screen.getByTestId("agenda-day-open-count-2099-11-28"),
		).not.toHaveTextContent("total");
		gradeRender.unmount();

		const mesRender = render(
			<AgendaMonth
				monthStart="2099-11-01"
				selectedDate="2099-11-27"
				events={[apenasConcluido, abertoA, abertoB]}
			/>,
		);
		expect(
			screen.queryByTestId("agenda-month-open-count-2099-11-26"),
		).not.toBeInTheDocument();
		expect(
			screen.getByTestId("agenda-month-open-count-2099-11-27"),
		).toHaveTextContent("0 em aberto · 1 total");
		expect(
			screen.getByTestId("agenda-month-open-count-2099-11-28"),
		).toHaveTextContent("2 em aberto");
		expect(
			screen.getByTestId("agenda-month-open-count-2099-11-28"),
		).not.toHaveTextContent("total");
		mesRender.unmount();
	});
});
