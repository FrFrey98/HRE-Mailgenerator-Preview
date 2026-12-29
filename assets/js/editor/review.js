((HRE) => {
  'use strict';

  const levels = [
    ['error', 'Fehler'],
    ['review', 'Offene Prüfbestätigungen'],
    ['warning', 'Warnungen'],
    ['info', 'Hinweise und Termine'],
  ];
  const needs = { technical: 'fachlich', legal: 'rechtlich', both: 'fachlich und rechtlich' };

  // Both entry points must show all possible wordings, not only the example selection.
  HRE.renderReviewContent = (root, template, block) => {
    const fields = [...template.variables, ...(block.fields ?? [])];
    const used = new Set((block.fields ?? []).map((f) => f.id));
    const append = (text, tag = 'p') => {
      const node = document.createElement(tag);
      node.className = 'rv-text';
      node.textContent = text;
      root.append(node);
    };
    function wording(text = '') {
      append(text.replace(/\{\{([a-z][a-z0-9_-]*)\}\}/g, (token, id) => {
        used.add(id);
        const field = fields.find((f) => f.id === id);
        return field ? `[${field.label}]` : token;
      }));
    }
    wording(block.text);
    for (const c of block.conditions ?? []) {
      used.add(c.field);
      const field = fields.find((f) => f.id === c.field);
      const value = field?.type === 'boolean'
        ? ({ yes: 'Ja', no: 'Nein' })[c.value]
        : field?.options?.find((o) => o.id === c.value)?.label;
      const rule = {
        filled: 'ausgefüllt',
        empty: 'leer',
        singular: 'Einzahl / sonst',
        is: `${field?.type === 'multi' ? 'enthält' : 'gleich'} ${value ?? c.value ?? '—'}`,
      }[c.op];
      append(`[[${c.id}]] · ${field?.label || c.field} · ${rule}`, 'strong');
      if (c.op === 'singular') {
        wording(c.one);
        append('Sonst:');
      }
      wording(c.text);
    }
    for (const field of fields.filter((f) => used.has(f.id))) {
      append(field.label, 'strong');
      if (field.prefix) append('Text davor: ' + field.prefix);
      if (field.suffix) append('Text danach: ' + field.suffix);
      if (field.fallback) append('Ersatztext: ' + field.fallback);
      for (const option of field.options ?? []) {
        if (option.active) append(`${option.label} → ${option.output || option.label}`);
      }
    }
  };

  HRE.installReview = function (p) {
    const { el, btn } = p;

    function findings() {
      const groups = { error: [], review: [], warning: [], info: [] };
      const reviews = new Map();
      // Auch eine Wiedervorlage der letzten Freigabe kann noch offen sein.
      for (const item of p.releaseIssues()) {
        if (item.level !== 'review') groups[item.level].push(item);
        else if (reviews.has(item.target)) reviews.get(item.target).message += ' ' + item.message;
        else reviews.set(item.target, { ...item });
      }
      groups.review = [...reviews.values()];
      return groups;
    }

    p.counts = () => {
      const { error, review, warning } = findings();
      return { errors: error.length, reviews: review.length, warnings: warning.length };
    };

    function destinations() {
      const links = new Map([
        ['general', 'Vorlageneinstellungen'],
        ['introduction', 'Einleitung'],
        ['closing', 'Abschluss'],
        [':custom', 'Individuelle Rückfragen'],
      ]);
      const fields = new Set();
      function addField(field) {
        fields.add(field.id);
        links.set(field.id, field.label.trim() || 'Eingabefeld');
      }
      p.t.variables.forEach(addField);
      for (const category of p.t.categories) links.set(category.id, category.label.trim() || 'Kategorie');
      for (const block of p.t.blocks) {
        links.set(block.id, block.label.trim() || 'Textbaustein');
        block.fields?.forEach(addField);
      }
      return ({ target, message }) => {
        if (target === 'general' && /individuellen? Rückfragen/i.test(message)) target = ':custom';
        if (!links.has(target)) target = 'general';
        return btn(
          links.get(target),
          () => {
            p.go(target);
            if (!fields.has(target) && target !== 'general') p.panel('properties');
          },
          'ghost small rv-link',
          'arrow',
        );
      };
    }

    p.issues = (container) => {
      const root = el('div', 'rv-root');
      const groups = findings();
      const link = destinations();
      const blocked = groups.error.length || groups.review.length;
      const status = el('div', blocked ? 'rv-status' : 'rv-status rv-ok');
      status.append(
        p.icon(blocked ? 'alert' : 'check'),
        el('strong', '', blocked ? 'Vor der Freigabe klären' : 'Keine offenen Pflichtprüfungen'),
      );
      root.append(status);
      for (const [level, title] of levels) {
        const list = groups[level];
        if (!list.length) continue;
        const section = el('details', 'rv-group rv-' + level);
        section.open = level !== 'info';
        section.append(el('summary', '', `${title} (${list.length})`));
        if (level === 'warning') {
          section.append(el('div', 'muted small', 'Warnungen verhindern die Freigabe nicht.'));
        }
        for (const item of list) {
          const line = el('div', 'rv-line');
          const actions = el('div', 'row');
          if (level === 'review') {
            const block = p.block(item.target);
            if (block) actions.append(btn('Prüfen', () => p.inspect(block), 'small', 'check'));
          }
          actions.append(link(item));
          line.append(el('div', '', item.message), actions);
          section.append(line);
        }
        root.append(section);
      }
      root.append(btn('Prüfung und Freigabe', () => p.review(), 'primary', 'arrow'));
      container.replaceChildren(root);
    };

    p.inspect = (block) => {
      if (p.block(block.id) !== block) return;
      const snapshot = () => JSON.stringify([p.t.language, p.t.variables, block]);
      const shown = snapshot();
      const modal = p.modal('Textbaustein prüfen');
      const root = el('div', 'rv-root');
      const kind = needs[block.review] || 'inhaltlich';
      root.append(el('strong', '', block.label || 'Textbaustein'), el('div', 'muted small', 'Prüfung: ' + kind));
      const pending = findings().review.find((issue) => issue.target === block.id);
      if (pending) root.append(el('div', 'rv-status', pending.message));
      if (block.reviewNote) root.append(el('div', 'alert rv-text', block.reviewNote));
      if (block.checkedAt) {
        root.append(
          el('div', 'muted small', 'Zuletzt bestätigt: ' + new Date(block.checkedAt).toLocaleString('de-DE')),
        );
      }
      if (block.due) root.append(el('div', '', 'Wiedervorlage: ' + block.due));
      HRE.renderReviewContent(root, p.t, block);
      if (block.interval > 0) {
        root.append(
          el('div', 'muted small', `Nächste Wiedervorlage nach Bestätigung in ${block.interval} Monat(en).`),
        );
      }

      const label = el('label', 'check');
      const box = el('input');
      box.type = 'checkbox';
      label.append(
        box,
        el(
          'span',
          '',
          `Ich habe diese Fassung des Textbausteins ${kind} geprüft. Die Bestätigung gibt die Vorlage noch nicht frei.`,
        ),
      );
      root.append(label);
      const confirm = btn(
        'Prüfung bestätigen',
        () => {
          if (!box.checked || confirm.disabled) return;
          confirm.disabled = true;
          modal.close();
          if (p.block(block.id) !== block || snapshot() !== shown) {
            p.toast('Die Fassung hat sich geändert. Bitte erneut prüfen.');
            return;
          }
          p.confirmReview(block);
        },
        'primary',
        'check',
      );
      confirm.disabled = true;
      box.addEventListener('change', () => {
        confirm.disabled = !box.checked;
      });
      modal.body.append(root);
      modal.footer.append(btn('Abbrechen', modal.close), confirm);
    };
  };

  // Die beiden Seiten können unveränderte Wörter unterschiedlich gruppieren.
  // Löschungen daher an der Zeichenposition im gemeinsamen Text einsetzen.
  function inlineDiff(pair) {
    const [before, after] = pair.querySelectorAll('p');
    const line = document.createElement('p');
    line.className = 'rv-inline rv-text';
    const deletions = [];
    let position = 0;
    for (const node of before.childNodes) {
      if (node.nodeName === 'DEL') deletions.push({ position, node });
      else position += node.textContent.length;
    }
    let next = 0;
    position = 0;
    function appendDeletions() {
      while (deletions[next]?.position === position) {
        line.append(deletions[next++].node.cloneNode(true));
      }
    }
    // Bei leerer neuer Seite zeigt der Paarvergleich nur einen Gedankenstrich.
    const deleted = before.firstChild?.nodeName === 'DEL' && before.childNodes.length === 1 &&
      !after.querySelector('ins');
    for (const node of deleted ? [] : after.childNodes) {
      appendDeletions();
      if (node.nodeName === 'INS') {
        line.append(node.cloneNode(true));
        continue;
      }
      const text = node.textContent;
      const start = position;
      const end = start + text.length;
      while (position < end) {
        const stop = Math.min(end, deletions[next]?.position ?? end);
        line.append(text.slice(position - start, stop - start));
        position = stop;
        appendDeletions();
      }
    }
    appendDeletions();
    pair.after(line);
  }

  HRE.renderReviewComparison = function (container, oldT, newT) {
    const view = document.createElement('div');
    view.className = 'rv-comparison';
    HRE.renderComparison(view, oldT, newT);
    const changes = view.querySelectorAll('details');
    for (const details of changes) {
      // renderComparison erstellt die beiden Seiten erst beim Öffnen.
      details.addEventListener('toggle', () => {
        const pair = details.querySelector('.comparison-pair');
        if (pair && !pair.nextElementSibling) inlineDiff(pair);
      });
    }
    const tools = document.createElement('div');
    tools.className = 'rv-tools';
    tools.append(oldT ? 'Letzte Freigabe → aktueller Entwurf' : 'Erste Freigabe · aktueller Entwurf');
    if (changes.length) {
      const mode = document.createElement('button');
      mode.type = 'button';
      mode.textContent = 'Im Text anzeigen';
      mode.addEventListener('click', () => {
        const inline = view.classList.toggle('rv-merged');
        mode.textContent = inline ? 'Nebeneinander anzeigen' : 'Im Text anzeigen';
      });
      tools.append(mode);
    }
    container.replaceChildren(tools, view);
  };
})(window.HRE);
