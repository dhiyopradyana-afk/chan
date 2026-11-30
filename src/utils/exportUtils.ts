import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type { Expense, LaundryTransaction, ShopSettings } from '../types';
import { formatIDR, type FinancialSummary } from './laundryLogic';

export function downloadReceiptPdf(tx: LaundryTransaction, shop: ShopSettings): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [80, 160],
  });

  let y = 10;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(shop.shop_name, 40, y, { align: 'center', maxWidth: 70 });
  y += 5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  if (shop.receipt_header) {
    const headerLines = doc.splitTextToSize(shop.receipt_header, 68);
    doc.text(headerLines, 40, y, { align: 'center' });
    y += headerLines.length * 3.5;
  }
  if (shop.address) {
    const addrLines = doc.splitTextToSize(shop.address, 68);
    doc.text(addrLines, 40, y, { align: 'center' });
    y += addrLines.length * 3.5;
  }
  if (shop.whatsapp) {
    doc.text(`WA: ${shop.whatsapp}`, 40, y, { align: 'center' });
    y += 4;
  }

  doc.setLineDashPattern([1, 1], 0);
  doc.line(5, y, 75, y);
  y += 5;

  const addRow = (label: string, value: string, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(8);
    doc.text(label, 5, y);
    doc.text(value, 75, y, { align: 'right' });
    y += 4.5;
  };

  addRow('No. Nota', tx.invoice_number, true);
  addRow('Tanggal', tx.transaction_date);
  addRow('Pelanggan', tx.customer_name);
  addRow('WhatsApp', tx.customer_whatsapp);
  y += 1;
  doc.line(5, y, 75, y);
  y += 5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(tx.service_name, 5, y);
  y += 4;
  addRow(`${tx.quantity} ${tx.unit} x ${formatIDR(tx.unit_price)}`, formatIDR(tx.subtotal));
  if (tx.discount > 0) {
    addRow('Diskon', `-${formatIDR(tx.discount)}`);
  }
  if (tx.extra_fee > 0) {
    addRow('Biaya Tambahan', formatIDR(tx.extra_fee));
  }

  doc.line(5, y, 75, y);
  y += 5;

  addRow('TOTAL TAGIHAN', formatIDR(tx.total_amount), true);
  addRow('Metode Bayar', tx.payment_method);
  addRow('Status Bayar', tx.payment_status, true);
  addRow('Dibayar', formatIDR(tx.paid_amount));
  addRow('Sisa Tagihan', formatIDR(tx.remaining_amount));
  addRow('Status Cucian', tx.order_status);

  if (tx.notes) {
    y += 1;
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    const noteLines = doc.splitTextToSize(`Catatan: ${tx.notes}`, 70);
    doc.text(noteLines, 5, y);
    y += noteLines.length * 3.5;
  }

  y += 2;
  doc.line(5, y, 75, y);
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  const footerLines = doc.splitTextToSize(shop.receipt_footer || 'Terima kasih!', 68);
  doc.text(footerLines, 40, y, { align: 'center' });

  doc.save(`Nota-${tx.invoice_number}.pdf`);
}

