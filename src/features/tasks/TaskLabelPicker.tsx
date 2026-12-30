import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "#/components/ui/Button";
import { TextInput } from "#/components/ui/Field";
import {
	corTextoEtiqueta,
	lerMarcadoresRecentes,
	PALETA_MARCADORES,
	registrarMarcadorRecente,
	type TaskLabelItem,
} from "./data";

export interface TaskLabelPickerProps {
	pageLabels: TaskLabelItem[];
	selectedLabels: TaskLabelItem[];
	loading?: boolean;
	userId: string;
	pageId: string;
	onLink: (labelId: string) => void;
	onUnlink: (labelId: string) => void;
	onCreate: (
		input: { name: string; color_hex: string },
		callbacks?: { onSuccess?: (created: TaskLabelItem) => void },
	) => void;
	onUpdate: (
		input: { id: string; name: string; color_hex: string },
		callbacks?: { onSuccess?: () => void },
	) => void;
	onDelete: (labelId: string, callbacks?: { onSuccess?: () => void }) => void;
	creating?: boolean;
	updating?: boolean;
}

/** Normaliza texto para busca sem distinção de maiúsculas ou acentos. */
function normalizarBusca(texto: string): string {
	return texto
		.trim()
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase();
}

/**
 * Seletor de marcadores da tarefa: linha compacta com pílulas coloridas e
 * popover inline para buscar, reutilizar recentes, editar/excluir ou criar novos.
 */
