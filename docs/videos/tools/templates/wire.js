// Connectors anchored to the real layout (FB-05): every <path data-wire> gets its geometry from the boxes it joins, so a card that
// moves or resizes takes its lines with it. Uses offset boxes (layout), not getBoundingClientRect, so pop/scale animations don't shift anchors.
// data-wire="FROM TO MODE [BUS]"  ·  anchor = "#id@side[+gap]", side t|b|l|r (edge centre)  ·  MODE v = vertical–horizontal–vertical
// via y=BUS, h = horizontal–vertical–horizontal via x=BUS, - = straight. data-arrow="DELAY" adds a head at TO (fades in at DELAY, "0" = static).
(() => {
  const R = 20, HEAD_L = 22, HEAD_W = 18; // one corner radius and one arrowhead size for the whole scene
  const box = (el) => { let x = 0, y = 0; for (let e = el; e && e !== document.body; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; } return { x, y, w: el.offsetWidth, h: el.offsetHeight }; };
  const anchor = (s) => {
    const [, sel, side, gap = '0'] = s.match(/^(#[\w-]+)@([tblr])([+-]\d+)?$/) || [];
    const el = sel && document.querySelector(sel); if (!el) throw new Error('wire anchor not found: ' + s);
    const b = box(el), g = +gap;
    return { t: [b.x + b.w / 2, b.y - g], b: [b.x + b.w / 2, b.y + b.h + g], l: [b.x - g, b.y + b.h / 2], r: [b.x + b.w + g, b.y + b.h / 2] }[side];
  };
  const route = (a, z, mode, bus) => mode === '-' ? [a, z] : mode === 'v' ? [a, [a[0], bus], [z[0], bus], z] : [a, [bus, a[1]], [bus, z[1]], z];
  const path = (pts) => { // rounded orthogonal polyline; collinear points pass straight through
    let d = `M${pts[0]}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const [p, c, n] = [pts[i - 1], pts[i], pts[i + 1]];
      const len1 = Math.hypot(c[0] - p[0], c[1] - p[1]), len2 = Math.hypot(n[0] - c[0], n[1] - c[1]);
      const r = Math.min(R, len1 / 2, len2 / 2);
      if (!r || (p[0] === c[0] && c[0] === n[0]) || (p[1] === c[1] && c[1] === n[1])) { d += `L${c}`; continue; }
      const u = (q, o, k) => [o[0] + (q[0] - o[0]) * k, o[1] + (q[1] - o[1]) * k];
      d += `L${u(p, c, r / len1)}Q${c} ${u(n, c, r / len2)}`;
    }
    return d + `L${pts[pts.length - 1]}`;
  };
  // Layering: connectors sit UNDER the shapes they join. An endpoint is the card's outer edge (border-box); the round cap / arrow-tip
  // overshoot (stroke/2) falls behind the opaque card, so the line meets the border with no gap and the border stays continuous.
  for (const svg of new Set([...document.querySelectorAll('path[data-wire]')].map((p) => p.ownerSVGElement))) document.body.prepend(svg);
  for (const el of document.querySelectorAll('path[data-wire]')) {
    const [from, to, mode, bus] = el.dataset.wire.split(/\s+/);
    const pts = route(anchor(from), anchor(to), mode, +bus).filter((p, i, a) => !i || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]);
    el.setAttribute('d', path(pts));
    if (el.dataset.arrow == null) continue;
    const [p, z] = pts.slice(-2), len = Math.hypot(z[0] - p[0], z[1] - p[1]), ux = (z[0] - p[0]) / len, uy = (z[1] - p[1]) / len;
    const bx = z[0] - ux * HEAD_L, by = z[1] - uy * HEAD_L, head = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    head.setAttribute('d', `M${bx - uy * HEAD_W},${by + ux * HEAD_W}L${z}L${bx + uy * HEAD_W},${by - ux * HEAD_W}`);
    if (+el.dataset.arrow) { head.setAttribute('class', 'fade'); head.style.setProperty('--d', el.dataset.arrow); }
    el.after(head);
  }
})();
