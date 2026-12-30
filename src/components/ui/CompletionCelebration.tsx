import { type CSSProperties, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** Duração total da animação de celebração High Five em milissegundos. */
export const CELEBRATION_DURATION_MS = 2400;

const HAND_LEFT_SRC = "/celebration/hand-left.webp";
const HAND_RIGHT_SRC = "/celebration/hand-right.webp";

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

/** Dispara a animação global de celebração (High Five flutuante sem moldura). */
export function triggerCompletionCelebration(): void {
	for (const listener of listeners) {
		listener();
	}
}

interface ActiveCelebration {
	id: number;
}

const IMPACT_SPARKS = [
	{ cx: 196, cy: 120, size: 12, color: "#facc15", tx: "-58px", ty: "-66px" },
	{ cx: 214, cy: 118, size: 10, color: "#10b981", tx: "52px", ty: "-72px" },
	{ cx: 164, cy: 158, size: 9, color: "#eb3a42", tx: "-86px", ty: "-28px" },
	{ cx: 240, cy: 154, size: 11, color: "#6366f1", tx: "84px", ty: "-30px" },
	{ cx: 170, cy: 212, size: 9, color: "#a855f7", tx: "-74px", ty: "38px" },
	{ cx: 234, cy: 210, size: 10, color: "#10b981", tx: "72px", ty: "36px" },
	{ cx: 200, cy: 96, size: 8, color: "#ff5c77", tx: "0px", ty: "-78px" },
	{ cx: 200, cy: 238, size: 8, color: "#facc15", tx: "4px", ty: "68px" },
] as const;

function starPoints(cx: number, cy: number, outer: number): string {
	const inner = outer * 0.34;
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
	const suffix = `${rawId.replace(/:/g, "")}-${instanceKey}`;
	const haloGradId = `np-hf-halo-${suffix}`;
	const badgeGradId = `np-hf-badge-${suffix}`;
	const checkLeftGradId = `np-hf-chk-l-${suffix}`;
	const checkRightGradId = `np-hf-chk-r-${suffix}`;

	return (
		<div
			data-testid="completion-celebration"
			aria-hidden="true"
			className="pointer-events-none fixed inset-0 z-[120] overflow-hidden"
		>
			{/* Movimento completo (desativado automaticamente em prefers-reduced-motion) */}
			<div className="np-celebration-motion absolute inset-0 flex items-center justify-center">
				{/* Blur bem leve no fundo para destacar a celebração sem criar moldura */}
				<div
					data-testid="high-five-backdrop"
					className="np-hf-backdrop absolute inset-0 bg-slate-950/[0.06] backdrop-blur-[2.5px] dark:bg-black/20"
				/>

				{/* Palco proporcional à viewport (celular até monitor grande) */}
				<div className="relative aspect-square w-[min(90vw,72dvh,640px)]">
					{/* Camadas vetoriais: ondas concêntricas, faíscas e selo central revelado */}
					<svg
						viewBox="0 0 400 400"
						className="absolute inset-0 size-full overflow-visible"
					>
						<title>Celebração de conclusão</title>
						<defs>
							<radialGradient id={haloGradId} cx="50%" cy="50%" r="50%">
								<stop offset="0%" stopColor="#fef08a" stopOpacity="0.48" />
								<stop offset="55%" stopColor="#f59e0b" stopOpacity="0.22" />
								<stop offset="100%" stopColor="#10b981" stopOpacity="0" />
							</radialGradient>

							<radialGradient id={badgeGradId} cx="50%" cy="38%" r="62%">
								<stop offset="0%" stopColor="#ffffff" stopOpacity="0.97" />
								<stop offset="72%" stopColor="#f8fafc" stopOpacity="0.94" />
								<stop offset="100%" stopColor="#e2e8f0" stopOpacity="0.9" />
							</radialGradient>

							<linearGradient
								id={checkLeftGradId}
								x1="0%"
								y1="0%"
								x2="100%"
								y2="100%"
							>
								<stop offset="0%" stopColor="#ff4d6d" />
								<stop offset="100%" stopColor="#eb3a42" />
							</linearGradient>

							<linearGradient
								id={checkRightGradId}
								x1="0%"
								y1="100%"
								x2="100%"
								y2="0%"
							>
								<stop offset="0%" stopColor="#059669" />
								<stop offset="100%" stopColor="#10b981" />
							</linearGradient>
						</defs>

						{/* Halos/ondas concêntricas luminosas disparadas no impacto */}
						<g className="np-hf-rings">
							<ellipse
								cx="200"
								cy="184"
								rx="72"
								ry="94"
								fill={`url(#${haloGradId})`}
								className="np-hf-ring np-hf-ring-1"
							/>
							<ellipse
								cx="200"
								cy="184"
								rx="84"
								ry="108"
								fill="none"
								stroke="#facc15"
								strokeWidth="12"
								strokeOpacity="0.46"
								className="np-hf-ring np-hf-ring-2"
							/>
							<ellipse
								cx="200"
								cy="184"
								rx="108"
								ry="132"
								fill="none"
								stroke="#10b981"
								strokeWidth="7"
								strokeOpacity="0.34"
								className="np-hf-ring np-hf-ring-3"
							/>
						</g>

						{/* Faíscas sutis irradiando do ponto de impacto */}
						<g>
							{IMPACT_SPARKS.map((spark) => (
								<polygon
									key={`${spark.cx}-${spark.cy}`}
									points={starPoints(spark.cx, spark.cy, spark.size)}
									fill={spark.color}
									className="np-hf-spark"
									style={
										{
											"--tx": spark.tx,
											"--ty": spark.ty,
										} as CSSProperties
									}
								/>
							))}
						</g>

						{/* Selo central revelado quando as mãos se abrem */}
						<g data-testid="high-five-badge" className="np-hf-badge">
							<circle
								cx="200"
								cy="196"
								r="62"
								fill={`url(#${badgeGradId})`}
								stroke="#e2e8f0"
								strokeWidth="2.5"
								style={{
									filter: "drop-shadow(0 12px 24px rgba(15, 23, 42, 0.16))",
								}}
							/>
							<path
								d="M 169 195 L 193 224"
								fill="none"
								stroke={`url(#${checkLeftGradId})`}
								strokeWidth="15"
								strokeLinecap="round"
								opacity="0.94"
							/>
							<path
								d="M 193 224 L 236 168"
								fill="none"
								stroke={`url(#${checkRightGradId})`}
								strokeWidth="15"
								strokeLinecap="round"
							/>
						</g>
					</svg>

					{/* Mão direita (atrás — lilás/índigo com pulseira dourada) */}
					<img
						src={HAND_RIGHT_SRC}
						alt=""
						decoding="sync"
						loading="eager"
						data-testid="high-five-hand-right"
						className="np-hf-hand-right pointer-events-none absolute left-1/2 top-1/2 h-[74%] w-auto max-w-none select-none object-contain drop-shadow-[0_14px_26px_rgba(15,23,42,0.22)]"
					/>

					{/* Mão esquerda (frente — coral/vermelho com munhequeira índigo) */}
					<img
						src={HAND_LEFT_SRC}
						alt=""
						decoding="sync"
						loading="eager"
						data-testid="high-five-hand-left"
						className="np-hf-hand-left pointer-events-none absolute left-1/2 top-1/2 h-[74%] w-auto max-w-none select-none object-contain drop-shadow-[0_16px_28px_rgba(15,23,42,0.25)]"
					/>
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
 * mesmo se o modal do agendamento ou painel da tarefa fechar logo após concluir.
 */
export function CompletionCelebrationHost() {
	const [items, setItems] = useState<ActiveCelebration[]>([]);
	const nextIdRef = useRef(1);
	const timersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(
		new Map(),
	);

	// Pré-carrega os WebPs transparentes para a primeira celebração não piscar.
	useEffect(() => {
		if (typeof Image === "undefined") return;
		const left = new Image();
		left.src = HAND_LEFT_SRC;
		const right = new Image();
		right.src = HAND_RIGHT_SRC;
	}, []);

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
		items.map((item) => (
			<CelebrationOverlay key={item.id} instanceKey={item.id} />
		)),
		document.body,
	);
}
