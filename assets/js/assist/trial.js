((p, h) => {
  const { el: e, btn: b, label } = p,
    stack = (...x) => e('div', 'stack', ...x),
    row = (...x) => e('div', 'row', ...x),
    hint = (x) => e('small', 'muted', x),
    card = (...x) => e('section', 'panel stack', ...x),
    more = (title, ...x) => e('details', '', e('summary', '', title), stack(...x)),
    same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const states = {
    clear: 'Eindeutig',
    missing: 'Nicht gefunden',
    empty: 'Unbeantwortet',
    skip: 'Nicht zutreffend',
    uncertain: 'Unsicher',
    conflict: 'Widersprüchlich',
  };
  function area(value, fn, rows = 4) {
    const a = e('textarea');
    a.rows = rows;
    a.value = value;
    a.autocomplete = 'off';
    a.oninput = () => fn(a.value);
    return a;
  }
  // Nur im Hinweis anzeigen. Kein Regelfakt, kein automatischer Mailinhalt.
  function inquiryExcerpt(text) {
    const heading = /^(?:[•*▪–-]\s*)?Hast\s+du\s+noch\s+Fragen\s+oder\s+Anregungen\?\s*[:：]?\s*/iu;
    const labels = Object.values(h.selection.questions).map((q) => q.toLocaleLowerCase('de'));
    const answer = [];
    let found = false;
    for (let line of text.replace(/\r\n?/g, '\n').split('\n')) {
      line = line.trim();
      if (!found) {
        if (!heading.test(line)) continue;
        found = true;
        line = line.replace(heading, '');
      }
      if (!line) continue;
      if (
        /^(?:Hast du alle Fragen|Datenschutz|Einwilligung|Ich bestätige|Ich versichere|Persönliche Angaben|Kontakt(?:daten)?|E-?Mail|Telefon|Handy|Straße|Strasse|Adresse|Name|PLZ|Wohnort|Geburtsdatum|Gesendet|Von:|Betreff:|--|>>)/iu
          .test(line) ||
        labels.some((label) => line.toLocaleLowerCase('de').startsWith(label))
      ) break;
      answer.push(line);
      if (answer.join('\n').length > 500) return '';
    }
    return answer.join('\n');
  }
  p.trial = (text = '', snapshot = null, options = {}) => {
    const testMode = options.test !== false,
      m = p.clone(options.template ? p.modelFor(options.template) : p.state.model),
      t = m.t,
      blocks = t.blocks.filter((x) => x.active),
      by = (id) => blocks.find((x) => x.id === id),
      name = (id) => by(id)?.label || id;
    const modal = p.modal(testMode ? 'Testmodus · Fiktive Selbstauskunft' : 'Antwortmail · ' + t.name, true),
      root = stack(),
      nav = row(),
      body = stack(),
      status = e('div', 'muted');
    modal.dialog.classList.add('rmFlow');
    root.classList.add('rmTrial');
    status.setAttribute('aria-live', 'polite');
    root.append(nav, status, body);
    modal.body.append(root);
    let dirty = false,
      warned = false,
      active = Boolean(text || snapshot),
      source = '',
      base = text ? p.extract(text) : {},
      inquiry = base.inquiry?.value === 'yes' ? inquiryExcerpt(text) : '',
      changes = p.clone(snapshot || {}),
      region = changes.region?.value ?? '',
      manual = Object.create(null),
      fields = Object.create(null),
      review = new Map(),
      note = '',
      question = '',
      mail = '',
      edited = false,
      stale = false,
      tab = text || snapshot ? 1 : 0,
      run;
    function touch() {
      warned = false;
      if (!dirty) options.dirty?.(true);
      dirty = true;
    }
    function finish() {
      if (
        !dirty || confirm(
          testMode
            ? 'Test und alle Eingaben verwerfen?'
            : 'Fall beenden? Selbstauskunft, Notizen und Antwortmail werden verworfen.',
        )
      ) {
        modal.close();
      }
    }
    modal.guard(() => dirty);
    modal.dialog.querySelector('.dismiss').onclick = finish;
    modal.dialog.oncancel = (event) => {
      event.preventDefault();
      finish();
    };
    modal.dialog.addEventListener('close', () => {
      options.dirty?.(false);
      options.closed?.();
    }, { once: true });
    if (active) touch();
    text = '';
    function invalidate() {
      touch();
      if (mail || edited) stale = true;
    }
    const defs = [...t.variables, ...blocks.flatMap((x) => x.fields || [])],
      show = (d, v) => v == null || !String(v) ? '—' : p.display(d, v),
      factName = (id) => p.facts[id]?.label || id;
    function clash(ids) {
      const bad = new Set();
      for (const id of ids) {
        for (const other of by(id)?.excludes || []) {
          if (ids.includes(other)) {
            bad.add(id);
            bad.add(other);
          }
        }
      }
      for (const c of t.categories) {
        const group = ids.filter((id) => by(id)?.categoryId === c.id);
        if (group.length > (c.max ?? (c.exclusiveGroup ? 1 : Infinity))) {
          group.forEach((id) => bad.add(id));
        }
      }
      return bad;
    }
    function derive(
      facts = p.corrected(base, changes),
      votes = manual,
      locks = fields,
    ) {
      const r = p.evaluate(m, facts),
        auto = blocks.filter((x) => !Object.hasOwn(votes, x.id) && r.items[x.id]?.mode === 'auto').map((x) =>
          x.id
        ),
        fixed = Object.keys(votes).filter((id) => votes[id]),
        bad = clash([...fixed, ...auto]);
      const ids = [
          ...fixed,
          ...auto.filter((id) => !bad.has(id) && !by(id).requires?.length),
        ],
        maps = p.mapped(
          m,
          facts,
          ids,
          Object.fromEntries(
            Object.entries(locks).map(([id, entry]) => [id, entry.value]),
          ),
        ),
        values = Object.create(null);
      for (const { field, map, value, problem } of maps) {
        if (map.mode === 'auto' && !problem && value !== undefined) {
          values[field.id] = value;
        }
      }
      for (const [id, x] of Object.entries(locks)) values[id] = x.value;
      const visible = h.visibleFieldIds(t, ids, values);
      for (const id of Object.keys(values)) {
        if (!visible.has(id)) delete values[id];
      }
      const pending = (id) =>
        !Object.hasOwn(votes, id) && !ids.includes(id) &&
        ['auto', 'check'].includes(r.items[id]?.mode);
      const notes = r.notes.map((n) => ({
        ...n,
        key: JSON.stringify([
          n.id,
          n.text,
          (n.facts || []).map((id) => [id, facts[id]?.kind, facts[id]?.value, facts[id]?.sources]),
        ]),
      }));
      return { ...r, notes, facts, ids, bad, maps, visible, values, pending };
    }
    function install(next) {
      const lost = defs.filter((d) => fields[d.id] && !next.visible.has(d.id));
      if (
        lost.length &&
        !confirm(
          'Manuelle Feldwerte verwerfen? ' +
            lost.map((d) => d.label).join(', '),
        )
      ) return false;
      for (const d of lost) delete fields[d.id];
      review = new Map(
        next.notes.filter((n) => review.has(n.key)).map(
          (n) => [n.key, review.get(n.key)],
        ),
      );
      run = next;
      invalidate();
      return true;
    }
    run = derive();
    // Nur bereits begrenzte Belege verwenden, nie im Eingabetext nach Antworten suchen.
    function evidence(ids) {
      const sources = new Set(ids.flatMap((id) => base[id]?.sources || []));
      return [...sources].map((source) => {
        const split = source.indexOf('\n');
        if (split < 0 || !Object.values(h.selection.questions).includes(source.slice(0, split))) {
          return hint(source);
        }
        const answer = source.slice(split + 1);
        return e(
          'div',
          'rmEvidence',
          hint(source.slice(0, split)),
          answer === '– keine Antwort –'
            ? e('strong', '', 'Keine Antwort angegeben')
            : e('blockquote', '', e('small', '', 'Antwort aus der Selbstauskunft'), answer),
        );
      });
    }
    function factSummary(id) {
      const f = run.facts[id];
      return factName(id) + ': ' + (changes[id] ? 'manuell geändert · ' : '') +
        (f?.kind === 'clear' ? show(p.facts[id], f.value) : states[f?.kind || 'missing']);
    }
    function sourceDetails(id) {
      if (id === 'incomplete') return hint(factSummary(id));
      return more(factSummary(id), ...evidence([id]), row(b('Angabe korrigieren', () => correct(id))));
    }
    function correct(id) {
      const d = p.facts[id];
      if (!d || id === 'incomplete') return;
      const w = p.modal(d.label);
      let modified = false;
      w.guard(() => modified);
      let value = p.clone(
          run.facts[id]?.value ?? (d.type === 'multi' ? [] : ''),
        ),
        next;
      const preview = stack(),
        apply = b('Änderung übernehmen', () => {
          if (next && install(next.result)) {
            changes = next.changes;
            if (id === 'region') region = run.facts.region?.value ?? '';
            w.close();
            render();
          }
        }, 'primary');
      function test(reset = false) {
        const draft = { ...changes };
        if (reset) delete draft[id];
        else {draft[id] = {
            kind: String(value).trim() ? 'clear' : 'empty',
            value,
            sources: [],
          };}
        const unresolved = !reset && draft[id].kind === 'empty' && run.facts[id]?.kind === 'conflict';
        const invalid = unresolved ||
          (!reset && draft[id].kind === 'clear' && d.type !== 'text' && !p.validValue(d, value));
        apply.disabled = invalid;
        if (invalid) {
          next = null;
          preview.replaceChildren(
            hint(
              unresolved
                ? 'Bitte den Widerspruch mit einer eindeutigen Angabe klären.'
                : 'Bitte einen gültigen Wert oder eine zulässige Spanne angeben.',
            ),
          );
          return;
        }
        const r = derive(p.corrected(base, draft));
        next = { result: r, changes: draft };
        preview.replaceChildren(
          e('strong', '', reset ? 'Zurück zur Erkennung' : 'Auswirkungen'),
          ...differences(r).map(hint),
          hint('Manuelle Entscheidungen bleiben geschützt. Die Mail wird nicht neu erzeugt.'),
        );
      }
      function cancel() {
        if (!modified || confirm('Korrektur verwerfen?')) w.close();
      }
      w.body.append(stack(
        hint('Ursprünglich: ' + show(d, base[id]?.value)),
        ...evidence([id]),
        label(
          testMode ? 'Fiktiver Testwert' : 'Angabe für diesen Fall',
          p.control(d, value, (v) => {
            value = v;
            modified = true;
            test();
          }),
        ),
        changes[id] ? b('Ursprünglichen Stand vorschauen', () => test(true)) : null,
        preview,
      ));
      apply.disabled = true;
      w.foot.append(b('Abbrechen', cancel), apply);
    }
    function differences(r) {
      const diff = [];
      for (const [id, fact] of Object.entries(r.facts)) {
        const before = run.facts[id];
        if (before?.kind !== fact.kind || !same(before?.value, fact.value)) {
          diff.push(
            factName(id) + ': ' + (fact.kind === 'clear' ? show(p.facts[id], fact.value) : states[fact.kind]),
          );
        }
      }
      for (const x of blocks) {
        if (run.ids.includes(x.id) !== r.ids.includes(x.id) || run.pending(x.id) !== r.pending(x.id)) {
          diff.push(
            (r.ids.includes(x.id) ? 'Auswahl' : r.pending(x.id) ? 'Prüfen' : 'Nicht gewählt') + ': ' + x.label,
          );
        }
      }
      for (const f of defs) {
        if (!same(run.values[f.id], r.values[f.id])) {
          diff.push(f.label + ': ' + show(f, r.values[f.id]));
        }
      }
      for (const { field, value, problem } of r.maps) {
        if (fields[field.id] && !problem && value !== undefined && !same(value, fields[field.id].value)) {
          diff.push(field.label + ': Manueller Wert bleibt. Vorschlag: ' + show(field, value));
        }
      }
      for (const n of r.notes) {
        if (!run.notes.some((o) => o.key === n.key)) diff.push('Neu: ' + n.title);
      }
      for (const n of run.notes) {
        if (!r.notes.some((o) => o.key === n.key)) diff.push('Entfällt: ' + n.title);
      }
      return diff;
    }
    function decide(id, on) {
      const draft = { ...manual };
      if (on === null) {
        delete draft[id];
        const next = derive(run.facts, draft);
        if (!next.ids.includes(id) && next.ids.some((key) => by(key).requires?.includes(id))) {
          return alert('Ein anderer Baustein benötigt diese Auswahl. Bitte zuerst die Kombination abwählen.');
        }
      } else draft[id] = on;
      if (on) {
        const group = new Set();
        function add(key) {
          if (group.has(key)) return;
          group.add(key);
          for (const k of by(key)?.requires || []) add(k);
        }
        add(id);
        if (clash([...group]).size || [...group].some((k) => !by(k))) {
          return alert(
            'Diese Kombination ist nicht möglich. Bitte Abhängigkeiten und Ausschlüsse prüfen.',
          );
        }
        const retained = [...group];
        const remove = [];
        for (const k of run.ids) {
          if (group.has(k)) continue;
          if (clash([...retained, k]).size) remove.push(k);
          else retained.push(k);
        }
        let old;
        do {
          old = remove.length;
          for (const k of run.ids) {
            if (
              !remove.includes(k) &&
              by(k).requires?.some((r) => remove.includes(r))
            ) remove.push(k);
          }
        } while (old !== remove.length);
        if (
          (group.size > 1 || remove.length) &&
          !confirm(
            'Gemeinsam auswählen: ' + [...group].map(name).join(', ') +
              (remove.length ? '\nDafür abwählen: ' + remove.map(name).join(', ') : ''),
          )
        ) return;
        for (const k of group) draft[k] = true;
        for (const k of remove) draft[k] = false;
      }
      if (on === false) {
        const lost = new Set([id]);
        for (let i = 0; i < run.ids.length; i++) {
          for (
            const k of run.ids
          ) if (by(k).requires?.some((r) => lost.has(r))) lost.add(k);
        }
        if (
          lost.size > 1 &&
          !confirm('Gemeinsam abwählen: ' + [...lost].map(name).join(', '))
        ) return;
        for (const k of lost) draft[k] = false;
      }
      if (install(derive(run.facts, draft))) {
        manual = draft;
        render();
      }
    }
    function block(x) {
      const id = x.id,
        yes = run.ids.includes(id),
        facts = [
          ...new Set(
            m.rules.filter((r) => r.enabled && r.target === id)
              .flatMap((r) => p.factIds(r.when)),
          ),
        ].filter((k) => p.facts[k]);
      const node = card(
        e('strong', '', x.label),
        run.bad.has(id) ? e('div', 'warn', 'Nicht mit der anderen Auswahl kombinierbar.') : null,
        run.pending(id) ? run.items[id].warnings.map((text) => e('div', 'warn', text)) : null,
        run.pending(id) ? facts.map((k) => hint(factSummary(k))) : null,
        row(
          b(
            yes ? 'Aus Mail entfernen' : 'In Mail aufnehmen',
            () => decide(id, !yes),
            yes ? 'quiet' : 'primary',
          ),
          run.pending(id) ? b('Weglassen', () => decide(id, false)) : null,
          Object.hasOwn(manual, id) ? b('Zurück zur Vorauswahl', () => decide(id, null), 'quiet') : null,
        ),
        more(
          facts.length ? 'Text und Angaben' : 'Bausteintext',
          e('p', 'rmBlockText', x.text),
          ...run.items[id].reasons.map(hint),
          ...facts.map(sourceDetails),
        ),
      );
      node.dataset.block = id;
      return node;
    }
    const done = (n) => ['done', 'ignore'].includes(review.get(n.key)),
      open = (n) => !done(n) && n.level !== 'info';
    function setReview(n, v) {
      review.set(n.key, v);
      touch();
      render();
      if (tab === 1) (body.querySelector('.panel .primary') || body.querySelector('summary'))?.focus();
    }
    function questionField() {
      return label(
        t.custom?.label || 'Individuelle Rückfragen',
        area(question, (value) => {
          question = value;
          invalidate();
        }),
      );
    }
    function notes() {
      const list = stack(), completed = [];
      // Fragen der Interessierten sind nur eine Fundstelle, kein Mailfeld.
      const inline = stack(), buttons = [];
      inline.classList.add('rmInline');
      function toggleQuestion(button) {
        const wasOpen = button.getAttribute('aria-expanded') === 'true';
        inline.remove();
        for (const other of buttons) {
          other.setAttribute('aria-expanded', 'false');
          other.textContent = question ? 'Rückfragen bearbeiten' : 'Rückfrage schreiben';
        }
        if (wasOpen) return;
        button.setAttribute('aria-expanded', 'true');
        button.textContent = 'Eingabe schließen';
        inline.replaceChildren(questionField(), hint('Für die Antwortmail · alle Rückfragen zu diesem Fall'));
        button.parentElement.after(inline);
        const field = inline.querySelector('textarea');
        field.focus();
        field.setSelectionRange(question.length, question.length);
      }
      for (
        const n of [...run.notes].sort((a, b) =>
          Number(review.get(a.key) === 'later') - Number(review.get(b.key) === 'later') ||
          ['important', 'check', 'info'].indexOf(a.level) -
            ['important', 'check', 'info'].indexOf(b.level)
        )
      ) {
        const ids = [...new Set(n.facts || [])].filter((id) => p.facts[id]);
        const later = review.get(n.key) === 'later';
        const write = b(question ? 'Rückfragen bearbeiten' : 'Rückfrage schreiben', () => toggleQuestion(write));
        write.setAttribute('aria-expanded', 'false');
        buttons.push(write);
        const showInquiry = inquiry && ids.includes('inquiry');
        const entry = card(
          done(n) ? null : row(
            e('h3', '', n.title),
            n.level === 'important' ? e('span', 'bad', 'Wichtig') : null,
            n.level === 'info' ? e('span', 'badge', 'Zur Info') : null,
            later ? e('span', 'badge', 'Für später') : null,
          ),
          showInquiry && n.text === p.inquiryFallback
            ? null
            : e('div', '', n.text.startsWith(n.title + ': ') ? n.text.slice(n.title.length + 2) : n.text),
          showInquiry
            ? e('div', 'rmEvidence', e('blockquote', '', e('small', '', 'Aus der Selbstauskunft'), inquiry))
            : null,
          ...evidence(ids),
          ...ids.filter((id) => changes[id]).map((id) => e('strong', '', factSummary(id))),
          n.help ? more('Was kann ich tun?', n.help) : null,
          n.background ? more('Hintergrund', n.background) : null,
          row(
            done(n)
              ? b('Erneut prüfen', () => setReview(n, 'open'))
              : b('Als geprüft markieren', () => setReview(n, 'done'), 'primary'),
            ...(n.refs || []).filter(by).map((id) =>
              b(name(id), () => {
                render(2);
                const target = [...body.querySelectorAll('[data-block]')]
                  .find((x) => x.dataset.block === id);
                target.scrollIntoView({ block: 'center' });
                target.querySelector('button').focus();
              })
            ),
            t.custom?.enabled === false ? null : write,
          ),
          !done(n)
            ? more(
              'Weitere Optionen',
              row(
                b(later ? 'Jetzt prüfen' : 'Später prüfen', () => setReview(n, later ? 'open' : 'later')),
                b('Für diesen Fall nicht relevant', () => setReview(n, 'ignore')),
                ...ids.filter((id) => id !== 'incomplete').map((id) =>
                  b('Korrigieren: ' + factName(id), () => correct(id))
                ),
              ),
            )
            : null,
        );
        if (done(n)) {
          completed.push(
            more(n.title + (review.get(n.key) === 'ignore' ? ' · Nicht relevant' : ' · Geprüft'), entry),
          );
        } else list.append(entry);
      }
      body.append(
        list.childElementCount ? list : hint('Keine offenen Hinweise.'),
        completed.length ? more(`Erledigte Hinweise (${completed.length})`, ...completed) : '',
        more(
          note ? 'Arbeitsnotiz bearbeiten' : 'Arbeitsnotiz hinzufügen',
          label(
            'Nur für dich · nicht in der Mail',
            area(note, (v) => {
              touch();
              note = v;
            }, 2),
          ),
        ),
      );
      body.append(
        more(
          'Alle Angaben prüfen und korrigieren',
          ...Object.keys(p.facts).filter((id) => id !== 'incomplete').map(sourceDetails),
        ),
      );
    }
    function inputs() {
      for (const f of defs.filter((d) => run.visible.has(d.id))) {
        const id = f.id,
          s = run.maps.find((x) => x.field.id === id),
          lock = fields[id];
        const tag = hint(
          lock?.kind ||
            ({
              auto: 'Automatisch',
              confirm: 'Einzeln bestätigen',
              guide: 'Nur Orientierung',
            })[s?.map.mode] || 'Manuell',
        );
        function change(value, kind = 'Manuell geschützt') {
          const draft = { ...fields, [id]: { value, kind } },
            r = derive(run.facts, manual, draft),
            refresh = !same([...run.visible], [...r.visible]) ||
              kind !== 'Manuell geschützt';
          if (install(r)) {
            if (r.visible.has(id)) fields[id] = draft[id];
            tag.textContent = kind;
            if (!refresh) return;
          }
          render();
        }
        body.append(
          card(
            label(
              f.label + (f.required ? ' *' : ''),
              p.control(
                f,
                run.values[id] ?? (f.type === 'multi' ? [] : ''),
                (v) => change(v),
              ),
            ),
            tag,
            s ? sourceDetails(s.map.fact) : null,
            s?.problem ? e('div', 'warn', s.problem) : null,
            s && !s.problem && s.value !== undefined
              ? row(
                hint('Vorschlag: ' + show(f, s.value)),
                s.map.mode !== 'guide' ? b('Wert übernehmen', () => change(s.value, 'Bestätigt')) : null,
                b(
                  'Leer lassen',
                  () => change(f.type === 'multi' ? [] : '', 'Abgelehnt'),
                ),
              )
              : null,
          ),
        );
      }
      if (t.custom?.enabled !== false) body.append(questionField());
    }
    function generate() {
      const result = h.generateEmail({
        template: t,
        selectedBlockIds: run.ids,
        variables: run.values,
        customText: question,
      });
      const errors = result.errors.map((x) => x.message);
      body.querySelector('.rmErrors')?.remove();
      if (errors.length) {
        body.prepend(
          e(
            'div',
            'callout stack rmErrors',
            ...errors.map((x) => e('div', '', x)),
            row(
              b('Bausteine', () => render(2)),
              b('Felder prüfen', () => render(3)),
            ),
          ),
        );
        body.firstChild.setAttribute('role', 'alert');
        modal.body.scrollTop = 0;
        return;
      }
      if (edited && !confirm('Manuell bearbeitete Mail ersetzen?')) return;
      mail = result.text;
      edited = stale = false;
      touch();
      render(4);
    }
    async function copy(field, button) {
      if (testMode || stale || !field.isConnected || button.disabled) return;
      const error = h.validateText(field.value);
      if (error) {
        field.focus();
        p.toast(error);
        return;
      }
      const count = run.notes.filter(open).length;
      const pending = blocks.filter((x) => run.pending(x.id)).length;
      if (!warned && (count || pending)) {
        if (
          !confirm(
            `Noch offen: ${count} Hinweise, ${pending} Bausteine.\nTrotzdem kopieren? Mit „Abbrechen“ zurück zur Prüfung.`,
          )
        ) {
          render(count ? 1 : 2);
          return;
        }
        warned = true;
      }
      const value = field.value;
      button.disabled = true;
      const copied = await h.copyMail(field);
      button.disabled = false;
      if (field.isConnected && field.value === value) {
        p.toast(
          copied ? 'E-Mail erfolgreich kopiert.' : 'Bitte den markierten Text manuell kopieren (Strg+C oder ⌘C).',
        );
      }
    }
    function newCase() {
      if (options.pinned?.()) {
        return alert(
          'Die Vorlage hat sich geändert. Bitte diesen Fall beenden und mit der aktuellen Vorlage starten.',
        );
      }
      if (
        dirty &&
        !confirm('Neuen Fall beginnen? Alle bisherigen Eingaben, Entscheidungen, Notizen und die Mail verwerfen?')
      ) return;
      active = false;
      source =
        region =
        note =
        question =
        mail =
        inquiry =
          '';
      base = {};
      snapshot = null;
      changes = {};
      manual = Object.create(null);
      fields = Object.create(null);
      review.clear();
      edited =
        stale =
        dirty =
        warned =
          false;
      options.dirty?.(false);
      run = derive();
      render(0);
      body.querySelector('textarea').focus();
    }
    function start() {
      const changed = () => Boolean(source) || region !== (run.facts.region?.value ?? '');
      function update() {
        for (let i = 1; i < nav.children.length - 1; i++) {
          nav.children[i].disabled = nav.lastChild.options[i].disabled = !active || changed();
        }
        restore.hidden = !active || !changed();
        evaluate.textContent = !active ? 'Auswerten' : changed() ? 'Neu auswerten' : 'Weiter';
      }
      const a = area(source, (v) => {
        source = v;
        touch();
        update();
      }, 14);
      const restore = b('Änderungen zurücknehmen', () => {
        if (!confirm('Zur bisherigen Selbstauskunft zurückkehren?')) return;
        source = '';
        region = run.facts.region?.value ?? '';
        render();
      });
      const evaluate = b('Auswerten', () => {
        if (active && !changed()) return render(1);
        let incoming;
        try {
          incoming = p.extract(source, region);
        } catch (error) {
          status.textContent = error.message;
          status.setAttribute('role', 'alert');
          modal.body.scrollTop = 0;
          a.focus({ preventScroll: true });
          return;
        }
        const draft = { ...changes };
        delete draft.region;
        const next = derive(p.corrected(incoming, draft));
        function apply() {
          if (!install(next)) return false;
          const excerpt = incoming.inquiry?.value === 'yes' ? inquiryExcerpt(source) : '';
          if (excerpt !== inquiry) {
            for (const n of next.notes) if (n.facts?.includes('inquiry')) review.delete(n.key);
          }
          inquiry = excerpt;
          // Nur den abgeleiteten Stand und kurze Belege behalten, auch nach Zurück.
          source = a.value = '';
          active = true;
          base = incoming;
          changes = draft;
          snapshot = null;
          render(1);
          return true;
        }
        if (!active) return apply();
        const w = p.modal('Diesen Fall neu auswerten?');
        w.body.append(
          e('strong', '', 'Nur für dieselbe Person. Für andere Personen „Neuer Fall“ wählen.'),
          hint(
            'Korrekturen, manuelle Entscheidungen, Rückfragen und Notizen bleiben erhalten. Die Mail wird nicht ersetzt.',
          ),
          ...differences(next).map(hint),
        );
        w.foot.append(
          b('Abbrechen', w.close),
          b('Übernehmen', () => {
            if (apply()) w.close();
          }, 'primary'),
        );
      }, 'primary');
      body.append(
        testMode && !active
          ? label(
            'Beispiel laden',
            p.select(
              [
                ['', 'Fiktive Situation wählen'],
                ...p.examples.map((x, i) => [String(i), x.name]),
              ],
              '',
              (i) => {
                if (i === '') return;
                if (source && !confirm('Eingabetext ersetzen?')) return;
                source = a.value = p.examples[i].text;
                touch();
              },
            ),
          )
          : '',
        active
          ? hint(
            'Der eingefügte Text wurde entfernt. Für eine neue Auswertung desselben Falls die vollständige Selbstauskunft erneut einfügen. Mit „Weiter“ bleibt alles wie bisher.',
          )
          : '',
        label(
          active
            ? 'Selbstauskunft erneut einfügen'
            : testMode
            ? 'Nur erfundene Angaben einfügen'
            : 'Selbstauskunft einfügen',
          a,
        ),
        label(
          'Bundesland / Wohnsitz (optional)',
          p.control(p.facts.region, region, (value) => {
            region = value;
            touch();
            update();
          }),
        ),
        restore,
      );
      modal.foot.append(evaluate);
      update();
    }
    function render(next = tab) {
      const moved = next !== tab;
      tab = next;
      const count = run.notes.filter(open).length,
        pending = blocks.filter((x) => run.pending(x.id));
      const missing = t.categories.filter((c) =>
        c.min && run.ids.filter((id) => by(id)?.categoryId === c.id).length < c.min
      );
      const steps = [
        'Selbstauskunft',
        count && active ? `Hinweise (${count} offen)` : 'Hinweise',
        pending.length && active ? `Bausteine (${pending.length} offen)` : 'Bausteine',
        'Felder & Rückfragen',
        testMode ? 'Testmail' : 'Antwortmail',
      ];
      const picker = p.select(
        steps.map((title, i) => [String(i), `${i + 1} · ${title}`]),
        String(tab),
        (v) => render(Number(v)),
      );
      picker.setAttribute('aria-label', 'Schritt wechseln');
      nav.replaceChildren(
        ...steps.map((title, i) => {
          const button = b(title, () => render(i), tab === i ? 'primary' : 'quiet');
          if (tab === i) button.setAttribute('aria-current', 'step');
          button.disabled = picker.options[i].disabled = i > 0 && !active;
          return button;
        }),
        picker,
      );
      body.replaceChildren();
      modal.foot.replaceChildren(
        b(testMode ? 'Test beenden' : tab === 4 ? 'Fall abschließen' : 'Abbrechen', finish, 'quiet'),
      );
      if (!tab && active) modal.foot.append(b(testMode ? 'Neuer Test' : 'Neuer Fall', newCase));
      if (tab) modal.foot.append(b('Zurück', () => render(tab - 1)));
      if (tab === 1 || tab === 2) {
        const nextButton = b('Weiter', () => render(tab + 1), 'primary');
        nextButton.disabled = tab === 2 && missing.length > 0;
        modal.foot.append(nextButton);
      }
      if (tab >= 3) {
        modal.foot.append(
          b(
            mail || edited ? 'Neu erzeugen' : testMode ? 'Testmail erzeugen' : 'Mail erzeugen',
            generate,
            tab === 4 && !testMode && !stale && (mail || edited) ? '' : 'primary',
          ),
        );
      }
      status.removeAttribute('role');
      status.textContent = [
        options.pinned?.() ? 'Die Vorlage hat sich geändert. Dieser Fall bleibt beim bisherigen Stand.' : '',
        !tab && testMode ? 'Nur fiktive Daten · ohne Speicherung' : '',
        !tab && !testMode && !active
          ? 'Nur erfundene Angaben verwenden. Kopiere den sichtbaren Fragebogen mit den Antworten. Die Auswertung bleibt in diesem Tab.'
          : '',
        tab && snapshot ? 'Vorgegebene Testangaben · Erkennung teilweise ersetzt' : '',
        tab === 1 && !count && !pending.length && !missing.length
          ? 'Keine offenen Punkte aus der automatischen Auswertung. Bitte die Selbstauskunft und die Antwortmail abschließend selbst prüfen.'
          : '',
      ].filter(Boolean).join(' ');
      if (!tab) start();
      if (tab === 1) notes();
      if (tab === 2) {
        for (const c of missing) {
          const first = blocks.find((x) => x.categoryId === c.id && !run.ids.includes(x.id));
          body.append(
            e(
              'div',
              'callout row',
              `${c.label}: Bitte mindestens ${c.min} auswählen.`,
              first
                ? b(
                  'Zur Auswahl',
                  () =>
                    [...body.querySelectorAll('[data-block]')].find((x) => x.dataset.block === first.id)
                      ?.querySelector('button').focus(),
                )
                : null,
            ),
          );
        }
        for (
          const [title, group] of [['Bitte entscheiden', pending], [
            `In der Mail (${run.ids.length})`,
            blocks.filter((x) => run.ids.includes(x.id)),
          ], [
            'Nicht in der Mail',
            blocks.filter((x) => !run.ids.includes(x.id) && !run.pending(x.id)),
          ]]
        ) {
          if (group.length) {
            body.append(
              e('h3', '', title),
              e('div', 'rmTrialGrid', ...group.map(block)),
            );
          }
        }
      }
      if (tab === 3) inputs();
      if (tab === 4) {
        if (stale) {
          body.append(
            e('div', 'callout', 'Eingaben geändert. Die bisherige Mail bleibt unverändert. Bitte neu erzeugen.'),
          );
        }
        if (mail || edited) {
          const field = area(mail, (v) => {
            mail = v;
            edited = true;
            touch();
          }, 22);
          body.append(
            label(
              testMode ? 'Testmail · nur zur Ansicht und Bearbeitung' : 'Antwortmail prüfen und bearbeiten',
              field,
            ),
          );
          if (!testMode && !stale) {
            const button = b('Mail kopieren', () => copy(field, button), 'primary');
            modal.foot.append(button);
          }
        } else body.append(hint('Die Mail wird erst auf Wunsch erzeugt.'));
      }
      if (moved) {
        (picker.offsetWidth ? picker : nav.children[tab]).focus({ preventScroll: true });
        modal.body.scrollTop = 0;
      }
    }
    render();
  };
})(globalThis.HRE.assist, HRE);
