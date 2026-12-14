/**
 * Comunicado do Administrador para o time.
 *
 * Vira notificação no sino e aviso no aparelho de cada pessoa ativa da
 * corporação. O formulário só é oferecido para Administrador — a tela pública
 * de quem não é não mostra nada, e o backend recusa com 403 se alguém chamar
 * a rota direto.
 */

import { useState } from "react";
import { Button } from "#/components/ui/Button";
import { Dialog } from "#/components/ui/Dialog";
import { Field, TextInput } from "#/components/ui/Field";
import { useBroadcastNotification } from "./api";

export interface BroadcastDialogProps {
	open: boolean;
	onClose: () => void;
}

export function BroadcastDialog({ open, onClose }: BroadcastDialogProps) {
	const [titulo, setTitulo] = useState("");
	const [mensagem, setMensagem] = useState("");
	const [retorno, setRetorno] = useState<string | null>(null);
	const enviar = useBroadcastNotification();

	async function submeter(evento: React.FormEvent): Promise<void> {
		evento.preventDefault();
		setRetorno(null);

		try {
			const resultado = await enviar.mutateAsync({
				title: titulo,
				body: mensagem,
			});

			setRetorno(`Comunicado enviado para ${resultado.created} pessoa(s).`);
			setTitulo("");
			setMensagem("");
		} catch (erro) {
			setRetorno(
				erro instanceof Error
					? erro.message
					: "Não foi possível enviar o comunicado.",
			);
		}
	}

	return (
		<Dialog
			open={open}
			title="Comunicado para o time"
			description="Todo mundo ativo na corporação recebe no sino e no aparelho."
			onClose={onClose}
		>
			<form className="grid gap-3" onSubmit={(evento) => void submeter(evento)}>
				<Field label="Título">
					<TextInput
						value={titulo}
						maxLength={120}
						required
						onChange={(evento) => setTitulo(evento.target.value)}
					/>
				</Field>

				<Field label="Mensagem">
					<textarea
						value={mensagem}
						maxLength={500}
						required
						rows={4}
						onChange={(evento) => setMensagem(evento.target.value)}
						className="w-full rounded-md border border-line-strong bg-canvas px-4 py-3 text-[13px] font-semibold text-ink-strong outline-none transition-colors placeholder:font-normal placeholder:text-ink-muted focus:border-accent-500"
					/>
				</Field>

				{retorno ? (
					<output
						aria-live="polite"
						className="block text-xs font-semibold text-ink"
					>
						{retorno}
					</output>
				) : null}

				<Button type="submit" disabled={enviar.isPending}>
					Enviar para o time
				</Button>
			</form>
		</Dialog>
	);
}
