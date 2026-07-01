import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useBaby, useUpdateBaby, useDeleteFamily } from '../api/hooks';
import { getBabyId, getFamilyCode, clearToken } from '../api/client';
import type { NapMode, WwOverrides } from '../api/types';
import NotificationsCard from '../components/NotificationsCard';
import DeviceNameCard from '../components/DeviceNameCard';
import TimezoneSelect from '../components/TimezoneSelect';

/**
 * Local mirror of server/src/lib/wwTable.ts + interpolate.ts. The server owns
 * the canonical values; we duplicate the minimal lookup here only to pre-fill
 * the wake-window editor when a baby has no overrides. Windows interpolate with
 * her exact age (continuous) instead of stepping at brackets. Kept in sync by hand.
 *   two   -> [beforeNap1, beforeNap2, beforeBedtime]
 *   three -> [beforeNap1, beforeNap2, beforeNap3, beforeBedtime]
 */
const TWO_ANCHORS: { age: number; value: number[] }[] = [
  { age: 4, value: [120, 135, 150] },
  { age: 6, value: [165, 180, 210] },
  { age: 9, value: [165, 195, 225] },
  { age: 12, value: [180, 210, 240] },
  { age: 15, value: [210, 225, 240] },
  { age: 18, value: [240, 270, 300] },
  { age: 24, value: [300, 330, 360] },
];
const THREE_ANCHORS: { age: number; value: number[] }[] = [
  { age: 4, value: [90, 105, 120, 135] },
  { age: 6, value: [135, 150, 165, 180] },
  { age: 9, value: [135, 150, 165, 180] },
  { age: 12, value: [150, 165, 180, 195] },
  { age: 15, value: [165, 180, 195, 210] },
  { age: 18, value: [180, 195, 210, 225] },
  { age: 24, value: [180, 195, 210, 225] },
];

function interpArray(age: number, anchors: { age: number; value: number[] }[], step = 5): number[] {
  const len = anchors[0].value.length;
  const out: number[] = [];
  for (let i = 0; i < len; i++) {
    let v: number;
    if (age <= anchors[0].age) v = anchors[0].value[i];
    else if (age >= anchors[anchors.length - 1].age) v = anchors[anchors.length - 1].value[i];
    else {
      v = anchors[anchors.length - 1].value[i];
      for (let j = 1; j < anchors.length; j++) {
        if (age <= anchors[j].age) {
          const a = anchors[j - 1];
          const b = anchors[j];
          const span = b.age - a.age;
          const t = span === 0 ? 0 : (age - a.age) / span;
          v = a.value[i] + t * (b.value[i] - a.value[i]);
          break;
        }
      }
    }
    out.push(Math.round(v / step) * step);
  }
  return out;
}

function defaultWindowsForAge(ageMonths: number): WwOverrides {
  return { two: interpArray(ageMonths, TWO_ANCHORS), three: interpArray(ageMonths, THREE_ANCHORS) };
}

/** Fractional months → "7 mo 2 wk" style label. */
function fmtAge(ageMonthsExact: number): string {
  const months = Math.floor(ageMonthsExact);
  const weeks = Math.floor((ageMonthsExact - months) * 4.345);
  if (months <= 0) return `${weeks} wk`;
  return weeks > 0 ? `${months} mo ${weeks} wk` : `${months} mo`;
}

function windowLabels(napMode: NapMode): string[] {
  return napMode === '2'
    ? ['Before nap 1', 'Before nap 2', 'Before bedtime']
    : ['Before nap 1', 'Before nap 2', 'Before nap 3', 'Before bedtime'];
}

