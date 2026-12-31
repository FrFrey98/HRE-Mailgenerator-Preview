// Neue Textvorschläge zur Erprobung, keine fachlich freigegebenen Vereinsvorlagen.
((app) => {
  function add(id, name, introduction, groups, language = 'de') {
    const categories = [], blocks = [];
    for (const [categoryId, label, rows] of groups) {
      categories.push({ id: categoryId, label, order: (categories.length + 1) * 10 });
      rows.forEach(([id, label, text], i) => {
        blocks.push({ id, label, text, categoryId, order: (i + 1) * 10, active: true });
      });
    }
    app.templates.push({
      id, name: `Selbstauskunft – ${name}`, language, schemaVersion: 2, version: '0.1.0', active: true,
      note: 'Textvorschlag zur Erprobung. Bitte alle Formulierungen vor der Freigabe fachlich prüfen.',
      introduction, closing: language === 'en' ? 'I look forward to hearing from you!' : 'Ich freue mich auf deine Rückmeldung!',
      variables: [{ id: 'vorname', label: 'Vorname der interessierten Person', type: 'text', required: true, placeholder: 'z. B. Kim' }],
      categories, blocks,
    });
  }

  add('adoption-katze-de', 'Adoption Katze', `Hallo {{vorname}},

vielen Dank für deine Selbstauskunft und dein Interesse daran, einer Katze ein Zuhause zu geben. Damit wir uns den Alltag bei dir besser vorstellen können, habe ich noch ein paar Fragen:`, [
    ['wohnen', 'Wohnung und Freigang', [
      ['erlaubnis', 'Erlaubnis zur Katzenhaltung', 'Wie ist die Katzenhaltung mit deiner Vermietung abgesprochen? Liegt dir dazu schon eine schriftliche Bestätigung vor?'],
      ['balkon', 'Balkon und Fenster', 'Wie möchtest du den Balkon und die Fenster sichern, die für die Katze erreichbar sind?'],
      ['freigang', 'Geplanter Freigang', 'Wie stellst du dir den Freigang vor? Erzähl mir bitte etwas über die Umgebung und den Verkehr in der Nähe deines Zuhauses.'],
    ]],
    ['zusammenleben', 'Familie und andere Tiere', [
      ['kinder', 'Kinder und Rückzugsmöglichkeiten', 'Welche Erfahrungen haben die Kinder bereits mit Katzen? Wo könnte sich die Katze zurückziehen, wenn sie Ruhe braucht?'],
      ['artgenossen', 'Vorhandene Katzen', 'Wie reagieren deine Katzen auf andere Katzen? Was ist ihnen beim Spielen und im Zusammenleben wichtig?'],
      ['hund', 'Hund im Haushalt', 'Wie verhält sich dein Hund, wenn er einer Katze begegnet? Hat er schon einmal mit einer Katze zusammengelebt?'],
    ]],
    ['alltag', 'Ankommen und Alltag', [
      ['start', 'Erste Tage', 'Wie möchtest du die ersten Tage gestalten, wenn die Katze sich zunächst versteckt und noch keinen Kontakt sucht?'],
      ['gewoehnung', 'Tiere zusammenführen', 'Wie möchtest du die Tiere miteinander bekannt machen? Welche Räume könntest du anfangs für sie trennen?'],
      ['spiel', 'Beschäftigung und Alleinsein', 'Wie sieht ein typischer Tag bei dir aus? Wann wäre die Katze allein und wann hättest du Zeit, mit ihr zu spielen?'],
    ]],
    ['planung', 'Abholung und Betreuung', [
      ['abholung', 'Fahrt nach Hause', 'Wie würdest du die Abholung und den Transport der Katze vom Treffpunkt bis nach Hause organisieren?'],
      ['vertretung', 'Betreuung bei Abwesenheit', 'Wer könnte sich um die Katze kümmern, wenn du verreist oder kurzfristig ausfällst?'],
      ['anfragen', 'Weitere Anfragen', 'Wie ist der aktuelle Stand deiner anderen Vermittlungsanfragen? Gibt es schon eine konkrete Zusage?'],
    ]],
  ]);

  add('pflegestelle-katze-de', 'Pflegestelle Katze', `Hallo {{vorname}},

vielen Dank für deine Selbstauskunft und dafür, dass du einer Katze ein Zuhause auf Zeit anbieten möchtest. Zur Aufnahme einer Pflegekatze habe ich noch ein paar Fragen:`, [
    ['zeitraum', 'Pflegezeit und Verfügbarkeit', [
      ['dauer', 'Mögliche Pflegedauer', 'Ab wann könntest du eine Pflegekatze aufnehmen? Gibt es einen Zeitpunkt, bis zu dem sie vermittelt sein müsste?'],
      ['reisen', 'Geplante Reisen', 'Wie passen deine Reisepläne zur möglichen Pflegezeit? In welchen Zeiträumen wärst du nicht zu Hause?'],
      ['weitere', 'Weitere Pflegetiere', 'Welche Tiere betreust du aktuell für andere Organisationen? Wie lange bleiben sie voraussichtlich noch bei dir?'],
    ]],
    ['wohnen', 'Platz für die Pflegekatze', [
      ['erlaubnis', 'Absprache mit der Vermietung', 'Hast du mit deiner Vermietung schon über die Aufnahme einer Pflegekatze gesprochen? Wie war die Rückmeldung?'],
      ['zimmer', 'Eigenes Zimmer', 'Wo könnte die Pflegekatze in Ruhe ankommen? Könntest du ihr bei Bedarf ein eigenes Zimmer einrichten?'],
      ['sicherung', 'Gesicherter Außenbereich', 'Wie ist der Außenbereich gesichert, den die Pflegekatze nutzen könnte? Was möchtest du vor ihrer Ankunft noch vorbereiten?'],
    ]],
    ['tiere', 'Erfahrungen und vorhandene Tiere', [
      ['erfahrung', 'Bisherige Pflegekatzen', 'Was hat bei deinen bisherigen Pflegekatzen gut funktioniert? Wobei hättest du dir mehr Unterstützung gewünscht?'],
      ['katzen', 'Reaktion der eigenen Katzen', 'Wie haben deine Katzen bisher auf neue Katzen in ihrem Zuhause reagiert?'],
      ['andere', 'Andere Haustiere', 'Welche Erfahrungen haben deine anderen Haustiere mit Katzen und wie würdest du die ersten Begegnungen gestalten?'],
    ]],
    ['betreuung', 'Aufnahme und Betreuung', [
      ['abholung', 'Abholung am Treffpunkt', 'Wie könntest du die Pflegekatze am Treffpunkt abholen? Was müssten wir dafür noch gemeinsam klären?'],
      ['alltag', 'Zeit für die Eingewöhnung', 'Wie viel Zeit hättest du in den ersten Tagen für die Pflegekatze und wie lange wäre sie danach im Alltag allein?'],
      ['ausfall', 'Kurzfristige Vertretung', 'Wer könnte bei der Versorgung der Pflegekatze einspringen, wenn du plötzlich krank wirst?'],
    ]],
  ]);

  add('pflegestelle-hund-de', 'Pflegestelle Hund', `Hallo {{vorname}},

vielen Dank für deine Selbstauskunft und dein Angebot, einen Hund vorübergehend bei dir aufzunehmen. Damit wir die Pflegezeit gemeinsam planen können, habe ich noch ein paar Fragen:`, [
    ['zeitraum', 'Pflegezeit und Abholung', [
      ['dauer', 'Zeitrahmen für die Pflege', 'Wann könnte ein Pflegehund bei dir einziehen? Wie flexibel bist du, falls die Vermittlung länger dauert als gedacht?'],
      ['weitere', 'Aktuelle Pflegehunde', 'Welche Pflegehunde leben zurzeit bei dir und wie lange bleiben sie voraussichtlich noch?'],
      ['abholung', 'Abholung organisieren', 'Wie würdest du die Fahrt vom Treffpunkt zu dir nach Hause organisieren? Wo brauchst du noch Unterstützung?'],
    ]],
    ['wohnen', 'Wohnen und Umgebung', [
      ['erlaubnis', 'Absprache mit der Vermietung', 'Was hast du mit deiner Vermietung zur Aufnahme eines Pflegehundes vereinbart? Liegt dir die Zustimmung schriftlich vor?'],
      ['treppen', 'Zugang zur Wohnung', 'Welche Treppen müsste der Pflegehund auf dem Weg nach draußen bewältigen? Gibt es eine Alternative, falls er sich das anfangs nicht zutraut?'],
      ['wege', 'Ruhige Spazierwege', 'Wo könntest du mit dem Pflegehund anfangs kurze, ruhige Runden gehen? Was begegnet euch auf dem Weg dorthin?'],
    ]],
    ['haushalt', 'Familie und Tiere', [
      ['kinder', 'Kinder im Haushalt', 'Wie möchtest du die Kinder auf den Pflegehund vorbereiten? Wo hätte er einen ungestörten Ruheplatz?'],
      ['hunde', 'Begegnung mit eigenen Hunden', 'Wie reagieren deine Hunde auf fremde Hunde zu Hause? Wie würdest du das erste Kennenlernen gestalten?'],
      ['katzen', 'Zusammenleben mit Katzen', 'Sind deine Katzen an Hunde gewöhnt? Wie könntest du die Tiere bei Bedarf räumlich trennen?'],
    ]],
    ['alltag', 'Eingewöhnung und Unterstützung', [
      ['allein', 'Betreuung in der Anfangszeit', 'Wie würdest du die Betreuung organisieren, wenn der Pflegehund anfangs noch nicht allein bleiben kann?'],
      ['erfahrung', 'Erfahrung mit unsicheren Hunden', 'Welche Erfahrungen hast du mit Hunden gemacht, die sich draußen noch sehr unsicher fühlen? Was hat ihnen geholfen?'],
      ['hilfe', 'Unterstützung bei Schwierigkeiten', 'In welchen Situationen würdest du dir Unterstützung von uns oder einer Hundetrainerin oder einem Hundetrainer wünschen?'],
    ]],
  ]);

  add('adoption-hund-en', 'Adoption Hund (Englisch)', `Hi {{vorname}},

Thank you for filling out the questionnaire and for your interest in adopting a dog. I have a few follow-up questions to help us picture what life with you would be like:`, [
    ['wohnen', 'Wohnsituation', [
      ['erlaubnis', 'Erlaubnis zur Hundehaltung', 'Have you discussed keeping a dog with your landlord? If so, have they confirmed their agreement in writing?'],
      ['zugang', 'Zugang zur Wohnung', 'Are there any stairs on the way into your home? How would you help the dog if they were afraid to use them at first?'],
      ['spaziergang', 'Spazierwege', 'Where could you take the dog for short, quiet walks while they settle in?'],
    ]],
    ['familie', 'Familie und Haustiere', [
      ['kinder', 'Kinder im Haushalt', 'How much experience do the children have with dogs? Where could the dog go for some quiet time?'],
      ['hunde', 'Weitere Hunde', 'How do your dogs react when another dog visits your home? How would you introduce them to a new dog?'],
      ['katzen', 'Katzen im Haushalt', 'Have your cats lived with a dog before? How could you give them a separate space while the animals get used to each other?'],
    ]],
    ['alltag', 'Eingewöhnung und Betreuung', [
      ['ankunft', 'Zeit für die Eingewöhnung', 'What would the first few days look like for the dog? Who would be at home to help them settle in?'],
      ['allein', 'Alleinbleiben', 'How long would the dog usually be on their own? What would you do if they needed more time to get used to being alone?'],
      ['vertretung', 'Betreuung bei Abwesenheit', 'Who could look after the dog if you were ill or away from home? Has that person cared for a dog before?'],
    ]],
    ['planung', 'Vorbereitung und weitere Anfragen', [
      ['abholung', 'Abholung am Treffpunkt', 'How would you get the dog home from the meeting point? Is there anything about the journey you would like to discuss?'],
      ['training', 'Hundetraining', 'Have you already spoken to a dog trainer? What would you like their help with?'],
      ['anfragen', 'Weitere Vermittlungsanfragen', 'How are your applications with other rescue organisations progressing? Have you already agreed to adopt a particular dog?'],
    ]],
  ], 'en');
})(globalThis.HRE);
