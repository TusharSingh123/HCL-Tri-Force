import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  FileSearch,
  Lock,
  LogIn,
  Radio,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { ApiClientError } from '../api/client';
import { defaultRouteForRole, useAuth } from '../auth/AuthContext';

const DEMO_ACCOUNTS = [
  {
    label: 'Customer (Asha — Stuck on Doc)',
    shortRole: 'Customer',
    detail: 'Waiting on proof of address · null ETA',
    email: 'customer1@demo.com',
  },
  {
    label: 'Customer 2 (Liam — Cable Delay)',
    shortRole: 'Customer 2',
    detail: 'Provider blocker · CABLE_RUN_REQUIRED',
    email: 'customer2@demo.com',
  },
  {
    label: 'Manager (Alex)',
    shortRole: 'Manager',
    detail: 'Stuck queue · AI portfolio summaries',
    email: 'manager@demo.com',
  },
  {
    label: 'Admin (Elena)',
    shortRole: 'Admin',
    detail: 'Policy upload · Workflow review & publish',
    email: 'admin@demo.com',
  },
];

export const LoginPage: React.FC = () => {
  const { login, apiMode, toggleApiMode } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('customer1@demo.com');
  const [password, setPassword] = useState('Password123!');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const performLogin = async (targetEmail: string, targetPassword: string) => {
    setError(null);
    setSubmitting(true);
    try {
      const user = await login(targetEmail, targetPassword);
      navigate(defaultRouteForRole(user.role), { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError && err.message !== 'Network Error') {
        setError(err.message);
      } else {
        setError(
          'Cannot reach backend at localhost:5000. Click the "Live API" button above to switch to Mock Mode, or start your backend server.',
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await performLogin(email, password);
  };

  return (
    <div className="grid min-h-dvh bg-slate-100 lg:grid-cols-2">
      {/* Left showcase panel */}
      <div className="hidden flex-col justify-between bg-gradient-to-br from-slate-950 via-cyan-950 to-slate-900 p-10 text-white lg:flex">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl border border-cyan-400/30 bg-cyan-500/20 text-cyan-300">
            <Radio className="h-6 w-6" aria-hidden="true" />
          </span>
          <div>
            <span className="block text-lg font-bold tracking-tight">NorthLink Broadband</span>
            <span className="block text-xs text-cyan-200/80">
              Policy-Driven Application Tracking Platform
            </span>
          </div>
        </div>

        <div className="max-w-lg space-y-6">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/30 bg-cyan-400/10 px-3 py-1 text-xs font-semibold text-cyan-200">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            AI explains · Deterministic rules decide
          </span>
          <h2 className="text-3xl font-extrabold leading-tight tracking-tight">
            Zero silence between application and active service.
          </h2>
          <p className="text-sm leading-relaxed text-slate-300">
            Policy documents become transparent customer tracks. Applicants see where they stand,
            what is blocking progress, and exact next actions—while managers resolve delays with
            one-click grounded summaries.
          </p>

          <div className="grid gap-3 pt-2">
            <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/5 p-3.5">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" aria-hidden="true" />
              <div>
                <div className="text-sm font-semibold">Deterministic SLA &amp; ETA Engine</div>
                <div className="text-xs text-slate-300">
                  Stuck severity, delay owner, and ETAs computed deterministically—never guessed.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/5 p-3.5">
              <FileSearch className="mt-0.5 h-5 w-5 shrink-0 text-cyan-300" aria-hidden="true" />
              <div>
                <div className="text-sm font-semibold">Policy-Cited RAG Assistant</div>
                <div className="text-xs text-slate-300">
                  Every policy answer cites exact source chunks and escalates disputes safely.
                </div>
              </div>
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-400">
          Synthetic provider demo environment · HCL Customer Onboarding Challenge
        </p>
      </div>

      {/* Right login card */}
      <div className="flex items-center justify-center px-4 py-8 sm:px-8">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl sm:p-8">
          <div className="mb-6 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-cyan-950 text-cyan-300 lg:hidden">
                <Radio className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h1 className="text-xl font-bold text-slate-900">Sign in to Portal</h1>
                <p className="text-xs text-slate-500">Customer, Manager &amp; Admin Workspace</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => toggleApiMode(apiMode === 'mock' ? 'live' : 'mock')}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                apiMode === 'mock'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              {apiMode === 'mock' ? 'Mock Mode' : 'Live API'}
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="mb-1 block text-sm font-semibold text-slate-800">
                Email address
              </label>
              <input
                id="login-email"
                name="email"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="min-h-12 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base transition focus:border-cyan-700"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1 block text-sm font-semibold text-slate-800"
              >
                Password
              </label>
              <input
                id="login-password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="min-h-12 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base transition focus:border-cyan-700"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900"
              >
                <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-cyan-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-cyan-950 disabled:opacity-60"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              {submitting ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          <div className="mt-6 border-t border-slate-200 pt-4">
            <p className="mb-2.5 text-xs font-bold uppercase tracking-wider text-slate-500">
              Quick Demo Access (Password123!)
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => {
                    setEmail(acc.email);
                    setPassword('Password123!');
                    if (apiMode === 'mock') {
                      void performLogin(acc.email, 'Password123!');
                    }
                  }}
                  aria-label={acc.label}
                  className="group flex flex-col items-start rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-left transition hover:border-cyan-700/50 hover:bg-cyan-50/50"
                >
                  <span className="flex w-full items-center justify-between text-xs font-bold text-slate-900">
                    {acc.shortRole}
                    <ArrowRight
                      className="h-3.5 w-3.5 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-cyan-800"
                      aria-hidden="true"
                    />
                  </span>
                  <span className="mt-0.5 text-[11px] text-slate-600">{acc.detail}</span>
                </button>
              ))}
            </div>
          </div>

          <p className="mt-5 text-center text-sm text-slate-600">
            New customer?{' '}
            <Link to="/register" className="font-semibold text-cyan-800 hover:underline">
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
};
