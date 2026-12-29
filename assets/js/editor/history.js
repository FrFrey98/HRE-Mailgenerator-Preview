((app) => {
  // Jeder gültige Zwischenstand geht sofort an den Workspace. Nur die Undo-Schritte
  // werden gruppiert. Die Historie hat keine Verbindung zu Vorschau oder Falldaten.
  function draftHistory(initial, notify, limit = 50) {
    const past = [], future = [];
    let last = structuredClone(initial), group = null;
    function finish() {
      group = null;
    }
    function accept(next, key = null, confirmation = false) {
      app.assertShape(next);
      if (JSON.stringify(last) === JSON.stringify(next)) return false;
      app.invalidateChecks(last, next);
      if (!key || key !== group) {
        past.push(last);
        if (past.length > limit) past.shift();
      }
      group = key;
      future.length = 0;
      last = structuredClone(next);
      notify(next, confirmation);
      return true;
    }
    function travel(from, to) {
      finish();
      if (!from.length) return;
      to.push(last);
      last = from.pop();
      const next = structuredClone(last);
      notify(next, false);
      return next;
    }
    return {
      accept,
      finish,
      current: () => structuredClone(last),
      undo: () => travel(past, future),
      redo: () => travel(future, past),
      get canUndo() {
        return past.length > 0;
      },
      get canRedo() {
        return future.length > 0;
      },
    };
  }
  app.draftHistory = draftHistory;
})(globalThis.HRE);
