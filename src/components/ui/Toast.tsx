import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useRef,
	useState,
} from "react";

/** Tempo que o aviso com "Desfazer" fica na tela. */
export const TOAST_DEFAULT_MS = 8000;

export interface ToastAction {
	label: string;
	onClick: () => void;
}

export interface ToastInput {
	message: string;
	/** Ação opcional — o "Desfazer" da exclusão. */
	action?: ToastAction;
	durationMs?: number;
}

interface ToastItem extends ToastInput {
	id: number;
}

interface ToastContextValue {
	show: (toast: ToastInput) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

/** Um aviso: some sozinho no prazo, ou quando a pessoa clica em "Desfazer". */
function Toast({
	toast,
	onDismiss,
}: {
	toast: ToastItem;
	onDismiss: () => void;
}) {
	const { action, message } = toast;
	const prazo = toast.durationMs ?? TOAST_DEFAULT_MS;

	useEffect(() => {
		const id = window.setTimeout(onDismiss, prazo);

		return () => window.clearTimeout(id);
	}, [onDismiss, prazo]);

	return (
		<output
			aria-atomic="true"
			aria-live="polite"
			className="pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-lg border border-line bg-surface px-3 py-2 shadow-md"
		>
			<span className="min-w-0 flex-1 text-xs font-semibold text-ink-strong">
				{message}
			</span>
			{action ? (
				<button
					type="button"
					onClick={() => {
						action.onClick();
						onDismiss();
					}}
					className="shrink-0 text-xs font-bold text-brand-600 hover:underline"
				>
					{action.label}
				</button>
			) : null}
			<button
				type="button"
				aria-label="Fechar aviso"
				onClick={onDismiss}
				className="shrink-0 rounded-md px-1 text-xs text-ink-muted hover:bg-ink-soft hover:text-ink-strong"
			>
				✕
			</button>
		</output>
	);
}

/**
 * Aviso rápido no canto da tela, com ação opcional de "Desfazer".
 *
 * O projeto não tinha toast: as telas usavam um `<output>` fixo com `notice`.
 * Este é o mesmo elemento, com prazo e ação — é o que permite desfazer uma
 * exclusão por alguns segundos.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
	const [toasts, setToasts] = useState<ToastItem[]>([]);
	const proximoId = useRef(0);

	const dispensar = useCallback((id: number) => {
		setToasts((atuais) => atuais.filter((item) => item.id !== id));
	}, []);

	const show = useCallback((toast: ToastInput) => {
		proximoId.current += 1;
		const id = proximoId.current;

		setToasts((atuais) => [...atuais, { ...toast, id }]);
	}, []);

	return (
		<ToastContext.Provider value={{ show }}>
			{children}
			<div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-3 sm:inset-x-auto sm:right-6 sm:items-end sm:px-0">
				{toasts.map((toast) => (
					<Toast
						key={toast.id}
						toast={toast}
						onDismiss={() => dispensar(toast.id)}
					/>
				))}
			</div>
		</ToastContext.Provider>
	);
}

/** Dispara um aviso — precisa estar dentro de `ToastProvider`. */
export function useToast(): ToastContextValue {
	const contexto = useContext(ToastContext);

	if (!contexto) {
		throw new Error("useToast precisa estar dentro de ToastProvider.");
	}

	return contexto;
}
