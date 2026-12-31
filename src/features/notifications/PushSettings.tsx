/**
 * Seção "Notificações no aparelho" da página de notificações.
 *
 * É onde a pessoa registra (ou remove) este aparelho, testa o envio e vê o
 * resultado da última entrega — o diagnóstico que transforma "não chegou" em
 * causa visível.
 */

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Button } from "#/components/ui/Button";
import { Card } from "#/components/ui/Card";
import {
	canInstallApp,
	currentPushEndpoint,
	describePushSupport,
	formatPushActivationError,
	type PushDevice,
	preparePush,
	promptInstallApp,
	subscribePush,
	subscribePushState,
	unsubscribePush,
} from "#/lib/push";
import {
	pushDevicesQueryKey,
	usePushDevices,
	usePushServerStatus,
	useSendPushTest,
} from "./api";

const ROTULO_PLATAFORMA: Record<string, string> = {
	android: "Android",
	ios: "iPhone ou iPad",
	desktop: "Computador",
	unknown: "Aparelho",
};

/** Frase da última entrega de um aparelho. */
function textoDaEntrega(aparelho: PushDevice): string {
	const entrega = aparelho.last_delivery;

	if (!entrega) return "Ainda não recebeu aviso.";

	if (entrega.status === "SENT") {
		return `Último envio: entregue (${entrega.endpoint_host}).`;
	}

	const status = entrega.http_status ? ` (status ${entrega.http_status})` : "";
	const motivo = entrega.error_message ? ` — ${entrega.error_message}` : "";

	return `Último envio: falhou${status}${motivo}.`;
}

function mensagemDeErro(erro: unknown): string {
	if (erro instanceof Error) return erro.message;

	return "Não foi possível concluir. Tente de novo.";
}

