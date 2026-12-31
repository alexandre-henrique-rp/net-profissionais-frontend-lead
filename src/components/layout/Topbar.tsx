import { useNavigate } from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { dayKey } from "../../features/agenda/api";
import { LeadFormDialog } from "../../features/leads/LeadFormDialog";
import type { PoolLeadItem } from "../../features/leads-pool/data";
import {
	SEARCH_DEBOUNCE_MS,
	SEARCH_MIN_CHARS,
	type SearchAgendaEvent,
	type SearchTask,
	useSearch,
} from "../../features/search/api";
import { VoiceCommandDialog } from "../../features/voice/VoiceCommandDialog";
import { ROLE_LABELS, type Session } from "../../lib/session";
import { useColorScheme } from "../../lib/theme";
import { Avatar } from "../ui/Avatar";
import { NotificationBell } from "./NotificationBell";
import { ProfileDialog } from "./ProfileDialog";

export interface TopbarProps {
	session: Session;
	/** Abre a instância única do diálogo de comando por voz gerenciada por `_app`. */
	onOpenVoice?: () => void;
}

/** Título do grupo no dropdown da busca. */
function GrupoBusca({
	titulo,
	children,
}: {
	titulo: string;
	children: ReactNode;
}) {
	return (
		<fieldset className="flex min-w-0 flex-col border-0 p-0">
			<legend className="px-3 pt-2 pb-1 text-[11px] font-bold uppercase tracking-wide text-ink-muted">
				{titulo}
			</legend>
			{children}
		</fieldset>
	);
}

/** Item clicável do dropdown. */
function ItemBusca({
	rotulo,
	detalhe,
	onClick,
}: {
	rotulo: string;
	detalhe: string;
	onClick: () => void;
}) {
	return (
		<button
			type="button"
			role="option"
			onClick={onClick}
			className="flex flex-col gap-0.5 px-3 py-2 text-left transition-colors hover:bg-canvas focus-visible:outline-2 focus-visible:outline-primary-500"
		>
			<span className="truncate text-xs font-semibold text-ink-strong">
				{rotulo}
			</span>
			<span className="truncate text-[11px] text-ink-muted">{detalhe}</span>
		</button>
	);
}

/**
 * Topbar global da aplicação.
 *
 * Fonte estrita e exata: board `00-L.Navigation — Componentes Globais de Navegação (Sidebar & Topbar • Light)`
 * (id: 567665a2-8132-805e-8008-d4817db2b688) na página `04. Ligth` do Penpot.
 *
 * Medidas e estilos normativos:
 * - Altura: 56px (h-14), fundo branco (#ffffff), borda inferior #e2e8f0.
 * - Área da esquerda (250px, alinhada com a sidebar):
 *   - Botão ☰ (x=140)
 *   - Logo NP (x=176, w=40, h=32)
 * - Área central (a partir dos 250px):
 *   - Botão "+ Novo Lead" (x=370, w=116, h=36, bg=#2563eb, text=#ffffff, rounded-[6px], font-bold)
 *   - Botão "☀️ Light" (x=496, w=80, h=36, bg=#f1f5f9, text=#334155, border=#e2e8f0, rounded-[6px])
 *   - Campo de busca global (x=586, w=470, h=36, bg=#f8fafc, border=#e2e8f0, text=#64748b, rounded-[6px])
 * - Área da direita:
 *   - Chip "🏢 Corporação: NetProfissional" (x=1068, w=216, h=36, bg=#f1f5f9, border=#e2e8f0, text=#1e293b, rounded-[6px])
 *   - Perfil do usuário (x=1300, w=144, h=36):
 *     - Avatar circular 36px com fundo #4f46e5 e iniciais em branco
 *     - Nome "Alexandre Henrique" (#0f172a, font-bold, text-[13px])
 *     - Papel "● Administrador Geral" (#10b981, font-semibold, text-[11px])
 */
