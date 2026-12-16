import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "#/components/ui/Button";
import { Dialog } from "#/components/ui/Dialog";
import { usersQueryOptions } from "#/features/users/api";
import { ApiError } from "#/lib/api";
import {
	useAddTaskPageMembers,
	useRemoveTaskPageMember,
	useTaskAccessList,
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
 * Pode entrar quem é pessoa ativa da corporação **e** tem acesso ao módulo
 * Tarefas — o Administrador tem acesso implícito e por isso entra na lista
 * mesmo sem linha em `TaskAccess`. É a mesma regra que o backend aplica ao
 * adicionar: sem ela, a lista ficaria vazia numa corporação onde só o
 * Administrador ainda não concedeu acesso a ninguém.
 */
export function TaskPageMembersDialog({
	pageId,
	open,
	onClose,
}: TaskPageMembersDialogProps) {
	const membros = useTaskPageMembers(pageId, open);
	const acesso = useTaskAccessList(open);
	const colaboradores = useQuery({
		...usersQueryOptions({ status: "ACTIVE", limit: 100 }),
		enabled: open,
	});
	const adicionar = useAddTaskPageMembers(pageId);
	const remover = useRemoveTaskPageMember(pageId);
	const [selecionado, setSelecionado] = useState("");
	const [falha, setFalha] = useState("");

	const lista = membros.data ?? [];
	const idsMembros = new Set(lista.map((membro) => membro.user_id));
	const idsComAcesso = new Set(
		(acesso.data ?? []).map((pessoa) => pessoa.user_id),
	);
	const disponiveis = (colaboradores.data?.items ?? []).filter(
		(pessoa) =>
			(pessoa.operationalRole === "ADMIN" || idsComAcesso.has(pessoa.id)) &&
			!idsMembros.has(pessoa.id),
	);

	function adicionarMembro() {
		if (selecionado === "") return;

		setFalha("");
		adicionar.mutate([selecionado], {
			onSuccess: () => setSelecionado(""),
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

				<div className="flex items-end gap-2">
					<label className="min-w-0 flex-1">
						<span className="mb-1.5 block text-[12px] font-bold text-ink-strong">
							Adicionar pessoa
						</span>
						<select
							aria-label="Adicionar pessoa"
							value={selecionado}
							onChange={(event) => setSelecionado(event.target.value)}
							className="h-11 w-full rounded-md border border-line-strong bg-canvas px-3 text-[13px] font-semibold text-ink-strong"
						>
							<option value="">Escolha quem tem acesso…</option>
							{disponiveis.map((pessoa) => (
								<option key={pessoa.id} value={pessoa.id}>
									{pessoa.name} — {pessoa.email}
								</option>
							))}
						</select>
					</label>
					<Button
						onClick={adicionarMembro}
						disabled={selecionado === "" || adicionar.isPending}
					>
						Adicionar
					</Button>
				</div>
			</div>
		</Dialog>
	);
}
