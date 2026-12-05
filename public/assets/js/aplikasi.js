// aplikasi.js — peningkatan progresif untuk aplikasi pendataan Serum78 (modul ES, tanpa dependensi).
// Semua fitur inti tetap berfungsi tanpa JavaScript; skrip ini hanya menambah kenyamanan:
//  - tombol "Ambil lokasi GPS" pada form lahan
//  - pola tanam disaring menurut komoditas + pratinjau kebutuhan (titik tanam, bibit, benih, pupuk)
//  - pratinjau produktivitas pada form panen
//  - konfirmasi tambahan untuk form berbahaya (data-konfirmasi)
//  - pendataan petani: isian bersyarat, kabupaten disaring menurut provinsi, tombol "Pakai lokasi saya"
//  - pengamatan OPT: jenis OPT terisi otomatis bila nama cocok dengan daftar saran (/data/opt.json)
import { populasiPerM2, rentang, dosisKeKgHa, parseAngka, koreksiKadarAir, fmt, fmtRentang, fmtRentangJumlah } from './agro.js?v=bd4a9823a3';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Angka gaya Indonesia dari isian (boleh "Rp", spasi). NaN bila kosong/tidak sah. */
function angkaIsian(el) {
  if (!el) return NaN;
  const s = String(el.value || '').replace(/[\s ]/g, '').replace(/^rp\.?/i, '');
  if (!s || !/^[-+]?[0-9.,]+$/.test(s)) return NaN;
  return parseAngka(s);
}

/** Luas dalam m² dari pasangan input + select satuan (option[data-m2]). */
function luasM2(input) {
  const n = angkaIsian(input);
  if (!Number.isFinite(n)) return NaN;
  const sel = input && input.form ? input.form.elements[input.name + '_satuan'] : null;
  const opt = sel && sel.selectedOptions ? sel.selectedOptions[0] : null;
  const f = opt && opt.dataset.m2 ? Number(opt.dataset.m2) : 1;
  return n * (Number.isFinite(f) && f > 0 ? f : 1);
}

const cache = new Map();
function ambilJson(url) {
  if (!cache.has(url)) cache.set(url, fetch(url, { credentials: 'same-origin', headers: { Accept: 'application/json' } }).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }));
  return cache.get(url);
}

// ---------------------------------------------------------------- konfirmasi
function initKonfirmasi() {
  for (const f of $$('form[data-konfirmasi]')) {
    f.addEventListener('submit', (e) => {
      if (!window.confirm(f.dataset.konfirmasi)) e.preventDefault();
    });
  }
}

