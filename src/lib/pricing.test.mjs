import { describe, expect, test } from "bun:test";
import { getEditLockStatus } from "./pricing.ts";

const FIXED_NOW = Date.parse("2026-12-06T12:00:00.000Z");

function withFixedNow(callback) {
  const originalNow = Date.now;
  Date.now = () => FIXED_NOW;
  try {
    return callback();
  } finally {
    Date.now = originalNow;
  }
}

describe("getEditLockStatus", () => {
  test("allows recent edits when the platform restriction is disabled", () => {
    const status = withFixedNow(() => getEditLockStatus("2026-12-06T11:59:00.000Z", "live", false));
    expect(status).toEqual({ locked: false, nextEditAt: null, remainingMs: 0, label: "Editing available now" });
  });

  test("locks an item edited within the previous 24 hours", () => {
    const status = withFixedNow(() => getEditLockStatus("2026-12-05T17:12:00.000Z"));

    expect(status.locked).toBe(true);
    expect(status.nextEditAt).toBe("2026-12-06T17:12:00.000Z");
    expect(status.remainingMs).toBe(5 * 60 * 60 * 1000 + 12 * 60 * 1000);
    expect(status.label).toBe("Next edit available in 5h 12m");
  });

  test("allows rejected items immediately", () => {
    const status = withFixedNow(() => getEditLockStatus("2026-12-06T11:59:00.000Z", "rejected"));

    expect(status.locked).toBe(false);
    expect(status.nextEditAt).toBeNull();
    expect(status.remainingMs).toBe(0);
  });

  test("allows items with no prior edit timestamp", () => {
    const nullStatus = withFixedNow(() => getEditLockStatus(null));
    const undefinedStatus = withFixedNow(() => getEditLockStatus(undefined));

    expect(nullStatus.locked).toBe(false);
    expect(nullStatus.nextEditAt).toBeNull();
    expect(undefinedStatus.locked).toBe(false);
    expect(undefinedStatus.remainingMs).toBe(0);
  });

  test("unlocks exactly when 24 hours have elapsed", () => {
    const status = withFixedNow(() => getEditLockStatus("2026-12-05T12:00:00.000Z"));

    expect(status.locked).toBe(false);
    expect(status.nextEditAt).toBeNull();
    expect(status.remainingMs).toBe(0);
  });
});