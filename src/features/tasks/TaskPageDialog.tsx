import { type FormEvent, useEffect, useState } from "react";
import { Button } from "#/components/ui/Button";
import { Dialog } from "#/components/ui/Dialog";
import { Field, TextInput } from "#/components/ui/Field";
import { ApiError } from "#/lib/api";
import { useCreateTaskPage } from "./api";

export interface TaskPageDialogProps {
	open: boolean;
	onClose: () => void;
}

/**
 * Diálogo do `+` do menu "Tarefa": cria uma página de tarefas (Administrador).
 *
 * A página entra na lista do menu assim que o backend confirma; o diálogo
 * fecha e o erro, quando houver, fica no próprio diálogo.
 */
export function TaskPageDialog({ open, onClose }: TaskPageDialogProps) {
	const create = useCreateTaskPage();
	const [name, setName] = useState("");
	const [failure, setFailure] = useState("");

	useEffect(() => {
		if (!open) return;

		setName("");
		setFailure("");
	}, [open]);

	function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();

		const nome = name.trim();

		if (nome.length < 2) {
			setFailure("Informe um nome com pelo menos 2 caracteres.");
			return;
		}

		setFailure("");
		create.mutate(
			{ name: nome },
			{
				onSuccess: () => onClose(),
				onError: (error: unknown) =>
					setFailure(
						error instanceof ApiError
							? error.message
							: "Não foi possível criar a página. Tente de novo.",
					),
			},
		);
	}

	return (
		<Dialog
			open={open}
			title="Nova página de tarefas"
			description="A página aparece na lista do menu assim que é criada."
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
					<Button type="submit" disabled={create.isPending}>
						{create.isPending ? "Criando…" : "Criar página"}
					</Button>
				</div>
			</form>
		</Dialog>
	);
}
