import { useEffect } from 'react';
import { create } from 'zustand';
import { api } from '@/src/core/api/client';
import { storage, StorageKeys } from '@/src/core/storage';

/**
 * Production Settings > Enable Issue Offline, as last reported by the server and remembered on the phone. Off
 * until the server says it is on: the Issue Offline section stays out of the menu and the home grid till then.
 */
type State = {
  enabled: boolean;
  loaded: boolean;
  hydrate: () => Promise<void>;
  set: (enabled: boolean) => void;
};

const useIssueOfflineStore = create<State>((set, get) => ({
  enabled: false,
  loaded: false,
  hydrate: async () => {
    if (get().loaded) return;
    const saved = await storage.get(StorageKeys.issueOfflineEnabled).catch(() => null);
    set({ enabled: get().enabled || saved === '1', loaded: true });
  },
  set: (enabled) => {
    set({ enabled, loaded: true });
    storage.set(StorageKeys.issueOfflineEnabled, enabled ? '1' : '0').catch(() => {});
  },
}));

export function useIssueOfflineEnabled(): boolean {
  const loaded = useIssueOfflineStore((s) => s.loaded);
  const hydrate = useIssueOfflineStore((s) => s.hydrate);
  useEffect(() => {
    if (!loaded) void hydrate();
  }, [loaded, hydrate]);
  return useIssueOfflineStore((s) => s.enabled);
}

/** Ask the server whether Issue Offline is on; offline or on an older server the remembered answer stands. */
export async function refreshIssueOfflineEnabled(): Promise<void> {
  try {
    const res = await api<{ message?: { enabled?: number } }>({
      method: 'GET',
      url: '/api/method/upande_packhouse.api.offline_issue.issue_offline_enabled',
    });
    useIssueOfflineStore.getState().set(!!res.message?.enabled);
  } catch {
    // the remembered flag stands
  }
}
