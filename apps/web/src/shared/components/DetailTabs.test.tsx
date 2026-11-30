import { expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DetailTabs, StickyPanelHeader } from '.';

// The style rules run through emotion; jsdom resolves :has() through the generated class, so assert on the rule itself.
const rulesFor = (element: Element) => [...document.querySelectorAll('style')].map(s => s.textContent ?? '')
  .join('\n').split('}').filter(rule => [...element.classList].some(c => rule.includes('.' + c)));

it('pins StickyPanelHeader flush to the panel top: sticky at 0, and the panel drops its top padding for it', () => {
  render(<DetailTabs tabs={[{ key: 'a', label: 'A', content: <><StickyPanelHeader><input placeholder="Tìm" /></StickyPanelHeader><p>Hàng</p></> }]} />);
  const header = document.querySelector('[data-sticky-panel-header]') as HTMLElement;
  expect(getComputedStyle(header).position).toBe('sticky');
  expect(getComputedStyle(header).top).toBe('0px');
  expect(getComputedStyle(header).paddingTop).toBe('16px');
  const panel = screen.getByRole('tabpanel');
  expect(rulesFor(panel).some(rule => rule.includes(':has([data-sticky-panel-header])') && /padding-top:\s*0/.test(rule))).toBe(true);
});

it('keeps the panel padding for tabs without a sticky header', () => {
  render(<DetailTabs tabs={[{ key: 'a', label: 'A', content: <p>Nội dung</p> }]} />);
  expect(getComputedStyle(screen.getByRole('tabpanel')).paddingTop).toBe('16px');
});

it('D12: the sticky header covers the sub-pixel seam above it with a paper-coloured band', () => {
  render(<DetailTabs tabs={[{ key: 'a', label: 'A', content: <StickyPanelHeader><span>x</span></StickyPanelHeader> }]} />);
  const header = document.querySelector('[data-sticky-panel-header]')!;
  expect(rulesFor(header).some(rule => /box-shadow:\s*0 -4px 0 #fff/i.test(rule))).toBe(true);
});
