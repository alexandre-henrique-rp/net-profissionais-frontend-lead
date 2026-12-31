/**
 * Cliente de tempo real (ADR-008).
 *
 * Transporte: **SSE** (`GET /events`) autenticado pelo cookie `np_session` —
 * o `EventSource` do browser não manda header customizado, então a sessão é o
 * único canal possível.
 *
 * Quando o fluxo cai, o cliente **não fica mudo**: ele avisa que a
 * atualização ao vivo está pausada e passa a invalidar as consultas a cada
 * 30 s, que é o caminho alternativo (AC-289). A tela continua carregando
 * dados — só a atualização instantânea é que para.
 */

import { useEffect, useState } from "react";
import { API_BASE_URL } from "./api";
import { queryClient } from "./query-client";

/** Estado da conexão de tempo real. */
export type RealtimeStatus = "conectando" | "ao-vivo" | "alternativo";

/** Tipos de evento que o backend publica. */
export const REALTIME_EVENT_TYPES = [
	"notification",
	"agenda.changed",
	"pipeline.changed",
	"lead.task.changed",
	"tasks.changed",
] as const;

export type RealtimeEventType = (typeof REALTIME_EVENT_TYPES)[number];

/** Recebe o payload do evento. */
export type RealtimeHandler = (payload: unknown) => void;

/** Intervalo do caminho alternativo (30 s). */
const INTERVALO_ALTERNATIVO = 30_000;

/** Espera máxima entre tentativas de reconexão. */
const ESPERA_MAXIMA = 30_000;

const handlers = new Map<string, Set<RealtimeHandler>>();
const statusHandlers = new Set<(status: RealtimeStatus) => void>();

let fonte: EventSource | undefined;
let status: RealtimeStatus = "conectando";
let tentativas = 0;
let timerReconexao: ReturnType<typeof setTimeout> | undefined;
let timerAlternativo: ReturnType<typeof setInterval> | undefined;
let iniciado = false;

function definirStatus(novo: RealtimeStatus): void {
	if (status === novo) return;

	status = novo;

	for (const handler of statusHandlers) {
		handler(novo);
	}
}

/** Entrega o payload para quem assinou o tipo do evento. */
function entregar(tipo: string, payload: unknown): void {
	const assinantes = handlers.get(tipo);

	if (!assinantes) return;

	for (const handler of assinantes) {
		handler(payload);
	}
}

/** Inicia o caminho alternativo: revalida as consultas da tela. */
function iniciarAlternativo(): void {
	if (timerAlternativo) return;

	timerAlternativo = setInterval(() => {
		void queryClient.invalidateQueries();
	}, INTERVALO_ALTERNATIVO);
}

function pararAlternativo(): void {
	if (!timerAlternativo) return;

	clearInterval(timerAlternativo);
	timerAlternativo = undefined;
}

function conectar(): void {
	if (!iniciado || typeof EventSource === "undefined") return;

	if (timerReconexao) {
		clearTimeout(timerReconexao);
		timerReconexao = undefined;
	}

	fonte?.close();
	fonte = new EventSource(`${API_BASE_URL}/events`, { withCredentials: true });

	fonte.onopen = () => {
		const estavaAlternativo = status === "alternativo";
		tentativas = 0;
		definirStatus("ao-vivo");
		pararAlternativo();
		if (estavaAlternativo) {
			void queryClient.invalidateQueries({ queryKey: ["notifications"] });
		}
	};

	fonte.onerror = () => {
		// O `EventSource` reconecta sozinho, mas com a espera padrão do
		// browser. Fechar e refazer dá controle do backoff.
		fonte?.close();
		fonte = undefined;

		if (!iniciado) return;

		definirStatus("alternativo");
		iniciarAlternativo();

		if (timerReconexao) {
			clearTimeout(timerReconexao);
		}
		const espera = Math.min(1000 * 2 ** tentativas, ESPERA_MAXIMA);
		tentativas += 1;

		timerReconexao = setTimeout(() => {
			timerReconexao = undefined;
			conectar();
		}, espera);
	};

	for (const tipo of REALTIME_EVENT_TYPES) {
		fonte.addEventListener(tipo, (evento) => {
			const mensagem = evento as MessageEvent<string>;

			try {
				entregar(tipo, JSON.parse(mensagem.data));
			} catch {
				// Payload malformado não pode derrubar o resto do fluxo.
			}
		});
	}
}

function aoVoltarParaPrimeiroPlano(): void {
	if (!iniciado || typeof document === "undefined") return;
	if (document.visibilityState !== "visible") return;

	const fechada =
		!fonte ||
		(typeof EventSource !== "undefined" &&
			fonte.readyState === EventSource.CLOSED);

	if (fechada) {
		tentativas = 0;
		conectar();
		void queryClient.invalidateQueries({ queryKey: ["notifications"] });
	}

	// Revalida agenda e tarefas ao retornar de assistentes (Siri/Ok Google/Cortana).
	void queryClient.invalidateQueries({ queryKey: ["agenda"] });
	void queryClient.invalidateQueries({ queryKey: ["tasks"] });
}

function aoVoltarRede(): void {
	if (!iniciado) return;
	const fechada =
		!fonte ||
		(typeof EventSource !== "undefined" &&
			fonte.readyState === EventSource.CLOSED);
	if (fechada) {
		tentativas = 0;
		conectar();
	}
}

/**
 * Liga o tempo real.
 *
 * É idempotente: chamar de novo não abre um segundo fluxo.
 */
export function startRealtime(): void {
	if (iniciado || typeof window === "undefined") return;

	iniciado = true;
	conectar();
	document.addEventListener("visibilitychange", aoVoltarParaPrimeiroPlano);
	window.addEventListener("online", aoVoltarRede);
}

/** Desliga o tempo real (ao sair da aplicação). */
export function stopRealtime(): void {
	iniciado = false;

	if (typeof window !== "undefined") {
		document.removeEventListener("visibilitychange", aoVoltarParaPrimeiroPlano);
		window.removeEventListener("online", aoVoltarRede);
	}

	if (timerReconexao) {
		clearTimeout(timerReconexao);
		timerReconexao = undefined;
	}

	pararAlternativo();

	fonte?.close();
	fonte = undefined;
	definirStatus("conectando");
}

/** Assina os eventos de um tipo. Devolve a função para cancelar. */
export function subscribeRealtime(
	tipo: RealtimeEventType,
	handler: RealtimeHandler,
): () => void {
	const assinantes = handlers.get(tipo) ?? new Set<RealtimeHandler>();

	assinantes.add(handler);
	handlers.set(tipo, assinantes);

	return () => {
		assinantes.delete(handler);
	};
}

/** Assina as mudanças de status da conexão. */
export function subscribeRealtimeStatus(
	handler: (status: RealtimeStatus) => void,
): () => void {
	statusHandlers.add(handler);

	return () => {
		statusHandlers.delete(handler);
	};
}

/** Estado atual da conexão (para fora do React). */
export function realtimeStatus(): RealtimeStatus {
	return status;
}

/**
 * Hook de estado da conexão de tempo real.
 *
 * O texto do chip é do wireframe: "Atualização ao vivo pausada" — o usuário
 * precisa saber que a tela não está mais instantânea (AC-289).
 */
export function useRealtimeStatus(): RealtimeStatus {
	const [atual, setAtual] = useState<RealtimeStatus>(status);

	useEffect(() => {
		return subscribeRealtimeStatus(setAtual);
	}, []);

	return atual;
}