export function PushSettings() {
	const client = useQueryClient();
	const servidor = usePushServerStatus();
	const aparelhos = usePushDevices();
	const testar = useSendPushTest();

	const [suporte] = useState(() => describePushSupport());
	const [preparando, setPreparando] = useState(true);
	const [preparado, setPreparado] = useState(false);
	const [endpointAtual, setEndpointAtual] = useState<string | null>(null);
	const [instalavel, setInstalavel] = useState(() => canInstallApp());
	const [ocupado, setOcupado] = useState(false);
	const [mensagem, setMensagem] = useState<string | null>(null);

	useEffect(() => {
		let ativo = true;

		// Chave e service worker ficam prontos **antes** do clique: o
		// `subscribe()` precisa rodar dentro do gesto.
		void preparePush().then((ok) => {
			if (!ativo) return;
			setPreparado(ok);
			setPreparando(false);
		});

		void currentPushEndpoint().then((endpoint) => {
			if (ativo) setEndpointAtual(endpoint);
		});

		const cancelar = subscribePushState(() => {
			setInstalavel(canInstallApp());
			void currentPushEndpoint().then((endpoint) => {
				if (ativo) setEndpointAtual(endpoint);
			});
		});

		return () => {
			ativo = false;
			cancelar();
		};
	}, []);

	async function recarregarAparelhos(): Promise<void> {
		await client.invalidateQueries({ queryKey: pushDevicesQueryKey() });
		setEndpointAtual(await currentPushEndpoint());
	}

	async function ativar(): Promise<void> {
		setOcupado(true);
		setMensagem(null);

		try {
			// Primeira coisa do clique: o `subscribe()` precisa do gesto vivo.
			await subscribePush();
			await recarregarAparelhos();
			setMensagem(
				"Aparelho registrado. Os avisos chegam mesmo com o app fechado.",
			);
		} catch (erro) {
			setMensagem(formatPushActivationError(erro));
		} finally {
			setOcupado(false);
		}
	}

	async function desativar(): Promise<void> {
		setOcupado(true);
		setMensagem(null);

		try {
			await unsubscribePush();
			await recarregarAparelhos();
			setMensagem("Aparelho removido.");
		} catch (erro) {
			setMensagem(mensagemDeErro(erro));
		} finally {
			setOcupado(false);
		}
	}

	async function enviarTeste(): Promise<void> {
		setOcupado(true);
		setMensagem(null);

		try {
			const resultados = await testar.mutateAsync();
			const falhas = resultados.filter((item) => item.status !== "SENT");
			const revogado = falhas.some(
				(item) => item.http_status === 404 || item.http_status === 410,
			);

			if (revogado) {
				// O servidor já descartou o aparelho: a seção passa a oferecer
				// "Ativar neste aparelho", que assina com um endpoint novo.
				await recarregarAparelhos();
				setMensagem(
					"Este aparelho perdeu a assinatura do serviço de push. Toque em “Ativar neste aparelho” para renovar.",
				);
			} else {
				setMensagem(
					falhas.length === 0
						? "Aviso de teste enviado. Confira o aparelho."
						: `Falha no envio: ${
								falhas[0].error_message ??
								`status ${falhas[0].http_status ?? "desconhecido"}`
							}`,
				);
			}
		} catch (erro) {
			setMensagem(mensagemDeErro(erro));
		} finally {
			setOcupado(false);
		}
	}

	async function instalar(): Promise<void> {
		const resultado = await promptInstallApp();

		setInstalavel(canInstallApp());

		if (resultado === "accepted") {
			setMensagem("App instalado.");
		}
	}

	const semChaveNoServidor =
		servidor.isSuccess && servidor.data.enabled === false;
	// O aparelho só conta como registrado quando o **servidor** conhece o
	// endpoint deste navegador: se o serviço de push revogou a assinatura
	// (404/410), o servidor descarta o aparelho e a seção volta a oferecer a
	// ativação — que assina de novo, com endpoint novo.
	const esteAparelhoRegistrado =
		endpointAtual !== null &&
		(aparelhos.data?.some((aparelho) => aparelho.endpoint === endpointAtual) ??
			false);

	return (
		<Card className="mt-6 p-4">
			<h2 className="text-[13px] font-bold text-ink-strong">
				Notificações no aparelho
			</h2>

			{semChaveNoServidor ? (
				<p className="mt-2 text-xs text-ink-muted">
					O envio de avisos para o aparelho não está configurado neste servidor.
					Avise o Administrador.
				</p>
			) : suporte.needsHomeScreenInstall ? (
				<p className="mt-2 text-xs text-ink-muted">
					No iPhone e no iPad o aviso só chega com o app na Tela de Início:
					toque em Compartilhar e depois em “Adicionar à Tela de Início”.
				</p>
			) : !suporte.supported ? (
				<p className="mt-2 text-xs text-ink-muted">
					Este navegador não oferece aviso no aparelho.
				</p>
			) : preparando ? (
				<p className="mt-2 text-xs text-ink-muted">
					Preparando o registro do aparelho…
				</p>
			) : !preparado ? (
				<p className="mt-2 text-xs text-ink-muted">
					Não foi possível preparar o registro do aparelho neste navegador.
				</p>
			) : (
				<>
					<p className="mt-2 text-xs text-ink-muted">
						{esteAparelhoRegistrado
							? "Este aparelho está registrado para receber os avisos."
							: "Registre este aparelho para receber os avisos mesmo com o app fechado."}
					</p>
					<div className="mt-3 flex flex-wrap gap-2">
						{esteAparelhoRegistrado ? (
							<>
								<Button
									size="sm"
									variant="outline"
									disabled={ocupado}
									onClick={() => void desativar()}
								>
									Desativar neste aparelho
								</Button>
								<Button
									size="sm"
									variant="outline"
									disabled={ocupado}
									onClick={() => void enviarTeste()}
								>
									Testar notificação
								</Button>
							</>
						) : (
							<Button
								size="sm"
								variant="brand"
								disabled={ocupado}
								onClick={() => void ativar()}
							>
								Ativar neste aparelho
							</Button>
						)}
					</div>
				</>
			)}

			{instalavel ? (
				<div className="mt-3">
					<Button size="sm" variant="outline" onClick={() => void instalar()}>
						Instalar app
					</Button>
				</div>
			) : !suporte.standalone && !suporte.needsHomeScreenInstall ? (
				<p className="mt-3 text-[11px] text-ink-muted">
					Se o navegador não oferecer o botão de instalar, use o menu dele: no
					Android e no computador, “Instalar app”.
				</p>
			) : null}

			{mensagem ? (
				<output
					aria-live="polite"
					className="mt-3 block text-xs font-semibold text-ink"
				>
					{mensagem}
				</output>
			) : null}

			{aparelhos.isSuccess && aparelhos.data.length > 0 ? (
				<ul className="mt-4 grid gap-2">
					{aparelhos.data.map((aparelho) => (
						<li
							key={aparelho.id}
							className="rounded-md border border-line px-3 py-2"
						>
							<p className="text-xs font-bold text-ink-strong">
								{ROTULO_PLATAFORMA[aparelho.platform] ??
									ROTULO_PLATAFORMA.unknown}
								{aparelho.endpoint === endpointAtual ? " · este aparelho" : ""}
							</p>
							<p className="mt-0.5 text-[11px] text-ink-muted">
								{textoDaEntrega(aparelho)}
							</p>
						</li>
					))}
				</ul>
			) : null}
		</Card>
	);
}
