// Ein Satz Bedienelemente pro geöffnetem Entwurf. Keine globalen Dialoge oder Selektoren.
HRE.editorUI = function editorUI(root) {
  const paths = {
    plus: 'M5 12h14M12 5v14',
    close: 'M6 6l12 12M18 6L6 18',
    more: 'M5 12h.2M12 12h.2M19 12h.2',
    settings:
      'M9 4l1-2h4l1 2 3 2 2 0 2 4-2 2v1l2 2-2 4h-3l-2 1-1 2h-4l-1-2-2-1H4l-2-4 2-2v-2L2 9l2-4h3z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
    trash: 'M3 6h18M9 6V3h6v3m-10 0 1 15h12l1-15M10 10v7m4-7v7',
    up: 'M6 15l6-6 6 6',
    down: 'M6 9l6 6 6-6',
    edit: 'M4 16L17 3l4 4L8 20l-5 1zM14 6l4 4',
    eye: 'M2 12Q12 -3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    chevron: 'M9 6l6 6-6 6',
    expand: 'M3 9V3h6M21 15v6h-6M3 15v6h6M21 9V3h-6',
    check: 'M4 12l5 5L20 6',
    alert: 'M12 3 2 21H22zM12 9v5m0 3v.2',
    arrow: 'M4 12h16m-6-6 6 6-6 6',
    back: 'M20 12H4m6-6-6 6 6 6',
    copy: 'M9 9h12v12H9zM5 15H3V3h12v2',
    search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
    folder: 'M2 5h8l2 3h10v12H2z',
    field: 'M2 6h20v12H2zM6 9v6',
    text: 'M4 4h16v16H4zM8 9h8M8 13h8M8 17h4',
    clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l4 2',
    calendar: 'M3 5h18v16H3zM7 3v4m10-4v4M3 10h18',
    list: 'M8 6h13M8 12h13M8 18h13M3 6h.5M3 12h.5M3 18h.5',
    grip: 'M9 6h.2M15 6h.2M9 12h.2M15 12h.2M9 18h.2M15 18h.2',
    arrowDown: 'M12 4v16m-6-6 6 6 6-6',
    info: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5m0-9v.2',
    link: 'M9 15l6-6M7 12l-2 2a4 4 0 0 0 6 6l2-2M17 12l2-2a4 4 0 0 0-6-6l-2 2',
    condition: 'M12 2l10 10-10 10L2 12z',
    type: 'M4 7V4h16v3m-8-3v16m-4 0h8',
    panel: 'M3 4h18v16H3zM9 4v16',
    undo: 'M4 11h10q6 0 6 6v2M10 5l-6 6 6 6',
    redo: 'M20 11H10q-6 0-6 6v2M14 5l6 6-6 6',
    logo: 'M2 5h20v15H2zM2 6l5 5M22 6l-5 5M12 16l-4-4c-3-4 2-6 4-3 2-3 7-1 4 3z',
    help: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9 9a3 3 0 1 1 4 3q-1 .5-1 2m0 3v.2',
    sparkle: 'M10 4l2.4 7L19 13l-6.6 2.4L10 22l-2.4-6.6L1 13l6.6-2zM19 2v6m-3-3h6',
  };
  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const path = document.createElementNS(svg.namespaceURI, 'path');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    path.setAttribute('d', paths[name] || paths.info);
    if (['more', 'grip'].includes(name)) path.setAttribute('stroke-width', '3.4');
    svg.append(path);
    return svg;
  }
  function el(tag, cls = '', text = '') {
    const node = document.createElement(tag);
    node.className = cls;
    node.textContent = text;
    return node;
  }
  function btn(label, onClick, cls = '', symbol = '') {
    const b = el('button', cls, label);
    b.type = 'button';
    if (symbol) b.prepend(icon(symbol));
    if (onClick) b.addEventListener('click', onClick);
    return b;
  }
  function tool(label, run, symbol, cls = '') {
    const b = btn('', run, 'ghost tool ' + cls, symbol);
    b.title = label;
    b.setAttribute('aria-label', label);
    return b;
  }
  const drafts = new Map();
  function guard(dialog, dirty, leave) {
    drafts.set(dialog, dirty);
    dialog.addEventListener('close', () => drafts.delete(dialog), { once: true });
    // Native close requests can be non-cancelable after repeated Escape presses.
    dialog.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !e.isComposing) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) leave();
      }
    });
    dialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      leave();
    });
    dialog.querySelector('.modal-head button').addEventListener('click', (e) => {
      e.stopImmediatePropagation();
      leave();
    }, true);
  }
  const dialogDirty = () => [...drafts].some(([dialog, dirty]) => dialog.open && dirty());
  function modal(title, { wide = false } = {}) {
    const origin = document.activeElement, dialog = el('dialog', wide ? 'wide' : '');
    const head = el('div', 'modal-head'), body = el('div', 'modal-body'), footer = el('div', 'modal-foot row');
    const close = () => dialog.close();
    dialog.setAttribute('aria-label', title);
    head.append(el('h2', '', title), tool('Schließen', close, 'close'));
    dialog.append(head, body, footer);
    root.append(dialog);
    dialog.onclose = () => {
      dialog.remove();
      if (origin.isConnected && document.activeElement === document.body) origin.focus({ preventScroll: true });
    };
    dialog.showModal();
    return { body, footer, close, dialog };
  }
  function ask(title, message, label, callback) {
    const m = modal(title);
    m.body.append(el('p', '', message));
    const cancel = btn('Abbrechen', m.close);
    m.footer.append(
      cancel,
      btn(label, () => {
        m.close();
        callback();
      }, /entfernen|verwerfen|löschen/i.test(label) ? 'danger' : 'primary'),
    );
    cancel.focus();
  }
  let timer;
  function toast(message) {
    const n = root.querySelector('#notice');
    if (!n) return;
    n.textContent = message;
    clearTimeout(timer);
    timer = setTimeout(() => n.replaceChildren(), 4000);
  }
  const uid = () => HRE.nextId();
  return {
    root,
    el,
    btn,
    icon,
    tool,
    modal,
    ask,
    toast,
    uid,
    guard,
    dialogDirty,
    dispose: () => clearTimeout(timer),
  };
};
