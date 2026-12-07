import { type FormEvent, useEffect, useState } from "react";
import { Button } from "#/components/ui/Button";
import { Dialog } from "#/components/ui/Dialog";
import { Field, TextInput } from "#/components/ui/Field";
import { Tabs } from "#/components/ui/Tabs";
import { useCepAutofill } from "#/features/leads/useCepAutofill";
import { type CnpjLookup, useCnpjLookup } from "#/features/leads-pool/api";
import {
	errorMessage,
	type LeadContact,
	type LeadDetail,
	type UpdateLeadInput,
	useUpdateLead,
} from "#/features/pipeline/api";
import {
	formatCep,
	formatDocument,
	formatPhone,
	maskCep,
	maskPhone,
	onlyDigits,
} from "#/lib/masks";

export interface LeadEditDialogProps {
	open: boolean;
	/** Ficha carregada da gaveta; `null` fecha o diálogo. */
	lead: LeadDetail | null;
	onClose: () => void;
	/** Chamado depois que `PATCH /leads/{id}` responde com a ficha atualizada. */
	onSaved?: (lead: LeadDetail) => void;
}

type Aba = "empresa" | "contatos" | "datas";

interface ContatoEditavel {
	id?: string;
	name: string;
	role: string;
	phone: string;
	email: string;
	is_primary: boolean;
	is_decision_maker: boolean;
}

interface DataEditavel {
	id?: string;
	date_type: "ANIVERSARIO_SOCIO" | "ANIVERSARIO_EMPRESA";
	day_month: string;
	description: string;
}

const TEMPERATURAS = [
	{ value: "QUENTE", label: "Quente" },
	{ value: "MORNO", label: "Morno" },
	{ value: "FRIO", label: "Frio" },
] as const;

/** Texto opcional: devolve `undefined` em vez de string vazia no payload. */
function opcional(valor: string): string | undefined {
	const limpo = valor.trim();

	return limpo === "" ? undefined : limpo;
}

function paraContato(contato: LeadContact): ContatoEditavel {
	return {
		id: contato.id,
		name: contato.name,
		role: contato.role ?? "",
		phone: formatPhone(contato.phone),
		email: contato.email ?? "",
		is_primary: contato.is_primary,
		is_decision_maker: contato.is_decision_maker,
	};
}

function paraData(data: {
	id: string;
	date_type: string;
	day_month: string;
	description: string | null;
}): DataEditavel {
	return {
		id: data.id,
		date_type:
			data.date_type === "ANIVERSARIO_SOCIO"
				? "ANIVERSARIO_SOCIO"
				: "ANIVERSARIO_EMPRESA",
		day_month: data.day_month,
		description: data.description ?? "",
	};
}

/**
 * Diálogo "Editar dados do lead" — botão `Editar dados` da gaveta
 * (`Tela 07-D.Overlays`, T5).
 *
 * Três abas como no Penpot: **Empresa e fiscal**, **Contatos** e **Datas
 * especiais**. O documento (CNPJ/CPF) aparece **travado**: ele identifica o
 * lead e o `upsert` do webhook depende dele — trocá-lo quebraria a
 * deduplicação (ADR-003).
 */
