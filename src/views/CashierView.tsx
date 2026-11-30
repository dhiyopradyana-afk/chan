import { useEffect, useMemo, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Calculator, Delete, Printer, Save, Scale } from 'lucide-react';
import type {
  Customer,
  LaundryTransaction,
  PaymentStatus,
  ServiceItem,
  ShopSettings,
} from '../types';
import { apiFetch } from '../utils/api';
import {
  calculateOrderAmounts,
  evaluateCalculatorExpression,
  formatCalculatorNumber,
  formatIDR,
  getJakartaDateString,
  gramsToKilograms,
  isValidWhatsAppNumber,
  kilogramsToGrams,
  PAYMENT_STATUSES,
} from '../utils/laundryLogic';

interface CashierViewProps {
  services: ServiceItem[];
  customers: Customer[];
  settings: ShopSettings;
  onTransactionCreated: (tx: LaundryTransaction) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function CashierView({
  services,
  customers,
  settings,
  onTransactionCreated,
  onNotify,
}: CashierViewProps) {
  const activeServices = useMemo(() => services.filter((s) => s.is_active !== 0), [services]);

  const [invoiceNumber, setInvoiceNumber] = useState('LDR-...');
  const [transactionDate, setTransactionDate] = useState(getJakartaDateString());
  const [customerMode, setCustomerMode] = useState<'select' | 'new'>('new');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [customerName, setCustomerName] = useState('');
  const [customerWhatsapp, setCustomerWhatsapp] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');

  const [serviceMode, setServiceMode] = useState<'preset' | 'custom'>('preset');
  const [serviceId, setServiceId] = useState<string>(
    activeServices[0] ? String(activeServices[0].id) : ''
  );
  const [customServiceName, setCustomServiceName] = useState('');
  const [customUnit, setCustomUnit] = useState(settings.units[0] ?? 'kg');
  const [customUnitOther, setCustomUnitOther] = useState('');
  const [saveCustomToCatalog, setSaveCustomToCatalog] = useState(false);

  const [quantity, setQuantity] = useState<string>('1');
  const [unitPrice, setUnitPrice] = useState<string>(
    activeServices[0] ? String(activeServices[0].price) : '0'
  );
  const [discount, setDiscount] = useState<string>('0');
  const [extraFee, setExtraFee] = useState<string>('0');
  const [paymentMethod, setPaymentMethod] = useState<string>(
    settings.payment_methods[0] ?? 'Tunai'
  );
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('Lunas');
  const [dpAmount, setDpAmount] = useState<string>('0');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [showCalculator, setShowCalculator] = useState(false);
  const [calcExpr, setCalcExpr] = useState('');
  const [calcError, setCalcError] = useState('');
  const [gramInput, setGramInput] = useState<string>('1000');

  async function loadNextInvoice() {
    try {
      const res = await apiFetch<{ invoice_number: string; transaction_day: string }>(
        '/api/transactions/next-invoice'
      );
      setInvoiceNumber(res.invoice_number);
    } catch {
      // ignore preview error
    }
  }

  useEffect(() => {
    loadNextInvoice();
  }, []);

  useEffect(() => {
    if (!serviceId && activeServices.length > 0 && serviceMode === 'preset') {
      setServiceId(String(activeServices[0].id));
      setUnitPrice(String(activeServices[0].price));
    }
  }, [activeServices, serviceId, serviceMode]);

  const selectedService = useMemo(
    () => services.find((s) => String(s.id) === serviceId) ?? activeServices[0],
    [services, activeServices, serviceId]
  );

  const resolvedUnit = useMemo(() => {
    if (serviceMode === 'custom') {
      return customUnit === '__other__' ? customUnitOther.trim() || 'pcs' : customUnit;
    }
    return selectedService?.unit ?? 'kg';
  }, [serviceMode, customUnit, customUnitOther, selectedService]);

  function handleSelectService(nextId: string) {
    if (nextId === '__custom__') {
      setServiceMode('custom');
      setShowCalculator(true);
      return;
    }
    setServiceMode('preset');
    setServiceId(nextId);
    const svc = services.find((s) => String(s.id) === nextId);
    if (svc) {
      setUnitPrice(String(svc.price));
    }
  }

  function handleSwitchServiceMode(mode: 'preset' | 'custom') {
    setServiceMode(mode);
    if (mode === 'custom') {
      setShowCalculator(true);
      if (resolvedUnit === 'kg') {
        const currentKg = Number(quantity) || 0;
        setGramInput(currentKg > 0 ? String(kilogramsToGrams(currentKg)) : '');
      }
    } else if (selectedService) {
      setUnitPrice(String(selectedService.price));
    }
  }

  function handleSelectCustomer(custId: string) {
    setSelectedCustomerId(custId);
    const found = customers.find((c) => String(c.id) === custId);
    if (found) {
      setCustomerName(found.name);
      setCustomerWhatsapp(found.whatsapp);
      setCustomerAddress(found.address);
    }
  }

  const calculation = useMemo(() => {
    return calculateOrderAmounts({
      quantity: Number(quantity) || 0,
      unitPrice: Number(unitPrice) || 0,
      discount: Number(discount) || 0,
      extraFee: Number(extraFee) || 0,
      paymentStatus,
      paidAmount: Number(dpAmount) || 0,
    });
  }, [quantity, unitPrice, discount, extraFee, paymentStatus, dpAmount]);

  const calcPreview = useMemo(() => {
    if (!calcExpr.trim()) return null;
    return evaluateCalculatorExpression(calcExpr);
  }, [calcExpr]);

  function appendCalcToken(token: string) {
    setCalcError('');
    setCalcExpr((prev) => `${prev}${token}`);
  }

  function handleCalcBackspace() {
    setCalcError('');
    setCalcExpr((prev) => prev.slice(0, -1));
  }

  function handleCalcClear() {
    setCalcError('');
    setCalcExpr('');
  }

  function handleCalcEvaluate() {
    if (!calcExpr.trim()) {
      setCalcError('Masukkan angka atau rumus terlebih dahulu.');
      return;
    }
    const res = evaluateCalculatorExpression(calcExpr);
    if (!res.ok) {
      setCalcError(res.error);
      return;
    }
    setCalcError('');
    setCalcExpr(formatCalculatorNumber(res.value));
  }

  function handleCalcKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      handleCalcEvaluate();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      handleCalcClear();
    }
  }

  function getResolvedCalcValue(): number | null {
    if (!calcExpr.trim()) {
      setCalcError('Hitung angka terlebih dahulu sebelum diterapkan.');
      return null;
    }
    const res = evaluateCalculatorExpression(calcExpr);
    if (!res.ok) {
      setCalcError(res.error);
      return null;
    }
    setCalcError('');
    return res.value;
  }

  const gramPreview = useMemo(() => {
    if (!gramInput.trim()) return null;
    const res = evaluateCalculatorExpression(gramInput);
    if (!res.ok) return { ok: false as const, error: res.error };
    if (res.value <= 0) return { ok: false as const, error: 'Masukkan berat gram lebih dari 0.' };
    return {
      ok: true as const,
      grams: res.value,
      kilograms: gramsToKilograms(res.value),
    };
  }, [gramInput]);

  function handleGramInputChange(raw: string) {
    setGramInput(raw);
    if (!raw.trim()) {
      setQuantity('0');
      return;
    }
    const res = evaluateCalculatorExpression(raw);
    if (res.ok && res.value > 0) {
      const kg = gramsToKilograms(res.value);
      setQuantity(String(kg));
      if (serviceMode === 'custom' && customUnit !== 'kg') {
        setCustomUnit('kg');
      }
    }
  }

  function handleQuantityInputChange(raw: string) {
    setQuantity(raw);
    if (resolvedUnit === 'kg') {
      const num = Number(raw);
      if (Number.isFinite(num) && num > 0) {
        setGramInput(String(kilogramsToGrams(num)));
      } else if (!raw.trim()) {
        setGramInput('');
      }
    }
  }

  function applyCalcToTarget(target: 'grams' | 'quantity' | 'unitPrice' | 'discount' | 'extraFee') {
    const val = getResolvedCalcValue();
    if (val === null) return;

    if (target === 'grams') {
      if (val <= 0) {
        setCalcError('Hasil untuk berat gram harus lebih dari 0.');
        return;
      }
      const gramsFormatted = formatCalculatorNumber(val);
      const kg = gramsToKilograms(val);
      setGramInput(gramsFormatted);
      setQuantity(String(kg));
      if (serviceMode === 'custom' && customUnit !== 'kg') {
        setCustomUnit('kg');
      }
      onNotify(`${gramsFormatted} gram otomatis dikonversi menjadi ${kg} kg.`, 'success');
      return;
    }

    if (target === 'quantity') {
      if (val <= 0) {
        setCalcError('Hasil untuk berat/jumlah harus lebih dari 0.');
        return;
      }
      const roundedQty = Number(val.toFixed(3));
      setQuantity(String(roundedQty));
      if (resolvedUnit === 'kg') {
        setGramInput(String(kilogramsToGrams(roundedQty)));
      }
      onNotify(`Hasil ${roundedQty} diterapkan ke Berat / Jumlah.`, 'success');
      return;
    }

    if (val < 0) {
      setCalcError('Nominal biaya atau diskon tidak boleh negatif.');
      return;
    }
    const roundedInt = Math.round(val);
    if (target === 'unitPrice') {
      setUnitPrice(String(roundedInt));
      onNotify(`Hasil ${formatIDR(roundedInt)} diterapkan ke Harga Satuan.`, 'success');
    } else if (target === 'discount') {
      setDiscount(String(roundedInt));
      onNotify(`Hasil ${formatIDR(roundedInt)} diterapkan ke Diskon.`, 'success');
    } else {
      setExtraFee(String(roundedInt));
      onNotify(`Hasil ${formatIDR(roundedInt)} diterapkan ke Biaya Tambahan.`, 'success');
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');

    if (customerName.trim().length < 2) {
      setError('Nama pelanggan minimal 2 karakter.');
      return;
    }
    if (!isValidWhatsAppNumber(customerWhatsapp)) {
      setError('Nomor WhatsApp pelanggan tidak valid (minimal 9 digit angka).');
      return;
    }
    if (serviceMode === 'preset' && !selectedService) {
      setError('Pilih jenis layanan laundry terlebih dahulu.');
      return;
    }
    if (serviceMode === 'custom') {
      if (customServiceName.trim().length < 2) {
        setError('Nama jenis layanan custom minimal 2 karakter.');
        return;
      }
      if (!resolvedUnit) {
        setError('Satuan layanan custom wajib diisi.');
        return;
      }
    }
    if (unitPrice === '' || !Number.isFinite(Number(unitPrice)) || Number(unitPrice) < 0) {
      setError('Harga per satuan harus berupa angka 0 atau lebih.');
      return;
    }
    if (!Number(quantity) || Number(quantity) <= 0) {
      setError('Berat atau jumlah cucian harus lebih dari 0.');
      return;
    }
    if (paymentStatus === 'DP' && (calculation.paidAmount <= 0 || calculation.paidAmount >= calculation.totalAmount)) {
      setError('Nominal DP harus lebih dari Rp0 dan kurang dari total tagihan.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await apiFetch<LaundryTransaction>('/api/transactions', {
        method: 'POST',
        body: JSON.stringify({
          transaction_date: transactionDate,
          customer_id: customerMode === 'select' && selectedCustomerId ? Number(selectedCustomerId) : null,
          customer_name: customerName.trim(),
          customer_whatsapp: customerWhatsapp.trim(),
          customer_address: customerAddress.trim(),
          is_custom_service: serviceMode === 'custom',
          service_id: serviceMode === 'preset' ? selectedService?.id ?? null : null,
          custom_service_name: serviceMode === 'custom' ? customServiceName.trim() : undefined,
          custom_unit: serviceMode === 'custom' ? resolvedUnit : undefined,
          save_to_services: serviceMode === 'custom' ? saveCustomToCatalog : false,
          quantity: Number(quantity),
          unit_price: Math.max(0, Math.round(Number(unitPrice) || 0)),
          discount: Number(discount) || 0,
          extra_fee: Number(extraFee) || 0,
          payment_method: paymentMethod,
          payment_status: paymentStatus,
          paid_amount: paymentStatus === 'DP' ? Number(dpAmount) : calculation.paidAmount,
          order_status: 'Menunggu antrean',
          notes: notes.trim(),
        }),
      });

      onTransactionCreated(created);
      onNotify(`Transaksi ${created.invoice_number} berhasil disimpan.`, 'success');

      // Reset form cleanly for next customer
      setCustomerMode('new');
      setSelectedCustomerId('');
      setCustomerName('');
      setCustomerWhatsapp('');
      setCustomerAddress('');
      setServiceMode('preset');
      setCustomServiceName('');
      setCustomUnitOther('');
      setSaveCustomToCatalog(false);
      if (activeServices[0]) {
        setServiceId(String(activeServices[0].id));
        setUnitPrice(String(activeServices[0].price));
      }
      setQuantity('1');
      setGramInput('1000');
      setDiscount('0');
      setExtraFee('0');
      setPaymentStatus('Lunas');
      setDpAmount('0');
      setNotes('');
      loadNextInvoice();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan transaksi.';
      setError(msg);
      onNotify(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="space-y-6 lg:col-span-8">
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Informasi Nota & Pelanggan
              </h2>
              <p className="text-xs text-slate-500">
                Nomor transaksi dibuat otomatis sesuai tanggal Asia/Jakarta
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setCustomerMode('new');
                  setSelectedCustomerId('');
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  customerMode === 'new'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Pelanggan Baru
              </button>
              <button
                type="button"
                onClick={() => setCustomerMode('select')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  customerMode === 'select'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Pilih Pelanggan ({customers.length})
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="tx-invoice" className="block text-xs font-semibold text-slate-700">
                Nomor Transaksi (Otomatis)
              </label>
              <input
                id="tx-invoice"
                type="text"
                readOnly
                value={invoiceNumber}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm font-semibold text-blue-900"
              />
            </div>

            <div>
              <label htmlFor="tx-date" className="block text-xs font-semibold text-slate-700">
                Tanggal Transaksi
              </label>
              <input
                id="tx-date"
                type="date"
                value={transactionDate}
                onChange={(e) => setTransactionDate(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-900 focus:ring-2 focus:ring-blue-900/15"
                required
              />
            </div>

            {customerMode === 'select' && (
              <div className="sm:col-span-2">
                <label htmlFor="tx-customer-select" className="block text-xs font-semibold text-slate-700">
                  Pilih dari Database Pelanggan
                </label>
                <select
                  id="tx-customer-select"
                  value={selectedCustomerId}
                  onChange={(e) => handleSelectCustomer(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-900 focus:ring-2 focus:ring-blue-900/15"
                >
                  <option value="">-- Pilih pelanggan terdaftar --</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.whatsapp})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label htmlFor="tx-customer-name" className="block text-xs font-semibold text-slate-700">
                Nama Pelanggan
              </label>
              <input
                id="tx-customer-name"
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Contoh: Budi Santoso"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-900 focus:ring-2 focus:ring-blue-900/15"
                required
              />
            </div>

            <div>
              <label htmlFor="tx-customer-wa" className="block text-xs font-semibold text-slate-700">
                Nomor WhatsApp Pelanggan
              </label>
              <input
                id="tx-customer-wa"
                type="tel"
                value={customerWhatsapp}
                onChange={(e) => setCustomerWhatsapp(e.target.value)}
                placeholder="081234567890"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono text-sm text-slate-900 outline-none focus:border-blue-900 focus:ring-2 focus:ring-blue-900/15"
                required
              />
            </div>

            {customerMode === 'new' && (
              <div className="sm:col-span-2">
                <label htmlFor="tx-customer-address" className="block text-xs font-semibold text-slate-700">
                  Alamat Pelanggan (Opsional)
                </label>
                <input
                  id="tx-customer-address"
                  type="text"
                  value={customerAddress}
                  onChange={(e) => setCustomerAddress(e.target.value)}
                  placeholder="Alamat rumah / antar-jemput"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-900 focus:ring-2 focus:ring-blue-900/15"
                />
              </div>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Rincian Layanan & Biaya
              </h2>
              <p className="text-xs text-slate-500">
                Pilih layanan terdaftar atau input jenis layanan serta harga secara custom
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => handleSwitchServiceMode('preset')}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    serviceMode === 'preset'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Pilih Layanan
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchServiceMode('custom')}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    serviceMode === 'custom'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Layanan Custom
                </button>
              </div>
              <button
                type="button"
                onClick={() => setShowCalculator((prev) => !prev)}
                aria-expanded={showCalculator}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  showCalculator
                    ? 'border-blue-900 bg-blue-900 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Calculator className="h-3.5 w-3.5" />
                Kalkulator
              </button>
            </div>
          </div>

          {showCalculator && (
            <div
              aria-label="Kalkulator Rincian Layanan dan Biaya"
              className="mb-5 rounded-xl border border-slate-200 bg-slate-50 p-4"
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Kalkulator Kasir
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Hitung timbangan, harga custom, diskon, atau ongkos lalu terapkan langsung
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCalculator(false)}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 whitespace-nowrap"
                >
                  Tutup
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                <div className="space-y-2.5 md:col-span-7">
                  <div className="rounded-lg border border-slate-300 bg-white p-2.5">
                    <label htmlFor="cashier-calc-input" className="sr-only">
                      Ekspresi kalkulator
                    </label>
                    <input
                      id="cashier-calc-input"
                      type="text"
                      value={calcExpr}
                      onChange={(e) => {
                        setCalcError('');
                        setCalcExpr(e.target.value);
                      }}
                      onKeyDown={handleCalcKeyDown}
                      placeholder="Contoh: 2.5 + 1.8 atau 15000 * 3"
                      className="w-full bg-transparent text-right font-mono text-base font-semibold text-slate-900 outline-none placeholder:text-xs placeholder:font-normal placeholder:text-slate-400"
                    />
                    <div className="mt-1 flex items-center justify-between border-t border-slate-100 pt-1.5 text-xs">
                      <span className="text-[11px] text-slate-400">Hasil</span>
                      {calcError ? (
                        <span className="font-medium text-red-600">{calcError}</span>
                      ) : calcPreview && calcPreview.ok ? (
                        <span className="font-mono font-bold text-blue-900 tabular-nums">
                          = {formatCalculatorNumber(calcPreview.value)}
                          {calcPreview.value >= 100 ? ` (${formatIDR(calcPreview.value)})` : ''}
                        </span>
                      ) : calcPreview && !calcPreview.ok ? (
                        <span className="text-[11px] text-amber-700">{calcPreview.error}</span>
                      ) : (
                        <span className="font-mono text-slate-400 tabular-nums">0</span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-1.5">
                    <button
                      type="button"
                      onClick={handleCalcClear}
                      aria-label="Hapus semua perhitungan"
                      className="rounded-lg border border-red-200 bg-red-50 py-2 text-xs font-bold text-red-700 transition-colors hover:bg-red-100"
                    >
                      C
                    </button>
                    <button
                      type="button"
                      onClick={() => appendCalcToken('(')}
                      aria-label="Kurung buka"
                      className="rounded-lg border border-slate-200 bg-white py-2 font-mono text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100"
                    >
                      (
                    </button>
                    <button
                      type="button"
                      onClick={() => appendCalcToken(')')}
                      aria-label="Kurung tutup"
                      className="rounded-lg border border-slate-200 bg-white py-2 font-mono text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100"
                    >
                      )
                    </button>
                    <button
                      type="button"
                      onClick={() => appendCalcToken(' ÷ ')}
                      aria-label="Bagi"
                      className="rounded-lg border border-blue-200 bg-blue-50 py-2 font-mono text-sm font-bold text-blue-900 transition-colors hover:bg-blue-100"
                    >
                      ÷
                    </button>

                    {['7', '8', '9'].map((digit) => (
                      <button
                        key={digit}
                        type="button"
                        onClick={() => appendCalcToken(digit)}
                        className="rounded-lg border border-slate-200 bg-white py-2 font-mono text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-100"
                      >
                        {digit}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => appendCalcToken(' × ')}
                      aria-label="Kali"
                      className="rounded-lg border border-blue-200 bg-blue-50 py-2 font-mono text-sm font-bold text-blue-900 transition-colors hover:bg-blue-100"
                    >
                      ×
                    </button>

                    {['4', '5', '6'].map((digit) => (
                      <button
                        key={digit}
                        type="button"
                        onClick={() => appendCalcToken(digit)}
                        className="rounded-lg border border-slate-200 bg-white py-2 font-mono text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-100"
                      >
                        {digit}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => appendCalcToken(' - ')}
                      aria-label="Kurang"
                      className="rounded-lg border border-blue-200 bg-blue-50 py-2 font-mono text-sm font-bold text-blue-900 transition-colors hover:bg-blue-100"
                    >
                      -
                    </button>

                    {['1', '2', '3'].map((digit) => (
                      <button
                        key={digit}
                        type="button"
                        onClick={() => appendCalcToken(digit)}
                        className="rounded-lg border border-slate-200 bg-white py-2 font-mono text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-100"
                      >
                        {digit}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => appendCalcToken(' + ')}
                      aria-label="Tambah"
                      className="rounded-lg border border-blue-200 bg-blue-50 py-2 font-mono text-sm font-bold text-blue-900 transition-colors hover:bg-blue-100"
                    >
                      +
                    </button>

                    <button
                      type="button"
                      onClick={() => appendCalcToken('0')}
                      className="rounded-lg border border-slate-200 bg-white py-2 font-mono text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-100"
                    >
                      0
                    </button>
                    <button
                      type="button"
                      onClick={() => appendCalcToken('.')}
                      aria-label="Titik desimal"
                      className="rounded-lg border border-slate-200 bg-white py-2 font-mono text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-100"
                    >
                      .
                    </button>
                    <button
                      type="button"
                      onClick={handleCalcBackspace}
                      aria-label="Hapus satu karakter"
                      className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white py-2 text-slate-700 transition-colors hover:bg-slate-100"
                    >
                      <Delete className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={handleCalcEvaluate}
                      aria-label="Hitung hasil"
                      className="rounded-lg bg-blue-900 py-2 font-mono text-sm font-bold text-white transition-colors hover:bg-blue-800"
                    >
                      =
                    </button>
                  </div>
                </div>

                <div className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-3 md:col-span-5">
                  <div>
                    <p className="text-xs font-semibold text-slate-700">
                      Terapkan Hasil ke Kolom:
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Pilih target agar hasil hitungan langsung masuk ke rincian biaya.
                    </p>
                    <div className="mt-3 grid grid-cols-1 gap-2">
                      <button
                        type="button"
                        onClick={() => applyCalcToTarget('grams')}
                        className="flex items-center justify-between rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 text-left text-xs font-semibold text-blue-900 transition-colors hover:border-blue-900 hover:bg-blue-100 whitespace-nowrap"
                      >
                        <span>Ke Berat (Gram → Kg)</span>
                        <span className="font-mono text-[11px] text-blue-700">g → kg</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => applyCalcToTarget('quantity')}
                        className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs font-semibold text-slate-800 transition-colors hover:border-blue-900 hover:bg-blue-50 hover:text-blue-900 whitespace-nowrap"
                      >
                        <span>Ke Berat / Jumlah</span>
                        <span className="font-mono text-[11px] text-slate-500">{resolvedUnit}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => applyCalcToTarget('unitPrice')}
                        className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs font-semibold text-slate-800 transition-colors hover:border-blue-900 hover:bg-blue-50 hover:text-blue-900 whitespace-nowrap"
                      >
                        <span>Ke Harga Satuan</span>
                        <span className="font-mono text-[11px] text-slate-500">Rp/{resolvedUnit}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => applyCalcToTarget('discount')}
                        className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs font-semibold text-slate-800 transition-colors hover:border-emerald-700 hover:bg-emerald-50 hover:text-emerald-800 whitespace-nowrap"
                      >
                        <span>Ke Diskon</span>
                        <span className="font-mono text-[11px] text-slate-500">Rp</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => applyCalcToTarget('extraFee')}
                        className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs font-semibold text-slate-800 transition-colors hover:border-blue-900 hover:bg-blue-50 hover:text-blue-900 whitespace-nowrap"
                      >
                        <span>Ke Biaya Tambahan</span>
                        <span className="font-mono text-[11px] text-slate-500">Rp</span>
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setCalcError('');
                      setCalcExpr(`${Number(quantity) || 0} * ${Number(unitPrice) || 0}`);
                    }}
                    className="mt-3 w-full rounded-lg border border-dashed border-slate-300 px-3 py-1.5 text-[11px] font-semibold text-slate-600 transition-colors hover:border-blue-900 hover:text-blue-900 whitespace-nowrap"
                  >
                    Muat Berat × Harga Saat Ini
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {serviceMode === 'preset' ? (
              <div className="sm:col-span-2">
                <label htmlFor="tx-service" className="block text-xs font-semibold text-slate-700">
                  Jenis Layanan
                </label>
                <select
                  id="tx-service"
                  value={serviceId}
                  onChange={(e) => handleSelectService(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-900 focus:ring-2 focus:ring-blue-900/15"
                  required
                >
                  {activeServices.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} — {formatIDR(s.price)}/{s.unit} ({s.estimated_duration})
                    </option>
                  ))}
                  <option value="__custom__">+ Layanan Custom (Ketik Sendiri)...</option>
                </select>
              </div>
            ) : (
              <>
                <div>
                  <label htmlFor="tx-custom-service-name" className="block text-xs font-semibold text-slate-700">
                    Nama Jenis Layanan (Custom)
                  </label>
                  <input
                    id="tx-custom-service-name"
                    type="text"
                    value={customServiceName}
                    onChange={(e) => setCustomServiceName(e.target.value)}
                    placeholder="Contoh: Cuci Jas / Cuci Karpet Tebal"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-900 focus:ring-2 focus:ring-blue-900/15"
                    required
                  />
                </div>

                <div>
                  <label htmlFor="tx-custom-unit" className="block text-xs font-semibold text-slate-700">
                    Satuan Layanan
                  </label>
                  <select
                    id="tx-custom-unit"
                    value={customUnit}
                    onChange={(e) => setCustomUnit(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-900 focus:ring-2 focus:ring-blue-900/15"
                  >
                    {settings.units.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                    <option value="__other__">Satuan lainnya...</option>
                  </select>
                </div>

                {customUnit === '__other__' && (
                  <div className="sm:col-span-2">
                    <label htmlFor="tx-custom-unit-other" className="block text-xs font-semibold text-slate-700">
                      Nama Satuan Custom
                    </label>
                    <input
                      id="tx-custom-unit-other"
                      type="text"
                      value={customUnitOther}
                      onChange={(e) => setCustomUnitOther(e.target.value)}
                      placeholder="Contoh: setel / helai / karung"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-900 focus:ring-2 focus:ring-blue-900/15"
                      required
                    />
                  </div>
                )}

                <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4 sm:col-span-2">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Scale className="h-4 w-4 text-blue-900" />
                      <span className="text-xs font-bold text-slate-900">
                        Hitung Otomatis Gram → Kilogram (Kasir Custom)
                      </span>
                    </div>
                    <span className="font-mono text-[11px] font-semibold text-blue-900">
                      1.000 gram = 1 kg
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="tx-custom-grams" className="block text-xs font-semibold text-slate-700">
                        Masukkan Berat (Gram)
                      </label>
                      <input
                        id="tx-custom-grams"
                        type="text"
                        inputMode="decimal"
                        value={gramInput}
                        onChange={(e) => handleGramInputChange(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                          }
                        }}
                        placeholder="Contoh: 2500 atau 1200 + 850"
                        className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 outline-none focus:border-blue-900 focus:ring-2 focus:ring-blue-900/15"
                      />
                      <p className="mt-1 text-[11px] text-slate-500">
                        Bisa langsung ketik penjumlahan kantong, misal: <span className="font-mono">1200 + 850</span>
                      </p>
                    </div>
                    <div>
                      <span className="block text-xs font-semibold text-slate-700">
                        Hasil Otomatis (Kilogram)
                      </span>
                      <div className="mt-1.5 flex h-[42px] items-center justify-between rounded-lg border border-emerald-200 bg-white px-3.5">
                        {gramPreview && gramPreview.ok ? (
                          <>
                            <span className="font-mono text-sm font-bold text-emerald-700 tabular-nums">
                              {gramPreview.kilograms} kg
                            </span>
                            <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                              ({formatCalculatorNumber(gramPreview.grams)} g)
                            </span>
                          </>
                        ) : gramPreview && !gramPreview.ok ? (
                          <span className="text-xs font-medium text-amber-700">{gramPreview.error}</span>
                        ) : (
                          <span className="font-mono text-xs text-slate-400">0 kg</span>
                        )}
                      </div>
                      <p className="mt-1 text-[11px] text-emerald-800">
                        {gramPreview && gramPreview.ok
                          ? `Otomatis masuk ke berat (${gramPreview.kilograms} kg) & hitung total ${formatIDR(calculation.subtotal)}`
                          : 'Berat kilogram & subtotal terhitung otomatis saat gram diisi.'}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={saveCustomToCatalog}
                      onChange={(e) => setSaveCustomToCatalog(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-blue-900"
                    />
                    Simpan layanan custom ini ke daftar Harga Layanan agar dapat dipilih kembali nanti
                  </label>
                </div>
              </>
            )}

            <div>
              <label htmlFor="tx-qty" className="block text-xs font-semibold text-slate-700">
                Berat / Jumlah ({resolvedUnit})
              </label>
              <input
                id="tx-qty"
                type="number"
                step="0.001"
                min="0.001"
                value={quantity}
                onChange={(e) => handleQuantityInputChange(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono text-sm text-slate-900 outline-none focus:border-blue-900 focus:ring-2 focus:ring-blue-900/15"
                required
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="tx-unit-price" className="block text-xs font-semibold text-slate-700">
                  Harga per {resolvedUnit} (Rp — Bisa Custom)
                </label>
                {serviceMode === 'preset' &&
                  selectedService &&
                  Number(unitPrice) !== selectedService.price && (
                    <button
                      type="button"
                      onClick={() => setUnitPrice(String(selectedService.price))}
                      className="text-[11px] font-semibold text-blue-900 hover:underline whitespace-nowrap"
                    >
                      Reset ({formatIDR(selectedService.price)})
                    </button>
                  )}
              </div>
              <input
                id="tx-unit-price"
                type="number"
                min="0"
                step="500"
                value={unitPrice}
                onChange={(e) => setUnitPrice(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono text-sm text-slate-900 outline-none focus:border-blue-900 focus:ring-2 focus:ring-blue-900/15"
                required
              />
            </div>

            <div>
              <label htmlFor="tx-discount" className="block text-xs font-semibold text-slate-700">
                Diskon (Opsional, Rp)
              </label>
              <input
                id="tx-discount"
                type="number"
                min="0"
                step="500"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono text-sm text-slate-900 outline-none focus:border-blue-900 focus:ring-2 focus:ring-blue-900/15"
              />
            </div>

            <div>
              <label htmlFor="tx-extra-fee" className="block text-xs font-semibold text-slate-700">
                Biaya Tambahan (Opsional, Rp)
              </label>
              <input
                id="tx-extra-fee"
                type="number"
                min="0"
                step="500"
                value={extraFee}
                onChange={(e) => setExtraFee(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono text-sm text-slate-900 outline-none focus:border-blue-900 focus:ring-2 focus:ring-blue-900/15"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="tx-notes" className="block text-xs font-semibold text-slate-700">
                Catatan Tambahan (Opsional)
              </label>
              <textarea
                id="tx-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Contoh: Pisahkan pakaian putih, parfum lavender, ambil sore..."
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-blue-900 focus:ring-2 focus:ring-blue-900/15"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs sm:col-span-2">
              <span className="font-medium text-slate-600">
                Subtotal Layanan ({Number(quantity) || 0} {resolvedUnit} × {formatIDR(Number(unitPrice) || 0)})
              </span>
              <span className="font-mono text-sm font-bold text-blue-900 tabular-nums">
                {formatIDR(calculation.subtotal)}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="lg:col-span-4">
        <div className="sticky top-6 rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="border-b border-slate-100 pb-3 font-display text-base font-bold text-slate-900">
            Pembayaran & Ringkasan
          </h2>

          <div className="mt-4 space-y-4">
            <div>
              <label htmlFor="tx-payment-method" className="block text-xs font-semibold text-slate-700">
                Metode Pembayaran
              </label>
              <select
                id="tx-payment-method"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-900 focus:ring-2 focus:ring-blue-900/15"
              >
                {settings.payment_methods.map((method) => (
                  <option key={method} value={method}>
                    {method}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-700">Status Pembayaran</span>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5 rounded-lg bg-slate-100 p-1">
                {PAYMENT_STATUSES.map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setPaymentStatus(st)}
                    className={`rounded-md px-2 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                      paymentStatus === st
                        ? 'bg-blue-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {paymentStatus === 'DP' && (
              <div>
                <label htmlFor="tx-dp-amount" className="block text-xs font-semibold text-slate-700">
                  Nominal DP Dibayar (Rp)
                </label>
                <input
                  id="tx-dp-amount"
                  type="number"
                  min="1"
                  max={calculation.totalAmount}
                  step="500"
                  value={dpAmount}
                  onChange={(e) => setDpAmount(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 font-mono text-sm text-slate-900 outline-none focus:border-blue-900 focus:ring-2 focus:ring-blue-900/15"
                  required
                />
              </div>
            )}

            <div className="space-y-2 border-t border-slate-100 pt-4 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">{formatIDR(calculation.subtotal)}</span>
              </div>
              {calculation.discount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Diskon</span>
                  <span className="font-mono tabular-nums">-{formatIDR(calculation.discount)}</span>
                </div>
              )}
              {calculation.extraFee > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Biaya Tambahan</span>
                  <span className="font-mono tabular-nums">{formatIDR(calculation.extraFee)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-200 pt-2.5 text-base font-bold text-slate-900">
                <span>Total Tagihan</span>
                <span className="font-mono text-blue-900 tabular-nums">
                  {formatIDR(calculation.totalAmount)}
                </span>
              </div>
              <div className="flex justify-between text-xs text-slate-600">
                <span>Dibayar Saat Ini</span>
                <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                  {formatIDR(calculation.paidAmount)}
                </span>
              </div>
              <div className="flex justify-between text-xs text-slate-600">
                <span>Sisa Tagihan</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {formatIDR(calculation.remainingAmount)}
                </span>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-900 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60"
            >
              {submitting ? (
                <>Menyimpan...</>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  Simpan Transaksi & Buka Nota
                </>
              )}
            </button>

            <div className="flex items-start gap-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-500">
              <Printer className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
              <span>
                Setelah transaksi disimpan, Anda dapat langsung mencetak nota, mengunduh PDF, atau mengirim nota ke WhatsApp pelanggan.
              </span>
            </div>
          </div>
        </div>
      </div>
    </form>
  );
}
