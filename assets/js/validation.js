globalThis.HRE = { templates: [] };

((app) => {
  const filled = value => typeof value === 'string' && value.trim().length > 0;
  const idPattern = /[a-z][a-z0-9_-]*/.source;
  const idFormat = new RegExp(`^${idPattern}$`);
  const validId = id => typeof id === 'string' && idFormat.test(id);
  const token = new RegExp(String.raw`\{\{(${idPattern})\}\}`, 'g');
  const hasMarker = text => /\{\{|\}\}/.test(text);

  function validBounds(min, max) {
    return Number.isFinite(min) && Number.isFinite(max) && 0 <= min && min <= max && max <= 24;
  }

  function validateTemplate(template) {
    const errors = [];
    if (!template || template.schemaVersion !== 1 || !validId(template.id) ||
        typeof template.active !== 'boolean' || ![template.name, template.language, template.version,
          template.introduction, template.closing].every(filled) ||
        ![template.variables, template.categories, template.blocks].every(Array.isArray)) {
      return ['Vorlage fehlt oder hat ein ungültiges Format.'];
    }
    function register(item, ids, kind) {
      if (!validId(item?.id) || !filled(item.label)) {
        errors.push(`${kind}: ID oder Bezeichnung fehlt oder ist ungültig.`);
        return false;
      }
      if (ids.has(item.id)) errors.push(`${kind}: doppelte ID „${item.id}“.`);
      ids.add(item.id);
      return true;
    }
    const fields = new Set();
    function checkField(field) {
      if (!register(field, fields, 'Feld')) return;
      if (typeof field.required !== 'boolean' || !['text', 'duration'].includes(field.type) ||
          (field.type === 'duration' && !validBounds(field.min, field.max))) {
        errors.push(`Ungültige Felddefinition: ${field.id}.`);
      }
    }
    function checkText(text, scope, section) {
      const remaining = text.replace(token, (_, key) => {
        if (!scope.has(key)) errors.push(`${section}: Unbekannter Platzhalter: ${key}.`);
        return ' ';
      });
      if (/\{\{\{|\}\}\}/.test(text) || hasMarker(remaining)) {
        errors.push(`${section}: Fehlerhafte Platzhalterklammern.`);
      }
    }
    template.variables.forEach(checkField);
    const common = new Set(fields);
    checkText(template.introduction, common, 'Einleitung');
    checkText(template.closing, common, 'Abschluss');
    const categories = new Set(), groups = new Set(), blocks = new Set();
    for (const category of template.categories) {
      if (!register(category, categories, 'Kategorie')) continue;
      if (!Number.isFinite(category.order)) errors.push(`Reihenfolge fehlt: ${category.id}.`);
      const group = category.exclusiveGroup;
      if (group != null) {
        if (!validId(group) || groups.has(group)) errors.push(`Ungültige Ausschlussgruppe: ${category.id}.`);
        groups.add(group);
      }
    }
    for (const block of template.blocks) {
      if (!register(block, blocks, 'Textbaustein')) continue;
      if (!categories.has(block.categoryId)) errors.push(`Unbekannte Kategorie für ${block.id}.`);
      if (!Number.isFinite(block.order) || typeof block.active !== 'boolean' || !filled(block.text) ||
          !Array.isArray(block.fields ?? [])) {
        errors.push(`Ungültiger Textbaustein: ${block.id}.`);
        continue;
      }
      const scope = new Set(common);
      for (const field of block.fields ?? []) {
        checkField(field);
        scope.add(field?.id);
      }
      checkText(block.text, scope, block.label);
    }
    return errors;
  }

  function normalizeDuration(value, { min = 0, max = 24 } = {}) {
    if (!validBounds(min, max)) return null;
    const parts = String(value).trim().split(/\s*[-–]\s*/);
    if (parts.length > 2 || parts.some(part => !/^\d{1,2}([,.]\d{1,2})?$/.test(part))) return null;
    const hours = parts.map(part => Number(part.replace(',', '.')));
    if (hours.some(h => h < min || h > max) || hours[0] > hours[1]) return null;
    return hours.join('–').replaceAll('.', ',');
  }

  function validateText(text) {
    if (!text.trim()) return 'Die E-Mail darf nicht leer sein.';
    if (hasMarker(text)) return 'Bitte alle Platzhalter mit doppelten geschweiften Klammern ersetzen.';
    if (/\[\[|\]\]/.test(text)) return 'Bitte alle Markierungen für bedingte Abschnitte ersetzen.';
    if (/^\s*Hallo\s+XXX\s*,/m.test(text) || /\btäglich\s+Xh\b/.test(text)) {
      return 'Bitte den alten Platzhalter für Vorname (XXX) oder Stunden (Xh) ersetzen.';
    }
    return '';
  }
  Object.assign(app, { token, validateTemplate, normalizeDuration, validateText });
})(globalThis.HRE);
