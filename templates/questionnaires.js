// Öffentliche Formularbezeichnungen und Vorschläge für die Redaktion. Keine Fallwerte.
((p, h) => {
  const dog = h.selection.questions;
  const common = {
    first: dog.first,
    home: dog.home,
    pets: dog.pets,
    children: dog.children,
    move: dog.move,
    inquiry: dog.inquiry,
  };
  const cat = {
    ...common,
    outdoors: 'Wie soll die Katze gehalten werden?',
    vaccinated: 'Sind die bereits vorhandenen Katzen geimpft?',
  };
  const foster = { ...common, travel: 'Hast du in den nächsten Monaten eine Reise geplant?' };
  const labels = {
    first: 'Vorname',
    household: 'Weitere Personen',
    children: 'Kinderzahl',
    ages: 'Alter der Kinder',
    pets: 'Haustiere',
    dogs: 'Hunde',
    cats: 'Katzen',
    other: 'Weitere Tiere',
    home: 'Wohnsituation',
    permission: 'Schriftliche Erlaubnis',
    time: 'Alleinsein',
    leave: 'Urlaub zur Eingewöhnung',
    pickup: 'Abholung',
    move: 'Umzug oder Umbau',
    care: 'Vertretung',
    inquiry: 'Eigene Fragen',
    application: 'Weitere Bewerbung',
    organization: 'Organisation',
    training: 'Hundetraining',
    trainer: 'Auswahl einer Trainerin oder eines Trainers',
    certificate: 'Sachkunde',
    secured: 'Balkon gesichert',
    outdoors: 'Haltungsform der Katze',
    safeGarden: 'Außenbereich gesichert',
    vaccinated: 'Vorhandene Katzen geimpft',
    travel: 'Reise geplant',
    alreadyFostering: 'Derzeit weitere Pflegetiere',
    fosterExperience: 'Erfahrung als Pflegestelle',
    stay: 'Pflegedauer angegeben',
    compatibleCats: 'Verträglichkeit mit Katzen',
    compatibleDogs: 'Verträglichkeit mit Hunden',
    street: 'Stark befahrene Straße',
  };
  const forms = {
    'adoption-hund-de': {
      name: 'Hundeadoption · Deutsch',
      questions: dog,
      aliases: h.selection.aliases,
      markers: ['time', 'application', 'permission'],
      binary: ['permission', 'training', 'application', 'pickup', 'move', 'care', 'certificate'],
    },
    'adoption-katze-de': {
      name: 'Katzenadoption · Deutsch',
      questions: {
        ...cat,
        secured: 'Ist dein Balkon gesichert?',
        street: 'Wohnst du an einer stark befahrenen Straße?',
        safeGarden:
          'Falls die Katze im gesicherten Freigang gehalten werden soll, sind Garten oder Hof ausbruchsicher?',
        compatibleCats: 'Zeigen sich deine Katzen verträglich mit Artgenossen?',
        permission:
          'Liegt eine schriftliche Einverständniserklärung der Vermieterin oder des Vermieters zur Katzenhaltung vor?',
        time: 'Wie lange wird die Katze täglich alleine sein?',
        leave: 'Planst du für die Ankunft und Eingewöhnungsphase der Katze dir Urlaub zu nehmen?',
        pickup:
          'Ist es dir möglich, die Katze an einem zentralen Treffpunkt mit deinem Fahrzeug und einer Transportbox abzuholen?',
        application: 'Hast du dich auch bei einer anderen Organisation für eine Katze beworben?',
        care:
          'Kannst du im Fall einer Erkrankung, eines Urlaubs oder eines unvorhergesehenen Ereignisses die Katzen anderweitig unterbringen?',
      },
      markers: [
        'time',
        'application',
        'secured',
        'permission',
        'street',
        'leave',
        'pickup',
        'compatibleCats',
        'safeGarden',
      ],
      suggestions: [
        ['erlaubnis', 'housing', 'rent'],
        ['balkon', 'secured', 'no'],
        ['freigang', 'outdoors', 'free'],
        ['kinder', 'childCount', '0', 'gt'],
        ['artgenossen', 'cats'],
        ['hund', 'dogs'],
        ['start', 'leave', 'no'],
        ['gewoehnung', 'cats', 'yes', 'eq', 'check'],
        ['spiel', 'hours', '0', 'gt'],
        ['abholung', 'pickup', 'no'],
        ['vertretung', 'care', 'no'],
        ['anfragen', 'application'],
      ],
    },
    'pflegestelle-katze-de': {
      name: 'Pflegestelle Katze · Deutsch',
      questions: {
        ...cat,
        ...foster,
        stay: 'Wie lange darf die Katze bei dir auf der Pflegestelle bleiben?',
        safeGarden:
          'Falls die Katze im gesicherten Freigang gehalten werden soll, sind Garten und Hof ausbruchssicher?',
        permission: 'Liegt eine schriftliche Einverständniserklärung des Vermieters zur Katzenhaltung vor?',
        compatibleCats: 'Ist eine Verträglichkeit mit Katzen vorhanden?',
        fosterExperience: 'Hattest du schon mal eine Pflegekatze?',
        alreadyFostering: 'Hast du derzeit eine oder mehrere Pflegekatzen?',
        time: 'Wie lange wird die Pflegekatze täglich alleine sein?',
        leave: 'Planst du für die Ankunft und Eingewöhnungsphase der Pflegekatze Urlaub? Wenn ja, wie lange?',
        pickup:
          'Ist es dir möglich die Katze an einem zentralen Treffpunkt mit deinem Fahrzeug und einer Katzenbox abzuholen?',
        care:
          'Kannst du im Fall einer Erkrankung, eines Urlaubs oder eines unvorhergesehenen Ereignisses die Katze anderweitig unterbringen?',
      },
      markers: [
        'stay',
        'fosterExperience',
        'alreadyFostering',
        'time',
        'leave',
        'permission',
        'pickup',
        'safeGarden',
      ],
      suggestions: [
        ['dauer', 'stay', 'empty', 'state', 'check'],
        ['reisen', 'travel'],
        ['weitere', 'alreadyFostering'],
        ['erlaubnis', 'housing', 'rent'],
        ['zimmer', 'cats', 'yes', 'eq', 'check'],
        ['sicherung', 'safeGarden', 'no'],
        ['erfahrung', 'fosterExperience'],
        ['katzen', 'cats'],
        ['andere', 'dogs'],
        ['andere', 'otherPets'],
        ['abholung', 'pickup', 'no'],
        ['alltag', 'hours', '0', 'gt'],
        ['ausfall', 'care', 'no'],
      ],
    },
    'pflegestelle-hund-de': {
      name: 'Pflegestelle Hund · Deutsch',
      questions: {
        ...foster,
        stay: 'Wie lange darf der Hund bei dir auf der Pflegestelle bleiben?',
        permission: 'Liegt eine schriftliche Einverständniserklärung des Vermieters zur Hundehaltung vor?',
        compatibleDogs: 'Sind deine bereits vorhandenen Hunde verträglich mit anderen Hunden?',
        fosterExperience: 'Hattest du schon mal einen Pflegehund?',
        alreadyFostering: 'Hast du derzeit einen oder mehrere Pflegehunde?',
        time: 'Wie lange wird der Pflegehund täglich alleine sein?',
        leave: dog.leave,
        pickup: dog.pickup.replace('möglich den', 'möglich, den'),
        training: dog.training,
        care:
          'Kannst du im Fall einer Erkrankung, eines Urlaubs oder eines unvorhergesehenen Ereignisses den Hund anderweitig unterbringen?',
      },
      markers: ['stay', 'fosterExperience', 'alreadyFostering', 'time', 'permission'],
      suggestions: [
        ['dauer', 'stay', 'empty', 'state', 'check'],
        ['weitere', 'alreadyFostering'],
        ['abholung', 'pickup', 'no'],
        ['erlaubnis', 'housing', 'rent'],
        ['kinder', 'childCount', '0', 'gt'],
        ['hunde', 'dogs'],
        ['katzen', 'cats'],
        ['allein', 'hours', '0', 'gt'],
        ['allein', 'leave', 'no'],
        ['erfahrung', 'fosterExperience', 'no', 'eq', 'check'],
        ['hilfe', 'training', 'no'],
      ],
    },
    'adoption-hund-en': {
      name: 'Hundeadoption · Englisch',
      questions: {
        first: 'First name',
        children: 'How many children live in the household',
        pets: 'Are there any existing pets?',
        home: 'How do you live?',
        permission: 'Do you have written consent from your landlord to keep a dog?',
        time: 'How long will your dog be alone every day?',
        leave: 'Are you planning a vacation for the dog’s arrival and acclimatization phase? If so, for how long?',
        pickup:
          'Is it possible for you to pick up the dog at a central meeting point or from the foster family in Germany? As each country has different entry requirements, we would be happy to check these with you.',
        application: 'Have you also made an application for a dog at another organization?',
        training: 'Are you planning to involve a dog trainer?',
        care:
          'In the event of illness, vacation or an unforeseen event, could you find temporary accommodation for the dog elsewhere?',
        inquiry: 'Do you have any questions or suggestions?',
      },
      markers: ['time', 'permission', 'application', 'training', 'leave', 'pickup', 'care'],
      suggestions: [
        ['erlaubnis', 'housing', 'rent'],
        ['kinder', 'childCount', '0', 'gt'],
        ['hunde', 'dogs'],
        ['katzen', 'cats'],
        ['ankunft', 'leave', 'no'],
        ['allein', 'hours', '0', 'gt'],
        ['vertretung', 'care', 'no'],
        ['abholung', 'pickup', 'no'],
        ['training', 'training'],
        ['anfragen', 'application'],
      ],
    },
  };
  const notices = [
    ['pickup', 'Abholung klären', 'Bitte die Abholung und mögliche Unterstützung besprechen.', 'no'],
    ['care', 'Vertretung klären', 'Bitte nach einer Betreuung für den Notfall fragen.', 'no'],
    ['inquiry', 'Fragen oder Anregungen', 'Bitte die Fragen aus der Selbstauskunft persönlich beantworten.'],
    ['move', 'Veränderungen im Wohnumfeld', 'Bitte den Zeitplan für Umzug oder Umbau berücksichtigen.'],
    ['travel', 'Reise während der Pflegezeit', 'Bitte die Reisepläne mit der möglichen Pflegezeit abgleichen.'],
    ['safeGarden', 'Außenbereich prüfen', 'Bitte klären, wie der Außenbereich gesichert werden soll.', 'no'],
    ['vaccinated', 'Impfstatus besprechen', 'Bitte den Impfstatus der vorhandenen Katzen im Team klären.', 'no'],
    [
      'compatibleCats',
      'Zusammenleben mit Katzen',
      'Bitte die bisherigen Erfahrungen mit Katzen besprechen.',
      'no',
    ],
    [
      'compatibleDogs',
      'Zusammenleben mit Hunden',
      'Bitte die bisherigen Erfahrungen mit anderen Hunden besprechen.',
      'no',
    ],
    ['street', 'Umgebung prüfen', 'Bitte die Verkehrssituation im Zusammenhang mit der geplanten Haltung prüfen.'],
    ['stay', 'Pflegezeit abstimmen', 'Bitte die angegebene Pflegedauer im Original prüfen.'],
  ];
  function systemAssistance(t) {
    const form = forms[t.id];
    if (!form?.suggestions) return;
    const rules = form.suggestions.map(([target, fact, value = 'yes', op = 'eq', effect = 'auto']) => ({
      id: `suggest-${target}-${fact}`,
      enabled: true,
      target,
      effect,
      name: `${t.blocks.find((b) => b.id === target).label} · ${p.facts[fact].label}`,
      when: { match: 'all', items: [{ fact, op, value }] },
    }));
    for (const [fact, name, note, value = 'yes'] of notices) {
      if (!form.questions[fact]) continue;
      const items = [{ fact, op: 'eq', value }];
      if (fact !== 'inquiry') items.push({ fact, op: 'state', value: 'uncertain' });
      rules.push({
        id: `hint-${fact}`,
        name,
        note,
        enabled: true,
        target: '',
        effect: 'note',
        level: 'check',
        when: { match: 'any', items },
      });
    }
    return { profile: t.id + '@1', rules, maps: [{ field: 'vorname', fact: 'first', mode: 'auto' }] };
  }
  Object.assign(p, { forms, questionLabels: labels, systemAssistance });
})(globalThis.HRE.assist, HRE);
