import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DraftInput } from "../src/components/DraftInput";
import { shortcutOf } from "../src/keys";

afterEach(cleanup);

const type = (text: string) => fireEvent.input(screen.getByLabelText("field"), { target: { value: text } });
const field = () => screen.getByLabelText("field") as HTMLInputElement;

describe("DraftInput", () => {
  it("sends each correct value, and never an empty number", () => {
    const onCommit = vi.fn();
    render(<DraftInput aria-label="field" type="number" value="1" onCommit={onCommit} />);
    type("");
    expect(field().value).toBe("");
    type("0.5");
    expect(onCommit.mock.calls).toEqual([["0.5"]]);
  });

  it("keeps the typed text while the value is the same, and replaces it when the value changes", () => {
    const { rerender } = render(<DraftInput aria-label="field" type="number" value="1" onCommit={() => {}} />);
    type("0.50");
    rerender(<DraftInput aria-label="field" type="number" value="0.5" onCommit={() => {}} />);
    expect(field().value).toBe("0.50");
    rerender(<DraftInput aria-label="field" type="number" value="1" onCommit={() => {}} />);
    expect(field().value).toBe("1");
  });

  it("an empty text is valid only if the field accepts it", () => {
    const onCommit = vi.fn();
    const { rerender } = render(<DraftInput aria-label="field" value="a" onCommit={onCommit} />);
    type("");
    expect(onCommit).not.toHaveBeenCalled();
    rerender(<DraftInput aria-label="field" value="b" allowEmpty onCommit={onCommit} />);
    type("");
    expect(onCommit.mock.calls).toEqual([[""]]);
  });

  it("with atEnd, sends once, at the end, and only if it changed", () => {
    const onCommit = vi.fn();
    render(<DraftInput aria-label="field" type="number" value="1" atEnd onCommit={onCommit} />);
    type("0");
    type("0.5");
    expect(onCommit).not.toHaveBeenCalled();
    field().dispatchEvent(new Event("change", { bubbles: true }));
    expect(onCommit.mock.calls).toEqual([["0.5"]]);
    type("1.0");
    field().dispatchEvent(new Event("change", { bubbles: true }));
    expect(onCommit).toHaveBeenCalledTimes(1);
  });
});

it("the name of the shortcut does not depend on the system or the keyboard", () => {
  const name = (key: string, modifiers: KeyboardEventInit = {}) => shortcutOf(new KeyboardEvent("keydown", { key, ...modifiers }));
  expect([name("Z", { metaKey: true, shiftKey: true }), name("s", { ctrlKey: true })]).toEqual(["ctrl+shift+z", "ctrl+s"]);
  expect([name("+", { shiftKey: true }), name("+"), name("ArrowUp", { shiftKey: true })]).toEqual(["+", "+", "shift+arrowup"]);
});
