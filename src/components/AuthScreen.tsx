import { useEffect, useState, type FormEvent } from 'react';
import { Crown, Lock, LogIn, ShieldCheck, UserCheck, UserPlus } from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';
import { apiFetch, setAccessToken } from '../utils/api';
import type { UserAccount } from '../types';

interface AuthScreenProps {
  needsSetup: boolean;
  hasExistingAdmin: boolean;
  shopName: string;
  logoUrl: string;
  onAuthenticated: (user: UserAccount) => void;
}

export function AuthScreen({
  needsSetup,
  hasExistingAdmin,
  shopName,
  logoUrl,
  onAuthenticated,
}: AuthScreenProps) {
  const [authMode, setAuthMode] = useState<'login' | 'register'>(needsSetup ? 'register' : 'login');
  const [role, setRole] = useState<'owner' | 'admin' | 'kasir'>(needsSetup ? 'owner' : 'kasir');
  const [fullName, setFullName] = useState('');
  const [setupShopName, setSetupShopName] = useState(shopName || 'Elsir Laundry');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [adminAuthSecret, setAdminAuthSecret] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (needsSetup) {
      setAuthMode('register');
      setRole('owner');
    }
  }, [needsSetup]);

  const isRegisterMode = needsSetup || authMode === 'register';
  const requiresAdminVerification =
    isRegisterMode && (role === 'admin' || role === 'owner') && !needsSetup && hasExistingAdmin;

  function handleSwitchMode(nextMode: 'login' | 'register') {
    setAuthMode(nextMode);
    setError('');
  }

  async function handleGoogleLogin() {
    setError('');
    setSubmitting(true);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await cred.user.getIdToken();
      const res = await apiFetch<{ user: UserAccount; accessToken?: string }>('/api/auth/firebase', {
        method: 'POST',
        body: JSON.stringify({ idToken }),
      });
      if (res.accessToken) {
        setAccessToken(res.accessToken);
      }
      onAuthenticated(res.user);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal masuk dengan akun Google. Pastikan popup tidak diblokir.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');

    const cleanIdentifier = username.trim().toLowerCase();
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanIdentifier || !password) {
      setError('Email/username dan password wajib diisi.');
      return;
    }

    if (isRegisterMode) {
      if (fullName.trim().length < 2) {
        setError('Nama lengkap minimal 2 karakter.');
        return;
      }
      if (!/^[a-z0-9_.-]{3,32}$/.test(cleanIdentifier)) {
        setError('Username harus 3–32 karakter (huruf kecil, angka, titik, atau garis bawah).');
        return;
      }
      if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        setError('Format email tidak valid.');
        return;
      }
      if (password.length < 6) {
        setError('Password minimal 6 karakter.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Konfirmasi password tidak cocok.');
        return;
      }
      if (requiresAdminVerification && !adminAuthSecret) {
        setError(
          'Masukkan password Owner/Admin aktif atau Kode Admin untuk mendaftarkan akun Owner/Admin baru.'
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      const endpoint = needsSetup
        ? '/api/auth/setup'
        : isRegisterMode
        ? '/api/auth/register'
        : '/api/auth/login';

      const body = needsSetup
        ? {
            full_name: fullName.trim(),
            shop_name: setupShopName.trim(),
            email: cleanEmail || undefined,
            username: cleanIdentifier,
            password,
            role,
          }
        : isRegisterMode
        ? {
            full_name: fullName.trim(),
            email: cleanEmail || undefined,
            username: cleanIdentifier,
            password,
            role,
            admin_auth_secret:
              role === 'admin' || role === 'owner' ? adminAuthSecret : undefined,
          }
        : {
            identifier: cleanIdentifier,
            password,
          };

      const res = await apiFetch<{ user: UserAccount; accessToken?: string }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      if (res.accessToken) {
        setAccessToken(res.accessToken);
      }
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memproses autentikasi.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 lg:grid lg:grid-cols-12">
      <div className="relative hidden overflow-hidden bg-slate-950 lg:col-span-5 lg:flex lg:flex-col lg:justify-between">
        <img
          src="/src/assets/images/laundry_studio_login_1796027953450.jpg"
          alt="Interior studio laundry modern"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/65 to-blue-950/60" />

        <div className="relative z-10 p-10">
          <div className="flex items-center gap-3">
            <img
              src={logoUrl}
              alt={shopName}
              referrerPolicy="no-referrer"
              className="h-11 w-11 rounded-lg border border-white/20 bg-white object-cover"
            />
            <span className="font-display text-lg font-bold tracking-tight text-white">
              {shopName}
            </span>
          </div>
        </div>

        <div className="relative z-10 p-10">
          <p className="text-xs font-medium tracking-wide text-emerald-300">
            Sistem Operasional & Kasir Terpadu
          </p>
          <h1
            className="mt-2 font-display text-3xl font-bold leading-tight text-white"
            style={{ textWrap: 'balance' }}
          >
            Kendali penuh transaksi, progres cucian, stok bahan, dan laba bersih harian.
          </h1>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-300">
            Dirancang untuk kecepatan meja kasir, keakuratan pembukuan tanpa piutang semu, serta transparansi nota digital WhatsApp dan PDF.
          </p>
        </div>
      </div>

      <div className="flex min-h-screen items-center justify-center px-6 py-10 lg:col-span-7">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
          <div className="mb-5 flex items-center gap-3">
            <img
              src={logoUrl}
              alt={shopName}
              referrerPolicy="no-referrer"
              className="h-11 w-11 rounded-lg border border-slate-200 object-cover"
            />
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900">
                {needsSetup
                  ? 'Aktivasi Akun Pertama'
                  : isRegisterMode
                  ? 'Daftar Akun Baru'
                  : 'Masuk ke Sistem Kasir'}
              </h2>
              <p className="text-xs text-slate-500">{shopName}</p>
            </div>
          </div>

          {!needsSetup && (
            <div className="mb-5 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => handleSwitchMode('login')}
                className={`rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  authMode === 'login'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Masuk
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMode('register')}
                className={`rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  authMode === 'register'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Daftar Akun Baru
              </button>
            </div>
          )}

          {needsSetup && (
            <div className="mb-5 rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-xs leading-relaxed text-emerald-900">
              <div className="flex items-center gap-2 font-semibold">
                <ShieldCheck className="h-4 w-4 text-emerald-700" />
                Pengaturan Awal Akun Usaha
              </div>
              <p className="mt-1 text-emerald-800">
                Buat akun pertama sebagai Owner, Admin, atau Kasir untuk mulai menggunakan sistem kasir dan database operasional.
              </p>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {isRegisterMode && (
              <>
                <div>
                  <span className="block text-xs font-semibold text-slate-700">
                    Pilih Peran Akun
                  </span>
                  <div className="mt-1.5 grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setRole('owner');
                        setError('');
                      }}
                      className={`flex flex-col items-start rounded-lg border p-2.5 text-left transition-colors ${
                        role === 'owner'
                          ? 'border-blue-900 bg-blue-50/80 text-blue-950'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex items-center gap-1 text-xs font-bold">
                        <Crown
                          className={`h-3.5 w-3.5 ${role === 'owner' ? 'text-blue-900' : 'text-slate-400'}`}
                        />
                        Owner
                      </span>
                      <span className="mt-1 text-[10px] leading-snug text-slate-500">
                        Akses penuh usaha
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setRole('admin');
                        setError('');
                      }}
                      className={`flex flex-col items-start rounded-lg border p-2.5 text-left transition-colors ${
                        role === 'admin'
                          ? 'border-blue-900 bg-blue-50/80 text-blue-950'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex items-center gap-1 text-xs font-bold">
                        <ShieldCheck
                          className={`h-3.5 w-3.5 ${role === 'admin' ? 'text-blue-900' : 'text-slate-400'}`}
                        />
                        Admin
                      </span>
                      <span className="mt-1 text-[10px] leading-snug text-slate-500">
                        Stok & laporan
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setRole('kasir');
                        setError('');
                      }}
                      className={`flex flex-col items-start rounded-lg border p-2.5 text-left transition-colors ${
                        role === 'kasir'
                          ? 'border-emerald-700 bg-emerald-50/80 text-emerald-950'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex items-center gap-1 text-xs font-bold">
                        <UserCheck
                          className={`h-3.5 w-3.5 ${role === 'kasir' ? 'text-emerald-700' : 'text-slate-400'}`}
                        />
                        Kasir
                      </span>
                      <span className="mt-1 text-[10px] leading-snug text-slate-500">
                        Transaksi & nota
                      </span>
                    </button>
                  </div>
                </div>

                {needsSetup && (
                  <div>
                    <label htmlFor="setup-shop-name" className="block text-xs font-semibold text-slate-700">
                      Nama Usaha Laundry
                    </label>
                    <input
                      id="setup-shop-name"
                      type="text"
                      value={setupShopName}
                      onChange={(e) => setSetupShopName(e.target.value)}
                      placeholder="Contoh: Elsir Laundry"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition-colors focus:border-blue-900 focus:ring-2 focus:ring-blue-900/15"
                      required
                    />
                  </div>
                )}

                <div>
                  <label htmlFor="register-full-name" className="block text-xs font-semibold text-slate-700">
                    Nama Lengkap ({role === 'owner' ? 'Owner' : role === 'admin' ? 'Admin' : 'Kasir'})
                  </label>
                  <input
                    id="register-full-name"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder={role === 'kasir' ? 'Contoh: Sari Dewi' : 'Contoh: Chandra Pratama'}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition-colors focus:border-blue-900 focus:ring-2 focus:ring-blue-900/15"
                    required
                  />
                </div>

                <div>
                  <label htmlFor="register-email" className="block text-xs font-semibold text-slate-700">
                    Email (Opsional untuk login email)
                  </label>
                  <input
                    id="register-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="contoh@elsirlaundry.com"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition-colors focus:border-blue-900 focus:ring-2 focus:ring-blue-900/15"
                  />
                </div>
              </>
            )}

            <div>
              <label htmlFor="auth-username" className="block text-xs font-semibold text-slate-700">
                {isRegisterMode ? 'Username' : 'Email atau Username'}
              </label>
              <input
                id="auth-username"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={
                  isRegisterMode
                    ? 'Minimal 3 karakter (contoh: kasir1)'
                    : 'Masukkan email atau username'
                }
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition-colors focus:border-blue-900 focus:ring-2 focus:ring-blue-900/15"
                required
              />
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-xs font-semibold text-slate-700">
                Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="auth-password"
                  type="password"
                  autoComplete={isRegisterMode ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 pr-10 text-sm text-slate-900 outline-none transition-colors focus:border-blue-900 focus:ring-2 focus:ring-blue-900/15"
                  required
                />
                <Lock className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-slate-400" />
              </div>
            </div>

            {isRegisterMode && (
              <div>
                <label htmlFor="setup-confirm-password" className="block text-xs font-semibold text-slate-700">
                  Konfirmasi Password
                </label>
                <input
                  id="setup-confirm-password"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Ulangi password"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition-colors focus:border-blue-900 focus:ring-2 focus:ring-blue-900/15"
                  required
                />
              </div>
            )}

            {requiresAdminVerification && (
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3">
                <label htmlFor="register-admin-secret" className="block text-xs font-semibold text-amber-950">
                  Verifikasi Owner / Admin (Password Aktif / Kode Admin)
                </label>
                <input
                  id="register-admin-secret"
                  type="password"
                  value={adminAuthSecret}
                  onChange={(e) => setAdminAuthSecret(e.target.value)}
                  placeholder="Masukkan password Owner/Admin yang sudah terdaftar"
                  className="mt-1.5 w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition-colors focus:border-blue-900 focus:ring-2 focus:ring-blue-900/15"
                  required
                />
                <p className="mt-1 text-[11px] leading-snug text-amber-800">
                  Untuk keamanan, pendaftaran akun Owner/Admin baru memerlukan verifikasi dari Owner/Admin yang sudah terdaftar.
                </p>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60"
            >
              {isRegisterMode ? <UserPlus className="h-4 w-4" /> : <LogIn className="h-4 w-4" />}
              {submitting
                ? 'Memproses...'
                : isRegisterMode
                ? `Daftar sebagai ${role === 'owner' ? 'Owner' : role === 'admin' ? 'Admin' : 'Kasir'} & Masuk`
                : 'Masuk ke Dashboard'}
            </button>
          </form>

          <div className="mt-4">
            <div className="relative my-3 flex items-center justify-center">
              <div className="w-full border-t border-slate-200" />
              <span className="bg-white px-3 text-[11px] font-medium text-slate-400">atau</span>
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={handleGoogleLogin}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              Masuk dengan Google
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
