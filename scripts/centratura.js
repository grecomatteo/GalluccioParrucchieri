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

  // Accanto a un'icona: la riga più vicina che le contiene tutte e due, con le cose centrate.
  for (const icona of document.querySelectorAll('[data-testid^="icona-"]')) {
    if (!visibile(icona)) continue;
    for (let figlio = icona, riga = icona.parentElement; riga; riga = riga.parentElement) {
      const vicini = [...riga.children].filter((c) => c !== figlio && nodiDi(c).length > 0);
      if (vicini.length > 0) {
        const { flexDirection, alignItems } = getComputedStyle(riga);
        if (flexDirection.startsWith('row') && alignItems === 'center')
          for (const vicino of vicini) {
            const testo = unaRiga(vicino);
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
    return Math.abs(centro(riga) - centro(atteso)) <= 2 && scoperto(el, riga) && inFinestra(atteso);
  });
  for (const { testo } of daMisurare) {
    if (testo.campo) {
      // Le password restano puntini: sono quelli che si vedono.
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(
        testo.campo,
        testo.campo.type === 'number' ? '1' : 'H',
      );
    } else for (const nodo of testo.nodi) nodo.data = 'H';
  }
  return daMisurare.map(({ tipo, testo, riferimento, nome }) => {
    let r = testo.campo ? testo.campo.getBoundingClientRect() : righeDi(testo.nodi[0])[0];
    // Dentro il bordo: se ha il colore del testo sparisce con lui, e sembrerebbe una lettera.
    if (testo.campo) r = new DOMRect(r.x + 4, r.y + 4, r.width - 8, r.height - 8);
    return {
      tipo,
      nome,
      misura: testo.misura,
      atteso: centro(riferimento.getBoundingClientRect()),
      r: r && { x: r.left, y: r.top, larga: r.width, alta: r.height },
    };
  });
}

// Nel browser: la riga di pixel più alta e più bassa in cui le due immagini sono diverse.
async function misuraDifferenze({ prima, dopo, posti, scala }) {
  const pixel = async (base64) => {
    const byte = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const immagine = await createImageBitmap(new Blob([byte], { type: 'image/png' }));
    const tela = new OffscreenCanvas(immagine.width, immagine.height);
    const disegno = tela.getContext('2d');
    disegno.drawImage(immagine, 0, 0);
    return disegno.getImageData(0, 0, immagine.width, immagine.height);
  };
  const [a, b] = await Promise.all([pixel(prima), pixel(dopo)]);
  return posti.map((r) => {
    if (!r) return null;
    const x0 = Math.max(0, Math.floor(r.x * scala));
    const x1 = Math.min(a.width, Math.ceil((r.x + r.larga) * scala));
    const y0 = Math.max(0, Math.floor(r.y * scala));
    const y1 = Math.min(a.height, Math.ceil((r.y + r.alta) * scala));
    const righe = [];
    for (let y = y0; y < y1; y++) {
      let massima = 0;
      for (let x = x0; x < x1; x++) {
        const i = (y * a.width + x) * 4;
        for (let c = 0; c < 3; c++)
          massima = Math.max(massima, Math.abs(a.data[i + c] - b.data[i + c]));
      }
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
  const testi = await pagina.evaluate(preparaTesti);
  if (testi.length === 0) return [];
  const foto = async () => (await pagina.screenshot({ caret: 'hide' })).toString('base64');
  const prima = await foto();
  await pagina.addStyleTag({
    content:
      '*, *::placeholder { color: transparent !important; -webkit-text-fill-color: transparent !important; transition: none !important }',
  });
  const dopo = await foto();
  const centri = await pagina.evaluate(misuraDifferenze, {
    prima,
    dopo,
    posti: testi.map((t) => t.r),
    scala,
  });
  return testi.flatMap(({ tipo, nome, misura, atteso }, i) =>
    centri[i] === null
      ? []
      : [{ tipo, nome, misura, scarto: Math.round((centri[i] - atteso) * 100) / 100 }],
  );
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
