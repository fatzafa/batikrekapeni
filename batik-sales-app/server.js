const express = require('express');
const ExcelJS  = require('exceljs');
const path     = require('path');
const fs       = require('fs');

const app  = express();
const PORT = 3000;

// ─── Middleware ───────────────────────────────────────────────────────────────
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ─── Path & Direktori ─────────────────────────────────────────────────────────
const DATA_DIR   = path.join(__dirname, 'data');
const EXCEL_FILE = path.join(DATA_DIR, 'penjualan.xlsx');

// Pastikan folder data dan public/assets ada
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(path.join(__dirname, 'public', 'assets'))) {
  fs.mkdirSync(path.join(__dirname, 'public', 'assets'), { recursive: true });
}

// ─── In-Memory Store ──────────────────────────────────────────────────────────
let transactions = [];
let nextId       = 1;

// ─── Daftar Produk ────────────────────────────────────────────────────────────
// Untuk menambah produk baru, cukup tambahkan objek baru di sini.
// Format: { name: "Nama Produk", price: HARGA_ANGKA }
// Server akan otomatis mengirim daftar ini ke frontend via /api/products
const PRODUCTS = [
  { name: "Batik Mega Mendung",  price: 120000 },
  { name: "Batik Parang",        price: 150000 },
  { name: "Batik Kawung",        price: 135000 },
  { name: "Batik Sekar Jagad",   price: 175000 },
  { name: "Batik Truntum",       price: 165000 },
  { name: "Batik Sido Mukti",    price: 190000 }
];

// ─── Route: GET /api/products ─────────────────────────────────────────────────
// Mengirim daftar produk sebagai array ke frontend
app.get('/api/products', (req, res) => {
  res.json(PRODUCTS);
});

// ─── Route: GET /api/transactions ────────────────────────────────────────────
app.get('/api/transactions', (req, res) => {
  const { search } = req.query;
  let result = [...transactions].reverse(); // terbaru di atas

  if (search && search.trim()) {
    const q = search.toLowerCase().trim();
    result = result.filter(t =>
      t.nama.toLowerCase().includes(q) ||
      t.produk.toLowerCase().includes(q) ||
      t.tanggal.toLowerCase().includes(q)
    );
  }

  const totalOmzet = transactions.reduce((s, t) => s + t.harga, 0);
  res.json({
    transactions:   result,
    totalTransaksi: transactions.length,
    totalOmzet
  });
});

// ─── Route: POST /api/transactions ───────────────────────────────────────────
app.post('/api/transactions', async (req, res) => {
  const { nama, produk } = req.body;

  if (!nama || !nama.trim()) {
    return res.status(400).json({ error: 'Nama pembeli tidak boleh kosong' });
  }

  // Cari produk dari array PRODUCTS
  const found = PRODUCTS.find(p => p.name === produk);
  if (!found) {
    return res.status(400).json({ error: 'Produk tidak valid' });
  }

  const harga   = found.price;
  const now     = new Date();
  const tanggal = now.toLocaleDateString('id-ID', {
    weekday: 'long', year: 'numeric',
    month: 'long', day: 'numeric',
    hour: '2-digit', minute: '2-digit'
  });

  const transaction = {
    id:      nextId++,
    nama:    nama.trim(),
    produk,
    harga,
    tanggal
  };

  transactions.push(transaction);

  try {
    await appendToExcel(transaction);
    res.json({ success: true, transaction });
  } catch (err) {
    console.error('Error menulis Excel:', err);
    res.status(500).json({ error: 'Gagal menyimpan ke Excel' });
  }
});

// ─── Route: GET /api/export ───────────────────────────────────────────────────
app.get('/api/export', async (req, res) => {
  if (!fs.existsSync(EXCEL_FILE)) {
    return res.status(404).json({ error: 'Belum ada data untuk diekspor' });
  }

  res.setHeader('Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition',
    `attachment; filename="penjualan-batik-${Date.now()}.xlsx"`);

  const fileStream = fs.createReadStream(EXCEL_FILE);
  fileStream.pipe(res);
});

