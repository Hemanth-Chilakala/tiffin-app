/**
 * Ammamma, her tiffin carrier, the lid button and the small pictures, drawn as SVG markup.
 * Everything here is constant artwork; the only text that comes from content (the name on the tiffin) is escaped.
 */
export const C = {
  mari: "#ffb21c",
  marid: "#f39a05",
  pink: "#d4145a",
  pinkd: "#a90b45",
  pea: "#0a7a6e",
  pead: "#005a51",
  aub: "#2a0b33",
  milk: "#fff4d9",
  ver: "#e8431a",
  verd: "#bd3009",
  skin: "#b06a3f",
  skind: "#93512c",
  hair: "#e4dfe9",
  haird: "#b9b0c4",
} as const;

export type Motif = "bicycle" | "flowers";
export type Icon = "bicycle" | "rain" | "none";

export const escapeXml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const bike = (c: string, w = 7) => {
  const wh = (x: number) =>
    `<g transform="translate(${x} 18)"><circle r="26" fill="none" stroke="${c}" stroke-width="${w}"/><path d="M-26 0H26M0-26V26M-18-18 18 18M18-18-18 18" stroke="${c}" stroke-width="${w * 0.28}"/></g>`;
  return `<g fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${wh(-38)}${wh(38)}<path d="M-38 18-20-20H24L-4 18H-38M-4 18-24-32M38 18 22-34H34"/><path d="M-36-34H-14" stroke-width="${w * 1.5}"/></g>`;
};

const drop = (x: number, y: number, s: number, c: string) =>
  `<path transform="translate(${x} ${y}) rotate(18) scale(${s})" d="M0-22C12-4 12 14 0 16-12 14-12-4 0-22Z" fill="${c}"/>`;
const cloud = (c: string) => `<path d="M-54 22a22 22 0 0 1 2-44 30 30 0 0 1 56-10 26 26 0 0 1 42 16 20 20 0 0 1 4 38Z" fill="${c}"/>`;

export const flower = (x: number, y: number, r: number, a: string, b: string) =>
  `<g transform="translate(${x} ${y})">${Array.from({ length: 8 }, (_, i) => `<ellipse rx="${r * 0.26}" ry="${r * 0.52}" cy="${-r * 0.55}" transform="rotate(${i * 45})" fill="${a}"/>`).join("")}<circle r="${r * 0.3}" fill="${b}"/></g>`;

/** The picture on a question's tier button, in the viewBox -75 -58 150 116. */
export function iconMarkup(icon: Icon): string {
  if (icon === "bicycle") return bike(C.milk, 8);
  if (icon === "rain") return `<g transform="translate(0 -14)">${cloud(C.milk)}</g>${drop(-34, 38, 1, C.mari)}${drop(4, 42, 1, C.mari)}${drop(42, 38, 1, C.mari)}`;
  return "";
}

export const rainDrop = (x: number, y: number) => drop(x, y, 0.9, "#1f9386");

const tier = (y: number, h: number, col: string, dark: string, inner: string) =>
  `<path d="M250 ${y}H510V${y + h - 24}Q510 ${y + h} 486 ${y + h}H274Q250 ${y + h} 250 ${y + h - 24}Z" fill="${col}"/><path d="M474 ${y}H510V${y + h - 24}Q510 ${y + h} 486 ${y + h}H466Z" fill="${dark}"/>${inner}<rect x="241" y="${y - 9}" width="278" height="18" rx="9" fill="${C.milk}"/><path d="M462 ${y - 9}H510a9 9 0 0 1 0 18H458Z" fill="#e6cf9d"/>`;

