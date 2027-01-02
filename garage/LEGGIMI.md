# Garage dello Smart Hotel Saslong: 10 posti auto e 10 tablet

| File | Cosa fa |
|---|---|
| `garage/garage-core.ts` → `garage-core.js` | assegnazione dei posti, PIN, cifratura |
| `garage/garage-tablet.ts` → `garage-tablet.js` | pagina del tablet (`posto.html`) |
| `index.html`, scheda Garage | mappa e comandi della reception |

Dopo una modifica ai `.ts`: `tsc -p garage && node garage/prove.ts`. I `.js` non si toccano a mano.
Se cambia `garage-core.js`, cambia anche il numero `?v=` in `index.html`.

## Regole di assegnazione

- Le auto vengono dall'extra "Posto auto garantito" de La Scatola, per ordine. Gli ID non si modificano.
- Il posto vale per tutto il soggiorno. Partenza e arrivo nello stesso giorno possono usare lo stesso posto.
- Chi e' in casa e chi e' stato spostato a mano non si muove mai da solo.
- Gli arrivi futuri si ridistribuiscono solo se altrimenti un'auto resterebbe senza posto.
- "Auto uscita" o il check-out registrato in Slope liberano il posto.

## Regole del database (da aggiungere UNA volta)

Firebase › Realtime Database › Regole: aggiungere questi due blocchi dentro `"rules"`, accanto a
quelli che ci sono gia', **senza cancellare niente**. Poi Pubblica.

```json
"garagetab": {
  "$posto": {
    ".read": true,
    ".write": "auth != null && auth.token.firebase.sign_in_provider === 'password' && $posto.matches(/^(0[1-9]|10)$/)",
    ".validate": "newData.hasChildren(['h','iv','ct']) && newData.child('ct').val().length < 20000"
  }
},
"garagevivi": {
  ".read": "auth != null && auth.token.firebase.sign_in_provider === 'password'",
  "$posto": {
    ".write": "$posto.matches(/^(0[1-9]|10)$/)",
    ".validate": "newData.val() === now"
  }
}
```

`garagetab` si legge senza accesso, ma contiene solo dati cifrati: per aprirli servono il codice nel
link del tablet e il PIN. `garagevivi` contiene solo l'ora dell'ultimo segnale di ogni tablet.

## Tablet: uno per ogni posto auto

1. Reception › Garage › Tablet dei posti auto › **Copia il link dei tablet**. E' uguale per tutti e dieci.
2. Nell'app kiosk: link come pagina iniziale, avvio automatico all'accensione, schermo sempre acceso.
3. Appendere il tablet e scrivere il **PIN di quel posto** (elenco nella stessa scheda). Il tablet
   trova il suo posto e lo ricorda anche dopo un riavvio.
4. Tablet sostituito o spostato: dito fermo 3 secondi sul numero, poi il PIN del nuovo posto.

I dieci PIN sono sempre diversi fra loro. "Nuovo PIN" scollega il tablet di quel posto.

Link e PIN si ricavano da `config/chiaveScatola`: se si cambia quella chiave, cambiano tutti e i
tablet vanno reimpostati.
I tablet si aggiornano finche' almeno una postazione Reception e' aperta; altrimenti tengono gli
ultimi dati, che coprono 7 giorni.
