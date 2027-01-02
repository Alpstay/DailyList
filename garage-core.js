"use strict";
/* =========================================================
   GARAGE · motore dei posti auto dello Smart Hotel Saslong
   Sorgente TypeScript: il file pubblicato e' garage-core.js, generato con
   `tsc -p garage`. Non modificare a mano il .js.
   Gli ID degli ordini arrivano da Slope e non si modificano mai.
   ========================================================= */
var GarageCore;
(function (GarageCore) {
    GarageCore.POSTI = 10;
    /* Orari decisi dalla direzione (2/1/2027): il posto vale dalle 15:00 del giorno di
       arrivo alle 14:00 del giorno di partenza; alle 14:15 si rinnovano i posti e
       tutti i tablet passano all'ospite successivo. */
    GarageCore.INIZIO = '15:00', GarageCore.FINE = '14:00', GarageCore.CAMBIO = '14:15';
    GarageCore.nn = (p) => String(p).padStart(2, '0');
    const incrocia = (a, b) => a.da < b.a && b.da < a.a;
    /** Il passato non conta: si confrontano le auto solo dalla notte in corso in avanti. */
    const daNotte = (da, notte) => da < notte ? notte : da;
    const urta = (x, y, notte) => incrocia({ da: daNotte(x.da, notte), a: x.a }, { da: daNotte(y.da, notte), a: y.a });
    const giorni = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
    function adesso(d = new Date()) {
        const f = (o, l) => new Intl.DateTimeFormat(l, { timeZone: 'Europe/Rome', ...o }).format(d);
        return { oggi: f({ year: 'numeric', month: '2-digit', day: '2-digit' }, 'en-CA'), ora: f({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }, 'en-GB') };
    }
    GarageCore.adesso = adesso;
    /** La notte a cui si riferisce il garage adesso: fino alle 14:15 e' ancora quella di ieri. */
    function notteInCorso(t) {
        return t.ora >= GarageCore.CAMBIO ? t.oggi : new Date(Date.parse(t.oggi + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);
    }
    GarageCore.notteInCorso = notteInCorso;
    const copia = (x) => JSON.parse(JSON.stringify(x));
    /** Testo stabile: stesse informazioni -> stessa stringa, in qualunque ordine arrivino le chiavi. */
    function canonico(x) {
        if (Array.isArray(x))
            return '[' + x.map(canonico).join(',') + ']';
        if (x && typeof x === 'object') {
            const o = x;
            return '{' + Object.keys(o).filter(k => o[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + canonico(o[k])).join(',') + '}';
        }
        return JSON.stringify(x) ?? 'null';
    }
    GarageCore.canonico = canonico;
    function occupa(o, a, k, p, oggi) {
        const uscita = a?.f?.['p' + GarageCore.nn(p)]?.slice(0, 10);
        let fine = o.cout;
        if (uscita && uscita < fine)
            fine = uscita;
        if (o.partito && oggi < fine)
            fine = oggi;
        return { p, da: o.cin, a: fine, id: o.id, k, tipo: 'ordine', fuori: !!uscita || (!!o.partito && oggi < o.cout) }; // il giorno di partenza il posto resta suo fino alle 14:00
    }
    /** Tutto cio' che occupa i posti: prenotazioni assegnate e posti bloccati a mano. */
    function occupazioni(ordini, ass, blocchi, oggi) {
        const out = Object.keys(blocchi).map(id => {
            const b = blocchi[id];
            return { p: b.p, da: b.da, a: b.a, id, k: 0, tipo: 'blocco' };
        });
        for (const o of ordini)
            (ass[o.id]?.p || []).slice(0, o.n).forEach((p, k) => { if (p)
                out.push(occupa(o, ass[o.id], k, p, oggi)); });
        return out;
    }
    GarageCore.occupazioni = occupazioni;
    /** Il posto libero che lascia meno notti vuote prima dell'arrivo; a parita', il numero piu' basso. */
    function migliore(occ, da, a, notte) {
        let scelto = 0, buco = Infinity;
        for (let p = 1; p <= GarageCore.POSTI; p++) {
            const qui = occ.filter(x => x.p === p);
            if (qui.some(x => urta(x, { da, a }, notte)))
                continue;
            const prima = qui.filter(x => x.a <= da).map(x => x.a).sort().pop();
            const b = prima ? giorni(prima, da) : 9999;
            if (b < buco) {
                buco = b;
                scelto = p;
            }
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
    function assegna(ordini, prima, blocchi, oggi, completo, rinnova = true, notte = oggi) {
        const validi = ordini.filter(o => o.n > 0 && o.cin < o.cout)
            .sort((x, y) => x.cin < y.cin ? -1 : x.cin > y.cin ? 1 : giorni(y.cin, y.cout) - giorni(x.cin, x.cout) || (x.id < y.id ? -1 : 1));
        const fermo = (o) => !!prima[o.id]?.m || o.cin <= oggi;
        const giro = (riparti) => {
            const ass = {}, conflitti = [];
            const occ = occupazioni([], {}, blocchi, oggi);
            if (!completo) { // elenco parziale: non si cancella niente
                const noti = new Set(ordini.map(o => o.id));
                for (const id of Object.keys(prima))
                    if (!noti.has(id))
                        ass[id] = copia(prima[id]);
            }
            const metti = (o, tieni) => {
                const v = prima[o.id];
                const a = { ...(v ? copia(v) : {}), p: Array.from({ length: o.n }, () => 0) };
                ass[o.id] = a;
                if (!tieni || !v)
                    return;
                for (let k = 0; k < o.n; k++) {
                    const p = v.p?.[k] || 0;
                    if (p < 1 || p > GarageCore.POSTI || a.p.includes(p))
                        continue;
                    const x = occupa(o, v, k, p, oggi);
                    const urto = occ.find(y => y.p === p && urta(y, x, notte));
                    if (urto && !fermo(o) && rinnova)
                        continue;
                    if (urto)
                        conflitti.push({ p, ids: [urto.id, o.id] });
                    a.p[k] = p;
                    occ.push(x);
                }
            };
            validi.filter(fermo).forEach(o => metti(o, true));
            validi.filter(o => !fermo(o)).forEach(o => metti(o, !riparti));
            const senza = [];
            for (const o of validi)
                for (let k = 0; k < o.n; k++) {
                    const a = ass[o.id];
                    if (a.p[k])
                        continue;
                    if (o.partito || o.cout <= oggi)
                        continue; // gia' via: non gli serve un posto nuovo
                    const p = migliore(occ, daNotte(o.cin, notte), o.cout, notte);
                    if (!p) {
                        senza.push({ id: o.id, k });
                        continue;
                    }
                    a.p[k] = p;
                    occ.push(occupa(o, a, k, p, oggi));
                }
            return { ass, senza, conflitti };
        };
        const a = giro(false);
        if (!a.senza.length || (!rinnova && !a.senza.some(x => validi.some(o => o.id === x.id && o.cin <= oggi))))
            return a;
        const b = giro(true);
        return b.senza.length < a.senza.length ? b : a;
    }
    GarageCore.assegna = assegna;
    /** Spostamento a mano. Se il posto e' di un altro ordine si prova lo scambio. */
    function sposta(ordini, ass, blocchi, oggi, id, k, nuovo, notte = oggi) {
        const o = ordini.find(x => x.id === id), r = copia(ass);
        if (!o || k < 0 || k >= o.n || nuovo < 1 || nuovo > GarageCore.POSTI)
            return { ok: false, con: '' };
        const a = r[id] || (r[id] = { p: [] });
        while (a.p.length < o.n)
            a.p.push(0);
        const vecchio = a.p[k] || 0;
        if (vecchio === nuovo) {
            a.m = 1;
            return { ok: true, ass: r };
        }
        if (a.f) {
            delete a.f['p' + GarageCore.nn(vecchio)];
            delete a.f['p' + GarageCore.nn(nuovo)];
        }
        const gemello = a.p.indexOf(nuovo);
        a.m = 1;
        if (gemello >= 0) {
            a.p[gemello] = vecchio;
            a.p[k] = nuovo;
            return { ok: true, ass: r };
        }
        const mio = { da: o.cin, a: o.cout };
        a.p[k] = nuovo;
        const urti = occupazioni(ordini.filter(x => x.id !== id), r, blocchi, oggi).filter(x => x.p === nuovo && urta(x, mio, notte));
        for (const u of urti) {
            const b = r[u.id], bo = ordini.find(x => x.id === u.id);
            if (u.tipo === 'blocco' || !b || !bo)
                return { ok: false, con: u.id };
            b.p[u.k] = 0;
            const suo = { da: bo.cin, a: bo.cout };
            const libero = vecchio > 0 && !occupazioni(ordini, r, blocchi, oggi).some(x => x.p === vecchio && urta(x, suo, notte));
            if (libero)
                b.p[u.k] = vecchio;
            else if (b.m || bo.cin <= oggi)
                return { ok: false, con: u.id }; // in casa o fissato a mano: decide la reception
            // altrimenti resta a 0 e assegna() gli trova un altro posto
        }
        return { ok: true, ass: r };
    }
    GarageCore.sposta = sposta;
    const PARTICELLE = new Set(['de', 'di', 'da', 'del', 'della', 'dalla', 'dal', 'degli', 'la', 'lo', 'le', 'van', 'von', 'der', 'den', 'zu', 'el', 'al', 'san']);
    /** "Rossi Mario" -> "Mario R.": il cognome intero non va esposto in garage. */
    function nomeBreve(cognomeNome) {
        const w = cognomeNome.trim().split(/\s+/).filter(Boolean);
        if (w.length < 2)
            return w[0] || '';
        let i = 0;
        while (i < w.length - 2 && PARTICELLE.has(w[i].toLowerCase()))
            i++;
        const bello = (s) => s === s.toUpperCase() || s === s.toLowerCase() ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : s;
        return w.slice(i + 1).map(bello).join(' ') + ' ' + w[0].charAt(0).toUpperCase() + '.';
    }
    GarageCore.nomeBreve = nomeBreve;
    function scheda(posto, ordini, ass, blocchi, oggi, limite) {
        const ev = occupazioni(ordini, ass, blocchi, oggi)
            .filter(x => x.p === posto && x.a >= oggi && x.da <= limite && !x.fuori && x.da < x.a)
            .sort((x, y) => x.da < y.da ? -1 : 1)
            .map((x) => {
            if (x.tipo === 'blocco')
                return { t: blocchi[x.id].t, da: x.da, a: x.a, b: 1 };
            const o = ordini.find(y => y.id === x.id);
            return { t: ass[x.id]?.t || nomeBreve(o.guest || ''), da: x.da, a: x.a };
        });
        return { posto: GarageCore.nn(posto), ev };
    }
    GarageCore.scheda = scheda;
    function vista(s, t) {
        const mattina = t.ora < GarageCore.CAMBIO, n = notteInCorso(t);
        const arriva = mattina ? s.ev.find(e => e.da === t.oggi) : undefined;
        const poi = arriva ? { poi: arriva } : {};
        const x = s.ev.find(e => e.da <= n && n < e.a);
        if (!x)
            return { stato: 'libero', testo: '', fino: '', ...poi };
        return { stato: x.a === t.oggi && !x.b ? 'uscita' : 'riservato', testo: x.t, fino: x.a, ...(x.a === t.oggi ? poi : {}) };
    }
    GarageCore.vista = vista;
    /* ---------- PIN e cifratura ----------
       Il canale dei tablet si legge senza accesso: per questo contiene solo dati
       cifrati. La chiave nasce da due pezzi, il codice nel link e il PIN. Tutti e
       due si ricavano dalla chiave de La Scatola, che conosce solo lo staff:
       nel repository e nel database non c'e' scritto nessun PIN. */
    const te = new TextEncoder();
    const ALFABETO = 'abcdefghjkmnpqrstuvwxyz23456789';
    const b64 = (b) => btoa(String.fromCharCode(...b));
    const un64 = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
    async function hmac(chiave, testo) {
        const k = await crypto.subtle.importKey('raw', te.encode(chiave), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
        return new Uint8Array(await crypto.subtle.sign('HMAC', k, te.encode(testo)));
    }
    /**
     * Un codice per il link, uguale per tutti i tablet, e un PIN per ogni posto.
     * I dieci PIN sono sempre diversi: e' il PIN a dire al tablet qual e' il suo posto.
     * `versioni` ("07" -> 2) cresce a ogni "Nuovo PIN".
     */
    async function abbinamento(segreto, versioni) {
        const codice = Array.from(await hmac(segreto, 'garage-link')).slice(0, 18).map(x => ALFABETO[x % ALFABETO.length]).join('');
        const pin = {}, usati = new Set();
        for (let p = 1; p <= GarageCore.POSTI; p++) {
            let x = '', giro = 0;
            do {
                const h = await hmac(segreto, ['garage-pin', GarageCore.nn(p), versioni[GarageCore.nn(p)] || 0, giro++].join('|'));
                x = String(new DataView(h.buffer, h.byteOffset).getUint32(0) % 10000).padStart(4, '0');
            } while (usati.has(x));
            usati.add(x);
            pin[GarageCore.nn(p)] = x;
        }
        return { codice, pin };
    }
    GarageCore.abbinamento = abbinamento;
    const chiavi = new Map();
    function chiaveTablet(codice, pinTablet) {
        const id = codice + '|' + pinTablet;
        let k = chiavi.get(id);
        if (!k) {
            k = crypto.subtle.importKey('raw', te.encode(codice + ':' + pinTablet), 'PBKDF2', false, ['deriveKey'])
                .then(m => crypto.subtle.deriveKey({ name: 'PBKDF2', salt: te.encode('alpstay-garage'), iterations: 150000, hash: 'SHA-256' }, m, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']));
            chiavi.set(id, k);
        }
        return k;
    }
    /** Impronta: cambia se cambiano i dati o il PIN, cosi' si riscrive solo quando serve. */
    async function impronta(codice, pinTablet, s) {
        return b64(await hmac(codice + ':' + pinTablet, canonico(s))).slice(0, 22);
    }
    GarageCore.impronta = impronta;
    async function cifra(codice, pinTablet, s) {
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(s.posto) }, await chiaveTablet(codice, pinTablet), te.encode(JSON.stringify(s)));
        return { v: 1, h: await impronta(codice, pinTablet, s), iv: b64(iv), ct: b64(new Uint8Array(ct)) };
    }
    GarageCore.cifra = cifra;
    async function decifra(codice, pinTablet, posto, b) {
        const x = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un64(b.iv), additionalData: te.encode(posto) }, await chiaveTablet(codice, pinTablet), un64(b.ct));
        return JSON.parse(new TextDecoder().decode(x));
    }
    GarageCore.decifra = decifra;
    /** Il posto che si apre con questo PIN, oppure null. */
    async function trovaPosto(codice, pinTablet, buste) {
        for (const posto of Object.keys(buste).sort()) {
            const b = buste[posto];
            if (!b?.ct)
                continue;
            try {
                return await decifra(codice, pinTablet, posto, b);
            }
            catch { /* non e' il suo */ }
        }
        return null;
    }
    GarageCore.trovaPosto = trovaPosto;
})(GarageCore || (GarageCore = {}));
