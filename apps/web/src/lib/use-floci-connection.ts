'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import {
  checkFloci,
  hasOptedIn,
  isGuideMessage,
  loadActivities,
  saveActivities,
  setOptedIn,
  type FlociActivity,
  type FlociStatus,
  type FlociStatusMessage,
} from '@/lib/floci';

interface Options {
  /** Off for guides without real-mode support: the hook then does nothing. */
  enabled: boolean;
  /** Where this page's "really created" log is kept (per page). */
  activityKey: string;
  /**
   * The embedded consoles (guide iframes) on this page. A guide page has one;
   * a lab page has several, all sharing the same Floci. Must be a stable
   * array (useMemo / module constant).
   */
  frames: RefObject<HTMLIFrameElement | null>[];
}

/**
 * The page side of Floci "real mode" (see lib/floci.ts): connection status,
 * Connect / Disconnect, telling every embedded console whether real mode is
 * on, and collecting what they report as really created.
 */
export function useFlociConnection({ enabled, activityKey, frames }: Options) {
  const [status, setStatus] = useState<FlociStatus>('idle');
  const [activities, setActivities] = useState<FlociActivity[]>([]);
  const activitiesLoaded = useRef(false);

  useEffect(() => {
    if (!enabled) return;
    setActivities(loadActivities(activityKey));
    activitiesLoaded.current = true;
  }, [enabled, activityKey]);

  useEffect(() => {
    if (enabled && activitiesLoaded.current) {
      saveActivities(activityKey, activities);
    }
  }, [enabled, activityKey, activities]);

  const connect = useCallback(async () => {
    setOptedIn(true);
    setStatus('checking');
    setStatus(await checkFloci());
  }, []);

  const disconnect = useCallback(() => {
    setOptedIn(false);
    setStatus('idle');
  }, []);

  // Returning students who already opted in reconnect automatically (the
  // browser permission is already granted, so no prompt).
  useEffect(() => {
    if (enabled && hasOptedIn()) void connect();
  }, [enabled, connect]);

  // Tell the consoles whether real mode is on — now, whenever it changes, and
  // when one (re)loads and asks.
  const postStatus = useCallback(
    (target?: Window | null) => {
      const message: FlociStatusMessage = {
        source: 'fts-site',
        type: 'floci-status',
        connected: status === 'connected',
      };
      const targets = target
        ? [target]
        : frames.map((frame) => frame.current?.contentWindow);
      for (const win of targets) {
        win?.postMessage(message, window.location.origin);
      }
    },
    [status, frames],
  );

  useEffect(() => {
    if (enabled) postStatus();
  }, [enabled, postStatus]);

  useEffect(() => {
    if (!enabled) return;
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const source = frames
        .map((frame) => frame.current?.contentWindow)
        .find((win) => win && win === event.source);
      if (!source || !isGuideMessage(event.data)) return;

      const message = event.data;
      if (message.type === 'guide-ready') postStatus(source);
      if (message.type === 'floci-lost') setStatus('off');
      if (message.type === 'floci-activity') {
        setActivities((prev) => [...prev, message.activity]);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [enabled, frames, postStatus]);

  return { status, activities, connect, disconnect };
}
