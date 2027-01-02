// One controller per generator, including each isolated editor test session.
((app, p) => {
  function attach({ root, $, template, test, initial, usingSystem, apply, pinned }) {
    root.querySelector('.sa-entry')?.remove();
    const entry = document.createElement('div');
    entry.className = 'sa-entry';
    root.querySelector('.columns').before(entry);
    const start = document.createElement('button');
    start.className = 'sa-start';
    start.textContent = 'Selbstauskunft einfügen';
    if (!p.compatible(template)) {
      if (usingSystem) {
        entry.textContent = 'Für diesen Fragebogen gibt es noch keine automatische Erkennung. Bitte den Vornamen eintragen und die passenden Bausteine auswählen.';
        return null;
      }
      start.disabled = true;
      const info = document.createElement('span');
      const canEnable = !template.preselection && p.supportsProfile(template);
      info.textContent = canEnable
        ? 'Vorlage ohne Vorauswahl. Im Entwurf unter „Vorlageneinstellungen“ die Vorauswahl aktivieren und die Vorlage erneut freigeben.'
        : 'Für diese Vorlage ist keine passende Auswertung verfügbar. Bitte die Bausteine manuell auswählen.';
      if (!test && canEnable) info.append(' Alternativ oben unter „Vorlage“ die deutsche Hundeadoption wählen, sofern sie aktiv ist.');
      entry.append(start, info);
      return null;
    }
    let current = p.empty(), dialog, acknowledged = false;
    if (initial) {
      current.manual = [...new Set(initial.selectedBlockIds.flatMap(p.groupOf))];
      current.touched = Object.keys(initial.variables);
    }
    const review = document.createElement('button');
    const info = document.createElement('span');
    info.setAttribute('role', 'status');
    review.className = 'sa-review';
    review.textContent = 'Auswertung prüfen';
    entry.append(start, info, review);
    const choices = [...$('blocks').querySelectorAll('[data-category]')];
    const labels = new Map(template.blocks.map((b) => [b.id, b.label]));
    const warnings = () => [...current.open.map((id) => labels.get(id)), ...(current.report?.notes ?? [])];
    function sync(state) {
      current.selected = [...state.selectedBlockIds];
      current.values = { ...state.variables };
      current.custom = state.customText;
      acknowledged = false;
      const count = warnings().length;
      info.textContent = current.report
        ? `${count === 1 ? '1 offener Hinweis' : count + ' offene Hinweise'} · Nur für diese Bearbeitung`
        : 'Optional · nur fiktive Daten verwenden';
      review.hidden = !current.report;
      for (const choice of choices) {
        const label = choice.parentElement;
        label.querySelector('.sa-tag')?.remove();
        if (!choice.value || !current.report) continue;
        const open = current.open.includes(choice.value), manual = current.manual.includes(choice.value);
        if (!open && !manual && !choice.checked) continue;
        const badge = document.createElement('span');
        badge.className = 'sa-tag ' + (open ? 'warn' : manual ? '' : 'ok');
        badge.textContent = open ? '! Prüfen' : manual ? 'Manuell' : '✓ Erkannt';
        label.append(badge);
      }
    }
    function open(reviewOnly) {
      if (dialog || start.disabled) return;
      dialog = p.openDialog({
        template,
        current,
        test,
        pinned,
        review: reviewOnly,
        closed: () => {
          dialog = null;
        },
        commit(next) {
          current = next;
          apply(p.toInputs(next));
          review.focus();
        },
      });
    }
    start.onclick = () => open(false);
    review.onclick = () => open(true);
    function manual(target, fields) {
      if (target.hasAttribute('data-category')) {
        if (target.value) {
          p.choose(current, target.value, target.checked);
          if (target.value === 'allein_sein' && target.checked && current.values.stunden) {
            fields.find((f) => f.id === 'stunden').set(current.values.stunden);
          }
        } else {
          for (const input of choices) {
            if (input.value && input.dataset.category === target.dataset.category) {
              p.choose(current, input.value, false);
            }
          }
        }
      } else {
        const field = fields.find((f) => f.input === target);
        if (field) p.changeField(current, field.id, field.read());
      }
    }
    function allowCopy() {
      const lines = warnings();
      if (!lines.length || acknowledged) return true;
      acknowledged = confirm(
        `Noch ungeprüft:\n${lines.join('\n')}\n\nTrotzdem kopieren? Mit Abbrechen kannst du die Angaben prüfen.`,
      );
      return acknowledged;
    }
    return {
      sync,
      manual,
      allowCopy,
      editing(on) {
        start.disabled = review.disabled = on;
        acknowledged = false;
      },
      changed() {
        acknowledged = false;
      },
      active: () => Boolean(dialog || p.hasCase(current)),
      dirty: () => Boolean(dialog?.dirty()),
      dispose: () => dialog?.close(),
    };
  }
  p.attach = attach;
})(globalThis.HRE, globalThis.HRE.selection);
