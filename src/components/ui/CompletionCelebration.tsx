import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** Duração total da animação de celebração em milissegundos. */
export const CELEBRATION_DURATION_MS = 1450;

type CelebrationListener = () => void;

const listeners = new Set<CelebrationListener>();

/** Inscreve um listener para ser avisado quando uma conclusão é celebrada. */
export function subscribeCompletionCelebration(
	listener: CelebrationListener,
): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

/** Dispara a animação global de celebração (Foguete NP + rastro da marca). */
export function triggerCompletionCelebration(): void {
	for (const listener of listeners) {
		listener();
	}
}

interface ActiveCelebration {
	id: number;
}

const SPARKLES = [
	{ x: 140, y: 500, size: 16, color: "#10b981", delay: "120ms" },
	{ x: 220, y: 455, size: 12, color: "#facc15", delay: "180ms" },
	{ x: 315, y: 410, size: 18, color: "#2563eb", delay: "260ms" },
	{ x: 390, y: 345, size: 13, color: "#eb3a42", delay: "330ms" },
	{ x: 475, y: 320, size: 20, color: "#4f46e5", delay: "390ms" },
	{ x: 545, y: 245, size: 14, color: "#10b981", delay: "460ms" },
	{ x: 635, y: 225, size: 18, color: "#facc15", delay: "530ms" },
	{ x: 715, y: 155, size: 15, color: "#eb3a42", delay: "600ms" },
	{ x: 805, y: 128, size: 19, color: "#2563eb", delay: "670ms" },
	{ x: 890, y: 78, size: 14, color: "#10b981", delay: "740ms" },
] as const;

function starPoints(cx: number, cy: number, outer: number): string {
	const inner = outer * 0.36;
	const pts: string[] = [];
	for (let i = 0; i < 8; i += 1) {
		const angle = (Math.PI / 4) * i - Math.PI / 2;
		const r = i % 2 === 0 ? outer : inner;
		pts.push(
			`${(cx + Math.cos(angle) * r).toFixed(1)},${(cy + Math.sin(angle) * r).toFixed(1)}`,
		);
	}
	return pts.join(" ");
}

