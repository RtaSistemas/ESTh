import { describe, expect, it } from "vitest";
import { resolveVariable } from "../src/schema/types";

describe("resolveVariable", () => {
  it("resolves a reference ${name} when the variable exists", () => {
    expect(resolveVariable("${gameNameColor}", { gameNameColor: "445566FF" })).toBe("445566FF");
  });

  it("keeps the original reference if the variable is not in the dict", () => {
    expect(resolveVariable("${missing}", { gameNameColor: "445566FF" })).toBe("${missing}");
  });

  it("keeps the original reference if no variables were imported", () => {
    expect(resolveVariable("${gameNameColor}", undefined)).toBe("${gameNameColor}");
  });

  it("a literal value (not ${...}) passes directly, with or without a dict", () => {
    expect(resolveVariable("FFFFFFFF", { gameNameColor: "445566FF" })).toBe("FFFFFFFF");
    expect(resolveVariable("FFFFFFFF", undefined)).toBe("FFFFFFFF");
  });

  it("resolves a variable in the middle of a longer string", () => {
    // In the real theme.xml of Iconic:
    // "./_inc/images/${backgroundArtGradientImage}". A regex for complete strings
    // only would leave the reference unresolved.
    expect(
      resolveVariable("./_inc/images/${bgGradient}", { bgGradient: "gradient-dark.svg" })
    ).toBe("./_inc/images/gradient-dark.svg");
  });

  it("resolves more than one variable in the same string, each to its value", () => {
    expect(
      resolveVariable("${a}-${b}", { a: "1", b: "2" })
    ).toBe("1-2");
  });

  it("leaves the part whose variable does not exist unresolved", () => {
    expect(
      resolveVariable("./_inc/images/${missing}", { other: "x" })
    ).toBe("./_inc/images/${missing}");
  });
});
