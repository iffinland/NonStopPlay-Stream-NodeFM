import { STATION_DOCUMENT_MAX_BYTES, type StationDocumentSize } from './collaborationService';

/** From here on, every small change sends a noticeable amount of data. */
const LARGE_DOCUMENT_BYTES = 2 * 1024 * 1024;

const megabytes = (bytes: number) => bytes / (1024 * 1024);

/** How much each administrator's station document has grown. */
export function StationDataSize({ sizes }: { sizes: readonly StationDocumentSize[] }) {
  if (!sizes.length) return null;
  const limit = megabytes(STATION_DOCUMENT_MAX_BYTES).toFixed(0);
  const large = sizes.some(({ bytes }) => bytes >= LARGE_DOCUMENT_BYTES);
  return (
    <section>
      <h3>Station data size</h3>
      <ul>
        {sizes.map(({ name, bytes }) => (
          <li key={name}>
            <strong>{name}</strong> · {megabytes(bytes).toFixed(1)} MB of {limit} MB
          </li>
        ))}
      </ul>
      {large && (
        <p className="form-error">
          A station document is large and every change sends it again. Adding or removing an
          administrator moves all data into the station access document and starts the personal
          documents empty.
        </p>
      )}
    </section>
  );
}
