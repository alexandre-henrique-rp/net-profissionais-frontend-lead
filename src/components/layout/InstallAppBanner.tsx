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

/** A pessoa já disse que não quer ver a faixa nesta sessão. */
const CHAVE_DISPENSA = "np-install-banner-dismissed";

/**
 * A dispensa vale só para a sessão atual.
 *
 * Guardar para sempre faria a faixa sumir de vez depois de um toque acidental
 * — e a pessoa ficaria sem caminho para instalar ou ativar os avisos. Com
 * `sessionStorage`, a faixa volta no próximo acesso.
 */
function dispensadoAntes(): boolean {
	try {
		return sessionStorage.getItem(CHAVE_DISPENSA) === "1";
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
	const [suporte] = useState(() => describePushSupport());
	const [disponivel, setDisponivel] = useState(() => canInstallApp());
	const [endpoint, setEndpoint] = useState<string | null>(null);
	const [carregando, setCarregando] = useState(true);
	const [preparado, setPreparado] = useState(false);
	const [ocupado, setOcupado] = useState(false);
	const [mensagem, setMensagem] = useState<string | null>(null);
	const [dispensado, setDispensado] = useState(dispensadoAntes);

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

	const precisaAtivarAvisos =
		suporte.supported && !carregando && !registradoNoServidor;
	const precisaInstalar = !suporte.standalone;

	if (dispensado || (!precisaAtivarAvisos && !precisaInstalar)) {
		return null;
	}

	function dispensar(): void {
		setDispensado(true);

		try {
			sessionStorage.setItem(CHAVE_DISPENSA, "1");
		} catch {
			// Sem armazenamento de sessão a faixa volta ao recarregar — tudo bem.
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
		} catch (erro) {
			setMensagem(
				erro instanceof Error
					? `Não foi possível ativar: ${erro.name ? `${erro.name} — ` : ""}${erro.message}`
					: "Não foi possível ativar os avisos neste aparelho.",
			);
		} finally {
			setOcupado(false);
		}
	}

	async function instalar(): Promise<void> {
		const resultado = await promptInstallApp();

		setDisponivel(canInstallApp());

		if (resultado === "accepted") {
			dispensar();
		}
	}

	return (
		<section
			aria-label="Instalar aplicativo e ativar avisos"
			className="mb-3 grid gap-2 rounded-xl border border-line bg-surface px-3 py-2"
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
						<Button size="sm" variant="ghost" onClick={dispensar}>
							Agora não
						</Button>
					</div>
				</div>
			) : null}

			{mensagem ? (
				<output
					aria-live="polite"
					className="block text-xs font-semibold text-ink"
				>
					{mensagem}
				</output>
			) : null}
		</section>
	);
}
