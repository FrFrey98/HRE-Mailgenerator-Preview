((app) => {
  const storeName = 'stock';
  const key = 'current';

  function connect() {
    return new Promise((resolve, reject) => {
      if (!globalThis.indexedDB) throw Error('Der Browserspeicher ist nicht verfügbar.');
      const request = indexedDB.open('hre-verein', 1);
      let blocked = false;
      request.onblocked = () => {
        blocked = true;
        reject(Error('Eine andere Sitzung blockiert den Browserspeicher.'));
      };
      request.onerror = () => reject(request.error);
      request.onupgradeneeded = () => {
        if (blocked) return request.transaction.abort();
        const store = request.result.createObjectStore(storeName);
        store.add({ revision: 0, backup: app.exportFile('backup', { items: [], events: [] }) }, key);
      };
      request.onsuccess = () => {
        const db = request.result;
        if (blocked) return db.close();
        db.onversionchange = () => db.close();
        resolve(db);
      };
    });
  }

  function unpack(record) {
    if (!record || Object.keys(record).length !== 2 || !Number.isSafeInteger(record.revision) ||
        record.revision < 0 || typeof record.backup !== 'string') {
      throw Error('Der gespeicherte Vereinsbestand ist beschädigt.');
    }
    const { kind, data } = app.importFile(record.backup);
    if (kind !== 'backup') throw Error('Der gespeicherte Vereinsbestand hat ein falsches Format.');
    return { revision: record.revision, data };
  }

  async function openStore() {
    const db = await connect();

    // Lesen, Revisionsvergleich und Ersetzen bleiben in derselben IndexedDB-Transaktion.
    function transact(mode, update) {
      return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        let result, failure;
        tx.oncomplete = () => resolve(result);
        tx.onabort = () => reject(failure || tx.error || Error('Speichervorgang abgebrochen.'));
        const store = tx.objectStore(storeName);
        const request = store.get(key);
        request.onsuccess = () => {
          try {
            // Auch vor dem Schreiben niemals einen unlesbaren Stand überschreiben.
            result = update(unpack(request.result), store);
            // Auch die Rückleseprüfung bleibt in derselben Transaktion: bei
            // Abweichung die bisherige Fassung erhalten, nicht erst danach melden.
            if (mode === 'readwrite') {
              const expected = result;
              const verify = store.get(key);
              verify.onsuccess = () => {
                if (verify.result?.revision !== expected.revision || verify.result?.backup !== expected.backup) {
                  failure = Error('Schreibprüfung fehlgeschlagen. Der bisherige Bestand bleibt erhalten.');
                  tx.abort();
                }
              };
              result = expected.revision;
            }
          } catch (error) {
            failure = error;
            // Nach einem bereits ausgelösten Abbruch ist kein zweites abort() möglich.
            try { tx.abort(); } catch (abortError) {
              if (abortError.name !== 'InvalidStateError') reject(abortError);
            }
          }
        };
      });
    }

    return {
      read: () => transact('readonly', current => current),
      async write(expectedRevision, data) {
        // Unveränderliche Momentaufnahme vor dem ersten asynchronen Schritt.
        const backup = app.exportFile('backup', data);
        return transact('readwrite', ({ revision }, store) => {
          if (revision !== expectedRevision) {
            throw Object.assign(Error('Der Vereinsbestand wurde inzwischen geändert.'), { code: 'conflict' });
          }
          if (!Number.isSafeInteger(revision + 1)) throw Error('Revisionsgrenze erreicht.');
          const record = { revision: revision + 1, backup };
          store.put(record, key);
          return record;
        });
      },
      close: () => db.close()
    };
  }

  Object.assign(app, { openStore });
})(globalThis.HRE);