const hand = (x: number, y: number, f: number) =>
  `<g transform="translate(${x} ${y}) scale(${f} 1)"><path d="M-150 150-52 22" stroke="${C.pinkd}" stroke-width="104" stroke-linecap="round"/><path d="M-112 100-40 8" stroke="${C.skin}" stroke-width="70"/><g stroke-width="9"><path d="M-116 38-60 82" stroke="${C.mari}"/><path d="M-106 25-50 69" stroke="${C.pink}"/><path d="M-96 12-40 56" stroke="${C.mari}"/></g><path d="M-66 30Q-70-22-34-46-8-58 14-38L20 56Q-20 84-66 30Z" fill="${C.skin}"/>${[0, 1, 2, 3].map((i) => `<rect x="-26" y="${-46 + i * 26}" width="${[70, 80, 78, 64][i]}" height="24" rx="12" fill="${C.skin}" stroke="${C.skind}" stroke-width="3.5"/>`).join("")}</g>`;

/** Fits the name on the green tier: long names get smaller type. */
const labelSize = (label: string) => Math.max(26, Math.min(54, Math.round(54 * Math.min(1, 7 / Math.max(1, [...label].length)))));

/** The carrier she holds: handle, lid (id "lid", lifts by transform), the name tier and the motif tier. */
export function carrierMarkup(p: string, label: string, motif: Motif): string {
  const bottom =
    motif === "bicycle"
      ? [300, 372, 444].map((x) => `<g transform="translate(${x} 866) scale(.44)">${bike(C.mari, 8)}</g>`).join("")
      : [300, 340, 380, 420, 460].map((x) => flower(x, 874, 22, C.mari, C.milk)).join("");
  return `<g><path d="M222 900V680Q222 628 274 628H486Q538 628 538 680V900" fill="none" stroke="${C.aub}" stroke-width="17"/><rect x="332" y="613" width="96" height="30" rx="15" fill="${C.ver}"/>
<g id="${p}lid" class="art-lid"><path d="M258 712Q276 656 380 654 484 656 502 712Z" fill="${C.ver}"/><path d="M458 712Q456 674 414 657 490 664 502 712Z" fill="${C.verd}"/>${[305, 355, 405, 455].map((x, i) => flower(x, [694, 684, 684, 694][i]!, 15, C.milk, C.mari)).join("")}<circle cx="380" cy="648" r="13" fill="${C.milk}"/><rect x="243" y="704" width="274" height="17" rx="8.5" fill="${C.milk}"/></g>
${tier(734, 82, C.pea, C.pead, label ? `<text x="374" y="791" text-anchor="middle" font-size="${labelSize(label)}" font-weight="800" fill="${C.milk}">${escapeXml(label)}</text>` : "")}${tier(830, 90, C.aub, "#1a0520", bottom)}</g>`;
}

const steamMarkup = (p: string) => `<g id="${p}steam" fill="none" stroke="${C.milk}" stroke-linecap="round" opacity="0"><path/><path/><path/></g>`;

