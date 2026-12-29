import { useState } from "react";
import { apiAssetUrl } from "#/lib/api";

export type AvatarSize = "xs" | "sm" | "md" | "lg" | "xl";

const SIZES: Record<AvatarSize, string> = {
	xs: "size-5 text-[9px]",
	sm: "size-9 text-[13px]",
	md: "size-9 text-[13px]",
	lg: "size-11 text-[15px]",
	xl: "size-20 text-2xl",
};

const BACKGROUNDS = [
	"bg-accent-500",
	"bg-success-500",
	"bg-primary-500",
	"bg-brand-500",
];

export interface AvatarProps {
	name: string;
	src?: string | null;
	size?: AvatarSize;
	tone?: "accent" | "success" | "info" | "brand";
	className?: string;
}

/** Foto de perfil ou iniciais em círculo — mesma leitura do board de navegação do Penpot. */
export function Avatar({
	name,
	src,
	size = "md",
	tone,
	className = "",
}: AvatarProps) {
	const [failedSrc, setFailedSrc] = useState<string | null>(null);
	const resolvedSrc = apiAssetUrl(src);
	const imageFailed = resolvedSrc !== null && failedSrc === resolvedSrc;

	const initials = name
		.split(" ")
		.filter(Boolean)
		.slice(0, 2)
		.map((part) => part[0]?.toUpperCase() ?? "")
		.join("");

	const color = tone
		? `bg-${tone}-500`
		: BACKGROUNDS[name.length % BACKGROUNDS.length];

	if (resolvedSrc && !imageFailed) {
		return (
			<span
				aria-hidden
				className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-ink-soft ${SIZES[size]} ${className}`}
			>
				<img
					src={resolvedSrc}
					alt=""
					onError={() => setFailedSrc(resolvedSrc)}
					className="size-full object-cover"
				/>
			</span>
		);
	}

	return (
		<span
			aria-hidden
			className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white ${SIZES[size]} ${color} ${className}`}
		>
			{initials}
		</span>
	);
}
