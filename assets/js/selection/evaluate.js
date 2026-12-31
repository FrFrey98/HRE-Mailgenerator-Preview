((p, app) => {
  const durationWords = new Map([
    ['eine halbe stunde', '0,5'],
    ['eineinhalb stunden', '1,5'],
    ['eine stunde', '1'],
    ['eine viertelstunde', '0,25'],
  ]);
  const wholeHours = [
    'null',
    'eine',
    'zwei',
    'drei',
    'vier',
    'fünf',
    'sechs',
    'sieben',
    'acht',
    'neun',
    'zehn',
    'elf',
    'zwölf',
    'dreizehn',
    'vierzehn',
    'fünfzehn',
    'sechzehn',
    'siebzehn',
    'achtzehn',
    'neunzehn',
    'zwanzig',
    'einundzwanzig',
    'zweiundzwanzig',
    'dreiundzwanzig',
    'vierundzwanzig',
  ];
  for (const [hours, word] of wholeHours.entries()) {
    if (hours !== 1) durationWords.set(`${word} stunden`, String(hours));
  }
  function duration(answer) {
    const text = answer.toLowerCase().trim().replace(/\.$/, '');
    if (
      /^(nie|gar nicht|überhaupt nicht|niemals|nicht|nein|der hund wäre nicht allein|der hund ist nie alleine?|0)$/
        .test(text)
    ) {
      return '0';
    }
    if (durationWords.has(text)) return durationWords.get(text);
    const half = text.match(/^(\d{1,2})½\s*(?:stunden?|std|h)$/);
    if (half) return app.normalizeDuration(String(Number(half[1]) + 0.5));
    const range = text.match(/^([a-zäöüß]+) bis ([a-zäöüß]+) stunden$/);
    if (range) {
      const limits = range.slice(1).map((word) => wholeHours.indexOf(word));
      return limits.includes(-1) ? null : app.normalizeDuration(limits.join('-'));
    }
    const minutes = text.match(
      /^(?:(\d{1,2})\s*(?:stunden?|h|std\.?)(?: und |\s*))?(\d{1,4})\s*(?:minuten?|min)$/,
    );
    if (minutes) {
      const [, hours, m] = minutes;
      if (hours && +m >= 60 || +m % 3 !== 0) return null;
      return app.normalizeDuration(String((Number(hours || 0) * 60 + Number(m)) / 60));
    }
    const hours = text.match(
      /^(\d{1,2}(?:[.,]\d{1,2})?)(?:\s*(?:stunden?|std\.?|h)?\s*(?:-|–|bis)\s*(\d{1,2}(?:[.,]\d{1,2})?))?\s*(?:stunden?|std|h)$/,
    );
    return hours ? app.normalizeDuration(hours.slice(1).filter(Boolean).join('-')) : null;
  }
  const yesNo = (field) => field.kind === 'found' && /^(ja|nein)$/.test(field.answer) ? field.answer : null;
  const stateNames = {
    missing: 'Nicht gefunden',
    empty: 'Unbeantwortet',
    skip: 'Nicht zutreffend',
    conflict: 'Widersprüchlich',
    uncertain: 'Unsicher',
    clear: 'Eindeutig',
  };
  const split = (value) => value.split(/\s*(?:[,;\n]| und )\s*/).filter(Boolean);
  function timeReview(answer) {
    if (/^(?:ca\.?|circa|etwa|ungefähr|rund)\s*\S/.test(answer)) {
      return 'Die Dauer ist nur ungefähr angegeben. Bitte prüfen und Stunden selbst eintragen.';
    }
    if (/^(?:höchstens|max\.?|maximal|bis zu)\s*\S/.test(answer)) {
      return 'Eine Obergrenze ist keine feste tägliche Dauer. Bitte selbst prüfen.';
    }
    if (/schicht|wechsel|unterschiedlich|je nach/.test(answer)) {
      return 'Möglicherweise wechselnde Zeiten. Bitte die tägliche Dauer selbst klären.';
    }
    return 'Dauer, Einheit oder Regelmäßigkeit prüfen. Stunden selbst eintragen.';
  }
  function internalNotes(f) {
    const notes = [];
    if (['unsicher', 'nein'].includes(f.pickup.answer)) {
      notes.push('Abholung: Bitte die offenen Punkte im Original prüfen.');
    }
    if (yesNo(f.move) === 'ja') notes.push('Umzug oder Umbau angegeben. Gibt es dazu Klärungsbedarf?');
    if (yesNo(f.care) === 'nein') notes.push('Betreuung bei Krankheit oder Urlaub: Bitte die Antwort prüfen.');
    if (f.inquiry.present) {
      notes.push('Fragen oder Anregungen: Bitte den Eintrag am Ende der Selbstauskunft lesen.');
    }
    return notes;
  }
  function evaluate(text, region = '', f = p.read(text)) {
    const items = {}, values = {}, notes = internalNotes(f);
    function put(id, mode, reason, keys, kind) {
      const fields = keys.map((key) => f[key]);
      if (fields.some((field) => field.kind === 'conflict')) {
        mode = 'check';
        kind = 'conflict';
        reason = 'Die Frage kommt mehrfach vor. Bitte im Original prüfen.';
      }
      kind ??= mode === 'check' ? 'uncertain' : 'clear';
      items[id] = { mode, reason, kind, sources: fields.map((field) => field.source).filter(Boolean) };
    }
    const missing = (id, key) => put(id, 'off', 'Keine verwertbare Antwort gefunden.', [key], f[key].kind);
    if (['training', 'time', 'pets', 'application'].filter((key) => f[key].kind === 'missing').length >= 2) {
      notes.push('Mehrere zentrale Fragen fehlen. Bitte prüfen, ob der Fragebogen vollständig ist.');
    }
    const first = f.first.raw;
    if (
      f.first.kind === 'found' && first.length <= 60 &&
      /^\p{L}[\p{L}\p{M}]*(?:[’'-]\p{L}[\p{L}\p{M}]*)*$/u.test(first) &&
      !/^(?:unbekannt|keine?|nein|ja|frau|herr|xxx|test)$/i.test(first)
    ) values.vorname = first;
    // Merkmale der Wohnform sind keine Angaben zum Besitzverhältnis.
    const home = split(f.home.answer).filter((line) => !['haus', 'garten', 'balkon', 'hof'].includes(line))
      .join(' ').replace(/^(?:wohnung|haus) \((zur miete|eigentum)\)$/, '$1');
    const mixedHome = /\bmiete\b/.test(home) && /\beigentum\b/.test(home);
    const rent =
      /^(?:(?:haus|wohnung|mietwohnung|einfamilienhaus|ich wohne|ich lebe) )?(?:zur miete|miete|gemietet|mietwohnung|miethaus)$/
        .test(home);
    const own = /^(?:eigentum|eigenheim|eigentumswohnung|eigenes haus|(?:wohnung|haus) im eigentum)$/.test(home);
    const permission = yesNo(f.permission) ??
      (/^(?:nur mündlich|nein, nur mündlich|nur mündliche zustimmung|(?:der vermieter|die vermieterin) hat (?:nur )?mündlich zugestimmt)$/
          .test(f.permission.answer)
        ? 'nein'
        : null);
    const housing = ['home', 'permission'];
    for (const [id, answer] of [['vermieter_liegt_vor', 'ja'], ['vermieter_liegt_nicht_vor', 'nein']]) {
      if (rent && permission) {
        put(
          id,
          answer === permission ? 'auto' : 'off',
          permission === 'ja'
            ? 'Miete und schriftliche Erlaubnis bestätigt.'
            : 'Miete ohne schriftliche Erlaubnis.',
          housing,
        );
      } else if (own && f.permission.kind === 'missing') put(id, 'off', 'Eigentum angegeben.', housing, 'skip');
      else if (f.home.kind === 'missing' && f.permission.kind === 'missing') missing(id, 'home');
      else {
        put(
          id,
          'check',
          'Wohnsituation und schriftliche Erlaubnis zusammen prüfen.',
          housing,
          own || mixedHome ? 'conflict' : rent && !f.permission.raw ? f.permission.kind : 'uncertain',
        );
      }
    }
    const household = f.household.answer;
    const count = /^(?:nein|keine(?: kinder)?)$/.test(f.children.answer)
      ? 0
      : /^\d{1,2}(?: kind(?:er)?)?$/.test(f.children.answer)
      ? parseInt(f.children.answer)
      : null;
    const ageText = f.ages.answer.replace(/\s*jahre?(?: alt)?/g, '');
    const ages = split(ageText);
    const known = ages.length > 0 && ages.every((v) => /^\d{1,2}$/.test(v));
    const mentions = /\b(?:kind|kinder|enkelkinder)\b/.test(household);
    const absent = /^(?:nein|alleine?|(?:nein,? )?ich lebe alleine?|keine kinder|nur erwachsene)$/.test(household);
    const kids = (mode, reason, kind) => put('kinder', mode, reason, ['household', 'children', 'ages'], kind);
    if (
      /\bich lebe alleine?\b/.test(household) && (mentions || count > 0 || ages.length) ||
      (absent || count === 0) && (count > 0 || ages.length || mentions && !absent) ||
      known && count !== null && count !== ages.length
    ) kids('check', 'Haushalt, Kinderzahl und Alter passen nicht zusammen.', 'conflict');
    else if (/besuch|enkel|früher|ausgezogen|keine kinder mehr|nicht mehr/.test(household)) {
      kids('check', 'Kontakt zu Kindern und tatsächlichen Haushalt unterscheiden.');
    } else if (known) {
      kids(
        ages.some((age) => +age < 18) ? 'auto' : 'off',
        ages.some((age) => +age < 18)
          ? 'Mindestens ein Kind im Haushalt ist unter 18.'
          : 'Alle genannten Altersangaben sind mindestens 18.',
      );
    } else if (absent || count === 0) kids('off', 'Keine Kinder im Haushalt angegeben.', 'skip');
    else if (mentions || count > 0 || f.ages.raw || f.children.raw) {
      kids('check', 'Alter oder Haushaltszugehörigkeit der Kinder prüfen.');
    } else missing('kinder', 'children');

    const pets = split(f.pets.answer).map((value) => {
      if (value === 'katze/n') return 'katzen';
      if (value === 'hund/e') return 'hunde';
      return value;
    });
    const noPets = /^(nein|keine|keine haustiere|keine tiere|aktuell keine haustiere)$/.test(f.pets.answer);
    const otherPets = /^(andere|sonstige|andere tiere|kaninchen|vögel|pferde|hamster|meerschweinchen)$/;
    const animalTypes = [['hunde', 'dogs', /^(?:ja,? )?(?:[1-9]\d? )?(hund|hunde|hündin|rüde)$/], [
      'katzen',
      'cats',
      /^(?:ja,? )?(?:[1-9]\d? )?(katze|katzen|kater)$/,
    ]];
    const structured = pets.every((v) =>
      v === 'ja' || otherPets.test(v) || animalTypes.some(([, , re]) => re.test(v))
    );
    for (const [id, key, re] of animalTypes) {
      const listed = pets.some((v) => re.test(v));
      const detail = f[key].answer;
      const zero = /^(?:0|nein|keine?|(?:0|keine) (?:hunde|katzen))$/.test(detail);
      const positive = /^(?:[1-9]\d?|ein|eine|zwei|drei)$/.test(detail) ||
        re.test(detail.replace(/^(?:ein|eine|zwei|drei) /, ''));
      const noun = key === 'dogs' ? /\b(?:hund|hunde|hündin|rüde)\b/ : /\b(?:katzen?|kater)\b/;
      const doubt = /\b(0|kein\w*|nicht|nie|früher|verstorben|besuch|ehemals|ausgezogen|damals)\b/.test(detail) ||
        noun.test(f.other.answer) && !re.test(f.other.answer);
      const extra = split(f.other.answer).some((v) => re.test(v));
      const pet = (mode, reason, kind) => put(id, mode, reason, ['pets', key, 'other'], kind);
      if (
        listed && (pets.includes('nein') || /^keine (?:hunde|katzen) mehr$/.test(detail)) ||
        (listed || extra) && zero || noPets && (positive || extra || detail && !zero) ||
        positive && structured && pets.length && !listed && f.pets.answer !== 'ja'
      ) pet('check', 'Haustierangabe und Folgeantwort widersprechen sich.', 'conflict');
      else if (noPets || zero) pet('off', 'Keine entsprechenden Haustiere angegeben.', 'skip');
      else if (doubt || (!structured && pets.length) || extra && !listed) {
        pet('check', 'Bitte prüfen, welche Tiere aktuell im Haushalt leben.');
      } else if (listed || positive) pet('auto', 'Tierart im aktuellen Haushalt angegeben.');
      else if (detail || f.pets.answer === 'ja') pet('check', 'Tierart oder Anzahl ist nicht eindeutig.');
      else if (pets.length) pet('off', 'Tierart nicht ausgewählt.', 'skip');
      else missing(id, 'pets');
    }
    if (pets.some((v) => otherPets.test(v)) && !animalTypes.some(([id]) => items[id].mode === 'auto')) {
      notes.push('Weitere Haustiere: Ist eine individuelle Rückfrage zur Zusammenführung sinnvoll?');
    }
    const leave = f.leave.answer;
    if (
      /^nein(?:,? (?:kein urlaub|ich nehme keinen urlaub))?$|^(?:kein urlaub|ich nehme keinen urlaub)$/.test(leave)
    ) {
      put('kein_urlaub_homeoffice', 'auto', 'Kein Urlaub angegeben, keine alternative Betreuung genannt.', [
        'leave',
      ]);
    } else if (
      /^ja(?:,? (?:[1-9]\d?\s*(?:tage?|wochen?)|eine woche|ein tag|(?:zwei|drei|vier) (?:wochen|tage)))?$/.test(
        leave,
      )
    ) {
      put('kein_urlaub_homeoffice', 'off', 'Urlaub ist geplant.', ['leave']);
    } else if (leave) {
      put('kein_urlaub_homeoffice', 'check', 'Bitte Urlaub und mögliche andere Betreuung prüfen.', ['leave']);
    } else missing('kein_urlaub_homeoffice', 'leave');
    const time = duration(f.time.answer);
    if (time && time !== '0' && !time.startsWith('0–') && f.time.kind === 'found') values.stunden = time;
    if (values.stunden) put('allein_sein', 'auto', 'Eine tägliche Dauer mit Einheit wurde erkannt.', ['time']);
    else if (time === '0') put('allein_sein', 'off', 'Keine tägliche Abwesenheit angegeben.', ['time']);
    else if (f.time.raw) {
      put('allein_sein', 'check', timeReview(f.time.answer), ['time']);
    } else missing('allein_sein', 'time');
    const training = yesNo(f.training), trainer = f.trainer.answer;
    const undecided =
      /^(noch )?(niemand(?:en)?|nicht entschieden|nicht bekannt|offen|keinen?|nicht ausgewählt)$|^steht noch nicht fest$|^ich müsste mich erst informieren$|^wir werden uns noch einen trainer suchen$/
        .test(trainer);
    const trainingKeys = ['training', 'trainer'];
    if (training === 'nein' && !trainer) {
      put('kein_hundetrainer', 'auto', 'Unterstützung bei Herausforderungen verneint.', trainingKeys);
      put('hundetrainer_kein_name', 'off', 'Niemand geplant.', trainingKeys, 'skip');
    } else if (training === 'ja') {
      put('kein_hundetrainer', 'off', 'Unterstützung ist geplant.', trainingKeys);
      if (undecided || f.trainer.kind === 'empty') {
        put('hundetrainer_kein_name', 'auto', 'Unterstützung geplant, konkrete Auswahl noch offen.', trainingKeys);
      } else {
        put(
          'hundetrainer_kein_name',
          'check',
          trainer
            ? 'Wurde bereits eine konkrete Person benannt?'
            : 'Die Folgefrage fehlt. Bitte im Original prüfen.',
          trainingKeys,
          trainer ? 'uncertain' : 'missing',
        );
      }
    } else {
      for (const id of ['kein_hundetrainer', 'hundetrainer_kein_name']) {
        if (f.training.raw || trainer) {
          put(
            id,
            'check',
            'Trainerplanung und Folgeantwort prüfen.',
            trainingKeys,
            training === 'nein' ? 'conflict' : 'uncertain',
          );
        } else missing(id, 'training');
      }
    }
    const application = yesNo(f.application);
    if (application === 'nein' && f.organization.raw) {
      put('andere_organisation', 'check', 'Weitere Bewerbung verneint, aber die Folgefrage ist ausgefüllt.', [
        'application',
        'organization',
      ], 'conflict');
    } else if (
      f.organization.kind === 'conflict' || (!application && f.organization.raw) ||
      /\b(?:abgesagt|abgelehnt|erledigt|zurückgezogen|beendet|nicht mehr|keine|nein)\b/u.test(
        f.organization.answer,
      )
    ) {
      put('andere_organisation', 'check', 'Ist die weitere Bewerbung noch aktuell?', [
        'application',
        'organization',
      ]);
    } else if (application) {
      put(
        'andere_organisation',
        application === 'ja' ? 'auto' : 'off',
        application === 'ja' ? 'Weitere Bewerbung angegeben.' : 'Weitere Bewerbung verneint.',
        ['application'],
      );
    } else if (f.application.raw) {
      put('andere_organisation', 'check', 'Ist die weitere Bewerbung noch aktuell?', ['application']);
    } else missing('andere_organisation', 'application');
    for (const [id, state] of [['sachkunde_nrw', 'NW'], ['sachkunde_niedersachsen', 'NI']]) {
      put(
        id,
        region === state ? 'check' : 'off',
        region === state
          ? 'Bundesland manuell angegeben. Bitte die Anwendbarkeit selbst prüfen – auch bei vorhandenem Nachweis.'
          : 'Nur nach manueller Wahl des passenden Bundeslands prüfen.',
        region === state ? ['certificate'] : [],
        region ? 'clear' : 'missing',
      );
    }
    return { items, values, notes, region };
  }
  Object.assign(p, { duration, evaluate, stateNames });
})(globalThis.HRE.selection, globalThis.HRE);
