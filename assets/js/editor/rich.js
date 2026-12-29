window.HRE.installRich = function (p) {
  'use strict';
  const limit = 20000;
  const tooLong = 'Maximal 20.000 Zeichen einschließlich Platzhaltern möglich.';
  const clipboardType = 'application/x-hre-fragment';
  const tokens = /\{\{([a-z][a-z0-9_-]*)\}\}|\[\[([a-z][a-z0-9_-]*)\]\]/g;
  const placeholder = (f) => `{{${f.id}}}`;
  const marker = (c) => `[[${c.id}]]`;
  const short = (f) => f.label || 'Feld ohne Bezeichnung';
  const ops = { filled: 'ausgefüllt', empty: 'leer', is: 'gleich', singular: 'Einzahl / Mehrzahl' };
  const values = (f) =>
    f.type === 'boolean'
      ? [['yes', 'Ja'], ['no', 'Nein']]
      : ['select', 'multi'].includes(f.type)
      ? (f.options || []).filter((o) => o.active).map((o) => [o.id, o.label])
      : [];
  const raw = (node) => node.dataset?.token ?? (node.nodeName === 'BR' ? '\n' : node.textContent);
  // A browser may leave a filler BR when the final character is deleted.
  const read = (root) =>
    root.childNodes.length === 1 && root.firstChild.nodeName === 'BR'
      ? ''
      : Array.from(root.childNodes, raw).join('');
  const delimiters = /\{{3}|\}{3}|\[{3}|\]{3}/;

  function labeled(title, control) {
    const label = p.el('label', 'rich-label', title);
    label.append(control);
    return label;
  }

  function options(select, entries, current) {
    select.replaceChildren();
    for (const [value, label] of entries) {
      const option = p.el('option', '', label);
      option.value = value;
      option.selected = current === value;
      select.append(option);
    }
  }

  // Positions are offsets in schema text, not in the visible chip captions.
  function selection(edit, fallback) {
    const s = window.getSelection();
    if (!s?.rangeCount || !edit.contains(s.anchorNode) || !edit.contains(s.focusNode)) return fallback;
    const r = s.getRangeAt(0);
    function position(node, offset, end) {
      if (node === edit) return Array.from(edit.childNodes).slice(0, offset).map(raw).join('').length;
      while (node.parentNode !== edit) node = node.parentNode;
      let length = node.nodeType === 3 ? offset : end ? raw(node).length : 0;
      while ((node = node.previousSibling)) length += raw(node).length;
      return length;
    }
    const from = position(r.startContainer, r.startOffset, false);
    return [from, r.collapsed ? from : position(r.endContainer, r.endOffset, true)];
  }

  function caret(edit, at) {
    if (!edit?.isConnected) return;
    edit.focus({ preventScroll: true });
    const s = window.getSelection();
    for (const [i, node] of edit.childNodes.entries()) {
      const size = raw(node).length;
      if (node.nodeType === 3 && at <= size) return s.collapse(node, at);
      if (at < size) return s.collapse(edit, i + Number(at > 0));
      at -= size;
    }
    s.collapse(edit, edit.childNodes.length);
  }

  // Nur im aktuellen Entwurf: beim Ausschneiden verschwindet ggf. die letzte Regelreferenz.
  let fragment;
  p.rich = (container, id) => mount(container, id);

  // Variants share the same atomic editing surface, but stay local until confirmed.
  function mount(container, id, variant) {
    const block = () => p.block(id) || null;
    const owner = () => block() || p.t;
    const key = block() ? 'text' : id;
    const source = () => variant ? variant.value : owner()[key] || '';
    const parts = () => block() ? ['text'] : ['introduction', 'closing'];
    const count = (c) => parts().reduce((n, k) => n + owner()[k].split(marker(c)).length - 1, 0);
    function capacity(n) {
      const total = [p.t, ...p.t.blocks].reduce((sum, item) => sum + (item.conditions?.length || 0), 0);
      if ((owner().conditions?.length || 0) + n <= 250 && total + n <= 1000) return true;
      p.toast('Maximal 250 Bedingungen pro Baustein oder Vorlagenrahmen und 1.000 insgesamt möglich.');
      return false;
    }
    const fields = () => [...p.t.variables, ...(block()?.fields || [])];
    const field = (name) => name && fields().find((f) => f.id === name);
    const rule = (name) => name && owner().conditions?.find((c) => c.id === name);
    const wrap = p.el('div', 'rich-wrap');
    const edit = p.el('div', 'rich-edit');
    if (!variant) edit.dataset.richId = id;
    const stats = p.el('span', 'rich-stats muted');
    function measure() {
      const text = source();
      const paragraphs = text.trim() ? text.trim().split(/\n\s*\n/).length : 0;
      stats.textContent = `${text.length} / 20.000 Zeichen · ${paragraphs} ${
        paragraphs === 1 ? 'Absatz' : 'Absätze'
      }`;
    }
    edit.setAttribute('contenteditable', 'plaintext-only');
    if (edit.contentEditable === 'inherit') edit.contentEditable = 'true';
    edit.setAttribute('role', 'textbox');
    edit.setAttribute('aria-multiline', 'true');
    edit.setAttribute(
      'aria-label',
      variant?.label || block()?.label ||
        (block() ? 'Textbaustein' : id === 'closing' ? 'Abschluss' : 'Einleitung'),
    );
    edit.dataset.hint = 'Text schreiben oder Platzhalter einfügen …';
    let saved = [source().length, source().length];
    function remember() {
      saved = selection(edit, saved);
      return saved;
    }
    function focusAt(at) {
      const current = variant
        ? edit
        : Array.from(p.root.querySelectorAll('.rich-edit[data-rich-id]')).find((e) => e.dataset.richId === id);
      caret(current, at);
    }

    function update(next) {
      if (variant) {
        variant.value = next;
        variant.preview();
        return;
      }
      const previous = source();
      owner()[key] = next;
      // Introduction and closing share their condition list.
      if (owner().conditions) {
        const parts = block() ? [next] : [p.t.introduction, p.t.closing];
        owner().conditions = owner().conditions.filter((c) =>
          !previous.includes(marker(c)) || parts.some((t) => t.includes(marker(c)))
        );
      }
    }
    function fits(next) {
      if (next.length > limit) {
        p.toast(tooLong);
        return false;
      }
      if (delimiters.test(next) && !delimiters.test(source())) {
        p.toast('Bitte keine weiteren Klammern an einen Verweis setzen.');
        return false;
      }
      return true;
    }
    function replace([a, b], text, action, at = a + text.length, confirmed = false) {
      const left = source().slice(0, a), right = source().slice(b);
      const next = left + text + right;
      if (!fits(next)) return;
      const expected = [left, text, right].flatMap((part) => part.match(tokens) || []);
      const actual = next.match(tokens) || [];
      if (expected.length !== actual.length || expected.some((token, i) => actual[i] !== token)) {
        return p.toast('Bitte Verweise nur als Ganzes einfügen oder entfernen.');
      }
      if (!variant && !confirmed && /\[\[[a-z][a-z0-9_-]*\]\]/.test(source().slice(a, b))) {
        return p.ask(
          'Bedingten Abschnitt ersetzen?',
          'Die markierte Stelle entfällt. Bei der letzten Verwendung werden auch die Bedingung und alle Textvarianten entfernt.',
          'Ersetzen',
          () => replace([a, b], text, action, at, true),
        );
      }
      if (variant) {
        update(next);
        paint();
      } else {p.change(() => {
          action?.();
          update(next);
        });}
      focusAt(at);
    }

    function choose(callback, title = 'Platzhalter einfügen') {
      const m = p.modal(title);
      const list = p.el('div', 'stack rich-choice');
      function group(label, target, items, add) {
        const section = p.el('div', 'rich-group');
        section.append(p.el('strong', '', label));
        for (const item of items) {
          section.append(p.btn(
            short(item),
            () => {
              m.close();
              callback(item);
            },
            '',
            'field',
          ));
        }
        if (!variant) {
          section.append(p.btn(
            add,
            () => {
              m.close();
              p.fieldDialog(target, null, callback);
            },
            'ghost',
            'plus',
          ));
        }
        list.append(section);
      }
      if (block()) group('Nur für diesen Textbaustein', block(), block().fields || [], 'Neues Zusatzfeld');
      group('Gesamte Vorlage', null, p.t.variables, 'Neues allgemeines Eingabefeld');
      const search = p.el('input');
      search.type = 'search';
      search.placeholder = 'Feld suchen …';
      search.setAttribute('aria-label', 'Feld suchen');
      search.oninput = () => {
        const query = search.value.toLowerCase();
        for (const choice of list.querySelectorAll('button:not(.ghost)')) {
          choice.hidden = !choice.textContent.toLowerCase().includes(query);
        }
      };
      search.onkeydown = (e) => {
        if (e.key === 'Enter' && !e.isComposing) {
          e.preventDefault();
          list.querySelector('button:not(.ghost,[hidden])')?.click();
        }
      };
      m.body.classList.add('stack');
      m.body.append(search, list);
      if (variant) {
        m.body.append(p.el('p', 'muted', 'Neue Felder zuerst außerhalb des Bedingungsdialogs anlegen.'));
      }
      search.focus();
    }
    function insert(pos) {
      choose((f) => replace(pos, placeholder(f)));
    }

    function info(pos, f, token) {
      const m = p.modal('Platzhalter');
      if (f) {
        const target = p.t.variables.includes(f) ? null : block();
        m.body.append(
          p.el('strong', '', f.label),
          p.el(
            'p',
            'muted',
            `${target ? 'Zusatzfeld' : 'Allgemeines Eingabefeld'} · ${f.required ? 'Pflichtangabe' : 'Optional'}`,
          ),
        );
        const example = window.HRE.previewPart({
          ...p.t,
          introduction: token,
          variables: [f],
          blocks: [],
          conditions: [],
        }, 'introduction');
        m.body.append(p.el('p', '', `Beispiel: ${example || 'Keine Ausgabe'}`));
        if (f.help) m.body.append(p.el('p', '', f.help));
        if (f.fallback) m.body.append(p.el('p', '', `Ersatztext: ${f.fallback}`));
        if (!variant) {
          m.body.append(p.btn(
            'Feld bearbeiten',
            () => {
              m.close();
              p.fieldDialog(target, f);
            },
            '',
            'edit',
          ));
        }
      } else m.body.append(p.el('p', 'alert', `Unbekannter Verweis: ${token}`));
      m.footer.append(
        p.btn(
          'Entfernen',
          () => {
            m.close();
            replace(pos, '');
          },
          'danger',
          'trash',
        ),
        p.btn('Ersetzen', () => {
          m.close();
          choose((x) => replace(pos, placeholder(x)), 'Platzhalter ersetzen');
        }, 'primary'),
      );
    }

    function condition(pos, existing) {
      const selected = source().slice(...pos);
      if (!existing && selected.includes('[[')) {
        return p.toast('Bedingte Abschnitte lassen sich nicht verschachteln.');
      }
      if (!existing && !capacity(1)) return;
      if (!fields().length && !existing) {
        return p.toast('Bitte zuerst über die Eigenschaften ein Eingabefeld anlegen.');
      }
      const m = p.modal(existing ? 'Bedingung bearbeiten' : 'Bedingter Textabschnitt');
      const form = p.el('div', 'stack rich-form');
      const control = p.el('select'), op = p.el('select'), value = p.el('select');
      const compare = labeled('Wert', value);
      const error = p.el('div', 'alert');
      error.hidden = true;
      error.setAttribute('role', 'alert');
      const initial = existing?.field || selected.match(/\{\{([a-z][a-z0-9_-]*)\}\}/)?.[1];
      const entries = fields().map(
        (f) => [f.id, `${short(f)} · ${p.t.variables.includes(f) ? 'Allgemein' : 'Zusatzfeld'}`],
      );
      if (existing && !field(initial)) entries.unshift(['', 'Feld fehlt – bitte wählen']);
      options(control, entries, initial);
      function makeVariant(label, value) {
        const box = p.el('div', 'rich-variant');
        const caption = p.el('strong', '', label);
        const sample = p.el('div', 'rich-sample muted');
        const area = {
          label,
          value,
          preview() {
            const template = { ...p.t, variables: fields(), introduction: area.value, blocks: [], conditions: [] };
            const samples = window.HRE.sampleValues(template);
            if (op.value === 'singular') samples[control.value] = area === one.area ? '1' : '2';
            const text = window.HRE.previewPart(template, 'introduction', samples);
            sample.textContent = `Vorschau mit Beispielangaben: ${text || '–'}`;
          },
        };
        box.append(caption);
        mount(box, id, area);
        box.append(sample);
        return { box, area, caption };
      }
      const one = makeVariant('Einzahl', existing?.one || ''),
        other = makeVariant('Standardtext', existing?.text ?? selected);
      function toggle() {
        compare.hidden = op.value !== 'is';
        one.box.hidden = op.value !== 'singular' && !one.area.value;
        one.caption.textContent = op.value === 'singular'
          ? 'Text für den Einzelwert 1'
          : 'Gesicherte Einzahl (derzeit nicht ausgegeben)';
        other.caption.textContent = op.value !== 'singular'
          ? 'Text bei erfüllter Bedingung'
          : 'Text für andere Werte und Spannen';
        one.area.preview();
        other.area.preview();
      }
      function configure() {
        const f = field(control.value);
        if (!f) {
          options(op, [['', 'Zuerst Feld wählen']]);
          toggle();
          return;
        }
        const choices = values(f);
        const allowed = ['filled', 'empty'];
        if (choices.length) allowed.push('is');
        if (['integer', 'decimal', 'duration'].includes(f.type)) allowed.push('singular');
        const desired = op.value || existing?.op;
        const operators = allowed.map((k) => [k, k === 'is' && f.type === 'multi' ? 'enthält' : ops[k]]);
        if (desired && !allowed.includes(desired)) operators.unshift(['', 'Bitte Bedingung wählen']);
        options(op, operators, desired);
        options(value, [['', 'Bitte Wert wählen'], ...choices], existing?.field === f.id ? existing.value : '');
        toggle();
      }
      control.onchange = configure;
      op.onchange = toggle;
      configure();
      const snapshot = () =>
        JSON.stringify([control.value, op.value, value.value, one.area.value, other.area.value]);
      const original = snapshot();
      const dirty = () => original !== snapshot();
      const leave = () =>
        dirty()
          ? p.ask(
            'Bedingung verwerfen?',
            'Die Änderungen an Text und Bedingung sind noch nicht übernommen.',
            'Verwerfen',
            m.close,
          )
          : m.close();
      p.guard(m.dialog, dirty, leave);
      form.append(labeled('Eingabefeld', control), labeled('Bedingung', op), compare, one.box, other.box, error);
      m.body.append(form);
      if (existing) {
        const uses = count(existing);
        const placed = selected === marker(existing);
        form.prepend(p.el('div', 'muted', `Verwendungen: ${uses}. Änderungen gelten für alle Verwendungen.`));
        function remove(keep, all) {
          const text = keep ? other.area.value : '';
          if (keep && !valid(text, false)) {
            error.hidden = false;
            error.textContent = 'Bitte zuerst die Verweise im Standardtext prüfen.';
            return;
          }
          const scope = all ? `an allen ${uses} Stellen` : 'an dieser Stelle';
          const effect = keep
            ? `Der Standardtext bleibt ${scope} ohne Bedingung erhalten.`
            : `Der Abschnitt entfällt ${scope}.`;
          p.ask(
            keep ? 'Bedingung auflösen?' : 'Abschnitt entfernen?',
            effect +
              (all || uses <= 1
                ? ' Die Regel und alle Varianten werden gelöscht.'
                : ' Andere Verwendungen bleiben unverändert.'),
            keep ? 'Text behalten' : 'Entfernen',
            () => {
              if (!all) {
                if (!fits(source().slice(0, pos[0]) + text + source().slice(pos[1]))) return;
                m.close();
                replace(pos, text, null, pos[0] + text.length, true);
                return;
              }
              const changes = parts().map((k) => [k, owner()[k].replaceAll(marker(existing), () => text)]);
              if (!changes.every(([, next]) => fits(next))) return;
              m.close();
              p.change(() => {
                for (const [k, next] of changes) owner()[k] = next;
                owner().conditions = owner().conditions.filter((c) => c.id !== existing.id);
              });
            },
          );
        }
        if (placed) {
          m.footer.append(
            p.btn('Abschnitt entfernen', () => remove(false, false), 'danger', 'trash'),
            p.btn('Text behalten', () => remove(true, false)),
          );
        }
        if (!placed || uses > 1) {
          form.append(p.btn('Abschnitt überall entfernen', () => remove(false, true), 'danger'));
          if (uses) form.append(p.btn('Überall Standardtext übernehmen', () => remove(true, true)));
        }
      }
      m.footer.append(
        p.btn('Abbrechen', leave),
        p.btn(existing ? 'Speichern' : 'Einfügen', () => {
          if (!control.value || !op.value || (op.value === 'is' && !value.value)) {
            error.hidden = false;
            error.textContent = 'Bitte Feld, Bedingung und gegebenenfalls Wert wählen.';
            return;
          }
          const c = {
            id: existing?.id || p.uid('section'),
            field: control.value,
            op: op.value,
            text: other.area.value,
          };
          if (c.op === 'is') c.value = value.value;
          if (c.op === 'singular') c.one = one.area.value;
          for (const text of c.op === 'singular' ? [c.one, c.text] : [c.text]) {
            if (!text.trim() || !valid(text, false)) {
              error.textContent =
                'Bitte Text angeben. Nur bekannte Platzhalter und keine weiteren Bedingungen verwenden.';
              error.hidden = false;
              return;
            }
          }
          function save() {
            if (existing) {
              m.close();
              p.change(() => {
                const list = owner().conditions;
                list[list.findIndex((x) => x.id === existing.id)] = c;
              });
              focusAt(pos[1]);
            } else {
              if (!fits(source().slice(0, pos[0]) + marker(c) + source().slice(pos[1]))) return;
              m.close();
              replace(pos, marker(c), () => (owner().conditions ??= []).push(c));
            }
          }
          if (c.op !== 'singular' && (one.area.value || existing?.one)) {
            p.ask(
              'Einzahltext verwerfen?',
              'Die neue Bedingung hat keine eigene Einzahlvariante. Der bisherige Einzahltext entfällt.',
              'Verwerfen',
              save,
            );
          } else save();
        }, 'primary'),
      );
    }

    function paint() {
      const text = source();
      measure();
      edit.replaceChildren();
      let start = 0;
      for (const match of text.matchAll(tokens)) {
        const [token, name, section] = match;
        if (match.index > start) edit.append(text.slice(start, match.index));
        start = match.index + token.length;
        const f = field(name), c = !variant && rule(section), driver = c && field(c.field);
        const value = driver && values(driver).find(([v]) => v === c.value)?.[1];
        const summary = c && `${driver ? short(driver) : 'Feld fehlt'} ${value ? `= ${value}` : ops[c.op]}`;
        const label = f
          ? (f.id === 'vorname' && f.label === 'Vorname der interessierten Person' ? 'Vorname' : short(f))
          : c
          ? `${summary}: ${c.text.slice(0, 250).replace(tokens, (_, k) => field(k)?.label || '?')}`
          : 'Verweis fehlt';
        const chip = p.el('span', `rich-chip ${c ? 'rich-condition' : !f ? 'rich-missing' : ''}`);
        if (f) chip.classList.add(block()?.fields?.includes(f) ? 'rich-local' : 'rich-general');
        chip.contentEditable = 'false';
        chip.dataset.token = token;
        chip.tabIndex = 0;
        chip.setAttribute('role', 'button');
        chip.title = f
          ? `${block()?.fields?.includes(f) ? 'Zusatzfeld' : 'Allgemeines Eingabefeld'}: ${f.label}`
          : label;
        chip.append(p.icon(c ? 'condition' : f ? 'field' : 'alert'), p.el('span', '', label));
        function open() {
          const a =
            Array.from(edit.childNodes).slice(0, Array.from(edit.childNodes).indexOf(chip)).map(raw).join('')
              .length;
          const pos = [a, a + token.length];
          if (c) condition(pos, c);
          else info(pos, f, token);
        }
        chip.onclick = (e) => {
          e.stopPropagation();
          open();
        };
        chip.onkeydown = (e) => {
          if (['Enter', ' '].includes(e.key)) {
            e.preventDefault();
            e.stopPropagation();
            open();
          }
        };
        edit.append(chip);
      }
      if (start < text.length) edit.append(text.slice(start));
    }

    function valid(text, sections = true) {
      const rest = text.replace(tokens, (token, k, c) => (k ? field(k) : sections && rule(c)) ? '' : token);
      return !/\{\{|\}\}|\[\[|\]\]/.test(rest) && !delimiters.test(text);
    }
    function sync(e) {
      const next = read(edit);
      const [a, b] = remember();
      // Reject unexpected browser markup or native edits that split/drop atoms.
      const before = source().match(tokens) || [];
      const after = next.match(tokens) || [];
      if (
        !fits(next) || Array.from(edit.children).some((n) => !n.dataset.token && n.nodeName !== 'BR') ||
        before.length !== after.length || before.some((token, i) => token !== after[i])
      ) {
        paint();
        caret(edit, Math.min(a, source().length));
        if (next.length <= limit) p.toast('Änderung nicht übernommen. Bitte Verweise als Ganzes bearbeiten.');
        return;
      }
      const trigger = !e.isComposing && a === b && next.slice(0, a).endsWith('{{');
      const text = trigger ? next.slice(0, a - 2) + next.slice(a) : next;
      if (text !== source()) {
        if (variant) update(text);
        else p.input(() => update(text));
        measure();
      }
      if (trigger) {
        paint();
        caret(edit, a - 2);
        insert([a - 2, a - 2]);
      } else if (
        !e.isComposing &&
        (edit.querySelector('br') ||
          Array.from(edit.childNodes).some((n) => n.nodeType === 3 && n.data.match(tokens)))
      ) {
        paint();
        caret(edit, a);
      }
    }
    edit.oninput = sync;
    edit.oncompositionend = sync;
    edit.onkeyup = edit.onmouseup = edit.onblur = remember;
    function deleteAtom(e, a, b, backwards) {
      if (a !== b) {
        if (source().slice(a, b).match(tokens)) {
          e.preventDefault();
          replace([a, b], '');
        }
        return;
      }
      for (const m of source().matchAll(tokens)) {
        const end = m.index + m[0].length;
        if (a === (backwards ? end : m.index)) {
          e.preventDefault();
          replace([m.index, end], '');
          return;
        }
      }
    }
    // Some browsers skip beforeinput next to a non-editable at the edge.
    edit.onkeydown = (e) => {
      if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey || !['Backspace', 'Delete'].includes(e.key)) return;
      const chip = e.target.closest('.rich-chip');
      if (chip) {
        const a =
          Array.from(edit.childNodes).slice(0, Array.from(edit.childNodes).indexOf(chip)).map(raw).join('').length;
        e.preventDefault();
        replace([a, a + raw(chip).length], '');
      } else deleteAtom(e, ...remember(), e.key === 'Backspace');
    };
    edit.onbeforeinput = (e) => {
      if (/^(insertFrom|format|history|deleteByDrag|deleteByCut)/.test(e.inputType)) {
        e.preventDefault();
        return;
      }
      const [a, b] = remember();
      if (
        !e.isComposing && e.inputType === 'insertText' && a === b &&
        (e.data === '{{' || (e.data === '{' && source()[a - 1] === '{'))
      ) {
        e.preventDefault();
        const at = e.data === '{{' ? a : a - 1;
        if (at !== a) {
          const next = source().slice(0, at) + source().slice(a);
          if (variant) update(next);
          else p.input(() => update(next));
          paint();
          caret(edit, at);
        }
        insert([at, at]);
        return;
      }
      if (['insertParagraph', 'insertLineBreak'].includes(e.inputType)) {
        e.preventDefault();
        replace([a, b], '\n');
      } else if (e.inputType === 'insertText' && e.data && source().slice(a, b).match(tokens)) {
        e.preventDefault();
        replace([a, b], e.data);
      } else if (['deleteContentBackward', 'deleteContentForward'].includes(e.inputType)) {
        deleteAtom(e, a, b, e.inputType.endsWith('Backward'));
      }
    };
    edit.ondragstart = edit.ondragover = edit.ondrop = (e) => e.preventDefault();
    edit.onpaste = (e) => {
      e.preventDefault();
      const text = e.clipboardData?.getData('text/plain').replace(/\r\n?/g, '\n');
      if (!text) return;
      const pos = selection(edit, null);
      if (!pos) return p.toast('Bitte zuerst die Einfügestelle im Text wählen.');
      const next = source().slice(0, pos[0]) + text + source().slice(pos[1]);
      if (!fits(next)) return;
      const matching = fragment?.text === text;
      const local = matching && e.clipboardData.getData(clipboardType) === fragment.proof;
      // Some platforms strip custom formats. Never infer identity just from equal text.
      const sameOwner = matching && fragment.origin === (block()?.id ?? null);
      const missing = sameOwner && !variant ? fragment.rules.filter((c) => !rule(c.id)) : [];
      const known = (t) =>
        valid(t.replace(tokens, (token, k, c) => missing.some((item) => item.id === c) ? '' : token), !variant);
      if (
        !known(text) || (!known(next) && valid(source(), !variant)) ||
        missing.some((c) => !field(c.field) || !valid(c.text, false) || !valid(c.one || '', false))
      ) {
        return p.toast('Nicht eingefügt: Platzhalter oder Bedingung hier nicht verfügbar.');
      }
      if (missing.length && !capacity(missing.length)) return;
      const paste = () =>
        replace(pos, text, () => {
          if (missing.length) (owner().conditions ??= []).push(...structuredClone(missing));
        });
      const refs = Array.from(text.matchAll(tokens));
      if (
        refs.length &&
        (!local || fragment.rules.some((c) => rule(c.id) && JSON.stringify(rule(c.id)) !== JSON.stringify(c)))
      ) {
        const labels = new Set(refs.map(([, k, c]) => {
          if (k) return short(field(k));
          const section = rule(c) || missing.find((item) => item.id === c);
          return `${rule(c) ? 'Bedingung' : 'Ausgeschnittenen Abschnitt wiederherstellen'}: ${
            section.text.slice(0, 80)
          }`;
        }));
        return p.ask(
          'Verweise zuordnen?',
          `Die Herkunft oder Bedeutung ist nicht eindeutig. Diese Verweise der aktuellen Vorlage verwenden? ${
            [...labels].join(' · ')
          }`,
          'Zuordnen',
          paste,
        );
      }
      paste();
    };
    edit.oncopy = edit.oncut = (e) => {
      const pos = selection(edit, null);
      if (!pos || pos[0] === pos[1] || !e.clipboardData) {
        if (e.type === 'cut') e.preventDefault();
        return;
      }
      e.preventDefault();
      const text = source().slice(...pos);
      const rules = structuredClone((owner().conditions || []).filter((c) => text.includes(marker(c))));
      fragment = {
        text,
        origin: block()?.id ?? null,
        rules,
        proof: crypto.getRandomValues(new Uint32Array(4)).join('-'),
      };
      e.clipboardData.setData('text/plain', text);
      // Opaque per-copy proof only; never export rule bodies or template metadata.
      try {
        e.clipboardData.setData(clipboardType, fragment.proof);
      } catch {
        // Plain text still works; pasting references requires confirmation.
      }
      if (e.type === 'cut') replace(pos, '', null, pos[0], true);
    };

    function list([a, b], numbered = false) {
      const text = source();
      const start = text.slice(0, a).lastIndexOf('\n') + 1;
      const newline = text.indexOf('\n', b);
      const end = b > a && text[b - 1] === '\n' ? b - 1 : newline < 0 ? text.length : newline;
      let n = 0;
      const result = text.slice(start, end).split('\n').map((line) => {
        if (!line.trim() && end > start) return line;
        return (numbered ? `${++n}. ` : '• ') + line.replace(/^(?:• |\d+\. )/, '');
      }).join('\n');
      replace([start, end], result, null, start + result.length, true);
    }
    function sections(pos) {
      const m = p.modal('Bedingte Abschnitte');
      m.body.classList.add('stack');
      for (const c of owner().conditions || []) {
        const row = p.el('div', 'rich-group');
        row.append(
          p.el(
            'strong',
            '',
            `${field(c.field)?.label || 'Feld fehlt'} · ${ops[c.op]} · Verwendungen: ${count(c)}`,
          ),
          p.el('span', '', c.text.slice(0, 150).replace(tokens, (_, k) => field(k)?.label || '?')),
          p.btn('Am Cursor einfügen', () => {
            m.close();
            replace(pos, marker(c));
          }),
          p.btn('Im Text markieren', () => {
            const at = source().indexOf(marker(c));
            if (at < 0) return p.toast('Dieser Abschnitt ist in diesem Text nicht eingefügt.');
            m.close();
            const chip = Array.from(edit.children).find((node) => node.dataset.token === marker(c));
            if (!chip) return;
            edit.focus();
            const range = document.createRange();
            range.selectNode(chip);
            const selection = window.getSelection();
            selection.removeAllRanges();
            selection.addRange(range);
            chip.scrollIntoView({ block: 'nearest' });
          }),
          p.btn('Bearbeiten', () => {
            m.close();
            condition([pos[0], pos[0]], c);
          }),
        );
        m.body.append(row);
      }
    }
    const tools = p.el('div', 'rich-tools row');
    const actions = [['Platzhalter', 'plus', insert]];
    if (!variant) {
      actions.push(['Bedingung', 'condition', condition]);
      if (owner().conditions?.length) actions.push(['Abschnitte', 'condition', sections]);
    }
    actions.push(['Aufzählung', 'list', list], ['Nummerierung', 'list', (pos) => list(pos, true)]);
    for (const [label, icon, action] of actions) {
      const button = p.btn(label, () => action(remember()), 'ghost small', icon);
      button.onmousedown = (e) => {
        remember();
        e.preventDefault();
      };
      tools.append(button);
    }
    tools.append(stats);
    paint();
    wrap.append(edit, tools);
    container.append(wrap);
  }
};
