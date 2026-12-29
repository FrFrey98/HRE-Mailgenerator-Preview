HRE.installNavigation = function installNavigation(p) {
  const {
    el,
    btn,
    tool,
    icon,
    row,
    nav,
    paper,
    opened,
    cat,
    blocks,
    title,
    menu,
    settings,
    help,
    makeDrag,
    itemMenu,
    addMenu,
  } = p;
  let expanded = false, query = '';
  const highlight = () => p.highlight();
  function navigation() {
    const scroll = nav.querySelector('.tree')?.scrollTop || 0;
    const h = row(
      el('h2', '', 'Inhalte'),
      tool('Strukturansicht', (e) =>
        menu(e.currentTarget, [['Alle aufklappen', 'down', () => {
          p.t.categories.forEach((c) => opened.add(c.id));
          navigation();
        }], ['Alle zuklappen', 'up', () => {
          opened.clear();
          navigation();
        }], [expanded ? 'Texte kürzen' : 'Ganze Texte anzeigen', 'text', () => {
          expanded = !expanded;
          paper.classList.toggle('expanded', expanded);
        }]]), 'more'),
    );
    const search = el('input');
    search.type = 'search';
    search.placeholder = 'Suchen …';
    search.value = query;
    search.setAttribute('aria-label', 'Inhalte durchsuchen');
    const bar = row(icon('search'), search, el('kbd', '', 'Strg K'));
    bar.classList.add('search');
    const tree = el('div', 'tree');
    search.oninput = () => {
      query = search.value;
      fill();
    };
    function fill() {
      tree.replaceChildren();
      const q = query.trim().toLowerCase();
      function entry(id, object, cls = '') {
        const c = cat(id), label = title(id);
        const text = (typeof object === 'string' ? object : [
          object.text,
          object.note,
          object.reviewNote,
          ...((object.conditions || []).flatMap((rule) => [rule.one, rule.text])),
        ].join(' ')).toLowerCase();
        if (q && !label.toLowerCase().includes(q) && !text.includes(q)) return;
        const line = el('div', 'branch ' + cls);
        const b = btn('', () => p.go(id), 'ghost branch-btn');
        b.dataset.ref = id;
        b.title = label;
        if (c) {
          const open = opened.has(id);
          const toggle = tool(label + (open ? ' zuklappen' : ' aufklappen'), () => {
            open ? opened.delete(id) : opened.add(id);
            fill();
          }, open ? 'down' : 'chevron');
          toggle.setAttribute('aria-expanded', open);
          line.append(toggle);
        } else if (!p.block(id)) b.append(icon(id === ':custom' ? 'field' : 'text'));
        b.append(el('span', '', label));
        line.append(b);
        if (c) line.append(el('small', '', blocks(id).length));
        if (c || p.block(id)) {
          makeDrag(line, id);
          line.append(tool(`Aktionen: ${label}`, (e) => itemMenu(e, id), 'more', 'branch-actions'));
        }
        tree.append(line);
      }
      entry('introduction', p.t.introduction);
      if (p.t.custom.position === 'start') entry(':custom', p.t.custom);
      for (const c of p.t.categories) {
        if (c.id === p.t.custom.position) entry(':custom', p.t.custom);
        entry(c.id, c);
        if (q || opened.has(c.id)) { for (const b of blocks(c.id)) entry(b.id, b, 'sub'); }
      }
      if (p.t.custom.position === 'end') entry(':custom', p.t.custom);
      for (const orphan of p.t.blocks.filter((b) => !cat(b.categoryId))) entry(orphan.id, orphan);
      entry('closing', p.t.closing);
      if (q) {
        for (const owner of [null, ...p.t.blocks]) {
          for (const f of (owner ? owner.fields : p.t.variables) || []) {
            if (
              [
                f.id,
                f.label,
                f.help,
                f.placeholder,
                f.fallback,
                ...(f.options || []).flatMap((option) => [option.label, option.output]),
              ].join(' ').toLowerCase().includes(q)
            ) {
              tree.append(btn(f.label, () => p.fieldDialog(owner, f), 'ghost', 'field'));
            }
          }
        }
        if (p.t.note?.toLowerCase().includes(q)) tree.append(btn('Interne Notiz', settings, 'ghost', 'text'));
        if (!tree.childElementCount) tree.append(el('p', 'muted', 'Keine Treffer.'));
      }
      highlight();
    }
    const foot = el('div', 'nav-foot');
    foot.append(
      btn('Vorlageneinstellungen', settings, 'ghost', 'settings'),
      btn('Hilfe und Tastatur', help, 'ghost', 'help'),
      el('small', 'muted', 'Lokal · Keine Zugriffssperre.\nKeine Falldaten eintragen.'),
    );
    nav.replaceChildren(h, bar, tree, btn('Hinzufügen', addMenu, 'add', 'plus'), foot);
    fill();
    tree.scrollTop = scroll;
  }
  p.navigation = navigation;
};
