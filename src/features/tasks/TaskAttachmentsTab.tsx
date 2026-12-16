import {
	type ChangeEvent,
	type DragEvent,
	useEffect,
	useRef,
	useState,
} from "react";
import { Button } from "#/components/ui/Button";
import { Dialog } from "#/components/ui/Dialog";
import {
	fetchTaskAttachmentPreviewBlob,
	fetchTaskAttachmentPreviewText,
} from "./api";
import {
	dataHoraCurta,
	extensaoArquivo,
	formatarTamanhoArquivo,
	parsearLinhasCsv,
	TASK_ATTACHMENT_ACCEPT,
	TASK_ATTACHMENT_MAX_BYTES,
	type TaskAttachmentItem,
	type TaskAttachmentTextPreview,
	tipoPreviewAnexo,
} from "./data";

export interface TaskAttachmentsTabProps {
	taskId: string;
	attachments: TaskAttachmentItem[];
	uploading: boolean;
	deleting: boolean;
	canDelete: (authorId: string | null) => boolean;
	onUpload: (files: File[]) => void;
	onDelete: (attachmentId: string) => void;
	onDownload: (attachment: TaskAttachmentItem) => void;
}

interface ThumbnailState {
	loading: boolean;
	blobUrl: string | null;
	textPreview: TaskAttachmentTextPreview | null;
	error: boolean;
}

/**
 * Miniatura automática de cada arquivo: imagem, 1ª página de PDF em iframe
 * escalado ou prévia textual da 1ª página para DOCX/ODT/TXT/CSV.
 */
function AttachmentPreviewThumbnail({
	taskId,
	attachment,
	onOpen,
}: {
	taskId: string;
	attachment: TaskAttachmentItem;
	onOpen?: () => void;
}) {
	const tipo = tipoPreviewAnexo(attachment);
	const ext = extensaoArquivo(attachment.file_name);
	const [estado, setEstado] = useState<ThumbnailState>({
		loading: tipo !== "other",
		blobUrl: null,
		textPreview: null,
		error: false,
	});

	useEffect(() => {
		let cancelado = false;
		let objectUrl: string | null = null;

		if (tipo === "other") {
			setEstado({
				loading: false,
				blobUrl: null,
				textPreview: null,
				error: false,
			});
			return;
		}

		setEstado({
			loading: true,
			blobUrl: null,
			textPreview: null,
			error: false,
		});

		if (tipo === "image" || tipo === "pdf") {
			void fetchTaskAttachmentPreviewBlob(
				taskId,
				attachment.id,
				attachment.file_name,
			)
				.then((blob) => {
					if (cancelado) return;
					objectUrl = URL.createObjectURL(blob);
					setEstado({
						loading: false,
						blobUrl: objectUrl,
						textPreview: null,
						error: false,
					});
				})
				.catch(() => {
					if (cancelado) return;
					setEstado({
						loading: false,
						blobUrl: null,
						textPreview: null,
						error: true,
					});
				});
		} else {
			void fetchTaskAttachmentPreviewText(taskId, attachment.id)
				.then((preview) => {
					if (cancelado) return;
					setEstado({
						loading: false,
						blobUrl: null,
						textPreview: preview,
						error: preview === null,
					});
				})
				.catch(() => {
					if (cancelado) return;
					setEstado({
						loading: false,
						blobUrl: null,
						textPreview: null,
						error: true,
					});
				});
		}

		return () => {
			cancelado = true;
			if (objectUrl) {
				URL.revokeObjectURL(objectUrl);
			}
		};
	}, [taskId, attachment.id, attachment.file_name, tipo]);

	const conteudo = (
		<div className="relative h-36 w-full overflow-hidden rounded-t-lg border-b border-line bg-canvas">
			{estado.loading ? (
				<div className="flex h-full items-center justify-center text-[11px] font-medium text-ink-muted">
					Carregando prévia…
				</div>
			) : tipo === "image" && estado.blobUrl ? (
				<img
					src={estado.blobUrl}
					alt={attachment.file_name}
					className="h-full w-full object-cover"
				/>
			) : tipo === "pdf" && estado.blobUrl ? (
				<>
					<iframe
						title={`Prévia da primeira página de ${attachment.file_name}`}
						src={`${estado.blobUrl}#page=1&toolbar=0&navpanes=0&scrollbar=0`}
						className="pointer-events-none h-[280px] w-[200%] origin-top-left scale-50 border-0 bg-white"
					/>
					<span className="absolute right-2 bottom-2 rounded bg-slate-900/75 px-1.5 py-0.5 text-[10px] font-bold text-white">
						PDF · Pág. 1
					</span>
				</>
			) : tipo === "document-text" && estado.textPreview ? (
				<div className="flex h-full flex-col justify-between bg-surface p-2.5 text-left">
					<p className="line-clamp-5 whitespace-pre-wrap break-words font-mono text-[10px] leading-snug text-ink">
						{estado.textPreview.text || "Documento vazio."}
					</p>
					<span className="self-end rounded bg-accent-50 px-1.5 py-0.5 text-[10px] font-bold text-accent-500">
						{ext} · Pág. 1
					</span>
				</div>
			) : (
				<div className="flex h-full flex-col items-center justify-center gap-1.5 text-ink-muted">
					<svg
						aria-hidden="true"
						viewBox="0 0 24 24"
						fill="none"
						className="size-8"
					>
						<path
							d="M14 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7l-5-5Z"
							stroke="currentColor"
							strokeWidth="1.5"
							strokeLinejoin="round"
						/>
						<path
							d="M14 2v5h5"
							stroke="currentColor"
							strokeWidth="1.5"
							strokeLinejoin="round"
						/>
					</svg>
					<span className="rounded bg-ink-soft px-2 py-0.5 text-[10px] font-bold text-ink-strong">
						{ext}
					</span>
				</div>
			)}
		</div>
	);

	if (tipo === "other" || !onOpen) {
		return conteudo;
	}

	return (
		<button
			type="button"
			aria-label={`Abrir prévia de ${attachment.file_name}`}
			onClick={onOpen}
			className="block w-full text-left transition-opacity hover:opacity-95 focus-visible:outline-2 focus-visible:outline-accent-500"
		>
			{conteudo}
		</button>
	);
}

