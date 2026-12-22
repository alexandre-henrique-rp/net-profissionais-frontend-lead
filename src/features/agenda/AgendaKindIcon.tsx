import {
	AGENDA_KIND_LABELS,
	type AgendaKind,
	normalizeAgendaKind,
} from "./api";

/** Tamanho único dos ícones de tipo na agenda (14px). */
const TAMANHO_ICONE = 14;

/** SVG de cada tipo de agendamento (calendário, telefone, headset, sino). */
function KindSvg({ kind }: { kind: AgendaKind }) {
	if (kind === "CONTATO") {
		return (
			<svg
				aria-hidden="true"
				viewBox="0 0 16 16"
				width={TAMANHO_ICONE}
				height={TAMANHO_ICONE}
				fill="none"
				className="block size-full"
			>
				<path
					d="M3.2 2.8c.5-.5 1.3-.5 1.8 0l1.2 1.4c.4.5.4 1.2 0 1.7l-.6.7c.5 1 1.3 1.8 2.3 2.3l.7-.6c.5-.4 1.2-.4 1.7 0l1.4 1.2c.5.5.5 1.3 0 1.8l-.8.8c-.6.6-1.5.8-2.3.5-4-1.3-7.1-4.4-8.4-8.4-.3-.8-.1-1.7.5-2.3l.8-.8Z"
					stroke="currentColor"
					strokeWidth="1.5"
					strokeLinejoin="round"
				/>
			</svg>
		);
	}

	if (kind === "SUPORTE") {
		return (
			<svg
				aria-hidden="true"
				viewBox="0 0 16 16"
				width={TAMANHO_ICONE}
				height={TAMANHO_ICONE}
				fill="none"
				className="block size-full"
			>
				<path
					d="M3 8.5a5 5 0 0 1 10 0"
					stroke="currentColor"
					strokeWidth="1.5"
					strokeLinecap="round"
				/>
				<rect
					x="2.2"
					y="8"
					width="2.8"
					height="4.2"
					rx="1.2"
					stroke="currentColor"
					strokeWidth="1.3"
				/>
				<rect
					x="11"
					y="8"
					width="2.8"
					height="4.2"
					rx="1.2"
					stroke="currentColor"
					strokeWidth="1.3"
				/>
				<path
					d="M12.4 12.2c0 1-1 1.8-2.6 1.8"
					stroke="currentColor"
					strokeWidth="1.3"
					strokeLinecap="round"
				/>
			</svg>
		);
	}

	if (kind === "LEMBRETE") {
		return (
			<svg
				aria-hidden="true"
				viewBox="0 0 16 16"
				width={TAMANHO_ICONE}
				height={TAMANHO_ICONE}
				fill="none"
				className="block size-full"
			>
				<path
					d="M8 2.2a4 4 0 0 0-4 4v2.6l-1 1.7h10l-1-1.7V6.2a4 4 0 0 0-4-4Z"
					stroke="currentColor"
					strokeWidth="1.4"
					strokeLinejoin="round"
				/>
				<path
					d="M6.4 12.6a1.8 1.8 0 0 0 3.2 0"
					stroke="currentColor"
					strokeWidth="1.4"
					strokeLinecap="round"
				/>
			</svg>
		);
	}

	return (
		<svg
			aria-hidden="true"
			viewBox="0 0 16 16"
			width={TAMANHO_ICONE}
			height={TAMANHO_ICONE}
			fill="none"
			className="block size-full"
		>
			<rect
				x="2.2"
				y="3.4"
				width="11.6"
				height="10.2"
				rx="1.6"
				stroke="currentColor"
				strokeWidth="1.4"
			/>
			<path
				d="M2.2 6.6h11.6M5.2 2.2v2.4M10.8 2.2v2.4"
				stroke="currentColor"
				strokeWidth="1.4"
				strokeLinecap="round"
			/>
		</svg>
	);
}

export interface AgendaKindIconProps {
	kind?: string | null;
	className?: string;
}

/** Ícone do tipo do agendamento com rótulo acessível. */
export function AgendaKindIcon({ kind, className }: AgendaKindIconProps) {
	const efetivo = normalizeAgendaKind(kind);
	const rotulo = AGENDA_KIND_LABELS[efetivo];
	const classes = className?.trim() ?? "";

	return (
		<span
			role="img"
			aria-label={rotulo}
			title={rotulo}
			data-kind={efetivo}
			className={`inline-flex size-3.5 shrink-0 items-center justify-center ${classes}`}
			style={{ width: TAMANHO_ICONE, height: TAMANHO_ICONE }}
		>
			<KindSvg kind={efetivo} />
		</span>
	);
}
