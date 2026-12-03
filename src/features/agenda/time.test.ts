import { describe, expect, it } from "vitest";
import { rescheduleError, rescheduleRange } from "./time";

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
