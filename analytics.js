/**
 * Site statistics for getvoicetyping.com - GoatCounter, aggregate counts, no banner.
 *
 * Shared by every page of the site (/, /privacy/, /welcome/, /feedback/, /uninstalled/, /suggestions/), loaded
 * with `defer`. The three form pages embed a Google Form in a cross-origin frame: they can see
 * only that the frame reloaded after Submit, never what was typed in it.
 * See tech_instructions.md, "Сайт: статистика GoatCounter".
 *
 * We do not load GoatCounter's count.js: it always sends the query string (and with it any
 * utm_* tags, which GoatCounter turns into campaigns) and the full referrer URL. Instead this
 * file calls GoatCounter's documented counting endpoint (help/pixel) directly with an image
 * request, carrying only:
 *   p  - the page path, without query or hash; for events, the event name
 *   t  - the page's static <title> (never a note title)
 *   r  - the referring site's origin, only when it is another site
 *   s  - the screen width
 *   e  - "true" for events
 *   rnd - a cache buster GoatCounter ignores
 * GoatCounter itself sees the request's IP and User-Agent: browser, system, language and
 * country are derived from them; per its documentation the IP and User-Agent are not stored,
 * and "visits" are grouped by an 8-hour in-memory key.
 *
 * Never sent: audio, dictated text, note or folder names, searches, field contents,
 * clipboard, backups, query strings, URL hashes, campaign tags.
 *
 * Nothing is sent when: GC_CODE is empty, the host is not getvoicetyping.com, the browser
 * has Do Not Track on, or this browser opted out (vtStatsOff, set from the "Site statistics" button
 * in the privacy policy - the only place it is offered since 2026-12-14; it is also how the
 * owner excludes her own visits).
 * GoatCounter's own switch (#toggle-goatcounter -> localStorage skipgc) is honoured too.
 *
 * Stored on the device only when the visitor opts out: localStorage vtStatsOff = "1".
 */
