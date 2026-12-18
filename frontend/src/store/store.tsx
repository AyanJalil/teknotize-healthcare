// Auth store — same shape as the HVAC frontend (persisted as 'auth-storage',
// which services/config.ts reads the token from).
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { User } from '../types';

interface AuthState {
  isAuthenticated: boolean;
  userDetails: User | null;
  token: string | null;
  login: (userDetails: User, token: string) => void;
  setUserDetails: (userDetails: User) => void;
  logout: () => void;
}

const useStore = create<AuthState>()(
  persist(
    (set) => ({
      isAuthenticated: false,
      userDetails: null,
      token: null,
      login: (userDetails, token) => set({ isAuthenticated: true, userDetails, token }),
      setUserDetails: (userDetails) => set({ userDetails }),
      logout: () => set({ isAuthenticated: false, userDetails: null, token: null }),
    }),
    {
      name: 'auth-storage',
      storage: createJSONStorage(() => localStorage),
    },
  ),
);

export default useStore;
