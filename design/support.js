// Makes the prototype screens clickable. For the design only: do not use it in the app.
// It fills {{ holes }}, repeats <sc-for>, shows or hides <sc-if>, and connects events.
class DCLogic {
  constructor() { this.props = {}; this.state = {}; }
  setState(change) {
    this.state = { ...this.state, ...change };
    if (this.redraw) this.redraw();
  }
}

(() => {
  const HOLE = /\{\{\s*([^}]+?)\s*\}\}/g;
  const WHOLE = /^\s*\{\{\s*([^}]+?)\s*\}\}\s*$/;

  const look = (path, scope) => {
    if (path === 'true') return true;
    if (path === 'false') return false;
    return path.split('.').reduce((value, key) => (value == null ? undefined : value[key]), scope);
  };
  const fill = (text, scope) => text.replace(HOLE, (_, path) => look(path, scope) ?? '');

  function setAttribute(el, name, raw, scope) {
    const whole = raw.match(WHOLE);
    const value = whole ? look(whole[1], scope) : fill(raw, scope);
    if (name.startsWith('on')) {
      if (typeof value !== 'function') return;
      // "change" on a text field should react to every letter, like the design canvas does.
      const typing = name === 'onchange' && el.localName === 'input' && el.type !== 'checkbox' && el.type !== 'date';
      el.addEventListener(typing ? 'input' : name.slice(2), value);
    } else if (name === 'checked') {
      el.checked = value === true || value === '';
    } else if (name === 'value') {
      el.value = value ?? '';
    } else {
      el.setAttribute(name, value ?? '');
    }
  }

  function draw(node, scope, parent) {
    if (node.nodeType === Node.TEXT_NODE) {
      parent.append(fill(node.data, scope));
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const children = (inner, target) => node.childNodes.forEach((child) => draw(child, inner, target));
    const hole = (name) => look(node.getAttribute(name).match(WHOLE)[1], scope);

    if (node.localName === 'sc-for') {
      (hole('list') || []).forEach((item, $index) => children({ ...scope, [node.getAttribute('as')]: item, $index }, parent));
    } else if (node.localName === 'sc-if') {
      if (hole('value')) children(scope, parent);
    } else {
      const el = node.cloneNode(false);
      const attributes = [...node.attributes];
      attributes.filter((a) => a.value.includes('{{')).forEach((a) => el.removeAttribute(a.name));
      children(scope, el);
      attributes.filter((a) => a.value.includes('{{')).forEach((a) => setAttribute(el, a.name, a.value, scope));
      parent.append(el);
    }
  }

  const hide = document.createElement('style');
  hide.textContent = 'x-dc{display:none}';
  document.head.append(hide);

  document.addEventListener('DOMContentLoaded', () => {
    const source = document.querySelector('x-dc');
    const helmet = source.querySelector('helmet');
    if (helmet) { document.head.append(...helmet.children); helmet.remove(); }
    source.remove();

    const code = document.querySelector('script[data-dc-script]').textContent;
    const logic = new (new Function('DCLogic', code + '\nreturn Component;')(DCLogic))();
    const screen = document.createElement('div');
    document.body.append(screen);

    const FOCUSABLE = 'a,button,input,select,textarea';
    logic.redraw = () => {
      const active = document.activeElement;
      const index = [...screen.querySelectorAll(FOCUSABLE)].indexOf(active);
      const caret = active && active.type !== 'checkbox' ? active.selectionStart : null;
      const kept = screen.querySelector('main')?.scrollTop ?? 0;

      const next = document.createDocumentFragment();
      const scope = logic.renderVals();
      source.childNodes.forEach((node) => draw(node, scope, next));
      screen.replaceChildren(next);

      const main = screen.querySelector('main');
      if (main) main.scrollTop = kept;
      const again = index >= 0 && screen.querySelectorAll(FOCUSABLE)[index];
      if (again) {
        again.focus({ preventScroll: true });
        if (caret != null && again.setSelectionRange) { try { again.setSelectionRange(caret, caret); } catch { /* not a text field */ } }
      }
    };
    logic.redraw();
  });
})();
