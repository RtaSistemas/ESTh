import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { WarningsPanel } from "../src/components/WarningsPanel";

afterEach(cleanup);

describe("WarningsPanel", () => {
  it("does not appear without warnings", () => {
    const { container } = render(<WarningsPanel warnings={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it("shows the warnings open, with the repeated ones grouped", () => {
    render(<WarningsPanel warnings={["block <include>", "block <include>", "other"]} />);
    expect(screen.getByRole("button").textContent).toContain("3 warnings");
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "block <include> (×2)",
      "other",
    ]);
  });

  it("closes with a click and opens again when another theme is imported", () => {
    const { rerender } = render(<WarningsPanel warnings={["a"]} />);
    fireEvent.click(screen.getByRole("button"));
    expect(screen.queryByRole("list")).toBeNull();
    rerender(<WarningsPanel warnings={["b"]} />);
    expect(screen.queryByRole("list")).not.toBeNull();
  });
});
