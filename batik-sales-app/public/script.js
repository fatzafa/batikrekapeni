// ════════════════════════════════════════════════════════════════════
//  script.js — Rekap Penjualan Batik v2.0
//  Fitur utama:
//   • Sistem produk dinamis dari array (tidak hardcode di HTML)
//   • Sistem logo otomatis (coba load logo.png, fallback ke icon)
//   • Dark mode modern dengan animasi halus
// ════════════════════════════════════════════════════════════════════

// ─── State Aplikasi ──────────────────────────────────────────────────────────
// products = array produk yang diterima dari server (sync dengan server.js)
let products       = [];
let currentSearch  = '';
let clockInterval  = null;
let searchTimeout  = null;

// ─── Init: Jalankan saat DOM siap ────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  initLogo();          // Cek dan tampilkan logo jika ada
  loadProducts();      // Ambil daftar produk dari server
  loadTransactions();  // Muat riwayat transaksi
  startClock();        // Mulai jam realtime
});

// ════════════════════════════════════════════════════════════════════
//  SISTEM LOGO
//  Mencoba memuat public/assets/logo.png.
//  Jika berhasil → tampilkan <img>.
//  Jika gagal   → tampilkan emoji icon default (tidak error).
// ════════════════════════════════════════════════════════════════════
function initLogo() {
  const imgEl     = document.getElementById('brand-logo-img');
  const defaultEl = document.getElementById('brand-icon-default');

  if (!imgEl) return;

  // Coba load logo.png — onload / onerror menentukan tampilan
  imgEl.onload = () => {
    // Logo berhasil dimuat → tampilkan, sembunyikan placeholder
    imgEl.style.display    = 'block';
    defaultEl.style.display = 'none';
  };

  imgEl.onerror = () => {
    // Logo tidak ada / gagal → tetap tampilkan placeholder, tanpa error
    imgEl.style.display    = 'none';
    defaultEl.style.display = 'flex';
  };

  // Trigger load (src sudah di-set di HTML, ini memastikan event terpicu)
  if (imgEl.complete && imgEl.naturalWidth > 0) {
    imgEl.onload();
  }
}

// ════════════════════════════════════════════════════════════════════
//  SISTEM PRODUK DINAMIS
//  Produk didefinisikan di server.js sebagai array:
//    [{ name: "...", price: 120000 }, ...]
//  Script ini mengambilnya via /api/products dan membangun dropdown
//  secara programatik — tidak ada produk yang hardcode di HTML.
// ════════════════════════════════════════════════════════════════════
async function loadProducts() {
  try {
    const res = await fetch('/api/products');

    // Simpan ke variable global products (array of objects)
    products = await res.json();

    buildProductDropdown();

    // Tampilkan jumlah produk di stat card
    document.getElementById('stat-produk').textContent = products.length;

  } catch (err) {
    showToast('❌ Gagal memuat produk', 'error');
    // Tampilkan pesan error di dropdown jika gagal
    const select = document.getElementById('produk');
    select.innerHTML = '<option value="">— Gagal memuat produk —</option>';
  }
}

// Membangun <option> di dropdown dari array products
// Jika Anda menambah/mengubah produk di server.js, fungsi ini otomatis menyesuaikan
function buildProductDropdown() {
  const select = document.getElementById('produk');

  // Kosongkan dropdown lalu tambah placeholder
  select.innerHTML = '<option value="">— Pilih Produk —</option>';

  // Loop array products dan buat setiap <option>
  products.forEach(product => {
    const opt       = document.createElement('option');
    opt.value       = product.name;                                     // value = nama produk
    opt.textContent = `${product.name}  —  ${formatRupiah(product.price)}`; // label = nama + harga
    opt.dataset.price = product.price;                                  // simpan harga di data attribute
    select.appendChild(opt);
  });

  // Pasang listener: update tampilan harga saat produk dipilih
  select.addEventListener('change', onProductChange);
}

