// Shortcuts: when a key belongs to the editor, and when to the field in which you type.

const FIELD = "input:not([type=checkbox], [type=color], [type=file]), select, textarea";

/** The key that the shortcuts use on this computer. */
export const MAIN_KEY = /mac/i.test(navigator.platform) ? "Cmd" : "Ctrl";

/** The key belongs to a text, number or list field. */
export const isTyping = ({ target }: Event) => target instanceof Element && target.matches(FIELD);

/** An open question, or the menu of a right-click, gets all the keys. */
export const isAsking = () => document.querySelector("dialog[open], [role=menu]") !== null;

/** The name of the shortcut: "ctrl+shift+z". On macOS, Cmd counts as Ctrl. */
export function shortcutOf({ ctrlKey, metaKey, shiftKey, altKey, key }: KeyboardEvent): string {
  const name = key.toLowerCase();
  // `+` can already need Shift, depending on the keyboard.
  const shift = shiftKey && !(key.length === 1 && /[^a-z]/i.test(key));
  return [(ctrlKey || metaKey) && "ctrl", altKey && "alt", shift && "shift", name].filter(Boolean).join("+");
}
