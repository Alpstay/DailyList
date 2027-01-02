/* =========================================================
   GARAGE · motore dei posti auto dello Smart Hotel Saslong
   Sorgente TypeScript: il file pubblicato e' garage-core.js, generato con
   `tsc -p garage`. Non modificare a mano il .js.
   Gli ID degli ordini arrivano da Slope e non si modificano mai.
   ========================================================= */
namespace GarageCore {
  export const POSTI = 10;
  /* Orari decisi dalla direzione (2/1/2027): il posto vale dalle 15:00 del giorno di
     arrivo alle 14:00 del giorno di partenza; alle 14:15 si rinnovano i posti e
     tutti i tablet passano all'ospite successivo. */
  export const INIZIO = '15:00', FINE = '14:00', CAMBIO = '14:15';
  export type Data = string;                       // AAAA-MM-GG

  /** Un ordine di Slope con auto. */
  export interface Ordine { id: string; n: number; cin: Data; cout: Data; guest?: string; partito?: boolean }
  /** Posti dati a un ordine. 0 = auto ancora senza posto. */
  export interface Assegnazione {
    p: number[];
    m?: 1;                                         // scelto a mano: l'automatismo non lo sposta
    t?: string;                                    // scritta personalizzata sul tablet
    f?: Record<string, string>;                    // "p03" -> quando l'auto e' uscita
  }
  /** Posto occupato a mano, senza prenotazione in Slope. */
  export interface Blocco { p: number; da: Data; a: Data; t: string; by?: string; at?: string }
  export type Assegnazioni = Record<string, Assegnazione>;
  export type Blocchi = Record<string, Blocco>;
  export interface Occupazione { p: number; da: Data; a: Data; id: string; k: number; tipo: 'ordine' | 'blocco'; fuori?: boolean }
  export interface Conflitto { p: number; ids: [string, string] }
  export interface Esito { ass: Assegnazioni; senza: { id: string; k: number }[]; conflitti: Conflitto[] }
  export type Spostamento = { ok: true; ass: Assegnazioni } | { ok: false; con: string };

