// Draws the GitHub contributions of the last year as one image: first the plain calendar, then it tilts and grows into 3D.
// The image is only shapes and CSS motion, no script, so GitHub shows it inside a README.
// Needs nothing but Node 18 or newer, no packages. Usage: node skyline.mjs <user> skyline.svg
//            or with saved values for a dry run: node skyline.mjs values.json skyline.svg
//            values.json is a list of all days in order: [{"date": "2026-01-31", "count": 12, "level": 2}, ...], level 0 to 4
// The profile has to stay public with "Include private contributions" turned on, otherwise contributions are missing here.
import fs from 'node:fs';
const [, , source, target] = process.argv;
if (!source || !target) throw new Error('Usage: node skyline.mjs <user|values.json> <target.svg>');

// Reads the public calendar that every visitor of the profile sees. That needs no token, and the numbers match the profile.
async function load(login) {
  let html = '';
  for (const wait of [5, 15, 40, 0]) {
    let problem;
    try {
      const response = await fetch(`https://github.com/users/${encodeURIComponent(login)}/contributions`, {
        headers: { 'user-agent': 'profile-skyline', accept: 'text/html' }, signal: AbortSignal.timeout(30000) });
      if (response.ok) { html = await response.text(); break; }
      problem = `GitHub answered ${response.status}`;
    } catch (error) { problem = `No connection to GitHub (${error.message})`; }
    if (!wait) throw new Error(`${problem}, keeping the old image.`);
    await new Promise(done => setTimeout(done, wait * 1000));
  }
  const attr = (el, name) => el.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
  const counts = new Map([...html.matchAll(/(<tool-tip[^>]*>)\s*(No|[\d,]+) contributions? on/g)]
    .map(([, el, n]) => [attr(el, 'for'), n === 'No' ? 0 : Number(n.replaceAll(',', ''))]));
  const days = [...html.matchAll(/<td[^>]*\sdata-date=[^>]*>/g)].map(([el]) => {
    const date = attr(el, 'data-date'), count = counts.get(attr(el, 'id')), level = Number(attr(el, 'data-level'));
    if (!/^\d{4}-\d\d-\d\d$/.test(date) || count === undefined || !(level >= 0 && level <= 4)) throw new Error('GitHub changed the calendar markup, keeping the old image.');
    return { date, count, level };
  }).sort((a, b) => a.date < b.date ? -1 : 1);
  const stated = Number(html.match(/([\d,]+)\s+contributions?\s+in the last year/)?.[1].replaceAll(',', ''));
  const total = days.reduce((s, t) => s + t.count, 0);
  // On Sundays the last year touches 54 weeks, but the calendar has room for 53. GitHub then leaves out the first week and still counts it in its total.
  const yearAgo = new Date(days.at(-1)?.date);
  yearAgo.setUTCFullYear(yearAgo.getUTCFullYear() - 1);
  const weekLeftOut = Date.parse(days[0]?.date) > yearAgo;
  if (weekLeftOut ? !(stated >= total) : total !== stated) throw new Error(`The days add up to ${total}, GitHub says ${stated}. Keeping the old image.`);
  // For a private profile GitHub reports 0 contributions. Better to keep the old image than to show an empty one.
  if (!total) throw new Error('GitHub reports 0 contributions, keeping the old image.');
  return { days, stated };
}

