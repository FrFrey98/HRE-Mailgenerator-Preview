((app) => {
  app.newState = templateId => ({
    templateId, selectedBlockIds: [], variables: {}, customText: '', inputSource: 'manual', editor: null
  });
  app.isDirty = state => state.editor !== null && state.editor.original !== state.editor.text;
  app.hasInput = state => Boolean(app.isDirty(state) || state.selectedBlockIds.length ||
    state.customText || Object.values(state.variables).some(value => String(value).length));

  // Nur im Testmodus: Anforderungen mitnehmen, aber keine Auswahl des Nutzers verändern.
  function sampleSelection(template) {
    const sections = app.sections(template);
    const blocks = new Map(sections.flatMap(section => section.blocks.map(block => [block.id, block])));
    const selected = new Set();
    function tryBlock(block) {
      const next = new Set(selected).add(block.id);
      for (const id of next) {
        if (!blocks.has(id)) return false;
        for (const dependency of blocks.get(id).requires ?? []) next.add(dependency);
      }
      for (const id of next) if (blocks.get(id).excludes?.some(other => next.has(other))) return false;
      for (const section of sections) {
        const max = section.exclusiveGroup ? 1 : section.max;
        if (max != null && section.blocks.filter(item => next.has(item.id)).length > max) return false;
      }
      for (const id of next) selected.add(id);
      return true;
    }
    for (const section of sections) {
      if (!section.min) continue;
      for (const block of section.blocks) {
        if (section.blocks.filter(item => selected.has(item.id)).length >= section.min) break;
        if (!selected.has(block.id)) tryBlock(block);
      }
    }
    if (!selected.size) sections.some(section => section.blocks.some(tryBlock));
    return [...selected];
  }
  Object.assign(app, { sampleSelection });

  app.toggleEditor = (state, result, confirmDiscard) => {
    if (state.editor) {
      if (app.isDirty(state) && !confirmDiscard()) return false;
      state.editor = null;
    } else {
      if (result.errors.length) return false;
      state.editor = { original: result.text, text: result.text };
    }
    return true;
  };
})(globalThis.HRE);
