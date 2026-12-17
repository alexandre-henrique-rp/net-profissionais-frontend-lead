import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { envelope, installApiMock } from "#/test/apiMock";
import {
	formatarTamanhoArquivo,
	parsearLinhasCsv,
	TASK_ATTACHMENT_MAX_BYTES,
	type TaskAttachmentItem,
	tipoPreviewAnexo,
} from "./data";
import {
	TaskAttachmentsTab,
	type TaskAttachmentsTabProps,
} from "./TaskAttachmentsTab";

const ANEXOS: TaskAttachmentItem[] = [
	{
		id: "att-img",
		file_name: "fachada.png",
		mime_type: "image/png",
		size_bytes: 2048,
		author_id: "user-1",
		author_name: "Ana Vendedora",
		created_at: "2026-12-16T00:00:00.000Z",
	},
	{
		id: "att-pdf",
		file_name: "contrato.pdf",
		mime_type: "application/pdf",
		size_bytes: 4096,
		author_id: "user-1",
		author_name: "Ana Vendedora",
		created_at: "2026-12-16T00:05:00.000Z",
	},
	{
		id: "att-docx",
		file_name: "escopo.docx",
		mime_type:
			"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
		size_bytes: 1500,
		author_id: "user-2",
		author_name: "Carlos Dias",
		created_at: "2026-12-16T00:10:00.000Z",
	},
	{
		id: "att-csv",
		file_name: "valores.csv",
		mime_type: "text/csv",
		size_bytes: 512,
		author_id: "user-1",
		author_name: "Ana Vendedora",
		created_at: "2026-12-16T00:15:00.000Z",
	},
];

let blobSeq = 0;

beforeEach(() => {
	blobSeq = 0;
	vi.spyOn(URL, "createObjectURL").mockImplementation(() => {
		blobSeq += 1;
		return `blob:mock-${blobSeq}`;
	});
	vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
});

afterEach(() => {
	vi.restoreAllMocks();
});

function montar(overrides: Partial<TaskAttachmentsTabProps> = {}) {
	installApiMock({
		"GET /tasks/:id/attachments/:attachmentId/preview-text": ({ params }) => {
			if (params.attachmentId === "att-csv") {
				return envelope({
					preview: {
						kind: "csv",
						text: "Plano,Mensal\nVPS24GBM,R$ 700",
						truncated: false,
					},
				});
			}

			return envelope({
				preview: {
					kind: "text",
					text: "Primeira página do escopo comercial.",
					truncated: true,
				},
			});
		},
	});

	const props: TaskAttachmentsTabProps = {
		taskId: "task-1",
		attachments: ANEXOS,
		uploading: false,
		deleting: false,
		canDelete: (authorId) => authorId === "user-1",
		onUpload: vi.fn(),
		onDelete: vi.fn(),
		onDownload: vi.fn(),
		...overrides,
	};

	const view = render(<TaskAttachmentsTab {...props} />);
	return { ...view, props };
}

describe("helpers de anexos de tarefas", () => {
	it("@spec:AC-464 formata tamanho, classifica tipo de preview e quebra linhas CSV", () => {
		expect(formatarTamanhoArquivo(500)).toBe("500 B");
		expect(formatarTamanhoArquivo(2048)).toBe("2.0 KB");
		expect(formatarTamanhoArquivo(2 * 1024 * 1024)).toBe("2.0 MB");

		expect(
			tipoPreviewAnexo({ file_name: "foto.png", mime_type: "image/png" }),
		).toBe("image");
		expect(
			tipoPreviewAnexo({
				file_name: "doc.pdf",
				mime_type: "application/pdf",
			}),
		).toBe("pdf");
		expect(
			tipoPreviewAnexo({
				file_name: "escopo.docx",
				mime_type:
					"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
			}),
		).toBe("document-text");
		expect(
			tipoPreviewAnexo({
				file_name: "backup.zip",
				mime_type: "application/zip",
			}),
		).toBe("other");

		expect(parsearLinhasCsv("A;B\n1;2")).toEqual([
			["A", "B"],
			["1", "2"],
		]);
	});
});

describe("TaskAttachmentsTab", () => {
	it("@spec:AC-464 renderiza previews de imagem, 1ª página de PDF e documentos e abre modal ampliado", async () => {
		montar();

		const img = await screen.findByRole("img", { name: "fachada.png" });
		expect(img).toHaveAttribute("src", expect.stringMatching(/^blob:mock-/));

		const pdfIframe = await screen.findByTitle(
			"Prévia da primeira página de contrato.pdf",
		);
		expect(pdfIframe).toHaveAttribute(
			"src",
			expect.stringContaining("#page=1"),
		);

		expect(
			await screen.findByText("Primeira página do escopo comercial."),
		).toBeInTheDocument();

		// Abre modal ampliado para o documento DOCX truncado
		fireEvent.click(
			screen.getByRole("button", { name: "Abrir prévia de escopo.docx" }),
		);
		const dialogDocx = await screen.findByRole("dialog", {
			name: "escopo.docx",
		});
		expect(
			await within(dialogDocx).findByText(
				"Primeira página do escopo comercial.",
			),
		).toBeInTheDocument();
		expect(
			within(dialogDocx).getByText(/Prévia da primeira página/),
		).toBeInTheDocument();
		fireEvent.click(within(dialogDocx).getByRole("button", { name: "Fechar" }));

		// Abre modal ampliado para CSV em formato de tabela
		fireEvent.click(
			screen.getByRole("button", { name: "Abrir prévia de valores.csv" }),
		);
		const dialogCsv = await screen.findByRole("dialog", {
			name: "valores.csv",
		});
		expect(await within(dialogCsv).findByRole("table")).toBeInTheDocument();
		expect(within(dialogCsv).getByText("VPS24GBM")).toBeInTheDocument();
	});

	it("@spec:AC-460 @spec:AC-461 @spec:AC-462 envia arquivos válidos, bloqueia arquivo > 10 MB e respeita permissão de exclusão", () => {
		const { props } = montar();

		const input = screen.getByLabelText("Selecionar arquivos");
		const valido = new File(["ok"], "novo.png", { type: "image/png" });
		fireEvent.change(input, { target: { files: [valido] } });
		expect(props.onUpload).toHaveBeenCalledWith([valido]);

		const grande = new File(["x"], "pesado.pdf", { type: "application/pdf" });
		Object.defineProperty(grande, "size", {
			value: TASK_ATTACHMENT_MAX_BYTES + 1,
		});
		fireEvent.change(input, { target: { files: [grande] } });
		expect(screen.getByRole("alert")).toHaveTextContent(
			/excede o limite de 10 MB/,
		);

		expect(
			screen.getByRole("button", { name: "Excluir arquivo fachada.png" }),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Excluir arquivo escopo.docx" }),
		).not.toBeInTheDocument();

		fireEvent.click(
			screen.getByRole("button", { name: "Excluir arquivo fachada.png" }),
		);
		expect(props.onDelete).toHaveBeenCalledWith("att-img");
	});
});
