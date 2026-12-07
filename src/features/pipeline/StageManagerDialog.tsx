import { type FormEvent, useState } from "react";
import { Button } from "#/components/ui/Button";
import { Dialog } from "#/components/ui/Dialog";
import { Field, TextInput } from "#/components/ui/Field";
import {
	errorMessage,
	type PipelineStageColumn,
	useCreatePatternStage,
	useCreateStage,
	useDeletePatternStage,
	useDeleteStage,
	useStages,
	useUpdatePatternStage,
	useUpdateStage,
} from "#/features/pipeline/api";

export interface StageManagerDialogProps {
	open: boolean;
	/** `personal` = colunas do vendedor; `pattern` = padrão da corporação. */
	mode: "personal" | "pattern";
	onClose: () => void;
}

/** Cores do padrão do design para as colunas novas. */
const CORES = [
	"#4f46e5",
	"#2563eb",
	"#0284c7",
	"#059669",
	"#d97706",
	"#eb3a42",
	"#7c3aed",
	"#64748b",
];

/**
 * Gerenciador de colunas do Kanban (`Tela 07-C` do Penpot).
 *
 * Duas variantes:
 * - **personal** — o vendedor cria, renomeia, reordena e exclui as colunas do
 *   próprio board. A coluna do padrão aparece marcada e **protegida**: ele não
 *   edita nem exclui coluna da corporação, só cria a sua ancorada nela.
 * - **pattern** — o Administrador define as colunas do padrão (com o código
 *   canônico que ancora as colunas pessoais dos vendedores).
 */
