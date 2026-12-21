import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  Mail,
  ShieldCheck,
  User,
} from 'lucide-react';
import { getAccentInk } from './M3UI';

interface LocalAccountRecord {
  name: string;
  email: string;
  salt: string;
  passwordHash: string;
  createdAt: number;
}

const STORAGE_ACCOUNT_KEY = 'ultron_local_account_v1';
const STORAGE_SESSION_KEY = 'ultron_local_session_v1';

async function hashPassword(password: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function loadAccount(): LocalAccountRecord | null {
  try {
    const raw = localStorage.getItem(STORAGE_ACCOUNT_KEY);
    return raw ? (JSON.parse(raw) as LocalAccountRecord) : null;
  } catch {
    return null;
  }
}

function loadSession(): boolean {
  try {
    return localStorage.getItem(STORAGE_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

interface AccountViewProps {
  accentColor: string;
  currentUserName: string;
  onSyncUserName: (name: string) => void;
}

export function AccountView({ accentColor, currentUserName, onSyncUserName }: AccountViewProps) {
  const accentInk = getAccentInk(accentColor);
  const [account, setAccount] = useState<LocalAccountRecord | null>(() => loadAccount());
  const [signedIn, setSignedIn] = useState<boolean>(() => Boolean(loadAccount()) && loadSession());
  const [mode, setMode] = useState<'signup' | 'login'>(() => (loadAccount() ? 'login' : 'signup'));

  const [fullName, setFullName] = useState(
    currentUserName && currentUserName !== 'Friend' ? currentUserName : ''
  );
  const [email, setEmail] = useState(account?.email || '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'signup') {
        const cleanName = fullName.trim();
        if (!cleanName) {
          setError('Enter your display name.');
          return;
        }
        if (password !== confirmPassword) {
          setError('Passwords do not match.');
          return;
        }
        if (!agreed) {
          setError('Confirm local device storage to continue.');
          return;
        }
        const salt = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
        const passwordHash = await hashPassword(password, salt);
        const rec: LocalAccountRecord = {
          name: cleanName,
          email: cleanEmail,
          salt,
          passwordHash,
          createdAt: Date.now(),
        };
        localStorage.setItem(STORAGE_ACCOUNT_KEY, JSON.stringify(rec));
        localStorage.setItem(STORAGE_SESSION_KEY, '1');
        setAccount(rec);
        setSignedIn(true);
        setPassword('');
        setConfirmPassword('');
        onSyncUserName(cleanName);
      } else {
        if (!account || account.email !== cleanEmail) {
          setError('No local operator pass found for this email.');
          return;
        }
        const hash = await hashPassword(password, account.salt);
        if (hash !== account.passwordHash) {
          setError('Incorrect password.');
          return;
        }
        localStorage.setItem(STORAGE_SESSION_KEY, '1');
        setSignedIn(true);
        setPassword('');
        onSyncUserName(account.name);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = () => {
    try {
      localStorage.setItem(STORAGE_SESSION_KEY, '0');
    } catch {
      // ignore
    }
    setSignedIn(false);
    setMode('login');
  };

  if (signedIn && account) {
    const badgeId = `OU-${account.createdAt.toString(36).toUpperCase().slice(-6)}`;
    return (
      <div className="m3-screen mx-auto w-full max-w-md px-4 py-6 sm:px-6 lg:py-10">
        <div className="ou-rise overflow-hidden rounded-[28px] border border-white/[0.1] bg-[#111116] shadow-2xl">
          <div
            className="h-1 w-full"
            style={{ background: `linear-gradient(90deg, ${accentColor}, #38BDF8)` }}
          />
          <div className="p-6">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-[#A1A1AA]">
                Operator Pass
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" /> Active
              </span>
            </div>

            <div className="mt-6 flex items-center gap-4">
              <div className="relative flex h-16 w-16 shrink-0 items-center justify-center">
                <svg viewBox="0 0 64 64" className="ou-orbit-slow absolute inset-0 h-full w-full" fill="none">
                  <circle
                    cx="32"
                    cy="32"
                    r="29"
                    stroke={accentColor}
                    strokeWidth="1.5"
                    strokeDasharray="10 6"
                  />
                </svg>
                <span
                  className="flex h-12 w-12 items-center justify-center rounded-2xl font-display text-lg font-bold"
                  style={{ backgroundColor: `${accentColor}22`, color: accentColor }}
                >
                  {account.name.slice(0, 1).toUpperCase()}
                </span>
              </div>
              <div className="min-w-0">
                <h1 className="font-display text-xl font-bold text-white truncate">{account.name}</h1>
                <p className="text-xs text-[#A1A1AA] truncate">{account.email}</p>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-2.5 rounded-2xl border border-white/[0.06] bg-[#0B0B0F] p-3.5">
              <div>
                <p className="font-mono text-[10px] uppercase text-[#71717A]">Pass ID</p>
                <p className="mt-0.5 font-mono text-xs font-semibold text-white">{badgeId}</p>
              </div>
              <div>
                <p className="font-mono text-[10px] uppercase text-[#71717A]">Storage</p>
                <p className="mt-0.5 font-mono text-xs font-semibold text-emerald-300">On-Device</p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSignOut}
              className="mt-5 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-white/[0.08] bg-[#191920] text-sm font-semibold text-white hover:bg-[#22222B] cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              <span>Lock &amp; sign out</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="m3-screen mx-auto w-full max-w-md px-4 py-4 sm:px-6 lg:py-8">
      <div className="ou-rise overflow-hidden rounded-[28px] border border-white/[0.1] bg-[#111116] shadow-2xl">
        <div
          className="h-1 w-full"
          style={{ background: `linear-gradient(90deg, ${accentColor}, #38BDF8)` }}
        />
        <div className="p-5 sm:p-6">
          <div className="flex items-center gap-3.5">
            <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/[0.1] bg-[#191920] p-2">
              <img src="/openultron/ultron-logo.png" alt="OpenUltron" className="h-full w-full object-contain" />
            </div>
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-[#A1A1AA]">
                OpenUltron Identity
              </p>
              <h1 className="font-display text-xl font-bold text-white">Operator Pass</h1>
            </div>
          </div>

          {/* Segmented Register / Sign In Toggle */}
          <div className="mt-5 grid grid-cols-2 gap-1 rounded-2xl border border-white/[0.06] bg-[#0B0B0F] p-1">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setMode('signup');
              }}
              className={`min-h-[40px] rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                mode === 'signup' ? '' : 'text-[#A1A1AA] hover:text-white'
              }`}
              style={mode === 'signup' ? { backgroundColor: accentColor, color: accentInk } : undefined}
            >
              Register
            </button>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setMode('login');
              }}
              className={`min-h-[40px] rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                mode === 'login' ? '' : 'text-[#A1A1AA] hover:text-white'
              }`}
              style={mode === 'login' ? { backgroundColor: accentColor, color: accentInk } : undefined}
            >
              Sign in
            </button>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-3">
            {mode === 'signup' && (
              <div className="relative">
                <User className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#71717A]" />
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Display name"
                  aria-label="Display name"
                  className="min-h-[48px] w-full rounded-2xl border border-white/[0.08] bg-[#191920] pl-11 pr-4 text-sm text-white placeholder:text-[#71717A] focus:border-white/25 focus:outline-none"
                />
              </div>
            )}

            <div className="relative">
              <Mail className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#71717A]" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email address"
                aria-label="Email address"
                className="min-h-[48px] w-full rounded-2xl border border-white/[0.08] bg-[#191920] pl-11 pr-4 text-sm text-white placeholder:text-[#71717A] focus:border-white/25 focus:outline-none"
              />
            </div>

            <div className="relative">
              <Lock className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#71717A]" />
              <input
                type={showPass ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Passcode (min 6 chars)"
                aria-label="Passcode"
                className="min-h-[48px] w-full rounded-2xl border border-white/[0.08] bg-[#191920] pl-11 pr-11 text-sm text-white placeholder:text-[#71717A] focus:border-white/25 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                aria-label={showPass ? 'Hide passcode' : 'Show passcode'}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-[#A1A1AA] hover:text-white cursor-pointer"
              >
                {showPass ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
              </button>
            </div>

            {mode === 'signup' && (
              <>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#71717A]" />
                  <input
                    type={showConfirm ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm passcode"
                    aria-label="Confirm passcode"
                    className="min-h-[48px] w-full rounded-2xl border border-white/[0.08] bg-[#191920] pl-11 pr-11 text-sm text-white placeholder:text-[#71717A] focus:border-white/25 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((v) => !v)}
                    aria-label={showConfirm ? 'Hide confirm passcode' : 'Show confirm passcode'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-[#A1A1AA] hover:text-white cursor-pointer"
                  >
                    {showConfirm ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                  </button>
                </div>

                <label className="flex items-start gap-2.5 pt-1 text-xs text-[#A1A1AA] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={agreed}
                    onChange={(e) => setAgreed(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-[#ff2a1f]"
                  />
                  <span>Keep this profile privately on this device only.</span>
                </label>
              </>
            )}

            {error && (
              <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-center text-xs text-rose-300">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="mt-2 inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl text-sm font-bold shadow-lg transition-transform active:scale-[0.98] disabled:opacity-60 cursor-pointer"
              style={{ backgroundColor: accentColor, color: accentInk }}
            >
              <span>{busy ? 'Verifying…' : mode === 'signup' ? 'Create Operator Pass' : 'Unlock Profile'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <p className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-[#71717A]">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
            <span>Salted SHA-256 hash · Zero cloud tracking</span>
          </p>
        </div>
      </div>
    </div>
  );
}
