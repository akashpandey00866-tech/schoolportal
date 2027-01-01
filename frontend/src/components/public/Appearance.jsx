import React, { useEffect, useRef, useState } from 'react';
import { Palette, RotateCcw, X } from 'lucide-react';

export const palettes = {
  emerald: ['Emerald & gold', '#006b50', '#10372e', '#f5b223', '#ecf8f2', '#fffefa'],
  plum: ['Plum & rose', '#822857', '#411731', '#ee997b', '#fceef5', '#fffbfa'],
  ocean: ['Ocean & coral', '#135c89', '#102f4b', '#ff916d', '#e9f6fc', '#fcfeff'],
  copper: ['Copper & cream', '#9a421c', '#472515', '#e6ae46', '#fff1dd', '#fffaf2'],
};
export const layouts = { split: 'Modern split', editorial: 'Editorial', panorama: 'Panorama' };
const key = 'school-public-appearance';
const defaults = { color: 'emerald', layout: 'split' };

export function readAppearance(fallback = defaults) {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (Object.hasOwn(palettes, saved?.color) && Object.hasOwn(layouts, saved.layout)) return saved;
  } catch { /* Storage is optional. */ }
  return fallback;
}

export function schoolAppearance(school) {
  return readAppearance(null) || {
    color: school?.homePalette || defaults.color,
    layout: school?.homeLayout || defaults.layout,
  };
}

export function appearanceVars({ color }) {
  const [,green,ink,gold,mint,paper] = palettes[color] || palettes.emerald;
  return { '--green': green, '--ink': ink, '--gold': gold, '--mint': mint, '--page': paper,
    '--line': 'color-mix(in srgb, ' + ink + ' 15%, white)' };
}

export default function Appearance({ value, change, onOpen }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const trigger = useRef(null);
  const [temporary, setTemporary] = useState(false);

  function select(next) {
    change(next);
    try { if (next) localStorage.setItem(key, JSON.stringify(next)); else localStorage.removeItem(key); }
    catch { setTemporary(true); }
  }
  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }
  useEffect(() => {
    if (!open) return;
    const outside = event => { if (!root.current?.contains(event.target)) setOpen(false); };
    const escape = event => { if (event.key === 'Escape') close(); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return <div className="look" ref={root}>
    <button ref={trigger} className="look-trigger" title="Customize look" aria-label="Customize look"
      aria-expanded={open} onClick={() => { if (!open) onOpen(); setOpen(!open); }}><Palette size={21}/><span>Style</span></button>
    {open && <section className="look-panel" aria-label="School appearance">
      <div><strong>Customize look</strong><button aria-label="Close appearance" onClick={close}><X size={20}/></button></div>
      <fieldset><legend>Colour combination</legend>
        {Object.entries(palettes).map(([id,[title,primary,ink,gold]]) =>
          <button key={id} aria-pressed={value.color === id} onClick={() => select({ ...value, color: id })}>
            <i style={{background: 'linear-gradient(110deg,'+ink+' 33%,'+primary+' 33% 67%,'+gold+' 67%)'}}/>{title}
          </button>)}
      </fieldset>
      <fieldset><legend>Homepage layout</legend>
        {Object.entries(layouts).map(([id,title]) => <button key={id} aria-pressed={value.layout === id}
          onClick={() => select({ ...value, layout: id })}><i className={'layout-icon '+id}/>{title}</button>)}
      </fieldset>
      <p>{temporary ? 'Changes apply to this page only.' : 'Colours apply across this browser, including dashboards. Reset restores school defaults.'}</p>
      <div><button onClick={() => select(null)}><RotateCcw size={16}/>Reset</button><button className="home-button" onClick={close}>Done</button></div>
    </section>}
  </div>;
}
