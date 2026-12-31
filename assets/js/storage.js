((app) => {
  const name = 'hre-verein';
  const generation = 2;
  const storeName = 'stock';
  const key = 'current';

  function unpack(record) {
    if (!record || Object.keys(record).length !== 2 || !Number.isSafeInteger(record.revision) ||
        record.revision < 0 || typeof record.backup !== 'string') {
      throw Error('Der gespeicherte Vereinsbestand ist beschädigt.');
    }
    const { kind, data } = app.importFile(record.backup);
    if (kind !== 'backup') throw Error('Der gespeicherte Vereinsbestand hat ein falsches Format.');
    return { revision: record.revision, data };
  }

  const matches = (actual, expected) => actual?.revision === expected.revision && actual.backup === expected.backup;

  // Auch beim Generationswechsel erst nach Rückleseprüfung festschreiben.
  function replace(store, record, abort) {
    store.put(record, key);
    const verify = store.get(key);
    verify.onsuccess = () => {
      if (!matches(verify.result, record)) {
        abort(Error('Schreibprüfung fehlgeschlagen. Der bisherige Bestand bleibt erhalten.'));
      }
    };
  }

  // Ein Schreibfehler kann die Transaktion bereits abgebrochen haben.
  function cancel(tx) {
    try { tx.abort(); }
    catch (error) { if (error.name !== 'InvalidStateError') throw error; }
  }

  function connect(migration) {
    return new Promise((resolve, reject) => {
      if (!globalThis.indexedDB) throw Error('Der Browserspeicher ist nicht verfügbar.');
      // Ohne Versionsvorgabe lesen: vor der Bestätigung keine alten Verbindungen verdrängen.
      const request = migration ? indexedDB.open(name, generation) : indexedDB.open(name);
      let failure;
      function abort(error) {
        failure = error;
        cancel(request.transaction);
      }
      request.onblocked = () => {
        failure = Error('Eine andere Sitzung blockiert den Browserspeicher. Bitte andere Fenster schließen und erneut versuchen.');
        reject(failure);
      };
      request.onerror = () => reject(failure || request.error);
      request.onupgradeneeded = ({ oldVersion }) => {
        // Ein blockierter Öffnungsauftrag kann später doch noch anlaufen.
        if (failure) return request.transaction.abort();
        try {
          if (!migration && oldVersion === 0) {
            const store = request.result.createObjectStore(storeName);
            store.add({ revision: 0, backup: app.exportFile('backup', { items: [], events: [] }) }, key);
            return;
          }
          if (!migration || oldVersion !== 1) throw Error('Der Browserspeicher hat sich geändert. Bitte erneut versuchen.');
          const store = request.transaction.objectStore(storeName);
          const read = store.get(key);
          read.onsuccess = () => {
            try {
              if (!matches(read.result, migration.source) || Object.keys(read.result).length !== 2) {
                throw Error('Der Vereinsbestand hat sich geändert. Bitte die Sicherung und Umstellung wiederholen.');
              }
              replace(store, migration.target, abort);
            } catch (error) { abort(error); }
          };
        } catch (error) { abort(error); }
      };
      request.onsuccess = () => {
        const db = request.result;
        if (failure) return db.close();
        if (db.version > generation) {
          db.close();
          return reject(Error('Dieser Vereinsbestand benötigt eine neuere Anwendung.'));
        }
        db.onversionchange = () => db.close();
        resolve(db);
      };
    });
  }

  // Lesen, Revisionsvergleich und Ersetzen bleiben in derselben IndexedDB-Transaktion.
  function transact(db, mode, action) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      let result, failure;
      function abort(error) {
        failure = error;
        cancel(tx);
      }
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(failure || tx.error || Error('Speichervorgang abgebrochen.'));
      const store = tx.objectStore(storeName);
      const request = store.get(key);
      request.onsuccess = () => {
        try { result = action(request.result, store, abort); }
        catch (error) { abort(error); }
      };
    });
  }

  async function upgrade(db, confirmMigration) {
    let source;
    try { source = await transact(db, 'readonly', record => record); }
    finally { db.close(); }
    const { revision, data } = unpack(source);
    const target = { revision, backup: app.exportFile('backup', data) };
    if (JSON.stringify(unpack(target).data) !== JSON.stringify(data)) {
      throw Error('Der Vereinsbestand konnte nicht vollständig übernommen werden.');
    }
    if ((data.items.length || data.events.length) && await confirmMigration?.(data) !== true) {
      throw Error('Umstellung nicht bestätigt. Der bisherige Vereinsbestand bleibt erhalten.');
    }
    // Keine offene Transaktion während Download und Rückfrage. Erst der exklusive
    // Versionswechsel sperrt auch künftige Öffnungsversuche alter Anwendungen (v1).
    return connect({ source, target });
  }

  async function openStore(confirmMigration) {
    let db = await connect();
    if (db.version === 1) db = await upgrade(db, confirmMigration);
    return {
      read: () => transact(db, 'readonly', unpack),
      async write(expectedRevision, data) {
        // Unveränderliche Momentaufnahme vor dem ersten asynchronen Schritt.
        const backup = app.exportFile('backup', data);
        return transact(db, 'readwrite', (current, store, abort) => {
          const { revision } = unpack(current);
          if (revision !== expectedRevision) {
            throw Object.assign(Error('Der Vereinsbestand wurde inzwischen geändert.'), { code: 'conflict' });
          }
          if (!Number.isSafeInteger(revision + 1)) throw Error('Revisionsgrenze erreicht.');
          replace(store, { revision: revision + 1, backup }, abort);
          return revision + 1;
        });
      },
      close: () => db.close()
    };
  }

  Object.assign(app, { openStore });
})(globalThis.HRE);
