import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "./Button";

export interface AppErrorBoundaryProps {
	children: ReactNode;
}

interface AppErrorBoundaryState {
	hasError: boolean;
}

/**
 * Error boundary global para impedir tela branca ou fechamento silencioso do
 * PWA/Web quando ocorre um erro inesperado de renderização.
 */
export class AppErrorBoundary extends Component<
	AppErrorBoundaryProps,
	AppErrorBoundaryState
> {
	state: AppErrorBoundaryState = { hasError: false };

	static getDerivedStateFromError(): AppErrorBoundaryState {
		return { hasError: true };
	}

	componentDidCatch(error: Error, info: ErrorInfo): void {
		console.error("[AppErrorBoundary]", error, info.componentStack);
	}

	private handleRetry = () => {
		this.setState({ hasError: false });
	};

	private handleReload = () => {
		window.location.reload();
	};

	render(): ReactNode {
		if (!this.state.hasError) {
			return this.props.children;
		}

		return (
			<div
				role="alert"
				className="flex min-h-dvh items-center justify-center bg-canvas p-6"
			>
				<div className="flex w-full max-w-md flex-col gap-3 rounded-2xl border border-line bg-surface p-6 text-center shadow-lg">
					<h1 className="text-lg font-bold text-ink-strong">
						Algo inesperado aconteceu
					</h1>
					<p className="text-sm text-ink-muted">
						Sua sessão continua ativa. Tente continuar ou recarregue a página.
					</p>
					<div className="mt-2 flex flex-wrap justify-center gap-2">
						<Button type="button" onClick={this.handleRetry}>
							Tentar novamente
						</Button>
						<Button type="button" variant="outline" onClick={this.handleReload}>
							Recarregar página
						</Button>
					</div>
				</div>
			</div>
		);
	}
}
