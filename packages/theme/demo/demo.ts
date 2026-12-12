import '../src/theme.css';
import { enhanceRanges, setRangeValue } from '../src/index';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
enhanceRanges();

const defs = [
  { id: 'share', init: 20, fmt: (v: string) => `${v}%` },
  { id: 'age', init: 30, fmt: (v: string) => `${v} s` },
  { id: 'cph', init: 1200, fmt: (v: string) => v },
];
for (const d of defs) {
  const el = $<HTMLInputElement>(d.id);
  const out = $<HTMLOutputElement>(`${d.id}-v`);
  el.addEventListener('input', () => (out.textContent = d.fmt(el.value)));
}
$('reset').addEventListener('click', () => {
  for (const d of defs) setRangeValue($<HTMLInputElement>(d.id), d.init);
});

function segmented(root: HTMLElement, onPick: (b: HTMLElement) => void) {
  root.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    root.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    onPick(b);
  });
}
segmented($('speed'), () => {});
segmented($('theme'), (b) => (document.documentElement.dataset.theme = b.dataset.t));

const pause = $('pause');
pause.addEventListener('click', () => {
  pause.textContent = pause.textContent === 'Pause' ? 'Resume' : 'Pause';
});

const initial = new URLSearchParams(location.search).get('theme');
if (initial === 'dark' || initial === 'light') {
  document.documentElement.dataset.theme = initial;
  document
    .querySelectorAll<HTMLElement>('#theme button')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.t === initial)));
}