export function StageManagerDialog({
	open,
	mode,
	onClose,
}: StageManagerDialogProps) {
	const stages = useStages();
	const createStage = useCreateStage();
	const updateStage = useUpdateStage();
	const deleteStage = useDeleteStage();
	const createPattern = useCreatePatternStage();
	const updatePattern = useUpdatePatternStage();
	const deletePattern = useDeletePatternStage();

	const [name, setName] = useState("");
	const [color, setColor] = useState(CORES[0]);
	const [anchor, setAnchor] = useState("");
	const [code, setCode] = useState("");
	const [formError, setFormError] = useState<string | null>(null);

	const isPattern = mode === "pattern";
	const colunas = isPattern ? stages.data?.pattern : stages.data?.personal;
	const pattern = stages.data?.pattern ?? [];
	const pending =
		createStage.isPending ||
		updateStage.isPending ||
		deleteStage.isPending ||
		createPattern.isPending ||
		updatePattern.isPending ||
		deletePattern.isPending;

	function handleError(error: unknown) {
		setFormError(errorMessage(error));
	}

	function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setFormError(null);

		if (!name.trim()) {
			setFormError("Dê um nome para a coluna.");
			return;
		}

		if (isPattern) {
			createPattern.mutate(
				{
					name: name.trim(),
					code: code.trim().toUpperCase() || undefined,
					color_hex: color,
				},
				{
					onSuccess: () => {
						setName("");
						setCode("");
					},
					onError: handleError,
				},
			);

			return;
		}

		createStage.mutate(
			{
				name: name.trim(),
				color_hex: color,
				...(anchor ? { canonical_code: anchor } : {}),
			},
			{
				onSuccess: () => {
					setName("");
					setAnchor("");
				},
				onError: handleError,
			},
		);
	}

	function rename(coluna: PipelineStageColumn) {
		const novoNome = window.prompt("Nome da coluna", coluna.name);

		if (!novoNome || novoNome.trim() === "" || novoNome === coluna.name) {
			return;
		}

		if (isPattern) {
			updatePattern.mutate(
				{ id: coluna.id, name: novoNome.trim() },
				{ onError: handleError },
			);

			return;
		}

		updateStage.mutate(
			{ id: coluna.id, name: novoNome.trim() },
			{ onError: handleError },
		);
	}

	function remove(coluna: PipelineStageColumn) {
		if (
			!window.confirm(
				`Excluir a coluna "${coluna.name}"? A exclusão só acontece se ela estiver vazia.`,
			)
		) {
			return;
		}

		if (isPattern) {
			deletePattern.mutate(coluna.id, { onError: handleError });

			return;
		}

		deleteStage.mutate(coluna.id, { onError: handleError });
	}

	return (
		<Dialog
			open={open}
			title={isPattern ? "Padrão de colunas do funil" : "Minhas colunas"}
			description={
				isPattern
					? "Todo vendedor novo recebe estas colunas no próprio Kanban. Alterar o padrão não muda o board de quem já está ativo."
					: "As colunas do padrão são da corporação; as suas ficam só com você."
			}
			onClose={onClose}
			className="sm:!max-w-[640px]"
		>
			<div className="grid gap-4">
				{formError ? (
					<p
						role="alert"
						className="rounded-md border border-brand-500 bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-600"
					>
						{formError}
					</p>
				) : null}

				<ul className="grid gap-2">
					{(colunas ?? []).map((coluna) => (
						<li
							key={coluna.id}
							className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2.5"
						>
							<div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
								<span
									aria-hidden="true"
									className="size-2.5 shrink-0 rounded-sm"
									style={{ backgroundColor: coluna.color_hex }}
								/>
								<span className="min-w-0 truncate text-[13px] font-bold text-ink-strong">
									{coluna.name}
								</span>
								{coluna.canonical_code ? (
									<span className="rounded bg-accent-50 px-2 py-0.5 text-[10px] font-bold text-accent-500">
										{"padrão"}
									</span>
								) : (
									<span className="rounded bg-success-50 px-2 py-0.5 text-[10px] font-bold text-success-600">
										só minha
									</span>
								)}
								{isPattern ? (
									<span className="text-[10px] text-ink-muted">
										{coluna.code}
									</span>
								) : null}
							</div>
							<div className="flex shrink-0 items-center gap-1.5">
								<Button
									size="sm"
									variant="outline"
									onClick={() => rename(coluna)}
								>
									Editar
								</Button>
								<Button
									size="sm"
									variant="ghost"
									className="text-brand-600 hover:underline"
									disabled={pending}
									onClick={() => remove(coluna)}
								>
									Excluir
								</Button>
							</div>
						</li>
					))}
					{(colunas ?? []).length === 0 ? (
						<li className="rounded-lg border border-dashed border-line-strong p-4 text-[13px] text-ink-muted">
							{isPattern
								? "A corporação ainda não tem colunas no padrão."
								: "Você ainda não criou colunas. As do padrão continuam visíveis no seu Kanban."}
						</li>
					) : null}
				</ul>

				<form
					onSubmit={submit}
					className="grid gap-3 border-t border-line pt-4"
				>
					<Field
						label={isPattern ? "Nome da coluna do padrão" : "Nome da coluna"}
					>
						<TextInput
							value={name}
							onChange={(event) => setName(event.target.value)}
							placeholder={isPattern ? "Negociação" : "Minhas anotações"}
						/>
					</Field>

					{isPattern ? (
						<Field
							label="Código canônico"
							hint="Único por corporação. É ele que ancora as colunas dos vendedores."
						>
							<TextInput
								value={code}
								onChange={(event) => setCode(event.target.value)}
								placeholder="NEGOCIACAO"
							/>
						</Field>
					) : (
						<Field
							label="Ancorar em uma coluna do padrão"
							hint="Opcional: ancorar liga a sua coluna à etapa da corporação."
						>
							<select
								value={anchor}
								onChange={(event) => setAnchor(event.target.value)}
								className="h-11 w-full rounded-md border border-line-strong bg-canvas px-4 text-[13px] font-semibold text-ink-strong outline-none focus:border-accent-500"
							>
								<option value="">Sem âncora</option>
								{pattern.map((coluna) => (
									<option
										key={coluna.id}
										value={coluna.canonical_code ?? coluna.code}
									>
										{coluna.name}
									</option>
								))}
							</select>
						</Field>
					)}

					<div className="grid gap-2">
						<span className="block text-[12px] font-bold text-ink-strong">
							Cor
						</span>
						<div className="flex flex-wrap gap-2">
							{CORES.map((opcao) => (
								<button
									key={opcao}
									type="button"
									aria-label={`Cor ${opcao}`}
									aria-pressed={color === opcao}
									onClick={() => setColor(opcao)}
									className={`size-6 rounded-md border-2 transition-colors ${
										color === opcao ? "border-ink-strong" : "border-transparent"
									}`}
									style={{ backgroundColor: opcao }}
								/>
							))}
						</div>
					</div>

					<div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
						<Button type="button" variant="ghost" onClick={onClose}>
							Fechar
						</Button>
						<Button type="submit" disabled={pending}>
							{pending ? "Salvando…" : "+ Nova coluna"}
						</Button>
					</div>
				</form>
			</div>
		</Dialog>
	);
}
