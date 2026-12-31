((app) => {
  'use strict';
  // The host owns the draft/stock boundary. Each editor owns its DOM, transient
  // preview values, navigation state and undo stack for exactly one mount.
  function mountDesigner(container, options) {
    const root = document.createElement('div');
    root.className = 'redaction';
    const p = app.editorUI(root);
    const { el, btn, tool, icon, toast } = p;
    function region(tag, id, label) {
      const node = el(tag);
      node.id = id;
      if (label) node.setAttribute('aria-label', label);
      return node;
    }
    const top = region('header', 'top'), nav = region('aside', 'nav', 'Inhalte');
    const workspace = region('div', 'workspace'), side = region('aside', 'side', 'Werkzeuge');
    const main = el('div', 'document-scroll'), paper = el('article');
    const notice = region('div', 'notice');
    notice.setAttribute('role', 'status');
    main.tabIndex = -1;
    main.append(paper);
    workspace.append(nav, main, side);
    root.append(top, workspace, region('nav', 'mobile', 'Arbeitsbereiche'), notice);
    container.append(root);
    const mobile = matchMedia('(max-width: 699px)'), narrow = matchMedia('(max-width: 1099px)');
    const opened = new Set(), folded = new Set(), pieces = new Map();
    const t = options.template;
    t.custom = {
      enabled: true,
      label: 'Individuelle Rückfragen',
      placeholder: '',
      required: false,
      alone: true,
      position: 'end',
      ...t.custom,
    };
    for (const list of [t.categories, t.blocks]) list.sort((a, b) => a.order - b.order);
    Object.assign(p, {
      t,
      top,
      nav,
      paper,
      mobile,
      opened,
      folded,
      pieces,
      templates: options.templates,
      stage: options.stage,
      active: 'introduction',
      showNav: !mobile.matches,
      visiblePanel: null,
      blocks: (id) => p.t.blocks.filter((b) => b.categoryId === id),
      block: (id) => p.t.blocks.find((b) => b.id === id),
      cat: (id) => p.t.categories.find((c) => c.id === id),
      row(...items) {
        const row = el('div', 'row');
        row.append(...items);
        return row;
      },
      title(id) {
        return p.block(id)?.label || p.cat(id)?.label ||
          ({
            introduction: 'Einleitung',
            closing: 'Abschluss',
            ':custom': 'Individuelle Rückfragen',
            general: 'Vorlageneinstellungen',
          })[id] || 'Ohne Bezeichnung';
      },
      releaseIssues: () => options.releaseIssues(p.t),
      manageRules(context = {}) {
        p.flush();
        app.assist.openAdmin(structuredClone(p.t), {
          ...context,
          history: options.versions ?? [],
          save(next) {
            app.assertShape(next);
            if (!p.change(() => { p.t = structuredClone(next); })) return false;
            return structuredClone(p.t);
          },
        });
      },
      confirmReview: (block) => p.change(() => app.confirmBlock(block), 'Prüfung bestätigt', true),
      review: options.onReview,
      settings() {
        p.active = 'general';
        p.panel('properties');
        p.highlight();
      },
      toggleNav() {
        p.showNav = !p.showNav;
        p.panel(narrow.matches && p.showNav ? null : p.visiblePanel);
      },
    });
    const history = app.draftHistory(t, (draft, confirmation) => {
      if (!confirmation) p.stage = 'editing';
      options.onChange(draft, confirmation);
    });
    p.history = history;
    let timer, scrolling = false;
    p.flush = () => {
      clearTimeout(timer);
      history.finish();
    };
    function apply(fn, group, confirmation) {
      const checked = p.t.blocks.filter((b) => b.checkedAt).map((b) => b.id);
      fn();
      try {
        history.accept(p.t, group, confirmation);
      } catch (error) {
        p.t = history.current();
        p.refresh();
        toast('Änderung nicht übernommen: ' + error.message);
        return false;
      }
      if (checked.some((id) => p.block(id) && !p.block(id).checkedAt)) {
        toast('Geänderter Inhalt muss erneut geprüft werden.');
      }
      return true;
    }
    p.input = (fn) => {
      if (!apply(fn, document.activeElement, false)) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        history.finish();
        if (!top.contains(document.activeElement)) p.header();
        if (!nav.contains(document.activeElement)) p.navigation();
        p.marks();
        if (p.visiblePanel && !side.contains(document.activeElement)) tools();
      }, 400);
    };
    p.change = (fn, message, confirmation = false) => {
      p.flush();
      if (!apply(fn, null, confirmation)) return false;
      p.refresh();
      if (message) toast(message);
      return true;
    };
    function restore(travel) {
      p.flush();
      const next = travel();
      if (next) {
        p.t = next;
        p.refresh();
      }
    }
    p.undo = () => restore(history.undo);
    p.redo = () => restore(history.redo);
    function layout() {
      nav.hidden = !p.showNav;
      side.hidden = !p.visiblePanel;
      main.hidden = mobile.matches && Boolean(p.visiblePanel || p.showNav);
    }
    p.panel = (value) => {
      p.flush();
      p.visiblePanel = value;
      if (value && narrow.matches) p.showNav = false;
      layout();
      tools();
      p.header();
    };
    p.activate = (id) => {
      if (p.active === id) return;
      p.active = id;
      const owner = p.block(id)?.categoryId;
      if (owner && !opened.has(owner)) {
        opened.add(owner);
        p.navigation();
      }
      p.highlight();
      if (p.visiblePanel && p.visiblePanel !== 'issues') tools();
    };
    p.highlight = () => {
      for (const [id, node] of pieces) node.classList.toggle('selected', p.active === id);
      for (const b of nav.querySelectorAll('[data-ref]')) b.classList.toggle('active', b.dataset.ref === p.active);
    };
    p.go = (id) => {
      const owner = p.t.blocks.find((b) => b.fields?.some((f) => f.id === id));
      const field = (owner ? owner.fields : p.t.variables).find((f) => f.id === id);
      if (field) return p.fieldDialog(owner || null, field);
      if (id === 'general') return p.settings();
      if (mobile.matches) {
        p.showNav = false;
        p.panel(null);
      }
      const category = p.block(id)?.categoryId;
      if (category) opened.add(category);
      if (folded.delete(category || id)) p.documentView();
      p.activate(id);
      p.navigation();
      p.highlight();
      const node = pieces.get(id);
      if (!node) return;
      node.classList.add('revealed');
      scrolling = true;
      node.scrollIntoView({ block: 'start' });
      node.focus({ preventScroll: true });
      requestAnimationFrame(() => scrolling = false);
    };
    main.onscroll = () => {
      if (
        scrolling || main.hidden ||
        main.contains(document.activeElement) && document.activeElement.matches('textarea,[contenteditable]')
      ) return;
      const anchor = main.getBoundingClientRect().top + 130;
      let id = 'introduction';
      for (const [key, n] of pieces) if (n.offsetHeight && n.getBoundingClientRect().top <= anchor) id = key;
      if (!nav.querySelector(`[data-ref="${CSS.escape(id)}"]`)) id = p.block(id)?.categoryId || id;
      for (const b of nav.querySelectorAll('[data-ref]')) b.classList.toggle('active', b.dataset.ref === id);
    };
    let previousPanel, previousId;
    function tools() {
      const same = previousPanel === p.visiblePanel && previousId === p.active;
      const old = same ? side.scrollTop : 0;
      const open = same ? Array.from(side.querySelectorAll('details'), (n) => n.open) : [];
      previousPanel = p.visiblePanel;
      previousId = p.active;
      side.replaceChildren();
      if (!p.visiblePanel) return;
      const line = el('div', 'row tabs');
      for (
        const [value, label, symbol] of [['properties', 'Details', 'settings'], ['preview', 'Vorschau', 'eye'], [
          'issues',
          'Prüfung',
          'check',
        ]]
      ) {
        const tab = btn(
          label,
          () => p.panel(value),
          'ghost small ' + (p.visiblePanel === value ? 'active' : ''),
          symbol,
        );
        tab.setAttribute('aria-pressed', p.visiblePanel === value);
        line.append(tab);
      }
      line.append(tool('Seitenleiste schließen', () => p.panel(null), 'close'));
      const content = el('div', 'stack side-content');
      side.append(line, content);
      ({ properties: p.properties, preview: p.preview, issues: p.issues })[p.visiblePanel](content);
      if (p.visiblePanel === 'properties') {
        side.querySelectorAll('details').forEach((n, i) => {
          if (open[i] !== undefined) n.open = open[i];
        });
      }
      side.scrollTop = old;
    }
    p.refresh = () => {
      const scroll = main.scrollTop;
      p.documentView();
      p.header();
      p.navigation();
      layout();
      tools();
      main.scrollTop = scroll;
    };
    app.installShell(p, options);
    for (
      const install of [
        app.installStructure,
        app.installRich,
        app.installFields,
        app.installProperties,
        app.installPreview,
        app.installReview,
        app.installDocument,
        app.installNavigation,
      ]
    ) install(p);
    const listeners = new AbortController();
    const { signal } = listeners;
    document.addEventListener('keydown', (e) => {
      if (
        !root.getClientRects().length || root.closest('[inert]') ||
        document.querySelector('dialog[open],:popover-open') || e.isComposing
      ) return;
      const key = e.key.toLowerCase();
      if (key === 'escape') {
        if (p.visiblePanel) p.panel(null);
        else if (mobile.matches && p.showNav) p.toggleNav();
        else document.activeElement.blur();
        return;
      }
      if (!e.ctrlKey && !e.metaKey) return;
      if (nav.contains(e.target) && (key === 'z' || key === 'y')) return;
      const action = {
        s: p.save,
        k: () => {
          if (!p.showNav) p.toggleNav();
          nav.querySelector('input').select();
        },
        z: e.shiftKey ? p.redo : p.undo,
        y: p.redo,
      }[key];
      if (action) {
        e.preventDefault();
        action();
      }
    }, { signal });
    for (const size of [mobile, narrow]) {
      size.addEventListener('change', () => {
        p.showNav = !mobile.matches && !(narrow.matches && p.visiblePanel);
        layout();
        p.header();
      }, { signal });
    }
    p.refresh();
    return {
      focus: p.go,
      status: p.status,
      testDirty: () => p.testDirty?.() || p.dialogDirty(),
      destroy() {
        listeners.abort();
        p.flush();
        p.dispose();
        p.disconnect();
        root.remove();
      },
    };
  }
  app.mountDesigner = mountDesigner;
})(globalThis.HRE);
