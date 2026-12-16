export interface TabItem<T extends string> {
	value: T;
	label: string;
}

export interface TabsProps<T extends string> {
	items: TabItem<T>[];
	value: T;
	onChange: (value: T) => void;
	className?: string;
	tone?: "accent" | "brand";
}

/**
 * Trilha de abas — mesma leitura do card de login do Penpot: trilho cinza,
 * aba ativa preenchida e texto em cima.
 */
export function Tabs<T extends string>({
	items,
	value,
	onChange,
	className = "",
	tone = "accent",
}: TabsProps<T>) {
	const trackStyle =
		tone === "brand"
			? "min-h-[42px] gap-0 bg-ink-soft p-[3px]"
			: "min-h-[44px] gap-1.5 bg-ink-soft p-1";
	const tabStyle =
		tone === "brand"
			? "min-h-[34px] px-2.5 py-1.5 text-[12px]"
			: "min-h-[36px] px-2.5 py-1.5 text-[12px] sm:text-[13px]";

	return (
		<div
			role="tablist"
			className={`flex items-center overflow-x-auto overscroll-x-contain rounded-lg border border-line ${trackStyle} ${className}`}
		>
			{items.map((item) => {
				const active = item.value === value;
				const activeBg =
					tone === "brand"
						? "bg-gradient-to-br from-brand-500 to-brand-600 font-bold text-white shadow-xs"
						: "bg-accent-500 font-bold text-white shadow-xs";
				const inactiveText =
					tone === "brand"
						? "font-semibold text-brand-ink hover:bg-surface/60"
						: "font-semibold text-ink hover:bg-surface/60";

				return (
					<button
						key={item.value}
						type="button"
						role="tab"
						aria-selected={active}
						onClick={() => onChange(item.value)}
						className={`shrink-0 flex-1 whitespace-nowrap rounded-md text-center leading-tight transition-colors ${tabStyle} ${
							active ? activeBg : inactiveText
						}`}
					>
						{item.label}
					</button>
				);
			})}
		</div>
	);
}
