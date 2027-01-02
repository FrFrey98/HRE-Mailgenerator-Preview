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

  function publish(item, description, confirmed, approval) {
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
    if ((approval !== undefined || assistanceReviews(item).length) && approvals.get(approval) !== approvalStand(item)) {
      throw new Error('Bitte die Änderungen an Vorauswahl und Assistenz für diesen Stand bestätigen.');
    }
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

  // Die Bestätigung gilt nur für den vorgelegten Stand, auch nach dem Klonen
  // im Speicherauftrag. Weder der Schlüssel noch Testdaten gehören in die Vorlage.
  const approvals = new WeakMap();
  const approvalStand = item => signature([item.id, item.originalId, item.updatedAt, item.restoredFrom, item.versions.at(-1), item.draft]);
  function confirmAssistance(item, checkedKeys) {
    const checked = new Set(Array.isArray(checkedKeys) ? checkedKeys : []);
    if (assistanceReviews(item).some(change => !checked.has(change.key))) {
      throw new Error('Bitte alle Änderungen an Vorauswahl und Assistenz bestätigen.');
    }
    const approval = Object.freeze({});
    approvals.set(approval, approvalStand(item));
    return approval;
  }

  function assistanceStand(t, fieldIds) {
    const entries = new Map();
    if (!t?.assistance) return entries;
    const { profile, rules, maps } = t.assistance;
    const blocks = byId(t.blocks), categories = byId(t.categories);
    const fields = byId(t.variables), owners = new Map();
    for (const block of t.blocks) for (const field of block.fields ?? []) {
      fields.set(field.id, field);
      owners.set(field.id, block.id);
    }
    // Identische Felddefinitionen in beiden Ständen nur einmal vorhalten,
    // auch wenn sie in vielen Bausteinen und Sichtbarkeitsketten vorkommen.
    const fieldKeys = new Map();
    for (const [id, { label, help, placeholder, options, ...content }] of fields) {
      const key = signature([owners.get(id), content, options?.map(({ id, active, output, label }) => [id, active, output || label])]);
      if (!fieldIds.has(key)) fieldIds.set(key, fieldIds.size);
      fieldKeys.set(id, fieldIds.get(key));
    }
    function fieldStand(ids) {
      for (const id of ids) {
        const when = fields.get(id)?.when;
        if (when) ids.add(when.field);
      }
      return [...ids].sort().map(id => fieldKeys.get(id));
    }
    const cache = new Map(), uses = new Map();
    function blockStand(id) {
      const b = blocks.get(id);
      if (!b) return null;
      if (!cache.has(id)) {
        const c = categories.get(b.categoryId);
        const used = new Set((b.fields ?? []).map(f => f.id));
        for (const part of [b, ...(b.conditions ?? [])]) {
          if (part.field) used.add(part.field);
          for (const match of `${part.text} ${part.one ?? ''}`.matchAll(/\{\{\s*([a-z][a-z0-9_-]*)\s*\}\}/g)) used.add(match[1]);
        }
        cache.set(id, signature([b.id, b.active, b.reviewOnly ?? false, b.categoryId, c?.exclusiveGroup, c?.min, c?.max,
          [...(b.requires ?? [])].sort(), [...(b.excludes ?? [])].sort(), b.text, b.conditions, fieldStand(used)]));
        for (const field of used) {
          if (!uses.has(field)) uses.set(field, []);
          uses.get(field).push(id);
        }
      }
      return cache.get(id);
    }
    function add(key, label, content, targets = []) {
      entries.set(key, { label, value: signature([profile, content]), targets: targets.map(blockStand) });
    }
    add('profile', `Fragebogenprofil ${profile}`, profile);
    for (const q of t.assistance.questions ?? []) {
      add(`question:${q.key}`, `Erkennung „${q.title ?? app.assist.questionLabels[q.key]}“`, q);
    }
    for (const { name, description, ...rule } of rules) {
      const note = rule.effect === 'note';
      const label = name || blocks.get(rule.target)?.label || rule.id;
      add(`rule:${rule.id}`, `${note ? 'Hinweis' : 'Regel'} „${label}“`, [rule, note ? name : null],
        note ? rule.refs : [rule.target]);
    }
    if (maps.length) for (const block of t.blocks) blockStand(block.id);
    for (const map of maps) {
      const id = map.field;
      add(`map:${id}`, `Feldzuordnung „${fields.get(id)?.label || id}“`, [map, fieldStand(new Set([id]))], uses.get(id)?.sort());
    }
    return entries;
  }

  function assistanceReviews(item) {
    const fieldIds = new Map();
    const before = assistanceStand(item.versions.at(-1)?.template, fieldIds);
    const after = assistanceStand(item.draft, fieldIds);
    const changes = [];
    for (const key of new Set([...before.keys(), ...after.keys()])) {
      const old = before.get(key), next = after.get(key);
      if (old && next && old.value === next.value && old.targets.length === next.targets.length &&
        old.targets.every((value, i) => value === next.targets[i])) continue;
      const action = !old ? 'Hinzugefügt' : !next ? 'Entfernt' : 'Geändert';
      changes.push({ key, label: `${action}: ${(next ?? old).label}` });
    }
    return changes;
  }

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
    duration: 'Stundenangabe', period: 'Zeitraum', date: 'Datum', select: 'Einfachauswahl', multi: 'Mehrfachauswahl', boolean: 'Ja/Nein' };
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
      Vorauswahl: template.assistance ? `Bearbeitbar · ${template.assistance.profile}` : template.preselection ?? 'Manuell',
      Einleitung: template.introduction, Abschluss: template.closing, 'Interne Notiz': template.note
    });
    const effects = { auto: 'Vorauswählen', check: 'Zur Prüfung vorschlagen', note: 'Hinweis anzeigen' };
    const levels = { important: 'Wichtig', check: 'Prüfen', info: 'Information' };
    const modes = { auto: 'Vorausfüllen', confirm: 'Einzeln bestätigen', guide: 'Nur als Orientierung' };
    for (const q of template.assistance?.questions ?? []) {
      add(`question:${q.key}`, `Erkennung „${q.title ?? app.assist.questionLabels[q.key]}“`, {
        Bezeichnung: q.title, Frage: q.prompt, Formulierungen: q.aliases.join('\n'),
        Antwortvarianten: q.answers.map(x=>`${x.text} → ${x.value}`).join('\n')
      });
    }
    const definitions = template.assistance && app.assist.catalog?.(template);
    for (const rule of template.assistance?.rules ?? []) {
      const kind = rule.effect === 'note' ? 'Hinweis' : 'Vorauswahlregel';
      add(`rule:${rule.id}`, `${kind} „${rule.name || label(blocks, rule.target) || rule.id}“`, {
        Name: rule.name, Aktiv: rule.enabled, Bedingungen: app.assist.describe(rule.when, definitions),
        Wirkung: effects[rule.effect], Ziel: rule.target ? links([rule.target]) : '', Beschreibung: rule.description,
        Erklärung: rule.explanation, Hinweistext: rule.note, Wichtigkeit: levels[rule.level],
        Handlungsempfehlung: rule.help, Hintergrund: rule.background, Verweise: links(rule.refs)
      });
    }
    for (const map of template.assistance?.maps ?? []) {
      const fact = (definitions ?? app.assist.facts)[map.fact];
      const names = new Map(fact?.options ?? [['yes', 'Ja'], ['no', 'Nein']]);
      const choices = new Map(fieldMap.get(map.field)?.options?.map(o => [o.id, o.label]));
      choices.set(':check', 'Manuell prüfen'); choices.set(':skip', 'Nicht übernehmen');
      add(`map:${map.field}`, `Feldzuordnung „${label(fieldMap, map.field)}“`, {
        Quelle: `${fact?.label ?? 'Unbekannt'} (${map.fact})`, Übernahmemodus: modes[map.mode],
        Optionen: Object.keys(map.options ?? {}).sort().map(id =>
          `${names.get(id) ?? id} → ${choices.get(map.options[id]) ?? map.options[id]} (${map.options[id]})`).join('\n')
      });
    }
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
        'Nur zur Prüfung vorschlagen': block.reviewOnly || undefined,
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

  Object.assign(app, { createItem, publish, assistanceReviews, confirmAssistance, releaseIssues, restoreVersion, compareTemplates, renderComparison, confirmBlock, invalidateChecks });
})(globalThis.HRE);
