import { createContext, useContext, useState, type ReactNode } from 'react';
import { Outlet } from 'react-router';

export const idTypes = [
  'philsys',
  'drivers_license',
  'passport',
  'umid',
  'postal',
  'voters',
  'other',
] as const;
export type IdType = (typeof idTypes)[number];

// The version of the ID and selfie consent text shown on the intro (bayanihan-api config legal.id_consent_version).
export const ID_CONSENT_VERSION = '2026-12-01';

export type VerifyDraft = {
  idType: IdType;
  agreed: boolean;
  idImage: File | null;
  selfie: File | null;
};

type Flow = { draft: VerifyDraft; update: (change: Partial<VerifyDraft>) => void };

const Context = createContext<Flow | null>(null);

// The photos stay in memory for this flow only; nothing is written to the phone (decision Q7).
export function VerifyFlow({ children }: { children?: ReactNode }) {
  const [draft, setDraft] = useState<VerifyDraft>({
    idType: 'philsys',
    agreed: false,
    idImage: null,
    selfie: null,
  });
  return (
    <Context.Provider
      value={{ draft, update: (change) => setDraft((current) => ({ ...current, ...change })) }}
    >
      {children ?? <Outlet />}
    </Context.Provider>
  );
}

export function useVerifyFlow() {
  const flow = useContext(Context);
  if (!flow) throw new Error('useVerifyFlow outside VerifyFlow');
  return flow;
}
