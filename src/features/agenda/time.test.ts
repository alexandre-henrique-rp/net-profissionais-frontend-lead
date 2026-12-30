import { describe, expect, it } from "vitest";
import { nextEventSlot, rescheduleError, rescheduleRange } from "./time";

describe("nextEventSlot", () => {
	it("no dia atual retorna agora + 30 minutos", () => {
		// 10:12 em São Paulo (UTC-3)
		const agora = new Date("2026-12-03T13:12:00.000Z");

		expect(nextEventSlot(agora, "2026-12-03")).toEqual({
			date: "2026-12-03",
			start: "10:42",
		});
	});

	it("em dia futuro mantém a data escolhida e usa o horário mais próximo do atual", () => {
		// 10:12 em São Paulo (UTC-3)
		const agora = new Date("2026-12-03T13:12:00.000Z");

		expect(nextEventSlot(agora, "2099-11-28")).toEqual({
			date: "2099-11-28",
			start: "10:42",
		});
	});

	it("na virada da meia-noite avança hoje para o dia seguinte e mantém o dia futuro", () => {
		// 23:40 em São Paulo (UTC-3) -> earliest = 00:10 do dia seguinte
		const agora = new Date("2026-12-04T02:40:00.000Z");

		expect(nextEventSlot(agora, "2026-12-03")).toEqual({
			date: "2026-12-04",
			start: "00:10",
		});
		expect(nextEventSlot(agora, "2099-11-28")).toEqual({
			date: "2099-11-28",
			start: "00:10",
		});
	});

	it("no limite 23:29 (earliest = 23:59) avança hoje para 00:00 e mantém o dia futuro com 00:00", () => {
		// 23:29 em São Paulo (UTC-3) -> earliest = 23:59
		const agora = new Date("2026-12-04T02:29:00.000Z");

		expect(nextEventSlot(agora, "2026-12-03")).toEqual({
			date: "2026-12-04",
			start: "00:00",
		});
		expect(nextEventSlot(agora, "2099-11-28")).toEqual({
			date: "2099-11-28",
			start: "00:00",
		});
	});
});

describe("reagendamento da agenda", () => {
	it("mantém a duração ao mover para outro dia e horário", () => {
		const faixa = rescheduleRange(
			{
				starts_at: "2020-01-10T17:00:00.000Z",
				ends_at: "2020-01-10T18:30:00.000Z",
			},
			"2099-05-04",
			10 * 60,
		);

		expect(
			new Date(faixa.ends_at).getTime() - new Date(faixa.starts_at).getTime(),
		).toBe(90 * 60_000);
		expect(new Date(faixa.starts_at).getTime()).toBeGreaterThan(Date.now());
	});

	it("recusa reagendar para o passado", () => {
		expect(rescheduleError("2020-01-01T10:00:00.000Z", new Date())).toMatch(
			/futuras/,
		);
		expect(rescheduleError("2099-01-01T10:00:00.000Z", new Date())).toBeNull();
	});
});
