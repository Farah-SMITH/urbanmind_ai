"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/lib/store";
import Sidebar from "@/components/ui/Sidebar";
import { Toaster } from "react-hot-toast";

export default function MaintenanceLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { user, isHydrated, hydrate } = useAuthStore();

  useEffect(() => {
    hydrate();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!isHydrated) return;
    if (!user) {
      router.replace("/auth/login");
      return;
    }
    if (!["maintenance", "admin"].includes(user.role)) {
      router.replace("/citizen");
    }
  }, [user, isHydrated, router]);

  if (!isHydrated || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-slate-50">
      <Toaster position="top-right" />
      <Sidebar />
      <main className="flex-1 min-h-screen pt-14 lg:pt-0">{children}</main>
    </div>
  );
}
