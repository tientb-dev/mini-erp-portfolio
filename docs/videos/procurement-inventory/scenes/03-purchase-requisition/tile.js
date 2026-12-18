// Document tiles of Video 02 (same file art and icons as scene 01 b-document-flow): <div class="tile" data-tile="PR|Name|Number">.
// Also writes the brand line (official mark) into .brandline. Runs before wire.js so anchors see the final size.
(() => {
  const ICON = {
    SC: '<path d="M3 12l4-4 4 2 4-2 6 4"/><path d="M7 8l-4 8M17 8l4 8"/><path d="M9 14l2 2M11 12l3 3"/>',
    PR: '<circle cx="9" cy="20" r="1.4"/><circle cx="17" cy="20" r="1.4"/><path d="M2 3h3l2.4 11.5a1.5 1.5 0 0 0 1.5 1.1h7.4"/><path d="M6 6h6"/><circle cx="18" cy="8" r="4"/><path d="M18 6v4M16 8h4"/>',
    PO: '<circle cx="9" cy="20" r="1.4"/><circle cx="17" cy="20" r="1.4"/><path d="M2 3h3l2.4 11.5a1.5 1.5 0 0 0 1.5 1.1h8.4a1.5 1.5 0 0 0 1.5-1.2L20 7H6"/><path d="M10 7v5h4V7"/>',
  };
  window.TILE_ICON = ICON;
  for (const el of document.querySelectorAll('[data-tile]')) {
    const [code, name, no] = el.dataset.tile.split('|');
    el.insertAdjacentHTML('afterbegin', `<div class="file"><svg viewBox="0 0 92 104"><path d="M8 0h56l28 28v68a8 8 0 0 1-8 8H8a8 8 0 0 1-8-8V8a8 8 0 0 1 8-8z" fill="#1F5FC4"/>
      <path d="M64 0v20a8 8 0 0 0 8 8h20z" fill="#fff" opacity=".55"/></svg><div class="code">${code}</div></div><div class="name">${name}</div>${no ? `<div class="no">${no}</div>` : ''}`);
  }
  for (const el of document.querySelectorAll('.brandline')) el.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="Mini ERP"><rect width="64" height="64" rx="14" fill="#1F5FC4"/><g stroke="#FFFFFF" stroke-width="3" stroke-linecap="round"><path d="M28 22h8M28 42h8M22 28v8M42 28v8"/></g><g fill="#FFFFFF"><rect x="15" y="15" width="14" height="14" rx="2.5"/><rect x="35" y="15" width="14" height="14" rx="2.5"/><rect x="15" y="35" width="14" height="14" rx="2.5"/><rect x="35" y="35" width="14" height="14" rx="2.5"/></g></svg><span>Mini ERP</span>`;
})();