// ---------------------------------------------------------------- GPS
function initGps() {
  const kotak = $('[data-gps]');
  if (!kotak || !('geolocation' in navigator)) return;
  kotak.hidden = false;
  const tombol = $('[data-gps-tombol]', kotak);
  const status = $('[data-gps-status]', kotak);
  const form = kotak.closest('form');
  tombol.addEventListener('click', () => {
    tombol.disabled = true;
    status.textContent = 'Mencari lokasi… pastikan GPS aktif dan izinkan akses lokasi.';
    navigator.geolocation.getCurrentPosition((pos) => {
      const { latitude, longitude, altitude, accuracy } = pos.coords;
      form.elements.lat.value = latitude.toFixed(6);
      form.elements.lng.value = longitude.toFixed(6);
      if (altitude !== null && Number.isFinite(altitude) && form.elements.ketinggian_mdpl && !form.elements.ketinggian_mdpl.value) {
        form.elements.ketinggian_mdpl.value = String(Math.round(altitude));
      }
      status.textContent = `Lokasi terisi (akurasi ±${Math.round(accuracy)} m). Periksa lalu simpan.`;
      tombol.disabled = false;
    }, (err) => {
      const pesan = { 1: 'Akses lokasi ditolak. Izinkan lokasi untuk situs ini di pengaturan peramban.', 2: 'Lokasi tidak tersedia. Coba di tempat terbuka.', 3: 'Waktu habis mencari lokasi. Coba lagi.' };
      status.textContent = pesan[err.code] || 'Lokasi gagal diambil.';
      tombol.disabled = false;
    }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  });
}

// ---------------------------------------------------------------- musim tanam
function polaDariJarak(teks) {
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(?:x|×|\*)\s*(\d+(?:[.,]\d+)?)\s*(cm|m)?\s*$/i.exec(String(teks || ''));
  if (!m) return null;
  const a = Number(m[1].replace(',', '.'));
  const b = Number(m[2].replace(',', '.'));
  if (!(a > 0 && b > 0)) return null;
  const meter = (m[3] || '').toLowerCase() === 'm';
  return { id: 'jarak-bebas', nama: `${m[1]} × ${m[2]} ${meter ? 'm' : 'cm'}`, tipe: 'persegi', ...(meter ? { jarak_m: [a, b] } : { jarak_cm: [a, b] }) };
}

function tambahHari(iso, hari) {
  const t = Date.parse(iso + 'T00:00:00Z');
  if (!Number.isFinite(t)) return null;
  return new Date(t + Math.round(hari) * 86400000);
}

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const tgl = (d) => `${d.getUTCDate()} ${BULAN[d.getUTCMonth()]} ${d.getUTCFullYear()}`;

async function initMusim() {
  const form = $('form[data-form-musim]');
  if (!form) return;
  const selK = form.elements.komoditas;
  const selPola = form.elements.pola_tanam;
  const lain = $('[data-komoditas-lain]', form);
  const kotak = $('[data-pratinjau-musim]', form);

  // Simpan semua optgroup pola; tampilkan hanya milik komoditas terpilih.
  const grupPola = selPola ? $$('optgroup', selPola).map((g) => g.cloneNode(true)) : [];
  const opsiAkhir = selPola ? $$(':scope > option', selPola).filter((o) => o.value === 'lainnya') : [];
  function saringPola() {
    if (!selPola) return;
    const nilai = selPola.value;
    $$('optgroup', selPola).forEach((g) => g.remove());
    opsiAkhir.forEach((o) => o.remove());
    const g = grupPola.find((x) => x.dataset.grup === selK.value);
    if (g) selPola.appendChild(g.cloneNode(true));
    opsiAkhir.forEach((o) => selPola.appendChild(o));
    const ada = $$('option', selPola).some((o) => o.value === nilai);
    selPola.value = ada ? nilai : '';
  }
  function aturLain() {
    if (!lain) return;
    const input = $('input', lain);
    lain.hidden = selK.value !== 'lainnya' && !(input && input.value);
  }

  let daftar = [];
  let pupuk = {};
  try {
    daftar = await ambilJson('/data/komoditas.json');
    try { pupuk = Object.fromEntries((await ambilJson('/data/pupuk.json')).map((p) => [p.slug, p])); } catch { /* opsional */ }
  } catch { daftar = []; }
  const bySlug = Object.fromEntries((daftar || []).map((k) => [k.slug, k]));

  function render() {
    if (!kotak) return;
    const k = bySlug[selK.value];
    const luas = luasM2(form.elements.luas_tanam_m2);
    if (!k || !Number.isFinite(luas) || !(luas > 0)) { kotak.hidden = true; kotak.innerHTML = ''; return; }
    let pola = (k.pola_tanam || []).find((p) => p.id === (selPola && selPola.value));
    let asal = 'pola yang dipilih';
    if (!pola && form.elements.jarak_tanam) { const p = polaDariJarak(form.elements.jarak_tanam.value); if (p) { pola = p; asal = 'jarak tanam yang ditulis'; } }
    if (!pola) { pola = (k.pola_tanam || []).find((p) => p.default) || (k.pola_tanam || [])[0]; asal = 'pola acuan'; }
    if (!pola) { kotak.hidden = true; return; }
    const pm = Number.isFinite(pola.populasi_m2) && pola.populasi_m2 > 0 ? pola.populasi_m2 : populasiPerM2(pola);
    if (!(pm > 0)) { kotak.hidden = true; return; }
    const titik = pm * luas;
    const isi = rentang(pola.isi_per_lubang);
    const satuanTitik = pola.satuan_tanam || (k.tipe_tanaman === 'tahunan' ? 'pohon' : 'tanaman');
    const bahan = (k.benih && k.benih.bahan_tanam) || 'bibit';
    const kb = rentang(k.benih && k.benih.kebutuhan_kg_ha);
    const baris = [];
    baris.push(`<li><strong>${fmtRentangJumlah([titik, titik])}</strong> ${escHtml(satuanTitik)} (${fmt(pm, pm < 1 ? 3 : 2)}/m²)</li>`);
    if (isi) baris.push(`<li><strong>${fmtRentangJumlah([titik * isi[0], titik * isi[1]])}</strong> ${escHtml(bahan)}</li>`);
    if (kb) baris.push(`<li><strong>${fmtRentang([kb[0] * luas / 10000, kb[1] * luas / 10000])}</strong> kg benih</li>`);
    const popHa = pm * 10000;
    for (const e of (k.pupuk && k.pupuk.anorganik) || []) {
      const kgHa = dosisKeKgHa(e, popHa);
      if (!kgHa) continue;
      const nama = (pupuk[e.pupuk] && pupuk[e.pupuk].nama) || e.nama || e.pupuk;
      baris.push(`<li>${escHtml(nama)}: <strong>${fmtRentang([kgHa[0] * luas / 10000, kgHa[1] * luas / 10000])}</strong> kg</li>`);
    }
    const h = rentang(k.hasil && k.hasil.potensi);
    if (h && String(k.hasil.satuan || 't/ha').toLowerCase() === 't/ha') baris.push(`<li>Potensi hasil <strong>${fmtRentang([h[0] * luas / 10, h[1] * luas / 10], 0)}</strong> kg ${escHtml(k.hasil.bentuk || '')}</li>`);
    let panen = '';
    const um = k.umur_panen;
    if (um && Number.isFinite(Number(um.min))) {
      const dariSemai = /semai|hss/i.test(um.keterangan || '');
      const dasar = dariSemai ? form.elements.tanggal_semai.value : form.elements.tanggal_tanam.value;
      const f = /^minggu/i.test(um.satuan || '') ? 7 : /^bulan/i.test(um.satuan || '') ? 30.44 : 1;
      if (dasar) {
        const a = tambahHari(dasar, Number(um.min) * f);
        const b = tambahHari(dasar, Number(um.max ?? um.min) * f);
        if (a && b) panen = `<p class="small">Perkiraan panen: <strong>${tgl(a)} – ${tgl(b)}</strong> (umur ${fmtRentang([um.min, um.max ?? um.min], 0)} ${escHtml(um.satuan || 'hari')} ${escHtml(um.keterangan || '')}).</p>`;
      }
    }
    kotak.innerHTML = `<p class="pratinjau-judul">Perkiraan kebutuhan untuk ${fmt(luas, 0)} m² — ${escHtml(asal)}: ${escHtml(pola.nama)}</p><ul>${baris.join('')}</ul>${panen}<p class="small muted">Rincian lengkap tampil di halaman musim setelah disimpan.</p>`;
    kotak.hidden = false;
  }

  selK.addEventListener('change', () => { saringPola(); aturLain(); render(); });
  for (const nama of ['pola_tanam', 'luas_tanam_m2', 'luas_tanam_m2_satuan', 'jarak_tanam', 'tanggal_tanam', 'tanggal_semai']) {
    const el = form.elements[nama];
    if (el) { el.addEventListener('input', render); el.addEventListener('change', render); }
  }
  saringPola();
  aturLain();
  render();
}

// ---------------------------------------------------------------- panen
function initPanen() {
  const grid = $('[data-form-panen]');
  if (!grid) return;
  const form = grid.closest('form');
  const kotak = $('[data-pratinjau-panen]', grid);
  const el = (n) => form.elements[n];
  function render() {
    const luas = luasM2(el('luas_panen_m2'));
    const kg = angkaIsian(el('hasil_kg'));
    const ka = angkaIsian(el('kadar_air_persen'));
    const uL = angkaIsian(el('ubinan_luas_m2'));
    const uK = angkaIsian(el('ubinan_kg'));
    const harga = angkaIsian(el('harga_per_kg'));
    const out = [];
    if (luas > 0 && kg >= 0) {
      const p = kg / luas * 10;
      out.push(`Produktivitas <strong>${fmt(p, 2, 2)} t/ha</strong>`);
      if (el('bentuk_hasil').value === 'GKP' && ka >= 0 && ka < 100) out.push(`setara GKG 14% <strong>${fmt(koreksiKadarAir(kg, ka, 14))} kg</strong> (${fmt(koreksiKadarAir(kg, ka, 14) / luas * 10, 2, 2)} t/ha)`);
      if (harga >= 0) out.push(`nilai hasil <strong>Rp${fmt(Math.round(kg * harga), 0)}</strong>`);
    }
    if (uL > 0 && uK >= 0) out.push(`ubinan <strong>${fmt(uK / uL * 10, 2, 2)} t/ha</strong>`);
    kotak.hidden = !out.length;
    kotak.innerHTML = out.length ? `<p>${out.join(' · ')}</p>` : '';
  }
  for (const n of ['luas_panen_m2', 'luas_panen_m2_satuan', 'hasil_kg', 'kadar_air_persen', 'bentuk_hasil', 'ubinan_luas_m2', 'ubinan_kg', 'harga_per_kg']) {
    const x = el(n);
    if (x) { x.addEventListener('input', render); x.addEventListener('change', render); }
  }
  render();
}

// ---------------------------------------------------------------- isian bersyarat (pendataan petani)
// data-bila-nilai="pekerjaan=lainnya" · data-bila-centang="ada_lahan" · data-bila-tidak-centang="l_lokasi_sama".
// Bagian yang disembunyikan juga dinonaktifkan agar tidak ikut dikirim/divalidasi peramban. Tanpa JS
// semua bagian tampil dan server mengabaikan isian yang tidak berlaku.
const SEL_BERSYARAT = '[data-bila-nilai], [data-bila-centang], [data-bila-tidak-centang]';

function initBersyarat() {
  const daftar = [];
  for (const el of $$(SEL_BERSYARAT)) {
    const form = el.closest('form');
    if (!form) continue;
    let nama;
    let uji;
    if (el.dataset.bilaNilai) {
      const i = el.dataset.bilaNilai.indexOf('=');
      nama = el.dataset.bilaNilai.slice(0, i);
      const nilai = el.dataset.bilaNilai.slice(i + 1);
      uji = (k) => k.value === nilai;
    } else if (el.dataset.bilaCentang) {
      nama = el.dataset.bilaCentang;
      uji = (k) => k.checked;
    } else {
      nama = el.dataset.bilaTidakCentang;
      uji = (k) => !k.checked;
    }
    const kontrol = form.elements[nama];
    if (kontrol && kontrol.addEventListener) daftar.push({ el, kontrol, uji });
  }
  if (!daftar.length) return;
  // Urutan dokumen: induk diproses lebih dulu, lalu bagian bersarang di dalamnya.
  const perbarui = () => {
    for (const d of daftar) {
      const induk = d.el.parentElement ? d.el.parentElement.closest(SEL_BERSYARAT) : null;
      const tampil = d.uji(d.kontrol) && !(induk && induk.hidden);
      d.el.hidden = !tampil;
      for (const x of $$('input, select, textarea, button', d.el)) x.disabled = !tampil;
    }
  };
  for (const k of new Set(daftar.map((d) => d.kontrol))) k.addEventListener('change', perbarui);
  perbarui();
}

// ---------------------------------------------------------------- wilayah: kabupaten disaring menurut provinsi
// <select data-wilayah-provinsi="g"> + <select data-wilayah-kabupaten="g"> (optgroup data-grup=slug provinsi).
function initWilayah() {
  for (const selKab of $$('select[data-wilayah-kabupaten]')) {
    const form = selKab.closest('form');
    const grup = selKab.dataset.wilayahKabupaten;
    const selProv = form ? $$('select[data-wilayah-provinsi]', form).find((s) => s.dataset.wilayahProvinsi === grup) : null;
    if (!selProv) continue;
    const semua = $$('optgroup', selKab).map((g) => g.cloneNode(true));
    const lepas = $$(':scope > option', selKab).filter((o) => o.value !== '');
    const saring = () => {
      const nilai = selKab.value;
      const prov = selProv.value;
      $$('optgroup', selKab).forEach((g) => g.remove());
      lepas.forEach((o) => o.remove());
      for (const g of semua) if (!prov || g.dataset.grup === prov) selKab.appendChild(g.cloneNode(true));
      lepas.forEach((o) => selKab.appendChild(o));
      selKab.value = $$('option', selKab).some((o) => o.value === nilai) ? nilai : '';
    };
    selProv.addEventListener('change', saring);
    // Kabupaten dipilih lebih dulu (provinsi kosong) → provinsi mengikuti kelompoknya.
    selKab.addEventListener('change', () => {
      const opt = selKab.selectedOptions ? selKab.selectedOptions[0] : null;
      const g = opt && opt.parentElement && opt.parentElement.tagName === 'OPTGROUP' ? opt.parentElement.dataset.grup : '';
      if (g && selProv.value !== g && $$('option', selProv).some((o) => o.value === g)) {
        selProv.value = g;
        saring();
      }
    });
    saring();
  }
}

// ---------------------------------------------------------------- tombol "Pakai lokasi saya"
function initLokasiSaya() {
  if (!('geolocation' in navigator)) return;
  for (const kotak of $$('[data-lokasi-saya]')) {
    const form = kotak.closest('form');
    const lat = form ? form.elements[kotak.dataset.lat] : null;
    const lng = form ? form.elements[kotak.dataset.lng] : null;
    const tombol = $('[data-lokasi-tombol]', kotak);
    const status = $('[data-lokasi-status]', kotak);
    if (!lat || !lng || !tombol || !status) continue;
    kotak.hidden = false;
    tombol.addEventListener('click', () => {
      tombol.disabled = true;
      status.textContent = 'Mencari lokasi… pastikan GPS aktif dan izinkan akses lokasi.';
      navigator.geolocation.getCurrentPosition((pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        tombol.disabled = false;
        if (latitude < -11.5 || latitude > 6.5 || longitude < 94.5 || longitude > 141.5) {
          status.textContent = 'Lokasi perangkat di luar wilayah Indonesia, koordinat tidak diisi.';
          return;
        }
        lat.value = latitude.toFixed(6);
        lng.value = longitude.toFixed(6);
        status.textContent = `Koordinat terisi (akurasi ±${Math.round(accuracy)} m). Periksa lalu simpan.`;
      }, (err) => {
        const pesan = { 1: 'Akses lokasi ditolak. Izinkan lokasi untuk situs ini di pengaturan peramban.', 2: 'Lokasi tidak tersedia. Coba di tempat terbuka.', 3: 'Waktu habis mencari lokasi. Coba lagi.' };
        status.textContent = pesan[err.code] || 'Lokasi gagal diambil.';
        tombol.disabled = false;
      }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
    });
  }
}

// ---------------------------------------------------------------- jenis OPT otomatis
// <input data-opt-otomatis="jenis_opt" list="…"> + <option value="Nama" data-kategori="hama|penyakit|gulma">.
function initOptOtomatis() {
  for (const input of $$('input[data-opt-otomatis][list]')) {
    const sel = input.form ? input.form.elements[input.dataset.optOtomatis] : null;
    const daftar = document.getElementById(input.getAttribute('list'));
    if (!sel || !daftar) continue;
    const peta = new Map($$('option[data-kategori]', daftar).map((o) => [o.value.trim().toLowerCase(), o.dataset.kategori]));
    if (!peta.size) continue;
    const isi = () => {
      const k = peta.get(input.value.trim().toLowerCase());
      if (k && sel.value !== k && $$('option', sel).some((o) => o.value === k)) {
        sel.value = k;
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      }
    };
    input.addEventListener('input', isi);
    input.addEventListener('change', isi);
  }
}

initKonfirmasi();
initGps();
initMusim();
initPanen();
initWilayah();
initBersyarat();
initLokasiSaya();
initOptOtomatis();
