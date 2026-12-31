// Feldzuordnungen verwenden dieselbe Validierung und Ausgabe wie die Antwortmail.
((p, h) => {
  const { el, btn, label, select } = p;
  const modes = {
    auto: 'Vorausfüllen',
    confirm: 'Einzeln bestätigen',
    guide: 'Nur als Orientierung',
  };
  const kinds = {
    clear: 'Eindeutig',
    missing: 'Nicht gefunden',
    empty: 'Unbeantwortet',
    uncertain: 'Unsicher',
    conflict: 'Widersprüchlich',
    skip: 'Nicht zutreffend',
  };
  const types = {
    text: 'Einzeiliger Text',
    textarea: 'Mehrzeiliger Text',
    boolean: 'Ja/Nein',
    integer: 'Ganze Zahl',
    decimal: 'Dezimalzahl',
    duration: 'Stunden',
    period: 'Zeitraum',
    select: 'Einfachauswahl',
    multi: 'Mehrfachauswahl',
    date: 'Datum',
  };
  const choices = (d) =>
    d.type === 'boolean'
      ? [['yes', 'Ja'], ['no', 'Nein']]
      : (d.options ?? []).filter((o) => o.active !== false).map((o) => Array.isArray(o) ? o : [o.id, o.label]);
  const empty = (v) => v == null || !v.length;
  p.display = (d, v) => {
    if (empty(v)) return '–';
    const names = new Map(choices(d));
    return [v].flat().map((x) => names.get(x) ?? String(x)).join(', ');
  };
  p.control = (d, v, change) => {
    const opts = choices(d);
    if (d.type === 'multi') {
      const boxes = [];
      const group = el('div', 'rm-choices');
      group.setAttribute('role', 'group');
      group.setAttribute('aria-label', d.label ?? 'Mehrfachauswahl');
      for (const [id, name] of opts) {
        const box = el('input');
        box.type = 'checkbox';
        box.value = id;
        box.checked = Array.isArray(v) && v.includes(id);
        boxes.push(box);
        box.onchange = () => change(boxes.filter((b) => b.checked).map((b) => b.value));
        group.append(el('label', '', box, name));
      }
      return group;
    }
    if (['select', 'boolean'].includes(d.type)) {
      const control = select([['', 'Keine Angabe'], ...opts], v ?? '', change);
      control.setAttribute('aria-label', d.label);
      return control;
    }
    if (d.type === 'textarea') {
      const input = el('textarea');
      input.setAttribute('aria-label', d.label);
      input.autocomplete = 'off';
      input.value = v ?? '';
      input.oninput = () => change(input.value);
      return input;
    }
    const hint = {
      period: 'z. B. 2–3 Wochen',
      duration: 'z. B. 1,5 oder 3–5',
      decimal: 'z. B. 2,5',
      integer: 'z. B. 2',
    };
    const input = p.input(v ?? '', change, d.placeholder || hint[d.type] || '');
    input.setAttribute('aria-label', d.label);
    if (d.type === 'date') input.type = 'date';
    return input;
  };

  function fields(t) {
    return [
      ...t.variables.map((field) => ({ field })),
      ...t.blocks.flatMap((block) => (block.fields ?? []).map((field) => ({ field, block }))),
    ];
  }
  const table = (f) => ['select', 'multi'].includes(f.type);
  function compatible(f, id) {
    const type = p.facts[id]?.type;
    if (f.type === 'text') return id === 'first';
    if (type === 'boolean' && f.type === 'select') return true;
    if (type === 'integer' && f.type === 'decimal') return true;
    return type === f.type &&
      ['boolean', 'integer', 'decimal', 'duration', 'period', 'select', 'multi'].includes(
        type,
      );
  }
  const check = ':check', skip = ':skip';
  function issue(f, m, version) {
    if (!f) return 'Zielfeld fehlt. Zuordnung entfernen.';
    if (
      !Object.hasOwn(p.facts, m.fact) || !compatible(f, m.fact) ||
      (f.type === 'period' && version !== 3) || Object.hasOwn(m, 'period')
    ) return 'Quelle fehlt oder passt nicht mehr. Bitte neu wählen.';
    if (!Object.hasOwn(modes, m.mode)) return 'Übernahmemodus wählen.';
    if (table(f)) {
      const targets = new Set([check, skip, ...choices(f).map(([id]) => id)]);
      const sources = new Map(choices(p.facts[m.fact]));
      if (Object.keys(m.options ?? {}).some((id) => !sources.has(id))) return 'Unbekannte Quelloption.';
      for (const [id, name] of sources) {
        if (!targets.has(m.options?.[id])) {
          return `„${name}“: Bitte ein aktives Ziel oder eine andere Behandlung wählen.`;
        }
      }
    } else if (m.options !== undefined) return 'Dieses Feld benötigt keine Optionstabelle.';
  }
  p.mapIssues = ({ t, maps }) => {
    const byId = new Map(fields(t).map(({ field }) => [field.id, field]));
    const seen = new Set(), out = [];
    for (const m of maps) {
      const f = byId.get(m.field);
      const problem = seen.has(m.field)
        ? 'Doppelte Zuordnung. Nur eine Quelle wählen.'
        : issue(f, m, t.schemaVersion);
      if (problem) {
        out.push({
          level: 'error',
          message: `${f?.label ?? m.field}: ${problem}`,
        });
      }
      seen.add(m.field);
    }
    return out;
  };

  function preview(f, value, { language, schemaVersion }) {
    const token = `{{${f.id}}}`;
    return h.previewPart(
      { schemaVersion, language, variables: [{ ...f, when: undefined }], introduction: token },
      'introduction',
      { [f.id]: value },
    );
  }
  function propose(f, m, entry, t) {
    const problem = issue(f, m, t.schemaVersion);
    if (problem) return { problem };
    if (entry?.kind !== 'clear') {
      return {
        problem: `${kinds[entry?.kind] ?? kinds.missing} – kein eindeutiger Wert.`,
      };
    }
    let value = entry.value;
    if (typeof value === 'string') value = value.trim();
    if (
      empty(value) || Array.isArray(value) !== (f.type === 'multi') ||
      (p.facts[m.fact].type === 'integer' && !/^\d+$/.test(value))
    ) {
      return { problem: 'Keine passende Angabe.' };
    }
    if (table(f)) {
      const source = new Map(choices(p.facts[m.fact]));
      const ids = [value].flat().map((id) => source.has(id) ? m.options[id] : check);
      if (ids.includes(check)) {
        return { problem: 'Auswahl manuell prüfen. Keine Teilübernahme.' };
      }
      if (ids.includes(skip)) {
        return { problem: 'Bewusst nicht übernehmen. Keine Teilübernahme.' };
      }
      value = f.type === 'multi' ? [...new Set(ids)] : ids[0];
    }
    if (f.type === 'period') {
      value = h.normalizePeriod(value);
      if (!value) {
        return {
          problem:
            'Tage oder Wochen angeben, z. B. 2–3 Wochen. Nur aufsteigende Spannen und höchstens zwei Nachkommastellen.',
        };
      }
    }
    if (typeof value === 'string' && /[\r\n]|\{\{|\}\}/.test(value)) {
      return { problem: 'Kein gültiger einzeiliger Wert.' };
    }
    if (preview(f, value, t) === `{{${f.id}}}`) {
      return {
        problem: `Wert unzulässig: ${limits(f)}. Bitte manuell prüfen.`,
      };
    }
    return { value };
  }
  function limits(f) {
    return [
      types[f.type],
      f.min != null ? `mindestens ${f.min}` : '',
      f.max != null ? `höchstens ${f.max}` : '',
      f.ranges === false ? 'keine Spannen' : '',
      f.decimals === false ? 'nur ganze Stunden' : '',
    ].filter(Boolean).join(' · ');
  }
  p.mapped = ({ t, maps }, snapshot, selected, manual = {}) => {
    const all = new Map(fields(t).map(({ field }) => [field.id, field]));
    const candidates = new Map(),
      values = Object.assign(Object.create(null), manual);
    for (const map of maps) {
      const field = all.get(map.field);
      if (!field) continue;
      const result = candidates.has(field.id)
        ? { problem: 'Mehrere Quellen für dieses Feld.' }
        : propose(field, map, snapshot[map.fact], t);
      candidates.set(field.id, { field, map, value: undefined, ...result });
      if (!Object.hasOwn(manual, field.id)) {
        if (map.mode === 'auto' && result.value !== undefined) {
          values[field.id] = result.value;
        } else delete values[field.id];
      }
    }
    return [...h.visibleFieldIds(t, selected, values)].filter((id) => candidates.has(id)).map((id) =>
      candidates.get(id)
    );
  };

  const scope = (block) =>
    block ? `Zusatzfeld · ${block.label}${block.active ? '' : ' (inaktiv)'}` : 'Allgemeines Eingabefeld';
  function remove(model, id) {
    if (
      !confirm(
        'Feldzuordnung entfernen? Das Feld bleibt erhalten und wird manuell ausgefüllt.',
      )
    ) return false;
    const next = p.clone(model);
    next.maps = next.maps.filter((m) => m.field !== id);
    return next;
  }
  p.renderMaps = (root) => {
    const model = p.state.model, { t, maps } = model;
    const rows = fields(t), list = el('div', 'stack');
    let query = '', filter = '';
    function draw() {
      list.replaceChildren();
      for (const { field: f, block } of rows) {
        const links = maps.filter((m) => m.field === f.id), m = links[0];
        const source = p.catalog(t)[m?.fact]?.label ??
          (m ? 'Quelle fehlt' : 'Manuell');
        const problem = links.length > 1 ? 'Mehrere Quellen' : m && issue(f, m, t.schemaVersion);
        if (
          filter === 'open' && m || filter === 'mapped' && !m ||
          filter === 'issues' && !problem
        ) continue;
        if (
          ![f.label, scope(block), source, types[f.type]].join(' ')
            .toLowerCase().includes(query)
        ) continue;
        list.append(
          el(
            'div',
            'panel rm-map-row',
            el(
              'div',
              '',
              el('strong', '', f.label),
              el('div', 'muted', scope(block)),
              el('small', '', limits(f)),
            ),
            el(
              'div',
              '',
              source,
              el(
                'div',
                problem ? 'bad' : 'muted',
                problem || modes[m?.mode] || '',
              ),
            ),
            btn(m ? 'Bearbeiten & testen' : 'Zuordnen', () => p.mapping(f.id)),
          ),
        );
      }
      for (
        const m of maps.filter((m) => !rows.some((r) => r.field.id === m.field))
      ) {
        list.append(
          el(
            'div',
            'panel spread',
            `Zielfeld fehlt: ${m.field}`,
            btn('Verweis entfernen', () => {
              const next = remove(model, m.field);
              if (next) p.save(next);
            }, 'danger'),
          ),
        );
      }
      if (!list.childElementCount) {
        list.append(el('p', 'muted', 'Keine passenden Felder.'));
      }
    }
    root.append(
      el(
        'div',
        'stack',
        el(
          'p',
          'muted',
          'Eine Quelle je Feld. Bei mehrfacher Verwendung ein allgemeines Eingabefeld nutzen. Manuelle Änderungen werden nicht synchronisiert.',
        ),
        el(
          'div',
          'row',
          label(
            'Feld, Baustein oder Quelle',
            p.input('', (s) => {
              query = s.trim().toLowerCase();
              draw();
            }, 'Suchen'),
          ),
          label(
            'Filter',
            select(
              [['', 'Alle Felder'], ['mapped', 'Mit Zuordnung'], [
                'open',
                'Ohne Zuordnung',
              ], ['issues', 'Zu prüfen']],
              '',
              (s) => {
                filter = s;
                draw();
              },
            ),
          ),
        ),
        list,
      ),
    );
    draw();
  };

  p.mapping = (id) => {
    const model = p.state.model;
    const row = fields(model.t).find((r) => r.field.id === id);
    if (!row) return p.toast('Feld nicht gefunden.');
    const { field: f, block } = row;
    const old = model.maps.find((m) => m.field === id);
    const draft = old ? p.clone(old) : { field: id, fact: '', mode: 'auto' };
    const dialog = p.modal(`Feldzuordnung · ${f.label}`, true);
    let edited = false, tested = false;
    dialog.guard(() => edited || tested);
    const sources = Object.entries(p.catalog(model.t)).filter(([key]) => compatible(f, key)).map((
      [key, d],
    ) => [key, d.label + (d.type === 'period' ? ' · Zeitraum' : '')]);
    const config = el('div', 'stack'),
      test = el('div', 'panel stack'),
      message = el('div', 'bad');
    const save = btn('In den Entwurf übernehmen', () => {
      if (
        issue(f, draft, model.t.schemaVersion) ||
        tested &&
          !confirm('Testangaben verwerfen und nur die Zuordnung übernehmen?')
      ) return;
      const next = p.clone(model);
      next.maps = next.maps.filter((m) => m.field !== id);
      next.maps.push(p.clone(draft));
      if (p.save(next) !== false) dialog.close();
    }, 'primary');
    if (old) {
      dialog.foot.append(btn('Entfernen', () => {
        const next = remove(model, id);
        if (next && p.save(next) !== false) dialog.close();
      }, 'danger'));
    }
    dialog.foot.append(save);
    const source = select(
      [['', 'Quelle wählen'], ...sources],
      draft.fact,
      (key) => {
        if (
          (tested || Object.keys(draft.options ?? {}).length) &&
          !confirm('Testangaben und bisherige Optionszuordnung beim Quellenwechsel verwerfen?')
        ) {
          source.value = draft.fact;
          return;
        }
        tested = false;
        edited = true;
        draft.fact = key;
        delete draft.options;
        if (table(f)) draft.options = {};
        draw();
      },
    );
    source.disabled = !sources.length;
    dialog.body.append(
      el(
        'div',
        'stack',
        el('div', 'muted', `${scope(block)} · ${limits(f)}`),
        label('Fachliche Angabe', source),
        el(
          'details',
          '',
          el('summary', '', 'Warum fehlen Angaben?'),
          el(
            'p',
            '',
            'Nur passende Typen sind verfügbar. Mehrzeiliger Text und Datum bleiben manuell. Einzeiliger Text erlaubt nur den Vornamen. Für Tage oder Wochen bitte „Zeitraum“ wählen. Freie Antworten und Erkennungszustände sind keine Mailwerte. Bitte auch die fachliche Bedeutung prüfen.',
          ),
        ),
        config,
        message,
        test,
      ),
    );
    function draw() {
      config.replaceChildren();
      test.replaceChildren();
      save.disabled = true;
      test.hidden = true;
      if (!sources.some(([key]) => key === draft.fact)) {
        message.textContent = !sources.length
          ? 'Für dieses Feld gibt es keine geeignete Quelle.'
          : old
          ? 'Bitte eine passende Quelle wählen.'
          : '';
        return;
      }
      const fact = p.catalog(model.t)[draft.fact];
      let kind = 'clear', value = fact.type === 'multi' ? [] : '';
      const output = el('div');
      output.setAttribute('aria-live', 'polite');
      function update() {
        message.textContent = issue(f, draft, model.t.schemaVersion) ?? '';
        save.disabled = !!message.textContent;
        const result = propose(f, draft, { kind, value }, model.t);
        output.className = result.problem ? 'warn' : 'ok';
        output.textContent = result.problem ??
          `${modes[draft.mode]} → ${preview(f, result.value, model.t)}`;
      }
      config.append(
        label(
          'Übernahmemodus',
          select(Object.entries(modes), draft.mode, (s) => {
            draft.mode = s;
            edited = true;
            update();
          }),
        ),
      );
      if (f.type === 'period') {
        config.append(
          el(
            'div',
            'callout',
            'Zeitraum · Tage oder Wochen einschließlich Einheit. Keine Stunden, keine Rundung. Die Antwortmail verwendet die Sprache der Vorlage.',
          ),
        );
      }
      if (table(f)) {
        draft.options ??= {};
        config.append(el('strong', '', 'Quelloption → Ziel im Mailfeld'));
        for (const [key, name] of choices(fact)) {
          config.append(
            label(
              name,
              select(
                [['', 'Bitte wählen'], [check, 'Manuell prüfen'], [
                  skip,
                  'Nicht übernehmen',
                ], ...choices(f)],
                draft.options[key] ?? '',
                (s) => {
                  draft.options[key] = s;
                  edited = true;
                  update();
                },
              ),
            ),
          );
        }
      }
      test.hidden = false;
      test.append(
        el('strong', '', 'Einzeltest · nur erfundene Angaben'),
        el(
          'small',
          'muted',
          'Direkte Vorgabe ohne Texterkennung. Das Zielfeld gilt als sichtbar und leer.',
        ),
        label(
          'Erkennungszustand',
          select(Object.entries(kinds), kind, (s) => {
            kind = s;
            tested = true;
            update();
          }),
        ),
        el(
          'div',
          'stack',
          fact.label,
          p.control(fact, value, (v) => {
            value = v;
            tested = true;
            update();
          }),
        ),
        output,
      );
      update();
    }
    draw();
  };
})(globalThis.HRE.assist, HRE);
