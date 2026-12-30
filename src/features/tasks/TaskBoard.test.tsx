import type { Active, DroppableContainer } from "@dnd-kit/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ToastProvider } from "#/components/ui/Toast";
import { TASK_BOARD } from "#/test/apiMock";
import { reordenarColunaNoBoard } from "./data";
import {
	calcularDestinoSolturaCard,
	calcularPreviewArrastoCard,
	detectarColisaoNoQuadro,
	resolverDestinoColuna,
	TaskBoard,
} from "./TaskBoard";

function retangulo(left: number, top: number, width: number, height: number) {
	return {
		left,
		top,
		right: left + width,
		bottom: top + height,
		width,
		height,
	};
}

function criarDroppable(
	id: string,
	tipo: "coluna" | "card",
	rect: ReturnType<typeof retangulo>,
): DroppableContainer {
	return {
		id,
		key: id,
		disabled: false,
		node: { current: null },
		rect: { current: rect },
		data: { current: { tipo } },
	} as unknown as DroppableContainer;
}

describe("reordenarColunaNoBoard", () => {
	it("move coluna para frente e para trás normalizando position em 0..n-1", () => {
		const movidaFrente = reordenarColunaNoBoard(TASK_BOARD, {
			id: "task-col-1",
			position: 2,
		});

		expect(movidaFrente.columns.map((coluna) => coluna.id)).toEqual([
			"task-col-2",
			"task-col-3",
			"task-col-1",
		]);
		expect(movidaFrente.columns.map((coluna) => coluna.position)).toEqual([
			0, 1, 2,
		]);

		const movidaInicio = reordenarColunaNoBoard(movidaFrente, {
			id: "task-col-1",
			position: 0,
		});

		expect(movidaInicio.columns.map((coluna) => coluna.id)).toEqual([
			"task-col-1",
			"task-col-2",
			"task-col-3",
		]);
		expect(movidaInicio.columns.map((coluna) => coluna.position)).toEqual([
			0, 1, 2,
		]);
	});

	it("atualiza o nome da coluna sem quebrar a ordem e ignora id inexistente", () => {
		const renomeada = reordenarColunaNoBoard(TASK_BOARD, {
			id: "task-col-2",
			name: "Em execução",
		});

		expect(renomeada.columns[1].name).toBe("Em execução");
		expect(renomeada.columns.map((coluna) => coluna.id)).toEqual([
			"task-col-1",
			"task-col-2",
			"task-col-3",
		]);

		expect(
			reordenarColunaNoBoard(TASK_BOARD, { id: "inexistente", position: 0 }),
		).toBe(TASK_BOARD);
	});
});

describe("resolverDestinoColuna", () => {
	it("resolve o índice tanto pelo id da coluna quanto pelo id de uma tarefa interna", () => {
		expect(resolverDestinoColuna(TASK_BOARD.columns, "task-col-2")).toBe(1);
		// Cenário de quadro importado do CSV com tarefas na coluna de destino.
		expect(resolverDestinoColuna(TASK_BOARD.columns, "task-1")).toBe(0);
		expect(resolverDestinoColuna(TASK_BOARD.columns, "task-3")).toBe(2);
		expect(resolverDestinoColuna(TASK_BOARD.columns, "desconhecido")).toBe(-1);
	});
});

describe("detectarColisaoNoQuadro", () => {
	const rectColuna1 = retangulo(0, 0, 280, 500);
	const rectColuna2 = retangulo(300, 0, 280, 500);
	const rectCardColuna2 = retangulo(310, 60, 260, 100);

	const containers = [
		criarDroppable("task-col-1", "coluna", rectColuna1),
		criarDroppable("task-col-2", "coluna", rectColuna2),
		criarDroppable("card-csv-1", "card", rectCardColuna2),
	];

	const droppableRects = new Map(
		containers.map((container) => [
			container.id,
			container.rect.current ?? rectColuna1,
		]),
	);

	it("ignora droppables de cards ao arrastar uma coluna mesmo com ponteiro sobre o card", () => {
		const colisoes = detectarColisaoNoQuadro({
			active: {
				id: "task-col-1",
				data: { current: { tipo: "coluna" } },
				rect: {
					current: { initial: rectColuna1, translated: rectCardColuna2 },
				},
			} as unknown as Active,
			collisionRect: rectCardColuna2,
			droppableRects,
			droppableContainers: containers,
			pointerCoordinates: { x: 440, y: 110 },
		});

		expect(colisoes.length).toBeGreaterThan(0);
		expect(colisoes[0].id).toBe("task-col-2");
		expect(colisoes.some((item) => item.id === "card-csv-1")).toBe(false);
	});

	it("prioriza o card sob o ponteiro ao arrastar um card e usa a coluna na área vazia", () => {
		const sobreCard = detectarColisaoNoQuadro({
			active: {
				id: "task-1",
				data: { current: { tipo: "card" } },
				rect: {
					current: { initial: rectCardColuna2, translated: rectCardColuna2 },
				},
			} as unknown as Active,
			collisionRect: rectCardColuna2,
			droppableRects,
			droppableContainers: containers,
			pointerCoordinates: { x: 440, y: 110 },
		});

		expect(sobreCard.map((item) => item.id)).toEqual(["card-csv-1"]);

		const naAreaVazia = detectarColisaoNoQuadro({
			active: {
				id: "task-1",
				data: { current: { tipo: "card" } },
				rect: {
					current: { initial: rectCardColuna2, translated: rectColuna2 },
				},
			} as unknown as Active,
			collisionRect: rectColuna2,
			droppableRects,
			droppableContainers: containers,
			pointerCoordinates: { x: 440, y: 400 },
		});

		expect(naAreaVazia.map((item) => item.id)).toEqual(["task-col-2"]);
	});
});

