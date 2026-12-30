import {
	type ReactNode,
	type TouchEvent,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";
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
	/**
	 * Formato responsivo: `modal` (bottom-sheet no mobile, centrado em sm+),
	 * `drawer` (gaveta lateral, tela cheia no mobile), `sheet` (lateral no
	 * desktop e folha de baixo no mobile) ou `bottom-sheet` (down-drawer com
	 * alça e gesto de arrastar para baixo no mobile; modal centrado em sm+).
	 */
	variant?: "modal" | "drawer" | "sheet" | "bottom-sheet";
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
	variant = "modal",
}: DialogProps) {
	const titleId = useId();
	const descriptionId = useId();
	const backdropRef = useRef<HTMLDivElement>(null);
	const panelRef = useRef<HTMLDivElement>(null);
	const pressedBackdropRef = useRef(false);
	const touchStartYRef = useRef<number | null>(null);
	const [dragOffsetY, setDragOffsetY] = useState(0);
	const onCloseRef = useRef(onClose);
	onCloseRef.current = onClose;

	useEffect(() => {
		if (!open) {
			touchStartYRef.current = null;
			setDragOffsetY(0);
		}
	}, [open]);

	const supportsSwipeClose = variant === "bottom-sheet" || variant === "sheet";

	function handleSheetTouchStart(event: TouchEvent<HTMLElement>) {
		if (!supportsSwipeClose || event.touches.length !== 1) return;
		touchStartYRef.current = event.touches[0].clientY;
	}

	function handleSheetTouchMove(event: TouchEvent<HTMLElement>) {
		if (!supportsSwipeClose || touchStartYRef.current === null) return;
		const delta = event.touches[0].clientY - touchStartYRef.current;
		if (delta > 0) {
			setDragOffsetY(delta);
		}
	}

	function handleSheetTouchEnd() {
		if (!supportsSwipeClose || touchStartYRef.current === null) return;
		const finalOffset = dragOffsetY;
		touchStartYRef.current = null;
		setDragOffsetY(0);
		if (finalOffset > 80) {
			onCloseRef.current();
		}
	}

	useEffect(() => {
		if (!open) return;

		const backdrop = backdropRef.current;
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

		function onBackdropMouseDown(event: MouseEvent) {
			pressedBackdropRef.current = event.target === backdrop;
		}

		function onBackdropClick(event: MouseEvent) {
			const shouldClose =
				pressedBackdropRef.current &&
				event.target === backdrop &&
				panel !== null &&
				estaNoTopo(panel);
			pressedBackdropRef.current = false;
			if (shouldClose) {
				onCloseRef.current();
			}
		}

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

		backdrop?.addEventListener("mousedown", onBackdropMouseDown);
		backdrop?.addEventListener("click", onBackdropClick);
		document.addEventListener("keydown", onKeyDown);
		document.addEventListener("focusin", onFocusIn);
		return () => {
			backdrop?.removeEventListener("mousedown", onBackdropMouseDown);
			backdrop?.removeEventListener("click", onBackdropClick);
			document.removeEventListener("keydown", onKeyDown);
			document.removeEventListener("focusin", onFocusIn);
			// Sai da pilha **antes** de devolver o foco: assim o diálogo de
			// baixo reconhece o foco como sendo dentro dele.
			if (panel) {
				const indice = pilhaDeDialogos.indexOf(panel);
				if (indice >= 0) pilhaDeDialogos.splice(indice, 1);
			}
			// Restaura o scroll do body apenas quando o último diálogo fecha,
			// evitando travar a tela após abrir/fechar diálogos em sequência.
			document.body.style.overflow =
				pilhaDeDialogos.length === 0 ? "" : previousOverflow;
			previouslyFocused?.focus();
		};
	}, [open]);

	if (!open) return null;

	const isDrawer = variant === "drawer";
	const isSheet = variant === "sheet";
	const isBottomSheet = variant === "bottom-sheet";

	return createPortal(
		<div
			ref={backdropRef}
			className={
				isDrawer
					? "fixed inset-0 z-50 flex items-stretch justify-end bg-slate-950/45 p-0 dark:bg-black/70"
					: isSheet
						? "fixed inset-0 z-50 flex items-end justify-end bg-slate-950/45 p-0 sm:items-stretch dark:bg-black/70"
						: "fixed inset-0 z-50 flex items-end justify-center bg-slate-950/45 p-0 sm:items-center sm:p-4 dark:bg-black/70"
			}
		>
			<div
				ref={panelRef}
				role="dialog"
				aria-modal="true"
				aria-labelledby={titleId}
				aria-describedby={description ? descriptionId : undefined}
				tabIndex={-1}
				data-variant={variant}
				style={
					dragOffsetY > 0
						? {
								transform: `translateY(${dragOffsetY}px)`,
								transition: "none",
							}
						: undefined
				}
				className={
					isDrawer
						? `flex h-dvh w-full max-w-none flex-col overflow-hidden rounded-none border-l border-line bg-surface shadow-2xl outline-none safe-pb sm:max-w-[520px] sm:pb-0 ${className}`
						: isSheet
							? `flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl border-t border-line bg-surface shadow-2xl outline-none safe-pb transition-transform sm:h-dvh sm:max-h-none sm:max-w-[520px] sm:rounded-none sm:border-t-0 sm:border-l sm:pb-0 ${className}`
							: isBottomSheet
								? `flex max-h-[92dvh] w-full max-w-full flex-col overflow-hidden rounded-t-3xl border border-line bg-surface shadow-2xl outline-none safe-pb transition-transform sm:max-h-[min(90dvh,820px)] sm:max-w-[560px] sm:rounded-xl sm:pb-0 ${className}`
								: `flex max-h-[92dvh] w-full max-w-full flex-col overflow-hidden rounded-t-2xl border border-line bg-surface shadow-xl outline-none safe-pb sm:max-h-[min(90dvh,820px)] sm:max-w-[560px] sm:rounded-xl sm:pb-0 ${className}`
				}
			>
				{supportsSwipeClose ? (
					<div
						data-testid="dialog-drag-handle"
						onTouchStart={handleSheetTouchStart}
						onTouchMove={handleSheetTouchMove}
						onTouchEnd={handleSheetTouchEnd}
						className="flex shrink-0 cursor-grab touch-none justify-center pt-2.5 pb-1 sm:hidden"
					>
						<span
							aria-hidden="true"
							className="h-1.5 w-12 rounded-full bg-line-strong"
						/>
					</div>
				) : null}
				<header
					onTouchStart={supportsSwipeClose ? handleSheetTouchStart : undefined}
					onTouchMove={supportsSwipeClose ? handleSheetTouchMove : undefined}
					onTouchEnd={supportsSwipeClose ? handleSheetTouchEnd : undefined}
					className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-4 py-3 sm:gap-4 sm:px-5 sm:py-4"
				>
					<div className="min-w-0 flex-1">
						<h2
							id={titleId}
							className="break-words text-base font-bold text-ink-strong"
						>
							{title}
						</h2>
						{description ? (
							<p
								id={descriptionId}
								className="mt-1 break-words text-sm text-ink-muted"
							>
								{description}
							</p>
						) : null}
					</div>
					<div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
						{headerAction}
						<button
							type="button"
							aria-label="Fechar"
							onClick={onClose}
							className="touch-target inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-ink-soft text-ink-strong transition-colors hover:bg-line focus-visible:outline-2 focus-visible:outline-accent-500 sm:size-9"
						>
							<svg
								aria-hidden="true"
								viewBox="0 0 24 24"
								fill="none"
								className="size-5"
							>
								<path
									d="M6 6l12 12M18 6 6 18"
									stroke="currentColor"
									strokeWidth="2.2"
									strokeLinecap="round"
								/>
							</svg>
						</button>
					</div>
				</header>
				<div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain p-4 sm:p-5">
					{children}
				</div>
			</div>
		</div>,
		document.body,
	);
}
