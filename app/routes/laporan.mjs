// Laporan ringkasan semua musim: per komoditas, grafik SVG, tautan ekspor.
import { html, raw, angka, rupiah, tglPendek } from '../lib/html.mjs';
import { ringkasMusim } from '../lib/ringkasan.mjs';
import { STATUS_MUSIM, WARNA_STATUS, label } from '../lib/opsi.mjs';
import { tabel, kosong, ikon, lencana, kotakStat } from '../lib/tampilan.mjs';
import { grafikBatang } from '../lib/grafik.mjs';

/** Kumpulkan musim pengguna beserta ringkasan analisisnya (dua kueri anak, dikelompokkan di JS). */
export function musimDenganRingkasan(db, uid, tahun) {
  const musim = db.all(`SELECT m.*, l.nama AS lahan_nama, l.provinsi AS lahan_provinsi FROM musim_tanam m JOIN lahan l ON l.id = m.lahan_id
    WHERE l.pengguna_id = ? ORDER BY COALESCE(m.tanggal_tanam, m.tanggal_semai, substr(m.dibuat, 1, 10)) DESC, m.id DESC`, uid);
  const kegiatan = db.all(`SELECT k.* FROM kegiatan k JOIN musim_tanam m ON m.id = k.musim_id JOIN lahan l ON l.id = m.lahan_id WHERE l.pengguna_id = ?`, uid);
  const panen = db.all(`SELECT p.* FROM panen p JOIN musim_tanam m ON m.id = p.musim_id JOIN lahan l ON l.id = m.lahan_id WHERE l.pengguna_id = ?`, uid);
  const kelompok = (rows) => {
    const peta = new Map();
    for (const r of rows) {
      if (!peta.has(r.musim_id)) peta.set(r.musim_id, []);
      peta.get(r.musim_id).push(r);
    }
    return peta;
  };
  const gk = kelompok(kegiatan);
  const gp = kelompok(panen);
  const out = musim.map((m) => {
    const p = gp.get(m.id) || [];
    const tanggalAcuan = p.length ? p.map((x) => x.tanggal).sort().slice(-1)[0] : (m.tanggal_tanam || m.tanggal_semai || m.dibuat.slice(0, 10));
    return { musim: m, panen: p, ringkas: ringkasMusim(m, { kegiatan: gk.get(m.id) || [], panen: p }), tahun: tanggalAcuan.slice(0, 4) };
  });
  return tahun ? out.filter((x) => x.tahun === tahun) : out;
}

export function rekapKomoditas(daftar) {
  const peta = new Map();
  for (const x of daftar) {
    // Label bisa NULL pada baris lama/impor manual → jangan sampai laporan galat 500.
    const labelK = String(x.musim.komoditas_label || x.musim.komoditas || 'Lainnya');
    const kunci = x.musim.komoditas === 'lainnya' ? 'lainnya:' + labelK.toLowerCase() : x.musim.komoditas;
    if (!peta.has(kunci)) peta.set(kunci, { komoditas: labelK, musim: 0, dipanen: 0, gagal: 0, produktivitas: [], produksi: 0, biaya: 0, biayaDipanen: 0, penerimaan: 0, biayaBerpenerimaan: 0, adaPenerimaan: false });
    const g = peta.get(kunci);
    g.musim++;
    if (x.musim.status === 'gagal') g.gagal++;
    g.biaya += x.ringkas.totalBiaya;
    if (x.ringkas.produktivitasTHa !== null) {
      g.dipanen++;
      g.produktivitas.push(x.ringkas.produktivitasTHa);
      g.produksi += x.ringkas.produksiKg;
      g.biayaDipanen += x.ringkas.totalBiaya;
    }
    if (x.ringkas.penerimaan !== null) {
      g.adaPenerimaan = true;
      g.penerimaan += x.ringkas.penerimaan;
      g.biayaBerpenerimaan += x.ringkas.totalBiaya;
    }
  }
  return [...peta.values()].map((g) => ({
    ...g,
    rataTHa: g.produktivitas.length ? g.produktivitas.reduce((s, v) => s + v, 0) / g.produktivitas.length : null,
    biayaPerKg: g.produksi > 0 && g.biayaDipanen > 0 ? g.biayaDipanen / g.produksi : null,
    keuntungan: g.adaPenerimaan ? g.penerimaan - g.biayaBerpenerimaan : null,
    rc: g.adaPenerimaan && g.biayaBerpenerimaan > 0 ? g.penerimaan / g.biayaBerpenerimaan : null
  })).sort((a, b) => b.musim - a.musim || a.komoditas.localeCompare(b.komoditas, 'id'));
}

