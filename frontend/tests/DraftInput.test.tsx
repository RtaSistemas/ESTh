import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DraftInput } from "../src/components/DraftInput";
import { shortcutOf } from "../src/keys";

afterEach(cleanup);

const type = (text: string) => fireEvent.input(screen.getByLabelText("campo"), { target: { value: text } });
const field = () => screen.getByLabelText("campo") as HTMLInputElement;

describe("DraftInput", () => {
  it("manda cada valor que serve, e nunca um número vazio", () => {
    const onCommit = vi.fn();
    render(<DraftInput aria-label="campo" type="number" value="1" onCommit={onCommit} />);
    type("");
    expect(field().value).toBe("");
    type("0.5");
    expect(onCommit.mock.calls).toEqual([["0.5"]]);
  });

  it("mantém o texto digitado enquanto o valor é o mesmo, e o troca quando o valor muda", () => {
    const { rerender } = render(<DraftInput aria-label="campo" type="number" value="1" onCommit={() => {}} />);
    type("0.50");
    rerender(<DraftInput aria-label="campo" type="number" value="0.5" onCommit={() => {}} />);
    expect(field().value).toBe("0.50");
    rerender(<DraftInput aria-label="campo" type="number" value="1" onCommit={() => {}} />);
    expect(field().value).toBe("1");
  });

  it("um texto vazio só vale se o campo aceita", () => {
    const onCommit = vi.fn();
    const { rerender } = render(<DraftInput aria-label="campo" value="a" onCommit={onCommit} />);
    type("");
    expect(onCommit).not.toHaveBeenCalled();
    rerender(<DraftInput aria-label="campo" value="b" allowEmpty onCommit={onCommit} />);
    type("");
    expect(onCommit.mock.calls).toEqual([[""]]);
  });

  it("com atEnd, manda uma vez, no fim, e só se mudou", () => {
    const onCommit = vi.fn();
    render(<DraftInput aria-label="campo" type="number" value="1" atEnd onCommit={onCommit} />);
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

it("o nome do atalho não depende do sistema nem do teclado", () => {
  const name = (key: string, modifiers: KeyboardEventInit = {}) => shortcutOf(new KeyboardEvent("keydown", { key, ...modifiers }));
  expect([name("Z", { metaKey: true, shiftKey: true }), name("s", { ctrlKey: true })]).toEqual(["ctrl+shift+z", "ctrl+s"]);
  expect([name("+", { shiftKey: true }), name("+"), name("ArrowUp", { shiftKey: true })]).toEqual(["+", "+", "shift+arrowup"]);
});
