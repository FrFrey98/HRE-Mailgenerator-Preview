((app) => {
  const element = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const byId = id => document.getElementById(id);

  function fieldControl(field, prefix, owner) {
    const multi = field.type === 'multi';
    const label = element(multi ? 'fieldset' : 'label', '', 'field');
    const caption = element(multi ? 'legend' : 'span', field.label);
    if (field.required) caption.append(element('span', ' *', 'required'));
    label.append(caption);
    const id = prefix + 'field-' + field.id;
    const error = element('span', '', 'error');
    error.id = prefix + 'error-' + field.id;
    const help = element('span', field.help, 'generator-help');
    help.id = prefix + 'help-' + field.id;
    if ((multi || field.type === 'date') && field.placeholder) help.append(' ', field.placeholder);
    if (help.textContent) label.append(help);
    const options = (field.options ?? []).filter(option => option.active !== false);
    const controls = [];
    if (multi) {
      for (const option of options) {
        const line = element('label', '', 'option');
        const box = element('input');
        box.type = 'checkbox';
        box.value = option.id;
        controls.push(box);
        line.append(box, element('span', option.label));
        label.append(line);
      }
    } else {
      let input;
      if (field.type === 'select' || field.type === 'boolean') {
        input = element('select');
        input.add(new Option(field.placeholder || 'Bitte auswählen …', ''));
        if (field.type === 'boolean') {
          input.add(new Option('Ja', 'yes'));
          input.add(new Option('Nein', 'no'));
        } else for (const option of options) input.add(new Option(option.label, option.id));
      } else {
        input = element(field.type === 'textarea' ? 'textarea' : 'input');
        if (field.type === 'textarea') input.rows = 3;
        else input.type = field.type === 'date' ? 'date' : 'text';
        if (field.type === 'integer' && field.min >= 0) input.inputMode = 'numeric';
        if (field.type === 'decimal' && field.min >= 0) input.inputMode = 'decimal';
        input.placeholder = field.placeholder || (field.type === 'period' ? 'z. B. 2–3 Wochen' : '');
      }
      input.required = Boolean(field.required);
      controls.push(input);
      label.append(input);
    }
    for (const control of controls) {
      control.autocomplete = 'off';
      control.setAttribute('aria-describedby', help.textContent ? `${help.id} ${error.id}` : error.id);
    }
    const input = controls[0] ?? label;
    input.id = id;
    label.append(error);
    return {
      label, input, error, owner, id: field.id,
      read: () => multi ? controls.filter(box => box.checked).map(box => box.value) : input.value,
      set(value) {
        if (multi) for (const box of controls) box.checked = Array.isArray(value) && value.includes(box.value);
        else input.value = value ?? '';
      },
      show(visible) {
        label.hidden = !visible;
        for (const control of controls) control.disabled = !visible;
        if (!visible) this.set('');
      }
    };
  }

  function renderInputs(template, $ = byId, prefix = '') {
    const personal = $('personal'), blocks = $('blocks'), custom = $('custom');
    personal.replaceChildren(personal.querySelector('h2'));
    blocks.replaceChildren(blocks.querySelector('h2'));
    const fields = template.variables.map(field => fieldControl(field, prefix));
    personal.append(...fields.map(control => control.label));
    const sections = app.sections(template);
    blocks.hidden = !sections.length;
    for (const section of sections) {
      const group = element('fieldset', '', 'generator-group');
      group.append(element('legend', section.label));
      const limits = [];
      if (section.min) limits.push(`mindestens ${section.min}`);
      if (!section.exclusiveGroup && section.max != null) limits.push(`höchstens ${section.max}`);
      if (limits.length) group.append(element('p', `Auswahl: ${limits.join(', ')}`, 'generator-help'));
      const options = section.exclusiveGroup ? [{ id: '', label: 'Keine Rückfrage' }, ...section.blocks] : section.blocks;
      for (const block of options) {
        const label = element('label', '', 'option');
        const choice = element('input');
        choice.type = section.exclusiveGroup ? 'radio' : 'checkbox';
        choice.autocomplete = 'off';
        choice.name = prefix + (section.exclusiveGroup ?? block.id);
        choice.value = block.id;
        choice.checked = !block.id;
        choice.dataset.category = section.id;
        label.append(choice, element('span', block.label));
        group.append(label);
        for (const field of block.fields ?? []) {
          const control = fieldControl(field, prefix, choice);
          fields.push(control);
          group.append(control.label);
        }
      }
      blocks.append(group);
    }
    const settings = template.custom ?? {};
    const card = custom.closest('section');
    card.hidden = custom.disabled = settings.enabled === false;
    custom.required = Boolean(settings.required);
    custom.placeholder = settings.placeholder ?? '';
    card.querySelector('label').textContent = (settings.label || 'Individuelle Rückfragen') + (settings.required ? ' *' : '');
    custom.value = '';
    return fields;
  }

  function readInputs(state, fields, template, $ = byId, samples) {
    state.selectedBlockIds = Array.from($('blocks').querySelectorAll('[data-category]:checked'), input => input.value).filter(Boolean);
    const values = Object.fromEntries(fields.map(field => [field.id,
      samples && field.label.hidden ? samples[field.id] : field.read()]));
    const visible = [2, 3].includes(template?.schemaVersion) ? app.visibleFieldIds(template, state.selectedBlockIds, values) : null;
    state.variables = {};
    for (const field of fields) {
      const show = visible ? visible.has(field.id) : !field.owner || field.owner.checked;
      if (show && field.label.hidden && samples) field.set(samples[field.id]);
      field.show(show);
      if (show) state.variables[field.id] = field.read();
    }
    $('personal').hidden = !fields.some(field => !field.owner && !field.label.hidden);
    state.customText = $('custom').disabled ? '' : $('custom').value;
  }

  function restoreInputs(state, fields, $ = byId) {
    // Die leere Radio-Option steht in jeder Gruppe vor den echten Bausteinen.
    for (const choice of $('blocks').querySelectorAll('[data-category]')) {
      choice.checked = !choice.value || state.selectedBlockIds.includes(choice.value);
    }
    for (const field of fields) field.set(state.variables[field.id]);
    $('custom').value = state.customText;
  }

  function showErrors(fields, errors, $ = byId) {
    const question = errors.find(error => ['question', 'custom'].includes(error.code));
    $('question-error').textContent = question?.message ?? '';
    for (const { id, input, error } of fields) {
      const problem = errors.find(item => item.field === id);
      error.textContent = problem?.message ?? '';
      input.setAttribute('aria-invalid', String(Boolean(problem)));
    }
  }
  Object.assign(app, { fieldControl, renderInputs, readInputs, restoreInputs, showErrors });
})(globalThis.HRE);
