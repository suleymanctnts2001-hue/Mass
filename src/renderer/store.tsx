import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Backend } from './lib/backend';
import type { DB } from './lib/demoData';
import type { Case, Client, Profile, TableName, Tables } from './lib/types';
import { todayISO } from './lib/dates';

export type Page = 'home' | 'clients' | 'cases' | 'case' | 'calendar' | 'finance' | 'documents' | 'enforcement' | 'reports' | 'settings' | 'audit' | 'users' | 'trash';
export interface Route { page: Page; id?: string; tab?: string }

interface Ctx {
  me: Profile;
  db: DB;
  backend: Backend;
  today: string;
  users: Map<string, Profile>;
  clients: Map<string, Client>;
  cases: Map<string, Case>;
  route: Route;
  go(r: Route): void;
  reload(): Promise<void>;
  canEdit(caseId?: string | null): boolean;
  toast(msg: string, err?: boolean): void;
  /** Bir yazma işlemini çalıştırır; hatada uyarı gösterir, başarıda veriyi tazeler. */
  run<T>(fn: () => Promise<T>, ok?: string): Promise<T | undefined>;
  insert<K extends TableName>(t: K, row: Partial<Tables[K]>, ok?: string): Promise<Tables[K] | undefined>;
  update<K extends TableName>(t: K, id: string, patch: Partial<Tables[K]>, ok?: string): Promise<void>;
  remove(t: TableName, id: string, ok?: string): Promise<void>;
  signOut(): void;
}

const AppCtx = createContext<Ctx | null>(null);

export function useApp(): Ctx {
  const c = useContext(AppCtx);
  if (!c) throw new Error('AppCtx yok');
  return c;
}

export function AppProvider(props: { me: Profile; backend: Backend; initial: DB; onSignOut(): void; children: ReactNode }) {
  const { me, backend } = props;
  const [db, setDb] = useState<DB>(props.initial);
  const [route, setRoute] = useState<Route>({ page: 'home' });
  const [toastMsg, setToast] = useState<{ msg: string; err: boolean } | null>(null);
  const timer = useRef<number>(undefined);

  const reload = useCallback(async () => {
    setDb(await backend.loadAll());
  }, [backend]);

  useEffect(() => {
    let t: number | undefined;
    const unsub = backend.subscribe(() => {
      window.clearTimeout(t);
      t = window.setTimeout(() => reload().catch(() => {}), 400);
    });
    return () => { unsub(); window.clearTimeout(t); };
  }, [backend, reload]);

  const toast = useCallback((msg: string, err = false) => {
    setToast({ msg, err });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), err ? 6000 : 3000);
  }, []);

  const run = useCallback(async <T,>(fn: () => Promise<T>, ok?: string) => {
    try {
      const r = await fn();
      await reload();
      if (ok) toast(ok);
      return r;
    } catch (e: any) {
      toast(e?.message ?? String(e), true);
      return undefined;
    }
  }, [reload, toast]);

  const value = useMemo<Ctx>(() => {
    const access = new Map(db.case_access.filter((a) => a.user_id === me.id).map((a) => [a.case_id, a.level]));
    return {
      me, db, backend, route, today: todayISO(),
      users: new Map(db.profiles.map((p) => [p.id, p])),
      clients: new Map(db.clients.map((c) => [c.id, c])),
      cases: new Map(db.cases.map((c) => [c.id, c])),
      go: (r) => { setRoute(r); document.querySelector('.main')?.scrollTo(0, 0); },
      reload,
      canEdit: (caseId) => (caseId ? access.get(caseId) === 'edit' : true),
      toast,
      run,
      insert: (t, row, ok) => run(() => backend.insert(t, row), ok),
      update: (t, id, patch, ok) => run(() => backend.update(t, id, patch), ok) as Promise<void>,
      remove: (t, id, ok) => run(() => backend.remove(t, id), ok) as Promise<void>,
      signOut: props.onSignOut,
    };
  }, [db, me, backend, route, reload, toast, run, props.onSignOut]);

  return (
    <AppCtx.Provider value={value}>
      {props.children}
      {toastMsg && <div className={`toast ${toastMsg.err ? 'err' : ''}`}>{toastMsg.msg}</div>}
    </AppCtx.Provider>
  );
}