  export const nn = (p: number): string => String(p).padStart(2, '0');
  const incrocia = (a: { da: Data; a: Data }, b: { da: Data; a: Data }): boolean => a.da < b.a && b.da < a.a;
  /** Il passato non conta: si confrontano le auto solo dalla notte in corso in avanti. */
  const daNotte = (da: Data, notte: Data): Data => da < notte ? notte : da;
  const urta = (x: Occupazione, y: { da: Data; a: Data }, notte: Data): boolean =>
    incrocia({ da: daNotte(x.da, notte), a: x.a }, { da: daNotte(y.da, notte), a: y.a });
  const giorni = (a: Data, b: Data): number => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
  export interface Adesso { oggi: Data; ora: string }
  export function adesso(d: Date = new Date()): Adesso {
    const f = (o: Intl.DateTimeFormatOptions, l: string): string => new Intl.DateTimeFormat(l, { timeZone: 'Europe/Rome', ...o }).format(d);
    return { oggi: f({ year: 'numeric', month: '2-digit', day: '2-digit' }, 'en-CA'), ora: f({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }, 'en-GB') };
  }
  /** La notte a cui si riferisce il garage adesso: fino alle 14:15 e' ancora quella di ieri. */
  export function notteInCorso(t: Adesso): Data {
    return t.ora >= CAMBIO ? t.oggi : new Date(Date.parse(t.oggi + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);
  }
  const copia = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

  /** Testo stabile: stesse informazioni -> stessa stringa, in qualunque ordine arrivino le chiavi. */
  export function canonico(x: unknown): string {
    if (Array.isArray(x)) return '[' + x.map(canonico).join(',') + ']';
    if (x && typeof x === 'object') {
      const o = x as Record<string, unknown>;
      return '{' + Object.keys(o).filter(k => o[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + canonico(o[k])).join(',') + '}';
    }
    return JSON.stringify(x) ?? 'null';
  }

  function occupa(o: Ordine, a: Assegnazione | undefined, k: number, p: number, oggi: Data): Occupazione {
    const uscita = a?.f?.['p' + nn(p)]?.slice(0, 10);
    let fine = o.cout;
    if (uscita && uscita < fine) fine = uscita;
    if (o.partito && oggi < fine) fine = oggi;
    return { p, da: o.cin, a: fine, id: o.id, k, tipo: 'ordine', fuori: !!uscita || (!!o.partito && oggi < o.cout) };   // il giorno di partenza il posto resta suo fino alle 14:00
  }

  /** Tutto cio' che occupa i posti: prenotazioni assegnate e posti bloccati a mano. */
  export function occupazioni(ordini: Ordine[], ass: Assegnazioni, blocchi: Blocchi, oggi: Data): Occupazione[] {
    const out: Occupazione[] = Object.keys(blocchi).map(id => {
      const b = blocchi[id]!;
      return { p: b.p, da: b.da, a: b.a, id, k: 0, tipo: 'blocco' as const };
    });
    for (const o of ordini) (ass[o.id]?.p || []).slice(0, o.n).forEach((p, k) => { if (p) out.push(occupa(o, ass[o.id], k, p, oggi)); });
    return out;
  }

  /** Il posto libero che lascia meno notti vuote prima dell'arrivo; a parita', il numero piu' basso. */
  function migliore(occ: Occupazione[], da: Data, a: Data, notte: Data): number {
    let scelto = 0, buco = Infinity;
    for (let p = 1; p <= POSTI; p++) {
      const qui = occ.filter(x => x.p === p);
      if (qui.some(x => urta(x, { da, a }, notte))) continue;
      const prima = qui.filter(x => x.a <= da).map(x => x.a).sort().pop();
      const b = prima ? giorni(prima, da) : 9999;
      if (b < buco) { buco = b; scelto = p; }
    }
    return scelto;
  }

  /**
   * Assegna i posti. Chi e' gia' in casa e chi e' stato spostato a mano non si
   * muove mai. Gli altri tengono il posto che avevano, finche' e' possibile; si
   * ridistribuiscono solo gli arrivi futuri, e solo se altrimenti qualcuno
   * resterebbe senza posto.
   *
   * `rinnova` e' vero una volta al giorno, alle 14:15: solo allora un posto gia'
   * dato puo' cambiare da solo. Nelle altre ore si aggiungono le prenotazioni
   * nuove sui posti liberi e si tolgono le annullate. Unica eccezione: un'auto che
   * arriva oggi e non troverebbe posto.
   */
  export function assegna(ordini: Ordine[], prima: Assegnazioni, blocchi: Blocchi, oggi: Data, completo: boolean, rinnova = true, notte: Data = oggi): Esito {
    const validi = ordini.filter(o => o.n > 0 && o.cin < o.cout)
      .sort((x, y) => x.cin < y.cin ? -1 : x.cin > y.cin ? 1 : giorni(y.cin, y.cout) - giorni(x.cin, x.cout) || (x.id < y.id ? -1 : 1));
    const fermo = (o: Ordine): boolean => !!prima[o.id]?.m || o.cin <= oggi;

    const giro = (riparti: boolean): Esito => {
      const ass: Assegnazioni = {}, conflitti: Conflitto[] = [];
      const occ = occupazioni([], {}, blocchi, oggi);
      if (!completo) {                              // elenco parziale: non si cancella niente
        const noti = new Set(ordini.map(o => o.id));
        for (const id of Object.keys(prima)) if (!noti.has(id)) ass[id] = copia(prima[id]!);
      }
      const metti = (o: Ordine, tieni: boolean): void => {
        const v = prima[o.id];
        const a: Assegnazione = { ...(v ? copia(v) : {}), p: Array.from({ length: o.n }, () => 0) };
        ass[o.id] = a;
        if (!tieni || !v) return;
        for (let k = 0; k < o.n; k++) {
          const p = v.p?.[k] || 0;
          if (p < 1 || p > POSTI || a.p.includes(p)) continue;
          const x = occupa(o, v, k, p, oggi);
          const urto = occ.find(y => y.p === p && urta(y, x, notte));
          if (urto && !fermo(o) && rinnova) continue;
          if (urto) conflitti.push({ p, ids: [urto.id, o.id] });
          a.p[k] = p; occ.push(x);
        }
      };
      validi.filter(fermo).forEach(o => metti(o, true));
      validi.filter(o => !fermo(o)).forEach(o => metti(o, !riparti));
      const senza: Esito['senza'] = [];
      for (const o of validi) for (let k = 0; k < o.n; k++) {
        const a = ass[o.id]!;
        if (a.p[k]) continue;
        if (o.partito || o.cout <= oggi) continue;  // gia' via: non gli serve un posto nuovo
        const p = migliore(occ, daNotte(o.cin, notte), o.cout, notte);
        if (!p) { senza.push({ id: o.id, k }); continue; }
        a.p[k] = p; occ.push(occupa(o, a, k, p, oggi));
      }
      return { ass, senza, conflitti };
    };
    const a = giro(false);
    if (!a.senza.length || (!rinnova && !a.senza.some(x => validi.some(o => o.id === x.id && o.cin <= oggi)))) return a;
    const b = giro(true);
    return b.senza.length < a.senza.length ? b : a;
  }

  /** Spostamento a mano. Se il posto e' di un altro ordine si prova lo scambio. */
  export function sposta(ordini: Ordine[], ass: Assegnazioni, blocchi: Blocchi, oggi: Data, id: string, k: number, nuovo: number, notte: Data = oggi): Spostamento {
    const o = ordini.find(x => x.id === id), r = copia(ass);
    if (!o || k < 0 || k >= o.n || nuovo < 1 || nuovo > POSTI) return { ok: false, con: '' };
    const a = r[id] || (r[id] = { p: [] });
    while (a.p.length < o.n) a.p.push(0);
    const vecchio = a.p[k] || 0;
    if (vecchio === nuovo) { a.m = 1; return { ok: true, ass: r }; }
    if (a.f) { delete a.f['p' + nn(vecchio)]; delete a.f['p' + nn(nuovo)]; }
    const gemello = a.p.indexOf(nuovo);
    a.m = 1;
    if (gemello >= 0) { a.p[gemello] = vecchio; a.p[k] = nuovo; return { ok: true, ass: r }; }
    const mio = { da: o.cin, a: o.cout };
    a.p[k] = nuovo;
    const urti = occupazioni(ordini.filter(x => x.id !== id), r, blocchi, oggi).filter(x => x.p === nuovo && urta(x, mio, notte));
    for (const u of urti) {
      const b = r[u.id], bo = ordini.find(x => x.id === u.id);
      if (u.tipo === 'blocco' || !b || !bo) return { ok: false, con: u.id };
      b.p[u.k] = 0;
      const suo = { da: bo.cin, a: bo.cout };
      const libero = vecchio > 0 && !occupazioni(ordini, r, blocchi, oggi).some(x => x.p === vecchio && urta(x, suo, notte));
      if (libero) b.p[u.k] = vecchio;
      else if (b.m || bo.cin <= oggi) return { ok: false, con: u.id };   // in casa o fissato a mano: decide la reception
      // altrimenti resta a 0 e assegna() gli trova un altro posto
    }
    return { ok: true, ass: r };
  }

  /* ---------- quello che vede il tablet ---------- */
  export interface Evento { t: string; da: Data; a: Data; b?: 1 }
  export interface Scheda { posto: string; ev: Evento[] }
  export interface Vista { stato: 'libero' | 'riservato' | 'uscita'; testo: string; fino: Data; poi?: Evento }

  const PARTICELLE = new Set(['de', 'di', 'da', 'del', 'della', 'dalla', 'dal', 'degli', 'la', 'lo', 'le', 'van', 'von', 'der', 'den', 'zu', 'el', 'al', 'san']);
  /** "Rossi Mario" -> "Mario R.": il cognome intero non va esposto in garage. */
  export function nomeBreve(cognomeNome: string): string {
    const w = cognomeNome.trim().split(/\s+/).filter(Boolean);
    if (w.length < 2) return w[0] || '';
    let i = 0;
    while (i < w.length - 2 && PARTICELLE.has(w[i]!.toLowerCase())) i++;
    const bello = (s: string): string => s === s.toUpperCase() || s === s.toLowerCase() ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : s;
    return w.slice(i + 1).map(bello).join(' ') + ' ' + w[0]!.charAt(0).toUpperCase() + '.';
  }

  export function scheda(posto: number, ordini: Ordine[], ass: Assegnazioni, blocchi: Blocchi, oggi: Data, limite: Data): Scheda {
    const ev = occupazioni(ordini, ass, blocchi, oggi)
      .filter(x => x.p === posto && x.a >= oggi && x.da <= limite && !x.fuori && x.da < x.a)
      .sort((x, y) => x.da < y.da ? -1 : 1)
      .map((x): Evento => {
        if (x.tipo === 'blocco') return { t: blocchi[x.id]!.t, da: x.da, a: x.a, b: 1 };
        const o = ordini.find(y => y.id === x.id)!;
        return { t: ass[x.id]?.t || nomeBreve(o.guest || ''), da: x.da, a: x.a };
      });
    return { posto: nn(posto), ev };
  }

  export function vista(s: Scheda, t: Adesso): Vista {
    const mattina = t.ora < CAMBIO, n = notteInCorso(t);
    const arriva = mattina ? s.ev.find(e => e.da === t.oggi) : undefined;
    const poi = arriva ? { poi: arriva } : {};
    const x = s.ev.find(e => e.da <= n && n < e.a);
    if (!x) return { stato: 'libero', testo: '', fino: '', ...poi };
    return { stato: x.a === t.oggi && !x.b ? 'uscita' : 'riservato', testo: x.t, fino: x.a, ...(x.a === t.oggi ? poi : {}) };
  }

  /* ---------- PIN e cifratura ----------
     Il canale dei tablet si legge senza accesso: per questo contiene solo dati
     cifrati. La chiave nasce da due pezzi, il codice nel link e il PIN. Tutti e
     due si ricavano dalla chiave de La Scatola, che conosce solo lo staff:
     nel repository e nel database non c'e' scritto nessun PIN. */
  const te = new TextEncoder();
  const ALFABETO = 'abcdefghjkmnpqrstuvwxyz23456789';
  const b64 = (b: Uint8Array): string => btoa(String.fromCharCode(...b));
  const un64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s), c => c.charCodeAt(0));

