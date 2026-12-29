import { useEffect, useState } from "react";
import { Avatar } from "#/components/ui/Avatar";
import { Badge } from "#/components/ui/Badge";
import { Button } from "#/components/ui/Button";
import { Drawer } from "#/components/ui/Drawer";
import { AgendaEventDialog } from "#/features/agenda/AgendaEventDialog";
import { BillingSection } from "#/features/finance/BillingSection";
import { isWonStageCode } from "#/features/finance/data";
import { LeadEditDialog } from "#/features/leads/LeadEditDialog";
import { LeadTaskList } from "#/features/leads/LeadTaskList";
import {
	errorMessage,
	useAddTimelineNote,
	useLeadDetail,
	useUnlinkLead,
	useUpdateTimelineNote,
} from "#/features/pipeline/api";
import {
	alvoDaFicha,
	formatCurrency,
	formatDateBR,
	formatProbability,
	type LeadTarget,
	principalContactName,
	type TermosComerciais,
	TIPO_INTERACAO_LABEL,
	termosDaFicha,
} from "#/features/pipeline/data";
import { displayText, firstNonBlankText, leadDisplayName } from "#/lib/display";
import { formatDocument, formatPhone } from "#/lib/masks";
import { useSession } from "#/lib/session";

export interface LeadDrawerProps {
	/** Card selecionado; `null` fecha a gaveta. */
	leadId: string | null;
	onClose: () => void;
	onEditTerms: (termos: TermosComerciais) => void;
	onMarkLost: (alvo: LeadTarget) => void;
	onUnlinked: (companyName: string) => void;
}

function formatDateTime(value: string): string {
	const date = new Date(value);

	if (Number.isNaN(date.getTime())) {
		return displayText(value, "—");
	}

	return date.toLocaleString("pt-BR", {
		day: "2-digit",
		month: "2-digit",
		year: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	});
}

