// Le lettere stanno davvero al centro? Lo misura dai pixel, su una schermata già aperta.
//
// Un riquadro centrato non basta: il testo ci sta dentro dove lo mette il font. Per questo ogni testo di
// una riga che sta accanto a un'icona, o da solo dentro un campo, un pulsante o una pillola, diventa per
// un momento "H" (una lettera alta, senza parti sotto la riga), si fotografa con e senza le lettere, e
// la differenza dice in quali pixel sono. Il loro centro si confronta con quello dell'icona o del
// riquadro (prova della 0.4.0, P6).
'use strict';

const fs = require('node:fs');
const path = require('node:path');

/**
 * Lo scarto ammesso, in punti: uno, perché il browser mette le lettere solo su punti interi, più un
 * decimo per i bordi sfumati. Con il testo ingrandito cresce con le lettere: l'occhio lo giudica in
 * proporzione.
 */
function scartoAmmesso(misuraTesto) {
  return Math.max(1.1, misuraTesto * 0.05);
}

// Nel browser: trova i testi da misurare, li trasforma in "H" e ne dice posto e centro atteso.
function preparaTesti() {
  const visibile = (el) =>
    el.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) ?? true;
  const inFinestra = (r) =>
    r.width > 0 && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth;
  const centro = (r) => r.top + r.height / 2;
  /** Il centro di quello che sta dentro i bordi: una linea solo sotto (la barra in alto) non conta. */
  const centroDentro = (el) => {
    const { borderTopWidth, borderBottomWidth } = getComputedStyle(el);
    return (
      centro(el.getBoundingClientRect()) +
      (parseFloat(borderTopWidth) - parseFloat(borderBottomWidth)) / 2
    );
  };
  const nodiDi = (el) => {
    const nodi = [];
    const giro = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = giro.nextNode(); n; n = giro.nextNode())
      if (n.data.trim() && visibile(n.parentElement)) nodi.push(n);
    return nodi;
  };
  const righeDi = (nodo) => {
    const intervallo = document.createRange();
    intervallo.selectNodeContents(nodo);
    return [...intervallo.getClientRects()].filter((r) => r.width > 0);
  };
  /** Il solo testo di un elemento, se è una riga di una misura sola; altrimenti niente. */
  const unaRiga = (el) => {
    const nodi = nodiDi(el);
    const righe = nodi.flatMap(righeDi);
    if (!righe.length || new Set(righe.map((r) => Math.round(r.bottom))).size > 1) return null;
    const misure = new Set(nodi.map((n) => getComputedStyle(n.parentElement).fontSize));
    return misure.size === 1 ? { nodi, misura: parseFloat([...misure][0]) } : null;
  };
  /** Il primo testo di un blocco allineato in alto: conta la sua prima riga. */
  const primaRiga = (el) => {
    const nodo = nodiDi(el)[0];
    return { nodi: [nodo], misura: parseFloat(getComputedStyle(nodo.parentElement).fontSize) };
  };

  // Lo stesso "in alto", con il nome che gli dà ogni versione del browser.
  const inAlto = ['flex-start', 'flow-start'];

  const trovati = [];
  const aggiungi = (tipo, el, testo, riferimento) =>
    trovati.push({ tipo, el, testo, riferimento, nome: nomeDi(el) });
  const nomeDi = (el) =>
    (
      el.getAttribute('aria-label') ||
      el.placeholder ||
      el.innerText ||
      el.textContent ||
      el.tagName
    )
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 50);

  for (const campo of document.querySelectorAll('input')) {
    if (!visibile(campo) || ['checkbox', 'radio', 'file', 'range', 'date'].includes(campo.type))
      continue;
    const misura = parseFloat(getComputedStyle(campo).fontSize);
    aggiungi('campo', campo, { campo, misura }, campo);
  }

  // Accanto a un'icona: la riga più vicina che le contiene tutte e due. Se le cose sono
  // centrate si guarda il testo di una riga sola; se sono allineate in alto, la prima riga.
  for (const icona of document.querySelectorAll('[data-testid^="icona-"]')) {
    if (!visibile(icona)) continue;
    for (let figlio = icona, riga = icona.parentElement; riga; riga = riga.parentElement) {
      const vicini = [...riga.children].filter((c) => c !== figlio && nodiDi(c).length > 0);
      if (vicini.length > 0) {
        const { flexDirection, alignItems } = getComputedStyle(riga);
        if (flexDirection.startsWith('row'))
          for (const vicino of vicini) {
            const testo =
              alignItems === 'center'
                ? unaRiga(vicino)
                : inAlto.includes(alignItems) && primaRiga(vicino);
            if (testo) aggiungi('icona', vicino, testo, icona);
          }
        break;
      }
      if (nodiDi(riga).length > 0) break;
      figlio = riga;
    }
  }

  // Da solo in un riquadro che si vede (bordo o fondo) con lo stesso spazio sopra e sotto.
  for (const el of document.querySelectorAll('body *')) {
    if (el.matches('input, textarea, svg, svg *') || !visibile(el)) continue;
    const stile = getComputedStyle(el);
    const bordo = parseFloat(stile.borderTopWidth) > 0 && parseFloat(stile.borderBottomWidth) > 0;
    const fondo = stile.backgroundColor !== 'rgba(0, 0, 0, 0)';
    if ((!bordo && !fondo) || stile.paddingTop !== stile.paddingBottom) continue;
    const r = el.getBoundingClientRect();
    if (r.height > 160 || r.width < 8) continue;
    const testo = unaRiga(el);
    if (testo && el.querySelectorAll('input').length === 0) aggiungi('riquadro', el, testo, el);
  }

  /** Tutto in vista: non sotto la barra del menu, né oltre il bordo di una zona che scorre. */
  const scoperto = (el, r) =>
    inFinestra(r) &&
    [r.top + 1, r.bottom - 1].every((y) => {
      const sopra = document.elementFromPoint(r.left + r.width / 2, y);
      return sopra !== null && (el.contains(sopra) || sopra.contains(el));
    });
  // Vale solo il testo che il disegno vuole al centro: la sua riga lo è già. Un blocco dell'agenda con
  // il nome in alto, o un pulsante con l'icona sopra la scritta, no.
  const daMisurare = trovati.filter(({ el, testo, riferimento }) => {
    // Sotto i 12 punti c'è solo la carta fedeltà in miniatura: è un disegno, non un testo da leggere.
    if (testo.misura < 12) return false;
    const riga = testo.campo ? el.getBoundingClientRect() : righeDi(testo.nodi[0])[0];
    const atteso = riferimento.getBoundingClientRect();
    return (
      Math.abs(centro(riga) - centroDentro(riferimento)) <= 2 &&
      scoperto(el, riga) &&
      inFinestra(atteso)
    );
  });
  for (const { testo } of daMisurare) {
    if (testo.campo) {
      // Le password restano puntini: sono quelli che si vedono.
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(
        testo.campo,
        testo.campo.type === 'number' ? '1' : 'H',
      );
    } else {
      // Un testo su più righe resta alto uguale: se si accorciasse, la pagina potrebbe disporsi in un
      // altro modo (il pulsante di un modulo torna fisso) e le lettere non sarebbero più lì.
      const { parentElement: blocco } = testo.nodi[0];
      blocco.style.minHeight = `${blocco.getBoundingClientRect().height}px`;
      for (const nodo of testo.nodi) nodo.data = 'H';
    }
  }
  // I posti si rileggono a ogni misura: la pagina può ancora muoversi di qualche punto (una fascia che
  // arriva, il pulsante fisso che si sistema) e con quelli presi all'inizio ogni misura sbaglierebbe.
  window.postiCentratura = () =>
    daMisurare.map(({ tipo, testo, riferimento, nome }) => {
      let r = testo.campo ? testo.campo.getBoundingClientRect() : righeDi(testo.nodi[0])[0];
      // Dentro il bordo: se ha il colore del testo sparisce con lui, e sembrerebbe una lettera.
      if (testo.campo) r = new DOMRect(r.x + 4, r.y + 4, r.width - 8, r.height - 8);
      return {
        tipo,
        nome,
        misura: testo.misura,
        atteso: centroDentro(riferimento),
        r: r && { x: r.left, y: r.top, larga: r.width, alta: r.height },
      };
    });
  return daMisurare.length;
}

