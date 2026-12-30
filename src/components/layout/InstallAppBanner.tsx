import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
	pushDevicesQueryKey,
	usePushDevices,
} from "../../features/notifications/api";
import {
	canInstallApp,
	currentPushEndpoint,
	describePushSupport,
	preparePush,
	promptInstallApp,
	subscribePush,
	subscribePushState,
} from "../../lib/push";
import { Button } from "../ui/Button";

/** A pessoa já decidiu que não quer a oferta de instalação neste navegador. */
const CHAVE_DISPENSA = "np-install-banner-dismissed";

/**
 * A dispensa da oferta de instalação vale para os próximos acessos.
 *
 * A oferta de "Ativar avisos" continua independente: se o aparelho ainda não
 * estiver registrado, ela aparece mesmo com a instalação dispensada. Assim um
 * toque em "Agora não" não deixa a pessoa sem caminho para ativar os avisos.
 */
function dispensadoAntes(): boolean {
	try {
		return localStorage.getItem(CHAVE_DISPENSA) === "1";
	} catch {
		return false;
	}
}

/**
 * Faixa de instalação do app e de ativação dos avisos, no topo de qualquer
 * tela autenticada.
 *
 * Só existe dentro da área logada — e o manifesto (que torna o site
 * instalável) também só entra na página com sessão, então quem não entrou na
 * conta não tem nem esta faixa nem o "Instalar app" do menu do navegador.
 *
 * Duas ações, cada uma só quando faz sentido:
 * - **Ativar avisos**: o navegador suporta push e este aparelho ainda não tem
 *   assinatura. O clique é o gesto que a permissão exige.
 * - **Instalar app**: o navegador ofereceu a instalação; quando não ofereceu
 *   (iPhone, ou navegador que só instala pelo menu), a faixa explica o caminho.
 */