function CelebrationOverlay({ instanceKey }: { instanceKey: number }) {
	const rawId = useId();
	const gradId = `np-trail-${rawId.replace(/:/g, "")}-${instanceKey}`;
	const softGradId = `np-trail-soft-${rawId.replace(/:/g, "")}-${instanceKey}`;

	return (
		<div
			data-testid="completion-celebration"
			aria-hidden="true"
			className="pointer-events-none fixed inset-0 z-[120] overflow-hidden"
		>
			{/* Movimento completo (desativado automaticamente em prefers-reduced-motion) */}
			<div className="np-celebration-motion absolute inset-0">
				{/* Brilho sutil de conquista */}
				<div
					className="np-celebration-flash absolute inset-x-0 top-0 h-24"
					style={{
						background:
							"linear-gradient(180deg, rgba(16,185,129,0.2) 0%, rgba(79,70,229,0.12) 45%, rgba(37,99,235,0) 100%)",
					}}
				/>

				{/* Rastro curvo em degradê com as cores da NetProfissionais + partículas */}
				<svg
					viewBox="0 0 1000 600"
					preserveAspectRatio="none"
					className="absolute inset-0 size-full"
				>
					<title>Celebração de agendamento concluído</title>
					<defs>
						<linearGradient id={gradId} x1="0%" y1="100%" x2="100%" y2="0%">
							<stop offset="0%" stopColor="#10b981" />
							<stop offset="28%" stopColor="#2563eb" />
							<stop offset="52%" stopColor="#4f46e5" />
							<stop offset="76%" stopColor="#eb3a42" />
							<stop offset="100%" stopColor="#facc15" />
						</linearGradient>
						<linearGradient id={softGradId} x1="0%" y1="100%" x2="100%" y2="0%">
							<stop offset="0%" stopColor="#10b981" stopOpacity="0.35" />
							<stop offset="50%" stopColor="#4f46e5" stopOpacity="0.28" />
							<stop offset="100%" stopColor="#facc15" stopOpacity="0.35" />
						</linearGradient>
					</defs>

					<path
						d="M -60 590 C 210 470, 520 300, 1080 -50"
						fill="none"
						stroke={`url(#${softGradId})`}
						strokeWidth="34"
						strokeLinecap="round"
						className="np-celebration-trail"
					/>
					<path
						d="M -60 590 C 210 470, 520 300, 1080 -50"
						fill="none"
						stroke={`url(#${gradId})`}
						strokeWidth="14"
						strokeLinecap="round"
						className="np-celebration-trail"
					/>

					{SPARKLES.map((sparkle) => (
						<polygon
							key={`${sparkle.x}-${sparkle.y}`}
							points={starPoints(sparkle.x, sparkle.y, sparkle.size)}
							fill={sparkle.color}
							className="np-celebration-sparkle"
							style={{ animationDelay: sparkle.delay }}
						/>
					))}
				</svg>

				{/* Foguete NetProfissionais (NP + selo verde de concluído + chama em camadas) */}
				<div className="np-celebration-rocket absolute left-0 top-0 -ml-14 -mt-14 size-28 drop-shadow-xl sm:-ml-16 sm:-mt-16 sm:size-32">
					<svg viewBox="0 0 120 120" className="size-full">
						<title>Foguete NetProfissionais</title>
						{/* Chama animada em camadas */}
						<g className="np-celebration-flame">
							<path
								d="M47 84 C47 100, 54 112, 60 118 C66 112, 73 100, 73 84 Z"
								fill="#eb3a42"
							/>
							<path
								d="M52 84 C52 96, 56 105, 60 110 C64 105, 68 96, 68 84 Z"
								fill="#facc15"
							/>
							<path
								d="M56 84 C56 91, 58 96, 60 99 C62 96, 64 91, 64 84 Z"
								fill="#10b981"
							/>
						</g>

						{/* Aletas laterais no vermelho da marca */}
						<path d="M36 62 L20 82 L41 78 Z" fill="#d60037" />
						<path d="M84 62 L100 82 L79 78 Z" fill="#d60037" />

						{/* Fuselagem clara com contorno índigo sutil */}
						<path
							d="M60 12 C42 28, 36 52, 38 78 L82 78 C84 52, 78 28, 60 12 Z"
							fill="#f8fafc"
							stroke="#4f46e5"
							strokeWidth="3"
							strokeLinejoin="round"
						/>

						{/* Bico da marca */}
						<path
							d="M60 12 C51 20, 45 30, 43 38 L77 38 C75 30, 69 20, 60 12 Z"
							fill="#eb3a42"
						/>

						{/* Base do propulsor */}
						<rect x="44" y="76" width="32" height="9" rx="3" fill="#0f172a" />

						{/* Janela índigo com check verde de conclusão */}
						<circle
							cx="60"
							cy="56"
							r="13"
							fill="#4f46e5"
							stroke="#c7d2fe"
							strokeWidth="3"
						/>
						<path
							d="M54 56.5 L58.2 60.5 L66.5 52"
							fill="none"
							stroke="#10b981"
							strokeWidth="3.2"
							strokeLinecap="round"
							strokeLinejoin="round"
						/>

						{/* Brilho lateral da fuselagem */}
						<path
							d="M46 46 C45 55, 45 63, 46 70"
							fill="none"
							stroke="#ffffff"
							strokeWidth="3"
							strokeLinecap="round"
							opacity="0.85"
						/>
					</svg>
				</div>
			</div>

			{/* Alternativa discreta quando prefers-reduced-motion está ativo */}
			<div className="np-celebration-reduced absolute inset-0 items-center justify-center">
				<span className="inline-flex size-16 items-center justify-center rounded-full bg-success-600 text-white shadow-lg ring-4 ring-white/80">
					<svg viewBox="0 0 24 24" fill="none" className="size-9">
						<title>Concluído</title>
						<path
							d="M5 12.5 9.5 17 19 7.5"
							stroke="currentColor"
							strokeWidth="3"
							strokeLinecap="round"
							strokeLinejoin="round"
						/>
					</svg>
				</span>
			</div>
		</div>
	);
}

/**
 * Host global da celebração de conclusão.
 *
 * Renderiza via portal em `document.body` para continuar rodando com fluidez
 * mesmo se o modal do agendamento for fechado logo após concluir.
 */
export function CompletionCelebrationHost() {
	const [items, setItems] = useState<ActiveCelebration[]>([]);
	const nextIdRef = useRef(1);
	const timersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(
		new Map(),
	);

	useEffect(() => {
		const timers = timersRef.current;
		const unsubscribe = subscribeCompletionCelebration(() => {
			const id = nextIdRef.current++;
			setItems((prev) => [...prev, { id }]);

			const timer = setTimeout(() => {
				timers.delete(id);
				setItems((prev) => prev.filter((item) => item.id !== id));
			}, CELEBRATION_DURATION_MS);

			timers.set(id, timer);
		});

		return () => {
			unsubscribe();
			for (const timer of timers.values()) {
				clearTimeout(timer);
			}
			timers.clear();
		};
	}, []);

	if (items.length === 0 || typeof document === "undefined") {
		return null;
	}

	return createPortal(
		<>
			{items.map((item) => (
				<CelebrationOverlay key={item.id} instanceKey={item.id} />
			))}
		</>,
		document.body,
	);
}
