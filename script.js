import { db } from './firebase-init.js';
import { doc, getDoc, getDocs, updateDoc, collection, query, orderBy, where } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { emailjsConfig } from './emailjs-config.js';
import { sanitizeHtml } from './admin/richtext.js';

if (window.emailjs && emailjsConfig.publicKey && !emailjsConfig.publicKey.startsWith('REPLACE_ME')) {
  window.emailjs.init({ publicKey: emailjsConfig.publicKey });
}

function sendRsvpEmails(rsvp) {
  if (!window.emailjs || !emailjsConfig.publicKey || emailjsConfig.publicKey.startsWith('REPLACE_ME')) return;
  const statusLabel = rsvp.status === 'declined' ? 'Décline' : 'Confirme';
  const eventsLabel = Object.keys(rsvp.confirmedEvents || {}).filter(id => rsvp.confirmedEvents[id]).length
    ? visibleEvents().filter(e => rsvp.confirmedEvents[e.id]).map(e => e.title).join(', ')
    : 'Aucun';

  let programme = '';
  let programmeNote = '';
  if (rsvp.status === 'confirmed') {
    const lang = state.lang;
    const confirmedEvs = (state.rawEvents || [])
      .filter(e => (state.assignedEventIds || []).includes(e.id) && rsvp.confirmedEvents?.[e.id])
      .sort((a, b) => (a.order || 0) - (b.order || 0));
    if (confirmedEvs.length) {
      programme = confirmedEvs.map(e => {
        const title = lang === 'zh' ? (e.title_zh || e.title_fr) : (e.title_fr || e.title_zh);
        const time  = lang === 'zh' ? (e.time_zh  || e.time_fr)  : (e.time_fr  || e.time_zh);
        const place = lang === 'zh' ? (e.place_zh || e.place_fr) : (e.place_fr || e.place_zh);
        return [title, time, place].filter(Boolean).join(' · ');
      }).join('\n');
    }
    programmeNote = lang === 'zh'
      ? '请注意：部分地址和时间尚未最终确定。我们将在婚礼前几周通过邮件向您发送最终确认信息。'
      : 'Note : certaines adresses et certains horaires ne sont pas encore définitifs. Vous recevrez un email quelques semaines avant avec les détails définitifs.';
  }

  const common = {
    guest_name: rsvp.name,
    status: statusLabel,
    email: rsvp.email,
    phone: rsvp.phone,
    adults: rsvp.adults,
    children: rsvp.children,
    diet: rsvp.diet || '—',
    message: rsvp.message || '—',
    events: eventsLabel,
    programme,
    programme_note: programmeNote,
  };
  window.emailjs.send(emailjsConfig.serviceId, emailjsConfig.templateId, { ...common, to_email: emailjsConfig.adminEmail })
    .catch(err => console.error('Admin notif email failed', err));
  if (rsvp.email) {
    window.emailjs.send(emailjsConfig.serviceId, emailjsConfig.templateId, { ...common, to_email: rsvp.email })
      .catch(err => console.error('Guest confirmation email failed', err));
  }
}

