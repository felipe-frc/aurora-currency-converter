import { describe, expect, it, vi } from "vitest";
import {
  buildSafeCsv,
  calculateSimpleMovingAverage,
  downloadCsv,
  sanitizeCsvCell,
} from "@/utils/csvExport";

describe("csvExport", () => {
  it("neutralizes formula injection prefixes", () => {
    expect(sanitizeCsvCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(sanitizeCsvCell("+1+1")).toBe("'+1+1");
    expect(sanitizeCsvCell("-10")).toBe("'-10");
    expect(sanitizeCsvCell("@SUM(A1:A2)")).toBe("'@SUM(A1:A2)");
  });

  it("escapes commas and double quotes per RFC 4180", () => {
    expect(sanitizeCsvCell('a, "b"')).toBe('"a, ""b"""');
    expect(sanitizeCsvCell(null)).toBe("");
  });

  it("builds multi-line CSV safely", () => {
    const csv = buildSafeCsv(["Date", "Rate"], [["2026-01-01", "5.50"]]);
    expect(csv).toBe("Date,Rate\r\n2026-01-01,5.50");
  });

  it("triggers browser download and revokes object URL", () => {
    const createUrl = vi.fn(() => "blob:aurora-test");
    const revokeUrl = vi.fn();
    vi.stubGlobal("URL", { createObjectURL: createUrl, revokeObjectURL: revokeUrl });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    downloadCsv("rates", ["Date", "Rate"], [["2026-01-01", 5.5]]);

    expect(createUrl).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeUrl).toHaveBeenCalledWith("blob:aurora-test");
    clickSpy.mockRestore();
    vi.unstubAllGlobals();
  });

  it("calculates simple moving average accurately", () => {
    const sma = calculateSimpleMovingAverage(
      [
        { time: "2026-01-01", value: 10 },
        { time: "2026-01-02", value: 20 },
        { time: "2026-01-03", value: 30 },
        { time: "2026-01-04", value: 40 },
      ],
      3
    );
    expect(sma).toEqual([
      { time: "2026-01-03", value: 20 },
      { time: "2026-01-04", value: 30 },
    ]);
    expect(calculateSimpleMovingAverage([{ time: "2026-01-01", value: 10 }], 3)).toEqual([]);
  });
});
