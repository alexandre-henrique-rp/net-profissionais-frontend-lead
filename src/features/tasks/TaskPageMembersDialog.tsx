import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "#/components/ui/Button";
import { Dialog } from "#/components/ui/Dialog";
import { usersQueryOptions } from "#/features/users/api";
import { ApiError } from "#/lib/api";
import { useSession } from "#/lib/session";
import {
	useAddTaskPageMembers,
	useRemoveTaskPageMember,
	useTaskPageMembers,
} from "./api";

export interface TaskPageMembersDialogProps {
	pageId: string;
	open: boolean;
	onClose: () => void;
}

/**
 * Membros da página (Administrador).
 *
 * Lista todos os colaboradores ativos da corporação, exceto o próprio usuário
 * logado e quem já é membro desta página. Ao adicionar alguém que ainda não
 * tinha acesso ao módulo Tarefas, o backend libera esse acesso automaticamente.
 */
export function TaskPageMembersDialog({
	pageId,
	open,
	onClose,
}: TaskPageMembersDialogProps) {
	const session = useSession();
	const membros = useTaskPageMembers(pageId, open);
	const colaboradores = useQuery({
		...usersQueryOptions({ status: "ACTIVE", limit: 100 }),
		enabled: open,
	});
	const adicionar = useAddTaskPageMembers(pageId);
	const remover = useRemoveTaskPageMember(pageId);
	const [falha, setFalha] = useState("");

	const lista = membros.data ?? [];
	const idsMembros = new Set(lista.map((membro) => membro.user_id));
	const disponiveis = (colaboradores.data?.items ?? []).filter(
		(pessoa) =>
			pessoa.status === "ACTIVE" &&
			pessoa.id !== session.userId &&
			!idsMembros.has(pessoa.id),
	);

	function adicionarMembro(userId: string) {
		if (userId === "") return;

		setFalha("");
		adicionar.mutate([userId], {
			onError: (erro: unknown) =>
				setFalha(
					erro instanceof ApiError
						? erro.message
						: "Não foi possível adicionar a pessoa.",
				),
		});
	}

	function removerMembro(userId: string) {
		setFalha("");
		remover.mutate(userId, {
			onError: (erro: unknown) =>
				setFalha(
					erro instanceof ApiError
						? erro.message
						: "Não foi possível remover a pessoa.",
				),
		});
	}

	return (
		<Dialog
			open={open}
			title="Membros da página"
			description="Só quem está aqui abre o quadro desta página."
			onClose={onClose}
		>
			<div className="flex flex-col gap-4">
				{falha ? (
					<p role="alert" className="text-xs font-semibold text-brand-600">
						{falha}
					</p>
				) : null}

				{membros.isPending ? (
					<p className="text-sm text-ink-muted">Carregando membros…</p>
				) : null}
				{membros.isError ? (
					<p className="text-sm text-ink-muted">
						Não foi possível carregar os membros.
					</p>
				) : null}

				<ul className="flex flex-col gap-2">
					{lista.map((membro) => (
						<li
							key={membro.user_id}
							className="flex items-center justify-between gap-2 rounded-lg border border-line px-3 py-2"
						>
							<div className="min-w-0">
								<p className="truncate text-[13px] font-bold text-ink-strong">
									{membro.name}
								</p>
								<p className="truncate text-[11px] text-ink-muted">
									{membro.email}
								</p>
							</div>
							<Button
								variant="outline"
								size="sm"
								aria-label={`Remover ${membro.name} da página`}
								disabled={remover.isPending}
								onClick={() => removerMembro(membro.user_id)}
							>
								Remover
							</Button>
						</li>
					))}
					{membros.isSuccess && lista.length === 0 ? (
						<li className="text-sm text-ink-muted">Nenhum membro ainda.</li>
					) : null}
				</ul>

				<div>
					<label className="block">
						<span className="mb-1.5 block text-[12px] font-bold text-ink-strong">
							Adicionar pessoa
						</span>
						<select
							aria-label="Adicionar pessoa"
							value=""
							disabled={adicionar.isPending || disponiveis.length === 0}
							onChange={(event) => adicionarMembro(event.target.value)}
							className="h-11 w-full rounded-md border border-line-strong bg-canvas px-3 text-[13px] font-semibold text-ink-strong disabled:cursor-not-allowed disabled:opacity-60"
						>
							<option value="">
								{disponiveis.length === 0
									? "Todos os colaboradores já estão na página"
									: "Escolha quem tem acesso…"}
							</option>
							{disponiveis.map((pessoa) => (
								<option key={pessoa.id} value={pessoa.id}>
									{pessoa.name} — {pessoa.email}
								</option>
							))}
						</select>
					</label>
				</div>
			</div>
		</Dialog>
	);
}
