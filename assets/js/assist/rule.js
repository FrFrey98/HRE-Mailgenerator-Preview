((p) => {
  const { el: e, btn: b, label: l, select: s, input, clone } = p;
  const states = {
    clear: 'Eindeutig',
    uncertain: 'Unsicher',
    conflict: 'Widersprüchlich',
    missing: 'Nicht gefunden',
    empty: 'Unbeantwortet',
    skip: 'Nicht zutreffend',
  };
  const ops = {
    eq: 'ist',
    ne: 'ist nicht',
    gt: 'größer als',
    ge: 'mindestens',
    lt: 'kleiner als',
    le: 'höchstens',
    between: 'zwischen',
    outside: 'außerhalb',
    has: 'enthält',
    lacks: 'enthält nicht',
    any: 'enthält mindestens eine',
    all: 'enthält alle',
    none: 'enthält keine',
    in: 'ist eine von',
    notIn: 'ist keine von',
    state: 'Erkennungszustand',
    present: 'Antwort vorhanden',
    absent: 'Antwort fehlt',
  };
  const effects = {
    auto: 'Vorauswählen',
    check: 'Zur Prüfung vorschlagen',
    note: 'Internen Hinweis anzeigen',
  };
  const empty = () => ({ fact: '', op: 'eq', value: '' });
  const group = () => ({ match: 'all', items: [empty()] });
  const list = (op) => ['in', 'notIn', 'any', 'all', 'none'].includes(op);
  const range = (op) => ['between', 'outside'].includes(op);
  const unary = (op) => ['present', 'absent'].includes(op);
  const operators = (t) =>
    (t === 'multi'
      ? 'has lacks any all none'
      : t === 'boolean'
      ? 'eq ne'
      : t === 'select'
      ? 'eq ne in notIn'
      : 'eq ne gt ge lt le between outside').split(' ').concat(
        'state',
        'present',
        'absent',
      );
  const row = (...nodes) => e('div', 'row', ...nodes),
    small = (text) => e('small', 'muted', text);
  const named = (name, node) => {
    node.setAttribute('aria-label', name);
    return node;
  };
  function quantity(type, value) {
    const m = String(value).trim().match(
      /^(\d+(?:[.,]\d+)?)\s*(Tage?|Wochen?)?$/i,
    );
    if (!m || Boolean(m[2]) !== (type === 'period')) return NaN;
    const n = Number(m[1].replace(',', '.'));
    if (
      type === 'integer' && !Number.isSafeInteger(n) ||
      type === 'duration' && n > 24
    ) return NaN;
    return n * (/^w/i.test(m[2]) ? 7 : 1);
  }
  p.editRule = (ruleId = null, targetId = '', effect = 'auto') => {
    const model = p.state.model,
      blocks = model.t.blocks,
      choices = blocks.map(
        (x) => [x.id, x.label + (x.active ? '' : ' · inaktiv')],
      );
    const definitions = p.catalog(model.t);
    const facts = Object.entries(definitions).filter(([id, d]) => id !== 'first' && d.type !== 'text');
    const known = (id) => facts.some(([k]) => id === k);
    const compatible = (c) =>
      facts.filter(([id, d]) =>
        id !== c.fact && d.type === p.facts[c.fact]?.type &&
        !['select', 'multi'].includes(d.type)
      );
    let r = clone(
      model.rules.find((x) => x.id === ruleId) ??
        {
          id: p.id(),
          name: '',
          enabled: true,
          effect,
          target: targetId,
          when: group(),
          ...(effect === 'note' ? { level: 'check', note: '' } : {}),
        },
    );
    const m = p.modal(
      ruleId ? 'Regel bearbeiten' : effect === 'note' ? 'Neuer Vereinshinweis' : 'Neue Regel',
      true,
    );
    const initial = JSON.stringify(r),
      past = [],
      future = [],
      test = {},
      left = e('section', 'stack'),
      right = e('section', 'stack re-test'),
      summary = e('div', 're-summary'),
      alerts = e('div', 'stack'),
      result = e('div', 'stack'),
      controls = e('div', 'stack');
    let previous = initial,
      tested = false,
      expanded = false,
      query = '',
      marks = [],
      conditions = [],
      groups = [];
    m.guard(() => tested || previous !== initial);
    function record(redraw = false) {
      const next = JSON.stringify(r);
      if (next !== previous) {
        past.push(previous);
        previous = next;
        future.length = 0;
      }
      if (redraw) render();
      else refresh();
    }
    function travel(from, to) {
      if (!from.length) return;
      to.push(previous);
      previous = from.pop();
      r = JSON.parse(previous);
      render();
    }
    const undo = b('↶ Rückgängig', () => travel(past, future)),
      redo = b('↷ Wiederholen', () => travel(future, past));
    const save = b('Übernehmen', () => {
      const { next, errors } = inspect();
      if (errors.length) {
        alerts.scrollIntoView({ block: 'center' });
        return;
      }
      if (
        tested &&
        !confirm('Regel übernehmen und flüchtige Testwerte verwerfen?')
      ) return;
      if (p.save(next)) m.close();
    }, 'primary');
    left.tabIndex = right.tabIndex = -1;
    function jump(section) {
      section.focus({ preventScroll: true });
      section.scrollIntoView({ block: 'start' });
    }
    m.foot.append(undo, redo, b('Live-Test', () => jump(right), 're-jump'), save);
    result.setAttribute('aria-live', 'polite');
    right.append(
      b('Zurück zur Regel', () => jump(left), 're-jump'),
      summary,
      alerts,
      e(
        'div',
        'panel stack',
        e(
          'div',
          'spread',
          e('strong', '', 'Live-Test'),
          b('Leeren', () => {
            if (tested && !confirm('Alle Testwerte dieser Regel verwerfen?')) return;
            for (const k in test) delete test[k];
            tested = false;
            render();
          }, 'quiet'),
        ),
        small(
          'Nur fiktive Werte · ohne Texterkennung. Andere Regeln und Konflikte werden hier nicht geprüft.',
        ),
        result,
        controls,
      ),
    );
    m.body.append(e('div', 're-grid', left, right));
    function ids() {
      return [
        ...new Set(
          [
            ...conditions.flatMap((c) => [c.fact, c.other]),
            ...(r.effect === 'note'
              ? Array.from(
                (r.note || '').matchAll(/\{\{\s*([\w-]+)\s*\}\}/g),
                (x) => x[1],
              )
              : []),
          ].filter(known),
        ),
      ];
    }
    function inspect() {
      const errors = [],
        warnings = [],
        next = clone(model),
        copy = clone(r),
        note = r.effect === 'note';
      copy.name = r.name.trim();
      if (note) {
        copy.target = '';
        if (!copy.name || !r.note?.trim()) {
          errors.push('Titel und Hinweistext ergänzen.');
        }
        if (
          /[{}]/.test(
            (r.note || '').replace(
              /\{\{\s*([\w-]+)\s*\}\}/g,
              (token, id) => known(id) ? '' : token,
            ),
          )
        ) errors.push('Nur Angaben aus der Einfügeliste verwenden.');
        if (r.refs?.some((id) => !blocks.some((x) => x.id === id))) {
          errors.push('Fehlenden Bausteinverweis entfernen.');
        }
      } else {
        if (!blocks.some((x) => x.id === r.target)) {
          errors.push('Textbaustein auswählen.');
        }
        if (
          r.effect === 'auto' &&
          (blocks.some((x) => x.id === r.target && x.reviewOnly) ||
            ids().some((id) => ['region', 'certificate'].includes(id)))
        ) errors.push('Bei geschützten Bausteinen, Bundesland oder Sachkunde nur zur Prüfung vorschlagen.');
        for (const k of ['refs', 'note', 'help', 'background', 'level']) {
          delete copy[k];
        }
      }
      if (groups.some((g) => !g.items.length)) {
        errors.push('Leere Gruppe ergänzen oder entfernen.');
      }
      if (conditions.length >= 8) {
        warnings.push('Viele Bedingungen – lässt sich die Regel aufteilen?');
      }
      conditions.forEach((c, i) => {
        const d = p.facts[c.fact], v = c.value, o = c.op;
        let ok = known(c.fact) && operators(d.type).includes(o);
        if (ok && c.other) {
          ok = ['eq', 'ne', 'gt', 'ge', 'lt', 'le'].includes(o) &&
            compatible(c).some(([id]) => id === c.other);
        } else if (ok && !unary(o)) {
          const entries = o === 'state'
            ? Object.entries(states)
            : d.type === 'boolean'
            ? [['yes'], ['no']]
            : d.options;
          if (entries) {
            ok = (list(o) || (o === 'state' && Array.isArray(v))
              ? Array.isArray(v) && v.length > 0
              : !Array.isArray(v)) && [v].flat().every((a) =>
                entries.some(([id]) => id === a)
              );
          } else {
            const nums = [v].flat().map((x) => quantity(d.type, x));
            ok = nums.every(Number.isFinite) &&
              (range(o) ? nums.length === 2 && nums[0] <= nums[1] : nums.length === 1);
          }
        }
        if (!ok) {
          errors.push(`Bedingung ${i + 1}: Angabe und Vergleich prüfen.`);
        }
      });
      if (!errors.length && !copy.name) {
        copy.name = p.describe(r.when, definitions).slice(0, 150);
      }
      // Einen früheren Festwert nicht als Teil eines Angabevergleichs speichern.
      for (const c of copy.when.items.flatMap((item) => item.items || [item])) {
        if (unary(c.op) || c.other) delete c.value;
      }
      const index = next.rules.findIndex((x) => x.id === r.id);
      if (index < 0) next.rules.push(copy);
      else next.rules[index] = copy;
      if (
        next.rules.length > 500 ||
        (!note &&
          next.rules.filter((x) => x.target === copy.target).length > 20)
      ) errors.push('Maximal 500 Regeln und 20 je Baustein.');
      const ready = !errors.length;
      if (ready) {
        for (const issue of p.issues(next).filter((x) => x.ruleId === r.id)) {
          (issue.level === 'error' ? errors : warnings).push(issue.message);
        }
      }
      return { ready, errors, warnings, next };
    }
    function refresh() {
      undo.disabled = !past.length;
      redo.disabled = !future.length;
      const { ready, errors, warnings } = inspect();
      save.disabled = !!errors.length;
      alerts.replaceChildren(
        ...errors.map((t) => e('div', 'callout bad', t)),
        ...warnings.map((t) => e('div', 'warn', t)),
      );
      summary.replaceChildren(
        e('small', '', 'WENN → DANN'),
        e('strong', '', ready ? p.describe(r.when, definitions) : 'Regel vervollständigen'),
        e(
          'div',
          '',
          effects[r.effect] + ' · ' +
            (r.effect === 'note' ? r.name : blocks.find((x) => x.id === r.target)?.label || '…'),
        ),
      );
      const verdict = (node) => {
        const value = p.judge(node, test);
        return e(
          'span',
          value === null ? 'warn' : value ? 'ok' : 'muted',
          value === null ? '? Nicht entscheidbar' : value ? '✓ Erfüllt' : '× Nicht erfüllt',
        );
      };
      for (const [node, mark] of marks) {
        mark.replaceChildren(...(ready ? [verdict(node)] : []));
      }
      result.replaceChildren();
      if (!ready) return;
      result.append(verdict(r.when));
      const variants = e(
        'details',
        '',
        e('summary', '', 'Varianten & Grenzwerte testen'),
        small(
          'Künstlicher Logiktest: Nur die ausgewählte Angabe ändert sich, alle übrigen Testwerte bleiben bestehen.',
        ),
      );
      for (const id of ids()) {
        const d = p.facts[id];
        const values = d.type === 'boolean'
          ? ['yes', 'no']
          : d.options?.slice(0, 6).map(([v]) => d.type === 'multi' ? [v] : v) ?? [];
        const leaves = (g) => g.items ? g.items.flatMap(leaves) : [g];
        for (const c of leaves(r.when).filter((c) => c.fact === id && !c.other)) {
          if (!['integer', 'decimal', 'duration', 'period'].includes(d.type)) continue;
          for (const boundary of [c.value].flat()) {
            const n = quantity(d.type, boundary), step = d.type === 'duration' ? 0.25 : 1;
            if (!Number.isFinite(n)) continue;
            for (const x of [n - step, n, n + step]) {
              if (x >= 0 && (d.type !== 'duration' || x <= 24)) {
                values.push(String(x).replace('.', ',') + (d.type === 'period' ? ' Tage' : ''));
              }
            }
            if (d.type === 'duration' && n >= 1 && n <= 23) values.push(`${n - 1}–${n + 1}`);
          }
        }
        const group = e('div', 'stack', e('strong', '', d.label));
        for (const v of [...new Set(values), null]) {
          for (const kind of v === null ? ['empty', 'missing', 'uncertain', 'conflict', 'skip'] : ['clear']) {
            const entry = { kind, value: v ?? (d.type === 'multi' ? [] : ''), sources: [] };
            const decision = p.judge(r.when, { ...test, [id]: entry });
            group.append(
              b(
                `${kind === 'clear' ? p.display(d, v) : states[kind]} → ${
                  decision === null ? 'Offen' : decision ? 'Erfüllt' : 'Nicht erfüllt'
                }`,
                () => {
                  test[id] = entry;
                  tested = true;
                  render();
                },
                'quiet',
              ),
            );
          }
        }
        variants.append(group);
      }
      result.append(variants);
      if (!r.enabled) {
        result.append(small('Inaktiv · nur Bedingungen getestet.'));
      }
      if (r.effect === 'note') {
        result.append(
          e(
            'div',
            'callout re-preview',
            (r.note || '').replace(
              /\{\{\s*([\w-]+)\s*\}\}/g,
              (_, id) => test[id]?.kind === 'clear' ? p.display(p.facts[id], test[id].value) || '—' : '—',
            ),
          ),
        );
      }
    }
    function picker(c) {
      const select = named(
        'Angabe',
        s([['', 'Angabe wählen …']], '', (id) => {
          const old = p.facts[c.fact], d = p.facts[id];
          if (
            !old || !d || old.type !== d.type || old.type === 'select' ||
            old.type === 'multi' || id === c.other
          ) {
            if (
              old && !confirm('Vergleich zurücksetzen und Angabe wechseln?')
            ) {
              select.value = c.fact;
              return;
            }
            delete c.other;
            Object.assign(c, empty(), { op: d ? operators(d.type)[0] : 'eq' });
          }
          c.fact = id;
          record(true);
        }),
      );
      function fill() {
        select.length = 1;
        const sections = new Map();
        for (const [id, d] of facts) {
          if (
            id !== c.fact &&
            !`${d.label} ${d.group} ${d.question}`.toLowerCase().includes(query)
          ) continue;
          if (!sections.has(d.group)) {
            const section = e('optgroup');
            section.label = d.group;
            sections.set(d.group, section);
            select.append(section);
          }
          sections.get(d.group).append(new Option(d.label, id));
        }
        select.value = c.fact;
      }
      fill();
      select.classList.add('re-picker');
      select.addEventListener('filter', fill);
      return select;
    }
    function comparison(c) {
      conditions.push(c);
      const line = e('div', 're-line', picker(c)), d = p.facts[c.fact];
      if (!known(c.fact)) return line;
      const o = c.op;
      line.append(
        named(
          'Vergleich',
          s(operators(d.type).map((k) => [k, ops[k]]), o, (k) => {
            if (
              list(k) !== list(o) || range(k) !== range(o) ||
              [k, o].some((a) => unary(a) || a === 'state')
            ) {
              delete c.other;
              c.value = list(k) ? [] : range(k) ? ['', ''] : '';
            }
            c.op = k;
            record(true);
          }),
        ),
      );
      if (unary(o)) return line;
      const set = (v) => {
        c.value = v;
        record();
      };
      if (o === 'state') {
        line.append(
          named(
            'Zustand',
            p.control(
              { type: 'multi', options: Object.entries(states) },
              [c.value].flat().filter(Boolean),
              set,
            ),
          ),
        );
      } else if (range(o)) {
        for (const i of [0, 1]) {
          line.append(named(
            i ? 'Bis' : 'Von',
            input(c.value[i] || '', (v) => {
              c.value[i] = v;
              record();
            }, i ? 'Bis' : 'Von'),
          ));
        }
      } else {
        const others = compatible(c);
        if (others.length) {
          line.append(
            named(
              'Vergleichsquelle',
              s(
                [
                  ['', 'Fester Wert'],
                  ...others.map(([id, x]) => [id, 'Angabe: ' + x.label]),
                ],
                c.other || '',
                (id) => {
                  if (id) c.other = id;
                  else delete c.other;
                  record(true);
                },
              ),
            ),
          );
        }
        if (!c.other) {
          line.append(named(
            'Vergleichswert',
            p.control(
              {
                ...d,
                type: list(o) ? 'multi' : d.type === 'multi' ? 'select' : d.type,
              },
              c.value,
              set,
            ),
          ));
        }
      }
      if (d.type === 'period' || d.type === 'duration') {
        line.append(
          small(d.type === 'period' ? 'z. B. 2 Wochen' : 'Stunden, z. B. 3,5'),
        );
      }
      return line;
    }
    function branch(g, depth = 0) {
      const box = e('div', 're-branch stack'), mark = e('small');
      marks.push([g, mark]);
      box.append(
        e(
          'div',
          'spread',
          named(
            'Verknüpfung',
            s(
              [['all', 'Alle erfüllen'], ['any', 'Mindestens eine erfüllen']],
              g.match,
              (v) => {
                g.match = v;
                record();
              },
            ),
          ),
          mark,
        ),
      );
      g.items.forEach((node, i) => {
        const tag = e('small'), grouped = !!node.items;
        if (!grouped) marks.push([node, tag]);
        const actions = row();
        function act(text, fn) {
          actions.append(b(text, () => {
            fn();
            record(true);
          }, 'quiet'));
        }
        function move(to) {
          g.items.splice(i, 1);
          g.items.splice(to, 0, node);
        }
        if (i) act('↑', () => move(i - 1));
        if (i < g.items.length - 1) act('↓', () => move(i + 1));
        if (!grouped && groups.length > 1) {
          actions.append(
            named(
              'Verschieben',
              s(
                [
                  ['', 'Verschieben …'],
                  ...groups.flatMap((x, j) => x === g ? [] : [[String(j), j ? 'Gruppe ' + j : 'Hauptebene']]),
                ],
                '',
                (j) => {
                  if (
                    confirm(
                      'Verschieben kann die Bedeutung ändern. Fortfahren?',
                    )
                  ) {
                    groups[j].items.push(...g.items.splice(i, 1));
                    record(true);
                  } else render();
                },
              ),
            ),
          );
        }
        if (
          conditionsTotal() + (grouped ? node.items.length : 1) <= 20 &&
          (!grouped || groups.length < 6)
        ) act('Kopieren', () => g.items.splice(i + 1, 0, clone(node)));
        if (grouped) {
          act('Auflösen', () => {
            if (
              confirm(
                'Die übergeordnete Verknüpfung gilt dann für alle enthaltenen Bedingungen. Fortfahren?',
              )
            ) g.items.splice(i, 1, ...node.items);
          });
        }
        act('Entfernen', () => g.items.splice(i, 1));
        box.append(
          e(
            'div',
            're-card stack',
            e(
              'div',
              'spread',
              row(
                e(
                  'strong',
                  '',
                  grouped ? 'Gruppe ' + groups.indexOf(node) : 'Bedingung ' + (conditions.length + 1),
                ),
                tag,
              ),
              actions,
            ),
            grouped ? branch(node, 1) : comparison(node),
          ),
        );
      });
      const add = row();
      if (conditionsTotal() < 20) {
        add.append(b('+ Bedingung', () => {
          g.items.push(empty());
          record(true);
        }));
        if (!depth && groups.length < 6) {
          add.append(b('+ Gruppe', () => {
            g.items.push(group());
            record(true);
          }));
        }
      }
      box.append(add);
      return box;
    }
    function conditionsTotal() {
      return groups.reduce(
        (n, g) => n + g.items.filter((x) => !x.items).length,
        0,
      );
    }
    function render() {
      marks = [];
      conditions = [];
      groups = [r.when, ...r.when.items.filter((x) => x.items)];
      const note = r.effect === 'note';
      function field(key, title, max = 2000) {
        const control = key === 'name'
          ? input(
            r[key] || '',
            () => {},
            note ? 'Titel' : 'Automatisch aus Bedingungen',
          )
          : e('textarea');
        control.value = r[key] || '';
        control.maxLength = max;
        control.oninput = () => {
          r[key] = control.value;
          record();
        };
        return l(title, control);
      }
      const search = input(query, (v) => {
        query = v.toLowerCase();
        left.querySelectorAll('.re-picker').forEach((x) => x.dispatchEvent(new Event('filter')));
      }, 'Angaben filtern …');
      left.replaceChildren(
        e(
          'div',
          're-line',
          field('name', note ? 'Titel' : 'Regelname · optional', 150),
          l(
            'Status',
            s(
              [['on', 'Aktiv'], ['off', 'Inaktiv']],
              r.enabled ? 'on' : 'off',
              (v) => {
                r.enabled = v === 'on';
                record();
              },
            ),
          ),
        ),
        e(
          'div',
          'spread',
          e('h3', '', '01 · Wann?'),
          named('Angaben filtern', search),
        ),
        !ruleId && r.when.items.length === 1 && !r.when.items[0].fact && !r.when.items[0].items
          ? e(
            'details',
            'panel',
            e('summary', '', 'Mit einem Beispiel beginnen'),
            small('Nur eine Starthilfe: Bitte Angabe, Vergleich, Wirkung und Ziel selbst prüfen.'),
            row(...[
              ['Ja/Nein', 'cats', 'eq', 'yes'],
              ['Antwort leer', 'pickup', 'state', 'empty'],
              ['Anzahl vergleichen', 'childCount', 'gt', '1'],
              ['Kombination', 'housing', 'eq', 'rent'],
            ].map(([title, fact, op, value]) =>
              b(title, () => {
                r.when.items = [{ fact, op, value }];
                if (fact === 'housing') r.when.items.push({ fact: 'permission', op: 'eq', value: 'no' });
                if (!note) r.effect = 'check';
                record(true);
              })
            )),
          )
          : '',
        branch(r.when),
        e('h3', '', '02 · Was passiert?'),
        l(
          'Wirkung',
          s(Object.entries(effects), r.effect, (v) => {
            if (
              note && (r.note || r.help || r.background || r.refs?.length) &&
              !confirm(
                'Beim Übernehmen als Bausteinregel entfallen Hinweistext, Hilfen und Verweise. Wirkung wechseln?',
              )
            ) {
              render();
              return;
            }
            r.effect = v;
            if (v === 'note') r.level ??= 'check';
            record(true);
          }),
        ),
      );
      if (note) {
        const text = field(
            'note',
            'Interner Hinweis · nicht in der Antwortmail',
          ),
          area = text.querySelector('textarea');
        left.append(
          l(
            'Wichtigkeit',
            s(
              [['check', 'Prüfen'], ['important', 'Wichtig'], [
                'info',
                'Information',
              ]],
              r.level || 'check',
              (v) => {
                r.level = v;
                record();
              },
            ),
          ),
          text,
          named(
            'Angabe einsetzen',
            s(
              [
                ['', '+ Angabe am Cursor einsetzen'],
                ...facts.map(([id, d]) => [id, d.label]),
              ],
              '',
              (id) => {
                if (id) {
                  area.setRangeText(
                    '{{' + id + '}}',
                    area.selectionStart,
                    area.selectionEnd,
                    'end',
                  );
                  area.oninput();
                  render();
                }
              },
            ),
          ),
        );
        const extra = e(
          'details',
          'panel',
          e('summary', '', 'Handlungshilfe, Hintergrund & Verweise'),
          field('help', 'Handlungsempfehlung'),
          field('background', 'Hintergrund'),
          l(
            'Verwandte Bausteine',
            s(
              [
                ['', 'Verweis hinzufügen …'],
                ...choices.filter(([id]) => !r.refs?.includes(id)),
              ],
              '',
              (id) => {
                if (id) {
                  (r.refs ??= []).push(id);
                  record(true);
                }
              },
            ),
          ),
        );
        extra.open = expanded;
        extra.ontoggle = () => {
          if (extra.isConnected) expanded = extra.open;
        };
        for (const id of r.refs || []) {
          extra.append(b(
            (blocks.find((x) => x.id === id)?.label || 'Fehlender Baustein') +
              ' ×',
            () => {
              r.refs = r.refs.filter((k) => k !== id);
              record(true);
            },
          ));
        }
        left.append(extra);
      } else {left.append(
          l(
            'Textbaustein',
            s([['', 'Bitte wählen …'], ...choices], r.target, (v) => {
              r.target = v;
              record();
            }),
          ),
        );}
      left.append(
        field('explanation', 'Erklärung · optional', 1000),
        field('description', 'Interne Beschreibung · optional'),
      );
      controls.replaceChildren();
      for (const id of ids()) {
        const d = definitions[id],
          entry = test[id] ??= {
            value: d.type === 'multi' ? [] : '',
            kind: 'missing',
            sources: [],
          };
        const state = s(Object.entries(states), entry.kind, (v) => {
          entry.kind = v;
          tested = true;
          refresh();
        });
        controls.append(
          e(
            'div',
            'stack re-case',
            l(d.label, state),
            named(
              'Testwert: ' + d.label,
              p.control(d, entry.value, (v) => {
                entry.value = v;
                state.value = entry.kind = v.length ? 'clear' : 'missing';
                tested = true;
                refresh();
              }),
            ),
          ),
        );
      }
      refresh();
    }
    render();
  };
})(globalThis.HRE.assist);