describe("calcularPreviewArrastoCard", () => {
	it("retorna null quando o card continua dentro da mesma coluna", () => {
		expect(
			calcularPreviewArrastoCard(TASK_BOARD, "task-1", "task-2", true),
		).toBeNull();
		expect(
			calcularPreviewArrastoCard(TASK_BOARD, "task-1", "task-col-1", false),
		).toBeNull();
	});

	it("move o card imediatamente para coluna vazia ou antes/depois de um card alvo em outra coluna", () => {
		const paraVazia = calcularPreviewArrastoCard(
			TASK_BOARD,
			"task-1",
			"task-col-2",
			false,
		);
		expect(paraVazia?.columns[0].tasks.map((t) => t.id)).toEqual(["task-2"]);
		expect(paraVazia?.columns[1].tasks.map((t) => t.id)).toEqual(["task-1"]);

		const antesDoAlvo = calcularPreviewArrastoCard(
			TASK_BOARD,
			"task-1",
			"task-3",
			false,
		);
		expect(antesDoAlvo?.columns[2].tasks.map((t) => t.id)).toEqual([
			"task-1",
			"task-3",
		]);
		expect(antesDoAlvo?.columns[2].tasks[0].completed_at).not.toBeNull();

		const depoisDoAlvo = calcularPreviewArrastoCard(
			TASK_BOARD,
			"task-1",
			"task-3",
			true,
		);
		expect(depoisDoAlvo?.columns[2].tasks.map((t) => t.id)).toEqual([
			"task-3",
			"task-1",
		]);

		// Sair da coluna concluída limpa completed_at no preview.
		const saindoDaConcluida = calcularPreviewArrastoCard(
			TASK_BOARD,
			"task-3",
			"task-2",
			false,
		);
		expect(saindoDaConcluida?.columns[0].tasks.map((t) => t.id)).toEqual([
			"task-1",
			"task-3",
			"task-2",
		]);
		expect(saindoDaConcluida?.columns[0].tasks[1].completed_at).toBeNull();
	});
});

describe("calcularDestinoSolturaCard", () => {
	const quadroTresCards = {
		...TASK_BOARD,
		columns: [
			{
				...TASK_BOARD.columns[0],
				tasks: [
					{ ...TASK_BOARD.columns[0].tasks[0], id: "a", position: 0 },
					{ ...TASK_BOARD.columns[0].tasks[1], id: "b", position: 1 },
					{ ...TASK_BOARD.columns[0].tasks[0], id: "c", position: 2 },
				],
			},
			...TASK_BOARD.columns.slice(1),
		],
	};

	it("reordena dentro da mesma coluna de cima para baixo e de baixo para cima", () => {
		expect(
			calcularDestinoSolturaCard(quadroTresCards, "a", "c", {
				columnId: "task-col-1",
				position: 0,
			}),
		).toEqual({ column_id: "task-col-1", position: 2 });

		expect(
			calcularDestinoSolturaCard(quadroTresCards, "c", "a", {
				columnId: "task-col-1",
				position: 2,
			}),
		).toEqual({ column_id: "task-col-1", position: 0 });
	});

	it("retorna null quando solta na mesma posição e calcula destino em outra coluna", () => {
		expect(
			calcularDestinoSolturaCard(quadroTresCards, "b", "b", {
				columnId: "task-col-1",
				position: 1,
			}),
		).toBeNull();

		expect(
			calcularDestinoSolturaCard(quadroTresCards, "a", "task-col-2", {
				columnId: "task-col-1",
				position: 0,
			}),
		).toEqual({ column_id: "task-col-2", position: 0 });
	});
});

describe("TaskBoard — rolagem lateral", () => {
	it("mantém overflow-x-auto/overflow-y-hidden/min-w-0 e exibe botões de rolagem lateral quando há overflow", async () => {
		const client = new QueryClient({
			defaultOptions: { queries: { retry: false } },
		});

		render(
			<QueryClientProvider client={client}>
				<ToastProvider>
					<TaskBoard pageId="task-page-1" board={TASK_BOARD} busca="" />
				</ToastProvider>
			</QueryClientProvider>,
		);

		const scroller = screen.getByTestId("task-board-scroll");
		expect(scroller).toHaveClass(
			"overflow-x-auto",
			"overflow-y-hidden",
			"min-w-0",
		);

		const scrollByMock = vi.fn();
		Object.defineProperty(scroller, "scrollBy", {
			configurable: true,
			value: scrollByMock,
		});
		Object.defineProperty(scroller, "clientWidth", {
			configurable: true,
			value: 500,
		});
		Object.defineProperty(scroller, "scrollWidth", {
			configurable: true,
			value: 1400,
		});
		Object.defineProperty(scroller, "scrollLeft", {
			configurable: true,
			writable: true,
			value: 100,
		});

		fireEvent.scroll(scroller);

		const btnDireita = await screen.findByRole("button", {
			name: "Rolar listas para a direita",
		});
		const btnEsquerda = screen.getByRole("button", {
			name: "Rolar listas para a esquerda",
		});

		fireEvent.click(btnDireita);
		fireEvent.click(btnEsquerda);

		await waitFor(() => {
			expect(scrollByMock).toHaveBeenCalledWith({
				left: 300,
				behavior: "smooth",
			});
			expect(scrollByMock).toHaveBeenCalledWith({
				left: -300,
				behavior: "smooth",
			});
		});

		// Shift + roda do mouse também converte deltaY em rolagem horizontal.
		fireEvent.wheel(scroller, { shiftKey: true, deltaY: 120, deltaX: 0 });
		expect(scroller.scrollLeft).toBe(220);
	});
});
