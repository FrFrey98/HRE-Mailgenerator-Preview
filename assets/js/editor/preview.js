window.HRE.installPreview = function (p) {
  'use strict';
  const h = window.HRE;
  const el = (...args) => p.el(...args);
  const btn = (...args) => p.btn(...args);
  const presets = ['Standard', 'Minimal', 'Umfangreich'];
  const own = 'Eigene Angaben';
  const byOrder = (a, b) => a.order - b.order;
  let sample, personal, sidebar, total = false;
  p.resetPreview = () => {
    sample = personal = sidebar = null;
    total = false;
  };

  function currentSample() {
    if (sample?.mode !== own) return example(sample?.mode ?? presets[0]);
    // Keep deliberate choices across navigation, draft edits and undo, but never activate stale ids.
    const active = new Set(h.sections(p.t).flatMap((section) => section.blocks.map((b) => b.id)));
    return {
      ...personal,
      selectedBlockIds: personal.selectedBlockIds.filter((id) => active.has(id)),
      customText: p.t.custom?.enabled === false ? '' : personal.customText,
    };
  }

  function example(mode) {
    const t = p.t;
    const state = h.newState(t.id);
    state.mode = mode;
    state.variables = h.sampleValues(t);
    const sections = h.sections(t);
    const blocks = sections.flatMap((s) => s.blocks);
    const byId = new Map(blocks.map((b) => [b.id, b]));
    let ids = new Set(h.sampleSelection(t));
    // Extend the engine's minimum selection without dropping prerequisites.
    function extend(selected, block) {
      if (selected.has(block.id)) return selected;
      const next = new Set([block.id]);
      for (const id of next) {
        if (!byId.has(id)) return;
        for (const dep of byId.get(id).requires ?? []) next.add(dep);
      }
      const chosen = (id) => selected.has(id) || next.has(id);
      if (blocks.some((b) => chosen(b.id) && b.excludes?.some(chosen))) return;
      if (
        sections.some((s) =>
          s.blocks.filter((b) => chosen(b.id)).length >
            (s.max ?? (s.exclusiveGroup ? 1 : Infinity))
        )
      ) return;
      return new Set([...selected, ...next]);
    }
    // A greedy choice can prevent a later minimum. Retry only then, bounded for unfinished drafts.
    const unmet = (selected) =>
      sections.find((s) => s.min && s.blocks.filter((b) => selected.has(b.id)).length < s.min);
    let attempts = 2000;
    function complete(selected, previous, start = 0) {
      const section = unmet(selected);
      if (!section) return selected;
      for (let i = section === previous ? start : 0; i < section.blocks.length; i++) {
        if (--attempts < 0) return;
        const block = section.blocks[i];
        if (selected.has(block.id)) continue;
        const next = extend(selected, block);
        const solution = next && complete(next, section, i + 1);
        if (solution) return solution;
      }
    }
    if (unmet(ids)) ids = complete(new Set()) ?? ids;
    if (mode === 'Standard') {
      const withFields = blocks.find((b) => b.fields?.length);
      if (withFields) ids = extend(ids, withFields) ?? ids;
    } else if (mode === 'Umfangreich') {
      for (const block of blocks) ids = extend(ids, block) ?? ids;
    } else {
      for (const f of [...t.variables, ...t.blocks.flatMap((b) => b.fields ?? [])]) {
        if (!f.required) state.variables[f.id] = f.type === 'multi' ? [] : '';
      }
    }
    state.selectedBlockIds = [...ids];
    if (t.custom?.enabled !== false && (t.custom?.required || !ids.size || mode === 'Umfangreich')) {
      state.customText = 'Fiktive Rückfrage zum Test.';
    }
    return state;
  }

  function generate(state) {
    return h.generateEmail({ template: p.t, ...state });
  }

  function notice(errors) {
    const box = el('div', 'alert pv-errors');
    box.append(el('strong', '', 'Unvollständig'));
    const list = el('ul');
    for (const err of errors) list.append(el('li', '', err.message));
    box.append(list);
    return box;
  }

  function check(text, checked, onChange) {
    const label = el('label', 'check pv-check');
    const input = el('input');
    input.type = 'checkbox';
    input.autocomplete = 'off';
    input.checked = checked;
    input.onchange = () => onChange(input.checked);
    label.append(input, el('span', '', text));
    return label;
  }

  function control(field, value, update) {
    const ui = h.fieldControl(field, p.uid('sample') + '-');
    ui.label.classList.add('pv-field');
    ui.set(value);
    ui.label.oninput = () => update(ui.read());
    return ui.label;
  }

  // Keep the controls mounted while visibility and validation change.
  function form(root, state, changed) {
    const t = p.t;
    const selected = new Set(state.selectedBlockIds);
    const fields = new Map();
    const active = !total && p.block(p.active);
    const category = !total && t.categories.find((c) => c.id === p.active);
    const scope = active && !active.active
      ? {
        ...t,
        blocks: t.blocks.map((b) => b.id === active.id ? { ...b, active: true } : b),
      }
      : t;
    if (active && !selected.has(active.id) && active.fields?.length) {
      root.append(
        el(
          'small',
          'muted',
          `Die Zusatzfelder für „${active.label}“ sind auch ohne Auswahl in der Einzelvorschau sichtbar.`,
        ),
      );
    }
    function addFields(parent, items = []) {
      for (const f of items) {
        const node = control(f, state.variables[f.id], (value) => {
          state.variables[f.id] = value;
          update();
        });
        fields.set(f.id, node);
        parent.append(node);
      }
    }
    function update() {
      state.selectedBlockIds = [...selected];
      const ids = [...selected];
      if (active) ids.push(active.id);
      if (category) { for (const b of t.blocks) if (b.categoryId === category.id && b.active) ids.push(b.id); }
      const visible = h.visibleFieldIds(scope, ids, state.variables);
      for (const [id, node] of fields) node.hidden = !visible.has(id);
      changed();
    }
    root.append(el('small', 'muted', 'Nur fiktive Angaben verwenden. * Pflichtfeld'));
    addFields(root, t.variables);
    for (const section of h.sections(t)) {
      const group = el('fieldset', 'pv-group');
      const max = section.max ?? (section.exclusiveGroup ? 1 : null);
      const rule = [section.min && `mind. ${section.min}`, max != null && `max. ${max}`].filter(Boolean).join(
        ', ',
      );
      group.append(el('legend', '', section.label + (rule ? ` · ${rule}` : '')));
      const choices = new Map();
      for (const b of section.blocks) {
        const choice = check(b.label, selected.has(b.id), (yes) => {
          if (yes && max === 1) {
            for (const [id, input] of choices) {
              selected.delete(id);
              input.checked = id === b.id;
            }
          }
          if (yes) selected.add(b.id);
          else selected.delete(b.id);
          update();
        });
        choices.set(b.id, choice.querySelector('input'));
        group.append(choice);
        addFields(group, b.fields);
      }
      root.append(group);
    }
    if (active && !active.active) addFields(root, active.fields);
    if (t.custom?.enabled !== false) {
      root.append(
        control(
          { ...t.custom, id: 'custom', label: t.custom?.label || 'Individuelle Rückfragen', type: 'textarea' },
          state.customText,
          (value) => {
            state.customText = value;
            update();
          },
        ),
      );
    }
    update();
  }

  function editSample(done) {
    const m = p.modal('Beispieldaten bearbeiten');
    const draft = structuredClone(sample);
    const root = el('div', 'pv-form');
    const status = el('div');
    m.body.append(root, status);
    form(root, draft, () => {
      const { errors } = generate(draft);
      status.replaceChildren(...(errors.length ? [notice(errors)] : []));
    });
    m.footer.append(
      btn('Abbrechen', m.close),
      btn('Übernehmen', () => {
        personal = sample = draft;
        sample.mode = own;
        m.close();
        done();
      }, 'primary'),
    );
  }

  function origins(ids) {
    const t = p.t;
    const parts = ['introduction'];
    const position = t.custom?.position ?? 'end';
    function custom(at) {
      if (position === at && t.custom?.enabled !== false && sample.customText.trim()) parts.push(':custom');
    }
    custom('start');
    for (const category of [...t.categories].sort(byOrder)) {
      custom(category.id);
      const blocks = t.blocks.filter((b) => b.categoryId === category.id && b.active && ids.includes(b.id));
      for (const b of blocks.sort(byOrder)) parts.push(b.id);
    }
    custom('end');
    parts.push('closing');
    return parts;
  }

  function renderPreview(root, modal) {
    sample = currentSample();
    const t = p.t;
    const result = generate(sample);
    const category = t.categories.find((c) => c.id === p.active);
    const whole = total || p.active === 'general';
    const ids = whole
      ? origins(sample.selectedBlockIds)
      : category
      ? t.blocks.filter((b) => b.active && b.categoryId === category.id).sort(byOrder).map((b) => b.id)
      : [p.active];
    const errors = whole ? result.errors : result.errors.filter((e) => e.code === 'configuration');
    const parts = [];
    const paper = el('div', 'pv-paper');
    for (const id of ids) {
      if (whole && !result.text && result.errors.some((e) => e.code === 'size')) break;
      const block = p.block(id);
      const label = block?.label ??
        ({
          introduction: 'Einleitung',
          closing: 'Abschluss',
          ':custom': t.custom?.label || 'Individuelle Rückfragen',
        })[id];
      if (label == null) continue;
      const disabled = id === ':custom' && t.custom?.enabled === false;
      const text = id === ':custom'
        ? (disabled ? '' : sample.customText.trim())
        : h.previewPart(t, id, sample.variables).trim();
      if (whole && !text) continue;
      parts.push(text);
      const section = el('section', 'pv-part');
      const link = btn(
        label || 'Ohne Bezeichnung',
        () => {
          modal?.close();
          p.go(id);
        },
        'ghost small pv-source',
        'link',
      );
      link.title = 'Zur Stelle im Entwurf';
      section.append(link);
      if (disabled || (block && !block.active)) section.append(el('small', 'muted', 'Inaktiv'));
      const body = el('div', 'pv-text');
      if (!text) body.append(el('span', 'muted', 'Kein Text für diese Angaben.'));
      for (const piece of text.split(/(\{\{[^{}]+\}\}|\[\[[^\[\]]+\]\])/g)) {
        if (/^(\{\{|\[\[)/.test(piece)) {
          body.append(el('mark', '', piece));
          if (!whole && !errors.length) errors.push({ message: 'Platzhalter oder Bedingungen prüfen.' });
        } else body.append(piece);
      }
      if (!whole && !disabled && id === ':custom' && !text && t.custom?.required) {
        errors.push({ message: 'Individuelle Rückfrage ergänzen.' });
      }
      section.append(body);
      paper.append(section);
    }
    // A valid overall preview must always agree with the generator, including paragraph order.
    if (whole && result.text && parts.join('\n\n') !== result.text) {
      paper.replaceChildren(el('div', 'pv-text', result.text));
    }
    if (!paper.childElementCount) paper.append(el('span', 'muted', 'Keine Textabschnitte vorhanden.'));
    const refresh = () => {
      if (modal) renderPreview(modal.body, modal);
      if (sidebar?.isConnected) p.preview(sidebar);
    };
    const count = result.selectedBlockCount;
    const summary = el(
      'small',
      'muted',
      whole
        ? `Antwortmail · ${count} ${count === 1 ? 'Textbaustein' : 'Textbausteine'}`
        : category
        ? `Kategorie · ${category.label}`
        : 'Aktueller Abschnitt · unabhängig von der Auswahl',
    );
    const content = el('div', 'pv-content');
    content.append(summary);
    if (errors.length) content.append(notice(errors));
    content.append(paper);
    // Updates from typing in the document must not replace a focused sample picker.
    const existing = root.querySelector(':scope > .pv-view');
    if (existing && existing.dataset.mode === sample.mode && existing.dataset.total === String(total)) {
      const focused = [...existing.querySelectorAll('.pv-source')].indexOf(document.activeElement);
      existing.querySelector('.pv-content').replaceWith(content);
      if (focused >= 0) content.querySelectorAll('.pv-source')[focused]?.focus({ preventScroll: true });
      return;
    }
    const view = el('div', 'pv-view');
    view.dataset.mode = sample.mode;
    view.dataset.total = String(total);
    const tabs = el('div', 'pv-tabs');
    ['Einzeln', 'Gesamt'].forEach((name, i) => {
      const tab = btn(name, () => {
        total = Boolean(i);
        refresh();
      });
      tab.setAttribute('aria-pressed', String(total === Boolean(i)));
      tabs.append(tab);
    });
    if (!modal) {
      tabs.append(btn(
        'Vollbild',
        () => {
          const full = p.modal('Vorschau', { wide: true });
          full.dialog.classList.add('pv-full');
          renderPreview(full.body, full);
          full.footer.append(btn('Schließen', full.close));
        },
        'ghost small',
        'expand',
      ));
    }
    const tools = el('div', 'row pv-tools');
    const picker = el('select');
    picker.setAttribute('aria-label', 'Beispiel wählen');
    for (const name of presets) picker.append(new Option(name, name));
    if (personal) picker.append(new Option(own, own));
    picker.value = sample.mode;
    picker.onchange = () => {
      sample = picker.value === own ? personal : { mode: picker.value };
      refresh();
    };
    tools.append(picker, btn('Beispieldaten', () => editSample(refresh), 'small', 'edit'));
    view.append(
      tabs,
      tools,
      btn(
        'Testmodus starten',
        () => {
          modal?.close();
          p.test();
        },
        '',
        'eye',
      ),
      content,
    );
    const controls = 'button,select';
    const focused = [...root.querySelectorAll(controls)].indexOf(document.activeElement);
    root.replaceChildren(view);
    if (focused >= 0) view.querySelectorAll(controls)[focused]?.focus({ preventScroll: true });
  }
  p.preview = (container) => {
    sidebar = container;
    renderPreview(container);
  };

  let test;
  p.testDirty = () => Boolean(test?.dialog.open && test.dirty());
  p.test = () => {
    if (test?.dialog.open) return;
    const m = p.modal('Testmodus', { wide: true });
    const errors = h.validateTemplate(p.t);
    if (errors.length) {
      m.body.append(el('p', 'alert', `Vor dem Test korrigieren: ${errors[0]}`));
      m.footer.append(
        btn('Schließen', m.close),
        btn('Vorlagenprüfung', () => {
          m.close();
          p.panel('issues');
        }),
      );
      return;
    }
    const session = test = { dialog: m.dialog, dirty: () => false };
    m.dialog.addEventListener('close', () => {
      if (test === session) test = null;
    }, { once: true });
    const grid = el('div', 'pv-test');
    const tools = el('div', 'row pv-tools');
    const leave = btn('Test beenden', () => discard(m.close));
    const picker = el('select');
    picker.setAttribute('aria-label', 'Testbeispiel');
    for (const name of presets) picker.append(new Option(name, name));
    tools.append(picker, btn('Beispiel laden', () => discard(() => start(example(picker.value)))));
    if (sample) tools.append(btn('Vorschauwerte laden', () => discard(() => start(currentSample()))));
    m.body.append(tools, grid);
    m.footer.append(leave);

    function discard(action) {
      if (session.dirty()) {
        p.ask('Bearbeitung verwerfen?', 'Deine Änderungen an der Testmail gehen verloren.', 'Verwerfen', action);
      } else action();
    }
    p.guard(m.dialog, () => session.dirty(), () => discard(m.close));

    function start(initialState) {
      session.dirty = h.mountTest(grid, p.t, { initialState, discard });
    }
    start();
  };
};