/** Ammamma holding her tiffin. viewBox 0 0 760 900. Moving parts carry ids with prefix `p`. */
export function herMarkup(p: string, label: string, motif: Motif): string {
  return `<defs><pattern id="${p}ht" width="13" height="13" patternUnits="userSpaceOnUse" patternTransform="rotate(28)"><circle cx="6" cy="6" r="3.3" fill="${C.skind}"/></pattern><pattern id="${p}hs" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(28)"><circle cx="8" cy="8" r="3.6" fill="${C.pinkd}"/></pattern><clipPath id="${p}bd"><path d="M70 900Q64 640 168 566 240 520 380 516 520 520 592 566 696 640 690 900Z"/></clipPath><clipPath id="${p}hd"><path d="M250 268Q250 128 380 128 510 128 510 268 510 352 474 404 434 452 380 452 326 452 286 404 250 352 250 268Z"/></clipPath></defs>
<g transform="translate(0 40)"><g id="${p}bun"><circle cx="528" cy="176" r="66" fill="${C.hair}"/><path d="M492 150Q530 132 566 158M488 180Q532 160 582 188M500 208Q536 194 566 212" stroke="${C.haird}" stroke-width="6" fill="none" stroke-linecap="round"/>${Array.from({ length: 9 }, (_, i) => {
    const a = 1.9 + i * 0.33;
    const x = (528 + 70 * Math.cos(a)).toFixed(1);
    const y = (176 + 70 * Math.sin(a)).toFixed(1);
    return `<circle cx="${x}" cy="${y}" r="15" fill="${C.milk}"/><circle cx="${x}" cy="${y}" r="4" fill="${C.mari}"/>`;
  }).join("")}</g></g>
<path d="M322 440H438V540Q380 590 322 540Z" fill="${C.skin}"/><path d="M322 462Q380 506 438 462V500Q380 540 322 500Z" fill="${C.skind}"/>
<path d="M70 900Q64 640 168 566 240 520 322 512 380 590 438 512 520 520 592 566 696 640 690 900Z" fill="${C.pink}"/>
<g clip-path="url(#${p}bd)"><path d="M560 520 760 700V900H640Q640 700 500 560Z" fill="url(#${p}hs)"/><path d="M150 540Q300 640 330 900H60V600Z" fill="${C.milk}"/><path d="M168 552Q318 650 346 900" stroke="${C.ver}" stroke-width="22" fill="none"/><path d="M200 548Q346 650 374 900" stroke="${C.mari}" stroke-width="9" fill="none"/>${[[120, 640], [190, 690], [110, 730], [215, 770], [140, 820], [240, 860]].map(([x, y]) => flower(x!, y!, 17, C.pea, C.mari)).join("")}</g>
<path d="M322 508Q350 570 380 578 410 570 438 508" fill="none" stroke="${C.mari}" stroke-width="9" stroke-linecap="round"/><circle cx="380" cy="582" r="13" fill="${C.mari}"/>
<g transform="translate(0 40)"><g id="${p}head"><ellipse cx="247" cy="300" rx="20" ry="32" fill="${C.skind}"/><ellipse cx="513" cy="300" rx="20" ry="32" fill="${C.skind}"/>
${[242, 518].map((x) => `<circle cx="${x}" cy="334" r="12" fill="${C.milk}"/><path d="M${x - 15} 350H${x + 15}Q${x + 13} 378 ${x} 380 ${x - 13} 378 ${x - 15} 350Z" fill="${C.milk}"/><circle cx="${x}" cy="360" r="5" fill="${C.pink}"/>`).join("")}
<path d="M250 268Q250 128 380 128 510 128 510 268 510 352 474 404 434 452 380 452 326 452 286 404 250 352 250 268Z" fill="${C.skin}"/><g clip-path="url(#${p}hd)"><path d="M446 200Q520 300 420 460H540V180Z" fill="url(#${p}ht)"/><circle cx="296" cy="362" r="30" fill="${C.ver}" opacity=".28"/><circle cx="462" cy="362" r="30" fill="${C.ver}" opacity=".28"/></g>
<path d="M380 116Q226 104 236 292 262 268 268 238 338 222 380 150 422 222 492 238 498 268 524 292 534 104 380 116Z" fill="${C.hair}"/><path d="M362 140Q318 196 262 210M340 130Q290 160 252 196M398 140Q442 196 498 210M420 130Q470 160 508 196" stroke="${C.haird}" stroke-width="6" fill="none" stroke-linecap="round"/>
<circle cx="380" cy="222" r="14" fill="${C.pink}"/><g id="${p}brow" stroke="${C.haird}" stroke-width="10" fill="none" stroke-linecap="round"><path d="M290 250Q318 234 348 246M412 246Q442 234 470 250"/></g>
<g id="${p}eyes"><g fill="${C.milk}"><ellipse cx="322" cy="298" rx="25" ry="19"/><ellipse cx="438" cy="298" rx="25" ry="19"/></g><g id="${p}pup" fill="${C.aub}"><circle cx="322" cy="299" r="13"/><circle cx="438" cy="299" r="13"/><circle cx="327" cy="294" r="4" fill="#fff"/><circle cx="443" cy="294" r="4" fill="#fff"/></g><path d="M296 294Q322 268 348 294M412 294Q438 268 464 294" stroke="${C.aub}" stroke-width="7" fill="none" stroke-linecap="round"/></g>
<g id="${p}shut" stroke="${C.aub}" stroke-width="7" fill="none" stroke-linecap="round" opacity="0"><path d="M298 302Q322 284 346 302M414 302Q438 284 462 302"/></g>
<g fill="none" stroke="${C.aub}" stroke-width="8"><circle cx="322" cy="300" r="46"/><circle cx="438" cy="300" r="46"/><path d="M368 296Q380 286 392 296M276 292 252 284M484 292 508 284"/></g>
<path d="M382 318Q400 346 384 354 372 358 366 350" stroke="${C.skind}" stroke-width="7" fill="none" stroke-linecap="round"/><circle cx="398" cy="346" r="5" fill="${C.mari}"/>
<path d="M330 366Q316 384 320 404M430 366Q444 384 440 404" stroke="${C.skind}" stroke-width="6" fill="none" stroke-linecap="round"/><path id="${p}mouth" d="${mouthPath(0)}" fill="#5c1026" stroke="#8a3230" stroke-width="6" stroke-linejoin="round"/></g></g>
${steamMarkup(p)}
${carrierMarkup(p, label, motif)}
${hand(214, 802, 1)}${hand(546, 802, -1)}`;
}

