import { useEffect, useRef, useState, type FormEvent } from "react";
import { ANIMATIONS, type Animation, type Preview, type ScreenChange, type TransitionProfile } from "../items";

const CHANGES: Array<{ change: ScreenChange; label: string; same?: string }> = [
  { change: "systemToSystem", label: "System to system" },
  { change: "systemToGamelist", label: "System to game list" },
  { change: "gamelistToGamelist", label: "Game list to game list" },
  { change: "gamelistToSystem", label: "Game list to system" },
  { change: "startupToSystem", label: "Start to system", same: "Same as system to system" },
  { change: "startupToGamelist", label: "Start to game list", same: "Same as game list to game list" },
];
const NAMES: Record<Animation, string> = { instant: "Instant", slide: "Slide", fade: "Fade" };

export interface TransitionsChange {
  profiles: TransitionProfile[];
  removed: string[];
  hidden: string[];
}

interface TransitionsDialogProps {
  preview: Preview;
  /** Returns the cause when it fails. */
  onApply: (change: TransitionsChange) => Promise<string | null>;
  onClose: () => void;
}

const all = (animation: Animation) =>
  Object.fromEntries(CHANGES.map(({ change }) => [change, animation])) as TransitionProfile["values"];

/** The profiles that tell ES-DE how to go from one screen to another. */
export function TransitionsDialog({ preview, onApply, onClose }: TransitionsDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  // Only what was there when the window opened: the preview can arrive again in the meantime.
  const [start] = useState<TransitionsChange>(() => ({
    profiles: preview.options.transitions ?? [],
    removed: [],
    hidden: preview.options.hiddenTransitions ?? [],
  }));
  const [draft, setDraft] = useState(start);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const { profiles, removed, hidden } = draft;
  const current = profiles[index];
  const chosen = preview.chosenTransitions;
  const inUse = Math.max(0, chosen ? profiles.findIndex(({ name }) => name === chosen) : 0);

  function change(next: Partial<TransitionsChange>) {
    setDraft({ ...draft, ...next });
    setError(null);
  }
  const edit = (next: Partial<TransitionProfile>) =>
    change({ profiles: profiles.map((each, at) => (at === index ? { ...each, ...next } : each)) });

  function add() {
    const values = all("instant");
    change({ profiles: [...profiles, { name: "", label: "", selectable: true, values }] });
    setIndex(profiles.length);
  }
  function useFirst() {
    change({ profiles: [current, ...profiles.filter((each) => each !== current)] });
    setIndex(0);
  }
  function remove() {
    change({
      profiles: profiles.filter((each) => each !== current),
      removed: current.name ? [...removed, current.name] : removed,
    });
    setIndex(Math.max(0, index - 1));
  }
  async function apply(event: FormEvent) {
    event.preventDefault();
    const unnamed = profiles.findIndex(({ selectable, label }) => selectable && !label.trim());
    if (unnamed >= 0) {
      setIndex(unnamed);
      setError("Write a label: ES-DE shows it in its menu.");
      return;
    }
    setBusy(true);
    setError(await onApply(draft));
    setBusy(false);
  }

  return (
    <dialog ref={dialog} className="dialog transitions-dialog" aria-labelledby="transitions-title" onClose={onClose}>
      <h2 id="transitions-title">Transitions between screens</h2>
      <p>
        How ES-DE goes from one screen to another. The preview does not show this movement. Slide moves the screen, and
        some lists look wrong with it.
      </p>
      <form onSubmit={apply}>
        <div className="transitions-columns">
          <div>
            <div className="images-sets" role="group" aria-label="Profiles">
              {profiles.map((profile, at) => (
                <button key={at} type="button" aria-pressed={at === index} onClick={() => setIndex(at)}>
                  {profile.label || profile.name || "New profile"}
                  {at === inUse && <small>ES-DE uses this one</small>}
                </button>
              ))}
            </div>
            <button type="button" className="btn" onClick={add}>
              New profile
            </button>
          </div>
          {current ? (
            <div>
              <label className="form-field">
                <span>Label</span>
                <input
                  className="text-input"
                  placeholder="As shown in the ES-DE menu"
                  value={current.label}
                  onChange={(e) => edit({ label: e.target.value })}
                />
              </label>
              <label className="check-field">
                <input
                  type="checkbox"
                  checked={current.selectable}
                  onChange={(e) => edit({ selectable: e.target.checked })}
                />
                The user can select it in the ES-DE menu
              </label>
              <div className="form-field">
                <span>All</span>
                <span className="transitions-all" role="group" aria-label="The same for all">
                  {ANIMATIONS.map((animation) => (
                    <button key={animation} type="button" className="btn" onClick={() => edit({ values: all(animation) })}>
                      {NAMES[animation]}
                    </button>
                  ))}
                </span>
              </div>
              {CHANGES.map(({ change: key, label, same }) => (
                <label key={key} className="form-field">
                  <span>{label}</span>
                  <select
                    className="select-input"
                    // Without a value, ES-DE uses instant in the first four.
                    value={current.values[key] || (same ? "" : "instant")}
                    onChange={(e) =>
                      edit({ values: { ...current.values, [key]: e.target.value as TransitionProfile["values"][typeof key] } })
                    }
                  >
                    {same && <option value="">{same}</option>}
                    {ANIMATIONS.map((animation) => (
                      <option key={animation} value={animation}>
                        {NAMES[animation]}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              <div className="transitions-all">
                {!chosen && index > 0 && (
                  <button type="button" className="btn" onClick={useFirst}>
                    Use this one
                  </button>
                )}
                <button type="button" className="btn" onClick={remove}>
                  Remove profile
                </button>
              </div>
            </div>
          ) : (
            <p className="variables-note">This theme has no profile. All its changes of screen are instant.</p>
          )}
        </div>
        <fieldset className="transitions-menu">
          <legend>Profiles of ES-DE that the user can select</legend>
          {ANIMATIONS.map((animation) => {
            const name = `builtin-${animation}`;
            return (
              <label key={name} className="check-field">
                <input
                  type="checkbox"
                  checked={!hidden.includes(name)}
                  onChange={(e) =>
                    change({ hidden: e.target.checked ? hidden.filter((each) => each !== name) : [...hidden, name] })
                  }
                />
                {NAMES[animation]}
              </label>
            );
          })}
        </fieldset>
        <p className="variables-note">
          {chosen
            ? `A variant or an included file of the theme selects "${chosen}" for the options on the screen.`
            : "ES-DE uses the first profile."}{" "}
          If the user selects another one in the ES-DE menu, that one applies.
        </p>
        {error && (
          <p className="dialog-error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={busy || JSON.stringify(draft) === JSON.stringify(start)}>
            {busy ? "Checking the theme…" : "Apply"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
