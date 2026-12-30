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
    application: 'Hast du dich auch bei einer anderen Organisation um einen Hund beworben?',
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
  const labels = Object.entries(questions).flatMap(([key, label]) =>
    [label, ...(aliases[key] ?? [])].map((value) => [key, lower(value)])
  ).sort((a, b) => b[1].length - a[1].length);
  function match(lines, i) {
    let joined = '';
    for (let n = 0; n < 4 && i + n < lines.length; n++) {
      joined = clean(joined + ' ' + lines[i + n]);
      const normalized = lower(joined);
      let partial = false;
      for (const [key, label] of labels) {
        if (label.startsWith(normalized) && label !== normalized) partial = true;
        if (!normalized.startsWith(label)) continue;
        const tail = joined.slice(label.length);
        if (tail && !/^\s*[:：]/.test(tail) && !(label.endsWith('?') && tail.startsWith(' '))) continue;
        if (key === 'leave' && !tail && lower(lines[i + n + 1] ?? '') === 'wenn ja, wie lange?') n++;
        return { key, n, value: clean(tail.replace(/^\s*[:：]/, '')) };
      }
      if (!partial) break;
    }
  }
  // Nur eine abgegrenzte Formularzeile auswerten, nie die Adresse als Fundstelle übernehmen.
  function personalFirst(lines, i) {
    if (!/^(?:straße|strasse)\s*:?$/iu.test(lines[i + 2] ?? '')) return;
    const name = /^(?:Herr|Frau) (\p{L}[\p{L}\p{M}’'-]*) (\p{L}[\p{L}\p{M}]*(?:[’'-]\p{L}[\p{L}\p{M}]*)*)$/iu
      .exec(lines[i + 1]);
    if (!name || [name[1], name[2]].some(part => /^(?:dr|prof|dipl|ing|und|oder|herr|frau|familie|von|van)$/i.test(part))) return;
    return name[1];
  }
  function read(text) {
    if (text.length > 200000) throw Error('Höchstens 200.000 Zeichen einfügen. Der Text wurde nicht gekürzt.');
    if (
      /^(?:content-(?:type|transfer-encoding|disposition)|mime-version|dkim-signature):|^received: from |<!doctype html|<html\b/im
        .test(text)
    ) throw Error('E-Mail-Quelltext erkannt. Bitte den sichtbaren Nachrichteninhalt aus Strato kopieren.');
    const lines = text.normalize('NFC').replace(/\r\n?/g, '\n').split('\n').map(clean).filter(Boolean);
    const answers = new Map();
    let current, starts = 0, personalSections = 0, first;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (/^ausgefülltes formular\s*:?$/i.test(line)) {
        starts++;
        current = null;
        continue;
      }
      if (/^persönliche angaben\s*:?$/iu.test(line)) {
        personalSections++;
        current = null;
        first = personalFirst(lines, i);
        continue;
      }
      const hit = match(lines, i);
      if (hit) {
        i += hit.n;
        current = hit.value ? [hit.value] : [];
        if (!answers.has(hit.key)) answers.set(hit.key, []);
        answers.get(hit.key).push(current);
      } else if (
        line.endsWith('?') && !/^(?:ja|nein)\b/i.test(line) ||
        /^(?:straße|plz|wohnort|land|name|nachname|e-mail|telefon|geburtsdatum|hausnummer|alter|name ehe-.*|bitte beschreibe .*|wenn ja, wie lange\?)\s*:?$/i
          .test(line) ||
        /^(?:[\p{L} -]{2,45}:$|[>-]{2,})/u.test(line) ||
        /^(?:straße|plz|wohnort|land|name|nachname|e-mail|telefon|geburtsdatum|hausnummer|adresse)\s*:/i.test(line)
      ) current = null;
      else if (current) current.push(line);
    }
    const repeated = [...answers.values()].filter((parts) => parts.length > 1).length;
    if (starts > 1 || personalSections > 1 || repeated >= 2 || answers.get('first')?.length > 1) {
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
    if (anchors.filter((k) => answers.has(k)).length < 2) {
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
    for (const [key, label] of Object.entries(questions)) {
      const parts = answers.get(key);
      const value = parts?.[0].join('\n') ?? '';
      const kind = !parts ? 'missing' : parts.length > 1 ? 'conflict' : !value ? 'empty' : 'found';
      const excerpt = parts
        ? label + '\n' + parts.map((lines) => lines.join('\n') || '– keine Antwort –').join(' / ')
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
  Object.assign(p, { questions, read, profileVersion: 1 });
})(globalThis.HRE.selection = {});
