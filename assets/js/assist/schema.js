// Nur Vorlagendefinitionen. Fall, Test und Redaktion haben keinen Anteil am Datenformat.
((p, h) => {
  'use strict';
  const profile = 'adoption-hund-de@1';
  const supports = (t) =>
    t?.schemaVersion === 3 && p.hasRecognition(t.assistance?.profile) &&
    Array.isArray(t.assistance.rules) && Array.isArray(t.assistance.maps);
  const protectedBlock = (b) => /^sachkunde(?:_|$)/.test(b.id) || b.categoryId === 'sachkunde';

  function modelFor(t) {
    if (t?.schemaVersion === 3) return { t, rules: t.assistance.rules, maps: t.assistance.maps };
    if (t?.schemaVersion === 2 && t.preselection === profile) {
      return {
        t,
        rules: p.systemRules(),
        maps: [
          { field: 'vorname', fact: 'first', mode: 'auto' },
          { field: 'stunden', fact: 'hours', mode: 'auto' },
        ],
      };
    }
    return { t, rules: [], maps: [] };
  }

  function enable(template, selected = profile) {
    const t = h.migrateTemplate(template);
    if (t.schemaVersion === 3) return t;
    if (t.preselection && t.preselection !== profile) {
      throw new Error('Das bisherige Vorauswahlpaket ist unbekannt. Bitte zuerst die Profilbindung prüfen.');
    }
    const { rules, maps } = modelFor(t);
    delete t.preselection;
    t.schemaVersion = 3;
    t.assistance = { profile: template.preselection || selected, rules, maps };
    for (const b of t.blocks) if (protectedBlock(b)) b.reviewOnly = true;
    return t;
  }

  // Auch Entwürfe aus Sicherungen durchlaufen diese Prüfung, bevor die Engine
  // auf Gruppen, Verweise oder Werte zugreift. Keine rekursiven Importdaten.
  function assertAssistance(t, { record, id, label, bool, list, object, string, choice, fail }) {
    const a = t.assistance;
    record(
      a,
      'Vorauswahl',
      { profile: label, rules: Array.isArray, maps: Array.isArray },
      p.checkQuestions ? { questions: list(50) } : {},
    );
    if (!list(500)(a.rules)) fail('Vorauswahl: Vollständige Liste mit höchstens 500 Regeln verwenden.');
    if (!list(250)(a.maps)) fail('Vorauswahl: Vollständige Liste mit höchstens 250 Feldzuordnungen verwenden.');
    // Identisches Datenschema bedeutet nicht, dass die gebundene Erkennung vorliegt.
    if (p.checkQuestions) p.checkQuestions(a, { record, fail, list, label, string });
    else if (!/^adoption-hund-de@[1-9]\d{0,5}$/.test(a.profile)) fail('Unbekanntes Fragebogenprofil.');
    const available = p.catalog ? p.catalog(t) : p.facts;
    const blocks = new Map(t.blocks.map((b) => [b.id, b]));
    for (const b of t.blocks) {
      if (protectedBlock(b) && b.reviewOnly !== true) {
        fail('Sachkunde: Beschränkung auf manuelle Prüfung am Baustein beibehalten.', b.id);
      }
    }
    const fact = (key) => label(key) && Object.hasOwn(available, key);
    const structured = (key) => fact(key) && p.facts[key].type !== 'text';
    const values = (v) => list(100)(v) && v.length > 0 && v.every(label);
    const states = choice('clear', 'uncertain', 'conflict', 'missing', 'empty', 'skip');
    const scalarOps = choice('eq', 'ne', 'gt', 'ge', 'lt', 'le');
    function validComparison({ fact: key, op, value, other }) {
      const d = p.facts[key], type = d.type;
      if (other) {
        return value === undefined && key !== other && type === p.facts[other].type &&
          !['select', 'multi'].includes(type) && (type === 'boolean' ? ['eq', 'ne'].includes(op) : scalarOps(op));
      }
      if (['present', 'absent'].includes(op)) return value === undefined;
      const entries = Array.isArray(value) ? value : [value];
      if (['between', 'outside'].includes(op)) {
        return ['duration', 'integer', 'decimal', 'period'].includes(type) && entries.length === 2 &&
          entries.every((x) => p.validValue(d, x) && !/[-–]/.test(x)) &&
          p.judge({ fact: key, op: 'le', value: entries[1] }, { [key]: { kind: 'clear', value: entries[0] } }) ===
            true;
      }
      if (new Set(entries).size !== entries.length) return false;
      if (op === 'state') return entries.every(states);
      if (type === 'multi') {
        return (Array.isArray(value) ? ['any', 'all', 'none'] : ['has', 'lacks']).includes(op) &&
          p.validValue(d, entries);
      }
      if (['in', 'notIn'].includes(op)) {
        return type === 'select' && Array.isArray(value) && entries.every((x) => p.validValue(d, x));
      }
      return (['select', 'boolean'].includes(type) ? ['eq', 'ne'].includes(op) : scalarOps(op)) &&
        typeof value === 'string' && p.validValue(d, value);
    }
    function checkGroup(g, title, counts, nested = false) {
      record(g, `${title} · Gruppe`, { match: choice('all', 'any'), items: Array.isArray });
      if (!list(20)(g.items) || !g.items.length) {
        fail(`${title}: Gruppe mit 1 bis 20 Bedingungen oder Untergruppen anlegen.`);
      }
      for (const c of g.items) {
        if (c && Object.hasOwn(c, 'items')) {
          if (nested || ++counts.groups > 5) {
            fail(`${title}: Maximal fünf Untergruppen auf einer Ebene verwenden.`);
          }
          checkGroup(c, title, counts, true);
        } else {
          if (++counts.conditions > 20) fail(`${title}: Höchstens 20 Bedingungen verwenden.`);
          const name = `${title} · Bedingung ${counts.conditions}`;
          record(c, name, { fact: label, op: label }, { other: label, value: (v) => label(v) || values(v) });
          if (!structured(c.fact) || (c.other !== undefined && !structured(c.other))) {
            fail(`${name}: Angabe aus dem Fragebogenprofil wählen. Der Vorname dient nur zur Anrede.`);
          }
          if (!validComparison(c)) {
            fail(`${name}: Passenden Vergleich und gültige Werte in aufsteigender Reihenfolge wählen.`);
          }
        }
      }
    }
    const ids = new Set(), targets = new Map();
    const prose = string(2000);
    for (const [index, r] of a.rules.entries()) {
      const title = `Regel ${index + 1}`;
      const note = r?.effect === 'note';
      record(r, title, {
        id: (key) =>
          label(key) && /^[a-z][a-zA-Z0-9_-]*$/.test(key) && !Object.hasOwn(Object.prototype, key) &&
          key !== 'prototype' && !/^(?:system|conflict)-/.test(key),
        name: label,
        enabled: bool,
        effect: choice('note', 'auto', 'check'),
        target: note ? choice('') : id,
        when: object,
        ...(note && { note: prose, level: choice('important', 'check', 'info') }),
      }, {
        description: prose,
        explanation: string(1000),
        ...(note && { refs: list(500), help: prose, background: prose }),
      });
      if (ids.has(r.id)) fail(`${title}: Doppelte Regelkennung. Bitte eine eigene Kennung vergeben.`);
      ids.add(r.id);
      checkGroup(r.when, title, { groups: 0, conditions: 0 });
      if (note) {
        if (!r.name.trim() || !r.note.trim()) fail(`${title}: Titel und Hinweistext ergänzen.`);
        const refs = r.refs ?? [];
        if (refs.some((key) => !blocks.has(key)) || new Set(refs).size !== refs.length) {
          fail(`${title}: Fehlenden oder doppelten Bausteinverweis im Hinweis entfernen.`);
        }
        if (/[{}]/.test(r.note.replace(/\{\{\s*([\w-]+)\s*\}\}/g, (token, key) => structured(key) ? '' : token))) {
          fail(
            `${title}: Im Hinweis nur Platzhalter für strukturierte Angaben verwenden, keine Namen oder Freitexte.`,
          );
        }
      } else {
        const b = blocks.get(r.target);
        if (!b) fail(`${title}: Zielbaustein fehlt. Bitte neu zuordnen.`);
        const count = (targets.get(b.id) ?? 0) + 1;
        if (count > 20) fail(`${title}: Höchstens 20 Regeln je Baustein verwenden.`, b.id);
        targets.set(b.id, count);
        if (
          r.effect === 'auto' &&
          (b.reviewOnly || p.factIds(r.when).some((key) => ['region', 'certificate'].includes(key)))
        ) {
          fail(`${title}: Bei Sachkunde, Bundesland oder geschütztem Baustein nur zur Prüfung vorschlagen.`, b.id);
        }
      }
    }
    const fields = new Map([...t.variables, ...t.blocks.flatMap((b) => b.fields ?? [])].map((f) => [f.id, f]));
    const assigned = new Set();
    for (const [index, m] of a.maps.entries()) {
      const title = `Feldzuordnung ${index + 1}`;
      record(m, title, { field: id, fact: label, mode: label }, { options: object });
      if (!fact(m.fact)) fail(`${title}: Bekannte Quelle aus dem Fragebogenprofil wählen.`);
      const f = fields.get(m.field);
      if (!f) fail(`${title}: Zielfeld fehlt. Zuordnung entfernen oder neu anlegen.`);
      if (assigned.has(f.id)) fail(`${title}: Nur eine Quelle je Feld auswählen.`, f.id);
      assigned.add(f.id);
      const d = p.facts[m.fact];
      if (['select', 'multi'].includes(f.type)) {
        const keys = d.type === 'boolean' ? ['yes', 'no'] : (d.options ?? []).map(([key]) => key);
        const targets = new Set([
          ':skip',
          ':check',
          ...(f.options ?? []).filter((o) => o.active).map((o) => o.id),
        ]);
        record(
          m.options,
          `${title} · Auswahloptionen`,
          Object.fromEntries(keys.map((key) => [key, (x) => targets.has(x)])),
          {},
          f.id,
        );
      } else if (m.options) fail(`${title}: Optionstabelle nur für Auswahlfelder verwenden.`, f.id);
    }
    const [problem] = p.mapIssues(modelFor(t));
    if (problem) fail(`Feldzuordnung: ${problem.message}`);
  }
  Object.assign(p, { supports, modelFor, enable, assertAssistance });
})(globalThis.HRE.assist, HRE);
