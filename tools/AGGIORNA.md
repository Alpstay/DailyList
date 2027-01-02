# Aggiornamento dei dati La Scatola → piattaforma arrivi/partenze

Procedura per l'attività pianificata che riscrive `scatola.json`. La **chiave** per
cifrare NON è in questo repository (è pubblico): viene data nel testo dell'attività.

## Regole

- Gli ID ricevuti da Slope / La Scatola non si modificano mai: si copiano identici.
  `tools/costruisci.py` rifiuta un ID che non abbia la forma di un UUID, proprio per
  far fallire la costruzione se qualcosa è stato trascritto male.
- Il repository è pubblico: i soggiorni si pubblicano solo cifrati. In chiaro restano
  soltanto data di generazione, finestra e freschezza, che servono alla pagina per
  accendere il semaforo prima di decifrare.
- Si pubblicano **solo** `scatola.json` e `scatola-ver.txt` (una riga con l'ora di
  generazione, scritta da `costruisci.py`: i telefoni la leggono ogni minuto e
  scaricano `scatola.json` solo quando cambia). Non toccare `index.html` né `tools/`.
- Se La Scatola non risponde, o `tools/verifica.py` non finisce con `verifica OK`:
  **non pubblicare**. La pagina online continua con l'ultimo file riuscito, e un
  elenco di un'ora fa è meglio di uno sbagliato.

## Dati

- Tre strutture, `property_id` da copiare identici:
  Saslong `33333333-3333-4333-8333-333333333333` ·
  Hartmann `22222222-2222-4222-8222-222222222222` ·
  Acadia `11111111-1111-4111-8111-111111111111`.
- `G` = oggi nel fuso Europe/Rome (AAAA-MM-GG).
- Finestra: soggiorni che toccano i 30 giorni da `G`. Acadia d'autunno è chiusa e
  risulta a zero: è corretto, non è un errore.

## Passi

1. **Lettura**: `query_curated_view` sulla vista `curated_operational_stays` con
   - `property_id in [i tre id]`
   - `departure gte G`
   - `arrival lte G+30`
   - `booking_status neq CANCELLED`
   - `order_by arrival asc`, `limit 500`

   Segui `next_cursor` finché non è nullo. Il sistema salva su file le risposte
   grandi: annota i percorsi, servono al passo 2. **Non ricopiare** i dati a mano.

   Se l'ultima pagina arriva nel messaggio invece che su file, rileggi la stessa
   query con `order_by arrival desc`: la prima pagina in ordine inverso copre la
   coda e di solito finisce su file. Il costruttore scarta i doppioni per
   `reservation_id`, quindi le pagine possono sovrapporsi senza danno.

2. **Intestatari**: `query_curated_view` sulla vista `curated_guest_stays` con
   - `property_id in [i tre id]`
   - `stay_end gte G`
   - `stay_start lte G+30`
   - `is_primary_guest eq true`
   - `order_by stay_start asc`, `limit 500`

   Serve solo il nome dell'intestatario, che la reception usa per riconoscere la
   prenotazione: un numero di stanza da solo non dice a chi si sta cambiando camera.
   Vale lo stesso trucco dell'ordine inverso per la coda. **Attenzione**: Slope ha
   il nome solo per gli ospiti gia' registrati, cioe' in pratica da quando fanno il
   check-in. Le prenotazioni future restano quasi tutte senza nome: e' normale, non
   e' un errore, e il costruttore lo dice nella riga RIEPILOGO.

   Se la risposta e' piccola arriva nel messaggio invece che su file, e i dati non
   si ricopiano a mano: in quel caso togli il filtro `is_primary_guest`, perche' il
   costruttore legge i campi `primary_guest_*`, presenti su ogni riga. Se anche
   cosi' resta nel messaggio (fuori stagione sono pochissime righe), passa `""` al
   posto dell'elenco dei file: la piattaforma mostra il numero di stanza senza nome
   finche' gli ospiti non si registrano. Non e' un errore e non ferma i passi dopo.

