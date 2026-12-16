// Demo build only (injected by build.py --demo): unlimited play, with a badge
// that points to the Arcade version and its additional features.
(() => {
  const ABOUT = 'https://simonallmer.com/aboutarcade';

  const badge = document.createElement('button');
  badge.className = 'demo-badge';
  badge.title = 'Demo — about the Arcade version';
  badge.innerHTML = '<b>DEMO</b>';
  const sheet = document.createElement('div');
  sheet.className = 'demo-sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.innerHTML = `<div class="demo-card">
      <p class="kicker">Arcade Subscription</p>
      <h2>There is more to come.</h2>
      <p>This is the demo of Casino Camino. The Arcade version comes with additional features, with more added over time.</p>
      <div class="demo-actions">
        <a class="demo-primary" href="${ABOUT}" target="_blank" rel="noopener">Learn more</a>
        <button class="demo-quiet" data-close>Close</button>
      </div>
    </div>`;
  document.body.append(badge, sheet);

  const hide = () => sheet.classList.remove('on');
  badge.addEventListener('click', () => sheet.classList.add('on'));
  sheet.addEventListener('click', e => { if (e.target === sheet || e.target.closest('[data-close]')) hide(); });
  addEventListener('keydown', e => { if (e.key === 'Escape') hide(); }, true);
})();
