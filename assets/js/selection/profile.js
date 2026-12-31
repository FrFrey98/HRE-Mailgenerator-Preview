// Eingangsprofil, nicht die Antwortvorlage. Nur ausgewählte Fragen aus sichtbarem Klartext lesen.
((p) => {
  const questions = {
    first: 'Vorname',
    household: 'Leben weitere Personen im Haushalt',
    children: 'Wie viele Kinder leben im Haushalt',
    ages: 'Wie alt sind die Kinder, die im Haushalt leben?',
    pets: 'Gibt es bereits vorhandene Haustiere?',
    dogs: 'Wie viele Hunde leben im Haushalt, wie alt sind sie und welches Geschlecht haben sie?',
    cats: 'Wie viele Katzen leben im Haushalt?',
    other: 'Welche Tiere leben noch im Haushalt?',
    home: 'Wie wohnst du?',
    permission:
      'Liegt eine schriftliche Einverständniserklärung deiner Vermieterin oder deines Vermieters zur Hundehaltung vor?',
    time: 'Wie lange wird dein Hund täglich alleine sein?',
    leave: 'Planst du Urlaub für die Ankunft und Eingewöhnungszeit zu nehmen? Wenn ja, wie lange?',
    pickup:
      'Ist es dir möglich den Hund an einem zentralen Treffpunkt mit deinem Fahrzeug, einer Begleitperson, Hundebox, Halsband und Leine abzuholen? (Der Hund kommt mit Sicherheitsgeschirr in Deutschland an).',
    move: 'Ist in naher Zukunft ein Umzug geplant? Oder Umbaumaßnahmen bzw. größere Renovierungsarbeiten?',
    care:
      'Könntest du im Fall einer Erkrankung, eines Urlaubs oder eines unvorhergesehenen Ereignisses den Hund anderweitig unterbringen?',
    inquiry: 'Hast du noch Fragen oder Anregungen?',
    application: 'Hast du dich auch bei einer anderen Organisation um einen Hund beworben?',
    organization: 'Bei welcher Organisation?',
    training: 'Planst du eine:n Hundetrainer:in bei Herausforderungen einzubeziehen?',
    trainer: 'Welche:n Trainer:in hast du bereits ins Auge gefasst?',
    certificate:
      'In manchen Bundesländern gelten bestimmte Regeln! Hast du, falls erforderlich, einen entsprechenden Sachkundenachweis bzw. Hundeführerschein?',
  };
  const aliases = {
    first: ['Dein Vorname'],
    children: ['Wie viele Kinder leben im Haushalt?'],
    household: ['Leben weitere Personen im Haushalt?'],
    leave: ['Planst du Urlaub für die Ankunft und Eingewöhnungszeit zu nehmen?'],
    time: ['Wie lange wird dein Hund täglich allein sein?'],
  };
  // Ein Minus vor einer Zahl ist kein Aufzählungszeichen.
  const clean = (text) => text.replace(/\s+/gu, ' ').trim().replace(/^(?:[*•▪]|[–-](?!\s*\d))\s*/u, '').trim();
  const lower = (text) => text.toLocaleLowerCase('de');
  function index(prompts, variants) {
    const labels = new Map();
    for (const [key, question] of Object.entries(prompts)) {
      for (const phrase of [question, ...(variants[key] ?? [])]) {
        const label = lower(clean(phrase.normalize('NFC')));
        if (!labels.has(label[0])) labels.set(label[0], []);
        labels.get(label[0]).push([key, label]);
      }
    }
    for (const rows of labels.values()) rows.sort((a, b) => b[1].length - a[1].length);
    return labels;
  }
  const defaults = index(questions, aliases);
  function match(lines, i, labels) {
    let joined = '';
    for (let n = 0; n < 4 && i + n < lines.length; n++) {
      joined = clean(joined + ' ' + lines[i + n]);
      const normalized = lower(joined);
      let partial = false;
      for (const [key, label] of labels.get(normalized[0]) ?? []) {
        if (label.startsWith(normalized) && label !== normalized) partial = true;
        if (!normalized.startsWith(label)) continue;
        const tail = joined.slice(label.length);
        if (tail && !/^\s*[:：]/.test(tail) && !(label.endsWith('?') && tail.startsWith(' '))) continue;
        if (key === 'leave' && !tail && lower(lines[i + n + 1] ?? '') === 'wenn ja, wie lange?') n++;
        return { key, n, title: joined.slice(0, label.length), value: clean(tail.replace(/^\s*[:：]/, '')) };
      }
      if (!partial) break;
    }
  }
  // Nur eine abgegrenzte Formularzeile auswerten, nie die Adresse als Fundstelle übernehmen.
  function personalFirst(lines, i, family) {
    const english = family === 'adoption-hund-en';
    const boundary = english
      ? /^street\s*:?$/i
      : family.startsWith('pflegestelle-')
      ? /^(?:straße|strasse) und hausnummer\s*:?$/iu
      : /^(?:straße|strasse)\s*:?$/iu;
    if (!boundary.test(lines[i + 2] ?? '')) return;
    const name =
      /^(Herr|Frau|Neutral|Keine Angabe|Mr|Mrs|Ms|No information) (\p{L}[\p{L}\p{M}’'-]*) (\p{L}[\p{L}\p{M}]*(?:[’'-]\p{L}[\p{L}\p{M}]*)*)$/iu
        .exec(lines[i + 1]);
    if (
      !name ||
      (english ? /^(?:Herr|Frau|Keine Angabe)$/i : /^(?:Mr|Mrs|Ms|No information)$/i).test(name[1]) ||
      [name[2], name[3]].some((part) =>
        /^(?:dr|prof|dipl|ing|und|oder|herr|frau|mr|mrs|ms|familie|von|van)$/i.test(part)
      )
    ) return;
    return name[2];
  }
  // Im Freitextfeld können auch mehrere eigene Fragen stehen. Formularüberschriften
  // und Kontaktfelder beenden die Fundstelle weiterhin.
  function isBoundary(line, inquiry) {
    if (line.endsWith('?') && !/^(?:ja|nein)\b/i.test(line)) {
      return !inquiry || /^hast du alle fragen/i.test(line);
    }
    return /^(?:straße|strasse|plz|wohnort|land|name|nachname|e-mail(?:-adresse)?|(?:handy|festnetz)nummer|telefon|geburtsdatum(?: \(dd\.mm\.yyyy\))?|hausnummer|adresse|alter)(?:\s*:|$)/i
      .test(line) ||
      /^(?:beruf(?:sstatus)?(?: .*)?|name ehe-.*|bitte beschreibe .*|wenn ja, wie lange\?)\s*:?$/i.test(line) ||
      /^(?:[\p{L} -]{2,45}:$|[>-]{2,})/u.test(line);
  }
  function read(text, config) {
    if (text.length > 200000) throw Error('Höchstens 200.000 Zeichen einfügen. Der Text wurde nicht gekürzt.');
    if (
      /^(?:content-(?:type|transfer-encoding|disposition)|mime-version|dkim-signature):|^received: from |<!doctype html|<html\b/im
        .test(text)
    ) throw Error('E-Mail-Quelltext erkannt. Bitte den sichtbaren Nachrichteninhalt aus Strato kopieren.');
    const lines = text.normalize('NFC').replace(/\r\n?/g, '\n').split('\n').map(clean).filter(Boolean);
    const prompts = config?.questions ?? questions;
    const labels = config ? index(prompts, config.aliases) : defaults;
    const answers = new Map(), headings = new Map();
    const family = config?.family ?? 'adoption-hund-de';
    const foreign = p.foreignMarkers?.(family);
    const different = () => {
      throw Error(
        'Der Fragebogen passt nicht zur Vorlage oder enthält mehrere Selbstauskünfte. Bitte die Vorlage und den eingefügten Text prüfen.',
      );
    };
    let current, starts = 0, titles = 0, personalSections = 0, first, partner = false;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (/^(?:ausgefülltes formular|selbstauskunft für adoptant:innen)\s*:?$/i.test(line)) {
        if (/^ausgefülltes/i.test(line)) starts++;
        else titles++;
        current = null;
        continue;
      }
      if (foreign && match(lines, i, foreign)) different();
      if (/^(?:persönliche angaben|zu deiner person|personal details)\s*:?$/iu.test(line)) {
        personalSections++;
        current = null;
        first = personalFirst(lines, i, family);
        continue;
      }
      if (/^(?:(?:name )?(?:ehe-\/)?lebenspartner:in\b|name (?:des ehe-|spouse|partner))/i.test(line)) {
        partner = true;
        current = null;
        continue;
      }
      const hit = match(lines, i, labels);
      if (hit) {
        i += hit.n;
        // Quform enthält ein zweites Namensfeld im bedingten Haushaltsabschnitt.
        if (hit.key === 'first' && partner) {
          current = null;
          continue;
        }
        headings.set(hit.key, hit.title);
        current = hit.value ? [hit.value] : [];
        if (!answers.has(hit.key)) answers.set(hit.key, []);
        answers.get(hit.key).push(current);
        if (hit.key === 'household' && /partner/i.test(hit.value)) partner = true;
      } else if (current) {
        const inquiry = current === answers.get('inquiry')?.at(-1);
        if (
          isBoundary(line, inquiry) ||
          /^(?:have you answered all questions|may we contact you|data protection|bist du damit einverstanden, dass deine persönlichen daten|dürfen wir mit dir kontakt|street|postal code|city|country|date of birth|house number|mobile number|phone number|(?:contact )?email(?: address)?|profession|straße und hausnummer|datenschutz|einwilligung|kontakt(?:daten)?|ich bestätige|ich versichere|gesendet|von:|betreff:|subject:|from:|sent:|--)/iu
            .test(line)
        ) current = null;
        else {
          if (current === answers.get('household')?.at(-1) && /partner/i.test(line)) partner = true;
          current.push(line);
        }
      }
    }
    const repeated = [...answers.values()].filter((parts) => parts.length > 1).length;
    if (starts > 1 || titles > 1 || personalSections > 1 || repeated >= 2 || answers.get('first')?.length > 1) {
      throw Error(
        'Mehrere Selbstauskünfte oder wiederholte Abschnitte erkannt. Bitte nur einen Fragebogen einfügen.',
      );
    }
    const anchors = [
      'time',
      'training',
      'application',
      'trainer',
      'dogs',
      'permission',
      'certificate',
      'leave',
      'pets',
    ];
    if (config?.markers) {
      if (
        !config.markers.some((key) => answers.has(key)) ||
        Object.keys(prompts).filter((k) => k !== 'first' && !k.startsWith('extra') && answers.has(k)).length < 2
      ) different();
    } else if (anchors.filter((k) => answers.has(k)).length < 2) {
      throw Error(
        'Hundeadoption nicht sicher erkannt. Bitte den vollständigen Fragebogen mit Fragen und Antworten einfügen.',
      );
    }
    if (first) {
      const explicit = answers.get('first');
      if (!explicit) answers.set('first', [[first]]);
      else if (explicit[0].join('\n') !== first) explicit.push([first]);
    }
    const fields = {};
    for (const [key, label] of Object.entries(prompts)) {
      const parts = answers.get(key);
      const value = parts?.[0].join('\n') ?? '';
      const kind = !parts ? 'missing' : parts.length > 1 ? 'conflict' : !value ? 'empty' : 'found';
      // Nur den Hinweisbedarf mitnehmen, niemals den freien Fragetext als Beleg.
      if (key === 'inquiry') {
        const negative =
          /^(?:no(?:,? thanks)?|none|no questions|nein(?:,? danke)?|keine(?: fragen)?|nichts|nein, keine fragen|-)$/iu;
        const present = parts?.some((lines) =>
          lines.length && !negative.test(lines.join(' ').replace(/[.!]$/, ''))
        );
        fields[key] = { kind, present: Boolean(present) };
        if (present && kind === 'found' && value.length <= 500) config?.onInquiry?.(value);
        continue;
      }
      const excerpt = parts
        ? (headings.get(key) ?? label) + '\n' +
          parts.map((lines) => lines.join('\n') || '– keine Antwort –').join(' / ')
        : '';
      fields[key] = {
        kind,
        raw: value,
        answer: lower(value).replace(/[.!]$/, '').trim(),
        source: excerpt.length > 500 ? 'Längere Antwort – bitte im Original prüfen.' : excerpt,
      };
    }
    return fields;
  }
  Object.assign(p, { questions, aliases, index, read, profileVersion: 1 });
})(globalThis.HRE.selection = {});
