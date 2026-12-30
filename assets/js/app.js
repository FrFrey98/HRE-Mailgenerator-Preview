((app) => {
  if (typeof document === 'undefined') return;
  const main = document.querySelector('main');
  // Nur die leere Oberfläche wiederverwenden, nie den DOM einer laufenden Mail.
  const shell = document.createElement('div');
  shell.append(main.querySelector('.toolbar').cloneNode(true), main.querySelector('.columns').cloneNode(true));
  let testNumber = 0;

  function generator(root, prefix = '', testOptions) {
    const test = Boolean(prefix);
    const $ = id => root.querySelector(`#${prefix}${id}`);
    const picker = $('template'), inputs = $('inputs'), mail = $('mail');
    const status = $('status'), edit = $('edit');
    const notice = document.createElement('p');
    notice.className = 'generator-notice';
    notice.setAttribute('role', 'status');
    root.querySelector('.toolbar').after(notice);
    let catalog, template, fields, state, result, samples, selection;
    let systems = [], usingSystem, fallback, timer, revision = 0, attempted = false, started = false;

    function notify(message = '', type = '') {
      clearTimeout(timer);
      status.textContent = message;
      status.classList.remove('error', 'success');
      if (type) status.classList.add(type);
      if (type === 'success') timer = setTimeout(() => notify(), 3200);
    }

    function clearCopyStatus() {
      revision++;
      notify();
    }

    function updatePreview() {
      clearCopyStatus();
      app.readInputs(state, fields, template, $, samples);
      selection?.sync(state);
      result = app.generateEmail({ template, ...state });
      for (const field of fields) {
        if (field.input.validity?.badInput) result.errors.unshift({
          code: 'date', field: field.id, message: 'Bitte ein vollständiges Datum eingeben.'
        });
      }
      mail.value = result.text;
      const count = result.selectedBlockCount;
      $('count').textContent = `${count} ${count === 1 ? 'Baustein' : 'Bausteine'}`;
      const visible = attempted ? result.errors : result.errors.filter(error =>
        !['question', 'required', 'custom'].includes(error.code));
      app.showErrors(fields, visible, $);
      if (visible.length) notify(visible[0].message, 'error');
    }

    function displayMode() {
      const editing = Boolean(state.editor);
      picker.disabled = editing || test;
      inputs.disabled = editing;
      selection?.editing(editing);
      mail.readOnly = $('hint').hidden = !editing;
      $('title').textContent = editing ? 'Individuell bearbeiten' : 'E-Mail-Vorschau';
      edit.querySelector('span').textContent = editing ? 'Zurück zur Zusammenstellung' : 'E-Mail individuell bearbeiten';
    }

    // Vereinsvorlagen können dieselbe ID wie eine Systemvorlage besitzen.
    const keyOf = item => systems.includes(item) ? `:system:${item.id}` : item.id;
    const latest = () => catalog.find(item => item.id === template?.id && systems.includes(item) === usingSystem);
    const preferClub = () => fallback && !systems.includes(catalog[0]);
    const pinned = () => preferClub() || JSON.stringify(latest()) !== JSON.stringify(template);
    const nextCase = () => preferClub() ? catalog[0] : latest() ?? catalog[0];
    const title = item => `${item.name || 'Ohne Namen'} · ${item.language.toUpperCase()} · Version ${item.version}`;
    function updatePicker() {
      const current = latest();
      const retained = pinned();
      picker.replaceChildren();
      if (retained) {
        const option = new Option(`${title(template)} (laufende Mail)`, '');
        option.disabled = true;
        picker.add(option);
      }
      for (const item of catalog) {
        const label = systems.includes(item) ? `Systemvorlage · ${title(item)}` : title(item);
        picker.add(new Option(label, keyOf(item)));
      }
      picker.value = retained ? '' : keyOf(current);
      const messages = [];
      if (test) messages.push('Testmodus · Nur fiktive Angaben verwenden. Änderungen bleiben im Test, Kopieren ist deaktiviert.');
      if (usingSystem) messages.push('Ungeprüfte Systemvorlage – nur zur Erprobung. Unter „Vorlagen verwalten“ Vereinsvorlagen erstellen oder importieren.');
      if (retained) {
        messages.push(preferClub() ? 'Für neue Selbstauskünfte ist eine Vereinsvorlage verfügbar.' :
          current ? `Für neue Selbstauskünfte ist Version ${current.version} verfügbar.` :
          'Diese Vorlage ist für neue Selbstauskünfte nicht mehr aktiv.');
        messages.push(`Die laufende Mail bleibt bei Version ${template.version}.`);
      }
      notice.textContent = messages.join(' ');
      notice.hidden = !messages.length;
    }

    function start(next, focus = true, initial) {
      selection?.dispose();
      template = next;
      usingSystem = systems.includes(next);
      fallback = usingSystem && systems.includes(catalog[0]);
      updatePicker();
      state = app.newState(template.id);
      fields = app.renderInputs(template, $, prefix);
      if (testOptions) {
        // Editor tests start and reset empty. Only the first mount may supply preview values.
        samples = initial ? structuredClone(initial.variables) : undefined;
        if (initial) {
          state.variables = samples;
          state.selectedBlockIds = [...initial.selectedBlockIds];
          state.customText = initial.customText;
          app.restoreInputs(state, fields, $);
        }
      } else if (test) {
        samples = app.sampleValues(template);
        state.variables = samples;
        state.selectedBlockIds = app.sampleSelection(template);
        if (!$('custom').disabled && (template.custom?.required || !state.selectedBlockIds.length)) {
          state.customText = 'Fiktive Rückfrage zum Test.';
        }
        app.restoreInputs(state, fields, $);
      }
      selection = app.selection.attach({ root, $, template, test, initial,
        pinned: () => !test && pinned(),
        apply(next) {
          if (state.editor) return;
          samples = undefined;
          started = true;
          attempted = false;
          Object.assign(state, next);
          app.restoreInputs(state, fields, $);
          updatePreview();
          mail.scrollTop = 0;
        }
      });
      started = false;
      attempted = test && (!testOptions || Boolean(samples));
      displayMode();
      updatePreview();
      mail.scrollTop = 0;
      if (focus) inputs.querySelector('input:not(:disabled), select:not(:disabled), textarea:not(:disabled)')?.focus();
    }

    function setTemplates(items, systemItems = []) {
      systems = systemItems;
      catalog = [...items, ...systems];
      if (!template || (!started && !state?.editor && !selection?.active() && pinned())) {
        start(nextCase(), false, testOptions?.initialState);
      } else updatePicker();
    }

    function validDraft() {
      const errors = state.editor ? [] : result.errors;
      const message = errors[0]?.message || app.validateText(mail.value);
      if (!message) return true;
      attempted = true;
      app.showErrors(fields, errors, $);
      notify(message, 'error');
      const target = fields.find(field => field.id === errors[0]?.field)?.input;
      if (target) target.focus();
      else if (state.editor) mail.focus();
      else if (['question', 'custom'].includes(errors[0]?.code) && !$('custom').disabled) $('custom').focus();
      else $('blocks').querySelector('[data-category]')?.focus();
      return false;
    }

    inputs.addEventListener('input', event => {
      if (state && !state.editor) {
        selection?.manual(event.target, fields);
        started = true;
        updatePreview();
      }
    });
    mail.addEventListener('input', () => {
      if (!state.editor) return;
      state.editor.text = mail.value;
      selection?.changed();
      clearCopyStatus();
    });
    function switchMode(confirmed = false) {
      if (!state.editor && !validDraft()) return;
      if (!app.toggleEditor(state, result, () => confirmed || confirm('Individuelle Änderungen verwerfen und zur Zusammenstellung zurückkehren?'))) return;
      displayMode();
      if (state.editor) {
        clearCopyStatus();
        mail.focus();
      } else updatePreview();
    }
    edit.onclick = () => {
      if (testOptions?.discard && app.isDirty(state)) testOptions.discard(() => switchMode(true));
      else switchMode();
    };
    if (!test) $('copy').onclick = async () => {
      if (!validDraft() || (selection && !selection.allowCopy())) return;
      const request = ++revision;
      const copied = await app.copyMail(mail);
      if (request !== revision) return;
      if (copied) notify('E-Mail erfolgreich kopiert.', 'success');
      else notify('Kopieren nicht möglich. Bitte den markierten Text manuell kopieren (Strg+C oder ⌘C).', 'error');
    };
    const canReset = () => test ? !app.isDirty(state) || confirm('Individuelle Teständerungen verwerfen?') :
      (!selection?.active() && !app.hasInput(state) && !fields.some(field => field.input.validity?.badInput)) ||
      confirm('Alle Eingaben und Änderungen für diese Selbstauskunft verwerfen?');
    $('reset').onclick = () => {
      const reset = () => start(nextCase());
      if (testOptions?.discard && app.isDirty(state)) testOptions.discard(reset);
      else if (canReset()) reset();
    };
    picker.onchange = () => {
      const next = catalog.find(item => keyOf(item) === picker.value);
      if (next && canReset()) start(next);
      else updatePicker();
    };
    if (!test) {
      window.addEventListener('beforeunload', event => {
        if (state && (app.isDirty(state) || selection?.active())) {
          event.preventDefault();
          event.returnValue = true;
        }
      });
      window.addEventListener('pageshow', event => {
        if (!event.persisted || !state) return;
        if (canReset()) {
          start(nextCase());
          return;
        }
        clearCopyStatus();
        updatePicker();
        app.restoreInputs(state, fields, $);
        displayMode();
        mail.value = state.editor?.text ?? result.text;
      });
    }
    return { setTemplates, isDirty: () => Boolean(state && (app.isDirty(state) || selection?.dirty())) };
  }

  function mountTest(container, template, options) {
    const prefix = `test-${++testNumber}-`;
    const root = shell.cloneNode(true);
    root.className = 'generator-test';
    root.querySelector('#copy').remove();
    root.querySelector('#reset').textContent = 'Testwerte zurücksetzen';
    root.querySelector('a').href = `#${prefix}preview`;
    for (const node of root.querySelectorAll('[id]')) {
      node.classList.add('generator-' + node.id);
      node.id = prefix + node.id;
    }
    for (const attr of ['for', 'aria-labelledby', 'aria-describedby']) {
      for (const node of root.querySelectorAll(`[${attr}]`)) node.setAttribute(attr, prefix + node.getAttribute(attr));
    }
    container.replaceChildren(root);
    if (options) root.querySelector('a').onclick = event => {
      event.preventDefault();
      root.querySelector('.generator-preview').focus();
    };
    const instance = generator(root, prefix, options);
    instance.setTemplates([structuredClone(template)]);
    return instance.isDirty;
  }

  const { setTemplates: applyCatalog } = generator(main);
  let systemTemplates, pending = [];
  function setCatalog(items) {
    pending = structuredClone(items.filter(item => item.active));
    if (systemTemplates) applyCatalog(pending, systemTemplates);
  }
  Object.assign(app, { setCatalog, mountTest });

  async function boot() {
    const loading = document.getElementById('loading');
    try {
      const templates = await app.getTemplates();
      systemTemplates = templates.map(app.prepareSystem);
      setCatalog(pending);
      loading.hidden = true;
      main.hidden = false;
    } catch (error) {
      loading.textContent = `Start nicht möglich. Bitte die Vorlagendateien prüfen. ${error.message}`;
    }
  }
  boot();
})(globalThis.HRE);