/** Ficha completa do lead — contato, datas, dados fiscais e linha do tempo. */
export function LeadDrawer({
	leadId,
	onClose,
	onEditTerms,
	onMarkLost,
	onUnlinked,
}: LeadDrawerProps) {
	const [note, setNote] = useState("");
	const [editOpen, setEditOpen] = useState(false);
	// O evento nasce do lead: o modal abre com o `tenant_lead_id` preenchido.
	const [eventOpen, setEventOpen] = useState(false);
	const [actionError, setActionError] = useState("");
	// Anotação em edição (edição inline, sem sair da lista).
	const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
	const [editingContent, setEditingContent] = useState("");
	const [noteEditError, setNoteEditError] = useState("");
	const detail = useLeadDetail(leadId);
	const addNote = useAddTimelineNote();
	const updateNote = useUpdateTimelineNote();
	const unlink = useUnlinkLead();
	const session = useSession();
	// Financeiro: só lê o lead ganho, edita valor e anota (ASM-172).
	const isFinance = session.operationalRole === "FINANCEIRO";

	// Cada lead aberto começa com o formulário limpo.
	useEffect(() => {
		if (!leadId) return;
		setNote("");
		setActionError("");
		setEditingNoteId(null);
		setEditingContent("");
		setNoteEditError("");
	}, [leadId]);

	const lead = detail.data;
	const contacts = Array.isArray(lead?.contacts) ? lead.contacts : [];
	const specialDates = Array.isArray(lead?.special_dates)
		? lead.special_dates
		: [];
	const leadTimeline = Array.isArray(lead?.timeline) ? lead.timeline : [];
	const primaryContact =
		contacts.find((contact) => contact.is_primary) ?? contacts[0];
	const title = lead
		? leadDisplayName({
				...lead.lead,
				contact_name: principalContactName(contacts),
			})
		: "Ficha do lead";
	const documentLabel = lead
		? `${
				firstNonBlankText(lead.lead.trade_name)
					? `${firstNonBlankText(lead.lead.trade_name)} · `
					: ""
			}${lead.lead.person_type === "PF" ? "CPF" : "CNPJ"}: ${
				formatDocument(firstNonBlankText(lead.lead.cnpj, lead.lead.cpf)) ||
				"não informado"
			}`
		: undefined;
	const locationLabel = lead
		? [firstNonBlankText(lead.lead.city), firstNonBlankText(lead.lead.state)]
				.filter(Boolean)
				.join("/")
		: "";
	// A nota recém-criada já entra no cache da ficha com o ID real do servidor
	// (useAddTimelineNote), então não há cópia local com ID provisório.
	const timeline = lead ? leadTimeline : [];
	// Faturamento do negócio ganho: Financeiro e Administrador (ADR-011).
	const showBilling = Boolean(
		lead &&
			(isFinance ||
				(session.operationalRole === "ADMIN" &&
					isWonStageCode(lead.stage.code))),
	);

	function handleUnlink() {
		if (!lead) return;
		setActionError("");
		unlink.mutate(
			{ id: lead.id },
			{
				onSuccess: () => {
					onUnlinked(
						firstNonBlankText(lead.lead.company_name, lead.lead.trade_name) ??
							"Empresa sem nome",
					);
					onClose();
				},
				onError: (error) => setActionError(errorMessage(error)),
			},
		);
	}

	/** Abre a edição inline de uma anotação. */
	function startEditingNote(entryId: string, content: string) {
		setEditingNoteId(entryId);
		setEditingContent(content);
		setNoteEditError("");
		setActionError("");
	}

	/** Salva o texto corrigido da anotação. */
	function saveNoteEdit(entryId: string) {
		if (!lead || !editingContent.trim()) return;

		updateNote.mutate(
			{
				id: lead.id,
				noteId: entryId,
				content: editingContent.trim(),
			},
			{
				onSuccess: () => {
					setEditingNoteId(null);
					setEditingContent("");
					setNoteEditError("");
				},
				onError: (error) => setNoteEditError(errorMessage(error)),
			},
		);
	}

	function handleNoteSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!lead || !note.trim()) return;
		setActionError("");
		addNote.mutate(
			{ id: lead.id, content: note.trim(), type: "NOTE" },
			{
				onSuccess: () => {
					setNote("");
				},
				onError: (error) => setActionError(errorMessage(error)),
			},
		);
	}

	return (
		<Drawer
			open={Boolean(leadId)}
			title={title}
			description={
				lead
					? `${documentLabel}${locationLabel ? ` · ${locationLabel}` : ""}`
					: undefined
			}
			onClose={onClose}
		>
			{detail.isPending && leadId ? (
				<p className="py-10 text-center text-sm text-ink-muted">
					Carregando ficha do lead…
				</p>
			) : null}

			{detail.isError ? (
				<div
					role="alert"
					className="grid gap-3 rounded-xl border border-brand-500 bg-brand-50 p-4 text-sm text-brand-600"
				>
					<p>{errorMessage(detail.error)}</p>
					<Button size="sm" variant="outline" onClick={() => detail.refetch()}>
						Tentar novamente
					</Button>
				</div>
			) : null}

			{lead ? (
				<div className="grid gap-5">
					{/* Cabeçalho de resumo: etapa, vendedor com avatar, ticket e probabilidade */}
					<div className="rounded-2xl border border-line bg-gradient-to-br from-canvas to-surface p-4 shadow-xs">
						<div className="flex flex-wrap items-center justify-between gap-2.5">
							<div className="flex min-w-0 items-center gap-2 rounded-full border border-line bg-surface px-3 py-1">
								<span
									className="size-2.5 shrink-0 rounded-full"
									style={{ backgroundColor: lead.stage.color_hex }}
								/>
								<span className="truncate text-[11px] font-bold tracking-wide text-ink-strong uppercase">
									Etapa: {lead.stage.name}
								</span>
							</div>
							<div className="flex items-center gap-2">
								{lead.assigned_user ? (
									<Avatar
										name={lead.assigned_user.name}
										src={lead.assigned_user.avatar_url}
										size="xs"
									/>
								) : null}
								<span className="text-xs font-bold text-ink-strong">
									{lead.assigned_user?.name ?? "Sem vendedor"}
								</span>
							</div>
						</div>

						<div className="mt-3.5 grid grid-cols-2 gap-3 border-t border-line/70 pt-3 sm:grid-cols-3">
							<div>
								<p className="text-[10px] font-bold tracking-wider text-ink-muted uppercase">
									Ticket estimado
								</p>
								<p className="mt-0.5 text-sm font-black text-emerald-600 dark:text-emerald-400">
									{formatCurrency(lead.ticket_value)}
								</p>
							</div>
							<div>
								<p className="text-[10px] font-bold tracking-wider text-ink-muted uppercase">
									Probabilidade
								</p>
								<p className="mt-0.5 text-sm font-bold text-ink-strong">
									{formatProbability(lead.close_probability)}
								</p>
							</div>
							<div className="col-span-2 sm:col-span-1">
								<p className="text-[10px] font-bold tracking-wider text-ink-muted uppercase">
									Previsão
								</p>
								<p className="mt-0.5 text-sm font-bold text-ink-strong">
									{formatDateBR(lead.expected_close_date)}
								</p>
							</div>
						</div>

						{lead.claimed_at || lead.last_contact_at ? (
							<div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-line/60 pt-2.5 text-[11px] text-ink-muted">
								{lead.claimed_at ? (
									<span>
										Captado em{" "}
										<strong className="font-semibold text-ink-strong">
											{formatDateBR(lead.claimed_at)}
										</strong>
									</span>
								) : null}
								{lead.last_contact_at ? (
									<span>
										Último contato:{" "}
										<strong className="font-semibold text-ink-strong">
											{formatDateTime(lead.last_contact_at)}
										</strong>
									</span>
								) : null}
							</div>
						) : null}

						{(lead.stages_progress ?? []).length > 0 ? (
							<ol
								aria-label="Progresso no funil"
								data-testid="lead-stages-progress"
								className="mt-3 flex gap-1.5 overflow-x-auto border-t border-line/60 pt-3 pb-1"
							>
								{(lead.stages_progress ?? []).map((step) => (
									<li
										key={step.id}
										className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
											step.is_current
												? "border-accent-500 bg-accent-50 text-accent-500"
												: step.is_completed
													? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
													: "border-line bg-surface text-ink-muted"
										}`}
									>
										<span aria-hidden="true">
											{step.is_completed ? "✓" : step.is_current ? "●" : "○"}
										</span>
										<span>{step.name}</span>
									</li>
								))}
							</ol>
						) : null}
					</div>

					{/* Barra de ações rápidas */}
					<div className="grid grid-cols-2 gap-2 border-b border-line pb-4 sm:flex sm:flex-wrap">
						{primaryContact?.whatsapp_url ? (
							<a
								href={primaryContact.whatsapp_url}
								target="_blank"
								rel="noreferrer"
								aria-label="WhatsApp Web"
								className="col-span-2 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-md bg-emerald-600 px-3.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-accent-500 sm:col-span-1 sm:w-auto"
							>
								<span>💬</span>
								<span>WhatsApp Web</span>
							</a>
						) : null}
						<Button
							variant="outline"
							size="sm"
							className="w-full sm:w-auto"
							onClick={() => setEventOpen(true)}
						>
							📅 Novo evento
						</Button>
						{isFinance ? null : (
							<Button
								variant="outline"
								size="sm"
								className="w-full sm:w-auto"
								onClick={() => setEditOpen(true)}
							>
								Editar dados
							</Button>
						)}
						<Button
							variant="outline"
							size="sm"
							className="w-full sm:w-auto"
							onClick={() => onEditTerms(termosDaFicha(lead))}
						>
							Editar valor
						</Button>
						{isFinance ? null : (
							<>
								<Button
									variant="ghost"
									size="sm"
									className="w-full text-brand-600 hover:bg-brand-50 sm:w-auto"
									onClick={() => onMarkLost(alvoDaFicha(lead))}
								>
									Marcar como perdido
								</Button>
								<Button
									variant="ghost"
									size="sm"
									className="col-span-2 w-full sm:col-span-1 sm:w-auto"
									disabled={unlink.isPending}
									onClick={handleUnlink}
								>
									Devolver ao pool
								</Button>
							</>
						)}
					</div>

					{actionError ? (
						<p
							role="alert"
							className="rounded-md border border-brand-500 bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-600"
						>
							{actionError}
						</p>
					) : null}

					{/* 1. Descrição */}
					<section
						data-testid="lead-section-description"
						className="rounded-xl border border-line bg-surface p-4 shadow-xs"
					>
						<div className="flex flex-wrap items-center justify-between gap-2">
							<h3 className="text-xs font-bold tracking-wider text-ink-strong uppercase">
								Descrição
							</h3>
							<Button
								variant="ghost"
								size="sm"
								className="h-7 px-2 text-[11px] font-semibold text-accent-500"
								onClick={() => onEditTerms(termosDaFicha(lead))}
							>
								{lead.proposal_scope ? "Editar descrição" : "Adicionar"}
							</Button>
						</div>
						{lead.proposal_scope ? (
							<p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-ink">
								{lead.proposal_scope}
							</p>
						) : (
							<p className="mt-2 text-xs text-ink-muted">
								Nenhuma descrição registrada para esta oportunidade.
							</p>
						)}
					</section>

					{/* 2. Comentários (Linha do tempo) */}
					<section
						data-testid="lead-section-comments"
						className="rounded-xl border border-line bg-surface p-4 shadow-xs"
					>
						<h3 className="text-xs font-bold tracking-wider text-ink-strong uppercase">
							Comentários ({timeline.length})
						</h3>
						<form className="mt-3 grid gap-2" onSubmit={handleNoteSubmit}>
							<label className="sr-only" htmlFor="lead-note">
								Registrar uma nota
							</label>
							<textarea
								id="lead-note"
								value={note}
								onChange={(event) => setNote(event.target.value)}
								placeholder="Escreva uma nota ou registre uma interação..."
								className="min-h-24 rounded-xl border border-line-strong bg-canvas p-3.5 text-xs text-ink-strong outline-none transition-colors focus:border-accent-500 focus:bg-surface"
							/>
							<div className="flex justify-end">
								<Button
									type="submit"
									variant="brand"
									size="sm"
									className="font-bold shadow-xs"
									disabled={!note.trim() || addNote.isPending}
								>
									Salvar nota
								</Button>
							</div>
						</form>
						{timeline.length === 0 ? (
							<p className="mt-4 rounded-xl border border-dashed border-line-strong p-4 text-center text-xs text-ink-muted">
								Nenhuma interação registrada ainda.
							</p>
						) : (
							<ul className="mt-4 grid gap-2.5">
								{timeline.map((entry) => {
									const podeEditar =
										session.operationalRole === "ADMIN" ||
										entry.user?.id === session.userId;
									const emEdicao = editingNoteId === entry.id;
									const autorNome = entry.user?.name ?? "Sistema";

									return (
										<li
											key={entry.id}
											className="rounded-xl border border-line bg-canvas p-3 text-xs text-ink"
										>
											<div className="flex items-start gap-2.5">
												<Avatar
													name={autorNome}
													src={entry.user?.avatar_url}
													size="xs"
													className="mt-0.5 !size-7 !text-[10px]"
												/>
												<div className="min-w-0 flex-1">
													<p className="font-semibold text-ink-strong">
														{entry.title ??
															TIPO_INTERACAO_LABEL[entry.type] ??
															entry.type}
													</p>

													{emEdicao ? (
														<div className="mt-1.5 grid gap-2">
															<label className="sr-only" htmlFor="edit-note">
																Editar anotação
															</label>
															<textarea
																id="edit-note"
																value={editingContent}
																onChange={(event) =>
																	setEditingContent(event.target.value)
																}
																className="min-h-20 rounded-xl border border-line-strong bg-surface p-3 text-xs text-ink-strong outline-none focus:border-accent-500"
															/>
															{noteEditError ? (
																<p
																	role="alert"
																	className="rounded-md border border-brand-500 bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-600"
																>
																	{noteEditError}
																</p>
															) : null}
															<div className="flex justify-end gap-2">
																<Button
																	size="sm"
																	variant="ghost"
																	onClick={() => {
																		setEditingNoteId(null);
																		setEditingContent("");
																		setNoteEditError("");
																	}}
																>
																	Cancelar
																</Button>
																<Button
																	size="sm"
																	variant="brand"
																	disabled={
																		!editingContent.trim() ||
																		updateNote.isPending
																	}
																	onClick={() => saveNoteEdit(entry.id)}
																>
																	{updateNote.isPending
																		? "Salvando…"
																		: "Salvar"}
																</Button>
															</div>
														</div>
													) : (
														<>
															<p className="mt-0.5 whitespace-pre-line text-[11px] leading-relaxed">
																{entry.content}
															</p>
															<p className="mt-1 text-[10px] text-ink-muted">
																{formatDateTime(entry.created_at)} • {autorNome}
																{entry.updated_at ? (
																	<span className="ml-1 font-semibold text-ink-subtle">
																		• editado em{" "}
																		{formatDateBR(entry.updated_at)}
																	</span>
																) : null}
															</p>
															{podeEditar ? (
																<div className="mt-2 flex justify-end">
																	<Button
																		size="sm"
																		variant="outline"
																		onClick={() =>
																			startEditingNote(entry.id, entry.content)
																		}
																	>
																		Editar
																	</Button>
																</div>
															) : null}
														</>
													)}
												</div>
											</div>
										</li>
									);
								})}
							</ul>
						)}
					</section>

					{/* 3. Subtarefas / Tarefas do Lead */}
					<div
						data-testid="lead-section-subtasks"
						className="grid gap-3 rounded-xl border border-line bg-surface p-4 shadow-xs"
					>
						<LeadTaskList leadId={lead.id} />

						{(lead.linked_tasks ?? []).length > 0 ? (
							<div className="border-t border-line pt-3">
								<h4 className="text-[11px] font-bold tracking-wider text-ink-muted uppercase">
									Tarefas vinculadas no quadro (
									{(lead.linked_tasks ?? []).length})
								</h4>
								<ul className="mt-2 grid gap-1.5">
									{(lead.linked_tasks ?? []).map((task) => (
										<li
											key={task.id}
											className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-canvas px-3 py-2 text-xs"
										>
											<span
												className={`min-w-0 flex-1 truncate font-semibold ${
													task.completed_at
														? "text-ink-muted line-through"
														: "text-ink-strong"
												}`}
											>
												{task.completed_at ? "✓ " : "○ "}
												{task.title}
											</span>
											<span className="shrink-0 text-[10px] font-semibold text-ink-muted">
												{task.column_name}
											</span>
										</li>
									))}
								</ul>
							</div>
						) : null}
					</div>

					{/* 4. Demais informações */}
					<div data-testid="lead-section-others" className="grid gap-4">
						{(lead.agenda_events ?? []).length > 0 ? (
							<section
								data-testid="lead-agenda-events"
								className="rounded-xl border border-line bg-canvas p-4 shadow-xs"
							>
								<h3 className="text-xs font-bold tracking-wider text-ink-strong uppercase">
									📅 Agendamentos vinculados (
									{(lead.agenda_events ?? []).length})
								</h3>
								<ul className="mt-3 grid gap-2">
									{(lead.agenda_events ?? []).map((evento) => (
										<li
											key={evento.id}
											className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2.5 text-xs"
										>
											<div className="min-w-0">
												<p className="truncate font-bold text-ink-strong">
													{evento.completed_at ? "✓ " : ""}
													{evento.title}
												</p>
												<p className="mt-0.5 text-[11px] text-ink-muted">
													{formatDateTime(evento.starts_at)} •{" "}
													{evento.owner.name}
												</p>
											</div>
											<Badge tone={evento.completed_at ? "success" : "accent"}>
												{evento.completed_at ? "Concluído" : "Em aberto"}
											</Badge>
										</li>
									))}
								</ul>
							</section>
						) : null}
						{showBilling ? (
							<BillingSection
								leadId={lead.id}
								onEditValue={() => onEditTerms(termosDaFicha(lead))}
							/>
						) : null}

						<section className="rounded-xl border border-line bg-canvas p-4 shadow-xs">
							<h3 className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-ink-strong uppercase">
								<span>👤</span>
								<span>Contatos</span>
							</h3>
							{contacts.length === 0 ? (
								<p className="mt-3 text-xs text-ink-muted">
									Nenhum contato cadastrado.
								</p>
							) : (
								<ul className="mt-3 grid gap-2">
									{contacts.map((contact) => (
										<li
											key={contact.id}
											className="rounded-lg border border-line bg-surface p-3.5 shadow-xs"
										>
											<div className="flex flex-wrap items-center justify-between gap-2">
												<p className="text-[13px] font-bold text-ink-strong">
													{displayText(contact.name, "Contato sem nome")}
													{contact.is_decision_maker ? " (Decisor)" : ""}
												</p>
												{firstNonBlankText(contact.role) ? (
													<Badge tone="accent">
														{firstNonBlankText(contact.role)}
													</Badge>
												) : null}
											</div>
											<p className="mt-1 break-words text-xs text-ink-muted">
												{firstNonBlankText(contact.phone)
													? `📱 ${formatPhone(firstNonBlankText(contact.phone))}`
													: "Sem telefone"}
												{firstNonBlankText(contact.email)
													? ` • ✉️ ${firstNonBlankText(contact.email)}`
													: ""}
											</p>
										</li>
									))}
								</ul>
							)}
						</section>

						<section className="grid gap-2 rounded-xl border border-line bg-surface p-4 text-xs shadow-xs">
							<h3 className="text-xs font-bold tracking-wider text-ink-strong uppercase">
								Negociação
							</h3>
							<p className="text-ink-muted">
								Ticket estimado:{" "}
								<strong className="font-bold text-emerald-600 dark:text-emerald-400">
									{formatCurrency(lead.ticket_value)}
								</strong>
							</p>
							<p className="text-ink-muted">
								Probabilidade:{" "}
								<strong className="font-bold text-ink-strong">
									{formatProbability(lead.close_probability)}
								</strong>
							</p>
							<p className="text-ink-muted">
								Previsão de fechamento:{" "}
								<strong className="font-bold text-ink-strong">
									{formatDateBR(lead.expected_close_date)}
								</strong>
							</p>
						</section>

						<section className="rounded-xl border border-line bg-canvas p-4 shadow-xs">
							<h3 className="text-xs font-bold tracking-wider text-ink-strong uppercase">
								Datas especiais
							</h3>
							{specialDates.length === 0 ? (
								<p className="mt-2 text-xs text-ink-muted">
									Nenhuma data especial cadastrada.
								</p>
							) : (
								<ul className="mt-2 flex flex-wrap gap-2">
									{specialDates.map((date) => (
										<li
											key={date.id}
											className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200"
										>
											<span>🎂</span>
											<span>
												{displayText(date.description, "Data especial")}
											</span>
										</li>
									))}
								</ul>
							)}
						</section>

						<section className="rounded-xl border border-line bg-canvas p-4 shadow-xs">
							<h3 className="text-xs font-bold tracking-wider text-ink-strong uppercase">
								Dados fiscais
							</h3>
							<dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-2.5 text-xs sm:grid-cols-2">
								<div>
									<dt className="text-ink-muted">
										{lead.lead.person_type === "PF" ? "CPF" : "CNPJ"}
									</dt>
									<dd className="font-semibold text-ink-strong">
										{formatDocument(
											firstNonBlankText(lead.lead.cnpj, lead.lead.cpf),
										) || "—"}
									</dd>
								</div>
								<div>
									<dt className="text-ink-muted">Porte</dt>
									<dd className="font-semibold text-ink-strong">
										{displayText(lead.fiscal.company_size, "—")}
									</dd>
								</div>
								<div>
									<dt className="text-ink-muted">CNAE</dt>
									<dd className="font-semibold text-ink-strong">
										{displayText(lead.fiscal.primary_cnae, "—")}
									</dd>
								</div>
								<div>
									<dt className="text-ink-muted">Capital social</dt>
									<dd className="font-semibold text-ink-strong">
										{formatCurrency(lead.fiscal.capital_social)}
									</dd>
								</div>
								<div className="sm:col-span-2">
									<dt className="text-ink-muted">Atividade</dt>
									<dd className="font-semibold text-ink-strong">
										{displayText(lead.fiscal.cnae_description, "—")}
									</dd>
								</div>
							</dl>
						</section>
					</div>
				</div>
			) : null}

			{lead ? (
				<LeadEditDialog
					open={editOpen}
					lead={detail.data ?? null}
					onClose={() => setEditOpen(false)}
				/>
			) : null}

			{lead ? (
				<AgendaEventDialog
					open={eventOpen}
					event={null}
					scope={isFinance ? "PERSONAL" : "GENERAL"}
					date={new Intl.DateTimeFormat("en-CA", {
						timeZone: "America/Sao_Paulo",
						year: "numeric",
						month: "2-digit",
						day: "2-digit",
					}).format(new Date())}
					tenantLeadId={lead.id}
					tenantLeadLabel={
						lead.lead.company_name ?? lead.lead.trade_name ?? "lead"
					}
					onClose={() => setEventOpen(false)}
				/>
			) : null}
		</Drawer>
	);
}
