/* Daily Task UI performance coordinator.
 * Keep expensive tab DOM intact between visits. A successful user save marks
 * data-driven views dirty; their next visit performs one refresh, then reuses
 * the rendered DOM until another mutation.
 */
(() => {
  'use strict';
  const tabNames = ['notes', 'analysis', 'gallery', 'reports', 'stats'];
  const dirty = new Set(tabNames);
  const api = {
    shouldRender(tab) { return !tabNames.includes(tab) || dirty.has(tab); },
    markDirty(tab) {
      if (tabNames.includes(tab)) dirty.add(tab);
    },
    markAllDirty() { tabNames.forEach(tab => dirty.add(tab)); },
    markClean(tab) { dirty.delete(tab); },
    getDirtyTabs() { return Array.from(dirty); }
  };
  window.DailyTaskPerformance = api;

  const save = window.saveData;
  if (typeof save === 'function' && !save.__performanceWrapped) {
    const wrappedSave = function(...args) {
      api.markAllDirty();
      return save.apply(this, args);
    };
    wrappedSave.__performanceWrapped = true;
    window.saveData = wrappedSave;
  }

  const renderers = {
    notes: 'renderNotes',
    analysis: 'renderAnalysisTab',
    gallery: 'renderGallery',
    reports: 'renderTikTokReport',
    stats: 'renderAffiliateSchedule'
  };
  Object.entries(renderers).forEach(([tab, name]) => {
    const original = window[name];
    if (typeof original !== 'function' || original.__performanceWrapped) return;
    const wrapped = function(...args) {
      const result = original.apply(this, args);
      if (result && typeof result.then === 'function') {
        return result.then(value => { api.markClean(tab); return value; });
      }
      api.markClean(tab);
      return result;
    };
    wrapped.__performanceWrapped = true;
    window[name] = wrapped;
  });
})();
