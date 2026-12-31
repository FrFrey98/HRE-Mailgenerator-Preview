HRE.installDocument = function installDocument(p) {
  const {
    el,
    btn,
    tool,
    icon,
    blocks,
    cat,
    title,
    pieces,
    folded,
    paper,
    makeDrag,
    itemMenu,
    add,
    importBlock,
    ruleLabel,
  } = p;
  const activate = (id) => p.activate(id);
  const highlight = () => p.highlight();
  const resizeTitles = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      if (!target.clientWidth) delete target.dataset.width;
      else if (target.dataset.width !== String(target.clientWidth)) {
        target.dataset.width = target.clientWidth;
        sizeTitle(target);
      }
    }
  });
  function sizeTitle(input) {
    input.style.height = 'auto';
    input.style.height = (input.scrollHeight + 2) + 'px';
  }
  function editable(obj, key, cls, label) {
    const input = el('textarea', 'editable ' + cls);
    input.rows = 1;
    resizeTitles.observe(input);
    input.maxLength = 150;
    input.setAttribute('aria-label', label);
    input.value = obj[key];
    input.placeholder = label;
    input.oninput = () => {
      if (/[\r\n]/.test(input.value)) input.value = input.value.replace(/[\r\n]+/g, ' ');
      sizeTitle(input);
      p.input(() => obj[key] = input.value);
    };
    input.onkeydown = (e) => {
      if (e.key === 'Enter') input.blur();
    };
    return input;
  }
  function section(id, kind) {
    const b = p.block(id), c = cat(id), node = el('section', 'piece ' + kind);
    pieces.set(id, node);
    node.tabIndex = -1;
    node.onfocusin = () => activate(id);
    node.onclick = () => activate(id);
    const head = el('div', 'piece-head');
    if (c || b) {
      const grip = tool('Verschieben', null, 'grip', 'grip');
      makeDrag(grip, id);
      grip.onclick = (e) => itemMenu(e, id);
      head.append(grip);
      node.ondragover = grip.ondragover;
      node.ondrop = grip.ondrop;
      node.ondragleave = grip.ondragleave;
    }
    if (c) {
      const toggle = tool((folded.has(id) ? 'Aufklappen: ' : 'Zuklappen: ') + title(id), () => {
        folded.has(id) ? folded.delete(id) : folded.add(id);
        documentView();
        pieces.get(id).focus();
      }, folded.has(id) ? 'chevron' : 'down');
      toggle.setAttribute('aria-expanded', !folded.has(id));
      head.append(toggle);
    }
    if (c || b) head.append(editable(c || b, 'label', '', c ? 'Kategorie' : 'Textbaustein'));
    else head.append(el('h2', '', title(id)));
    if (b && !b.active) {
      node.classList.add('inactive');
      head.append(el('small', 'tag', 'Inaktiv'));
    }
    if (b && (b.due || b.interval || b.review && b.review !== 'none')) {
      head.append(btn(
        !b.checkedAt
          ? 'Prüfung offen'
          : b.due && b.due < new Date().toLocaleDateString('sv-SE')
          ? 'Überfällig'
          : 'Geprüft',
        () => p.inspect(b),
        'ghost small review-tag',
        'condition',
      ));
    }
    head.append(
      tool(
        'Eigenschaften: ' + title(id),
        () => {
          activate(id);
          p.panel('properties');
        },
        'settings',
        'gear',
      ),
      tool('Weitere Aktionen: ' + title(id), (e) => itemMenu(e, id), 'more'),
    );
    node.append(head);
    paper.append(node);
    if (c) {
      node.append(
        el(
          'div',
          'rule',
          `${ruleLabel(c)} · ${blocks(id).length} ${blocks(id).length === 1 ? 'Baustein' : 'Bausteine'}`,
        ),
      );
      return;
    }
    if (id === ':custom') {
      node.append(
        el(
          'p',
          'muted',
          p.t.custom.enabled
            ? 'Hier können bei der Mailerstellung individuelle Fragen ergänzt werden.'
            : 'In dieser Vorlage deaktiviert.',
        ),
        btn(
          'Position und Regeln',
          () => {
            activate(id);
            p.panel('properties');
          },
          'ghost small',
          'settings',
        ),
      );
      return;
    }
    if (b && p.t.schemaVersion === 3) node.append(p.ruleButton(b, true));
    p.rich(node, id);
    if (b && b.text.length > 310) {
      node.classList.add('long');
      node.append(btn('Mehr anzeigen', () => node.classList.add('revealed'), 'ghost small reveal', 'down'));
    }
  }
  function documentView() {
    if (
      !['general', ':custom', 'introduction', 'closing'].includes(p.active) && !cat(p.active) && !p.block(p.active)
    ) p.active = 'introduction';
    resizeTitles.disconnect();
    paper.replaceChildren();
    pieces.clear();
    const meta = el('div', 'meta');
    meta.append(
      icon('text'),
      el('span', '', 'Vorlagenentwurf'),
      el('span', 'dot', '·'),
      el('span', '', p.t.language === 'de' ? 'Deutsch' : 'Englisch'),
    );
    paper.append(meta, editable(p.t, 'name', 'doc-title', 'Vorlagenname'));
    section('introduction', 'plain');
    const custom = (position) => {
      if (p.t.custom.position === position) section(':custom', 'custom');
    };
    custom('start');
    for (const c of p.t.categories) {
      custom(c.id);
      section(c.id, 'category');
      if (!folded.has(c.id)) {
        for (const b of blocks(c.id)) section(b.id, 'block');
        paper.append(btn('Textbaustein hinzufügen', () => add(c.id), 'ghost inline-add', 'plus'));
      }
    }
    paper.append(
      btn(
        p.t.categories.length ? 'Kategorie hinzufügen' : 'Erste Kategorie erstellen',
        () => add(),
        'add category-add',
        'plus',
      ),
    );
    if (!p.t.categories.length) paper.append(btn('Aus Vorlage übernehmen', importBlock, 'ghost', 'copy'));
    const orphans = p.t.blocks.filter((item) => !cat(item.categoryId));
    if (orphans.length) {
      paper.append(el('h2', 'danger', 'Ohne Kategorie · bitte zuordnen'));
      for (const b of orphans) section(b.id, 'block');
    }
    custom('end');
    section('closing', 'plain');
    highlight();
    marks();
  }
  function marks() {
    paper.querySelectorAll('.problem').forEach((n) => n.remove());
    for (const issue of HRE.inspectTemplate(p.t).filter((i) => i.level === 'error')) {
      const n = pieces.get(issue.target);
      if (!n || n.querySelector('.problem')) continue;
      n.firstChild.append(tool(issue.message, () => p.panel('issues'), 'alert', 'problem danger'));
    }
  }
  Object.assign(p, { documentView, marks, disconnect: () => resizeTitles.disconnect() });
};