const { days, stated } = source.endsWith('.json') ? { days: JSON.parse(fs.readFileSync(source)) } : await load(source);
if (days.length < 300) throw new Error(`Got only ${days.length} days, keeping the old image.`);
if (days.some((t, i) => i && Date.parse(t.date) - Date.parse(days[i - 1].date) !== 864e5)) throw new Error('A day is missing in the calendar, keeping the old image.');
const count = days.map(t => t.count), level = days.map(t => t.level);
const day = i => new Date(Date.parse(days[0].date + 'T00:00:00Z') + i * 864e5);
const start = day(0).getUTCDay(); // the first day is not always a Sunday
const week = i => Math.floor((i + start) / 7), weekday = i => (i + start) % 7;
const weeks = week(days.length - 1) + 1;
const firstDay = w => Math.max(0, w * 7 - start);
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const short = i => `${MON[day(i).getUTCMonth()]} ${day(i).getUTCDate()}`;
const total = stated ?? count.reduce((a, b) => a + b, 0), max = Math.max(1, ...count), best = count.indexOf(max);
let longest = 0, longestEnd = 0, run = 0;
count.forEach((n, i) => { run = n ? run + 1 : 0; if (run > longest) { longest = run; longestEnd = i; } });
const n = count.length;
const going = longestEnd >= n - (count[n - 1] ? 1 : 2); // a day that has only just begun does not end the streak
const F = [['#262b32', '#1b1f24', '#15181c'], ['#0f5a31', '#0a4224', '#07301a'], ['#0a8a45', '#066a34', '#044d25'], ['#2bb84c', '#1d8c38', '#146a29'], ['#4be365', '#2fb84a', '#1f8d36']];
const X0 = 62, Y0 = 104, wx = 13.4, wy = 3.5, tx = -4.6, ty = 8.6, s = 0.84, H = 92;
const r = v => Math.round(v * 100) / 100;
const XF = 44, YF = 172, P = 14.5, det = wx * ty - tx * wy;
const a = P * ty / det, b = -P * wy / det, c2 = -P * tx / det, d2 = P * wx / det;
const flat = `matrix(${[a, b, c2, d2, XF - a * X0 - c2 * Y0, YF - b * X0 - d2 * Y0].map(v => +v.toFixed(5)).join(',')})`;
let bars = '';
count.forEach((c, i) => {
  const w = week(i), t = weekday(i), h = r(c ? 3 + c / max * H : 1.5), f = F[level[i]];
  const x = X0 + w * wx + t * tx, y = Y0 + w * wy + t * ty;
  const A = [x, y], B = [x + s * wx, y + s * wy], D = [x + s * tx, y + s * ty], C = [B[0] + s * tx, B[1] + s * ty];
  const top = [A, B, C, D].map(p => `${r(p[0])},${r(p[1] - h)}`).join(' ');
  const z = `style="--h:${h}px;animation-delay:${r(w * .024 + t * .012)}s"`;
  bars += `<g transform="matrix(${r(s * wx)} ${r(s * wy)} 0 1 ${r(D[0])} ${r(D[1])})"><rect class="w" y="-${h}" width="1.01" height="${h}" fill="${f[1]}" ${z}/></g>`
    + `<g transform="matrix(${r(-s * tx)} ${r(-s * ty)} 0 1 ${r(C[0])} ${r(C[1])})"><rect class="w" y="-${h}" width="1.01" height="${h}" fill="${f[2]}" ${z}/></g>`
    + `<polygon class="o" points="${top}" fill="${f[0]}" ${z}/>\n`;
});
let flatCalendar = `<rect x="${XF - 4}" y="${YF - 4}" width="${r(53 * P + 6)}" height="${r(7 * P + 6)}" fill="#07090c"/>`, lm = -1;
const K = ['#151b23', '#033a16', '#196c2e', '#2ea043', '#56d364']; // colors of the regular GitHub calendar
count.forEach((_, i) => { flatCalendar += `<rect x="${r(XF + week(i) * P)}" y="${r(YF + weekday(i) * P)}" width="11.6" height="11.6" rx="2.3" fill="${K[level[i]]}"/>`; });
for (let w = 0; w < weeks; w++) { const m = day(firstDay(w)).getUTCMonth(); if (m !== lm) { if (w > 0) flatCalendar += `<text class="g" font-size="11" x="${r(XF + w * P)}" y="${YF - 9}">${MON[m]}</text>`; lm = m; } }
['Mon', 'Wed', 'Fri'].forEach((k, i) => { flatCalendar += `<text class="g" font-size="11" x="14" y="${r(YF + (1 + 2 * i) * P + 10)}">${k}</text>`; });
let months = '', lastMonth = -1, lastWeek = -9;
for (let w = 0; w < weeks; w++) { const m = day(firstDay(w)).getUTCMonth(); if (m !== lastMonth) { const next = day(firstDay(w + 2)).getUTCMonth(); if (w - lastWeek > 2 && w < 52 && next === m) { months += `<text class="g" font-size="11" x="${r(X0 + w * wx + 7.6 * tx)}" y="${r(Y0 + w * wy + 7.6 * ty + 9)}">${MON[m]}</text>`; lastWeek = w; } lastMonth = m; } }
const format = v => v.toLocaleString('en-US');
// The text stays in place. A number with more than three digits starts further left, so that it does not cover the text.
const left = (x, value) => x - Math.max(0, format(value).length - 3) * 22;
const stat = (x, y, title, value, unit, note, offset) => `<g><text class="g" font-size="13" x="${left(x, value)}" y="${y}">${title}</text><text class="z" x="${left(x, value)}" y="${y + 40}">${format(value)}</text><text class="t" font-size="14" x="${x + offset}" y="${y + 24}">${unit}</text><text class="g" font-size="12" x="${x + offset}" y="${y + 40}">${note}</text></g>`;
// Plays once: 2.5 seconds of flat calendar, then it tilts, the bars grow, and the 3D image stays.
// It starts when the page loads, even if the image is not in view yet. That is why it sits near the top of the README.
// Visitors who prefer reduced motion see the finished 3D image right away.
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 846 394" width="846" height="394" role="img" aria-label="${format(total)} contributions in the last year as a 3D skyline">
<style>text{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",Helvetica,Arial,sans-serif}.g{fill:#9198a1}.t{fill:#f0f6fc}.z{fill:#3fd65a;font-size:42px;font-weight:600;letter-spacing:-1px}
@keyframes w{0%,60.8%{transform:scaleY(0)}72.9%,to{transform:none}}
@keyframes o{0%,60.8%{transform:translateY(var(--h))}72.9%,to{transform:none}}
@keyframes b{0%,40.8%{transform:${flat}}60.8%,to{transform:matrix(1,0,0,1,0,0)}}
@keyframes f{0%,38.5%{opacity:1}46.2%,to{opacity:0}}
@keyframes s{0%,53.4%{opacity:0}70.3%,to{opacity:1}}
.w,.o,.b,.f,.s{animation:w 6.5s ease-in-out both}.o{animation-name:o}.b{animation-name:b}.f{animation-name:f;opacity:0}.s{animation-name:s}
@media (prefers-reduced-motion:reduce){.w,.o,.b,.f,.s{animation:none}}</style>
<rect x=".5" y=".5" width="845" height="393" rx="12" fill="#07090c" stroke="#30363d"/>
<text class="t" font-size="16" x="24" y="38"><tspan font-weight="600">${format(total)}</tspan> contributions in the last year</text>
<g class="s">${months}</g>
<g class="b">${bars}</g>
<g class="f">${flatCalendar}</g>
<g class="s">${stat(478, 34, 'Best day', max, 'contributions', short(best), 84)}
${stat(672, 34, 'Active days', count.filter(Boolean).length, 'days', 'of ' + n, 90)}
${stat(24, 330, 'Longest streak', longest, 'days', going ? 'since ' + short(longestEnd - longest + 1) + ', still going' : short(longestEnd - longest + 1) + ' to ' + short(longestEnd), 84)}</g>
</svg>`;
fs.writeFileSync(target, svg);
console.log(`${target}: ${format(total)} contributions on ${n} days, ${Math.round(svg.length / 1024)} KB`);
