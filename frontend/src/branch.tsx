import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from './api/endpoints';
import type { Branch } from './api/types';

interface BranchState { branches: Branch[]; branch: Branch | null; setBranchId: (id: string) => void; loading: boolean; error: unknown; reload: () => void }
const Ctx = createContext<BranchState | null>(null);
const KEY = 'selectedBranchId';

const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const write = (id: string) => { try { localStorage.setItem(KEY, id); } catch { /* private mode */ } };

export function BranchProvider({ children }: { children: ReactNode }) {
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['branches'], queryFn: api.branches });
  const [id, setId] = useState<string | null>(read);
  const branches = data ?? [];

  // If the remembered branch no longer exists, fall back to none so the cashier must choose.
  useEffect(() => {
    if (data && id && !data.some((b) => b.id === id)) setId(null);
  }, [data, id]);

  const value = useMemo<BranchState>(() => ({
    branches,
    branch: branches.find((b) => b.id === id) ?? null,
    setBranchId: (next) => { write(next); setId(next); },
    loading: isLoading,
    error,
    reload: () => { void refetch(); },
  }), [branches, id, isLoading, error, refetch]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useBranch() {
  const v = useContext(Ctx);
  if (!v) throw new Error('BranchProvider missing');
  return v;
}
