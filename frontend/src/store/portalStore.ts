// Patient-portal session. Kept apart from the staff session ('auth-storage')
// so a patient sign-in can never carry staff permissions, and the two can be
// open side by side in one browser (e.g. at the reception desk).
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { PortalMe } from '../types';
import { PORTAL_SESSION_KEY } from '../services/config';

interface PortalState {
  isAuthenticated: boolean;
  me: PortalMe | null;
  token: string | null;
  login: (me: PortalMe, token: string) => void;
  setMe: (me: PortalMe) => void;
  logout: () => void;
}

const usePortalStore = create<PortalState>()(
  persist(
    (set) => ({
      isAuthenticated: false,
      me: null,
      token: null,
      login: (me, token) => set({ isAuthenticated: true, me, token }),
      setMe: (me) => set({ me }),
      logout: () => set({ isAuthenticated: false, me: null, token: null }),
    }),
    { name: PORTAL_SESSION_KEY, storage: createJSONStorage(() => localStorage) },
  ),
);

export default usePortalStore;
