"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/lib/store";

export default function RootPage() {
  const router = useRouter();
  const { user, isHydrated, hydrate } = useAuthStore();

  // Hydrate from localStorage on first render
  useEffect(() => {
    hydrate();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Once hydration is done, redirect appropriately
  useEffect(() => {
    if (!isHydrated) return; // wait until localStorage has been read

    if (!user) {
      router.replace("/auth/login");
      return;
    }
    if (user.role === "admin") router.replace("/admin");
    else if (user.role === "maintenance") router.replace("/maintenance");
    else router.replace("/citizen");
  }, [user, isHydrated, router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
        <p className="text-sm text-slate-500">Loading UrbanMind…</p>
      </div>
    </div>
  );
}
