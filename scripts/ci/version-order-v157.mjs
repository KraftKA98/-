// ГИММИ 157 (CL2-FIX-01): node version-order-v157.mjs <на сайте> <новая> — код 0, если новая версия не меньше.
const p = v => String(v).split('.').map(n => parseInt(n, 10) || 0);
const [a, b] = [p(process.argv[2]), p(process.argv[3])];
for (let i = 0; i < Math.max(a.length, b.length); i++) {
  const x = a[i] || 0, y = b[i] || 0;
  if (y > x) process.exit(0);
  if (y < x) process.exit(1);
}
process.exit(0);
