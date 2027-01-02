((app) => {
  const format = 'hre-templates';
  const mib = 1024 * 1024;
  const eventLabels = Object.freeze({ create: 'Erstellt', edit: 'Entwurf angelegt', copy: 'Dupliziert', submit: 'Zur Prüfung vorgelegt',
    return: 'Zur Überarbeitung zurückgegeben', publish: 'Freigegeben', archive: 'Archiviert', activate: 'Reaktiviert',
    restore: 'Version übernommen', 'restore-version': 'Version übernommen', discard: 'Entwurf verworfen', import: 'Importiert', backup: 'Bestand wiederhergestellt' });

  function check(valid, message) {
    if (!valid) throw Error(message);
  }

  function record(value, keys, label) {
    check(value && Object.getPrototypeOf(value) === Object.prototype &&
      Reflect.ownKeys(value).length === keys.length && keys.every(key => {
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        return descriptor?.enumerable && Object.hasOwn(descriptor, 'value');
      }), `${label}: Unbekannte oder fehlende Eigenschaften.`);
  }

  function array(value, label) {
    check(Array.isArray(value) && Object.keys(value).length === value.length, `${label}: Liste erwartet.`);
    for (let i = 0; i < value.length; i++) check(Object.hasOwn(value, i), `${label}: Lücke in der Liste.`);
  }

  function timestamp(value) {
    const pattern = /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-]\d\d:\d\d)$/;
    check(typeof value === 'string' && pattern.test(value) && !value.startsWith('0000') &&
      Number.isFinite(Date.parse(value)) && new Date(value.slice(0, 10)).toISOString().slice(0, 10) === value.slice(0, 10),
      'Ungültiger Zeitpunkt im Vereinsbestand.');
  }

  function validId(id) {
    return typeof id === 'string' && id.length <= 150 && /^[a-z][a-z0-9_-]*$/.test(id) &&
      !Object.hasOwn(Object.prototype, id) && id !== 'prototype';
  }

  function template(value, draft = false) {
    check([2, 3].includes(value?.schemaVersion), 'Nicht unterstütztes Vorlagenschema. Erwartet wird Schema 2 oder 3.');
    if (draft) return app.assertShape(value);
    const errors = app.validateTemplate(value);
    if (errors.length) throw Error(`Ungültige Vorlagenversion: ${errors[0]}`);
    // Eine spätere Wiedervorlage hebt eine frühere Freigabe nicht auf.
    check(value.blocks.every(block => !block.review || block.review === 'none' || block.checkedAt),
      'Prüfbestätigung in einer freigegebenen Vorlagenversion fehlt.');
  }

  function source(number, count) {
    check(number === null || (Number.isSafeInteger(number) && number > 0 && number <= count),
      'Die angegebene Wiederherstellungsquelle fehlt.');
  }

  function assertItem(item) {
    const linked = item && Object.hasOwn(item, 'originalId');
    record(item, ['id', 'archived', 'draft', 'status', 'versions', 'updatedAt', 'restoredFrom',
      ...(linked ? ['originalId'] : [])], 'Vereinsvorlage');
    if (linked) check(validId(item.originalId) && item.id !== item.originalId &&
      app.templates.some(t => t.id === item.originalId), 'Unbekanntes oder ungültiges Vorlagenoriginal.');
    check(validId(item.id) && typeof item.archived === 'boolean' && ['editing', 'review', 'returned'].includes(item.status),
      'Ungültige Vereinsvorlage oder ungültiger Prüfstatus.');
    timestamp(item.updatedAt);
    array(item.versions, 'Versionshistorie');
    if (item.draft === null) {
      check((item.versions.length || linked) && item.restoredFrom === null && item.status === 'editing',
        'Fehlender Vorlagenentwurf oder unvollständige Versionshistorie.');
    } else {
      template(item.draft, true);
      check(item.draft.id === item.id, 'Der Entwurf gehört nicht zu dieser Vereinsvorlage.');
      source(item.restoredFrom, item.versions.length);
    }
    item.versions.forEach((version, index) => {
      record(version, ['number', 'at', 'description', 'template', 'base', 'restoredFrom'], 'Vorlagenversion');
      check(version.number === index + 1 && version.base === (index || null),
        'Die Versionsfolge oder die Basisversion ist nicht konsistent.');
      timestamp(version.at);
      source(version.restoredFrom, index);
      check(typeof version.description === 'string' && version.description.trim() && version.description.length <= 2000,
        'Eine Änderungsbeschreibung fehlt oder überschreitet 2.000 Zeichen.');
      template(version.template);
      check(version.template.id === item.id && version.template.version === String(version.number),
        'Die Version gehört nicht zu dieser Vereinsvorlage oder hat eine falsche Versionsnummer.');
    });
  }

  function assertStock(data) {
    record(data, ['items', 'events'], 'Datensicherung');
    array(data.items, 'Vereinsvorlagen');
    array(data.events, 'Aktivitätsverlauf');
    check(data.events.length <= 200, 'Der Aktivitätsverlauf enthält mehr als 200 Ereignisse.');
    const ids = new Set(), originals = new Set();
    for (const item of data.items) {
      assertItem(item);
      if (item.originalId) {
        check(!originals.has(item.originalId), 'Doppelte Zuordnung zum Vorlagenoriginal.');
        originals.add(item.originalId);
      }
      check(!ids.has(item.id), 'Doppelte Vereinsvorlage in der Datensicherung.');
      ids.add(item.id);
    }
    for (const event of data.events) {
      record(event, ['at', 'type', 'itemId'], 'Ereignis');
      timestamp(event.at);
      check(typeof event.type === 'string' && Object.hasOwn(eventLabels, event.type) &&
        (event.itemId === '' || ids.has(event.itemId)), 'Ungültiges Ereignis oder unbekannte Vereinsvorlage.');
    }
  }

  function distribution(value, exporting) {
    template(value);
    if (!exporting) {
      check(!Object.hasOwn(value, 'note') && !value.blocks.some(block =>
        Object.hasOwn(block, 'note') || Object.hasOwn(block, 'reviewNote')),
      'Interne Notizen sind nur in vollständigen Datensicherungen zulässig.');
      return value;
    }
    const copy = { ...value, blocks: value.blocks.map(block => {
      const clean = { ...block };
      delete clean.note;
      delete clean.reviewNote;
      return clean;
    }) };
    delete copy.note;
    return copy;
  }

  function payload(kind, data, exporting) {
    if (kind === 'backup') {
      assertStock(data);
      return data;
    }
    if (kind === 'single') return distribution(data, exporting);
    check(kind === 'collection', 'Unbekannte Art der Vorlagendatei.');
    array(data, 'Vorlagenbestand');
    const ids = new Set();
    return data.map(value => {
      const entry = distribution(value, exporting);
      check(entry.active && !ids.has(entry.id), 'Inaktive oder doppelte Vorlage im freigegebenen Bestand.');
      ids.add(entry.id);
      return entry;
    });
  }

  function checkSize(bytes, kind) {
    const limit = kind === 'single' ? 5 : 50;
    check(bytes <= limit * mib, `Die Vorlagendatei überschreitet ${limit} MiB.`);
  }

  // Vor JSON.parse: Auch unterhalb des Bytelimits können Millionen leerer
  // Teilobjekte den Speicher erschöpfen. Trennzeichen in Texten zählen nicht.
  function checkComplexity(text) {
    let depth = 0, entries = 0, quoted = false;
    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      if (char === '"') quoted = !quoted;
      else if (quoted) {
        if (char === '\\') i++;
      } else if (char === '[' || char === '{') {
        depth++;
        entries++;
      } else if (char === ']' || char === '}') depth--;
      else if (char === ',') entries++;
      if (depth > 16 || entries > 4000000) throw Error('Die Vorlagendatei ist zu komplex.');
    }
  }

  // Nur Verweise auf fest mitgelieferte Erkennungsfassungen, niemals Code
  // oder überschreibbare Systemprofile. Auch Entwürfe und Archiv berücksichtigen.
  function bindings(kind, data) {
    const profiles = new Set();
    function include(t) {
      if (t?.schemaVersion === 3) profiles.add(t.assistance.profile);
    }
    if (kind === 'backup') {
      for (const item of data.items) {
        include(item.draft);
        for (const version of item.versions) include(version.template);
      }
    } else if (kind === 'collection') data.forEach(include);
    else include(data);
    return [...profiles].sort();
  }

  function exportFile(kind, data) {
    const content = payload(kind, data, true);
    const profiles = bindings(kind, content);
    const formatVersion = profiles.length ? 2 : 1;
    const text = JSON.stringify({ format, formatVersion, kind, data: content, ...(profiles.length && { profiles }) });
    checkSize(new TextEncoder().encode(text).length, kind);
    checkComplexity(text);
    return text;
  }

  function importFile(text) {
    check(typeof text === 'string', 'Bitte eine JSON-Datei auswählen.');
    checkSize(text.length);
    const bytes = new TextEncoder().encode(text).length;
    checkSize(bytes);
    checkComplexity(text);
    let file;
    try {
      file = JSON.parse(text);
    } catch {
      throw Error('Die Datei enthält kein gültiges JSON.');
    }
    const bound = file?.formatVersion === 2;
    record(file, ['format', 'formatVersion', 'kind', 'data', ...(bound ? ['profiles'] : [])], 'Vorlagendatei');
    check(file.format === format && (file.formatVersion === 1 || bound),
      'Unbekanntes Dateiformat oder nicht unterstützte Formatversion.');
    checkSize(bytes, file.kind);
    // Alte Einzelvorlagen dürfen nur zur Bearbeitung geladen werden, nie als Freigabe.
    if (!bound && file.kind === 'single' && file.data?.schemaVersion === 1) {
      return { kind: 'single', data: app.migrateTemplate(file.data) };
    }
    const data = payload(file.kind, file.data, false);
    const profiles = bindings(file.kind, data);
    check(bound === Boolean(profiles.length) && (!bound || (Array.isArray(file.profiles) &&
      file.profiles.length === profiles.length && profiles.every((id, i) => file.profiles[i] === id))),
    'Die Profilbindung der Datei stimmt nicht mit den Vorlagen überein.');
    return { kind: file.kind, data };
  }

  // Auch eine direkte Bestandsübernahme muss vor der ersten Änderung den
  // gesamten Verteilungsbestand einschließlich der Prüfbestätigungen prüfen.
  const checkedCollection = data => payload('collection', data, false);
  Object.assign(app, { exportFile, importFile, assertStock, checkedCollection, eventLabels });
})(globalThis.HRE);