// Nel browser: la riga di pixel più alta e più bassa in cui le due immagini sono diverse.
async function misuraDifferenze({ prima, dopo, posti, scala }) {
  const pixel = async (base64) => {
    const byte = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const immagine = await createImageBitmap(new Blob([byte], { type: 'image/png' }));
    const tela = new OffscreenCanvas(immagine.width, immagine.height);
    const disegno = tela.getContext('2d', { willReadFrequently: true });
    disegno.drawImage(immagine, 0, 0);
    return { larga: immagine.width, alta: immagine.height, disegno };
  };
  const [a, b] = await Promise.all([pixel(prima), pixel(dopo)]);
  return posti.map((r) => {
    if (!r) return null;
    const x0 = Math.max(0, Math.floor(r.x * scala));
    const x1 = Math.min(a.larga, Math.ceil((r.x + r.larga) * scala));
    const y0 = Math.max(0, Math.floor(r.y * scala));
    const y1 = Math.min(a.alta, Math.ceil((r.y + r.alta) * scala));
    if (x1 <= x0 || y1 <= y0) return null;
    const larga = x1 - x0;
    const [primaDi, dopoDi] = [a, b].map(
      (i) => i.disegno.getImageData(x0, y0, larga, y1 - y0).data,
    );
    const righe = [];
    for (let y = 0; y < y1 - y0; y++) {
      let massima = 0;
      for (let i = y * larga * 4; i < (y + 1) * larga * 4; i++)
        massima = Math.max(massima, Math.abs(primaDi[i] - dopoDi[i]));
      righe.push(massima);
    }
    const piena = Math.max(0, ...righe);
    if (piena < 24) return null; // coperto da altro, o dello stesso colore del fondo
    const quota = righe.map((v) => v / piena);
    const su = quota.findIndex((q) => q > 0.15);
    const giu = quota.findLastIndex((q) => q > 0.15);
    // Il bordo sfumato conta per la parte coperta.
    return (y0 + (su + 1 - quota[su] + giu + quota[giu]) / 2) / scala;
  });
}

