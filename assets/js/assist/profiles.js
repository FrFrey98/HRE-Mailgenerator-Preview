// Deklarative Änderungen werden immer mit der Vorlage kopiert. Kein globaler Fallzustand.
((p, h) => {
  'use strict';
  const dog = 'adoption-hund-de', original = { ...p.facts };
  const familyOf = (t) => (t?.assistance?.profile || t?.preselection || dog).split('@')[0];
  const norm = (s) => s.normalize('NFC').trim().toLowerCase().replace(/\s+/gu, ' ').replace(/[.!]$/, '');
  const custom = (key) => /^extra(?:[1-9]|1[0-2])$/.test(key);
  const excluded = new Set(['first', 'home', 'time', 'pets', 'children', 'inquiry', 'stay', 'outdoors']);
  const factKeys = {
    home: ['housing'],
    time: ['hours'],
    children: ['childCount'],
    pets: ['dogs', 'cats', 'otherPets', 'pets'],
  };
  for (
    const key of [
      'secured',
      'street',
      'safeGarden',
      'vaccinated',
      'travel',
      'alreadyFostering',
      'fosterExperience',
      'stay',
      'compatibleCats',
      'compatibleDogs',
      'outdoors',
    ]
  ) {
    p.facts[key] = { group: 'Haltung und Pflege', label: p.questionLabels[key], type: 'boolean' };
  }
  Object.assign(p.facts.outdoors, {
    type: 'select',
    options: [['inside', 'Haus / Wohnung'], ['safe', 'Gesicherter Freigang'], ['free', 'Freigang']],
  });
  for (let i = 1; i <= 12; i++) {
    p.facts['extra' + i] = { group: 'Eigene Fragen', label: 'Zusatzfrage ' + i, type: 'boolean' };
  }

  // Nur profiltypische Fragen abgrenzen. Gemeinsame Überschriften sind kein Artmerkmal.
  const markers = new Map();
  for (const [family, form] of Object.entries(p.forms)) {
    const other = {};
    for (const [name, candidate] of Object.entries(p.forms)) {
      if (name === family) continue;
      for (const key of candidate.markers) other[name + key] = candidate.questions[key];
    }
    markers.set(family, h.selection.index(other, {}));
    form.aliases ??= { children: [form.questions.children + '?'] };
    if (family === 'adoption-hund-en') form.aliases.leave = [form.questions.leave.replace('’', "'")];
    form.binary ??= Object.keys(form.questions).filter((k) => !excluded.has(k));
  }
  h.selection.foreignMarkers = (family) => markers.get(family);
  const options = (form, key) => {
    if (form.binary.includes(key) || custom(key)) {
      return form === p.forms['adoption-hund-en'] ? ['Yes', 'No'] : ['Ja', 'Nein'];
    }
    if (key === 'outdoors') return ['Haus/Wohnung', 'gesicherter Freigang', 'Freigang'];
    if (key === 'pets') {
      return form === p.forms['adoption-hund-en']
        ? ['Yes, dog/s', 'Yes, cat/s', 'Yes, others', 'No']
        : ['Ja, Hund/e', 'Ja, Katze/n', 'Ja, Sonstige', 'Nein'];
    }
    if (key === 'home') {
      return form === p.forms['adoption-hund-en']
        ? ['Rent', 'Property', 'House', 'Garden', 'Balcony', 'Yard']
        : ['Miete', 'Eigentum', 'Haus', 'Garten', 'Balkon', 'Hof'];
    }
    return [];
  };
  function config(a) {
    const family = familyOf({ assistance: a }), form = p.forms[family];
    const questions = { ...form.questions }, aliases = { ...form.aliases };
    for (const q of a?.questions ?? []) {
      if (custom(q.key)) questions[q.key] = q.prompt;
      aliases[q.key] = [...(aliases[q.key] ?? []), ...q.aliases];
    }
    return { family, questions, aliases, markers: family === dog ? null : form.markers };
  }
  function catalog(t) {
    const { family, questions } = config(t?.assistance);
    const result = family === dog ? { ...original } : {
      incomplete: { ...original.incomplete, help: 'Mehrere zentrale Fragen des gewählten Formulars fehlen.' },
    };
    for (const [key, prompt] of Object.entries(questions)) {
      if (family === dog && !custom(key)) continue;
      for (const id of factKeys[key] ?? [key]) {
        const def = { ...p.facts[id], question: prompt };
        if (id === 'permission') def.label = 'Schriftliche Erlaubnis zur Tierhaltung';
        if (id === 'hours' && family.endsWith('-en')) {
          def.help = 'Stunden oder Spannen mit Einheit, z. B. 3–4 hours. Never entspricht 0.';
        }
        if (custom(id)) def.label = t.assistance.questions.find((q) => q.key === id).title;
        if (id === 'stay') def.help = 'Nur ob eine Antwort vorhanden ist. Dauer im Original prüfen.';
        result[id] = def;
      }
    }
    return result;
  }
  function checkQuestions(a, { record, fail, list, label, string }) {
    const family = familyOf({ assistance: a });
    if (!Object.hasOwn(p.forms, family) || !/^[-a-z]+@[1-9]\d{0,5}$/.test(a.profile)) {
      fail('Unbekanntes Fragebogenprofil.');
    }
    const form = p.forms[family], seen = new Set(), reserved = new Set();
    for (const f of Object.values(p.forms)) {
      for (const text of [...Object.values(f.questions), ...Object.values(f.aliases).flat()]) {
        reserved.add(norm(text));
      }
    }
    const safe = (s, max) => string(max)(s) && s.trim() === s && s.length > 0 && !/[\p{C}<>@{}]/u.test(s);
    const titles = new Set(Object.values(p.facts).map((d) => norm(d.label)));
    function reserve(text) {
      if (
        !safe(text, 240) || text.length < 5 ||
        /^[*•▪–-]|[:：]$|\b(?:vorname|nachname|name|telefon|anschrift|straße|strasse|geburtsdatum|adresse|e-mail|email|address|partner|street|phone|kontakt|plz|wohnort|personal details|persönliche angaben)\b/iu
          .test(text)
      ) fail('Bitte eine allgemeine Frage ohne Kontakt- oder Namensfelder verwenden.');
      const key = norm(text);
      const shadows = (short, long) => {
        if (!long.startsWith(short)) return false;
        const tail = long.slice(short.length);
        return /^\s*[:：]/.test(tail) || (short.endsWith('?') && tail.startsWith(' '));
      };
      if (
        reserved.has(key) || [...reserved].some((existing) => shadows(key, existing) || shadows(existing, key))
      ) fail('Diese Frage ist bereits vergeben. Bitte eine eindeutige Formulierung wählen.');
      reserved.add(key);
    }
    for (const q of a.questions ?? []) {
      record(q, 'Frage', { key: label, aliases: list(12), answers: list(30) }, {
        prompt: string(240),
        title: label,
      });
      if (seen.has(q.key)) fail('Jede Frage nur einmal anpassen.');
      seen.add(q.key);
      if (custom(q.key)) {
        if (!safe(q.title, 80) || titles.has(norm(q.title))) {
          fail('Bitte eine kurze, eindeutige Bezeichnung angeben.');
        }
        titles.add(norm(q.title));
        reserve(q.prompt);
      } else if (
        !Object.hasOwn(form.questions, q.key) || q.key === 'first' || q.prompt !== undefined ||
        q.title !== undefined
      ) fail('Frage gehört nicht zum gewählten Profil oder ist geschützt.');
      for (const alias of q.aliases) reserve(alias);
      const choices = options(form, q.key),
        used = new Set([...choices, 'Ja', 'Nein', 'Yes', 'No', 'Unsicher', 'Unsure'].map(norm));
      for (const answer of q.answers) {
        record(answer, 'Antwortvariante', { text: label, value: label });
        if (
          !safe(answer.text, 100) || !choices.includes(answer.value) || !norm(answer.text) ||
          used.has(norm(answer.text))
        ) fail('Bitte jede Antwortvariante genau einer zulässigen Bedeutung zuordnen.');
        used.add(norm(answer.text));
      }
    }
  }
  function recognize(text, region, a, onInquiry) {
    const profile = config(a), form = p.forms[profile.family];
    const fields = h.selection.read(text, { ...profile, onInquiry });
    for (const q of a.questions ?? []) {
      const f = fields[q.key];
      const variant = f.kind === 'found' && q.answers.find((x) => norm(x.text) === norm(f.raw));
      if (variant) f.answer = norm(variant.value);
    }
    const isDog = profile.family === dog, out = isDog ? p.dogFacts(fields, region) : {};
    const english = profile.family === 'adoption-hund-en';
    const binary = (value) =>
      value === (english ? 'yes' : 'ja') ? 'yes' : value === (english ? 'no' : 'nein') ? 'no' : undefined;
    for (const [key, f] of Object.entries(fields)) {
      if (isDog && !custom(key)) continue;
      function set(id, value, kind) {
        if (f.kind !== 'found') kind = f.kind;
        kind ??= value == null ? 'uncertain' : 'clear';
        out[id] = {
          kind,
          value: kind === 'clear' ? value : id === 'pets' ? [] : '',
          sources: f.source && key !== 'first' && key !== 'stay' ? [f.source] : [],
        };
      }
      const value = f.answer;
      if (key === 'first') {
        const first = /^\p{L}[\p{L}\p{M}’'-]{0,49}$/u.test(f.raw) &&
            !/^(?:herr|frau|mr|mrs|ms|miss|dr|prof|neutral|keine|unknown|none|nein|ja|yes|no)$/i.test(value)
          ? f.raw
          : undefined;
        set(key, first);
      } else if (key === 'inquiry') set(key, f.present ? 'yes' : 'no');
      else if (key === 'stay') set(key, 'yes');
      else if (key === 'children') set('childCount', /^\d{1,2}$/.test(value) ? String(+value) : undefined);
      else if (key === 'time') {
        const duration = english
          ? /^(?:never|not at all)$/.test(value)
            ? '0'
            : /^\d{1,2}(?:[.,]\d{1,2})?(?:\s*[-–]\s*\d{1,2}(?:[.,]\d{1,2})?)?\s*(?:h|hours?|hrs?)$/.test(value)
            ? h.normalizeDuration(value.replace(/\s*(?:h|hours?|hrs?)$/, ''))
            : null
          : h.selection.duration(value);
        set('hours', duration);
      } else if (key === 'outdoors') {
        set(
          key,
          new Map([['haus/wohnung', 'inside'], ['gesicherter freigang', 'safe'], ['freigang', 'free']]).get(value),
        );
      } else if (key === 'home' || key === 'pets') {
        const choices = options(form, key).map(norm);
        const parts = value.replace(/(^|[,;\n]\s*)(?:ja|yes),[ \t]*/g, '$1').split(/\s*[,;\n]\s*/);
        const ids = parts.map((v) => choices.findIndex((x) => x.replace(/^(?:ja|yes),\s*/, '') === v));
        if (key === 'home') {
          const rent = ids.includes(0), own = ids.includes(1);
          set(
            'housing',
            !ids.includes(-1) && rent !== own ? rent ? 'rent' : 'own' : undefined,
            rent && own ? 'conflict' : undefined,
          );
        } else {
          const conflict = ids.includes(3) && ids.some((i) => i >= 0 && i !== 3);
          const state = conflict ? 'conflict' : ids.includes(-1) ? 'uncertain' : 'clear';
          for (const [i, id] of ['dogs', 'cats', 'otherPets'].entries()) {
            set(id, ids.includes(i) ? 'yes' : 'no', state);
          }
          set('pets', ['dogs', 'cats', 'other'].filter((_, i) => ids.includes(i)), state);
        }
      } else {
        const parts = value.split(/\s*[,;\n]\s*/).map(binary);
        set(key, binary(value), parts.includes('yes') && parts.includes('no') ? 'conflict' : undefined);
      }
    }
    if (!isDog) {
      if (out.housing.value === 'own' && out.permission.kind === 'missing') out.permission.kind = 'skip';
      if (out.safeGarden?.kind === 'missing' && ['inside', 'free'].includes(out.outdoors.value)) {
        out.safeGarden.kind = 'skip';
      }
      if (
        out.secured?.kind === 'missing' && out.housing.kind === 'clear' && !fields.home.answer.includes('balkon')
      ) out.secured.kind = 'skip';
      const missing = ['time', 'pets', 'home', 'pickup'].filter((key) => fields[key].kind === 'missing');
      out.incomplete = { kind: 'clear', value: missing.length >= 2 ? 'yes' : 'no', sources: [] };
    }
    return out;
  }
  Object.assign(p, {
    catalog,
    checkQuestions,
    recognize,
    profileConfig: config,
    profileFamily: familyOf,
    answerOptions: options,
    customQuestion: custom,
  });
})(globalThis.HRE.assist, HRE);