  async function hmac(chiave: string, testo: string): Promise<Uint8Array> {
    const k = await crypto.subtle.importKey('raw', te.encode(chiave), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return new Uint8Array(await crypto.subtle.sign('HMAC', k, te.encode(testo)));
  }
  export interface Abbinamento { codice: string; pin: Record<string, string> }
  /**
   * Un codice per il link, uguale per tutti i tablet, e un PIN per ogni posto.
   * I dieci PIN sono sempre diversi: e' il PIN a dire al tablet qual e' il suo posto.
   * `versioni` ("07" -> 2) cresce a ogni "Nuovo PIN".
   */
  export async function abbinamento(segreto: string, versioni: Record<string, number>): Promise<Abbinamento> {
    const codice = Array.from(await hmac(segreto, 'garage-link')).slice(0, 18).map(x => ALFABETO[x % ALFABETO.length]).join('');
    const pin: Record<string, string> = {}, usati = new Set<string>();
    for (let p = 1; p <= POSTI; p++) {
      let x = '', giro = 0;
      do {
        const h = await hmac(segreto, ['garage-pin', nn(p), versioni[nn(p)] || 0, giro++].join('|'));
        x = String(new DataView(h.buffer, h.byteOffset).getUint32(0) % 10000).padStart(4, '0');
      } while (usati.has(x));
      usati.add(x); pin[nn(p)] = x;
    }
    return { codice, pin };
  }
  export interface Busta { v: 1; h: string; iv: string; ct: string }

  const chiavi = new Map<string, Promise<CryptoKey>>();
  function chiaveTablet(codice: string, pinTablet: string): Promise<CryptoKey> {
    const id = codice + '|' + pinTablet;
    let k = chiavi.get(id);
    if (!k) {
      k = crypto.subtle.importKey('raw', te.encode(codice + ':' + pinTablet), 'PBKDF2', false, ['deriveKey'])
        .then(m => crypto.subtle.deriveKey({ name: 'PBKDF2', salt: te.encode('alpstay-garage'), iterations: 150000, hash: 'SHA-256' },
          m, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']));
      chiavi.set(id, k);
    }
    return k;
  }
  /** Impronta: cambia se cambiano i dati o il PIN, cosi' si riscrive solo quando serve. */
  export async function impronta(codice: string, pinTablet: string, s: Scheda): Promise<string> {
    return b64(await hmac(codice + ':' + pinTablet, canonico(s))).slice(0, 22);
  }
  export async function cifra(codice: string, pinTablet: string, s: Scheda): Promise<Busta> {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(s.posto) },
      await chiaveTablet(codice, pinTablet), te.encode(JSON.stringify(s)));
    return { v: 1, h: await impronta(codice, pinTablet, s), iv: b64(iv), ct: b64(new Uint8Array(ct)) };
  }
  export async function decifra(codice: string, pinTablet: string, posto: string, b: Busta): Promise<Scheda> {
    const x = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un64(b.iv), additionalData: te.encode(posto) },
      await chiaveTablet(codice, pinTablet), un64(b.ct));
    return JSON.parse(new TextDecoder().decode(x)) as Scheda;
  }
  /** Il posto che si apre con questo PIN, oppure null. */
  export async function trovaPosto(codice: string, pinTablet: string, buste: Record<string, Busta | null>): Promise<Scheda | null> {
    for (const posto of Object.keys(buste).sort()) {
      const b = buste[posto];
      if (!b?.ct) continue;
      try { return await decifra(codice, pinTablet, posto, b); } catch { /* non e' il suo */ }
    }
    return null;
  }
}
