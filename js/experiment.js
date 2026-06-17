// 实验配置的存储与管理
// localStorage的key统一在这里定义，防止散落各处导致难以维护

const ExperimentManager = (() => {

  const STORAGE_KEY = 'tzvis_experiments';

  function loadAll() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  function saveAll(list) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
      return true;
    } catch (e) {
      // 主要是storage quota exceeded
      return false;
    }
  }

  function saveExperiment(config) {
    const list = loadAll();
    const record = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      createdAt: new Date().toISOString(),
      ...config
    };
    list.unshift(record);
    // 最多保留100条，防止localStorage撑满
    const trimmed = list.slice(0, 100);
    return saveAll(trimmed) ? record : null;
  }

  function deleteExperiment(id) {
    const list = loadAll().filter(e => e.id !== id);
    return saveAll(list);
  }

  function getById(id) {
    return loadAll().find(e => e.id === id) || null;
  }

  function exportToJSON(ids) {
    const list = loadAll();
    const target = ids ? list.filter(e => ids.includes(e.id)) : list;
    return JSON.stringify(target, null, 2);
  }

  function importFromJSON(jsonStr) {
    try {
      const incoming = JSON.parse(jsonStr);
      if (!Array.isArray(incoming)) return { ok: false, msg: '格式错误：需要数组格式' };

      const current = loadAll();
      const existingIds = new Set(current.map(e => e.id));
      let added = 0;

      incoming.forEach(item => {
        if (item && item.id && !existingIds.has(item.id)) {
          current.unshift(item);
          added++;
        }
      });

      saveAll(current.slice(0, 100));
      return { ok: true, added };
    } catch (e) {
      return { ok: false, msg: '解析失败：' + e.message };
    }
  }

  return { loadAll, saveExperiment, deleteExperiment, getById, exportToJSON, importFromJSON };
})();
