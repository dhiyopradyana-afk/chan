import { Download, MessageCircle, Printer } from 'lucide-react';
import type { LaundryTransaction, ShopSettings } from '../types';
import { downloadReceiptPdf } from '../utils/exportUtils';
import {
  buildWhatsAppReceiptMessage,
  buildWhatsAppShareUrl,
  formatIDR,
} from '../utils/laundryLogic';
import { Modal } from './Modal';

interface ReceiptModalProps {
  transaction: LaundryTransaction | null;
  shop: ShopSettings;
  onClose: () => void;
}

export function ReceiptModal({ transaction, shop, onClose }: ReceiptModalProps) {
  if (!transaction) return null;

  const waMessage = buildWhatsAppReceiptMessage(transaction, shop);
  const waUrl = buildWhatsAppShareUrl(transaction.customer_whatsapp, waMessage);

  return (
    <Modal
      open={Boolean(transaction)}
      onClose={onClose}
      title="Nota Transaksi Laundry"
      subtitle={`Nomor Nota: ${transaction.invoice_number}`}
      maxWidthClass="max-w-lg"
    >
      <div
        id="receipt-print-area"
        className="rounded-lg border border-slate-200 bg-white p-5 text-sm text-slate-900"
      >
        <div className="border-b border-dashed border-slate-300 pb-4 text-center">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
            <img
              src={shop.logo_url}
              alt={shop.shop_name}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          </div>
          <h3 className="font-display text-base font-bold text-slate-900">{shop.shop_name}</h3>
          {shop.receipt_header && (
            <p className="mt-0.5 text-xs text-slate-500">{shop.receipt_header}</p>
          )}
          {shop.address && <p className="mt-0.5 text-xs text-slate-500">{shop.address}</p>}
          {shop.whatsapp && (
            <p className="mt-0.5 font-mono text-xs text-slate-500">WA: {shop.whatsapp}</p>
          )}
        </div>

        <div className="space-y-1.5 border-b border-dashed border-slate-300 py-3 text-xs">
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">No. Transaksi</span>
            <span className="font-mono font-semibold text-slate-900">{transaction.invoice_number}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Tanggal</span>
            <span className="font-mono text-slate-800">{transaction.transaction_date}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Pelanggan</span>
            <span className="font-medium text-slate-900">{transaction.customer_name}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">WhatsApp</span>
            <span className="font-mono text-slate-800">{transaction.customer_whatsapp}</span>
          </div>
        </div>

        <div className="space-y-1.5 border-b border-dashed border-slate-300 py-3 text-xs">
          <div className="font-semibold text-slate-900">{transaction.service_name}</div>
          <div className="flex justify-between gap-2 text-slate-700">
            <span>
              {transaction.quantity} {transaction.unit} × {formatIDR(transaction.unit_price)}
            </span>
            <span className="font-mono">{formatIDR(transaction.subtotal)}</span>
          </div>
          {transaction.discount > 0 && (
            <div className="flex justify-between gap-2 text-emerald-700">
              <span>Diskon</span>
              <span className="font-mono">-{formatIDR(transaction.discount)}</span>
            </div>
          )}
          {transaction.extra_fee > 0 && (
            <div className="flex justify-between gap-2 text-slate-700">
              <span>Biaya Tambahan</span>
              <span className="font-mono">{formatIDR(transaction.extra_fee)}</span>
            </div>
          )}
        </div>

        <div className="space-y-1.5 border-b border-dashed border-slate-300 py-3 text-xs">
          <div className="flex justify-between gap-2 text-sm font-bold text-slate-900">
            <span>Total Tagihan</span>
            <span className="font-mono">{formatIDR(transaction.total_amount)}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Metode Pembayaran</span>
            <span className="font-medium text-slate-800">{transaction.payment_method}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Status Pembayaran</span>
            <span className="font-semibold text-slate-900">{transaction.payment_status}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Dibayar</span>
            <span className="font-mono text-emerald-700">{formatIDR(transaction.paid_amount)}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Sisa Tagihan</span>
            <span className="font-mono text-slate-900">{formatIDR(transaction.remaining_amount)}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Status Cucian</span>
            <span className="font-medium text-blue-900">{transaction.order_status}</span>
          </div>
          {transaction.notes && (
            <div className="pt-1 text-slate-600">
              Catatan: <span className="italic">{transaction.notes}</span>
            </div>
          )}
        </div>

        <p className="pt-3 text-center text-xs text-slate-500">
          {shop.receipt_footer || 'Terima kasih atas kepercayaan Anda!'}
        </p>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
        >
          <Printer className="h-4 w-4" />
          Cetak Nota
        </button>
        <button
          type="button"
          onClick={() => downloadReceiptPdf(transaction, shop)}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-900 px-3.5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap"
        >
          <Download className="h-4 w-4" />
          Unduh Nota PDF
        </button>
        <a
          href={waUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3.5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap"
        >
          <MessageCircle className="h-4 w-4" />
          Bagikan WhatsApp
        </a>
      </div>
    </Modal>
  );
}
