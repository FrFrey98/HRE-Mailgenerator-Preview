(async (app) => {
  const $ = id => document.getElementById(id);
  const root = $('management'), nav = $('mg-nav'), page = $('mg-page');
  const generator = document.querySelector('main');
  const systems = (await app.getTemplates()).map(app.prepareSystem);
  const rows = () => app.templateRows(stock.data, systems);
  const privacy = 'Nur allgemeine Vorlagendaten weitergeben. Vor der Weitergabe auf personenbezogene Angaben prüfen.';
  const states = { editing: 'In Bearbeitung', review: 'Zur Prüfung', returned: 'Überarbeitung erforderlich' };
  const events = app.eventLabels;
  let editor, editingId, lastStatus, testDirty, busy = false;
  const stock = app.workspace(showStatus, confirmMigration);
  const find = id => stock.data.items.find(item => item.id === id);
  const current = item => item.draft ?? app.latest(item) ?? systems.find(t => t.id === item.originalId);
  const time = iso => new Date(iso).toLocaleString('de-DE');
  const today = days => {
    const date = new Date();
    date.setDate(date.getDate() + days);
    return new Date(date - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  };
  function el(tag, text = '', cls = '') {
    const node = document.createElement(tag);
    node.textContent = text;
    node.className = cls;
    return node;
  }
  function row(...children) {
    const line = el('div', '', 'mg-row');
    line.append(...children);
    return line;
  }
  function note(message = '') { $('mg-notice').textContent = message; }
  function action(label, run, primary = false) {
    const button = el('button', label, primary ? 'mg-primary' : '');
    button.type = 'button';
    button.onclick = async () => {
      if (busy) return;
      try { note(); await run(); } catch (error) {
        note(error instanceof DOMException ? 'Aktion fehlgeschlagen. Bitte Browserzugriff und Speicherplatz prüfen.' : error.message);
        $('mg-notice').scrollIntoView();
      }
    };
    return button;
  }
  function input(label, control) {
    const wrapper = el('label', label, 'mg-field');
    wrapper.append(control);
    return wrapper;
  }
  function options(values) {
    const select = el('select');
    for (const [value, label] of values) select.add(new Option(label, value));
    return select;
  }
  function check(label) {
    const control = el('input');
    control.type = 'checkbox';
    const wrapper = el('label', '', 'mg-check');
    wrapper.append(control, label);
    return { control, wrapper };
  }
  function ask(title, message, verb) {
    return new Promise(resolve => {
      const dlg = el('dialog'), heading = el('h2', title);
      heading.id = 'mg-question';
      dlg.setAttribute('aria-labelledby', heading.id);
      dlg.append(heading, el('p', message), row(action('Abbrechen', () => dlg.close()), action(verb, () => dlg.close('yes'), true)));
      dlg.onclose = () => { dlg.remove(); resolve(dlg.returnValue === 'yes'); };
      root.append(dlg);
      dlg.showModal();
    });
  }
  function showStatus(state) {
    lastStatus = state;
    const { message, problem, conflict } = state;
    const line = problem ? `Nur für diese Sitzung · ${problem} Änderungen als Datei sichern!` : message;
    $('store-state').textContent = line;
    $('store-state').classList.toggle('error', Boolean(problem));
    root.querySelector('.mg-bar').classList.toggle('problem', Boolean(problem));
    editor?.status(state);
    const buttons = $('store-actions');
    buttons.replaceChildren();
    if (!problem) return;
    buttons.append(action('Sicherung herunterladen', backup));
    if (conflict) {
      if (editingId) buttons.append(action('Als separate Vorlage übernehmen', async () => {
        if (!await ask('Nur diesen Entwurf übernehmen?', 'Die Kopie wird dem aktuellen Datenbankstand hinzugefügt. Andere ungesicherte lokale Änderungen gehen verloren. Bitte vorher eine vollständige Sicherung herunterladen.', 'Entwurf als Kopie übernehmen')) return;
        const id = await locked(() => stock.fork(editingId));
        updateCatalog(); edit(find(id));
      }));
      buttons.append(action('Aktuellen Stand laden', async () => {
        if (!await ask('Stand neu laden?', 'Nicht exportierte lokale Änderungen gehen verloren.', 'Stand ersetzen')) return;
        await locked(() => stock.connect(true));
        if (!lastStatus.problem) { updateCatalog(); list(); }
      }));
    } else buttons.append(action('Erneut versuchen', async () => {
      await locked(() => stock.connect());
      updateCatalog();
    }));
  }
  const updateCatalog = () => app.setTemplateRows(rows());
  async function locked(operation) {
    if (busy) throw Error('Speichervorgang läuft.');
    busy = root.inert = true;
    try { return await operation(); }
    finally { busy = root.inert = false; }
  }
  async function commit(change) {
    await locked(() => stock.commit(change));
    updateCatalog();
  }
  async function alter(item, type, change) {
    await commit(data => {
      const target = data.items.find(entry => entry.id === item.id);
      change(target);
      target.updatedAt = new Date().toISOString();
      app.record(data, type, item.id);
    });
    return find(item.id);
  }
  function reset(title, section = 'Vorlagen', wide = false) {
    editor?.destroy(); editor = editingId = testDirty = null;
    root.classList.remove('editor-open');
    page.replaceChildren(); note();
    nav.hidden = wide;
    for (const button of nav.children) button.setAttribute('aria-pressed', String(button.textContent === section));
    if (title) page.append(el('h2', title));
    page.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
  function download(kind, data) {
    const json = app.exportFile(kind, data);
    const a = el('a');
    a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    a.download = `hre-${kind === 'single' ? data.id : kind}-${today(0)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  function confirmMigration(data) {
    // Auch beim Start erreichbar, wenn der Verwaltungsbereich noch ausgeblendet ist.
    return new Promise(resolve => {
      const { modal, btn } = app.assist;
      const dialog = modal('Vereinsvorlagen sichern');
      const saved = check('Ich habe die vollständige Sicherung als Datei erhalten.');
      const proceed = btn('Speicher umstellen', () => {
        if (!saved.control.disabled && saved.control.checked) {
          approved = true;
          dialog.close();
        }
      }, 'primary');
      const status = el('p');
      status.setAttribute('role', 'alert');
      let approved = false;
      proceed.disabled = saved.control.disabled = true;
      saved.control.onchange = () => { proceed.disabled = !saved.control.checked; };
      dialog.body.append(el('p', `In diesem Browser gibt es einen älteren Vereinsbestand (${data.items.length} Vorlagen). Sichere ihn bitte vollständig, bevor du ihn mit der neuen Version nutzt.`),
        el('p', 'Schließe alle anderen Fenster des Mailgenerators. Nach der Umstellung kann die alte Anwendung diesen Bestand nicht mehr bearbeiten. Die Vorlagen bleiben unverändert.'),
        btn('Vollständige Sicherung herunterladen', () => {
          try {
            download('backup', data);
            status.textContent = 'Prüfe bitte, ob die Datei im Downloadordner vorhanden ist.';
            saved.control.disabled = false;
          } catch { status.textContent = 'Download nicht möglich. Die bisherigen Vorlagen bleiben unverändert.'; }
        }), saved.wrapper, status);
      dialog.foot.append(btn('Jetzt nicht', dialog.close), proceed);
      dialog.dialog.addEventListener('close', () => resolve(approved), { once: true });
    });
  }
  const backup = () => download('backup', stock.data);
  const empty = () => ({ id: 'vorlage', schemaVersion: 2, version: '1', name: '', active: true, language: 'de',
    introduction: '', closing: '', variables: [], categories: [], blocks: [] });
  function create(source) {
    reset('Neue Vorlage');
    const sources = [empty(), ...rows().map(r => r.current)];
    // Auch ein nur geöffneter, noch nicht gespeicherter Entwurf kann dupliziert werden.
    if (source && !sources.includes(source)) sources.splice(1, 0, source);
    const selector = options(sources.map((t, i) => [String(i), i ? t.name : 'Leere Vorlage']));
    selector.selectedIndex = Math.max(0, sources.indexOf(source));
    const name = el('input'), language = options([['de', 'Deutsch'], ['en', 'Englisch']]), description = el('textarea');
    name.type = 'text'; name.maxLength = 150; description.maxLength = 5000;
    selector.onchange = () => {
      const t = sources[selector.selectedIndex];
      name.value = t.name ? (t.name + ' – Kopie').slice(0, 150) : '';
      language.value = t.language; description.value = t.note ?? '';
    };
    selector.onchange();
    page.append(input('Ausgangspunkt', selector), input('Vorlagenname *', name), input('Sprache', language), input('Interne Beschreibung', description),
      row(action('Abbrechen', list), action('Entwurf erstellen', async () => {
        if (!name.value.trim()) { name.focus(); throw Error('Bitte einen Vorlagennamen eingeben.'); }
        const draft = { ...sources[selector.selectedIndex], name: name.value.trim(), language: language.value, note: description.value };
        const item = app.createItem(draft, app.nextId());
        await commit(data => { data.items.push(item); app.record(data, selector.selectedIndex ? 'copy' : 'create', item.id); });
        edit(find(item.id));
      }, true)));
  }
  function list(archived = false) {
    const title = archived ? 'Archiv' : 'Vorlagen';
    reset(archived ? title : 'Meine Vorlagen', title);
    const search = el('input'), filter = options([['all', 'Alle'], ['draft', 'Mit Entwurf'], ['review', 'Zur Prüfung'],
      ...(archived ? [] : [['live', 'Aktiv']])]);
    search.type = 'search'; search.placeholder = 'Vorlagen suchen'; search.setAttribute('aria-label', 'Vorlagen suchen');
    filter.setAttribute('aria-label', 'Status filtern');
    const controls = row(search, filter), grid = el('div', '', 'mg-grid');
    if (!archived) {
      controls.append(action('Neue Vorlage', () => create(), true));
      page.append(el('p', 'Änderungen werden erst nach der Freigabe für neue Mails verwendet. Die mitgelieferten Originale dienen nur zur Erprobung.'));
    }
    page.append(controls, grid);
    function draw() {
      grid.replaceChildren();
      for (const entry of rows()) {
        const { item, current: t, available } = entry;
        if (Boolean(item?.archived) !== archived || ![t, available].some(v => v?.name.toLowerCase().includes(search.value.trim().toLowerCase()))) continue;
        if ((filter.value === 'draft' && !item?.draft) || (filter.value === 'review' && item?.status !== 'review') || (filter.value === 'live' && !available)) continue;
        grid.append(templateCard(entry, archived));
      }
      if (!grid.children.length) grid.append(el('p', 'Keine passenden Vorlagen.'));
    }
    search.oninput = filter.onchange = draw; draw();
  }
  function templateCard(entry, archived) {
    const { item, original, current: t, available, released } = entry;
    const card = el('article', '', 'card'), more = el('details'), buttons = row();
    const open = target => item ? openItem(item, target) : edit(app.originalDraft(original, app.nextId()), target);
    const state = archived ? 'Archiviert' : available ? 'Aktiv' : released ? 'Deaktiviert' : 'Noch nicht aktiv';
    card.append(el('small', `${state} · ${t.language === 'de' ? 'Deutsch' : 'Englisch'}`),
      el('h3', t.name || 'Unbenannter Entwurf'));
    if (released) card.append(el('small', `Version ${released.version} freigegeben`));
    if (item?.draft) {
      card.append(el('strong', `Entwurf · ${states[item.status]}`));
      if (app.inspectTemplate(t).some(x => x.level === 'review')) card.append(el('small', 'Prüfbedarf vorhanden'));
      if (available) card.append(el('small', `Für neue Mails: ${available.name}${released ? '' : ' (Original)'}`));
    }
    if (item) card.append(el('small', `Geändert: ${time(item.updatedAt)}`));
    if (!archived) {
      const label = item?.status === 'review' ? 'Prüfen' : item?.draft ? 'Weiter bearbeiten' : 'Bearbeiten';
      buttons.append(action(label, () => open(), true));
    }
    buttons.append(action(item?.draft ? 'Entwurf testen' : 'Testen', () => test(t, () => list(archived))));
    more.append(el('summary', 'Weitere Aktionen'));
    if (released) more.append(action('Versionsverlauf', () => history(item)));
    if (original && (released || item?.draft)) {
      more.append(action('Mit Original vergleichen', () => {
        reset('Vergleich mit dem Original');
        page.append(action('Zurück', () => list(archived)), el('p', `Original → ${item.draft ? 'Entwurf' : 'Freigabe'}: ${t.name}`));
        const view = el('div'); page.append(view);
        app.renderComparison(view, app.originalDraft(original, item.id).draft, t);
      }));
      if (!archived) more.append(action('Original wiederherstellen', () => restoreOriginal(entry)));
    }
    more.append(action('Duplizieren', () => create(t)));
    if (!archived && item?.status !== 'review') more.append(action('Umbenennen', async () => {
      await open('general');
      const name = page.querySelector('input[data-key="name"]');
      name?.focus(); name?.select();
    }));
    if (item?.draft && available) more.append(action('Aktive Fassung testen', () => test(available, list)));
    if (released) more.append(action('Freigabe exportieren', async () => {
      if (await ask('Version exportieren?', privacy, 'Exportieren')) download('single', released);
    }));
    if (item?.draft && !archived) more.append(action('Entwurf verwerfen', () => discard(entry)));
    more.append(action(archived ? 'Reaktivieren' : 'Deaktivieren', async () => {
      if (!archived && !await ask('Vorlage deaktivieren?', 'Die Vorlage ist nicht mehr für neue Mails verfügbar. Im Archiv kannst du sie reaktivieren. Laufende Mails und die Historie bleiben erhalten.', 'Deaktivieren')) return;
      if (item) await alter(item, archived ? 'activate' : 'archive', target => { target.archived = !archived; });
      else await commit(data => {
        const target = app.originalDraft(original, app.nextId());
        target.draft = null;
        target.archived = true;
        data.items.push(target); app.record(data, 'archive', target.id);
      });
      list(archived);
    }));
    card.append(buttons, more);
    return card;
  }
  async function restoreOriginal({ item, original }) {
    const message = item.draft ? 'Dein bisheriger Entwurf wird durch das Original ersetzt. Nicht freigegebene Änderungen gehen verloren.' : 'Das Original wird als neuer Entwurf geöffnet.';
    if (!await ask('Original wiederherstellen?', `${message} Die Freigaben bleiben erhalten.`, item.draft ? 'Entwurf ersetzen' : 'Als Entwurf öffnen')) return;
    edit(await alter(item, 'restore', target => {
      target.draft = app.originalDraft(original, target.id).draft;
      target.status = 'editing'; target.restoredFrom = null;
    }));
  }
  async function discard({ item, released, original }) {
    const message = released ? 'Die freigegebene Version bleibt erhalten.' : original ? 'Nur der Entwurf wird gelöscht. Das Original bleibt aktiv.' : 'Diese Vorlage hat noch keine Version. Der Entwurf wird stattdessen archiviert.';
    if (!await ask('Entwurf verwerfen?', message, released || original ? 'Entwurf verwerfen' : 'Archivieren')) return;
    await alter(item, released || original ? 'discard' : 'archive', target => {
      if (released || original) { target.draft = null; target.status = 'editing'; target.restoredFrom = null; }
      else target.archived = true;
    });
    list();
  }
  async function openItem(item, target) {
    if (!item.draft) item = await alter(item, 'edit', entry => {
      entry.draft = app.latest(entry) ? structuredClone(app.latest(entry)) : app.originalDraft(current(entry), entry.id).draft;
      entry.status = 'editing';
    });
    if (item.status === 'review') review(item); else edit(item, target);
  }
  function edit(item, target) {
    reset('', '', true);
    editingId = item.id;
    const template = structuredClone(item.draft);
    function keepDraft() {
      if (find(item.id)) return;
      stock.data.items.push(item);
      app.record(stock.data, 'edit', item.id);
      stock.changed();
    }
    editor = app.mountDesigner(page, {
      template, templates: rows().filter(r => r.item !== item && (!r.original || r.original.id !== item.originalId)).map(r => structuredClone(r.current)),
      versions: item.versions.map(v => v.template),
      stage: item.status, status: () => lastStatus,
      releaseIssues: draft => app.releaseIssues({ ...item, draft }),
      onChange(t, confirmation) {
        keepDraft();
        item.draft = structuredClone(t);
        if (!confirmation) item.status = 'editing';
        item.updatedAt = new Date().toISOString();
        stock.changed();
      },
      onBack: () => { stock.save(); list(); }, onSave: () => { keepDraft(); return stock.save(); },
      onReview: () => { keepDraft(); review(item); }, onHistory: () => history(item), onDuplicate: () => create(item.draft),
      onGenerator: () => navigate(false),
      onBackup: () => { try { backup(); } catch (error) { note(error.message); } }
    });
    root.classList.add('editor-open');
    testDirty = editor.testDirty;
    showStatus(lastStatus);
    if (target) editor.focus(target);
  }
  function test(t, back) {
    reset('Testmodus · nur fiktive Angaben', '', true);
    const view = el('div');
    page.append(action('Zurück', async () => {
      if (testDirty?.() && !await ask('Testmodus verlassen?', 'Die manuell bearbeitete Beispielmail wird verworfen.', 'Teständerungen verwerfen')) return;
      back();
    }), view);
    const errors = app.inspectTemplate(t).filter(x => x.level === 'error');
    if (errors.length) view.append(el('p', `Vor dem Test korrigieren: ${errors[0].message}`, 'error'));
    else testDirty = app.mountTest(view, t, undefined, systems.includes(t));
  }
  function history(item) {
    reset('Versionsverlauf · ' + current(item).name);
    page.append(action('Zurück', () => list(item.archived)));
    for (const version of [...item.versions].reverse()) {
      const details = el('details');
      details.append(el('summary', `Version ${version.number} · ${time(version.at)} · ${version.description}`));
      if (version.restoredFrom) details.append(el('p', `Wiederhergestellt aus Version ${version.restoredFrom}`));
      const comparison = el('div');
      const compare = options(item.versions.map(v => [String(v.number), `Version ${v.number}`]));
      compare.selectedIndex = item.versions.length - 1;
      const draw = () => { comparison.replaceChildren(); app.renderComparison(comparison, item.versions[compare.selectedIndex].template, version.template); };
      compare.onchange = draw;
      details.ontoggle = () => { if (details.open) draw(); };
      details.append(input('Vergleichen mit', compare), comparison);
      if (!item.archived) details.append(action(`Version ${version.number} als Entwurf übernehmen`, async () => {
        if (item.draft) throw Error('Bitte den bestehenden Entwurf zuerst sichern und verwerfen oder freigeben.');
        if (!await ask('Frühere Version übernehmen?', 'Die aktuelle Freigabe bleibt unverändert.', `Version ${version.number} übernehmen`)) return;
        edit(await alter(item, 'restore', entry => Object.assign(entry, app.restoreVersion(entry, version.number))));
      }));
      page.append(details);
    }
  }
  function review(item) {
    reset('Vorlagenprüfung · ' + item.draft.name);
    const t = item.draft, previous = app.latest(item), pending = item.status === 'review';
    const original = systems.find(source => source.id === item.originalId);
    const baseline = previous ?? (original ? app.originalDraft(original, item.id).draft : null);
    const issues = app.releaseIssues(item);
    page.append(action('Zum Editor', () => edit(item)), el('p', `Bisher: ${item.versions.at(-1)?.number ?? 'keine Freigabe'} · Nächste Version: ${item.versions.length + 1}`));
    const labels = { error: 'Fehler', review: 'Prüfbedarf', warning: 'Warnung', info: 'Hinweis' };
    for (const level of Object.keys(labels)) {
      for (const issue of issues.filter(x => x.level === level)) {
        page.append(row(el('span', `${labels[level]}: ${issue.message}`, level === 'error' ? 'error' : ''), action('Zur Stelle', () => edit(item, issue.target))));
      }
    }
    const pendingChecks = new Set(issues.filter(x => x.level === 'review').map(x => x.target));
    for (const block of t.blocks.filter(b => needsReview(b) || pendingChecks.has(b.id))) {
      const kind = { technical: 'fachlich', legal: 'rechtlich', both: 'fachlich und rechtlich' }[block.review] ?? 'inhaltlich';
      const details = el('details');
      details.append(el('summary', `${block.label} · ${kind} · ${block.checkedAt ? time(block.checkedAt) : 'ungeprüft'}`));
      app.renderReviewContent(details, t, block);
      details.append(el('p', block.reviewNote ?? ''), action('Prüfung bestätigen', async () => {
          if (!await ask('Prüfung dokumentieren', `Ich habe die aktuelle Fassung „${block.label}“ ${kind} geprüft.`, 'Prüfung bestätigen')) return;
          app.confirmBlock(block); stock.changed(); review(item);
        }));
      page.append(details);
    }
    const comparison = el('div');
    const summary = el('details');
    const changes = app.compareTemplates(baseline, t);
    summary.append(el('summary', `Änderungen vergleichen · ${changes.length}`), comparison);
    const removed = changes.some(change => change.removedReview);
    if (removed) page.append(el('p','Achtung: Besonderer Prüfbedarf wurde entfernt. Bitte die Änderungen kontrollieren.', 'error'));
    summary.open = removed;
    page.append(summary);
    app.renderReviewComparison(comparison, baseline, t);
    const errors = issues.some(x => x.level === 'error');
    if (!errors) page.append(action('Vorschau testen', () => test(t, () => review(item))));
    if (!pending) {
      const submit = action('Zur Prüfung vorlegen', async () => review(await alter(item, 'submit', entry => { entry.status = 'review'; })), true);
      submit.disabled = errors; page.append(submit); return;
    }
    page.append(action('Zur Überarbeitung zurückgeben', async () => edit(await alter(item, 'return', entry => { entry.status = 'returned'; }))));
    if (errors || issues.some(x => x.level === 'review')) { page.append(el('p', 'Freigabe gesperrt: Bitte offene Prüfungen oder Fehler bearbeiten.')); return; }
    const confirmations = app.assistanceReviews(item).map(({ key, label }) => ({ key, ...check(label) }));
    if (confirmations.length) {
      const group = el('details');
      group.open = true;
      const all = check('Alle aufgeführten Änderungen fachlich geprüft');
      const sync = () => {
        const count = confirmations.filter(c => c.control.checked).length;
        all.control.checked = count === confirmations.length;
        all.control.indeterminate = count > 0 && count < confirmations.length;
      };
      all.control.onchange = () => { for (const c of confirmations) c.control.checked = all.control.checked; };
      for (const c of confirmations) c.control.onchange = sync;
      group.append(el('summary', `Vorauswahl und Hinweise prüfen (${confirmations.length})`),
        el('p', 'Teste die geänderten Vorschläge mit erfundenen Angaben. Bestätige nur, was du tatsächlich geprüft hast.'),
        action('Geführten Ablauf testen', () => app.assist.trial('', null, { template: structuredClone(t), test: true })),
        all.wrapper, ...confirmations.map(c => c.wrapper));
      page.append(group);
    }
    const description = el('textarea'), checked = check('Ich habe die Änderungen und die Vorschau geprüft.');
    description.maxLength = 2000;
    page.append(input('Änderungsbeschreibung *', description), checked.wrapper, action(`Version ${item.versions.length + 1} freigeben`, async () => {
      if (!checked.control.checked || !description.value.trim()) throw Error('Bitte Änderungen beschreiben und die Prüfung bestätigen.');
      const approval = app.confirmAssistance(item, confirmations.filter(c => c.control.checked).map(c => c.key));
      const effect = t.active ? 'Die Version steht anschließend für neue Antwortmails bereit.' : 'Die Vorlage bleibt deaktiviert.';
      if (!await ask('Freigabe abschließen?', `${effect} Begonnene Antwortmails bleiben unverändert.`, 'Freigabe bestätigen')) return;
      await alter(item, 'publish', entry => Object.assign(entry, app.publish(entry, description.value.trim(), true, approval)));
      list(); note(lastStatus.problem ? 'Nur in dieser Sitzung freigegeben. Bitte sichern.' : 'Version freigegeben und gespeichert.');
    }, true));
  }
  function needsReview(b) { return b.due || b.interval || (b.review && b.review !== 'none'); }
  function due() {
    reset('Prüfbedarf', 'Prüfbedarf');
    let total = 0;
    for (const item of stock.data.items.filter(i => !i.archived)) {
      for (const [source, t] of [['Freigabe', app.latest(item)], ['Entwurf', item.draft]]) {
        if (!t) continue;
        for (const b of t.blocks.filter(needsReview)) {
          const state = b.due && b.due < today(0) ? 'Überfällig' : !b.checkedAt ? 'Offen' : !b.due ? 'Geprüft' : b.due <= today(30) ? 'Binnen 30 Tagen' : 'Aktuell';
          page.append(row(el('span', `${source} · ${state} · ${t.name} / ${b.label} · ${b.due || 'kein Termin'}`),
            action('Bearbeitung öffnen', () => openItem(item)))); total++;
        }
      }
    }
    if (!total) page.append(el('p', 'Keine prüfungsbedürftigen Bausteine im Vereinsbestand.'));
  }
  function activity() {
    reset('Aktivitätsverlauf', 'Aktivitätsverlauf');
    page.append(el('p', 'Letzte 200 Verwaltungsvorgänge · kein revisionssicheres Protokoll.'));
    for (const event of stock.data.events) {
      const item = find(event.itemId);
      page.append(el('p', `${time(event.at)} · ${events[event.type] ?? event.type} · ${item ? current(item).name : 'Vereinsbestand'}`));
    }
  }
  function help() {
    reset('Hilfe', 'Hilfe');
    for (const [title, body] of [
      ['Erste Schritte', 'Unter „Meine Vorlagen“ direkt Bearbeiten oder Testen wählen. Änderungen landen im Entwurf. Das Original bleibt erhalten.'],
      ['Vorauswahl', 'Im Editor „Vorauswahl“ öffnen, auf kleinen Bildschirmen unter „Weitere Aktionen“. Eigene Regeln gelten erst nach Prüfung und Freigabe.'],
      ['Bearbeiten', 'Kategorie und Textbaustein in der Struktur auswählen. Platzhalter über die Einfügehilfe einsetzen. Allgemeine Felder stehen überall zur Verfügung, Zusatzfelder nur im eigenen Baustein.'],
      ['Prüfen und freigeben', 'Mit fiktiven Angaben testen. Fehler korrigieren, besondere Prüfungen tatsächlich durchführen und bestätigen. Zur Prüfung vorlegen, Änderungen beschreiben und freigeben.'],
      ['Versionen', 'Unter Weitere Aktionen den Versionsverlauf öffnen. Eine ältere Fassung wird als Entwurf übernommen. Erst die Freigabe ändert die verwendete Version.'],
      ['Sichern', 'Der Browserspeicher ist geräte- und standortgebunden. Unter Datensicherung regelmäßig eine vollständige Datei herunterladen. Eine Wiederherstellung ersetzt den gesamten Bestand.'],
      ['Weitergeben', 'Unter Import und Export nur freigegebene Inhalte teilen. Dateien nur aus vertrauenswürdiger Quelle übernehmen. ' + privacy]
    ]) page.append(el('h3', title), el('p', body));
  }
  const files = app.filePages({ page, reset, stock, commit, list, edit, ask, action, row, el, check, input, download, backup, privacy, note });
  for (const [label, run] of [['Vorlagen', list], ['Prüfbedarf', due], ['Aktivitätsverlauf', activity], ['Archiv', () => list(true)], ['Import und Export', files.transfer], ['Datensicherung', files.backupPage], ['Hilfe', help]]) nav.append(action(label, run));
  function navigate(manage) {
    if (busy) return;
    root.hidden = !manage; generator.hidden = manage;
    $('open-generator').setAttribute('aria-pressed', String(!manage));
    $('open-management').setAttribute('aria-pressed', String(manage));
    if (manage && !page.children.length) list();
    if (!manage) stock.save();
    (manage ? page : $('template')).focus();
  }
  window.addEventListener('beforeunload', event => {
    if (stock.dirty() || busy || testDirty?.()) { event.preventDefault(); event.returnValue = true; }
  });
  await stock.connect(); updateCatalog();
  $('open-management').disabled = false;
  $('open-management').onclick = () => navigate(true);
  $('open-generator').onclick = () => navigate(false);
  window.addEventListener('focus', async () => {
    const safeToRefresh = () => !busy && root.hidden && !editor && !page.querySelector('input:not([type=search]),textarea,dialog');
    if (safeToRefresh() && await stock.refresh(safeToRefresh)) { updateCatalog(); page.replaceChildren(); }
  });
})(globalThis.HRE).catch(error => {
  document.getElementById('loading').hidden = false;
  document.getElementById('loading').textContent = `Vorlagenverwaltung nicht verfügbar: ${error.message}`;
});
