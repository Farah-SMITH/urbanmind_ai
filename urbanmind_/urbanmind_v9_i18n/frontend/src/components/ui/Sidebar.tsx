"use client";
import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuthStore } from "@/lib/store";
import { useLang } from "@/lib/lang-context";
import { tx, t } from "@/lib/i18n";
import LanguageSelector from "@/components/ui/LanguageSelector";
import {
  MapPin, LayoutDashboard, FileText, Users, BarChart2,
  Map, LogOut, Plus, ClipboardList, Wrench, CloudRain, Menu, X,
} from "lucide-react";
import { cn } from "@/lib/utils";

export default function Sidebar() {
  const pathname        = usePathname();
  const router          = useRouter();
  const { user, clearAuth } = useAuthStore();
  const { locale }      = useLang();
  const [open, setOpen] = useState(false);

  const adminNav = [
    { label: t(tx.nav.dashboard,   locale), href: "/admin",           icon: <LayoutDashboard size={18} /> },
    { label: t(tx.nav.allReports,  locale), href: "/admin/reports",   icon: <FileText size={18} /> },
    { label: t(tx.nav.teams,       locale), href: "/admin/teams",     icon: <Users size={18} /> },
    { label: t(tx.nav.mapView,     locale), href: "/admin/map",       icon: <Map size={18} /> },
    { label: t(tx.nav.weatherRisk, locale), href: "/admin/weather",   icon: <CloudRain size={18} /> },
    { label: t(tx.nav.analytics,   locale), href: "/admin/analytics", icon: <BarChart2 size={18} /> },
  ];
  const citizenNav = [
    { label: t(tx.nav.myReports, locale), href: "/citizen",        icon: <ClipboardList size={18} /> },
    { label: t(tx.nav.newReport, locale), href: "/citizen/report", icon: <Plus size={18} /> },
  ];
  const maintenanceNav = [
    { label: t(tx.nav.myTasks, locale), href: "/maintenance", icon: <Wrench size={18} /> },
  ];

  const nav =
    user?.role === "admin"       ? adminNav :
    user?.role === "maintenance" ? maintenanceNav :
    citizenNav;

  const logout = () => { clearAuth(); router.replace("/auth/login"); };
  const close  = () => setOpen(false);

  const sidebarContent = (
    <div className="flex flex-col h-full">
      {/* Logo */}
      <div className="flex items-center justify-between px-5 py-5 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center flex-shrink-0">
            <MapPin size={16} className="text-white" />
          </div>
          <span className="font-bold text-slate-900 tracking-tight">UrbanMind</span>
        </div>
        {/* Close button — mobile only */}
        <button onClick={close} className="lg:hidden p-1 text-slate-400 hover:text-slate-600">
          <X size={20} />
        </button>
      </div>

      {/* Nav */}
      <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
        {nav.map(item => (
          <Link key={item.href} href={item.href}
            onClick={close}
            className={cn("sidebar-link", pathname === item.href && "active")}>
            {item.icon}
            <span className="flex-1">{item.label}</span>
          </Link>
        ))}
      </nav>

      {/* Footer */}
      <div className="border-t border-slate-100 px-3 py-4 space-y-0.5">
        <div className="px-3 py-2">
          <p className="text-sm font-medium text-slate-900 truncate">{user?.name}</p>
          <p className="text-xs text-slate-400 capitalize">{user?.role}</p>
        </div>
        <LanguageSelector />
        <button onClick={logout}
          className="sidebar-link w-full text-red-500 hover:bg-red-50 hover:text-red-600">
          <LogOut size={18} /> {t(tx.nav.signOut, locale)}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* ── Desktop sidebar ─────────────────────────────────────────────── */}
      <aside className="hidden lg:flex w-60 min-h-screen bg-white border-r border-slate-200 flex-col flex-shrink-0">
        {sidebarContent}
      </aside>

      {/* ── Mobile top bar ──────────────────────────────────────────────── */}
      <div className="lg:hidden fixed top-0 left-0 right-0 z-40 bg-white border-b border-slate-200 flex items-center px-4 py-3 gap-3">
        <button onClick={() => setOpen(true)} className="p-1 text-slate-600 hover:text-slate-900">
          <Menu size={22} />
        </button>
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 bg-blue-600 rounded flex items-center justify-center">
            <MapPin size={12} className="text-white" />
          </div>
          <span className="font-bold text-slate-900 text-sm">UrbanMind</span>
        </div>
        <div className="ml-auto">
          <LanguageSelector />
        </div>
      </div>

      {/* Mobile drawer backdrop */}
      {open && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/40"
          onClick={close}
        />
      )}

      {/* Mobile drawer */}
      <aside className={cn(
        "lg:hidden fixed top-0 left-0 bottom-0 z-50 w-72 bg-white shadow-xl transition-transform duration-200",
        open ? "translate-x-0" : "-translate-x-full"
      )}>
        {sidebarContent}
      </aside>
    </>
  );
}
