import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
	type FormEvent,
	type ReactNode,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";
import { Button } from "#/components/ui/Button";
import { triggerCompletionCelebration } from "#/components/ui/CompletionCelebration";
import { ConfirmDialog } from "#/components/ui/ConfirmDialog";
import { Dialog } from "#/components/ui/Dialog";
import { Field, TextInput } from "#/components/ui/Field";
import { useToast } from "#/components/ui/Toast";
import { sessionQueryOptions } from "#/lib/session";
import {
	AgendaEventCommentDraft,
	AgendaEventComments,
} from "./AgendaEventComments";
import {
	AgendaEventExtras,
	AgendaEventExtrasDraft,
	type DraftFileItem,
	type DraftSubtaskItem,
} from "./AgendaEventExtras";
import { AgendaEventNotifications } from "./AgendaEventNotifications";
import { AgendaKindIcon } from "./AgendaKindIcon";
import {
	AGENDA_DESCRIPTION_MAX_LENGTH,
	AGENDA_EVENTS_QUERY_KEY,
	AGENDA_KIND_LABELS,
	AGENDA_KINDS,
	AGENDA_REMINDER_INTERVALS,
	AGENDA_TIMEZONE,
	type AgendaEvent,
	type AgendaEventInput,
	type AgendaKind,
	type AgendaOperationalRole,
	type AgendaPerson,
	type AgendaPriority,
	type AgendaScope,
	addMinutesToTime,
	createAgendaComment,
	createAgendaSubtask,
	DEFAULT_EVENT_MINUTES,
	DEFAULT_REMINDER_INTERVAL,
	dayKey,
	isCompletedAgendaEvent,
	localToIso,
	normalizeAgendaKind,
	PRIORITY_CARD_CLASSES,
	PRIORITY_LABELS,
	timeInDay,
	uploadAgendaAttachment,
	useAgendaEventDetails,
	useAgendaPeople,
	useCreateAgendaEvent,
	useDeleteAgendaEvent,
	useRestoreAgendaEvent,
	useSetAgendaEventCompleted,
	useUpdateAgendaEvent,
} from "./api";
import {
	earliestStartFor,
	isPastAgendaEvent,
	nextEventSlot,
	rescheduleError,
} from "./time";

export interface AgendaEventDialogProps {
	open: boolean;
	/** Evento em edição; `null` cria um novo. */
	event: AgendaEvent | null;
	/** Dia inicial do formulário, em `YYYY-MM-DD` (fuso do navegador). */
	date?: string;
	/** Escopo da agenda ao criar evento novo (`GENERAL` por padrão). */
	scope?: AgendaScope;
	/** Quando `true`, abre em modo estritamente somente leitura. */
	readOnly?: boolean;
	/** Lead já vinculado — o caso do botão "Novo evento" na gaveta. */
	tenantLeadId?: string | null;
	/** Nome do lead vinculado, para o texto do campo. */
	tenantLeadLabel?: string;
	onClose: () => void;
}

const ROLE_LABELS: Record<AgendaOperationalRole, string> = {
	ADMIN: "Administrador",
	VENDEDOR: "Vendedor",
	CAPTADOR: "Captador",
	FINANCEIRO: "Financeiro",
};

/** Abas do modal de agendamento (reorganização do formulário). */
type AbaAgendamento =
	| "agendamento"
	| "detalhes"
	| "comentarios"
	| "equipe"
	| "lembretes";

const TAB_LABELS: Record<AbaAgendamento, string> = {
	agendamento: "Agendamento",
	detalhes: "Detalhes",
	comentarios: "Comentários",
	equipe: "Equipe",
	lembretes: "Lembretes",
};

/** Erro de negócio da API (mensagem pronta para a tela). */
function errorMessage(error: unknown): string {
	if (error && typeof error === "object" && "message" in error) {
		const message = (error as { message?: unknown }).message;

		if (typeof message === "string" && message.length > 0) {
			return message;
		}
	}

	return "Não foi possível salvar o evento. Tente de novo.";
}

/**
 * Botão "Marcar como concluída" / "Desfazer conclusão" do cabeçalho do modal.
 *
 * Só o dono do evento e o Administrador o veem. O estado fica local para o
 * botão alternar na hora; a agenda é recarregada em segundo plano.
 */
function useCompletionAction(
	event: AgendaEvent | null,
	open: boolean,
	readOnly = false,
): {
	headerAction: ReactNode;
	completionError: string | null;
	completed: boolean;
} {
	const { data: session } = useQuery(sessionQueryOptions());
	const setCompleted = useSetAgendaEventCompleted();
	const [completed, setCompletedState] = useState(false);
	const [completionError, setCompletionError] = useState<string | null>(null);

	useEffect(() => {
		if (!open) return;

		setCompletedState(event ? isCompletedAgendaEvent(event) : false);
		setCompletionError(null);
	}, [open, event]);

	const isPersonal = (event?.scope ?? "GENERAL") === "PERSONAL";
	const canManage =
		!readOnly &&
		Boolean(event && session) &&
		(isPersonal
			? session?.userId === event?.owner.id
			: session?.operationalRole === "ADMIN" ||
				session?.userId === event?.owner.id);

	if (!event || !canManage) {
		return { headerAction: undefined, completionError, completed };
	}

	function toggle() {
		if (!event) return;

		const nextCompleted = !completed;

		setCompleted.mutate(
			{ id: event.id, completed: nextCompleted },
			{
				onSuccess: (updated) => {
					const isDone = isCompletedAgendaEvent(updated);
					setCompletedState(isDone);
					setCompletionError(null);
					if (nextCompleted && isDone) {
						triggerCompletionCelebration();
					}
				},
				onError: (error) => setCompletionError(errorMessage(error)),
			},
		);
	}

	return {
		completionError,
		completed,
		headerAction: (
			<Button
				type="button"
				size="sm"
				variant={completed ? "ghost" : "success"}
				disabled={setCompleted.isPending}
				onClick={toggle}
			>
				{completed ? "Desfazer conclusão" : "Marcar como concluída"}
			</Button>
		),
	};
}

