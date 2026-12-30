import { useEffect, useRef, useState, type InputHTMLAttributes } from "react";

interface DraftInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> {
  value: string;
  /** Recebe só um texto que serve: um campo de número vazio, ou no meio de `-1`, não muda nada. */
  onCommit: (text: string) => void;
  /** Só manda o valor no fim: Enter, sair do campo ou fechar a escolha de cor. */
  atEnd?: boolean;
  /** Um texto vazio também é um valor. */
  allowEmpty?: boolean;
}

/** Um campo que mantém o que a pessoa digita, mesmo quando ainda não é um valor. */
export function DraftInput({ value, onCommit, atEnd = false, allowEmpty = false, ...rest }: DraftInputProps) {
  const input = useRef<HTMLInputElement>(null);
  // O texto só vale enquanto o valor é o que ele deixou: um Desfazer o descarta.
  const [draft, setDraft] = useState<{ text: string; value: string } | null>(null);
  const isNumber = rest.type === "number";
  const isValid = (text: string) => (text === "" ? allowEmpty && !isNumber : !isNumber || Number.isFinite(Number(text)));
  const sameValue = (a: string, b: string) => a === b || (isNumber && a !== "" && b !== "" && Number(a) === Number(b));

  // O `onChange` do React avisa a cada tecla; o evento `change` do navegador, no fim.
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
