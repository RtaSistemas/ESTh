import { useState } from "react";
import type { Side } from "../arrange";
import { Icon, type IconName } from "./Icon";

const SIDES: Array<{ side: Side; label: string; icon: IconName; title: string }> = [
  { side: "left", label: "Left", icon: "alignLeft", title: "Align the left edges" },
  { side: "centerH", label: "Center", icon: "centerH", title: "Center from left to right" },
  { side: "right", label: "Right", icon: "alignRight", title: "Align the right edges" },
  { side: "top", label: "Top", icon: "alignTop", title: "Align the top edges" },
  { side: "centerV", label: "Middle", icon: "centerV", title: "Center from top to bottom" },
  { side: "bottom", label: "Bottom", icon: "alignBottom", title: "Align the bottom edges" },
];

interface ArrangePanelProps {
  count: number;
  /** The screen formats that the positions belong to; empty when they apply to all. */
  ratios: string;
  onAlign: (side: Side, toScreen: boolean) => void;
  onDistribute: (axis: 0 | 1) => void;
}

/** Aligns one element to the screen, or some of them between themselves. */
export function ArrangePanel({ count, ratios, onAlign, onDistribute }: ArrangePanelProps) {
  const [byScreen, setByScreen] = useState(false);
  const isOne = count === 1;
  const toScreen = isOne || byScreen;
  const note = ratios && (
    <p className="arrange-note" title="The other screen formats have a position of their own">
      Only on the {ratios} screen
    </p>
  );
  return (
    <div className="arrange">
      <div className="arrange-title">
        <h3>{isOne ? "Align to the screen" : "Align to"}</h3>
        {!isOne && (
          <div className="segmented" role="group" aria-label="Align to">
            <button type="button" aria-pressed={!byScreen} onClick={() => setByScreen(false)}>
              Selection
            </button>
            <button type="button" aria-pressed={byScreen} onClick={() => setByScreen(true)}>
              Screen
            </button>
          </div>
        )}
        {isOne && note}
      </div>
      <div className={isOne ? "arrange-row" : "arrange-grid"}>
        {SIDES.map(({ side, label, icon, title }) => (
          <button key={side} type="button" className="btn" aria-label={label} title={title} onClick={() => onAlign(side, toScreen)}>
            <Icon name={icon} />
            {!isOne && label}
          </button>
        ))}
      </div>
      {count > 2 && (
        <>
          <h3>Equal spaces</h3>
          <div className="arrange-grid is-pair">
            <button type="button" className="btn" title="The same space between the elements, from left to right" onClick={() => onDistribute(0)}>
              <Icon name="distributeH" />
              Across
            </button>
            <button type="button" className="btn" title="The same space between the elements, from top to bottom" onClick={() => onDistribute(1)}>
              <Icon name="distributeV" />
              Down
            </button>
          </div>
        </>
      )}
      {!isOne && note}
    </div>
  );
}
