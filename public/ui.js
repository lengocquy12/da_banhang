export const $ = selector => document.querySelector(selector);
export function node(tag, text = '', className = '') {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
}
export function button(label, run, style = 'small') {
  const el = node('button', label, style);
  el.type = 'button';
  el.onclick = e => { e.stopPropagation(); run(el); };
  return el;
}
export function field(label, control) {
  const el = node('label',label);
  el.append(control);
  return el;
}
export function input(type, value, cls) {
  const el = node('input','',cls);
  el.type = type;
  el.value = value;
  if (type === 'number') {
    el.min = 1;
    el.step = 1;
    el.inputMode = 'numeric';
  }
  return el;
}
export function option(select, label, value) {
  select.add(new Option(label, value));
}
export const customerNo = number => '#' + String(number).padStart(3,'0');
