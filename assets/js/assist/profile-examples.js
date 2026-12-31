// Ausschließlich erfundene Angaben. Ausgelieferte Beispiele bleiben unabhängig von Vereinsänderungen.
((p) => {
  const cache = new Map();
  p.examplesFor = (t) => {
    const family = p.profileFamily(t);
    if (family === 'adoption-hund-de') return p.examples;
    if (cache.has(family)) return cache.get(family);
    const form = p.forms[family], english = family.endsWith('-en'), foster = family.startsWith('pflegestelle');
    const [yes, no, unsure, rent, own, dogs, cats, other] = english
      ? ['Yes', 'No', 'Unsure', 'Rent', 'Property', 'Yes, dog/s', 'Yes, cat/s', 'Yes, others']
      : ['Ja', 'Nein', 'Unsicher', 'Miete', 'Eigentum', 'Ja, Hund/e', 'Ja, Katze/n', 'Ja, Sonstige'];
    const base = {
      first: 'Kim',
      home: own,
      pets: no,
      children: '0',
      time: english ? 'Never' : 'Nie',
      leave: yes,
      pickup: yes,
      care: yes,
      inquiry: no,
      training: no,
      application: no,
      move: no,
      travel: no,
      alreadyFostering: no,
      fosterExperience: yes,
      stay: '8 Wochen',
      outdoors: 'Haus/Wohnung',
    };
    const scenarios = [
      ['Erste Rückfragen', {
        home: rent,
        permission: no,
        pets: cats,
        time: english ? '3–4 hours' : '3–4 Stunden',
        pickup: unsure,
        inquiry: english ? 'Where can we meet?' : 'Wo können wir uns kennenlernen?',
      }],
      ['Mehrere Tiere', { pets: dogs + '\n' + cats, compatibleCats: no, compatibleDogs: no, vaccinated: no }],
      ['Andere Haustiere', { pets: other }],
      ['Ohne Haustiere', {}],
      ['Familie mit Kindern', { children: '2', home: rent, permission: yes }],
      ['Betreuung klären', { care: no, leave: no, time: english ? '5 hours' : '5 Stunden' }],
      ['Unklare Dauer', { time: english ? 'Up to 4 hours' : 'Bis zu 4 Stunden' }],
      ['Abholung offen', { pickup: unsure }],
      ['Fragen zur Ankunft', {
        inquiry: english ? 'How can I prepare?' : 'Was kann ich vorbereiten?',
        pickup: no,
      }],
      ['Widerspruch bei den Haustieren', { pets: no + '\n' + dogs }],
      ['Unbeantwortete Frage', { pets: '' }],
      ['Unvollständiger Ausschnitt', { pets: null, home: null, pickup: null }],
    ];
    if (foster) {
      scenarios.push(['Geplante Reise', { travel: yes, stay: '' }], ['Weitere Pflegetiere', {
        alreadyFostering: yes,
      }], ['Erste Pflegestelle', { fosterExperience: no }]);
    } else scenarios.push(['Weitere Bewerbung', { application: yes }]);
    if (family.includes('katze')) {
      scenarios.push(['Gesicherter Freigang geplant', { outdoors: 'gesicherter Freigang', safeGarden: no }], [
        'Freigang',
        { outdoors: 'Freigang', street: yes, secured: no },
      ]);
    } else scenarios.push(['Unterstützung beim Training', { training: yes }]);
    const result = scenarios.map(([name, changes]) => {
      const values = { ...base, ...changes };
      return {
        name,
        group: form.name,
        text: Object.entries(form.questions).filter(([id]) => values[id] != null)
          .map(([id, q]) => q + '\n' + values[id]).join('\n\n'),
      };
    });
    cache.set(family, result);
    return result;
  };
})(globalThis.HRE.assist);
