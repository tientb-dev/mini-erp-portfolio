// Shared flat illustrations for Mini ERP motion pages: people (data-person="hair,prop[,glasses]") and line icons
// (data-icon="name"). Pure SVG strings, filled in on load; colours follow the brand palette in motion.css.
(() => {
  const skin = '#F6C7A3', skinShade = '#E9AE86', ink = '#1E293B';
  const HAIR = {
    short: `<path d="M64 94C60 58 84 46 103 47c23 1 39 17 35 47-8-17-22-24-40-23-15 1-26 9-34 23z" fill="${ink}"/>`,
    long: `<path d="M66 92c4-28 26-40 50-34-8 12-26 24-50 34z" fill="${ink}"/>`,
    helmet: `<path d="M62 90c0-32 18-46 38-46s38 14 38 46z" fill="#F5B301"/><rect x="56" y="84" width="88" height="10" rx="5" fill="#D99A00"/><rect x="95" y="44" width="10" height="40" rx="4" fill="#D99A00"/>`,
    cap: `<path d="M64 88c0-30 20-41 38-41 21 0 36 13 36 41z" fill="#1F5FC4"/><path d="M118 84l44 5c-2 7-30 9-46 4z" fill="#174A9C"/>`,
  };
  const BACK = { long: `<path d="M58 104C52 58 80 42 104 44c30 2 44 26 38 66 2 30 12 52 0 62H62c-14-18-2-42-4-68z" fill="${ink}"/>` };
  const PROP = {
    laptop: `<path d="M110 160l74-8-6 60h-74z" fill="#CBD5E1"/><circle cx="144" cy="183" r="4" fill="#fff"/><path d="M94 211h96l7 9H87z" fill="#94A3B8"/>`,
    clipboard: `<g transform="rotate(-10 142 190)"><rect x="112" y="158" width="62" height="70" rx="7" fill="${ink}"/><rect x="130" y="152" width="26" height="12" rx="4" fill="#64748B"/>
      <path d="M124 178h36M124 190h28" stroke="#fff" stroke-width="3" opacity=".5"/></g><circle cx="118" cy="204" r="11" fill="${skin}"/>`,
    // Warehouse: a carton held in both hands.
    box: `<rect x="98" y="160" width="86" height="62" rx="5" fill="#D9A066"/><path d="M98 176h86M141 160v16" stroke="#B97C43" stroke-width="4"/><circle cx="104" cy="200" r="10" fill="${skin}"/><circle cx="178" cy="200" r="10" fill="${skin}"/>`,
  };
  const JACKET = { laptop: '#1F5FC4', clipboard: '#2F6FD8', box: '#2F6FD8' };
  window.person = (spec) => {
    const [hair, prop, glasses] = spec.split(',');
    const suit = prop === 'laptop';
    return `<svg viewBox="0 0 200 220">${BACK[hair] ?? ''}
      <path d="M28 222c2-50 32-74 72-74s70 24 72 74z" fill="${hair === 'long' ? '#2D6BD0' : JACKET[prop]}"/>
      ${suit ? `<path d="M86 150l14 30 14-30z" fill="#fff"/>` : `<path d="M84 150l16 16 16-16-4 18H88z" fill="#174A9C"/>`}
      <rect x="90" y="122" width="20" height="30" rx="8" fill="${skinShade}"/>
      <circle cx="66" cy="100" r="7" fill="${skinShade}"/><circle cx="134" cy="100" r="7" fill="${skinShade}"/>
      <ellipse cx="100" cy="96" rx="34" ry="38" fill="${skin}"/>${HAIR[hair]}
      <circle cx="88" cy="99" r="3.2" fill="${ink}"/><circle cx="112" cy="99" r="3.2" fill="${ink}"/>
      ${glasses ? `<g stroke="${ink}" stroke-width="2.6" fill="none"><circle cx="88" cy="99" r="10"/><circle cx="112" cy="99" r="10"/><path d="M98 99h4"/></g>` : ''}
      <path d="M90 114q10 8 20 0" stroke="#B4553A" stroke-width="3" fill="none" stroke-linecap="round"/>${PROP[prop] ?? ''}</svg>`;
  };
  const line = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const ICON = {
    docPlus: line('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h5"/><path d="M14 3l5 5v4"/><path d="M14 3v5h5"/><path d="M9 13h5M9 17h2"/><path d="M18 15v6M15 18h6"/>'),
    checkCircle: line('<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.8 2.8L16 9.8"/>'),
    // PR receipt: a document dropped into an in-tray with a tick — receiving the requisition, not goods.
    prReceive: line('<path d="M3 14h5l1.5 2.5h5L16 14h5v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M7 11V3h7l3 3v5"/><path d="M10 7.6l1.6 1.6 3-3"/>'),
    doc: line('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h6"/>'),
    cart: line('<circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2 3h3l2.6 12.4a1.5 1.5 0 0 0 1.5 1.1h8.6a1.5 1.5 0 0 0 1.5-1.2L21 7H6"/>'),
    layers: line('<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 12.5l9 5 9-5"/><path d="M3 17l9 5 9-5"/>'),
    check: line('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
    // Two-tone feature illustrations (E).
    org: `<svg viewBox="0 0 160 120"><circle cx="80" cy="62" r="52" fill="#EAF1FC"/><rect x="58" y="6" width="44" height="28" rx="6" fill="#1F5FC4"/>
      <path d="M80 34v18M30 52h100M30 52v14M80 52v14M130 52v14" stroke="#1F5FC4" stroke-width="4" fill="none"/>
      <rect x="12" y="68" width="38" height="28" rx="6" fill="#8DB3EC"/><rect x="61" y="68" width="38" height="28" rx="6" fill="#8DB3EC"/><rect x="110" y="68" width="38" height="28" rx="6" fill="#8DB3EC"/></svg>`,
    roles: `<svg viewBox="0 0 160 120"><circle cx="44" cy="40" r="13" fill="#8DB3EC"/><path d="M20 84c0-18 11-28 24-28s24 10 24 28z" fill="#8DB3EC"/>
      <circle cx="116" cy="40" r="13" fill="#8DB3EC"/><path d="M92 84c0-18 11-28 24-28s24 10 24 28z" fill="#8DB3EC"/>
      <circle cx="80" cy="30" r="17" fill="#1F5FC4"/><path d="M48 88c0-24 14-36 32-36s32 12 32 36z" fill="#1F5FC4"/>
      <path d="M80 62l24 9v17c0 15-10 24-24 29-14-5-24-14-24-29V71z" fill="#3B7BE0" stroke="#fff" stroke-width="4"/>
      <path d="M69 88l8 8 15-16" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    dataScope: `<svg viewBox="0 0 160 120"><ellipse cx="70" cy="22" rx="46" ry="14" fill="#8DB3EC"/><path d="M24 22v68c0 8 21 14 46 14s46-6 46-14V22c0 8-21 14-46 14S24 30 24 22z" fill="#1F5FC4"/>
      <path d="M24 46c0 8 21 14 46 14s46-6 46-14M24 70c0 8 21 14 46 14s46-6 46-14" stroke="#8DB3EC" stroke-width="4" fill="none"/>
      <rect x="98" y="66" width="44" height="40" rx="7" fill="#174A9C" stroke="#fff" stroke-width="4"/><path d="M108 66V56a12 12 0 0 1 24 0v10" stroke="#174A9C" stroke-width="6" fill="none"/>
      <circle cx="120" cy="84" r="5" fill="#fff"/></svg>`,
    workflow: `<svg viewBox="0 0 160 120"><rect x="52" y="4" width="56" height="22" rx="7" fill="#1F5FC4"/><path d="M80 26v14" stroke="#174A9C" stroke-width="4"/>
      <path d="M80 40l18 16-18 16-18-16z" fill="#3B7BE0"/><path d="M62 56H30v22M98 56h32v22" stroke="#174A9C" stroke-width="4" fill="none"/>
      <rect x="6" y="80" width="50" height="24" rx="7" fill="#8DB3EC"/><rect x="104" y="80" width="50" height="24" rx="7" fill="#8DB3EC"/></svg>`,
  };
  const fill = () => {
    document.querySelectorAll('[data-person]').forEach((el) => { el.innerHTML = window.person(el.dataset.person); });
    document.querySelectorAll('[data-icon]').forEach((el) => { el.innerHTML = ICON[el.dataset.icon]; });
  };
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', fill) : fill();
})();
