import { useEffect, useRef, useState } from "react";
import { FolderPicker, type FolderList } from "./FolderPicker";

interface FolderDialogProps {
  start?: string;
  onOpen: (path: string) => void;
  onClose: () => void;
}

/** Chooses the folder of a theme that exists. */
export function FolderDialog({ start, onOpen, onClose }: FolderDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  const [list, setList] = useState<FolderList | null>(null);

  return (
    <dialog ref={dialog} className="dialog folder-dialog" aria-labelledby="folder-title" onClose={onClose}>
      <h2 id="folder-title">Open theme folder</h2>
      <p>Choose the folder that contains the file theme.xml.</p>
      <FolderPicker start={start} onShow={setList} />
      <div className="dialog-actions">
        <span>{list && !list.isTheme && "This folder has no theme.xml."}</span>
        <button className="btn" onClick={() => dialog.current?.close()}>
          Cancel
        </button>
        <button className="btn btn-primary" disabled={!list?.isTheme} onClick={() => onOpen(list!.path)}>
          Open this theme
        </button>
      </div>
    </dialog>
  );
}
