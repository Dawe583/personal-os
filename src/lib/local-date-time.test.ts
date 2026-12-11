import { describe, expect, it } from "vitest";
import { formatUtcOffset, localDateTimeCandidates } from "./local-date-time";

describe("localDateTimeCandidates", () => {
  const prague = "Europe/Prague";

  it("returns both chronological instants for the repeated autumn hour", () => {
    expect(localDateTimeCandidates("2027-10-31", "02:30", prague)).toEqual([
      { instant: "2027-10-31T00:30:00.000Z", offsetSeconds: 7200 },
      { instant: "2027-10-31T01:30:00.000Z", offsetSeconds: 3600 },
    ]);
  });

  it("returns one instant for ordinary local time and none for the skipped spring hour", () => {
    expect(localDateTimeCandidates("2027-10-31", "03:30", prague)).toEqual([
      { instant: "2027-10-31T02:30:00.000Z", offsetSeconds: 3600 },
    ]);
    expect(localDateTimeCandidates("2027-03-28", "02:30", prague)).toEqual([]);
  });

  it("rejects malformed calendar fields and formats signed UTC offsets", () => {
    expect(localDateTimeCandidates("2027-02-30", "02:30", prague)).toEqual([]);
    expect(localDateTimeCandidates("2027-10-31", "24:00", prague)).toEqual([]);
    expect(formatUtcOffset(7200)).toBe("UTC+02:00");
    expect(formatUtcOffset(3600)).toBe("UTC+01:00");
    expect(formatUtcOffset(-12600)).toBe("UTC−03:30");
  });
});
