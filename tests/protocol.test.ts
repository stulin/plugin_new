import { describe, expect, it } from "vitest";
import { MAX_FILL_ITEMS, parseFillItems } from "../src/content/protocol";

describe("content-script fill protocol", () => {
  it("accepts a bounded array of string ref/value pairs", () => {
    expect(parseFillItems([{ ref: "1-0", value: "Ada" }])).toEqual([
      { ref: "1-0", value: "Ada" },
    ]);
    expect(parseFillItems([{ ref: "1-0", value: "" }])).toEqual([
      { ref: "1-0", value: "" },
    ]);
  });

  it("rejects malformed, empty, oversized or excessively long payloads", () => {
    expect(parseFillItems(null)).toBeNull();
    expect(parseFillItems({})).toBeNull();
    expect(parseFillItems([])).toBeNull();
    expect(parseFillItems([null])).toBeNull();
    expect(parseFillItems([{ ref: 1, value: "Ada" }])).toBeNull();
    expect(parseFillItems([{ ref: "1-0", value: "x".repeat(20001) }])).toBeNull();
    expect(parseFillItems([{ ref: "x".repeat(129), value: "Ada" }])).toBeNull();
    expect(
      parseFillItems(
        Array.from({ length: MAX_FILL_ITEMS + 1 }, (_, index) => ({
          ref: `1-${index}`,
          value: "x",
        })),
      ),
    ).toBeNull();
  });
});