/** The tiffin alone, for anyone who is not a grandmother. Same viewBox and ids, cropped to the carrier. */
export function tiffinMarkup(p: string, label: string, motif: Motif): string {
  return `${steamMarkup(p)}${carrierMarkup(p, label, motif)}`;
}

/** Her mouth for loudness `o`, 0 (closed, a soft smile) to 1 (open). */
export function mouthPath(o: number): string {
  const f = (n: number) => n.toFixed(1);
  return `M334 ${f(394 - o * 3)}Q380 ${f(408 - o * 8)} 426 ${f(394 - o * 3)}Q${f(412 - o * 6)} ${f(414 + o * 38)} 380 ${f(416 + o * 40)} ${f(348 + o * 6)} ${f(414 + o * 38)} 334 ${f(394 - o * 3)}Z`;
}

/** Steam rising from the open tier. `t` is seconds, `o` loudness. Returns three path strings. */
export function steamPaths(t: number, o: number): string[] {
  return [0, 1, 2].map((k) => {
    let d = "";
    for (let y = 0; y <= 11; y++) {
      const q = y / 11;
      d += `${y ? "L" : "M"}${(318 + k * 46 + Math.sin(q * 6 - t * 2.6 + k * 1.7) * (5 + 13 * q + o * 9)).toFixed(1)} ${(704 - q * (120 + o * 40)).toFixed(1)}`;
    }
    return d;
  });
}

/** The lid seen from the side: the hold-to-speak button. viewBox 0 0 300 190. The label is drawn by HTML on top. */
export const lidButtonMarkup = `<path d="M18 164Q30 56 150 52 270 56 282 164Z" fill="${C.pink}"/><path d="M228 164Q226 90 180 54 272 66 282 164Z" fill="${C.pinkd}"/><circle cx="150" cy="38" r="22" fill="${C.milk}"/><rect y="154" width="300" height="24" rx="12" fill="${C.milk}"/>`;

/** The carrier's own lid, closed, with its flowers. Drawn in the carrier's coordinates: viewBox 243 634 274 88. */
export const closedLidMarkup = `<path d="M258 712Q276 656 380 654 484 656 502 712Z" fill="${C.ver}"/><path d="M458 712Q456 674 414 657 490 664 502 712Z" fill="${C.verd}"/>${[305, 355, 405, 455].map((x, i) => flower(x, [694, 684, 684, 694][i]!, 15, C.milk, C.mari)).join("")}<circle cx="380" cy="648" r="13" fill="${C.milk}"/><rect x="243" y="704" width="274" height="17" rx="8.5" fill="${C.milk}"/>`;

/** The painted flowers on a tier without words. viewBox 0 0 240 48. */
export const flowerRowMarkup = [30, 75, 120, 165, 210].map((x) => flower(x, 24, 24, C.mari, C.milk)).join("");
