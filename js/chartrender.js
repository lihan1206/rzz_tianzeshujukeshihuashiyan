// 图表渲染模块：封装Chart.js的配置生成与实例管理

const ChartRenderer = (() => {

  // 各配色方案的颜色组
  const colorThemes = {
    default: [
      'rgba(124,77,255,0.85)', 'rgba(79,195,247,0.85)', 'rgba(0,200,150,0.85)',
      'rgba(245,166,35,0.85)', 'rgba(255,82,82,0.85)', 'rgba(174,214,241,0.85)',
      'rgba(187,143,206,0.85)', 'rgba(93,173,226,0.85)'
    ],
    warm: [
      'rgba(255,107,107,0.85)', 'rgba(255,217,61,0.85)', 'rgba(255,165,0,0.85)',
      'rgba(255,99,71,0.85)', 'rgba(220,120,60,0.85)', 'rgba(255,182,72,0.85)'
    ],
    nature: [
      'rgba(0,200,83,0.85)', 'rgba(105,240,174,0.85)', 'rgba(0,230,118,0.85)',
      'rgba(100,221,23,0.85)', 'rgba(118,255,3,0.85)', 'rgba(178,255,89,0.85)'
    ],
    ocean: [
      'rgba(13,71,161,0.85)', 'rgba(41,182,246,0.85)', 'rgba(0,188,212,0.85)',
      'rgba(0,151,167,0.85)', 'rgba(100,181,246,0.85)', 'rgba(79,195,247,0.85)'
    ]
  };

  // Chart.js全局默认配置，暗色风格
  Chart.defaults.color = '#8892a4';
  Chart.defaults.font.family = "'Inter','PingFang SC','Microsoft YaHei',sans-serif";
  Chart.defaults.font.size = 12;

  let activeInstances = {};

  function destroyChart(canvasId) {
    if (activeInstances[canvasId]) {
      activeInstances[canvasId].destroy();
      delete activeInstances[canvasId];
    }
  }

  // 从数据行中提取字段值数组
  function extractFieldValues(rows, fieldName, asNumeric) {
    return rows.map(row => {
      const v = row[fieldName];
      if (asNumeric) {
        const n = parseFloat(v);
        return isNaN(n) ? null : n;
      }
      return v !== undefined && v !== null ? String(v) : '';
    });
  }

  // 散点图需要将x/y合并为坐标对
  function buildScatterDatasets(rows, xField, yFields, colors) {
    return yFields.map((yf, i) => ({
      label: yf,
      data: rows.map(row => ({
        x: parseFloat(row[xField]) || 0,
        y: parseFloat(row[yf]) || 0
      })),
      backgroundColor: colors[i % colors.length],
      pointRadius: 5,
      pointHoverRadius: 7
    }));
  }

  // 雷达图需要按类别聚合均值
  function buildRadarDatasets(rows, xField, yFields, colors) {
    // 取各Y字段在所有行的均值作为雷达图的各轴数值
    // 如果X字段也是数值，就把它当成一个系列的label
    const labels = yFields;
    const means = yFields.map(yf => {
      const vals = rows.map(r => parseFloat(r[yf])).filter(v => !isNaN(v));
      if (vals.length === 0) return 0;
      return parseFloat((vals.reduce((s, v) => s + v, 0) / vals.length).toFixed(3));
    });

    return [{
      label: '均值分布',
      data: means,
      backgroundColor: 'rgba(124,77,255,0.15)',
      borderColor: 'rgba(124,77,255,0.8)',
      pointBackgroundColor: colors,
      pointRadius: 5
    }];
  }

  // 构建通用图表配置
  function buildChartConfig(type, rows, xField, yFields, title, colorTheme) {
    const colors = colorThemes[colorTheme] || colorThemes.default;
    const xLabels = extractFieldValues(rows, xField, false);

    // 折线图和面积图共享逻辑，面积图额外填充
    const isArea = type === 'area';
    const effectiveType = isArea ? 'line' : type;

    if (type === 'scatter') {
      return {
        type: 'scatter',
        data: { datasets: buildScatterDatasets(rows, xField, yFields, colors) },
        options: buildBaseOptions(title, false)
      };
    }

    if (type === 'radar') {
      return {
        type: 'radar',
        data: {
          labels: yFields,
          datasets: buildRadarDatasets(rows, xField, yFields, colors)
        },
        options: {
          ...buildBaseOptions(title, false),
          scales: {
            r: {
              angleLines: { color: 'rgba(255,255,255,0.1)' },
              grid: { color: 'rgba(255,255,255,0.08)' },
              pointLabels: { color: '#8892a4', font: { size: 11 } },
              ticks: { color: '#8892a4', backdropColor: 'transparent', font: { size: 10 } }
            }
          }
        }
      };
    }

    if (type === 'pie') {
      // 饼图按X字段分组，Y字段第一个作为数值
      const yField = yFields[0];
      // 聚合同名X标签的Y值总和
      const aggMap = {};
      rows.forEach(row => {
        const key = String(row[xField] || '').trim();
        const val = parseFloat(row[yField]) || 0;
        aggMap[key] = (aggMap[key] || 0) + val;
      });
      const pieLabels = Object.keys(aggMap);
      const pieData = pieLabels.map(k => aggMap[k]);

      return {
        type: 'doughnut',
        data: {
          labels: pieLabels,
          datasets: [{
            data: pieData,
            backgroundColor: pieLabels.map((_, i) => colors[i % colors.length]),
            borderColor: 'rgba(255,255,255,0.08)',
            borderWidth: 1,
            hoverOffset: 6
          }]
        },
        options: buildBaseOptions(title, false)
      };
    }

    // 柱状图 / 折线图 / 面积图
    const datasets = yFields.map((yf, i) => {
      const color = colors[i % colors.length];
      const ds = {
        label: yf,
        data: extractFieldValues(rows, yf, true),
        backgroundColor: isArea ? color.replace('0.85', '0.25') : color,
        borderColor: isArea ? color.replace('0.85', '0.9') : color,
        borderWidth: effectiveType === 'line' ? 2 : 1,
        tension: effectiveType === 'line' ? 0.35 : 0,
        pointRadius: effectiveType === 'line' ? 3 : 0,
        pointHoverRadius: effectiveType === 'line' ? 5 : 0
      };
      if (isArea) ds.fill = true;
      return ds;
    });

    return {
      type: effectiveType,
      data: { labels: xLabels, datasets },
      options: buildBaseOptions(title, true)
    };
  }

  // 通用坐标轴图表的options基础配置
  function buildBaseOptions(title, hasAxes) {
    const opts = {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 400, easing: 'easeOutQuart' },
      plugins: {
        legend: {
          position: 'top',
          labels: {
            color: '#8892a4',
            usePointStyle: true,
            pointStyleWidth: 8,
            padding: 14,
            font: { size: 12 }
          }
        },
        title: {
          display: !!title,
          text: title || '',
          color: '#e8edf7',
          font: { size: 14, weight: '600' },
          padding: { bottom: 12 }
        },
        tooltip: {
          backgroundColor: 'rgba(17,24,39,0.95)',
          borderColor: 'rgba(255,255,255,0.1)',
          borderWidth: 1,
          titleColor: '#e8edf7',
          bodyColor: '#8892a4',
          padding: 10,
          cornerRadius: 8
        }
      }
    };

    if (hasAxes) {
      opts.scales = {
        x: {
          grid: { color: 'rgba(255,255,255,0.05)' },
          ticks: {
            color: '#8892a4',
            maxRotation: 45,
            maxTicksLimit: 20,
            font: { size: 11 }
          }
        },
        y: {
          grid: { color: 'rgba(255,255,255,0.07)' },
          ticks: { color: '#8892a4', font: { size: 11 } },
          beginAtZero: false
        }
      };
    }

    return opts;
  }

  // 渲染图表到指定canvas
  function render(canvasId, type, rows, xField, yFields, title, colorTheme) {
    destroyChart(canvasId);

    const canvas = document.getElementById(canvasId);
    if (!canvas) return null;

    const config = buildChartConfig(type, rows, xField, yFields, title, colorTheme);
    const chart = new Chart(canvas, config);
    activeInstances[canvasId] = chart;
    return chart;
  }

  // 将图表导出为PNG数据URL
  function exportAsImage(canvasId) {
    const chart = activeInstances[canvasId];
    if (!chart) return null;
    return chart.toBase64Image('image/png', 1);
  }

  return { render, destroyChart, exportAsImage, colorThemes };
})();
