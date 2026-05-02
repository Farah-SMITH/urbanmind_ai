"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/lib/store";
import Sidebar from "@/components/ui/Sidebar";
import { Toaster } from "react-hot-toast";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { user, isHydrated, hydrate } = useAuthStore();

  useEffect(() => { hydrate(); }, []); // eslint-disable-line

  useEffect(() => {
    if (!isHydrated) return;
    if (!user) { router.replace("/auth/login"); return; }
    if (user.role !== "admin") router.replace("/citizen");
  }, [user, isHydrated, router]);

  if (!isHydrated || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    // NOTE: Do NOT put overflow-auto/overflow-hidden on this wrapper — it would create
    // a clipping context that breaks position:fixed modals. Scrolling is handled per-page.
    <div className="flex min-h-screen bg-slate-50">
      <Toaster position="top-right" />
      <Sidebar />
      {/* flex-1 without overflow:auto so fixed modals render over the viewport */}
      <main className="flex-1 min-h-screen pt-14 lg:pt-0">{children}</main>
    </div>
  );
}
