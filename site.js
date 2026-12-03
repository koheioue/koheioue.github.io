

function fmtRange(s, e) {
  const d = x => x.replace(/-/g, '.');
  if (!e || s === e) return d(s);
  if (s.slice(0, 4) !== e.slice(0, 4)) return `${d(s)} – ${d(e)}`;
  if (s.slice(0, 7) !== e.slice(0, 7)) return `${d(s)} – ${d(e.slice(5))}`;
  return `${d(s)} – ${e.slice(8)}`;
}
const src = p => p.src || p;
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const FOOT = `<footer>
  <span class="data">© 2025–2026 Kohei Oue. All rights reserved.</span>
</footer>`;

function revealOnScroll() {
  const check = () => {
    const limit = innerHeight * 0.92;
    document.querySelectorAll('.reveal:not(.in)').forEach(e => {
      if (e.getBoundingClientRect().top < limit) e.classList.add('in');
    });
  };
  addEventListener('scroll', check, { passive: true });
  addEventListener('resize', check);
  addEventListener('load', check);
  check();
}
