import { Button } from "./Button";
import { Dialog } from "./Dialog";

export interface ConfirmDialogProps {
	open: boolean;
	title: string;
	/** O que será perdido — o texto que a pessoa lê antes de confirmar. */
	description?: string;
	confirmLabel: string;
	pending?: boolean;
	onConfirm: () => void;
	onClose: () => void;
}

/**
 * Caixa de confirmação das ações destrutivas.
 *
 * Usa o `Dialog` do design system: a pilha de diálogos já resolve o caso em
 * que a confirmação abre por cima da gaveta da tarefa ou do diálogo do evento.
 */
export function ConfirmDialog({
	open,
	title,
	description,
	confirmLabel,
	pending = false,
	onConfirm,
	onClose,
}: ConfirmDialogProps) {
	return (
		<Dialog
			open={open}
			title={title}
			description={description}
			onClose={onClose}
		>
			<div className="flex justify-end gap-2">
				<Button variant="outline" onClick={onClose}>
					Cancelar
				</Button>
				<Button variant="brand" disabled={pending} onClick={onConfirm}>
					{pending ? "Excluindo…" : confirmLabel}
				</Button>
			</div>
		</Dialog>
	);
}
