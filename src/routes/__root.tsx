import { createRootRoute, Outlet } from "@tanstack/react-router";
import { AppErrorBoundary } from "#/components/ui/AppErrorBoundary";

import "../styles.css";

export const Route = createRootRoute({
	component: RootComponent,
});

function RootComponent() {
	return (
		<AppErrorBoundary>
			<Outlet />
		</AppErrorBoundary>
	);
}
