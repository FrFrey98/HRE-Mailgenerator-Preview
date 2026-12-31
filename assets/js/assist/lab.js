((p) => {
  const { el, btn, label, select } = p;
  const outcomes = {
    true: 'Erfüllt',
    false: 'Nicht erfüllt',
    null: 'Nicht entscheidbar',
  };
  const kinds = {
    clear: 'Eindeutig',
    uncertain: 'Unsicher',
    missing: 'Nicht gefunden',
    empty: 'Unbeantwortet',
    conflict: 'Widersprüchlich',
    skip: 'Nicht zutreffend',
  };
  const modes = {
    auto: 'Vorausgewählt',
    check: 'Zur Prüfung',
    off: 'Nicht vorgeschlagen',
  };
  const transfers = {
    auto: 'Vorausfüllen',
    confirm: 'Bestätigen',
    guide: 'Orientierung',
  };
  const line = (text) => el('div', 'muted', text);
  const heading = (text) => el('h3', '', text);
  const fold = (text, ...nodes) => el('details', 'lab-fold', el('summary', '', text), ...nodes);
  const row = (...nodes) => el('div', 'row', ...nodes);
  const stack = (...nodes) => el('div', 'stack', ...nodes);
  const entries = Object.entries;
  const result = (v) => outcomes[String(v)] || 'Technisch nicht testbar';
  const name = (id) => p.catalog(p.state.model.t)[id]?.label || id;
  const format = (id, f) =>
    [
      kinds[f?.kind || 'missing'],
      f?.value?.length ? p.display(p.facts[id], f.value) : '',
    ].filter(Boolean).join(' · ');

  function trace(node, facts) {
    const title = `${result(p.judge(node, facts))} · `;
    if (node.items) {
      return el(
        'div',
        'lab-tree',
        el(
          'strong',
          '',
          title +
            (node.match === 'all' ? 'Alle Bedingungen' : 'Mindestens eine Bedingung'),
        ),
        ...node.items.map((n) => trace(n, facts)),
      );
    }
    return el(
      'div',
      'lab-tree',
      title + p.describe(node, p.catalog(p.state.model.t)),
      line(
        [node.fact, node.other].filter(Boolean).map((id) => `${name(id)}: ${format(id, facts[id])}`).join(' / '),
      ),
    );
  }

  function run(model, facts) {
    const evaluation = p.evaluate(model, facts);
    const selected = Object.keys(evaluation.items).filter((id) => evaluation.items[id].mode === 'auto');
    const mapped = p.mapped(model, facts, selected);
    const values = new Map();
    function record(key, title, value) {
      values.set(key, { title, value });
    }
    for (const rule of model.rules) {
      record(
        'r' + rule.id,
        'Regel · ' + rule.name,
        rule.enabled ? result(evaluation.results[rule.id]) : 'Inaktiv',
      );
    }
    for (const b of model.t.blocks) {
      record(
        'b' + b.id,
        'Baustein · ' + b.label,
        !b.active ? 'Inaktiv' : modes[evaluation.items[b.id]?.mode || 'off'],
      );
    }
    for (const n of evaluation.notes) {
      record(
        'n' + n.id,
        'Hinweis · ' + n.title,
        [n.text, n.help].filter(Boolean).join(' · '),
      );
    }
    for (const { field, map, value, problem } of mapped) {
      record(
        'f' + field.id,
        'Feld · ' + field.label,
        transfers[map.mode] + ' · ' +
          (problem || (value?.length ? p.display(field, value) : 'Ohne Wert')),
      );
    }
    return { ...evaluation, selected, values };
  }

  function compare(old, current) {
    const changes = [];
    for (
      const key of new Set([...old.values.keys(), ...current.values.keys()])
    ) {
      const a = old.values.get(key), b = current.values.get(key);
      if (a?.value !== b?.value) {
        changes.push(
          `${(b || a).title}: ${a?.value ?? '—'} → ${b?.value ?? '—'}`,
        );
      }
    }
    return changes;
  }

  p.renderLab = (root) => {
    const { model, history } = p.state;
    const session = p.state.lab ??= {};
    const definitions = p.catalog(model.t);
    const cases = session.cases ??= p.examplesFor(model.t).map((example) => ({
      ...example,
      edits: {},
      expected: {},
      skip: false,
    }));
    const issues = p.issues(model);
    if (session.model !== model) {
      for (const c of cases) {
        if (c.output) c.stale = true;
        delete c.detected;
        for (const id of Object.keys(c.edits)) if (!definitions[id]) delete c.edits[id];
      }
    }
    session.model = model;
    let index = session.index ?? 0,
      baseline = session.baseline ?? history.length - 1,
      group = session.group ?? '',
      query = session.query ?? '',
      focusRule = model.rules.some((r) => r.id === session.rule) ? session.rule : '';
    const lab = el('section', 'lab stack');
    const list = el('div', 'lab-list'),
      count = line(''),
      work = stack(),
      report = stack(),
      overview = stack();
    const recognized = (c) => c.detected ??= p.extract(c.text, '', model.t.assistance);
    const snapshot = (c) => p.corrected(recognized(c), c.edits);
    const manual = (c) => Object.keys(c.edits).length > 0;
    const dirty = () => {
      session.dirty = cases.some((c) => manual(c) || Object.keys(c.expected).length || c.skip);
    };
    const available = (rule) =>
      rule.enabled && !issues.some((i) => i.level === 'error' && i.ruleId === rule.id) &&
      (rule.effect === 'note' || model.t.blocks.some((b) => b.active && b.id === rule.target));
    function test(c) {
      if (c.skip) return;
      try {
        c.output = run(model, snapshot(c));
        c.failed = false;
        c.stale = false;
      } catch {
        c.failed = true;
        c.output = null;
      }
    }
    function changes(c) {
      if (!history[baseline] || !c.output) return [];
      try {
        const prior = history[baseline];
        const facts = p.extract(c.text, '', prior.t.assistance);
        return compare(run(prior, p.corrected(facts, c.edits)), c.output);
      } catch {
        return ['Vergleich technisch nicht möglich'];
      }
    }
    function matches(c, rule) {
      return String(c.output.results[rule.id]) === c.expected[rule.id];
    }
    function status(c) {
      if (c.skip) return 'Nicht anwendbar';
      if (c.failed) return 'Technisch nicht testbar';
      if (!c.output) return 'Noch nicht getestet';
      if (c.stale) return 'Seit Test verändert';
      const expected = model.rules.filter((r) => c.expected[r.id]);
      if (!expected.length) return 'Ausprobiert';
      return expected.every((r) => matches(c, r)) ? 'Erwartung erfüllt' : 'Erwartung nicht erfüllt';
    }
    function filtered() {
      return cases.filter((c) =>
        (!group || group === c.group) &&
        `${c.group} ${c.name} ${c.text}`.toLowerCase().includes(query)
      );
    }
    function catalogue() {
      const subset = filtered();
      count.textContent = `${subset.length} von ${cases.length} Beispielen`;
      list.replaceChildren(...subset.map((c) => {
        const button = btn(c.name, () => open(c), 'quiet');
        button.append(
          line(`${c.group} · ${c.text.length} Zeichen`),
          line(status(c) + (manual(c) ? ' · Manuell' : '')),
        );
        if (c === cases[index]) button.setAttribute('aria-current', 'true');
        return button;
      }));
    }
    function open(c) {
      session.index = index = cases.indexOf(c);
      session.rule = focusRule;
      draw();
      work.focus();
    }
    function refresh() {
      catalogue();
      results();
      coverage();
      dirty();
    }
    function update(c, id, fact) {
      if (fact) c.edits[id] = fact;
      else delete c.edits[id];
      if (c.output) c.stale = true;
      dirty();
      if (!report.querySelector('.lab-stale')) refresh();
    }
    function editor(c, id) {
      const def = definitions[id], original = recognized(c)[id];
      const box = el('div', 'lab-fact');
      function paint() {
        const current = c.edits[id] || original;
        const kind = select(
          [['', 'Wie erkannt'], ...entries(kinds)],
          c.edits[id]?.kind || '',
          (v) => {
            update(
              c,
              id,
              v
                ? {
                  kind: v,
                  value: (['clear', 'conflict', 'uncertain'].includes(v) ? current?.value : null) ??
                    (def.type === 'multi' ? [] : ''),
                  sources: [],
                }
                : null,
            );
            paint();
            box.querySelector('select').focus();
          },
        );
        const control = p.control(
          def,
          p.clone(current?.value ?? (def.type === 'multi' ? [] : '')),
          (value) => {
            const state = ['uncertain', 'conflict'].includes(kind.value)
              ? kind.value
              : value.length
              ? 'clear'
              : 'empty';
            kind.value = state;
            update(c, id, { kind: state, value, sources: [] });
          },
        );
        box.replaceChildren(
          el(
            'div',
            '',
            el('strong', '', def.label),
            line('Erkannt: ' + format(id, original)),
            original?.reason ? line(original.reason) : null,
            ...(original?.sources || []).map(line),
          ),
          label('Testzustand', kind),
          label('Testwert · ' + def.label, control),
        );
      }
      paint();
      return box;
    }
    function draw() {
      const c = cases[index];
      const facts = fold(
        'Angaben prüfen oder direkt vorgeben',
        line(
          'Künstlicher Logiktest: Für geänderte Angaben entfällt die Texterkennung. Abhängigkeiten werden nicht nachgeführt. Für Grenzwerte z. B. 4 oder 3–5 Stunden testen.',
        ),
        btn('Erkannten Stand wiederherstellen', () => {
          if (
            !manual(c) ||
            !confirm('Alle eigenen Angaben dieses Beispiels verwerfen?')
          ) return;
          c.edits = {};
          c.stale = !!c.output;
          draw();
        }),
        ...Object.keys(definitions).filter((id) => id !== 'incomplete').map((id) => editor(c, id)),
      );
      const skip = el('input');
      skip.type = 'checkbox';
      skip.checked = c.skip;
      skip.onchange = () => {
        c.skip = skip.checked;
        refresh();
      };
      work.replaceChildren(
        el(
          'div',
          'panel stack',
          el('div', 'spread', heading(c.name), el('span', 'badge', c.group)),
          line(c.text.slice(0, 155) + (c.text.length > 155 ? '…' : '')),
          fold(
            `Fiktive Selbstauskunft · ${c.text.length} Zeichen`,
            el('pre', '', c.text),
          ),
          facts,
          label('Nicht anwendbar · im Sammeltest überspringen', skip),
          row(
            btn('Jetzt auswerten', () => {
              test(c);
              refresh();
              report.focus();
            }, 'primary'),
            btn(
              'Im vollständigen Test öffnen',
              () => p.trial(c.text, manual(c) ? p.clone(c.edits) : null, { test: true }),
            ),
          ),
        ),
        report,
      );
      refresh();
    }
    function ruleCard(c, r) {
      const value = c.output.results[r.id];
      if (!available(r)) {
        return line(
          `${r.name} · ${r.enabled ? 'Technisch nicht testbar oder Ziel inaktiv' : 'Deaktiviert'}`,
        );
      }
      const expected = select(
        [['', 'Offen'], ...entries(outcomes)],
        c.expected[r.id] || '',
        (v) => {
          if (v) c.expected[r.id] = v;
          else delete c.expected[r.id];
          mark();
          dirty();
          catalogue();
          coverage();
          summary.textContent = status(c);
        },
      );
      const badge = el('strong');
      function mark() {
        badge.textContent = !c.expected[r.id]
          ? ''
          : matches(c, r)
          ? 'Erwartung erfüllt'
          : 'Erwartung nicht erfüllt';
        badge.className = matches(c, r) ? 'ok' : 'warn';
      }
      mark();
      return fold(
        `${r.name} · ${result(value)}`,
        row(label('Erwartetes Regelergebnis', expected), badge),
        trace(r.when, snapshot(c)),
        btn('Regel bearbeiten', () => p.editRule(r.id), 'quiet'),
      );
    }
    const summary = el('strong');
    function results() {
      const c = cases[index], out = c.output;
      summary.textContent = status(c);
      report.replaceChildren(
        row(
          summary,
          manual(c) ? el('span', 'badge', 'Manuell · Erkennung teilweise übersprungen') : null,
        ),
      );
      if (c.skip || !out) return;
      if (c.stale) {
        report.append(
          el(
            'div',
            'callout lab-stale',
            'Entwurf oder Testangaben geändert. Bitte neu auswerten.',
          ),
        );
        return;
      }
      const diff = changes(c);
      const blocks = model.t.blocks.map((b) => {
        const item = out.items[b.id],
          rules = model.rules.filter((r) => r.target === b.id);
        return fold(
          `${b.label} · ${b.active ? modes[item?.mode || 'off'] : 'Inaktiv'}`,
          ...(item?.reasons || []).map(line),
          ...rules.map((r) =>
            line(
              `${r.name}: ${r.enabled ? result(out.results[r.id]) : 'Deaktiviert'}`,
            )
          ),
          !rules.length ? line('Keine zugeordnete Regel.') : null,
        );
      });
      const cards = stack();
      function showRules() {
        cards.replaceChildren(
          ...model.rules.filter((r) => !focusRule || focusRule === r.id).map(
            (r) => ruleCard(c, r),
          ),
        );
      }
      showRules();
      const fields = p.mapped(
        model,
        snapshot(c),
        model.t.blocks.map((b) => b.id),
      ).map(({ field, map, value, problem }) => {
        const block = model.t.blocks.find((b) => b.fields?.some((f) => f.id === field.id));
        return fold(
          `${field.label} · ${transfers[map.mode]}`,
          line(
            `${name(map.fact)}: ${format(map.fact, snapshot(c)[map.fact])} → ${
              problem || (value?.length ? p.display(field, value) : 'Kein Wert')
            }`,
          ),
          block && !out.selected.includes(block.id)
            ? line('Isolierter Feldtest · Baustein nicht vorausgewählt')
            : null,
          btn('Zuordnung bearbeiten', () => p.mapping(field.id), 'quiet'),
        );
      });
      report.append(
        el(
          'div',
          'panel stack',
          heading(
            `${out.selected.length} vorausgewählt · ${out.notes.length} Hinweise`,
          ),
          history[baseline]
            ? fold(
              `Versionsvergleich · ${diff.length} Unterschiede`,
              line(
                'Vergleichsstand → Entwurf · gleiche Angaben, keine fachliche Bewertung.',
              ),
              ...diff.map(line),
            )
            : null,
          fold('Textbausteine und Gründe', ...blocks),
          fold(
            'Hinweise',
            ...out.notes.map((n) => line(`${n.title}: ${n.text}`)),
          ),
          fold(`Feldzuordnungen · ${fields.length}`, ...fields),
          label(
            'Einzelregel prüfen',
            select(
              [['', 'Alle Regeln'], ...model.rules.map((r) => [r.id, r.name])],
              focusRule,
              (v) => {
                session.rule = focusRule = v;
                showRules();
                if (v && cards.firstChild) cards.firstChild.open = true;
              },
            ),
          ),
          cards,
        ),
      );
    }
    function coverage() {
      const current = cases.filter((c) => c.output && !c.skip && !c.stale);
      const rows = model.rules.map((r) => {
        if (!available(r)) {
          return line(
            `${r.name} · ${r.enabled ? 'Technisch nicht testbar oder Ziel inaktiv' : 'Inaktiv'}`,
          );
        }
        const counts = entries(outcomes).map(([v, title]) => {
          const hits = current.filter((c) => String(c.output.results[r.id]) === v);
          const area = row(el('span', '', `${title}: ${hits.length}`));
          if (hits.length) {
            area.append(btn('Beispiel ansehen', () => {
              focusRule = r.id;
              open(hits[0]);
            }, 'quiet'));
          } else {area.append(btn('Passendes Beispiel suchen', () => {
              const example = cases.find((c) => !c.skip && String(p.judge(r.when, snapshot(c))) === v);
              if (example) {
                area.replaceChildren(
                  line(title),
                  btn(example.name, () => {
                    focusRule = r.id;
                    open(example);
                  }),
                );
              } else {area.replaceChildren(
                  line(
                    `${title}: Im Katalog nicht gefunden. Manuell variieren: ${
                      Array.from(p.factIds(r.when), name).join(', ')
                    }`,
                  ),
                );}
            }, 'quiet'));}
          return area;
        });
        const expectations = current.filter((c) => c.expected[r.id]);
        const state = expectations.length
          ? expectations.every((c) => matches(c, r)) ? 'Erwartung erfüllt' : 'Erwartung nicht erfüllt'
          : current.length
          ? 'Ausprobiert'
          : cases.some((c) => c.stale)
          ? 'Seit Test verändert'
          : 'Noch nicht getestet';
        return fold(`${r.name} · ${state}`, ...counts);
      });
      const tested = cases.filter((c) => c.output || c.failed || c.skip);
      overview.replaceChildren(
        heading(`Testabdeckung · ${current.length} aktuelle Beispiele`),
        line(
          'Fehlende Varianten ausprobieren. Abdeckung ist keine fachliche Bestätigung. Änderungen sind nicht automatisch Fehler.',
        ),
        fold(
          `Sammelergebnisse · ${tested.length}`,
          ...tested.map((c) => {
            const diff = c.stale || c.skip ? [] : changes(c);
            return row(
              btn(c.name, () => open(c), 'quiet'),
              line(status(c)),
              diff.length ? fold(`${diff.length} Unterschiede`, ...diff.map(line)) : null,
            );
          }),
        ),
        ...rows,
      );
    }
    const search = p.input(query, (v) => {
      session.query = query = v.toLowerCase().trim();
      catalogue();
    }, 'Name, Thema oder Text');
    const topics = select(
      [
        ['', 'Alle Themen'],
        ...Array.from(new Set(cases.map((c) => c.group)), (g) => [g, g]),
      ],
      group,
      (v) => {
        session.group = group = v;
        catalogue();
      },
    );
    function batch(subset) {
      subset.forEach(test);
      refresh();
      overview.querySelector('details').open = true;
      overview.focus();
    }
    work.tabIndex = report.tabIndex = overview.tabIndex = -1;
    lab.append(
      el(
        'div',
        'spread',
        el(
          'strong',
          'callout',
          'Testmodus · Nur erfundene Angaben verwenden. Eigene Testwerte und Erwartungen werden beim Schließen der Regelverwaltung verworfen.',
        ),
        btn('Eigene SA testen', () => p.trial('', null, { test: true })),
      ),
      issues.length
        ? fold(
          `Konfigurationsprüfung · ${issues.length} Meldungen`,
          ...issues.map((i) => line(i.message)),
          btn('Probleme ansehen', () => p.go('issues')),
        )
        : '',
      el(
        'div',
        'lab-layout',
        el(
          'div',
          'panel stack',
          heading('Szenarien'),
          label('Suchen', search),
          label('Thema', topics),
          count,
          list,
          btn('Treffer testen', () => batch(filtered())),
          btn('Alle Beispiele testen', () => batch(cases), 'primary'),
          label(
            'Mit Entwurf vergleichen',
            select(
              [
                ['-1', 'Kein Vergleich'],
                ...history.map((
                  m,
                  i,
                ) => [String(i), `Stand ${i + 1} · ${m.t.name}`]),
              ],
              String(baseline),
              (v) => {
                session.baseline = baseline = Number(v);
                refresh();
              },
            ),
          ),
          line(
            history.length
              ? 'Nur Stände mit demselben Erkennungsprofil.'
              : 'Noch kein vergleichbarer Stand mit diesem Profil.',
          ),
        ),
        work,
      ),
      overview,
    );
    overview.classList.add('panel');
    root.append(lab);
    draw();
  };
})(globalThis.HRE.assist);
