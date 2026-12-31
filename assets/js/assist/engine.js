((p, h) => {
  'use strict';
  const states = {
    clear: 'eindeutig',
    uncertain: 'unsicher',
    missing: 'nicht gefunden',
    empty: 'unbeantwortet',
    conflict: 'widersprüchlich',
    skip: 'nicht zutreffend',
  };
  const words = {
    eq: 'ist',
    ne: 'ist nicht',
    gt: 'größer als',
    ge: 'mindestens',
    lt: 'kleiner als',
    le: 'höchstens',
    between: 'zwischen (einschließlich)',
    outside: 'außerhalb von',
    has: 'enthält',
    lacks: 'enthält nicht',
    any: 'enthält mindestens eine Option aus',
    all: 'enthält alle aus',
    none: 'enthält keine aus',
    in: 'ist eine Option aus',
    notIn: 'ist keine Option aus',
    state: 'Erkennungszustand:',
    present: 'Antwort vorhanden',
    absent: 'Antwort fehlt',
  };
  const def = (id) => Object.hasOwn(p.facts, id) ? p.facts[id] : undefined;
  const label = (id) => def(id)?.label || 'Unbekannte Angabe';
  const kind = (s, id) => s[id]?.kind ?? 'missing';
  const list = (v) => Array.isArray(v) ? v : [v];
  const numeric = (t) => ['integer', 'decimal', 'duration', 'period'].includes(t);
  function supported(t) {
    const id = t.schemaVersion === 3 ? t.assistance?.profile : t.preselection ?? 'adoption-hund-de@1';
    return p.hasRecognition(id);
  }
  // Prüfen, bevor rekursive Auswertung oder Beschreibungen erzeugt werden.
  function withinLimits(root) {
    const group = (g) =>
      Array.isArray(g?.items) && g.items.length > 0 &&
      g.items.length <= 20 && ['all', 'any'].includes(g.match);
    if (!group(root)) return false;
    let groups = 0, count = 0;
    for (const child of root.items) {
      if (!child || typeof child !== 'object') return false;
      if (!Object.hasOwn(child, 'items')) count++;
      else {
        if (++groups > 5 || !group(child) || child.items.some((x) => !x || Object.hasOwn(x, 'items'))) {
          return false;
        }
        count += child.items.length;
      }
    }
    return count <= 20;
  }
  function leaves(g) {
    return g?.items?.flatMap(leaves) ?? (g ? [g] : []);
  }
  function factIds(g) {
    return [
      ...new Set(leaves(g).flatMap((c) => [c.fact, c.other]).filter(Boolean)),
    ];
  }
  function show(d, v) {
    return list(v).map((x) =>
      d?.options?.find(([k]) => k === x)?.[1] ??
        (x === 'yes' ? 'Ja' : x === 'no' ? 'Nein' : x || '…')
    ).join(', ');
  }
  function describe(g, definitions = p.facts) {
    const label = (id) => definitions[id]?.label || 'Unbekannte Angabe';
    if (!g) return 'Bedingung fehlt';
    if (g.items) {
      const parts = g.items.map((item) => describe(item, definitions));
      return parts.length < 2
        ? parts[0] || 'Bedingung fehlt'
        : `(${parts.join(g.match === 'all' ? ' UND ' : ' ODER ')})`;
    }
    const { fact, op, value, other } = g;
    const v = other
      ? `Angabe „${label(other)}“`
      : op === 'state'
      ? list(value).map((x) => states[x] || '…').join(' oder ')
      : ['present', 'absent'].includes(op)
      ? ''
      : show(def(fact), value);
    return `${label(fact)} ${words[op] || 'Vergleich fehlt'} ${v}`.trim();
  }
  // Compare whole intervals, never their midpoint. Periods share a day scale.
  function interval(t, v) {
    if (typeof v !== 'string' || v.length > 64) return null;
    if (t === 'period' && !h.normalizePeriod(v)) return null;
    const m = /^(\d+(?:[.,]\d+)?)(?:\s*[-–]\s*(\d+(?:[.,]\d+)?))?\s*(Tage?|Tagen|Wochen?|h|Stunden?)?$/i
      .exec(v.trim());
    if (!m) return null;
    const unit = m[3] || '';
    if (
      t === 'period' ? !/^[tw]/i.test(unit) : t === 'duration' ? /^[tw]/i.test(unit) : unit || m[2]
    ) return null;
    if (t === 'integer' && /[.,]/.test(v)) return null;
    if (t === 'duration' && /[.,]\d{3}/.test(v)) return null;
    // In Hundertsteln von Tagen vergleichen (0,1 Wochen = 0,7 Tage).
    const [a, b] = [m[1], m[2] ?? m[1]].map((x) => {
      const n = Number(x.replace(',', '.'));
      return t === 'period' ? Math.round(n * 100) * (/^w/i.test(unit) ? 7 : 1) : n;
    });
    return a <= b && b <= (t === 'duration' ? 24 : Number.MAX_SAFE_INTEGER) ? [a, b] : null;
  }
  function valid(d, v) {
    if (!d) return false;
    if (numeric(d.type)) return !!interval(d.type, v);
    if (d.type === 'boolean') return ['yes', 'no'].includes(v);
    if (d.type === 'multi' ? !Array.isArray(v) : typeof v !== 'string') {
      return false;
    }
    return list(v).length > 0 && list(v).every((x) => d.options?.some(([key]) => key === x));
  }
  function legal({ fact, op, value: v, other }) {
    const d = def(fact), t = d?.type;
    if (typeof fact !== 'string' || !d || t === 'text' || fact === 'first') return false;
    if (other && (typeof other !== 'string' || other === fact || !def(other))) return false;
    if (other && ['multi', 'select'].includes(t)) return false;
    if (op === 'state') {
      return !other && list(v).length > 0 &&
        list(v).every((x) => typeof x === 'string' && Object.hasOwn(states, x));
    }
    if (['present', 'absent'].includes(op)) return !other;
    const range = ['between', 'outside'].includes(op);
    if (t === 'multi') {
      return ['has', 'lacks', 'any', 'all', 'none', 'eq', 'ne'].includes(op) &&
        list(v).length > 0 && valid(d, list(v)) &&
        (!['has', 'lacks'].includes(op) || list(v).length === 1);
    }
    if (['in', 'notIn'].includes(op)) {
      return !other && !numeric(t) && Array.isArray(v) && v.length > 0 &&
        v.every((x) => valid(d, x));
    }
    if (
      !['eq', 'ne'].includes(op) &&
      !(numeric(t) && (range || ['gt', 'ge', 'lt', 'le'].includes(op)))
    ) return false;
    if (other) {
      const u = def(other)?.type;
      return !range && other !== fact &&
        (t === u || [t, u].every((x) => ['integer', 'decimal'].includes(x)));
    }
    if (!range) return valid(d, v);
    if (!Array.isArray(v) || v.length !== 2) return false;
    const a = interval(t, v[0]), b = interval(t, v[1]);
    return !!(a && b && a[0] === a[1] && b[0] === b[1] && a[0] <= b[0]);
  }
  function compare(t, a, op, b, u) {
    if (!numeric(t)) {
      const x = list(a),
        y = list(b),
        some = y.some((k) => x.includes(k)),
        all = y.every((k) => x.includes(k));
      const equal = all && x.every((k) => y.includes(k));
      return {
        eq: equal,
        ne: !equal,
        in: some,
        notIn: !some,
        has: some,
        lacks: !some,
        any: some,
        all,
        none: !some,
      }[op] ?? null;
    }
    const [lo, hi] = interval(t, a);
    const [l, r] = Array.isArray(b) ? b.map((x) => interval(t, x)[0]) : interval(u || t, b);
    const decide = (yes, no) => yes ? true : no ? false : null;
    const apart = hi < l || lo > r,
      inside = lo >= l && hi <= r,
      same = inside && l === r;
    return {
      eq: decide(same, apart),
      ne: decide(apart, same),
      gt: decide(lo > r, hi <= l),
      ge: decide(lo >= r, hi < l),
      lt: decide(hi < l, lo >= r),
      le: decide(hi <= l, lo > r),
      between: decide(inside, apart),
      outside: decide(apart, inside),
    }[op];
  }
  function judge(g, s) {
    if (!g || (g.items && !withinLimits(g))) return null;
    if (g.items) {
      if (!g.items.length || !['all', 'any'].includes(g.match)) return null;
      const decisive = g.match === 'any',
        results = g.items.map((x) => judge(x, s));
      return results.includes(decisive) ? decisive : results.includes(null) ? null : !decisive;
    }
    if (!legal(g)) return null;
    const { fact, op, value, other } = g, k = kind(s, fact), d = def(fact);
    if (!Object.hasOwn(states, k) || (k === 'clear' && !valid(d, s[fact].value))) return null;
    if (op === 'state') return list(value).includes(k);
    if (['present', 'absent'].includes(op)) {
      return k === 'skip' ? null : ['missing', 'empty'].includes(k) === (op === 'absent');
    }
    if (k !== 'clear') return null;
    if (
      other &&
      (kind(s, other) !== 'clear' || !valid(def(other), s[other].value))
    ) return null;
    return compare(
      d.type,
      s[fact].value,
      op,
      other ? s[other].value : value,
      def(other)?.type,
    );
  }
  const protectedRule = (r, b) =>
    b.reviewOnly === true || /^sachkunde(?:_|$)/.test(b.id) || b.categoryId === 'sachkunde' ||
    factIds(r.when).some((x) => ['certificate', 'region'].includes(x));
  const token = /\{\{\s*([\w-]+)\s*\}\}/g;
  const max = (c) => c.max ?? (c.exclusiveGroup ? 1 : Infinity);
  function signature(g) {
    return g.items
      ? JSON.stringify([g.match, g.items.map(signature).sort()])
      : JSON.stringify([g.fact, g.op, g.other || g.value]);
  }
  function issues(model) {
    const { t, rules } = model, out = [], seen = new Map(), targets = new Map();
    if (!supported(t)) {
      out.push({ level: 'warning', message: 'Erkennungsfassung nicht verfügbar. Nur manuelle Nutzung möglich.' });
    }
    if (rules.length > 500) {
      out.push({ level: 'error', message: 'Höchstens 500 Regeln zugelassen.' });
    }
    for (const r of rules) {
      const add = (message, level = 'error') =>
        out.push({
          ruleId: r.id,
          message,
          level: !r.enabled && level === 'error' ? 'warning' : level,
        });
      if (!withinLimits(r.when)) {
        add('1–20 Bedingungen und bis zu fünf nicht leere Untergruppen auf einer Ebene verwenden.');
        continue;
      }
      const b = t.blocks.find((x) => x.id === r.target);
      if (r.effect === 'note') {
        if (!r.name?.trim() || !r.note?.trim()) {
          add('Titel und Hinweistext ergänzen.');
        }
        if (r.refs?.some((id) => !t.blocks.some((x) => x.id === id))) {
          add('Fehlenden Bausteinverweis ersetzen.');
        }
        if (
          /[{}]/.test(
            (r.note || '').replace(
              token,
              (_, id) => def(id) && def(id).type !== 'text' ? '' : '?{',
            ),
          )
        ) add('Nur Platzhalter für bekannte strukturierte Angaben verwenden.');
      } else if (!b || !['auto', 'check'].includes(r.effect)) {
        add('Wirkung und vorhandenen Zielbaustein wählen.');
      } else {
        if (!b.active) add('Zielbaustein inaktiv – Regel ruht.', 'info');
        if (r.effect === 'auto' && protectedRule(r, b)) {
          add('Geschützter Baustein, Sachkunde oder Bundesland: nur zur Prüfung vorschlagen.');
        }
        const count = (targets.get(b.id) || 0) + 1;
        targets.set(b.id, count);
        if (count > 20) add('Höchstens 20 Regeln pro Baustein.');
      }
      if (
        r.name?.length > 150 || r.description?.length > 2000 ||
        r.explanation?.length > 1000 || r.note?.length > 2000
      ) {
        add(
          'Text kürzen: Name 150, Beschreibung und Hinweis 2000, Erklärung 1000 Zeichen.',
        );
      }
      const conditions = leaves(r.when),
        groups = r.when?.items?.filter((x) => x.items) ?? [];
      if (conditions.length >= 8) {
        add('Lange Regel – Vereinfachung prüfen.', 'info');
      }
      if (conditions.some((c) => !legal(c))) {
        add('Angabe, Vergleich und gültige Vergleichswerte prüfen.');
        continue;
      }
      for (const g of [r.when, ...groups]) {
        if (new Set(g.items.map(signature)).size < g.items.length) {
          add('Doppelte Bedingung prüfen.', 'warning');
        }
        if (g.match !== 'all') continue;
        const fixed = g.items.filter((c) => !c.items && !c.other);
        for (const c of fixed) {
          if (c.op !== 'eq' || def(c.fact).type === 'multi') continue;
          if (
            fixed.some((x) =>
              x.fact === c.fact &&
              judge(x, { [c.fact]: { kind: 'clear', value: c.value } }) ===
                false
            )
          ) {
            add(
              `${label(c.fact)}: Bedingungen können nicht gemeinsam zutreffen.`,
            );
            break;
          }
        }
      }
      if (!r.enabled) continue;
      const key = signature(r.when), prev = seen.get(key);
      if (prev) {
        if (
          prev.target === r.target &&
          (r.effect !== 'note' || prev.note === r.note)
        ) {
          add(
            `Gleiche Bedingungen wie „${prev.name}“ – ${
              prev.effect === r.effect ? 'Doppelung prüfen' : 'Prüfung hat Vorrang'
            }.`,
            'warning',
          );
        } else if (
          b && prev.target && prev.effect === 'auto' && r.effect === 'auto'
        ) {
          const a = t.blocks.find((x) => x.id === prev.target);
          if (
            a &&
            (b.excludes?.includes(a.id) || a.excludes?.includes(b.id) ||
              t.categories.some((c) => c.id === a.categoryId && c.id === b.categoryId && max(c) === 1))
          ) {
            add(
              `Auswahlkonflikt mit „${prev.name}“ – gemeinsam prüfen.`,
              'warning',
            );
          }
        }
      } else seen.set(key, r);
    }
    return out.concat(p.mapIssues?.(model) ?? []);
  }
  // Eine leere Folgeantwort darf nur eine eindeutige Grundlage ergänzen.
  // ODER darf keine Belege aus einem nicht erfüllten Zweig übernehmen.
  function evidence(node, s) {
    if (node.items) {
      const parts = node.items.map((child) => evidence(child, s));
      if (node.match === 'all' && parts.includes(null)) return null;
      return parts.includes(true) ? true : parts.includes(false) ? false : null;
    }
    if (judge(node, s) !== true) return null;
    if (kind(s, node.fact) === 'empty') return false;
    if (factIds(node).includes('incomplete') || (node.fact === 'timing' && s.timing?.value === 'unknown')) {
      return null;
    }
    return factIds(node).every((id) => kind(s, id) === 'clear') ? true : null;
  }
  function evaluate({ t, rules }, s) {
    if (!supported(t)) throw Error('Erkennungsfassung nicht verfügbar. Bitte manuell bearbeiten.');
    if (rules.length > 500) throw Error('Höchstens 500 Regeln zugelassen.');
    const targets = new Map();
    for (const r of rules) {
      if (r.effect === 'note') continue;
      const total = (targets.get(r.target) || 0) + 1;
      if (total > 20) throw Error('Höchstens 20 Regeln pro Baustein.');
      targets.set(r.target, total);
    }
    const definitions = p.catalog?.(t) ?? p.facts;
    const label = (id) => definitions[id]?.label || 'Unbekannte Angabe';
    const items = Object.create(null),
      results = Object.create(null),
      notes = [],
      forced = new Set(),
      pending = new Set(),
      gaps = new Set();
    for (const b of t.blocks) items[b.id] = { mode: 'off', reasons: [], warnings: [] };
    function warn(item, message) {
      item.reasons.push(message);
      if (!item.warnings.includes(message)) item.warnings.push(message);
    }
    for (const r of rules) {
      const item = items[r.target];
      if (
        r.enabled !== true || !withinLimits(r.when) || !leaves(r.when).every(legal) ||
        (r.effect !== 'note' &&
          !t.blocks.some((b) => b.active && b.id === r.target))
      ) continue;
      const result = results[r.id] = judge(r.when, s), facts = factIds(r.when);
      const status = result === null ? 'nicht entscheidbar' : result ? 'erfüllt' : 'nicht erfüllt';
      const details = facts.map((id) =>
        `${label(id)}: ${
          kind(s, id) === 'clear' && def(id)?.type !== 'text' ? show(def(id), s[id].value) : states[kind(s, id)]
        }`
      ).join('; ');
      if (result === null) {
        // Optionale Hinweise und ein nicht gewähltes Bundesland sind keine fehlenden Pflichtantworten.
        for (const id of facts) {
          if (r.effect !== 'note' && id !== 'region' && kind(s, id) === 'missing') gaps.add(id);
        }
      }
      if (r.effect === 'note') {
        if (result) {
          notes.push({
            id: r.id,
            title: r.name,
            level: r.level || 'check',
            help: r.help,
            refs: r.refs,
            background: r.background,
            facts,
            text: (r.note || '').replace(token, (_, id) => {
              const d = def(id), v = s[id]?.value;
              return d && d.type !== 'text' && kind(s, id) === 'clear' &&
                  valid(d, v)
                ? show(d, v)
                : '„' + label(id) + '“ nicht eindeutig';
            }),
          });
        }
        continue;
      }
      item.reasons.push(
        `${r.name || 'Regel'} – ${status}: ${describe(r.when, definitions)}. ${details}${
          result && r.explanation ? ' · ' + r.explanation : ''
        }`,
      );
      if (result === false) continue;
      if (facts.some((id) => kind(s, id) === 'conflict')) forced.add(r.target);
      if (result === null) {
        if (
          facts.some((id) => ['uncertain', 'empty', 'conflict'].includes(kind(s, id))) ||
          facts.every((id) => kind(s, id) === 'clear')
        ) pending.add(r.target);
      } else if (r.effect === 'check') forced.add(r.target);
      else if (r.effect === 'auto') {
        if (protectedRule(r, t.blocks.find((b) => b.id === r.target))) {
          forced.add(r.target);
          warn(item, 'Geschützter Baustein, Sachkunde oder Bundesland: nur manuell prüfen.');
        } else if (evidence(r.when, s) !== true) {
          pending.add(r.target);
          item.reasons.push('Keine eindeutige Grundlage für eine automatische Auswahl.');
        } else item.mode = 'auto';
      }
    }
    for (const id of Object.keys(s)) {
      // Ein Widerspruch im gemeinsamen Auswahlfeld ist nur eine Aufgabe, nicht vier.
      if (['dogs', 'cats', 'otherPets'].includes(id) && kind(s, 'pets') === 'conflict' &&
        s.pets.sources?.length && JSON.stringify(s.pets.sources) === JSON.stringify(s[id].sources)) continue;
      if (kind(s, id) === 'conflict' && def(id)) {
        notes.push({
          id: `conflict-${id}`,
          title: `${label(id)}: Widerspruch`,
          level: 'important',
          facts: [id],
          text: 'Bitte widersprüchliche Angaben anhand der Fundstellen klären.',
        });
      }
    }
    const incomplete = s.incomplete?.value === 'yes';
    if (incomplete && !gaps.size) {
      notes.push({
        id: 'system-incomplete',
        title: 'Vollständigkeit',
        text: 'Mehrere zentrale Fragen fehlen. Bitte prüfen, ob der Fragebogen vollständig ist.',
        facts: [],
        level: 'important',
      });
    }
    if (gaps.size) {
      notes.push({
        id: 'system-gaps',
        title: 'Fehlende Angaben',
        text: (incomplete ? 'Mehrere zentrale Fragen fehlen. Bitte die Vollständigkeit prüfen. ' : '') +
          [...gaps].map(label).join(', '),
        facts: [...gaps],
        level: incomplete ? 'important' : 'check',
      });
    }
    for (const b of t.blocks) {
      const item = items[b.id];
      if (!item.reasons.length) {
        item.reasons.push(
          b.active ? 'Keine aktive Regel.' : 'Baustein inaktiv.',
        );
      }
      if (forced.has(b.id) || (pending.has(b.id) && item.mode === 'off')) {
        item.mode = 'check';
      }
    }
    // Collect simultaneous conflicts before downgrading either side.
    const automatic = (b) => items[b.id].mode === 'auto',
      selected = t.blocks.filter(automatic);
    function check(b, reason) {
      items[b.id].mode = 'check';
      warn(items[b.id], reason);
    }
    for (const c of t.categories) {
      const group = selected.filter((b) => b.categoryId === c.id);
      if (group.length > max(c)) {
        for (const b of group) {
          check(b, `${c.label}: höchstens ${max(c)} auswählen.`);
        }
      }
    }
    for (const a of selected) {
      for (const b of selected) {
        if (a.excludes?.includes(b.id)) {
          check(a, `Nicht gemeinsam mit „${b.label}“.`);
          check(b, `Nicht gemeinsam mit „${a.label}“.`);
        }
      }
    }
    for (const b of selected) {
      if (b.requires?.length) {
        check(
          b,
          'Kombination bestätigen: ' +
            b.requires.map((id) => t.blocks.find((x) => x.id === id)?.label || 'Baustein fehlt').join(', '),
        );
      }
    }
    return { items, results, notes };
  }
  Object.assign(p, { judge, describe, factIds, issues, evaluate, validValue: valid });
})(globalThis.HRE.assist, HRE);
