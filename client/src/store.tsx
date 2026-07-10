import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { MeResponse, PublicConfigResponse } from "@nga/shared";
import { api } from "./api.js";

type Me = MeResponse["user"];

interface Store {
  config: PublicConfigResponse | null;
  me: Me;
  ready: boolean;
  refreshMe: () => Promise<void>;
  signInWithGoogle: (credential: string) => Promise<void>;
  signOut: () => Promise<void>;
  setName: (name: string) => Promise<void>;
}

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<PublicConfigResponse | null>(null);
  const [me, setMe] = useState<Me>(null);
  const [ready, setReady] = useState(false);

  const refreshMe = useCallback(async () => {
    const res = await api.me();
    setMe(res.user);
  }, []);

  useEffect(() => {
    let alive = true;
    Promise.all([api.config(), api.me()])
      .then(([c, m]) => {
        if (!alive) return;
        setConfig(c);
        setMe(m.user);
      })
      .catch(() => {
        /* config route always exists; ignore transient boot errors */
      })
      .finally(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, []);

  const signInWithGoogle = useCallback(async (credential: string) => {
    const res = await api.googleLogin(credential);
    setMe(res.user);
  }, []);

  const signOut = useCallback(async () => {
    await api.logout();
    setMe(null);
  }, []);

  const setName = useCallback(async (name: string) => {
    const res = await api.setName(name);
    setMe(res.user);
  }, []);

  const value = useMemo<Store>(
    () => ({ config, me, ready, refreshMe, signInWithGoogle, signOut, setName }),
    [config, me, ready, refreshMe, signInWithGoogle, signOut, setName],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore outside provider");
  return s;
}