/** Só HTTP/HTTPS vira link clicável; qualquer outro esquema fica de fora. */
function safeHttpUrl(value: string): string | null {
	const trimmed = value.trim();
	if (!trimmed) return null;

	try {
		const url = new URL(trimmed);
		return url.protocol === "http:" || url.protocol === "https:"
			? url.href
			: null;
	} catch {
		return null;
	}
}

/**
 * Modal de criação/edição de evento da agenda (`Tela 07-H` do Penpot).
 *
 * Chamado de dois lugares: o botão **"+ Novo evento"** da agenda (com o dia
 * pré-preenchido) e o botão **"📅 Novo evento"** da gaveta do lead (com o
 * lead já vinculado).
 */
export function AgendaEventDialog({
	open,
	event,
	date,
	scope = "GENERAL",
	readOnly = false,
	tenantLeadId,
	tenantLeadLabel,
	onClose,
}: AgendaEventDialogProps) {
	const effectiveScope: AgendaScope = event?.scope ?? scope;
	const isPersonal = effectiveScope === "PERSONAL";
	const queryClient = useQueryClient();
	const { data: session } = useQuery(sessionQueryOptions());
	const createEvent = useCreateAgendaEvent();
	const updateEvent = useUpdateAgendaEvent();
	const deleteEvent = useDeleteAgendaEvent();
	const restoreEvent = useRestoreAgendaEvent();
	const toast = useToast();
	const people = useAgendaPeople(open && !isPersonal && !readOnly);
	const eventDetails = useAgendaEventDetails(event?.id, open && Boolean(event));
	const { headerAction, completionError, completed } = useCompletionAction(
		event,
		open,
		readOnly,
	);

	const [title, setTitle] = useState("");
	const [description, setDescription] = useState("");
	const [location, setLocation] = useState("");
	const [videoUrl, setVideoUrl] = useState("");
	const [day, setDay] = useState("");
	const [start, setStart] = useState(
		() => nextEventSlot(new Date(), date).start,
	);
	const [end, setEnd] = useState(() =>
		addMinutesToTime(
			nextEventSlot(new Date(), date).start,
			DEFAULT_EVENT_MINUTES,
		),
	);
	const [priority, setPriority] = useState<AgendaPriority>("NORMAL");
	const [kind, setKind] = useState<AgendaKind>("EVENTO");
	const [reminderEnabled, setReminderEnabled] = useState(false);
	const [reminderInterval, setReminderInterval] = useState(
		DEFAULT_REMINDER_INTERVAL,
	);
	const [aba, setAba] = useState<AbaAgendamento>("agendamento");
	const [leadId, setLeadId] = useState("");
	const [participantIds, setParticipantIds] = useState<string[]>([]);
	const [notifyClient, setNotifyClient] = useState(true);
	const [draftSubtasks, setDraftSubtasks] = useState<DraftSubtaskItem[]>([]);
	const [draftFiles, setDraftFiles] = useState<DraftFileItem[]>([]);
	const [draftComment, setDraftComment] = useState("");
	const [savingExtras, setSavingExtras] = useState(false);
	const [confirmandoExclusao, setConfirmandoExclusao] = useState(false);
	const [formError, setFormError] = useState<string | null>(null);
	const descriptionId = useId();
	const participantsSelectId = useId();
	const tabsId = useId();
	const formId = useId();
	const hydratedDetailsForRef = useRef<string | null>(null);

	useEffect(() => {
		if (!open) return;

		hydratedDetailsForRef.current = null;

		if (event) {
			setTitle(event.title);
			setDescription(event.description ?? "");
			setLocation(event.location ?? "");
			setVideoUrl(event.video_url ?? "");
			setDay(dayKey(event.starts_at));
			setStart(timeInDay(event.starts_at));
			setEnd(timeInDay(event.ends_at));
			setPriority(event.priority ?? "NORMAL");
			setKind(normalizeAgendaKind(event.kind));
			setReminderEnabled(event.reminder_interval_minutes != null);
			setReminderInterval(
				event.reminder_interval_minutes ?? DEFAULT_REMINDER_INTERVAL,
			);
			setLeadId(event.tenant_lead_id ?? "");
			setParticipantIds(
				event.participants.map((participant) => participant.id),
			);
		} else {
			setTitle("");
			setDescription("");
			setLocation("");
			setVideoUrl("");
			// Sempre sugere o horário mais próximo de agora (30 min de antecedência), hoje ou em dia futuro.
			const slot = nextEventSlot(new Date(), date);
			setDay(slot.date);
			setStart(slot.start);
			setEnd(addMinutesToTime(slot.start, DEFAULT_EVENT_MINUTES));
			setPriority("NORMAL");
			setKind("EVENTO");
			setReminderEnabled(false);
			setReminderInterval(DEFAULT_REMINDER_INTERVAL);
			setLeadId(tenantLeadId ?? "");
			setParticipantIds([]);
		}

		setAba("agendamento");
		setDraftSubtasks([]);
		setDraftFiles([]);
		setDraftComment("");
		setSavingExtras(false);
		setFormError(null);
		// O aviso ao cliente começa ligado; no evento salvo o valor vem da API.
		setNotifyClient(true);
	}, [open, event, tenantLeadId, date]);

	useEffect(() => {
		if (!open || !event || !eventDetails.data?.event) return;
		if (hydratedDetailsForRef.current === event.id) return;

		hydratedDetailsForRef.current = event.id;
		setDescription(eventDetails.data.event.description ?? "");
		setLocation(eventDetails.data.event.location ?? "");
		setVideoUrl(eventDetails.data.event.video_url ?? "");
	}, [open, event, eventDetails.data?.event]);

	useEffect(() => {
		if (!open || !people.data) return;

		const activeIds = new Set(people.data.map((person) => person.id));
		const automaticIds = event ? [event.owner.id] : [];

		const selectedIds = event
			? event.participants
					.map((participant) => participant.id)
					.filter((id) => activeIds.has(id))
			: [];

		setParticipantIds([...new Set([...automaticIds, ...selectedIds])]);
	}, [open, event, people.data]);

	const pending =
		createEvent.isPending ||
		updateEvent.isPending ||
		deleteEvent.isPending ||
		savingExtras;
	const canDelete =
		!readOnly &&
		Boolean(event && session) &&
		(isPersonal
			? session?.userId === event?.owner.id
			: session?.operationalRole === "ADMIN" ||
				session?.userId === event?.owner.id);
	const automaticIds = new Set(event ? [event.owner.id] : []);
	const selectedIds = [...new Set([...automaticIds, ...participantIds])];
	const peopleById = new Map((people.data ?? []).map((p) => [p.id, p]));
	const selectedPeople = selectedIds
		.map((id) => peopleById.get(id))
		.filter((p): p is AgendaPerson => Boolean(p));
	const selectedSet = new Set(selectedIds);
	const availablePeople = (people.data ?? []).filter(
		(person) => !selectedSet.has(person.id),
	);
	const videoLink = safeHttpUrl(videoUrl);

	function toIso(hora: string): string {
		return localToIso(day, hora);
	}

	async function submit(formEvent: FormEvent<HTMLFormElement>) {
		formEvent.preventDefault();
		setFormError(null);

		if (!title.trim()) {
			setAba("agendamento");
			setFormError("Dê um título para o evento.");
			return;
		}

		if (!day) {
			setAba("agendamento");
			setFormError("Escolha a data do evento.");
			return;
		}

		if (!event) {
			const minimo = earliestStartFor(new Date(), day);
			const hoje = dayKey(new Date().toISOString());
			if (day < hoje || (minimo && start < minimo)) {
				setAba("agendamento");
				setFormError(
					"Um evento novo precisa começar pelo menos 30 minutos depois de agora.",
				);
				return;
			}
		}

		if (videoUrl.trim() && !videoLink) {
			setAba("detalhes");
			setFormError(
				"Informe um link de vídeo completo, começando com http:// ou https://.",
			);
			return;
		}

		if (description.trim().length > AGENDA_DESCRIPTION_MAX_LENGTH) {
			setAba("detalhes");
			setFormError(
				`A descrição pode ter no máximo ${AGENDA_DESCRIPTION_MAX_LENGTH} caracteres.`,
			);
			return;
		}

		if (
			reminderEnabled &&
			!AGENDA_REMINDER_INTERVALS.includes(reminderInterval)
		) {
			setAba("lembretes");
			setFormError("Escolha um intervalo válido para o lembrete.");
			return;
		}

		const payload: AgendaEventInput = {
			...(event ? {} : { scope: effectiveScope }),
			title: title.trim(),
			description: description.trim() || null,
			location: location.trim() || null,
			video_url: videoLink,
			priority,
			kind,
			reminder_interval_minutes: reminderEnabled ? reminderInterval : null,
			starts_at: toIso(start),
			ends_at: toIso(end),
			...(leadId ? { tenant_lead_id: leadId } : {}),
			participant_ids: isPersonal ? [] : participantIds,
			// No evento salvo o toggle do cliente grava na hora (PATCH próprio).
			...(event ? {} : { notify_client: notifyClient }),
		};

		if (event) {
			updateEvent.mutate(
				{ id: event.id, ...payload },
				{
					onSuccess: () => onClose(),
					onError: (error) => setFormError(errorMessage(error)),
				},
			);

			return;
		}

		try {
			const created = await createEvent.mutateAsync(payload);
			const temExtras =
				draftSubtasks.length > 0 ||
				draftFiles.length > 0 ||
				draftComment.trim().length > 0;

			if (temExtras) {
				setSavingExtras(true);
				try {
					for (const subtarefa of draftSubtasks) {
						await createAgendaSubtask(created.id, subtarefa.title);
					}
					if (draftComment.trim()) {
						await createAgendaComment(created.id, draftComment.trim());
					}
					for (const item of draftFiles) {
						await uploadAgendaAttachment(created.id, item.file);
					}
					await queryClient.invalidateQueries({
						queryKey: AGENDA_EVENTS_QUERY_KEY,
					});
				} catch (extrasError) {
					setFormError(
						`O evento foi criado, mas nem todos os itens extras puderam ser salvos: ${errorMessage(extrasError)}`,
					);
					return;
				} finally {
					setSavingExtras(false);
				}
			}

			onClose();
		} catch (error) {
			setFormError(errorMessage(error));
		}
	}

	function remove() {
		if (!event) return;

		deleteEvent.mutate(event.id, {
			onSuccess: () => {
				setConfirmandoExclusao(false);
				onClose();
				toast.show({
					message: "Evento excluído.",
					action: {
						label: "Desfazer",
						onClick: () => restoreEvent.mutate(event.id),
					},
				});
			},
			onError: (error) => {
				setConfirmandoExclusao(false);
				setFormError(errorMessage(error));
			},
		});
	}

	// Reunião em modo somente leitura ou que já terminou mostra os dados sem edição.
	if (event && (readOnly || isPastAgendaEvent(event, new Date()))) {
		return (
			<AgendaEventDetails
				event={event}
				open={open}
				onClose={onClose}
				readOnly={readOnly}
				isPersonal={isPersonal}
			/>
		);
	}

	return (
		<>
			<Dialog
				open={open}
				variant="bottom-sheet"
				title={event ? "Editar evento" : "Novo evento"}
				description={
					event
						? `Criado por ${event.owner.name}`
						: tenantLeadLabel
							? `a partir da ficha de ${tenantLeadLabel}`
							: undefined
				}
				onClose={onClose}
				headerAction={headerAction}
				className="sm:max-w-2xl"
			>
				<div className="flex flex-col gap-4">
					{completionError ? (
						<p
							role="alert"
							className="rounded-md border border-brand-500 bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-600"
						>
							{completionError}
						</p>
					) : null}

					<div
						role="tablist"
						aria-label="Seções do agendamento"
						className="flex gap-1 overflow-x-auto border-b border-line"
					>
						{(Object.keys(TAB_LABELS) as AbaAgendamento[])
							.filter((valor) => !(valor === "equipe" && isPersonal))
							.map((valor) => {
								const selecionada = aba === valor;

								return (
									<button
										key={valor}
										type="button"
										role="tab"
										id={`${tabsId}-tab-${valor}`}
										aria-selected={selecionada}
										aria-controls={`${tabsId}-panel-${valor}`}
										tabIndex={selecionada ? 0 : -1}
										onClick={() => setAba(valor)}
										onKeyDown={(keyEvent) => {
											if (
												keyEvent.key !== "ArrowRight" &&
												keyEvent.key !== "ArrowLeft"
											) {
												return;
											}
											keyEvent.preventDefault();
											const abas = (
												Object.keys(TAB_LABELS) as AbaAgendamento[]
											).filter((item) => !(item === "equipe" && isPersonal));
											const indice = abas.indexOf(valor);
											const proximo =
												keyEvent.key === "ArrowRight"
													? abas[(indice + 1) % abas.length]
													: abas[(indice - 1 + abas.length) % abas.length];
											setAba(proximo);
											document
												.getElementById(`${tabsId}-tab-${proximo}`)
												?.focus();
										}}
										className={`shrink-0 rounded-t-md border-b-2 px-3 py-2 text-[12px] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent-500 ${
											selecionada
												? "border-accent-500 text-accent-500"
												: "border-transparent text-ink-muted hover:text-ink-strong"
										}`}
									>
										{TAB_LABELS[valor]}
									</button>
								);
							})}
					</div>

					<div
						role="tabpanel"
						id={`${tabsId}-panel-${aba}`}
						aria-labelledby={`${tabsId}-tab-${aba}`}
						className="grid gap-4"
					>
						<form id={formId} className="grid gap-4" onSubmit={submit}>
							{aba === "agendamento" ? (
								<>
									<Field label="Título">
										<TextInput
											value={title}
											onChange={(change) => setTitle(change.target.value)}
											placeholder="Reunião com Solar Villa"
										/>
									</Field>

									<fieldset className="min-w-0">
										<legend className="text-[12px] font-bold text-ink-strong">
											Tipo do agendamento
										</legend>
										<p className="mt-1 text-[11px] text-ink-muted">
											Define o ícone exibido no card da agenda.
										</p>
										<div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
											{AGENDA_KINDS.map((valor) => (
												<label
													key={valor}
													className={`flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-md border px-2 text-[12px] font-semibold text-ink-strong focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent-500 ${
														kind === valor
															? "border-accent-500 bg-accent-50 text-accent-500"
															: "border-line bg-surface"
													}`}
												>
													<input
														type="radio"
														name="agenda-kind"
														className="sr-only"
														checked={kind === valor}
														onChange={() => setKind(valor)}
													/>
													<span aria-hidden="true" className="inline-flex">
														<AgendaKindIcon kind={valor} />
													</span>
													<span>{AGENDA_KIND_LABELS[valor]}</span>
												</label>
											))}
										</div>
									</fieldset>

									<Field label="Data">
										<TextInput
											type="date"
											disabled={completed}
											value={day}
											min={event ? undefined : dayKey(new Date().toISOString())}
											onChange={(change) => {
												const novoDia = change.target.value;
												setDay(novoDia);
												// Ao trocar para hoje, respeita os 30 min de antecedência.
												if (!event && novoDia) {
													const minimo = earliestStartFor(new Date(), novoDia);
													if (minimo && start < minimo) {
														const slot = nextEventSlot(new Date(), novoDia);
														setDay(slot.date);
														setStart(slot.start);
														setEnd(
															addMinutesToTime(
																slot.start,
																DEFAULT_EVENT_MINUTES,
															),
														);
													}
												}
											}}
										/>
									</Field>

									<div className="grid gap-3 sm:grid-cols-2">
										<Field label="Início">
											<TextInput
												type="time"
												disabled={completed}
												value={start}
												onChange={(change) => {
													setStart(change.target.value);
													// Evento novo mantém a duração padrão de 30 min.
													if (!event && change.target.value) {
														setEnd(
															addMinutesToTime(
																change.target.value,
																DEFAULT_EVENT_MINUTES,
															),
														);
													}
												}}
											/>
										</Field>
										<Field label="Término">
											<TextInput
												type="time"
												disabled={completed}
												value={end}
												onChange={(change) => setEnd(change.target.value)}
											/>
										</Field>
									</div>

									<fieldset className="min-w-0">
										<legend className="text-[12px] font-bold text-ink-strong">
											Prioridade
										</legend>
										<div className="mt-2 grid grid-cols-3 gap-2">
											{(Object.keys(PRIORITY_LABELS) as AgendaPriority[]).map(
												(valor) => (
													<label
														key={valor}
														className={`flex min-h-9 flex-1 cursor-pointer items-center justify-center gap-2 rounded-md border px-3 text-[12px] font-semibold text-ink-strong focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent-500 ${
															priority === valor
																? PRIORITY_CARD_CLASSES[valor]
																: "border-line bg-surface"
														}`}
													>
														<input
															type="radio"
															name="agenda-priority"
															className="sr-only"
															checked={priority === valor}
															onChange={() => setPriority(valor)}
														/>
														{PRIORITY_LABELS[valor]}
													</label>
												),
											)}
										</div>
									</fieldset>
								</>
							) : null}

							{aba === "detalhes" ? (
								<>
									<div>
										<label
											htmlFor={descriptionId}
											className="mb-1.5 block text-[12px] font-bold text-ink-strong"
										>
											Descrição / Observações
										</label>
										<textarea
											id={descriptionId}
											rows={4}
											maxLength={AGENDA_DESCRIPTION_MAX_LENGTH}
											value={description}
											onChange={(change) => setDescription(change.target.value)}
											placeholder="Apresentação da proposta comercial, pauta ou observações (máx. 500 caracteres)"
											className={`min-h-24 w-full resize-y rounded-md border bg-canvas px-4 py-2.5 text-[13px] font-medium text-ink-strong outline-none transition-colors placeholder:font-normal placeholder:text-ink-muted focus:border-accent-500 ${
												description.length > AGENDA_DESCRIPTION_MAX_LENGTH
													? "border-brand-500"
													: "border-line-strong"
											}`}
										/>
										<div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
											<span>
												Visível no card e nos detalhes do agendamento.
											</span>
											<span
												className={
													description.length >= AGENDA_DESCRIPTION_MAX_LENGTH
														? "font-semibold text-warning-500"
														: undefined
												}
											>
												{description.length}/{AGENDA_DESCRIPTION_MAX_LENGTH}{" "}
												caracteres
											</span>
										</div>
									</div>

									<Field label="Endereço (opcional)">
										<TextInput
											value={location}
											onChange={(change) => setLocation(change.target.value)}
											placeholder="Escritório — Sala 3"
										/>
									</Field>

									<Field label="Link de vídeo (opcional)">
										<TextInput
											type="url"
											inputMode="url"
											spellCheck={false}
											value={videoUrl}
											onChange={(change) => setVideoUrl(change.target.value)}
											placeholder="https://meet.google.com/abc-defg-hij"
										/>
									</Field>

									{videoLink ? (
										<a
											href={videoLink}
											target="_blank"
											rel="noopener noreferrer"
											className="block rounded-md border border-info-200 bg-info-50 px-3 py-2 text-[12px] text-info-700 outline-none hover:border-info-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-500"
										>
											<span className="block font-bold">
												Abrir videoconferência ↗
											</span>
											<span className="mt-0.5 block break-all text-ink-muted">
												{videoLink}
											</span>
										</a>
									) : null}

									{tenantLeadLabel ? (
										<p className="rounded-md border border-line bg-canvas px-3 py-2 text-[12px] text-ink-muted">
											Lead vinculado: <strong>{tenantLeadLabel}</strong>
										</p>
									) : null}
								</>
							) : null}

							{aba === "equipe" && !isPersonal ? (
								<fieldset className="min-w-0">
									<legend className="text-[12px] font-bold text-ink-strong">
										Participantes
									</legend>
									<p className="mt-1 text-[11px] text-ink-muted">
										Escolha quem participa da reunião. Os participantes recebem
										os avisos de 30 e 5 minutos.
									</p>
									{!event ? (
										<p className="mt-1 text-[11px] text-ink-muted">
											Você entra automaticamente como dono.
										</p>
									) : null}

									{people.isPending ? (
										<output className="mt-3 block text-[12px] text-ink-muted">
											Carregando participantes…
										</output>
									) : null}

									{people.isError ? (
										<div
											role="alert"
											className="mt-3 rounded-md border border-brand-500 bg-brand-50 p-3"
										>
											<p className="text-[12px] font-semibold text-brand-600">
												Não foi possível carregar a lista de participantes.
											</p>
											<Button
												type="button"
												size="sm"
												variant="outline"
												className="mt-2"
												onClick={() => void people.refetch()}
											>
												Tentar novamente
											</Button>
										</div>
									) : null}

									{people.isSuccess && people.data.length === 0 ? (
										<p className="mt-3 text-[12px] text-ink-muted">
											Nenhum outro usuário ativo para convidar.
										</p>
									) : null}

									{people.isSuccess && people.data.length > 0 ? (
										<>
											<select
												id={participantsSelectId}
												aria-label="Adicionar participante"
												value=""
												disabled={pending || availablePeople.length === 0}
												onChange={(change) => {
													const valor = change.target.value;
													if (!valor) return;
													setParticipantIds((current) => [
														...new Set([...current, valor]),
													]);
												}}
												className="mt-3 h-11 w-full rounded-md border border-line-strong bg-canvas px-3 text-[13px] font-semibold text-ink-strong outline-none transition-colors focus:border-accent-500 disabled:cursor-not-allowed disabled:opacity-60"
											>
												<option value="">
													{availablePeople.length === 0
														? "Todos os participantes já foram adicionados"
														: "Selecione um participante para adicionar…"}
												</option>
												{availablePeople.map((person) => (
													<option key={person.id} value={person.id}>
														{`${person.name} · ${ROLE_LABELS[person.operational_role]}`}
													</option>
												))}
											</select>

											{selectedPeople.length === 0 ? (
												<p className="mt-2 text-[11px] text-ink-muted">
													Nenhum participante selecionado.
												</p>
											) : (
												<ul
													aria-label="Participantes selecionados"
													className="mt-2.5 flex flex-wrap gap-2"
												>
													{selectedPeople.map((person) => {
														const automatic = automaticIds.has(person.id);

														return (
															<li
																key={person.id}
																className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-[12px] font-semibold text-ink-strong"
															>
																<span
																	aria-hidden="true"
																	className="size-2 shrink-0 rounded-full"
																	style={{
																		backgroundColor: person.color_hex,
																	}}
																/>
																<span>{person.name}</span>
																<span className="text-[11px] font-medium text-ink-muted">
																	· {ROLE_LABELS[person.operational_role]}
																</span>
																{automatic ? (
																	<span className="text-[10px] font-medium text-ink-muted">
																		(dono)
																	</span>
																) : (
																	<button
																		type="button"
																		aria-label={`Remover ${person.name}`}
																		disabled={pending}
																		onClick={() =>
																			setParticipantIds((current) =>
																				current.filter(
																					(id) => id !== person.id,
																				),
																			)
																		}
																		className="ml-0.5 inline-flex size-5 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-canvas hover:text-ink-strong focus-visible:outline-2 focus-visible:outline-accent-500"
																	>
																		×
																	</button>
																)}
															</li>
														);
													})}
												</ul>
											)}
										</>
									) : null}
								</fieldset>
							) : null}

							{aba === "lembretes" ? (
								<>
									<AgendaEventNotifications
										event={event}
										open={open}
										hasLead={Boolean(event ? event.tenant_lead_id : leadId)}
										notifyClient={notifyClient}
										onNotifyClientChange={setNotifyClient}
										disabled={pending}
									/>

									<fieldset className="min-w-0 rounded-md border border-line bg-canvas p-3">
										<legend className="px-1 text-[12px] font-bold text-ink-strong">
											Lembrar até concluir
										</legend>
										<label className="flex cursor-pointer items-center gap-2 text-[12px] font-semibold text-ink-strong">
											<input
												type="checkbox"
												checked={reminderEnabled}
												disabled={pending || completed}
												onChange={(change) =>
													setReminderEnabled(change.target.checked)
												}
												className="size-4 accent-accent-500"
											/>
											Lembrar até concluir
										</label>
										<p className="mt-1 text-[11px] text-ink-muted">
											A notificação começa no horário de início e se repete até
											o evento ser concluído.
										</p>
										<div className="mt-3 max-w-xs">
											<label
												htmlFor={`${tabsId}-reminder-interval`}
												className="mb-1.5 block text-[12px] font-bold text-ink-strong"
											>
												Intervalo do lembrete
											</label>
											<select
												id={`${tabsId}-reminder-interval`}
												value={String(reminderInterval)}
												disabled={pending || completed || !reminderEnabled}
												onChange={(change) =>
													setReminderInterval(Number(change.target.value))
												}
												className="h-11 w-full rounded-md border border-line-strong bg-canvas px-3 text-[13px] font-semibold text-ink-strong outline-none transition-colors focus:border-accent-500 disabled:cursor-not-allowed disabled:opacity-60"
											>
												{AGENDA_REMINDER_INTERVALS.map((minutos) => (
													<option key={minutos} value={String(minutos)}>
														A cada {minutos} minutos
													</option>
												))}
											</select>
										</div>
									</fieldset>
								</>
							) : null}
						</form>

						{aba === "detalhes" && event ? (
							<AgendaEventExtras event={event} open={open} />
						) : null}

						{aba === "detalhes" && !event ? (
							<AgendaEventExtrasDraft
								subtasks={draftSubtasks}
								onSubtasksChange={setDraftSubtasks}
								files={draftFiles}
								onFilesChange={setDraftFiles}
								disabled={pending}
							/>
						) : null}

						{aba === "comentarios" && event ? (
							<AgendaEventComments event={event} open={open} />
						) : null}

						{aba === "comentarios" && !event ? (
							<AgendaEventCommentDraft
								comment={draftComment}
								onCommentChange={setDraftComment}
								disabled={pending}
							/>
						) : null}
					</div>

					{aba === "comentarios" && event ? null : (
						<div className="sticky bottom-0 z-10 -mx-4 -mb-4 mt-1 border-t border-line bg-surface px-4 pb-1 pt-3 sm:-mx-5 sm:-mb-5 sm:px-5">
							{formError ? (
								<p
									role="alert"
									className="mb-3 rounded-md border border-brand-500 bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-600"
								>
									{formError}
								</p>
							) : null}
							<div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
								{canDelete ? (
									<Button
										type="button"
										variant="ghost"
										className="text-brand-600 hover:underline"
										disabled={pending}
										onClick={() => setConfirmandoExclusao(true)}
									>
										Excluir evento
									</Button>
								) : (
									<span className="hidden sm:inline" />
								)}

								<div className="flex flex-col-reverse gap-2 sm:flex-row sm:gap-2">
									<Button type="button" variant="ghost" onClick={onClose}>
										Cancelar
									</Button>
									<Button type="submit" form={formId} disabled={pending}>
										{pending ? "Salvando…" : event ? "Salvar" : "Criar evento"}
									</Button>
								</div>
							</div>
						</div>
					)}
				</div>
			</Dialog>

			<ConfirmDialog
				open={confirmandoExclusao && open}
				title="Excluir evento"
				description="O evento sai da agenda com as subtarefas, os comentários, os anexos e as preferências de notificação. Você pode desfazer logo depois."
				confirmLabel="Excluir evento"
				pending={deleteEvent.isPending}
				onConfirm={remove}
				onClose={() => setConfirmandoExclusao(false)}
			/>
		</>
	);
}

