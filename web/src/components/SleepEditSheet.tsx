import { useState } from 'react';
import type { Session, SleepType } from '../api/types';
import { useAddSleep, useUpdateSleep, useDeleteSleep } from '../api/hooks';
import { toLocalInputValue, fromLocalInputValue } from '../lib/format';
import { useOnline } from '../lib/offline';

interface SleepEditSheetProps {
  babyId: number;
  mode: 'add' | 'edit';
  session?: Session;
  defaultType?: SleepType;
  onClose: () => void;
}

/** Now minus N minutes, as a datetime-local input value. */
function nowMinus(minutes: number): string {
  return toLocalInputValue(new Date(Date.now() - minutes * 60000).toISOString());
}

/**
 * Centered modal for adding, editing, or deleting a single sleep session.
 * Uses the shared `.bs-modal-overlay` / `.bs-modal` classes (added by the timer agent).
 */
export function SleepEditSheet({
  babyId,
  mode,
  session,
  defaultType,
  onClose,
}: SleepEditSheetProps) {
  const add = useAddSleep(babyId);
  const update = useUpdateSleep(babyId);
  const remove = useDeleteSleep(babyId);

  const [start, setStart] = useState<string>(() =>
    mode === 'edit' && session
      ? toLocalInputValue(session.startTime)
      : nowMinus(60),
  );
  const [end, setEnd] = useState<string>(() =>
    mode === 'edit' && session
      ? session.endTime
        ? toLocalInputValue(session.endTime)
        : ''
      : nowMinus(0),
  );
  const [type, setType] = useState<SleepType>(() =>
    mode === 'edit' && session ? session.type : defaultType ?? 'nap',
  );
  const [error, setError] = useState<string | null>(null);

  const online = useOnline();
  const pending = online && (add.isPending || update.isPending || remove.isPending);

  function validate(): boolean {
    if (!start) {
      setError('Start time is required.');
      return false;
    }
    // End is required for adds; optional for edits (active session may have none).
    if (mode === 'add' && !end) {
      setError('End time is required.');
      return false;
    }
    if (end && fromLocalInputValue(end) <= fromLocalInputValue(start)) {
      setError('End must be after start.');
      return false;
    }
    return true;
  }

  // Online: wait for the result to show errors. Offline: the mutation is queued
  // (paused) and won't resolve, so close immediately — it'll sync on reconnect.
  const opts = online
    ? { onSuccess: onClose, onError: (e: Error) => setError(e.message) }
    : undefined;

  function handleSave() {
    setError(null);
    if (!validate()) return;

    if (mode === 'add') {
      add.mutate(
        { startTime: fromLocalInputValue(start), endTime: fromLocalInputValue(end), type },
        opts,
      );
    } else if (session) {
      update.mutate(
        {
          id: session.id,
          startTime: fromLocalInputValue(start),
          ...(end ? { endTime: fromLocalInputValue(end) } : {}),
          type,
        },
        opts,
      );
    }
    if (!online) onClose();
  }

  function handleDelete() {
    if (!session) return;
    setError(null);
    remove.mutate({ id: session.id }, opts);
    if (!online) onClose();
  }

  return (
    <div
      className="bs-modal-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bs-modal" role="dialog" aria-modal="true">
        <h2>{mode === 'add' ? 'Add past sleep' : 'Edit sleep'}</h2>

        <div className="field">
          <label htmlFor="sleep-start">Start</label>
          <input
            id="sleep-start"
            type="datetime-local"
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="sleep-end">End</label>
          <input
            id="sleep-end"
            type="datetime-local"
            value={end}
            onChange={(e) => setEnd(e.target.value)}
          />
        </div>

        <div className="field">
          <label>Type</label>
          <div className="segmented" role="group" aria-label="Sleep type">
            <button
              type="button"
              className={type === 'nap' ? 'active' : ''}
              aria-pressed={type === 'nap'}
              onClick={() => setType('nap')}
            >
              Nap
            </button>
            <button
              type="button"
              className={type === 'night' ? 'active' : ''}
              aria-pressed={type === 'night'}
              onClick={() => setType('night')}
            >
              Night
            </button>
          </div>
        </div>

        {error && <div className="error">{error}</div>}

        {mode === 'edit' && session && (
          <button
            type="button"
            className="btn-danger btn-block"
            onClick={handleDelete}
            disabled={pending}
          >
            Delete
          </button>
        )}

        <div className="segmented" style={{ background: 'transparent', padding: 0, marginTop: 14 }}>
          <button
            type="button"
            className="btn-ghost"
            onClick={onClose}
            disabled={pending}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={handleSave}
            disabled={pending}
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}

export default SleepEditSheet;
