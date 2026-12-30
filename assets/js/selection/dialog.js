((app, p) => {
  const el = (tag, text = '', cls = '') => {
    const node = document.createElement(tag);
    node.textContent = text;
    node.className = cls;
    return node;
  };
  function button(label, fn) {
    const b = el('button', label);
    b.onclick = fn;
    return b;
  }
  // One short-lived DOM per evaluation. Neither the source nor a rejected draft enters generator state.
  function openDialog({ template, current, test, pinned, review, commit, closed }) {
    const dialog = document.getElementById('sa-shell').content.firstElementChild.cloneNode(true);
    const $ = (id) => dialog.querySelector('#sa-' + id);
    const source = $('source');
    const blocks = app.sections(template).flatMap((section) => section.blocks);
    const names = { vorname: 'Vorname', stunden: 'Täglich allein · Stunden' };
    const active = p.hasCase(current);
    let mode, draft, changed = false;
    function close() {
      source.value = '';
      $('results').replaceChildren();
      draft = null;
      dialog.close();
      dialog.remove();
      closed();
    }
    function cancel() {
      if (!(changed || source.value) || confirm('Eingefügten Text und Änderungen im Dialog verwerfen?')) close();
    }
    $('close').onclick = cancel;
    dialog.oncancel = (event) => {
      event.preventDefault();
      cancel();
    };
    dialog.onkeydown = (event) => {
      if (event.key !== 'Escape' || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) cancel();
    };
    function view(entry) {
      $('paste').hidden = !entry;
      $('results').hidden = entry;
      $('step').textContent = review
        ? 'Laufende Bearbeitung'
        : entry
        ? '01 / 02 · Hundeadoption'
        : '02 / 02 · Hundeadoption';
      $('heading').textContent = entry ? 'Selbstauskunft einfügen' : 'Auswertung prüfen';
      $('back').textContent = entry || review ? 'Abbrechen' : '← Zurück';
      $('next').textContent = entry ? 'Auswerten und prüfen →' : 'Auswahl übernehmen';
      $('error').textContent = '';
      if (!dialog.open) dialog.showModal();
      $('body').scrollTop = 0;
      $('body').focus();
    }
    function updateLength() {
      $('length').textContent = `${source.value.length.toLocaleString('de-DE')} / 200.000 Zeichen`;
      $('error').textContent = '';
    }
    $('modeBox').hidden = !active;
    $('mode').value = active ? '' : 'new';
    $('mode').querySelector('[value=repeat]').disabled = !current.report;
    $('mode').onchange = () => {
      $('region').value = $('mode').value === 'new' ? '' : current.report?.region ?? '';
    };
    if (test) {
      $('samples').hidden = false;
      for (const [i, [title]] of p.examples.entries()) $('example').add(new Option(title, String(i)));
      $('example').onchange = () => {
        const index = $('example').value;
        if (index === '') return;
        if (source.value && !confirm('Bisherigen Eingabetext durch das Beispiel ersetzen?')) {
          $('example').value = '';
          return;
        }
        source.value = p.examples[index][1];
        updateLength();
      };
    } else $('samples').remove();
    source.oninput = () => {
      if (test) $('example').value = '';
      updateLength();
    };
    $('clear').onclick = () => {
      if (!source.value || confirm('Eingabetext leeren?')) {
        source.value = '';
        source.oninput();
        source.focus();
      }
    };
    $('back').onclick = () => {
      if (!draft || review) return cancel();
      if (changed && !confirm('Änderungen in der Prüfung verwerfen und zum Eingabetext zurückkehren?')) return;
      draft = null;
      changed = false;
      $('results').replaceChildren();
      view(true);
    };
    function summary() {
      const lines = [];
      if (mode === 'new') {
        if (active) lines.push('Neuer Fall: Die bisherige Bearbeitung wird erst nach Bestätigung verworfen.');
      } else {
        for (const { id, label } of blocks) {
          const on = draft.selected.includes(id);
          if (on !== current.selected.includes(id)) lines.push((on ? '+ Hinzufügen: ' : '− Entfernen: ') + label);
        }
        for (const [key, name] of Object.entries(names)) {
          if ((draft.values[key] ?? '') !== (current.values[key] ?? '')) {
            lines.push(`${name}: ${current.values[key] || '–'} → ${draft.values[key] || '–'}`);
          }
        }
      }
      $('changes').textContent = lines.join('\n');
      $('changes').hidden = !lines.length;
      const count = new Set([...draft.open, ...draft.required]).size + draft.report.notes.length;
      $('metrics').textContent = `${draft.selected.length} ausgewählt · ${count} zu prüfen`;
    }
    function field(key) {
      const box = el('div'), label = el('label', names[key]), input = el('input');
      input.id = 'sa-' + key;
      label.htmlFor = input.id;
      input.autocomplete = 'off';
      input.value = draft.values[key] ?? '';
      input.placeholder = key === 'stunden' ? 'z. B. 3,5 oder 4–5' : 'Bitte prüfen oder ergänzen';
      input.oninput = () => {
        changed = true;
        $('error').textContent = '';
        p.changeField(draft, key, input.value);
        box.querySelector('.note')?.remove();
        summary();
      };
      box.append(label, input);
      const candidate = draft.pending[key];
      if (candidate) {
        const note = el('div', `Bisheriger Wert geschützt. Neu erkannt: ${candidate} `, 'note');
        note.append(
          button('Neuen Wert verwenden', () => {
            input.value = candidate;
            input.oninput();
            input.focus();
          }),
          button('Bisherigen behalten', () => {
            input.oninput();
            input.focus();
          }),
        );
        box.append(note);
      } else if (!draft.report.values[key]) {
        box.append(el(
          'p',
          key === 'vorname'
            ? 'Kein sicherer Vorname erkannt. Bitte selbst prüfen.'
            : 'Keine eindeutige Dauer erkannt. Nur bei Übernahme erforderlich.',
        ));
      }
      return box;
    }
    function decision(id, value) {
      changed = true;
      $('error').textContent = '';
      if (value === 'later') {
        draft.manual = draft.manual.filter((k) => k !== id);
        if (!draft.open.includes(id)) draft.open.push(id);
      } else p.choose(draft, id, value === 'yes');
      results(id);
    }
    function row(block) {
      const { id, label } = block;
      const item = draft.report.items[id], on = draft.selected.includes(id);
      const open = draft.open.includes(id), required = draft.required.includes(id) || open && on;
      const check = open || required, manual = draft.manual.includes(id);
      const node = el('div', '', 'sa-row' + (check ? ' check' : ''));
      const caption = check
        ? '! ' + (required ? 'Entscheidung nötig' : item.kind === 'conflict' ? 'Widersprüchlich' : 'Bitte prüfen')
        : manual
        ? 'Manuell angepasst'
        : on
        ? '✓ Erkannt'
        : p.stateNames[item.kind];
      const badge = el('span', caption, 'sa-tag ' + (check ? 'warn' : on && !manual ? 'ok' : ''));
      const title = el('label', label);
      title.htmlFor = 'sa-pick-' + id;
      if (check || item.mode === 'check') {
        const select = el('select');
        select.id = title.htmlFor;
        if (required) {
          select.add(
            new Option(on ? 'Bisher gewählt – bitte entscheiden' : 'Auswahlkonflikt – bitte entscheiden', ''),
          );
        }
        if (!required && !on) select.add(new Option('Später prüfen', 'later'));
        select.add(new Option('Übernehmen', 'yes'));
        select.add(new Option('Nicht übernehmen', 'no'));
        select.value = required ? '' : open ? 'later' : on ? 'yes' : 'no';
        select.onchange = () => {
          if (select.value) decision(id, select.value);
        };
        node.append(badge, title, select);
      } else {
        const input = el('input');
        input.id = title.htmlFor;
        input.type = 'checkbox';
        input.autocomplete = 'off';
        input.checked = on;
        input.onchange = () => decision(id, input.checked ? 'yes' : 'no');
        title.className = 'choice';
        title.prepend(input);
        title.append(badge);
        node.append(title);
      }
      if (check) node.append(el('p', item.reason));
      const info = el('details');
      info.append(el('summary', check ? 'Fundstellen und Wortlaut' : 'Warum? · Wortlaut ansehen'));
      if (!check) info.append(el('p', item.reason));
      for (const source of item.sources) info.append(el('blockquote', source));
      info.append(el('strong', 'Textbaustein'), el('p', block.text));
      node.append(info);
      return node;
    }
    function results(focus) {
      const root = $('results'), scroll = $('body').scrollTop, expanded = $('rest')?.open;
      const metrics = el('strong');
      metrics.id = 'sa-metrics';
      const changes = el('div', '', 'note');
      changes.id = 'sa-changes';
      root.replaceChildren(
        metrics,
        el('p', 'Kontrolliere die Angaben und Vorschläge. Die fachliche Prüfung bleibt bei dir.'),
        changes,
      );
      const regions = { NW: 'Nordrhein-Westfalen', NI: 'Niedersachsen', other: 'Anderes Bundesland / Ausland' };
      root.append(
        el(
          'p',
          draft.report.region
            ? 'Bundesland: ' + regions[draft.report.region]
            : 'Bundesland nicht geprüft. Sachkunde bei Bedarf manuell ergänzen.',
        ),
      );
      root.append(field('vorname'));
      if (draft.selected.includes('allein_sein') || draft.open.includes('allein_sein')) {
        root.append(field('stunden'));
      }
      const checks = el('div'), chosen = el('div'), rest = el('details');
      rest.id = 'sa-rest';
      rest.open = !!expanded;
      checks.append(el('h3', 'Bitte prüfen'));
      chosen.append(el('h3', 'Ausgewählte Textbausteine'));
      for (const note of draft.report.notes) {
        const box = el('div', note, 'note');
        box.append(button('Als geprüft markieren', () => {
          changed = true;
          draft.report.notes = draft.report.notes.filter((n) => n !== note);
          results();
          $('body').focus();
        }));
        checks.append(box);
      }
      for (const block of blocks) {
        const target = draft.open.includes(block.id) || draft.required.includes(block.id)
          ? checks
          : draft.selected.includes(block.id)
          ? chosen
          : rest;
        target.append(row(block));
      }
      if (checks.children.length > 1) root.append(checks);
      if (chosen.children.length > 1) root.append(chosen);
      if (rest.children.length) {
        rest.prepend(el('summary', `Nicht ausgewählt (${rest.children.length})`));
        root.append(rest);
      }
      summary();
      if (focus) {
        const control = $('pick-' + focus);
        if (control.closest('#sa-rest')) rest.open = true;
        $('body').scrollTop = scroll;
        control.focus({ preventScroll: true });
        control.scrollIntoView({ block: 'nearest' });
      }
    }
    function fail(message, target) {
      $('error').textContent = message;
      $(target)?.focus();
    }
    $('next').onclick = () => {
      if (!draft) {
        mode = $('mode').value;
        if (!mode) return fail('Bitte Ergänzung, erneute Auswertung oder Fallwechsel wählen.', 'mode');
        try {
          draft = p.propose(current, p.evaluate(source.value, $('region').value), mode);
        } catch (e) {
          return fail(e.message, 'source');
        }
        view(false);
        results();
        return;
      }
      const required = draft.required[0] ?? draft.open.find((id) => draft.selected.includes(id));
      if (required) return fail('Bitte zuerst über die bisherige Auswahl entscheiden.', 'pick-' + required);
      const pending = Object.keys(draft.pending)[0];
      if (pending) return fail('Bitte die abweichenden Feldwerte prüfen.', pending);
      if (
        draft.selected.includes('allein_sein') && draft.values.stunden &&
        !app.normalizeDuration(draft.values.stunden)
      ) return fail('Bitte eine gültige Dauer von 0 bis 24 Stunden eintragen.', 'stunden');
      if (mode === 'new' && pinned()) {
        return fail(
          'Die Vorlage hat sich geändert. Bitte abbrechen und mit „Neue Selbstauskunft“ zur aktuellen Version wechseln.',
          'back',
        );
      }
      if (
        mode === 'new' && active &&
        !confirm('Bisherige Bearbeitung vollständig verwerfen und neuen Fall übernehmen?')
      ) return;
      if (!draft.selected.includes('allein_sein')) delete draft.values.stunden;
      const result = draft;
      close();
      commit(result);
    };
    document.body.append(dialog);
    updateLength();
    view(!review);
    if (review) {
      mode = 'review';
      draft = structuredClone(current);
      results();
    }
    return { close, dirty: () => Boolean(changed || source.value) };
  }
  p.openDialog = openDialog;
})(globalThis.HRE, globalThis.HRE.selection);
