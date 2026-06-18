import { useEffect, useState } from 'react';
import { useDeviceName, useUpdateDeviceName } from '../api/hooks';

/** Settings card: set the caregiver name for THIS device — shown as "by <name>"
 *  on the sleeps logged from this phone. */
export default function DeviceNameCard() {
  const { data } = useDeviceName();
  const update = useUpdateDeviceName();
  const [name, setName] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (data) setName(data.name ?? '');
  }, [data?.name]);

  function save() {
    setSaved(false);
    update.mutate(
      { name: name.trim() },
      { onSuccess: () => { setSaved(true); setTimeout(() => setSaved(false), 1500); } },
    );
  }

  return (
    <div className="card">
      <h2 className="set-section">Your name (this device)</h2>
      <p className="muted" style={{ fontSize: '0.9rem', marginBottom: 12 }}>
        Shown as “by {name.trim() || '…'}” on the sleeps you log from this phone.
      </p>
      <div className="field">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Mark"
          autoComplete="off"
        />
      </div>
      <button
        type="button"
        className="btn-primary btn-block"
        onClick={save}
        disabled={update.isPending}
      >
        {update.isPending ? 'Saving…' : saved ? 'Saved ✓' : 'Save name'}
      </button>
      {update.isError && <div className="error">Couldn’t save — try again.</div>}
    </div>
  );
}
