import { describe, expect, it } from "vitest";
import { bidAmountSchema, hasValidPrecision, roundBid } from "./money.js";

describe("bidAmountSchema", () => {
  it("accepts valid 2-decimal bids in range", () => {
    for (const v of [0.01, 1, 9.99, 12345.67, 999_999_999]) {
      expect(bidAmountSchema.safeParse(v).success).toBe(true);
    }
  });
  it("rejects below minimum", () => {
    expect(bidAmountSchema.safeParse(0).success).toBe(false);
    expect(bidAmountSchema.safeParse(0.009).success).toBe(false);
  });
  it("rejects above maximum", () => {
    expect(bidAmountSchema.safeParse(1_000_000_000).success).toBe(false);
  });
  it("rejects more than 2 decimals", () => {
    expect(bidAmountSchema.safeParse(1.234).success).toBe(false);
  });
  it("rejects non-finite and negatives", () => {
    expect(bidAmountSchema.safeParse(NaN).success).toBe(false);
    expect(bidAmountSchema.safeParse(Infinity).success).toBe(false);
    expect(bidAmountSchema.safeParse(-5).success).toBe(false);
  });
});

describe("precision helpers", () => {
  it("hasValidPrecision", () => {
    expect(hasValidPrecision(1.23)).toBe(true);
    expect(hasValidPrecision(1.2)).toBe(true);
    expect(hasValidPrecision(1.235)).toBe(false);
  });
  it("roundBid rounds to 2 decimals", () => {
    expect(roundBid(1.234)).toBe(1.23);
    expect(roundBid(1.239)).toBeCloseTo(1.24, 10);
  });
});
