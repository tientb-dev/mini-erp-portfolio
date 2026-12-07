import { afterEach, expect, it, vi } from 'vitest';
import { openFile } from './file-open';

afterEach(() => vi.restoreAllMocks());

function fakeTab() {
  return { closed: false, opener: {} as unknown, location: { href: '' }, close: vi.fn() };
}

it('opens a PDF whose served type is previewable in the tab opened on click, without an opener', async () => {
  const tab = fakeTab();
  vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
  URL.createObjectURL = vi.fn(() => 'blob:preview');
  await openFile('Báo giá.pdf', async () => new Blob(['%PDF'], { type: 'application/pdf' }));
  expect(tab.location.href).toBe('blob:preview');
  expect(tab.opener).toBeNull();
  expect(tab.close).not.toHaveBeenCalled();
});

it('downloads instead when the served type is not previewable, and never opens a tab for other files', async () => {
  const tab = fakeTab();
  const open = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
  URL.createObjectURL = vi.fn(() => 'blob:file');
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  await openFile('renamed.pdf', async () => new Blob(['<svg/>'], { type: 'image/svg+xml' }));
  expect(tab.close).toHaveBeenCalled();
  expect(click).toHaveBeenCalledTimes(1);
  open.mockClear();
  await openFile('Hợp đồng.docx', async () => new Blob(['x']));
  expect(open).not.toHaveBeenCalled();
  expect(click).toHaveBeenCalledTimes(2);
});

it('closes the pending tab when loading fails', async () => {
  const tab = fakeTab();
  vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
  await expect(openFile('a.png', () => Promise.reject(new Error('403')))).rejects.toThrow('403');
  expect(tab.close).toHaveBeenCalled();
});