export function Topbar({ session, onOpenVoice }: TopbarProps) {
	const navigate = useNavigate();
	const searchRef = useRef<HTMLInputElement>(null);
	const searchBoxRef = useRef<HTMLDivElement>(null);
	const [createOpen, setCreateOpen] = useState(false);
	const [profileOpen, setProfileOpen] = useState(false);
	const [voiceOpen, setVoiceOpen] = useState(false);
	const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
	const [notice, setNotice] = useState("");
	const [termo, setTermo] = useState("");
	const [termoBuscado, setTermoBuscado] = useState("");
	const [buscaAberta, setBuscaAberta] = useState(false);
	const { scheme, toggle } = useColorScheme();
	const busca = useSearch(termoBuscado);
	const termoLimpo = termo.trim();
	const abaixoDoMinimo =
		termoLimpo.length > 0 && termoLimpo.length < SEARCH_MIN_CHARS;
	const semResultados =
		busca.data !== undefined &&
		busca.data.leads.length === 0 &&
		busca.data.agenda.length === 0 &&
		busca.data.tarefas.length === 0;

	// Só consulta depois que a digitação para — e nunca com menos de 2 caracteres.
	useEffect(() => {
		if (termoLimpo.length < SEARCH_MIN_CHARS) {
			setTermoBuscado("");
			return;
		}

		const id = window.setTimeout(
			() => setTermoBuscado(termoLimpo),
			SEARCH_DEBOUNCE_MS,
		);

		return () => window.clearTimeout(id);
	}, [termoLimpo]);

	useEffect(() => {
		function foraDoCampo(event: MouseEvent) {
			if (!searchBoxRef.current?.contains(event.target as Node)) {
				setBuscaAberta(false);
			}
		}

		document.addEventListener("mousedown", foraDoCampo);

		return () => document.removeEventListener("mousedown", foraDoCampo);
	}, []);

	useEffect(() => {
		function handleShortcut(event: KeyboardEvent) {
			if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
				event.preventDefault();
				setMobileSearchOpen(true);
				requestAnimationFrame(() => searchRef.current?.focus());
			}
		}
		window.addEventListener("keydown", handleShortcut);
		return () => window.removeEventListener("keydown", handleShortcut);
	}, []);

	useEffect(() => {
		if (mobileSearchOpen) {
			searchRef.current?.focus();
		}
	}, [mobileSearchOpen]);

	function saveLead(lead: PoolLeadItem) {
		setCreateOpen(false);
		setNotice(
			`${lead.lead.companyName ?? lead.lead.tradeName ?? "Lead"} foi incluído no Pool de Leads.`,
		);
	}

	function fecharBusca() {
		setBuscaAberta(false);
	}

	function irParaLead(id: string) {
		fecharBusca();
		void navigate({ to: "/pipeline", search: { view: "kanban", lead: id } });
	}

	function irParaEvento(evento: SearchAgendaEvent) {
		fecharBusca();
		if (evento.scope === "PERSONAL") {
			void navigate({
				to: "/agenda-pessoal",
				search: {
					view: "semana",
					date: dayKey(evento.starts_at),
					...(evento.owner_user_id && evento.owner_user_id !== session.userId
						? { owner: evento.owner_user_id }
						: {}),
				},
			});
			return;
		}
		void navigate({
			to: "/agenda",
			search: { view: "semana", date: dayKey(evento.starts_at) },
		});
	}

	function irParaTarefa(tarefa: SearchTask) {
		fecharBusca();
		void navigate({
			to: "/tarefas/$pageId",
			params: { pageId: tarefa.page_id },
			search: { view: "quadro", task: tarefa.id },
		});
	}

	return (
		<>
			<header className="app-topbar-grid sticky top-0 z-30 min-h-14 w-full border-b border-line bg-surface safe-pt">
				{/* Seção da esquerda: 250px no desktop alinhada rigorosamente com a Sidebar */}
				<div className="topbar-brand flex h-14 items-center gap-1.5 px-2.5 sm:px-4 lg:gap-3 lg:px-6">
					<div className="flex h-8 w-9 shrink-0 items-center justify-center overflow-visible sm:w-10">
						<img
							src="/NP07-transparent.png"
							alt="NetProfissional"
							className="h-7 w-9 object-contain sm:h-8 sm:w-10"
						/>
					</div>
				</div>

				{/* Seção central: Ações rápidas */}
				<div className="topbar-actions flex h-14 min-w-0 items-center gap-1 sm:gap-2.5 lg:pl-2">
					{/* Botão + Novo Lead (Azul #2563eb do Penpot) */}
					<button
						type="button"
						aria-label="+ Novo Lead"
						onClick={() => setCreateOpen(true)}
						className="inline-flex h-9 shrink-0 items-center justify-center rounded-[6px] bg-primary-500 px-2.5 text-xs font-bold text-white shadow-xs transition-colors hover:brightness-95 focus-visible:outline-2 focus-visible:outline-primary-500 sm:px-3.5 lg:w-[116px] lg:px-0"
					>
						<span aria-hidden="true">+&nbsp;</span>
						<span aria-hidden="true" className="hidden sm:inline">
							Novo&nbsp;
						</span>
						<span aria-hidden="true">Lead</span>
					</button>

					{/* Botão de alternância de tema (Light / Dark) */}
					<button
						type="button"
						aria-label={scheme === "dark" ? "🌙 Dark" : "☀️ Light"}
						aria-pressed={scheme === "dark"}
						title={
							scheme === "dark"
								? "Alternar para tema claro"
								: "Alternar para tema escuro"
						}
						onClick={toggle}
						className="inline-flex size-9 shrink-0 items-center justify-center rounded-[6px] border border-line bg-ink-soft text-xs font-semibold text-ink-strong transition-colors hover:bg-line sm:w-[80px] sm:px-0"
					>
						<span aria-hidden="true">{scheme === "dark" ? "🌙" : "☀️"}</span>
						<span aria-hidden="true" className="hidden sm:inline">
							{scheme === "dark" ? "\u00a0Dark" : "\u00a0Light"}
						</span>
					</button>

					{/* Botão de comando por voz (tarefas e agendamentos) */}
					<button
						type="button"
						aria-label="Comando por voz"
						title="Criar tarefa ou agendamento por voz"
						onClick={() => {
							if (onOpenVoice) {
								onOpenVoice();
								return;
							}
							setVoiceOpen(true);
						}}
						className="inline-flex size-9 shrink-0 items-center justify-center rounded-[6px] border border-line bg-ink-soft text-ink-strong transition-colors hover:bg-line focus-visible:outline-2 focus-visible:outline-primary-500"
					>
						<svg
							aria-hidden="true"
							viewBox="0 0 24 24"
							className="size-[18px]"
							fill="none"
							stroke="currentColor"
							strokeWidth="2"
							strokeLinecap="round"
							strokeLinejoin="round"
						>
							<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
							<path d="M19 10v2a7 7 0 0 1-14 0v-2" />
							<line x1="12" x2="12" y1="19" y2="22" />
						</svg>
					</button>

					{/* Gatilho da busca global no mobile */}
					<button
						type="button"
						aria-label={
							mobileSearchOpen ? "Fechar busca global" : "Abrir busca global"
						}
						aria-expanded={mobileSearchOpen}
						onClick={() => setMobileSearchOpen((open) => !open)}
						className="touch-target flex size-9 shrink-0 items-center justify-center rounded-[6px] border border-line bg-ink-soft text-sm text-ink-strong transition-colors hover:bg-line focus-visible:outline-2 focus-visible:outline-primary-500 md:hidden"
					>
						{mobileSearchOpen ? "✕" : "🔍"}
					</button>
				</div>

				{/* Campo de Busca Global Ctrl+K (expansível no mobile, em linha a partir de md) */}
				<div
					className={`topbar-search min-w-0 items-center gap-2 ${
						mobileSearchOpen
							? "flex border-t border-line bg-surface px-3 py-2"
							: "hidden"
					} md:flex md:border-t-0 md:bg-transparent md:px-2 md:py-0`}
				>
					<div ref={searchBoxRef} className="relative min-w-0 flex-1">
						<input
							ref={searchRef}
							type="search"
							value={termo}
							onChange={(event) => {
								setTermo(event.target.value);
								setBuscaAberta(true);
							}}
							onFocus={() => setBuscaAberta(true)}
							onKeyDown={(event) => {
								if (event.key === "Escape") {
									setBuscaAberta(false);
								}
							}}
							aria-label="Buscar lead por nome, razão social, CNPJ, WhatsApp"
							placeholder="🔍 Buscar lead por nome, razão social, CNPJ, WhatsApp... [Ctrl+K]"
							className="h-9 w-full min-w-0 rounded-[6px] border border-line bg-canvas px-3.5 text-xs text-ink-strong outline-none placeholder:text-ink-muted focus:border-primary-500 focus:bg-surface md:max-w-[470px]"
						/>

						{buscaAberta && termoLimpo.length > 0 ? (
							<div
								id="busca-global-resultados"
								role="listbox"
								aria-label="Resultados da busca"
								className="absolute left-0 right-0 top-full z-40 mt-1 flex max-h-[min(24rem,60dvh)] flex-col overflow-auto rounded-[6px] border border-line bg-surface shadow-md"
							>
								{abaixoDoMinimo ? (
									<p className="px-3 py-3 text-xs text-ink-muted">
										Digite ao menos {SEARCH_MIN_CHARS} caracteres.
									</p>
								) : null}

								{!abaixoDoMinimo && busca.isLoading ? (
									<output className="px-3 py-3 text-xs text-ink-muted">
										Buscando…
									</output>
								) : null}

								{!abaixoDoMinimo && busca.isError ? (
									<div className="flex flex-col gap-2 px-3 py-3">
										<p role="alert" className="text-xs text-ink-strong">
											Não foi possível buscar agora.
										</p>
										<button
											type="button"
											onClick={() => void busca.refetch()}
											className="self-start text-xs font-semibold text-brand-600"
										>
											Tentar novamente
										</button>
									</div>
								) : null}

								{!abaixoDoMinimo && busca.isSuccess && semResultados ? (
									<p className="px-3 py-3 text-xs text-ink-muted">
										Nenhum resultado para &ldquo;{termoBuscado}&rdquo;.
									</p>
								) : null}

								{!abaixoDoMinimo && busca.isSuccess && !semResultados ? (
									<>
										{busca.data.leads.length > 0 ? (
											<GrupoBusca titulo="Leads">
												{busca.data.leads.map((lead) => (
													<ItemBusca
														key={lead.id}
														rotulo={
															lead.company_name ??
															lead.trade_name ??
															lead.contact_name ??
															"Lead"
														}
														detalhe={[lead.stage_name, lead.assigned_user_name]
															.filter(Boolean)
															.join(" · ")}
														onClick={() => irParaLead(lead.id)}
													/>
												))}
											</GrupoBusca>
										) : null}

										{busca.data.agenda.length > 0 ? (
											<GrupoBusca titulo="Agenda">
												{busca.data.agenda.map((evento) => (
													<ItemBusca
														key={evento.id}
														rotulo={evento.title}
														detalhe={`${dayKey(evento.starts_at)} · ${evento.owner_name}`}
														onClick={() => irParaEvento(evento)}
													/>
												))}
											</GrupoBusca>
										) : null}

										{busca.data.tarefas.length > 0 ? (
											<GrupoBusca titulo="Tarefas">
												{busca.data.tarefas.map((tarefa) => (
													<ItemBusca
														key={tarefa.id}
														rotulo={tarefa.title}
														detalhe={tarefa.page_name}
														onClick={() => irParaTarefa(tarefa)}
													/>
												))}
											</GrupoBusca>
										) : null}
									</>
								) : null}
							</div>
						) : null}
					</div>

					<button
						type="button"
						aria-label="Fechar busca"
						onClick={() => setMobileSearchOpen(false)}
						className="shrink-0 rounded-md px-2 py-1 text-xs font-semibold text-ink-muted hover:bg-ink-soft hover:text-ink-strong md:hidden"
					>
						Fechar
					</button>
				</div>

				{/* Seção da direita: Chip Corporativo, Sino e Perfil */}
				<div className="topbar-right flex h-14 shrink-0 items-center justify-end gap-1 pr-2.5 sm:gap-3 sm:pr-4 lg:gap-4 lg:pr-6">
					{/* Chip Corporativo (w=216px, h=36px) */}
					<div className="hidden h-9 w-[216px] shrink-0 items-center justify-center rounded-[6px] border border-line bg-ink-soft text-xs font-semibold text-ink-strong xl:flex">
						🏢 Corporação: NetProfissional
					</div>

					{/* Sino de alertas (`Tela 07-B` do Penpot) */}
					<NotificationBell />

					{/* Cartão de Perfil na Topbar (abre modal Meu Perfil / Avatar) */}
					<button
						type="button"
						aria-label="Abrir meu perfil"
						onClick={() => setProfileOpen(true)}
						className="flex h-9 items-center gap-2.5 rounded-lg px-1.5 transition-colors hover:bg-ink-soft focus-visible:outline-2 focus-visible:outline-accent-500"
					>
						<Avatar
							name={session.name}
							src={session.avatarUrl}
							tone="brand"
							size="sm"
						/>
						<div className="hidden text-left leading-tight md:block">
							<p className="text-[13px] font-bold text-ink-strong">
								{session.name}
							</p>
							<p className="text-[11px] font-semibold text-[#10b981]">
								● {ROLE_LABELS[session.operationalRole]}
							</p>
						</div>
					</button>
				</div>
			</header>

			{notice ? (
				<output className="fixed inset-x-3 top-16 z-40 rounded-lg border border-emerald-500 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 shadow-md sm:inset-x-auto sm:right-4 dark:bg-emerald-950/95 dark:text-emerald-200">
					{notice}
				</output>
			) : null}

			<LeadFormDialog
				open={createOpen}
				onClose={() => setCreateOpen(false)}
				onCreated={saveLead}
			/>

			<ProfileDialog
				open={profileOpen}
				session={session}
				onClose={() => setProfileOpen(false)}
			/>

			{!onOpenVoice ? (
				<VoiceCommandDialog
					open={voiceOpen}
					onClose={() => setVoiceOpen(false)}
				/>
			) : null}
		</>
	);
}
