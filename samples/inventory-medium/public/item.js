// 品目の詳細の画面。入庫・出庫を登録すると、在庫数を表示し直す。
const id = new URLSearchParams(location.search).get('id');
const message = document.getElementById('message');

function render(item) {
  document.getElementById('title').textContent = item.name;
  document.title = `${item.name} | 在庫管理`;
  for (const dd of document.querySelectorAll('#detail [data-field]')) dd.textContent = item[dd.dataset.field];
}

async function request(url, options) {
  const res = await fetch(url, options);
  const body = await res.json();
  if (!res.ok) throw new Error(body.error || `失敗しました（${res.status}）`);
  return body;
}

async function load() {
  if (!id) throw new Error('品目 ID が指定されていません');
  render(await request(`/api/items/${encodeURIComponent(id)}`));
}

document.getElementById('stock').addEventListener('submit', async (e) => {
  e.preventDefault();
  const action = e.submitter && e.submitter.value;
  const qty = Number(new FormData(e.target).get('qty'));
  try {
    const item = await request(`/api/items/${encodeURIComponent(id)}/${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ qty }),
    });
    render(item);
    message.textContent = `${action === 'receive' ? '入庫' : '出庫'}を登録しました（${qty}）`;
    e.target.reset();
  } catch (err) {
    message.textContent = err.message;
  }
});

load().catch((err) => (message.textContent = err.message));
