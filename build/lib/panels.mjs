// Panel data yang dirender saat build dari src/data/*.
// Dipanggil dari konten lewat <div data-panel="NAMA" data-...="slug"></div>.
import { esc } from './util.mjs';
import { icon, iconBox } from './layout.mjs';
import { defaultPola } from './data.mjs';
import * as agro from '../../src/assets/js/agro.js';

const f = agro.fmt;
const fr = agro.fmtRentang;
const r2 = (r, k) => (r ? [r[0] * k, r[1] * k] : null);

function linkTo(ctx, url, text) {
  if (url && ctx.pageUrls.has(url)) return `<a href="${esc(url)}">${esc(text)}</a>`;
  return esc(text);
}

function chipsLinks(ctx, items) {
  if (!items || !items.length) return '';
  return `<ul class="chips">${items.map((it) => {
    const url = it.url && ctx.pageUrls.has(it.url) ? it.url : null;
    return `<li>${url ? `<a class="chip" href="${esc(url)}">${esc(it.text)}</a>` : `<span class="chip">${esc(it.text)}</span>`}</li>`;
  }).join('')}</ul>`;
}

function list(items) {
  if (!items || !items.length) return '';
  return `<ul>${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
}

function factGrid(rows) {
  const r = rows.filter((x) => x && x[1] !== undefined && x[1] !== null && x[1] !== '' && x[1] !== '–');
  if (!r.length) return '';
  return `<dl class="fact-grid">${r.map(([k, v, raw]) => `<div><dt>${esc(k)}</dt><dd>${raw ? v : esc(v)}</dd></div>`).join('')}</dl>`;
}

function table(head, rows, opts = {}) {
  if (!rows.length) return '';
  const th = head.map((h, i) => `<th scope="col"${opts.num && opts.num.includes(i) ? ' class="num"' : ''}>${h}</th>`).join('');
  const body = rows.map((row) => `<tr>${row.map((c, i) => (i === 0 ? `<th scope="row">${c}</th>` : `<td${opts.num && opts.num.includes(i) ? ' class="num"' : ''}>${c}</td>`)).join('')}</tr>`).join('');
  return `<div class="table-wrap"><table${opts.cls ? ` class="${opts.cls}"` : ''}>${opts.caption ? `<caption>${esc(opts.caption)}</caption>` : ''}<thead><tr>${th}</tr></thead><tbody>${body}</tbody></table></div>`;
}

function sumberNote(sumber) {
  if (!sumber || !sumber.length) return '';
  return `<span>Sumber: ${sumber.slice(0, 3).map((s) => esc(s.judul + (s.penerbit ? `, ${s.penerbit}` : '') + (s.tahun ? ` (${s.tahun})` : ''))).join('; ')}${sumber.length > 3 ? ' …' : ''}</span>`;
}

function namaPupuk(ctx, e) {
  const p = e.pupuk ? ctx.data.pupuk[e.pupuk] : null;
  const nama = e.nama || (p && p.nama) || e.pupuk || '?';
  return linkTo(ctx, p && p.halaman, nama);
}

function satuanTitik(k, pola) {
  return (pola && pola.satuan_tanam) || (k.tipe_tanaman === 'tahunan' ? 'pohon' : 'tanaman');
}

/** Ringkasan dosis anorganik → baris tabel {nama, kgHa, gM2, gTan} */
function dosisRows(ctx, entries, popHa) {
  return (entries || []).map((e) => {
    const kgHa = agro.dosisKeKgHa(e, popHa);
    return {
      e,
      nama: namaPupuk(ctx, e),
      kgHa,
      gM2: kgHa ? [kgHa[0] / 10, kgHa[1] / 10] : null,
      gTan: kgHa && popHa ? [kgHa[0] * 1000 / popHa, kgHa[1] * 1000 / popHa] : null
    };
  });
}

// Cl dan Na ikut terbawa (mis. dari KCl/borat) tetapi bukan tujuan pemupukan → tidak dijumlahkan.
const BUKAN_HARA_TUJUAN = new Set(['Cl', 'Na']);

function haraTotal(ctx, rows) {
  const lo = {};
  const hi = {};
  for (const r of rows) {
    const p = r.e.pupuk ? ctx.data.pupuk[r.e.pupuk] : null;
    if (!p || !p.kandungan || !r.kgHa) continue;
    const a = agro.haraDariPupuk(p.kandungan, r.kgHa[0]);
    const b = agro.haraDariPupuk(p.kandungan, r.kgHa[1]);
    for (const h of Object.keys(a)) {
      if (BUKAN_HARA_TUJUAN.has(h)) continue;
      lo[h] = (lo[h] || 0) + a[h];
      hi[h] = (hi[h] || 0) + b[h];
    }
  }
  return agro.URUTAN_HARA.filter((h) => lo[h] > 0).map((h) => ({ h, kgHa: [lo[h], hi[h]] }));
}

/** Kerapatan (titik/m²): presisi menyesuaikan besaran agar 1,25 tidak tampil 1,3. */
function fDens(x) {
  if (x === null || x === undefined || !Number.isFinite(x)) return '–';
  return f(x, x >= 10 ? 1 : x >= 1 ? 2 : 3);
}

function labelHasil(k) {
  return (k.hasil && k.hasil.label) || 'Potensi hasil';
}

function rataNasionalStat(k, perM2) {
  const rn = k.hasil && k.hasil.rata_nasional;
  if (!rn || rn.nilai === undefined) return '';
  const sat = String(rn.satuan || (k.hasil && k.hasil.satuan) || '').toLowerCase();
  const tail = `${rn.tahun ? ` ${esc(rn.tahun)}` : ''}${rn.sumber ? ` (${esc(rn.sumber)})` : ''}`;
  if (perM2 && sat === 't/ha') {
    return `<div class="stat info"><span class="stat-value">${f(rn.nilai / 10, 2)}</span><span class="stat-unit">kg ${esc(rn.bentuk || (k.hasil && k.hasil.bentuk) || '')}</span><span class="stat-label">rata-rata nasional per m² = ${f(rn.nilai, 2)} t/ha${tail}</span></div>`;
  }
  return `<div class="stat info"><span class="stat-value">${f(rn.nilai)}</span><span class="stat-unit">${esc(rn.satuan || '')}</span><span class="stat-label">rata-rata nasional${tail}</span></div>`;
}

// ---------------------------------------------------------------- per-m2
function panelPerM2(ctx, k) {
  const pola = defaultPola(k);
  const popM2 = agro.populasiPerM2(pola);
  if (!popM2) throw new Error(`pola tanam "${k.slug}" tidak bisa dihitung`);
  const popHa = popM2 * 10000;
  const unit = satuanTitik(k, pola);
  const isi = agro.rentang(pola.isi_per_lubang);
  const bahan = (k.benih && k.benih.bahan_tanam) || 'bibit';
  const tahunan = k.tipe_tanaman === 'tahunan' || popM2 < 0.2;
  const stats = [];
  const nama = esc(k.nama);

  if (!tahunan) {
    stats.push(`<div class="stat"><span class="stat-value">${fDens(popM2)}</span><span class="stat-unit">${esc(unit)}</span><span class="stat-label">titik tanam per m² (${esc(pola.nama)})</span></div>`);
    if (isi) stats.push(`<div class="stat"><span class="stat-value">${agro.fmtRentangJumlah([popM2 * isi[0], popM2 * isi[1]])}</span><span class="stat-unit">${esc(bahan)}</span><span class="stat-label">${fr(isi)} per ${esc(unit)}</span></div>`);
    const tpl = agro.rentang(pola.tanaman_per_lubang);
    if (tpl) stats.push(`<div class="stat"><span class="stat-value">${agro.fmtRentangJumlah([popM2 * tpl[0], popM2 * tpl[1]])}</span><span class="stat-unit">tanaman</span><span class="stat-label">dipelihara per m² (${fr(tpl)} per ${esc(unit)} setelah penjarangan)</span></div>`);
    const kb = agro.rentang(k.benih && k.benih.kebutuhan_kg_ha);
    if (kb) stats.push(`<div class="stat gold"><span class="stat-value">${fr([kb[0] / 10, kb[1] / 10])}</span><span class="stat-unit">gram ${esc(k.benih.satuan_benih || 'benih')}</span><span class="stat-label">per m² (dari ${fr(kb)} kg/ha)</span></div>`);
  } else {
    stats.push(`<div class="stat"><span class="stat-value">${f(1 / popM2, 1)}</span><span class="stat-unit">m² per ${esc(unit)}</span><span class="stat-label">luas lahan untuk satu ${esc(unit)} (${esc(pola.nama)})</span></div>`);
    stats.push(`<div class="stat"><span class="stat-value">${f(popHa, 0)}</span><span class="stat-unit">${esc(unit)}/ha</span><span class="stat-label">populasi per hektare</span></div>`);
    const sulam = Number((k.benih && k.benih.sulam_persen) || 0);
    if (sulam) {
      const isiT = isi || [1, 1];
      const per = isiT[0] === 1 && isiT[1] === 1 ? '' : ` × ${fr(isiT)} ${esc(bahan)} per ${esc(unit)}`;
      stats.push(`<div class="stat gold"><span class="stat-value">${agro.fmtRentangJumlah([popHa * isiT[0] * (1 + sulam / 100), popHa * isiT[1] * (1 + sulam / 100)])}</span><span class="stat-unit">${esc(bahan)}/ha</span><span class="stat-label">populasi${per}, termasuk cadangan sulaman ${f(sulam)}%</span></div>`);
    }
  }
  const hasil = k.hasil && agro.rentang(k.hasil.potensi);
  if (hasil) {
    const sat = (k.hasil.satuan || 't/ha').toLowerCase();
    const lab = labelHasil(k).toLowerCase();
    if (sat === 't/ha' && !tahunan) {
      stats.push(`<div class="stat soil"><span class="stat-value">${fr([hasil[0] / 10, hasil[1] / 10])}</span><span class="stat-unit">kg ${esc(k.hasil.bentuk || 'hasil')}</span><span class="stat-label">${esc(lab)} per m² (${fr(hasil)} t/ha)</span></div>`);
    } else {
      stats.push(`<div class="stat soil"><span class="stat-value">${fr(hasil)}</span><span class="stat-unit">${esc(k.hasil.satuan)}</span><span class="stat-label">${esc(lab)} ${esc(k.hasil.bentuk || '')}</span></div>`);
    }
  }
  const rn = rataNasionalStat(k, !tahunan);
  if (rn) stats.push(rn);

  let pupukHtml = '';
  const rows = dosisRows(ctx, k.pupuk && k.pupuk.anorganik, popHa);
  if (rows.length) {
    if (!tahunan) {
      pupukHtml += `<h4>Pupuk anorganik per m² <span class="badge badge-gold">anjuran umum</span></h4>`;
      pupukHtml += table(['Pupuk', 'Per m²', 'Per ' + esc(unit), 'Per hektare'], rows.map((r) => [r.nama, r.gM2 ? fr(r.gM2) + ' g' : '–', r.gTan ? fr(r.gTan) + ' g' : '–', r.kgHa ? fr(r.kgHa) + ' kg' : '–']), { num: [1, 2, 3], cls: 'table-compact' });
    } else {
      pupukHtml += `<h4>Pupuk anorganik <span class="badge badge-gold">anjuran umum</span></h4>`;
      pupukHtml += table(['Pupuk', 'Dosis', 'Setara per hektare'], rows.map((r) => [r.nama, `${fr(r.e.dosis)} ${esc(r.e.satuan)}`, r.kgHa ? fr(r.kgHa) + ' kg' : '–']), { num: [1, 2], cls: 'table-compact' });
    }
    const hara = haraTotal(ctx, rows);
    if (hara.length) {
      pupukHtml += `<h4>Unsur hara yang diberikan ${tahunan ? 'per hektare' : 'per m²'}</h4>`;
      pupukHtml += `<ul class="chips">${hara.map((x) => `<li><span class="chip"><strong>${esc(agro.LABEL_HARA[x.h] || x.h)}</strong> ${tahunan ? fr(x.kgHa) + ' kg' : fr([x.kgHa[0] / 10, x.kgHa[1] / 10]) + ' g'}</span></li>`).join('')}</ul>`;
    }
  }
  const org = k.pupuk && k.pupuk.organik;
  if (org && org.length) {
    pupukHtml += `<p class="small">Ditambah pupuk organik: ${org.map((e) => {
      const kgHa = agro.dosisKeKgHa(e, popHa);
      const perM2 = kgHa && !tahunan ? ` (≈ ${fr([kgHa[0] / 10000, kgHa[1] / 10000])} kg/m²)` : '';
      return `${namaPupuk(ctx, e)} ${fr(e.dosis)} ${esc(e.satuan)}${perM2}`;
    }).join('; ')}.</p>`;
  }

  const st = k.syarat_tumbuh || {};
  const tanahItems = (st.tanah_cocok || []).map((t) => ({ text: (ctx.data.tanah[t] && ctx.data.tanah[t].nama) || t, url: ctx.data.tanah[t] && ctx.data.tanah[t].halaman }));
  let tanahHtml = '';
  if (tanahItems.length || st.ph) {
    tanahHtml = `<h4>Tanah yang cocok${st.ph ? ` · pH ${agro.fmtPH(st.ph)}` : ''}</h4>${chipsLinks(ctx, tanahItems)}`;
  }

  let polaLain = '';
  if ((k.pola_tanam || []).length > 1) {
    polaLain = `<h4>Perbandingan pola tanam</h4>` + table(
      ['Pola', 'Per m²', 'Per hektare', isi ? `${esc(bahan)} per m²` : 'Keterangan'],
      k.pola_tanam.map((p) => {
        const pm = agro.populasiPerM2(p);
        const ii = agro.rentang(p.isi_per_lubang);
        return [
          esc(p.nama) + (p.default ? ' <span class="badge badge-green">acuan</span>' : ''),
          fDens(pm),
          f(pm * 10000, 0),
          ii ? agro.fmtRentangJumlah([pm * ii[0], pm * ii[1]]) : esc(p.keterangan || '')
        ];
      }),
      { num: [1, 2], cls: 'table-compact' }
    );
  }

  const title = tahunan ? `Per ${esc(unit)} & per hektare` : 'Dalam 1 m² lahan';
  const id = tahunan ? 'per-pohon' : 'per-m2';
  return {
    title: tahunan ? `Per ${unit} & per hektare` : 'Dalam 1 m² lahan',
    id,
    html: `<section class="panel" id="${id}" aria-labelledby="${id}-judul">
  <div class="panel-head">${iconBox('luas')}<div><h2 id="${id}-judul">${title}</h2><p>${nama} · pola ${esc(pola.nama)}</p></div></div>
  <div class="panel-body">
    <div class="stat-grid">${stats.join('')}</div>
    ${pupukHtml}
    ${tanahHtml}
    ${polaLain}
  </div>
  <div class="panel-foot">${sumberNote(k.pupuk && k.pupuk.sumber ? [{ judul: k.pupuk.sumber }] : k.sumber)}<a class="btn btn-sm" href="/kalkulator/kebutuhan-tanam/?k=${esc(k.slug)}">${icon('kalkulator')}Hitung untuk lahan Anda</a></div>
</section>`
  };
}

// ---------------------------------------------------------------- syarat-tumbuh
function panelSyarat(ctx, k) {
  const st = k.syarat_tumbuh || {};
  const um = k.umur_panen;
  const umur = um ? `${fr([um.min, um.max])} ${um.satuan || 'hari'}${um.keterangan ? ` (${um.keterangan})` : ''}` : null;
  const tanahItems = (st.tanah_cocok || []).map((t) => ({ text: (ctx.data.tanah[t] && ctx.data.tanah[t].nama) || t, url: ctx.data.tanah[t] && ctx.data.tanah[t].halaman }));
  const grid = factGrid([
    ['Nama ilmiah', k.nama_latin ? `<em>${esc(k.nama_latin)}</em>` : null, true],
    ['Famili', k.famili],
    ['Ketinggian', st.ketinggian_mdpl ? `${fr(st.ketinggian_mdpl, 0)} m dpl` : null],
    ['Suhu', st.suhu_c ? `${fr(st.suhu_c, 1)} °C` : null],
    ['Curah hujan', st.curah_hujan_mm_th ? `${fr(st.curah_hujan_mm_th, 0)} mm/tahun` : null],
    ['pH tanah', st.ph ? agro.fmtPH(st.ph) : null],
    ['Kelembapan', st.kelembapan_persen ? `${fr(st.kelembapan_persen, 0)} %` : null],
    ['Penyinaran', st.penyinaran],
    ['Drainase', st.drainase],
    ['Umur panen', umur],
    k.umur_ekonomis_tahun ? ['Umur ekonomis', `${fr(k.umur_ekonomis_tahun, 0)} tahun`] : null
  ]);
  return {
    title: 'Syarat tumbuh',
    id: 'syarat-tumbuh',
    html: `<section class="panel info" id="syarat-tumbuh" aria-labelledby="syarat-tumbuh-judul">
  <div class="panel-head">${iconBox('matahari')}<div><h2 id="syarat-tumbuh-judul">Syarat tumbuh</h2><p>${esc(k.nama)}</p></div></div>
  <div class="panel-body">${grid}${tanahItems.length ? `<h4>Jenis tanah yang sesuai</h4>${chipsLinks(ctx, tanahItems)}` : ''}${st.catatan ? `<p class="small">${esc(st.catatan)}</p>` : ''}</div>
</section>`
  };
}

// ---------------------------------------------------------------- pupuk (rencana pemupukan komoditas)
function panelPupukKomoditas(ctx, k) {
  const pp = k.pupuk;
  if (!pp) throw new Error(`komoditas "${k.slug}" belum punya data pupuk`);
  const pola = defaultPola(k);
  const popHa = agro.populasiPerHa(pola);
  const unit = satuanTitik(k, pola);
  const tahunan = k.tipe_tanaman === 'tahunan' || popHa < 2000;
  let body = '';
  const rows = dosisRows(ctx, pp.anorganik, popHa);
  if (rows.length) {
    body += table(
      ['Pupuk', 'Dosis anjuran', 'Per hektare', tahunan ? `Per ${esc(unit)}` : 'Per m²', 'Waktu'],
      rows.map((r) => [
        r.nama,
        `${fr(r.e.dosis)} ${esc(r.e.satuan)}`,
        r.kgHa ? fr(r.kgHa) + ' kg' : '–',
        tahunan ? (r.gTan ? fr(r.gTan) + ' g' : '–') : (r.gM2 ? fr(r.gM2) + ' g' : '–'),
        esc(r.e.waktu || '')
      ]),
      { num: [2, 3], caption: 'Pupuk anorganik' }
    );
    const hara = haraTotal(ctx, rows);
    if (hara.length) {
      body += `<p class="small"><strong>Total hara:</strong> ${hara.map((x) => `${esc(agro.LABEL_HARA[x.h] || x.h)} ${fr(x.kgHa)} kg/ha`).join(' · ')}</p>`;
    }
  }
  if (pp.organik && pp.organik.length) {
    body += table(['Pupuk organik', 'Dosis', 'Waktu'], pp.organik.map((e) => [namaPupuk(ctx, e), `${fr(e.dosis)} ${esc(e.satuan)}`, esc(e.waktu || '')]), { caption: 'Pupuk organik' });
  }
  if (pp.kapur) {
    const e = pp.kapur;
    body += `<div class="callout note"><p class="callout-title">${icon('info')}Pengapuran</p><p>${namaPupuk(ctx, e)} ${fr(e.dosis)} ${esc(e.satuan || '')}${e.syarat ? ` — ${esc(e.syarat)}` : ''}.</p></div>`;
  }
  if (pp.jadwal && pp.jadwal.length) {
    body += `<h4>Jadwal pemberian</h4><ol class="steps">${pp.jadwal.map((j) => `<li><h4>${esc(j.waktu)}</h4><p>${esc(j.rincian)}</p></li>`).join('')}</ol>`;
  }
  for (const alt of pp.alternatif || []) {
    const ar = dosisRows(ctx, alt.anorganik, popHa);
    body += table(['Pupuk', 'Dosis', 'Per hektare', tahunan ? `Per ${esc(unit)}` : 'Per m²'], ar.map((r) => [r.nama, `${fr(r.e.dosis)} ${esc(r.e.satuan)}`, r.kgHa ? fr(r.kgHa) + ' kg' : '–', tahunan ? (r.gTan ? fr(r.gTan) + ' g' : '–') : (r.gM2 ? fr(r.gM2) + ' g' : '–')]), { num: [2, 3], caption: 'Alternatif: ' + alt.nama });
  }
  if (pp.keterangan) body += `<p class="small">${esc(pp.keterangan)}</p>`;
  return {
    title: 'Rencana pemupukan',
    id: 'rencana-pupuk',
    html: `<section class="panel gold" id="rencana-pupuk" aria-labelledby="rencana-pupuk-judul">
  <div class="panel-head">${iconBox('pupuk')}<div><h2 id="rencana-pupuk-judul">Rencana pemupukan</h2><p>${esc(k.nama)} · ${pp.basis === 'pohon' ? 'per pohon' : 'per hektare, per m²'}</p></div></div>
  <div class="panel-body">${body}</div>
  <div class="panel-foot">${pp.sumber ? `<span>Sumber: ${esc(pp.sumber)}</span>` : sumberNote(k.sumber)}<a class="btn btn-sm" href="/kalkulator/dosis-pupuk/">${icon('kalkulator')}Hitung dosis</a></div>
</section>`
  };
}

// ---------------------------------------------------------------- tanah
function panelTanah(ctx, t) {
  const kl = t.klasifikasi || {};
  const grid = factGrid([
    ['Nama lain', (t.nama_lain || []).join(', ')],
    ['Sistem nasional', kl.nasional],
    ['Padanan USDA', kl.usda],
    ['Padanan FAO/WRB', kl.fao_wrb],
    ['Bahan induk', t.bahan_induk],
    ['Warna', t.warna],
    ['Tekstur', t.tekstur],
    ['pH', t.ph ? agro.fmtPH(t.ph) : null],
    ['Kesuburan', t.kesuburan],
    ['Bahan organik', t.bahan_organik],
    ['KTK', t.ktk],
    ['Kejenuhan basa', t.kejenuhan_basa],
    ['Drainase', t.drainase],
    t.luas ? ['Luas', `${f(t.luas.nilai)} ${t.luas.satuan || ''}${t.luas.sumber ? ` (${t.luas.sumber})` : ''}`] : null
  ]);
  const cocok = [...(t.cocok_untuk || []), ...(t.cocok_pohon || [])].map((c) => {
    const k = ctx.data.komoditas[c] || ctx.data.pohon[c];
    return { text: k ? k.nama : c, url: k ? k.halaman : null };
  });
  let body = grid;
  if (t.ciri && t.ciri.length) body += `<h4>Ciri utama</h4>${list(t.ciri)}`;
  if (t.kendala && t.kendala.length) body += `<h4>Kendala</h4>${list(t.kendala)}`;
  if (t.pengelolaan && t.pengelolaan.length) body += `<h4>Pengelolaan</h4>${list(t.pengelolaan)}`;
  if (cocok.length) body += `<h4>Cocok untuk</h4>${chipsLinks(ctx, cocok)}`;
  if (t.sebaran && t.sebaran.length) body += `<h4>Sebaran</h4>${chipsLinks(ctx, t.sebaran.map((x) => ({ text: x })))}`;
  return {
    title: 'Profil tanah',
    id: 'profil-tanah',
    html: `<section class="panel soil" id="profil-tanah" aria-labelledby="profil-tanah-judul">
  <div class="panel-head">${iconBox('tanah')}<div><h2 id="profil-tanah-judul">Profil tanah ${esc(t.nama)}</h2>${t.ringkas ? `<p>${esc(t.ringkas)}</p>` : ''}</div></div>
  <div class="panel-body">${body}</div>
  <div class="panel-foot">${sumberNote(t.sumber)}</div>
</section>`
  };
}

// ---------------------------------------------------------------- pupuk-info
function panelPupukInfo(ctx, p) {
  const kand = Object.entries(p.kandungan || {});
  let body = '';
  if (kand.length) {
    body += table(['Unsur / senyawa', 'Kadar'], kand.map(([h, v]) => [esc(agro.LABEL_HARA[h] || h), h === 'CN' ? fr(v) : fr(v) + ' %']), { num: [1], caption: 'Kandungan (sesuai label/standar)' });
    const utama = kand.filter(([h]) => ['N', 'P2O5', 'K2O', 'S', 'CaO', 'MgO', 'Ca', 'Mg'].includes(h) && agro.tengah(agro.rentang(p.kandungan[h])) > 0);
    if (utama.length) {
      body += `<h4>Setara hara</h4><ul>${utama.map(([h, v]) => {
        const pct = agro.tengah(v);
        return `<li>100 kg ${esc(p.nama)} memberi ±${f(pct)} kg ${esc(agro.LABEL_HARA[h] || h)}; untuk 1 kg ${esc(agro.LABEL_HARA[h] || h)} perlu ±${f(100 / pct)} kg ${esc(p.nama)}.</li>`;
      }).join('')}</ul>`;
    }
  }
  const sub = p.subsidi;
  const grid = factGrid([
    ['Jenis', p.jenis],
    ['Rumus kimia', p.rumus],
    ['Bentuk', p.bentuk],
    ['Warna', p.warna],
    ['Reaksi di tanah', p.reaksi_tanah],
    ['Higroskopis', p.higroskopis === undefined ? null : p.higroskopis ? 'Ya (mudah menyerap air)' : 'Tidak'],
    ['Kelarutan', p.kelarutan],
    p.setara_caco3_persen !== undefined ? ['Setara CaCO₃', `${fr(p.setara_caco3_persen)} %`] : null,
    ['Standar', p.standar],
    sub ? ['Subsidi', sub.status ? `Ya${sub.het_rp_kg ? ` · HET Rp${f(sub.het_rp_kg, 0)}/kg` : ''}` : 'Tidak'] : null
  ]);
  body += grid;
  if (sub && sub.status && (sub.dasar || sub.berlaku_sejak)) body += `<p class="small">Ketentuan subsidi: ${esc(sub.dasar || '')}${sub.berlaku_sejak ? ` (berlaku sejak ${esc(sub.berlaku_sejak)})` : ''}${sub.catatan ? ` — ${esc(sub.catatan)}` : ''}</p>`;
  if (p.kegunaan) body += `<h4>Kegunaan</h4><p>${esc(p.kegunaan)}</p>`;
  if (p.cara_aplikasi) body += `<h4>Cara aplikasi</h4><p>${esc(p.cara_aplikasi)}</p>`;
  if (p.perhatian) body += `<div class="callout warn"><p class="callout-title">${icon('peringatan')}Perhatian</p><p>${esc(p.perhatian)}</p></div>`;
  const pid = `profil-pupuk-${p.slug}`;
  let calc = '';
  if (p.jenis === 'kapur' || p.setara_caco3_persen !== undefined) calc = `<a class="btn btn-sm" href="/kalkulator/kebutuhan-kapur/">${icon('kalkulator')}Kalkulator kebutuhan kapur</a>`;
  else if (['anorganik-tunggal', 'anorganik-majemuk', 'organik', 'mikro'].includes(p.jenis)) calc = `<a class="btn btn-sm" href="/kalkulator/dosis-pupuk/">${icon('kalkulator')}Kalkulator dosis</a>`;
  return {
    title: 'Profil pupuk',
    id: pid,
    html: `<section class="panel gold" id="${esc(pid)}" aria-labelledby="${esc(pid)}-judul">
  <div class="panel-head">${iconBox('pupuk')}<div><h2 id="${esc(pid)}-judul">Profil ${esc(p.nama)}</h2>${p.ringkas ? `<p>${esc(p.ringkas)}</p>` : ''}</div></div>
  <div class="panel-body">${body}</div>
  <div class="panel-foot">${sumberNote(p.sumber)}${calc}</div>
</section>`
  };
}

// ---------------------------------------------------------------- hara
function panelHara(ctx, h) {
  const KEL = { 'non-mineral': 'Non-mineral', 'makro-primer': 'Makro primer', 'makro-sekunder': 'Makro sekunder', mikro: 'Mikro', bermanfaat: 'Bermanfaat (non-esensial)' };
  const grid = factGrid([
    ['Simbol', h.simbol],
    ['Kelompok', KEL[h.kelompok] || h.kelompok],
    ['Diserap sebagai', (h.bentuk_diserap || []).join(', ')],
    ['Mobilitas di tanaman', h.mobilitas],
    ['Gejala muncul di', h.lokasi_gejala],
    ['Kadar di jaringan tanaman', h.kadar_cukup_jaringan]
  ]);
  let body = grid;
  if (h.fungsi && h.fungsi.length) body += `<h4>Fungsi utama</h4>${list(h.fungsi)}`;
  if (h.gejala_kekurangan && h.gejala_kekurangan.length) body += `<h4>Gejala kekurangan</h4>${list(h.gejala_kekurangan)}`;
  if (h.gejala_kelebihan && h.gejala_kelebihan.length) body += `<h4>Gejala kelebihan</h4>${list(h.gejala_kelebihan)}`;
  if (h.penyebab_kekurangan && h.penyebab_kekurangan.length) body += `<h4>Kondisi pemicu kekurangan</h4>${list(h.penyebab_kekurangan)}`;
  const src = (h.sumber_pupuk || []).map((s) => ({ text: (ctx.data.pupuk[s] && ctx.data.pupuk[s].nama) || s, url: ctx.data.pupuk[s] && ctx.data.pupuk[s].halaman }));
  if (src.length) body += `<h4>Sumber pupuk</h4>${chipsLinks(ctx, src)}`;
  return {
    title: 'Profil unsur hara',
    id: 'profil-hara',
    html: `<section class="panel info" id="profil-hara" aria-labelledby="profil-hara-judul">
  <div class="panel-head">${iconBox('hara')}<div><h2 id="profil-hara-judul">${esc(h.nama)} (${esc(h.simbol)})</h2>${h.ringkas ? `<p>${esc(h.ringkas)}</p>` : ''}</div></div>
  <div class="panel-body">${body}</div>
  <div class="panel-foot">${sumberNote(h.sumber)}</div>
</section>`
  };
}

// ---------------------------------------------------------------- pohon
function panelPohon(ctx, p) {
  const st = p.syarat_tumbuh || {};
  const kayu = p.kayu || {};
  const grid = factGrid([
    ['Nama ilmiah', `<em>${esc(p.nama_latin)}</em>`, true],
    ['Famili', p.famili],
    ['Nama lain', (p.nama_lain || []).join(', ')],
    ['Daur / rotasi', p.daur_tahun ? `${fr(p.daur_tahun, 0)} tahun` : null],
    ['Riap', p.riap ? `${fr(p.riap.nilai)} ${p.riap.satuan || 'm³/ha/tahun'}` : null],
    ['Berat jenis kayu', kayu.berat_jenis ? fr(kayu.berat_jenis, 2) : null],
    ['Kelas awet', kayu.kelas_awet],
    ['Kelas kuat', kayu.kelas_kuat],
    ['Ketinggian', st.ketinggian_mdpl ? `${fr(st.ketinggian_mdpl, 0)} m dpl` : null],
    ['Curah hujan', st.curah_hujan_mm_th ? `${fr(st.curah_hujan_mm_th, 0)} mm/tahun` : null],
    ['Suhu', st.suhu_c ? `${fr(st.suhu_c, 1)} °C` : null],
    ['pH tanah', st.ph ? agro.fmtPH(st.ph) : null]
  ]);
  let body = grid;
  if (p.riap && p.riap.keterangan) body += `<p class="small"><strong>Riap:</strong> ${esc(p.riap.keterangan)}</p>`;
  if (kayu.keterangan) body += `<p class="small"><strong>Sifat kayu:</strong> ${esc(kayu.keterangan)}</p>`;
  const jt = p.jarak_tanam || [];
  if (jt.length) {
    const units = [...new Set(jt.map((j) => j.satuan_tanam || 'pohon'))];
    const u = units.length === 1 ? units[0] : 'titik tanam';
    body += table(['Pola / jarak tanam', `${esc(u.charAt(0).toUpperCase() + u.slice(1))} per ha`, `Luas per ${esc(u)}`], jt.map((j) => {
      const pm = agro.populasiPerM2(j);
      return [esc(j.nama) + (j.default ? ' <span class="badge badge-green">umum</span>' : '') + (j.keterangan ? `<br><small class="muted">${esc(j.keterangan)}</small>` : ''), f(pm * 10000, 0), f(1 / pm, 1) + ' m²'];
    }), { num: [1, 2], caption: `Kebutuhan bibit menurut jarak tanam (belum termasuk sulaman)` });
  }
  const bn = p.benih;
  if (bn) {
    const bg = factGrid([
      ['Bobot 1.000 butir', bn.bobot_1000_butir_g !== undefined ? `${fr(bn.bobot_1000_butir_g)} g` : null],
      ['Jumlah butir per kg', bn.butir_per_kg !== undefined ? fr(bn.butir_per_kg, 0) : null],
      ['Perlakuan benih', bn.perlakuan],
      ['Daya kecambah', bn.daya_kecambah_persen !== undefined ? `${fr(bn.daya_kecambah_persen, 0)} %` : null]
    ]);
    if (bg || bn.keterangan) body += `<h4>Benih</h4>${bg}${bn.keterangan ? `<p class="small">${esc(bn.keterangan)}</p>` : ''}`;
  }
  if (p.kegunaan && p.kegunaan.length) body += `<h4>Kegunaan</h4>${list(p.kegunaan)}`;
  if (p.perbanyakan) body += `<h4>Perbanyakan</h4><p>${esc(p.perbanyakan)}</p>`;
  if (p.hama_penyakit && p.hama_penyakit.length) body += `<h4>Hama &amp; penyakit penting</h4>${list(p.hama_penyakit)}`;
  const tanahItems = (st.tanah_cocok || []).map((t) => ({ text: (ctx.data.tanah[t] && ctx.data.tanah[t].nama) || t, url: ctx.data.tanah[t] && ctx.data.tanah[t].halaman }));
  if (tanahItems.length) body += `<h4>Tanah yang sesuai</h4>${chipsLinks(ctx, tanahItems)}`;
  return {
    title: 'Profil pohon',
    id: 'profil-pohon',
    html: `<section class="panel" id="profil-pohon" aria-labelledby="profil-pohon-judul">
  <div class="panel-head">${iconBox('hutan')}<div><h2 id="profil-pohon-judul">Profil ${esc(p.nama)}</h2>${p.ringkas ? `<p>${esc(p.ringkas)}</p>` : ''}</div></div>
  <div class="panel-body">${body}</div>
  <div class="panel-foot">${sumberNote(p.sumber)}<a class="btn btn-sm" href="/kalkulator/bibit-pohon/?p=${esc(p.slug)}">${icon('kalkulator')}Hitung kebutuhan bibit</a></div>
</section>`
  };
}

// ---------------------------------------------------------------- statistik
export function fmtCell(col, v) {
  if (v === null || v === undefined || v === '') return '–';
  if (col.tipe === 'angka') {
    const d = col.desimal;
    if (Array.isArray(v)) return d !== undefined ? fr(v, d, d) : fr(v);
    if (typeof v !== 'number') return esc(v);
    return d !== undefined ? f(v, d, d) : f(v);
  }
  return esc(v);
}

export function barChart(labels, values, unit, title) {
  const n = labels.length;
  if (!n) return '';
  const nums = values.map((v) => Number(v) || 0);
  const max = Math.max(0, ...nums);
  const min = Math.min(0, ...nums);
  const span = (max - min) || 1;
  const rowH = 26;
  const labelW = 190;
  const chartW = 660;
  const plotW = chartW - labelW - 100;
  const zeroX = labelW + (-min / span) * plotW;
  const h = n * rowH + 16;
  const bars = labels.map((lab, i) => {
    const v = nums[i];
    const w = Math.max(1, (Math.abs(v) / span) * plotW);
    const x = v >= 0 ? zeroX : zeroX - w;
    const y = 8 + i * rowH;
    const shown = lab.length > 28 ? lab.slice(0, 27) + '…' : lab;
    const valX = v >= 0 ? x + w + 6 : x - 6;
    return `<g><text x="${labelW - 8}" y="${y + 15}" text-anchor="end">${esc(shown)}</text><rect class="bar${v < 0 ? ' neg' : ''}" x="${x.toFixed(1)}" y="${y + 3}" width="${w.toFixed(1)}" height="${rowH - 8}" rx="3"><title>${esc(lab)}: ${f(v)} ${esc(unit || '')}</title></rect><text class="val" x="${valX.toFixed(1)}" y="${y + 15}"${v < 0 ? ' text-anchor="end"' : ''}>${f(v)}</text></g>`;
  }).join('');
  const axis = min < 0 ? `<line class="axis" x1="${zeroX.toFixed(1)}" y1="4" x2="${zeroX.toFixed(1)}" y2="${h - 4}"/>` : '';
  return `<figure class="chart" role="img" aria-label="${esc(title || 'Grafik')}"><svg viewBox="0 0 ${chartW} ${h}" xmlns="http://www.w3.org/2000/svg">${axis}${bars}</svg>${title ? `<figcaption>${esc(title)}${unit ? ` (${esc(unit)})` : ''}</figcaption>` : ''}</figure>`;
}

export function statTableHtml(ds, limit) {
  const cols = ds.kolom || [];
  const rows = limit ? ds.baris.slice(0, limit) : ds.baris;
  const num = cols.map((c, i) => (c.tipe === 'angka' ? i : -1)).filter((i) => i >= 0);
  const th = cols.map((c, i) => `<th scope="col"${num.includes(i) ? ' class="num"' : ''}>${esc(c.label)}${c.satuan ? `<br><small class="muted">${esc(c.satuan)}</small>` : ''}</th>`).join('');
  const body = rows.map((r) => `<tr>${cols.map((c, i) => `<td${num.includes(i) ? ' class="num"' : ''}>${fmtCell(c, r[c.id])}</td>`).join('')}</tr>`).join('');
  return `<div class="table-wrap"><table><thead><tr>${th}</tr></thead><tbody>${body}</tbody></table></div>`;
}

export function chartForDataset(ds) {
  const g = ds.grafik;
  if (!g) return '';
  const ys = Array.isArray(g.y) ? g.y : [g.y];
  const yCol = (ds.kolom || []).find((c) => c.id === ys[0]);
  let rows = ds.baris.filter((r) => typeof r[ys[0]] === 'number');
  if (g.urut === 'turun') rows = [...rows].sort((a, b) => b[ys[0]] - a[ys[0]]);
  if (g.batas) rows = rows.slice(0, g.batas);
  return barChart(rows.map((r) => String(r[g.x])), rows.map((r) => r[ys[0]]), yCol && yCol.satuan, g.judul || (yCol && yCol.label));
}

function panelStatistik(ctx, ds, attrs) {
  const limit = attrs.batas ? Number(attrs.batas) : 0;
  const tbl = statTableHtml(ds, limit);
  const chart = attrs.grafik === 'tidak' ? '' : chartForDataset(ds);
  const more = limit && ds.baris.length > limit ? `<p class="small">Menampilkan ${limit} dari ${ds.baris.length} baris. <a href="/data/${esc(ds.slug)}/">Lihat seluruh tabel</a>.</p>` : '';
  const src = ds.sumber || {};
  return {
    title: ds.judul,
    id: 'data-' + ds.slug,
    html: `<section class="panel info" id="data-${esc(ds.slug)}" aria-labelledby="data-${esc(ds.slug)}-judul">
  <div class="panel-head">${iconBox('data')}<div><h2 id="data-${esc(ds.slug)}-judul">${esc(ds.judul)}</h2><p>${esc(src.nama || '')}${ds.tahun ? ` · ${esc(Array.isArray(ds.tahun) ? ds.tahun.join('–') : ds.tahun)}` : ''}</p></div></div>
  <div class="panel-body">${chart}${tbl}${more}${ds.catatan ? `<p class="small">${esc(ds.catatan)}</p>` : ''}</div>
  <div class="panel-foot"><span>Sumber: ${src.url ? `<a href="${esc(src.url)}" rel="noopener">${esc(src.judul || src.nama)}</a>` : esc(src.judul || src.nama || '')}</span><span class="btn-row"><a class="btn btn-sm btn-secondary" href="/data/unduh/${esc(ds.slug)}.csv">${icon('unduh')}CSV</a><a class="btn btn-sm btn-secondary" href="/data/${esc(ds.slug)}/">Detail</a></span></div>
</section>`
  };
}

// ---------------------------------------------------------------- komoditas-tabel
function panelKomoditasTabel(ctx, attrs) {
  let items = Object.values(ctx.data.komoditas);
  if (attrs.kelompok) items = items.filter((k) => k.kelompok === attrs.kelompok);
  if (attrs.kategori) items = items.filter((k) => (k.kategori || '').toLowerCase() === attrs.kategori.toLowerCase());
  items.sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  if (!items.length) return { title: '', id: '', html: '' };
  const adaRata = items.some((k) => k.hasil && k.hasil.rata_nasional && k.hasil.rata_nasional.nilai !== undefined);
  const rows = items.map((k) => {
    const pola = defaultPola(k);
    const pm = agro.populasiPerM2(pola);
    const um = k.umur_panen;
    const h = k.hasil;
    const rn = h && h.rata_nasional;
    const row = [
      linkTo(ctx, k.halaman, k.nama),
      um ? `${fr([um.min, um.max])} ${esc(um.satuan || 'hari')}` : '–',
      pola ? esc(pola.nama) : '–',
      pm ? (pm >= 0.2 ? fDens(pm) + '/m²' : f(pm * 10000, 0) + '/ha') : '–',
      h && h.potensi ? `${fr(h.potensi)} ${esc(h.satuan || '')}${h.label ? ` <small class="muted">(${esc(h.label.toLowerCase())})</small>` : ''}` : '–'
    ];
    if (adaRata) row.push(rn && rn.nilai !== undefined ? `${f(rn.nilai)} ${esc(rn.satuan || '')}${rn.tahun ? ` <small class="muted">(${esc(rn.tahun)})</small>` : ''}` : '–');
    return row;
  });
  const head = ['Komoditas', 'Umur panen', 'Pola tanam acuan', 'Populasi', 'Hasil (potensi)'];
  if (adaRata) head.push('Rata-rata nasional');
  return {
    title: attrs.judul || 'Perbandingan komoditas',
    id: 'perbandingan',
    html: `<section class="panel" id="perbandingan" aria-labelledby="perbandingan-judul">
  <div class="panel-head">${iconBox('data')}<div><h2 id="perbandingan-judul">${esc(attrs.judul || 'Perbandingan komoditas')}</h2><p>Ringkasan dari basis data Serum78</p></div></div>
  <div class="panel-body">${table(head, rows, { num: [3], cls: 'table-compact' })}</div>
</section>`
  };
}

// ---------------------------------------------------------------- kriteria-tanah
function panelKriteria(ctx, attrs) {
  const kr = ctx.data.kriteria['kriteria-tanah'];
  if (!kr || !Array.isArray(kr.parameter)) throw new Error('src/data/kriteria/kriteria-tanah.json belum ada / tidak valid');
  let params = kr.parameter;
  if (attrs.parameter) {
    const want = attrs.parameter.split(',').map((s) => s.trim());
    params = params.filter((p) => want.includes(p.id));
  }
  const kelasNames = kr.kelas_label || ['Sangat rendah', 'Rendah', 'Sedang', 'Tinggi', 'Sangat tinggi'];
  const rows = params.filter((p) => !p.kelas_khusus).map((p) => [
    `${esc(p.label)}${p.satuan ? ` <small class="muted">(${esc(p.satuan)})</small>` : ''}${p.metode ? `<br><small class="muted">${esc(p.metode)}</small>` : ''}`,
    ...p.kelas.map((k) => esc(k.teks))
  ]);
  let html = table(['Parameter', ...kelasNames.map(esc)], rows, { cls: 'table-compact', caption: kr.judul || 'Kriteria penilaian hasil analisis tanah' });
  for (const p of params.filter((x) => x.kelas_khusus)) {
    html += table([esc(p.label), 'Rentang'], p.kelas.map((k) => [esc(k.label), esc(k.teks)]), { cls: 'table-compact' });
  }
  const notes = params.filter((p) => p.catatan).map((p) => `<li><strong>${esc(p.label)}:</strong> ${esc(p.catatan)}</li>`).join('');
  if (notes) html += `<ul class="small">${notes}</ul>`;
  if (Array.isArray(kr.rujukan) && kr.rujukan.length) {
    html += `<p class="small"><strong>Rujukan:</strong> ${kr.rujukan.map((r) => (typeof r === 'string' ? esc(r) : (r.url ? `<a href="${esc(r.url)}" rel="noopener">${esc(r.judul || r.url)}</a>` : esc(r.judul || '')) + (r.penerbit ? `, ${esc(r.penerbit)}` : '') + (r.tahun ? ` (${esc(r.tahun)})` : ''))).join('; ')}</p>`;
  }
  return {
    title: 'Kriteria penilaian tanah',
    id: 'kriteria-tanah',
    html: `<section class="panel soil" id="kriteria-tanah" aria-labelledby="kriteria-tanah-judul">
  <div class="panel-head">${iconBox('tanah')}<div><h2 id="kriteria-tanah-judul">${esc(kr.judul || 'Kriteria penilaian hasil analisis tanah')}</h2><p>${esc(kr.sumber || '')}</p></div></div>
  <div class="panel-body">${html}${kr.catatan ? `<p class="small">${esc(kr.catatan)}</p>` : ''}</div>
</section>`
  };
}

// ---------------------------------------------------------------- dispatcher
export const PANEL_NAMES = ['per-m2', 'syarat-tumbuh', 'pupuk', 'tanah', 'pupuk-info', 'hara', 'pohon', 'statistik', 'komoditas-tabel', 'kriteria-tanah'];

/**
 * Panel tambahan dari modul lain (build/lib/opt.mjs, build/lib/peta.mjs).
 * registerPanel(nama, fn) — fn(ctx, attrs) mengembalikan { html, title?, id? } atau melempar Error berpesan jelas.
 */
export const PANEL_EXT = new Map();
export function registerPanel(name, fn) {
  if (PANEL_NAMES.includes(name)) throw new Error(`panel "${name}" sudah dipakai panel bawaan`);
  PANEL_EXT.set(name, fn);
}

export function renderPanel(ctx, name, attrs) {
  if (PANEL_EXT.has(name)) return PANEL_EXT.get(name)(ctx, attrs);
  const need = (coll, key) => {
    const slug = attrs[key];
    if (!slug) throw new Error(`panel "${name}" butuh atribut data-${key}`);
    const obj = ctx.data[coll][slug];
    if (!obj) throw new Error(`panel "${name}": "${slug}" tidak ditemukan di src/data/${coll}/`);
    return obj;
  };
  switch (name) {
    case 'per-m2': return panelPerM2(ctx, need('komoditas', 'komoditas'));
    case 'syarat-tumbuh': return panelSyarat(ctx, need('komoditas', 'komoditas'));
    case 'pupuk': return panelPupukKomoditas(ctx, need('komoditas', 'komoditas'));
    case 'tanah': return panelTanah(ctx, need('tanah', 'tanah'));
    case 'pupuk-info': return panelPupukInfo(ctx, need('pupuk', 'pupuk'));
    case 'hara': return panelHara(ctx, need('hara', 'hara'));
    case 'pohon': return panelPohon(ctx, need('pohon', 'pohon'));
    case 'statistik': return panelStatistik(ctx, need('statistik', 'dataset'), attrs);
    case 'komoditas-tabel': return panelKomoditasTabel(ctx, attrs);
    case 'kriteria-tanah': return panelKriteria(ctx, attrs);
    default: throw new Error(`panel "${name}" tidak dikenal (${[...PANEL_NAMES, ...PANEL_EXT.keys()].join(', ')})`);
  }
}
