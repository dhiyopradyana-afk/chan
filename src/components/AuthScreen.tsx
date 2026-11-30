import { useEffect, useState, type FormEvent } from 'react';
import { Lock, LogIn, ShieldCheck, UserCheck, UserPlus } from 'lucide-react';
import { apiFetch } from '../utils/api';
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
  const [role, setRole] = useState<'admin' | 'kasir'>(needsSetup ? 'admin' : 'kasir');
  const [fullName, setFullName] = useState('');
  const [setupShopName, setSetupShopName] = useState(shopName || 'Elsir Laundry');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [adminAuthSecret, setAdminAuthSecret] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (needsSetup) {
      setAuthMode('register');
      setRole('admin');
    }
  }, [needsSetup]);

  const isRegisterMode = needsSetup || authMode === 'register';
  const requiresAdminVerification = isRegisterMode && role === 'admin' && !needsSetup && hasExistingAdmin;

  function handleSwitchMode(nextMode: 'login' | 'register') {
    setAuthMode(nextMode);
    setError('');
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');

    const cleanUser = username.trim().toLowerCase();
    if (!cleanUser || !password) {
      setError('Username dan password wajib diisi.');
      return;
    }

    if (isRegisterMode) {
      if (fullName.trim().length < 2) {
        setError('Nama lengkap minimal 2 karakter.');
        return;
      }
      if (!/^[a-z0-9_.-]{3,32}$/.test(cleanUser)) {
        setError('Username harus 3–32 karakter (huruf kecil, angka, titik, atau garis bawah).');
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
        setError('Masukkan password Admin aktif atau Kode Admin untuk mendaftarkan akun Admin baru.');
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
            username: cleanUser,
            password,
            role,
          }
        : isRegisterMode
        ? {
            full_name: fullName.trim(),
            username: cleanUser,
            password,
            role,
            admin_auth_secret: role === 'admin' ? adminAuthSecret : undefined,
          }
        : {
            username: cleanUser,
            password,
          };

      const res = await apiFetch<{ user: UserAccount }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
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
                Buat akun pertama sebagai Admin atau Kasir untuk mulai menggunakan sistem kasir dan database operasional.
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
                  <div className="mt-1.5 grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setRole('admin');
                        setError('');
                      }}
                      className={`flex flex-col items-start rounded-lg border p-3 text-left transition-colors ${
                        role === 'admin'
                          ? 'border-blue-900 bg-blue-50/80 text-blue-950'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 text-xs font-bold">
                        <ShieldCheck
                          className={`h-4 w-4 ${role === 'admin' ? 'text-blue-900' : 'text-slate-400'}`}
                        />
                        Admin
                      </span>
                      <span className="mt-1 text-[11px] leading-snug text-slate-500">
                        Kelola usaha, staf & laporan
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setRole('kasir');
                        setError('');
                      }}
                      className={`flex flex-col items-start rounded-lg border p-3 text-left transition-colors ${
                        role === 'kasir'
                          ? 'border-emerald-700 bg-emerald-50/80 text-emerald-950'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 text-xs font-bold">
                        <UserCheck
                          className={`h-4 w-4 ${role === 'kasir' ? 'text-emerald-700' : 'text-slate-400'}`}
                        />
                        Kasir
                      </span>
                      <span className="mt-1 text-[11px] leading-snug text-slate-500">
                        Transaksi, pesanan & stok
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
                    Nama Lengkap ({role === 'admin' ? 'Admin' : 'Kasir'})
                  </label>
                  <input
                    id="register-full-name"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder={role === 'admin' ? 'Contoh: Chandra Pratama' : 'Contoh: Sari Dewi'}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition-colors focus:border-blue-900 focus:ring-2 focus:ring-blue-900/15"
                    required
                  />
                </div>
              </>
            )}

            <div>
              <label htmlFor="auth-username" className="block text-xs font-semibold text-slate-700">
                Username
              </label>
              <input
                id="auth-username"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={isRegisterMode ? 'Minimal 3 karakter (contoh: kasir1)' : 'Masukkan username'}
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
                  Verifikasi Admin (Password Admin Aktif / Kode Admin)
                </label>
                <input
                  id="register-admin-secret"
                  type="password"
                  value={adminAuthSecret}
                  onChange={(e) => setAdminAuthSecret(e.target.value)}
                  placeholder="Masukkan password Admin yang sudah terdaftar"
                  className="mt-1.5 w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition-colors focus:border-blue-900 focus:ring-2 focus:ring-blue-900/15"
                  required
                />
                <p className="mt-1 text-[11px] leading-snug text-amber-800">
                  Untuk keamanan, pendaftaran akun Admin baru memerlukan verifikasi dari Admin yang sudah terdaftar (akun Kasir dapat langsung didaftarkan).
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
                ? `Daftar sebagai ${role === 'admin' ? 'Admin' : 'Kasir'} & Masuk`
                : 'Masuk ke Dashboard'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
