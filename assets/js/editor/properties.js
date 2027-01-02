HRE.installProperties = function installProperties(p) {
  const { el, btn, title, cat, move } = p;
  function properties(root) {
    const id = p.active, b = p.block(id), c = cat(id), o = b || c || (id === ':custom' ? p.t.custom : p.t);
    const details = (label, parent = root) => {
      const d = el('details');
      d.append(el('summary', '', label));
      const area = el('div', 'stack');
      d.append(area);
      parent.append(d);
      return area;
    };
    function control(parent, label, key, type = 'text', options = null) {
      const wrap = el('label', type === 'checkbox' ? 'check' : '', label),
        n = el(options ? 'select' : type === 'textarea' ? 'textarea' : 'input');
      if (options) { for (const [value, text] of options) n.add(new Option(text, value)); }
      else if (type !== 'textarea') n.type = type;
      if (type === 'checkbox') {
        n.checked = !!o[key];
        wrap.prepend(n);
      } else {
        n.value = o[key] ?? (options ? options[0][0] : '');
        wrap.append(n);
      }
      if (type === 'number') {
        n.min = 0;
        n.max = key === 'interval' ? 1200 : 500;
      }
      if (!options && ['text', 'textarea'].includes(type)) {
        if (key === 'name') n.dataset.key = key;
        n.maxLength = ['name', 'label'].includes(key) ? 150 : 5000;
        n.oninput = () => {
          p.input(() => {
            o[key] = n.value;
          });
          const title = key === 'name'
            ? p.paper.querySelector('.doc-title')
            : key === 'label' && (b || c)
            ? p.pieces.get(id)?.querySelector('.editable')
            : null;
          if (title) {
            title.value = n.value;
            title.style.height = 'auto';
            if (title.clientWidth) title.style.height = (title.scrollHeight + 2) + 'px';
          }
        };
      } else {n.onchange = () => {
          if (b && key === 'active') {
            n.checked = b.active;
            return p.toggleBlock(b);
          }
          if (key === 'categoryId') {
            const target = n.value;
            n.value = b.categoryId;
            return move(id, target);
          }
          if (key === 'review' && n.value === 'none' && b.review && b.review !== 'none') {
            n.value = b.review;
            return p.ask(
              'Prüfbedarf entfernen?',
              'Die bisherige Kennzeichnung entfällt. Bestehende Prüftermine werden dadurch nicht verschoben.',
              'Entfernen',
              () =>
                p.change(() => {
                  b.review = 'none';
                }),
            );
          }
          p.change(() => {
            if (type === 'number' && !n.value) delete o[key];
            else o[key] = type === 'checkbox' ? n.checked : type === 'number' ? Number(n.value) : n.value;
          });
        };}
      parent.append(wrap);
    }
    root.append(el('strong', '', title(id)));
    if (b || c || id === ':custom') control(root, 'Bezeichnung', 'label');
    if (b) {
      control(root, 'Kategorie', 'categoryId', '', p.t.categories.map((v) => [v.id, v.label]));
      control(root, 'Aktiv', 'active', 'checkbox');
      if (p.t.schemaVersion === 3) {
        root.append(p.ruleButton(b));
        if (p.reviewOnly(b)) root.append(el('small', 'muted', 'Nur zur manuellen Prüfung vorschlagen.'));
      }
      p.fields(details(`Zusatzfelder · ${b.fields?.length || 0}`), b);
      const rules = details('Auswahlregeln');
      for (const [key, label] of [['requires', 'Benötigt'], ['excludes', 'Schließt aus']]) {
        const target = details(label, rules);
        for (const other of p.t.blocks.filter((v) => v.id !== id)) {
          const box = el('input');
          box.type = 'checkbox';
          box.checked = !!b[key]?.includes(other.id);
          const tag = el('label', 'check', other.label);
          tag.prepend(box);
          target.append(tag);
          box.onchange = () =>
            p.change(() =>
              b[key] = box.checked ? [...(b[key] || []), other.id] : b[key].filter((v) => v !== other.id)
            );
        }
      }
      const review = details('Prüfbedarf');
      control(review, 'Prüfung', 'review', '', [['none', 'Keine'], ['technical', 'Fachlich'], [
        'legal',
        'Rechtlich',
      ], ['both', 'Beides']]);
      control(review, 'Interner Prüfhinweis', 'reviewNote', 'textarea');
      control(review, 'Wiedervorlage', 'due', 'date');
      control(review, 'Intervall in Monaten', 'interval', 'number');
      if (b.review && b.review !== 'none') review.append(btn('Prüfung öffnen', () => p.inspect(b)));
      control(details('Interne Notiz'), 'Keine Falldaten', 'note', 'textarea');
    } else if (c) {
      const box = el('input');
      box.type = 'checkbox';
      box.checked = !!c.exclusiveGroup;
      const tag = el('label', 'check', 'Nur eine Auswahl');
      tag.prepend(box);
      root.append(tag);
      box.onchange = () =>
        p.change(() => {
          if (box.checked) {
            c.exclusiveGroup = c.id;
            delete c.max;
          } else delete c.exclusiveGroup;
        });
      control(root, 'Mindestens', 'min', 'number');
      if (!c.exclusiveGroup) control(root, 'Höchstens', 'max', 'number');
    } else if (id === ':custom') {
      control(root, 'Hinweis für die Eingabe', 'placeholder');
      control(root, 'Aktiv', 'enabled', 'checkbox');
      control(root, 'Muss ausgefüllt werden', 'required', 'checkbox');
      control(root, 'Ohne Bausteine zulassen', 'alone', 'checkbox');
      control(root, 'Position', 'position', '', [
        ['start', 'Nach Einleitung'],
        ...p.t.categories.map((v) => [v.id, 'Vor ' + v.label]),
        ['end', 'Vor Abschluss'],
      ]);
    } else {
      if (id === 'general') {
        control(root, 'Name der Vorlage', 'name');
        control(root, 'Sprache', 'language', '', [['de', 'Deutsch'], ['en', 'Englisch']]);
        control(root, 'Nach Freigabe aktiv', 'active', 'checkbox');
        if (p.t.schemaVersion !== 3) legacySelection();
        if (p.manageRules && HRE.assist?.forms) {
          const profile = HRE.assist.forms[HRE.assist.profileFamily(p.t)];
          root.append(btn(p.t.assistance ? `Fragebogenprofil · ${profile.name}` : 'Fragebogenprofil einrichten',
            () => p.manageRules({ page: 'profile' }), 'ghost'));
        }
        control(details('Interne Notiz'), 'Keine Falldaten', 'note', 'textarea');
      }
      root.append(el('h3', '', 'Allgemeine Eingabefelder'));
      p.fields(root, null);

      function legacySelection() {
        const selection = HRE.selection;
        const bound = Boolean(p.t.preselection);
        const eligible = selection.supportsProfile(p.t);
        const explanation = bound
          ? selection.compatible(p.t)
            ? 'Vorauswahl für Hundeadoption ist eingerichtet. Prüfe im Testmodus, ob die Regeln zu deinen Texten passen.'
            : 'Das gebundene Paket ist mit dieser Vorlage nicht kompatibel. Die Erstellung bleibt manuell.'
          : eligible
          ? 'Vorauswahl für die deutsche Hundeadoption ist möglich. Die bisherige Freigabe bleibt unverändert.'
          : 'Die Vorlage wird bisher manuell verwendet. Über das Fragebogenprofil kannst du die Erkennung und eigene Regeln einrichten.';
        root.append(el('p', '', explanation));
        if (bound || eligible) {
          const action = bound ? 'Vorauswahl deaktivieren' : 'Vorauswahl aktivieren';
          root.append(btn(action, () => p.ask(
            action + '?',
            (bound ? 'Die Paketbindung wird aus dem Entwurf entfernt.' :
              'Das Paket für Hundeadoption schlägt anhand der Antworten Textbausteine vor. Prüfe vor der Freigabe, ob die Regeln zu den Texten passen.') +
              ' Bisherige Prüfbestätigungen müssen erneuert werden. Erst die Freigabe ändert die Vorlage für neue Mails.',
            action,
            () => p.change(() => {
              if (bound) delete p.t.preselection;
              else p.t.preselection = selection.profile;
            }),
          )));
        }
      }
    }
  }
  p.properties = properties;
};
