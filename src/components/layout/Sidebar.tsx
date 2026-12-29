import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState } from "react";
import { wonDealsQueryOptions } from "../../features/finance/api";
import { poolQueryOptions } from "../../features/leads-pool/api";
import { DEFAULT_POOL_FILTERS } from "../../features/leads-pool/data";
import { pipelineQueryOptions } from "../../features/pipeline/api";
import {
	type TaskPage,
	taskAccessQueryKey,
	taskPagesQueryKey,
	useDeleteTaskPage,
	useRestoreTaskPage,
	useTaskAccess,
	useTaskPages,
} from "../../features/tasks/api";
import { TaskImportButton } from "../../features/tasks/TaskImportButton";
import { TaskPageDialog } from "../../features/tasks/TaskPageDialog";
import { usersQueryOptions } from "../../features/users/api";
import { NAVIGATION, type NavItem } from "../../lib/navigation";
import { subscribeRealtime } from "../../lib/realtime";
import {
	type OperationalRole,
	ROLE_LABELS,
	type Session,
	useLogout,
} from "../../lib/session";
import { Avatar } from "../ui/Avatar";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { useToast } from "../ui/Toast";
import { ProfileDialog } from "./ProfileDialog";

export interface SidebarProps {
	session: Session;
	mobileOpen?: boolean;
	onMobileOpen?: () => void;
	onMobileClose?: () => void;
}

/** Atalhos da barra inferior mobile por papel (rótulos curtos distintos dos links da gaveta). */
const MOBILE_QUICK_NAV: Record<OperationalRole, NavItem[]> = {
	ADMIN: [
		{ to: "/dashboard", label: "Início", icon: "📈" },
		{ to: "/leads-pool", label: "Pool", icon: "📥", badgeKey: "pool" },
		{ to: "/pipeline", label: "Funil", icon: "📊" },
		{ to: "/agenda", label: "Agenda", icon: "📅" },
	],
	VENDEDOR: [
		{ to: "/dashboard", label: "Início", icon: "📊" },
		{ to: "/leads-pool", label: "Pool", icon: "📥", badgeKey: "pool" },
		{
			to: "/pipeline",
			label: "Kanban",
			icon: "📋",
			badgeKey: "my-pipeline",
			search: { view: "kanban" },
		},
		{ to: "/agenda", label: "Agenda", icon: "📅" },
	],
	CAPTADOR: [
		{ to: "/dashboard", label: "Início", icon: "📈" },
		{ to: "/leads-pool", label: "Pool", icon: "📥", badgeKey: "pool" },
		{ to: "/agenda", label: "Agenda", icon: "📅" },
		{
			to: "/leads-pool",
			label: "Captar",
			icon: "🏢",
			search: { novo: "1" },
		},
	],
	FINANCEIRO: [
		{ to: "/dashboard", label: "Início", icon: "💰" },
		{
			to: "/faturamento",
			label: "Ganhos",
			icon: "🧾",
			badgeKey: "to-bill",
		},
		{ to: "/comissoes", label: "Comissões", icon: "🎯" },
		{ to: "/agenda-pessoal", label: "Agenda", icon: "🗓️" },
	],
};

/** O item está ativo quando a rota bate e os parâmetros exigidos batem. */
function isActive(
	item: { to: string; search?: Record<string, string> },
	pathname: string,
	search: Record<string, string>,
): boolean {
	if (item.to !== pathname) return false;
	if (!item.search) return true;

	return Object.entries(item.search).every(
		([key, value]) => search[key] === value,
	);
}

function sameSearch(
	a?: Record<string, string>,
	b?: Record<string, string>,
): boolean {
	const entriesA = Object.entries(a ?? {});
	const entriesB = Object.entries(b ?? {});
	if (entriesA.length !== entriesB.length) return false;

	return entriesA.every(([key, value]) => b?.[key] === value);
}

function isInMobileQuickNav(item: NavItem, quickItems: NavItem[]): boolean {
	return quickItems.some(
		(quick) => quick.to === item.to && sameSearch(quick.search, item.search),
	);
}

/** O item aparece? Os expansíveis dependem do acesso ao módulo. */
function isVisible(item: NavItem, hasTaskAccess: boolean): boolean {
	return item.submenuKey === undefined || hasTaskAccess;
}

interface TarefasMenuProps {
	item: NavItem;
	session: Session;
	pathname: string;
	hasAccess: boolean;
	onNavigate?: () => void;
}

/**
 * Item expansível "Tarefa": o `+` de criar página (só Administrador) e a lista
 * de páginas de que a pessoa é membro. Não é uma página — é o menu.
 */
