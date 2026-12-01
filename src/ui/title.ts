/**
 * Title screen: a granite placard (title, one line, Play and three quiet rows, the disclaimer) over the live
 * flyover, and a museum label naming the place the current shot shows.
 */
import type { Place } from '../data/types';
import { h } from './dom';

export interface TitleHandlers {
  touch: boolean;
  play(): void;
  character(): void;
  settings(): void;
  credits(): void;
  /** Scooter Chaos (the row is shown when given). */
  chaos?(): void;
}

export interface TitleScreen {
  readonly el: HTMLElement;
  show(on: boolean): void;
  /** The place the flyover is showing (null hides the label). */
  shot(place: Place | null | undefined): void;
}

export function createTitle(root: HTMLElement, hd: TitleHandlers): TitleScreen {
  const row = (label: string, fn: () => void) =>
    h('li', {}, h('button', { class: 'bk-row', attrs: { type: 'button' }, on: { click: fn } }, label));
  const play = h('button', { class: 'bk-button bk-button-primary bk-button-wide', attrs: { type: 'button' }, on: { click: () => hd.play() } },
    'Play', hd.touch ? null : h('kbd', { text: 'Enter' }));
  const card = h('div', { class: 'bk-title bk-placard bk-fade' },
    h('div', { class: 'bk-title-body bk-scroll' },
      h('h1', { class: 'bk-wordmark', text: 'Berkeley' }),
      h('p', { class: 'bk-tagline', text: 'A walkable campus, true to scale.' }),
      play,
      h('ul', { class: 'bk-menu' }, hd.chaos ? row('Scooter Chaos', hd.chaos) : null, row('Character', hd.character), row('Settings', hd.settings), row('Credits', hd.credits)),
      h('p', { class: 'bk-disclaimer', text: 'Unofficial fan project, not affiliated with UC Berkeley.' }),
    ));

  const name = h('p', { class: 'bk-shot-name' });
  const fact = h('p', { class: 'bk-shot-fact bk-fact' });
  const label = h('div', { class: 'bk-shot', attrs: { 'aria-hidden': 'true' } }, name, h('div', { class: 'bk-shot-rule' }), fact);
  const el = h('div', { class: 'bk-layer' }, label, card);
  root.appendChild(el);
  let swap = 0;
  let visible = true;

  return {
    el,
    show(on) {
      visible = on;
      card.classList.toggle('is-off', !on);
      if (!on) label.classList.remove('is-on');
    },
    shot(place) {
      clearTimeout(swap);
      label.classList.remove('is-on');
      if (!place) return;
      // Let the old label fade, then bring the new one in once the cut has settled.
      swap = window.setTimeout(() => {
        name.textContent = place.name;
        fact.textContent = place.caption;
        if (visible) label.classList.add('is-on');
      }, 1500);
    },
  };
}
