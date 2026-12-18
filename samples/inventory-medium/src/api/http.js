// HTTP の応答とリクエストの本文の共通処理。
const MAX_BODY = 64 * 1024;

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

// 業務のエラー（status を持つ）はその状態コードで、それ以外は 500 で返す。
function sendError(res, err) {
  const status = Number.isInteger(err.status) ? err.status : 500;
  const message = status === 500 ? 'サーバーでエラーが起きました' : err.message;
  if (status === 500) console.error(err);
  sendJson(res, status, { error: message });
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('リクエストが大きすぎます'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      if (text === '') return resolve({});
      try {
        resolve(JSON.parse(text));
      } catch {
        reject(Object.assign(new Error('JSON として読めません'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

module.exports = { sendJson, sendError, readJsonBody };
