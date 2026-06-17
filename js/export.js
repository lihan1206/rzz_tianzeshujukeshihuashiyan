// 数据导出：CSV下载和图表图片下载

const Exporter = (() => {

  // 触发浏览器下载，通过临时a标签的click事件
  function triggerDownload(url, filename) {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    // 对象URL需要及时释放，否则内存泄漏
    if (url.startsWith('blob:')) {
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    }
  }

  // 将数据行数组导出为CSV文件
  function exportCSV(rows, fields, filename) {
    if (!rows || rows.length === 0) return false;

    const cols = fields || Object.keys(rows[0]);

    // 手动拼接CSV而不用PapaParse的unparse，保证对特殊字符的处理方式可控
    const escapeCell = v => {
      const str = v === null || v === undefined ? '' : String(v);
      // 包含逗号、引号或换行时需要用引号包裹
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return '"' + str.replace(/"/g, '""') + '"';
      }
      return str;
    };

    const headerRow = cols.map(escapeCell).join(',');
    const dataRows = rows.map(row => cols.map(c => escapeCell(row[c])).join(','));
    const csvContent = [headerRow, ...dataRows].join('\r\n');

    // 加BOM让Excel能正确识别中文
    const bom = '\uFEFF';
    const blob = new Blob([bom + csvContent], { type: 'text/csv;charset=utf-8' });
    triggerDownload(URL.createObjectURL(blob), filename || 'export.csv');
    return true;
  }

  // 导出图表PNG图片
  function exportChartImage(canvasId, filename) {
    const dataUrl = ChartRenderer.exportAsImage(canvasId);
    if (!dataUrl) return false;
    triggerDownload(dataUrl, filename || 'chart.png');
    return true;
  }

  // 导出实验配置为JSON
  function exportExperimentConfig(jsonStr, filename) {
    const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
    triggerDownload(URL.createObjectURL(blob), filename || 'experiments.json');
  }

  return { exportCSV, exportChartImage, exportExperimentConfig };
})();
