// Atalhos: quando uma tecla é do editor, e quando é do campo em que se digita.

const FIELD = "input:not([type=checkbox], [type=color], [type=file]), select, textarea";

/** A tecla é de um campo de texto, número ou lista. */
export const isTyping = ({ target }: Event) => target instanceof Element && target.matches(FIELD);

/** Uma pergunta aberta recebe todas as teclas. */
export const isAsking = () => document.querySelector("dialog[open]") !== null;

/** O nome do atalho: "ctrl+shift+z". No macOS, Cmd vale como Ctrl. */
export function shortcutOf({ ctrlKey, metaKey, shiftKey, altKey, key }: KeyboardEvent): string {
  const name = key.toLowerCase();
  // `+` já pode precisar do Shift, conforme o teclado.
  const shift = shiftKey && !(key.length === 1 && /[^a-z]/i.test(key));
  return [(ctrlKey || metaKey) && "ctrl", altKey && "alt", shift && "shift", name].filter(Boolean).join("+");
}
