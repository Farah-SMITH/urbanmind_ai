import { create } from "zustand";
import { User } from "@/types";

interface AuthState {
  user: User | null;
  token: string | null;
  isHydrated: boolean;
  setAuth: (user: User, token: string) => void;
  clearAuth: () => void;
  hydrate: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  token: null,
  isHydrated: false,

  setAuth: (user, token) => {
    if (typeof window !== "undefined") {
      localStorage.setItem("um_token", token);
      localStorage.setItem("um_user", JSON.stringify(user));
    }
    set({ user, token });
  },

  clearAuth: () => {
    if (typeof window !== "undefined") {
      localStorage.removeItem("um_token");
      localStorage.removeItem("um_user");
    }
    set({ user: null, token: null });
  },

  hydrate: () => {
    if (typeof window === "undefined") return;
    const token = localStorage.getItem("um_token");
    const raw = localStorage.getItem("um_user");
    if (token && raw) {
      try {
        const user = JSON.parse(raw) as User;
        set({ user, token, isHydrated: true });
        return;
      } catch {
        localStorage.removeItem("um_token");
        localStorage.removeItem("um_user");
      }
    }
    set({ isHydrated: true });
  },
}));