export function InstallAppBanner() {
	const client = useQueryClient();
	const aparelhos = usePushDevices();
	const [suporte, setSuporte] = useState(() => describePushSupport());
	const [disponivel, setDisponivel] = useState(() => canInstallApp());
	const [endpoint, setEndpoint] = useState<string | null>(null);
	const [carregando, setCarregando] = useState(true);
	const [preparado, setPreparado] = useState(false);
	const [ocupado, setOcupado] = useState(false);
	const [mensagem, setMensagem] = useState<string | null>(null);
	const [dispensadoInstalacao, setDispensadoInstalacao] =
		useState(dispensadoAntes);

	useEffect(() => {
		let ativo = true;

		// Chave e service worker ficam prontos antes do clique: o `subscribe()`
		// precisa do gesto vivo.
		void preparePush().then((ok) => {
			if (ativo) setPreparado(ok);
		});

		void currentPushEndpoint().then((atual) => {
			if (!ativo) return;
			setEndpoint(atual);
			setCarregando(false);
		});

		const cancelar = subscribePushState(() => {
			setDisponivel(canInstallApp());
			setSuporte(describePushSupport());
			void currentPushEndpoint().then((atual) => {
				if (ativo) setEndpoint(atual);
			});
		});

		return () => {
			ativo = false;
			cancelar();
		};
	}, []);

	// O aparelho conta como registrado quando o **servidor** conhece o endpoint
	// deste navegador. Se o serviço de push revogou a assinatura (404/410), o
	// servidor descarta o aparelho e a faixa volta a oferecer a ativação.
	const registradoNoServidor =
		endpoint !== null &&
		(aparelhos.data?.some((aparelho) => aparelho.endpoint === endpoint) ??
			false);

	// Só oferece o clique manual com a permissão ainda em `default`. Se já foi
	// concedida, `syncPushSubscription()` registra sozinho; se foi negada, o
	// botão não tem como funcionar.
	const precisaAtivarAvisos =
		suporte.supported &&
		suporte.permission === "default" &&
		!carregando &&
		!aparelhos.isPending &&
		!aparelhos.isError &&
		!registradoNoServidor;
	const precisaInstalar = !suporte.standalone && !dispensadoInstalacao;

	if (!precisaAtivarAvisos && !precisaInstalar && !mensagem) {
		return null;
	}

	function dispensarInstalacao(): void {
		setDispensadoInstalacao(true);

		try {
			localStorage.setItem(CHAVE_DISPENSA, "1");
		} catch {
			// Sem armazenamento local a faixa volta ao recarregar — tudo bem.
		}
	}

	async function ativarAvisos(): Promise<void> {
		setOcupado(true);
		setMensagem(null);

		try {
			// Primeira coisa do clique: o `subscribe()` precisa do gesto vivo.
			await subscribePush();
			await client.invalidateQueries({ queryKey: pushDevicesQueryKey() });
			setEndpoint(await currentPushEndpoint());
			setMensagem(
				"Aparelho registrado. Os avisos chegam mesmo com o app fechado.",
			);
			// Com o aparelho registrado, a faixa inteira já cumpriu seu papel.
			dispensarInstalacao();
		} catch (erro) {
			setMensagem(
				erro instanceof Error
					? `Não foi possível ativar: ${erro.name ? `${erro.name} — ` : ""}${erro.message}`
					: "Não foi possível ativar os avisos neste aparelho.",
			);
		} finally {
			setSuporte(describePushSupport());
			setOcupado(false);
		}
	}

	async function instalar(): Promise<void> {
		const resultado = await promptInstallApp();

		setDisponivel(canInstallApp());

		if (resultado === "accepted") {
			dispensarInstalacao();
		}
	}

	return (
		<section
			aria-label="Instalar aplicativo e ativar avisos"
			className="mb-3 grid shrink-0 gap-2 rounded-xl border border-line bg-surface px-3 py-2"
		>
			{precisaAtivarAvisos ? (
				<div className="flex flex-wrap items-center justify-between gap-3">
					<p className="text-xs text-ink-muted">
						{preparado
							? "Ative os avisos neste aparelho para ser avisado de reunião e tarefa mesmo com o app fechado."
							: "Não foi possível preparar o registro de avisos neste navegador. Recarregue a página e tente de novo."}
					</p>
					<Button
						size="sm"
						variant="brand"
						disabled={ocupado || !preparado}
						onClick={() => void ativarAvisos()}
					>
						Ativar avisos
					</Button>
				</div>
			) : null}

			{precisaInstalar ? (
				<div className="flex flex-wrap items-center justify-between gap-3">
					<p className="text-xs text-ink-muted">
						{disponivel
							? "Instale o sistema na tela inicial: abre sem a barra do navegador e recebe os avisos."
							: suporte.ios
								? "Para instalar no iPhone: toque em Compartilhar e depois em “Adicionar à Tela de Início”."
								: "Para instalar: abra o menu do navegador e escolha “Instalar app”."}
					</p>
					<div className="flex flex-wrap gap-2">
						{disponivel ? (
							<Button
								size="sm"
								variant="outline"
								onClick={() => void instalar()}
							>
								Instalar app
							</Button>
						) : null}
						<Button size="sm" variant="ghost" onClick={dispensarInstalacao}>
							Agora não
						</Button>
					</div>
				</div>
			) : null}

			{mensagem ? (
				<div className="flex items-start justify-between gap-2">
					<output
						aria-live="polite"
						className="block min-w-0 flex-1 text-xs font-semibold text-ink"
					>
						{mensagem}
					</output>
					<button
						type="button"
						aria-label="Fechar aviso"
						onClick={() => setMensagem(null)}
						className="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-sm leading-none text-ink-muted transition-colors hover:bg-canvas hover:text-ink-strong focus-visible:outline-2 focus-visible:outline-accent-500"
					>
						×
					</button>
				</div>
			) : null}
		</section>
	);
}
