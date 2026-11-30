export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Elsir Laundry Management System API',
    version: '2.0.0',
    description:
      'REST API lengkap berbasis PostgreSQL + Drizzle ORM + JWT & Firebase Auth untuk manajemen kasir laundry, pembayaran DP/pelunasan, pengeluaran, stok perlengkapan, laporan keuangan berbasis kas, dan notifikasi operasional (Asia/Jakarta, IDR).',
  },
  servers: [{ url: '/api', description: 'Main API Server' }],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT / Firebase ID Token',
      },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    '/auth/status': { get: { tags: ['Auth'], summary: 'Cek status autentikasi & setup awal' } },
    '/auth/register': { post: { tags: ['Auth'], summary: 'Registrasi akun Owner/Admin/Kasir' } },
    '/auth/login': { post: { tags: ['Auth'], summary: 'Login email/username & password (JWT + Cookie)' } },
    '/auth/firebase': { post: { tags: ['Auth'], summary: 'Login Google via Firebase ID Token' } },
    '/auth/refresh': { post: { tags: ['Auth'], summary: 'Rotasi JWT refresh token' } },
    '/auth/logout': { post: { tags: ['Auth'], summary: 'Logout & cabut refresh token' } },
    '/dashboard': { get: { tags: ['Dashboard'], summary: 'Ringkasan metrik operasional hari ini' } },
    '/transactions': {
      get: { tags: ['Transactions'], summary: 'Daftar transaksi laundry dengan filter tanggal/status' },
      post: { tags: ['Transactions'], summary: 'Buat transaksi laundry (single/multi-item & DP)' },
    },
    '/transactions/{id}': {
      get: { tags: ['Transactions'], summary: 'Detail transaksi beserta items & riwayat pembayaran' },
      put: { tags: ['Transactions'], summary: 'Update transaksi laundry' },
      delete: { tags: ['Transactions'], summary: 'Hapus transaksi laundry' },
    },
    '/transactions/{id}/status': {
      patch: { tags: ['Transactions'], summary: 'Update status pengerjaan cucian' },
    },
    '/transactions/{id}/payment': {
      patch: { tags: ['Payments'], summary: 'Update pembayaran DP atau pelunasan' },
      post: { tags: ['Payments'], summary: 'Catat cicilan / pelunasan baru ke tabel Payments' },
    },
    '/payments': {
      get: { tags: ['Payments'], summary: 'Riwayat seluruh pembayaran masuk' },
      post: { tags: ['Payments'], summary: 'Catat pembayaran baru' },
    },
    '/expenses': {
      get: { tags: ['Expenses'], summary: 'Daftar pengeluaran operasional' },
      post: { tags: ['Expenses'], summary: 'Catat pengeluaran baru (hitung otomatis & opsional stok masuk)' },
    },
    '/expenses/{id}': {
      get: { tags: ['Expenses'], summary: 'Detail pengeluaran' },
      put: { tags: ['Expenses'], summary: 'Edit pengeluaran' },
      delete: { tags: ['Expenses'], summary: 'Hapus pengeluaran' },
    },
    '/expense-categories': {
      get: { tags: ['Expense Categories'], summary: 'Daftar kategori pengeluaran' },
      post: { tags: ['Expense Categories'], summary: 'Tambah kategori pengeluaran' },
    },
    '/expense-categories/{id}': {
      put: { tags: ['Expense Categories'], summary: 'Edit kategori pengeluaran' },
      delete: { tags: ['Expense Categories'], summary: 'Hapus/nonaktifkan kategori pengeluaran' },
    },
    '/inventory': {
      get: { tags: ['Inventory'], summary: 'Daftar stok barang & riwayat mutasi terbaru' },
      post: { tags: ['Inventory'], summary: 'Tambah item stok baru' },
    },
    '/inventory/low-stock': { get: { tags: ['Inventory'], summary: 'Daftar barang dengan stok <= batas minimum' } },
    '/inventory/movements': { get: { tags: ['Inventory'], summary: 'Riwayat mutasi stok IN/OUT/ADJUSTMENT' } },
    '/inventory/stock-in': { post: { tags: ['Inventory'], summary: 'Catat barang masuk (+)' } },
    '/inventory/stock-out': { post: { tags: ['Inventory'], summary: 'Catat barang keluar (-)' } },
    '/inventory/{id}': {
      get: { tags: ['Inventory'], summary: 'Detail barang & riwayat mutasinya' },
      put: { tags: ['Inventory'], summary: 'Update info barang' },
      delete: { tags: ['Inventory'], summary: 'Hapus barang' },
    },
    '/reports/dashboard': { get: { tags: ['Reports'], summary: 'Laporan dashboard' } },
    '/reports/daily': { get: { tags: ['Reports'], summary: 'Laporan keuangan harian' } },
    '/reports/weekly': { get: { tags: ['Reports'], summary: 'Laporan keuangan mingguan' } },
    '/reports/monthly': { get: { tags: ['Reports'], summary: 'Laporan keuangan bulanan' } },
    '/reports/yearly': { get: { tags: ['Reports'], summary: 'Laporan keuangan tahunan' } },
    '/reports/income': { get: { tags: ['Reports'], summary: 'Laporan pemasukan kas & omzet' } },
    '/reports/expenses': { get: { tags: ['Reports'], summary: 'Laporan pengeluaran per kategori' } },
    '/reports/profit': { get: { tags: ['Reports'], summary: 'Laporan laba kotor & laba bersih berbasis kas' } },
    '/customers': {
      get: { tags: ['Customers'], summary: 'Daftar pelanggan beserta ringkasan transaksi & piutang' },
      post: { tags: ['Customers'], summary: 'Tambah pelanggan baru' },
    },
    '/customers/{id}': {
      get: { tags: ['Customers'], summary: 'Detail pelanggan & ringkasan piutang' },
      put: { tags: ['Customers'], summary: 'Update pelanggan' },
      delete: { tags: ['Customers'], summary: 'Hapus pelanggan' },
    },
    '/customers/{id}/transactions': {
      get: { tags: ['Customers'], summary: 'Riwayat transaksi pelanggan' },
    },
    '/services': {
      get: { tags: ['Services'], summary: 'Daftar layanan laundry' },
      post: { tags: ['Services'], summary: 'Tambah layanan baru' },
    },
    '/services/{id}': {
      put: { tags: ['Services'], summary: 'Edit layanan laundry' },
      delete: { tags: ['Services'], summary: 'Hapus layanan laundry' },
    },
    '/settings': {
      get: { tags: ['Settings'], summary: 'Ambil pengaturan bisnis' },
      put: { tags: ['Settings'], summary: 'Update pengaturan bisnis (Owner/Admin)' },
    },
    '/notifications': {
      get: { tags: ['Notifications'], summary: 'Daftar notifikasi sistem' },
    },
    '/notifications/{id}/read': {
      patch: { tags: ['Notifications'], summary: 'Tandai notifikasi sudah dibaca' },
    },
    '/notifications/read-all': {
      patch: { tags: ['Notifications'], summary: 'Tandai semua notifikasi sudah dibaca' },
    },
  },
};
