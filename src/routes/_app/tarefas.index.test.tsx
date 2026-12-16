import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { envelope, installApiMock, type MockHandler } from "#/test/apiMock";
import { renderRoute } from "#/test/renderRoute";

const { sessaoAtual } = vi.hoisted(() => ({
	sessaoAtual: {
		value: {
			userId: "user-admin",
			name: "Alexandre Henrique",
			email: "admin@netprofissional.com.br",
			role: "ADMIN",
			operationalRole: "ADMIN",
		} as {
			userId: string;
			name: string;
			email: string;
			role: "ADMIN" | "USUARIO";
			operationalRole: "ADMIN" | "CAPTADOR" | "VENDEDOR";
		},
	},
}));

vi.mock("#/lib/session", async (importOriginal) => {
	const original = await importOriginal<typeof import("#/lib/session")>();

	return {
		...original,
		getSession: () => sessaoAtual.value,
		useSession: () => sessaoAtual.value,
	};
});

function definirSessao(sessao: typeof sessaoAtual.value) {
	sessaoAtual.value = sessao;
}

/** Liga o acesso ao módulo (sem páginas) e devolve o controlador do dublê. */
function comAcesso(overrides: Record<string, MockHandler> = {}) {
	return installApiMock({
		"GET /tasks/access/me": () => envelope({ has_access: true }),
		"GET /tasks/pages": () => envelope([]),
		...overrides,
	});
}

/** Escolhe um arquivo no campo escondido do botão de importar. */
function escolherArquivo(nome = "export-projects.csv") {
	// Dois botões na tela (sidebar e cartão), cada um com seu campo escondido.
	const [campo] = screen.getAllByLabelText("Selecionar arquivo CSV");
	const arquivo = new File(["Project,Tasklist,Task\n"], nome, {
		type: "text/csv",
	});

	fireEvent.change(campo, { target: { files: [arquivo] } });

	return arquivo;
}

describe("importar CSV de tarefas", () => {
	it("@spec:AC-442 o botão fica na sidebar e na tela vazia; o resumo leva para a página criada", async () => {
		const api = comAcesso();
		definirSessao(sessaoAtual.value);

		renderRoute("/tarefas");

		// Tela sem nenhuma página: o convite para importar está no cartão.
		expect(
			await screen.findByRole("button", {
				name: "Importar CSV do sistema antigo",
			}),
		).toBeInTheDocument();
		// …e também na sidebar, ao lado de "Nova página".
		expect(
			screen.getByRole("button", { name: "Importar CSV de tarefas" }),
		).toBeInTheDocument();

		escolherArquivo();

		// O resumo da importação aparece no aviso…
		expect(
			await screen.findByText(
				/Página "01b-Congelados" criada com 51 tarefa\(s\) e 3 coluna\(s\)\. 1 linha\(s\) ignorada\(s\)\./,
			),
		).toBeInTheDocument();

		// …o arquivo foi enviado como multipart para a rota certa…
		await waitFor(() =>
			expect(
				api.calls.filter((chamada) => chamada.path === "/tasks/import"),
			).toHaveLength(1),
		);
		const chamada = api.calls.find((item) => item.path === "/tasks/import");
		expect(chamada?.method).toBe("POST");
		expect(chamada?.body).toBeInstanceOf(FormData);
		const dados = chamada?.body as FormData;
		expect((dados.get("file") as File).name).toBe("export-projects.csv");

		// …e a pessoa acabou na página que o CSV criou.
		expect(
			await screen.findByRole("heading", { name: "Implantação" }),
		).toBeInTheDocument();
	});

	it("@spec:AC-442 CSV recusado pelo backend mostra o aviso em português e continua na tela", async () => {
		comAcesso({
			"POST /tasks/import": () => ({
				status: 400,
				body: {
					success: false,
					error: {
						code: "IMPORT_INVALID_CSV",
						message: "Coluna obrigatória ausente no CSV: Project.",
					},
				},
			}),
		});
		definirSessao(sessaoAtual.value);

		renderRoute("/tarefas");

		expect(
			await screen.findByRole("button", {
				name: "Importar CSV do sistema antigo",
			}),
		).toBeInTheDocument();

		escolherArquivo("qualquer-coisa.csv");

		expect(
			await screen.findByText("Coluna obrigatória ausente no CSV: Project."),
		).toBeInTheDocument();
		// Sem página criada: a pessoa segue na tela vazia.
		expect(
			screen.getByRole("button", {
				name: "Importar CSV do sistema antigo",
			}),
		).toBeInTheDocument();
	});

	it("@spec:AC-442 quem não é Administrador não vê o botão", async () => {
		comAcesso();
		definirSessao({
			...sessaoAtual.value,
			role: "USUARIO",
			operationalRole: "VENDEDOR",
		});

		renderRoute("/tarefas");

		expect(
			await screen.findByText("Nenhuma página de tarefas ainda."),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: /Importar CSV/ }),
		).not.toBeInTheDocument();
	});
});
