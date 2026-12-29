import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CommentViewsBar } from "./CommentViewsBar";

describe("CommentViewsBar", () => {
	it("mostra avatares, tooltip com nome e lista detalhada expansível para cada comentário", () => {
		const { container } = render(
			<div>
				<article data-testid="c1">
					<CommentViewsBar
						authorId="autor"
						views={[
							{
								user_id: "autor",
								name: "Ana Autora",
								viewed_at: "2026-12-29T10:00:00.000Z",
							},
							{
								user_id: "v1",
								name: "Bruno Vendedor",
								viewed_at: "2026-12-29T10:05:00.000Z",
							},
							{
								user_id: "v2",
								name: "Carla Vendedora",
								viewed_at: "2026-12-29T10:06:00.000Z",
							},
							{
								user_id: "v3",
								name: "Diego Vendedor",
								viewed_at: "2026-12-29T10:07:00.000Z",
							},
						]}
					/>
				</article>
				<article data-testid="c2">
					<CommentViewsBar
						authorId="autor"
						views={[
							{
								user_id: "autor",
								name: "Ana Autora",
								viewed_at: "2026-12-29T11:00:00.000Z",
							},
							{
								user_id: "v1",
								name: "Bruno Vendedor",
								viewed_at: "2026-12-29T11:05:00.000Z",
							},
						]}
					/>
				</article>
			</div>,
		);

		const c1 = within(screen.getByTestId("c1"));
		const c2 = within(screen.getByTestId("c2"));

		expect(c1.getAllByTestId("comment-viewer-avatar")).toHaveLength(4);
		expect(c2.getAllByTestId("comment-viewer-avatar")).toHaveLength(2);

		// Tooltips com nome do usuário
		expect(c1.getAllByTestId("comment-viewer-avatar")[1]).toHaveAttribute(
			"title",
			expect.stringContaining("Bruno Vendedor"),
		);

		// Expandir lista detalhada do comentário 1
		fireEvent.click(c1.getByRole("button", { name: /4 visualizações/ }));
		const lista = c1.getByRole("list", {
			name: "Lista de visualizações do comentário",
		});
		expect(within(lista).getByText(/Ana Autora/)).toBeInTheDocument();
		expect(within(lista).getByText("(autor)")).toBeInTheDocument();
		expect(within(lista).getByText("Diego Vendedor")).toBeInTheDocument();

		// Lista do comentário 2 permanece fechada e independente
		expect(c2.queryByRole("list")).not.toBeInTheDocument();
		expect(container).toBeTruthy();
	});
});