3. **Letti**: `query_curated_view` sulla vista `curated_beds_daily` con
   - `property_id in [i tre id]`
   - `departure gte G`
   - `arrival lte G+30`
   - `booking_status neq CANCELLED`
   - `order_by arrival asc`, `limit 500`

   È la disposizione dei letti: decide la biancheria da preparare e il controllo
   prima dell'arrivo. Vale lo stesso trucco dell'ordine inverso per la coda. Le
   prenotazioni senza righe letto in Slope restano senza: è normale.

   **Posti auto (Saslong)**: `query_curated_view` sulla vista `curated_extra_fruitions` con
   - `property_id eq 33333333-3333-4333-8333-333333333333`
   - `extra_service_id eq c87f9801-f262-4181-b9c3-9349af71eb5a` (Posto auto garantito)
   - `date gte G-30`
   - `date lte G+30`
   - `order_by date asc`, `limit 500`

   Poi una seconda lettura, stessa vista, stessa struttura e stesso servizio, con
   `quantity gt 1`, `date gte G-365`, `date lt G-30`. Passa tutti i file al sesto
   argomento, separati da virgola, e segui `next_cursor` se non è nullo.

   Perché indietro nel tempo: Slope può scrivere tutte le notti in una riga sola
   (quantità 3 = 3 notti di un'auto) datata all'arrivo o al giorno della vendita.
   Leggendo solo da oggi, l'auto sparirebbe dal garage mentre è ancora dentro.

   Serve alla scheda Garage e ai tablet dei posti auto. Chiedi il
   salvataggio su file (`_save_result_to_file: true`). Se resta nel messaggio, non
   ricopiarla: ometti il sesto argomento al passo 4 e il costruttore tiene i posti
   auto del file precedente. Non è un errore e non ferma i passi dopo.

4. **Costruzione**, dalla cartella del repository:

   ```
   python3 tools/costruisci.py "<CHIAVE>" scatola.json "soggiorni1.txt,..." "intestatari1.txt,..." "letti1.txt,..." "parcheggi1.txt,parcheggi2.txt"
   ```

   Legge le righe `RIEPILOGO` su stderr: il totale deve coincidere con `page.total`.
   Se manca il modulo `cryptography`, installalo con
   `pip install --break-system-packages cryptography`.

5. **Verifica**:

   ```
   python3 tools/verifica.py "<CHIAVE>" scatola.json
   ```

   Deve finire con `verifica OK`. Controlla fra l'altro che i soggiorni e i nomi non
   siano finiti in chiaro, che nessuna camera risulti con più di 8 posti letto
   (segno che le pagine dei letti sono state contate due volte) e che i dati di
   La Scatola non siano vecchi di più di tre ore — un file appena scritto può
   comunque contenere risposte lette molto prima.

   Una riga `avviso:` dopo `verifica OK` non blocca: si pubblica. «Nessun movimento
   per oggi» è un avviso, non un errore — fuori stagione le case sono chiuse e la
   finestra contiene solo prenotazioni future. Restano errori bloccanti l'elenco
   vuoto e il file segnato `incompleta`, che è il modo giusto di riconoscere un
   elenco troncato (confronto fra i soggiorni scritti e `page.total`).

6. **Pubblicazione**: `git add scatola.json scatola-ver.txt`, commit `Dati La Scatola <AAAA-MM-GG HH:MM>`,
   `git push origin HEAD:main`. Poi controlla con `git log origin/main -1` che il
   commit sia arrivato.

   Se il push è rifiutato perché il repository è cambiato nel frattempo, non fare
   rebase né merge: copia `scatola.json` e `scatola-ver.txt` fuori dal repository, `git fetch origin main`,
   `git reset --hard origin/main`, rimetti i due file al loro posto, poi di nuovo add,
   commit e push. Una volta sola.

## La chiave

La stessa chiave sta in due posti e deve coincidere:

- nel testo dell'attività pianificata (per cifrare);
- in Firebase, nodo `config/chiaveScatola` (per decifrare dalla pagina, dopo l'accesso).

Se le due divergono, la pagina scrive «I dati non si aprono con la chiave presente».
Per cambiarla: prima aggiorna Firebase, poi il testo dell'attività, poi fai girare
l'attività a mano.
