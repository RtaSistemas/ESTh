import { useEffect, useRef, useState, type InputHTMLAttributes } from "react";

interface DraftInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> {
  value: string;
  /** Gets only a correct text: a number field that is empty, or in the middle of `-1`, changes nothing. */
  onCommit: (text: string) => void;
  /** Sends the value only at the end: Enter, leaving the field or closing the color chooser. */
  atEnd?: boolean;
  /** An empty text is also a value. */
  allowEmpty?: boolean;
  /** Another rule for a correct text. */
  accepts?: (text: string) => boolean;
}

/** A field that keeps what the user types, even when it is not a value yet. */
export function DraftInput({ value, onCommit, atEnd = false, allowEmpty = false, accepts, ...rest }: DraftInputProps) {
  const input = useRef<HTMLInputElement>(null);
  // The text counts only while the value is the one it left: an Undo discards it.
  const [draft, setDraft] = useState<{ text: string; value: string } | null>(null);
  const isNumber = rest.type === "number";
  const isValid = (text: string) =>
    accepts ? accepts(text) : (text === "" ? allowEmpty && !isNumber : !isNumber || Number.isFinite(Number(text)));
  const sameValue = (a: string, b: string) => a === b || (isNumber && a !== "" && b !== "" && Number(a) === Number(b));

  // The `onChange` of React fires on each key; the `change` event of the browser, at the end.
  const finish = useRef<(text: string) => void>(() => {});
  finish.current = (text) => {
    if (!atEnd) return;
    setDraft(null);
    if (isValid(text) && !sameValue(text, value)) onCommit(text);
  };
  useEffect(() => {
    const node = input.current!;
    const listener = () => finish.current(node.value);
    node.addEventListener("change", listener);
    return () => node.removeEventListener("change", listener);
  }, []);

  return (
    <input
      {...rest}
      ref={input}
      value={draft && sameValue(draft.value, value) ? draft.text : value}
      onChange={({ target: { value: text } }) => {
        const commits = !atEnd && isValid(text);
        setDraft({ text, value: commits ? text : value });
        if (commits) onCommit(text);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}
