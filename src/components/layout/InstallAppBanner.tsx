import { useEffect, useState } from "react";
import {
	canInstallApp,
	describePushSupport,
	promptInstallApp,
	subscribePushState,
} from "../../lib/push";
import { Button } from "../ui/Button";

/** A pessoa já disse que não quer ver a faixa nesta sessão. */
const CHAVE_DISPENSA = "np-install-banner-dismissed";

/**
 * A dispensa vale só para a sessão atual.
 *
 * Guardar para sempre faria a faixa sumir de vez depois de um toque acidental
 * — e a pessoa ficaria sem caminho para instalar. Com `sessionStorage`, a
 * faixa volta no próximo acesso.
 */
function dispensadoAntes(): boolean {
	try {
		return sessionStorage.getItem(CHAVE_DISPENSA) === "1";
	} catch {
		return false;
	}
}

/**
 * Faixa de instalação do app, no topo de qualquer tela autenticada.
 *
 * Só existe dentro da área logada — e o manifesto (que torna o site
 * instalável) também só entra na página com sessão, então quem não entrou na
 * conta não tem nem esta faixa nem o "Instalar app" do menu do navegador.
 *
 * Quando o navegador oferece a instalação (`beforeinstallprompt`), o botão
 * instala direto; quando não oferece (iPhone, ou navegador que só instala pelo
 * menu), a faixa explica o caminho.
 */
export function InstallAppBanner() {
	const [suporte] = useState(() => describePushSupport());
	const [disponivel, setDisponivel] = useState(() => canInstallApp());
	const [dispensado, setDispensado] = useState(dispensadoAntes);

	useEffect(() => {
		return subscribePushState(() => setDisponivel(canInstallApp()));
	}, []);

	if (suporte.standalone || dispensado) {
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

	async function instalar(): Promise<void> {
		const resultado = await promptInstallApp();

		setDisponivel(canInstallApp());

		if (resultado === "accepted") {
			dispensar();
		}
	}

	return (
		<section
			aria-label="Instalar aplicativo"
			className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-3 py-2"
		>
			<p className="text-xs text-ink-muted">
				{disponivel
					? "Instale o sistema na tela inicial: abre sem a barra do navegador e recebe os avisos."
					: suporte.ios
						? "Para instalar no iPhone: toque em Compartilhar e depois em “Adicionar à Tela de Início”."
						: "Para instalar: abra o menu do navegador e escolha “Instalar app”."}
			</p>
			<div className="flex flex-wrap gap-2">
				{disponivel ? (
					<Button size="sm" variant="brand" onClick={() => void instalar()}>
						Instalar app
					</Button>
				) : null}
				<Button size="sm" variant="ghost" onClick={dispensar}>
					Agora não
				</Button>
			</div>
		</section>
	);
}
