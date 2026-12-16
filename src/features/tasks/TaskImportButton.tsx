import { useNavigate } from "@tanstack/react-router";
import { type ReactNode, useRef, useState } from "react";
import { Button, type ButtonProps } from "#/components/ui/Button";
import { useToast } from "#/components/ui/Toast";
import { ApiError, apiFetch } from "#/lib/api";
import { useSession } from "#/lib/session";

/** Resumo que o backend devolve depois de importar o CSV. */
export interface TaskImportSummary {
	page_id: string;
	page_name: string;
	columns: number;
	tasks: number;
	subtasks: number;
	comments: number;
	skipped: { line: number; reason: string }[];
}

export type TaskImportButtonProps = Omit<
	ButtonProps,
	"onClick" | "type" | "children"
> & {
	children?: ReactNode;
};

/**
 * Botão "Importar CSV": escolhe o arquivo, manda para o backend e leva a
 * pessoa para a página criada com o resumo no aviso.
 *
 * Só o Administrador vê o botão — mesma regra de criar página. Fica na
 * sidebar (ao lado de "Nova página") e na tela de nenhuma página.
 */
export function TaskImportButton({
	children = "Importar CSV",
	className = "",
	disabled,
	...rest
}: TaskImportButtonProps) {
	const session = useSession();
	const navigate = useNavigate();
	const toast = useToast();
	const inputRef = useRef<HTMLInputElement>(null);
	const [enviando, setEnviando] = useState(false);

	const isAdmin = session?.operationalRole === "ADMIN";

	async function enviar(arquivo: File) {
		setEnviando(true);

		try {
			const dados = new FormData();
			dados.append("file", arquivo);

			const resumo = await apiFetch<TaskImportSummary>("/tasks/import", {
				method: "POST",
				body: dados,
			});

			const ignoradas =
				resumo.skipped.length > 0
					? ` ${resumo.skipped.length} linha(s) ignorada(s).`
					: "";

			toast.show({
				message: `Página "${resumo.page_name}" criada com ${resumo.tasks} tarefa(s) e ${resumo.columns} coluna(s).${ignoradas}`,
			});

			await navigate({
				to: "/tarefas/$pageId",
				params: { pageId: resumo.page_id },
				search: { view: "quadro" },
			});
		} catch (erro) {
			toast.show({
				message:
					erro instanceof ApiError
						? erro.message
						: "Não foi possível importar o arquivo.",
			});
		} finally {
			setEnviando(false);

			// Limpa o campo para a mesma pessoa poder reenviar o mesmo arquivo.
			if (inputRef.current) {
				inputRef.current.value = "";
			}
		}
	}

	if (!isAdmin) return null;

	return (
		<>
			<Button
				{...rest}
				type="button"
				variant="ghost"
				className={className}
				disabled={enviando || disabled}
				onClick={() => inputRef.current?.click()}
			>
				{enviando ? "Importando…" : children}
			</Button>
			<input
				ref={inputRef}
				type="file"
				accept=".csv,text/csv"
				aria-label="Selecionar arquivo CSV"
				className="hidden"
				onChange={(evento) => {
					const arquivo = evento.target.files?.[0];
					if (arquivo) void enviar(arquivo);
				}}
			/>
		</>
	);
}
