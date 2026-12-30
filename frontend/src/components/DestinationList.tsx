import { isMain, type Destination } from "../items";

interface DestinationListProps {
  destinations: Destination[];
  chosen: Destination | null;
  onChoose: (destination: Destination) => void;
}

export const destinationKey = ({ file, container }: Destination) => `${container} ${file}`;

/** Lugares do tema, para escolher um. */
export function DestinationList({ destinations, chosen, onChoose }: DestinationListProps) {
  return (
    <div className="destination-list">
      {destinations.map((each) => (
        <label key={destinationKey(each)} className="destination">
          <input type="radio" name="destination" checked={each === chosen} onChange={() => onChoose(each)} />
          <span>
            <strong>{isMain(each) ? "Parte principal do tema" : each.block || each.file}</strong>
            <small>{isMain(each) ? "theme.xml, vale com todas as opções" : each.block && each.file}</small>
          </span>
        </label>
      ))}
    </div>
  );
}
