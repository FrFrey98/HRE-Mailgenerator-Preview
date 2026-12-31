((app) => {
  // Distribution imports append local versions. A file's numbering is never a freshness check.
  function receive(data, templates) {
    const existing = new Map(data.items.map(item => [item.id, item]));
    for (const original of app.checkedCollection(templates)) {
      const item = existing.get(original.id);
      if (item?.draft || item?.archived) throw Error(`${original.name}: Erst den Entwurf abschließen oder die Vorlage reaktivieren.`);
    }
    for (const original of templates) {
      let item = existing.get(original.id);
      const template = structuredClone(original);
      const at = new Date().toISOString();
      if (!item) {
        item = app.createItem(template, template.id);
        item.draft = null;
        data.items.push(item);
      }
      const previous = app.latest(item);
      if (previous) {
        // Distribution never includes local administrative notes.
        if (previous.note) template.note = previous.note;
        for (const b of template.blocks) {
          const old = previous.blocks.find(other => other.id === b.id);
          if (old?.note) b.note = old.note;
          if (old?.reviewNote) b.reviewNote = old.reviewNote;
        }
        if (!app.compareTemplates(previous, template).length) continue;
      }
      const number = item.versions.length + 1;
      template.version = String(number);
      item.versions.push({ number, template, at, description: `Aus Verteilungsdatei übernommen (Quellversion ${original.version})`, base: number - 1 || null, restoredFrom: null });
      item.updatedAt = at;
      app.record(data, 'import', item.id);
    }
  }

  function summary(t) {
    if (!t.assistance) return t.preselection ? `Festes Paket ${t.preselection}` : 'Manuelle Auswahl';
    const { profile, rules, maps } = t.assistance;
    const notes = rules.filter(r => r.effect === 'note').length;
    const restricted = t.blocks.filter(b => b.reviewOnly).length;
    const state = app.assist.supports(t) ? 'unterstützt' : 'nicht verfügbar – nur manuell nutzbar';
    return `Profil ${profile} (${state}) · ${rules.length - notes} Vorauswahlregeln · ${notes} Hinweise · ` +
      `${maps.length} Feldzuordnungen · ${restricted} Bausteine nur zur Prüfung`;
  }

  function filePages({ page, reset, stock, commit, list, edit, ask, action, row, el, check, input, download, backup, privacy, note }) {
    function choose(backupOnly) {
      const file = el('input'); file.type = 'file'; file.accept = '.json,application/json';
      const container = el('div');
      let request = 0;
      file.onchange = async () => {
        const ticket = ++request;
        container.replaceChildren(); note();
        const selected = file.files[0];
        if (!selected) return;
        try {
          if (selected.size > 50 * 1024 ** 2) throw Error('Die Datei überschreitet 50 MiB.');
          const text = await selected.text();
          if (ticket !== request || !file.isConnected) return;
          const { kind, data } = app.importFile(text);
          if (backupOnly !== (kind === 'backup')) throw Error(backupOnly ? 'Bitte eine vollständige Datensicherung auswählen.' : 'Bitte Datensicherungen unter „Datensicherung“ einlesen.');
          const limit = kind === 'single' ? 5 : 50;
          const size = selected.size / 1024 ** 2;
          container.append(el('p', `${size.toLocaleString('de-DE', { maximumFractionDigits: 2 })} von ${limit} MiB` +
            (size >= limit * 0.75 ? ' · Die Datei nähert sich der Größenbegrenzung.' : '')));
          if (backupOnly) restore(container, data);
          else preview(container, kind === 'single' ? [data] : data, kind);
        } catch (error) { note(error instanceof DOMException ? 'Datei konnte nicht gelesen werden. Bitte Zugriff prüfen.' : error.message); }
      };
      page.append(input('Lokale Datei auswählen', file), container);
    }
    function restore(container, snapshot) {
      const items = snapshot.items;
      const profiles = new Set();
      for (const item of items) {
        if (item.draft?.assistance) profiles.add(item.draft.assistance.profile);
        for (const { template } of item.versions) if (template.assistance) profiles.add(template.assistance.profile);
      }
      if (profiles.size) container.append(el('p', `Gebundene Fragebogenprofile: ${[...profiles].join(', ')}`));
      const confirm = check('Ich habe die bisherige Sicherung geprüft und möchte den gesamten lokalen Bestand ersetzen.');
      const replace = action('Bestand wiederherstellen', async () => {
        if (!confirm.control.checked) throw Error('Bitte die Folgen der Wiederherstellung bestätigen.');
        if (!await ask('Gesamten Bestand ersetzen?', 'Alle lokalen Vereinsvorlagen einschließlich Entwürfen werden durch die Datei ersetzt.', 'Bestand ersetzen')) return;
        await commit(data => {
          Object.assign(data, structuredClone(snapshot));
          app.record(data, 'backup');
        });
        list(); note('Vereinsbestand wiederhergestellt. Bitte Speicherstatus beachten.');
      }, true);
      replace.disabled = true;
      container.append(el('h3', 'Sicherungsinhalt'), el('p', `${items.length} Vorlagen · ${items.reduce((sum, i) => sum + i.versions.length, 0)} Versionen · ${items.filter(i => i.draft).length} Entwürfe · ${items.filter(i => i.archived).length} archiviert`),
        el('p', 'Achtung: Die Wiederherstellung ersetzt den gesamten Vereinsbestand, nicht die Systemvorlage.'),
        action('Bisherigen Bestand herunterladen', () => { backup(); replace.disabled = false; }), confirm.wrapper, row(action('Abbrechen', savings), replace));
    }
    function preview(container, templates, kind) {
      container.append(el('h3', `Import prüfen · ${templates.length} Vorlagen`), el('p', 'Nur Dateien aus vertrauenswürdiger Quelle verwenden. Die Freigabe und Herkunft lassen sich lokal nicht nachweisen.'));
      let blocked = !templates.length;
      for (const t of templates) {
        const item = stock.data.items.find(i => i.id === t.id), details = el('details');
        const state = item?.archived ? 'archiviert' : item?.draft ? 'lokaler Entwurf vorhanden' : item ? `lokale Version ${item.versions.length}` : 'neu';
        details.append(el('summary', `${t.name} · Quellversion ${t.version} · ${state}`));
        details.ontoggle = () => {
          if (!details.open || details.children.length > 1) return;
          const view = el('div'); details.append(view);
          app.renderComparison(view, item?.draft ?? app.latest(item) ?? null, t);
        };
        container.append(details, el('p', summary(t)));
        if (item?.archived || item?.draft) blocked = true;
        const draft = async copy => {
          const id = copy ? app.nextId() : t.id;
          await commit(data => {
            const fresh = app.createItem(t, id);
            const old = data.items.find(i => i.id === id);
            if (old) {
              if (old.archived || old.draft) throw Error('Vorhandener Entwurf oder Archivierung verhindert den Import.');
              old.draft = fresh.draft; old.updatedAt = fresh.updatedAt;
            } else data.items.push(fresh);
            app.record(data, 'import', id);
          });
          edit(stock.data.items.find(i => i.id === id));
        };
        const choices = row(action('Als Kopie bearbeiten', () => draft(true)));
        if (!item?.draft && !item?.archived) choices.append(action('Als Entwurf laden', () => draft(false)));
        container.append(choices);
      }
      if (kind !== 'collection') return;
      if (blocked) { container.append(el('p', 'Leerer Bestand oder Konflikt: Entwürfe zuerst sichern und abschließen, archivierte Vorlagen reaktivieren.')); return; }
      container.append(action('Freigegebenen Bestand übernehmen', async () => {
        if (!await ask('Verteilungsdatei übernehmen?', 'Ich vertraue der Quelle. Neue Fassungen werden für neue Antwortmails verwendet. Bestehende Versionen bleiben erhalten.', 'Bestand übernehmen')) return;
        await commit(data => receive(data, templates)); list();
      }, true));
    }
    function savings() {
      reset('Datensicherung', 'Datensicherung');
      page.append(el('p', privacy), el('p', 'Enthält auch Entwürfe, Verlauf, Archiv und interne Notizen. Nicht zur Verteilung verwenden.'),
        action('Vollständige Sicherung herunterladen', backup, true), el('h3', 'Bestand wiederherstellen'));
      choose(true);
    }
    function transfer() {
      reset('Import und Export', 'Import und Export');
      page.append(el('p', privacy), el('p', 'Einzelne Freigaben unter „Vorlagen → Weitere Aktionen“ exportieren.'),
        action('Freigegebenen Bestand exportieren', () => {
          const items = app.catalog(stock.data);
          if (!items.length) throw Error('Noch keine aktiven Freigaben.');
          download('collection', items);
        }, true), el('h3', 'Vorlagen importieren'));
      choose(false);
    }
    return { transfer, backupPage: savings };
  }
  Object.assign(app, { filePages, receive });
})(globalThis.HRE);
