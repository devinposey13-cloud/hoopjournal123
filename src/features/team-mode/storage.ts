import { useCallback, useEffect, useRef, useState } from 'react';
import { readWorkspace, type Workspace, type WorkspaceChange } from './model';

const databaseName = 'hoop-journal-team-mode';
const storeName = 'workspaces';
const channelName = 'hoop-journal-team-mode-changes';
let databasePromise: Promise<IDBDatabase> | undefined;

function getDatabase(): Promise<IDBDatabase> {
  if (!databasePromise) {
    databasePromise = new Promise<IDBDatabase>((resolve, reject) => {
      const request = window.indexedDB.open(databaseName, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(storeName);
      request.onerror = () => reject(new Error('Team Mode storage could not be opened on this device.'));
      request.onsuccess = () => {
        const database = request.result;
        database.onversionchange = () => {
          database.close();
          databasePromise = undefined;
        };
        resolve(database);
      };
    }).catch(error => {
      databasePromise = undefined;
      throw error;
    });
  }
  return databasePromise;
}

async function transact(scope: string, change?: WorkspaceChange): Promise<Workspace> {
  const database = await getDatabase();
  return new Promise((resolve, reject) => {
    // Read and write in one transaction so simultaneous tabs apply edits in order.
    const transaction = database.transaction(storeName, change ? 'readwrite' : 'readonly');
    const store = transaction.objectStore(storeName);
    const request = store.get(scope);
    let result: Workspace;
    let failure: unknown;
    request.onsuccess = () => {
      try {
        const current = readWorkspace(request.result);
        const next = change ? change(current) : current;
        result = next === current ? current : { ...next, revision: current.revision + 1 };
        if (next !== current) store.put(result, scope);
      } catch (error) {
        failure = error;
        transaction.abort();
      }
    };
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('Could not save the team game.'));
    transaction.onerror = () => reject(transaction.error ?? new Error('Team Mode storage failed.'));
  });
}

export function useTeamWorkspace(scope: string) {
  const [workspace, setWorkspace] = useState<Workspace>();
  const [loadError, setLoadError] = useState<string>();
  const [pending, setPending] = useState(0);
  const channel = useRef<BroadcastChannel>();
  const alive = useRef(false);

  const accept = useCallback((incoming: Workspace) => {
    if (alive.current) setWorkspace(current =>
      current && current.revision > incoming.revision ? current : incoming,
    );
  }, []);

  const refresh = useCallback(async () => {
    try {
      accept(await transact(scope));
      if (alive.current) setLoadError(undefined);
    } catch {
      if (alive.current) setLoadError('Team Mode could not load its saved data on this device.');
    }
  }, [accept, scope]);

  useEffect(() => {
    alive.current = true;
    void refresh();
    window.addEventListener('focus', refresh);
    if ('BroadcastChannel' in window) {
      channel.current = new BroadcastChannel(channelName);
      channel.current.onmessage = event => { if (event.data === scope) void refresh(); };
    }
    return () => {
      alive.current = false;
      window.removeEventListener('focus', refresh);
      channel.current?.close();
    };
  }, [refresh, scope]);

  const save = useCallback(async (change: WorkspaceChange) => {
    setPending(current => current + 1);
    try {
      const saved = await transact(scope, change);
      accept(saved);
      if (alive.current) channel.current?.postMessage(scope);
      return saved;
    } finally {
      if (alive.current) setPending(current => current - 1);
    }
  }, [accept, scope]);

  return { workspace, loadError, refresh, pending, save };
}
