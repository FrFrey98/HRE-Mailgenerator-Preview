// Entwurf und laufender Fall teilen keine veränderlichen Daten.
((p, app) => {
  // Das feste Paket v1 bindet Fragebogen, Regeln und Feldzuordnungen zusammen.
  const profile = 'adoption-hund-de@1';
  const groups = [
    ['vermieter_liegt_vor', 'vermieter_liegt_nicht_vor'],
    ['kein_hundetrainer', 'hundetrainer_kein_name'],
    ['sachkunde_nrw', 'sachkunde_niedersachsen'],
  ];
  const ids = [
    ...groups.flat(),
    'kinder',
    'hunde',
    'katzen',
    'kein_urlaub_homeoffice',
    'allein_sein',
    'andere_organisation',
  ];
  const compatible = t => t.preselection === profile && supportsProfile(t);
  function supportsProfile(t) {
    if (t.language !== 'de' || t.blocks.length !== ids.length) return false;
    const name = t.variables[0];
    if (
      t.variables.length !== 1 || name.id !== 'vorname' || name.type !== 'text' || name.when || name.min != null ||
      name.max != null
    ) return false;
    const sections = app.sections(t);
    for (const id of ids) {
      const section = sections.find((s) => s.blocks.some((b) => b.id === id));
      const block = section?.blocks.find((b) => b.id === id);
      if (!block || block.requires?.length || block.excludes?.length || section.min || section.max != null) {
        return false;
      }
      const group = groups.find((g) => g.includes(id));
      if (
        !!group !== !!section.exclusiveGroup ||
        group && !group.every((k) => section.blocks.some((b) => b.id === k))
      ) return false;
      if (group && section.blocks.length !== group.length) return false;
      if (id !== 'allein_sein') {
        if (block.fields?.length) return false;
        continue;
      }
      const hours = block.fields?.[0];
      if (
        block.fields?.length !== 1 || hours.id !== 'stunden' || hours.type !== 'duration' || !hours.required ||
        hours.when || hours.ranges === false || hours.decimals === false || hours.min > 0 || hours.max < 24 ||
        !block.text.includes('{{stunden}}')
      ) return false;
    }
    return true;
  }
  const groupOf = (id) => groups.find((group) => group.includes(id)) ?? [id];
  const empty = () => ({
    selected: [],
    manual: [],
    values: {},
    touched: [],
    custom: '',
    open: [],
    required: [],
    pending: {},
    report: null,
  });
  function choose(state, id, on) {
    const affected = on ? groupOf(id) : [id];
    state.selected = state.selected.filter((key) => !affected.includes(key));
    if (on) state.selected.push(id);
    state.manual = [...new Set([...state.manual, ...affected])];
    for (const key of ['open', 'required']) state[key] = state[key].filter((k) => !affected.includes(k));
    if (id === 'allein_sein' && on && !state.touched.includes('stunden') && state.report?.values.stunden) {
      state.values.stunden = state.report.values.stunden;
    }
    if (id === 'allein_sein' && !on) {
      delete state.values.stunden;
      delete state.pending.stunden;
    }
  }
  function changeField(state, key, value) {
    state.values[key] = value;
    if (!state.touched.includes(key)) state.touched.push(key);
    delete state.pending[key];
  }
  function hasCase(state) {
    return Boolean(
      state.report || state.selected.length || state.manual.length || state.touched.length ||
        state.custom || Object.values(state.values).some(Boolean),
    );
  }
  function supplement(current, incoming) {
    const report = structuredClone(incoming);
    const previous = current.report;
    report.notes = [...new Set([...previous.notes, ...incoming.notes])];
    for (const id of ids) {
      const item = report.items[id], old = previous.items[id];
      // A partial addition cannot resolve an earlier uncertainty on its own.
      if (item.kind === 'missing' && !item.sources.length) {
        report.items[id] = structuredClone(old);
      } else if (current.open.includes(id)) {
        item.mode = 'check';
        item.reason = 'Noch offen aus der bisherigen Auswertung. ' + item.reason;
        item.sources = [...new Set([...old.sources, ...item.sources])].slice(-6);
      }
    }
    if (!report.values.stunden && incoming.items.allein_sein.kind === 'missing' && previous.values.stunden) {
      report.values.stunden = previous.values.stunden;
    }
    return report;
  }
  function propose(current, incoming, mode) {
    const next = mode === 'new' ? empty() : structuredClone(current);
    const report = mode === 'add' && current.report ? supplement(current, incoming) : incoming;
    next.report = report;
    next.open = [];
    next.required = [];
    next.pending = {};
    for (const id of ids) {
      const item = report.items[id];
      const selected = next.selected.includes(id);
      if (next.manual.includes(id)) {
        if (selected && item.mode !== 'auto') next.open.push(id);
        continue;
      }
      if (item.mode === 'check') next.open.push(id);
      if (selected && item.mode !== 'auto') {
        const corrected = id === 'allein_sein' && next.touched.includes('stunden');
        if (!corrected && mode === 'repeat' && item.mode === 'off' && ['clear', 'skip'].includes(item.kind)) {
          next.selected = next.selected.filter((x) => x !== id);
        } else next.required.push(id);
      }
    }
    for (const id of ids) {
      if (report.items[id].mode !== 'auto' || next.selected.includes(id) || next.manual.includes(id)) continue;
      const conflict = groupOf(id).find((key) => next.selected.includes(key));
      if (conflict) {
        next.open.push(id);
        next.required.push(id);
      } else next.selected.push(id);
    }
    for (const key of ['vorname', 'stunden']) {
      if (key === 'stunden' && !next.selected.includes('allein_sein')) {
        delete next.values.stunden;
        continue;
      }
      const value = report.values[key];
      if (!value || value === next.values[key]) continue;
      if (next.touched.includes(key) || (mode === 'add' || key === 'vorname') && next.values[key]) {
        next.pending[key] = value;
      } else next.values[key] = value;
    }
    return next;
  }
  function toInputs(state) {
    return {
      variables: { ...state.values },
      selectedBlockIds: [...state.selected],
      customText: state.custom,
      inputSource: 'parser',
    };
  }
  Object.assign(p, { profile, compatible, supportsProfile, empty, choose, changeField, propose, toInputs, groupOf, hasCase });
})(globalThis.HRE.selection, globalThis.HRE);
