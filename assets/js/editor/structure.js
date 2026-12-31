window.HRE.installStructure = function (p) {
  const { el, btn, modal, ask, toast } = p;
  const label = (item) => item.label || 'Ohne Bezeichnung';
  const ordered = (items) => [...items].sort((a, b) => a.order - b.order);
  const links = (b) => [...(b.requires || []), ...(b.excludes || [])];
  const contextCategory = () => p.block(p.active)?.categoryId || p.cat(p.active)?.id || p.t.categories[0]?.id;
  const nextOrder = (items) => Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, ...items.map((x) => x.order)) + 10);
  let drag = null;

  const reviewOnly = (b) => b.reviewOnly || /^sachkunde(?:_|$)/.test(b.id) || b.categoryId === 'sachkunde';
  const assistance = () => p.t.schemaVersion === 3 ? p.t.assistance : null;
  const rulesFor = (id) => assistance()?.rules.filter((r) => r.target === id && r.effect !== 'note') || [];

  function ruleButton(b, compact = false) {
    const rules = rulesFor(b.id);
    const count = `${rules.length} ${rules.length === 1 ? 'Regel' : 'Regeln'}`;
    const enabled = rules.filter((r) => r.enabled).length;
    const status = !rules.length ? '' : !b.active ? ' · ruht' : ` · ${enabled} aktiv`;
    const button = btn(compact ? count : `Vorauswahl: ${count}${status}`, () => {
      p.activate(b.id);
      p.manageRules({ target: b.id, page: 'rules' });
    }, compact ? 'ghost small' : '', 'sparkle');
    button.title = `Vorauswahl für „${label(b)}“ verwalten: ${count}${status}`;
    button.setAttribute('aria-label', button.title);
    return button;
  }

  function toggleBlock(b) {
    const active = !b.active;
    const run = () => p.change(() => { b.active = active; });
    const enabled = rulesFor(b.id).filter((r) => r.enabled).length;
    const mapped = assistance()?.maps.filter((m) => b.fields?.some((f) => f.id === m.field)).length;
    if (!active || !(enabled || mapped)) return run();
    ask('Textbaustein wieder aktivieren?',
      `„${label(b)}“ nutzt wieder die hinterlegte Vorauswahl (aktive Regeln: ${enabled}, Feldzuordnungen: ${mapped}). ` +
        'Bitte vor der Aktivierung prüfen, ob sie noch zum Text passen.', 'Aktivieren', run);
  }

  function ruleLabel(c) {
    if (!c) return 'Ohne Kategorie';
    const min = c.min || 0, max = c.exclusiveGroup ? 1 : c.max;
    if (max === 1) return min ? 'Genau eine Auswahl erforderlich' : 'Eine Auswahl möglich';
    if (max === 0) return 'Keine Auswahl möglich';
    if (max != null) return `${min} bis ${max} Auswahlen`;
    return min ? `Mindestens ${min} auswählen` : 'Mehrere Auswahlen möglich';
  }

  function addMenu(event) {
    p.menu(event.currentTarget, [
      ['Kategorie', 'folder', () => add()],
      ['Textbaustein', 'text', () => {
        const id = contextCategory();
        if (id) return add(id);
        ask(
          'Zuerst eine Kategorie anlegen',
          'Jeder Textbaustein gehört zu einer Kategorie.',
          'Kategorie anlegen',
          () => add(),
        );
      }],
      ['Allgemeines Eingabefeld', 'field', () => p.fieldDialog(null, null)],
      ['Aus Vorlage übernehmen', 'copy', importBlock],
    ]);
  }

  function add(categoryId) {
    const category = p.cat(categoryId);
    if (categoryId && !category) return toast('Bitte zuerst eine Zielkategorie anlegen.');
    if (category && p.t.blocks.length >= 500) return toast('Höchstens 500 Textbausteine pro Vorlage zulässig.');
    if (!category && p.t.categories.length >= 100) return toast('Höchstens 100 Kategorien pro Vorlage zulässig.');
    const m = modal(category ? 'Textbaustein hinzufügen' : 'Kategorie hinzufügen');
    const input = el('input'), name = el('label', '', 'Bezeichnung');
    input.maxLength = 150;
    name.append(input);
    if (category) m.body.append(el('p', 'muted', `Kategorie: ${label(category)} · ${ruleLabel(category)}`));
    m.body.append(name);
    function save() {
      if (!input.value.trim()) return input.focus();
      const id = p.uid(category ? 'b' : 'c');
      m.close();
      p.change(() => {
        const list = category ? p.t.blocks : p.t.categories;
        list.push({
          id,
          label: input.value.trim(),
          order: nextOrder(list),
          ...(category ? { text: '', categoryId, active: true } : {}),
          ...(assistance() && categoryId === 'sachkunde' ? { reviewOnly: true } : {}),
        });
        p.folded.delete(categoryId);
        p.active = id;
      }, 'Hinzugefügt');
      p.go(id);
      p.pieces.get(id)?.querySelector('.rich-edit')?.focus();
    }
    input.onkeydown = (event) => {
      if (event.key === 'Enter' && !event.isComposing) {
        event.preventDefault();
        save();
      }
    };
    m.footer.append(btn('Abbrechen', m.close), btn('Hinzufügen', save, 'primary'));
    input.focus();
  }

  // Resolve references in their original scopes before changing the draft. Only
  // local copies may keep links to definitions outside the copied selection.
  function copyParts(source, category, block, destination) {
    const foreign = source !== p.t;
    if (block && !destination) throw Error('Bitte zuerst eine Zielkategorie wählen.');
    const originals = block ? [block] : ordered(source.blocks.filter((b) => b.categoryId === category.id));
    if ((!block && p.t.categories.length >= 100) || p.t.blocks.length + originals.length > 500) {
      throw Error('Kopie zu groß: höchstens 100 Kategorien und 500 Textbausteine pro Vorlage.');
    }
    const blockIds = new Map(originals.map((b) => [b.id, p.uid('b')]));
    const general = new Map(source.variables.map((f) => [f.id, f]));
    const generalIds = new Map();
    function generalRef(id) {
      if (!foreign) return id;
      const field = general.get(id);
      if (!field) throw Error('Die Quelle enthält unbekannte Feldverweise. Bitte zuerst dort korrigieren.');
      if (!generalIds.has(id)) {
        generalIds.set(id, p.uid('f'));
        if (field.when) generalRef(field.when.field);
      }
      return generalIds.get(id);
    }
    function blockRef(id) {
      if (foreign && !blockIds.has(id)) {
        throw Error(
          'Eine Auswahlregel verweist auf einen Baustein außerhalb der Kopie. Bitte die gemeinsame Kategorie übernehmen oder die Quellregel in einer separaten Kopie anpassen.',
        );
      }
      return blockIds.get(id) ?? id;
    }
    function copyField(original, ref) {
      const field = structuredClone(original);
      field.id = ref(field.id);
      if (field.when) field.when.field = ref(field.when.field);
      return field;
    }
    const target = block ? destination : structuredClone(category);
    if (!target) throw Error('Bitte den Baustein zuerst einer Kategorie zuordnen.');
    if (!block) {
      target.id = p.uid('c');
      target.order = nextOrder(p.t.categories);
      if (target.exclusiveGroup) target.exclusiveGroup = p.uid('g');
    }
    const fieldIds = new Map();
    const copies = originals.map((original) => {
      const b = structuredClone(original);
      if (assistance()) {
        if (reviewOnly(original) || target.id === 'sachkunde') b.reviewOnly = true;
      } else {
        if (source.schemaVersion === 3 && reviewOnly(original)) {
          throw Error('Bitte zuerst die editierbare Vorauswahl im Ziel einrichten, damit der Schutz erhalten bleibt.');
        }
        delete b.reviewOnly;
      }
      b.id = blockIds.get(original.id);
      b.categoryId = target.id;
      if (block) b.order = nextOrder(p.t.blocks);
      delete b.checkedAt;
      for (const key of ['requires', 'excludes']) if (b[key]) b[key] = b[key].map(blockRef);
      // Ausschlüsse gelten in beide Richtungen. Auch eingehende Regeln erhalten,
      // ohne unbeteiligte Bausteine im Ziel zu ändern.
      const incoming = source.blocks.filter((other) =>
        other.excludes?.includes(original.id) && !blockIds.has(other.id)
      );
      if (incoming.length) {
        b.excludes = [...new Set([...(b.excludes || []), ...incoming.map((other) => blockRef(other.id))])];
      }
      const local = new Map((b.fields || []).map((f) => [f.id, p.uid('f')]));
      for (const [id, next] of local) fieldIds.set(id, next);
      const ref = (id) => local.get(id) ?? generalRef(id);
      if (b.fields) b.fields = b.fields.map((f) => copyField(f, ref));
      const sections = new Map((b.conditions || []).map((c) => [c.id, p.uid('s')]));
      const rewrite = (text) => text.replace(/\{\{([a-z][a-z0-9_-]*)\}\}/g, (_, id) => `{{${ref(id)}}}`);
      b.text = rewrite(b.text).replace(
        /\[\[([a-z][a-z0-9_-]*)\]\]/g,
        (token, id) => sections.has(id) ? `[[${sections.get(id)}]]` : token,
      );
      for (const c of b.conditions || []) {
        c.id = sections.get(c.id);
        c.field = ref(c.field);
        c.text = rewrite(c.text);
        if (c.one) c.one = rewrite(c.one);
      }
      return b;
    });
    const variables = source.variables.filter((f) => generalIds.has(f.id)).map((f) => copyField(f, generalRef));
    const selected = block ? copies[0] : target;
    if (!foreign) selected.label = `${selected.label.slice(0, 142)} – Kopie`;
    const additions = {
      categories: block ? [] : [target],
      blocks: copies,
      variables,
    };
    // Remapping can also increase text lengths and the expanded output size.
    const candidate = { ...p.t };
    for (const [key, items] of Object.entries(additions)) candidate[key] = [...p.t[key], ...items];
    window.HRE.assertShape(candidate);
    const rules = [], maps = [];
    if (assistance() && source.schemaVersion === 3 && source.assistance.profile === assistance().profile) {
      for (const rule of source.assistance.rules) {
        if (rule.effect === 'note' || !blockIds.has(rule.target)) continue;
        rules.push({ ...structuredClone(rule), id: p.uid('r'), target: blockIds.get(rule.target), enabled: false });
      }
      for (const map of source.assistance.maps) {
        const field = fieldIds.get(map.field) ?? generalIds.get(map.field);
        if (field) maps.push({ ...structuredClone(map), field });
      }
    }
    return { additions, id: selected.id, categoryId: target.id, rules, maps };
  }

  function duplicate(source, category, block, destination, dialog) {
    let result;
    try {
      result = copyParts(source, category, block, destination);
    } catch (error) {
      if (dialog) dialog.error.textContent = error.message;
      else toast(error.message);
      return;
    }
    function commit(rules = [], maps = []) {
      dialog?.close();
      p.change(() => {
        for (const [key, items] of Object.entries(result.additions)) p.t[key].push(...items);
        if (rules.length) assistance().rules.push(...rules);
        if (maps.length) assistance().maps.push(...maps);
        p.folded.delete(result.categoryId);
        p.active = result.id;
      }, source === p.t ? 'Dupliziert' : 'Übernommen');
      if (p.block(result.id) || p.cat(result.id)) p.go(result.id);
    }
    if (!result.rules.length && !result.maps.length) return commit();
    const m = modal('Vorauswahl mitkopieren?');
    const option = (items, text) => {
      const box = el('input');
      box.type = 'checkbox';
      if (items.length) {
        const wrap = el('label', 'check', `${text} (${items.length})`);
        wrap.prepend(box);
        m.body.append(wrap);
      }
      return box;
    };
    const rules = option(result.rules, 'Vorauswahlregeln deaktiviert kopieren');
    const maps = option(result.maps, 'Feldzuordnungen mit gleichem Übernahmemodus kopieren');
    if (result.rules.length + assistance().rules.length > 500) {
      rules.disabled = true;
      m.body.append(el('p', 'muted', 'Mit den Kopien wären es mehr als 500 Regeln.'));
    }
    if (result.rules.some((r) => r.effect === 'auto' && result.additions.blocks.some((b) => b.id === r.target && reviewOnly(b)))) {
      rules.disabled = true;
      m.body.append(el('p', 'muted', 'Automatische Vorauswahl ist für geschützte Bausteine nicht zulässig.'));
    }
    if (result.maps.length + assistance().maps.length > 250) {
      maps.disabled = true;
      m.body.append(el('p', 'muted', 'Mit den Kopien wären es mehr als 250 Feldzuordnungen.'));
    }
    m.footer.append(btn('Abbrechen', m.close), btn('Kopieren', () => {
      m.close();
      commit(rules.checked ? result.rules : [], maps.checked ? result.maps : []);
    }, 'primary'));
  }

  function importBlock() {
    const m = modal('Kategorie oder Textbaustein übernehmen');
    const sources = [...p.templates.map((t) => t.schemaVersion === 1 ? window.HRE.migrateTemplate(t) : t), p.t];
    const parts = el('div', 'stack'), details = el('div', 'stack');
    const error = el('p', 'danger');
    error.setAttribute('role', 'alert');
    m.body.classList.add('stack');
    const submit = btn('Übernehmen', null, 'primary');
    m.footer.append(btn('Abbrechen', m.close), submit);
    function choose(parent, title, choices, onSelect, initial = 0) {
      const wrap = el('label', '', title), select = el('select');
      for (const name of choices) select.append(el('option', '', name));
      select.selectedIndex = initial;
      select.onchange = () => {
        error.textContent = '';
        onSelect(select.selectedIndex);
      };
      wrap.append(select);
      parent.append(wrap);
      select.onchange();
      return select;
    }
    function showSource(index) {
      const source = sources[index];
      parts.replaceChildren();
      details.replaceChildren();
      submit.disabled = true;
      const entries = ordered(source.categories).flatMap((c) => [
        [c, null],
        ...ordered(source.blocks.filter((b) => b.categoryId === c.id)).map((b) => [c, b]),
      ]);
      if (!entries.length) return parts.append(el('p', '', 'Diese Vorlage enthält keine Kategorien.'));
      choose(
        parts,
        'Bestandteil',
        entries.map(([c, b]) => b ? `${label(c)} › ${label(b)}` : `Kategorie: ${label(c)}`),
        (i) => {
          const [c, b] = entries[i];
          let destination;
          details.replaceChildren(el('p', 'muted', `Quelle: ${label(c)} · ${ruleLabel(c)}`));
          submit.disabled = true;
          if (b) {
            details.append(el('p', '', b.text));
            if (!p.t.categories.length) {
              return details.append(
                el('p', '', 'Bitte zuerst eine Zielkategorie anlegen.'),
              );
            }
            const rule = el('p', 'muted');
            choose(details, 'Zielkategorie', p.t.categories.map(label), (j) => {
              destination = p.t.categories[j];
              rule.textContent = `Nach Übernahme gilt: ${ruleLabel(destination)}.`;
            }, Math.max(0, p.t.categories.findIndex((item) => item.id === contextCategory())));
            details.append(rule);
          } else {
            const children = entries.filter(([parent, child]) => parent === c && child).map(([, child]) =>
              label(child)
            );
            details.append(el('p', '', `Mit allen Textbausteinen: ${children.join(', ') || 'keine'}.`));
          }
          details.append(el(
            'p',
            'muted',
            (source === p.t
              ? 'Allgemeine Eingabefelder bleiben verknüpft.'
              : 'Benötigte allgemeine Eingabefelder werden separat kopiert. Bitte Doppelungen und Sprache prüfen.') +
              ' Prüfbestätigungen werden nicht übernommen. Bitte die Auswahlregeln prüfen.' +
              (source.schemaVersion === 3 && source.assistance.profile !== assistance()?.profile
                ? ' Vorauswahlregeln und Feldzuordnungen werden nicht übernommen.' : ''),
          ));
          submit.disabled = false;
          submit.onclick = () => duplicate(source, c, b, destination, { close: m.close, error });
        },
      );
    }
    const source = choose(
      m.body,
      'Quellvorlage',
      sources.map((t) =>
        `${t === p.t ? 'Dieser Entwurf: ' : ''}${t.name} · ${t.language === 'en' ? 'Englisch' : 'Deutsch'}`
      ),
      showSource,
    );
    m.body.append(parts, details, error);
    source.focus();
  }

  function move(id, to, after = false) {
    if (id === to) return;
    const b = p.block(id), dest = p.block(to);
    const target = p.cat(dest ? dest.categoryId : to);
    if (!target || (!b && (!p.cat(id) || dest))) return;
    function run() {
      if ((b && !p.block(id)) || (!b && !p.cat(id)) || !p.cat(target.id)) return;
      p.change(() => {
        const list = b ? p.t.blocks : p.t.categories;
        const [item] = list.splice(list.findIndex((v) => v.id === id), 1);
        if (b) {
          if (assistance() && (reviewOnly(item) || target.id === 'sachkunde')) item.reviewOnly = true;
          item.categoryId = target.id;
          p.folded.delete(target.id);
        }
        const index = list.findIndex((v) => v.id === to);
        list.splice(index < 0 ? list.length : index + Number(after), 0, item);
        list.forEach((v, i) => {
          v.order = (i + 1) * 10;
        });
        p.active = id;
      }, 'Verschoben');
      p.go(id);
    }
    if (b && target.id !== b.categoryId) {
      const previous = p.cat(b.categoryId);
      if (target.id === 'sachkunde' && rulesFor(id).some((r) => r.effect === 'auto')) {
        return toast('Bitte zuerst die automatischen Vorauswahlregeln auf „Zur Prüfung vorschlagen“ umstellen.');
      }
      ask(
        'Kategorie wechseln?',
        `„${p.title(id)}“ von „${previous ? label(previous) : 'Ohne Kategorie'}“ (${ruleLabel(previous)}) nach „${
          label(target)
        }“ verschieben? ` +
          `Dort gilt: ${
            ruleLabel(target)
          }. Bitte danach Mindestzahlen und Abhängigkeiten beider Kategorien prüfen.` +
          (assistance() && target.id === 'sachkunde' ? ' Der Baustein bleibt danach auf manuelle Prüfung beschränkt.' : ''),
        'Verschieben',
        run,
      );
    } else run();
  }

  function makeDrag(node, id) {
    node.draggable = true;
    node.ondragstart = (event) => {
      drag = id;
      event.dataTransfer.setData('text/plain', '');
      event.dataTransfer.effectAllowed = 'move';
      event.stopPropagation();
    };
    node.ondragend = () => {
      drag = null;
    };
    node.ondragover = (event) => {
      if (!drag || drag === id || (p.cat(drag) && !p.cat(id))) return;
      event.preventDefault();
      event.stopPropagation();
      node.classList.add('over');
    };
    node.ondragleave = () => node.classList.remove('over');
    node.ondrop = (event) => {
      if (!drag) return;
      event.preventDefault();
      event.stopPropagation();
      node.classList.remove('over');
      const from = drag;
      drag = null;
      const rect = event.currentTarget.getBoundingClientRect();
      move(from, id, event.clientY > rect.top + rect.height / 2);
    };
  }

  function remove(id) {
    const b = p.block(id);
    if (!b && p.t.custom?.position === id) return toast('Bitte zuerst die individuellen Rückfragen verschieben.');
    const affected = b ? [b] : p.blocks(id);
    const removed = new Set(affected.map((item) => item.id));
    const references = p.t.blocks.filter((item) =>
      !removed.has(item.id) && links(item).some((ref) => removed.has(ref))
    );
    if (references.length) return toast(`Zuerst Auswahlregeln ändern bei: ${references.map(label).join(', ')}.`);
    const config = assistance();
    const fields = new Set(affected.flatMap((item) => (item.fields || []).map((f) => f.id)));
    const deletedRules = config?.rules.filter((r) => r.effect !== 'note' && removed.has(r.target)) || [];
    const deletedMaps = config?.maps.filter((m) => fields.has(m.field)) || [];
    const linked = config?.rules.filter((r) => r.refs?.some((ref) => removed.has(ref))) || [];
    const consequences = deletedRules.length || deletedMaps.length || linked.length
      ? `Mit entfernen: ${deletedRules.length} Vorauswahlregeln und ${deletedMaps.length} Feldzuordnungen. ` +
        (linked.length ? `Verweise in ${linked.length} Hinweisregeln entfallen, die Hinweise bleiben erhalten. ` : '')
      : '';
    const summary = affected.map((item) =>
      `${label(item)} (${item.fields?.length || 0} Zusatzfelder, ${item.conditions?.length || 0} Bedingungen)`
    ).join('; ');
    ask(
      b ? 'Textbaustein entfernen?' : 'Kategorie samt Bausteinen entfernen?',
      `„${p.title(id)}“ aus dem Entwurf entfernen? ${
        summary ? `Betroffen: ${summary}. ` : ''
      }${consequences}Dies kann rückgängig gemacht werden.`,
      'Entfernen',
      () => {
        p.change(() => {
          if (config) {
            config.rules = config.rules.filter((r) => !deletedRules.includes(r));
            config.maps = config.maps.filter((m) => !deletedMaps.includes(m));
            for (const rule of linked) rule.refs = rule.refs.filter((ref) => !removed.has(ref));
          }
          p.t.blocks = p.t.blocks.filter((item) => !removed.has(item.id));
          if (!b) p.t.categories = p.t.categories.filter((item) => item.id !== id);
          p.active = b && p.cat(b.categoryId) ? b.categoryId : 'introduction';
        }, 'Entfernt');
        p.go(p.active);
      },
    );
  }

  function itemMenu(event, id) {
    const b = p.block(id), c = p.cat(id);
    const items = b ? p.blocks(b.categoryId) : p.t.categories;
    const i = items.findIndex((item) => item.id === id);
    const list = [['Eigenschaften', 'settings', () => {
      p.go(id);
      p.panel('properties');
    }]];
    if (b || c) {
      const destinations = b && p.t.categories.filter((item) => item.id !== b.categoryId);
      list.push(
        ['Umbenennen', 'edit', () => {
          p.go(id);
          p.pieces.get(id)?.querySelector('.editable')?.select();
        }],
        ['Duplizieren', 'copy', () => duplicate(p.t, c, b, b && p.cat(b.categoryId))],
        i > 0 && ['Nach oben', 'up', () => move(id, items[i - 1].id)],
        items[i + 1] && ['Nach unten', 'down', () => move(id, items[i + 1].id, true)],
        destinations?.length && ['Kategorie wechseln', 'folder', () => {
          const m = modal('Verschieben nach');
          m.body.classList.add('stack');
          for (const target of destinations) {
            m.body.append(btn(label(target), () => {
              m.close();
              move(id, target.id);
            }));
          }
          m.footer.append(btn('Abbrechen', m.close));
        }],
        b && [b.active ? 'Deaktivieren' : 'Aktivieren', 'eye', () => toggleBlock(b)],
        ['Entfernen', 'trash', () => remove(id), 'danger'],
      );
    }
    p.menu(event.currentTarget, list);
  }

  Object.assign(p, { addMenu, add, importBlock, makeDrag, itemMenu, move, ruleLabel, ruleButton, toggleBlock, reviewOnly });
};