/**
 * Aba Arquivos do detalhe da tarefa: upload por botão ou arrasto, cards com
 * preview de imagens e 1ª página de documentos, modal ampliado, download e
 * exclusão.
 */
export function TaskAttachmentsTab({
	taskId,
	attachments,
	uploading,
	deleting,
	canDelete,
	onUpload,
	onDelete,
	onDownload,
}: TaskAttachmentsTabProps) {
	const inputRef = useRef<HTMLInputElement>(null);
	const [arrastando, setArrastando] = useState(false);
	const [erroLocal, setErroLocal] = useState("");
	const [ativo, setAtivo] = useState<TaskAttachmentItem | null>(null);
	const [modalLoading, setModalLoading] = useState(false);
	const [modalBlobUrl, setModalBlobUrl] = useState<string | null>(null);
	const [modalText, setModalText] = useState<TaskAttachmentTextPreview | null>(
		null,
	);
	const [modalErro, setModalErro] = useState("");

	useEffect(() => {
		if (!ativo) {
			setModalBlobUrl(null);
			setModalText(null);
			setModalErro("");
			setModalLoading(false);
			return;
		}

		const tipo = tipoPreviewAnexo(ativo);
		let cancelado = false;
		let objectUrl: string | null = null;

		setModalLoading(true);
		setModalErro("");
		setModalBlobUrl(null);
		setModalText(null);

		if (tipo === "image" || tipo === "pdf") {
			void fetchTaskAttachmentPreviewBlob(taskId, ativo.id, ativo.file_name)
				.then((blob) => {
					if (cancelado) return;
					objectUrl = URL.createObjectURL(blob);
					setModalBlobUrl(objectUrl);
					setModalLoading(false);
				})
				.catch(() => {
					if (cancelado) return;
					setModalErro("Não foi possível carregar a prévia deste arquivo.");
					setModalLoading(false);
				});
		} else if (tipo === "document-text") {
			void fetchTaskAttachmentPreviewText(taskId, ativo.id)
				.then((preview) => {
					if (cancelado) return;
					if (!preview) {
						setModalErro("Prévia indisponível para este documento.");
					} else {
						setModalText(preview);
					}
					setModalLoading(false);
				})
				.catch(() => {
					if (cancelado) return;
					setModalErro("Não foi possível extrair a prévia do documento.");
					setModalLoading(false);
				});
		} else {
			setModalLoading(false);
		}

		return () => {
			cancelado = true;
			if (objectUrl) {
				URL.revokeObjectURL(objectUrl);
			}
		};
	}, [taskId, ativo]);

	function processarArquivos(lista: FileList | File[] | null) {
		if (!lista) return;
		const arquivos = Array.from(lista);
		if (arquivos.length === 0) return;

		setErroLocal("");
		const validos: File[] = [];

		for (const arquivo of arquivos) {
			if (arquivo.size > TASK_ATTACHMENT_MAX_BYTES) {
				setErroLocal(
					`O arquivo "${arquivo.name}" excede o limite de 10 MB e não foi enviado.`,
				);
				continue;
			}
			validos.push(arquivo);
		}

		if (validos.length > 0) {
			onUpload(validos);
		}
	}

	function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
		processarArquivos(event.target.files);
		event.target.value = "";
	}

	function handleDrop(event: DragEvent<HTMLElement>) {
		event.preventDefault();
		setArrastando(false);
		processarArquivos(event.dataTransfer.files);
	}

	const tipoModal = ativo ? tipoPreviewAnexo(ativo) : "other";
	const linhasCsv =
		modalText?.kind === "csv" ? parsearLinhasCsv(modalText.text) : [];
	const linhasCsvNumeradas = linhasCsv.map((celulas, numero) => ({
		chave: `linha-${numero}`,
		celulas: celulas.map((valor, coluna) => ({
			chave: `cel-${numero}-${coluna}`,
			valor,
		})),
	}));

	return (
		<section aria-label="Arquivos" className="flex flex-col gap-4">
			<section
				aria-label="Enviar arquivo"
				onDragOver={(event) => {
					event.preventDefault();
					setArrastando(true);
				}}
				onDragLeave={() => setArrastando(false)}
				onDrop={handleDrop}
				className={`flex flex-col items-center justify-between gap-3 rounded-xl border-2 border-dashed px-4 py-4 text-center transition-colors sm:flex-row sm:text-left ${
					arrastando
						? "border-accent-500 bg-accent-50/40"
						: "border-line-strong bg-canvas/60"
				}`}
			>
				<div className="min-w-0">
					<p className="text-[12px] font-bold text-ink-strong">
						Arraste arquivos para cá ou selecione no computador
					</p>
					<p className="mt-0.5 text-[11px] text-ink-muted">
						Imagens, PDF, DOCX, ODT, TXT, CSV, planilhas e ZIP (até 10 MB cada).
					</p>
				</div>

				<div className="shrink-0">
					<input
						ref={inputRef}
						type="file"
						multiple
						accept={TASK_ATTACHMENT_ACCEPT}
						aria-label="Selecionar arquivos"
						onChange={handleFileChange}
						className="sr-only"
					/>
					<Button
						size="sm"
						variant="primary"
						disabled={uploading}
						onClick={() => inputRef.current?.click()}
					>
						{uploading ? "Enviando…" : "Enviar arquivo"}
					</Button>
				</div>
			</section>

			{erroLocal ? (
				<p
					role="alert"
					className="rounded-md border border-brand-500 bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-600"
				>
					{erroLocal}
				</p>
			) : null}

			{attachments.length === 0 ? (
				<div className="rounded-xl border border-line bg-canvas/40 px-4 py-8 text-center">
					<p className="text-xs font-medium text-ink-muted">
						Nenhum arquivo anexado nesta tarefa ainda.
					</p>
				</div>
			) : (
				<ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
					{attachments.map((attachment) => {
						const temPreview = tipoPreviewAnexo(attachment) !== "other";

						return (
							<li
								key={attachment.id}
								className="flex flex-col overflow-hidden rounded-lg border border-line bg-surface shadow-2xs"
							>
								<AttachmentPreviewThumbnail
									taskId={taskId}
									attachment={attachment}
									onOpen={temPreview ? () => setAtivo(attachment) : undefined}
								/>

								<div className="flex flex-1 flex-col justify-between gap-2 p-3">
									<div className="min-w-0">
										<p
											title={attachment.file_name}
											className="truncate text-[12px] font-bold text-ink-strong"
										>
											{attachment.file_name}
										</p>
										<p className="mt-0.5 truncate text-[11px] text-ink-muted">
											{formatarTamanhoArquivo(attachment.size_bytes)} ·{" "}
											{attachment.author_name} ·{" "}
											{dataHoraCurta(attachment.created_at)}
										</p>
									</div>

									<div className="flex flex-wrap items-center gap-2 border-t border-line/60 pt-2">
										{temPreview ? (
											<button
												type="button"
												onClick={() => setAtivo(attachment)}
												className="text-[11px] font-semibold text-accent-500 hover:underline"
											>
												Visualizar
											</button>
										) : null}
										<button
											type="button"
											onClick={() => onDownload(attachment)}
											className="text-[11px] font-semibold text-ink-strong hover:underline"
										>
											Baixar
										</button>
										{canDelete(attachment.author_id) ? (
											<button
												type="button"
												aria-label={`Excluir arquivo ${attachment.file_name}`}
												disabled={deleting}
												onClick={() => onDelete(attachment.id)}
												className="ml-auto text-[11px] font-semibold text-ink-muted hover:text-brand-600"
											>
												Excluir
											</button>
										) : null}
									</div>
								</div>
							</li>
						);
					})}
				</ul>
			)}

			<Dialog
				open={ativo !== null}
				title={ativo?.file_name ?? "Visualizar arquivo"}
				description={
					ativo
						? `${formatarTamanhoArquivo(ativo.size_bytes)} · Enviado por ${ativo.author_name}`
						: undefined
				}
				onClose={() => setAtivo(null)}
				headerAction={
					ativo ? (
						<Button
							size="sm"
							variant="outline"
							onClick={() => onDownload(ativo)}
						>
							Baixar
						</Button>
					) : undefined
				}
				className="sm:max-w-[780px]"
			>
				{modalLoading ? (
					<p className="py-10 text-center text-sm text-ink-muted">
						Carregando prévia do arquivo…
					</p>
				) : modalErro ? (
					<div className="rounded-lg border border-line bg-canvas p-6 text-center">
						<p className="text-sm font-medium text-ink-muted">{modalErro}</p>
					</div>
				) : ativo && tipoModal === "image" && modalBlobUrl ? (
					<div className="flex justify-center rounded-lg bg-canvas p-2">
						<img
							src={modalBlobUrl}
							alt={ativo.file_name}
							className="max-h-[70dvh] w-full rounded-md object-contain"
						/>
					</div>
				) : ativo && tipoModal === "pdf" && modalBlobUrl ? (
					<div className="flex flex-col gap-3">
						<iframe
							title={`Visualização de ${ativo.file_name}`}
							src={`${modalBlobUrl}#page=1`}
							className="h-[70dvh] w-full rounded-lg border border-line bg-white"
						/>
						<div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
							<span>Exibindo a partir da primeira página.</span>
							<a
								href={modalBlobUrl}
								target="_blank"
								rel="noopener noreferrer"
								className="font-semibold text-accent-500 hover:underline"
							>
								Abrir em nova aba
							</a>
						</div>
					</div>
				) : ativo && tipoModal === "document-text" && modalText ? (
					<div className="flex flex-col gap-3">
						<div className="max-h-[65dvh] overflow-y-auto rounded-lg border border-line bg-surface p-4 shadow-inner">
							{modalText.kind === "csv" && linhasCsvNumeradas.length > 0 ? (
								<div className="overflow-x-auto">
									<table className="w-full border-collapse text-left text-xs">
										{linhasCsvNumeradas.length > 1 ? (
											<thead>
												<tr className="border-b border-line-strong bg-canvas">
													{linhasCsvNumeradas[0].celulas.map((cel) => (
														<th
															key={cel.chave}
															className="px-2.5 py-1.5 font-bold text-ink-strong"
														>
															{cel.valor}
														</th>
													))}
												</tr>
											</thead>
										) : null}
										<tbody>
											{(linhasCsvNumeradas.length > 1
												? linhasCsvNumeradas.slice(1)
												: linhasCsvNumeradas
											).map((linha) => (
												<tr
													key={linha.chave}
													className="border-b border-line/60"
												>
													{linha.celulas.map((cel) => (
														<td
															key={cel.chave}
															className="px-2.5 py-1.5 text-ink"
														>
															{cel.valor}
														</td>
													))}
												</tr>
											))}
										</tbody>
									</table>
								</div>
							) : (
								<pre className="whitespace-pre-wrap break-words font-sans text-[13px] leading-relaxed text-ink-strong">
									{modalText.text || "Documento sem texto visível."}
								</pre>
							)}
						</div>

						{modalText.truncated ? (
							<p className="text-xs text-ink-muted">
								Prévia da primeira página — baixe o arquivo para ver o documento
								completo.
							</p>
						) : null}
					</div>
				) : null}
			</Dialog>
		</section>
	);
}
