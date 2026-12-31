((app) => {
  const generateV1 = app.generateEmail;
  const byOrder = (a, b) => a.order - b.order;
  // Repeated references can expand a small imported definition by several orders of magnitude.
  const maxOutput = 16 * 1024 * 1024;
  const tooLarge = 'Ausgabe zu umfangreich. Bitte Wiederholungen und Länge der Texte prüfen.';
  const fieldsOf = (template, blocks) => [...template.variables, ...blocks.flatMap(block => block.fields ?? [])];
  const inBounds = (n, field) => n >= (field.min ?? -Infinity) && n <= (field.max ?? Infinity);
  const activeOptions = field => (field.options ?? []).filter(option => option.active);
  const optionText = option => option.output?.trim() ? option.output : option.label;

  function formatChoices(field, ids, english) {
    const selected = new Set(ids);
    const labels = activeOptions(field).filter(option => selected.has(option.id)).map(optionText);
    if (labels.length !== ids.length || !inBounds(labels.length, field)) return null;
    if (field.join === 'lines') return labels.map(label => `• ${label}`).join('\n');
    if (field.join === 'comma' || labels.length < 2) return labels.join(', ');
    return labels.slice(0, -1).join(', ') + (english ? ' and ' : ' und ') + labels.at(-1);
  }

  function formatNumber(field, raw, english) {
    if (field.type === 'duration') {
      if (field.ranges === false && /[-–]/.test(raw)) return null;
      if (field.decimals === false && /[.,]/.test(raw)) return null;
      const hours = app.normalizeDuration(raw, field);
      return english && hours ? hours.replaceAll(',', '.') : hours;
    }
    const pattern = field.type === 'integer' ? /^-?\d+$/ : /^-?\d+(?:[.,]\d+)?$/;
    if (!pattern.test(raw)) return null;
    const value = Number(raw.replace(',', '.'));
    if (!Number.isFinite(value) || !inBounds(value, field)) return null;
    // Preserve all supplied decimal places except trailing zeroes, without rounding via Number.
    const [whole, fraction = ''] = raw.replace(/^-/, '').split(/[.,]/);
    let end = fraction.length;
    while (end && fraction[end - 1] === '0') end--;
    const digits = fraction.slice(0, end);
    const normalized = whole.replace(/^0+(?=\d)/, '') + (digits ? (english ? '.' : ',') + digits : '');
    return raw.startsWith('-') && normalized !== '0' ? '-' + normalized : normalized;
  }

  // Eingaben bleiben deutsch; erst die Mail lokalisiert Einheit und Dezimalzeichen.
  function normalizePeriod(raw, english = false) {
    if (typeof raw !== 'string' || /[\r\n]/.test(raw)) return null;
    const match = /^(\d+(?:[.,]\d{1,2})?)(?:\s*[-–]\s*(\d+(?:[.,]\d{1,2})?))?\s*(Tag(?:e|en)?|Wochen?)$/i.exec(raw.trim());
    if (!match) return null;
    const values = match.slice(1, 3).filter(Boolean).map(s => Number(s.replace(',', '.')));
    if (values.some(n => n > 1e9) || values[1] <= values[0]) return null;
    const week = /^w/i.test(match[3]), one = values.length === 1 && values[0] === 1;
    const unit = english
      ? (week ? 'week' : 'day') + (one ? '' : 's')
      : (week ? 'Woche' : 'Tag') + (one ? '' : week ? 'n' : 'e');
    const range = values.join('–');
    return `${english ? range : range.replaceAll('.', ',')} ${unit}`;
  }

  function formatValue(field, raw, template) {
    const english = template.language === 'en';
    if (field.type === 'multi') return Array.isArray(raw) ? formatChoices(field, raw, english) : null;
    if (typeof raw !== 'string') return null;
    switch (field.type) {
      case 'text': case 'textarea': return inBounds(raw.length, field) ? raw : null;
      case 'integer': case 'decimal': case 'duration': return formatNumber(field, raw, english);
      case 'period': return template.schemaVersion === 3 ? normalizePeriod(raw, english) : null;
      case 'date': {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || raw.startsWith('0000')) return null;
        const date = new Date(raw + 'T00:00:00Z');
        if (!Number.isFinite(date.getTime()) || !date.toISOString().startsWith(raw)) return null;
        return raw.split('-').reverse().join(english ? '/' : '.');
      }
      case 'boolean':
        if (raw === 'yes') return english ? 'Yes' : 'Ja';
        if (raw === 'no') return english ? 'No' : 'Nein';
        return null;
      case 'select': {
        const option = activeOptions(field).find(item => item.id === raw);
        return option ? optionText(option) : null;
      }
      default: return null;
    }
  }

  function invalidMessage(field) {
    const bounds = [field.min != null && `mindestens ${field.min}`, field.max != null && `höchstens ${field.max}`]
      .filter(Boolean).join(', ');
    const hints = {
      integer: 'eine Ganzzahl', decimal: 'eine Dezimalzahl', date: 'ein gültiges Datum',
      period: 'Tage oder Wochen mit bis zu zwei Nachkommastellen, z. B. 1 Tag oder 2–3 Wochen',
      duration: `eine ${field.decimals === false ? 'ganze ' : ''}Stundenzahl` +
        (field.ranges === false ? '' : ' oder eine aufsteigende Spanne'),
      select: 'eine gültige Auswahl', multi: 'eine gültige Auswahl', boolean: 'Ja oder Nein'
    };
    return `${field.label}: Bitte ${hints[field.type] ?? 'einen Text'}${bounds ? ` (${bounds})` : ''} angeben.`;
  }

  // Resolve only references in the current output, following controllers even if they have no token.
  // A null entry also breaks cycles in unfinished drafts. No input object is modified.
  function renderer(template, blocks, variables, errors = []) {
    const fields = new Map(fieldsOf(template, blocks).map(field => [field.id, field]));
    const visible = new Set(), cache = new Map();
    let remaining = maxOutput;
    function matches(rule, value) {
      if (!value) return false;
      if (rule.op === 'empty') return value.empty;
      if (rule.op === 'filled') return !value.empty;
      if (rule.op !== 'is' || value.empty) return false;
      return Array.isArray(value.raw) ? value.raw.includes(rule.value) : value.raw === rule.value;
    }
    function resolve(id) {
      if (cache.has(id)) return cache.get(id);
      cache.set(id, null);
      const field = fields.get(id);
      if (!field || (field.when && !matches(field.when, resolve(field.when.field)))) return null;
      visible.add(id);
      const input = Object.hasOwn(variables, id) ? variables[id] : undefined;
      const raw = typeof input === 'string' ? input.trim() : input;
      const empty = raw == null || raw === '' || (field.type === 'multi' && Array.isArray(raw) && !raw.length);
      const formatted = empty ? null : formatValue(field, raw, template);
      if (empty && field.required) errors.push({ field: id, code: 'required', message: `Bitte ausfüllen: ${field.label}` });
      if (!empty && formatted == null) errors.push({ field: id, code: field.type, message: invalidMessage(field) });
      const value = { raw, empty, formatted };
      cache.set(id, value);
      return value;
    }

    function interpolate(text, conditions, output) {
      // Never scan substituted values or free text as template syntax. Sections cannot nest.
      const tokens = conditions ? /\{\{([a-z][a-z0-9_-]*)\}\}|\[\[([a-z][a-z0-9_-]*)\]\]/g : app.token;
      const evaluated = new Map();
      let result = '', offset = 0;
      for (const match of text.matchAll(tokens)) {
        if (result.length > remaining) break;
        if (output) result += text.slice(offset, match.index);
        offset = match.index + match[0].length;
        const [, id, section] = match;
        if (section) {
          const rule = conditions.get(section);
          if (!rule) {
            if (output) result += match[0];
            continue;
          }
          if (!evaluated.has(section)) {
            const value = resolve(rule.field);
            let source = '';
            if (value && rule.op === 'singular') source = value.formatted === '1' ? rule.one : rule.text;
            else if (matches(rule, value)) source = rule.text;
            evaluated.set(section, interpolate(source ?? '', null, output));
          }
          result += evaluated.get(section);
          continue;
        }
        const value = resolve(id);
        if (!output) continue;
        const field = fields.get(id);
        if (!field) result += match[0];
        else if (!value) continue;
        else if (value.empty && !field.required) result += field.fallback ?? '';
        else if (value.formatted == null) result += match[0];
        else {
          let suffix = field.suffix ?? '';
          if (field.type === 'duration' && suffix.trim() === 'h' && /^\s*h\b/.test(text.slice(offset))) suffix = '';
          result += (field.prefix ?? '') + value.formatted + suffix;
        }
      }
      return output ? result + text.slice(offset) : '';
    }
    function part(owner, key, output = true) {
      if (remaining < 0) return '';
      const conditions = new Map((owner.conditions ?? []).map(rule => [rule.id, rule]));
      const text = interpolate(owner[key], conditions, output);
      remaining -= text.length;
      if (remaining >= 0) return text;
      errors.push({ code: 'size', message: tooLarge });
      return tooLarge;
    }
    return { visible, part };
  }

  function visibleFieldIds(template, selectedBlockIds = [], variables = {}) {
    const selected = new Set(selectedBlockIds);
    const blocks = template.blocks.filter(block => block.active && selected.has(block.id));
    const view = renderer(template, blocks, variables);
    view.part(template, 'introduction', false);
    for (const block of blocks) view.part(block, 'text', false);
    view.part(template, 'closing', false);
    return view.visible;
  }

  function previewPart(template, key, variables = sampleValues(template)) {
    if (key === 'introduction' || key === 'closing') return renderer(template, [], variables).part(template, key);
    const block = template.blocks.find(item => item.id === key);
    return block ? renderer(template, [block], variables).part(block, 'text') : '';
  }

  function sample(field, english) {
    const options = activeOptions(field);
    switch (field.type) {
      case 'period': return '2–3 Wochen';
      case 'date': return '2028-05-17';
      case 'boolean': return 'yes';
      case 'select': return options[0]?.id ?? '';
      case 'multi': return options.slice(0, Math.min(field.max ?? Infinity, Math.max(2, field.min ?? 0))).map(o => o.id);
      case 'duration': {
        const scale = field.decimals === false ? 1 : 100;
        const min = Math.ceil((field.min ?? 0) * scale - 1e-10);
        const max = Math.floor((field.max ?? 24) * scale + 1e-10);
        return String(Math.min(max, Math.max(min, 2 * scale)) / scale);
      }
      case 'integer': case 'decimal': {
        const initial = field.type === 'decimal' ? 2.5 : 2;
        const value = Math.min(field.max ?? Infinity, Math.max(field.min ?? -Infinity, initial));
        // Very small decimal limits must also produce a plain, editable number.
        return String(value).replace(/^(-?)([\d.]+)e-(\d+)$/, (_, sign, digits, exponent) =>
          sign + '0.' + '0'.repeat(Number(exponent) - 1) + digits.replace('.', ''));
      }
      default: {
        const example = field.id === 'vorname' ? 'Alex' : english ? 'Example' : 'Beispiel';
        return example.padEnd(Math.min(20000, field.min ?? 0), 'x').slice(0, field.max ?? Infinity);
      }
    }
  }

  function sampleValues(template) {
    return Object.fromEntries(fieldsOf(template, template.blocks).map(field => [field.id, sample(field, template.language === 'en')]));
  }

  function checkDependencies(blocks, selected, errors) {
    const byId = new Map(blocks.map(block => [block.id, block]));
    const ids = new Set(selected.map(block => block.id));
    for (const block of selected) {
      for (const id of block.requires ?? []) {
        if (!ids.has(id)) errors.push({ code: 'requires', message: `„${block.label}“ benötigt „${byId.get(id).label}“.` });
      }
      for (const id of block.excludes ?? []) {
        if (!ids.has(id)) continue;
        const other = byId.get(id);
        if (id < block.id && other.excludes?.includes(block.id)) continue;
        errors.push({ code: 'conflict', message: `„${block.label}“ und „${other.label}“ schließen einander aus.` });
      }
    }
  }

  function generateEmail(input) {
    const { template, selectedBlockIds = [], variables = {}, customText = '' } = input;
    if (![2, 3].includes(template?.schemaVersion)) return generateV1(input);
    const errors = app.validateTemplate(template).map(message => ({ code: 'configuration', message }));
    if (errors.length) return { text: '', errors, selectedBlockCount: 0 };

    const custom = template.custom ?? {};
    const question = custom.enabled === false ? '' : customText.trim();
    const position = custom.position ?? 'end';
    const ids = new Set(selectedBlockIds), selected = [], body = [];
    if (position === 'start') body.push(question);
    for (const category of [...template.categories].sort(byOrder)) {
      if (position === category.id) body.push(question);
      const blocks = template.blocks.filter(block => block.active && block.categoryId === category.id && ids.has(block.id)).sort(byOrder);
      const max = category.max ?? (category.exclusiveGroup ? 1 : Infinity);
      if (blocks.length < (category.min ?? 0)) {
        errors.push({ code: 'minimum', message: `${category.label}: Bitte mindestens ${category.min} auswählen.` });
      }
      if (blocks.length > max) {
        errors.push({ code: 'conflict', message: `${category.label}: Bitte höchstens ${max} auswählen.` });
      }
      selected.push(...blocks);
      body.push(...blocks);
    }
    if (position === 'end') body.push(question);
    checkDependencies(template.blocks, selected, errors);
    const view = renderer(template, selected, variables, errors);
    const parts = [view.part(template, 'introduction'),
      ...body.map(item => typeof item === 'string' ? item : view.part(item, 'text')), view.part(template, 'closing')];
    if (errors.some(error => error.code === 'size')) return { text: '', errors, selectedBlockCount: selected.length };
    const allowAlone = custom.enabled !== false && custom.alone !== false;
    const missingCustom = custom.enabled !== false && custom.required && !question;
    if (missingCustom) errors.push({ code: 'question', message: `Bitte ausfüllen: ${custom.label || 'Individuelle Rückfragen'}` });
    if (!selected.length && !allowAlone) {
      errors.push({ code: 'question', message: 'Bitte einen Textbaustein auswählen.' });
    } else if (!selected.length && !question && !missingCustom) {
      errors.push({ code: 'question', message: 'Bitte einen Textbaustein auswählen oder eine eigene Rückfrage ergänzen.' });
    }
    const text = parts.map(part => part.trim()).filter(Boolean).join('\n\n');
    const message = app.validateText(text);
    if (message && !errors.some(error => error.field)) errors.push({ code: 'text', message });
    return { text, errors, selectedBlockCount: selected.length };
  }
  Object.assign(app, { generateEmail, visibleFieldIds, sampleValues, previewPart, normalizePeriod });
})(globalThis.HRE);
