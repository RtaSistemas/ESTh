// The central rule of the Inspector (CLAUDE.md): it knows no element type, it only
// chooses the input by the PropType. A fake ElementDef with one property of each
// type covers all branches of the component without a real element of the schema.

import { describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach } from "vitest";
import { Inspector } from "../src/components/Inspector";
import type { ElementDef, ThemeElement } from "../src/schema/types";

afterEach(cleanup);

const ELEMENT_DEF: ElementDef = {
  group: "secondary",
  views: ["gamelist"],
  instancesPerView: "multiple",
  defaultZIndex: 30,
  properties: [
    { name: "pos", type: "NORMALIZED_PAIR", default: [0, 0], minValue: null, maxValue: null, validValues: null, onlyWhen: null },
    { name: "zIndex", type: "UNSIGNED_INTEGER", default: 30, minValue: 0, maxValue: null, validValues: null, onlyWhen: null },
    { name: "tile", type: "BOOLEAN", default: false, minValue: null, maxValue: null, validValues: null, onlyWhen: null },
    { name: "color", type: "COLOR", default: "FFFFFFFF", minValue: null, maxValue: null, validValues: null, onlyWhen: null },
    {
      name: "horizontalAlignment",
      type: "STRING",
      default: "left",
      minValue: null,
      maxValue: null,
      validValues: ["left", "center", "right"],
      onlyWhen: null,
    },
    { name: "path", type: "PATH", default: "", minValue: null, maxValue: null, validValues: null, onlyWhen: null },
  ],
};

const ELEMENT: ThemeElement = {
  type: "image",
  name: "frame1",
  properties: {
    pos: [0.5, 0.25],
    zIndex: 10,
    tile: true,
    color: "112233FF",
    horizontalAlignment: "center",
    path: "./core/frame.png",
  },
};

describe("Inspector: states without an element", () => {
  it("shows 'Select an element' when nothing is selected", () => {
    render(<Inspector element={null} elementDef={null} onChange={vi.fn()} />);
    expect(screen.getByText(/Select an element on the canvas/)).toBeInTheDocument();
  });

  it("shows the count when multiSelectedCount > 1, even with element/elementDef", () => {
    render(
      <Inspector element={ELEMENT} elementDef={ELEMENT_DEF} multiSelectedCount={3} onChange={vi.fn()} />
    );
    expect(screen.getByText(/3 elements selected/)).toBeInTheDocument();
    expect(screen.queryByText("image")).not.toBeInTheDocument();
  });

  it("edits normally when multiSelectedCount is 1 or 0", () => {
    render(<Inspector element={ELEMENT} elementDef={ELEMENT_DEF} multiSelectedCount={1} onChange={vi.fn()} />);
    expect(screen.getByText("image")).toBeInTheDocument();
  });
});

