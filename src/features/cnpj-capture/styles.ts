/**
 * Classes compartilhadas dos controles da tela de Captura por CNPJ.
 *
 * Altura compacta (`h-9`) e contraste reforçado (`bg-ink-soft` + `border-grid`)
 * para distinguir claramente os campos do fundo branco (`bg-surface`) e entre
 * si, preservando leitura em tema claro e escuro.
 */
export const COMPACT_INPUT_OVERRIDE =
	"h-9! rounded-md! border-grid! bg-ink-soft! px-3! text-[13px]! font-semibold! text-ink-strong! placeholder:text-ink-dim! hover:border-ink-muted! focus:border-primary-500! focus:bg-surface! focus:ring-2 focus:ring-primary-500/20 disabled:cursor-not-allowed disabled:opacity-60";

export const COMPACT_SELECT_CLASS =
	"h-9 w-full min-w-0 rounded-md border border-grid bg-ink-soft px-3 text-[13px] font-semibold text-ink-strong outline-none transition-colors hover:border-ink-muted focus:border-primary-500 focus:bg-surface focus:ring-2 focus:ring-primary-500/20 disabled:cursor-not-allowed disabled:opacity-60";
