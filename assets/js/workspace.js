((app) => {
  const latest = item => item?.versions.at(-1)?.template;
  const catalog = data => data.items.filter(item => !item.archived && latest(item)?.active).map(latest);
  // Nur eine explizite Zuordnung im Bestand verbindet eine Bearbeitung mit dem Original.
  function templateRows(data, originals) {
    const linked = new Map(data.items.filter(i => i.originalId).map(i => [i.originalId, i]));
    const known = new Set(originals.map(t => t.id));
    function row(item, original) {
      const released = latest(item);
      const active = released ?? original;
      return { item, original, released, current: item?.draft ?? active,
        key: original ? `:system:${original.id}` : item.id,
        available: !item?.archived && active?.active ? active : null };
    }
    return [...data.items.filter(i => !known.has(i.originalId)).map(i => row(i)),
      ...originals.map(t => row(linked.get(t.id), t))];
  }
  function originalDraft(original, id) {
    const editable = original.preselection ? app.assist.enable(original) : original;
    return { ...app.createItem(editable, id), originalId: original.id };
  }
  const now = () => new Date().toISOString();
  const nextId = () => 'v_' + crypto.getRandomValues(new Uint32Array(4)).join('_');
  function record(data, type, itemId = '') {
    data.events.unshift({ at: now(), type, itemId });
    data.events.length = Math.min(200, data.events.length);
  }

  // A single optimistic revision covers the entire stock, including its event list.
  // Drafts stay editable during writes. Structural actions commit a separate snapshot.
  function workspace(report, confirmMigration) {
    let data = { items: [], events: [] }, revision = null, store, problem = '', timer;
    let generation = 0, saved = 0, pending = Promise.resolve(), conflict = false;
    const dirty = () => generation !== saved;
    function status(message) { report({ message, problem, conflict, dirty: dirty() }); }
    function failed(error) {
      conflict = error?.code === 'conflict' && Boolean(store);
      problem = conflict ? 'Der Bestand wurde in einem anderen Fenster geändert.' :
        error instanceof DOMException ? 'Bitte Browserberechtigungen und freien Speicherplatz prüfen.' :
        error?.message || 'Der Browserspeicher ist nicht verfügbar.';
      status('Nicht gespeichert');
    }
    function enqueue(work) {
      clearTimeout(timer);
      const task = pending.then(work);
      // Reject the caller, but keep the queue usable after a failed transaction.
      pending = task.catch(() => {});
      return task;
    }
    function loaded(snapshot) {
      app.assertStock(snapshot.data);
      data = snapshot.data;
      revision = snapshot.revision;
      saved = ++generation;
      conflict = false;
      problem = '';
      status('Lokaler Bestand geladen');
    }
    async function connect(reload = false) {
      try {
        store?.close();
        store = undefined;
        store = await app.openStore(confirmMigration);
        const snapshot = await store.read();
        if (reload || (!dirty() && revision === null)) return loaded(snapshot);
        // Eine reine Sitzung darf beim Wiederverbinden nur einen leeren Erstbestand ersetzen.
        const initial = revision === null && snapshot.revision === 0 &&
          !snapshot.data.items.length && !snapshot.data.events.length;
        if (snapshot.revision !== revision && !initial) {
          return failed({ code: 'conflict' });
        }
        revision = snapshot.revision;
        conflict = false;
        problem = '';
        await flush();
      } catch (error) { failed(error); }
    }
    function changed() {
      generation++;
      clearTimeout(timer);
      status('Ungespeicherte Änderungen');
      if (!problem) timer = setTimeout(save, 600);
    }
    function save() { return enqueue(flush); }
    async function flush() {
      if (problem || !dirty()) return;
      const writing = generation;
      status('Wird gespeichert …');
      try {
        revision = await store.write(revision, structuredClone(data));
        saved = writing;
        status(dirty() ? 'Ungespeicherte Änderungen' : 'Entwurf gespeichert');
      } catch (error) { failed(error); }
    }
    async function commit(change) {
      await flush();
      if (conflict) throw Error('Bitte zuerst den Speicherkonflikt lösen.');
      const next = structuredClone(data);
      change(next);
      app.assertStock(next);
      if (!problem) {
        status('Wird gespeichert …');
        try { revision = await store.write(revision, next); }
        catch (error) { failed(error); throw Error('Aktion nicht abgeschlossen. Bitte Speicher prüfen.'); }
      }
      data = next;
      generation++;
      if (!problem) saved = generation;
      status(problem ? 'Nur für diese Sitzung' : 'Gespeichert');
    }
    async function fork(id) {
      const draft = data.items.find(item => item.id === id)?.draft;
      if (!draft || !conflict) throw Error('Kein Entwurf zum Übernehmen.');
      const snapshot = await store.read();
      const item = app.createItem(draft, nextId());
      const copyName = `${draft.name} – Kopie`;
      if (copyName.length <= 150) item.draft.name = copyName;
      snapshot.data.items.push(item);
      record(snapshot.data, 'copy', item.id);
      app.assertStock(snapshot.data);
      snapshot.revision = await store.write(snapshot.revision, snapshot.data);
      loaded(snapshot);
      return item.id;
    }
    async function refresh(stillRelevant) {
      if (problem || dirty() || !store) return false;
      const previous = generation;
      try {
        const snapshot = await store.read();
        if (!stillRelevant() || generation !== previous || snapshot.revision === revision) return false;
        loaded(snapshot);
        return true;
      } catch (error) { failed(error); return false; }
    }
    return {
      get data() { return data; }, dirty, save, changed,
      connect: reload => enqueue(() => connect(reload)),
      commit: change => enqueue(() => commit(change)),
      fork: id => enqueue(() => fork(id)),
      refresh: stillRelevant => dirty() ? Promise.resolve(false) : enqueue(() => refresh(stillRelevant))
    };
  }
  Object.assign(app, { workspace, latest, catalog, record, nextId, templateRows, originalDraft });
})(globalThis.HRE);
