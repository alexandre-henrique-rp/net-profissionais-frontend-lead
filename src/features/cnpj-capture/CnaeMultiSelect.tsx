import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { TextInput } from "#/components/ui/Field";
import { type CnpjCnaeOption, useCnpjCnaes } from "./api";
import { COMPACT_INPUT_OVERRIDE } from "./styles";

export interface CnaeMultiSelectProps {
	label: string;
	ariaLabel: string;
	placeholder: string;
	hint?: string;
	selected: CnpjCnaeOption[];
	onChange: (next: CnpjCnaeOption[]) => void;
	enabled: boolean;
	maxItems?: number;
}

/**
 * Seletor dinâmico de múltiplos CNAEs com busca por código, prefixo ou
 * proximidade terminológica (ex.: "ti", "odonto", "construção").
 */
export function CnaeMultiSelect({
	label,
	ariaLabel,
	placeholder,
	hint,
	selected,
	onChange,
	enabled,
	maxItems = 10,
}: CnaeMultiSelectProps) {
	const containerRef = useRef<HTMLDivElement>(null);
	const inputRef = useRef<HTMLInputElement>(null);
	const listboxId = useId();
	const inputId = useId();

	const [query, setQuery] = useState("");
	const [debouncedQuery, setDebouncedQuery] = useState("");
	const [isOpen, setIsOpen] = useState(false);

	useEffect(() => {
		const trimmed = query.trim();
		const digits = trimmed.replace(/\D/g, "");
		if (
			trimmed.length === 0 ||
			(digits.length === 7 && /^\d+$/.test(trimmed))
		) {
			setDebouncedQuery(trimmed);
			return;
		}
		const timer = window.setTimeout(() => {
			setDebouncedQuery(trimmed);
		}, 180);
		return () => window.clearTimeout(timer);
	}, [query]);

	useEffect(() => {
		if (!isOpen) return;
		function handleOutsideClick(event: MouseEvent) {
			if (
				containerRef.current &&
				!containerRef.current.contains(event.target as Node)
			) {
				setIsOpen(false);
			}
		}
		document.addEventListener("mousedown", handleOutsideClick);
		return () => document.removeEventListener("mousedown", handleOutsideClick);
	}, [isOpen]);

	const cnaesQuery = useCnpjCnaes(debouncedQuery, enabled && isOpen);
	const options = cnaesQuery.data ?? [];
	const limitReached = selected.length >= maxItems;

	function addCnae(option: CnpjCnaeOption) {
		if (
			selected.some((item) => item.codigo === option.codigo) ||
			selected.length >= maxItems
		) {
			return;
		}
		onChange([...selected, option]);
		setQuery("");
		setDebouncedQuery("");
		inputRef.current?.focus();
	}

	function removeCnae(codigo: string) {
		onChange(selected.filter((item) => item.codigo !== codigo));
	}

	function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
		if (event.key === "Escape") {
			setIsOpen(false);
			return;
		}
		if (event.key === "Enter") {
			const trimmed = query.trim();
			const digits = trimmed.replace(/\D/g, "");
			if (digits.length === 7 && /^\d+$/.test(trimmed)) {
				event.preventDefault();
				const match = options.find((item) => item.codigo === digits);
				addCnae(
					match ?? {
						codigo: digits,
						descricao: `CNAE ${digits}`,
					},
				);
			}
		}
	}

	return (
		<div ref={containerRef} className="relative flex flex-col gap-1">
			<div className="flex items-center justify-between gap-2">
				<label htmlFor={inputId} className="text-xs font-bold text-ink-strong">
					{label}
				</label>
				{selected.length > 0 ? (
					<span className="text-[11px] font-semibold text-ink-muted">
						{selected.length}/{maxItems} selecionado(s)
					</span>
				) : null}
			</div>

			<div className="relative">
				<TextInput
					ref={inputRef}
					id={inputId}
					aria-label={ariaLabel}
					role="combobox"
					aria-expanded={isOpen}
					aria-controls={listboxId}
					aria-autocomplete="list"
					className={COMPACT_INPUT_OVERRIDE}
					placeholder={
						limitReached ? `Limite de ${maxItems} CNAEs atingido` : placeholder
					}
					value={query}
					disabled={!enabled || limitReached}
					onFocus={() => setIsOpen(true)}
					onClick={() => setIsOpen(true)}
					onBlur={(e) => {
						if (
							e.relatedTarget instanceof Node &&
							containerRef.current?.contains(e.relatedTarget)
						) {
							return;
						}
						setIsOpen(false);
					}}
					onChange={(e) => {
						setQuery(e.target.value);
						if (!isOpen) setIsOpen(true);
					}}
					onKeyDown={handleKeyDown}
				/>

				{isOpen && enabled && !limitReached ? (
					<div
						id={listboxId}
						role="listbox"
						aria-label={`Sugestões de ${label}`}
						className="absolute left-0 right-0 top-full z-20 mt-1 max-h-56 overflow-auto rounded-md border border-grid bg-surface shadow-lg"
					>
						{cnaesQuery.isLoading ? (
							<p className="px-3 py-2 text-xs text-ink-muted">
								Carregando CNAEs…
							</p>
						) : cnaesQuery.isError ? (
							<p className="px-3 py-2 text-xs font-semibold text-brand-600">
								Não foi possível carregar o catálogo de CNAEs.
							</p>
						) : options.length === 0 ? (
							<p className="px-3 py-2 text-xs text-ink-muted">
								Nenhum CNAE encontrado
								{debouncedQuery ? ` para "${debouncedQuery}"` : ""}.
							</p>
						) : (
							<ul>
								{options.map((cnae) => {
									const alreadySelected = selected.some(
										(item) => item.codigo === cnae.codigo,
									);
									return (
										<li key={cnae.codigo}>
											<button
												type="button"
												role="option"
												aria-selected={alreadySelected}
												disabled={alreadySelected}
												onMouseDown={(e) => e.preventDefault()}
												onClick={() => addCnae(cnae)}
												className="flex w-full items-start justify-between gap-2 border-b border-line/60 px-3 py-2 text-left text-xs transition-colors last:border-b-0 hover:bg-ink-soft disabled:cursor-not-allowed disabled:opacity-55"
											>
												<span className="min-w-0">
													<strong className="font-mono text-ink-strong">
														{cnae.codigo}
													</strong>{" "}
													<span className="text-ink">— {cnae.descricao}</span>
												</span>
												{alreadySelected ? (
													<span className="shrink-0 rounded bg-accent-50 px-1.5 py-0.5 text-[10px] font-bold text-accent-500">
														Selecionado
													</span>
												) : null}
											</button>
										</li>
									);
								})}
							</ul>
						)}
					</div>
				) : null}
			</div>

			{hint ? (
				<p className="text-[11px] leading-snug text-ink">{hint}</p>
			) : null}

			{selected.length > 0 ? (
				<div className="mt-0.5 flex flex-wrap gap-1.5">
					{selected.map((cnae) => (
						<span
							key={cnae.codigo}
							title={`${cnae.codigo} — ${cnae.descricao}`}
							className="inline-flex max-w-full items-center gap-1 rounded-full border border-accent-200 bg-accent-50 px-2.5 py-0.5 text-[11px] font-semibold text-accent-500"
						>
							<span className="truncate">
								<strong className="font-mono">{cnae.codigo}</strong> —{" "}
								{cnae.descricao}
							</span>
							<button
								type="button"
								aria-label={`Remover CNAE ${cnae.codigo}`}
								onClick={() => removeCnae(cnae.codigo)}
								className="ml-0.5 shrink-0 font-bold hover:text-brand-600"
							>
								×
							</button>
						</span>
					))}
				</div>
			) : null}
		</div>
	);
}
