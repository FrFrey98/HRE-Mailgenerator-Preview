((app) => {
  'use strict';

  const now = () => new Date().toISOString();
  const byId = list => new Map(list.map(entry => [entry.id, entry]));
  const ordered = list => [...list].sort((a, b) => a.order - b.order);

  function createItem(template, id) {
    const draft = structuredClone(template);
    draft.id = id;
    draft.version = '1';
    for (const block of draft.blocks) {
      if (block.checkedAt) block.checkedAt = '';
    }
    return { id, archived: false, draft, status: 'editing', versions: [], updatedAt: now(), restoredFrom: null };
  }

  function restoreVersion(item, number) {
    if (item.draft) throw new Error('Bitte zuerst den vorhandenen Entwurf abschließen oder verwerfen.');
    const source = item.versions.find(version => version.number === number);
    if (!source || item.archived) throw new Error('Diese Version kann nicht wiederhergestellt werden.');
    return { ...structuredClone(item), draft: structuredClone(source.template), status: 'editing',
      restoredFrom: number, updatedAt: now() };
  }

  function localDay(date = new Date()) {
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }

  function releaseIssues(item) {
    const issues = app.inspectTemplate(item.draft);
    const previous = byId(item.versions.at(-1)?.template.blocks ?? []);
    const today = localDay();
    for (const block of item.draft.blocks) {
      const due = previous.get(block.id)?.due;
      if (!due || due >= today) continue;
      if (block.checkedAt && localDay(new Date(block.checkedAt)) >= due && block.checkedAt !== previous.get(block.id).checkedAt) continue;
      if (!issues.some(issue => issue.level === 'review' && issue.target === block.id)) {
        issues.push({ level: 'review', target: block.id,
          message: `„${block.label}“: Termin der bisherigen Freigabe (${due}) überfällig – erneut bestätigen.` });
      }
    }
    return issues;
  }

  function publish(item, description, confirmed) {
    if (item.archived || !item.draft || item.status !== 'review') {
      throw new Error('Nur einen zur Prüfung vorgelegten Entwurf können Sie freigeben.');
    }
    if (item.id !== item.draft.id) throw new Error('Der Entwurf gehört nicht zu dieser Vereinsvorlage.');
    if (confirmed !== true) throw new Error('Bitte Vorschau und Änderungen ausdrücklich bestätigen.');
    if (typeof description !== 'string' || !description.trim() || description.length > 2000) {
      throw new Error('Bitte eine Änderungsbeschreibung mit höchstens 2.000 Zeichen angeben.');
    }
    const last = item.versions.at(-1);
    const number = (last?.number ?? 0) + 1;
    const template = structuredClone(item.draft);
    template.version = String(number);
    // Auch beim direkten Aufruf keine Bestätigung der alten Fassung übernehmen.
    if (last) clearStaleChecks(last.template, template, false);
    const issue = releaseIssues({ ...item, draft: template }).find(({ level }) => level === 'error' || level === 'review');
    if (issue) throw new Error(issue.message);
    if (last && !compareTemplates(last.template, template).length) {
      throw new Error('Keine Änderungen gegenüber der letzten Freigabe.');
    }
    const at = now();
    const version = { number, at, description: description.trim(), template,
      base: last?.number ?? null, restoredFrom: item.restoredFrom };
    return { ...item, draft: null, status: 'editing', versions: [...structuredClone(item.versions), version],
      updatedAt: at, restoredFrom: null };
  }

  function confirmBlock(block) {
    block.checkedAt = now();
    const today = localDay(new Date(block.checkedAt));
    if (block.interval > 0) {
      // Monatsende begrenzen, damit etwa der 31. Januar nicht in den März springt.
      const date = new Date(today + 'T00:00:00Z');
      const day = date.getUTCDate();
      date.setUTCMonth(date.getUTCMonth() + block.interval + 1, 0);
      date.setUTCDate(Math.min(day, date.getUTCDate()));
      block.due = date.toISOString().slice(0, 10);
    } else if (block.due && block.due <= today) {
      block.due = '';
    }
  }

  // Schlüsselreihenfolge aus JSON-Dateien ist fachlich unerheblich.
  const signature = value => JSON.stringify(value, (_, entry) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return entry;
    return Object.fromEntries(Object.keys(entry).sort().map(key => [key, entry[key]]));
  });

  function reviewContent(template, block) {
    const fields = byId([...template.variables, ...(block.fields ?? [])]);
    const used = new Set((block.fields ?? []).map(field => field.id));
    function references(text) {
      for (const match of text.matchAll(/\{\{\s*([a-z][a-z0-9_-]*)\s*\}\}/g)) used.add(match[1]);
    }
    references(block.text);
    for (const condition of block.conditions ?? []) {
      used.add(condition.field);
      references(condition.text);
      references(condition.one ?? '');
    }
    // Auch indirekt steuernde Felder berücksichtigen. Das Set begrenzt Zyklen in Entwürfen.
    for (const id of used) {
      const when = fields.get(id)?.when;
      if (when) used.add(when.field);
    }
    return signature([template.language, template.preselection, block.review ?? 'none', block.text, block.conditions ?? [],
      [...used].sort().map(id => fields.get(id))]);
  }

  function invalidateChecks(beforeT, afterT) {
    clearStaleChecks(beforeT, afterT, true);
  }

  function clearStaleChecks(beforeT, afterT, resetNew) {
    const previous = byId(beforeT?.blocks ?? []);
    for (const block of afterT.blocks) {
      if (!block.checkedAt) continue;
      const old = previous.get(block.id);
      const stale = old && old.checkedAt === block.checkedAt && reviewContent(beforeT, old) !== reviewContent(afterT, block);
      if (stale || (!old && resetNew)) {
        block.checkedAt = '';
      }
    }
  }

  const reviews = { none: 'Keine', technical: 'Fachlich', legal: 'Rechtlich', both: 'Fachlich und rechtlich' };
  const types = { text: 'Kurztext', textarea: 'Mehrzeiliger Text', integer: 'Ganzzahl', decimal: 'Dezimalzahl',
    duration: 'Stundenangabe', date: 'Datum', select: 'Einfachauswahl', multi: 'Mehrfachauswahl', boolean: 'Ja/Nein' };
  const operations = { filled: 'ausgefüllt', empty: 'leer', is: 'gleich', singular: 'Einzahl oder andere Werte' };
  const joins = { and: 'Sprachlich verknüpft', comma: 'Mit Kommas', lines: 'Aufzählung' };
  const reviewLabel = 'Prüfbedarf';
  const display = value => typeof value === 'boolean' ? (value ? 'Ja' : 'Nein') : String(value ?? '');

  // Identität, Platzierung und fachliche Eigenschaften getrennt vergleichen. Reine
  // Neunummerierung von order oder version erzeugt dadurch keine neue Fassung.
  function records(template) {
    const entries = new Map();
    if (!template) return entries;
    const blocks = byId(template.blocks);
    const categories = byId(template.categories);
    const label = (map, id) => map.get(id)?.label || id;
    const fieldMap = byId([...template.variables, ...template.blocks.flatMap(block => block.fields ?? [])]);
    const links = ids => [...(ids ?? [])].sort().map(id => `${label(blocks, id)} (${id})`).join(', ');
    function conditionValues(condition) {
      const field = fieldMap.get(condition?.field);
      const value = condition?.value;
      const option = field?.options?.find(entry => entry.id === value);
      const choice = option ? `${option.label} (${value})` : value;
      return {
        'Steuerndes Feld': field ? `${field.label} (${field.id})` : condition?.field,
        Bedingung: operations[condition?.op],
        Wert: field?.type === 'boolean' && value ? (value === 'yes' ? 'Ja' : 'Nein') : choice
      };
    }
    const custom = template.custom ?? {};
    const position = custom.position ?? 'end';
    function add(key, title, properties, place = '', location = place) {
      entries.set(key, { title, properties, place, location });
    }
    add('template', 'Vorlage', {
      Name: template.name, Sprache: template.language === 'en' ? 'Englisch' : 'Deutsch', Aktiv: template.active,
      Vorauswahl: template.preselection ?? 'Manuell',
      Einleitung: template.introduction, Abschluss: template.closing, 'Interne Notiz': template.note
    });
    add('custom', 'Individuelle Rückfragen', {
      Aktiv: custom.enabled ?? true, Bezeichnung: custom.label ?? 'Individuelle Rückfragen',
      Hinweis: custom.placeholder, Pflicht: custom.required ?? false, 'Allein ausreichend': custom.alone ?? true
    }, position === 'end' ? 'Am Ende' : position === 'start' ? 'Nach der Einleitung' : `Vor ${label(categories, position)}`, position);
    ordered(template.categories).forEach((category, index) => {
      add(`category:${category.id}`, `Kategorie „${category.label}“`, {
        Bezeichnung: category.label, Auswahlregel: category.exclusiveGroup ? 'Einfachauswahl' : 'Mehrfachauswahl',
        Mindestanzahl: category.min ?? 0, Höchstanzahl: category.max
      }, `Position ${index + 1}`);
    });
    function conditions(owner, title, list = []) {
      for (const [index, condition] of list.entries()) {
        add(`${owner}:condition:${condition.id}`, `${title} · Bedingter Abschnitt ${index + 1}`, {
          ...conditionValues(condition),
          Einzahl: condition.one, Text: condition.text
        });
      }
    }
    function fields(title, list = [], owner = 'template') {
      list.forEach((field, index) => {
        const name = `${title} · Feld „${field.label}“`;
        add(`field:${field.id}`, name, {
          Bezeichnung: field.label, Feldtyp: types[field.type], Pflichtfeld: field.required,
          Hilfe: field.help, Eingabebeispiel: field.placeholder, Ersatztext: field.fallback,
          Präfix: field.prefix, Suffix: field.suffix, Minimum: field.min, Maximum: field.max,
          Zeitspannen: field.type === 'duration' ? field.ranges ?? true : undefined,
          Nachkommastellen: field.type === 'duration' ? field.decimals ?? true : undefined,
          Verknüpfung: field.type === 'multi' ? joins[field.join ?? 'and'] : undefined,
          ...conditionValues(field.when)
        }, `${title} · Position ${index + 1}`, `${owner}:${index}`);
        field.options?.forEach((option, order) => {
          add(`field:${field.id}:option:${option.id}`, `${name} · Auswahloption „${option.label}“`, {
            Bezeichnung: option.label, Ausgabe: option.output, Aktiv: option.active
          }, `Position ${order + 1}`);
        });
      });
    }
    fields('Allgemeine Eingabefelder', template.variables);
    conditions('template', 'Vorlage', template.conditions);
    const positions = new Map();
    for (const block of ordered(template.blocks)) {
      const key = `block:${block.id}`;
      const title = `Textbaustein „${block.label}“`;
      const index = (positions.get(block.categoryId) ?? 0) + 1;
      positions.set(block.categoryId, index);
      add(key, title, {
        Bezeichnung: block.label, Aktiv: block.active, Text: block.text, Benötigt: links(block.requires),
        'Schließt aus': links(block.excludes), [reviewLabel]: reviews[block.review ?? 'none'],
        Prüfhinweis: block.reviewNote, Prüfbestätigung: block.checkedAt, Wiedervorlage: block.due,
        'Prüfintervall (Monate)': block.interval || '', 'Interne Notiz': block.note
      }, `${label(categories, block.categoryId)} · Position ${index}`, `${block.categoryId}:${index}`);
      fields(title, block.fields, key);
      conditions(key, title, block.conditions);
    }
    return entries;
  }

  function describe(entry) {
    if (!entry) return '';
    const lines = Object.entries(entry.properties).filter(([, value]) => display(value) !== '')
      .map(([key, value]) => `${key}: ${display(value)}`);
    return [entry.place, ...lines].filter(Boolean).join('\n');
  }

  function compareTemplates(oldT, newT) {
    const before = records(oldT);
    const after = records(newT);
    const changes = [];
    for (const key of new Set([...before.keys(), ...after.keys()])) {
      const old = before.get(key);
      const current = after.get(key);
      if (!old || !current) {
        const removedReview = Boolean(old?.properties[reviewLabel] && old.properties[reviewLabel] !== reviews.none);
        const label = (old ?? current).title + (removedReview ? ' · Prüfbedarf entfernt' : '');
        changes.push({ kind: old ? 'remove' : 'add', label, removedReview, before: describe(old), after: describe(current) });
        continue;
      }
      if (old.location !== current.location) {
        changes.push({ kind: 'move', label: current.title, before: old.place, after: current.place });
      }
      for (const [property, value] of Object.entries(current.properties)) {
        const previous = display(old.properties[property]);
        if (previous === display(value)) continue;
        const removedReview = property === reviewLabel && value === reviews.none;
        changes.push({ kind: 'change', removedReview, label: `${current.title} · ${property}${removedReview ? ' entfernt' : ''}`,
          before: previous, after: display(value) });
      }
    }
    return changes;
  }

  const kinds = { add: '+ Hinzugefügt', remove: '− Entfernt', move: '↔ Verschoben', change: 'Δ Geändert' };
  const tokenize = text => text.match(/[\p{L}\p{M}\p{N}_]+|\s+|[^\s]/gu) ?? [];

  // Längste gemeinsame Wortfolge. Lange Ersetzungen nur an den Rändern abgleichen,
  // damit auch bei maximaler Textlänge der Speicherbedarf begrenzt bleibt.
  function markWords(left, right) {
    const a = tokenize(left);
    const b = tokenize(right);
    const sameA = new Set();
    const sameB = new Set();
    let i = 0, j = 0, endA = a.length, endB = b.length;
    while (i < endA && a[i] === b[j]) {
      sameA.add(i++);
      sameB.add(j++);
    }
    while (i < endA && j < endB && a[endA - 1] === b[endB - 1]) {
      sameA.add(--endA);
      sameB.add(--endB);
    }
    const width = endB - j + 1;
    if ((endA - i + 1) * width <= 500000) {
      const lengths = new Uint16Array((endA - i + 1) * width);
      const offset = i * width + j;
      for (let x = endA - 1; x >= i; x--) {
        for (let y = endB - 1; y >= j; y--) {
          const k = x * width + y - offset;
          lengths[k] = a[x] === b[y] ? lengths[k + width + 1] + 1 : Math.max(lengths[k + width], lengths[k + 1]);
        }
      }
      while (i < endA && j < endB) {
        const k = i * width + j - offset;
        if (a[i] === b[j]) {
          sameA.add(i++);
          sameB.add(j++);
        } else if (lengths[k + width] >= lengths[k + 1]) i++;
        else j++;
      }
    }
    return [[a, sameA], [b, sameB]];
  }

  function element(tag, text = '') {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  }

  function renderSide(title, [words, same], tag) {
    const side = element('div');
    const content = element('p');
    if (!words.length) content.textContent = '—';
    for (let start = 0; start < words.length;) {
      let end = start + 1;
      while (end < words.length && same.has(end) === same.has(start)) end++;
      const text = words.slice(start, end).join('');
      content.append(same.has(start) ? text : element(tag, text));
      start = end;
    }
    side.append(element('strong', title), content);
    return side;
  }

  function renderComparison(container, oldT, newT) {
    const changes = compareTemplates(oldT, newT);
    const root = element('div');
    root.className = 'version-comparison';
    const totals = Object.entries(kinds).map(([kind, name]) => `${name}: ${changes.filter(c => c.kind === kind).length}`);
    root.append(element('p', changes.length ? totals.join(' · ') : 'Keine Änderungen.'));
    for (const change of changes) {
      const details = element('details');
      const warning = change.removedReview;
      if (warning) details.className = 'review-removed';
      details.append(element('summary', `${warning ? 'Achtung: ' : ''}${kinds[change.kind]} · ${change.label}`));
      // Wortvergleich erst beim Öffnen, insbesondere für umfangreiche Erstfreigaben.
      details.addEventListener('toggle', () => {
        if (!details.open || details.childElementCount > 1) return;
        const [left, right] = markWords(change.before, change.after);
        const pair = element('div');
        pair.className = 'comparison-pair';
        pair.append(renderSide('Bisher', left, 'del'), renderSide('Neu', right, 'ins'));
        details.append(pair);
      });
      details.open = warning;
      root.append(details);
    }
    container.replaceChildren(root);
  }

  Object.assign(app, { createItem, publish, releaseIssues, restoreVersion, compareTemplates, renderComparison, confirmBlock, invalidateChecks });
})(globalThis.HRE);
