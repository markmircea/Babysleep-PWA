import { useState, type FormEvent } from 'react';
import { useCreateFamily, useJoinFamily } from '../api/hooks';
import { ApiError } from '../api/client';
import type { NapMode } from '../api/types';
import TimezoneSelect from '../components/TimezoneSelect';

type Mode = 'create' | 'join';

const defaultTz = Intl.DateTimeFormat().resolvedOptions().timeZone;

function errMsg(e: unknown): string {
  if (e instanceof ApiError) return e.message || 'Something went wrong';
  if (e instanceof Error) return e.message;
  return 'Something went wrong';
}

export default function Onboarding() {
  const [mode, setMode] = useState<Mode>('create');

  return (
    <div className="ob">
      <header className="ob-head">
        <div className="ob-logo" aria-hidden>
          🌙
        </div>
        <h1 className="ob-title">BabySleep</h1>
        <p className="muted ob-sub">Track naps &amp; find the sweet spot together.</p>
      </header>

      <div className="segmented ob-modes">
        <button
          type="button"
          className={mode === 'create' ? 'active' : ''}
          onClick={() => setMode('create')}
        >
          Create
        </button>
        <button
          type="button"
          className={mode === 'join' ? 'active' : ''}
          onClick={() => setMode('join')}
        >
          Join
        </button>
      </div>

      {mode === 'create' ? <CreateForm /> : <JoinForm />}

      <style>{obStyles}</style>
    </div>
  );
}

// Finish onboarding with a full navigation so App re-reads the freshly stored
// token/babyId from localStorage (a SPA navigate() would not re-run that gate).
// Navigate to the app's base (e.g. "/sleep/"), NOT the domain root.
function finishOnboarding() {
  window.location.assign(import.meta.env.BASE_URL);
}

function CreateForm() {
  const createFamily = useCreateFamily();

  const [babyName, setBabyName] = useState('');
  const [dob, setDob] = useState('');
  const [napMode, setNapMode] = useState<NapMode>('3');
  const [timezone, setTimezone] = useState(defaultTz);
  const [familyName, setFamilyName] = useState('');
  const [createdCode, setCreatedCode] = useState<string | null>(null);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (createFamily.isPending) return;
    createFamily.mutate(
      {
        familyName: familyName.trim() || undefined,
        babyName: babyName.trim(),
        dob,
        timezone,
        napMode,
      },
      {
        onSuccess: (data) => {
          setCreatedCode(data.familyCode);
        },
      }
    );
  }

  // After success, show the family code prominently before entering the app.
  if (createdCode) {
    return (
      <div className="card ob-success">
        <h2>You're all set!</h2>
        <p className="muted">Share this code with your partner so they can join:</p>
        <div className="ob-code" role="text" aria-label={`Family code ${createdCode}`}>
          {createdCode}
        </div>
        <p className="muted ob-code-note">
          They can install BabySleep and tap “Join” with this code.
        </p>
        <button className="btn-primary btn-block" onClick={finishOnboarding}>
          Continue
        </button>
      </div>
    );
  }

  return (
    <form className="card" onSubmit={onSubmit}>
      <div className="field">
        <label htmlFor="ob-baby">Baby's name</label>
        <input
          id="ob-baby"
          value={babyName}
          onChange={(e) => setBabyName(e.target.value)}
          placeholder="e.g. Evie"
          autoComplete="off"
          required
        />
      </div>

      <div className="field">
        <label htmlFor="ob-dob">Date of birth</label>
        <input
          id="ob-dob"
          type="date"
          value={dob}
          onChange={(e) => setDob(e.target.value)}
          max={new Date().toISOString().slice(0, 10)}
          required
        />
      </div>

      <div className="field">
        <label>Default schedule</label>
        <div className="segmented">
          <button
            type="button"
            className={napMode === '2' ? 'active' : ''}
            onClick={() => setNapMode('2')}
          >
            2-nap day
          </button>
          <button
            type="button"
            className={napMode === '3' ? 'active' : ''}
            onClick={() => setNapMode('3')}
          >
            3-nap day
          </button>
        </div>
      </div>

      <div className="field">
        <label htmlFor="ob-tz">Time zone</label>
        <TimezoneSelect id="ob-tz" value={timezone} onChange={setTimezone} />
        <p className="muted" style={{ fontSize: '0.8rem', marginTop: 6 }}>
          Detected automatically — change only if your baby is in a different zone.
        </p>
      </div>

      <div className="field">
        <label htmlFor="ob-family">Family name (optional)</label>
        <input
          id="ob-family"
          value={familyName}
          onChange={(e) => setFamilyName(e.target.value)}
          placeholder="e.g. The Smiths"
          autoComplete="off"
        />
      </div>

      <button
        type="submit"
        className="btn-primary btn-block"
        disabled={createFamily.isPending || !babyName.trim() || !dob || !timezone.trim()}
      >
        {createFamily.isPending ? 'Creating…' : 'Create family'}
      </button>

      {createFamily.isError && <p className="error">{errMsg(createFamily.error)}</p>}
    </form>
  );
}

function JoinForm() {
  const joinFamily = useJoinFamily();

  const [familyCode, setFamilyCode] = useState('');
  const [deviceLabel, setDeviceLabel] = useState('');

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (joinFamily.isPending) return;
    joinFamily.mutate(
      {
        familyCode: familyCode.trim().toUpperCase(),
        deviceLabel: deviceLabel.trim() || undefined,
      },
      {
        onSuccess: finishOnboarding,
      }
    );
  }

  return (
    <form className="card" onSubmit={onSubmit}>
      <div className="field">
        <label htmlFor="ob-code">Family code</label>
        <input
          id="ob-code"
          value={familyCode}
          onChange={(e) => setFamilyCode(e.target.value.toUpperCase())}
          placeholder="e.g. K7P2QX"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          className="ob-code-input"
          required
        />
      </div>

      <div className="field">
        <label htmlFor="ob-label">This device's name (optional)</label>
        <input
          id="ob-label"
          value={deviceLabel}
          onChange={(e) => setDeviceLabel(e.target.value)}
          placeholder="e.g. Mum's phone"
          autoComplete="off"
        />
      </div>

      <button
        type="submit"
        className="btn-primary btn-block"
        disabled={joinFamily.isPending || !familyCode.trim()}
      >
        {joinFamily.isPending ? 'Joining…' : 'Join family'}
      </button>

      {joinFamily.isError && <p className="error">{errMsg(joinFamily.error)}</p>}
    </form>
  );
}

const obStyles = `
.ob { display: flex; flex-direction: column; gap: 18px; padding-top: 8px; }
.ob-head { text-align: center; }
.ob-logo { font-size: 44px; line-height: 1; }
.ob-title { font-size: 1.9rem; margin-top: 8px; }
.ob-sub { margin-top: 6px; }
.ob-modes { margin: 0 auto; width: 100%; }
.ob-success { text-align: center; display: flex; flex-direction: column; gap: 14px; }
.ob-code {
  font-size: 2.2rem;
  font-weight: 800;
  letter-spacing: 0.32em;
  color: var(--green);
  background: var(--card-2);
  border-radius: var(--radius);
  padding: 18px 12px 18px 18px;
  font-variant-numeric: tabular-nums;
}
.ob-code-note { font-size: 0.9rem; }
.ob-code-input {
  text-transform: uppercase;
  letter-spacing: 0.22em;
  font-weight: 700;
  text-align: center;
}
`;
