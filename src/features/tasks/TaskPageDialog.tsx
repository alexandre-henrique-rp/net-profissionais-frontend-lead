import { type FormEvent, useEffect, useState } from "react";
import { Button } from "#/components/ui/Button";
import { Dialog } from "#/components/ui/Dialog";
import { Field, TextInput } from "#/components/ui/Field";
import { ApiError } from "#/lib/api";
import { useCreateTaskPage, useUpdateTaskPage } from "./api";

export interface TaskPageDialogProps {
	open: boolean;
	onClose: () => void;
	/** `rename` edita a página informada; `create` cria uma nova. */
	mode?: "create" | "rename";
	page?: { id: string; name: string } | null;
}

/**
 * Diálogo do `+` do menu "Tarefa" (criar) e do menu da página (renomear).
 *
 * A página entra — ou muda de nome — na lista do menu assim que o backend
 * confirma; o diálogo fecha e o erro, quando houver, fica no próprio diálogo.
 */
export function TaskPageDialog({
	open,
	onClose,
	mode = "create",
	page = null,
}: TaskPageDialogProps) {
	const create = useCreateTaskPage();
	const update = useUpdateTaskPage();
	const [name, setName] = useState("");
	const [failure, setFailure] = useState("");
	const renomeando = mode === "rename" && page !== null;

	useEffect(() => {
		if (!open) return;

		setName(page?.name ?? "");
		setFailure("");
	}, [open, page?.name]);

	function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();

		const nome = name.trim();

		if (nome.length < 2) {
			setFailure("Informe um nome com pelo menos 2 caracteres.");
			return;
		}

		setFailure("");

		const aoFalhar = (erro: unknown) =>
			setFailure(
				erro instanceof ApiError
					? erro.message
					: renomeando
						? "Não foi possível renomear a página."
						: "Não foi possível criar a página. Tente de novo.",
			);

		if (renomeando && page) {
			update.mutate(
				{ id: page.id, name: nome },
				{ onSuccess: () => onClose(), onError: aoFalhar },
			);

			return;
		}

		create.mutate(
			{ name: nome },
			{ onSuccess: () => onClose(), onError: aoFalhar },
		);
	}

	return (
		<Dialog
			open={open}
			title={renomeando ? "Renomear página" : "Nova página de tarefas"}
			description={
				renomeando
					? "O novo nome vale para todo mundo que vê esta página."
					: "A página aparece na lista do menu assim que é criada."
			}
			onClose={onClose}
		>
			<form onSubmit={submit} className="flex flex-col gap-4">
				<Field label="Nome da página">
					<TextInput
						value={name}
						onChange={(event) => setName(event.target.value)}
						placeholder="Ex.: Implantação"
						maxLength={80}
						autoFocus
					/>
				</Field>

				{failure ? (
					<p role="alert" className="text-xs font-semibold text-brand-600">
						{failure}
					</p>
				) : null}

				<div className="flex justify-end gap-2">
					<Button variant="outline" onClick={onClose}>
						Cancelar
					</Button>
					<Button type="submit" disabled={create.isPending || update.isPending}>
						{renomeando ? "Salvar nome" : "Criar página"}
					</Button>
				</div>
			</form>
		</Dialog>
	);
}
