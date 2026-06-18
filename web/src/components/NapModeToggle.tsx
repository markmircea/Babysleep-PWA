import type { NapMode } from '../api/types';

interface NapModeToggleProps {
  value: NapMode;
  onChange: (value: NapMode) => void;
  disabled?: boolean;
}

/**
 * Segmented control toggling between a 2-nap and 3-nap day. Controlled.
 */
export default function NapModeToggle({ value, onChange, disabled }: NapModeToggleProps) {
  return (
    <div className="segmented" role="group" aria-label="Naps per day" aria-busy={disabled}>
      <button
        type="button"
        className={value === '2' ? 'active' : ''}
        aria-pressed={value === '2'}
        disabled={disabled}
        onClick={() => onChange('2')}
      >
        2-nap day
      </button>
      <button
        type="button"
        className={value === '3' ? 'active' : ''}
        aria-pressed={value === '3'}
        disabled={disabled}
        onClick={() => onChange('3')}
      >
        3-nap day
      </button>
    </div>
  );
}
