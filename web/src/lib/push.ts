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

/**
 * True when running as the installed app (Android TWA / standalone PWA) rather
 * than a normal browser tab. Used to give the right "re-enable notifications"
 * instructions: an installed app has no address bar, so it points at OS settings.
 */
export function isInstalledApp(): boolean {
  if (typeof window === 'undefined') return false;
  const mm = (q: string): boolean => {
    try {
      return window.matchMedia(q).matches;
    } catch {
      return false;
    }
  };
  const standalone =
    mm('(display-mode: standalone)') ||
    mm('(display-mode: fullscreen)') ||
    mm('(display-mode: minimal-ui)');
  const twa = typeof document !== 'undefined' && document.referrer.startsWith('android-app://');
  const iosStandalone = (navigator as unknown as { standalone?: boolean }).standalone === true;
  return standalone || twa || iosStandalone;
}

/** Context-aware instructions for re-enabling notifications after they were blocked. */
export function blockedNotificationsMessage(): string {
  return isInstalledApp()
    ? 'Notifications are blocked. Open your phone’s Settings → Apps → BabySleep → Notifications, turn them on, then come back and try again.'
    : 'Notifications are blocked for this site. Tap the icon to the left of the address bar → Permissions → Notifications → Allow, then reload and try again.';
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
    throw new Error(blockedNotificationsMessage());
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