// Dipanggil setiap kali pengguna memilih produk dari dropdown
function onProductChange() {
  const select   = document.getElementById('produk');
  const priceEl  = document.getElementById('price-display');
  const selected = select.value;

  if (selected) {
    // Cari harga dari array products berdasarkan nama
    const found = products.find(p => p.name === selected);
    if (found) {
      // Tampilkan harga dengan animasi
      priceEl.innerHTML = `<span class="price-value">${formatRupiah(found.price)}</span>`;
      priceEl.classList.add('price-active');
    }
  } else {
    // Kembali ke placeholder jika tidak ada yang dipilih
    priceEl.innerHTML = '<span class="price-placeholder">Pilih produk untuk melihat harga</span>';
    priceEl.classList.remove('price-active');
  }
}

// ════════════════════════════════════════════════════════════════════
//  TRANSAKSI
// ════════════════════════════════════════════════════════════════════

// Simpan transaksi baru ke server
async function saveTransaction() {
  const nama   = document.getElementById('nama').value.trim();
  const produk = document.getElementById('produk').value;

  // Validasi input
  if (!nama) {
    shakeInput('nama');
    showToast('⚠️ Nama pembeli wajib diisi!', 'error');
    document.getElementById('nama').focus();
    return;
  }
  if (!produk) {
    shakeInput('produk');
    showToast('⚠️ Pilih produk terlebih dahulu!', 'error');
    return;
  }

  setLoading(true);

  try {
    const res  = await fetch('/api/transactions', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ nama, produk })
    });

    const data = await res.json();

    if (!res.ok) throw new Error(data.error || 'Terjadi kesalahan');

    // Reset form setelah berhasil
    document.getElementById('nama').value   = '';
    document.getElementById('produk').value = '';
    document.getElementById('price-display').innerHTML =
      '<span class="price-placeholder">Pilih produk untuk melihat harga</span>';
    document.getElementById('price-display').classList.remove('price-active');

    await loadTransactions();
    showToast('✅ Transaksi berhasil disimpan!', 'success');

  } catch (err) {
    showToast('❌ ' + (err.message || 'Gagal menyimpan'), 'error');
  } finally {
    setLoading(false);
  }
}

// Muat dan tampilkan daftar transaksi
async function loadTransactions() {
  try {
    const params = currentSearch
      ? `?search=${encodeURIComponent(currentSearch)}`
      : '';
    const res  = await fetch('/api/transactions' + params);
    const data = await res.json();

    renderTable(data.transactions);
    updateStats(data.totalTransaksi, data.totalOmzet);

  } catch (err) {
    console.error('Error loading transactions:', err);
  }
}

// Pencarian dengan debounce 300ms agar tidak spam request
function searchTransactions(value) {
  currentSearch = value;
  clearTimeout(searchTimeout);
  searchTimeout = setTimeout(loadTransactions, 300);
}

// Export ke Excel
function exportExcel() {
  const btn  = document.querySelector('.btn-export');
  const orig = btn.innerHTML;

  btn.innerHTML      = '<div class="spinner" style="width:13px;height:13px;border-width:2px"></div> Mengunduh...';
  btn.style.pointerEvents = 'none';

  const link    = document.createElement('a');
  link.href     = '/api/export';
  link.download = 'penjualan-batik.xlsx';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  setTimeout(() => {
    btn.innerHTML           = orig;
    btn.style.pointerEvents = '';
    showToast('📊 File Excel berhasil diunduh!', 'success');
  }, 1500);
}

// ════════════════════════════════════════════════════════════════════
//  RENDER & UI
// ════════════════════════════════════════════════════════════════════

// Render baris-baris tabel dari array transaksi
function renderTable(trxList) {
  const tbody = document.getElementById('table-body');

  if (!trxList || trxList.length === 0) {
    tbody.innerHTML = `
      <tr class="empty-row">
        <td colspan="5">
          <div class="empty-state">
            <div class="empty-icon">${currentSearch ? '🔍' : '🎨'}</div>
            <div class="empty-text">${currentSearch ? 'Tidak ada hasil pencarian' : 'Belum ada transaksi'}</div>
            <div class="empty-sub">${currentSearch ? 'Coba kata kunci lain' : 'Tambahkan transaksi pertama Anda'}</div>
          </div>
        </td>
      </tr>`;
    return;
  }

  tbody.innerHTML = trxList.map((t, idx) => `
    <tr class="data-row ${idx === 0 && !currentSearch ? 'row-new' : ''}">
      <td class="td-id">#${String(t.id).padStart(3, '0')}</td>
      <td class="td-nama">
        <div class="nama-wrap">
          <div class="nama-avatar">${escapeHtml(t.nama.charAt(0).toUpperCase())}</div>
          ${escapeHtml(t.nama)}
        </div>
      </td>
      <td><span class="produk-badge">${escapeHtml(t.produk)}</span></td>
      <td class="td-harga">${formatRupiah(t.harga)}</td>
      <td class="td-tgl">${escapeHtml(t.tanggal)}</td>
    </tr>
  `).join('');
}

