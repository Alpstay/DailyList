"use strict";
/* =========================================================
   GARAGE · pagina del tablet di un posto auto
   posto.html?posto=07#codice — ogni tablet ha il suo indirizzo e il suo PIN.
   Non entra nella DailyList: legge solo il proprio posto, cifrato. Il PIN si
   scrive una volta; dopo un riavvio la pagina si riapre da sola.
   ========================================================= */
var GarageTablet;
(function (GarageTablet) {
    var C = GarageCore;
    const DB = 'https://dailylistsas-default-rtdb.europe-west1.firebasedatabase.app';
    const posto = (new URLSearchParams(location.search).get('posto') || '').padStart(2, '0');
    const codice = decodeURIComponent(location.hash.slice(1)).trim();
    const valido = /^(0[1-9]|10)$/.test(posto) && codice.length >= 12;
    const el = (id) => document.getElementById(id);
    const memoria = {
        leggi(k) { try {
            return localStorage.getItem('garage_' + posto + '_' + k);
        }
        catch {
            return null;
        } },
        scrivi(k, v) { try {
            v == null ? localStorage.removeItem('garage_' + posto + '_' + k) : localStorage.setItem('garage_' + posto + '_' + k, v);
        }
        catch { /* memoria non disponibile */ } }
    };
    let pin = memoria.leggi('pin') || '', digitato = '';
    let busta = null, scheda = null;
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
        el('rete').hidden = inLinea;
        if (!scheda)
            return;
        const v = C.vista(scheda, oggi());
        document.body.dataset.stato = v.stato;
        const TITOLI = {
            libero: ['Libero', 'Frei · Free'],
            riservato: ['Riservato', 'Reserviert · Reserved'],
            uscita: ['In partenza oggi', 'Abreise heute · Departing today']
        };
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
    }
    async function tasto(t) {
        if (t === '⌫')
            digitato = digitato.slice(0, -1);
        else if (digitato.length < 4)
            digitato += t;
        tastiera();
        if (digitato.length < 4)
            return;
        const prova = digitato;
        digitato = '';
        if (!busta) {
            tastiera('Nessun dato ricevuto: controlla il Wi-Fi e riprova');
            return;
        }
        try {
            scheda = await C.decifra(codice, prova, posto, busta);
            pin = prova;
            memoria.scrivi('pin', pin);
            disegna();
        }
        catch {
            tastiera('PIN non corretto');
        }
    }
    async function ricevi(b) {
        if (!b || !b.ct) {
            if (!scheda)
                attesa('In attesa dei dati dalla reception');
            return;
        }
        busta = b;
        memoria.scrivi('busta', JSON.stringify(b));
        if (!pin) {
            tastiera();
            return;
        }
        try {
            const s = await C.decifra(codice, pin, posto, b);
            scheda = s;
            disegna();
        }
        catch {
            pin = '';
            scheda = null;
            memoria.scrivi('pin', null);
            digitato = '';
            tastiera('Il PIN è stato cambiato: scrivi quello nuovo');
        }
    }
    function stato(x) { inLinea = x; el('rete').hidden = x; }
    function collega() {
        flusso?.close();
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
        f.addEventListener('cancel', () => { stato(false); if (!scheda && !busta)
            attesa('Collegamento non ancora autorizzato: avvisa la reception'); });
        f.onerror = () => { stato(false); if (!scheda && !busta)
            attesa('Collegamento non riuscito: controllo il Wi-Fi e riprovo'); };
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
        document.querySelectorAll('.num').forEach(x => { x.textContent = valido ? posto : '--'; });
        if (!valido) {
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
        attesa('Collegamento in corso');
        const salvata = memoria.leggi('busta');
        if (salvata) {
            try {
                void ricevi(JSON.parse(salvata));
            }
            catch { /* copia rovinata: arriva quella nuova */ }
        }
        collega();
        void resta();
        document.addEventListener('visibilitychange', () => { if (!document.hidden)
            void resta(); });
        window.addEventListener('online', collega);
        let g = oggi();
        setInterval(() => {
            if (Date.now() - ultimoSegnale > 90000) {
                stato(false);
                collega();
            }
            if (oggi() !== g) {
                g = oggi();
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
