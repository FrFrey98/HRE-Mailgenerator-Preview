((p, h) => {
  'use strict';
  // Adapter ausschließlich für die mitgelieferte Erkennungsfassung 1.
  const profile = h.selection;
  const { evaluate, read } = profile;
  const profileId = 'adoption-hund-de@1';
  p.hasRecognition = (id) =>
    id !== profileId
      ? Boolean(p.forms && typeof id === 'string' && id.endsWith('@1') && Object.hasOwn(p.forms, id.slice(0, -2)))
      : profile.profileVersion === 1 &&
        (profile.profile === undefined || profile.profile === id);
  p.inquiryFallback = 'Fragen oder Anregungen: Bitte den Eintrag am Ende der Selbstauskunft lesen.';
  const facts = p.facts = {};
  const regions = {
    BW: 'Baden-Württemberg',
    BY: 'Bayern',
    BE: 'Berlin',
    BB: 'Brandenburg',
    HB: 'Bremen',
    HH: 'Hamburg',
    HE: 'Hessen',
    MV: 'Mecklenburg-Vorpommern',
    NI: 'Niedersachsen',
    NW: 'Nordrhein-Westfalen',
    RP: 'Rheinland-Pfalz',
    SL: 'Saarland',
    SN: 'Sachsen',
    ST: 'Sachsen-Anhalt',
    SH: 'Schleswig-Holstein',
    TH: 'Thüringen',
    abroad: 'Ausland',
    other: 'Anderes Bundesland',
    unknown: 'Unbekannt',
  };
  function define(group, rows) {
    for (const [id, label, key = id, type = 'boolean', options, help] of rows) {
      facts[id] = {
        label,
        group,
        type,
        question: profile.questions[key],
        help,
        ...(options ? { options: Object.entries(options) } : {}),
      };
    }
  }
  define('Person', [[
    'first',
    'Vorname',
    'first',
    'text',
    null,
    'Nur für die persönliche Anrede.',
  ]]);
  define('Alltag und Alleinsein', [
    [
      'hours',
      'Tägliche Dauer des Alleinseins',
      'time',
      'duration',
      null,
      'Nur eindeutige Stunden oder Spannen mit Einheit, z. B. 3–5 Stunden. Nie entspricht 0.',
    ],
    ['timing', 'Art der Zeitangabe', 'time', 'select', {
      exact: 'Eindeutig',
      estimate: 'Schätzung',
      upper: 'Obergrenze',
      lower: 'Untergrenze',
      variable: 'Wechselnd',
      usual: 'Üblicherweise',
      phase: 'Phasen',
      unknown: 'Unklar',
    }],
  ]);
  define('Wohnen', [
    ['housing', 'Wohnverhältnis', 'home', 'select', {
      rent: 'Miete',
      own: 'Eigentum',
    }],
    ['permission', 'Schriftliche Erlaubnis zur Hundehaltung'],
    ['dwelling', 'Wohnform', 'home', 'select', {
      house: 'Haus',
      flat: 'Wohnung',
    }],
    ['garden', 'Garten', 'home'],
    ['balcony', 'Balkon', 'home'],
    ['yard', 'Hof', 'home'],
  ]);
  define('Haushalt und Familie', [
    [
      'children',
      'Minderjährige im Haushalt',
      'ages',
      'boolean',
      null,
      'Aus Haushalt, Kinderzahl und Alter; Besuche getrennt prüfen.',
    ],
    ['childCount', 'Anzahl Kinder', 'children', 'integer'],
    ['youngest', 'Jüngstes Alter in Jahren', 'ages', 'integer'],
    ['oldest', 'Höchstes Alter in Jahren', 'ages', 'integer'],
    ['agesComplete', 'Altersliste entspricht Kinderzahl', 'ages'],
    ['visits', 'Regelmäßiger Kinderbesuch', 'household'],
  ]);
  define('Tiere', [
    ['dogs', 'Hunde im Haushalt', 'pets'],
    ['cats', 'Katzen im Haushalt', 'pets'],
    ['dogCount', 'Anzahl Hunde', 'dogs', 'integer'],
    ['catCount', 'Anzahl Katzen', 'cats', 'integer'],
    ['pets', 'Aktuelle Tierarten', 'pets', 'multi', {
      dogs: 'Hunde',
      cats: 'Katzen',
      other: 'Andere Tiere',
    }],
    ['otherPets', 'Andere Tiere genannt', 'pets'],
  ]);
  define('Eingewöhnung', [
    ['leave', 'Urlaub geplant'],
    [
      'period',
      'Urlaubsdauer',
      'leave',
      'period',
      null,
      'Tage oder Wochen, auch als Spanne.',
    ],
    ['homeOffice', 'Homeoffice', 'leave'],
    ['alternating', 'Abwechselnde Betreuung', 'leave'],
  ]);
  define('Training', [['training', 'Trainerhilfe geplant'], [
    'trainer',
    'Konkrete Auswahl getroffen',
    'trainer',
    'boolean',
    null,
    'Namen werden nicht ausgewertet. Konkrete Auswahl bitte bestätigen.',
  ]]);
  define('Bewerbungen', [['application', 'Aktuelle weitere Bewerbung'], [
    'organization',
    'Organisation: Eintrag vorhanden',
  ], ['ended', 'Bewerbung beendet', 'organization']]);
  define('Betreuung und Veränderungen', [
    ['care', 'Anderweitige Betreuung möglich'],
    ['move', 'Umzug oder Umbau geplant'],
    ['pickup', 'Abholung möglich'],
  ]);
  define('Sachkunde', [[
    'region',
    'Wohnsitz',
    'region',
    'select',
    regions,
    'Nur manuelle Auswahl, keine Ortszuordnung.',
  ], ['certificate', 'Nachweis laut Selbstauskunft']]);
  define('Offene Fragen und Vollständigkeit', [[
    'inquiry',
    'Fragen oder Anregungen vorhanden',
  ], [
    'incomplete',
    'Mehrere zentrale Fragen fehlen',
    'incomplete',
    'boolean',
    null,
    'Mindestens zwei von Alleinsein, Training, Haustieren und Bewerbung fehlen.',
  ]]);

  const yes = (b) => b ? 'yes' : 'no';
  const words = { ein: 1, eine: 1, zwei: 2, drei: 3, vier: 4 };
  p.extract = (text, region = '', id = profileId, onInquiry) => {
    const binding = typeof id === 'string' ? { profile: id } : id;
    if (!p.hasRecognition(binding.profile)) {
      throw Error('Erkennungsfassung nicht verfügbar. Bitte manuell bearbeiten.');
    }
    if (p.recognize) return p.recognize(text, region, binding, onInquiry);
    return p.dogFacts(read(text), region);
  };
  p.dogFacts = (f, region) => {
    const { items, values } = evaluate('', region, f);
    const out = {};
    function set(id, keys, value, kind, reason) {
      const fields = keys.split(' ').filter(Boolean).map((k) => f[k]);
      if (fields.some((a) => a.kind === 'conflict')) kind = 'conflict';
      kind ??= value != null
        ? 'clear'
        : fields.some((a) => a.kind === 'found')
        ? 'uncertain'
        : fields.some((a) => a.kind === 'empty')
        ? 'empty'
        : 'missing';
      out[id] = {
        kind,
        value: kind === 'clear' ? value : (facts[id].type === 'multi' ? [] : ''),
        sources: fields.map((a) => a.source).filter(Boolean),
        reason,
      };
    }
    function from(id, block, positive = true) {
      const { mode, kind, sources, reason } = items[block];
      const clear = kind === 'clear' || kind === 'skip';
      out[id] = {
        value: clear ? yes((mode === 'auto') === positive) : '',
        kind: clear ? 'clear' : kind,
        sources,
        reason,
      };
    }
    const binary = (k) => f[k].answer === 'ja' ? 'yes' : f[k].answer === 'nein' ? 'no' : undefined;
    function mention(id, key, pattern, negative) {
      const segments = f[key].answer.split(/\s*(?:[,;\n]| und )\s*/);
      const pos = segments.some((v) => pattern.test(v)),
        neg = negative && segments.some((v) => negative.test(v));
      set(
        id,
        key,
        pos ? 'yes' : neg ? 'no' : undefined,
        pos && neg ? 'conflict' : !pos && !neg && f[key].kind === 'found' ? 'missing' : undefined,
      );
    }
    set('first', 'first', values.vorname);
    for (const id of ['care', 'move', 'pickup', 'certificate']) {
      set(id, id, binary(id));
    }
    set(
      'inquiry',
      'inquiry',
      f.inquiry.kind === 'found' ? yes(f.inquiry.present) : undefined,
    );
    set('region', '', Object.hasOwn(regions, region) ? region : undefined);
    set(
      'incomplete',
      '',
      yes(
        ['time', 'training', 'application', 'pets'].filter((k) => f[k].kind === 'missing').length >= 2,
      ),
    );
    const time = items.allein_sein;
    set('hours', 'time', values.stunden ?? '0', time.kind, time.reason);
    const timing = [
      ['estimate', /^(ca\.?|circa|etwa|ungefähr|rund)/],
      ['upper', /^(höchstens|max|bis zu)/],
      ['lower', /^(mindestens|min\.)/],
      ['phase', /anfangs|zunächst|später/],
      ['usual', /meist|üblicherweise|normalerweise/],
      ['variable', /wechsel|schicht|unterschiedlich|je nach|montags/],
    ];
    set(
      'timing',
      'time',
      time.kind === 'clear'
        ? 'exact'
        : f.time.answer
        ? (timing.find(([, re]) => re.test(f.time.answer))?.[0] ?? 'unknown')
        : undefined,
    );

    const home = f.home.answer.split(/\s*(?:[,;\n]| und )\s*/).filter((v) =>
      !['haus', 'garten', 'balkon', 'hof'].includes(v)
    ).join(' ').replace(/^(wohnung|haus) \((zur miete|eigentum)\)$/, '$2');
    const rent =
      /^(?:(?:haus|wohnung|mietwohnung|einfamilienhaus|ich wohne|ich lebe) )?(?:zur miete|miete|gemietet|mietwohnung|miethaus)$/
        .test(home);
    const own = /^(?:eigentum|eigenheim|eigentumswohnung|eigenes haus|(?:wohnung|haus) im eigentum)$/
      .test(home);
    const review = items.vermieter_liegt_vor;
    set(
      'housing',
      'home',
      rent ? 'rent' : own ? 'own' : undefined,
      !rent && !own && review.mode === 'check'
        ? (review.kind === 'conflict' ? 'conflict' : 'uncertain')
        : undefined,
    );
    set(
      'permission',
      'permission',
      review.mode === 'auto'
        ? 'yes'
        : items.vermieter_liegt_nicht_vor.mode === 'auto'
        ? 'no'
        : binary('permission'),
      own && f.permission.kind === 'missing' ? 'skip' : own ? 'conflict' : undefined,
      review.reason,
    );
    const house = /\b(?:haus|einfamilienhaus|miethaus)\b/.test(f.home.answer),
      flat = /\b(?:wohnung|mietwohnung|eigentumswohnung)\b/.test(f.home.answer);
    set(
      'dwelling',
      'home',
      house ? 'house' : flat ? 'flat' : undefined,
      house && flat ? 'conflict' : undefined,
    );
    for (
      const [key, noun] of [['garden', 'garten'], ['balcony', 'balkon'], [
        'yard',
        'hof',
      ]]
    ) {
      mention(
        key,
        'home',
        new RegExp(`^(?:mit )?${noun}$`),
        new RegExp(`^(?:ohne|kein) ${noun}$`),
      );
    }

    from('children', 'kinder');
    const count = /^(nein|keine(?: kinder)?)$/.test(f.children.answer)
      ? '0'
      : f.children.answer.match(/^(\d{1,2})(?: kind(?:er)?)?$/)?.[1];
    const childConflict = out.children.kind === 'conflict';
    set('childCount', 'children', count, childConflict ? 'conflict' : undefined);
    const ages = f.ages.answer.replace(/\s*jahre?(?: alt)?/g, '').split(
      /\s*(?:[,;\n]| und )\s*/,
    );
    const known = ages.every((a) => /^\d{1,2}$/.test(a));
    const ageKind = childConflict
      ? 'conflict'
      : count === '0'
      ? 'skip'
      : out.children.kind === 'uncertain'
      ? 'uncertain'
      : undefined;
    for (const [id, fn] of [['youngest', Math.min], ['oldest', Math.max]]) {
      set(id, 'ages', known ? String(fn(...ages)) : undefined, ageKind);
    }
    set(
      'agesComplete',
      'children ages',
      count && known ? yes(+count === ages.length) : undefined,
      childConflict ? 'conflict' : count === '0' ? 'skip' : undefined,
    );
    mention(
      'visits',
      'household',
      /^(?:regelmäßig(?:er)? (?:besuch von )?(?:enkel)?kinder(?:n|besuch)?|(?:enkel)?kinder regelmäßig zu besuch)$/,
    );

    from('dogs', 'hunde');
    from('cats', 'katzen');
    for (
      const [id, key, noun] of [
        ['dogCount', 'dogs', 'hund|hunde|hündin|rüde'],
        ['catCount', 'cats', 'katze|katzen|kater'],
      ]
    ) {
      const n = f[key].answer.match(
        new RegExp(`^(\\d{1,2}|ein|eine|zwei|drei)(?: (?:${noun}))?$`),
      )?.[1];
      set(
        id,
        key,
        n ? String(words[n] ?? +n) : undefined,
        ['conflict', 'uncertain'].includes(out[key].kind)
          ? out[key].kind
          : out[key].value === 'no' && !n
          ? 'skip'
          : undefined,
      );
    }
    mention(
      'otherPets',
      'pets',
      /^(andere|sonstige|andere tiere|kaninchen|vögel|pferde|hamster|meerschweinchen)$/,
    );
    const types = ['dogs', 'cats'].filter((k) => out[k].value === 'yes');
    if (out.otherPets.value === 'yes') types.push('other');
    const kinds = [out.dogs.kind, out.cats.kind];
    set(
      'pets',
      'pets dogs cats other',
      types,
      kinds.includes('conflict')
        ? 'conflict'
        : kinds.includes('uncertain')
        ? 'uncertain'
        : kinds.every((k) => k === 'clear')
        ? 'clear'
        : types.length || f.pets.kind === 'found'
        ? 'uncertain'
        : f.pets.kind,
    );

    from('leave', 'kein_urlaub_homeoffice', false);
    const period = f.leave.answer.match(
      /^(?:ja,? )?([1-9]\d?|ein|eine|zwei|drei|vier)(?:\s*(?:bis|–|-)\s*([1-9]\d?))?\s*(tage?|wochen?)$/,
    );
    if (period) {
      const [, start, end, unit] = period, n = words[start] ?? +start;
      set(
        'period',
        'leave',
        end && +end < n
          ? undefined
          : `${n}${end ? '–' + end : ''} ${
            unit.startsWith('w') ? (+(end ?? n) === 1 ? 'Woche' : 'Wochen') : (+(end ?? n) === 1 ? 'Tag' : 'Tage')
          }`,
      );
    } else {
      set(
        'period',
        'leave',
        undefined,
        out.leave.value === 'no' ? 'skip' : f.leave.answer === 'ja' ? 'missing' : undefined,
      );
    }
    mention(
      'homeOffice',
      'leave',
      /^(?:ich arbeite im )?homeoffice$/,
      /^kein homeoffice$/,
    );
    mention('alternating', 'leave', /^(wir wechseln uns ab|abwechselnd)$/);
    from('training', 'kein_hundetrainer', false);
    const trainer = items.hundetrainer_kein_name;
    set(
      'trainer',
      'trainer',
      trainer.mode === 'auto' ? 'no' : undefined,
      trainer.kind === 'clear' && f.trainer.kind === 'empty'
        ? 'empty'
        : trainer.kind === 'clear'
        ? undefined
        : trainer.kind,
      trainer.reason,
    );
    from('application', 'andere_organisation');
    set(
      'organization',
      'organization',
      f.organization.raw ? 'yes' : undefined,
      out.application.value === 'no' ? 'skip' : undefined,
    );
    mention(
      'ended',
      'organization',
      /^(?:bewerbung )?(abgesagt|abgelehnt|erledigt|zurückgezogen|beendet)$/,
    );
    return out;
  };
  // Immer von der ursprünglichen Erkennung ausgehen. So ist Zurücksetzen umkehrbar.
  // Abgeleitete Werte nur fortschreiben, wenn sie sich sicher bestimmen lassen.
  p.corrected = (base, edits) => {
    const result = { ...base, ...edits };
    if (base.incomplete) result.incomplete = base.incomplete;
    const changed = (key) => Object.hasOwn(edits, key);
    const value = (key) => result[key]?.kind === 'clear' ? result[key].value : undefined;
    function derive(key, next, kind = 'clear') {
      const current = result[key];
      if (changed(key)) {
        if (kind === 'uncertain' || (kind === 'clear' && JSON.stringify(value(key)) === JSON.stringify(next))) {
          return;
        }
        kind = 'conflict';
      }
      result[key] = {
        kind,
        value: kind === 'clear' ? next : key === 'pets' ? [] : '',
        sources: current?.sources ?? [],
      };
    }
    const species = [['dogs', 'dogCount', 'dogs'], ['cats', 'catCount', 'cats'], ['otherPets', null, 'other']];
    const list = value('pets');
    for (const [key, count, type] of species) {
      if (changed('pets') && Array.isArray(list)) derive(key, list.includes(type) ? 'yes' : 'no');
      if (!count) continue;
      if (changed(count) && value(count) != null) {
        const presence = Number(value(count)) > 0 ? 'yes' : 'no';
        if (changed('pets') && presence !== value(key)) derive(key, '', 'conflict');
        else derive(key, presence);
      }
      if (changed(key) || changed('pets')) {
        if (value(key) === 'no' && value(count) !== '0') derive(count, '', 'skip');
        else if (value(key) === 'yes' && !Number(value(count))) derive(count, '', 'uncertain');
      }
    }
    if (!changed('pets') && species.some(([key, count]) => changed(key) || changed(count))) {
      const types = species.filter(([key]) => value(key) === 'yes').map(([, , type]) => type);
      const uncertain = !value('dogs') || !value('cats') ||
        ['conflict', 'uncertain'].includes(result.otherPets?.kind);
      derive('pets', types, uncertain ? 'uncertain' : 'clear');
    }
    if (changed('hours')) derive('timing', 'exact', value('hours') ? 'clear' : 'uncertain');
    if (changed('timing') && value('timing') !== 'exact') derive('hours', '', 'uncertain');
    for (
      const [key, dependent, skip] of [['leave', 'period', 'no'], ['housing', 'permission', 'own'], [
        'training',
        'trainer',
        'no',
      ]]
    ) {
      if (!changed(key)) continue;
      if (value(key) === skip) derive(dependent, '', 'skip');
      else if (result[dependent]?.kind === 'skip') derive(dependent, '', 'uncertain');
    }
    if (changed('outdoors') && base.safeGarden) {
      if (['inside', 'free'].includes(value('outdoors'))) derive('safeGarden', '', 'skip');
      else if (result.safeGarden?.kind === 'skip') derive('safeGarden', '', 'uncertain');
    }
    if (changed('childCount') || changed('youngest') || changed('oldest')) {
      derive('agesComplete', '', 'uncertain');
      if (value('childCount') === '0') {
        for (const key of ['youngest', 'oldest']) derive(key, '', 'skip');
        derive('children', 'no');
      } else derive('children', '', 'uncertain');
    }
    return result;
  };

  p.systemRules = () => {
    const rules = [];
    const eq = (fact, value = 'yes', op = 'eq') => ({ fact, value, op });
    const state = (fact, value) => eq(fact, value, 'state');
    const doubtful = (f) => [state(f, 'conflict'), state(f, 'uncertain')];
    function add(target, name, items, effect = 'auto', match = 'all') {
      rules.push({
        id: `system_${target}_${effect}`,
        name,
        enabled: true,
        target,
        when: { match, items },
        effect,
      });
    }
    function pair(id, name, conditions, checks) {
      add(id, name, conditions);
      add(id, `${name} · Angaben prüfen`, checks, 'check', 'any');
    }
    for (
      const [target, label, key, value] of [
        ['kinder', 'Minderjährige im Haushalt', 'children'],
        ['hunde', 'Hunde im Haushalt', 'dogs'],
        ['katzen', 'Katzen im Haushalt', 'cats'],
        ['kein_urlaub_homeoffice', 'Kein Urlaub', 'leave', 'no'],
        ['kein_hundetrainer', 'Keine Trainerhilfe', 'training', 'no'],
        ['andere_organisation', 'Weitere Bewerbung', 'application'],
      ]
    ) pair(target, label, [eq(key, value)], doubtful(key));
    pair(
      'allein_sein',
      'Tägliches Alleinsein',
      [eq('hours', '0', 'gt')],
      doubtful('hours'),
    );
    pair('hundetrainer_kein_name', 'Trainerwahl offen', [
      eq('training'),
      // Wie in Fassung 1 nur zusammen mit ausdrücklich geplanter Trainerhilfe.
      { match: 'any', items: [eq('trainer', 'no'), state('trainer', 'empty')] },
    ], [...doubtful('training'), ...doubtful('trainer'), {
      match: 'all',
      items: [eq('training'), state('trainer', 'missing')],
    }]);
    for (
      const [target, name, value] of [[
        'vermieter_liegt_vor',
        'Miete mit Erlaubnis',
        'yes',
      ], ['vermieter_liegt_nicht_vor', 'Miete ohne Erlaubnis', 'no']]
    ) {
      pair(target, name, [eq('housing', 'rent'), eq('permission', value)], [
        ...doubtful('housing'),
        state('housing', 'empty'),
        ...doubtful('permission'),
        state('permission', 'empty'),
        {
          match: 'all',
          items: [eq('housing', 'rent'), state('permission', 'missing')],
        },
      ]);
    }
    for (
      const [id, key] of [['sachkunde_nrw', 'NW'], [
        'sachkunde_niedersachsen',
        'NI',
      ]]
    ) {
      add(
        id,
        `Sachkunde ${regions[key]} selbst prüfen`,
        [eq('region', key)],
        'check',
      );
    }
    function note(key, name, note, items, match = 'all') {
      rules.push({
        id: `note_${key}`,
        enabled: true,
        name,
        note,
        target: '',
        effect: 'note',
        level: 'check',
        when: { match, items },
      });
    }
    note(
      'pickup',
      'Abholung',
      'Abholung: Bitte die offenen Punkte im Original prüfen.',
      [eq('pickup', 'no'), state('pickup', 'uncertain')],
      'any',
    );
    note(
      'move',
      'Veränderungen',
      'Umzug oder Umbau angegeben. Gibt es dazu Klärungsbedarf?',
      [eq('move')],
    );
    note(
      'care',
      'Betreuung',
      'Betreuung bei Krankheit oder Urlaub: Bitte die Antwort prüfen.',
      [eq('care', 'no')],
    );
    note(
      'inquiry',
      'Fragen oder Anregungen',
      p.inquiryFallback,
      [eq('inquiry')],
    );
    note(
      'otherPets',
      'Weitere Haustiere',
      'Weitere Haustiere: Ist eine individuelle Rückfrage zur Zusammenführung sinnvoll?',
      [eq('otherPets'), eq('dogs', 'no'), eq('cats', 'no')],
    );
    // Die Vollständigkeitsprüfung bleibt eine nicht deaktivierbare Systemprüfung.
    return rules;
  };
  p.examples = profile.examples.filter((_, i) => i !== 8 && i !== 9).map((
    [name, text],
  ) => ({ name, text, group: 'Überblick' }));
  for (
    const [key, group, values] of [
      ['time', 'Alleinsein', [
        'Nie',
        '30 Minuten',
        '1,5 Stunden',
        '3–5 Stunden',
        'höchstens 4 Stunden',
        'ca. 3 Stunden',
        'wechselnd',
        '0–2 Stunden',
        '',
      ]],
      ['leave', 'Eingewöhnung', [
        'Nein',
        'Ja, eine Woche',
        'Ja, 10 Tage',
        'Ja, 2–3 Wochen',
        'Nein, Homeoffice',
        'Nein, wir wechseln uns ab',
      ]],
      ['pets', 'Tiere', [
        'Hund/e',
        'Katze/n',
        'Sonstige',
        '2 Hunde und 3 Katzen',
        'Früher eine Katze',
      ]],
      ['ages', 'Familie', [
        '17 Jahre',
        '18 Jahre',
        '6 und 19 Jahre',
        '3 Monate',
      ]],
      ['trainer', 'Training', ['Noch offen', 'Hundeschule Testwiese', '']],
      ['organization', 'Bewerbungen', ['Abgesagt', 'Beispielverein']],
      ['permission', 'Wohnen', ['Nur mündlich', '']],
    ]
  ) {
    for (const value of values) {
      const fields = {
        first: 'Lina',
        time: 'Nie',
        leave: 'Ja',
        pets: 'Nein',
        training: 'Nein',
        application: 'Nein',
        ...({
          ages: { household: 'Kinder' },
          trainer: { training: 'Ja' },
          organization: { application: 'Ja' },
          permission: { home: 'Miete' },
        }[key]),
        [key]: value,
      };
      const text = Object.entries(fields).map(([k, v]) => profile.questions[k] + '\n' + v).join('\n\n');
      p.examples.push({
        group,
        name: `${group}: ${value || 'Unbeantwortet'}`,
        text,
      });
    }
  }
})(globalThis.HRE.assist, HRE);
