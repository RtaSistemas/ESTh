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

describe("Inspector: the layer of the element", () => {
  const def = (properties: ElementDef["properties"]): ElementDef => ({ ...ELEMENT_DEF, properties });
  const zIndex = { ...ELEMENT_DEF.properties[1], default: null };

  it("shows the default of zIndex, and moves to the front or the back", () => {
    const onLayer = vi.fn();
    render(<Inspector element={{ ...ELEMENT, properties: {} }} elementDef={def([zIndex])} layer={{ canRaise: true, canLower: false, onMove: onLayer }} onChange={vi.fn()} />);
    expect(screen.getByPlaceholderText("30")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "To front" }));
    expect(onLayer).toHaveBeenCalledWith("front");
    expect(screen.getByRole("button", { name: "To back" })).toBeDisabled();
  });

  it("has no buttons for an element without zIndex", () => {
    render(<Inspector element={ELEMENT} elementDef={def([ELEMENT_DEF.properties[0]])} layer={{ canRaise: true, canLower: true, onMove: vi.fn() }} onChange={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "To front" })).not.toBeInTheDocument();
  });
});

describe("Inspector: a property with suggestions", () => {
  const media: ElementDef["properties"][0] = {
    ...ELEMENT_DEF.properties[5], name: "imageType", type: "STRING", maxSuggestions: 2,
    suggestions: [
      { value: "cover", help: "front of the box", alone: false },
      { value: "fanart", help: "art", alone: false },
      { value: "marquee", help: "logo", alone: false },
      { value: "none", help: "no image", alone: true },
    ],
  };
  const show = (value: string | undefined, onChange = vi.fn()) => {
    render(<Inspector element={{ ...ELEMENT, properties: { imageType: value } }} elementDef={{ ...ELEMENT_DEF, properties: [media] }} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Show the values of imageType" }));
    return onChange;
  };

  it("a click replaces the value and closes the list; the text field stays free", () => {
    const onChange = show("${media}");
    fireEvent.click(screen.getByRole("button", { name: /^fanart/ }));
    expect(onChange).toHaveBeenCalledWith("imageType", "fanart");
    expect(screen.queryByText("front of the box")).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "cover fanart" } });
    expect(onChange).toHaveBeenLastCalledWith("imageType", "cover fanart");
  });

  it("adds a second choice, for a game without the first one", () => {
    const onChange = show("cover");
    expect(screen.queryByRole("button", { name: "Also use none" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Also use fanart" }));
    expect(onChange).toHaveBeenCalledWith("imageType", "cover,fanart");
  });

  it.each([["cover, fanart"], ["none"], [undefined], ["${media}"]])("does not offer one more with %s", (value) => {
    show(value);
    expect(screen.queryByRole("button", { name: /^Also use/ })).not.toBeInTheDocument();
  });
});

describe("Inspector: states without an element", () => {
  it("shows 'Select an element' when nothing is selected", () => {
    render(<Inspector element={null} elementDef={null} onChange={vi.fn()} />);
    expect(screen.getByText(/Select an element on the canvas/)).toBeInTheDocument();
  });

  it("one element shows its type", () => {
    render(<Inspector element={ELEMENT} elementDef={ELEMENT_DEF} onChange={vi.fn()} />);
    expect(screen.getByText("image")).toBeInTheDocument();
  });
});

describe("Inspector: several elements", () => {
  const show = (mixed: Record<string, [boolean, boolean]>, onChange = vi.fn()) => {
    render(<Inspector element={{ ...ELEMENT, type: "", name: "" }} elementDef={ELEMENT_DEF} group={{ count: 3, types: "2 text, 1 image", mixed }} onChange={onChange} />);
    return onChange;
  };
  const field = (name: string) => screen.getByText(name).closest(".prop-row")!;

  it("says what a change does, and shows the values that are the same", () => {
    show({});
    expect(screen.getByText("3 elements selected")).toBeInTheDocument();
    expect(screen.getByText("2 text, 1 image. A change here applies to all of them.")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Mixed")).not.toBeInTheDocument();
    expect(field("path").querySelector("input")).toHaveValue("./core/frame.png");
  });

  it("a different value is Mixed in each type of field", () => {
    const all = Object.fromEntries(ELEMENT_DEF.properties.map(({ name }) => [name, [true, true] as [boolean, boolean]]));
    show(all);
    expect(screen.getAllByPlaceholderText("Mixed")).toHaveLength(5); // pos (2), zIndex, color, path
    expect(field("tile").textContent).toContain("Mixed");
    expect(field("horizontalAlignment").querySelector("select")!.selectedOptions[0].text).toBe("Mixed");
    expect(screen.queryByLabelText("Opacity of color")).not.toBeInTheDocument();
  });

  it("the axis that is different stays as it is in each element", () => {
    const onChange = show({ pos: [true, false] });
    const [x, y] = field("pos").querySelectorAll("input");
    expect([x.value, y.value]).toEqual(["", "0.25"]);
    fireEvent.change(y, { target: { value: "0.5" } });
    expect(onChange).toHaveBeenLastCalledWith("pos", [null, 0.5]);
    fireEvent.change(x, { target: { value: "0.1" } });
    expect(onChange).toHaveBeenLastCalledWith("pos", [0.1, 0.25]);
  });
});

describe("Inspector: what shows first", () => {
  const common = { ...ELEMENT_DEF, common: ["pos", "path"] };
  const element = { ...ELEMENT, properties: { pos: [0.5, 0.25], zIndex: 10 } };

  it("the usual properties and those with a value; the others are one click away", () => {
    const { rerender } = render(<Inspector element={element} elementDef={common} onChange={vi.fn()} />);
    expect(["pos", "zIndex", "path"].every((name) => screen.queryByText(name))).toBe(true);
    expect(screen.queryByText("tile")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "More properties 3" }));
    expect(screen.getByText("tile")).toBeInTheDocument();
    // A field stays in its place after its first value: the user can be in the middle of it.
    rerender(<Inspector element={{ ...element, properties: { ...element.properties, tile: true } }} elementDef={common} onChange={vi.fn()} />);
    expect(screen.getByRole("button", { name: "More properties 3" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "More properties 3" }));
  });
});

