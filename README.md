# Storie AI Episodi

Generatore di storie a episodi con intelligenza artificiale, in italiano. Scrivi un'idea (per esempio **Mech vs Aliens**), l'IA crea la bibbia della serie e tu generi gli episodi uno alla volta: titolo, sinossi, scene con dialoghi e cliffhanger.

App web statica (HTML, CSS e JavaScript senza build), pubblicata con GitHub Pages.

## Funzioni principali

- **Nuova serie**: idea, genere, tono, protagonista, antagonista, ambientazione, numero di episodi (3-8). Quattro esempi pronti tra cui Mech vs Aliens.
- **Bibbia della serie**: titolo, logline, sinossi, arco della stagione e personaggi generati dall'IA.
- **Episodi a puntate**: l'IA legge la bibbia e gli episodi precedenti, poi scrive la puntata successiva con 3 scene, dialoghi e finale. Il lettore ha copia testo e download `.txt`.
- **Libreria**: tutte le serie salvate nel browser, con avanzamento.
- **Account locali**: registrazione, accesso, uscita ed eliminazione account. Le password sono salvate **solo come hash Argon2id con sale casuale** (19 MiB, 2 iterazioni, 1 thread). Nessuna password in chiaro.
- **Modalità ospite**: si può provare senza account. Le serie create da ospite passano all'account quando ti registri.
- **Motore locale di riserva**: se l'IA non risponde o hai finito le richieste gratuite, un generatore locale scrive subito l'episodio (senza IA).

## Intelligenza artificiale e sicurezza

- L'IA usa l'API pubblica gratuita e **senza chiave** di Pollinations (`https://text.pollinations.ai/openai`, modello `openai-fast`). Non c'è nessuna chiave o segreto nel codice del browser.
- Il servizio gratuito accetta circa una richiesta ogni 45 secondi per indirizzo IP. L'app mostra il tempo di attesa e propone il motore locale.
- L'hashing Argon2id avviene nel browser con [hash-wasm](https://github.com/Daninet/hash-wasm) 4.13.0, caricato da CDN (jsDelivr, con riserva unpkg) e bloccato con impronta SRI sha384. Non è un segreto: è codice pubblico con licenza MIT.
- Tutti i testi generati o scritti dall'utente vengono inseriti nella pagina con escaping HTML.
- Una Content-Security-Policy limita le connessioni al solo servizio IA.
- Le serie e gli account sono salvati nel `localStorage` di questo browser: non c'è un server. Per questo l'account vale solo su quel dispositivo.

## Struttura

```
index.html            pagina unica
css/styles.css        stile responsive (telefono e computer)
js/app.js             viste, router a hash, eventi
js/auth.js            account e hash Argon2id
js/store.js           salvataggio serie per account
js/ai.js              client IA, prompt, gestione attesa
js/local-engine.js    motore locale senza IA
js/ui.js              utilità di interfaccia
assets/               illustrazione SVG di copertina e icona
```

## Avvio in locale

Serve un server statico qualsiasi, per esempio:

```bash
python3 -m http.server 3000
```

Poi apri `http://localhost:3000`.

## Pubblicazione

Il sito è pubblicato con GitHub Pages dal ramo `main`, cartella principale:

https://matthiasdantone-3ds.github.io/StorieAIEpisodi/

Realizzato per Matthias Dantone, Istituto Tecnico Buonarroti di Trento.
