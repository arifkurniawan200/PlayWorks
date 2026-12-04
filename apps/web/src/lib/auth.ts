import { create } from 'zustand';
import type { UserDTO } from '@playworks/shared';
import { api } from './api';

interface AuthState {
  user: UserDTO | null;
  googleEnabled: boolean;
  devLoginEnabled: boolean;
  loaded: boolean;
  loading: boolean;
  refresh: () => Promise<void>;
  devLogin: (name: string, email?: string) => Promise<UserDTO>;
  logout: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  googleEnabled: false,
  devLoginEnabled: true,
  loaded: false,
  loading: false,

  async refresh() {
    set({ loading: true });
    try {
      const res = await api.auth.me();
      set({
        user: res.user,
        googleEnabled: res.googleEnabled,
        devLoginEnabled: res.devLoginEnabled,
        loaded: true,
        loading: false,
      });
    } catch {
      set({ loaded: true, loading: false });
    }
  },

  async devLogin(name, email) {
    const { user } = await api.auth.devLogin({ name, email });
    set({ user, loaded: true });
    return user;
  },

  async logout() {
    await api.auth.logout();
    set({ user: null });
  },
}));