describe("Inspector: pixels or percent", () => {
  const units = (unit: "px" | "%") => ({ unit, reference: [1920, 1080] as [number, number], onChoose: vi.fn() });
  const def = (name: string, unit: "screen" | "height" | "shorter" | null, type: "NORMALIZED_PAIR" | "FLOAT" = "FLOAT") =>
    ({ ...ELEMENT_DEF.properties[0], name, type, unit, default: null, minValue: 0, maxValue: 1 });
  const elementDef = { ...ELEMENT_DEF, properties: [def("pos", "screen", "NORMALIZED_PAIR"), def("fontSize", "shorter"), def("opacity", null)] };
  const element = { ...ELEMENT, properties: { pos: [0.5, 0.25], fontSize: 0.045, opacity: 0.8 } };
  const values = () => screen.getAllByRole("spinbutton").map((input) => (input as HTMLInputElement).value);

  it("shows the size in the chosen unit, and gives the part of the screen to the theme", () => {
    const onChange = vi.fn();
    render(<Inspector element={element} elementDef={elementDef} units={units("px")} onChange={onChange} />);
    expect(values()).toEqual(["960", "270", "48.6", "0.8"]);
    const [x, , size] = screen.getAllByRole("spinbutton");
    expect((x as HTMLInputElement).max).toBe("1920");
    fireEvent.change(x, { target: { value: "192" } });
    expect(onChange).toHaveBeenLastCalledWith("pos", [0.1, 0.25]);
    fireEvent.change(size, { target: { value: "54" } });
    expect(onChange).toHaveBeenLastCalledWith("fontSize", 0.05);
  });

  it("-1 is not a size, and a pair on one side has the letters of its sides", () => {
    const onChange = vi.fn();
    const properties = [{ ...def("itemSpacing", "screen", "NORMALIZED_PAIR"), minValue: -1 }, { ...def("backgroundMargins", "width" as never, "NORMALIZED_PAIR") }];
    render(<Inspector element={{ ...ELEMENT, properties: { itemSpacing: [0.1, -1], backgroundMargins: [0.1, 0.2] } }} elementDef={{ ...ELEMENT_DEF, properties }} units={units("px")} onChange={onChange} />);
    expect(values()).toEqual(["192", "-1", "192", "384"]);
    expect([...document.querySelectorAll(".axis-tag")].map((tag) => tag.textContent)).toEqual(["X", "Y", "L", "R"]);
    fireEvent.change(screen.getAllByRole("spinbutton")[0], { target: { value: "-1" } });
    expect(onChange).toHaveBeenLastCalledWith("itemSpacing", [-1, -1]);
  });

  it("percent is 100 for all the screen", () => {
    const choice = units("%");
    render(<Inspector element={element} elementDef={elementDef} units={choice} onChange={vi.fn()} />);
    expect(values()).toEqual(["50", "25", "4.5", "0.8"]);
    fireEvent.click(screen.getByRole("button", { name: "px" }));
    expect(choice.onChoose).toHaveBeenCalledWith("px");
  });
});

