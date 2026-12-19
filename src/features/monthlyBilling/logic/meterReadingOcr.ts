const parseOcrReading = (line: string): number | undefined => {
  const compact = line.replace(/[\s|:;]/g, "");
  let normalized: string;

  if (/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(compact)) {
    normalized = compact.replace(/,/g, "");
  } else if (/^\d+(?:\.\d+)?$/.test(compact)) {
    normalized = compact;
  } else if (/^\d+,\d+$/.test(compact)) {
    normalized = compact.replace(",", ".");
  } else {
    return undefined;
  }

  const reading = Number(normalized);
  return Number.isFinite(reading) ? reading : undefined;
};

/** Returns a reading only when OCR found exactly one value not below the prior reading. */
export const selectMeterReadingCandidate = (
  lines: string[],
  previousReading: number,
): number | undefined => {
  const candidates = new Set<number>();

  for (const line of lines) {
    const reading = parseOcrReading(line);
    if (reading !== undefined && reading >= previousReading) {
      candidates.add(reading);
    }
  }

  return candidates.size === 1 ? candidates.values().next().value : undefined;
};
