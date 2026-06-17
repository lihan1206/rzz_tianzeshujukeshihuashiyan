// 数据解析与字段分析核心逻辑

const DataParser = (() => {

  // 判断某一列数据是否属于数值型
  // 允许少量非数值（缺失/噪声），但主体需是数字
  function detectFieldType(values) {
    const nonEmpty = values.filter(v => v !== null && v !== undefined && String(v).trim() !== '');
    if (nonEmpty.length === 0) return 'text';

    const numericCount = nonEmpty.filter(v => !isNaN(parseFloat(v)) && isFinite(v)).length;
    const ratio = numericCount / nonEmpty.length;

    if (ratio >= 0.85) return 'number';

    // 日期型简单检测：ISO格式或常见中文日期格式
    const datePatterns = [
      /^\d{4}-\d{2}-\d{2}/,
      /^\d{4}\/\d{2}\/\d{2}/,
      /^\d{4}年\d{1,2}月/
    ];
    const dateCount = nonEmpty.filter(v =>
      datePatterns.some(pat => pat.test(String(v).trim()))
    ).length;
    if (dateCount / nonEmpty.length >= 0.8) return 'date';

    return 'text';
  }

  // 对数值型字段计算统计摘要，用于智能推荐时生成筛选建议
  function computeNumericStats(values) {
    const nums = values
      .map(v => parseFloat(v))
      .filter(v => !isNaN(v));

    if (nums.length === 0) return null;

    const sorted = [...nums].sort((a, b) => a - b);
    const sum = nums.reduce((s, v) => s + v, 0);
    const mean = sum / nums.length;
    const mid = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 === 0
      ? (sorted[mid - 1] + sorted[mid]) / 2
      : sorted[mid];

    const variance = nums.reduce((s, v) => s + Math.pow(v - mean, 2), 0) / nums.length;
    const std = Math.sqrt(variance);

    return {
      min: sorted[0],
      max: sorted[sorted.length - 1],
      mean: parseFloat(mean.toFixed(4)),
      median: parseFloat(median.toFixed(4)),
      std: parseFloat(std.toFixed(4)),
      count: nums.length
    };
  }

  // 对文本型字段统计频次分布
  function computeTextFrequency(values) {
    const freq = {};
    values.forEach(v => {
      const s = String(v).trim();
      if (s) freq[s] = (freq[s] || 0) + 1;
    });
    return Object.entries(freq)
      .sort((a, b) => b[1] - a[1])
      .map(([value, count]) => ({ value, count }));
  }

  // 解析CSV文件，返回结构化数据
  function parseCSV(file, onComplete, onError) {
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      dynamicTyping: false,
      complete(results) {
        if (!results.data || results.data.length === 0) {
          onError('文件内容为空或格式不正确');
          return;
        }

        const rawRows = results.data;
        const fields = results.meta.fields || [];
        const fieldInfos = {};

        fields.forEach(fname => {
          const colValues = rawRows.map(row => row[fname]);
          const type = detectFieldType(colValues);

          fieldInfos[fname] = {
            name: fname,
            type,
            stats: type === 'number' ? computeNumericStats(colValues) : null,
            frequency: type === 'text' ? computeTextFrequency(colValues) : null,
            missingCount: colValues.filter(v => v === null || v === undefined || String(v).trim() === '').length
          };
        });

        onComplete({
          rows: rawRows,
          fields,
          fieldInfos,
          totalRows: rawRows.length
        });
      },
      error(err) {
        onError('CSV解析失败：' + err.message);
      }
    });
  }

  // 格式化数字显示，避免过长小数
  function formatNum(val) {
    const n = parseFloat(val);
    if (isNaN(n)) return val;
    return Number.isInteger(n) ? n.toString() : n.toFixed(3).replace(/\.?0+$/, '');
  }

  return { parseCSV, computeNumericStats, computeTextFrequency, detectFieldType, formatNum };
})();
