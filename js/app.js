// 应用主控模块：协调各子模块，管理全局状态和UI交互

(function () {

  // 全局状态
  const state = {
    rawData: null,          // {rows, fields, fieldInfos, totalRows}
    filteredRows: null,     // 当前筛选后的数据行
    selectedFields: [],     // 用户勾选参与分析的字段
    chartType: 'bar',
    xField: '',
    yFields: [],
    chartTitle: '',
    colorTheme: 'default',
    filters: [],            // 当前手动筛选条件列表
    filterLogic: 'AND',
    currentPage: 1,
    pageSize: 50,
    compareCharts: { A: null, B: null }
  };

  // DOM缓存，避免频繁querySelector
  const $ = id => document.getElementById(id);

  // 通知提示
  function toast(msg, type = 'info', duration = 3000) {
    const container = $('toastContainer');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.innerHTML = `<span>${msg}</span>`;
    container.appendChild(el);
    setTimeout(() => {
      el.style.animation = 'fadeOut 0.3s ease forwards';
      setTimeout(() => el.remove(), 300);
    }, duration);
  }

  function showLoading(text) {
    const m = $('loadingMask');
    m.querySelector('.loading-text').textContent = text || '数据处理中...';
    m.style.display = 'flex';
  }

  function hideLoading() {
    $('loadingMask').style.display = 'none';
  }

  // 切换主Tab
  function switchTab(tab) {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-view').forEach(v => v.classList.remove('active'));
    document.querySelector(`[data-tab="${tab}"]`).classList.add('active');
    $(`view-${tab}`).classList.add('active');

    if (tab === 'experiments') refreshExperimentsView();
    if (tab === 'compare') refreshCompareSelectors();
  }

  // 文件导入处理
  function handleFileSelect(file) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv')) {
      toast('请选择CSV格式文件', 'error');
      return;
    }

    showLoading('正在解析数据...');

    DataParser.parseCSV(file,
      data => {
        hideLoading();
        state.rawData = data;
        state.filteredRows = [...data.rows];
        // 默认全选所有字段
        state.selectedFields = [...data.fields];
        state.filters = [];
        state.currentPage = 1;
        state.xField = data.fields[0] || '';
        state.yFields = data.fields.filter(f => data.fieldInfos[f].type === 'number').slice(0, 2);
        if (state.yFields.length === 0 && data.fields.length > 1) {
          state.yFields = [data.fields[1]];
        }

        renderFieldsPanel();
        renderFilterPanel();
        renderChartConfigBar();
        renderDataTable();
        $('dataPreviewArea').style.display = 'flex';
        $('fieldsSection').style.display = 'block';
        $('filterSection').style.display = 'block';
        $('chartConfigBar').style.display = 'flex';
        $('emptyState').style.display = 'none';

        toast(`成功载入 ${data.totalRows} 行 × ${data.fields.length} 列`, 'success');
        updateDashboard();
      },
      errMsg => {
        hideLoading();
        toast(errMsg, 'error');
      }
    );
  }

  // 渲染左侧字段面板
  function renderFieldsPanel() {
    if (!state.rawData) return;
    const { fields, fieldInfos, totalRows } = state.rawData;

    $('fieldCount').textContent = fields.length + ' 个字段';
    $('dataStats').innerHTML = `
      <div class="stat-item"><div class="stat-label">数据行数</div><div class="stat-value">${totalRows.toLocaleString()}</div></div>
      <div class="stat-item"><div class="stat-label">字段数量</div><div class="stat-value">${fields.length}</div></div>
    `;

    const list = $('fieldsList');
    list.innerHTML = '';
    fields.forEach(fname => {
      const fi = fieldInfos[fname];
      const isSelected = state.selectedFields.includes(fname);
      const div = document.createElement('div');
      div.className = 'field-item' + (isSelected ? ' selected' : '');
      div.dataset.field = fname;

      const typeLabel = fi.type === 'number' ? '数值' : fi.type === 'date' ? '日期' : '文本';
      const typeCls = fi.type === 'number' ? 'type-number' : fi.type === 'date' ? 'type-date' : 'type-text';

      let statsHtml = '';
      if (fi.type === 'number' && fi.stats) {
        statsHtml = `<span class="field-stat-mini">均值 ${DataParser.formatNum(fi.stats.mean)}</span>`;
      } else if (fi.type === 'text' && fi.frequency) {
        statsHtml = `<span class="field-stat-mini">${fi.frequency.length} 类</span>`;
      }

      div.innerHTML = `
        <div class="field-checkbox">
          <svg class="field-checkbox-mark" viewBox="0 0 10 8" fill="none" width="10" height="8">
            <path d="M1 4l3 3 5-6" stroke="white" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </div>
        <span class="field-name" title="${fname}">${fname}</span>
        <span class="field-type-badge ${typeCls}">${typeLabel}</span>
      `;

      div.addEventListener('click', () => {
        const idx = state.selectedFields.indexOf(fname);
        if (idx >= 0) {
          if (state.selectedFields.length <= 1) { toast('至少保留一个字段', 'warning'); return; }
          state.selectedFields.splice(idx, 1);
          div.classList.remove('selected');
        } else {
          state.selectedFields.push(fname);
          div.classList.add('selected');
        }
        renderChartConfigBar();
      });

      list.appendChild(div);
    });
  }

  // 渲染筛选面板
  function renderFilterPanel() {
    if (!state.rawData) return;
    renderSmartRecommendations();
    renderFilterRows();
  }

  function renderSmartRecommendations() {
    const recs = FilterEngine.generateRecommendations(state.rawData.fieldInfos);
    const list = $('recommendList');
    list.innerHTML = '';

    if (recs.length === 0) {
      list.innerHTML = '<span style="font-size:11px;color:var(--text-muted)">暂无推荐条件</span>';
      return;
    }

    recs.forEach(rec => {
      const item = document.createElement('div');
      item.className = 'recommend-item';
      item.title = rec.desc || '';
      item.innerHTML = `
        <svg viewBox="0 0 13 13" fill="none"><path d="M2 10l3.5-3.5L8 9l3-4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
        <span>${rec.label}</span>
      `;
      item.addEventListener('click', () => {
        // 点击推荐即将其作为筛选条件添加并应用
        const cond = { field: rec.field, op: rec.op, value: rec.op === 'in' ? rec.value.join(',') : String(rec.value) };
        state.filters.push(cond);
        renderFilterRows();
        applyFilters();
        $('filterLogicRow').style.display = state.filters.length > 1 ? 'flex' : 'none';
        $('filterActions').style.display = 'flex';
        toast(`已应用推荐筛选：${rec.label}`, 'info', 2000);
      });
      list.appendChild(item);
    });
  }

  function renderFilterRows() {
    const container = $('filtersContainer');
    container.innerHTML = '';

    state.filters.forEach((cond, idx) => {
      const row = document.createElement('div');
      row.className = 'filter-row';

      const fields = state.rawData ? state.rawData.fields : [];
      const fieldOpts = fields.map(f => `<option value="${f}" ${f === cond.field ? 'selected' : ''}>${f}</option>`).join('');

      const fi = state.rawData && cond.field ? state.rawData.fieldInfos[cond.field] : null;
      const isNumeric = fi && fi.type === 'number';

      const opsNum = ['>', '<', '>=', '<=', '=', '!='].map(op => `<option value="${op}" ${op === cond.op ? 'selected' : ''}>${op}</option>`).join('');
      const opsTxt = ['=', '!=', 'contains'].map(op => `<option value="${op}" ${op === cond.op ? 'selected' : ''}>${op === 'contains' ? '包含' : op}</option>`).join('');

      row.innerHTML = `
        <div class="filter-row-top">
          <select class="filter-select" data-role="field">
            ${fieldOpts}
          </select>
          <select class="filter-select" data-role="op" style="width:70px">
            ${isNumeric ? opsNum : opsTxt}
          </select>
          <button class="filter-del-btn" data-idx="${idx}">
            <svg viewBox="0 0 12 12" fill="none"><path d="M2 2l8 8M10 2L2 10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
          </button>
        </div>
        <input class="filter-input" data-role="value" placeholder="输入值..." value="${Array.isArray(cond.value) ? cond.value.join(',') : cond.value}">
      `;

      row.querySelector('[data-role="field"]').addEventListener('change', e => {
        state.filters[idx].field = e.target.value;
        renderFilterRows();
      });
      row.querySelector('[data-role="op"]').addEventListener('change', e => {
        state.filters[idx].op = e.target.value;
      });
      row.querySelector('[data-role="value"]').addEventListener('input', e => {
        const v = e.target.value;
        state.filters[idx].value = state.filters[idx].op === 'in' ? v.split(',').map(s => s.trim()) : v;
      });
      row.querySelector('.filter-del-btn').addEventListener('click', () => {
        state.filters.splice(idx, 1);
        renderFilterRows();
        $('filterLogicRow').style.display = state.filters.length > 1 ? 'flex' : 'none';
        if (state.filters.length === 0) {
          $('filterActions').style.display = 'none';
          resetFilter();
        }
      });

      container.appendChild(row);
    });

    $('filterLogicRow').style.display = state.filters.length > 1 ? 'flex' : 'none';
    $('filterActions').style.display = state.filters.length > 0 ? 'flex' : 'none';
  }

  function applyFilters() {
    if (!state.rawData) return;

    const logic = document.querySelector('input[name="filterLogic"]:checked')?.value || 'AND';
    state.filterLogic = logic;

    // 将字符串value转为正确类型用于数值比较
    const conditions = state.filters.map(f => {
      const fi = state.rawData.fieldInfos[f.field];
      let val = f.value;
      if (fi && fi.type === 'number' && f.op !== 'in') {
        val = parseFloat(f.value);
      }
      return { ...f, value: val };
    });

    state.filteredRows = FilterEngine.applyFilters(state.rawData.rows, conditions, logic);
    state.currentPage = 1;
    renderDataTable();

    const total = state.rawData.totalRows;
    const filtered = state.filteredRows.length;
    const hint = $('filterResultHint');
    hint.textContent = `筛选结果：${filtered} / ${total} 行（${((filtered/total)*100).toFixed(1)}%）`;
    hint.style.color = filtered < total * 0.5 ? 'var(--warning)' : 'var(--success)';

    toast(`筛选完成，${filtered} 行符合条件`, 'success', 2000);
  }

  function resetFilter() {
    if (!state.rawData) return;
    state.filteredRows = [...state.rawData.rows];
    state.currentPage = 1;
    renderDataTable();
    $('filterResultHint').textContent = '';
  }

  // 渲染图表配置栏的字段选择器
  function renderChartConfigBar() {
    if (!state.rawData) return;

    const fields = state.selectedFields.length > 0 ? state.selectedFields : state.rawData.fields;
    const xSel = $('selectXField');
    xSel.innerHTML = fields.map(f => `<option value="${f}" ${f === state.xField ? 'selected' : ''}>${f}</option>`).join('');

    // Y轴字段多选标签
    const yPicker = $('yFieldsPicker');
    const numFields = fields.filter(f => state.rawData.fieldInfos[f].type === 'number');
    const textFields = fields.filter(f => state.rawData.fieldInfos[f].type !== 'number');
    // 散点图两个轴都需要数值，雷达图用数值，饼图Y只需一个数值
    const yAvailFields = numFields.length > 0 ? numFields : fields;

    yPicker.innerHTML = '';
    yAvailFields.forEach(f => {
      const tag = document.createElement('div');
      tag.className = 'y-field-tag' + (state.yFields.includes(f) ? ' selected' : '');
      tag.textContent = f;
      tag.dataset.field = f;
      tag.addEventListener('click', () => {
        const idx = state.yFields.indexOf(f);
        if (idx >= 0) {
          if (state.yFields.length <= 1) { toast('至少选择一个Y轴字段', 'warning'); return; }
          state.yFields.splice(idx, 1);
          tag.classList.remove('selected');
        } else {
          state.yFields.push(f);
          tag.classList.add('selected');
        }
      });
      yPicker.appendChild(tag);
    });

    if (state.yFields.length === 0 && yAvailFields.length > 0) {
      state.yFields = [yAvailFields[0]];
      yPicker.querySelector('.y-field-tag')?.classList.add('selected');
    }
  }

  // 渲染数据表格（分页）
  function renderDataTable() {
    const rows = state.filteredRows || [];
    const fields = state.rawData ? state.rawData.fields : [];

    const total = rows.length;
    const pageSize = state.pageSize;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    state.currentPage = Math.min(state.currentPage, totalPages);

    const start = (state.currentPage - 1) * pageSize;
    const pageRows = rows.slice(start, start + pageSize);

    const thead = $('dataTableHead');
    const tbody = $('dataTableBody');

    thead.innerHTML = '<tr>' + fields.map(f => `<th>${f}</th>`).join('') + '</tr>';
    tbody.innerHTML = pageRows.map(row =>
      '<tr>' + fields.map(f => {
        const v = row[f];
        return `<td title="${v ?? ''}">${v ?? ''}</td>`;
      }).join('') + '</tr>'
    ).join('');

    $('previewRowCount').textContent = `${total.toLocaleString()} 行`;
    $('pageInfo').textContent = `${state.currentPage} / ${totalPages}`;
  }

  // 触发图表渲染
  function renderMainChart() {
    if (!state.rawData) { toast('请先导入数据', 'warning'); return; }

    const xField = $('selectXField').value;
    const yFields = state.yFields;
    const title = $('chartTitleInput').value.trim() || `${xField} 分析`;
    const type = state.chartType;
    const theme = state.colorTheme;

    if (!xField) { toast('请选择X轴字段', 'warning'); return; }
    if (yFields.length === 0 && type !== 'pie') { toast('请选择Y轴字段', 'warning'); return; }

    const rows = state.filteredRows || state.rawData.rows;

    // 数据量超大时截取，避免浏览器卡顿
    const renderRows = rows.length > 2000 ? rows.slice(0, 2000) : rows;
    if (rows.length > 2000) {
      toast(`数据量较大（${rows.length}行），展示前2000行`, 'warning', 3000);
    }

    try {
      ChartRenderer.render('mainChart', type, renderRows, xField, yFields, title, theme);
      $('chartWrapper').style.display = 'flex';
      $('emptyState').style.display = 'none';
      $('chartTitleDisplay').textContent = title;
      $('chartDataInfo').textContent = `${renderRows.length} 条数据 · ${yFields.join('、')}`;

      state.xField = xField;
      state.chartTitle = title;
    } catch (err) {
      toast('图表生成失败：' + err.message, 'error');
    }
  }

  // 实验记录视图刷新
  function refreshExperimentsView() {
    const list = ExperimentManager.loadAll();
    const container = $('expCardsList');
    const empty = $('experimentsEmpty');

    container.innerHTML = '';

    if (list.length === 0) {
      empty.style.display = 'flex';
      return;
    }

    empty.style.display = 'none';

    list.forEach(exp => {
      const card = document.createElement('div');
      card.className = 'exp-card';

      const date = new Date(exp.createdAt).toLocaleString('zh-CN', {
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit'
      });

      const chartTypeMap = {
        bar: '柱状图', line: '折线图', scatter: '散点图',
        pie: '饼图', area: '面积图', radar: '雷达图'
      };
      const chartLabel = chartTypeMap[exp.chartType] || exp.chartType || '图表';
      const filterCount = exp.filters ? exp.filters.length : 0;
      const rowCount = exp.filteredRowCount || 0;

      card.innerHTML = `
        <div class="exp-card-header">
          <div class="exp-card-name">${exp.name}</div>
          <div class="exp-card-actions">
            <button class="icon-btn" data-action="load" data-id="${exp.id}" title="加载实验">
              <svg viewBox="0 0 12 12" fill="none"><path d="M2 6h8M6 3l3 3-3 3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </button>
            <button class="icon-btn danger" data-action="delete" data-id="${exp.id}" title="删除">
              <svg viewBox="0 0 12 12" fill="none"><path d="M2 2l8 8M10 2L2 10" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>
            </button>
          </div>
        </div>
        <div class="exp-card-meta">${date}</div>
        <div class="exp-card-tags">
          <span class="exp-tag tag-chart">${chartLabel}</span>
          ${filterCount > 0 ? `<span class="exp-tag tag-filter">${filterCount} 个筛选</span>` : ''}
          ${rowCount > 0 ? `<span class="exp-tag tag-rows">${rowCount} 行数据</span>` : ''}
        </div>
        ${exp.remark ? `<div class="exp-card-remark" title="${exp.remark}">${exp.remark}</div>` : ''}
        <div class="exp-card-footer">
          <button class="btn-ghost btn-sm" data-action="export-single" data-id="${exp.id}">
            <svg viewBox="0 0 14 14" fill="none"><path d="M7 9V3M4 6l3-3 3 3" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/><path d="M2 11h10" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>
            导出配置
          </button>
          <button class="btn-accent btn-sm" data-action="load" data-id="${exp.id}">加载</button>
        </div>
      `;

      card.querySelectorAll('[data-action]').forEach(btn => {
        btn.addEventListener('click', e => {
          e.stopPropagation();
          const action = btn.dataset.action;
          const id = btn.dataset.id;
          if (action === 'delete') {
            if (confirm('确认删除该实验记录？')) {
              ExperimentManager.deleteExperiment(id);
              toast('已删除', 'info', 1500);
              refreshExperimentsView();
            }
          } else if (action === 'load') {
            loadExperiment(id);
          } else if (action === 'export-single') {
            const json = ExperimentManager.exportToJSON([id]);
            Exporter.exportExperimentConfig(json, `实验_${exp.name}.json`);
          }
        });
      });

      container.appendChild(card);
    });
  }

  // 加载历史实验配置（只恢复图表配置和筛选条件，数据需用户重新导入）
  function loadExperiment(id) {
    const exp = ExperimentManager.getById(id);
    if (!exp) { toast('实验记录不存在', 'error'); return; }

    // 切回工作台
    switchTab('workspace');

    if (!state.rawData) {
      toast('请先导入数据文件，再加载实验配置', 'warning', 4000);
      return;
    }

    // 恢复图表配置
    if (exp.chartType) {
      state.chartType = exp.chartType;
      document.querySelectorAll('.chart-type-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.type === exp.chartType);
      });
    }
    if (exp.xField && state.rawData.fields.includes(exp.xField)) {
      state.xField = exp.xField;
      $('selectXField').value = exp.xField;
    }
    if (exp.yFields && exp.yFields.length > 0) {
      state.yFields = exp.yFields.filter(f => state.rawData.fields.includes(f));
    }
    if (exp.colorTheme) {
      state.colorTheme = exp.colorTheme;
      document.querySelectorAll('.theme-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.theme === exp.colorTheme);
      });
    }
    if (exp.chartTitle) {
      state.chartTitle = exp.chartTitle;
      $('chartTitleInput').value = exp.chartTitle;
    }

    // 恢复筛选条件
    if (exp.filters && exp.filters.length > 0) {
      state.filters = JSON.parse(JSON.stringify(exp.filters));
      renderFilterRows();
      applyFilters();
    } else {
      state.filters = [];
      resetFilter();
    }

    renderChartConfigBar();
    renderMainChart();
    toast(`已加载实验：${exp.name}`, 'success');
  }

  // 对比分析视图的实验选择器刷新
  function refreshCompareSelectors() {
    const list = ExperimentManager.loadAll();
    const optsHtml = '<option value="">-- 选择实验 --</option>' +
      list.map(e => `<option value="${e.id}">${e.name}</option>`).join('');
    $('compareSelectA').innerHTML = optsHtml;
    $('compareSelectB').innerHTML = optsHtml;
  }

  // 渲染对比图表
  function renderCompareChart(slot, expId) {
    const emptyEl = $(`compareEmpty${slot}`);
    if (!expId) {
      emptyEl.style.display = 'flex';
      ChartRenderer.destroyChart(`compareChart${slot}`);
      $(`compareStat${slot}`).innerHTML = '';
      return;
    }

    const exp = ExperimentManager.getById(expId);
    if (!exp) { toast('实验不存在', 'error'); return; }

    if (!exp.sampleData || exp.sampleData.length === 0) {
      toast('该实验无内嵌数据，无法对比展示', 'warning');
      return;
    }

    emptyEl.style.display = 'none';
    const rows = exp.sampleData;
    const yFields = exp.yFields && exp.yFields.length > 0 ? exp.yFields : (exp.xField ? [exp.xField] : []);

    if (rows.length > 0 && exp.xField && yFields.length > 0) {
      ChartRenderer.render(`compareChart${slot}`, exp.chartType || 'bar',
        rows, exp.xField, yFields, exp.name, exp.colorTheme || 'default');
    }

    // 展示实验统计摘要
    const stat = $(`compareStat${slot}`);
    stat.innerHTML = '';
    const items = [
      { key: '图表类型', val: exp.chartType || '-' },
      { key: '数据行数', val: exp.filteredRowCount ? exp.filteredRowCount + ' 行' : '-' },
      { key: '筛选条件', val: exp.filters ? exp.filters.length + ' 个' : '无' },
      { key: '保存时间', val: new Date(exp.createdAt).toLocaleDateString('zh-CN') }
    ];
    items.forEach(item => {
      const d = document.createElement('div');
      d.className = 'compare-stat-item';
      d.innerHTML = `<div class="compare-stat-key">${item.key}</div><div class="compare-stat-val">${item.val}</div>`;
      stat.appendChild(d);
    });
  }

  // 保存当前实验
  function saveCurrentExperiment() {
    if (!state.rawData) { toast('请先导入数据', 'warning'); return; }
    $('modalSaveExp').style.display = 'flex';
    $('expNameInput').value = '';
    $('expRemarkInput').value = '';
    setTimeout(() => $('expNameInput').focus(), 100);
  }

  function confirmSave() {
    const name = $('expNameInput').value.trim();
    if (!name) { toast('请输入实验名称', 'warning'); return; }

    // 保存部分数据作为对比视图的预览，最多500行，防止localStorage爆满
    const sampleRows = (state.filteredRows || []).slice(0, 500);

    const config = {
      name,
      remark: $('expRemarkInput').value.trim(),
      chartType: state.chartType,
      xField: state.xField,
      yFields: [...state.yFields],
      colorTheme: state.colorTheme,
      chartTitle: state.chartTitle,
      filters: JSON.parse(JSON.stringify(state.filters)),
      filterLogic: state.filterLogic,
      filteredRowCount: state.filteredRows ? state.filteredRows.length : 0,
      sampleData: sampleRows
    };

    const result = ExperimentManager.saveExperiment(config);
    if (result) {
      $('modalSaveExp').style.display = 'none';
      toast(`实验"${name}"已保存`, 'success');
      updateDashboard();
    } else {
      toast('保存失败，存储空间可能不足', 'error');
    }
  }

  // 更新总览面板数据
  function updateDashboard() {
    if (!$('dashTotalExps')) return;
    const exps = ExperimentManager.loadAll();
    $('dashTotalExps').innerHTML = `${exps.length} <span class="dash-unit">项</span>`;
    
    // 假设这些指标可以基于当前状态统计
    const currentRows = state.rawData ? state.rawData.totalRows : 0;
    $('dashTotalRows').innerHTML = `${currentRows} <span class="dash-unit">条</span>`;
    
    // 从session中读取累计文件数和生成图表数（如果不存在则初始化）
    let filesCount = parseInt(sessionStorage.getItem('tianze_files_count') || '0');
    if (state.rawData && !state._fileCounted) {
      filesCount++;
      sessionStorage.setItem('tianze_files_count', filesCount);
      state._fileCounted = true; // 防止重复计数
    }
    $('dashTotalFiles').innerHTML = `${filesCount} <span class="dash-unit">个</span>`;
    
    let chartsCount = parseInt(sessionStorage.getItem('tianze_charts_count') || '0');
    $('dashTotalCharts').innerHTML = `${chartsCount} <span class="dash-unit">次</span>`;
  }

  // 事件绑定入口
  function bindEvents() {
    // Tab切换
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // 文件上传
    const uploadArea = $('uploadArea');
    const fileInput = $('fileInput');

    uploadArea.addEventListener('click', e => {
      if (!e.target.closest('#btnSelectFile')) fileInput.click();
    });
    $('btnSelectFile').addEventListener('click', e => {
      e.stopPropagation();
      fileInput.click();
    });

    fileInput.addEventListener('change', e => {
      if (e.target.files[0]) handleFileSelect(e.target.files[0]);
      e.target.value = '';
    });

    // 拖拽上传
    uploadArea.addEventListener('dragover', e => {
      e.preventDefault();
      uploadArea.classList.add('drag-over');
    });
    uploadArea.addEventListener('dragleave', () => uploadArea.classList.remove('drag-over'));
    uploadArea.addEventListener('drop', e => {
      e.preventDefault();
      uploadArea.classList.remove('drag-over');
      const file = e.dataTransfer.files[0];
      if (file) handleFileSelect(file);
    });

    // 图表类型选择
    document.querySelectorAll('.chart-type-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.chart-type-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        state.chartType = btn.dataset.type;
        // 散点图和雷达图不需要X轴标签字段做普通坐标轴，Y轴多选逻辑也不同
        const isSpecial = ['scatter', 'radar', 'pie'].includes(state.chartType);
        $('yFieldGroup').style.display = state.chartType === 'radar' ? 'none' : 'flex';
      });
    });

    // 配色方案
    document.querySelectorAll('.theme-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.theme-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        state.colorTheme = btn.dataset.theme;
      });
    });

    // X轴字段变化
    $('selectXField').addEventListener('change', e => { state.xField = e.target.value; });

    // 生成图表
    $('btnRenderChart').addEventListener('click', () => {
      renderMainChart();
      let chartsCount = parseInt(sessionStorage.getItem('tianze_charts_count') || '0');
      chartsCount++;
      sessionStorage.setItem('tianze_charts_count', chartsCount);
      updateDashboard();
    });

    // 导出图表
    $('btnExportChart').addEventListener('click', () => {
      const ok = Exporter.exportChartImage('mainChart', `图表_${state.chartTitle || '导出'}.png`);
      if (!ok) toast('请先生成图表', 'warning');
      else toast('图表已导出', 'success', 2000);
    });

    // 导出CSV
    $('btnExportCSV').addEventListener('click', () => {
      if (!state.filteredRows || state.filteredRows.length === 0) { toast('无数据可导出', 'warning'); return; }
      const ok = Exporter.exportCSV(state.filteredRows, state.rawData.fields, `数据导出_${Date.now()}.csv`);
      if (ok) toast('CSV已导出', 'success', 2000);
    });

    // 分页
    $('btnPrevPage').addEventListener('click', () => {
      if (state.currentPage > 1) { state.currentPage--; renderDataTable(); }
    });
    $('btnNextPage').addEventListener('click', () => {
      const rows = state.filteredRows || [];
      const total = Math.ceil(rows.length / state.pageSize);
      if (state.currentPage < total) { state.currentPage++; renderDataTable(); }
    });

    // 添加筛选条件
    $('btnAddFilter').addEventListener('click', () => {
      const defaultField = state.rawData ? state.rawData.fields[0] : '';
      const fi = state.rawData && defaultField ? state.rawData.fieldInfos[defaultField] : null;
      const defaultOp = fi && fi.type === 'number' ? '>' : '=';
      state.filters.push({ field: defaultField, op: defaultOp, value: '' });
      renderFilterRows();
    });

    // 应用筛选
    $('btnApplyFilter').addEventListener('click', applyFilters);

    // 清除筛选
    $('btnClearFilter').addEventListener('click', () => {
      state.filters = [];
      renderFilterRows();
      resetFilter();
      $('filterActions').style.display = 'none';
      $('filterResultHint').textContent = '';
    });

    // 筛选逻辑切换
    document.querySelectorAll('input[name="filterLogic"]').forEach(radio => {
      radio.addEventListener('change', () => { state.filterLogic = radio.value; });
    });

    // 保存实验
    $('btnSaveExperiment').addEventListener('click', saveCurrentExperiment);
    $('modalSaveClose').addEventListener('click', () => { $('modalSaveExp').style.display = 'none'; });
    $('btnCancelSave').addEventListener('click', () => { $('modalSaveExp').style.display = 'none'; });
    $('btnConfirmSave').addEventListener('click', confirmSave);

    // 回车确认保存
    $('expNameInput').addEventListener('keydown', e => { if (e.key === 'Enter') confirmSave(); });

    // 点击遮罩关闭弹框
    $('modalSaveExp').addEventListener('click', e => {
      if (e.target === $('modalSaveExp')) $('modalSaveExp').style.display = 'none';
    });

    // 清除全部数据
    $('btnClearAll').addEventListener('click', () => {
      if (!state.rawData) return;
      if (!confirm('确认清除当前数据？未保存的实验将丢失。')) return;

      state.rawData = null;
      state.filteredRows = null;
      state.selectedFields = [];
      state.filters = [];
      state.yFields = [];

      $('fieldsSection').style.display = 'none';
      $('filterSection').style.display = 'none';
      $('chartConfigBar').style.display = 'none';
      $('dataPreviewArea').style.display = 'none';
      $('chartWrapper').style.display = 'none';
      $('emptyState').style.display = 'flex';

      ChartRenderer.destroyChart('mainChart');
      toast('已清除数据', 'info', 2000);
    });

    // 实验记录页：导出/导入配置
    $('btnExportExpConfig').addEventListener('click', () => {
      const list = ExperimentManager.loadAll();
      if (list.length === 0) { toast('暂无实验记录', 'warning'); return; }
      const json = ExperimentManager.exportToJSON();
      Exporter.exportExperimentConfig(json, `天择实验配置_${new Date().toLocaleDateString('zh-CN')}.json`);
      toast('实验配置已导出', 'success', 2000);
    });

    $('btnImportExpConfig').addEventListener('click', () => $('importConfigInput').click());
    $('importConfigInput').addEventListener('change', e => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = ev => {
        const result = ExperimentManager.importFromJSON(ev.target.result);
        if (result.ok) {
          toast(`导入成功，新增 ${result.added} 条记录`, 'success');
          refreshExperimentsView();
        } else {
          toast('导入失败：' + result.msg, 'error');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    // 对比分析选择器
    $('compareSelectA').addEventListener('change', e => renderCompareChart('A', e.target.value));
    $('compareSelectB').addEventListener('change', e => renderCompareChart('B', e.target.value));

    // 总览前往工作台
    const btnGoWorkspace = $('btnGoWorkspace');
    if (btnGoWorkspace) {
      btnGoWorkspace.addEventListener('click', () => switchTab('workspace'));
    }

    // 退出登录
    const btnLogout = $('btnLogout');
    if (btnLogout) {
      btnLogout.addEventListener('click', () => {
        sessionStorage.removeItem('tianze_logged_in');
        sessionStorage.removeItem('tianze_username');
        window.location.href = 'login.html';
      });
    }
  }

  // 初始化
  function init() {
    // 登录验证
    if (sessionStorage.getItem('tianze_logged_in') !== 'true') {
      window.location.href = 'login.html';
      return;
    }
    
    const username = sessionStorage.getItem('tianze_username') || 'Admin';
    const userNameDisplay = $('userNameDisplay');
    if (userNameDisplay) userNameDisplay.textContent = username;

    bindEvents();
    // 初始时如有实验记录，预热对比选择器（不自动切换tab）
    refreshCompareSelectors();
    updateDashboard();

    // 自动加载演示数据
    if (!state.rawData) {
      autoLoadDemoData();
    }
  }

  function autoLoadDemoData() {
    // 静默加载环境监测数据，让界面不仅是0
    fetch('data/环境监测数据.csv')
      .then(res => res.text())
      .then(csvText => {
        DataParser.parseCSV(csvText,
          data => {
            state.rawData = data;
            state.filteredRows = [...data.rows];
            state.selectedFields = [...data.fields];
            state.filters = [];
            state.currentPage = 1;
            state.xField = data.fields[0] || '';
            state.yFields = data.fields.filter(f => data.fieldInfos[f].type === 'number').slice(0, 2);
            
            renderFieldsPanel();
            renderFilterPanel();
            renderChartConfigBar();
            renderDataTable();
            $('dataPreviewArea').style.display = 'flex';
            $('fieldsSection').style.display = 'block';
            $('filterSection').style.display = 'block';
            $('chartConfigBar').style.display = 'flex';
            $('emptyState').style.display = 'none';

            updateDashboard();
          },
          err => console.log('Demo data parsing error', err)
        );
      })
      .catch(err => console.log('Failed to fetch demo data', err));
  }

  document.addEventListener('DOMContentLoaded', init);

})();
