'use strict';
// Field references compile to numeric column lookups. Never execute input as JavaScript.
function formulaRef(name) {
  return '[' + name.replaceAll(']', ']]') + ']';
}
function parseFormula(expression, fields) {
  const source = expression.trim().replace(/^=/, '').trim();
  if (!source) throw Error('请输入公式。');
  if (source.length > 1500) throw Error('公式过长，请拆成多个计算列。');
  const names = fields.map((name, i) => ({name, i})).sort((a, b) => b.name.length - a.name.length);
  const refs = new Set();
  let pos = 0;
  function skip() { while (/\s/.test(source.charAt(pos)) && pos < source.length) pos++; }
  function operator() {
    skip();
    const ch = source.charAt(pos);
    return ({'×':'*', '÷':'/', '（':'(', '）':')', '＋':'+', '－':'-'})[ch] || ch;
  }
  function ref(i) { refs.add(i); return row => number(row[i]); }
  function primary() {
    const ch = operator();
    if (ch === '+' || ch === '-') {
      pos++;
      const child = primary();
      return row => {const n = child(row); return n === null ? null : ch === '-' ? -n : n;};
    }
    if (ch === '(') {
      pos++;
      const child = sum();
      if (operator() !== ')') throw Error('缺少右括号。');
      pos++;
      return child;
    }
    if (ch === '[') {
      const token = /^\[((?:[^\]]|\]\])*)\]/.exec(source.slice(pos));
      if (!token) throw Error('字段引用缺少 ]。');
      const name = token[1].replaceAll(']]', ']');
      const i = fields.indexOf(name);
      if (i < 0) throw Error('无法引用“' + name + '”。请从可用字段中选择。');
      pos += token[0].length;
      return ref(i);
    }
    const field = names.find(f => source.startsWith(f.name, pos));
    if (field) { pos += field.name.length; return ref(field.i); }
    const literal = /^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?%?/i.exec(source.slice(pos));
    if (!literal) throw Error('第 ' + (pos + 1) + ' 个字符处需要字段、数字或括号。');
    pos += literal[0].length;
    const value = number(literal[0]);
    if (value === null) throw Error('数字超出范围。');
    return () => value;
  }
  function combine(left, op, right) {
    return row => {
      const a = left(row), b = right(row);
      if (a === null || b === null || (op === '/' && b === 0)) return null;
      const n = op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b : a / b;
      return Number.isFinite(n) ? n : null;
    };
  }
  function chain(child, ops) {
    let node = child(), op;
    while (ops.includes(op = operator()) && op) {
      pos++;
      node = combine(node, op, child());
    }
    return node;
  }
  function product() {return chain(primary, '*/');}
  function sum() {return chain(product, '+-');}
  const evaluate = sum();
  if (pos !== source.length) throw Error('第 ' + (pos + 1) + ' 个字符处需要运算符。');
  return {evaluate, refs: [...refs]};
}
let baseWidth = 0, formulas = [], editing = -1;

function updateCalculatedRows() {
  headers = headers.slice(0, baseWidth).concat(formulas.map(f => f.name));
  const compiled = formulas.map((f, i) => parseFormula(f.expression, headers.slice(0, baseWidth + i)));
  records = sourceRows.map(n => {
    const row = matrix[n - 1].slice();
    row.length = baseWidth;
    compiled.forEach(f => row.push(f.evaluate(row)));
    return row;
  });
  numeric = numeric.slice(0, baseWidth).concat(formulas.map(() => true));
  dates = dates.slice(0, baseWidth).concat(formulas.map(() => false));
  byId('fieldCount').textContent = '查看当前工作表的 ' + headers.length + ' 个字段';
  byId('fieldNames').textContent = headers.join('、');
  const list = byId('formulaList');
  list.replaceChildren();
  formulas.forEach((f, i) => list.append(button('ƒ ' + f.name, '编辑计算列 ' + f.name, () => openFormula(i))));
}

function refreshFormulaFields() {
  // Numeric field ids remain stable when adding or editing a definition.
  const fields = headers.map((h, i) => [i, h]);
  for (const id of ['x', 'y', 'yRight', 'series', 'filter']) {
    const current = byId(id).value;
    const optional = ['yRight', 'series', 'filter'].includes(id);
    options(id, optional ? [[-1, id === 'yRight' ? '无（单轴）' : '无'], ...fields] : fields, current);
  }
  const selected = new Set(Array.from(byId('match').selectedOptions, o => o.value));
  setFilters(selected);
  changed();
}

function openFormula(index) {
  if (!headers.length) return;
  editing = index;
  const fieldCount = index < 0 ? headers.length : baseWidth + index;
  const def = formulas[index];
  byId('formulaTitle').textContent = def ? '编辑计算列' : '新增计算列';
  byId('formulaName').value = def?.name || '';
  byId('formulaName').readOnly = !!def;
  byId('formulaExpr').value = def?.expression || '';
  options('insertField', [['', '选择字段插入公式…'], ...headers.slice(0, fieldCount).map(h => [formulaRef(h), h])], '');
  previewFormula();
  byId('formulaDialog').showModal();
  byId(def ? 'formulaExpr' : 'formulaName').focus();
}
function previewFormula() {
  const input = byId('formulaExpr');
  const fieldCount = editing < 0 ? headers.length : baseWidth + editing;
  const msg = byId('formulaMessage'), table = byId('formulaPreview');
  table.replaceChildren();
  msg.textContent = '';
  byId('applyFormula').disabled = true;
  if (!input.value.trim()) return;
  try {
    const parsed = parseFormula(input.value, headers.slice(0, fieldCount));
    const name = byId('formulaName').value.trim();
    const head = table.createTHead().insertRow();
    ['原表行号', ...parsed.refs.map(i => headers[i]), name || '计算结果'].forEach(h => head.append(el('th', h)));
    const body = table.createTBody();
    records.slice(0, 5).forEach((row, i) => {
      const tr = body.insertRow();
      [sourceRows[i], ...parsed.refs.map(k => row[k]), parsed.evaluate(row)].forEach(v =>
        tr.append(el('td', present(v) ? label(v) : '—')));
    });
    if (!name) throw Error('请输入列名。');
    if (editing < 0 && headers.includes(name)) throw Error('列名已存在，请换一个名称。');
    byId('applyFormula').disabled = false;
  } catch (e) {msg.textContent = e.message;}
}
function setupFormulaEditor() {
  byId('addFormula').onclick = () => openFormula(-1);
  byId('formulaCancel').onclick = () => byId('formulaDialog').close();
  byId('formulaName').oninput = byId('formulaExpr').oninput = previewFormula;
  byId('insertField').onchange = e => {
    const input = byId('formulaExpr');
    input.setRangeText(e.target.value, input.selectionStart, input.selectionEnd, 'end');
    e.target.value = '';
    input.focus(); previewFormula();
  };
  byId('applyFormula').onclick = () => {
    previewFormula();
    if (byId('applyFormula').disabled) return;
    const def = {name: byId('formulaName').value.trim(), expression: byId('formulaExpr').value.trim()};
    if (editing < 0) formulas.push(def); else formulas[editing] = def;
    updateCalculatedRows();
    byId('formulaDialog').close();
    refreshFormulaFields();
  };
}