export default function Settings() {
  const babyId = getBabyId() as number;
  const { data: baby, isLoading, isError } = useBaby(babyId);
  const updateBaby = useUpdateBaby(babyId);
  const deleteFamily = useDeleteFamily();
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  function onDeleteAll() {
    if (deleteFamily.isPending) return;
    deleteFamily.mutate(undefined, {
      onSuccess: () => {
        // Wipe all local state (token, baby, family code, cached queries) and
        // hard-reload to the onboarding screen.
        localStorage.clear();
        window.location.replace(import.meta.env.BASE_URL || '/');
      },
    });
  }

  const [name, setName] = useState('');
  const [dob, setDob] = useState('');
  const [timezone, setTimezone] = useState('');
  const [napMode, setNapMode] = useState<NapMode>('3');
  const [bedEarliest, setBedEarliest] = useState('19:00');
  const [bedLatest, setBedLatest] = useState('20:00');
  const [vitDEnabled, setVitDEnabled] = useState(false);
  const [vitDTime, setVitDTime] = useState('09:00');
  const [windows, setWindows] = useState<WwOverrides | null>(null);
  const [usingDefaults, setUsingDefaults] = useState(true);
  const [copied, setCopied] = useState(false);

  // Seed editable state from the loaded baby (once it arrives / changes).
  useEffect(() => {
    if (!baby) return;
    setName(baby.name);
    setDob(baby.dob);
    setTimezone(baby.timezone);
    setNapMode(baby.napMode);
    setBedEarliest(baby.settings.targetBedtimeEarliest);
    setBedLatest(baby.settings.targetBedtimeLatest);
    setVitDEnabled(baby.settings.vitaminDEnabled);
    setVitDTime(baby.settings.vitaminDTime);
    if (baby.wwOverrides) {
      setWindows(baby.wwOverrides);
      setUsingDefaults(false);
    } else {
      setWindows(defaultWindowsForAge(baby.ageMonthsExact));
      setUsingDefaults(true);
    }
  }, [baby]);

  const activeWindows = useMemo<number[]>(() => {
    if (!windows) return [];
    return napMode === '2' ? windows.two : windows.three;
  }, [windows, napMode]);

  const familyCode = getFamilyCode();

  if (isLoading) {
    return (
      <div className="set">
        <p className="muted">Loading…</p>
      </div>
    );
  }
  if (isError || !baby) {
    return (
      <div className="set">
        <p className="error">Couldn't load baby settings.</p>
        <Link to="/">← Back</Link>
      </div>
    );
  }

  function updateWindow(index: number, minutes: number) {
    setWindows((prev) => {
      const base: WwOverrides = prev
        ? { two: [...prev.two], three: [...prev.three] }
        : defaultWindowsForAge(baby!.ageMonthsExact);
      const arr = napMode === '2' ? base.two : base.three;
      arr[index] = minutes;
      return base;
    });
    setUsingDefaults(false);
  }

  function resetToDefaults() {
    setWindows(defaultWindowsForAge(baby!.ageMonthsExact));
    setUsingDefaults(true);
  }

  function onSave(e: FormEvent) {
    e.preventDefault();
    if (updateBaby.isPending) return;
    updateBaby.mutate({
      name: name.trim(),
      dob,
      timezone: timezone.trim(),
      napMode,
      settings: {
        targetBedtimeEarliest: bedEarliest,
        targetBedtimeLatest: bedLatest,
        vitaminDEnabled: vitDEnabled,
        vitaminDTime: vitDTime,
      },
      // null clears overrides → server reverts to age defaults.
      wwOverrides: usingDefaults ? null : windows,
    });
  }

  async function copyCode() {
    if (!familyCode) return;
    try {
      await navigator.clipboard.writeText(String(familyCode));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  function signOut() {
    clearToken();
    window.location.reload();
  }

  const labels = windowLabels(napMode);

  return (
    <div className="set">
      <header className="set-head">
        <Link to="/" className="set-back">
          ← Back
        </Link>
        <h1 className="set-title">Settings</h1>
      </header>

      <DeviceNameCard />

      <NotificationsCard babyId={babyId} />

      <form className="set-form" onSubmit={onSave}>
        <div className="card">
          <h2 className="set-section">Baby</h2>

          <div className="field">
            <label htmlFor="set-name">Name</label>
            <input
              id="set-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="off"
              required
            />
          </div>

          <div className="field">
            <label htmlFor="set-dob">Date of birth</label>
            <input
              id="set-dob"
              type="date"
              value={dob}
              onChange={(e) => setDob(e.target.value)}
              max={new Date().toISOString().slice(0, 10)}
              required
            />
            <p className="muted set-hint">Age: {fmtAge(baby.ageMonthsExact)}</p>
          </div>

          <div className="field">
            <label htmlFor="set-tz">Time zone</label>
            <TimezoneSelect id="set-tz" value={timezone} onChange={setTimezone} />
          </div>
        </div>

        <div className="card">
          <h2 className="set-section">Bedtime</h2>
          <div className="field set-ww-row">
            <label htmlFor="set-bed-early">Earliest</label>
            <input
              id="set-bed-early"
              type="time"
              value={bedEarliest}
              onChange={(e) => setBedEarliest(e.target.value)}
            />
          </div>
          <div className="field set-ww-row">
            <label htmlFor="set-bed-late">Latest</label>
            <input
              id="set-bed-late"
              type="time"
              value={bedLatest}
              onChange={(e) => setBedLatest(e.target.value)}
            />
          </div>
          <p className="muted set-hint">
            The SweetSpot still computes bedtime from her recent nights + last wake — this just
            anchors it. “Earliest” is also the nap/night line: a sleep starting before it is a nap
            (a predicted one before it is a bridging catnap); a sleep at/after it — or one that runs
            past midnight — counts as night sleep. Bedtime is kept within Earliest–Latest.
          </p>
        </div>

        <div className="card">
          <h2 className="set-section">
            Naps &amp; wake windows{' '}
            <span className="muted set-section-sub">
              ({napMode === '2' ? '2-nap' : '3-nap'} day, minutes)
            </span>
          </h2>

          <div className="field">
            <label id="set-schedule-label">Schedule</label>
            <div className="segmented" role="radiogroup" aria-labelledby="set-schedule-label">
              <button
                type="button"
                role="radio"
                aria-checked={napMode === '2'}
                className={napMode === '2' ? 'active' : ''}
                onClick={() => setNapMode('2')}
              >
                2-nap day
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={napMode === '3'}
                className={napMode === '3' ? 'active' : ''}
                onClick={() => setNapMode('3')}
              >
                3-nap day
              </button>
            </div>
          </div>

          <hr className="set-divider" />

          <p className="muted set-hint" style={{ marginTop: 0, marginBottom: 10 }}>
            Age-based starting points (she's {fmtAge(baby.ageMonthsExact)}). The SweetSpot learns her real
            windows from recent sleep and blends them in automatically — editing here sets a fixed
            override instead.
          </p>

          <div className="set-ww">
            {activeWindows.map((mins, i) => (
              <div className="field set-ww-row" key={`${napMode}-${i}`}>
                <label htmlFor={`ww-${i}`}>{labels[i]}</label>
                <input
                  id={`ww-${i}`}
                  type="number"
                  min={0}
                  max={600}
                  step={5}
                  value={mins}
                  onChange={(e) => updateWindow(i, Math.max(0, Number(e.target.value) || 0))}
                />
              </div>
            ))}
          </div>

          <div className="set-ww-foot">
            <span className="muted set-hint">
              {usingDefaults
                ? '✓ Auto — shifts with her age and adapts to her recent sleep.'
                : 'Manual override — won’t auto-update with age.'}
            </span>
            {!usingDefaults && (
              <button type="button" className="btn-ghost set-reset" onClick={resetToDefaults}>
                Use age defaults
              </button>
            )}
          </div>
        </div>

        <div className="card">
          <h2 className="set-section">Vitamin D reminder</h2>
          <label className="set-toggle">
            <input
              type="checkbox"
              checked={vitDEnabled}
              onChange={(e) => setVitDEnabled(e.target.checked)}
            />
            <span>Daily Vigantol (vitamin D) reminder</span>
          </label>
          <div className="field set-ww-row">
            <label htmlFor="set-vitd-time">Time</label>
            <input
              id="set-vitd-time"
              type="time"
              value={vitDTime}
              onChange={(e) => setVitDTime(e.target.value)}
              disabled={!vitDEnabled}
            />
          </div>
          <p className="muted set-hint">
            Family-wide — once a day at this time, on every device that has notifications turned on
            above.
          </p>
        </div>

        <div className="card set-actions">
          <button
            type="submit"
            className="btn-primary btn-block"
            disabled={updateBaby.isPending || !name.trim() || !dob || !timezone.trim()}
          >
            {updateBaby.isPending ? 'Saving…' : 'Save changes'}
          </button>

          <div role="status" aria-live="polite">
            {updateBaby.isError && (
              <p className="error">
                {updateBaby.error instanceof Error
                  ? updateBaby.error.message
                  : 'Could not save changes'}
              </p>
            )}
            {updateBaby.isSuccess && !updateBaby.isPending && (
              <p className="set-saved">Saved.</p>
            )}
          </div>
        </div>
      </form>

      <div className="card">
        <h2 className="set-section">Family</h2>
        <p className="muted set-hint">Share this code so a partner can join.</p>
        <div className="set-code-row">
          <div className="set-code" aria-label={`Family code ${familyCode ?? ''}`}>
            {familyCode ?? '—'}
          </div>
          <button
            type="button"
            className="btn-primary set-copy"
            onClick={copyCode}
            disabled={!familyCode}
            aria-live="polite"
          >
            {copied ? 'Copied!' : 'Copy'}
          </button>
        </div>
      </div>

      <div className="card">
        <h2 className="set-section">Device</h2>
        <p className="muted set-hint">
          Signing out removes this device's access. You can rejoin with the family code.
        </p>
        <button type="button" className="btn-danger btn-block" onClick={signOut}>
          Sign out this device
        </button>
      </div>

      <div className="card">
        <h2 className="set-section">Delete all data</h2>
        <p className="muted set-hint">
          Permanently deletes this family — {baby.name}'s profile, every sleep
          record, all devices, and notification subscriptions. This affects everyone
          sharing the family code and cannot be undone.
        </p>
        {!confirmingDelete ? (
          <button
            type="button"
            className="btn-danger btn-block"
            onClick={() => setConfirmingDelete(true)}
          >
            Delete all data
          </button>
        ) : (
          <>
            <p className="error" role="alert" style={{ marginTop: 0 }}>
              This permanently erases everything for {baby.name}. Are you sure?
            </p>
            <div className="set-delete-confirm">
              <button
                type="button"
                className="btn-ghost btn-block"
                onClick={() => setConfirmingDelete(false)}
                disabled={deleteFamily.isPending}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-danger btn-block"
                onClick={onDeleteAll}
                disabled={deleteFamily.isPending}
              >
                {deleteFamily.isPending ? 'Deleting…' : 'Yes, delete everything'}
              </button>
            </div>
            {deleteFamily.isError && (
              <p className="error" role="alert">
                {deleteFamily.error instanceof Error
                  ? deleteFamily.error.message
                  : 'Could not delete data'}
              </p>
            )}
          </>
        )}
      </div>

      <style>{setStyles}</style>
    </div>
  );
}

const setStyles = `
.set { display: flex; flex-direction: column; gap: 16px; }
.set-form { display: flex; flex-direction: column; gap: 16px; }
.set-head { display: flex; align-items: center; gap: 12px; }
.set-back { font-weight: 600; }
.set-title { font-size: 1.5rem; margin-left: auto; }
.set-section { font-size: 1.05rem; margin-bottom: 12px; }
.set-section-sub { font-size: 0.85rem; font-weight: 400; }
.set-hint { font-size: 0.85rem; margin-top: 6px; }
.set-divider { border: none; border-top: 1px solid var(--card-2); margin: 16px 0; }
.set-ww-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.set-ww-row label { margin-bottom: 0; font-size: 0.95rem; color: var(--text); }
.set-ww-row input { width: auto; max-width: 132px; text-align: center; }
.set-ww { display: flex; flex-direction: column; gap: 0; }
.set-ww-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin: 4px 0 6px;
}
.set-reset { padding: 8px 12px; min-height: 40px; font-size: 0.9rem; }
.set-toggle { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; cursor: pointer; }
.set-toggle input { width: 20px; height: 20px; }
.set-actions { display: flex; flex-direction: column; gap: 8px; }
.set-saved { color: var(--green); font-size: 0.9rem; margin: 0; text-align: center; }
.set-code-row { display: flex; align-items: stretch; gap: 10px; }
.set-code {
  flex: 1;
  display: flex;
  align-items: center;
  font-size: 1.5rem;
  font-weight: 800;
  letter-spacing: 0.22em;
  color: var(--green);
  background: var(--card-2);
  border-radius: 12px;
  padding: 12px 14px;
  font-variant-numeric: tabular-nums;
}
.set-copy { white-space: nowrap; }
.set-delete-confirm { display: flex; gap: 10px; }
`;