function laporan(c) {
  const uid = c.pengguna.id;
  const semua = musimDenganRingkasan(c.db, uid);
  const daftarTahun = [...new Set(semua.map((x) => x.tahun))].sort().reverse();
  const qt = c.query.get('tahun') || '';
  const tahun = daftarTahun.includes(qt) ? qt : '';
  const data = tahun ? semua.filter((x) => x.tahun === tahun) : semua;
  const remahRoti = [{ nama: 'Aplikasi', url: '/aplikasi/' }, { nama: 'Laporan' }];
  if (!semua.length) {
    return c.halaman({ judul: 'Laporan usaha tani', aktif: 'laporan', remahRoti, isi: kosong('Belum ada musim tanam. Laporan akan terisi setelah Anda mencatat musim tanam, biaya, dan panen.', html`<a class="btn" href="/aplikasi/musim/baru">${ikon('kalender')}Buat musim tanam</a>`) });
  }
  const rekap = rekapKomoditas(data);
  const totalBiaya = data.reduce((s, x) => s + x.ringkas.totalBiaya, 0);
  const berpenerimaan = data.filter((x) => x.ringkas.penerimaan !== null);
  const totalPenerimaan = berpenerimaan.reduce((s, x) => s + x.ringkas.penerimaan, 0);
  const biayaBerpenerimaan = berpenerimaan.reduce((s, x) => s + x.ringkas.totalBiaya, 0);
  const dipanen = data.filter((x) => x.ringkas.produktivitasTHa !== null);

  const filter = daftarTahun.length > 1 ? html`<form method="get" action="/aplikasi/laporan" class="filter-bar">
<div class="field"><label for="f-tahun">Tahun</label><select id="f-tahun" name="tahun"><option value="">Semua tahun</option>${daftarTahun.map((t) => html`<option value="${t}"${t === tahun ? raw(' selected') : ''}>${t}</option>`)}</select></div>
<div class="field field-tombol"><button type="submit" class="btn btn-secondary">Terapkan</button></div></form>` : '';

  const stat = html`<div class="stat-grid">
${kotakStat({ nilai: angka(data.length, 0), satuan: 'musim', label: `${dipanen.length} sudah dipanen` })}
${kotakStat({ nilai: rupiah(totalBiaya), label: 'total biaya', warna: 'soil' })}
${kotakStat({ nilai: berpenerimaan.length ? rupiah(totalPenerimaan) : '–', label: 'total penerimaan (catatan berharga)', warna: 'gold' })}
${kotakStat({ nilai: berpenerimaan.length ? rupiah(totalPenerimaan - biayaBerpenerimaan) : '–', label: berpenerimaan.length && biayaBerpenerimaan > 0 ? `keuntungan · R/C ${angka(totalPenerimaan / biayaBerpenerimaan, 2, 2)}` : 'keuntungan', warna: 'info' })}
</div>`;

  const tRekap = tabel({
    responsif: true,
    kolom: [{ label: 'Komoditas' }, { label: 'Musim', num: true }, { label: 'Dipanen', num: true }, { label: 'Rata-rata t/ha', num: true }, { label: 'Produksi', num: true }, { label: 'Biaya/kg', num: true }, { label: 'Keuntungan', num: true }, { label: 'R/C', num: true }],
    kepalaBaris: true,
    caption: 'Ringkasan per komoditas',
    baris: rekap.map((g) => [g.komoditas, angka(g.musim, 0) + (g.gagal ? ` (${g.gagal} gagal)` : ''), angka(g.dipanen, 0), g.rataTHa !== null ? angka(g.rataTHa, 2, 2) : '–',
      g.produksi ? `${angka(g.produksi)} kg` : '–', g.biayaPerKg !== null ? rupiah(g.biayaPerKg) : '–', g.keuntungan !== null ? rupiah(g.keuntungan) : '–', g.rc !== null ? angka(g.rc, 2, 2) : '–'])
  });

  const grafikKomoditas = grafikBatang(rekap.filter((g) => g.rataTHa !== null).map((g) => ({ label: `${g.komoditas} (${g.dipanen} musim)`, nilai: g.rataTHa })), { judul: 'Rata-rata produktivitas per komoditas', satuan: 't/ha', desimal: 2 });
  const grafikMusim = grafikBatang(dipanen.slice(0, 12).reverse().map((x) => ({ label: `${x.musim.komoditas_label}${x.musim.musim ? ' · ' + x.musim.musim : ''} — ${x.musim.lahan_nama}`, nilai: x.ringkas.produktivitasTHa })), { judul: 'Produktivitas per musim (12 terakhir)', satuan: 't/ha', desimal: 2 });

  const tMusim = tabel({
    responsif: true,
    kolom: [{ label: 'Musim' }, { label: 'Lahan' }, { label: 'Status' }, { label: 'Luas', num: true }, { label: 'Produksi', num: true }, { label: 't/ha', num: true }, { label: 'Biaya', num: true }, { label: 'Keuntungan', num: true }, { label: 'R/C', num: true }],
    caption: 'Semua musim',
    baris: data.map((x) => {
      const r = x.ringkas;
      const m = x.musim;
      return [html`<a href="/aplikasi/musim/${m.id}">${m.komoditas_label}${m.musim ? ` · ${m.musim}` : ''}</a><br><span class="small muted">${tglPendek(m.tanggal_tanam || m.tanggal_semai)}</span>`, m.lahan_nama,
        lencana(label(STATUS_MUSIM, m.status), WARNA_STATUS[m.status]), `${angka(m.luas_tanam_m2, 0)} m²`, r.produksiKg !== null ? `${angka(r.produksiKg)} kg` : '–',
        r.produktivitasTHa !== null ? angka(r.produktivitasTHa, 2, 2) : '–', rupiah(r.totalBiaya), r.keuntungan !== null ? rupiah(r.keuntungan) : '–', r.rc !== null ? angka(r.rc, 2, 2) : '–'];
    })
  });

  c.halaman({
    judul: 'Laporan usaha tani', aktif: 'laporan', remahRoti,
    aksi: html`<a class="btn btn-sm btn-secondary" href="/aplikasi/ekspor">${ikon('unduh')}Ekspor data</a>`,
    isi: html`${filter}${stat}
<section aria-labelledby="h-komoditas"><h2 id="h-komoditas">Per komoditas${tahun ? ` — ${tahun}` : ''}</h2>${tRekap}${grafikKomoditas}</section>
<section aria-labelledby="h-musim"><h2 id="h-musim">Per musim</h2>${grafikMusim}${tMusim}</section>
<section aria-labelledby="h-ekspor"><h2 id="h-ekspor">Ekspor</h2>
<p>Unduh data untuk diolah di Excel/LibreOffice atau perangkat lunak statistik:</p>
<ul class="chips"><li><a class="chip" href="/aplikasi/ekspor/musim.csv?excel=1">Musim (Excel)</a></li><li><a class="chip" href="/aplikasi/ekspor/panen.csv?excel=1">Panen (Excel)</a></li><li><a class="chip" href="/aplikasi/ekspor/kegiatan.csv?excel=1">Kegiatan (Excel)</a></li><li><a class="chip" href="/aplikasi/ekspor/semua.json">Semua data (JSON)</a></li></ul>
<p class="small muted">Rata-rata t/ha adalah rata-rata produktivitas antar-musim. Biaya/kg = total biaya musim yang dipanen ÷ total produksi. Keuntungan dan R/C hanya dari musim yang catatan panennya berisi harga.</p></section>`
  });
}

export function daftarkan(r) {
  r.get('/aplikasi/laporan', laporan);
}
