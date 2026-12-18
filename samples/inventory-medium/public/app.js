// 在庫一覧の画面。表示は textContent で入れる（docs/conventions.md）。
const LOW = 10;

function cell(tr, text, className) {
  const td = document.createElement('td');
  td.textContent = text;
  if (className) td.className = className;
  tr.appendChild(td);
  return td;
}

async function getJson(url) {
  const res = await fetch(url);
  const body = await res.json();
  if (!res.ok) throw new Error(body.error || `読み込みに失敗しました（${res.status}）`);
  return body;
}

async function loadCategories() {
  const select = document.querySelector('#filter select[name=category]');
  for (const c of await getJson('/api/categories')) {
    const opt = document.createElement('option');
    opt.value = c;
    opt.textContent = c;
    select.appendChild(opt);
  }
}

async function loadItems() {
  const form = new FormData(document.getElementById('filter'));
  const params = new URLSearchParams();
  for (const key of ['q', 'category']) if (form.get(key)) params.set(key, form.get(key));
  const rows = await getJson(`/api/items?${params}`);
  const tbody = document.querySelector('#list tbody');
  tbody.replaceChildren();
  for (const i of rows) {
    const tr = document.createElement('tr');
    if (i.qty === 0) tr.className = 'empty';
    else if (i.qty <= LOW) tr.className = 'low';
    cell(tr, i.id);
    const a = document.createElement('a');
    a.href = `item.html?id=${encodeURIComponent(i.id)}`;
    a.textContent = i.name;
    cell(tr, '').appendChild(a);
    cell(tr, i.category);
    cell(tr, i.qtyText, 'num');
    cell(tr, i.priceText, 'num');
    cell(tr, i.updatedText);
    tbody.appendChild(tr);
  }
  document.getElementById('message').textContent = rows.length ? '' : '該当する品目はありません';
}

async function loadLowStock() {
  const ul = document.getElementById('low-stock');
  ul.replaceChildren();
  for (const i of await getJson(`/api/low-stock?threshold=${LOW}`)) {
    const li = document.createElement('li');
    li.textContent = `${i.id} ${i.name}：${i.qtyText}`;
    ul.appendChild(li);
  }
}

function showError(err) {
  document.getElementById('message').textContent = err.message;
}

document.getElementById('filter').addEventListener('submit', (e) => {
  e.preventDefault();
  loadItems().catch(showError);
});

Promise.all([loadCategories(), loadItems(), loadLowStock()]).catch(showError);
