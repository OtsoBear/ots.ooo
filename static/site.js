const tip = document.createElement('div');
tip.className = 'tip'; tip.hidden = true; tip.setAttribute('aria-hidden', 'true');
document.body.appendChild(tip);
const nameButton = document.querySelector('h1 button');
function toggleTokens() {
  const enabled = document.body.classList.toggle('tok');
  nameButton.setAttribute('aria-pressed', String(enabled));
  tip.hidden = true;
}
nameButton.addEventListener('click', toggleTokens);
addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() !== 't' || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
  toggleTokens();
});
addEventListener('pointerover', (e) => {
  const on = document.body.classList.contains('tok') && e.target.closest && e.target.closest('.t, .by');
  if (!on) { tip.hidden = true; return; }
  tip.textContent = on.dataset.id || 'tiktoken o200k_base';
  tip.hidden = false;
  const r = on.getBoundingClientRect();
  tip.style.left = Math.max(8, Math.min(r.left, innerWidth - tip.offsetWidth - 8)) + 'px';
  tip.style.top = Math.max(8, r.top - tip.offsetHeight) + 'px';
});
document.addEventListener('pointerleave', () => { tip.hidden = true; });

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
  tip.hidden = true;
  if (baby.hidden || location.hash !== '#baby') return;
  if (!chosen) loadNames();
  fitName();
}
addEventListener('bearfound', () => {
  document.querySelector('a[href="#baby"]').hidden = false;
  baby.hidden = false;
  openSection();
}, { once: true });
addEventListener('hashchange', openSection);
addEventListener('resize', fitName);

function reveal(name, detail, country) {
  label.textContent = name;
  summary.textContent = detail;
  for (const credit of result.querySelectorAll('[data-source]')) {
    credit.hidden = credit.dataset.source !== country;
  }
  picker.hidden = true;
  result.hidden = false;
  fitName();
  if (location.hash === '#baby') result.focus({ preventScroll: true });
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
