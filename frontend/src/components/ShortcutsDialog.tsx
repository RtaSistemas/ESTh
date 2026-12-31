import { Fragment, useEffect, useRef } from "react";
import { MAIN_KEY } from "../keys";

/** The keys of one use are apart with a space; a `/` divides two uses. */
const GROUPS: Array<{ title: string; uses: Array<[what: string, keys: string]> }> = [
  {
    title: "Select",
    uses: [
      ["Add to the selection", "Shift click"],
      ["Select an area", "drag"],
      ["Select all", "Ctrl A"],
      ["Select nothing", "Esc"],
      ["What is under the mouse", "right-click"],
    ],
  },
  {
    title: "Change",
    uses: [
      ["Move 1 pixel", "arrows"],
      ["Move 10 pixels", "Shift arrows"],
      ["Rename", "F2"],
      ["Remove", "Delete"],
      ["Undo / redo", "Ctrl Z / Ctrl Y"],
    ],
  },
  {
    title: "Copy and order",
    uses: [
      ["Duplicate", "Ctrl D"],
      ["Copy / paste", "Ctrl C / Ctrl V"],
      ["One up / one down", "Ctrl ] / Ctrl ["],
    ],
  },
  {
    title: "While you drag",
    uses: [
      ["One direction only", "Shift"],
      ["Keep the ratio", "Shift"],
      ["No guides", "Alt"],
    ],
  },
  {
    title: "View",
    uses: [
      ["Zoom", "+ / -"],
      ["Zoom with the mouse", "Ctrl wheel"],
      ["Full screen", "0"],
      ["Hide the panels", "Ctrl \\"],
    ],
  },
  {
    title: "Theme",
    uses: [
      ["Save", "Ctrl S"],
      ["This list", "?"],
    ],
  },
];

/** All that the keyboard and the mouse do. */
export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  return (
    <dialog ref={dialog} className="dialog shortcuts-dialog" aria-labelledby="shortcuts-title" onClose={onClose}>
      <h2 id="shortcuts-title">Keyboard and mouse</h2>
      <div className="shortcuts">
        {GROUPS.map(({ title, uses }) => (
          <section key={title}>
            <h3>{title}</h3>
            <dl>
              {uses.map(([what, keys]) => (
                <Fragment key={what}>
                  <dt>{what}</dt>
                  <dd>
                    {keys.split(" ").map((key, index) =>
                      key === "/" ? <span key={index}>/</span> : <kbd key={index}>{key === "Ctrl" ? MAIN_KEY : key}</kbd>
                    )}
                  </dd>
                </Fragment>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <div className="dialog-actions">
        <button className="btn" onClick={() => dialog.current?.close()}>
          Close
        </button>
      </div>
    </dialog>
  );
}
