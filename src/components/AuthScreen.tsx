import { useState, type FormEvent } from 'react';
import { Lock, LogIn, MessageCircle, Phone, ShieldCheck, UserPlus } from 'lucide-react';
import { apiFetch } from '../utils/api';
import { buildWhatsAppShareUrl } from '../utils/laundryLogic';
import type { UserAccount } from '../types';

interface AuthScreenProps {
  needsSetup: boolean;
  shopName: string;
  logoUrl: string;
  adminWhatsapp: string;
  onAuthenticated: (user: UserAccount) => void;
}

export function AuthScreen({
  needsSetup,
  shopName,
  logoUrl,
  adminWhatsapp,
  onAuthenticated,
}: AuthScreenProps) {
  const [fullName, setFullName] = useState('');
  const [setupShopName, setSetupShopName] = useState(shopName || 'Elsir Laundry');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const effectiveAdminPhone = adminWhatsapp.trim() || '081280009000';
  const adminWaUrl = buildWhatsAppShareUrl(
    effectiveAdminPhone,
    `Halo Admin ${shopName || 'Elsir Laundry'}, saya membutuhkan bantuan terkait akses login sistem kasir.`
  );

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');

    const cleanUser = username.trim().toLowerCase();
    if (!cleanUser || !password) {
      setError('Username dan password wajib diisi.');
      return;
    }

    if (needsSetup) {
      if (fullName.trim().length < 2) {
        setError('Nama lengkap admin minimal 2 karakter.');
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
    }

    setSubmitting(true);
    try {
      const endpoint = needsSetup ? '/api/auth/setup' : '/api/auth/login';
      const body = needsSetup
        ? {
            full_name: fullName.trim(),
            shop_name: setupShopName.trim(),
            username: cleanUser,
            password,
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

      <div className="flex min-h-screen items-center justify-center px-6 py-12 lg:col-span-7">
        <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
          <div className="mb-6 flex items-center gap-3">
            <img
              src={logoUrl}
              alt={shopName}
              referrerPolicy="no-referrer"
              className="h-11 w-11 rounded-lg border border-slate-200 object-cover"
            />
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900">
                {needsSetup ? 'Aktivasi Akun Admin Pertama' : 'Masuk ke Sistem Kasir'}
              </h2>
              <p className="text-xs text-slate-500">{shopName}</p>
            </div>
          </div>

          {needsSetup && (
            <div className="mb-5 rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-xs leading-relaxed text-emerald-900">
              <div className="flex items-center gap-2 font-semibold">
                <ShieldCheck className="h-4 w-4 text-emerald-700" />
                Pengaturan Awal Pemilik Usaha
              </div>
              <p className="mt-1 text-emerald-800">
                Buat akun administrator pertama untuk mengamankan akses database kasir, stok, dan laporan keuangan usaha Anda.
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
            {needsSetup && (
              <>
                <div>
                  <label htmlFor="setup-shop-name" className="block text-xs font-semibold text-slate-700">
                    Nama Usaha Laundry
                  </label>
                  <input
                    id="setup-shop-name"
                    type="text"
                    value={setupShopName}
                    onChange={(e) => setSetupShopName(e.target.value)}
                    placeholder="Contoh: Bersih Jaya Laundry"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition-colors focus:border-blue-900 focus:ring-2 focus:ring-blue-900/15"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="setup-full-name" className="block text-xs font-semibold text-slate-700">
                    Nama Lengkap Admin / Pemilik
                  </label>
                  <input
                    id="setup-full-name"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Contoh: Budi Pratama"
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
                placeholder="admin"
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
                  autoComplete={needsSetup ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 pr-10 text-sm text-slate-900 outline-none transition-colors focus:border-blue-900 focus:ring-2 focus:ring-blue-900/15"
                  required
                />
                <Lock className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-slate-400" />
              </div>
            </div>

            {needsSetup && (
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

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60"
            >
              {needsSetup ? <UserPlus className="h-4 w-4" /> : <LogIn className="h-4 w-4" />}
              {submitting
                ? 'Memproses...'
                : needsSetup
                ? 'Buat Akun & Masuk'
                : 'Masuk ke Dashboard'}
            </button>
          </form>

          <div className="mt-6 border-t border-slate-100 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50/70 p-3.5">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-800">
                  Kontak & Bantuan Admin
                </p>
                <p className="mt-0.5 flex items-center gap-1.5 font-mono text-xs font-semibold text-emerald-800">
                  <Phone className="h-3.5 w-3.5 shrink-0" />
                  <span>{effectiveAdminPhone}</span>
                </p>
              </div>
              <a
                href={adminWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap"
              >
                <MessageCircle className="h-4 w-4" />
                Chat WA Admin
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
