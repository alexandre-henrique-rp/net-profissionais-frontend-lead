import { type CSSProperties, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** Duração total da animação de celebração High Five em milissegundos. */
export const CELEBRATION_DURATION_MS = 2400;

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
	{ cx: 198, cy: 132, size: 11, color: "#facc15", tx: "-48px", ty: "-56px" },
	{ cx: 214, cy: 126, size: 9, color: "#10b981", tx: "42px", ty: "-64px" },
	{ cx: 170, cy: 162, size: 8, color: "#eb3a42", tx: "-74px", ty: "-22px" },
	{ cx: 234, cy: 158, size: 10, color: "#6366f1", tx: "72px", ty: "-24px" },
	{ cx: 178, cy: 214, size: 8, color: "#facc15", tx: "-62px", ty: "34px" },
	{ cx: 226, cy: 212, size: 9, color: "#10b981", tx: "60px", ty: "32px" },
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
	const leftPalmGradId = `np-hf-left-${suffix}`;
	const rightPalmGradId = `np-hf-right-${suffix}`;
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
				<svg
					viewBox="0 0 400 400"
					className="aspect-square w-[min(86vw,390px)] overflow-visible drop-shadow-[0_14px_30px_rgba(15,23,42,0.18)]"
				>
					<title>Celebração de conclusão</title>
					<defs>
						<linearGradient
							id={leftPalmGradId}
							x1="0%"
							y1="0%"
							x2="100%"
							y2="100%"
						>
							<stop offset="0%" stopColor="#ff4d6d" />
							<stop offset="55%" stopColor="#eb3a42" />
							<stop offset="100%" stopColor="#d60037" />
						</linearGradient>

						<linearGradient
							id={rightPalmGradId}
							x1="100%"
							y1="0%"
							x2="0%"
							y2="100%"
						>
							<stop offset="0%" stopColor="#e879f9" stopOpacity="0.95" />
							<stop offset="55%" stopColor="#a855f7" stopOpacity="0.95" />
							<stop offset="100%" stopColor="#6366f1" stopOpacity="0.95" />
						</linearGradient>

						<radialGradient id={haloGradId} cx="50%" cy="50%" r="50%">
							<stop offset="0%" stopColor="#fef08a" stopOpacity="0.45" />
							<stop offset="55%" stopColor="#f59e0b" stopOpacity="0.22" />
							<stop offset="100%" stopColor="#10b981" stopOpacity="0" />
						</radialGradient>

						<radialGradient id={badgeGradId} cx="50%" cy="40%" r="60%">
							<stop offset="0%" stopColor="#ffffff" stopOpacity="0.96" />
							<stop offset="70%" stopColor="#f8fafc" stopOpacity="0.92" />
							<stop offset="100%" stopColor="#e2e8f0" stopOpacity="0.88" />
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

					{/* Camada 1: Halos/ondas concêntricas luminosas disparadas no impacto */}
					<g className="np-hf-rings">
						<ellipse
							cx="200"
							cy="178"
							rx="66"
							ry="88"
							fill={`url(#${haloGradId})`}
							className="np-hf-ring np-hf-ring-1"
						/>
						<ellipse
							cx="200"
							cy="178"
							rx="76"
							ry="98"
							fill="none"
							stroke="#facc15"
							strokeWidth="12"
							strokeOpacity="0.48"
							className="np-hf-ring np-hf-ring-2"
						/>
						<ellipse
							cx="200"
							cy="178"
							rx="96"
							ry="120"
							fill="none"
							stroke="#10b981"
							strokeWidth="7"
							strokeOpacity="0.34"
							className="np-hf-ring np-hf-ring-3"
						/>
					</g>

					{/* Camada 2: Faíscas sutis irradiando do ponto de impacto */}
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

					{/* Camada 3: Selo central revelado quando as mãos se abrem */}
					<g data-testid="high-five-badge" className="np-hf-badge">
						<circle
							cx="200"
							cy="192"
							r="58"
							fill={`url(#${badgeGradId})`}
							stroke="#e2e8f0"
							strokeWidth="2"
						/>
						{/* Check geométrico bicolor (remete ao "V" estilizado da referência) */}
						<path
							d="M 171 191 L 194 218"
							fill="none"
							stroke={`url(#${checkLeftGradId})`}
							strokeWidth="14"
							strokeLinecap="round"
							opacity="0.92"
						/>
						<path
							d="M 194 218 L 233 166"
							fill="none"
							stroke={`url(#${checkRightGradId})`}
							strokeWidth="14"
							strokeLinecap="round"
						/>
					</g>

					{/* Camada 4: Mão direita (atrás — tom índigo/violeta com pulseira dourada) */}
					<g data-testid="high-five-hand-right" className="np-hf-hand-right">
						{/* Manga traseira */}
						<path
							d="M 222 252 L 266 238 L 318 350 L 268 370 Z"
							fill="#4f46e5"
							opacity="0.92"
						/>
						{/* Dobra clara do punho */}
						<path
							d="M 218 248 L 268 232 L 274 246 L 224 262 Z"
							fill="#e0e7ff"
						/>
						{/* Antebraço / pulso */}
						<path
							d="M 210 226 L 252 212 L 266 242 L 222 256 Z"
							fill={`url(#${rightPalmGradId})`}
						/>
						{/* Pulseira dourada fina */}
						<ellipse
							cx="236"
							cy="238"
							rx="24"
							ry="9"
							transform="rotate(-17 236 238)"
							fill="none"
							stroke="#facc15"
							strokeWidth="3.2"
						/>
						{/* Palma + 5 dedos estilizados */}
						<path
							d="M 194 222
								C 188 206, 186 190, 186 176
								L 172 166
								C 164 160, 166 150, 174 150
								C 180 150, 186 156, 190 162
								L 190 108
								C 190 100, 200 100, 200 108
								L 200 148
								L 204 94
								C 204 86, 215 86, 215 94
								L 213 146
								L 221 99
								C 222 91, 233 93, 231 101
								L 224 151
								L 237 118
								C 240 110, 250 114, 246 122
								L 234 166
								C 241 184, 244 202, 238 222
								C 230 232, 206 234, 194 222 Z"
							fill={`url(#${rightPalmGradId})`}
						/>
						{/* Linha sutil de palma */}
						<path
							d="M 204 176 C 214 182, 224 192, 228 206"
							fill="none"
							stroke="#ffffff"
							strokeWidth="2.2"
							strokeLinecap="round"
							opacity="0.35"
						/>
					</g>

					{/* Camada 5: Mão esquerda (frente — coral/vermelho vibrante com munhequeira índigo) */}
					<g data-testid="high-five-hand-left" className="np-hf-hand-left">
						{/* Manga escura */}
						<path d="M 134 242 L 180 256 L 136 370 L 86 350 Z" fill="#312e81" />
						{/* Munhequeira índigo limpa (sem logo de terceiros) */}
						<path
							d="M 142 222 L 188 236 L 178 264 L 132 250 Z"
							fill="#4f46e5"
						/>
						{/* Detalhe geométrico limpo da munhequeira */}
						<path
							d="M 148 242 L 160 248 L 176 236"
							fill="none"
							stroke="#f8fafc"
							strokeWidth="3.2"
							strokeLinecap="round"
							strokeLinejoin="round"
							opacity="0.92"
						/>
						{/* Palma + 5 dedos estilizados */}
						<path
							d="M 144 224
								C 138 204, 141 186, 148 168
								L 136 124
								C 132 116, 142 112, 145 120
								L 158 152
								L 151 103
								C 150 95, 161 93, 162 101
								L 169 148
								L 167 96
								C 167 88, 178 88, 178 96
								L 182 150
								L 186 110
								C 186 102, 196 102, 196 110
								L 196 164
								C 200 158, 206 152, 212 152
								C 220 152, 222 162, 214 168
								L 200 178
								C 200 192, 198 208, 190 226
								C 178 236, 154 234, 144 224 Z"
							fill={`url(#${leftPalmGradId})`}
						/>
						{/* Sombra orgânica interna da mão */}
						<path
							d="M 156 174 C 166 180, 176 192, 180 208"
							fill="none"
							stroke="#991b1b"
							strokeWidth="2.4"
							strokeLinecap="round"
							opacity="0.28"
						/>
						{/* Highlight lateral suave */}
						<path
							d="M 154 156 C 151 174, 151 190, 155 204"
							fill="none"
							stroke="#ffffff"
							strokeWidth="2.6"
							strokeLinecap="round"
							opacity="0.32"
						/>
					</g>
				</svg>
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
