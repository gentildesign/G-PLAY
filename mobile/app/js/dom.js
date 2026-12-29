// Petite aide pour créer des éléments : h('button.main', { onclick }, 'Texte')
import { ICONS } from './icons.js';
export function h(tag, props, ...children) {
  const [name, ...classes] = tag.split('.'), e = document.createElement(name || 'div');
  if (classes.length) e.className = classes.join(' ');
  if (props && (props.nodeType || typeof props !== 'object' || Array.isArray(props))) { children.unshift(props); props = null; }
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'style') Object.assign(e.style, v); else if (k === 'html') e.innerHTML = v; else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(3)) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
}
export const icon = (name) => h('span.ico', { html: ICONS[name] });
export const LOGO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18.300 6.200A8.600 8.600 0 1 0 20.600 12H15.500" fill="none" stroke="currentColor" stroke-width="3.200" stroke-linejoin="round"/><path d="M9.300 7.900v8.200a.6.6 0 0 0 .9.500l7-4.100a.6.6 0 0 0 0-1l-7-4.100a.6.6 0 0 0-.9.500z" fill="#ffb020"/></svg>';
export const wordmark = () => h('span.mark', { html: LOGO + '<b>G PLAY</b>' });
