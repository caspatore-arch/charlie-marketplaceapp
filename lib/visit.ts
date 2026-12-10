/**
 * Counts one site visit for the founder dashboard (POST /api/visit). On the
 * web it fires once per browser tab, so reloads and in-app navigation don't
 * add more; in the phone app it fires once per launch. Sends only the
 * platform name and a coarse source label (instagram, google, direct, ...),
 * never a raw referrer or link. Failures are ignored: counting must never
 * affect the app.
 *
 * The source is worked out once per browser tab and kept in sessionStorage so
 * a sign-up later in the same tab can reuse it (countSignup).
 */
import { Platform } from 'react-native';

import { apiBaseUrl } from '@/lib/trpc';
import { detectSource, normaliseSource, type VisitSource } from '@/lib/visitSource';

const KEY = 'dibbs.visitCounted';
const SOURCE_KEY = 'dibbs.visitSource';
let sent = false;

function store(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.sessionStorage ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

/** The source remembered for this tab (computed on first use); native is always direct. */
export function getVisitSource(): VisitSource {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return 'direct';
  const s = store();
  try {
    const saved = normaliseSource(s?.getItem(SOURCE_KEY));
    if (saved) return saved;
  } catch {
    // fall through and detect again
  }
  let source: VisitSource = 'direct';
  try {
    source = detectSource({
      search: window.location?.search ?? '',
      referrer: typeof document !== 'undefined' ? document.referrer : '',
      ownHost: window.location?.hostname ?? '',
    });
  } catch {
    // keep direct
  }
  try {
    s?.setItem(SOURCE_KEY, source);
  } catch {
    // storage blocked
  }
  return source;
}

export function countVisit(): void {
  if (sent) return;
  sent = true;
  const platform = Platform.OS === 'web' || Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : null;
  if (!platform) return;
  const source = getVisitSource(); // always remember it, even if this tab was already counted
  if (platform === 'web') {
    try {
      const s = store();
      if (s?.getItem(KEY)) return;
      s?.setItem(KEY, '1');
    } catch {
      // storage blocked (private mode); count anyway
    }
  }
  fetch(`${apiBaseUrl}/api/visit?platform=${platform}&source=${source}`, { method: 'POST' }).catch(() => {});
}

/** Counts one brand-new account against the tab's remembered source. */
export function countSignup(): void {
  try {
    fetch(`${apiBaseUrl}/api/visit/signup?source=${getVisitSource()}`, { method: 'POST' }).catch(() => {});
  } catch {
    // never affect sign-up
  }
}