function TarefasMenu({
	item,
	session,
	pathname,
	hasAccess,
	onNavigate,
}: TarefasMenuProps) {
	const [open, setOpen] = useState(() => pathname.startsWith("/tarefas"));
	const [dialogOpen, setDialogOpen] = useState(false);
	const [menuPagina, setMenuPagina] = useState<string | null>(null);
	const [renomeando, setRenomeando] = useState<TaskPage | null>(null);
	const [excluindo, setExcluindo] = useState<TaskPage | null>(null);
	const listId = useId();
	const pages = useTaskPages(hasAccess);
	const deletePage = useDeleteTaskPage();
	const restorePage = useRestoreTaskPage();
	const toast = useToast();
	const navigate = useNavigate();
	const active = pathname.startsWith("/tarefas");
	const isAdmin = session.operationalRole === "ADMIN";

	useEffect(() => {
		if (active) setOpen(true);
	}, [active]);

	return (
		<li>
			<button
				type="button"
				aria-expanded={open}
				aria-controls={listId}
				onClick={() => {
					const abrindo = !open;
					setOpen(abrindo);
					if (abrindo) {
						void pages.refetch();
					}
				}}
				className={`flex min-h-11 w-full items-center gap-2.5 rounded-lg border px-3 text-left text-[13px] transition-colors lg:min-h-9 ${
					active
						? "border-accent-200 bg-accent-50 font-bold text-accent-500 shadow-xs dark:border-accent-500 dark:text-accent-200"
						: "border-transparent font-medium text-ink hover:bg-canvas hover:text-ink-strong"
				}`}
			>
				<span aria-hidden className="text-sm leading-none">
					{item.icon}
				</span>
				<span className="truncate">{item.label}</span>
				<span aria-hidden className="ml-auto text-[10px]">
					{open ? "▾" : "▸"}
				</span>
			</button>

			{open ? (
				<ul id={listId} className="mt-1 flex flex-col gap-1 pl-6">
					{isAdmin ? (
						<li>
							<button
								type="button"
								aria-label="Criar página de tarefas"
								onClick={() => setDialogOpen(true)}
								className="flex min-h-11 w-full items-center gap-2 rounded-lg border border-transparent px-3 text-left text-[13px] font-medium text-ink transition-colors hover:bg-canvas hover:text-ink-strong lg:min-h-9"
							>
								<span aria-hidden className="text-sm leading-none">
									+
								</span>
								<span className="truncate">Nova página</span>
							</button>
						</li>
					) : null}

					{isAdmin ? (
						<li>
							<TaskImportButton
								aria-label="Importar CSV de tarefas"
								className="w-full justify-start rounded-lg px-3 font-medium min-h-11 lg:min-h-9"
							>
								<span aria-hidden className="text-sm leading-none">
									⇪
								</span>
								<span className="truncate">Importar CSV</span>
							</TaskImportButton>
						</li>
					) : null}

					{(pages.data ?? []).map((page) => {
						const pageActive = pathname === `/tarefas/${page.id}`;
						const menuAberto = menuPagina === page.id;

						return (
							<li key={page.id} className="flex flex-col gap-1">
								<div className="flex items-center gap-1">
									<Link
										to="/tarefas/$pageId"
										params={{ pageId: page.id }}
										search={{ view: "quadro" }}
										onClick={onNavigate}
										aria-current={pageActive ? "page" : undefined}
										className={`flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-lg border px-3 text-[13px] transition-colors lg:min-h-9 ${
											pageActive
												? "border-accent-200 bg-accent-50 font-bold text-accent-500 shadow-xs dark:border-accent-500 dark:text-accent-200"
												: "border-transparent font-medium text-ink hover:bg-canvas hover:text-ink-strong"
										}`}
									>
										<span className="truncate">{page.name}</span>
									</Link>

									{isAdmin ? (
										<button
											type="button"
											aria-label={`Opções da página ${page.name}`}
											aria-expanded={menuAberto}
											onClick={() => setMenuPagina(menuAberto ? null : page.id)}
											className="flex size-8 shrink-0 items-center justify-center rounded-md text-sm font-bold text-ink transition-colors hover:bg-canvas hover:text-ink-strong"
										>
											⋮
										</button>
									) : null}
								</div>

								{menuAberto ? (
									<div className="flex flex-col gap-1 pl-3">
										<button
											type="button"
											onClick={() => {
												setMenuPagina(null);
												setRenomeando(page);
											}}
											className="rounded-md px-2 py-1.5 text-left text-[12px] font-semibold text-ink hover:bg-canvas"
										>
											Renomear
										</button>
										<button
											type="button"
											onClick={() => {
												setMenuPagina(null);
												setExcluindo(page);
											}}
											className="rounded-md px-2 py-1.5 text-left text-[12px] font-semibold text-brand-600 hover:bg-canvas"
										>
											Excluir
										</button>
									</div>
								) : null}
							</li>
						);
					})}

					{pages.isError ? (
						<li className="px-3 py-2 text-xs text-ink-muted">
							Não foi possível carregar as páginas.
						</li>
					) : null}
					{pages.isSuccess && pages.data.length === 0 ? (
						<li className="px-3 py-2 text-xs text-ink-muted">
							Nenhuma página ainda.
						</li>
					) : null}
				</ul>
			) : null}

			<TaskPageDialog open={dialogOpen} onClose={() => setDialogOpen(false)} />

			<TaskPageDialog
				open={renomeando !== null}
				mode="rename"
				page={renomeando}
				onClose={() => setRenomeando(null)}
			/>

			<Dialog
				open={excluindo !== null}
				title="Excluir página"
				description={
					excluindo
						? `A página "${excluindo.name}" sai do menu, com as colunas, as tarefas, os membros e as etiquetas dela.`
						: undefined
				}
				onClose={() => setExcluindo(null)}
			>
				<div className="flex justify-end gap-2">
					<Button variant="outline" onClick={() => setExcluindo(null)}>
						Cancelar
					</Button>
					<Button
						disabled={deletePage.isPending}
						onClick={() => {
							if (!excluindo) return;

							const { id, name } = excluindo;

							deletePage.mutate(id, {
								onSuccess: () => {
									setExcluindo(null);
									onNavigate?.();
									void navigate({ to: "/dashboard", replace: true });
									toast.show({
										message: `Página "${name}" excluída.`,
										action: {
											label: "Desfazer",
											onClick: () => restorePage.mutate(id),
										},
									});
								},
							});
						}}
					>
						Excluir página
					</Button>
				</div>
			</Dialog>
		</li>
	);
}

