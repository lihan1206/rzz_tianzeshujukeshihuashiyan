// 天择筛选引擎：智能推荐 + 手动条件组合筛选

const FilterEngine = (() => {

  // 根据字段类型和统计信息生成推荐筛选策略
  // 推荐规则反映了数据探索中最常用的方向，不是通用过滤，而是有倾向性的探索
  function generateRecommendations(fieldInfos) {
    const recs = [];

    Object.values(fieldInfos).forEach(fi => {
      if (fi.type === 'number' && fi.stats) {
        const { mean, std, min, max, count } = fi.stats;
        const name = fi.name;

        recs.push({
          label: `${name} > 均值（${DataParser.formatNum(mean)}）`,
          field: name,
          op: '>',
          value: mean,
          desc: '筛选高于平均水平的记录'
        });

        // 只有标准差有意义时才推荐异常值筛选
        if (std > 0 && (max - min) / (std + 0.0001) > 3) {
          const upperBound = parseFloat((mean + 2 * std).toFixed(4));
          recs.push({
            label: `${name} 超出2σ上界（${DataParser.formatNum(upperBound)}）`,
            field: name,
            op: '>',
            value: upperBound,
            desc: '可能存在异常偏高的样本'
          });
        }

        const p75 = parseFloat((mean + 0.5 * std).toFixed(4));
        recs.push({
          label: `${name} 前25%高值（> ${DataParser.formatNum(p75)}）`,
          field: name,
          op: '>',
          value: p75,
          desc: '保留高值区间数据'
        });
      }

      if (fi.type === 'text' && fi.frequency && fi.frequency.length > 0) {
        // 取出现频次最高的前5个类别
        const top5 = fi.frequency.slice(0, 5).map(f => f.value);
        recs.push({
          label: `${fi.name} 频次最高前5项`,
          field: fi.name,
          op: 'in',
          value: top5,
          desc: '保留最主要的类别分布'
        });

        if (fi.frequency.length > 1) {
          const topVal = fi.frequency[0].value;
          recs.push({
            label: `${fi.name} = "${topVal}"（最高频）`,
            field: fi.name,
            op: '=',
            value: topVal,
            desc: '聚焦最主要类别'
          });
        }
      }
    });

    // 最多返回8条，避免推荐列表过长
    return recs.slice(0, 8);
  }

  // 单条件判断：对某行数据判断是否满足一个筛选条件
  function testCondition(row, condition) {
    const rawVal = row[condition.field];
    const op = condition.op;

    if (rawVal === null || rawVal === undefined || String(rawVal).trim() === '') {
      return false;
    }

    if (op === 'in') {
      return condition.value.includes(String(rawVal).trim());
    }

    if (op === 'contains') {
      return String(rawVal).toLowerCase().includes(String(condition.value).toLowerCase());
    }

    if (op === '!=' || op === '<>' ) {
      const numRaw = parseFloat(rawVal);
      const numVal = parseFloat(condition.value);
      if (!isNaN(numRaw) && !isNaN(numVal)) return numRaw !== numVal;
      return String(rawVal).trim() !== String(condition.value).trim();
    }

    if (op === '=') {
      const numRaw = parseFloat(rawVal);
      const numVal = parseFloat(condition.value);
      if (!isNaN(numRaw) && !isNaN(numVal)) return numRaw === numVal;
      return String(rawVal).trim() === String(condition.value).trim();
    }

    // 数值比较运算符
    const numRaw = parseFloat(rawVal);
    const numVal = parseFloat(condition.value);
    if (isNaN(numRaw) || isNaN(numVal)) return false;

    switch (op) {
      case '>': return numRaw > numVal;
      case '<': return numRaw < numVal;
      case '>=': return numRaw >= numVal;
      case '<=': return numRaw <= numVal;
      default: return false;
    }
  }

  // 对整个数据集应用筛选条件
  function applyFilters(rows, conditions, logic) {
    if (!conditions || conditions.length === 0) return rows;

    // 过滤掉不完整的条件（字段或值为空的跳过）
    const validConds = conditions.filter(c =>
      c.field && c.op && (c.value !== undefined && c.value !== '')
    );
    if (validConds.length === 0) return rows;

    return rows.filter(row => {
      if (logic === 'OR') {
        return validConds.some(c => testCondition(row, c));
      }
      // 默认AND逻辑
      return validConds.every(c => testCondition(row, c));
    });
  }

  return { generateRecommendations, applyFilters, testCondition };
})();