export function exportFinancialExcel(params: {
  shopName: string;
  periodLabel: string;
  summary: FinancialSummary;
  transactions: LaundryTransaction[];
  expenses: Expense[];
}): void {
  const { shopName, periodLabel, summary, transactions, expenses } = params;
  const wb = XLSX.utils.book_new();

  const summaryRows = [
    { Keterangan: 'Nama Usaha', Nilai: shopName },
    { Keterangan: 'Periode Laporan', Nilai: periodLabel },
    { Keterangan: 'Total Transaksi', Nilai: summary.transactionCount },
    { Keterangan: 'Total Omzet (Nilai Semua Tagihan)', Nilai: summary.totalOmzet },
    { Keterangan: 'Total Pemasukan Diterima (Lunas + DP Dibayar)', Nilai: summary.totalReceived },
    { Keterangan: 'Total Piutang Pelanggan (Belum Lunas + Sisa DP)', Nilai: summary.totalPiutang },
    { Keterangan: 'Total Pengeluaran Operasional', Nilai: summary.totalExpenses },
    { Keterangan: 'Laba Kotor (Omzet - Pengeluaran)', Nilai: summary.labaKotor },
    { Keterangan: 'Laba Bersih (Pemasukan Diterima - Pengeluaran)', Nilai: summary.labaBersih },
    { Keterangan: 'Jumlah Transaksi Lunas', Nilai: summary.lunasCount },
    { Keterangan: 'Jumlah Transaksi DP', Nilai: summary.dpCount },
    { Keterangan: 'Jumlah Transaksi Belum Lunas', Nilai: summary.belumLunasCount },
  ];
  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Ringkasan');

  const txRows = transactions.map((t) => ({
    'No. Transaksi': t.invoice_number,
    Tanggal: t.transaction_date,
    Pelanggan: t.customer_name,
    WhatsApp: t.customer_whatsapp,
    Layanan: t.service_name,
    Jumlah: `${t.quantity} ${t.unit}`,
    Subtotal: t.subtotal,
    Diskon: t.discount,
    'Biaya Tambahan': t.extra_fee,
    'Total Tagihan': t.total_amount,
    Metode: t.payment_method,
    'Status Bayar': t.payment_status,
    'Uang Diterima': t.paid_amount,
    'Sisa Piutang': t.remaining_amount,
    'Status Cucian': t.order_status,
  }));
  const wsTx = XLSX.utils.json_to_sheet(txRows.length > 0 ? txRows : [{ Info: 'Tidak ada transaksi' }]);
  XLSX.utils.book_append_sheet(wb, wsTx, 'Transaksi');

  const expRows = expenses.map((e) => ({
    Tanggal: e.expense_date,
    'Nama Barang/Kebutuhan': e.item_name,
    Kategori: e.category_name,
    Kuantitas: `${e.quantity} ${e.unit}`,
    'Harga Satuan': e.unit_price,
    'Total Biaya': e.total_cost,
    Keterangan: e.notes,
  }));
  const wsExp = XLSX.utils.json_to_sheet(expRows.length > 0 ? expRows : [{ Info: 'Tidak ada pengeluaran' }]);
  XLSX.utils.book_append_sheet(wb, wsExp, 'Pengeluaran');

  const safeFile = periodLabel.replace(/[^a-zA-Z0-9_-]/g, '_');
  XLSX.writeFile(wb, `Laporan-Keuangan-${safeFile}.xlsx`);
}

export function exportFinancialPdf(params: {
  shopName: string;
  periodLabel: string;
  summary: FinancialSummary;
  transactions: LaundryTransaction[];
  expenses: Expense[];
}): void {
  const { shopName, periodLabel, summary, transactions, expenses } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(shopName, 14, 16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Laporan Keuangan · Periode: ${periodLabel}`, 14, 22);

  autoTable(doc, {
    startY: 28,
    head: [['Indikator Keuangan', 'Nilai']],
    body: [
      ['Total Transaksi', `${summary.transactionCount} transaksi`],
      ['Total Omzet (Nilai Tagihan)', formatIDR(summary.totalOmzet)],
      ['Total Pemasukan Diterima (Lunas + DP)', formatIDR(summary.totalReceived)],
      ['Total Piutang Pelanggan', formatIDR(summary.totalPiutang)],
      ['Total Pengeluaran Operasional', formatIDR(summary.totalExpenses)],
      ['Laba Kotor (Omzet - Pengeluaran)', formatIDR(summary.labaKotor)],
      ['Laba Bersih (Pemasukan Diterima - Pengeluaran)', formatIDR(summary.labaBersih)],
    ],
    theme: 'grid',
    headStyles: { fillColor: [30, 58, 138] },
  });

  const afterSummaryY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 95;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Rincian Transaksi Laundry', 14, afterSummaryY + 10);

  autoTable(doc, {
    startY: afterSummaryY + 14,
    head: [['No. Nota', 'Tanggal', 'Pelanggan', 'Layanan', 'Status', 'Tagihan', 'Diterima']],
    body:
      transactions.length > 0
        ? transactions.map((t) => [
            t.invoice_number,
            t.transaction_day,
            t.customer_name,
            t.service_name,
            t.payment_status,
            formatIDR(t.total_amount),
            formatIDR(t.paid_amount),
          ])
        : [['-', '-', 'Belum ada transaksi pada periode ini', '-', '-', '-', '-']],
    theme: 'striped',
    styles: { fontSize: 8 },
    headStyles: { fillColor: [15, 23, 42] },
  });

  const afterTxY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 160;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Rincian Pengeluaran Operasional', 14, afterTxY + 10);

  autoTable(doc, {
    startY: afterTxY + 14,
    head: [['Tanggal', 'Kebutuhan', 'Kategori', 'Qty', 'Total Biaya']],
    body:
      expenses.length > 0
        ? expenses.map((e) => [
            e.expense_date,
            e.item_name,
            e.category_name,
            `${e.quantity} ${e.unit}`,
            formatIDR(e.total_cost),
          ])
        : [['-', 'Belum ada pengeluaran pada periode ini', '-', '-', '-']],
    theme: 'striped',
    styles: { fontSize: 8 },
    headStyles: { fillColor: [51, 65, 85] },
  });

  const safeFile = periodLabel.replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`Laporan-Keuangan-${safeFile}.pdf`);
}
