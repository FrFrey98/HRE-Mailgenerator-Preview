// Dialoge und Eingaben der Assistenz. Keine Verbindung zum Vorlagenspeicher.
((p) => {
  let timer;
  const id = () => HRE.nextId();
  const guards = new Set();
  if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', (event) => {
      if (![...guards].some((guard) => guard())) return;
      event.preventDefault();
      event.returnValue = true;
    });
  }
  function el(tag, css = '', ...children) {
    const node = document.createElement(tag);
    node.className = css;
    node.append(...children.flat().filter((c) => c != null && c !== false));
    return node;
  }
  function btn(text, action, css = '') {
    const node = el('button', css, text);
    node.type = 'button';
    node.onclick = action;
    return node;
  }
  function input(value, oninput, placeholder = '') {
    const node = el('input');
    node.type = 'text';
    node.autocomplete = 'off';
    node.value = value ?? '';
    node.placeholder = placeholder;
    node.oninput = () => oninput(node.value);
    return node;
  }
  function select(options, value, onchange) {
    const node = el('select');
    for (const [v, label] of options) node.add(new Option(label, v));
    if (value != null) node.value = value;
    node.onchange = () => onchange(node.value);
    return node;
  }
  const label = (title, control) => el('label', 'rm-label', el('span', '', title), control);
  function modal(title, wide = false) {
    const dialog = el('dialog', wide ? 'rm-modal wide' : 'rm-modal'),
      body = el('div', 'rm-body stack'),
      foot = el('div', 'rm-foot row');
    const heading = el('h2', '', title);
    heading.id = id();
    dialog.setAttribute('aria-labelledby', heading.id);
    let dirty = () => false;
    const guard = () => dirty();
    guards.add(guard);
    function close() {
      guards.delete(guard);
      const notice = dialog.querySelector('#toast');
      if (notice) document.body.append(notice);
      dialog.close();
      dialog.remove();
    }
    function cancel() {
      if (!dirty() || confirm('Nicht übernommene Änderungen verwerfen?')) close();
    }
    dialog.oncancel = (e) => {
      e.preventDefault();
      cancel();
    };
    const dismiss = btn('×', cancel, 'quiet dismiss');
    dismiss.setAttribute('aria-label', 'Schließen');
    dialog.append(el('div', 'spread rm-heading', heading, dismiss), body, foot);
    document.body.append(dialog);
    dialog.showModal();
    return {
      dialog,
      body,
      foot,
      close,
      guard(fn) {
        dirty = fn;
      },
    };
  }
  function toast(text) {
    const node = document.querySelector('#toast');
    clearTimeout(timer);
    (Array.from(document.querySelectorAll('dialog[open]')).at(-1) ?? document.body).append(node);
    node.textContent = text;
    node.hidden = false;
    timer = setTimeout(() => node.hidden = true, 3200);
  }
  Object.assign(p, {
    state: { history: [], page: 'home' },
    el,
    btn,
    input,
    select,
    label,
    modal,
    id,
    clone: (obj) => structuredClone(obj),
    toast,
    dirty: false,
  });
})(globalThis.HRE.assist = {});