/**
 * Lo scarto di ogni testo della schermata dal centro della sua icona o del suo riquadro, in punti
 * (positivo = più in basso). Cambia i testi della pagina: va fatto per ultimo.
 */
async function misuraCentratura(pagina, scala) {
  if ((await pagina.evaluate(preparaTesti)) === 0) return [];
  // Senza comprimere: le due immagini servono solo qui, e su un tablet costavano mezzo secondo l'una.
  const cdp = await pagina.context().newCDPSession(pagina);
  const { width } = pagina.viewportSize();
  const foto = async (clip) => {
    // Il cambio appena fatto deve essere già sullo schermo.
    await pagina.evaluate(
      () => new Promise((fatto) => requestAnimationFrame(() => requestAnimationFrame(fatto))),
    );
    const { data } = await cdp.send('Page.captureScreenshot', {
      format: 'png',
      optimizeForSpeed: true,
      clip,
    });
    return data;
  };
  const misura = async () => {
    const testi = await pagina.evaluate(() => window.postiCentratura());
    // Solo la fascia con i testi, alla densità del dispositivo. Comincia a un multiplo di 8 punti: con
    // tutte le densità dell'elenco (anche 2,625) è un pixel intero, e l'immagine non si ricampiona.
    const righe = testi.flatMap(({ r }) => (r ? [r] : []));
    const alto = Math.max(0, Math.floor(Math.min(...righe.map((r) => r.y)) / 8) * 8);
    const basso = Math.ceil(Math.max(...righe.map((r) => r.y + r.alta)) / 8) * 8;
    const clip = { x: 0, y: alto, width, height: basso - alto, scale: scala };
    const prima = await foto(clip);
    const trasparenti = await pagina.addStyleTag({
      content:
        '*, *::placeholder { caret-color: transparent !important; color: transparent !important; -webkit-text-fill-color: transparent !important; transition: none !important }',
    });
    const dopo = await foto(clip);
    await trasparenti.evaluate((stile) => stile.remove());
    const centri = await pagina.evaluate(misuraDifferenze, {
      prima,
      dopo,
      posti: testi.map(({ r }) => r && { ...r, y: r.y - alto }),
      scala,
    });
    const misure = testi.flatMap(({ tipo, nome, misura: punti, atteso }, i) =>
      centri[i] === null
        ? []
        : [
            {
              tipo,
              nome,
              misura: punti,
              scarto: Math.round((centri[i] + alto - atteso) * 100) / 100,
            },
          ],
    );
    return { misure, visti: righe.length };
  };
  // Con il computer carico una foto può arrivare con un pezzo non ancora disegnato, e la differenza
  // prende il pezzo che manca per una lettera; oppure la pagina si è mossa tra le due foto. Uno scarto
  // vero c'è in tutte le misure: prima di dirlo si rimisura, e basta una misura giusta. Una misura a cui
  // manca un testo (la pagina l'ha tolto) non assolve quelle di prima. Le schermate a posto si misurano
  // una volta sola.
  let ultima = await misura();
  for (let altre = 0; altre < 5 && fuoriCentro(ultima.misure).length > 0; altre++) {
    const nuova = await misura();
    if (nuova.visti >= ultima.visti) ultima = nuova;
  }
  return ultima.misure;
}

