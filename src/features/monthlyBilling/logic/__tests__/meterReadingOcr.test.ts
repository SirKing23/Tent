import { selectMeterReadingCandidate } from "../meterReadingOcr";

describe("selectMeterReadingCandidate", () => {
  it("accepts a single reading and ignores duplicate OCR lines", () => {
    expect(
      selectMeterReadingCandidate(["Meter", "1,234.5", "1,234.5"], 1200),
    ).toBe(1234.5);
  });

  it("supports decimal commas and rejects readings below the previous value", () => {
    expect(selectMeterReadingCandidate(["123,5"], 123)).toBe(123.5);
    expect(selectMeterReadingCandidate(["99.9"], 100)).toBeUndefined();
  });

  it("does not guess when OCR finds multiple possible values", () => {
    expect(
      selectMeterReadingCandidate(["1234", "S/N", "5678"], 1000),
    ).toBeUndefined();
  });

  it("ignores numbers embedded in labels", () => {
    expect(
      selectMeterReadingCandidate(["Current: 1234", "Meter 5678"], 1000),
    ).toBeUndefined();
  });
});
