import { describe, expect, it } from "vitest";
import { resolveNotificationLink } from "./api";

describe("link da notificação", () => {
	it("alerta de lead abre o funil com a gaveta do lead", () => {
		expect(resolveNotificationLink("/pipeline?lead=abc")).toEqual({
			to: "/pipeline",
			search: { view: "kanban", lead: "abc" },
		});
	});

	it("o formato antigo /leads/<id> cai no mesmo destino", () => {
		expect(resolveNotificationLink("/leads/abc")).toEqual({
			to: "/pipeline",
			search: { view: "kanban", lead: "abc" },
		});
	});

	it("outros links seguem como estão", () => {
		expect(resolveNotificationLink("/agenda")).toEqual({ to: "/agenda" });
	});
});