export function TaskLabelPicker({
	pageLabels,
	selectedLabels,
	loading = false,
	userId,
	pageId,
	onLink,
	onUnlink,
	onCreate,
	onUpdate,
	onDelete,
	creating = false,
	updating = false,
}: TaskLabelPickerProps) {
	const containerRef = useRef<HTMLElement>(null);
	const [aberto, setAberto] = useState(false);
	const [busca, setBusca] = useState("");
	const [recentIds, setRecentIds] = useState<string[]>(() =>
		lerMarcadoresRecentes(userId, pageId),
	);
	const [criandoNovo, setCriandoNovo] = useState(false);
	const [novoNome, setNovoNome] = useState("");
	const [novaCor, setNovaCor] = useState<string>(PALETA_MARCADORES[0].hex);
	const [editandoId, setEditandoId] = useState<string | null>(null);
	const [editNome, setEditNome] = useState("");
	const [editCor, setEditCor] = useState<string>(PALETA_MARCADORES[0].hex);
	const editNomeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const ultimoNomeSalvoRef = useRef("");
	const editCorRef = useRef<string>(PALETA_MARCADORES[0].hex);
	const editNomeRef = useRef("");

	editNomeRef.current = editNome;
	editCorRef.current = editCor;

	useEffect(() => {
		return () => {
			if (editNomeTimerRef.current) clearTimeout(editNomeTimerRef.current);
		};
	}, []);

	useEffect(() => {
		setRecentIds(lerMarcadoresRecentes(userId, pageId));
	}, [userId, pageId]);

	useEffect(() => {
		if (!aberto) return;

		function handleMouseDown(event: MouseEvent) {
			if (
				containerRef.current &&
				event.target instanceof Node &&
				!containerRef.current.contains(event.target)
			) {
				setAberto(false);
			}
		}

		function handleKeyDown(event: KeyboardEvent) {
			if (event.key === "Escape") {
				event.stopPropagation();
				setAberto(false);
			}
		}

		document.addEventListener("mousedown", handleMouseDown);
		document.addEventListener("keydown", handleKeyDown, true);

		return () => {
			document.removeEventListener("mousedown", handleMouseDown);
			document.removeEventListener("keydown", handleKeyDown, true);
		};
	}, [aberto]);

	const idsSelecionados = useMemo(
		() => new Set(selectedLabels.map((item) => item.id)),
		[selectedLabels],
	);

	const termoBusca = normalizarBusca(busca);

	const filtrados = useMemo(() => {
		if (!termoBusca) return pageLabels;

		return pageLabels.filter((etiqueta) =>
			normalizarBusca(etiqueta.name).includes(termoBusca),
		);
	}, [pageLabels, termoBusca]);

	const recentes = useMemo(() => {
		const porId = new Map(pageLabels.map((item) => [item.id, item]));

		return recentIds
			.map((id) => porId.get(id))
			.filter((item): item is TaskLabelItem => {
				if (!item) return false;
				if (!termoBusca) return true;
				return normalizarBusca(item.name).includes(termoBusca);
			});
	}, [pageLabels, recentIds, termoBusca]);

	function alternarVinculo(etiqueta: TaskLabelItem, vincular: boolean) {
		if (vincular) {
			setRecentIds((atual) =>
				registrarMarcadorRecente(userId, pageId, etiqueta.id, atual),
			);
			onLink(etiqueta.id);
			return;
		}

		onUnlink(etiqueta.id);
	}

	function abrirCriacao() {
		const buscaLimpa = busca.trim();
		const existeExato =
			buscaLimpa !== "" &&
			pageLabels.some(
				(item) => normalizarBusca(item.name) === normalizarBusca(buscaLimpa),
			);

		setEditandoId(null);
		setNovoNome(!existeExato ? buscaLimpa.slice(0, 40) : "");
		setCriandoNovo(true);
	}

	function submeterCriacao(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();

		const limpo = novoNome.trim();

		if (limpo === "") return;

		onCreate(
			{ name: limpo, color_hex: novaCor },
			{
				onSuccess: (criada) => {
					setRecentIds((atual) =>
						registrarMarcadorRecente(userId, pageId, criada.id, atual),
					);
					onLink(criada.id);
					setNovoNome("");
					setCriandoNovo(false);
				},
			},
		);
	}

	function iniciarEdicao(etiqueta: TaskLabelItem) {
		if (editNomeTimerRef.current) {
			clearTimeout(editNomeTimerRef.current);
			editNomeTimerRef.current = null;
		}
		setCriandoNovo(false);
		setEditandoId(etiqueta.id);
		setEditNome(etiqueta.name);
		editNomeRef.current = etiqueta.name;
		ultimoNomeSalvoRef.current = etiqueta.name;
		setEditCor(etiqueta.color_hex);
		editCorRef.current = etiqueta.color_hex;
	}

	function flushEdicaoNome(etiqueta: TaskLabelItem) {
		if (editNomeTimerRef.current) {
			clearTimeout(editNomeTimerRef.current);
			editNomeTimerRef.current = null;
		}
		const limpo = editNomeRef.current.trim();
		if (limpo === "" || limpo === ultimoNomeSalvoRef.current) return;
		ultimoNomeSalvoRef.current = limpo;
		onUpdate({ id: etiqueta.id, name: limpo, color_hex: editCorRef.current });
	}

	function agendarEdicaoNome(etiqueta: TaskLabelItem, valor: string) {
		setEditNome(valor);
		editNomeRef.current = valor;
		if (editNomeTimerRef.current) clearTimeout(editNomeTimerRef.current);
		const limpo = valor.trim();
		if (limpo === "" || limpo === ultimoNomeSalvoRef.current) {
			editNomeTimerRef.current = null;
			return;
		}
		editNomeTimerRef.current = setTimeout(() => {
			editNomeTimerRef.current = null;
			const atual = editNomeRef.current.trim();
			if (atual !== "" && atual !== ultimoNomeSalvoRef.current) {
				ultimoNomeSalvoRef.current = atual;
				onUpdate({
					id: etiqueta.id,
					name: atual,
					color_hex: editCorRef.current,
				});
			}
		}, 500);
	}

	function trocarCorEdicao(etiqueta: TaskLabelItem, hex: string) {
		setEditCor(hex);
		editCorRef.current = hex;
		if (editNomeTimerRef.current) {
			clearTimeout(editNomeTimerRef.current);
			editNomeTimerRef.current = null;
		}
		const nomeAtual = editNomeRef.current.trim() || etiqueta.name;
		ultimoNomeSalvoRef.current = nomeAtual;
		onUpdate({ id: etiqueta.id, name: nomeAtual, color_hex: hex });
	}

	function concluirEdicao(etiqueta: TaskLabelItem) {
		flushEdicaoNome(etiqueta);
		setEditandoId(null);
	}

	function submeterEdicao(
		event: FormEvent<HTMLFormElement>,
		etiqueta: TaskLabelItem,
	) {
		event.preventDefault();
		concluirEdicao(etiqueta);
	}

	return (
		<section
			ref={containerRef}
			aria-label="Marcadores"
			className="relative flex flex-col gap-2"
		>
			<div className="flex flex-wrap items-center gap-2">
				<span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-ink-strong">
					<svg
						aria-hidden="true"
						viewBox="0 0 16 16"
						fill="none"
						className="size-3.5 text-ink-muted"
					>
						<path
							d="M2.5 3.5A1 1 0 0 1 3.5 2.5H7.6a1 1 0 0 1 .7.29l5.2 5.2a1 1 0 0 1 0 1.42l-4.1 4.1a1 1 0 0 1-1.42 0l-5.2-5.2a1 1 0 0 1-.28-.7V3.5Z"
							stroke="currentColor"
							strokeWidth="1.4"
							strokeLinejoin="round"
						/>
						<circle cx="5.25" cy="5.25" r="0.9" fill="currentColor" />
					</svg>
					<h3>Marcadores</h3>
				</span>

				<button
					type="button"
					aria-label="Adicionar Marcadores"
					aria-expanded={aberto}
					onClick={() => setAberto((atual) => !atual)}
					className="inline-flex size-6 items-center justify-center rounded-md border border-line bg-canvas text-sm font-bold text-ink-muted transition-colors hover:border-line-strong hover:text-ink-strong focus-visible:outline-2 focus-visible:outline-accent-500"
				>
					+
				</button>

				{selectedLabels.map((etiqueta) => (
					<span
						key={etiqueta.id}
						className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold shadow-2xs"
						style={{
							backgroundColor: etiqueta.color_hex,
							color: corTextoEtiqueta(etiqueta.color_hex),
						}}
					>
						<span className="max-w-[180px] truncate" title={etiqueta.name}>
							{etiqueta.name}
						</span>
						<button
							type="button"
							aria-label={`Remover marcador ${etiqueta.name}`}
							onClick={() => onUnlink(etiqueta.id)}
							className="inline-flex size-3.5 items-center justify-center rounded-full text-[12px] leading-none opacity-85 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-white"
						>
							×
						</button>
					</span>
				))}

				{selectedLabels.length === 0 && !aberto ? (
					<span className="text-xs text-ink-muted">Nenhum marcador</span>
				) : null}
			</div>

			{aberto ? (
				<section
					aria-label="Painel Adicionar Marcadores"
					className="z-20 mt-1 flex w-full max-w-[340px] flex-col overflow-hidden rounded-xl border border-line-strong bg-surface shadow-lg"
				>
					<div className="flex items-center justify-between border-b border-line px-3.5 py-2.5">
						<span className="text-[13px] font-bold text-ink-strong">
							Adicionar Marcadores
						</span>
						<button
							type="button"
							aria-label="Fechar marcadores"
							onClick={() => setAberto(false)}
							className="flex size-6 items-center justify-center rounded-md text-base leading-none text-ink-muted hover:bg-canvas hover:text-ink-strong"
						>
							×
						</button>
					</div>

					<div className="flex flex-col gap-3 p-3">
						<div className="relative">
							<svg
								aria-hidden="true"
								viewBox="0 0 16 16"
								fill="none"
								className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-muted"
							>
								<circle
									cx="7"
									cy="7"
									r="4.75"
									stroke="currentColor"
									strokeWidth="1.4"
								/>
								<path
									d="m10.5 10.5 3 3"
									stroke="currentColor"
									strokeWidth="1.4"
									strokeLinecap="round"
								/>
							</svg>
							<input
								type="search"
								value={busca}
								onChange={(event) => setBusca(event.target.value)}
								aria-label="Buscar Etiquetas"
								placeholder="Buscar Etiquetas"
								className="h-9 w-full rounded-md border border-line bg-canvas pr-3 pl-8 text-[12px] text-ink-strong placeholder:text-ink-muted focus:border-accent-500 focus:outline-none"
							/>
						</div>

						{recentes.length > 0 ? (
							<div className="flex flex-col gap-1.5">
								<span className="text-[11px] font-semibold text-ink-muted">
									Recentemente usado por mim
								</span>
								<div className="flex flex-wrap gap-1.5">
									{recentes.map((etiqueta) => {
										const vinculada = idsSelecionados.has(etiqueta.id);

										return (
											<button
												key={etiqueta.id}
												type="button"
												aria-pressed={vinculada}
												onClick={() => alternarVinculo(etiqueta, !vinculada)}
												title={etiqueta.name}
												className={`inline-flex max-w-[200px] items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold transition-opacity hover:opacity-90 ${
													vinculada
														? "ring-2 ring-accent-500 ring-offset-1 ring-offset-surface"
														: ""
												}`}
												style={{
													backgroundColor: etiqueta.color_hex,
													color: corTextoEtiqueta(etiqueta.color_hex),
												}}
											>
												{vinculada ? <span aria-hidden="true">✓</span> : null}
												<span className="truncate">{etiqueta.name}</span>
											</button>
										);
									})}
								</div>
							</div>
						) : null}

						<div className="flex flex-col gap-1.5">
							<span className="text-[11px] font-semibold text-ink-muted">
								Todos os marcadores
							</span>

							{loading ? (
								<p className="py-2 text-xs text-ink-muted">
									Carregando marcadores…
								</p>
							) : filtrados.length === 0 ? (
								<p className="py-2 text-xs text-ink-muted">
									{pageLabels.length === 0
										? "Nenhum marcador nesta página."
										: "Nenhum marcador encontrado."}
								</p>
							) : (
								<ul className="flex max-h-56 flex-col gap-1 overflow-y-auto overscroll-contain pr-0.5">
									{filtrados.map((etiqueta) => {
										const vinculada = idsSelecionados.has(etiqueta.id);
										const emEdicao = editandoId === etiqueta.id;

										if (emEdicao) {
											return (
												<li
													key={etiqueta.id}
													className="rounded-lg border border-line-strong bg-canvas p-2.5"
												>
													<form
														onSubmit={(event) =>
															submeterEdicao(event, etiqueta)
														}
														className="flex flex-col gap-2"
													>
														<TextInput
															value={editNome}
															onChange={(event) =>
																agendarEdicaoNome(etiqueta, event.target.value)
															}
															onBlur={() => flushEdicaoNome(etiqueta)}
															aria-label="Editar nome do marcador"
															placeholder="Nome do marcador"
															maxLength={40}
														/>
														<div className="flex flex-wrap gap-1.5">
															{PALETA_MARCADORES.map((cor) => (
																<button
																	key={cor.hex}
																	type="button"
																	aria-label={`Cor ${cor.nome}`}
																	aria-pressed={editCor === cor.hex}
																	onClick={() =>
																		trocarCorEdicao(etiqueta, cor.hex)
																	}
																	className={`size-5 rounded-full transition-transform ${
																		editCor === cor.hex
																			? "scale-110 ring-2 ring-ink-strong ring-offset-1 ring-offset-canvas"
																			: "opacity-85 hover:opacity-100"
																	}`}
																	style={{ backgroundColor: cor.hex }}
																/>
															))}
														</div>
														<div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
															<button
																type="button"
																aria-label={`Excluir etiqueta ${etiqueta.name}`}
																onClick={() =>
																	onDelete(etiqueta.id, {
																		onSuccess: () => setEditandoId(null),
																	})
																}
																className="text-xs font-semibold text-brand-600 hover:underline"
															>
																Excluir
															</button>
															<Button
																type="button"
																size="sm"
																variant="outline"
																disabled={updating}
																onClick={() => concluirEdicao(etiqueta)}
															>
																Concluir
															</Button>
														</div>
													</form>
												</li>
											);
										}

										return (
											<li
												key={etiqueta.id}
												className="flex items-center gap-2 rounded-md px-1.5 py-1 transition-colors hover:bg-canvas"
											>
												<label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
													<input
														type="checkbox"
														aria-label={`Etiqueta ${etiqueta.name}`}
														checked={vinculada}
														onChange={(event) =>
															alternarVinculo(etiqueta, event.target.checked)
														}
														className="size-4 shrink-0 rounded border-line-strong accent-accent-500"
													/>
													<span
														title={etiqueta.name}
														className="inline-block max-w-[190px] truncate rounded-full px-2.5 py-0.5 text-[11px] font-bold"
														style={{
															backgroundColor: etiqueta.color_hex,
															color: corTextoEtiqueta(etiqueta.color_hex),
														}}
													>
														{etiqueta.name}
													</span>
												</label>
												<button
													type="button"
													aria-label={`Editar etiqueta ${etiqueta.name}`}
													onClick={() => iniciarEdicao(etiqueta)}
													className="flex size-6 shrink-0 items-center justify-center rounded text-ink-muted hover:bg-surface hover:text-ink-strong"
												>
													<svg
														aria-hidden="true"
														viewBox="0 0 16 16"
														fill="none"
														className="size-3.5"
													>
														<path
															d="M11.6 2.4a1.2 1.2 0 0 1 1.7 1.7L5.6 11.8l-2.6.6.6-2.6 8-7.4Z"
															stroke="currentColor"
															strokeWidth="1.3"
															strokeLinejoin="round"
														/>
													</svg>
												</button>
											</li>
										);
									})}
								</ul>
							)}
						</div>
					</div>

					<div className="border-t border-line bg-canvas/50 px-3 py-2.5">
						{criandoNovo ? (
							<form onSubmit={submeterCriacao} className="flex flex-col gap-2">
								<label htmlFor="nova-etiqueta" className="sr-only">
									Nova etiqueta
								</label>
								<TextInput
									id="nova-etiqueta"
									value={novoNome}
									onChange={(event) => setNovoNome(event.target.value)}
									aria-label="Nova etiqueta"
									placeholder="Nome do marcador"
									maxLength={40}
								/>
								<div className="flex flex-wrap gap-1.5">
									{PALETA_MARCADORES.map((cor) => (
										<button
											key={cor.hex}
											type="button"
											aria-label={`Cor ${cor.nome}`}
											aria-pressed={novaCor === cor.hex}
											onClick={() => setNovaCor(cor.hex)}
											className={`size-5 rounded-full transition-transform ${
												novaCor === cor.hex
													? "scale-110 ring-2 ring-ink-strong ring-offset-1 ring-offset-surface"
													: "opacity-85 hover:opacity-100"
											}`}
											style={{ backgroundColor: cor.hex }}
										/>
									))}
								</div>
								<div className="flex items-center justify-end gap-1.5">
									<Button
										size="sm"
										variant="outline"
										onClick={() => setCriandoNovo(false)}
									>
										Cancelar
									</Button>
									<Button
										type="submit"
										size="sm"
										disabled={creating || novoNome.trim() === ""}
									>
										Criar marcador
									</Button>
								</div>
							</form>
						) : (
							<button
								type="button"
								onClick={abrirCriacao}
								className="flex w-full items-center gap-2 rounded-md px-1 py-1 text-left text-[12px] font-semibold text-ink-strong hover:text-accent-500"
							>
								<span aria-hidden="true">+</span>
								<span>Criar um novo Marcador</span>
								<span
									aria-hidden="true"
									className="ml-1 inline-block h-1 w-4 rounded-full"
									style={{ backgroundColor: novaCor }}
								/>
							</button>
						)}
					</div>
				</section>
			) : null}
		</section>
	);
}
