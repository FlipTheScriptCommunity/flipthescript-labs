// Shared by every guide that supports Floci "real mode" (bundled into each guide
// by its own build — this file has no dependencies).
//
// The guide page (apps/web/src/components/guides/guide-embed.tsx) owns the Floci
// connection and tells the embedded guide whether real mode is on; the guide
// reports back what it really created so the page can show "check it
// yourself" commands. Message shapes are defined in apps/web/src/lib/floci.ts.

export const FLOCI_ENDPOINT = 'http://localhost:4566';

// Floci's dummy credentials; nothing here can reach a real AWS account.
export const FLOCI_CREDENTIALS = {
  accessKeyId: 'test',
  secretAccessKey: 'test',
};

// Floci's default account ID — real ARNs in real mode carry it.
export const FLOCI_ACCOUNT_ID = '000000000000';

const embedded = () =>
  typeof window !== 'undefined' && window.parent !== window;

// Calls back with true/false whenever the page reports real mode on/off.
// Returns an unsubscribe function. Opened standalone (not embedded), a guide
// never hears anything and stays in simulation mode.
export function subscribeToFlociStatus(callback) {
  if (!embedded()) return () => {};
  const onMessage = (event) => {
    if (event.origin !== window.location.origin) return;
    if (event.source !== window.parent) return;
    const data = event.data;
    if (data?.source === 'fts-site' && data.type === 'floci-status') {
      callback(Boolean(data.connected));
    }
  };
  window.addEventListener('message', onMessage);
  reportToSite({ type: 'guide-ready' });
  return () => window.removeEventListener('message', onMessage);
}

export function reportToSite(message) {
  if (!embedded()) return;
  window.parent.postMessage(
    { source: 'fts-guide', ...message },
    window.location.origin,
  );
}

/** Tells the page a real call failed at the network level (Floci went away). */
export const reportFlociLost = () => reportToSite({ type: 'floci-lost' });

/** Tells the page about something really created in Floci. */
export const reportActivity = (activity) =>
  reportToSite({ type: 'floci-activity', activity });

// Network-level failures (Floci stopped, CORS rejected) vs. real AWS API
// errors. A real AWS error always comes back with an HTTP status; a
// connection that never got a response doesn't.
export function isNetworkError(e) {
  return !e?.$metadata?.httpStatusCode && !e?.$response?.statusCode;
}

export function describeError(e) {
  if (!e) return 'Unknown error';
  return e.name && e.name !== 'Error' ? `${e.name}: ${e.message}` : e.message;
}