describe("Inspector: choice of the input by PropType", () => {
  it("NORMALIZED_PAIR: two number inputs with the X/Y values", () => {
    render(<Inspector element={ELEMENT} elementDef={ELEMENT_DEF} onChange={vi.fn()} />);
    const posRow = screen.getByText("pos").closest(".prop-row")!;
    const inputs = posRow.querySelectorAll("input");
    expect(inputs).toHaveLength(2);
    expect((inputs[0] as HTMLInputElement).value).toBe("0.5");
    expect((inputs[1] as HTMLInputElement).value).toBe("0.25");
  });

  it("NORMALIZED_PAIR: an edit of X calls onChange with [newX, oldY]", () => {
    const onChange = vi.fn();
    render(<Inspector element={ELEMENT} elementDef={ELEMENT_DEF} onChange={onChange} />);
    const posRow = screen.getByText("pos").closest(".prop-row")!;
    const [xInput] = posRow.querySelectorAll("input");
    fireEvent.change(xInput, { target: { value: "0.75" } });
    expect(onChange).toHaveBeenCalledWith("pos", [0.75, 0.25]);
  });

  it("UNSIGNED_INTEGER: number input that obeys minValue", () => {
    render(<Inspector element={ELEMENT} elementDef={ELEMENT_DEF} onChange={vi.fn()} />);
    const row = screen.getByText("zIndex").closest(".prop-row")!;
    const input = row.querySelector("input") as HTMLInputElement;
    expect(input.value).toBe("10");
    expect(input.min).toBe("0");
  });

  it("BOOLEAN: checkbox with the value, and onChange with the new boolean", () => {
    const onChange = vi.fn();
    render(<Inspector element={ELEMENT} elementDef={ELEMENT_DEF} onChange={onChange} />);
    const row = screen.getByText("tile").closest(".prop-row")!;
    const checkbox = row.querySelector('input[type="checkbox"]') as HTMLInputElement;
    expect(checkbox.checked).toBe(true);
    fireEvent.click(checkbox);
    expect(onChange).toHaveBeenCalledWith("tile", false);
  });

  it("COLOR: color input and hex text with the real value", () => {
    render(<Inspector element={ELEMENT} elementDef={ELEMENT_DEF} onChange={vi.fn()} />);
    const row = screen.getByText("color").closest(".prop-row")!;
    const colorInput = row.querySelector('input[type="color"]') as HTMLInputElement;
    expect(colorInput.value).toBe("#112233");
    expect(row.querySelector(".color-field-hex")?.textContent).toBe("#112233FF");
  });

  it("COLOR: a variable without a value shows the default color", () => {
    const element = { ...ELEMENT, properties: { ...ELEMENT.properties, color: "${unknown}" } };
    render(<Inspector element={element} elementDef={ELEMENT_DEF} onChange={vi.fn()} />);
    const row = screen.getByText("color").closest(".prop-row")!;
    expect((row.querySelector('input[type="color"]') as HTMLInputElement).value).toBe("#ffffff");
    expect(row.querySelector(".color-field-hex")?.textContent).toBe("${unknown}");
  });

  it("STRING with validValues: select with the options of the schema", () => {
    render(<Inspector element={ELEMENT} elementDef={ELEMENT_DEF} onChange={vi.fn()} />);
    const row = screen.getByText("horizontalAlignment").closest(".prop-row")!;
    const select = row.querySelector("select") as HTMLSelectElement;
    expect(select.value).toBe("center");
    expect(Array.from(select.options).map((o) => o.value)).toEqual(["left", "center", "right"]);
  });

  it("PATH: simple text input", () => {
    render(<Inspector element={ELEMENT} elementDef={ELEMENT_DEF} onChange={vi.fn()} />);
    const row = screen.getByText("path").closest(".prop-row")!;
    const input = row.querySelector('input[type="text"]') as HTMLInputElement;
    expect(input.value).toBe("./core/frame.png");
  });
});

describe("Inspector: type badge by the group in the schema", () => {
  it("uses --badge-primary-group when elementDef.group === 'primary'", () => {
    render(
      <Inspector
        element={ELEMENT}
        elementDef={{ ...ELEMENT_DEF, group: "primary" }}
        onChange={vi.fn()}
      />
    );
    const badge = screen.getByText("image");
    expect(badge.style.getPropertyValue("--type-badge-color")).toBe("var(--badge-primary-group)");
  });

  it("uses --badge-secondary-group when elementDef.group === 'secondary'", () => {
    render(<Inspector element={ELEMENT} elementDef={ELEMENT_DEF} onChange={vi.fn()} />);
    const badge = screen.getByText("image");
    expect(badge.style.getPropertyValue("--type-badge-color")).toBe("var(--badge-secondary-group)");
  });
});

describe("Inspector: remove a value", () => {
  it("the button is only at a property that has a value, and sends no value", () => {
    const onChange = vi.fn();
    const element = { ...ELEMENT, properties: { pos: [0.5, 0.25], color: "112233FF" } };
    render(<Inspector element={element} elementDef={ELEMENT_DEF} onChange={onChange} />);
    expect(screen.queryByRole("button", { name: "Remove the value of zIndex" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove the value of color" }));
    expect(onChange).toHaveBeenCalledWith("color", null);
  });

  it("a locked property has no button", () => {
    render(<Inspector element={ELEMENT} elementDef={ELEMENT_DEF} onChange={vi.fn()} lockReason={() => "Locked"} />);
    expect(screen.queryByRole("button", { name: /Remove the value/ })).not.toBeInTheDocument();
  });
});

describe("Inspector: the files of the theme", () => {
  it("only a path has the button to choose a file, and only with a theme folder", () => {
    const onChoosePath = vi.fn();
    const { rerender } = render(
      <Inspector element={ELEMENT} elementDef={ELEMENT_DEF} onChoosePath={onChoosePath} onChange={vi.fn()} />
    );
    fireEvent.click(screen.getByRole("button", { name: /^Choose a file/ }));
    expect(onChoosePath).toHaveBeenCalledWith("path");
    rerender(<Inspector element={ELEMENT} elementDef={ELEMENT_DEF} onChange={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /^Choose a file/ })).not.toBeInTheDocument();
  });
});
