// This module runs once per page, after the arrow sequence.
document.head.insertAdjacentHTML('beforeend', `<style>
#baby { background: #000; color: #fff; gap: 3rem; }
#baby[hidden] { display: none; }
#baby .pond { touch-action: auto; }
#baby #bear { filter: invert(1); }
#baby .heart { filter: invert(1); }
#baby h2 { font-size: min(12.8vw, 30vh); line-height: 1; letter-spacing: -0.055em; margin: 0 0 0 -0.04em; }
#baby p { margin: 0 0 1rem; }
#choices { display: flex; flex-wrap: wrap; gap: 0.4em; font-size: clamp(1rem, 3vw, 2.5rem); margin-top: 0.8em; }
#choices button { padding: 0 0.65em; line-height: max(2em, 44px); color: #000; letter-spacing: -0.035em; }
#choices button:focus-visible { outline-color: #fff; }
#choices button:hover { background: #fff; }
[value="girl"] { background: #ddd6ff; }
[value="boy"] { background: #c6f1d6; }
[value="neutral"] { background: #ffe2b5; }
#result { outline: none; }
#rarity a { text-decoration: underline; text-underline-offset: 0.2em; }
#result strong { display: block; width: fit-content; font-size: min(20vw, 38vh); line-height: 1; letter-spacing: -0.055em; white-space: nowrap; }
#result p:last-child { margin: 1.3rem 0 0; }
@media (max-aspect-ratio: 1/1) {
  #baby h2 { font-size: 20vw; line-height: 0.9; }
  #choices { margin-top: 1.4rem; font-size: clamp(1rem, 5vw, 2rem); }
}
</style>`);
document.querySelector('main').insertAdjacentHTML('beforeend', `
<section class="screen" id="baby" aria-label="name your baby" tabindex="-1" hidden>
  <a href="#home">↑ back to otso</a>
  <div class="pond" aria-hidden="true"></div>
  <div id="picker">
    <p id="prompt" role="status">you only get one. choose wisely.</p>
    <h2>name your baby</h2>
    <div id="choices" role="group" aria-label="choose a name category">
      <button type="button" value="girl">girl</button>
      <button type="button" value="boy">boy</button>
      <button type="button" value="neutral">gender neutral</button>
    </div>
  </div>
  <div id="result" data-no-drag role="group" aria-labelledby="baby-name" aria-describedby="rarity" tabindex="-1" hidden>
    <p>say hello to</p>
    <strong id="baby-name"></strong>
    <p id="rarity">
      <span id="summary"></span>
      <span data-source="fi" hidden>in <a href="https://avoindata.suomi.fi/data/fi/dataset/none/resource/08c89936-a230-42e9-a9fc-288632e234f5" title="Filtered from DVV’s first-name data, 4 August 2026">finland’s DVV data</a> · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a></span>
      <span data-source="us" hidden>in <a href="https://www.ssa.gov/oact/babynames/limits.html" title="US Social Security Administration, 1880–2025">US baby name data</a></span>
    </p>
  </div>
</section>`);
document.querySelector('nav').insertAdjacentHTML('beforeend', '<a href="#baby">name your baby ↓</a>');

function drawName(data, category, random = Math.random) {
  // One roll across all categories: 10% Otso, 5% Bear, 0.22% Björn.
  const roll = random();
  if (roll < 0.10) return { name: 'Otso' };
  if (roll < 0.15) return { name: 'Bear' };
  if (roll < 0.1522) return { name: 'Björn' };

  // Within a country, each spelling has weight exp(-β log(count)).
  // Sample a count bucket by total weight, then pick uniformly among its ties.
  const country = random() < 0.04 ? 'us' : 'fi';
  const buckets = Object.entries(data[country][category]);
  const beta = 5;
  const weight = ([count, names]) => names.length * count ** -beta;
  let ticket = random() * buckets.reduce((sum, bucket) => sum + weight(bucket), 0);
  for (const bucket of buckets) {
    ticket -= weight(bucket);
    if (ticket < 0 || bucket === buckets.at(-1)) {
      const [count, names] = bucket;
      return { name: names[Math.floor(random() * names.length)], count, country };
    }
  }
}

const baby = document.querySelector('#baby');
const picker = document.querySelector('#picker');
const result = document.querySelector('#result');
const label = result.querySelector('strong');
const summary = document.querySelector('#summary');
const promptLine = document.querySelector('#prompt');
let names, chosen = false;

// Both countries and all categories share one static file. No choice is sent.
function loadNames() {
  names ??= fetch('/static/names.json', { credentials: 'omit' })
    .then(response => {
      if (!response.ok) throw new Error('Failed to load names');
      return response.json();
    })
    .catch(() => { names = null; });
  return names;
}

function fitName() {
  if (!result.clientWidth) return;
  label.style.fontSize = '';
  if (label.scrollWidth > result.clientWidth) {
    const size = parseFloat(getComputedStyle(label).fontSize);
    label.style.fontSize = size * result.clientWidth / label.scrollWidth + 'px';
  }
}

function openSection() {
  baby.hidden = location.hash !== '#baby';
  if (baby.hidden) return;
  baby.scrollIntoView({ behavior: 'instant' });
  baby.focus({ preventScroll: true });
  if (!chosen) loadNames();
  fitName();
}
addEventListener('hashchange', openSection);
addEventListener('resize', fitName);
openSection();

function reveal(name, detail, country) {
  label.textContent = name;
  summary.textContent = detail;
  for (const credit of result.querySelectorAll('[data-source]')) {
    credit.hidden = credit.dataset.source !== country;
  }
  picker.hidden = true;
  result.hidden = false;
  fitName();
  if (!baby.hidden) {
    result.focus({ preventScroll: true });
    baby.scrollIntoView({ behavior: 'instant' });
  }
}

document.querySelector('#choices').addEventListener('click', async (event) => {
  const button = event.target.closest('button');
  if (baby.hidden || !button || chosen) return;
  chosen = true;
  promptLine.textContent = 'choosing…';
  const data = await loadNames();
  if (!data) {
    chosen = false;
    promptLine.textContent = 'couldn’t load the names. pick again to retry.';
    return;
  }
  const { name, count, country } = drawName(data, button.value);
  reveal(name, country ? count + ' entries' : 'the bear has spoken.', country);
});