// Update nilai di stat cards dan header
function updateStats(totalTrx, totalOmzet) {
  animateNumber('stat-trx', totalTrx);
  document.getElementById('stat-omzet').textContent      = formatRupiah(totalOmzet);
  document.getElementById('header-total-trx').textContent = totalTrx;
  document.getElementById('header-omzet').textContent     = formatRupiah(totalOmzet);
}

// ════════════════════════════════════════════════════════════════════
//  JAM REALTIME
// ════════════════════════════════════════════════════════════════════
function startClock() {
  const el     = document.getElementById('datetime-display');
  const update = () => {
    const now = new Date();
    el.textContent = now.toLocaleDateString('id-ID', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
    }) + ' — ' + now.toLocaleTimeString('id-ID');
  };
  update();
  clockInterval = setInterval(update, 1000);
}

// ════════════════════════════════════════════════════════════════════
//  HELPERS / UTILITIES
// ════════════════════════════════════════════════════════════════════

// Format angka menjadi format Rupiah Indonesia
function formatRupiah(num) {
  return 'Rp ' + Number(num).toLocaleString('id-ID');
}

// Escape HTML untuk mencegah XSS
function escapeHtml(str) {
  const d   = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}

// Tampilkan/sembunyikan loading state di tombol submit
function setLoading(on) {
  const btn     = document.getElementById('btn-submit');
  const btnText = btn.querySelector('.btn-text');
  const loader  = btn.querySelector('.btn-loader');
  btn.disabled          = on;
  btnText.style.display = on ? 'none' : 'flex';
  loader.style.display  = on ? 'flex' : 'none';
}

// Animasi shake pada input yang validasinya gagal
function shakeInput(id) {
  const el = document.getElementById(id);
  el.style.animation = 'none';
  void el.getBoundingClientRect(); // force reflow
  el.style.animation = 'inputShake 0.4s ease';
  el.addEventListener('animationend', () => (el.style.animation = ''), { once: true });
}

// Toast notification
let toastTimer = null;
function showToast(msg, type = 'success') {
  const toast  = document.getElementById('toast');
  const msgEl  = document.getElementById('toast-msg');
  const iconEl = document.getElementById('toast-icon');

  // Ikon berdasarkan tipe pesan
  const icons = { success: '✅', error: '❌', warning: '⚠️' };
  iconEl.textContent = icons[type] || '💬';
  msgEl.textContent  = msg;
  toast.className    = `toast ${type}`;

  clearTimeout(toastTimer);
  toast.classList.add('show');
  toastTimer = setTimeout(() => toast.classList.remove('show'), 3200);
}

// Animasi angka naik/turun (counter effect)
function animateNumber(id, target) {
  const el   = document.getElementById(id);
  const curr = parseInt(el.textContent.replace(/\D/g, '') || '0');
  if (curr === target) return;

  const diff   = target - curr;
  const steps  = 20;
  const stepV  = diff / steps;
  let current  = curr;
  let step     = 0;

  const iv = setInterval(() => {
    current += stepV;
    step++;
    el.textContent = Math.round(current);
    if (step >= steps) {
      el.textContent = target;
      clearInterval(iv);
    }
  }, 30);
}

// ─── Enter key → simpan transaksi ────────────────────────────────────────────
document.addEventListener('keydown', e => {
  if (
    e.key === 'Enter' &&
    (document.activeElement.id === 'nama' ||
     document.activeElement.id === 'produk')
  ) {
    saveTransaction();
  }
});
