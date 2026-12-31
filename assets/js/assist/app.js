// Eine Redaktion pro Editor. Nur angenommene Vorlagenstände gehen an dessen Historie.
((p) => {
  const { el: e, btn: b, state: s, clone, select, input, label } = p;
  const pages = {
    home: 'Übersicht',
    profile: 'Fragebogenprofil',
    rules: 'Vorauswahlregeln',
    notes: 'Prüfhinweise',
    maps: 'Feldzuordnungen',
    facts: 'Verfügbare Angaben',
    issues: 'Probleme',
    lab: 'Testen',
    help: 'Hilfe',
  };
  const effects = { auto: 'Vorauswählen', check: 'Prüfen lassen', note: 'Hinweis' };
  const row = (...nodes) => e('div', 'row', ...nodes);
  const panel = (...nodes) => e('div', 'panel stack', ...nodes);
  const go = (page, text = pages[page], css = '') => b(text, () => p.go(page), css);
  const test = () => p.trial('', null, { test: true });
  let admin;

  p.openAdmin = (template, { save, history = [], page = 'home', target = '', field = '' }) => {
    if (admin?.dialog.open) return;
    const modal = p.modal('Vorauswahl & Assistenz', true);
    modal.dialog.classList.add('rm-admin');
    const enabled = p.supports(template);
    const requested = field ? 'maps' : target ? 'rules' : Object.hasOwn(pages, page) ? page : 'home';
    admin = { ...modal, save, filters: {}, positions: {}, requested, field, target };
    Object.assign(s, {
      model: p.modelFor(clone(template)),
      lab: null,
      page: enabled ? requested : 'home',
      history: history.filter((t) => p.supports(t) && p.profileFamily(t) === p.profileFamily(template)).map((t) =>
        p.modelFor(t)
      ),
    });
    modal.guard(() => !!s.lab?.dirty);
    modal.dialog.addEventListener('close', () => {
      if (admin?.dialog !== modal.dialog) return;
      admin = null;
      Object.assign(s, { model: null, history: [], lab: null, page: 'home' });
    }, { once: true });
    modal.foot.append(
      e('span', 'muted grow', 'Übernommene Schritte im Dokument speichern oder rückgängig machen.'),
      b('Zurück zum Dokument', () => modal.dialog.querySelector('.dismiss').click()),
    );
    if (enabled) enter();
    else if (template.schemaVersion === 3 || (template.preselection && !s.model.rules.length)) {
      modal.body.append(
        panel(e('h2', '', 'Profil nicht verfügbar'), 'Diese Fassung lässt sich hier nicht bearbeiten.'),
      );
    } else {
      const fixed = !!template.preselection;
      let selected = template.language === 'en' ? 'adoption-hund-en' : 'adoption-hund-de';
      modal.body.append(panel(
        e('div', 'rm-section', template.name),
        e('h1', '', fixed ? 'Hundeadoption · Deutsch · Version 1' : 'Welcher Fragebogen passt zur Vorlage?'),
        fixed ? null : label(
          'Fragebogenprofil',
          select(Object.entries(p.forms).map(([id, f]) => [id, f.name]), selected, (id) => selected = id),
        ),
        e(
          'p',
          '',
          fixed
            ? 'Diese Vorlage nutzt ein festes Paket. Für eigene Änderungen kannst du die vorgeschlagenen Regeln, Hinweise und Feldzuordnungen als eigenständige Kopie in den Entwurf übernehmen.'
            : 'Das Profil legt fest, welche Angaben erkannt werden. Du startest ohne Regeln. Bausteine und Felder ordnest du danach selbst zu.',
        ),
        fixed
          ? e(
            'details',
            '',
            e(
              'summary',
              '',
              `${s.model.rules.length} Regeln und Hinweise · ${s.model.maps.length} Feldzuordnungen`,
            ),
            ...s.model.rules.map((r) => e('p', '', `${r.name} · ${p.describe(r.when)}`)),
            ...s.model.maps.map((m) => e('p', '', `${p.facts[m.fact].label} → ${fieldName(m.field)}`)),
          )
          : null,
        e(
          'p',
          'muted',
          'Nur der Entwurf ändert sich. Verhalten mit erfundenen Angaben prüfen und vor der Nutzung gesondert freigeben. Ohne Übernahme bleibt die bisherige Arbeitsweise erhalten.',
        ),
        row(
          b(fixed ? 'Als bearbeitbare Regeln übernehmen' : 'Profil einrichten', () => {
            if (commit(p.enable(template, selected + '@1'))) enter();
          }, 'primary'),
          fixed
            ? b('Vorschlag testen', () =>
              p.trial('', null, {
                template: p.enable(template),
                test: true,
              }))
            : null,
        ),
      ));
    }
  };
  function fieldName(id) {
    const { variables, blocks } = s.model.t;
    return [...variables, ...blocks.flatMap((x) => x.fields || [])].find((x) => x.id === id)?.label ||
      'Feld fehlt';
  }
  function enter() {
    s.page = admin.requested;
    render();
    if (admin.field) p.mapping(admin.field);
  }
  function commit(t) {
    try {
      // Nach dem Speichern kann die Redaktion veraltete Prüfbestätigungen entfernt haben.
      const accepted = admin.save(clone(t));
      if (accepted?.schemaVersion === 3) t = accepted;
      if (accepted === false) {
        p.toast('Änderung nicht übernommen. Bitte den Entwurf prüfen.');
        return false;
      }
    } catch (error) {
      p.toast('Änderung nicht übernommen. ' + (error.message || 'Bitte den Entwurf prüfen.'));
      return false;
    }
    s.model = p.modelFor(t);
    return true;
  }
  p.save = ({ rules, maps }) => {
    if (!admin?.dialog.open || !p.supports(s.model.t)) return false;
    // Der Zuordnungs- und der Regeleditor können ganze Listen ersetzen.
    const t = clone(s.model.t);
    Object.assign(t.assistance, clone({ rules, maps }));
    if (JSON.stringify(t) === JSON.stringify(s.model.t)) return true;
    if (!commit(t)) return false;
    render();
    return true;
  };
  p.go = (page) => {
    admin.positions[s.page] = admin.body.scrollTop;
    s.page = page;
    render();
    admin.body.scrollTop = admin.positions[page] || 0;
    admin.body.querySelector('h1')?.focus({ preventScroll: true });
  };

  function home(root, counts) {
    const { t, rules } = s.model;
    const manual = t.blocks.filter((x) => x.active && !rules.some((r) => r.target === x.id && r.enabled));
    root.append(
      e(
        'div',
        'panel rm-start stack',
        e('div', 'rm-section', 'Entwurf · ' + p.forms[p.profileFamily(t)].name),
        e('h1', '', t.name),
        e(
          'p',
          '',
          'Welche Rückfragen passen zur Selbstauskunft? Lege fest, wann ein Baustein vorgeschlagen wird. Prüfe das Ergebnis mit erfundenen Angaben.',
        ),
        row(
          b('Selbstauskunft testen', test, 'primary'),
          go('profile', 'Erkennung anpassen'),
          go('rules', 'Regeln ansehen'),
          go('help', 'So geht’s'),
        ),
      ),
    );
    const grid = e('div', 'rm-grid');
    for (const key of ['rules', 'notes', 'maps', 'issues']) {
      const card = go(key, '', 'panel rm-stat');
      card.append(e('strong', '', counts[key]), pages[key], e('span', '', 'Ansehen →'));
      grid.append(card);
    }
    root.append(
      grid,
      panel(
        e('h2', '', 'Schnellzugriff'),
        row(
          b('+ Neue Regel', () => p.editRule()),
          b('+ Neuer Prüfhinweis', () => p.editRule(null, '', 'note')),
          go('maps'),
          go('lab', 'Beispiele testen'),
        ),
        !t.blocks.length ? e('p', 'muted', 'Lege im Dokument zuerst einen Textbaustein an.') : null,
        manual.length
          ? e(
            'details',
            '',
            e('summary', '', `Manuell nutzbare Bausteine ohne aktive Regel · ${manual.length}`),
            ...manual.map((x) =>
              e(
                'div',
                'spread',
                x.label,
                b('+ Regel', () => p.editRule(null, x.id), 'quiet'),
              )
            ),
          )
          : null,
      ),
    );
  }

  function list(root, notes, problems) {
    const m = s.model, base = s.history.at(-1), definitions = p.catalog(m.t);
    const source = HRE.templates.find((t) => t.id === p.profileFamily(m.t));
    const sys = source ? p.modelFor(HRE.prepareSystem(source)).rules : [];
    const f = admin.filters[s.page] ??= {
      q: '',
      filter: '',
      status: '',
      group: 'category',
      open: new Set(),
      target: notes ? '' : admin.target,
    };
    const area = e('div', 'stack rm-list'), count = e('span', 'muted');
    count.setAttribute('role', 'status');
    const block = (r) => m.t.blocks.find((x) => x.id === r.target);
    const name = (r) => r.name || block(r)?.label || 'Neue Regel';
    const category = (r) =>
      notes
        ? definitions[p.factIds(r.when)[0]]?.group
        : m.t.categories.find((c) => c.id === block(r)?.categoryId)?.label;
    const matches = (r, k) => {
      switch (k) {
        case 'active':
          return r.enabled;
        case 'off':
          return !r.enabled;
        case 'changed':
          return JSON.stringify(base?.rules.find((x) => x.id === r.id)) !== JSON.stringify(r);
        case 'issues':
          return problems.some((x) => x.ruleId === r.id);
        case 'system':
          return sys.some((x) => x.id === r.id);
        case 'own':
          return !sys.some((x) => x.id === r.id);
        default:
          return !k || r.effect === k;
      }
    };
    function update(r, act) {
      const next = clone(m), item = next.rules.find((x) => x.id === r.id);
      if (act === 'delete') {
        if (!confirm('Diese Regel aus dem Entwurf entfernen? Textbausteine bleiben erhalten.')) return;
        next.rules = next.rules.filter((x) => x.id !== item.id);
      } else if (act === 'copy') {
        if (m.rules.length >= 500 || !notes && m.rules.filter((x) => x.target === r.target).length >= 20) {
          return p.toast('Maximal 500 Regeln und 20 je Baustein.');
        }
        next.rules.push({ ...clone(item), id: p.id(), enabled: false, name: name(r).slice(0, 142) + ' · Kopie' });
      } else {
        item.enabled = !item.enabled;
        if (item.enabled && p.issues(next).some((x) => x.ruleId === r.id && x.level === 'error')) {
          return p.toast('Vor der Aktivierung bitte die Regel bearbeiten und die Fehler beheben.');
        }
      }
      p.save(next);
    }
    function paint() {
      area.replaceChildren();
      let n = 0;
      const groups = new Map();
      for (const r of m.rules) {
        if (
          (r.effect === 'note') !== notes || f.target && r.target !== f.target || !matches(r, f.status) ||
          !matches(r, f.filter)
        ) continue;
        const summary = p.describe(r.when, definitions);
        if (
          ![name(r), category(r), summary, block(r)?.label, r.note, r.explanation, r.description].join(' ')
            .toLowerCase().includes(f.q.toLowerCase())
        ) continue;
        const group = ({
          category: category(r),
          target: block(r)?.label,
          fact: definitions[p.factIds(r.when)[0]]?.label,
          effect: effects[r.effect],
          status: r.enabled ? 'Aktiv' : 'Inaktiv',
          all: 'Alle',
        })[f.group] || 'Weitere';
        n++;
        if (!groups.has(group)) {
          const node = panel(e('h2', '', group));
          groups.set(group, node);
          area.append(node);
        }
        const details = e(
          'details',
          '',
          e(
            'summary',
            '',
            e(
              'small',
              `badge ${r.enabled && r.effect === 'auto' ? 'ok' : ''}`,
              r.enabled ? effects[r.effect] : 'Inaktiv',
            ),
            name(r),
          ),
          e(
            'div',
            'stack',
            e(
              'p',
              '',
              e('strong', '', notes ? 'Hinweis: ' : 'Baustein: '),
              r.note || block(r)?.label || 'Ziel fehlt',
            ),
            e('p', 'muted', e('strong', '', 'Bedingung: '), summary),
            r.explanation ? e('p', '', r.explanation) : null,
            ...problems.filter((x) => x.ruleId === r.id).map((x) =>
              e('p', x.level === 'error' ? 'bad' : 'warn', x.message)
            ),
            row(
              b('Bearbeiten und testen', () => p.editRule(r.id), 'primary'),
              b('Duplizieren', () => update(r, 'copy')),
              b(r.enabled ? 'Deaktivieren' : 'Aktivieren', () => update(r, 'toggle')),
              b('Löschen', () => update(r, 'delete'), 'danger'),
            ),
          ),
        );
        details.open = f.open.has(r.id);
        details.ontoggle = () => {
          if (details.isConnected) details.open ? f.open.add(r.id) : f.open.delete(r.id);
        };
        groups.get(group).append(details);
      }
      count.textContent = `${n} Treffer`;
      if (!n) area.append(panel('Keine passenden Regeln. Filter zurücksetzen oder eine neue Regel erstellen.'));
    }
    const filter = (title, key, values) =>
      label(
        title,
        select(values, f[key], (v) => {
          f[key] = v;
          paint();
        }),
      );
    root.append(
      e(
        'div',
        'spread',
        e('h1', '', pages[s.page]),
        b(
          notes ? '+ Neuer Prüfhinweis' : '+ Neue Regel',
          () => p.editRule(null, f.target, notes ? 'note' : 'auto'),
          'primary',
        ),
      ),
      panel(
        label(
          'Regeln suchen',
          input(f.q, (v) => {
            f.q = v;
            paint();
          }, 'Name, Angabe oder Text …'),
        ),
        e(
          'div',
          'row rm-filters',
          !notes ? filter('Baustein', 'target', [['', 'Alle'], ...m.t.blocks.map((x) => [x.id, x.label])]) : null,
          filter('Status', 'status', [['', 'Alle'], ['active', 'Aktiv'], ['off', 'Inaktiv']]),
          filter('Filter', 'filter', [
            ['', 'Alle'],
            ...notes ? [] : [['auto', 'Vorauswahl'], ['check', 'Prüfen']],
            ['changed', 'Geändert'],
            ['issues', 'Probleme'],
            ['own', 'Eigene'],
            ['system', 'Aus Systemregel'],
          ]),
          filter('Gruppierung', 'group', [
            ['category', 'Themen'],
            ...notes ? [] : [['target', 'Baustein'], ['effect', 'Wirkung']],
            ['fact', 'Erste Angabe'],
            ['status', 'Status'],
            ['all', 'Keine'],
          ]),
          b('Zurücksetzen', () => {
            delete admin.filters[s.page];
            admin.target = '';
            render();
          }, 'quiet'),
          count,
        ),
      ),
      area,
    );
    paint();
  }
  function facts(root) {
    const area = e('div', 'stack');
    const filters = admin.filters.facts ??= { query: '' };
    function paint(term) {
      filters.query = term;
      area.replaceChildren();
      const groups = new Map();
      for (const def of Object.values(p.catalog(s.model.t))) {
        const options = def.type === 'boolean' ? 'Ja · Nein' : def.options?.map((o) => o[1]).join(' · ');
        if (
          ![def.label, def.group, def.question, def.help, options].join(' ').toLowerCase().includes(
            term.toLowerCase(),
          )
        ) continue;
        if (!groups.has(def.group)) {
          const g = e('div', 'panel rm-list', e('h2', '', def.group));
          groups.set(def.group, g);
          area.append(g);
        }
        groups.get(def.group).append(
          e(
            'details',
            '',
            e('summary', '', def.label),
            e('p', '', def.question || 'Abgeleitete oder manuelle Angabe'),
            e('p', 'muted', [def.help, options].filter(Boolean).join(' · ')),
          ),
        );
      }
      if (!groups.size) area.append(panel('Keine passenden Angaben.'));
    }
    root.append(
      e('h1', '', pages.facts),
      label('Fragen und Angaben durchsuchen', input(filters.query, paint, 'Zum Beispiel: Wohnung')),
      area,
    );
    paint(filters.query);
  }
  function help(root) {
    root.append(
      e('h1', '', 'Hilfe zur Vorauswahl'),
      panel(
        e('h2', '', '1 · Wann soll etwas passieren?'),
        'Wähle eine Angabe und einen Vergleich. Bei „Alle“ muss jede Bedingung erfüllt sein. „Mindestens eine“ genügt, wenn eine davon zutrifft. Gruppen verbinden beide Varianten.',
        'Beispiel: „Katzen im Haushalt = Ja“. Eine fehlende Antwort zählt nicht als Nein. Nutze für Lücken den Vergleich „Erkennungszustand“.',
        row(go('facts'), go('rules')),
      ),
      panel(
        e('h2', '', '2 · Was soll passieren?'),
        'Eine Regel kann einen Baustein vorauswählen oder zur Prüfung vorschlagen. Prüfung hat Vorrang. Sachkunde bleibt eine manuelle Entscheidung. Ein interner Hinweis erscheint nicht in der Antwortmail.',
        'Feldzuordnungen sind unabhängig davon: Sie liefern einen Wert, beispielsweise den Vornamen. Wähle zwischen Vorausfüllen, Bestätigen und Orientierung.',
        row(go('notes'), go('maps')),
      ),
      panel(
        e('h2', '', '3 · Was kommt heraus?'),
        'Der Live-Test prüft einzelne Bedingungen. Teste danach das Zusammenspiel mit einer erfundenen Selbstauskunft. Eigene Testangaben verlassen die Regelverwaltung nicht.',
        'Übernehmen ändert den Entwurf. Speichern, Rückgängig und Freigabe findest du im Vorlageneditor.',
        row(go('issues'), go('lab')),
      ),
    );
  }
  function render() {
    const { body } = admin, top = body.scrollTop, m = s.model;
    const restoreFocus = body.contains(document.activeElement);
    const issues = p.issues(m);
    const counts = {
      rules: m.rules.filter((r) => r.effect !== 'note').length,
      notes: m.rules.filter((r) => r.effect === 'note').length,
      maps: m.maps.length,
      issues: issues.filter((x) => x.level !== 'info').length,
      facts: Object.keys(p.catalog(m.t)).length,
    };
    const nav = e('nav', 'rm-nav'), root = e('div', 'stack');
    nav.setAttribute('aria-label', 'Vorauswahl');
    for (const key of Object.keys(pages)) {
      if (key === 'home' || key === 'issues') {
        nav.append(e('div', 'rm-section', key === 'home' ? 'Konfiguration' : 'Prüfen'));
      }
      const link = go(key, pages[key], key === s.page ? 'current' : '');
      if (key === s.page) link.setAttribute('aria-current', 'page');
      if (key in counts) link.append(e('small', '', counts[key]));
      nav.append(link);
    }
    switch (s.page) {
      case 'home':
        home(root, counts);
        break;
      case 'rules':
      case 'notes':
        list(root, s.page === 'notes', issues);
        break;
      case 'profile':
        p.renderProfile(root, (next) => {
          if (!commit(next)) return false;
          render();
          p.toast('Fragebogenprofil im Entwurf geändert. Bitte die Erkennung testen.');
          return true;
        });
        break;
      case 'facts':
        facts(root);
        break;
      case 'issues':
        root.append(
          e('h1', '', 'Probleme'),
          e('p', 'muted', 'Die automatische Prüfung ersetzt keine fachliche Kontrolle.'),
        );
        if (!counts.issues) root.append(e('p', 'panel ok', 'Keine Regel- oder Zuordnungsprobleme erkannt.'));
        for (const x of issues) {
          root.append(
            e(
              'div',
              'panel spread',
              e(
                'span',
                x.level === 'error' ? 'bad' : 'warn',
                [m.rules.find((r) => r.id === x.ruleId)?.name, x.message].filter(Boolean).join(' · '),
              ),
              x.ruleId ? b('Regel öffnen', () => p.editRule(x.ruleId)) : go('maps'),
            ),
          );
        }
        break;
      case 'lab':
        root.append(e('h1', '', 'Testen'));
        p.renderLab(root);
        break;
      case 'maps':
        root.append(e('h1', '', pages.maps));
        p.renderMaps(root);
        break;
      case 'help':
        help(root);
        break;
    }
    root.querySelector('h1').tabIndex = -1;
    body.replaceChildren(e('div', 'rm-layout', nav, root));
    body.scrollTop = top;
    if (restoreFocus) root.querySelector('h1').focus({ preventScroll: true });
  }
})(globalThis.HRE.assist);
