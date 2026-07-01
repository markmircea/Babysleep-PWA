// IANA timezone picker. Defaults to the device zone (set by the caller), but
// lets the user change it — a dropdown of real zones so the value is always
// valid (vs. a free-text field a user could mistype). Falls back to a text
// input on older engines that lack Intl.supportedValuesOf.

// Intl.supportedValuesOf isn't in the ES2020 lib types, so read it loosely.
const ZONES: string[] = (() => {
  try {
    const fn = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] })
      .supportedValuesOf;
    const z = fn ? fn('timeZone') : undefined;
    return Array.isArray(z) && z.length ? z : [];
  } catch {
    return [];
  }
})();

interface TimezoneSelectProps {
  id?: string;
  value: string;
  onChange: (tz: string) => void;
}

export default function TimezoneSelect({ id, value, onChange }: TimezoneSelectProps) {
  // No zone list available (old browser) → keep a usable free-text input.
  if (ZONES.length === 0) {
    return (
      <input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="America/Los_Angeles"
        autoComplete="off"
        required
      />
    );
  }

  const valueInList = ZONES.includes(value);

  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} required>
      {/* Keep an unusual/legacy current value selectable even if not in the list. */}
      {!valueInList && value && <option value={value}>{value}</option>}
      {ZONES.map((z) => (
        <option key={z} value={z}>
          {z.replace(/_/g, ' ')}
        </option>
      ))}
    </select>
  );
}
