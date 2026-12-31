HRE.installShell = function installShell(p, options) {
  const { el, btn, tool, icon, modal, row, top, root, mobile, undo, redo, flush } = p;
  const $ = (selector) => root.querySelector(selector);
  const settings = () => p.settings();
  const toggleNav = () => p.toggleNav();
  const save = () => {
    flush();
    options.onSave();
  };
  function help() {
    const m = modal('Hilfe und Tastatur');
    m.body.classList.add('stack');
    for (
      const text of [
        'Klicke in den Text, um ihn zu ändern. Über das Zahnrad öffnest du die Eigenschaften. Änderungen an Entwürfen werden erst nach der Freigabe wirksam.',
        'Text markieren und eine Bedingung festlegen oder mit {{ einen Platzhalter einfügen. Teste mit fiktiven Angaben.',
        'Strg/Cmd + K: Suche · S: Speichern · Z: Rückgängig · Umschalt + Z oder Y: Wiederholen. Escape schließt Dialoge und Seitenleisten.',
        'Lokal ohne Zugriffssperre. Keine Falldaten eintragen. Der Browser speichert Vereinsvorlagen nur auf diesem Gerät. Regelmäßig eine vollständige Sicherung herunterladen.',
      ]
    ) m.body.append(el('p', '', text));
  }
  function storage() {
    const m = modal('Speicherung des Vorlagenentwurfs');
    m.body.append(
      el('p', '', p.statusLine),
      el('p', 'muted', 'Automatische Speicherung im lokalen Browser. Keine Fall- oder Personendaten eintragen.'),
    );
    m.footer.append(
      btn('Datensicherung', () => {
        m.close();
        options.onBackup();
      }),
      btn('Jetzt speichern', () => {
        m.close();
        save();
      }, 'primary'),
    );
  }
  function status(state) {
    p.statusLine = state.problem ? `Nicht gespeichert · ${state.problem}` : state.message;
    const button = $('#designer-storage');
    if (!button) return;
    const message = state.problem ? 'Nicht gespeichert' : state.dirty ? 'Ungespeichert' : 'Gespeichert';
    button.replaceChildren(
      icon(state.problem ? 'alert' : state.dirty ? 'clock' : 'check'),
      el('span', '', message),
    );
    button.title = p.statusLine;
    button.setAttribute('aria-label', `Speicherstatus: ${p.statusLine}`);
    button.classList.toggle('danger', Boolean(state.problem));
  }
  function menu(trigger, items) {
    const popup = el('div', 'popup stack');
    popup.popover = 'auto';
    root.append(popup);
    for (const [name, symbol, run, cls = ''] of items.filter(Boolean)) {
      popup.append(btn(
        name,
        () => {
          popup.hidePopover();
          run();
        },
        'ghost ' + cls,
        symbol,
      ));
    }
    popup.ontoggle = (e) => {
      if (e.newState === 'closed') popup.remove();
    };
    popup.showPopover();
    const r = trigger.getBoundingClientRect();
    popup.style.left = Math.max(6, Math.min(innerWidth - popup.offsetWidth - 6, r.left)) + 'px';
    popup.style.top = Math.max(6, Math.min(innerHeight - popup.offsetHeight - 6, r.bottom + 4)) + 'px';
    popup.onkeydown = (e) => {
      if (e.key === 'Escape') trigger.focus();
    };
    popup.firstChild.focus();
  }
  function headingMenu(e) {
    menu(e.currentTarget, [
      ['Vorauswahl & Assistenz', 'sparkle', () => p.manageRules()],
      ['Testmodus', 'eye', p.test],
      ['Vorlagenprüfung', 'check', () => p.panel('issues')],
      ['Vorlageneinstellungen', 'settings', settings],
      ['Speichern', 'check', save],
      ['Datensicherung', 'copy', options.onBackup],
      ['Versionsverlauf', 'clock', options.onHistory],
      ['Vorlage duplizieren', 'copy', options.onDuplicate],
      ['E-Mail erstellen', 'back', options.onGenerator],
      ['Rückgängig', 'undo', undo],
      ['Wiederholen', 'redo', redo],
      ['Hilfe und Tastatur', 'help', help],
      [
        root.classList.contains('compact') ? 'Komfortable Abstände' : 'Kompakte Abstände',
        'list',
        () => root.classList.toggle('compact'),
      ],
    ]);
  }
  function header() {
    const showNav = p.showNav, panel = p.visiblePanel;
    const logo = tool('Zur Vorlagenübersicht', options.onBack, 'logo', 'brand');
    const name = btn(p.t.name || 'Unbenannt', settings, 'ghost name');
    name.title = p.t.name;
    const left = row(
      logo,
      tool(showNav ? 'Navigation ausblenden' : 'Navigation einblenden', toggleNav, 'panel', 'nav-toggle'),
      btn('Vorlagen', options.onBack, 'ghost return', 'back'),
      name,
      btn('Lokal', help, 'badge'),
    );
    left.classList.add('left');
    const back = tool('Rückgängig', undo, 'undo'), forward = tool('Wiederholen', redo, 'redo');
    back.disabled = !p.history.canUndo;
    forward.disabled = !p.history.canRedo;
    const history = row(back, forward);
    history.classList.add('history');
    const { errors, reviews, warnings } = p.counts();
    const summary = errors
      ? `${errors} Fehler`
      : reviews
      ? `${reviews} offen`
      : warnings
      ? `${warnings} Warnungen`
      : 'Keine Probleme';
    const check = btn(
      summary,
      () => p.panel(panel === 'issues' ? null : 'issues'),
      'ghost status ' + (errors ? 'danger' : ''),
      errors ? 'alert' : reviews ? 'condition' : 'check',
    );
    check.title = 'Vorlagenprüfung';
    const preview = btn(
      'Vorschau',
      () => p.panel(panel === 'preview' ? null : 'preview'),
      panel === 'preview' ? 'preview active' : 'preview',
      'eye',
    );
    const review = btn(
      ({ editing: 'Zur Prüfung', review: 'Prüfung öffnen', returned: 'Erneut zur Prüfung' })[p.stage],
      () => {
        flush();
        if (p.counts().errors) p.panel('issues');
        else p.review();
      },
      'primary submit',
      'arrow',
    );
    top.replaceChildren(
      left,
      history,
      Object.assign(btn('', storage, 'ghost session'), { id: 'designer-storage' }),
      check,
      btn('Vorauswahl', () => p.manageRules(), 'manage-rules', 'sparkle'),
      preview,
      review,
      tool('Weitere Aktionen', headingMenu, 'more'),
    );
    status(options.status());
    const mob = $('#mobile');
    mob.replaceChildren(
      btn(
        'Inhalte',
        () => {
          p.showNav = true;
          p.panel(null);
        },
        'ghost',
        'list',
      ),
      btn(
        'Bearbeiten',
        () => {
          p.showNav = false;
          p.panel(null);
        },
        'ghost',
        'edit',
      ),
      btn('Vorschau', () => p.panel('preview'), 'ghost', 'eye'),
      btn('Details', () => p.panel('properties'), 'ghost', 'settings'),
    );
    mob.children[showNav ? 0 : panel === 'preview' ? 2 : panel ? 3 : 1].classList.add('active');
  }
  Object.assign(p, { header, menu, help, status, save });
};