describe("Inspector: the explanation of a property", () => {
  const path = { ...ELEMENT_DEF.properties[5], help: "The image to show.", onlyWhen: "imageType has no value", inPreview: false };
  const open = (properties: Record<string, unknown>, props = {}) => {
    render(<Inspector element={{ ...ELEMENT, properties }} elementDef={{ ...ELEMENT_DEF, properties: [path] }} onChange={vi.fn()} {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "About path" }));
    return screen.getByRole("group", { name: "Help for path" });
  };

  it("tells what it does, when, and what is in the file; Esc closes it", () => {
    const card = open({ path: "./a.png" }, { written: () => "./${name}.png" });
    expect(card.textContent).toContain("The image to show.");
    expect(card.textContent).toContain("only when imageType has no value.");
    expect(card.textContent).toContain("the preview does not show it");
    expect(card.textContent).toContain("<path>./${name}.png</path>");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("group", { name: "Help for path" })).not.toBeInTheDocument();
  });

  it("without a value, there is nothing to remove", () => {
    expect(open({}).textContent).toContain("Not in the file");
    expect(screen.queryByRole("button", { name: "Remove the value of path" })).not.toBeInTheDocument();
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
    expect(screen.getByLabelText("Code of color")).toHaveValue("112233FF");
    expect(screen.getByLabelText("Opacity of color")).toHaveValue(100);
  });

  it("COLOR: only a complete code changes the color, and the opacity has its own field", () => {
    const onChange = vi.fn();
    render(<Inspector element={ELEMENT} elementDef={ELEMENT_DEF} onChange={onChange} />);
    const code = screen.getByLabelText("Code of color");
    fireEvent.change(code, { target: { value: "#FF00" } });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.change(code, { target: { value: "#FF0000" } });
    expect(onChange).toHaveBeenLastCalledWith("color", "FF0000");
    fireEvent.change(screen.getByLabelText("Opacity of color"), { target: { value: "50" } });
    expect(onChange).toHaveBeenLastCalledWith("color", "11223380");
  });

  it("origin has the nine points of the element", () => {
    const onChange = vi.fn();
    const origin = { ...ELEMENT_DEF.properties[0], name: "origin" };
    render(<Inspector element={{ ...ELEMENT, properties: { origin: [0.5, 1] } }} elementDef={{ ...ELEMENT_DEF, properties: [origin] }} onChange={onChange} />);
    expect(screen.getByRole("button", { name: "Origin at the bottom center" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Origin at the center" }));
    expect(onChange).toHaveBeenCalledWith("origin", [0.5, 0.5]);
  });

  it("COLOR: a variable without a value shows the default color", () => {
    const element = { ...ELEMENT, properties: { ...ELEMENT.properties, color: "${unknown}" } };
    render(<Inspector element={element} elementDef={ELEMENT_DEF} onChange={vi.fn()} />);
    const row = screen.getByText("color").closest(".prop-row")!;
    expect((row.querySelector('input[type="color"]') as HTMLInputElement).value).toBe("#ffffff");
    expect(screen.getByLabelText("Code of color")).toHaveValue("${unknown}");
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
    fireEvent.click(screen.getByRole("button", { name: "About zIndex" }));
    expect(screen.queryByRole("button", { name: "Remove the value of zIndex" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "About color" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove the value of color" }));
    expect(onChange).toHaveBeenCalledWith("color", null);
  });

  it("a locked property has no button", () => {
    render(<Inspector element={ELEMENT} elementDef={ELEMENT_DEF} onChange={vi.fn()} lockReason={() => "Locked"} />);
    fireEvent.click(screen.getByRole("button", { name: "About color" }));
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

it("a pair without a value is not marked as wrong", () => {
  const elementDef = { ...ELEMENT_DEF, properties: [{ ...ELEMENT_DEF.properties[0], name: "maxSize", default: null, minValue: 0.01 }] };
  const limits = (properties: ThemeElement["properties"]) => {
    render(<Inspector element={{ ...ELEMENT, properties }} elementDef={elementDef} onChange={vi.fn()} />);
    const found = screen.getAllByRole("spinbutton").map((field) => field.getAttribute("min"));
    cleanup();
    return found;
  };
  expect(limits({})).toEqual([null, null]);
  expect(limits({ maxSize: [0, 0.5] })).toEqual(["0.01", "0.01"]);
});

describe("Inspector: a property that ES-DE ignores", () => {
  const base = { minValue: null, maxValue: null, validValues: null, onlyWhen: null };
  const properties: ElementDef["properties"] = [
    { ...base, name: "kind", type: "STRING", default: "line" },
    { ...base, name: "turn", type: "FLOAT", default: 0, onlyWhen: "kind is wheel or ring", needs: [["kind", ["wheel", "ring"]]] },
  ];
  const show = (values: ThemeElement["properties"]) =>
    render(<Inspector element={{ ...ELEMENT, properties: values }} elementDef={{ ...ELEMENT_DEF, properties }} onChange={vi.fn()} />);
  const note = () => screen.queryByText("No effect now. It needs: kind is wheel or ring.");

  it("says what it needs, also when the other value is the default", () => {
    show({ turn: 5 });
    expect(note()).toBeInTheDocument();
  });

  it("says nothing when it has an effect, when it has no value, or when a variable decides", () => {
    for (const values of [{ kind: "ring", turn: 5 }, { kind: "line" }, { kind: "${kind}", turn: 5 }]) {
      show(values);
      expect(note()).not.toBeInTheDocument();
      cleanup();
    }
  });
});
