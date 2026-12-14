// Bitrix CRM forms. The loader script is injected only when the dialog opens.
// Georgian uses form 6. English uses form 7. Russian has no form of its own and uses the English one.

const BITRIX_FORMS = { ka: { id: 6, key: 'k7hgdm' }, en: { id: 7, key: 'u63o72' } };

export function createLeadForm(ctx) {
  const { $, t, getLang, track, aptById, towerName, app, clickIds, restoreAttribution, callLink, setLeadApartmentId } = ctx;
  let leadApartmentId = '';
  let leadComment = '';
  let bitrixLeadForm = null;
  let leadSending = false;
  let leadSubmitSent = false;
  let bitrixFormAttr = '';

  function bitrixFormFor(lang) { return BITRIX_FORMS[lang] || (lang === 'ka' ? BITRIX_FORMS.ka : BITRIX_FORMS.en); }
  function apartmentComment(a) {
    return `${towerName(a.block)} · ${t('floor')} ${a.floor} · ${t('apartment')} ${a.number} · 3D Tour`;
  }
  function applyBitrixComment(form) {
    if (!form || !leadComment || typeof form.setValues !== 'function') return false;
    try {
      form.setValues({ DEAL_COMMENTS: leadComment });
      return true;
    } catch {
      return false;
    }
  }
  function ownBitrixForm(event) {
    const form = event.detail?.object;
    return !(bitrixLeadForm && form && form !== bitrixLeadForm);
  }
  function paintLeadSending() {
    const note = document.querySelector('#lead-sending');
    if (!note) return;
    note.textContent = t('formSending');
    note.hidden = !leadSending;
  }
  function showLeadToast() {
    let el = $('#lead-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'lead-toast';
      el.setAttribute('role', 'status');
      el.innerHTML = `<p></p><button type="button" class="x" aria-label="${t('close')}">×</button>`;
      el.querySelector('button').onclick = () => { el.hidden = true; clearTimeout(showLeadToast._t); };
      app.appendChild(el);
    }
    el.querySelector('p').textContent = t('formSentToast');
    el.querySelector('button').setAttribute('aria-label', t('close'));
    el.hidden = false;
    clearTimeout(showLeadToast._t);
    showLeadToast._t = setTimeout(() => { el.hidden = true; }, 6000);
  }
  window.addEventListener('b24:form:init', (event) => {
    const form = event.detail?.object;
    if (!form) return;
    bitrixLeadForm = form;
    applyBitrixComment(form);
    // Hidden click-id fields are optional until Bitrix admin adds them to forms 6 and 7.
    if (typeof form?.setValues !== 'function') return;
    const values = clickIds();
    if (!Object.keys(values).length) return;
    try { form.setValues(values); } catch { /* hidden fields may not exist yet */ }
  });
  window.addEventListener('b24:form:submit', (event) => {
    if (!ownBitrixForm(event)) return;
    leadSubmitSent = false;
    leadSending = true;
    paintLeadSending();
  });
  window.addEventListener('b24:form:send:success', (event) => {
    if (!ownBitrixForm(event)) return;
    leadSending = false;
    paintLeadSending();
    if (!leadSubmitSent) {
      leadSubmitSent = true;
      track('lead_submit', { result: 'ok', apartment_id: leadApartmentId, form: 'bitrix' + bitrixFormFor(getLang()).id });
    }
    const d = $('#lead');
    if (d && !d.open) showLeadToast();
  });
  window.addEventListener('b24:form:send:error', (event) => {
    if (!ownBitrixForm(event)) return;
    leadSending = false;
    paintLeadSending();
  });
  function mountBitrixForm(slot) {
    const f = bitrixFormFor(getLang());
    const attr = `inline/${f.id}/${f.key}`;
    if (bitrixFormAttr === attr && slot.querySelector('script[data-b24-form]')) return;
    // The language changed since the form was mounted: swap in that language's form.
    // Never while a send is running, so a submit in progress can finish.
    if (leadSending) return;
    [...slot.children].forEach((el) => { if (el.id !== 'lead-sending') el.remove(); });
    bitrixLeadForm = null;
    bitrixFormAttr = attr;
    // The loader reads location as soon as it runs. Restore first-touch params first,
    // and leave any attribution value already on this URL alone.
    restoreAttribution();
    const s = document.createElement('script');
    s.async = true;
    s.setAttribute('data-b24-form', attr);
    s.setAttribute('data-skip-moving', 'true');
    s.src = `https://crm.biograpi.ge/upload/crm/form/loader_${f.id}_${f.key}.js?${Date.now() / 180000 | 0}`;
    slot.appendChild(s);
  }
  // The agreement window is appended to body. A modal <dialog> paints in the top layer,
  // above any z-index, so the window has to live inside #lead while that dialog is open.
  function liftBitrixWindow() {
    const lead = document.querySelector('#lead');
    if (!lead?.open) return;
    const mount = document.querySelector('body > .b24-window-mounts');
    if (mount) lead.appendChild(mount);
  }
  new MutationObserver(liftBitrixWindow).observe(document.body, { childList: true });

  function openLead(id, { notify = false } = {}) {
    const a = aptById(id); const d = $('#lead');
    track(notify ? 'notify_open' : 'lead_open', { apartment_id: a.id });
    leadApartmentId = a.id;
    setLeadApartmentId(a.id);
    leadComment = apartmentComment(a);
    let slot = d.querySelector('#b24-form-slot');
    if (!slot) {
      d.innerHTML = `<div class="dlg lead"><div class="dlg-head"><h2>${notify ? t('notifyMe') : t('formTitle')}</h2><button class="x" data-close aria-label="${t('close')}">×</button></div>
      <div id="b24-form-slot" class="b24-slot"><p id="lead-sending" class="lead-sending" hidden></p></div>
      <div class="lead-fallback">${callLink('form', true)}</div></div>`;
      slot = d.querySelector('#b24-form-slot');
      mountBitrixForm(slot);
    } else {
      const title = d.querySelector('h2');
      if (title) title.textContent = notify ? t('notifyMe') : t('formTitle');
      mountBitrixForm(slot);
      applyBitrixComment(bitrixLeadForm);
    }
    paintLeadSending();
    d.showModal();
    // Closing only hides the dialog. The Bitrix form stays mounted so a send can finish.
    d.querySelector('[data-close]').onclick = () => d.close();
  }

  return { openLead, paintLeadSending };
}
