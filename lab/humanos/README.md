# LAB · humanos — la portada para personas

> Preview en el LAB. No toca `MYaelMendez/MYaelMendez.github.io`. `noindex`.

Copia de la portada live (`MYaelMendez/MYaelMendez.github.io@gh-pages`, `index.html`, leída el 2026-12-01)
con una capa para personas **encima**. La capa para agentes sigue completa, más abajo.

## Qué cambia
1. **Una frase** bajo el título: qué es, para quién, qué obtienes. *(BORRADOR, pendiente de Yæl)*
2. **Tres puertas**: Aprende (Diplomado + sala de films) · Forkea (el repo) · Empieza tu negocio (→ `lab/sovaereign/`). *(copy BORRADOR)*
3. **“Apunta tu agente hacia mí”**: copia la dirección de `estate.json` con una línea para pegar en tu agente. (No hay `llms.txt` en la raíz del sitio live, así que solo va `estate.json`.)
4. **Orden nuevo**: puertas → soværeign → films → el pet de Asimov → capa para agentes (tickers, KPIs, la regla, consola, atlas, el estado completo, recibos) → apoyo/referral al final.

## Qué NO cambia
- Ningún número: todos salen de `estate.json`, leído **en vivo** desde `https://myaelmendez.github.io/estate.json` (nunca copiado).
- El logo æ (`assets/brand/ae-neon-logo-clone.svg`) no se redibuja ni recolorea.
- Scripts del live intactos (estado, atlas, registro, tickers, pet, three.js).

## Rutas
`<base href="https://myaelmendez.github.io/">`: los assets y `estate.json` se leen del sitio live
(GitHub Pages envía `Access-Control-Allow-Origin: *`). Los enlaces del LAB son absolutos a
`lutheraninstitute.github.io/aeee-lab/lab/…`.

## Notas
- En móvil (≤620 px) el pet del hero se oculta para que la frase y las puertas queden arriba; el pet completo sigue en su propia sección.
- En el live hay un comentario JS suelto antes del `<script type="module">` que se ve como texto; aquí quedó como comentario HTML.

HUMAN://ROOT · Yæl decide el merge.
