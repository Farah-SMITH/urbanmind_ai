"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import toast, { Toaster } from "react-hot-toast";
import { authApi, getErrorMessage } from "@/lib/api";
import { useAuthStore } from "@/lib/store";
import { MapPin, Eye, EyeOff } from "lucide-react";
import { Role } from "@/types";

export default function RegisterPage() {
  const router = useRouter();
  const setAuth = useAuthStore((s) => s.setAuth);

  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    role: "citizen" as Role,
  });
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handle = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    // Client-side validation
    if (!form.name.trim()) {
      setError("Full name is required.");
      return;
    }
    if (form.password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    setLoading(true);
    try {
      // Send exactly: { name, email, password, role }
      const data = await authApi.register({
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        password: form.password,
        role: form.role,
      });

      // Save token + user in store and localStorage
      setAuth(data.user, data.access_token);
      toast.success("Account created! Welcome to UrbanMind.");

      // Redirect based on role
      if (data.user.role === "admin") router.replace("/admin");
      else if (data.user.role === "maintenance") router.replace("/maintenance");
      else router.replace("/citizen");
    } catch (err) {
      const msg = getErrorMessage(err, "Registration failed. Please try again.");
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Toaster position="top-right" />
      <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50">
        <div className="w-full max-w-md">
          {/* Logo */}
          <div className="flex items-center gap-2 mb-8">
            <MapPin size={20} className="text-brand-600" />
            <span className="text-lg font-bold text-brand-700">UrbanMind</span>
          </div>

          <h2 className="text-2xl font-bold text-slate-900 mb-1">Create account</h2>
          <p className="text-slate-500 text-sm mb-6">Join the platform to report issues</p>

          {/* Inline error banner */}
          {error && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
              {error}
            </div>
          )}

          <form
            onSubmit={handle}
            className="space-y-4 bg-white p-6 rounded-xl border border-slate-200 shadow-sm"
          >
            {/* Full name */}
            <div>
              <label className="label" htmlFor="reg-name">
                Full name <span className="text-red-500">*</span>
              </label>
              <input
                id="reg-name"
                className="input"
                placeholder="Jane Smith"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                autoComplete="name"
                required
              />
            </div>

            {/* Email */}
            <div>
              <label className="label" htmlFor="reg-email">
                Email <span className="text-red-500">*</span>
              </label>
              <input
                id="reg-email"
                className="input"
                type="email"
                placeholder="you@example.com"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                autoComplete="email"
                required
              />
            </div>

            {/* Password */}
            <div>
              <label className="label" htmlFor="reg-password">
                Password <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <input
                  id="reg-password"
                  className="input pr-10"
                  type={showPw ? "text" : "password"}
                  placeholder="Min 6 characters"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  autoComplete="new-password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPw(!showPw)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              <p className="text-xs text-slate-400 mt-1">At least 6 characters</p>
            </div>

            {/* Role */}
            <div>
              <label className="label" htmlFor="reg-role">
                I am a…
              </label>
              <select
                id="reg-role"
                className="input"
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value as Role })}
              >
                <option value="citizen">Citizen — report issues</option>
                <option value="maintenance">Maintenance Team — fix issues</option>
                <option value="admin">Admin / City Operator</option>
              </select>
            </div>

            <button
              type="submit"
              className="btn-primary w-full py-2.5"
              disabled={loading}
            >
              {loading ? (
                <span className="flex items-center justify-center gap-2">
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  Creating account…
                </span>
              ) : (
                "Create account"
              )}
            </button>
          </form>

          <p className="text-center text-sm text-slate-500 mt-4">
            Already have an account?{" "}
            <Link href="/auth/login" className="text-brand-600 hover:underline font-medium">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </>
  );
}
