import type { ReactNode } from "react";
import { Dialog } from "./Dialog";

export interface DrawerProps {
	open: boolean;
	title: string;
	description?: string;
	onClose: () => void;
	children: ReactNode;
	className?: string;
}

export function Drawer({
	open,
	title,
	description,
	onClose,
	children,
	className = "",
}: DrawerProps) {
	return (
		<Dialog
			open={open}
			title={title}
			description={description}
			onClose={onClose}
			variant="sheet"
			className={`sm:max-w-[600px] ${className}`}
		>
			{children}
		</Dialog>
	);
}
