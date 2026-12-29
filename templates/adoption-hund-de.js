globalThis.HRE.templates.push({
  id: 'adoption-hund-de', schemaVersion: 1, version: '1.0.0', language: 'de', active: true,
  name: 'Selbstauskunft – Adoption Hund',
  introduction: `Hallo {{vorname}},

vielen Dank für deine Selbstauskunft und dein Interesse an einem unserer Schützlinge.

Um dich noch besser kennenzulernen habe ich noch ein paar Rückfragen zu deinen Angaben:`,
  closing: `Bitte denke daran, dass unsere Hunde aus dem Ausland oft keine Alltagssituationen kennen. Sie haben zum Teil noch nie in einem Haus gelebt, kennen weder Leine, Autos, Treppen noch fremde Menschen und brauchen eine geduldige Eingewöhnungszeit. Manche reagieren in der ersten Zeit ängstlich oder überfordert, das ist ganz normal. Es kann auch vorkommen, dass sich der Hund in der neuen Umgebung erst mal ganz anders zeigt als im Tierheim.

Ich freue mich auf deine Rückmeldung!`,
  variables: [
    { id: 'vorname', label: 'Vorname der interessierten Person', type: 'text', required: true, placeholder: 'z. B. Julia' }
  ],
  categories: [
    { id: 'wohnsituation', label: 'Wohnsituation', order: 10, exclusiveGroup: 'vermieter' },
    { id: 'familie', label: 'Familie und Haustiere', order: 20 },
    { id: 'betreuung', label: 'Eingewöhnung und Betreuung', order: 30 },
    { id: 'training', label: 'Hundetraining', order: 40, exclusiveGroup: 'trainer' },
    { id: 'anfragen', label: 'Weitere Vermittlungsanfragen', order: 50 },
    { id: 'sachkunde', label: 'Sachkundenachweis', order: 60, exclusiveGroup: 'bundesland' }
  ],
  blocks: [
    {
      id: 'vermieter_liegt_vor', label: 'Vermieterbescheinigung liegt vor',
      categoryId: 'wohnsituation', order: 10, active: true,
      text: 'Super, dass du die Hundeerlaubnis von deiner Vermietung bereits vorliegen hast! Schick sie mir gerne schon einmal zu.'
    },
    {
      id: 'vermieter_liegt_nicht_vor', label: 'Vermieterbescheinigung liegt nicht vor',
      categoryId: 'wohnsituation', order: 20, active: true,
      text: 'Wir benötigen vor dem Umzug der Fellnase eine schriftliche Einverständniserklärung deiner Vermieterin oder deines Vermieters zur Hundehaltung. Vielleicht kannst du diese schon einmal anfragen, damit sie rechtzeitig vorliegt.'
    },
    {
      id: 'kinder', label: 'Kinder', categoryId: 'familie', order: 10, active: true,
      text: 'Unsere Hunde haben im Tierheim keinen Kontakt zu Kindern, weshalb wir nicht zuverlässig einschätzen können, wie sie sich Kindern gegenüber in einem häuslichen Umfeld verhalten. Deshalb möchten wir gerne vorab wissen: Wie würdest du damit umgehen, wenn sich nach der Ankunft herausstellt, dass der Hund mit deinem Kind/ deinen Kindern überfordert ist oder es zu schwierigen Situationen kommt?'
    },
    {
      id: 'hunde', label: 'Hunde', categoryId: 'familie', order: 20, active: true,
      text: 'Leider können wir die Verträglichkeit mit deinem Hund/ deinen Hunden nicht garantieren. Wie planst du die Zusammenführung? Hast du schon Erfahrung damit oder hast dich damit beschäftigt? Wie würdest du damit umgehen, wenn es anfangs schwierig wird? Besteht die Möglichkeit in deiner Wohnung, den Hund zu separieren, falls dies nötig wäre?'
    },
    {
      id: 'katzen', label: 'Katzen', categoryId: 'familie', order: 30, active: true,
      text: `Die Hunde in unserem Partnertierheim haben in der Regel im Tierheim keinen Kontakt zu Katzen. Wir haben jedoch die Möglichkeit zu schauen, wie euer potentieller Hund auf eine Katze im Tierheim reagiert.

Dieser Test ist jedoch leider keine Garantie dafür, dass er sich auch in einer häuslichen Umgebung sozialverträglich mit Katzen zeigt. Wie stellst du dir die Zusammenführung mit deiner Katze/ deinen Katzen vor? Hast du schon Erfahrung damit oder hast dich damit beschäftigt?

Wie würdest du damit umgehen, wenn es anfangs schwierig wird? Besteht die Möglichkeit in deiner Wohnung, den Hund zu separieren, falls dies nötig wäre?`
    },
    {
      id: 'kein_urlaub_homeoffice', label: 'Kein Urlaub / Homeoffice geplant', categoryId: 'betreuung', order: 10, active: true,
      text: 'In deiner Selbstauskunft hast du angegeben, dir keinen Urlaub für die Eingewöhnungszeit zu nehmen. Wie planst du die Anfangszeit?'
    },
    {
      id: 'allein_sein', label: 'Allein sein', categoryId: 'betreuung', order: 20, active: true,
      fields: [{ id: 'stunden', label: 'Wie viele Stunden wäre der Hund täglich allein?', type: 'duration', min: 0, max: 24, required: true, placeholder: 'z. B. 4,5 oder 4–5' }],
      text: 'Du hast angegeben, dass der Hund täglich {{stunden}}h allein wäre. Es kann sein, dass ein Hund nach seiner Ankunft Trennungsängste entwickelt oder Schwierigkeiten damit hat, alleine zu bleiben. Wie würdest du damit umgehen, wenn sich herausstellt, dass der Hund das Alleinbleiben nicht oder nur sehr schwer erlernen kann? Gäbe es für diesen Fall eine alternative Betreuungsmöglichkeit?'
    },
    {
      id: 'kein_hundetrainer', label: 'Kein Hundetrainer geplant', categoryId: 'training', order: 10, active: true,
      text: 'Du hattest angegeben, dass du bei möglichen Herausforderungen keine Unterstützung durch eine:n Hundetrainer:in in Anspruch nehmen würdest. Wie würdest du mit Situationen umgehen, in denen du mit deinem eigenen Wissen nicht weiterkommst oder bei denen du unsicher bist, wie du am besten vorgehen solltest?'
    },
    {
      id: 'hundetrainer_kein_name', label: 'Hundetrainer geplant, aber kein Name angegeben', categoryId: 'training', order: 20, active: true,
      text: 'Es ist toll, dass du planst, einen Hundetrainer:in mit einzubeziehen. Hast du da schon jemanden konkret ins Auge gefasst und könntest uns den Namen nennen?'
    },
    {
      id: 'andere_organisation', label: 'Bewerbung bei anderer Organisation', categoryId: 'anfragen', order: 10, active: true,
      text: 'Ich habe gesehen, dass du dich noch bei einer anderen Organisation auf einen Hund beworben hast. Weißt du denn hier schon, wie dort der aktuelle Stand ist? Da wir alle ehrenamtlich arbeiten, wäre es super schade, wenn eine Anfrage ins Leere verläuft.'
    },
    {
      id: 'sachkunde_nrw', label: 'Nordrhein-Westfalen (40/20)', categoryId: 'sachkunde', order: 10, active: true,
      text: `Ich habe gesehen, dass du in NRW wohnst. Falls du dies noch nicht weißt, vorab schon einmal folgende Information: in NRW benötigst du für Hunde ab 20kg und/oder 40cm Schulterhöhe einen Sachkundenachweis für Hunde.

Dieser ist notwendig, um den Hund später beim Ordnungsamt anzumelden.`
    },
    {
      id: 'sachkunde_niedersachsen', label: 'Niedersachsen', categoryId: 'sachkunde', order: 20, active: true,
      text: `Ich habe gesehen, dass du in Niedersachsen wohnst. Falls du dies noch nicht weißt, vorab schon einmal folgende Information: In Niedersachsen benötigst du sogenannten Hundeführerschein.

Dieser ist notwendig, um den Hund später beim Ordnungsamt anzumelden.`
    }
  ]
});