// ─── Excel: Init / Load ───────────────────────────────────────────────────────
async function initExcel() {
  const workbook = new ExcelJS.Workbook();

  if (fs.existsSync(EXCEL_FILE)) {
    try {
      await workbook.xlsx.readFile(EXCEL_FILE);
      const sheet = workbook.getWorksheet('Penjualan');
      if (sheet) {
        sheet.eachRow((row, rowNumber) => {
          if (rowNumber === 1) return;
          const id     = row.getCell(1).value;
          const nama   = row.getCell(2).value;
          const produk = row.getCell(3).value;
          const harga  = row.getCell(4).value;
          const tgl    = row.getCell(5).value;
          if (id && nama) {
            transactions.push({ id, nama, produk, harga, tanggal: tgl });
            if (id >= nextId) nextId = id + 1;
          }
        });
        console.log(`✅ Loaded ${transactions.length} transaksi dari Excel`);
      }
    } catch (e) {
      console.log('⚠️  Gagal membaca Excel, membuat file baru...');
      await createFreshExcel();
    }
  } else {
    await createFreshExcel();
  }
}

async function createFreshExcel() {
  const workbook  = new ExcelJS.Workbook();
  workbook.creator = 'Batik Sales App';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Penjualan', {
    pageSetup: { paperSize: 9, orientation: 'landscape' }
  });

  sheet.columns = [
    { header: 'No',           key: 'id',      width: 6  },
    { header: 'Nama Pembeli', key: 'nama',    width: 25 },
    { header: 'Produk',       key: 'produk',  width: 25 },
    { header: 'Harga (Rp)',   key: 'harga',   width: 18 },
    { header: 'Tanggal',      key: 'tanggal', width: 28 }
  ];

  styleHeaderRow(sheet);
  await workbook.xlsx.writeFile(EXCEL_FILE);
  console.log('✅ File Excel baru dibuat:', EXCEL_FILE);
}

// ─── Excel: Append Row ────────────────────────────────────────────────────────
async function appendToExcel(transaction) {
  const workbook = new ExcelJS.Workbook();

  if (fs.existsSync(EXCEL_FILE)) {
    await workbook.xlsx.readFile(EXCEL_FILE);
  }

  let sheet = workbook.getWorksheet('Penjualan');
  if (!sheet) {
    sheet = workbook.addWorksheet('Penjualan');
    sheet.columns = [
      { header: 'No',           key: 'id',      width: 6  },
      { header: 'Nama Pembeli', key: 'nama',    width: 25 },
      { header: 'Produk',       key: 'produk',  width: 25 },
      { header: 'Harga (Rp)',   key: 'harga',   width: 18 },
      { header: 'Tanggal',      key: 'tanggal', width: 28 }
    ];
    styleHeaderRow(sheet);
  }

  const isEven = transaction.id % 2 === 0;
  const rowBg  = isEven ? 'FF16213E' : 'FF0F3460';

  const row = sheet.addRow({
    id:      transaction.id,
    nama:    transaction.nama,
    produk:  transaction.produk,
    harga:   transaction.harga,
    tanggal: transaction.tanggal
  });

  row.height = 22;
  row.eachCell((cell, colNum) => {
    cell.fill      = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowBg } };
    cell.font      = { color: { argb: 'FFE2E8F0' }, size: 11, name: 'Calibri' };
    cell.alignment = { vertical: 'middle', horizontal: colNum === 4 ? 'right' : 'left' };
    cell.border    = { bottom: { style: 'thin', color: { argb: 'FF1A1A2E' } } };
    if (colNum === 4) cell.numFmt = '#,##0';
  });

  await workbook.xlsx.writeFile(EXCEL_FILE);
}

function styleHeaderRow(sheet) {
  const headerRow = sheet.getRow(1);
  headerRow.height = 28;
  headerRow.eachCell(cell => {
    cell.fill      = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1A1A2E' } };
    cell.font      = { bold: true, color: { argb: 'FFE94560' }, size: 12, name: 'Calibri' };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border    = { bottom: { style: 'medium', color: { argb: 'FFE94560' } } };
  });
}

// ─── Start Server ─────────────────────────────────────────────────────────────
initExcel().then(() => {
  app.listen(PORT, () => {
    console.log('');
    console.log('╔════════════════════════════════════════╗');
    console.log('║   🎨 Rekap Penjualan Batik v2.0        ║');
    console.log(`║   → http://localhost:${PORT}              ║`);
    console.log('╚════════════════════════════════════════╝');
    console.log('');
  });
}).catch(err => {
  console.error('Gagal inisialisasi:', err);
  process.exit(1);
});
