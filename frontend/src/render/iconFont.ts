// The two signs that ES-DE writes between letters: the star of a favorite and the gamepad of
// `gamelistinfo`. The shapes are ours; the codes and the widths are those of the ES-DE font.

export const STAR = "\uf005";
export const GAMEPAD = "\uf11b";
export const ICON_FONT = "esth-icons";

const DATA =
  "d09GRgABAAAAAAL4AAoAAAAAA0wAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAABPUy8yAAABYAAAACsAAABgN/xMNmNtYXAAAAGYAAAA" +
  "MwAAADzyQ+9MZ2x5ZgAAAdQAAAC/AAAA5k1J3GdoZWFkAAAA9AAAADYAAAA2K5QVyGhoZWEAAAEsAAAAGwAAACQNggaEaG10eAAA" +
  "AYwAAAAMAAAADBGEAABsb2NhAAABzAAAAAgAAAAIAB4Ac21heHAAAAFIAAAAGAAAACAACAA+bmFtZQAAApQAAABXAAAAaQUgRBVw" +
  "b3N0AAAC7AAAAAwAAAAgAAMAAAABAAAAAQAAFr2oLF8PPPUAAQcAAAAAAOJ/ZgAAAAAA4n9mAAAA//IHgAXeAAAAAwACAAAAAAAA" +
  "eJxjYGRgYGP4z8DAwN7AACEZGVABMwA2PwIZAHicY2BkYGBgZrBhYGEAASYGNAAABuoAR3icY2Bmvc44gYGVgYWBCCCAxLYHAgaG" +
  "D6wfpdnAfDYGRnTlCgwMAO6pBLQAA4QAAAaAAAAHgAAAeJxjYGBgYmBgYAZiESDJCKZZGDSANBuQZmRg+sD6Ufr/fwYGCM3/h+85" +
  "WBUQAAC+uApqAAAAAAAAHgBzeJxjYGRQ/v+JLZb1HgMnAwOjMCujMCMQqTI7PGay+hdU90/4n3DdvyAmK9Z7fz+Z/mv7e5FR9d9t" +
  "Jn3GKlMGBhYGIGBvAFLiDMoM+gzWQBMUjcTEREXY2JSV1NSVwZSaqYmZmbiosqixqLGpsamyKaMSm6iImLGRmamJmjASm4mBuaH3" +
  "ZVfXy96yjaYnTDaWgzm6B0CAaYGpt7cpEJ+G0iwMQHVABTkhITkQ1gOwwgP/HoDlgZiRAcYCAJvARqYAeJwtiEEKgCAABMcSog5B" +
  "0Bc6du0h/UBEVBAFzf+n0RyWnQEkF4KOYPm2MzA1GxFybmVn+//AymHK406vUyy3sTWojKHw4DjxaBKx+d2qpRJQ5BfVCw52AHic" +
  "Y2BmwAsAAH0ABA==";

let loading: Promise<unknown> | null = null;

/** Without it, the browser shows an empty box in the place of each sign. */
export function loadIconFont(): Promise<unknown> {
  loading ??= new FontFace(ICON_FONT, `url("data:font/woff;base64,${DATA}")`).load().then((face) => document.fonts.add(face));
  return loading;
}
