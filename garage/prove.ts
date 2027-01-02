/* Prove del motore: node garage/prove.ts  (dopo `tsc -p garage`) */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const C: any = new Function(readFileSync(new URL('../garage-core.js', import.meta.url), 'utf8') + ';return GarageCore;')();
const O = (id: string, cin: string, cout: string, n = 1, x: object = {}) => ({ id, cin: '2027-01-' + cin, cout: '2027-01-' + cout, n, ...x });
const OGGI = '2027-01-10', M = { oggi: OGGI, ora: '10:00' }, S = { oggi: OGGI, ora: '14:15' };
const corri = (o: any[], ass: any = {}, bl: any = {}, completo = true) => C.assegna(o, ass, bl, OGGI, completo);
/** Nessuna auto sopra un'altra. */
const pulito = (o: any[], ass: any, bl: any = {}) => {
  const occ = C.occupazioni(o, ass, bl, OGGI);
  for (const a of occ) for (const b of occ) if (a !== b && a.p === b.p) assert(!(a.da < b.a && b.da < a.a), `posto ${a.p}: ${a.id} e ${b.id}`);
};
const prove: Record<string, () => void | Promise<void>> = {
  'dieci auto, dieci posti diversi; l\'undicesima resta senza'() {
    const o = Array.from({ length: 11 }, (_, i) => O('o' + i, '12', '14'));
    const r = corri(o); pulito(o, r.ass); assert.equal(r.senza.length, 1);
  },
  'partenza e arrivo nello stesso giorno usano lo stesso posto'() {
    const r = corri([O('a', '11', '13'), O('b', '13', '15')]); assert.deepEqual([r.ass.a.p, r.ass.b.p], [[1], [1]]);
  },
  'rieseguire non cambia niente, una nuova prenotazione non sposta le altre'() {
    const o = [O('a', '11', '13'), O('b', '12', '15', 2)], r = corri(o);
    assert.equal(C.canonico(corri(o, r.ass).ass), C.canonico(r.ass));
    const s = corri([O('z', '11', '20'), ...o], r.ass); assert.deepEqual([s.ass.a.p, s.ass.b.p], [r.ass.a.p, r.ass.b.p]);
  },
  'ID di Slope identici'() {
    const id = '4b7c2afc-97cd-47fd-b00b-71628179f4a9'; assert.deepEqual(Object.keys(corri([O(id, '11', '12')]).ass), [id]);
  },
  'ridistribuisce gli arrivi futuri prima di lasciare fuori un\'auto'() {
    const pieni = Array.from({ length: 8 }, (_, i) => O('p' + i, '11', '20'));
    const o = [...pieni, O('a', '11', '13'), O('b', '14', '16'), O('c', '11', '16')];
    const ass: any = { a: { p: [9] }, b: { p: [10] } }; pieni.forEach((x, i) => ass[x.id] = { p: [i + 1] });
    const r = corri(o, ass); pulito(o, r.ass); assert.equal(r.senza.length, 0);
  },
  'chi e\' in casa o fissato a mano non si muove; il conflitto si segnala'() {
    const o = [O('a', '08', '14'), O('b', '12', '15')];
    const r = corri(o, { a: { p: [3] }, b: { p: [3], m: 1 } });
    assert.deepEqual([r.ass.a.p, r.ass.b.p], [[3], [3]]); assert.equal(r.conflitti.length, 1);
  },
  'soggiorno prolungato: l\'arrivo successivo cambia posto'() {
    const o = [O('a', '08', '14'), O('b', '12', '15')], r = corri(o, { a: { p: [3] }, b: { p: [3] } });
    assert.deepEqual(r.ass.a.p, [3]); assert.notEqual(r.ass.b.p[0], 3); pulito(o, r.ass);
  },
  'annullata: sparisce; elenco incompleto: resta'() {
    assert.deepEqual(corri([], { a: { p: [1] } }).ass, {}); assert.deepEqual(corri([], { a: { p: [1] } }, {}, false).ass, { a: { p: [1] } });
  },
  'posto bloccato a mano: nessuno ci finisce sopra'() {
    const bl: any = {}; for (let p = 1; p < 10; p++) bl['m' + p] = { p, da: '2027-01-10', a: '2027-01-20', t: 'x' };
    assert.deepEqual(corri([O('a', '11', '13')], {}, bl).ass.a.p, [10]);
    assert.equal(C.sposta([O('a', '11', '13')], { a: { p: [10] } }, bl, OGGI, 'a', 0, 2).ok, false);
  },
  'spostamento: posto libero, scambio, auto dello stesso ordine, rifiuto'() {
    const o = [O('a', '09', '13'), O('b', '09', '13'), O('c', '12', '14', 2)], ass = { a: { p: [1] }, b: { p: [2] }, c: { p: [3, 4] } };
    assert.deepEqual(C.sposta(o, ass, {}, OGGI, 'a', 0, 7).ass.a, { p: [7], m: 1 });
    const s = C.sposta(o, ass, {}, OGGI, 'a', 0, 2).ass; assert.deepEqual([s.a.p, s.b.p], [[2], [1]]);
    assert.deepEqual(C.sposta(o, ass, {}, OGGI, 'c', 0, 4).ass.c.p, [4, 3]);
    const q = C.sposta(o, { a: { p: [0] }, b: { p: [2] }, c: { p: [3, 4] } }, {}, OGGI, 'a', 0, 2); assert.deepEqual(q, { ok: false, con: 'b' });
  },
  'orari: posto fino alle 14, cambio alle 14:15, arrivo dalle 15'() {
    const o = [O('a', '08', '10', 1, { guest: 'Rossi Mario' }), O('b', '10', '12', 1, { guest: 'DE LUCA ANNA' })], ass = { a: { p: [1] }, b: { p: [1], t: 'BZ 123' } };
    const s = C.scheda(1, o, ass, {}, OGGI, '2027-01-17'), a = (ora: string, oggi = OGGI) => C.vista(s, { oggi, ora });
    assert.deepEqual([a('00:05').stato, a('00:05').testo, a('00:05').poi.t], ['uscita', 'Mario R.', 'BZ 123']);
    assert.equal(a('14:14').testo, 'Mario R.'); assert.deepEqual([a('14:15').stato, a('14:15').testo, a('14:15').poi], ['riservato', 'BZ 123', undefined]);
    assert.equal(a('10:00', '2027-01-11').stato, 'riservato'); assert.equal(a('14:14', '2027-01-12').stato, 'uscita'); assert.equal(a('14:15', '2027-01-12').stato, 'libero');
    assert.equal(C.nomeBreve('DE LUCA ANNA'), 'Anna D.'); assert.equal(C.nomeBreve(''), ''); assert(!JSON.stringify(s).includes('Rossi'));
    assert.deepEqual([C.adesso(new Date('2027-01-10T13:14:59Z')).ora, C.adesso(new Date('2027-07-10T12:15:00Z')).ora, C.adesso(new Date('2027-01-09T23:05:00Z'))], ['14:14', '14:15', { oggi: OGGI, ora: '00:05' }]);
  },
  'check-out in Slope il giorno di partenza: il posto resta fino alle 14'() {
    const p = [O('a', '08', '10', 1, { partito: true, guest: 'Rossi Mario' })], s = C.scheda(1, p, { a: { p: [1] } }, {}, OGGI, '2027-01-17');
    assert.equal(C.vista(s, M).stato, 'uscita'); assert.equal(C.vista(s, S).stato, 'libero');
    const q = [O('a', '08', '13', 1, { partito: true })]; assert.equal(C.vista(C.scheda(1, q, { a: { p: [1] } }, {}, OGGI, '2027-01-17'), M).stato, 'libero');
  },
  'auto uscita a mano libera subito; chi arriva oggi si vede gia\''() {
    const o = [O('a', '08', '10'), O('b', '10', '12')], ass = { a: { p: [1], f: { p01: OGGI + ' 09:00' } }, b: { p: [1], t: 'X' } };
    const v = C.vista(C.scheda(1, o, ass, {}, OGGI, '2027-01-17'), M); assert.deepEqual([v.stato, v.poi.t], ['libero', 'X']);
    assert.deepEqual(corri([O('a', '08', '13'), O('b', '10', '12')], { a: { p: [1], f: { p01: OGGI + ' 09:00' } } }).ass.b.p, [1]);
  },
  'al mattino un\'auto gia\' in casa non finisce sul posto di chi parte alle 14'() {
    const IERI = '2027-01-09', o = [O('a', '08', '10'), O('b', '09', '12')];
    assert.notEqual(C.assegna(o, { a: { p: [1] } }, {}, OGGI, true, false, IERI).ass.b.p[0], 1);
    assert.equal(C.assegna(o, { a: { p: [1] } }, {}, OGGI, true, false, OGGI).ass.b.p[0], 1);
    const x = { a: { p: [1] }, b: { p: [2] } }, m = C.sposta(o, x, {}, OGGI, 'b', 0, 1, IERI); assert.deepEqual([m.ass.a.p, m.ass.b.p], [[2], [1]]);
    const p = C.sposta(o, x, {}, OGGI, 'b', 0, 1, OGGI); assert.deepEqual([p.ass.a.p, p.ass.b.p], [[1], [1]]);
    assert.equal(C.assegna(o, p.ass, {}, OGGI, true, false, OGGI).conflitti.length, 0);
  },
  'fuori dalle 14:15 nessun posto gia\' dato cambia da solo'() {
    const o = [O('a', '08', '14'), O('b', '12', '15')], ass = { a: { p: [3] }, b: { p: [3] } };
    const r = C.assegna(o, ass, {}, OGGI, true, false); assert.deepEqual(r.ass.b.p, [3]); assert.equal(r.conflitti.length, 1);
    assert.notEqual(C.assegna(o, ass, {}, OGGI, true, true).ass.b.p[0], 3);
    assert.equal(C.assegna([...o, O('c', '11', '12')], ass, {}, OGGI, true, false).ass.c.p[0] > 0, true);
    const pieni = Array.from({ length: 8 }, (_, i) => O('p' + i, '11', '20')), x: any = { u: { p: [9] }, v: { p: [10] } }; pieni.forEach((y, i) => x[y.id] = { p: [i + 1] });
    const l = (da: string) => [...pieni, O('u', '11', '13'), O('v', '14', '16'), O('w', da, '16')];
    assert.equal(C.assegna(l('11'), x, {}, OGGI, true, false).senza.length, 1); assert.equal(C.assegna(l('11'), x, {}, OGGI, true, true).senza.length, 0);
    assert.equal(C.assegna(l('10'), x, {}, OGGI, true, false).senza.length, 0);
  },
  async 'PIN: dieci diversi, ognuno apre solo il suo posto'() {
    for (const k of ['chiave-di-prova-lunga', 'altra-chiave-di-prova', 'terza-chiave-di-prova']) {
      const a = await C.abbinamento(k, {}), pin = Object.values(a.pin) as string[];
      assert.equal(new Set(pin).size, 10); assert(pin.every(x => /^\d{4}$/.test(x))); assert.match(a.codice, /^[a-z2-9]{18}$/);
      if (k[0] !== 'c') continue;
      const buste: any = {}; for (const n of Object.keys(a.pin)) buste[n] = await C.cifra(a.codice, a.pin[n], { posto: n, ev: [] });
      for (const n of Object.keys(a.pin)) assert.equal((await C.trovaPosto(a.codice, a.pin[n], buste)).posto, n);
      const sbagliato = ['0000', '1111', '2222'].find(x => !pin.includes(x)); assert.equal(await C.trovaPosto(a.codice, sbagliato, buste), null);
      const b = await C.abbinamento(k, { '07': 1 }); assert.notEqual(b.pin['07'], a.pin['07']); assert.equal(b.pin['06'], a.pin['06']); assert.equal(b.codice, a.codice);
      assert.equal(await C.trovaPosto(a.codice, b.pin['07'], buste), null);
    }
  },
  'mille situazioni a caso: mai due auto sullo stesso posto'() {
    let x = 7; const r = (n: number) => (x = x * 48271 % 2147483647) % n;
    for (let g = 0; g < 1000; g++) {
      const d = (n: number) => String(n).padStart(2, '0');
      const crea = (i: number) => { const a = 6 + r(18); return O('o' + i, d(a), d(a + 1 + r(6)), 1 + (r(6) ? 0 : 1)); };
      let o = Array.from({ length: 4 + r(16) }, (_, i) => crea(i)), q = corri(o); pulito(o, q.ass); assert.equal(q.conflitti.length, 0);
      o = [...o.filter(() => r(5)), crea(99)]; q = corri(o, q.ass); pulito(o, q.ass); assert.equal(q.conflitti.length, 0);
    }
  }
};
let errori = 0;
for (const [nome, f] of Object.entries(prove)) try { await f(); console.log('ok  ', nome); } catch (e) { errori++; console.log('NO  ', nome, '\n', (e as Error).message); }
process.exitCode = errori ? 1 : 0;
