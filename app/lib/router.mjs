// Router sederhana: pola string ('/aplikasi/lahan/:id') atau RegExp dengan grup bernama.
// :id hanya menerima angka (1–12 digit). Garis miring akhir diabaikan saat mencocokkan.

function kompilasi(pola) {
  if (pola instanceof RegExp) return pola;
  const bagian = pola.split('/').map((seg) => {
    if (seg.startsWith(':')) {
      const nama = seg.slice(1);
      if (!/^[a-z_]+$/i.test(nama)) throw new Error('Nama parameter tidak valid: ' + seg);
      return `(?<${nama}>${nama === 'id' || nama.endsWith('_id') || nama.endsWith('Id') ? '[1-9][0-9]{0,11}' : '[a-z0-9_-]{1,64}'})`;
    }
    return seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  });
  return new RegExp('^' + bagian.join('/') + '$');
}

export class Router {
  constructor() {
    this.rute = [];
  }

  tambah(metode, pola, handler, opsi = {}) {
    this.rute.push({ metode, re: kompilasi(pola), pola: String(pola), handler, opsi });
    return this;
  }

  get(pola, handler, opsi) { return this.tambah('GET', pola, handler, opsi); }
  post(pola, handler, opsi) { return this.tambah('POST', pola, handler, opsi); }

  /** GET dan POST ke handler yang sama (handler membedakan lewat c.metode). */
  form(pola, handler, opsi) {
    this.tambah('GET', pola, handler, opsi);
    return this.tambah('POST', pola, handler, opsi);
  }

  /**
   * Cocokkan permintaan. Kembalikan { rute, params } atau { metodeLain: [...] } bila jalur cocok
   * tetapi metode tidak, atau null.
   */
  cocokkan(metode, pathname) {
    let p = pathname;
    if (p.length > 1 && p.endsWith('/')) p = p.replace(/\/+$/, '');
    const m = metode === 'HEAD' ? 'GET' : metode;
    const lain = new Set();
    for (const r of this.rute) {
      const hasil = r.re.exec(p);
      if (!hasil) continue;
      if (r.metode !== m) { lain.add(r.metode); continue; }
      const params = { ...(hasil.groups || {}) };
      for (const k of Object.keys(params)) if (/^[0-9]+$/.test(params[k]) && (k === 'id' || k.endsWith('_id'))) params[k] = Number(params[k]);
      return { rute: r, params };
    }
    if (lain.size) return { metodeLain: [...lain] };
    return null;
  }
}
