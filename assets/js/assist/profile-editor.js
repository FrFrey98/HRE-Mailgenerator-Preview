// Änderungen erfolgen an einer Kopie. Testeingaben bleiben ausschließlich im Dialog.
((p, h) => {
  const { el: e, btn: b, input, select, label, clone } = p;
  const row = (...nodes) => e('div', 'row', ...nodes);
  const panel = (...nodes) => e('div', 'panel stack', ...nodes);
  p.renderProfile = (root, save) => {
    const { t } = p.state.model, a = t.assistance, family = p.profileFamily(t), form = p.forms[family];
    const original = a.questions ?? [], entries = new Map(original.map((q) => [q.key, q]));
    const config = p.profileConfig(a), keys = Object.keys(config.questions);
    const title = (k) => entries.get(k)?.title ?? p.questionLabels[k];
    const list = e('div', 'stack');
    const search = input('', paint, 'Zum Beispiel: Abholung');
    function paint() {
      list.replaceChildren();
      const query = search.value.trim().toLowerCase();
      for (const key of keys) {
        const q = entries.get(key), variants = config.aliases[key] ?? [];
        if (
          ![title(key), config.questions[key], ...variants, ...(q?.answers ?? []).map((x) => x.text)].join(' ')
            .toLowerCase().includes(query)
        ) continue;
        const actions = row();
        if (key === 'first') actions.append(e('span', 'muted', 'Geschützt · nur zur Anrede'));
        else actions.append(b('Frage bearbeiten', () => edit(key)));
        list.append(
          panel(
            e(
              'div',
              'spread',
              e('strong', '', title(key)),
              q ? e('small', '', p.customQuestion(key) ? 'Eigene Frage' : 'Angepasst') : null,
            ),
            e('p', '', config.questions[key]),
            variants.length ? e('small', 'muted', 'Auch erkannt: ' + variants.join(' · ')) : null,
            ...(q?.answers ?? []).map((x) => e('small', '', `${x.text} → ${x.value}`)),
            actions,
          ),
        );
      }
      if (!list.children.length) list.append(e('p', '', 'Keine passende Frage gefunden.'));
    }
    function edit(key) {
      const custom = p.customQuestion(key), old = entries.get(key);
      const draft = clone(old ?? { key, aliases: [], answers: [], ...(custom ? { title: '', prompt: '' } : {}) });
      const before = JSON.stringify(draft), choices = p.answerOptions(form, key);
      const modal = p.modal(custom && !old ? 'Eigene Ja/Nein-Frage' : 'Frage bearbeiten');
      const error = e('p', 'bad'), aliases = e('div', 'stack'), answers = e('div', 'stack');
      error.setAttribute('role', 'alert');
      modal.guard(() => JSON.stringify(draft) !== before);
      const addAlias = b('Formulierung hinzufügen', () => {
        draft.aliases.push('');
        draw();
        [...aliases.querySelectorAll('input')].at(-1)?.focus();
      });
      const addAnswer = b('Antwortvariante hinzufügen', () => {
        draft.answers.push({ text: '', value: '' });
        draw();
        [...answers.querySelectorAll('input')].at(-1)?.focus();
      });
      function draw() {
        aliases.replaceChildren(
          ...draft.aliases.map((text, i) =>
            row(
              label(
                `Formulierung ${i + 1}`,
                input(text, (v) => draft.aliases[i] = v),
              ),
              b('Entfernen', () => {
                draft.aliases.splice(i, 1);
                draw();
                addAlias.focus();
              }),
            )
          ),
        );
        answers.replaceChildren(
          ...draft.answers.map((x, i) =>
            panel(
              label(
                `Antwort ${i + 1}`,
                input(x.text, (v) => x.text = v),
              ),
              label(
                'Bedeutet',
                select([['', 'Bitte wählen'], ...choices.map((v) => [v, v])], x.value, (v) => x.value = v),
              ),
              b('Entfernen', () => {
                draft.answers.splice(i, 1);
                draw();
                addAnswer.focus();
              }),
            )
          ),
        );
        addAlias.disabled = draft.aliases.length >= 12;
        addAnswer.disabled = draft.answers.length >= 30;
      }
      function apply(reset = false) {
        const next = clone(t), updated = original.filter((q) => q.key !== key);
        if (!reset && (custom || draft.aliases.length || draft.answers.length)) updated.push(draft);
        if (updated.length) next.assistance.questions = clone(updated);
        else delete next.assistance.questions;
        try {
          h.assertShape(next);
        } catch (ex) {
          error.textContent = reset
            ? 'Diese Frage wird noch verwendet. Bitte zuerst die zugehörigen Regeln, Hinweise und Feldzuordnungen ändern.'
            : ex.message;
          return;
        }
        if (save(next)) modal.close();
      }
      modal.body.append(
        e(
          'p',
          'muted',
          'Nur allgemeine Formulierungen eintragen. Keine persönlichen Angaben oder Testantworten speichern.',
        ),
        ...(custom
          ? [
            label(
              'Kurze Bezeichnung für die Regel',
              input(draft.title, (v) => draft.title = v, 'Zum Beispiel: Separates Zimmer'),
            ),
            label(
              'Frage im Formular',
              input(draft.prompt, (v) => draft.prompt = v, 'Vollständiger Wortlaut mit Fragezeichen'),
            ),
          ]
          : [
            e('h3', '', title(key)),
            e('p', '', form.questions[key]),
            ...(form.aliases[key] ?? []).map((q) => e('p', 'muted', q)),
          ]),
        e('h3', '', 'Andere Formulierungen der Frage'),
        e(
          'p',
          '',
          'Eine vollständige, gleichbedeutende Frage pro Zeile. Die ursprüngliche Frage bleibt erhalten.',
        ),
        aliases,
        addAlias,
        e('h3', '', 'Antworten'),
      );
      if (choices.length) {
        modal.body.append(
          e(
            'p',
            '',
            `Bereits bekannt: ${
              choices.join(' · ')
            }. Nur vollständige Antworten zuordnen, keine einzelnen Suchwörter.`,
          ),
          answers,
          addAnswer,
        );
      } else {modal.body.append(
          e(
            'p',
            'muted',
            'Für dieses Feld prüft die Anwendung das Format oder das Vorhandensein der Antwort. Keine freie Zuordnung zu Ja oder Nein.',
          ),
        );}
      draw();
      modal.foot.append(
        error,
        b('Abbrechen', () => modal.dialog.querySelector('.dismiss').click()),
        ...(old
          ? [b(custom ? 'Frage löschen' : 'Standard wiederherstellen', () => {
            if (confirm('Eigene Anpassungen an dieser Frage entfernen?')) apply(true);
          })]
          : []),
        b('In den Entwurf übernehmen', () => apply(), 'primary'),
      );
    }
    const next = Array.from({ length: 12 }, (_, i) => 'extra' + (i + 1)).find((k) => !entries.has(k));
    root.append(
      e('h1', '', 'Fragebogenprofil'),
      panel(
        e('h2', '', form.name),
        e(
          'p',
          '',
          'Hier legst du fest, wie die Anwendung Fragen und Antworten erkennt. Welche Texte sie vorschlägt, bestimmst du unter „Vorauswahlregeln“.',
        ),
        e(
          'p',
          'muted',
          'Änderungen gelten nur für diesen Entwurf. Bitte vor der Freigabe mit fiktiven Angaben prüfen.',
        ),
        row(
          ...(next
            ? [b('Frage hinzufügen', () => edit(next), 'primary')]
            : [e('span', '', 'Alle zwölf eigenen Fragen sind belegt.')]),
          b('Erkennung testen', () => p.trial('', null, { test: true })),
          b('Vorauswahlregeln', () => p.go('rules')),
        ),
      ),
      label('Fragen durchsuchen', search),
      list,
    );
    paint();
  };
})(globalThis.HRE.assist, HRE);
