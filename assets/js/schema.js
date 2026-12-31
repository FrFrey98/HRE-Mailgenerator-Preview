((app) => {
  const validateLegacy = app.validateTemplate;
  const present = value => Boolean(value?.trim());
  const id = value => typeof value === 'string' && value.length <= 150 &&
    /^[a-z][a-z0-9_-]*$/.test(value) && !Object.hasOwn(Object.prototype, value) && value !== 'prototype';
  const reference = value => value === '' || id(value);
  const string = limit => value => typeof value === 'string' && value.length <= limit;
  const label = string(150), note = string(5000), text = string(20000);
  const bool = value => typeof value === 'boolean';
  const number = value => Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER;
  const choice = (...choices) => value => choices.includes(value);
  const list = max => value => Array.isArray(value) && value.length <= max &&
    Reflect.ownKeys(value).length === value.length + 1 &&
    Object.keys(value).every((key, index) => key === String(index)) && Object.keys(value).length === value.length;
  const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const date = value => typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) &&
    !value.startsWith('0000') && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  const instant = value => typeof value === 'string' && value.length <= 35 && date(value.slice(0, 10)) &&
    /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-]\d\d:\d\d)$/.test(value) && Number.isFinite(Date.parse(value));

  function fail(message, target = 'general') {
    throw Object.assign(new Error(message), { target });
  }

  // Only JSON data of known shape may reach the editor, even for unfinished drafts.
  function record(value, kind, required, optional = {}, target = 'general') {
    if (!value || typeof value !== 'object' || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) {
      fail(`${kind}: Objekt erwartet.`, target);
    }
    for (const key of Object.keys(required)) {
      if (!Object.hasOwn(value, key)) fail(`${kind}: Angabe „${key}“ fehlt.`, target);
    }
    for (const key of Reflect.ownKeys(value)) {
      const test = Object.hasOwn(required, key) ? required[key] : Object.hasOwn(optional, key) && optional[key];
      if (!test) fail(`${kind}: Unbekannte Eigenschaft.`, target);
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor.enumerable || !test(descriptor.value)) {
        fail(`${kind}: „${key}“ hat ein ungültiges Format oder überschreitet die zulässige Grenze.`, target);
      }
    }
  }

  function checkShape(t, legacy) {
    const assisted = t?.schemaVersion === 3;
    const version = legacy ? 1 : assisted ? 3 : 2;
    if (t?.schemaVersion !== version) fail('Unbekanntes Vorlagenschema. Erwartet wird Schema 2 oder 3.');
    if (assisted && Object.hasOwn(t, 'preselection')) fail('Schema 3: Festes Vorauswahlpaket entfernen und nur die Assistenz verwenden.');
    record(t, 'Vorlage', {
      schemaVersion: choice(version), id, name: label, version: label, active: bool, language: choice('de', 'en'),
      introduction: text, closing: text, categories: list(100), blocks: list(500), variables: list(250),
      ...(assisted && { assistance: object })
    }, legacy ? {} : { note, conditions: list(250), custom: object,
      ...(!assisted && { preselection: value => typeof value === 'string' && /^[a-z][a-z0-9-]{0,63}@[1-9]\d{0,5}$/.test(value) }) });
    if (t.custom) record(t.custom, 'Individuelle Rückfragen', {}, {
      enabled: bool, label, placeholder: note, required: bool, alone: bool, position: reference
    });
    const ids = new Set();
    function register(item, kind, required, optional) {
      const target = id(item?.id) ? item.id : 'general';
      record(item, kind, { id, label, ...required }, optional, target);
      if (ids.has(item.id)) fail(`${kind}: Doppelte ID „${item.id}“.`, target);
      ids.add(item.id);
    }
    let fields = 0, conditions = 0, links = 0;
    function checkFields(items) {
      fields += items.length;
      if (fields > 250) fail('Höchstens 250 Felder pro Vorlage zulässig.');
      for (const f of items) {
        register(f, 'Feld', {
          type: legacy ? choice('text', 'duration') : choice('text', 'textarea', 'integer', 'decimal', 'duration', 'date', 'select', 'multi', 'boolean', ...(assisted ? ['period'] : [])),
          required: bool
        }, { min: number, max: number, placeholder: note, ...(!legacy && {
          help: note, fallback: note, prefix: note, suffix: note, ranges: bool, decimals: bool,
          options: list(100), join: choice('and', 'comma', 'lines'), when: object
        }) });
        if (f.when) record(f.when, 'Feldbedingung', { field: reference, op: choice('empty', 'filled', 'is') }, { value: label }, f.id);
        const options = new Set();
        for (const option of f.options ?? []) {
          record(option, 'Auswahloption', { id, label, output: note, active: bool }, {}, f.id);
          if (options.has(option.id)) fail('Doppelte ID bei den Auswahloptionen.', f.id);
          options.add(option.id);
        }
      }
    }
    function checkConditions(owner) {
      const seen = new Set();
      for (const c of owner.conditions ?? []) {
        const target = owner === t ? 'general' : owner.id;
        if (++conditions > 1000) fail('Höchstens 1.000 bedingte Abschnitte pro Vorlage zulässig.', target);
        record(c, 'Textbedingung', { id, field: reference, op: choice('empty', 'filled', 'is', 'singular'), text }, { value: label, one: text }, target);
        if (seen.has(c.id)) fail('Doppelte ID bei den Textbedingungen.', target);
        seen.add(c.id);
      }
    }
    checkFields(t.variables);
    checkConditions(t);
    for (const c of t.categories) register(c, 'Kategorie', { order: number }, {
      exclusiveGroup: id, ...(!legacy && { min: number, max: number })
    });
    for (const b of t.blocks) {
      register(b, 'Textbaustein', { order: number, categoryId: reference, active: bool, text }, {
        fields: list(250), ...(assisted && { reviewOnly: bool }), ...(!legacy && {
          conditions: list(250), requires: list(500), excludes: list(500), note,
          review: choice('none', 'technical', 'legal', 'both'), reviewNote: note,
          checkedAt: value => value === '' || instant(value), due: value => value === '' || date(value), interval: number
        })
      });
      checkFields(b.fields ?? []);
      checkConditions(b);
      for (const refs of [b.requires ?? [], b.excludes ?? []]) {
        links += refs.length;
        if (links > 10000 || !refs.every(id)) fail('Ungültige Verweise oder mehr als 10.000 Bausteinregeln.', b.id);
      }
    }
    if (assisted) {
      if (!app.assist?.assertAssistance) fail('Schema 3: Modul zur Prüfung der Vorauswahl fehlt. Bitte vollständige Anwendung öffnen.');
      app.assist.assertAssistance(t, { record, id, label, bool, list, object, string, choice, fail });
    }
  }

  // A short JSON string can otherwise expand to gigabytes via repeated section markers
  // and option outputs. Bound template-controlled work before even a draft is previewed.
  function checkExpansion(t) {
    const sizes = new Map();
    let remaining = 5 * 1024 * 1024;
    for (const f of [...t.variables, ...t.blocks.flatMap(b => b.fields ?? [])]) {
      const options = (f.options ?? []).filter(o => o.active).map(o => (o.output || o.label).length + 5);
      const value = f.type === 'multi' ? options.reduce((sum, n) => sum + n, 0) :
        f.type === 'select' ? Math.max(0, ...options) : Math.max(10, Math.min(20000, f.min ?? 0));
      sizes.set(f.id, Math.max(f.fallback?.length ?? 0, value + (f.prefix?.length ?? 0) + (f.suffix?.length ?? 0)));
    }
    function measure(source, sections) {
      let size = source.length;
      for (const [, field, section] of source.matchAll(/\{\{([a-z][a-z0-9_-]*)\}\}|\[\[([a-z][a-z0-9_-]*)\]\]/g)) {
        size += field ? sizes.get(field) ?? 0 : sections?.get(section) ?? 0;
      }
      return size;
    }
    for (const owner of [t, ...t.blocks]) {
      const sections = new Map();
      for (const c of owner.conditions ?? []) {
        const size = Math.max(measure(c.text), measure(c.one ?? ''));
        sections.set(c.id, size);
        remaining -= size;
      }
      remaining -= owner === t ? measure(t.introduction, sections) + measure(t.closing, sections) : measure(owner.text, sections);
      if (remaining < 0) fail('Die Vorlage ist nach dem Einsetzen der Abschnitte und Feldtexte zu groß. Bitte kürzen.', owner === t ? 'general' : owner.id);
    }
  }

  function assertShape(t) {
    checkShape(t, false);
    checkExpansion(t);
  }

  function migrateTemplate(t) {
    const legacy = t?.schemaVersion === 1;
    checkShape(t, legacy);
    if (legacy) {
      const errors = validateLegacy(t);
      if (errors.length) fail(errors[0]);
    }
    checkExpansion(t);
    const copy = JSON.parse(JSON.stringify(t));
    if (legacy) {
      copy.schemaVersion = 2;
      copy.custom = { enabled: true, label: 'Individuelle Rückfragen', placeholder: '', required: false, alone: true, position: 'end' };
      for (const b of copy.blocks) {
        if (['sachkunde_nrw', 'sachkunde_niedersachsen'].includes(b.id)) b.review = 'both';
      }
    }
    return copy;
  }

  function inspectFields(t, error, warn) {
    const common = new Map(t.variables.map(f => [f.id, f]));
    const all = [...t.variables, ...t.blocks.flatMap(b => b.fields ?? [])];
    const used = new Set(), labels = new Set();
    const numeric = f => ['integer', 'decimal', 'duration'].includes(f.type);
    const markers = /\{\{|\}\}|\[\[|\]\]/;
    function checkCondition(c, scope, target) {
      const control = scope.get(c.field);
      if (!control) return error(target, 'Steuerndes Feld fehlt oder liegt außerhalb des erlaubten Bereichs.');
      used.add(control.id);
      if (c.op === 'is') {
        const valid = control.type === 'boolean' ? ['yes', 'no'].includes(c.value) :
          ['select', 'multi'].includes(control.type) && control.options?.some(o => o.active && o.id === c.value);
        if (!valid) error(target, 'Für den Vergleich eine aktive Auswahloption oder einen Ja/Nein-Wert festlegen.');
      }
      if (c.op === 'singular' && (!numeric(control) || !present(c.one))) {
        error(target, 'Für die Einzahl ein Zahlen- oder Stundenfeld und beide Textvarianten angeben.');
      }
    }
    function checkField(f, scope) {
      const { min, max, type } = f;
      const name = f.label.trim().toLowerCase();
      if (!name) error(f.id, 'Feldbezeichnung ergänzen.');
      else if (labels.has(name)) warn(f.id, `„${f.label}“ wird mehrfach verwendet. Gemeinsames Feld prüfen.`);
      labels.add(name);
      if (min > max || (type === 'integer' && [min, max].some(n => n !== undefined && !Number.isInteger(n)))) {
        error(f.id, 'Unter- und Obergrenze passend zum Feldtyp und in aufsteigender Reihenfolge angeben.');
      }
      if (['text', 'textarea', 'multi'].includes(type)) {
        const limit = type === 'multi' ? (f.options ?? []).filter(o => o.active).length : 20000;
        if ([min, max].some(n => n !== undefined && (!Number.isInteger(n) || n < 0)) || min > limit || max === 0) {
          error(f.id, 'Grenzen für Länge oder Anzahl als erreichbare ganze Zahlen angeben.');
        }
      } else if (!numeric(f) && (min !== undefined || max !== undefined)) {
        error(f.id, 'Für diesen Feldtyp sind keine Zahlengrenzen vorgesehen.');
      }
      if (type === 'duration') {
        const scale = f.decimals === false ? 1 : 100;
        if (!(min >= 0 && max <= 24 && Math.ceil(min * scale - 1e-10) <= Math.floor(max * scale + 1e-10))) {
          error(f.id, 'Beide Stundengrenzen zwischen 0 und 24 mit mindestens einem möglichen Wert angeben.');
        }
      }
      if (['select', 'multi'].includes(type) && !f.options?.some(o => o.active)) error(f.id, 'Mindestens eine Auswahloption aktivieren.');
      for (const o of f.options ?? []) {
        if (!present(o.label)) error(f.id, 'Bezeichnung der Auswahloption ergänzen.');
        if (markers.test(present(o.output) ? o.output : o.label)) error(f.id, 'Auswahloptionen dürfen keine Platzhalter enthalten.');
      }
      if ([f.fallback, f.prefix, f.suffix].some(s => markers.test(s ?? ''))) error(f.id, 'Platzhalter in Ersatztext, Präfix oder Suffix entfernen.');
      if (f.when) {
        checkCondition(f.when, scope, f.id);
        const path = new Set();
        for (let current = f; current?.when; current = scope.get(current.when.field)) {
          if (path.has(current.id)) { error(f.id, 'Kreis in den Feldbedingungen auflösen.'); break; }
          path.add(current.id);
        }
      }
    }
    function inspectOwner(owner, fields, parts) {
      const scope = new Map(common);
      for (const f of fields) scope.set(f.id, f);
      for (const f of fields) checkField(f, scope);
      const conditions = new Map((owner.conditions ?? []).map(c => [c.id, c]));
      const referenced = new Map();
      function checkText(source, target, condition) {
        if (!present(source)) return error(target, 'Text ergänzen.');
        const rest = source.replace(/\{\{([a-z][a-z0-9_-]*)\}\}|\[\[([a-z][a-z0-9_-]*)\]\]/g, (_, key, section) => {
          if (section) {
            if (condition) error(target, 'Bedingte Abschnitte dürfen nicht verschachtelt werden.');
            else if (!conditions.has(section)) error(target, 'Unbekannten bedingten Abschnitt ersetzen.');
            else referenced.set(section, target);
          } else {
            const f = scope.get(key);
            if (!f) error(target, `Unbekannter Platzhalter: ${key}. Bitte ersetzen.`);
            else {
              used.add(key);
              const guarded = condition?.field === key && ['filled', 'is'].includes(condition.op);
              if (!f.required && !present(f.fallback) && !guarded) {
                error(target, `„${f.label}“: Pflichtangabe, Ersatztext oder passende Textbedingung vorsehen.`);
              }
            }
          }
          return ' ';
        });
        if (markers.test(rest) || /\{{3}|\}{3}|\[{3}|\]{3}/.test(source)) error(target, 'Klammern der Platzhalter und Textbedingungen korrigieren.');
        const invalid = app.validateText(rest);
        if (invalid && present(rest)) error(target, invalid);
      }
      for (const [target, source] of parts) checkText(source, target);
      for (const c of conditions.values()) {
        const target = referenced.get(c.id) ?? (owner === t ? 'general' : owner.id);
        if (!referenced.has(c.id)) error(target, 'Unbenutzte Textbedingung einfügen oder entfernen.');
        checkCondition(c, scope, target);
        checkText(c.text, target, c);
        if (c.op === 'singular' && c.one !== undefined) checkText(c.one, target, c);
      }
    }
    inspectOwner(t, t.variables, [['introduction', t.introduction], ['closing', t.closing]]);
    for (const b of t.blocks) inspectOwner(b, b.fields ?? [], [[b.id, b.text]]);
    for (const f of all) if (!used.has(f.id)) warn(f.id, `„${f.label}“ wird nicht verwendet. Platzhalter oder Bedingung ergänzen.`);
  }

  // Find a valid selection containing each active block. Only branch for unmet minima;
  // dependencies are forced, exclusions symmetric. Never treat budget exhaustion as success.
  function checkFeasibility(groups, active, error) {
    const forbidden = new Map(active.map(b => [b.id, new Set(b.excludes)]));
    const blocks = new Map(active.map(b => [b.id, b]));
    for (const b of active) for (const other of b.excludes ?? []) forbidden.get(other)?.add(b.id);
    // A minimum that can be met entirely with unconstrained members needs no search.
    const linked = new Set(active.flatMap(b => [...(b.requires ?? []), ...(b.excludes ?? [])]));
    const independent = b => !linked.has(b.id) && !b.requires?.length && !b.excludes?.length;
    const required = [...groups.values()].filter(g => g.min > 0 && g.members.filter(independent).length < g.min);
    const proven = new Set();
    let budget = 1000000;
    function include(selected, counts, root) {
      const queue = [root];
      while (queue.length) {
        if (--budget < 0) return false;
        const b = queue.pop();
        if (selected.has(b.id)) continue;
        const count = (counts.get(b.categoryId) ?? 0) + 1;
        if (count > groups.get(b.categoryId).max) return false;
        for (const other of forbidden.get(b.id)) if (--budget < 0 || selected.has(other)) return false;
        selected.add(b.id);
        counts.set(b.categoryId, count);
        for (const ref of b.requires ?? []) queue.push(blocks.get(ref));
      }
      return true;
    }
    function complete(selected, counts, index = 0, start = 0) {
      while (index < required.length) {
        const g = required[index];
        const missing = g.min - (counts.get(g.id) ?? 0);
        if (missing > 0) {
          for (let i = start; i <= g.members.length - missing; i++) {
            if (--budget < 0) return false;
            const b = g.members[i];
            if (selected.has(b.id)) continue;
            budget -= selected.size + counts.size;
            const next = new Set(selected), totals = new Map(counts);
            if (include(next, totals, b) && complete(next, totals, index, i + 1)) return true;
          }
          return false;
        }
        index++;
        start = 0;
      }
      for (const key of selected) proven.add(key);
      return true;
    }
    for (const b of active) {
      if (proven.has(b.id)) continue;
      const selected = new Set(), counts = new Map();
      if (!include(selected, counts, b) || !complete(selected, counts)) {
        if (budget < 0) return error(b.id, 'Auswahlregeln zu komplex für eine sichere Prüfung. Bitte vereinfachen.');
        error(b.id, `„${b.label}“ ist nicht auswählbar. Abhängigkeiten, Ausschlüsse und Kategoriegrenzen prüfen.`);
      }
    }
  }

  function inspectSelection(t, error) {
    let valid = true;
    function reject(target, message) { valid = false; error(target, message); }
    const groups = new Map(), exclusive = new Set();
    for (const c of t.categories) {
      if (!present(c.label)) reject(c.id, 'Kategorie bezeichnen.');
      if (['start', 'end'].includes(c.id)) reject(c.id, 'Kategorie-ID ist für die Position individueller Rückfragen reserviert.');
      if (c.exclusiveGroup) {
        if (exclusive.has(c.exclusiveGroup)) reject(c.id, 'Eine eigene Ausschlussgruppe je Kategorie verwenden.');
        exclusive.add(c.exclusiveGroup);
      }
      const min = c.min ?? 0, max = c.max ?? (c.exclusiveGroup ? 1 : 500);
      if (![min, max].every(Number.isInteger) || min < 0 || min > max || max > 500 || (c.exclusiveGroup && max > 1)) {
        reject(c.id, 'Mindest- und Höchstzahl an die Auswahlregel anpassen.');
      }
      groups.set(c.id, { id: c.id, min, max, members: [] });
    }
    const custom = t.custom ?? {};
    if (custom.enabled !== false && !present(custom.label ?? 'Individuelle Rückfragen')) reject('general', 'Individuelle Rückfragen bezeichnen.');
    if (custom.enabled === false && custom.required) reject('general', 'Pflicht für deaktivierte individuelle Rückfragen aufheben.');
    if (!['start', 'end'].includes(custom.position ?? 'end') && !groups.has(custom.position)) reject('general', 'Position der individuellen Rückfragen neu festlegen.');
    const active = t.blocks.filter(b => b.active);
    if (!active.length && (custom.enabled === false || custom.alone === false)) reject('general', 'Textbaustein aktivieren oder individuelle Rückfragen allein zulassen.');
    const blocks = new Map(t.blocks.map(b => [b.id, b]));
    for (const b of t.blocks) {
      if (!present(b.label)) reject(b.id, 'Textbaustein bezeichnen.');
      if (['general', 'introduction', 'closing'].includes(b.id)) reject(b.id, 'Baustein-ID ist für einen Vorlagenabschnitt reserviert.');
      if (!groups.has(b.categoryId)) reject(b.id, 'Gültige Kategorie zuweisen.');
      else if (b.active) groups.get(b.categoryId).members.push(b);
      const seen = new Set();
      for (const key of [...(b.requires ?? []), ...(b.excludes ?? [])]) {
        if (key === b.id || !blocks.has(key) || seen.has(key)) reject(b.id, 'Selbstverweis, fehlenden, doppelten oder widersprüchlichen Bausteinverweis korrigieren.');
        seen.add(key);
      }
      if (b.active && b.requires?.some(key => !blocks.get(key)?.active)) reject(b.id, 'Benötigten Baustein aktivieren oder Abhängigkeit entfernen.');
    }
    for (const g of groups.values()) if (g.min > g.members.length) reject(g.id, 'Mehr Bausteine aktivieren oder Mindestzahl senken.');
    if (valid) checkFeasibility(groups, active, error);
  }

  function inspectTemplate(t) {
    const findings = [], seen = new Set();
    function report(level, target, message) {
      if (findings.length >= 2000) {
        if (findings.length === 2000) findings.push({ level: 'error', target: 'general', message: 'Zu viele Prüfergebnisse. Bitte zuerst die genannten Punkte bearbeiten.' });
        return;
      }
      const key = `${level}:${target}:${message}`;
      if (seen.has(key)) return;
      seen.add(key);
      findings.push({ level, target, message });
    }
    const error = (target, message) => report('error', target, message);
    try { assertShape(t); } catch (e) {
      error(e.target ?? 'general', e.message);
      return findings;
    }
    if (t.schemaVersion === 3) {
      for (const finding of app.assist.issues(app.assist.modelFor(t))) {
        report(finding.level, 'general', `Vorauswahl: ${finding.message}`);
      }
    }
    if (t.preselection && app.selection && !app.selection.compatible(t)) {
      report('warning', 'general', 'Vorauswahl nicht kompatibel. Diese Vorlage bleibt manuell nutzbar.');
    }
    if (!present(t.name)) error('general', 'Vorlagennamen ergänzen.');
    if (!present(t.version)) error('general', 'Inhaltsversion ergänzen.');
    inspectFields(t, error, (target, message) => report('warning', target, message));
    inspectSelection(t, error);
    for (const category of t.categories) {
      if (!category.min && !t.blocks.some(b => b.active && b.categoryId === category.id)) {
        report('warning', category.id, `„${category.label}“: Keine aktiven Bausteine. Die Kategorie erscheint nicht im Generator.`);
      }
    }
    const now = new Date();
    const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    for (const b of t.blocks) {
      if (b.interval !== undefined && (!Number.isInteger(b.interval) || b.interval < 0 || b.interval > 1200)) error(b.id, 'Prüfintervall in ganzen Monaten (0 bis 1.200) angeben.');
      if (b.checkedAt && Date.parse(b.checkedAt) > now.getTime()) error(b.id, 'Prüfbestätigung darf nicht in der Zukunft liegen.');
      if (b.review && b.review !== 'none' && !b.checkedAt) report('review', b.id, `„${b.label}“: Prüfung ausstehend. Bitte prüfen und ausdrücklich bestätigen.`);
      if (b.due) {
        const days = (Date.parse(b.due) - today) / 86400000;
        const status = days < 0 ? 'überfällig – erneut bestätigen' : days <= 30 ? 'binnen 30 Tagen fällig' : 'aktuell';
        report(days < 0 ? 'review' : days <= 30 ? 'warning' : 'info', b.id, `„${b.label}“: Prüfung ${status} (${b.due}).`);
      } else if (b.checkedAt) report('info', b.id, `„${b.label}“: Prüfung bestätigt.`);
    }
    return findings;
  }

  function validateTemplate(t) {
    if (t?.schemaVersion === 1) return validateLegacy(t);
    return inspectTemplate(t).filter(f => f.level === 'error').map(f => f.message);
  }
  Object.assign(app, { migrateTemplate, assertShape, inspectTemplate, validateTemplate });
})(globalThis.HRE);
