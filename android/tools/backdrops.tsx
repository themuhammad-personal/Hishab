import { renderToStaticMarkup } from "react-dom/server";
import { writeFileSync, mkdirSync } from "node:fs";
import { Backdrop } from "../../src/components/Backdrop";
const out = process.env.OUT!; mkdirSync(out, { recursive: true });
for (const s of ["home","transactions","dues","wallets","shopping","budget","reports","categories","settings"] as const) {
  const html = renderToStaticMarkup(<Backdrop scene={s} />);
  let svg = html.slice(html.indexOf("<svg"), html.lastIndexOf("</svg>") + 6);
  if (!svg.includes("xmlns=")) svg = svg.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ');
  svg = svg.replace("<svg ", '<svg width="100%" height="100%" ').replace(/<filter[\s\S]*?<\/filter>/g, "").replace(/ filter="url\([^)]*\)"/g, "");
  writeFileSync(`${out}/${s}.svg`, svg.replace(/(<svg[^>]*>)/, "$1<style>/*PIGMENTS*/</style>"));
}