/** Visão somente leitura de um evento (encerrado ou agenda pessoal alheia). */
function AgendaEventDetails({
	event,
	open,
	onClose,
	readOnly = false,
	isPersonal = false,
}: {
	event: AgendaEvent;
	open: boolean;
	onClose: () => void;
	readOnly?: boolean;
	isPersonal?: boolean;
}) {
	const { data: session } = useQuery(sessionQueryOptions());
	const updateEvent = useUpdateAgendaEvent();
	const deleteEvent = useDeleteAgendaEvent();
	const restoreEvent = useRestoreAgendaEvent();
	const toast = useToast();
	const details = useAgendaEventDetails(event.id, open);
	const { headerAction, completionError, completed } = useCompletionAction(
		event,
		open,
		readOnly,
	);
	const [reagendando, setReagendando] = useState(false);
	const [novoDia, setNovoDia] = useState("");
	const [novoInicio, setNovoInicio] = useState(
		() => nextEventSlot(new Date()).start,
	);
	const [erro, setErro] = useState<string | null>(null);
	const [confirmandoExclusao, setConfirmandoExclusao] = useState(false);
	const [deleteError, setDeleteError] = useState<string | null>(null);
	const canDelete =
		!readOnly &&
		Boolean(session) &&
		(isPersonal
			? session?.userId === event.owner.id
			: session?.operationalRole === "ADMIN" ||
				session?.userId === event.owner.id);
	const description = details.data?.event
		? details.data.event.description
		: event.description;
	const location = details.data?.event
		? details.data.event.location
		: event.location;
	const rawVideoUrl = details.data?.event
		? details.data.event.video_url
		: event.video_url;
	const videoLink = rawVideoUrl ? safeHttpUrl(rawVideoUrl) : null;

	useEffect(() => {
		if (!open) return;

		const slot = nextEventSlot(new Date());
		setReagendando(false);
		setNovoDia(slot.date);
		setNovoInicio(slot.start);
		setErro(null);
		setConfirmandoExclusao(false);
		setDeleteError(null);
	}, [open]);

	function remove() {
		deleteEvent.mutate(event.id, {
			onSuccess: () => {
				setConfirmandoExclusao(false);
				onClose();
				toast.show({
					message: "Evento excluído.",
					action: {
						label: "Desfazer",
						onClick: () => restoreEvent.mutate(event.id),
					},
				});
			},
			onError: (error) => {
				setConfirmandoExclusao(false);
				setDeleteError(errorMessage(error));
			},
		});
	}

	function reagendar(formEvent: FormEvent<HTMLFormElement>) {
		formEvent.preventDefault();

		if (!novoDia || !novoInicio) {
			setErro("Informe a nova data e o novo horário.");
			return;
		}

		const duracao =
			new Date(event.ends_at).getTime() - new Date(event.starts_at).getTime();
		const inicio = localToIso(novoDia, novoInicio);
		const problema = rescheduleError(inicio, new Date());

		if (problema) {
			setErro(problema);
			return;
		}

		updateEvent.mutate(
			{
				id: event.id,
				title: event.title,
				starts_at: inicio,
				ends_at: new Date(new Date(inicio).getTime() + duracao).toISOString(),
			},
			{
				onSuccess: () => onClose(),
				onError: (error) => setErro(errorMessage(error)),
			},
		);
	}

	const dia = new Intl.DateTimeFormat("pt-BR", {
		timeZone: AGENDA_TIMEZONE,
		weekday: "long",
		day: "2-digit",
		month: "long",
		year: "numeric",
	}).format(new Date(event.starts_at));

	return (
		<>
			<Dialog
				open={open}
				variant="bottom-sheet"
				title={event.title}
				description={
					readOnly
						? `Agenda pessoal de ${event.owner.name} · somente leitura`
						: `Evento encerrado · criado por ${event.owner.name}`
				}
				onClose={onClose}
				headerAction={headerAction}
				className="sm:max-w-2xl"
			>
				<div className="grid gap-4 text-[13px] text-ink">
					{readOnly ? (
						<p className="rounded-md border border-info-200 bg-info-50 px-3 py-2 text-xs font-semibold text-info-700">
							Somente leitura — agenda pessoal de outro usuário.
						</p>
					) : null}
					{completionError ? (
						<p
							role="alert"
							className="rounded-md border border-brand-500 bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-600"
						>
							{completionError}
						</p>
					) : null}

					{deleteError ? (
						<p
							role="alert"
							className="rounded-md border border-brand-500 bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-600"
						>
							{deleteError}
						</p>
					) : null}

					<dl className="grid gap-3">
						<div>
							<dt className="text-[11px] font-bold text-ink-muted uppercase">
								Quando
							</dt>
							<dd className="mt-0.5 font-semibold text-ink-strong">
								{dia}, {timeInDay(event.starts_at)} às{" "}
								{timeInDay(event.ends_at)}
							</dd>
						</div>

						<div>
							<dt className="text-[11px] font-bold text-ink-muted uppercase">
								Tipo
							</dt>
							<dd
								data-testid="agenda-details-kind"
								className="mt-0.5 flex items-center gap-1.5 font-semibold text-ink-strong"
							>
								<AgendaKindIcon kind={event.kind} className="text-accent-500" />
								{AGENDA_KIND_LABELS[normalizeAgendaKind(event.kind)]}
							</dd>
						</div>

						{description ? (
							<div>
								<dt className="text-[11px] font-bold text-ink-muted uppercase">
									Descrição
								</dt>
								<dd className="mt-0.5 whitespace-pre-line wrap-break-word">
									{description}
								</dd>
							</div>
						) : null}

						{location ? (
							<div>
								<dt className="text-[11px] font-bold text-ink-muted uppercase">
									Endereço
								</dt>
								<dd className="mt-0.5">{location}</dd>
							</div>
						) : null}

						{videoLink ? (
							<div>
								<dt className="text-[11px] font-bold text-ink-muted uppercase">
									Videoconferência
								</dt>
								<dd className="mt-0.5 break-all">
									<a
										href={videoLink}
										target="_blank"
										rel="noopener noreferrer"
										className="text-info-700 underline"
									>
										{videoLink}
									</a>
								</dd>
							</div>
						) : null}

						{isPersonal ? null : (
							<div>
								<dt className="text-[11px] font-bold text-ink-muted uppercase">
									Participantes
								</dt>
								<dd className="mt-0.5">
									{event.participants.length > 0
										? event.participants.map((p) => p.name).join(", ")
										: event.owner.name}
								</dd>
							</div>
						)}
					</dl>

					{readOnly ? null : (
						<AgendaEventNotifications
							event={event}
							open={open}
							hasLead={Boolean(event.tenant_lead_id)}
						/>
					)}

					<AgendaEventExtras event={event} open={open} readOnly={readOnly} />

					<AgendaEventComments event={event} open={open} readOnly={readOnly} />

					{!readOnly && reagendando ? (
						<form
							noValidate
							className="grid gap-3 rounded-md border border-line bg-canvas p-3"
							onSubmit={reagendar}
						>
							<div className="grid gap-3 sm:grid-cols-2">
								<Field label="Nova data">
									<TextInput
										type="date"
										value={novoDia}
										min={dayKey(new Date().toISOString())}
										onChange={(change) => setNovoDia(change.target.value)}
									/>
								</Field>
								<Field label="Novo horário de início">
									<TextInput
										type="time"
										value={novoInicio}
										onChange={(change) => setNovoInicio(change.target.value)}
									/>
								</Field>
							</div>
							<p className="text-[11px] text-ink-muted">
								A duração original é mantida e o evento volta a ficar ativo.
							</p>
							{erro ? (
								<p
									role="alert"
									className="rounded-md border border-brand-500 bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-600"
								>
									{erro}
								</p>
							) : null}
							<div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
								<Button
									type="button"
									variant="ghost"
									onClick={() => setReagendando(false)}
								>
									Cancelar
								</Button>
								<Button type="submit" disabled={updateEvent.isPending}>
									{updateEvent.isPending
										? "Salvando…"
										: "Confirmar reagendamento"}
								</Button>
							</div>
						</form>
					) : null}

					{!readOnly && completed ? (
						<p className="text-[12px] text-ink-muted">
							Evento concluído não pode ser reagendado.
						</p>
					) : null}

					<div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
						{canDelete ? (
							<Button
								type="button"
								variant="ghost"
								className="text-brand-600 hover:underline"
								disabled={deleteEvent.isPending || updateEvent.isPending}
								onClick={() => setConfirmandoExclusao(true)}
							>
								Excluir evento
							</Button>
						) : (
							<span className="hidden sm:inline" />
						)}

						<div className="flex flex-col-reverse gap-2 sm:flex-row sm:gap-2">
							<Button type="button" variant="ghost" onClick={onClose}>
								Fechar
							</Button>
							{!readOnly && !completed ? (
								<Button
									type="button"
									variant="primary"
									disabled={reagendando || deleteEvent.isPending}
									onClick={() => setReagendando(true)}
								>
									Reagendar
								</Button>
							) : null}
						</div>
					</div>
				</div>
			</Dialog>

			<ConfirmDialog
				open={confirmandoExclusao && open}
				title="Excluir evento"
				description="O evento sai da agenda com as subtarefas, os comentários, os anexos e as preferências de notificação. Você pode desfazer logo depois."
				confirmLabel="Excluir evento"
				pending={deleteEvent.isPending}
				onConfirm={remove}
				onClose={() => setConfirmandoExclusao(false)}
			/>
		</>
	);
}
