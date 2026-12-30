((app) => {
  // Nur ausgelieferte Systemvorlagen anbinden. Import und Migration bleiben neutral.
  app.prepareSystem = source => {
    const template = app.migrateTemplate(source);
    if (source.id === 'adoption-hund-de') template.preselection = app.selection.profile;
    return template;
  };
  app.getTemplates = async () => {
    const ids = new Set();
    for (const template of app.templates) {
      const errors = app.validateTemplate(template);
      if (errors.length) throw new Error(errors.join(' '));
      if (ids.has(template.id)) throw new Error('Doppelte Vorlagen-ID.');
      ids.add(template.id);
    }
    const active = app.templates.filter(template => template.active);
    if (!active.length) throw new Error('Keine aktive Vorlage gefunden. Bitte die Vorlagendatei prüfen.');
    return active;
  };
})(globalThis.HRE);
