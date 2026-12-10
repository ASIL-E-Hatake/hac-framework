function formatPrice(yen) {
  return yen + '円';
}

function formatDate(iso) {
  const [y, m, d] = iso.split('-');
  return `${m}/${d}/${y}`;
}

module.exports = { formatPrice, formatDate };
