import { type ReactNode, useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";

export interface DialogProps {
	open: boolean;
	title: string;
	description?: string;
	onClose: () => void;
	children: ReactNode;
	className?: string;
	/** Ação opcional no cabeçalho, ao lado do botão de fechar. */
	headerAction?: ReactNode;
}

/**
 * Pilha dos diálogos abertos, do mais antigo ao mais recente.
 *
 * Ela resolve o problema do **diálogo aninhado**: a gaveta do lead é um
 * `Dialog` e, dentro dela, abrem-se outros (`Editar dados`, `Novo evento`,
 * `Nova tarefa`). Sem a pilha, cada diálogo achava que era o único e
 * devolvia o foco para si mesmo — o campo do diálogo de cima ficava
 * **bloqueado**, porque o clique no input era desfeito na hora.
 *
 * Com a pilha: só o diálogo do topo prende o foco e trata o `Esc`, e um
 * diálogo de baixo **não rouba** o foco quando o foco está num diálogo que
 * está acima dele.
 */
const pilhaDeDialogos: HTMLElement[] = [];

/** O painel do diálogo está no topo da pilha (é o que está à frente). */
function estaNoTopo(panel: HTMLElement): boolean {
	return pilhaDeDialogos[pilhaDeDialogos.length - 1] === panel;
}

/**
 * O foco foi para um diálogo que está **acima** deste na pilha.
 *
 * Nesse caso o diálogo de baixo não deve reagir: quem manda no foco é o
 * de cima.
 */
function focoEmDialogoAcima(panel: HTMLElement, alvo: Node): boolean {
	const indice = pilhaDeDialogos.indexOf(panel);

	if (indice < 0) return false;

	return pilhaDeDialogos
		.slice(indice + 1)
		.some((acima) => acima.contains(alvo));
}

export function Dialog({
	open,
	title,
	description,
	onClose,
	children,
	className = "",
	headerAction,
}: DialogProps) {
	const titleId = useId();
	const descriptionId = useId();
	const panelRef = useRef<HTMLDivElement>(null);
	const onCloseRef = useRef(onClose);
	onCloseRef.current = onClose;

	useEffect(() => {
		if (!open) return;

		const panel = panelRef.current;
		const previouslyFocused = document.activeElement as HTMLElement | null;
		const previousOverflow = document.body.style.overflow;
		document.body.style.overflow = "hidden";

		// O diálogo entra na pilha: enquanto ele estiver no topo, é quem manda
		// no foco e no `Esc`.
		if (panel) pilhaDeDialogos.push(panel);

		const focusable = panel?.querySelector<HTMLElement>(
			'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
		);
		(focusable ?? panel)?.focus();

		function onKeyDown(event: KeyboardEvent) {
			// Só o diálogo do topo responde: senão o `Esc` fecharia a gaveta e
			// o modal de cima junto.
			if (!panel || !estaNoTopo(panel)) return;

			if (event.key === "Escape") {
				event.stopPropagation();
				onCloseRef.current();
				return;
			}

			if (event.key !== "Tab" || !panelRef.current) return;
			const items = Array.from(
				panelRef.current.querySelectorAll<HTMLElement>(
					'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
				),
			);
			if (items.length === 0) {
				event.preventDefault();
				panelRef.current.focus();
				return;
			}
			const first = items[0];
			const last = items[items.length - 1];
			if (event.shiftKey && document.activeElement === first) {
				event.preventDefault();
				last.focus();
			} else if (!event.shiftKey && document.activeElement === last) {
				event.preventDefault();
				first.focus();
			}
		}

		function onFocusIn(event: FocusEvent) {
			if (
				!panelRef.current ||
				!(event.target instanceof Node) ||
				panelRef.current.contains(event.target)
			) {
				return;
			}

			// O foco está num diálogo **acima** (aninhado): quem manda nele é
			// o de cima, não este. Sem esta guarda o input do diálogo de cima
			// perdia o foco no clique e ficava impossível de digitar.
			if (panel && focoEmDialogoAcima(panel, event.target)) return;

			panelRef.current
				.querySelector<HTMLElement>(
					'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
				)
				?.focus();
		}

		document.addEventListener("keydown", onKeyDown);
		document.addEventListener("focusin", onFocusIn);
		return () => {
			document.removeEventListener("keydown", onKeyDown);
			document.removeEventListener("focusin", onFocusIn);
			document.body.style.overflow = previousOverflow;
			// Sai da pilha **antes** de devolver o foco: assim o diálogo de
			// baixo reconhece o foco como sendo dentro dele.
			if (panel) {
				const indice = pilhaDeDialogos.indexOf(panel);
				if (indice >= 0) pilhaDeDialogos.splice(indice, 1);
			}
			previouslyFocused?.focus();
		};
	}, [open]);

	if (!open) return null;

	return createPortal(
		<div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 dark:bg-black/70">
			<div
				ref={panelRef}
				role="dialog"
				aria-modal="true"
				aria-labelledby={titleId}
				aria-describedby={description ? descriptionId : undefined}
				tabIndex={-1}
				className={`max-h-[min(90vh,820px)] w-full max-w-[560px] overflow-y-auto rounded-lg border border-line bg-surface shadow-xl outline-none ${className}`}
			>
				<header className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
					<div>
						<h2 id={titleId} className="text-base font-bold text-ink-strong">
							{title}
						</h2>
						{description ? (
							<p id={descriptionId} className="mt-1 text-sm text-ink-muted">
								{description}
							</p>
						) : null}
					</div>
					<div className="flex shrink-0 items-center gap-2">
						{headerAction}
						<button
							type="button"
							aria-label="Fechar"
							onClick={onClose}
							className="rounded-sm px-2 py-1 text-lg leading-none text-ink-muted hover:bg-canvas focus-visible:outline-2 focus-visible:outline-accent-500"
						>
							×
						</button>
					</div>
				</header>
				<div className="p-5">{children}</div>
			</div>
		</div>,
		document.body,
	);
}
