// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_LOOK, mountCustomizer } from './index';
import { CLOTH_COLORS, SKIN_TONES } from './look';
import type { CharacterLook } from './types';

function setup(look: CharacterLook = { ...DEFAULT_LOOK }) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const onChange = vi.fn<(l: CharacterLook) => void>();
  const unmount = mountCustomizer(host, look, onChange);
  const group = (label: string) => host.querySelector(`[role=radiogroup][aria-label="${label}"]`) as HTMLElement;
  const radios = (label: string) => [...group(label).querySelectorAll('[role=radio]')] as HTMLButtonElement[];
  return { host, onChange, unmount, group, radios };
}

describe('customiser', () => {
  it('has a group for every look field', () => {
    const { group, radios, unmount } = setup();
    for (const g of ['Skin tone', 'Hair style', 'Hair colour', 'Top style', 'Top colour', 'Bottoms style', 'Bottoms colour', 'Shoe colour', 'Hat', 'Hat colour', 'Backpack', 'Backpack colour']) {
      expect(group(g)).toBeTruthy();
    }
    expect(radios('Skin tone')).toHaveLength(6);
    expect(radios('Hair style')).toHaveLength(5);
    expect(radios('Top style').map((b) => b.textContent)).toEqual(['Tee', 'Hoodie', 'Jacket']);
    unmount();
  });

  it('clicking an option calls onChange with the new look', () => {
    const { radios, onChange, unmount } = setup();
    radios('Top style')[2].click();
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_LOOK, top: 'jacket' });
    radios('Skin tone')[5].click();
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_LOOK, top: 'jacket', skin: SKIN_TONES[5] });
    expect(radios('Skin tone')[5].getAttribute('aria-checked')).toBe('true');
    expect(radios('Skin tone')[5].tabIndex).toBe(0);
    unmount();
  });

  it('arrow keys move the choice within a group (roving focus)', () => {
    const { radios, onChange, unmount } = setup();
    const hats = radios('Hat');
    hats[0].focus();
    hats[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_LOOK, hat: 'cap' });
    expect(document.activeElement).toBe(hats[1]);
    hats[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_LOOK, hat: 'beanie' });
    unmount();
  });

  it('hat colours are disabled while no hat is worn', () => {
    const { radios, unmount } = setup({ ...DEFAULT_LOOK, hat: 'none' });
    expect(radios('Hat colour').every((b) => b.disabled)).toBe(true);
    radios('Hat')[1].click();
    expect(radios('Hat colour').some((b) => b.disabled)).toBe(false);
    radios('Hat colour')[CLOTH_COLORS.length - 1].click();
    unmount();
  });

  it('shuffle and reset produce valid looks; unmount removes the panel and its style', () => {
    const { host, onChange, unmount } = setup();
    const [shuffle, reset] = [...host.querySelectorAll('.bcc-actions button')] as HTMLButtonElement[];
    shuffle.click();
    const shuffled = onChange.mock.lastCall![0];
    expect(Object.keys(shuffled).sort()).toEqual(Object.keys(DEFAULT_LOOK).sort());
    reset.click();
    expect(onChange).toHaveBeenLastCalledWith({ ...DEFAULT_LOOK });
    expect(document.querySelector('style[data-bcc]')).toBeTruthy();
    unmount();
    expect(host.querySelector('.bcc')).toBeNull();
    expect(document.querySelector('style[data-bcc]')).toBeNull();
    expect(() => unmount()).not.toThrow();
  });
});