(() => {
  // ---- configuration ----
  // GoatCounter site code: the "CODE" of CODE.goatcounter.com. Public, not a secret.
  // Empty = statistics off everywhere. Set 2026-12-14: getvoicetyping.goatcounter.com.
  const GC_CODE = 'getvoicetyping';

  const HOST = 'getvoicetyping.com';
  const OPT_OUT_KEY = 'vtStatsOff';
  const POLICY_URL = 'https://getvoicetyping.com/privacy/#analytics';

  // Page events -> fixed GoatCounter event names. Anything else is dropped.
  const ERROR_CODES = ['no-speech', 'audio-capture', 'network', 'not-allowed',
    'service-not-allowed', 'language-not-supported', 'bad-grammar', 'phrases-not-supported'];
  function eventName(name, data) {
    const d = data || {};
    switch (name) {
      case 'extension_store_click':
        return ['header', 'sidebar', 'uninstalled'].includes(d.position) ? `store-click-${d.position}` : null;
      case 'form_sent': // /feedback/, /uninstalled/, /suggestions/: the Google Form frame reloaded after Submit
        return ['feedback', 'uninstall', 'suggestion'].includes(d.form) ? `${d.form}-form-sent` : null;
      case 'dictation_started': return 'dictation-started';
      case 'dictation_success': return 'dictation-success';
      case 'dictation_error':
        return ERROR_CODES.includes(d.code) ? `dictation-error-${d.code}` : null;
      default: return null;
    }
  }

  const active = !!GC_CODE && location.hostname === HOST;
  const ENDPOINT = `https://${GC_CODE}.goatcounter.com/count`;
  const PAGE_TITLE = document.title;

  function storage() { try { return window.localStorage; } catch { return null; } }
  function optedOut() {
    try { const s = storage(); return !!s && (s.getItem(OPT_OUT_KEY) === '1' || s.getItem('skipgc') === 't'); }
    catch { return false; }
  }
  function setOptOut(off) {
    try {
      const s = storage();
      if (off) s.setItem(OPT_OUT_KEY, '1');
      else { s.removeItem(OPT_OUT_KEY); s.removeItem('skipgc'); }
    } catch (error) { console.warn('[stats] could not store the setting:', error); }
  }
  function dnt() {
    const v = navigator.doNotTrack || window.doNotTrack || navigator.msDoNotTrack;
    return v === '1' || v === 'yes' || v === 1;
  }
  function counting() { return active && !dnt() && !optedOut(); }

  // GoatCounter's own toggle, as documented (help/skip-dev): #toggle-goatcounter. Checked at
  // load and on hash changes, since adding the hash to an open page does not reload it.
  function checkToggleHash() {
    if (location.hash !== '#toggle-goatcounter') return;
    try {
      const s = storage();
      if (s.getItem('skipgc') === 't') s.removeItem('skipgc'); else s.setItem('skipgc', 't');
    } catch { /* storage unavailable: nothing to toggle */ }
  }
  checkToggleHash();
  window.addEventListener('hashchange', checkToggleHash);

  function referrerOrigin() {
    try {
      if (!document.referrer) return '';
      const u = new URL(document.referrer);
      return u.hostname === location.hostname ? '' : u.origin;
    } catch { return ''; }
  }

  function send(params) {
    if (!counting()) return;
    try {
      const q = new URLSearchParams();
      for (const [k, v] of Object.entries(params)) if (v !== '' && v != null) q.set(k, String(v));
      q.set('rnd', Math.random().toString(36).slice(2, 7));
      const img = new Image();
      img.onerror = () => {}; // blocked or offline: statistics are optional
      img.src = `${ENDPOINT}?${q}`;
    } catch (error) {
      console.warn('[stats] not sent:', error);
    }
  }

  // One page view per page load, sent once the page is actually visible (not prerendered).
  let counted = false;
  function countPage() {
    if (counted || document.visibilityState !== 'visible') return;
    counted = true;
    send({ p: location.pathname || '/', t: PAGE_TITLE, r: referrerOrigin(), s: window.screen ? screen.width : '' });
  }

  // Events from the page (app.js). Unknown names or values are dropped.
  window.vtTrack = (name, data) => {
    const p = eventName(name, data);
    if (p) send({ p, t: p, e: 'true' });
  };

  // ---- "Site statistics" panel: status and the opt-out ----
  const CSS = `
  .vta { position: fixed; z-index: 2147483000; right: 16px; bottom: 16px; width: min(420px, calc(100vw - 32px));
    box-sizing: border-box; padding: 16px; border-radius: 12px;
    background: var(--panel, #fff); color: var(--ink, #101620); border: 1px solid var(--line, #D9DEE6);
    box-shadow: 0 1px 2px rgba(16,22,32,.06), 0 10px 30px rgba(16,22,32,.14);
    font: 14px/1.5 ui-sans-serif, system-ui, "Segoe UI", Roboto, sans-serif; }
  .vta h2 { margin: 0 44px 6px 0; font-size: 15px; font-weight: 700; }
  .vta p { margin: 0 0 8px; color: var(--ink2, #3D4657); }
  .vta .vta-row { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 10px; }
  .vta button { flex: 1 1 150px; min-height: 44px; padding: 8px 12px; border-radius: 10px; cursor: pointer;
    font: inherit; font-weight: 600; background: var(--panel, #fff); color: var(--ink, #101620);
    border: 1px solid var(--line-strong, #B9C2CF); }
  .vta button:hover { background: var(--bg, #F3F5F8); }
  .vta button:focus-visible, .vta a:focus-visible { outline: 2px solid var(--accent, #0B6E77); outline-offset: 2px; }
  .vta .vta-status { font-size: 13px; color: var(--muted, #6B7688); }
  .vta a { color: var(--accent, #0B6E77); }
  .vta .vta-close { position: absolute; top: 6px; right: 6px; flex: none; width: 44px; min-height: 44px;
    padding: 0; border: 0; background: transparent; font-size: 20px; line-height: 1; }
  @media (max-width: 520px) { .vta { right: 8px; bottom: 8px; width: calc(100vw - 16px); } }`;

  let panel = null;
  function el(tag, attrs, text) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v);
    if (text) e.textContent = text;
    return e;
  }
  function keepFocus(button) {
    // The notepad inserts dictated text at the caret: a click here must not move it.
    button.addEventListener('mousedown', (e) => e.preventDefault());
    return button;
  }
  function close() { if (panel) { panel.remove(); panel = null; } }

  function statusText() {
    if (!active) return 'Statistics are not active on this copy of the site. Nothing is collected.';
    if (dnt()) return 'Do Not Track is on in your browser, so your visits are not counted.';
    return optedOut() ? 'Your visits are not counted in this browser.' : 'Your visits are included in the totals.';
  }

  function render() {
    close();
    if (!document.getElementById('vta-style')) {
      const st = el('style', { id: 'vta-style' }); st.textContent = CSS; document.head.appendChild(st);
    }
    panel = el('section', { class: 'vta', role: 'region', 'aria-label': 'Site statistics' });
    panel.appendChild(el('h2', {}, 'Site statistics'));
    panel.appendChild(el('p', {}, 'We count page views, in how many visits dictation was started, worked or failed, and in how many a feedback form was sent, as totals only: no cookies, no visitor profiles, no campaign tracking. Your notes, your audio, what you dictate and what you write in a form are never collected here.'));
    panel.appendChild(el('p', { class: 'vta-status', 'data-vta': 'status' }, statusText()));
    if (active && !dnt()) {
      const row = el('div', { class: 'vta-row' });
      const toggle = keepFocus(el('button', { type: 'button', 'data-vta': 'toggle' },
        optedOut() ? 'Count my visits again' : 'Don’t count my visits'));
      toggle.addEventListener('click', () => { setOptOut(!optedOut()); render(); });
      row.appendChild(toggle);
      panel.appendChild(row);
    }
    const x = keepFocus(el('button', { type: 'button', class: 'vta-close', 'aria-label': 'Close', 'data-vta': 'close' }, '×'));
    x.addEventListener('click', close);
    panel.appendChild(x);
    const more = el('p', { class: 'vta-status' });
    more.appendChild(el('a', { href: POLICY_URL, target: '_blank', rel: 'noopener' }, 'Privacy policy'));
    panel.appendChild(more);
    document.body.appendChild(panel);
  }

  window.vtAnalytics = {
    openSettings: render,
    state: () => ({ active, counting: counting(), optedOut: optedOut(), dnt: dnt() }),
  };

  function start() {
    for (const b of document.querySelectorAll('[data-analytics-settings]')) {
      b.addEventListener('click', (e) => { e.preventDefault(); render(); });
      b.addEventListener('mousedown', (e) => e.preventDefault());
    }
    countPage();
    if (!counted) document.addEventListener('visibilitychange', countPage);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
