const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { formatPrice, formatDate } = require('./format');

const PORT = process.env.PORT || 3000;
const items = () => JSON.parse(fs.readFileSync(path.join(__dirname, '../data/items.json'), 'utf8'));

const server = http.createServer((req, res) => {
  if (req.url === '/api/items') {
    const rows = items().map((i) => ({ ...i, priceText: formatPrice(i.price), updatedText: formatDate(i.updatedAt) }));
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify(rows));
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(fs.readFileSync(path.join(__dirname, '../public/index.html')));
});

if (require.main === module) server.listen(PORT, () => console.log(`http://localhost:${PORT}`));
module.exports = server;
