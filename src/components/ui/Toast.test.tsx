import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TOAST_DEFAULT_MS, ToastProvider, useToast } from "./Toast";

/** Dispara o aviso a partir de dentro do provedor. */
function Disparador({ onDesfazer }: { onDesfazer: () => void }) {
	const toast = useToast();

	return (
		<button
			type="button"
			onClick={() =>
				toast.show({
					message: "Tarefa excluída.",
					action: { label: "Desfazer", onClick: onDesfazer },
				})
			}
		>
			Excluir
		</button>
	);
}

describe("aviso com desfazer", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("@spec:AC-423 mostra a mensagem com o botão Desfazer e some depois de 8 segundos", () => {
		render(
			<ToastProvider>
				<Disparador onDesfazer={() => undefined} />
			</ToastProvider>,
		);

		fireEvent.click(screen.getByRole("button", { name: "Excluir" }));

		expect(screen.getByText("Tarefa excluída.")).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Desfazer" }),
		).toBeInTheDocument();

		act(() => {
			vi.advanceTimersByTime(TOAST_DEFAULT_MS - 1);
		});

		expect(screen.getByText("Tarefa excluída.")).toBeInTheDocument();

		act(() => {
			vi.advanceTimersByTime(1);
		});

		expect(screen.queryByText("Tarefa excluída.")).not.toBeInTheDocument();
	});

	it("@spec:AC-424 clicar em Desfazer chama a ação e fecha o aviso", () => {
		const desfazer = vi.fn();

		render(
			<ToastProvider>
				<Disparador onDesfazer={desfazer} />
			</ToastProvider>,
		);

		fireEvent.click(screen.getByRole("button", { name: "Excluir" }));
		fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));

		expect(desfazer).toHaveBeenCalledTimes(1);
		expect(screen.queryByText("Tarefa excluída.")).not.toBeInTheDocument();
	});

	it("o botão de fechar dispensa o aviso sem desfazer", () => {
		const desfazer = vi.fn();

		render(
			<ToastProvider>
				<Disparador onDesfazer={desfazer} />
			</ToastProvider>,
		);

		fireEvent.click(screen.getByRole("button", { name: "Excluir" }));
		fireEvent.click(screen.getByRole("button", { name: "Fechar aviso" }));

		expect(desfazer).not.toHaveBeenCalled();
		expect(screen.queryByText("Tarefa excluída.")).not.toBeInTheDocument();
	});
});
