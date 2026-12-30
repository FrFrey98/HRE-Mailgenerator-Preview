((p) => {
  const base = {
    first: 'Lina',
    home: 'Eigentum',
    household: 'Nein',
    pets: 'Keine Haustiere',
    leave: 'Ja, 14 Tage',
    time: 'Nie',
    training: 'Nein',
    application: 'Nein',
  };
  const sample = (changes) =>
    Object.entries({ ...base, ...changes }).filter(([, v]) => v !== null).map(([key, v]) =>
      p.questions[key] + '\n' + v
    ).join('\n\n');
  const quiet = { training: null };
  p.examples = [
    ['Standardfall', sample({ home: 'Zur Miete', permission: 'Ja', time: '3 Stunden 30 Minuten' })],
    [
      'Familie mit Kindern',
      sample({
        household: 'Partner\n• Kinder',
        children: '2',
        ages: '5 und 13 Jahre',
        home: 'Miete',
        permission: 'Nein',
      }),
    ],
    [
      'Hunde und Katzen',
      sample({
        pets: '• Hunde\n• Katzen',
        dogs: 'Eine Hündin, 5 Jahre',
        cats: '2',
        training: 'Ja',
        trainer: 'Noch nicht entschieden.',
      }),
    ],
    [
      'Unklare Betreuung',
      sample({ time: 'Montags 4 Stunden, sonst nie', leave: 'Nein, ich arbeite im Homeoffice.' }),
    ],
    [
      'Widersprüche',
      sample({
        home: 'Eigentum',
        permission: 'Nein',
        pets: 'Keine Haustiere',
        dogs: '2',
        training: 'Nein',
        trainer: 'Hundeschule Beispielwiese',
      }),
    ],
    [
      'Unvollständige Selbstauskunft',
      sample({ first: null, household: 'Kinder', leave: null, time: '4', training: 'Ja', home: 'Miete' }),
    ],
    [
      'Umfangreicher Fall',
      sample({
        first: 'Mia-Lu',
        home: 'Miete',
        permission: 'Ja',
        household: 'Kinder',
        children: '1',
        ages: '9 Jahre',
        pets: 'Hunde und Katzen',
        leave: 'Nein',
        time: '4 bis 5 Stunden',
        training: 'Ja',
        trainer: '',
        application: 'Ja',
        certificate: 'Ja',
      }),
    ],
    ['Keine automatischen Vorschläge', sample(quiet)],
    ['Technischer Quelltext', 'MIME-Version: 1.0\nContent-Type: multipart/alternative\n\n' + sample({})],
    ['Zwei Fragebögen', sample({}) + '\n\n' + sample({ first: 'Tom' })],
    [
      'Formular mit offenen Fragen',
      [
        'Selbstauskunft für Adoptant:innen',
        'Wolke',
        'Persönliche Angaben',
        'Neutral Kim Beispiel',
        'Straße',
        'Fiktivweg',
        sample({
          first: null,
          household: 'Nein, ich lebe alleine',
          pets: 'Ja, Katze/n',
          home: 'Miete\nHaus\nGarten',
          permission: 'Ja',
          leave: 'Ja, zwei Wochen',
          time: 'höchstens zwei Stunden',
          pickup: 'Unsicher',
          inquiry: 'Gibt es schon einen Termin für das Kennenlernen?',
        }),
      ].join('\n'),
    ],
  ];
})(globalThis.HRE.selection);
