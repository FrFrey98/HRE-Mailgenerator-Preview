((app) => {
  const byOrder = (a, b) => a.order - b.order;
  function sections(template) {
    return [...template.categories].sort(byOrder).map(category => ({
      ...category,
      blocks: template.blocks.filter(b => b.active && b.categoryId === category.id).sort(byOrder)
    })).filter(section => section.blocks.length);
  }

  function generateEmail({ template, selectedBlockIds = [], variables = {}, customText = '' }) {
    const errors = app.validateTemplate(template).map(message => ({ code: 'configuration', message }));
    if (errors.length) return { text: '', errors, selectedBlockCount: 0 };
    const selected = [];
    for (const section of sections(template)) {
      const matches = section.blocks.filter(b => selectedBlockIds.includes(b.id));
      if (section.exclusiveGroup && matches.length > 1) {
        errors.push({ code: 'conflict', message: `${section.label}: Bitte nur eine Option auswählen.` });
      } else selected.push(...matches);
    }
    const values = new Map();
    for (const field of [...template.variables, ...selected.flatMap(b => b.fields ?? [])]) {
      let value = Object.hasOwn(variables, field.id) ? String(variables[field.id] ?? '').trim() : '';
      if (!value && field.required) {
        errors.push({ field: field.id, code: 'required', message: `Bitte ausfüllen: ${field.label}` });
      } else if (value && field.type === 'duration') {
        value = app.normalizeDuration(value, field);
        if (!value) errors.push({ field: field.id, code: 'duration', message: `Bitte ${field.min} bis ${field.max} Stunden oder eine aufsteigende Spanne angeben, z. B. 4–5.` });
      }
      values.set(field.id, value || (field.required || value === null ? `{{${field.id}}}` : ''));
    }
    if (!selected.length && !customText.trim()) {
      errors.push({ code: 'question', message: 'Bitte einen Textbaustein auswählen oder eine eigene Rückfrage ergänzen.' });
    }
    const render = text => text.replace(app.token, (_, key) => values.get(key));
    const text = [render(template.introduction), ...selected.map(b => render(b.text)), customText, render(template.closing)]
      .map(part => part.trim()).filter(Boolean).join('\n\n');
    const message = app.validateText(text);
    if (message && !errors.some(error => error.field)) errors.push({ code: 'text', message });
    return { text, errors, selectedBlockCount: selected.length };
  }
  Object.assign(app, { sections, generateEmail });
})(globalThis.HRE);
