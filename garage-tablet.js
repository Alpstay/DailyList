"use strict";
/* =========================================================
   GARAGE · pagina dei tablet appesi ai posti auto
   Tutti i tablet aprono lo stesso indirizzo: posto.html#codice. Il PIN dice a
   ognuno qual e' il suo posto. Si scrive una volta; dopo un riavvio il tablet
   ritrova da solo il suo posto. Per cambiarlo: dito fermo 3 secondi sul numero.
   Non entra nella DailyList: legge solo dati cifrati.
   ========================================================= */
var GarageTablet;
(function (GarageTablet) {
    var C = GarageCore;
    const DB = 'https://dailylistsas-default-rtdb.europe-west1.firebasedatabase.app';
    const codice = decodeURIComponent(location.hash.slice(1)).trim();
    const el = (id) => document.getElementById(id);
    const memoria = {
        leggi(k) { try {
            return localStorage.getItem('garage_' + k);
        }
        catch {
            return null;
        } },
        scrivi(k, v) { try {
            v == null ? localStorage.removeItem('garage_' + k) : localStorage.setItem('garage_' + k, v);
        }
        catch { /* memoria non disponibile */ } }
    };
    let posto = memoria.leggi('posto') || '', pin = memoria.leggi('pin') || '', digitato = '', cerco = false, annulla = 0;
    let scheda = null;
    let flusso = null, ultimoSegnale = Date.now(), inLinea = false;
    const oggi = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const giorno = (d, lingua) => new Intl.DateTimeFormat(lingua, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(d + 'T12:00:00Z'));
    const tre = (d) => [giorno(d, 'it-IT'), giorno(d, 'de-DE'), giorno(d, 'en-GB')].join(' · ');
    function schermo(nome) {
        for (const s of ['attesa', 'pin', 'posto'])
            el('s-' + s).hidden = s !== nome;
    }
    function attesa(testo) { el('attesa-testo').textContent = testo; document.body.dataset.stato = ''; schermo('attesa'); }
    function disegna() {
        el('rete').hidden = inLinea || !scheda;
        if (!scheda)
            return;
        const v = C.vista(scheda, oggi());
        document.body.dataset.stato = v.stato;
        const TITOLI = {
            libero: ['Libero', 'Frei · Free'],
            riservato: ['Riservato', 'Reserviert · Reserved'],
            uscita: ['In partenza oggi', 'Abreise heute · Departing today']
        };
        el('numero').textContent = posto;
        el('titolo').textContent = TITOLI[v.stato][0];
        el('titolo2').textContent = TITOLI[v.stato][1];
        el('nome').textContent = v.testo;
        el('nome').hidden = !v.testo;
        el('nome').classList.toggle('lungo', v.testo.length > 14);
        el('fino').textContent = v.stato === 'riservato' ? 'Fino a · Bis · Until' : v.stato === 'libero' ? 'Per parcheggiare chiedi alla reception' : '';
        el('data').textContent = v.stato === 'riservato' ? tre(v.fino) : v.stato === 'libero' ? 'Bitte an der Rezeption fragen · Please ask at reception' : '';
        const poi = v.stato === 'uscita' ? v.poi : undefined;
        el('poi').hidden = !poi;
        el('poi').textContent = poi ? 'Poi · Danach · Next: ' + (poi.t || 'Riservato') : '';
        schermo('posto');
    }
    function tastiera(errore = '') {
        el('pin-cifre').textContent = '●'.repeat(digitato.length) + '○'.repeat(4 - digitato.length);
        el('pin-errore').textContent = errore;
        document.body.dataset.stato = '';
        schermo('pin');
        clearTimeout(annulla);
        if (scheda)
            annulla = window.setTimeout(() => { digitato = ''; disegna(); }, 30000); // toccato per sbaglio: torna com'era
    }
    async function tasto(t) {
        if (cerco)
            return;
        if (t === '⌫')
            digitato = digitato.slice(0, -1);
        else if (digitato.length < 4)
            digitato += t;
        tastiera();
        if (digitato.length === 4)
            await abbina();
    }
    /** Cerca quale dei dieci posti si apre con il PIN scritto. */
    async function abbina() {
        const prova = digitato;
        cerco = true;
        tastiera('Cerco il posto…');
        let esito = '';
        try {
            const buste = {};
            await Promise.all(Array.from({ length: C.POSTI }, (_, i) => C.nn(i + 1)).map(async (n) => {
                const r = await fetch(DB + '/garagetab/' + n + '.json', { cache: 'no-store' });
                if (!r.ok)
                    throw new Error(String(r.status));
                buste[n] = await r.json();
            }));
            const s = await C.trovaPosto(codice, prova, buste);
            if (s) {
                posto = s.posto;
                pin = prova;
                scheda = s;
                memoria.scrivi('posto', posto);
                memoria.scrivi('pin', pin);
                memoria.scrivi('busta', JSON.stringify(buste[posto]));
            }
            else
                esito = Object.values(buste).some(b => b?.ct) ? 'PIN non corretto' : 'La reception non ha ancora inviato i dati: apri la scheda Garage e riprova';
        }
        catch (e) {
            esito = /^40[13]$/.test(e.message) ? 'Collegamento non ancora autorizzato: avvisa la reception' : 'Nessuna rete: controlla il Wi-Fi e riprova';
        }
        cerco = false;
        digitato = '';
        clearTimeout(annulla);
        if (esito) {
            tastiera(esito);
            return;
        }
        disegna();
        collega();
    }
    async function ricevi(b) {
        if (!b?.ct)
            return;
        const mio = posto;
        try {
            const s = await C.decifra(codice, pin, mio, b);
            if (mio !== posto)
                return;
            scheda = s;
            memoria.scrivi('busta', JSON.stringify(b));
            if (el('s-pin').hidden)
                disegna();
        }
        catch {
            if (mio !== posto)
                return;
            flusso?.close();
            flusso = null;
            scheda = null;
            posto = pin = digitato = '';
            for (const k of ['posto', 'pin', 'busta'])
                memoria.scrivi(k, null);
            tastiera('Il PIN è stato cambiato: scrivi quello nuovo');
        }
    }
    function stato(x) { inLinea = x; el('rete').hidden = x || !scheda; }
    function collega() {
        flusso?.close();
        flusso = null;
        if (!posto)
            return;
        ultimoSegnale = Date.now();
        const f = flusso = new EventSource(DB + '/garagetab/' + posto + '.json');
        const vivo = () => { ultimoSegnale = Date.now(); if (!inLinea) {
            stato(true);
            void saluta();
        } };
        f.addEventListener('put', e => {
            vivo();
            const d = JSON.parse(e.data);
            if (d.path === '/')
                void ricevi(d.data);
            else
                collega();
        });
        f.addEventListener('patch', () => collega());
        f.addEventListener('keep-alive', vivo);
        f.addEventListener('cancel', () => stato(false));
        f.onerror = () => stato(false);
    }
    /** Dice alla reception che il tablet e' acceso. */
    async function saluta() {
        try {
            await fetch(DB + '/garagevivi/' + posto + '.json', { method: 'PUT', body: '{".sv":"timestamp"}' });
        }
        catch { /* si riprova fra poco */ }
    }
    async function resta() {
        try {
            await navigator.wakeLock?.request('screen');
        }
        catch { /* ci pensa l'app kiosk */ }
    }
    function avvia() {
        if (codice.length < 12) {
            attesa('Indirizzo non completo: copialo dalla DailyList, scheda Garage › Tablet');
            return;
        }
        const tasti = el('tasti');
        for (const t of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫']) {
            const b = document.createElement(t ? 'button' : 'span');
            b.textContent = t;
            if (t === '⌫')
                b.setAttribute('aria-label', 'Cancella');
            if (t)
                b.addEventListener('click', () => void tasto(t));
            tasti.appendChild(b);
        }
        let premuto = 0;
        const numero = el('lato');
        numero.addEventListener('pointerdown', () => { premuto = window.setTimeout(() => { digitato = ''; tastiera(); }, 3000); });
        for (const x of ['pointerup', 'pointerleave', 'pointercancel'])
            numero.addEventListener(x, () => clearTimeout(premuto));
        numero.addEventListener('contextmenu', e => e.preventDefault());
        if (posto && pin) {
            attesa('Collegamento in corso');
            const salvata = memoria.leggi('busta');
            if (salvata) {
                try {
                    void ricevi(JSON.parse(salvata));
                }
                catch { /* copia rovinata: arriva quella nuova */ }
            }
            collega();
        }
        else
            tastiera();
        void resta();
        document.addEventListener('visibilitychange', () => { if (!document.hidden)
            void resta(); });
        window.addEventListener('online', collega);
        let g = oggi();
        setInterval(() => {
            if (posto && Date.now() - ultimoSegnale > 90000) {
                stato(false);
                collega();
            }
            if (oggi() !== g) {
                g = oggi();
                if (el('s-pin').hidden)
                    disegna();
            }
            const m = new Date().getMinutes() % 4; // pochi pixel: evita l'immagine impressa sullo schermo
            el('s-posto').style.transform = `translate(${[0, 4, 4, 0][m]}px,${[0, 0, 4, 4][m]}px)`;
        }, 30000);
        setInterval(() => { if (inLinea)
            void saluta(); }, 300000);
        setInterval(() => { if (inLinea && new Date().getHours() === 4)
            location.reload(); }, 3600000);
        if ('serviceWorker' in navigator)
            navigator.serviceWorker.register('sw.js').catch(() => { });
    }
    GarageTablet.avvia = avvia;
})(GarageTablet || (GarageTablet = {}));
GarageTablet.avvia();
