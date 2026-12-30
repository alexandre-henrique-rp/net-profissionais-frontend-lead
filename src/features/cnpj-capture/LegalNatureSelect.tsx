import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { TextInput } from "#/components/ui/Field";
import { type CnpjLegalNatureOption, useCnpjLegalNatures } from "./api";
import { COMPACT_INPUT_OVERRIDE } from "./styles";

export interface LegalNatureSelectProps {
	selected: CnpjLegalNatureOption | null;
	onChange: (next: CnpjLegalNatureOption | null) => void;
	enabled: boolean;
}

/**
 * Combobox pesquisável de Natureza Jurídica alimentado por
 * `GET /v1/naturezas-juridicas` (sem consumo de cota mensal).
 */
export function LegalNatureSelect({
	selected,
	onChange,
	enabled,
}: LegalNatureSelectProps) {
	const containerRef = useRef<HTMLDivElement>(null);
	const listboxId = useId();
	const inputId = useId();

	const [query, setQuery] = useState("");
	const [debouncedQuery, setDebouncedQuery] = useState("");
	const [isOpen, setIsOpen] = useState(false);

	useEffect(() => {
		const trimmed = query.trim();
		if (trimmed.length === 0) {
			setDebouncedQuery("");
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

	const naturesQuery = useCnpjLegalNatures(debouncedQuery, enabled && isOpen);
	const options = naturesQuery.data ?? [];

	function selectOption(option: CnpjLegalNatureOption) {
		onChange(option);
		setQuery("");
		setDebouncedQuery("");
		setIsOpen(false);
	}

	function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
		if (event.key === "Escape") {
			setIsOpen(false);
		}
	}

	return (
		<div ref={containerRef} className="relative flex flex-col gap-1">
			<label htmlFor={inputId} className="text-xs font-bold text-ink-strong">
				Natureza Jurídica
			</label>

			<div className="relative">
				<TextInput
					id={inputId}
					aria-label="Natureza Jurídica"
					role="combobox"
					aria-expanded={isOpen}
					aria-controls={listboxId}
					aria-autocomplete="list"
					className={COMPACT_INPUT_OVERRIDE}
					placeholder="Código ou nome da natureza"
					value={query}
					disabled={!enabled}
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

				{isOpen && enabled ? (
					<div
						id={listboxId}
						role="listbox"
						aria-label="Sugestões de Natureza Jurídica"
						className="absolute left-0 right-0 top-full z-20 mt-1 max-h-56 overflow-auto rounded-md border border-grid bg-surface shadow-lg"
					>
						{naturesQuery.isLoading ? (
							<p className="px-3 py-2 text-xs text-ink-muted">
								Carregando naturezas jurídicas…
							</p>
						) : naturesQuery.isError ? (
							<p className="px-3 py-2 text-xs font-semibold text-brand-600">
								Não foi possível carregar as naturezas jurídicas.
							</p>
						) : options.length === 0 ? (
							<p className="px-3 py-2 text-xs text-ink-muted">
								Nenhuma natureza jurídica encontrada
								{debouncedQuery ? ` para "${debouncedQuery}"` : ""}.
							</p>
						) : (
							<ul>
								{options.map((item) => {
									const isSelected = selected?.id === item.id;
									return (
										<li key={item.id}>
											<button
												type="button"
												role="option"
												aria-selected={isSelected}
												onMouseDown={(e) => e.preventDefault()}
												onClick={() => selectOption(item)}
												className="flex w-full items-start justify-between gap-2 border-b border-line/60 px-3 py-2 text-left text-xs transition-colors last:border-b-0 hover:bg-ink-soft"
											>
												<span className="min-w-0">
													<strong className="font-mono text-ink-strong">
														{item.id}
													</strong>{" "}
													<span className="text-ink">— {item.descricao}</span>
												</span>
												{isSelected ? (
													<span className="shrink-0 rounded bg-accent-50 px-1.5 py-0.5 text-[10px] font-bold text-accent-500">
														Selecionada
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

			{selected ? (
				<div className="mt-0.5 flex flex-wrap gap-1.5">
					<span
						title={`${selected.id} — ${selected.descricao}`}
						className="inline-flex max-w-full items-center gap-1 rounded-full border border-accent-200 bg-accent-50 px-2.5 py-0.5 text-[11px] font-semibold text-accent-500"
					>
						<span className="truncate">
							<strong className="font-mono">{selected.id}</strong> —{" "}
							{selected.descricao}
						</span>
						<button
							type="button"
							aria-label="Remover natureza jurídica"
							onClick={() => onChange(null)}
							className="ml-0.5 shrink-0 font-bold hover:text-brand-600"
						>
							×
						</button>
					</span>
				</div>
			) : null}
		</div>
	);
}