/** I testi fuori centro oltre lo scarto ammesso, già scritti per il riepilogo. */
function fuoriCentro(misure) {
  return misure
    .filter(({ misura, scarto }) => Math.abs(scarto) > scartoAmmesso(misura))
    .map(
      ({ tipo, nome, misura, scarto }) =>
        `"${nome}" (${tipo}, ${misura} px): ${Math.abs(scarto)} px troppo in ${scarto > 0 ? 'basso' : 'alto'}`,
    );
}

/**
 * Il controllo controlla davvero? Un campo e una riga con icona, con Barlow com'esce dal pacchetto,
 * devono risultare fuori centro; con quello dell'app no. Restituisce che cosa non torna.
 */
async function provaCentratura(browser) {
  const radice = path.resolve(__dirname, '..');
  const conFont = async (file) => {
    const pagina = await browser.newPage({ viewport: { width: 300, height: 200 } });
    const dati = fs.readFileSync(path.join(radice, file)).toString('base64');
    await pagina.setContent(`<style>
      @font-face { font-family: prova; src: url(data:font/ttf;base64,${dati}) }
      * { font: 16px prova; box-sizing: border-box; margin: 0 }
      input { display: block; width: 200px; height: 56px; padding: 12px; border: 1px solid }
      div { display: flex; align-items: center; height: 44px }
      svg { display: block; width: 20px; height: 20px }
    </style>
    <input aria-label="Campo"><input aria-label="Password" type="password">
    <div><svg data-testid="icona-prova"><rect width="20" height="20" /></svg><span>Riga</span></div>`);
    await pagina.evaluate(() => document.fonts.ready);
    const misure = await misuraCentratura(pagina, 1);
    await pagina.close();
    return { quante: misure.length, fuori: fuoriCentro(misure) };
  };
  const originale = await conFont(
    'node_modules/@expo-google-fonts/barlow/500Medium/Barlow_500Medium.ttf',
  );
  const nostro = await conFont('assets/font/Barlow_500Medium.ttf');
  const guai = nostro.fuori.map((f) => `con il font dell'app: ${f}`);
  if (originale.fuori.length !== 3 || nostro.quante !== 3)
    guai.push(
      `il controllo non vede più il difetto: ${originale.fuori.length} testi su 3 fuori centro con il font originale, ${nostro.quante} misurati con il nostro`,
    );
  return guai;
}

module.exports = { provaCentratura, fuoriCentro, misuraCentratura, scartoAmmesso };