export function LeadEditDialog({
	open,
	lead,
	onClose,
	onSaved,
}: LeadEditDialogProps) {
	const [aba, setAba] = useState<Aba>("empresa");
	const [companyName, setCompanyName] = useState("");
	const [tradeName, setTradeName] = useState("");
	const [primaryCnae, setPrimaryCnae] = useState("");
	const [capitalSocial, setCapitalSocial] = useState("");
	const [postalCode, setPostalCode] = useState("");
	const [street, setStreet] = useState("");
	const [number, setNumber] = useState("");
	const [complement, setComplement] = useState("");
	const [neighborhood, setNeighborhood] = useState("");
	const [city, setCity] = useState("");
	const [state, setState] = useState("");
	const [companySize, setCompanySize] = useState("");
	const [temperature, setTemperature] = useState<string>("");
	const [contatos, setContatos] = useState<ContatoEditavel[]>([]);
	const [datas, setDatas] = useState<DataEditavel[]>([]);
	const [formError, setFormError] = useState<string | null>(null);

	const updateLead = useUpdateLead();
	const receitaLookup = useCnpjLookup();
	const [receita, setReceita] = useState<CnpjLookup | null>(null);
	const [receitaError, setReceitaError] = useState<string | null>(null);

	// O CEP completo sugere o endereço (ViaCEP); tudo segue editável à mão.
	const cep = useCepAutofill((address) => {
		if (address.street) setStreet(address.street);
		if (address.neighborhood) setNeighborhood(address.neighborhood);
		if (address.city) setCity(address.city);
		if (address.state) setState(address.state);
	});

	// Cada abertura recarrega o formulário a partir da ficha atual.
	useEffect(() => {
		if (!open || !lead) return;

		setAba("empresa");
		setCompanyName(lead.lead.company_name ?? "");
		setTradeName(lead.lead.trade_name ?? "");
		setPrimaryCnae(lead.lead.primary_cnae ?? "");
		setCapitalSocial(
			lead.lead.capital_social === null ? "" : String(lead.lead.capital_social),
		);
		setPostalCode(formatCep(lead.lead.postal_code));
		setStreet(lead.lead.street ?? "");
		setNumber(lead.lead.number ?? "");
		setComplement(lead.lead.complement ?? "");
		setNeighborhood(lead.lead.neighborhood ?? "");
		setCity(lead.lead.city ?? "");
		setState(lead.lead.state ?? "");
		setCompanySize(lead.lead.company_size ?? "");
		setTemperature(lead.lead.temperature ?? "");
		setContatos(lead.contacts.map(paraContato));
		setDatas(lead.special_dates.map(paraData));
		setFormError(null);
		cep.reset();
		setReceita(null);
		setReceitaError(null);
	}, [open, lead, cep.reset]);

	/** Campos da aba "Empresa" que a Receita pode atualizar. */
	function camposDaReceita(dados: CnpjLookup) {
		return [
			{
				label: "Razão social",
				atual: companyName,
				novo: dados.companyName ?? "",
				aplicar: setCompanyName,
			},
			{
				label: "Nome fantasia",
				atual: tradeName,
				novo: dados.tradeName ?? "",
				aplicar: setTradeName,
			},
			{
				label: "CNAE principal",
				atual: primaryCnae,
				novo: dados.primaryCnae ?? "",
				aplicar: setPrimaryCnae,
			},
			{
				label: "Capital social (R$)",
				atual: capitalSocial,
				novo: dados.capitalSocial === null ? "" : String(dados.capitalSocial),
				aplicar: setCapitalSocial,
			},
			{
				label: "Porte",
				atual: companySize,
				novo: dados.companySize ?? "",
				aplicar: setCompanySize,
			},
			{
				label: "CEP",
				atual: postalCode,
				novo: maskCep(dados.postalCode ?? ""),
				aplicar: setPostalCode,
			},
			{
				label: "Rua",
				atual: street,
				novo: dados.street ?? "",
				aplicar: setStreet,
			},
			{
				label: "Número",
				atual: number,
				novo: dados.number ?? "",
				aplicar: setNumber,
			},
			{
				label: "Complemento",
				atual: complement,
				novo: dados.complement ?? "",
				aplicar: setComplement,
			},
			{
				label: "Bairro",
				atual: neighborhood,
				novo: dados.neighborhood ?? "",
				aplicar: setNeighborhood,
			},
			{
				label: "Cidade",
				atual: city,
				novo: dados.city ?? "",
				aplicar: setCity,
			},
			{ label: "UF", atual: state, novo: dados.state ?? "", aplicar: setState },
		];
	}

	/** Só o que a Receita informa e que difere do formulário atual. */
	const mudancasDaReceita = receita
		? camposDaReceita(receita).filter(
				(campo) =>
					campo.novo.trim() !== "" &&
					onlyDigits(campo.novo) +
						campo.novo.toLowerCase().replace(/\d/g, "") !==
						onlyDigits(campo.atual) +
							campo.atual.trim().toLowerCase().replace(/\d/g, ""),
			)
		: [];

	function buscarNaReceita() {
		setReceita(null);
		setReceitaError(null);

		receitaLookup.mutate(lead?.lead.cnpj ?? "", {
			onSuccess: (dados) => setReceita(dados),
			onError: (error) => setReceitaError(errorMessage(error)),
		});
	}

	function aplicarReceita() {
		for (const campo of mudancasDaReceita) campo.aplicar(campo.novo);
		setReceita(null);
	}

	function handleClose() {
		setFormError(null);
		onClose();
	}

	function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!lead) return;

		setFormError(null);

		const payload: UpdateLeadInput = {
			version: lead.version,
			lead: {
				company_name: opcional(companyName),
				trade_name: opcional(tradeName),
				primary_cnae: opcional(primaryCnae),
				postal_code: opcional(onlyDigits(postalCode)),
				street: opcional(street),
				number: opcional(number),
				complement: opcional(complement),
				neighborhood: opcional(neighborhood),
				city: opcional(city),
				state: opcional(state),
				company_size: opcional(companySize),
				capital_social:
					capitalSocial === "" ? undefined : Number(capitalSocial),
				temperature:
					(opcional(temperature) as "QUENTE" | "MORNO" | "FRIO") ?? undefined,
			},
			contacts: contatos.map((contato) => ({
				...(contato.id ? { id: contato.id } : {}),
				name: contato.name.trim(),
				role: opcional(contato.role),
				phone: opcional(onlyDigits(contato.phone)),
				email: opcional(contato.email),
				is_primary: contato.is_primary,
				is_decision_maker: contato.is_decision_maker,
			})),
			special_dates: datas.map((data) => ({
				...(data.id ? { id: data.id } : {}),
				date_type: data.date_type,
				day_month: data.day_month.trim(),
				description: opcional(data.description),
			})),
		};

		updateLead.mutate(
			{ id: lead.id, ...payload },
			{
				onSuccess: (atualizado) => {
					onSaved?.(atualizado);
					onClose();
				},
				onError: (error) => setFormError(errorMessage(error)),
			},
		);
	}

	const documento = formatDocument(lead?.lead.cnpj ?? lead?.lead.cpf);

	return (
		<Dialog
			open={open}
			title="Editar dados do lead"
			description={
				lead
					? `${lead.lead.company_name ?? lead.lead.trade_name ?? "Lead"} · ${lead.lead.person_type === "PF" ? "CPF" : "CNPJ"}: ${documento || "não informado"}`
					: undefined
			}
			onClose={handleClose}
			className="sm:!max-w-[860px]"
		>
			<form className="grid gap-4" onSubmit={submit}>
				<Tabs
					items={[
						{ value: "empresa", label: "Empresa e fiscal" },
						{ value: "contatos", label: `Contatos (${contatos.length})` },
						{ value: "datas", label: `Datas especiais (${datas.length})` },
					]}
					value={aba}
					onChange={(valor) => setAba(valor as Aba)}
				/>

				{aba === "empresa" ? (
					<div className="grid gap-4">
						{lead?.lead.person_type !== "PF" && lead?.lead.cnpj ? (
							<div className="grid gap-2 rounded-lg border border-line bg-canvas p-3">
								<div className="flex flex-wrap items-center justify-between gap-2">
									<p className="text-[12px] text-ink-muted">
										Atualiza os dados fiscais e o endereço a partir da Receita
										Federal. Os contatos não são alterados.
									</p>
									<Button
										type="button"
										size="sm"
										variant="outline"
										disabled={receitaLookup.isPending}
										onClick={buscarNaReceita}
									>
										{receitaLookup.isPending
											? "Consultando…"
											: "🔍 Atualizar pela Receita"}
									</Button>
								</div>

								{receitaError ? (
									<p
										role="alert"
										className="text-[12px] font-semibold text-brand-600"
									>
										{receitaError}
									</p>
								) : null}

								{receita && mudancasDaReceita.length === 0 ? (
									<output className="text-[12px] font-semibold text-ink-strong">
										Os dados já estão iguais aos da Receita.
									</output>
								) : null}

								{receita && mudancasDaReceita.length > 0 ? (
									<div className="grid gap-2">
										<p className="text-[12px] font-bold text-ink-strong">
											A Receita informa{" "}
											{mudancasDaReceita.length === 1
												? "1 diferença"
												: `${mudancasDaReceita.length} diferenças`}
											:
										</p>
										<ul className="grid gap-1 text-[12px]">
											{mudancasDaReceita.map((campo) => (
												<li key={campo.label}>
													<span className="font-semibold text-ink-strong">
														{campo.label}:
													</span>{" "}
													<span className="text-ink-muted line-through">
														{campo.atual.trim() || "vazio"}
													</span>{" "}
													→ <span className="font-semibold">{campo.novo}</span>
												</li>
											))}
										</ul>
										<p className="text-[11px] text-ink-muted">
											Aplicar só preenche o formulário. Nada é gravado até você
											clicar em Salvar.
										</p>
										<div className="flex flex-wrap gap-2">
											<Button type="button" size="sm" onClick={aplicarReceita}>
												Aplicar no formulário
											</Button>
											<Button
												type="button"
												size="sm"
												variant="ghost"
												onClick={() => setReceita(null)}
											>
												Descartar
											</Button>
										</div>
									</div>
								) : null}
							</div>
						) : null}
						<div className="grid gap-3 sm:grid-cols-2">
							<Field label="Razão social">
								<TextInput
									value={companyName}
									onChange={(event) => setCompanyName(event.target.value)}
								/>
							</Field>
							<Field label="Nome fantasia">
								<TextInput
									value={tradeName}
									onChange={(event) => setTradeName(event.target.value)}
								/>
							</Field>
						</div>

						<div className="grid gap-3 sm:grid-cols-2">
							<Field
								label={lead?.lead.person_type === "PF" ? "CPF" : "CNPJ"}
								hint="O documento identifica o lead e não muda por edição."
							>
								<TextInput value={documento} disabled readOnly />
							</Field>
							<Field label="CNAE principal">
								<TextInput
									value={primaryCnae}
									onChange={(event) => setPrimaryCnae(event.target.value)}
								/>
							</Field>
						</div>

						<div className="grid gap-3 sm:grid-cols-2">
							<Field label="Capital social (R$)">
								<TextInput
									value={capitalSocial}
									inputMode="numeric"
									onChange={(event) => setCapitalSocial(event.target.value)}
								/>
							</Field>
							<Field label="Porte">
								<TextInput
									value={companySize}
									onChange={(event) => setCompanySize(event.target.value)}
								/>
							</Field>
						</div>

						<div className="grid gap-2">
							<span className="block text-[12px] font-bold text-ink-strong">
								Temperatura
							</span>
							<div className="flex gap-1.5 rounded-lg bg-ink-soft p-1">
								{TEMPERATURAS.map((opcao) => (
									<button
										key={opcao.value}
										type="button"
										aria-pressed={temperature === opcao.value}
										onClick={() => setTemperature(opcao.value)}
										className={`flex-1 rounded-md px-3 py-1.5 text-[13px] transition-colors ${
											temperature === opcao.value
												? "bg-surface font-bold text-ink-strong shadow-xs"
												: "font-semibold text-ink hover:bg-surface/60"
										}`}
									>
										{opcao.label}
									</button>
								))}
							</div>
						</div>

						<div className="grid gap-3 sm:grid-cols-3">
							<Field
								label="CEP"
								hint={
									cep.status === "loading"
										? "Buscando endereço…"
										: cep.status === "found"
											? "Endereço preenchido pelo CEP. Você pode ajustar."
											: cep.status === "not-found"
												? "CEP não encontrado. Preencha o endereço à mão."
												: undefined
								}
							>
								<TextInput
									inputMode="numeric"
									value={postalCode}
									placeholder="00000-000"
									onChange={(event) => {
										const mascarado = maskCep(event.target.value);
										setPostalCode(mascarado);
										cep.check(mascarado);
									}}
								/>
							</Field>
							<Field label="Rua">
								<TextInput
									value={street}
									onChange={(event) => setStreet(event.target.value)}
								/>
							</Field>
							<Field label="Número">
								<TextInput
									value={number}
									onChange={(event) => setNumber(event.target.value)}
								/>
							</Field>
						</div>

						<div className="grid gap-3 sm:grid-cols-3">
							<Field label="Complemento">
								<TextInput
									value={complement}
									onChange={(event) => setComplement(event.target.value)}
								/>
							</Field>
							<Field label="Bairro">
								<TextInput
									value={neighborhood}
									onChange={(event) => setNeighborhood(event.target.value)}
								/>
							</Field>
							<Field label="UF">
								<TextInput
									value={state}
									maxLength={2}
									onChange={(event) =>
										setState(event.target.value.toUpperCase())
									}
								/>
							</Field>
						</div>

						<Field label="Cidade">
							<TextInput
								value={city}
								onChange={(event) => setCity(event.target.value)}
							/>
						</Field>
					</div>
				) : null}

				{aba === "contatos" ? (
					<div className="grid gap-3">
						{contatos.length === 0 ? (
							<p className="rounded-lg border border-dashed border-line-strong p-4 text-[13px] text-ink-muted">
								Nenhum contato cadastrado. Adicione quem você fala com esse
								lead.
							</p>
						) : null}

						{contatos.map((contato, indice) => (
							<div
								key={contato.id ?? `novo-${indice}`}
								className="grid gap-3 rounded-lg border border-line bg-surface p-3 sm:grid-cols-2"
							>
								<Field label="Nome">
									<TextInput
										value={contato.name}
										onChange={(event) =>
											setContatos((atuais) =>
												atuais.map((item, i) =>
													i === indice
														? { ...item, name: event.target.value }
														: item,
												),
											)
										}
									/>
								</Field>
								<Field label="Função">
									<TextInput
										value={contato.role}
										onChange={(event) =>
											setContatos((atuais) =>
												atuais.map((item, i) =>
													i === indice
														? { ...item, role: event.target.value }
														: item,
												),
											)
										}
									/>
								</Field>
								<Field label="Telefone">
									<TextInput
										type="tel"
										inputMode="tel"
										value={contato.phone}
										onChange={(event) =>
											setContatos((atuais) =>
												atuais.map((item, i) =>
													i === indice
														? { ...item, phone: maskPhone(event.target.value) }
														: item,
												),
											)
										}
									/>
								</Field>
								<Field label="E-mail">
									<TextInput
										value={contato.email}
										onChange={(event) =>
											setContatos((atuais) =>
												atuais.map((item, i) =>
													i === indice
														? { ...item, email: event.target.value }
														: item,
												),
											)
										}
									/>
								</Field>
								<label className="flex min-h-10 items-center gap-2 text-[12px] font-semibold text-ink">
									<input
										type="checkbox"
										checked={contato.is_primary}
										onChange={(event) =>
											setContatos((atuais) =>
												atuais.map((item, i) =>
													i === indice
														? { ...item, is_primary: event.target.checked }
														: item,
												),
											)
										}
									/>
									Contato principal
								</label>
								<label className="flex min-h-10 items-center gap-2 text-[12px] font-semibold text-ink">
									<input
										type="checkbox"
										checked={contato.is_decision_maker}
										onChange={(event) =>
											setContatos((atuais) =>
												atuais.map((item, i) =>
													i === indice
														? {
																...item,
																is_decision_maker: event.target.checked,
															}
														: item,
												),
											)
										}
									/>
									Decisor
								</label>
							</div>
						))}

						<Button
							type="button"
							variant="outline"
							onClick={() =>
								setContatos((atuais) => [
									...atuais,
									{
										name: "",
										role: "",
										phone: "",
										email: "",
										is_primary: false,
										is_decision_maker: false,
									},
								])
							}
						>
							+ Adicionar contato
						</Button>
					</div>
				) : null}

				{aba === "datas" ? (
					<div className="grid gap-3">
						{datas.length === 0 ? (
							<p className="rounded-lg border border-dashed border-line-strong p-4 text-[13px] text-ink-muted">
								Nenhuma data especial cadastrada. Aniversário de sócio ou da
								empresa ajudam a marcar o contato.
							</p>
						) : null}

						{datas.map((data, indice) => (
							<div
								key={data.id ?? `nova-${indice}`}
								className="grid gap-3 rounded-lg border border-line bg-surface p-3 sm:grid-cols-3"
							>
								<Field label="Tipo">
									<select
										value={data.date_type}
										onChange={(event) =>
											setDatas((atuais) =>
												atuais.map((item, i) =>
													i === indice
														? {
																...item,
																date_type: event.target
																	.value as DataEditavel["date_type"],
															}
														: item,
												),
											)
										}
										className="h-11 w-full rounded-md border border-line-strong bg-canvas px-4 text-[13px] font-semibold text-ink-strong outline-none focus:border-accent-500"
									>
										<option value="ANIVERSARIO_EMPRESA">
											Aniversário da empresa
										</option>
										<option value="ANIVERSARIO_SOCIO">
											Aniversário do sócio
										</option>
									</select>
								</Field>
								<Field label="Dia e mês">
									<TextInput
										value={data.day_month}
										placeholder="DD/MM"
										onChange={(event) =>
											setDatas((atuais) =>
												atuais.map((item, i) =>
													i === indice
														? { ...item, day_month: event.target.value }
														: item,
												),
											)
										}
									/>
								</Field>
								<Field label="Descrição">
									<TextInput
										value={data.description}
										onChange={(event) =>
											setDatas((atuais) =>
												atuais.map((item, i) =>
													i === indice
														? { ...item, description: event.target.value }
														: item,
												),
											)
										}
									/>
								</Field>
							</div>
						))}

						<Button
							type="button"
							variant="outline"
							onClick={() =>
								setDatas((atuais) => [
									...atuais,
									{
										date_type: "ANIVERSARIO_EMPRESA",
										day_month: "",
										description: "",
									},
								])
							}
						>
							+ Adicionar data
						</Button>
					</div>
				) : null}

				{formError ? (
					<p
						role="alert"
						className="rounded-md border border-brand-500 bg-brand-50 px-3 py-2 text-[12px] font-semibold text-brand-600"
					>
						{formError}
					</p>
				) : null}

				<div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">
					<Button type="button" variant="ghost" onClick={handleClose}>
						Cancelar
					</Button>
					<Button type="submit" disabled={updateLead.isPending}>
						{updateLead.isPending ? "Salvando…" : "Salvar"}
					</Button>
				</div>
			</form>
		</Dialog>
	);
}
