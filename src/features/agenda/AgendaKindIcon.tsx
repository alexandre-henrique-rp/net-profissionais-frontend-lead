import {
	AGENDA_KIND_LABELS,
	type AgendaKind,
	normalizeAgendaKind,
} from "./api";

/** Tamanho padrão dos ícones de tipo na agenda (18px). */
const TAMANHO_ICONE = 18;

/** SVG redesenhado de cada tipo de agendamento (calendário, telefone, headset, sino). */
function KindSvg({ kind, size }: { kind: AgendaKind; size: number }) {
	if (kind === "CONTATO") {
		return (
			<svg
				aria-hidden="true"
				viewBox="0 0 24 24"
				width={size}
				height={size}
				fill="none"
				className="block size-full"
			>
				<path
					d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.9.34 1.78.66 2.63a2 2 0 0 1-.45 2.11L8.09 9.7a16 16 0 0 0 6.2 6.2l1.24-1.23a2 2 0 0 1 2.11-.45c.85.32 1.73.54 2.63.66A2 2 0 0 1 22 16.92Z"
					stroke="currentColor"
					strokeWidth="1.85"
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</svg>
		);
	}

	if (kind === "SUPORTE") {
		return (
			<svg
				aria-hidden="true"
				viewBox="0 0 24 24"
				width={size}
				height={size}
				fill="none"
				className="block size-full"
			>
				<path
					d="M3 13v-1a9 9 0 0 1 18 0v1"
					stroke="currentColor"
					strokeWidth="1.85"
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					d="M21 15a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-2a2 2 0 0 1 2-2h3v4ZM3 15a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-2a2 2 0 0 0-2-2H3v4Z"
					stroke="currentColor"
					strokeWidth="1.85"
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					d="M19 17v1a4 4 0 0 1-4 4h-3"
					stroke="currentColor"
					strokeWidth="1.85"
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</svg>
		);
	}

	if (kind === "LEMBRETE") {
		return (
			<svg
				aria-hidden="true"
				viewBox="0 0 24 24"
				width={size}
				height={size}
				fill="none"
				className="block size-full"
			>
				<path
					d="M6 9a6 6 0 1 1 12 0c0 5.5 2 7 2 7H4s2-1.5 2-7Z"
					stroke="currentColor"
					strokeWidth="1.85"
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<path
					d="M10 19a2 2 0 0 0 4 0"
					stroke="currentColor"
					strokeWidth="1.85"
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</svg>
		);
	}

	return (
		<svg
			aria-hidden="true"
			viewBox="0 0 24 24"
			width={size}
			height={size}
			fill="none"
			className="block size-full"
		>
			<rect
				x="3"
				y="4"
				width="18"
				height="17"
				rx="3"
				stroke="currentColor"
				strokeWidth="1.85"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
			<path
				d="M3 9.5h18M8 2.5v3M16 2.5v3"
				stroke="currentColor"
				strokeWidth="1.85"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
			<circle cx="8.5" cy="14" r="1" fill="currentColor" />
			<circle cx="12" cy="14" r="1" fill="currentColor" />
			<circle cx="15.5" cy="14" r="1" fill="currentColor" />
		</svg>
	);
}

export interface AgendaKindIconProps {
	kind?: string | null;
	className?: string;
	size?: number;
}

/** Ícone do tipo do agendamento com rótulo acessível. */
export function AgendaKindIcon({
	kind,
	className,
	size = TAMANHO_ICONE,
}: AgendaKindIconProps) {
	const efetivo = normalizeAgendaKind(kind);
	const rotulo = AGENDA_KIND_LABELS[efetivo];
	const classes = className?.trim() ?? "";

	return (
		<span
			role="img"
			aria-label={rotulo}
			title={rotulo}
			data-kind={efetivo}
			className={`inline-flex shrink-0 items-center justify-center ${size === TAMANHO_ICONE ? "size-[18px]" : ""} ${classes}`}
			style={{ width: size, height: size }}
		>
			<KindSvg kind={efetivo} size={size} />
		</span>
	);
}