/**
 * Sidebar por papel.
 *
 * Fonte estrita: board `00-L.Navigation` (id: 567665a2-8132-805e-8008-d4817db2b688)
 * da página `04. Ligth` do Penpot.
 *
 * Características oficiais do Penpot:
 * - Largura: 250px (w-[250px])
 * - Itens de menu com 36px de altura (h-9, w-[226px])
 * - Item inativo: texto #475569 com badge cinza (#e2e8f0)
 * - Item ativo: fundo destacado com borda e badge ativo
 * - Rodapé: Cartão de perfil com iniciais, nome e papel oficial com bolinha verde
 * - Sem telas/widgets fantasmas de SMTP, IA ou Pool Público externo
 */
export function Sidebar({
	session,
	mobileOpen = false,
	onMobileOpen,
	onMobileClose,
}: SidebarProps) {
	const pathname = useRouterState({
		select: (state) => state.location.pathname,
	});
	const search = useRouterState({
		select: (state) => state.location.search as Record<string, string>,
	});
	const groups = NAVIGATION[session.operationalRole];
	const quickItems = MOBILE_QUICK_NAV[session.operationalRole];
	const queryClient = useQueryClient();
	const previousUserIdRef = useRef(session.userId);
	// O menu "Tarefa" só existe para quem tem acesso ao módulo (etapa 2).
	const taskAccess = useTaskAccess();
	const hasTaskAccess = taskAccess.data?.has_access === true;

	useEffect(() => {
		return subscribeRealtime("tasks.changed", () => {
			void queryClient.invalidateQueries({ queryKey: taskAccessQueryKey });
			void queryClient.invalidateQueries({ queryKey: taskPagesQueryKey });
		});
	}, [queryClient]);

	useEffect(() => {
		const anterior = previousUserIdRef.current;
		previousUserIdRef.current = session.userId;

		if (anterior && session.userId && anterior !== session.userId) {
			void queryClient.invalidateQueries({ queryKey: taskAccessQueryKey });
			void queryClient.invalidateQueries({ queryKey: taskPagesQueryKey });
		}
	}, [queryClient, session.userId]);
	const hasMobileExclusiveItems = groups.some((group) =>
		group.items.some(
			(item) =>
				isVisible(item, hasTaskAccess) && !isInMobileQuickNav(item, quickItems),
		),
	);
	const logout = useLogout();
	const closeButtonRef = useRef<HTMLButtonElement>(null);
	const [profileOpen, setProfileOpen] = useState(false);

	useEffect(() => {
		if (!mobileOpen) return;

		closeButtonRef.current?.focus();

		function handleKeyDown(event: KeyboardEvent) {
			if (event.key === "Escape") {
				onMobileClose?.();
			}
		}

		document.addEventListener("keydown", handleKeyDown);
		return () => document.removeEventListener("keydown", handleKeyDown);
	}, [mobileOpen, onMobileClose]);

	// Badges com contagens reais: Pool = leads sem responsável; Usuários =
	// colaboradores que ainda não criaram a senha (só faz sentido para ADMIN).
	const poolCount = useQuery({
		...poolQueryOptions({ ...DEFAULT_POOL_FILTERS, page: 1, limit: 1 }),
		enabled: session.operationalRole !== undefined,
	});
	const myPipelineCount = useQuery({
		...pipelineQueryOptions({ assigned_user_id: "me" }),
		enabled: session.operationalRole === "VENDEDOR",
	});
	const pendingCount = useQuery({
		...usersQueryOptions({ status: "PENDING", limit: 1 }),
		enabled: session.operationalRole === "ADMIN",
	});
	// Negócios ganhos ainda sem parcela (ADR-011): Financeiro e Administrador.
	const toBillCount = useQuery({
		...wonDealsQueryOptions({ status: "A_FATURAR", page: 1, perPage: 1 }),
		enabled:
			session.operationalRole === "FINANCEIRO" ||
			session.operationalRole === "ADMIN",
	});

	const badgeValue = (item: NavItem): number | undefined => {
		if (item.badgeKey === "pool") {
			return poolCount.data?.meta.total;
		}
		if (item.badgeKey === "my-pipeline") {
			return myPipelineCount.data?.totals.count;
		}
		if (item.badgeKey === "users-pending") {
			return pendingCount.data?.meta.total;
		}
		if (item.badgeKey === "to-bill") {
			return toBillCount.data?.meta.total;
		}
		return item.badge;
	};

	return (
		<>
			{mobileOpen ? (
				<button
					type="button"
					aria-label="Fechar menu"
					onClick={onMobileClose}
					className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-xs lg:hidden"
				/>
			) : null}
			<aside
				id="app-sidebar"
				className={`${
					mobileOpen
						? "fixed inset-y-0 left-0 z-50 flex shadow-2xl"
						: "hidden lg:flex"
				} min-h-0 w-[min(290px,85dvw)] shrink-0 flex-col border-r border-line bg-surface safe-pt safe-pb lg:h-full lg:w-[250px] lg:pb-0`}
			>
				{mobileOpen ? (
					<div className="flex items-center justify-between border-b border-line px-4 py-3 lg:hidden">
						<div className="flex items-center gap-2">
							<img
								src="/NP07-transparent.png"
								alt=""
								aria-hidden="true"
								className="h-7 w-8 object-contain"
							/>
							<span className="text-sm font-bold text-ink-strong">
								NetProfissional
							</span>
						</div>
						<button
							ref={closeButtonRef}
							type="button"
							onClick={onMobileClose}
							className="touch-target inline-flex min-h-10 items-center justify-center rounded-lg px-3 text-xs font-semibold text-ink-muted hover:bg-ink-soft hover:text-ink-strong focus-visible:outline-2 focus-visible:outline-primary-500"
						>
							✕ Fechar
						</button>
					</div>
				) : null}

				{/* Lista de Grupos de Navegação */}
				<nav className="flex flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-3 py-4">
					{groups.map((group) => {
						const items = group.items.filter((item) =>
							isVisible(item, hasTaskAccess),
						);

						if (items.length === 0) return null;

						const groupOnlyInDesktop = items.every((item) =>
							isInMobileQuickNav(item, quickItems),
						);

						return (
							<div
								key={group.title}
								className={groupOnlyInDesktop ? "hidden lg:block" : undefined}
							>
								<p className="px-3 pb-2 text-[11px] font-bold tracking-wider text-ink-subtle uppercase">
									{group.title}
								</p>
								<ul className="flex flex-col gap-1">
									{items.map((item) => {
										if (item.submenuKey === "task-pages") {
											return (
												<TarefasMenu
													key={`${item.to}-${item.label}`}
													item={item}
													session={session}
													pathname={pathname}
													hasAccess={hasTaskAccess}
													onNavigate={onMobileClose}
												/>
											);
										}

										const active = isActive(item, pathname, search);
										const badge = badgeValue(item);
										const inQuickNav = isInMobileQuickNav(item, quickItems);

										return (
											<li
												key={`${item.to}-${item.label}`}
												className={inQuickNav ? "hidden lg:block" : undefined}
											>
												<Link
													to={item.to}
													search={item.search}
													onClick={onMobileClose}
													aria-current={active ? "page" : undefined}
													className={`flex min-h-11 w-full items-center gap-2.5 rounded-lg border px-3 text-[13px] transition-colors lg:min-h-9 ${
														active
															? "border-accent-200 bg-accent-50 font-bold text-accent-500 shadow-xs dark:border-accent-500 dark:text-accent-200"
															: "border-transparent font-medium text-ink hover:bg-canvas hover:text-ink-strong"
													}`}
												>
													<span aria-hidden className="text-sm leading-none">
														{item.icon}
													</span>
													<span className="truncate">{item.label}</span>
													{badge ? (
														<span
															className={`ml-auto rounded-md px-2 py-0.5 text-[11px] font-bold ${
																active
																	? "bg-brand-500 text-white"
																	: "bg-line text-ink"
															}`}
														>
															{badge}
														</span>
													) : null}
												</Link>
											</li>
										);
									})}
								</ul>
							</div>
						);
					})}
					{!hasMobileExclusiveItems ? (
						<p className="rounded-lg border border-line bg-canvas px-3 py-2.5 text-xs text-ink-muted lg:hidden">
							Todos os seus atalhos já estão disponíveis na barra inferior.
						</p>
					) : null}
				</nav>

				{/* Cartão de Perfil no Rodapé da Sidebar */}
				<div className="mx-3 mb-3 mt-auto flex items-center gap-2 rounded-xl border border-line bg-canvas p-2.5">
					<button
						type="button"
						aria-label="Abrir meu perfil"
						onClick={() => setProfileOpen(true)}
						className="flex min-w-0 flex-1 items-center gap-2 rounded-lg text-left transition-colors hover:opacity-85 focus-visible:outline-2 focus-visible:outline-accent-500"
					>
						<Avatar
							name={session.name}
							src={session.avatarUrl}
							tone="brand"
							size="sm"
						/>
						<div className="min-w-0 flex-1 leading-tight text-left">
							<p className="truncate text-[13px] font-bold text-ink-strong">
								{session.name}
							</p>
							<p className="truncate text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
								● {ROLE_LABELS[session.operationalRole]}
							</p>
						</div>
					</button>
					<button
						type="button"
						aria-label="Sair da conta"
						title="Sair da conta"
						disabled={logout.isPending}
						onClick={() => logout.mutate()}
						className="touch-target shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-ink transition-colors hover:bg-line hover:text-ink-strong disabled:opacity-50"
					>
						Sair
					</button>
				</div>
			</aside>

			<ProfileDialog
				open={profileOpen}
				session={session}
				onClose={() => setProfileOpen(false)}
			/>

			{/* Barra de navegação inferior fixa no mobile (< lg) */}
			<nav
				aria-label="Navegação rápida mobile"
				className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 backdrop-blur-md safe-pb lg:hidden"
			>
				<ul className="grid grid-cols-5 items-stretch">
					{quickItems.map((item) => {
						const active = isActive(item, pathname, search);
						const badge = badgeValue(item);

						return (
							<li key={`mobile-${item.to}-${item.label}`} className="min-w-0">
								<Link
									to={item.to}
									search={item.search}
									aria-current={active ? "page" : undefined}
									className={`relative flex min-h-14 w-full flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[10px] font-semibold transition-colors ${
										active
											? "text-accent-500 dark:text-accent-200"
											: "text-ink-muted hover:text-ink-strong"
									}`}
								>
									{active ? (
										<span
											aria-hidden="true"
											className="absolute inset-x-3 top-0 h-0.5 rounded-full bg-accent-500"
										/>
									) : null}
									<span className="relative text-base leading-none">
										<span aria-hidden="true">{item.icon}</span>
										{badge ? (
											<span className="absolute -right-2.5 -top-1 min-w-[16px] rounded-full bg-brand-500 px-1 text-center text-[9px] font-bold leading-4 text-white">
												{badge > 99 ? "99+" : badge}
											</span>
										) : null}
									</span>
									<span className="max-w-full truncate">{item.label}</span>
								</Link>
							</li>
						);
					})}
					<li className="min-w-0">
						<button
							type="button"
							aria-label="Mais opções"
							aria-expanded={mobileOpen}
							aria-controls="app-sidebar"
							onClick={onMobileOpen}
							className={`flex min-h-14 w-full flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[10px] font-semibold transition-colors ${
								mobileOpen
									? "text-accent-500 dark:text-accent-200"
									: "text-ink-muted hover:text-ink-strong"
							}`}
						>
							<span aria-hidden="true" className="text-base leading-none">
								⋯
							</span>
							<span>Mais</span>
						</button>
					</li>
				</ul>
			</nav>
		</>
	);
}