function escapeHtml(str) {
  if (typeof str !== 'string') return '';
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

  const TARGET = new Date('2027-07-24T08:00:00+02:00').getTime();

  const T = {
    fr: {
      cdD: 'jours', cdH: 'heures', cdM: 'min', cdS: 'sec', cdPassed: 'Le grand jour est arrivé !',
      fName: 'Votre nom', fNamePh: 'Nom et prénom', fEmail: 'Email', fEmailPh: 'vous@email.com',
      fPhone: 'Téléphone', fPhonePh: '06 12 34 56 78',
      fPresenceQ: 'Serez-vous présent·e ?', yesLabel: 'Oui', noLabel: 'Non',
      fAdults: "Nombre d'adultes", fChildren: "Nombre d'enfants", fPresence: 'Je serai présent·e à :', maxWord: 'max',
      fSectionWho: 'Qui vient', fSectionWhen: 'Quand', fSectionDetails: 'Détails',
      fExtraAdult: 'Adulte', fChildName: 'Enfant',
      fDiet: 'Allergies / régime', fDietPh: 'Ex : végétarien, sans gluten…', fMsg: 'Un petit mot', fMsgPh: 'Un message pour les mariés…',
      childrenTolerated: "Idéalement, nous souhaitons que cette soirée soit réservée aux adultes. Nous vous serions très reconnaissants de prévoir une garde pour vos enfants, vous pourrez ainsi profiter pleinement de ce moment avec nous sans vous en préoccuper.\n\nSi toutefois vous ne pouvez pas faire garder vos enfants, aucun souci : merci simplement de bien renseigner le formulaire en indiquant le nombre d'enfants présents, afin que nous puissions nous organiser au mieux.",
      fSubmit: 'Envoyer ma réponse', fSubmitting: 'Envoi en cours, patientez', thankTitle: 'Merci du fond du cœur',
      thankTitleDecline: "C'est noté",
thankAddresses: 'Merci ! Les adresses des lieux sont maintenant visibles dans Programme et Infos pratiques.',
      editBtn: 'Modifier ma réponse',
      langBtn: '中文',
      confirmPrefix: 'Nous avons hâte de vous retrouver pour : ',
      confirmNone: "C'est noté. Nous avons bien reçu votre réponse.",
      confirmDecline: 'Nous sommes tristes de ne pas vous voir, merci de nous avoir prévenus.',
      fPhotos: 'Partagez vos photos & vidéos',
      fPhotosHint: 'Optionnel · Photos et vidéos de vos moments partagés avec nous : ils seront projetés lors du mariage. Max 30 fichiers.',
      fPhotosAdd: '+ Ajouter des fichiers',
      fPhotosFallback: "Si l'envoi ne fonctionne pas ou vous avez beaucoup de fichiers à nous transmettre, envoyez-les à sophbyr@gmail.com ou partagez un lien dans le message.",
      fPhotosUploading: 'Envoi',
      fPhotosOf: 'sur',
      fPhotosDone: 'Photos envoyées !',
      fPhotosError: "Certains fichiers n'ont pas pu être envoyés. Réessayez ou utilisez le lien ci-dessous.",
      submitError: "Erreur d'envoi, réessayez.",
      submitErrorPhotos: "L'envoi de vos photos a échoué. Vérifiez votre connexion et réessayez. Rien n'a encore été enregistré.",
      submitErrorSave: "Vos photos ont bien été reçues, mais l'enregistrement de votre réponse a échoué. Réessayez. Vos photos ne seront pas renvoyées.",
      presenceRequiredError: 'Merci de préciser si vous serez présent·e.',
      eventsRequiredError: 'Sélectionnez au moins un événement.',
      addrHidden: 'Les lieux vous seront communiqués par mail ultérieurement.',
      deadlineTitle: 'La date limite de réponse est passée',
      deadlineMsg: "Nous sommes sincèrement désolés de ne pas pouvoir vous compter parmi nous pour cette journée si particulière.\n\nLa date limite de réponse étant désormais passée, nous avons dû transmettre les chiffres définitifs à nos prestataires. Nous aurions été très heureux de partager ce moment avec vous, mais il nous est malheureusement trop tard pour modifier l'organisation.\n\nVotre présence nous manquera et nous penserons à vous en ce jour si précieux.",
    },
    zh: {
      cdD: '天', cdH: '时', cdM: '分', cdS: '秒', cdPassed: '大喜之日到啦！',
      fName: '您的姓名', fNamePh: '姓名', fEmail: '邮箱', fEmailPh: 'vous@email.com',
      fPhone: '电话', fPhonePh: '06 12 34 56 78',
      fPresenceQ: '您是否出席？', yesLabel: '是', noLabel: '否',
      fAdults: '成人人数', fChildren: '儿童人数', fPresence: '我将出席：', maxWord: '最多',
      fSectionWho: '出席人数', fSectionWhen: '时间', fSectionDetails: '详情',
      fExtraAdult: '成人', fChildName: '儿童',
      fDiet: '过敏 / 饮食', fDietPh: '如：素食、无麸质…', fMsg: '留言', fMsgPh: '给新人的祝福…',
      childrenTolerated: '理想情况下，我们希望这个夜晚能成为一个专属成人的时刻。若您能为孩子们安排看护，我们将不胜感激，这样您便能全心全意地与我们共享这美好时光。\n\n若实在无法安排，完全没问题：请在RSVP表单中填写出席儿童的人数，以便我们提前做好安排。',
      fSubmit: '提交回复', fSubmitting: '文件上传中，请稍候', thankTitle: '衷心感谢',
      thankTitleDecline: '已收到',
thankAddresses: '谢谢！活动地点的地址现已显示在“流程”和“实用信息”中。',
      editBtn: '修改回复',
      langBtn: 'FR',
      confirmPrefix: '期待与您相聚于：',
      confirmNone: '已收到您的回复，谢谢！',
      confirmDecline: '很遗憾不能与您相聚，感谢您的告知。',
      fPhotos: '分享您的照片与视频',
      fPhotosHint: '可选 · 与我们共度的美好时光的照片或视频，将在婚礼上展映。最多30个文件。',
      fPhotosAdd: '+ 添加文件',
      fPhotosFallback: '如果上传失败，或您有大量文件需要传送，请发送至 sophbyr@gmail.com 或在留言中附上分享链接。',
      fPhotosUploading: '上传中',
      fPhotosOf: '/',
      fPhotosDone: '照片已发送！',
      fPhotosError: '部分文件上传失败，请重试或使用下方链接。',
      submitError: '发送失败，请重试。',
      submitErrorPhotos: '照片上传失败，请检查网络连接后重试，您的回复尚未保存。',
      submitErrorSave: '您的照片已收到，但回复保存失败，请重试，照片无需重新上传。',
      presenceRequiredError: '请告知我们您是否会出席。',
      eventsRequiredError: '请至少选择一个活动。',
      addrHidden: '地点详情将通过邮件另行告知。',
      deadlineTitle: '回复截止日期已过',
      deadlineMsg: '我们由衷遗憾，无法在这个特别的日子与您相聚。\n\n回复截止日期已过，我们不得不将最终人数提交给各方供应商。我们多么希望能与您共同分享这美好时刻，但遗憾的是，现在已无法再更改安排。\n\n您的缺席将令我们深感遗憾，在这珍贵的一天，我们会想念您。',
    },
  };

  // Localized field getter for block content: bf(block, 'kicker', lang) -> block.kicker_fr / block.kicker_zh, cross-language fallback
  function bf(block, key, lang) {
    const fr = block[`${key}_fr`], zh = block[`${key}_zh`];
    return (lang === 'zh' ? (zh || fr) : (fr || zh)) || '';
  }

  function buildInviteIntro(lang, maxAdults, maxChildren, childrenEnabled) {
    if (lang === 'zh') {
      let s = `您受邀最多携${maxAdults}位成人`;
      if (childrenEnabled && maxChildren > 0) s += `及${maxChildren}位儿童`;
      return s + '出席。';
    }
    const adultWord = maxAdults > 1 ? 'adultes' : 'adulte';
    let s = `Vous êtes invité(s) pour ${maxAdults} ${adultWord}`;
    if (childrenEnabled && maxChildren > 0) {
      const childWord = maxChildren > 1 ? 'enfants' : 'enfant';
      s += ` et ${maxChildren} ${childWord}`;
    }
    return s + ' maximum.';
  }

  // Block types that get a nav link, mapped to the DOM id their builder assigns.
  // hero/teaser are excluded (hero = top of page, teaser = public-only, no #site nav).
  const TYPE_TO_ANCHOR = {
    story: 'histoire', programme: 'programme', infos: 'infos',
    hebergement: 'hebergement', rsvp: 'rsvp', gift: 'cadeau',
    dress: 'dresscode', gallery: 'galerie', contact: 'contact',
  };

  const state = {
    lang: new URLSearchParams(window.location.search).get('lang') === 'zh' ? 'zh' : 'fr',
    access: 'public',
    env: 'sealed',
    menuOpen: false,
    submitted: false,
    isPreview: false,
    dataReady: false,
    guestToken: null,
    rawEvents: [],
    assignedEventIds: [],
    maxAdults: 1,
    maxChildren: 0,
    childrenAllowed: true,
    rsvpDeadline: null,
    hideAddresses: false,
    rsvp: { name: '', email: '', phone: '', adults: 1, children: 0, extraAdults: [], childNames: [], presence: null, events: {}, diet: '', message: '' },
    submitting: false,
    cd: { d: 0, h: 0, m: 0, s: 0, passed: false },
  };

  function localizeEvent(raw, lang) {
    return {
      id: raw.id,
      zh: raw.zh,
      time: lang === 'zh' ? raw.time_zh : raw.time_fr,
      title: lang === 'zh' ? raw.title_zh : raw.title_fr,
      place: lang === 'zh' ? raw.place_zh : raw.place_fr,
      desc: lang === 'zh' ? raw.desc_zh : raw.desc_fr,
    };
  }

  function visibleEvents() {
    return state.rawEvents
      .filter(e => state.assignedEventIds.includes(e.id))
      .sort((a, b) => a.order - b.order)
      .map(e => localizeEvent(e, state.lang));
  }

  async function loadGuestData() {
    let token = '';
    try { token = (new URLSearchParams(window.location.search).get('invite') || '').trim(); } catch (e) {}
    if (!token) { state.access = 'public'; return; }

    try {
      const guestSnap = await getDoc(doc(db, 'guests', token));
      if (!guestSnap.exists()) { state.access = 'public'; return; }
      const guest = guestSnap.data();
      const [eventsSnap, settingsSnap] = await Promise.all([
        getDocs(collection(db, 'events')),
        getDoc(doc(db, 'settings', 'general')).catch(() => null),
      ]);
      state.access = 'guest';
      state.isPreview = !!guest.isPreview;
      state.guestToken = token;
      state.assignedEventIds = guest.assignedEvents || [];
      state.rawEvents = eventsSnap.docs.map(d => ({ id: d.id, ...d.data() }));
      state.maxAdults = guest.maxAdults ?? 1;
      state.maxChildren = guest.maxChildren ?? 0;
      const _cval = settingsSnap && settingsSnap.exists() ? settingsSnap.data().childrenAllowed : true;
      state.childrenAllowed = _cval === false ? false : _cval === 'tolerated' ? 'tolerated' : true;
      const _dl = settingsSnap && settingsSnap.exists() ? settingsSnap.data().rsvpDeadline : null;
      state.rsvpDeadline = _dl || null;
      state.hideAddresses = !!(settingsSnap && settingsSnap.exists() && settingsSnap.data().hideAddresses);
      state.rsvp.email = guest.email || '';
      if (guest.rsvp && (guest.rsvp.status === 'confirmed' || guest.rsvp.status === 'declined')) {
        state.submitted = true;
        state.rsvp = {
          name: guest.rsvp.name || '',
          email: guest.rsvp.email || guest.email || '',
          phone: guest.rsvp.phone || '',
          adults: guest.rsvp.adults ?? 1,
          children: guest.rsvp.children ?? 0,
          extraAdults: guest.rsvp.extraAdultNames || [],
          childNames: guest.rsvp.childNames || [],
          diet: guest.rsvp.diet || '',
          message: guest.rsvp.message || '',
          events: guest.rsvp.confirmedEvents || {},
          presence: guest.rsvp.status === 'declined' ? 'no' : 'yes',
        };
      }
    } catch (e) {
      console.error('Guest lookup failed', e);
      state.access = 'public';
    }
  }

  // Envelope
  const envOverlay = document.getElementById('envelope-overlay');
  function openEnvelope() {
    if (!state.dataReady || state.env !== 'sealed') return;
    state.env = 'opening';
    renderEnvelope();
    setTimeout(() => { state.env = 'closing'; renderEnvelope(); }, 1500);
    setTimeout(() => {
      state.env = 'done';
      renderEnvelope();
      syncScroll();
    }, 2300);
  }
  envOverlay.addEventListener('click', openEnvelope);
  envOverlay.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
      e.preventDefault();
      openEnvelope();
    }
  });

  function renderEnvelope() {
    envOverlay.classList.toggle('env-sealed', state.env === 'sealed');
    envOverlay.classList.toggle('env-opening', state.env === 'opening' || state.env === 'closing' || state.env === 'done');
    envOverlay.classList.toggle('env-closing', state.env === 'closing' || state.env === 'done');
    envOverlay.style.display = state.env === 'done' ? 'none' : 'flex';
    envOverlay.style.cursor = state.env === 'sealed' ? 'pointer' : 'default';
  }

  function showLoading(show) {
    document.getElementById('loading-screen').hidden = !show;
  }

  function revealEnvelope() {
    document.getElementById('envelope-overlay').hidden = false;
  }

  function syncScroll() {
    document.body.style.overflow = state.env !== 'done' ? 'hidden' : '';
  }

  // Chrome text (langBtn + nav)
  function applyText() {
    const L = T[state.lang];
    const langBtn = document.getElementById('lang-btn');
    langBtn.textContent = L.langBtn;
    langBtn.lang = state.lang === 'zh' ? 'fr' : 'zh';
  }

  // Blocks whose builder renders nothing must not get a nav link (dead anchor)
  function isEmptyBlock(b) {
    if (b.type === 'gallery') return !(b.photos || []).some(p => typeof p === 'string' ? p : p && p.url);
    if (b.type === 'infos') return !canSeeAddresses();
    return false;
  }

  function renderNav() {
    const lang = state.lang;
    const navlinks = document.getElementById('navlinks');
    const mobileLinks = document.getElementById('mobile-menu-links');
    navlinks.innerHTML = '';
    mobileLinks.innerHTML = '';
    (cachedBlocks || [])
      .filter(b => b.audience !== 'public' && TYPE_TO_ANCHOR[b.type] && !isEmptyBlock(b))
      .forEach(b => {
        const label = bf(b, 'kicker', lang) || bf(b, 'title', lang);
        if (!label) return;
        const href = '#' + TYPE_TO_ANCHOR[b.type];
        const a = document.createElement('a');
        a.href = href; a.textContent = label;
        navlinks.appendChild(a);
        const a2 = document.createElement('a');
        a2.href = href; a2.textContent = label;
        a2.addEventListener('click', closeMenu);
        mobileLinks.appendChild(a2);
      });
  }

  const burgerBtn = document.getElementById('burger-btn');
  function closeMenu() {
    state.menuOpen = false;
    document.getElementById('mobile-menu').hidden = true;
    burgerBtn.setAttribute('aria-expanded', 'false');
    burgerBtn.focus();
  }
  burgerBtn.setAttribute('aria-controls', 'mobile-menu');
  burgerBtn.setAttribute('aria-expanded', 'false');
  burgerBtn.addEventListener('click', () => {
    state.menuOpen = true;
    document.getElementById('mobile-menu').hidden = false;
    burgerBtn.setAttribute('aria-expanded', 'true');
    document.getElementById('mobile-menu-close').focus();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && state.menuOpen) closeMenu(); });
  document.getElementById('mobile-menu-close').addEventListener('click', closeMenu);
  document.getElementById('nav-brand-link').addEventListener('click', closeMenu);

  // Countdown
  function tick() {
    let diff = TARGET - Date.now();
    if (diff <= 0) {
      state.cd = { d: 0, h: 0, m: 0, s: 0, passed: true };
    } else {
      const d = Math.floor(diff / 86400000); diff -= d * 86400000;
      const h = Math.floor(diff / 3600000); diff -= h * 3600000;
      const m = Math.floor(diff / 60000); diff -= m * 60000;
      const s = Math.floor(diff / 1000);
      state.cd = { d, h, m, s, passed: false };
    }
    renderCountdown();
  }

  function renderCountdown() {
    const L = T[state.lang];
    const cdEl = document.getElementById('countdown');
    const passedEl = document.getElementById('hero-cd-passed');
    if (!cdEl || !passedEl) return;
    if (state.cd.passed) {
      cdEl.hidden = true;
      passedEl.hidden = false;
      passedEl.textContent = L.cdPassed;
      return;
    }
    passedEl.hidden = true;
    cdEl.hidden = false;
    const units = [
      { v: state.cd.d, label: L.cdD },
      { v: state.cd.h, label: L.cdH },
      { v: state.cd.m, label: L.cdM },
      { v: state.cd.s, label: L.cdS },
    ];
    cdEl.innerHTML = units.map(u => `
      <div class="cd-unit">
        <div class="cd-unit-value">${u.v}</div>
        <div class="cd-unit-label">${u.label}</div>
      </div>`).join('');
  }

  // Access view
  function renderAccessView() {
    const isPublic = state.access === 'public';
    document.getElementById('teaser').hidden = !isPublic;
    document.getElementById('site').hidden = isPublic;
  }

  // Language toggle
  function toggleLang() {
    state.lang = state.lang === 'fr' ? 'zh' : 'fr';
    const params = new URLSearchParams(window.location.search);
    if (state.lang === 'zh') params.set('lang', 'zh');
    else params.delete('lang');
    const q = params.toString();
    history.replaceState(null, '', q ? `${location.pathname}?${q}` : location.pathname);
    fullRender();
  }
  document.getElementById('lang-btn').addEventListener('click', toggleLang);

  // RSVP helpers (called from buildRsvpBlock)
  function renderRsvpEventsInto(wrap) {
    wrap.innerHTML = '';
    visibleEvents().forEach(ev => {
      const sel = !!state.rsvp.events[ev.id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rsvp-event-btn' + (sel ? ' selected' : '');
      btn.setAttribute('aria-pressed', String(sel));
      btn.innerHTML = `
        <span class="rsvp-event-check" aria-hidden="true">${sel ? '✓' : ''}</span>
        <span><span class="rsvp-event-title">${ev.title}</span> <span class="rsvp-event-meta">· ${ev.time} · ${ev.place}</span></span>`;
      btn.addEventListener('click', () => {
        state.rsvp.events[ev.id] = !state.rsvp.events[ev.id];
        renderRsvpEventsInto(wrap);
      });
      wrap.appendChild(btn);
    });
  }

  function renderConfirmLine() {
    const L = T[state.lang];
    const el = document.getElementById('rsvp-confirm-line');
    const titleEl = document.getElementById('rsvp-thanks-title');
    if (!el) return;
    const addrEl = document.getElementById('rsvp-addresses-line');
    if (addrEl) {
      addrEl.textContent = L.thankAddresses;
      addrEl.hidden = !(state.hideAddresses && state.rsvp.presence === 'yes');
    }
    if (state.rsvp.presence === 'no') {
      el.textContent = L.confirmDecline;
      if (titleEl) titleEl.textContent = L.thankTitleDecline;
      return;
    }
    if (titleEl) titleEl.textContent = L.thankTitle;
    const chosen = visibleEvents().filter(e => state.rsvp.events[e.id]).map(e => e.title);
    el.textContent = chosen.length ? (L.confirmPrefix + chosen.join(' · ')) : L.confirmNone;
  }

  function isDeadlinePassed() {
    if (!state.rsvpDeadline || state.isPreview) return false;
    return new Date() > new Date(state.rsvpDeadline);
  }

  function canSeeAddresses() {
    if (!state.hideAddresses || state.isPreview) return true;
    return state.submitted && state.rsvp.presence === 'yes';
  }

  function renderRsvpFormState() {
    const form = document.getElementById('rsvp-form');
    const thanks = document.getElementById('rsvp-thanks');
    const deadlineEl = document.getElementById('rsvp-deadline-passed');
    if (!form || !thanks) return;
    const deadlinePassed = isDeadlinePassed() && !state.submitted;
    form.hidden = state.submitted || deadlinePassed;
    thanks.hidden = !state.submitted;
    if (deadlineEl) deadlineEl.hidden = !deadlinePassed;
  }

  // Block type builders
  function buildBlockItem(block, lang) {
    const item = document.createElement('div');
    item.className = 'block-item';
    const title = lang === 'zh'
      ? (block.title_zh || block.title_fr || '')
      : (block.title_fr || block.title_zh || '');
    const titleHtml = title ? `<div class="block-title">${escapeHtml(title)}</div>` : '';
    if (block.type === 'text') {
      const content = lang === 'zh'
        ? (block.content_zh || block.content_fr || '')
        : (block.content_fr || block.content_zh || '');
      item.innerHTML = `${titleHtml}${content ? `<div class="block-content rich-text">${sanitizeHtml(content)}</div>` : ''}`;
    } else if (block.type === 'image') {
      const alt = lang === 'zh' ? (block.alt_zh || block.alt_fr || '') : (block.alt_fr || block.alt_zh || '');
      const caption = lang === 'zh' ? (block.caption_zh || block.caption_fr || '') : (block.caption_fr || block.caption_zh || '');
      item.innerHTML = titleHtml;
      const img = document.createElement('img');
      img.className = 'block-image';
      img.loading = 'lazy';
      img.src = block.image_url || '';
      img.alt = alt;
      item.appendChild(img);
      if (caption) {
        const cap = document.createElement('p');
        cap.className = 'block-caption';
        cap.textContent = caption;
        item.appendChild(cap);
      }
    }
    return item;
  }

  function buildFreeformBlock(block, lang) {
    const section = document.createElement('section');
    section.className = 'section section-cream blocks-section';
    const list = document.createElement('div');
    list.className = 'blocks-list';
    list.appendChild(buildBlockItem(block, lang));
    section.appendChild(list);
    return section;
  }

  function buildTeaserBlock(block, lang) {
    const L = T[lang];
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="teaser-kicker">${escapeHtml(bf(block, 'kicker', lang))}</div>
      <h1 class="teaser-names${lang === 'zh' ? ' cal' : ''}">${lang === 'zh' ? '胡瑞原 <span class="amp-italic">&amp;</span> 苏菲·博耶' : 'Ruiyuan Hu <span class="amp-italic">&amp;</span> Sophie Boyer'}</h1>
      <div class="teaser-zh${lang === 'zh' ? '' : ' cal'}">${lang === 'zh' ? 'Ruiyuan Hu <span class="amp-italic">&amp;</span> Sophie Boyer' : '胡瑞原 <span class="amp-italic">&amp;</span> 苏菲·博耶'}</div>
      <div class="teaser-rule"></div>
      <div class="teaser-date${lang === 'zh' ? ' cal' : ''}">${lang === 'zh' ? '2027年7月24日' : '24 · 07 · 2027'}</div>
      ${lang === 'zh' ? '<div class="teaser-date-sub">24 · 07 · 2027</div>' : ''}
      <div class="teaser-msg rich-text">${sanitizeHtml(bf(block, 'message', lang))}</div>
      <button class="btn-outline" id="lang-btn-teaser">${escapeHtml(L.langBtn)}</button>`;
    wrap.querySelector('#lang-btn-teaser').addEventListener('click', toggleLang);
    return wrap;
  }

  function buildHeroBlock(block, lang) {
    const header = document.createElement('header');
    header.id = 'top';
    header.className = 'hero';
    header.innerHTML = `
      <div class="hero-xi cal" aria-hidden="true">囍</div>
      <svg class="hero-peony" viewBox="-90 -90 180 180" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round">
        <path d="M0 0 C-18 -8 -22 -44 0 -64 C22 -44 18 -8 0 0" transform="rotate(0)"/>
        <path d="M0 0 C-18 -8 -22 -44 0 -64 C22 -44 18 -8 0 0" transform="rotate(60)"/>
        <path d="M0 0 C-18 -8 -22 -44 0 -64 C22 -44 18 -8 0 0" transform="rotate(120)"/>
        <path d="M0 0 C-18 -8 -22 -44 0 -64 C22 -44 18 -8 0 0" transform="rotate(180)"/>
        <path d="M0 0 C-18 -8 -22 -44 0 -64 C22 -44 18 -8 0 0" transform="rotate(240)"/>
        <path d="M0 0 C-18 -8 -22 -44 0 -64 C22 -44 18 -8 0 0" transform="rotate(300)"/>
        <path d="M0 0 C-13 -6 -16 -30 0 -44 C16 -30 13 -6 0 0" transform="rotate(30)"/>
        <path d="M0 0 C-13 -6 -16 -30 0 -44 C16 -30 13 -6 0 0" transform="rotate(90)"/>
        <path d="M0 0 C-13 -6 -16 -30 0 -44 C16 -30 13 -6 0 0" transform="rotate(150)"/>
        <path d="M0 0 C-13 -6 -16 -30 0 -44 C16 -30 13 -6 0 0" transform="rotate(210)"/>
        <path d="M0 0 C-13 -6 -16 -30 0 -44 C16 -30 13 -6 0 0" transform="rotate(270)"/>
        <path d="M0 0 C-13 -6 -16 -30 0 -44 C16 -30 13 -6 0 0" transform="rotate(330)"/>
        <path d="M0 0 C-7 -4 -9 -18 0 -26 C9 -18 7 -4 0 0" transform="rotate(0)"/>
        <path d="M0 0 C-7 -4 -9 -18 0 -26 C9 -18 7 -4 0 0" transform="rotate(72)"/>
        <path d="M0 0 C-7 -4 -9 -18 0 -26 C9 -18 7 -4 0 0" transform="rotate(144)"/>
        <path d="M0 0 C-7 -4 -9 -18 0 -26 C9 -18 7 -4 0 0" transform="rotate(216)"/>
        <path d="M0 0 C-7 -4 -9 -18 0 -26 C9 -18 7 -4 0 0" transform="rotate(288)"/>
        <circle cx="0" cy="0" r="5.5"/>
        <line x1="0" y1="-5.5" x2="-2.5" y2="-13"/><circle cx="-2.5" cy="-13.5" r="1.2" fill="currentColor"/>
        <line x1="0" y1="-5.5" x2="0" y2="-14"/><circle cx="0" cy="-14.5" r="1.2" fill="currentColor"/>
        <line x1="0" y1="-5.5" x2="2.5" y2="-13"/><circle cx="2.5" cy="-13.5" r="1.2" fill="currentColor"/>
        <line x1="0" y1="-5.5" x2="-5" y2="-10"/><circle cx="-5.5" cy="-10" r="1.2" fill="currentColor"/>
        <line x1="0" y1="-5.5" x2="5" y2="-10"/><circle cx="5.5" cy="-10" r="1.2" fill="currentColor"/>
      </svg>
      <div class="hero-content">
        <div class="monogram">
          <div class="monogram-ring monogram-ring-1"></div>
          <div class="monogram-ring monogram-ring-2"></div>
          <div class="monogram-dot dot-top"></div>
          <div class="monogram-dot dot-bottom"></div>
          <div class="monogram-dot dot-left"></div>
          <div class="monogram-dot dot-right"></div>
          <div class="monogram-letters">S<span class="amp-sm">&amp;</span>R</div>
          <div class="cal monogram-xi" aria-hidden="true">囍</div>
        </div>
        <div class="kicker hero-kicker">${escapeHtml(bf(block, 'kicker', lang))}</div>
        <h1 class="hero-names">
          ${lang === 'zh'
            ? `<span class="hero-name cal">胡瑞原 <span class="hero-amp">&amp;</span> 苏菲·博耶</span>`
            : `<span class="hero-name">Ruiyuan Hu</span><span class="cal hero-amp">&amp;</span><span class="hero-name">Sophie Boyer</span>`}
        </h1>
        <div class="hero-zh${lang === 'zh' ? '' : ' cal'}">${lang === 'zh' ? 'Ruiyuan Hu <span class="amp-italic">&amp;</span> Sophie Boyer' : '胡瑞原 <span class="amp-italic">&amp;</span> 苏菲·博耶'}</div>
        <div class="hero-date-row">
          <span class="rule"></span>
          <span class="hero-date${lang === 'zh' ? ' cal' : ''}">
            ${lang === 'zh' ? '2027年7月24日' : '24 JUILLET 2027'}
          </span>
          <span class="rule"></span>
        </div>
        <p class="hero-place">${escapeHtml(bf(block, 'place', lang))}</p>
        <div class="hero-fusion-row">
          <span class="rule rule-sm"></span>
          <span class="hero-fusion">${escapeHtml(bf(block, 'fusion', lang))}</span>
          <span class="rule rule-sm"></span>
        </div>
      </div>
      <div class="hero-cd-passed cal" id="hero-cd-passed" hidden></div>
      <div class="countdown" id="countdown"></div>`;
    return header;
  }

  function buildStoryBlock(block, lang) {
    const section = document.createElement('section');
    section.id = 'histoire';
    section.className = 'section section-cream section-toile';
    section.innerHTML = `
      <svg class="toile-bg" preserveAspectRatio="xMidYMid slice">
        <defs>
          <pattern id="toile" width="180" height="180" patternUnits="userSpaceOnUse">
            <g fill="none" stroke="#2B4A8B" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round">
              <path d="M30 176 C55 146 40 116 70 100 C58 78 78 56 66 38"></path>
              <path d="M70 100 C86 94 96 104 90 118 C80 120 70 112 70 100Z"></path>
              <path d="M52 132 C40 124 40 110 52 104 C60 114 60 126 52 132Z"></path>
              <circle cx="66" cy="34" r="5"></circle>
              <path d="M66 34 L66 24 M66 34 L57 29 M66 34 L75 29 M66 34 L59 41 M66 34 L73 41"></path>
              <path d="M124 22 C144 47 132 76 154 92"></path>
              <path d="M154 92 C164 86 174 94 170 106 C160 108 154 100 154 92Z"></path>
              <circle cx="124" cy="18" r="4"></circle>
              <path d="M124 18 L124 10 M124 18 L117 14 M124 18 L131 14"></path>
              <path d="M104 148 q9 -9 18 0 q-9 -5 -18 0Z"></path>
            </g>
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#toile)"></rect>
      </svg>
      <div class="section-inner section-narrow">
        <div class="cal section-glyph">缘</div>
        <div class="kicker">${escapeHtml(bf(block, 'kicker', lang))}</div>
        <h2 class="section-title">${escapeHtml(bf(block, 'title', lang))}</h2>
        <div class="divider"><svg width="76" height="10" viewBox="0 0 76 10" fill="none" stroke="#C1993F" stroke-width="1" stroke-linecap="round"><path d="M2 5 Q14 -2 26 5 T50 5 T74 5"></path><path d="M2 5 Q14 12 26 5 T50 5 T74 5" opacity=".55"></path></svg><span class="divider-diamond divider-diamond-blue"><span class="divider-diamond-inner"></span></span><svg width="76" height="10" viewBox="0 0 76 10" fill="none" stroke="#C1993F" stroke-width="1" stroke-linecap="round" style="transform:scaleX(-1)"><path d="M2 5 Q14 -2 26 5 T50 5 T74 5"></path><path d="M2 5 Q14 12 26 5 T50 5 T74 5" opacity=".55"></path></svg></div>
        <div class="section-text rich-text">${sanitizeHtml(bf(block, 'p1', lang))}</div>
        <div class="section-text rich-text">${sanitizeHtml(bf(block, 'p2', lang))}</div>
      </div>`;
    return section;
  }

  function buildProgrammeBlock(block, lang) {
    const section = document.createElement('section');
    section.id = 'programme';
    section.className = block.bgColor === 'blue' ? 'section section-navy' : 'section section-bordeaux';
    section.innerHTML = `
      <div class="prog-xi cal" aria-hidden="true">囍</div>
      <div class="section-inner section-narrow" style="margin-bottom:56px">
        <div class="kicker kicker-light">${escapeHtml(bf(block, 'kicker', lang))}</div>
        <h2 class="section-title section-title-light">${escapeHtml(bf(block, 'title', lang))}</h2>
        <div class="divider" style="margin-top:22px"><svg width="76" height="10" viewBox="0 0 76 10" fill="none" stroke="#C1993F" stroke-width="1" stroke-linecap="round"><path d="M2 5 Q14 -2 26 5 T50 5 T74 5"></path><path d="M2 5 Q14 12 26 5 T50 5 T74 5" opacity=".55"></path></svg><span class="divider-diamond divider-diamond-blue2"><span class="divider-diamond-inner"></span></span><svg width="76" height="10" viewBox="0 0 76 10" fill="none" stroke="#C1993F" stroke-width="1" stroke-linecap="round" style="transform:scaleX(-1)"><path d="M2 5 Q14 -2 26 5 T50 5 T74 5"></path><path d="M2 5 Q14 12 26 5 T50 5 T74 5" opacity=".55"></path></svg></div>
        <div class="section-sub rich-text">${sanitizeHtml(bf(block, 'subtitle', lang))}</div>
      </div>
      <div class="prog-list" id="prog-list"></div>`;
    const list = section.querySelector('#prog-list');
    visibleEvents().forEach(ev => {
      const item = document.createElement('div');
      item.className = 'prog-item';
      item.innerHTML = `
        <div class="prog-time-col">
          <div class="prog-time">${ev.time}</div>
          <div class="cal prog-zh">${ev.zh}</div>
        </div>
        <div class="prog-body">
          <h3 class="prog-title">${ev.title}</h3>
          ${canSeeAddresses() ? `<div class="prog-place">${ev.place}</div>` : ''}
          <div class="prog-desc rich-text">${sanitizeHtml(ev.desc)}</div>
        </div>`;
      list.appendChild(item);
    });
    return section;
  }

  function buildInfosBlock(block, lang) {
    if (!canSeeAddresses()) return null;
    const L = T[lang];
    const section = document.createElement('section');
    section.id = 'infos';
    section.className = 'section section-cream';
    section.innerHTML = `
      <div class="section-inner section-wide" style="margin-bottom:52px">
        <div class="kicker">${escapeHtml(bf(block, 'kicker', lang))}</div>
        <h2 class="section-title">${escapeHtml(bf(block, 'title', lang))}</h2>
        <div class="divider" style="margin-top:24px"><svg width="76" height="10" viewBox="0 0 76 10" fill="none" stroke="#C1993F" stroke-width="1" stroke-linecap="round"><path d="M2 5 Q14 -2 26 5 T50 5 T74 5"></path><path d="M2 5 Q14 12 26 5 T50 5 T74 5" opacity=".55"></path></svg><span class="divider-diamond divider-diamond-blue"><span class="divider-diamond-inner"></span></span><svg width="76" height="10" viewBox="0 0 76 10" fill="none" stroke="#C1993F" stroke-width="1" stroke-linecap="round" style="transform:scaleX(-1)"><path d="M2 5 Q14 -2 26 5 T50 5 T74 5"></path><path d="M2 5 Q14 12 26 5 T50 5 T74 5" opacity=".55"></path></svg></div>
      </div>
      <div class="places-grid" id="places-grid"></div>`;
    const mapBtnLabel = escapeHtml(bf(block, 'mapBtnLabel', lang));
    const grid = section.querySelector('#places-grid');
    (block.places || []).filter(p => {
      const ids = Array.isArray(p.eventIds) ? p.eventIds : [];
      return ids.length === 0 || ids.some(id => state.assignedEventIds.includes(id));
    }).forEach(p => {
      const name = lang === 'zh' ? (p.name_zh || p.name_fr) : (p.name_fr || p.name_zh);
      const addr = lang === 'zh' ? (p.addr_zh || p.addr_fr) : (p.addr_fr || p.addr_zh);
      const card = document.createElement('div');
      card.className = 'place-card';
      card.innerHTML = `
        <div class="cal place-zh">${escapeHtml(p.zh || '')}</div>
        <h3 class="place-name">${escapeHtml(name || '')}</h3>
        ${canSeeAddresses()
          ? `<p class="place-addr">${escapeHtml(addr || '')}</p>
        ${(() => { const note = lang === 'zh' ? (p.note_zh || p.note_fr) : (p.note_fr || p.note_zh); return note ? `<p class="place-note">${escapeHtml(note)}</p>` : ''; })()}
        <a href="${escapeHtml(p.mapUrl || '#')}" target="_blank" rel="noopener" class="place-map-btn">${mapBtnLabel}</a>`
          : `<p class="place-addr place-addr-hidden">${escapeHtml(L.addrHidden)}</p>`
        }`;
      grid.appendChild(card);
    });
    return section;
  }

  function buildHebergementBlock(block, lang) {
    const section = document.createElement('section');
    section.id = 'hebergement';
    section.className = 'section section-cream-grad';
    section.innerHTML = `
      <div class="section-inner section-wide" style="margin-bottom:20px">
        <div class="kicker">${escapeHtml(bf(block, 'kicker', lang))}</div>
        <h2 class="section-title">${escapeHtml(bf(block, 'title', lang))}</h2>
        <div class="divider" style="margin:24px auto 4px"><svg width="76" height="10" viewBox="0 0 76 10" fill="none" stroke="#C1993F" stroke-width="1" stroke-linecap="round"><path d="M2 5 Q14 -2 26 5 T50 5 T74 5"></path><path d="M2 5 Q14 12 26 5 T50 5 T74 5" opacity=".55"></path></svg><span class="divider-diamond divider-diamond-blue"><span class="divider-diamond-inner"></span></span><svg width="76" height="10" viewBox="0 0 76 10" fill="none" stroke="#C1993F" stroke-width="1" stroke-linecap="round" style="transform:scaleX(-1)"><path d="M2 5 Q14 -2 26 5 T50 5 T74 5"></path><path d="M2 5 Q14 12 26 5 T50 5 T74 5" opacity=".55"></path></svg></div>
        <div class="section-text-narrow rich-text">${sanitizeHtml(bf(block, 'intro', lang))}</div>
      </div>
      <div class="hotels-grid" id="hotels-grid"></div>
      <div class="shuttle-box${block.bgColor === 'blue' ? ' shuttle-box-navy' : ''}">
        <div class="cal shuttle-glyph">车</div>
        <div class="rich-text">${sanitizeHtml(bf(block, 'shuttle', lang))}</div>
      </div>`;
    const grid = section.querySelector('#hotels-grid');
    (block.hotels || []).forEach(h => {
      const tag = lang === 'zh' ? (h.tag_zh || h.tag_fr) : (h.tag_fr || h.tag_zh);
      const name = lang === 'zh' ? (h.name_zh || h.name_fr) : (h.name_fr || h.name_zh);
      const desc = lang === 'zh' ? (h.desc_zh || h.desc_fr) : (h.desc_fr || h.desc_zh);
      const card = document.createElement('div');
      card.className = 'hotel-card';
      card.innerHTML = `
        <div class="hotel-tag">${escapeHtml(tag || '')}</div>
        <h3 class="hotel-name">${escapeHtml(name || '')}</h3>
        <p class="hotel-desc">${escapeHtml(desc || '')}</p>`;
      grid.appendChild(card);
    });
    return section;
  }

  async function uploadPhotos(files, guestToken, progressEl, L, guestName, onProgress) {
    if (!files.length) return [];
    progressEl.hidden = false;
    const urls = [];
    let done = 0;
    const updateProgress = () => {
      progressEl.textContent = `${L.fPhotosUploading} ${done} ${L.fPhotosOf} ${files.length}…`;
      if (onProgress) onProgress(done, files.length);
    };
    updateProgress();

    const safePerson = (guestName || guestToken).replace(/[^a-zA-Z0-9À-ɏ一-鿿._-]/g, '_').slice(0, 40);
    let idx = 1;

    for (const file of files) {
      try {
        const safeOriginal = file.name.replace(/[^a-zA-Z0-9À-ɏ._-]/g, '_');
        const driveName = `${safePerson}-${String(idx).padStart(2, '0')}-${safeOriginal}`;
        const res = await fetch('/api/upload-to-drive', {
          method: 'POST',
          headers: {
            'Content-Type': file.type,
            'x-file-name': driveName,
            'x-guest-token': guestToken,
          },
          body: file,
        });
        idx++;
        if (res.ok) {
          const { url } = await res.json();
          if (url) urls.push(url);
        }
      } catch (_) {}
      done++;
      updateProgress();
    }

    progressEl.textContent = urls.length === files.length ? L.fPhotosDone : L.fPhotosError;
    return urls;
  }

  function buildRsvpBlock(block, lang) {
    const L = T[lang];
    const section = document.createElement('section');
    section.id = 'rsvp';
    section.className = block.bgColor === 'blue' ? 'section section-navy-radial' : 'section section-bordeaux-radial';
    section.innerHTML = `
      <div class="rsvp-xi cal" aria-hidden="true">囍</div>
      <div class="section-inner section-form">
        <div class="section-inner section-narrow" style="margin-bottom:40px">
          <div class="kicker kicker-light">${escapeHtml(bf(block, 'kicker', lang))}</div>
          <h2 class="section-title section-title-light">${escapeHtml(bf(block, 'title', lang))}</h2>
          <div class="section-sub rich-text">${sanitizeHtml(bf(block, 'intro', lang))}</div>
        </div>

        <form id="rsvp-form" class="rsvp-form" novalidate>
          <label class="field">
            <span class="field-label">${escapeHtml(L.fName)} *</span>
            <input id="r-name" type="text" required autocomplete="name" placeholder="${escapeHtml(L.fNamePh)}" value="${escapeHtml(state.rsvp.name)}">
          </label>
          <label class="field">
            <span class="field-label">${escapeHtml(L.fEmail)} *</span>
            <input id="r-email" type="email" required autocomplete="email" placeholder="${escapeHtml(L.fEmailPh)}" value="${escapeHtml(state.rsvp.email)}">
          </label>
          <label class="field">
            <span class="field-label">${escapeHtml(L.fPhone)} *</span>
            <input id="r-phone" type="tel" required autocomplete="tel" placeholder="${escapeHtml(L.fPhonePh)}" value="${escapeHtml(state.rsvp.phone)}">
          </label>

          <div class="field">
            <span class="field-label">${escapeHtml(L.fPresenceQ)} *</span>
            <div class="rsvp-toggle">
              <button type="button" class="rsvp-toggle-btn" data-val="yes" aria-pressed="false">${escapeHtml(L.yesLabel)}</button>
              <button type="button" class="rsvp-toggle-btn" data-val="no" aria-pressed="false">${escapeHtml(L.noLabel)}</button>
            </div>
          </div>

          <div id="rsvp-presence-yes" hidden>
            <p class="rsvp-invite-intro">${escapeHtml(buildInviteIntro(lang, state.maxAdults, state.maxChildren, state.childrenAllowed))}</p>
            <h4 class="rsvp-section-heading">${escapeHtml(L.fSectionWho)}</h4>
            <div class="field field-row">
              <label class="field">
                <span class="field-label">${escapeHtml(L.fAdults)} (${escapeHtml(L.maxWord)} ${state.maxAdults}) *</span>
                <input id="r-adults" type="number" min="1" max="${state.maxAdults}" value="${escapeHtml(String(Math.min(Number(state.rsvp.adults) || 1, state.maxAdults)))}">
              </label>
              ${state.childrenAllowed !== false && state.maxChildren > 0 ? `
              <label class="field">
                <span class="field-label">${escapeHtml(L.fChildren)} (${escapeHtml(L.maxWord)} ${state.maxChildren}) *</span>
                <input id="r-children" type="number" min="0" max="${state.maxChildren}" value="${escapeHtml(String(Math.min(Number(state.rsvp.children) || 0, state.maxChildren)))}">
              </label>` : ''}
            </div>
            ${state.childrenAllowed === 'tolerated' && state.maxChildren > 0 ? `
            <div id="rsvp-children-notice" class="rsvp-children-notice" ${(state.rsvp.children || 0) > 0 ? '' : 'hidden'}>${L.childrenTolerated.split('\n\n').map(p => `<p>${escapeHtml(p)}</p>`).join('')}</div>` : ''}
            <p id="rsvp-extra-cap-reminder" class="field-hint" hidden></p>
            <div id="rsvp-extra-people"></div>
            <h4 class="rsvp-section-heading">${escapeHtml(L.fSectionWhen)}</h4>
            <div class="field">
              <span class="field-label">${escapeHtml(L.fPresence)} *</span>
              <div id="rsvp-events" class="rsvp-events"></div>
            </div>
            <h4 class="rsvp-section-heading">${escapeHtml(L.fSectionDetails)}</h4>
            <label class="field">
              <span class="field-label">${escapeHtml(L.fDiet)}</span>
              <input id="r-diet" type="text" placeholder="${escapeHtml(L.fDietPh)}" value="${escapeHtml(state.rsvp.diet)}">
            </label>
          </div>

          <label class="field">
            <span class="field-label">${escapeHtml(L.fMsg)}${state.rsvp.presence === 'no' ? '' : ' *'}</span>
            <textarea id="r-msg" rows="3" ${state.rsvp.presence === 'no' ? '' : 'required'} placeholder="${escapeHtml(L.fMsgPh)}">${escapeHtml(state.rsvp.message)}</textarea>
          </label>

          <div class="field">
            <span class="field-label">${escapeHtml(L.fPhotos)}</span>
            <span class="field-hint">${escapeHtml(L.fPhotosHint)}</span>
            <input id="r-photos" type="file" accept="image/*,video/*" multiple style="display:none">
            <div id="r-photos-list" class="photos-list"></div>
            <button type="button" id="r-photos-add" class="photos-add-btn">${escapeHtml(L.fPhotosAdd)}</button>
            <p class="field-hint field-hint-fallback">${escapeHtml(L.fPhotosFallback)}</p>
            <div id="r-photos-progress" class="photos-progress" hidden></div>
          </div>

          <p id="rsvp-error" class="rsvp-error" role="alert" aria-live="assertive" hidden></p>
          <button type="submit" class="btn-submit">${escapeHtml(L.fSubmit)}</button>
        </form>

        <div id="rsvp-thanks" class="rsvp-thanks" role="status" aria-live="polite" hidden>
          <div class="cal rsvp-thanks-glyph" aria-hidden="true">囍</div>
          <h3 id="rsvp-thanks-title" class="rsvp-thanks-title">${escapeHtml(L.thankTitle)}</h3>
          <p id="rsvp-confirm-line" class="rsvp-confirm-line"></p>
          <p id="rsvp-addresses-line" class="rsvp-confirm-line" hidden></p>
          <button id="rsvp-edit-btn" class="btn-outline">${escapeHtml(L.editBtn)}</button>
        </div>

        <div id="rsvp-deadline-passed" class="rsvp-deadline-passed" hidden>
          <div class="cal rsvp-thanks-glyph" aria-hidden="true">谢</div>
          <h3 class="rsvp-thanks-title">${escapeHtml(L.deadlineTitle)}</h3>
          <div class="rsvp-confirm-line">${L.deadlineMsg.split('\n\n').map(p => `<p>${escapeHtml(p)}</p>`).join('')}</div>
        </div>
      </div>`;

    const form = section.querySelector('#rsvp-form');
    const presenceYesEl = section.querySelector('#rsvp-presence-yes');
    const extraPeopleEl = section.querySelector('#rsvp-extra-people');
    const toggleBtns = section.querySelectorAll('.rsvp-toggle-btn');

    function renderExtraPeople() {
      const adults = Math.max(1, Math.min(Number(state.rsvp.adults) || 1, state.maxAdults));
      const children = state.childrenAllowed !== false ? Math.max(0, Math.min(Number(state.rsvp.children) || 0, state.maxChildren)) : 0;
      state.rsvp.adults = adults;
      state.rsvp.children = children;
      const extraAdultsCount = Math.max(0, adults - 1);

      while (state.rsvp.extraAdults.length < extraAdultsCount) state.rsvp.extraAdults.push('');
      state.rsvp.extraAdults.length = extraAdultsCount;
      while (state.rsvp.childNames.length < children) state.rsvp.childNames.push('');
      state.rsvp.childNames.length = children;

      const capReminder = section.querySelector('#rsvp-extra-cap-reminder');
      if (capReminder) {
        const hasExtra = extraAdultsCount > 0 || children > 0;
        capReminder.hidden = !hasExtra;
        if (hasExtra) capReminder.textContent = buildInviteIntro(state.lang, state.maxAdults, state.maxChildren, state.childrenAllowed);
      }

      extraPeopleEl.innerHTML = '';
      state.rsvp.extraAdults.forEach((val, i) => {
        const label = document.createElement('label');
        label.className = 'field';
        label.innerHTML = `<span class="field-label">${escapeHtml(L.fExtraAdult)} ${i + 2} *</span><input type="text" required placeholder="${escapeHtml(L.fNamePh)}" value="${escapeHtml(val)}">`;
        label.querySelector('input').addEventListener('input', e => state.rsvp.extraAdults[i] = e.target.value);
        extraPeopleEl.appendChild(label);
      });
      if (state.childrenAllowed !== false) {
        state.rsvp.childNames.forEach((val, i) => {
          const label = document.createElement('label');
          label.className = 'field';
          label.innerHTML = `<span class="field-label">${escapeHtml(L.fChildName)} ${i + 1} *</span><input type="text" required placeholder="${escapeHtml(L.fNamePh)}" value="${escapeHtml(val)}">`;
          label.querySelector('input').addEventListener('input', e => state.rsvp.childNames[i] = e.target.value);
          extraPeopleEl.appendChild(label);
        });
      }
    }

    function setPresence(val) {
      state.rsvp.presence = val;
      toggleBtns.forEach(b => {
        const active = b.dataset.val === val;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      const savedScrollY = window.scrollY;
      presenceYesEl.hidden = val !== 'yes';
      const msgInput = section.querySelector('#r-msg');
      const msgLabel = section.querySelector('#r-msg')?.closest('.field')?.querySelector('.field-label');
      if (msgInput) msgInput.required = val !== 'no';
      if (msgLabel) msgLabel.textContent = L.fMsg + (val === 'no' ? '' : ' *');
      if (val === 'yes') {
        renderExtraPeople();
        window.scrollTo({ top: savedScrollY, behavior: 'instant' });
      }
    }

    toggleBtns.forEach(b => b.addEventListener('click', () => setPresence(b.dataset.val)));
    if (state.rsvp.presence) setPresence(state.rsvp.presence);

    section.querySelector('#r-name').addEventListener('input', e => state.rsvp.name = e.target.value);
    section.querySelector('#r-email').addEventListener('input', e => state.rsvp.email = e.target.value);
    section.querySelector('#r-phone').addEventListener('input', e => state.rsvp.phone = e.target.value);
    section.querySelector('#r-adults').addEventListener('input', e => {
      const v = Math.max(1, Math.min(Number(e.target.value) || 1, state.maxAdults));
      e.target.value = v;
      state.rsvp.adults = v;
      renderExtraPeople();
    });
    const childrenInput = section.querySelector('#r-children');
    if (childrenInput) {
      childrenInput.addEventListener('input', e => {
        const v = Math.max(0, Math.min(Number(e.target.value) || 0, state.maxChildren));
        e.target.value = v;
        state.rsvp.children = v;
        renderExtraPeople();
        const notice = section.querySelector('#rsvp-children-notice');
        if (notice) notice.hidden = v === 0;
      });
    }
    section.querySelector('#r-diet').addEventListener('input', e => state.rsvp.diet = e.target.value);
    section.querySelector('#r-msg').addEventListener('input', e => state.rsvp.message = e.target.value);

    const photosInput = section.querySelector('#r-photos');
    const photosListEl = section.querySelector('#r-photos-list');
    let selectedFiles = [];

    function renderPhotosList() {
      photosListEl.innerHTML = '';
      selectedFiles.forEach((file, i) => {
        const item = document.createElement('div');
        item.className = 'photos-file-item';
        const name = document.createElement('span');
        name.className = 'photos-file-name';
        name.textContent = file.name;
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'photos-file-remove';
        remove.textContent = '✕';
        remove.addEventListener('click', () => { selectedFiles.splice(i, 1); renderPhotosList(); });
        item.appendChild(name);
        item.appendChild(remove);
        photosListEl.appendChild(item);
      });
    }

    section.querySelector('#r-photos-add').addEventListener('click', () => photosInput.click());
    photosInput.addEventListener('change', () => {
      Array.from(photosInput.files).forEach(file => {
        if (selectedFiles.length < 30 && !selectedFiles.some(f => f.name === file.name && f.size === file.size)) {
          selectedFiles.push(file);
        }
      });
      photosInput.value = '';
      renderPhotosList();
    });

    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (state.submitting || !state.guestToken || state.isPreview) return;
      const submitBtn = section.querySelector('.btn-submit');
      const errEl = section.querySelector('#rsvp-error');
      errEl.hidden = true;

      if (!form.checkValidity()) { form.reportValidity(); return; }
      if (!state.rsvp.presence) { errEl.textContent = L.presenceRequiredError; errEl.hidden = false; return; }
      if (state.rsvp.presence === 'yes' && !Object.values(state.rsvp.events).some(Boolean)) {
        errEl.textContent = L.eventsRequiredError; errEl.hidden = false; return;
      }

      state.submitting = true;
      submitBtn.disabled = true;
      const photoFiles = selectedFiles.slice(0, 30);
      const setSubmitProgress = (done, total) => {
        submitBtn.innerHTML = `<span class="btn-spinner"></span><span class="btn-submit-label">${L.fSubmitting}<br><span class="btn-progress-count">${done} ${L.fPhotosOf} ${total}</span></span>`;
      };
      if (photoFiles.length > 0) {
        submitBtn.innerHTML = `<span class="btn-spinner"></span><span class="btn-submit-label">${L.fSubmitting}</span>`;
      }
      let photoUrls;
      try {
        const progressEl = section.querySelector('#r-photos-progress');
        photoUrls = await uploadPhotos(photoFiles, state.guestToken, progressEl, L, state.rsvp.name, photoFiles.length > 0 ? setSubmitProgress : null);
      } catch (err) {
        console.error('RSVP photo upload failed', err);
        errEl.textContent = L.submitErrorPhotos;
        errEl.hidden = false;
        state.submitting = false;
        submitBtn.disabled = false;
        submitBtn.innerHTML = escapeHtml(L.fSubmit);
        return;
      }
      try {
        const rsvp = state.rsvp.presence === 'no'
          ? { status: 'declined', name: state.rsvp.name, email: state.rsvp.email, phone: state.rsvp.phone, adults: 0, children: 0, extraAdultNames: [], childNames: [], diet: '', message: state.rsvp.message, confirmedEvents: {}, photoUrls, respondedAt: new Date().toISOString() }
          : { status: 'confirmed', name: state.rsvp.name, email: state.rsvp.email, phone: state.rsvp.phone, adults: Number(state.rsvp.adults) || 0, children: Number(state.rsvp.children) || 0, extraAdultNames: [...state.rsvp.extraAdults], childNames: [...state.rsvp.childNames], diet: state.rsvp.diet, message: state.rsvp.message, confirmedEvents: state.rsvp.events, photoUrls, respondedAt: new Date().toISOString() };
        await updateDoc(doc(db, 'guests', state.guestToken), { rsvp });
        sendRsvpEmails(rsvp);
        state.submitted = true;
        fullRender();
      } catch (err) {
        console.error('RSVP save failed', err);
        errEl.textContent = photoFiles.length > 0 ? L.submitErrorSave : T[state.lang].submitError;
        errEl.hidden = false;
      } finally {
        state.submitting = false;
        submitBtn.disabled = false;
        submitBtn.innerHTML = escapeHtml(L.fSubmit);
      }
    });
    section.querySelector('#rsvp-edit-btn').addEventListener('click', () => {
      state.submitted = false;
      fullRender();
    });
    renderRsvpEventsInto(section.querySelector('#rsvp-events'));
    return section;
  }

  function buildGiftBlock(block, lang) {
    const section = document.createElement('section');
    section.className = 'section section-cream';
    section.innerHTML = `
      <div class="cadeau-grid">
        <div id="cadeau" class="card-cadeau">
          <div class="cal card-glyph">${escapeHtml(block.glyph || '礼')}</div>
          <div class="kicker">${escapeHtml(bf(block, 'kicker', lang))}</div>
          <h3 class="card-title">${escapeHtml(bf(block, 'title', lang))}</h3>
          <div class="card-text rich-text">${sanitizeHtml(bf(block, 'text', lang))}</div>
        </div>
      </div>`;
    return section;
  }

  function buildDressBlock(block, lang) {
    const section = document.createElement('section');
    section.className = 'section section-cream';
    const cardClass = block.bgColor === 'blue' ? 'card-dresscode card-dresscode-navy' : 'card-dresscode';
    section.innerHTML = `
      <div class="cadeau-grid">
        <div id="dresscode" class="${cardClass}">
          <div class="cal card-glyph card-glyph-gold">衣</div>
          <div class="kicker kicker-light">${escapeHtml(bf(block, 'kicker', lang))}</div>
          <h3 class="card-title card-title-light">${escapeHtml(bf(block, 'title', lang))}</h3>
          <div class="card-text card-text-light rich-text">${sanitizeHtml(bf(block, 'text', lang))}</div>
          <div class="avoid-label">${lang === 'zh' ? '请勿穿着以下颜色' : 'Couleurs à éviter'}</div>
          <div id="avoid-colors" class="avoid-colors"></div>
        </div>
      </div>`;
    const wrap = section.querySelector('#avoid-colors');
    (block.avoidColors || []).forEach(c => {
      const label = lang === 'zh' ? (c.label_zh || c.label_fr) : (c.label_fr || c.label_zh);
      const chip = document.createElement('span');
      chip.className = 'avoid-chip';
      chip.innerHTML = `<span class="avoid-swatch" style="background:${escapeHtml(c.hex || '')}"></span><span class="avoid-chip-label">${escapeHtml(label || '')}</span>`;
      wrap.appendChild(chip);
    });
    return section;
  }

  function buildGalleryBlock(block, lang) {
    const section = document.createElement('section');
    section.id = 'galerie';
    section.className = 'section section-cream-grad2';
    section.innerHTML = `
      <div class="section-inner section-wide" style="margin-bottom:44px">
        <div class="kicker">${escapeHtml(bf(block, 'kicker', lang))}</div>
        <h2 class="section-title">${escapeHtml(bf(block, 'title', lang))}</h2>
        <div class="divider" style="margin-top:24px"><svg width="76" height="10" viewBox="0 0 76 10" fill="none" stroke="#C1993F" stroke-width="1" stroke-linecap="round"><path d="M2 5 Q14 -2 26 5 T50 5 T74 5"></path><path d="M2 5 Q14 12 26 5 T50 5 T74 5" opacity=".55"></path></svg><span class="divider-diamond divider-diamond-blue"><span class="divider-diamond-inner"></span></span><svg width="76" height="10" viewBox="0 0 76 10" fill="none" stroke="#C1993F" stroke-width="1" stroke-linecap="round" style="transform:scaleX(-1)"><path d="M2 5 Q14 -2 26 5 T50 5 T74 5"></path><path d="M2 5 Q14 12 26 5 T50 5 T74 5" opacity=".55"></path></svg></div>
        <div class="section-text-narrow rich-text">${sanitizeHtml(bf(block, 'hint', lang))}</div>
      </div>
      <div class="gallery-grid" id="gallery-grid"></div>`;
    const galleryGrid = section.querySelector('#gallery-grid');
    if (isEmptyBlock(block)) return null;
    (block.photos || []).forEach((p, i) => {
      const url = typeof p === 'string' ? p : p.url;
      const alt = (typeof p === 'object' && p.alt) ? p.alt : `Photo ${i + 1}`;
      if (!url) return;
      const slot = document.createElement('div');
      slot.className = 'gallery-slot';
      slot.innerHTML = `<img src="${escapeHtml(url)}" alt="${escapeHtml(alt)}" loading="lazy">`;
      galleryGrid.appendChild(slot);
    });
    return section;
  }

  function buildContactBlock(block, lang) {
    const footer = document.createElement('footer');
    footer.id = 'contact';
    footer.className = 'footer';
    footer.innerHTML = `
      <div class="footer-xi cal" aria-hidden="true">囍</div>
      <div class="footer-inner">
        <div class="footer-monogram">
          <div class="footer-monogram-ring footer-monogram-ring-1"></div>
          <div class="footer-monogram-ring footer-monogram-ring-2"></div>
          <div class="footer-monogram-letters">S<span class="amp-sm">&amp;</span>R</div>
          <div class="cal footer-monogram-xi" aria-hidden="true">囍</div>
        </div>
        <h2 class="footer-title">${escapeHtml(bf(block, 'title', lang))}</h2>
        <div class="footer-text rich-text">${sanitizeHtml(bf(block, 'text', lang))}</div>
        <div class="footer-contacts">
          ${block.email && !block.email.includes('example.com') ? `<a href="mailto:${escapeHtml(block.email)}" class="footer-email">✉︎ ${escapeHtml(block.email)}</a>` : ''}
          ${block.phone && !block.phone.includes('00 00 00') ? `<span class="footer-phone">☎ ${escapeHtml(block.phone)}</span>` : ''}
        </div>
        <div class="footer-rule"></div>
        <div class="footer-names">${escapeHtml(block.names || 'Ruiyuan Hu & Sophie Boyer').replace(/&amp;/g, '<span class="amp">&amp;</span>')}</div>
        <div class="footer-date">${escapeHtml(block.dateLocation || '24 · 07 · 2027 · LOGNES')}</div>
      </div>`;
    return footer;
  }

  const BLOCK_BUILDERS = {
    text: buildFreeformBlock,
    image: buildFreeformBlock,
    teaser: buildTeaserBlock,
    hero: buildHeroBlock,
    story: buildStoryBlock,
    programme: buildProgrammeBlock,
    infos: buildInfosBlock,
    hebergement: buildHebergementBlock,
    rsvp: buildRsvpBlock,
    gift: buildGiftBlock,
    dress: buildDressBlock,
    gallery: buildGalleryBlock,
    contact: buildContactBlock,
  };

  let cachedBlocks = null;

  async function fetchBlocks() {
    const snap = await getDocs(
      query(collection(db, 'blocks'), where('visible', '==', true), orderBy('order'))
    );
    cachedBlocks = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  }

  function renderDynamicBlocks() {
    const lang = state.lang;
    const inviteMount = document.getElementById('site-blocks');
    const publicMount = document.getElementById('teaser-blocks');
    inviteMount.innerHTML = '';
    publicMount.innerHTML = '';
    (cachedBlocks || []).forEach(block => {
      const builder = BLOCK_BUILDERS[block.type];
      if (!builder) return;
      const el = builder(block, lang);
      if (!el) return;
      (block.audience === 'public' ? publicMount : inviteMount).appendChild(el);
    });

    const heroBlock = (cachedBlocks || []).find(b => b.type === 'hero' && b.audience !== 'public');
    const envKicker = document.querySelector('.envelope-letter-kicker');
    const envHint = document.querySelector('.envelope-hint-text');
    if (envKicker) envKicker.textContent = heroBlock ? bf(heroBlock, 'envInvite', lang) : '';
    if (envHint) envHint.textContent = heroBlock ? bf(heroBlock, 'envHint', lang) : '';
    if (envHint && envHint.textContent) envOverlay.setAttribute('aria-label', envHint.textContent);
  }

  function fullRender() {
    document.documentElement.lang = state.lang === 'zh' ? 'zh' : 'fr';
    applyText();
    renderDynamicBlocks();
    renderNav();
    renderConfirmLine();
    renderRsvpFormState();
    renderCountdown();
    renderAccessView();
  }

  async function init() {
    showLoading(true);
    await Promise.all([
      loadGuestData(),
      fetchBlocks().catch(err => console.error('fetchBlocks failed:', err)),
    ]);
    state.dataReady = true;
    showLoading(false);

    state.env = 'sealed';
    revealEnvelope();
    renderEnvelope();
    syncScroll();
    fullRender();
    tick();
    setInterval(tick, 1000);
  }

  init();
