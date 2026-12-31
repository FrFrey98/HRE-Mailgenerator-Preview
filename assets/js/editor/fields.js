window.HRE.installFields = function (p) {
  'use strict';
  const types = {
    text: ['Kurztext', 'type', 'Eine Zeile'],
    textarea: ['Langtext', 'text', 'Mehrere Zeilen'],
    integer: ['Ganze Zahl', 'field', 'Zum Beispiel 3'],
    decimal: ['Dezimalzahl', 'edit', 'Zum Beispiel 2,5'],
    duration: ['Stunden', 'clock', 'Dauer oder Spanne'],
    period: ['Zeitraum', 'calendar', 'Tage oder Wochen, auch als Spanne'],
    date: ['Datum', 'calendar', 'Tag, Monat, Jahr'],
    boolean: ['Ja / Nein', 'check', 'Eine Entscheidung'],
    select: ['Einfachauswahl', 'chevron', 'Eine Option'],
    multi: ['Mehrfachauswahl', 'list', 'Mehrere Optionen'],
  };
  const choices = (type) => type === 'select' || type === 'multi';
  const scope = (block) => [...p.t.variables, ...(block?.fields || [])];
  const numeric = (type) => ['integer', 'decimal', 'duration'].includes(type);
  const allFields = (t) => [...t.variables, ...t.blocks.flatMap((b) => b.fields || [])];
  const caption = (field) =>
    `${field.label || 'Ohne Bezeichnung'} · ${p.t.variables.includes(field) ? 'allgemein' : 'Zusatzfeld'}`;
  function independent(fields, id) {
    const index = new Map(fields.map((field) => [field.id, field]));
    return fields.filter((field) => {
      const seen = new Set([id]);
      for (let current = field; current; current = index.get(current.when?.field)) {
        if (seen.has(current.id)) return false;
        seen.add(current.id);
      }
      return true;
    });
  }
  function optionMatch(field, replacement, id) {
    const original = field.options?.find((o) => o.id === id);
    if (!original) return;
    const output = (o) => o.output.trim() ? o.output : o.label;
    const matches = replacement.options?.filter((o) =>
      o.active && o.label === original.label && output(o) === output(original)
    );
    if (matches?.length === 1) return matches[0];
  }
  const token = (id) => `{{${id}}}`;
  const count = (n) => `${n} ${n === 1 ? 'Verwendung' : 'Verwendungen'}`;
  const el = (...args) => p.el(...args);
  const btn = (...args) => p.btn(...args);

  // Keep the actual reference alongside its navigation target, including hidden variants.
  function references(t) {
    const index = new Map();
    function add(id, target, label, update, amount = 1, rule) {
      if (!index.has(id)) index.set(id, []);
      index.get(id).push({ target, label, update, amount, rule });
    }
    function text(obj, key, target, label) {
      const hits = new Map();
      for (const [, id] of (obj[key] || '').matchAll(/\{\{([a-z][a-z0-9_-]*)\}\}/g)) {
        hits.set(id, (hits.get(id) || 0) + 1);
      }
      for (const [id, n] of hits) {
        add(id, target, label, (next) => {
          obj[key] = obj[key].replaceAll(token(id), token(next));
        }, n);
      }
    }
    function condition(rule, target, label) {
      add(
        rule.field,
        target,
        label,
        (next) => {
          rule.field = next;
        },
        1,
        rule,
      );
    }
    text(t, 'introduction', 'introduction', 'Einleitung');
    text(t, 'closing', 'closing', 'Abschluss');
    for (const owner of [t, ...t.blocks]) {
      const general = owner === t;
      if (!general) text(owner, 'text', owner.id, owner.label);
      for (const [i, c] of (owner.conditions || []).entries()) {
        const end = general && t.closing.includes(`[[${c.id}]]`) && !t.introduction.includes(`[[${c.id}]]`);
        const target = general ? (end ? 'closing' : 'introduction') : owner.id;
        const label = `${general ? (end ? 'Abschluss' : 'Einleitung') : owner.label} · Abschnitt ${i + 1}`;
        condition(c, target, `${label} · Bedingung`);
        text(c, 'text', target, `${label} · Bedingter Text`);
        text(c, 'one', target, `${label} · Einzahl`);
      }
      for (const f of general ? t.variables : owner.fields || []) {
        if (f.when) condition(f.when, f.id, `Sichtbarkeit: ${f.label}`);
      }
    }
    return index;
  }
  const total = (refs) => refs.reduce((n, ref) => n + ref.amount, 0);

  p.fields = (container, block) => {
    const list = el('div', 'fld-list');
    const fields = block ? block.fields || [] : p.t.variables;
    const refs = references(p.t);
    for (const [i, field] of fields.entries()) {
      const [name, icon] = types[field.type];
      const row = btn('', () => p.fieldDialog(block, field), 'fld-row');
      const copy = el('span', 'fld-copy');
      copy.append(
        el('strong', '', field.label || 'Ohne Bezeichnung'),
        el(
          'span',
          'muted small',
          `${name}${field.required ? ' · Pflicht' : ''} · ${count(total(refs.get(field.id) || []))}` +
            (p.t.assistance?.maps.some(m => m.field === field.id) ? ' · Mit Feldzuordnung' : ''),
        ),
      );
      row.append(p.icon(icon), copy, p.icon('edit'));
      row.dataset.fieldId = field.id;
      const line = el('div', 'fld-line');
      line.append(row);
      if (fields.length > 1) {
        line.append(orderTools(fields, i, field.label, (delta) => {
          p.change(() => fields.splice(i + delta, 0, ...fields.splice(i, 1)), 'Feld verschoben');
          p.root.querySelector(`[data-field-id="${field.id}"].fld-row`)?.focus();
        }));
      }
      list.append(line);
    }
    if (!fields.length) {
      list.append(
        el('span', 'muted small', block ? 'Noch keine Zusatzfelder.' : 'Noch keine allgemeinen Eingabefelder.'),
      );
    }
    list.append(
      btn(
        block ? 'Zusatzfeld hinzufügen' : 'Feld hinzufügen',
        () => p.fieldDialog(block, null),
        'fld-add',
        'plus',
      ),
    );
    container.append(list);
  };

  function orderTools(items, i, title, move) {
    const tools = el('div', 'fld-tools');
    for (const [delta, label, icon] of [[-1, 'oben', 'up'], [1, 'unten', 'down']]) {
      const button = p.tool(`${title} nach ${label} verschieben`, () => move(delta), icon);
      button.disabled = !items[i + delta];
      tools.append(button);
    }
    return tools;
  }
  function technical(item) {
    const details = el('details', 'fld-technical');
    details.append(el('summary', '', 'Technische Details'), el('code', '', `ID: ${item.id}`));
    return details;
  }
  function labeled(title, control) {
    const label = el('label', 'fld-label', title);
    label.append(control);
    return label;
  }
  function select(title, items, value, change) {
    const input = el('select');
    for (const [id, name] of items) {
      const option = el('option', '', name);
      option.value = id;
      input.append(option);
    }
    input.value = value;
    if (input.selectedIndex < 0) {
      const missing = el('option', '', 'Nicht verfügbar – bitte ändern');
      missing.disabled = missing.selected = true;
      input.append(missing);
    }
    input.onchange = () => change(input.value);
    return labeled(title, input);
  }
  function check(title, value, change) {
    const label = el('label', 'check');
    const box = el('input');
    box.type = 'checkbox';
    box.checked = value;
    box.onchange = () => change(box.checked);
    label.append(box, title);
    return label;
  }
  function section(title, open = false) {
    const details = el('details', 'fld-section');
    details.open = open;
    const body = el('div', 'fld-group');
    details.append(el('summary', '', title), body);
    return body;
  }
  function apply(t, block, field, action) {
    const fields = block ? (t.blocks.find((b) => b.id === block.id).fields ??= []) : t.variables;
    const i = fields.findIndex((f) => f.id === field.id);
    if (action === 'remove') {
      if (i >= 0) fields.splice(i, 1);
    } else if (i < 0) fields.push(field);
    else fields[i] = field;
  }

  p.fieldDialog = (origin, existing, done) => {
    const draft = p.t;
    if (!existing && allFields(draft).length >= 250) {
      return p.toast('Höchstens 250 Felder pro Vorlage. Bitte ein vorhandenes Feld verwenden.');
    }
    let block = origin;
    const f = existing ? structuredClone(existing) : { id: p.uid('field'), label: '', required: true };
    if (choices(f.type)) f.options ??= [];
    const initial = JSON.stringify(f);
    // Stage option changes with the field; never mutate dependent rules on cancel.
    const redirects = new Map();
    const mapped = (id) => redirects.get(id) ?? id;
    const refs = references(p.t).get(f.id) || [];
    const maps = draft.assistance?.maps.filter(m => m.field === f.id) ?? [];
    const removeMaps = (t) => {
      if (maps.length) t.assistance.maps = t.assistance.maps.filter(m => m.field !== f.id);
    };
    function redirectOptions(map) {
      for (const [source, id] of Object.entries(map.options ?? {})) map.options[source] = mapped(id);
      return map;
    }
    const modal = p.modal(existing ? 'Feld bearbeiten' : 'Feld hinzufügen', { wide: true });
    const { body, footer } = modal;
    const close = () => modal.close();
    const dirty = () =>
      initial !== JSON.stringify(f) || redirects.size || block !== origin ||
      body.querySelector('input[type=number]:invalid');
    function leave(after) {
      const exit = () => {
        close();
        after?.();
      };
      if (dirty()) {
        p.ask(
          'Änderungen verwerfen?',
          'Die Änderungen an diesem Feld wurden noch nicht gespeichert.',
          'Verwerfen',
          exit,
        );
      } else exit();
    }
    p.guard(modal.dialog, dirty, () => leave());
    const cancel = () => btn('Abbrechen', () => leave(), 'ghost');
    const error = el('div', 'alert fld-error');
    error.setAttribute('role', 'alert');
    error.tabIndex = -1;
    const sample = el('output', 'fld-output');
    const option = () => ({ id: p.uid('option'), label: '', active: true, output: '' });
    const savedTypes = new Map();

    const example = el('div', 'fld-example');
    const testHost = el('div', 'fld-test');
    const prefix = `${p.uid('test')}-`;
    let test, testType, customValue = false;
    example.append(
      el('strong', 'small', 'Ausprobieren · nur fiktive Angaben, nicht gespeichert'),
      testHost,
      el('strong', 'small', 'In der Antwortmail'),
      sample,
    );
    function preview(rebuild = false) {
      error.hidden = true;
      const field = { ...f };
      delete field.when;
      const t = { schemaVersion: draft.schemaVersion, language: draft.language, introduction: token(f.id), variables: [field], blocks: [] };
      if (testType !== f.type) customValue = false;
      if (rebuild || testType !== f.type) {
        const previous = customValue ? test.read() : undefined;
        testType = f.type;
        test = HRE.fieldControl({ ...field, label: field.label || 'Testwert' }, prefix);
        if (customValue) test.set(previous);
        testHost.replaceChildren(test.label);
        testHost.oninput = () => {
          customValue = true;
          preview();
        };
      }
      if (!customValue) test.set(HRE.sampleValues(t)[f.id]);
      const result = HRE.previewPart(t, 'introduction', { [f.id]: test.read() });
      sample.textContent = result === t.introduction
        ? 'Bitte Testwert und Einstellungen prüfen.'
        : result || 'Keine Ausgabe';
      if (!f.required) sample.textContent += `\nLeer: ${f.fallback || 'Nur in passender Textbedingung verwenden'}`;
    }
    function input(title, key, obj = f, numeric = false) {
      const control = el('input');
      if (numeric) {
        control.type = 'number';
        control.step = ['decimal', 'duration'].includes(f.type) ? 'any' : '1';
        control.min = ['integer', 'decimal'].includes(f.type) ? -Number.MAX_SAFE_INTEGER : 0;
        control.max = f.type === 'duration'
          ? 24
          : f.type === 'multi'
          ? 100
          : ['text', 'textarea'].includes(f.type)
          ? 20000
          : Number.MAX_SAFE_INTEGER;
        control.required = f.type === 'duration';
      } else control.maxLength = key === 'label' ? 150 : 5000;
      control.value = obj[key] ?? '';
      control.oninput = () => {
        if (numeric && control.validity.badInput) return;
        if (numeric && !control.value) delete obj[key];
        else obj[key] = numeric ? control.valueAsNumber : control.value;
        preview(['label', 'placeholder', 'help'].includes(key));
      };
      return labeled(title, control);
    }
    function fail(message) {
      error.hidden = false;
      error.textContent = message;
      error.focus();
    }
    function commit(mutate, message, result) {
      if (draft !== p.t) return fail('Der Entwurf hat sich geändert. Bitte den Dialog erneut öffnen.');
      const trial = structuredClone(p.t);
      mutate(trial);
      const errors = (t) => HRE.inspectTemplate(t).filter((item) => item.level === 'error');
      const key = (item) => `${item.target}:${item.message}`;
      const before = new Set(errors(p.t).map(key));
      const issue = errors(trial).find((item) => item.target === f.id || !before.has(key(item)));
      if (issue) return fail(issue.message);
      try {
        HRE.assertShape(trial);
      } catch (e) {
        return fail(e.message);
      }
      close();
      p.change(() => mutate(p.t), message);
      if (result) done?.(result);
    }
    function save() {
      f.label = f.label.trim();
      if (!f.label) return fail('Bitte eine Bezeichnung eingeben.');
      const invalid = body.querySelector('input[type=number]:invalid');
      if (invalid) {
        invalid.closest('details').open = true;
        invalid.reportValidity();
        return;
      }
      const promote = existing && origin && !block;
      const incompatible = maps.length && HRE.assist.mapIssues({
        t: { schemaVersion: draft.schemaVersion, variables: [f], blocks: [] },
        maps: structuredClone(maps).map(redirectOptions),
      })[0];
      const run = () =>
        commit(
          (t) => {
            if (promote) apply(t, origin, existing, 'remove');
            apply(t, block, f);
            if (incompatible) removeMaps(t);
            else if (maps.length && redirects.size) {
              for (const map of t.assistance.maps) if (map.field === f.id) redirectOptions(map);
            }
            if (redirects.size) {
              for (const { rule } of references(t).get(f.id) || []) {
                if (rule?.op === 'is') rule.value = mapped(rule.value);
              }
            }
          },
          existing ? 'Feld gespeichert' : 'Feld hinzugefügt',
          f,
        );
      const changes = [];
      if (promote) {
        changes.push('Das Zusatzfeld wird für die gesamte Vorlage verfügbar. Alle Verwendungen bleiben erhalten.');
      }
      if (existing && existing.type !== f.type) {
        changes.push(
          'Beim Typwechsel entfallen nicht mehr passende Einstellungen einschließlich etwaiger Auswahloptionen.',
        );
      }
      if (incompatible) changes.push(`${incompatible.message} Beim Speichern wird die Feldzuordnung entfernt.`);
      if (redirects.size) changes.push('Die gewählten Optionen werden in Bedingungen und passenden Feldzuordnungen ersetzt.');
      if (changes.length) {
        p.ask(
          'Feld ändern?',
          `${changes.join(' ')} ${count(total(refs))}: ${
            [...new Set(refs.map((r) => r.label))].join('; ') || 'keine'
          }. Bitte danach die Ausgabe prüfen.`,
          incompatible ? 'Speichern und Zuordnung entfernen' : 'Speichern',
          run,
        );
      } else run();
    }
    function setType(type) {
      if (f.type !== type) {
        if (
          refs.some(({ rule }) =>
            (rule?.op === 'singular' && !numeric(type)) ||
            (rule?.op === 'is' && type !== existing?.type && !(choices(type) && choices(existing?.type)))
          )
        ) {
          edit();
          return fail('Dieser Typ passt nicht zu allen Bedingungen. Bitte zuerst die Verwendungen ändern.');
        }
        const previous = f.type;
        const settings = {};
        for (const key of ['min', 'max', 'ranges', 'decimals', 'options', 'join']) {
          if (key in f) settings[key] = f[key];
          delete f[key];
        }
        savedTypes.set(f.type, settings);
        f.type = type;
        Object.assign(f, savedTypes.get(type) || (type === 'duration' ? { min: 0, max: 24 } : {}));
        if (choices(type)) f.options = settings.options || f.options || [option(), option()];
        if (
          !savedTypes.has(type) && ((numeric(type) && numeric(previous)) ||
            (['text', 'textarea'].includes(type) && ['text', 'textarea'].includes(previous)))
        ) {
          for (const key of ['min', 'max']) if (key in settings) f[key] = settings[key];
        }
      }
      edit();
    }
    function pick() {
      const grid = el('div', 'fld-tiles');
      for (const [type, [name, icon, hint]] of Object.entries(types)) {
        if (type === 'period' && draft.schemaVersion !== 3) continue;
        const tile = btn('', () => setType(type), 'fld-tile');
        tile.setAttribute('aria-pressed', String(type === f.type));
        tile.append(p.icon(icon), el('strong', '', name), el('span', 'small muted', hint));
        grid.append(tile);
      }
      body.replaceChildren(
        el('p', 'muted small', existing ? 'Feldtyp wählen' : 'Schritt 1 von 2 · Feldtyp wählen'),
        grid,
      );
      footer.replaceChildren(existing ? btn('Zurück', edit, 'ghost', 'back') : cancel());
      (grid.querySelector('[aria-pressed=true]') || grid.firstElementChild).focus();
    }
    function options() {
      const box = section('Auswahloptionen', true);
      function draw() {
        box.replaceChildren(
          el(
            'span',
            'muted small',
            `${f.options.length}/100 · Ohne eigenen Wortlaut erscheint die Bezeichnung in der Antwortmail.`,
          ),
        );
        const focus = (i) => box.querySelectorAll('.fld-option')[i]?.querySelector('input').focus();
        for (const [i, o] of f.options.entries()) {
          const row = el('div', 'fld-option');
          const used = refs.filter(({ rule }) => rule?.op === 'is' && mapped(rule.value) === o.id);
          const tools = orderTools(f.options, i, `Option ${i + 1}`, (delta) => {
            f.options.splice(i + delta, 0, ...f.options.splice(i, 1));
            draw();
            focus(i + delta);
          });
          const remove = p.tool(
            `Option ${i + 1} löschen`,
            () => {
              const run = () => {
                f.options.splice(i, 1);
                draw();
                focus(Math.max(0, i - 1));
              };
              if (o.label || o.output) {
                p.ask(
                  'Option entfernen?',
                  `„${o.label || o.output}“ aus der Auswahl entfernen?`,
                  'Entfernen',
                  run,
                );
              } else run();
            },
            'trash',
            'danger',
          );
          remove.disabled = !!used.length;
          tools.append(remove);
          const active = check('Aktiv', o.active, (v) => {
            o.active = v;
            draw();
            focus(i);
          });
          active.querySelector('input').disabled = !!used.length && o.active;
          const label = input('Bezeichnung', 'label', o);
          label.addEventListener('input', () => {
            for (const item of box.querySelectorAll(`option[value="${o.id}"]`)) item.textContent = o.label;
          });
          row.append(label, input('Wortlaut in der Mail', 'output', o), active, tools, technical(o));
          box.append(row);
          if (maps.some(m => Object.values(m.options ?? {}).some(id => mapped(id) === o.id))) {
            box.append(el('span', 'small muted', 'Diese Option ist Ziel einer Feldzuordnung. Vor dem Entfernen die Zuordnung prüfen.'));
          }
          if (!used.length) continue;
          box.append(
            el('span', 'small muted', 'Vor dem Deaktivieren oder Entfernen in den Bedingungen ersetzen:'),
          );
          for (const ref of used) box.append(link(ref));
          const others = f.options.filter((other) => other !== o && other.active);
          if (!others.length) continue;
          let next;
          const replace = btn('Option in Bedingungen ersetzen', () => {
            p.ask(
              'Option ersetzen?',
              `${
                count(used.length)
              } von „${o.label}“ auf „${next.label}“ umstellen? Die Änderung gilt erst nach dem Speichern.`,
              'Ersetzen',
              () => {
                for (const { rule } of used) {
                  if (rule.value === next.id) redirects.delete(rule.value);
                  else redirects.set(rule.value, next.id);
                }
                draw();
                focus(i);
              },
            );
          });
          replace.disabled = true;
          box.append(
            select(
              'Andere Option',
              [['', 'Bitte wählen'], ...others.map((other) => [other.id, other.label])],
              '',
              (id) => {
                next = others.find((other) => other.id === id);
                replace.disabled = !next;
              },
            ),
            replace,
          );
        }
        if (f.options.length < 100) {
          box.append(btn(
            'Option hinzufügen',
            () => {
              f.options.push(option());
              draw();
              box.querySelector('.fld-option:last-of-type input')?.focus();
            },
            'ghost',
            'plus',
          ));
        }
        if (f.type === 'multi') {
          box.append(select(
            'Liste ausgeben',
            [
              ['and', p.t.language === 'en' ? 'A, B and C' : 'A, B und C'],
              ['comma', 'A, B, C'],
              ['lines', 'Aufzählung · je eine Zeile für • A, • B, • C'],
            ],
            f.join || 'and',
            (v) => {
              f.join = v;
              preview();
            },
          ));
        }
        preview(true);
      }
      draw();
      return box.parentNode;
    }
    function visibility() {
      const box = section('Wann wird das Feld angezeigt?', !!f.when);
      function draw() {
        const fields = independent(scope(block), f.id);
        box.replaceChildren(
          select(
            'Abhängig von',
            [['', 'Immer anzeigen'], ...fields.map((other) => [other.id, caption(other)])],
            f.when?.field || '',
            (id) => {
              if (id) f.when = { field: id, op: 'filled' };
              else delete f.when;
              draw();
            },
          ),
        );
        const source = fields.find((other) => other.id === f.when?.field);
        if (!source) return;
        const values = source.type === 'boolean'
          ? [['yes', 'Ja'], ['no', 'Nein']]
          : (source.options || []).filter((o) => o.active).map((o) => [o.id, o.label]);
        const ops = [['filled', 'ist ausgefüllt'], ['empty', 'ist leer']];
        if (values.length) ops.push(['is', source.type === 'multi' ? 'enthält' : 'ist gleich']);
        box.append(select('Bedingung', ops, f.when.op, (op) => {
          f.when = { field: source.id, op };
          if (op === 'is') f.when.value = values[0][0];
          draw();
        }));
        if (f.when.op === 'is') {
          box.append(select('Wert', values, f.when.value, (v) => {
            f.when.value = v;
          }));
        }
      }
      draw();
      return box.parentNode;
    }
    function link(ref) {
      return btn(
        `${ref.label}${ref.amount > 1 ? ` · ${ref.amount}×` : ''}`,
        () => leave(() => p.go(ref.target)),
        'ghost fld-link',
        'arrow',
      );
    }
    function usage() {
      const box = section(count(total(refs)), !refs.length);
      for (const ref of refs) box.append(link(ref));
      const remove = (t) => {
        removeMaps(t);
        apply(t, origin, existing, 'remove');
      };
      if (!refs.length) {
        box.append(
          btn(
            'Feld löschen',
            () =>
              p.ask(
                'Feld löschen?',
                (maps.length ? `„${existing.label}“ und die zugehörige Feldzuordnung löschen?` : `„${existing.label}“ wird nicht verwendet.`) +
                  ' Ungespeicherte Eingaben im Dialog werden verworfen.',
                'Löschen',
                () => commit(remove, 'Feld gelöscht'),
              ),
            'danger',
            'trash',
          ),
        );
      } else {
        const candidates = independent(scope(origin), f.id).filter((other) =>
          other.type === existing.type &&
          refs.every(({ rule }) =>
            rule?.op !== 'is' || !choices(other.type) || optionMatch(existing, other, rule.value)
          )
        );
        box.append(
          el(
            'span',
            'small muted',
            'Vor dem Löschen alle Verwendungen entfernen oder durch ein passendes Feld ersetzen.',
          ),
        );
        if (candidates.length) {
          let next;
          const replace = btn(
            'Überall ersetzen',
            () =>
              p.ask(
                'Überall ersetzen?',
                `${
                  count(total(refs))
                } von „${existing.label}“ auf „${next.label}“ umstellen. Das bisherige Feld bleibt erhalten. Feldzuordnungen werden nicht übertragen. Ungespeicherte Eingaben im Dialog werden verworfen.`,
                'Ersetzen',
                () =>
                  commit((t) => {
                    for (const ref of references(t).get(f.id) || []) {
                      if (ref.rule?.op === 'is' && choices(existing.type)) {
                        ref.rule.value = optionMatch(existing, next, ref.rule.value).id;
                      }
                      ref.update(next.id);
                    }
                  }, 'Verwendungen ersetzt'),
              ),
          );
          replace.disabled = true;
          box.append(
            select(
              'Ersatzfeld',
              [['', 'Bitte wählen'], ...candidates.map((other) => [other.id, caption(other)])],
              '',
              (id) => {
                next = candidates.find((other) => other.id === id);
                replace.disabled = !next;
              },
            ),
            replace,
          );
        } else {box.append(
            el(
              'span',
              'small muted',
              'Kein passendes Ersatzfeld desselben Typs mit passenden Bedingungen und Auswahloptionen verfügbar.',
            ),
          );}
      }
      return box.parentNode;
    }
    function edit() {
      const form = el('div', 'fld-form');
      const head = el('div', 'row fld-head');
      head.append(
        el('strong', '', `${existing ? '' : '2 von 2 · '}${types[f.type][0]}`),
        btn('Typ ändern', pick, 'ghost small', 'edit'),
      );
      const label = input('Bezeichnung', 'label');
      const duplicates = el('div', 'fld-list');
      const checkDuplicates = () => {
        const name = f.label.trim().toLocaleLowerCase('de');
        duplicates.replaceChildren();
        if (name) {
          for (const other of allFields(p.t)) {
            if (other.id !== f.id && other.label.trim().toLocaleLowerCase('de') === name) {
              duplicates.append(
                link({ label: `Gleiche Bezeichnung prüfen: ${caption(other)}`, target: other.id }),
              );
            }
          }
        }
        duplicates.hidden = !duplicates.childElementCount;
      };
      label.addEventListener('input', checkDuplicates);
      checkDuplicates();
      form.append(head, label, duplicates);
      if (origin) {
        form.append(
          select(
            'Gilt für',
            [['local', `Nur diesen Textbaustein: ${origin.label}`], ['all', 'Gesamte Vorlage']],
            block ? 'local' : 'all',
            (v) => {
              if (v === 'all' && f.when && !p.t.variables.some((other) => other.id === f.when.field)) {
                edit();
                return fail(
                  'Bitte zuerst das steuernde Feld allgemein verfügbar machen oder die Sichtbarkeit ändern.',
                );
              }
              block = v === 'local' ? origin : null;
              edit();
            },
          ),
        );
      } else {form.append(
          el(
            'span',
            'muted small',
            block ? `Zusatzfeld · ${block.label}` : 'Allgemeines Eingabefeld · Gesamte Vorlage',
          ),
        );}
      const fallback = el('div', 'fld-list');
      fallback.append(
        input('Ersatztext bei leerer Eingabe', 'fallback'),
        el(
          'span',
          'small muted',
          'Ohne Ersatztext: Im Dokument den gewünschten Text markieren und eine Bedingung „ist ausgefüllt“ für dieses Feld anlegen.',
        ),
      );
      fallback.hidden = f.required;
      form.append(
        check('Pflichtfeld', f.required, (v) => {
          f.required = v;
          fallback.hidden = v;
          preview(true);
        }),
        fallback,
      );
      if (choices(f.type)) form.append(options());
      const settings = section('Eingabe und Ausgabe', ['duration', 'period'].includes(f.type));
      if (f.type === 'period') settings.append(el('span', 'small muted',
        'Tage oder Wochen mit Einheit eingeben, z. B. 1 Tag oder 2–3 Wochen. Bis zu zwei Nachkommastellen. Die Einheit erscheint automatisch in der Sprache der Vorlage.'));
      settings.append(input('Hilfetext', 'help'));
      settings.append(input('Eingabehinweis (kein Vorgabewert)', 'placeholder'));
      if (!['boolean', 'date', 'select', 'period'].includes(f.type)) {
        const unit = f.type === 'multi'
          ? 'Optionen'
          : ['text', 'textarea'].includes(f.type)
          ? 'Zeichen'
          : f.type === 'duration'
          ? 'Stunden'
          : 'Wert';
        const limits = el('div', 'fld-pair');
        limits.append(input(`Minimum · ${unit}`, 'min', f, true), input(`Maximum · ${unit}`, 'max', f, true));
        settings.append(limits);
      }
      if (f.type === 'duration') {
        settings.append(
          el(
            'span',
            'small muted',
            'Beide Grenzen zwischen 0 und 24 angeben. „h“ nicht zusätzlich eintragen, wenn es bereits im Text steht.',
          ),
          check('Spannen erlauben', f.ranges !== false, (v) => {
            f.ranges = v;
            preview();
          }),
          check('Nachkommastellen erlauben', f.decimals !== false, (v) => {
            f.decimals = v;
            preview();
          }),
        );
      }
      const around = el('div', 'fld-pair');
      around.append(input('Text vor der Angabe', 'prefix'), input('Text nach der Angabe', 'suffix'));
      settings.append(around, el('span', 'small muted', 'Benötigte Leerzeichen ausdrücklich eintragen.'));
      form.append(settings.parentNode, visibility(), example, technical(f));
      if (existing && HRE.assist?.supports?.(draft)) {
        const mapping = section('Automatische Übernahme');
        mapping.append(el('span', 'small muted', maps.length
          ? `Quelle: ${HRE.assist.facts[maps[0].fact]?.label ?? 'Bitte prüfen'}`
          : 'Bisher wird dieses Feld manuell ausgefüllt.'),
          btn(maps.length ? 'Zuordnung bearbeiten und testen' : 'Quelle zuordnen',
            () => leave(() => p.manageRules({ field: f.id })), 'ghost'));
        form.append(mapping.parentNode);
      }
      if (existing) form.append(usage());
      form.append(error);
      body.replaceChildren(form);
      footer.replaceChildren(cancel(), btn(existing ? 'Speichern' : 'Feld hinzufügen', save, 'primary', 'check'));
      preview(true);
      label.querySelector('input').focus();
    }
    if (existing) edit();
    else pick();
  };
};
