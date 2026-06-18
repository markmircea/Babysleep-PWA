// Browser push subscription helpers for SweetSpot notifications.
import { apiFetch } from '../api/client';

export function isPushSupported(): boolean {
  return (
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function notificationPermission(): NotificationPermission | 'unsupported' {
  return isPushSupported() ? Notification.permission : 'unsupported';
}

/** Is this device currently subscribed to push? */
export async function isSubscribed(): Promise<boolean> {
  if (!isPushSupported()) return false;
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) return false;
  const sub = await reg.pushManager.getSubscription();
  return !!sub;
}

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** Request permission, subscribe with the server's VAPID key, and register on the API. */
export async function enablePush(babyId: number, leadMinutes = 15): Promise<void> {
  if (!isPushSupported()) throw new Error('Push not supported on this device');

  if (Notification.permission === 'denied') {
    throw new Error(
      'Notifications are blocked for this site. In Chrome, tap the icon left of the address bar → Permissions → Notifications → Allow, then reload and try again.',
    );
  }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Notification permission was not granted.');

  const reg = await navigator.serviceWorker.ready;
  const { publicKey } = await apiFetch<{ publicKey: string }>('/api/push/key', { auth: false });
  if (!publicKey) throw new Error('Server is missing its VAPID key');
  const appKey = urlBase64ToUint8Array(publicKey);

  // Reuse an existing subscription only if it was made with the SAME VAPID key;
  // otherwise (key rotated) drop it and re-subscribe, else sends would 403.
  let sub = await reg.pushManager.getSubscription();
  if (sub) {
    const cur = new Uint8Array(sub.options.applicationServerKey ?? new ArrayBuffer(0));
    const sameKey = cur.length === appKey.length && cur.every((b, i) => b === appKey[i]);
    if (!sameKey) {
      await sub.unsubscribe().catch(() => undefined);
      sub = null;
    }
  }
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: appKey as BufferSource,
    });
  }

  await apiFetch('/api/push/subscribe', {
    method: 'POST',
    body: { babyId, subscription: sub.toJSON(), leadMinutes },
  });
}

/** Unsubscribe this device and remove it from the API. */
export async function disablePush(): Promise<void> {
  if (!isPushSupported()) return;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = reg ? await reg.pushManager.getSubscription() : null;
  if (sub) {
    await apiFetch('/api/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } }).catch(
      () => undefined,
    );
    await sub.unsubscribe().catch(() => undefined);
  }
}
