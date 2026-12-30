import { isMain, type Destination } from "../items";

interface DestinationListProps {
  destinations: Destination[];
  chosen: Destination | null;
  onChoose: (destination: Destination) => void;
}

export const destinationKey = ({ file, container }: Destination) => `${container} ${file}`;

/** Places of the theme, to choose one. */
export function DestinationList({ destinations, chosen, onChoose }: DestinationListProps) {
  return (
    <div className="destination-list">
      {destinations.map((each) => (
        <label key={destinationKey(each)} className="destination">
          <input type="radio" name="destination" checked={each === chosen} onChange={() => onChoose(each)} />
          <span>
            <strong>{isMain(each) ? "Main part of the theme" : each.block || each.file}</strong>
            <small>{isMain(each) ? "theme.xml, applies to all options" : each.block && each.file}</small>
          </span>
        </label>
      ))}
    </div>
  );
}
