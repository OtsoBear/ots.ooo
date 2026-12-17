const tip = document.createElement('div');
tip.className = 'tip'; tip.hidden = true; tip.setAttribute('aria-hidden', 'true');
document.body.appendChild(tip);
addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() !== 't' || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
  document.body.classList.toggle('tok');
  tip.hidden = true;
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
addEventListener('hashchange', () => { tip.hidden = true; });
