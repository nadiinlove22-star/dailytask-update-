/* Daily Task UI performance coordinator.
 * Keep each data-driven tab mounted and invalidate only views whose inputs changed.
 * Large report rows are tracked by identity/version, never JSON-stringified on every save.
 */
(() => {
  'use strict';
  const tabNames = ['tasks', 'notes', 'analysis', 'reports', 'stats'];
  const dirty = new Set(tabNames);
  const lastFingerprint = new Map();
  const objectIds = new WeakMap();
  let nextObjectId = 1;

  const objectId = value => {
    if (!value || (typeof value !== 'object' && typeof value !== 'function')) return String(value);
    if (!objectIds.has(value)) objectIds.set(value, nextObjectId++);
    return objectIds.get(value);
  };
  const json = value => {
    try { return JSON.stringify(value ?? null); }
    catch (_) { return '[unserializable]'; }
  };
  const data = () => typeof progressData !== 'undefined' && progressData && typeof progressData === 'object' ? progressData : {};
  const selectedDate = () => {
    try { return typeof getSelectedDateString === 'function' ? getSelectedDateString() : ''; }
    catch (_) { return ''; }
  };
  const reportStamp = () => {
    const report = data().__tiktokAffiliateReportV1;
    const rows = Array.isArray(report?.rows) ? report.rows : [];
    return [
      objectId(report), objectId(rows), rows.length,
      report?.importedAtISO || report?.importedAt || '',
      rows.length ? String(rows[0]?.orderId || '') : '',
      rows.length ? String(rows[rows.length - 1]?.orderId || '') : ''
    ].join('|');
  };
  const scheduleKeys = [
    '__affiliateScheduleSettings', '__affiliateGridDaySchedules', '__affiliateGridDone',
    '__affiliateGridSlotProducts', '__affiliateGridSlotNoteIds', '__affiliateGridProductNoteMap',
    '__affiliateGridNoteOriginalIndexes', '__affiliateCaptionCopyLog',
    '__affiliateUploadCaptionLog', '__affiliateRecommendationRotation', '__notesOrder'
  ];
  const scheduleStamp = () => json(Object.fromEntries(scheduleKeys.map(key => [key, data()[key] ?? null])));
  const notesStamp = () => json(data().__notes ?? []);
  const uploadStamp = () => json(data().__affiliateUploadCaptionLog ?? []);
  const fingerprint = tab => {
    const p = data();
    if (tab === 'tasks') {
      const day = selectedDate();
      return json([typeof tasks !== 'undefined' ? tasks : [], day, day ? p[day] ?? null : null]);
    }
    if (tab === 'notes') {
      return json([p.__notes ?? [], p.__notesOrder ?? [], p.__affiliateScheduleSettings ?? {}, p.__affiliateGridDaySchedules ?? {},
        p.__affiliateGridDone ?? {}, p.__affiliateGridSlotProducts ?? {}, p.__affiliateGridSlotNoteIds ?? {},
        p.__affiliateGridProductNoteMap ?? {}, p.__affiliateGridNoteOriginalIndexes ?? {},
        p.__affiliateScheduleSettings ?? {}, p.__affiliateGridDaySchedules ?? {},
        p.__affiliateUploadCaptionLog ?? []]);
    }
    if (tab === 'analysis') {
      return json([p.__notes ?? [], p.__contentStock ?? {}, p.__affiliateGridDone ?? {},
        p.__affiliateGridSlotProducts ?? {}, p.__affiliateGridSlotNoteIds ?? {},
        p.__affiliateGridProductNoteMap ?? {}, p.__affiliateScheduleSettings ?? {}, p.__affiliateGridDaySchedules ?? {}]);
    }
    if (tab === 'stats') return [scheduleStamp(), notesStamp(), reportStamp()].join('::');
    if (tab === 'reports') {
      return [reportStamp(), notesStamp(), uploadStamp(),
        objectId(p.__tiktokReportAiMatches), objectId(p.__tiktokReportAiAnalysis)].join('::');
    }
    return '';
  };
  const api = {
    shouldRender(tab) {
      if (!tabNames.includes(tab)) return true;
      return dirty.has(tab) || !lastFingerprint.has(tab) || lastFingerprint.get(tab) !== fingerprint(tab);
    },
    markDirty(tab) {
      if (tabNames.includes(tab)) dirty.add(tab);
    },
    markAllDirty() { tabNames.forEach(tab => dirty.add(tab)); },
    markClean(tab) {
      if (!tabNames.includes(tab)) return;
      lastFingerprint.set(tab, fingerprint(tab));
      dirty.delete(tab);
    },
    refreshDirty() {
      tabNames.forEach(tab => {
        if (!lastFingerprint.has(tab) || lastFingerprint.get(tab) !== fingerprint(tab)) dirty.add(tab);
      });
    },
    getDirtyTabs() {
      api.refreshDirty();
      return Array.from(dirty);
    }
  };
  window.DailyTaskPerformance = api;

  const save = window.saveData;
  if (typeof save === 'function' && !save.__performanceWrapped) {
    const wrappedSave = function(...args) {
      const result = save.apply(this, args);
      if (result && typeof result.then === 'function') {
        return result.then(value => { api.refreshDirty(); return value; }, error => {
          api.refreshDirty();
          throw error;
        });
      }
      api.refreshDirty();
      return result;
    };
    wrappedSave.__performanceWrapped = true;
    window.saveData = wrappedSave;
  }

  const renderers = {
    tasks: 'renderTodoList',
    notes: 'renderNotes',
    analysis: 'renderAnalysisTab',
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
