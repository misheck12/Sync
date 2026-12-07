/* SYNC website: behaviour (2026 redesign). No dependencies. */
(function () {
  'use strict';

  var API = (location.hostname === 'localhost' || location.hostname === '127.0.0.1' || location.protocol === 'file:')
    ? 'http://localhost:4001/api/v1' : '/api/v1';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var money = function (n) { return Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 }); };

  /* ---------- state ---------- */
  var currency = 'ZMW';
  var billing = 'monthly';
  var plans = [];
  var selectedPlan = null;

  /* ---------- nav ---------- */
  var nav = $('#nav'), toggle = $('#nav-toggle'), menu = $('#mobile-menu');
  function onScroll() {
    nav.classList.toggle('scrolled', window.scrollY > 8);
    var bar = $('#mobile-bar');
    if (!bar) return;
    var contactEl = $('#contact');
    var show = window.scrollY > 600 && (!contactEl || contactEl.getBoundingClientRect().top > window.innerHeight * 0.6);
    bar.classList.toggle('show', show);
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  toggle.addEventListener('click', function () {
    var open = menu.classList.toggle('open');
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    if (open) {
      var firstLink = $('a', menu);
      if (firstLink) firstLink.focus();
    }
  });
  $$('a', menu).forEach(function (a) {
    a.addEventListener('click', function () {
      menu.classList.remove('open');
      toggle.setAttribute('aria-expanded', 'false');
    });
  });
  var year = $('#year');
  if (year) year.textContent = new Date().getFullYear();

  /* ---------- scroll reveal ---------- */
  var reveals = $$('.reveal');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { threshold: 0.12 });
    reveals.forEach(function (el) { io.observe(el); });
  } else {
    reveals.forEach(function (el) { el.classList.add('in'); });
  }

  /* ---------- role tabs (keyboard accessible) ---------- */
  var tabs = $$('.tab');
  function selectTab(tab, updateUrl) {
    if (!tab) return;
    tabs.forEach(function (t) {
      var on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      var p = document.getElementById(t.getAttribute('aria-controls'));
      p.classList.toggle('active', on);
      p.hidden = !on;
    });
    if (updateUrl && window.history && tab.id) {
      history.replaceState(null, '', '#' + tab.id.replace('t-', ''));
    }
  }
  tabs.forEach(function (t, i) {
    t.addEventListener('click', function () { selectTab(t, true); });
    t.addEventListener('keydown', function (e) {
      var next = null;
      if (e.key === 'ArrowRight') next = tabs[(i + 1) % tabs.length];
      if (e.key === 'ArrowLeft') next = tabs[(i - 1 + tabs.length) % tabs.length];
      if (next) { e.preventDefault(); selectTab(next, true); next.focus(); }
    });
  });
  if (tabs.length && location.hash) {
    var requestedTab = document.getElementById('t-' + location.hash.slice(1));
    if (requestedTab) selectTab(requestedTab, false);
  }

  /* ---------- modals ---------- */
  var lastFocus = null;
  function openModal(m, trigger) {
    lastFocus = trigger || document.activeElement;
    m.classList.add('open');
    document.body.style.overflow = 'hidden';
    var f = $('input, select, button:not([data-close])', m) || $('[data-close]', m);
    if (f) setTimeout(function () { f.focus(); }, 30);
  }
  function closeModal(m) {
    m.classList.remove('open');
    document.body.style.overflow = '';
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  $$('.modal').forEach(function (m) {
    m.addEventListener('click', function (e) {
      if (e.target === m || e.target.hasAttribute('data-close')) closeModal(m);
    });
  });
  document.addEventListener('keydown', function (e) {
    var openDialog = $('.modal.open');
    if (e.key === 'Escape') {
      if (openDialog) closeModal(openDialog);
      if (menu.classList.contains('open')) {
        menu.classList.remove('open');
        toggle.setAttribute('aria-expanded', 'false');
        toggle.setAttribute('aria-label', 'Open menu');
        toggle.focus();
      }
      return;
    }
    if (e.key === 'Tab' && openDialog) {
      var focusable = $$('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])', openDialog)
        .filter(function (node) { return node.offsetParent !== null; });
      if (!focusable.length) return;
      var first = focusable[0], last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  /* lightbox */
  $$('[data-lightbox]').forEach(function (el) {
    el.addEventListener('click', function () {
      var img = $('#lightbox-img');
      img.src = el.getAttribute('data-lightbox');
      img.alt = el.getAttribute('data-caption') || '';
      $('#lightbox-cap').textContent = el.getAttribute('data-caption') || '';
      openModal($('#lightbox'), el);
    });
  });

  /* ---------- currency + pricing ---------- */
  var FEATURE_LABELS = {
    attendance: 'Digital attendance', fee_management: 'Fee management', report_cards: 'Report cards',
    parent_portal: 'Parent portal', email_notifications: 'Email notifications', sms_notifications: 'SMS notifications',
    basic_reports: 'Basic reports', timetable: 'Timetable', syllabus: 'Syllabus tracking',
    ai_lesson_plan: 'AI lesson planning', ai_tutor: 'AI tutor for students', ai_analytics: 'AI analytics',
    ai_report_cards: 'AI report cards', ai_assessments: 'AI quiz generation', multi_branch: 'Multi-campus support',
    custom_domain: 'Custom domain', priority_support: 'Priority support', dedicated_manager: 'Dedicated account manager',
    onsite_training: 'On-site training', sla_uptime: '99.9% uptime SLA'
  };
  function featureLabel(f) {
    return FEATURE_LABELS[f] || String(f).replace(/_/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); });
  }
  var BEST_FOR = { FREE: 'Testing', STARTER: 'Preschools', PROFESSIONAL: 'Primary and secondary', ENTERPRISE: 'Large institutions' };

  var PLAN_META = {
    FREE: { description: 'For schools testing Sync', features: ['attendance', 'basic_reports', 'fee_management'] },
    STARTER: { description: 'For small schools and preschools', features: ['attendance', 'fee_management', 'report_cards', 'parent_portal', 'email_notifications', 'basic_reports'] },
    PROFESSIONAL: { description: 'Full-featured for established schools', isPopular: true, features: ['attendance', 'fee_management', 'report_cards', 'parent_portal', 'email_notifications', 'sms_notifications', 'multi_branch', 'ai_lesson_plan'] },
    ENTERPRISE: { description: 'For large and multi-campus institutions', features: ['attendance', 'fee_management', 'report_cards', 'parent_portal', 'sms_notifications', 'multi_branch', 'ai_lesson_plan', 'ai_tutor', 'priority_support', 'onsite_training'] }
  };

  /* Used only if the pricing API is unreachable. These mirror the backend billing defaults. */
  var FALLBACK_RESPONSE = {
    currency: 'ZMW', annualDiscountPercent: 16.67, supportFeeBasic: 150,
    plans: [
      { plan: 'FREE', pricePerActiveStudent: 0, minimumMonthlyBill: 0, setupFeeAmount: 0, setupFeeWaivedOnAnnual: true, aiIncludedUnits: 200, smsIncludedUnits: 50 },
      { plan: 'STARTER', pricePerActiveStudent: 10, minimumMonthlyBill: 500, setupFeeAmount: 500, setupFeeWaivedOnAnnual: false, aiIncludedUnits: 1000, smsIncludedUnits: 300 },
      { plan: 'PROFESSIONAL', pricePerActiveStudent: 10, minimumMonthlyBill: 800, setupFeeAmount: 1500, setupFeeWaivedOnAnnual: true, aiIncludedUnits: 3000, smsIncludedUnits: 1000 },
      { plan: 'ENTERPRISE', pricePerActiveStudent: 10, minimumMonthlyBill: 1500, setupFeeAmount: 3000, setupFeeWaivedOnAnnual: true, aiIncludedUnits: 10000, smsIncludedUnits: 5000 }
    ]
  };

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function titleCase(value) {
    var text = String(value || '').toLowerCase();
    return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
  }

  function normalisePlans(data) {
    var discount = Math.max(0, Math.min(100, Number(data.annualDiscountPercent) || 0));
    var annualFactor = 1 - discount / 100;
    currency = data.currency || 'ZMW';
    return data.plans.map(function (row) {
      var tier = String(row.plan || '').toUpperCase();
      var meta = PLAN_META[tier] || { description: '', features: [] };
      var monthlyUnit = Number(row.pricePerActiveStudent) || 0;
      var monthlyMinimum = Number(row.minimumMonthlyBill) || 0;
      return {
        id: tier,
        name: titleCase(tier),
        tier: tier,
        description: meta.description,
        isPopular: Boolean(meta.isPopular),
        features: meta.features,
        pricePerActiveStudent: { monthly: monthlyUnit, yearly: monthlyUnit * annualFactor },
        minimumBill: { monthly: monthlyMinimum, yearly: monthlyMinimum },
        annualDiscountPercent: discount,
        supportFeeBasic: tier === 'FREE' ? 0 : (Number(data.supportFeeBasic) || 0),
        setupFeeAmount: Number(row.setupFeeAmount) || 0,
        setupFeeWaivedOnAnnual: Boolean(row.setupFeeWaivedOnAnnual),
        aiIncludedUnits: Number(row.aiIncludedUnits) || 0,
        smsIncludedUnits: Number(row.smsIncludedUnits) || 0
      };
    });
  }

  function priceOf(plan, cycle) {
    return Number(plan.pricePerActiveStudent && plan.pricePerActiveStudent[cycle]) || 0;
  }
  function isCustom(plan) {
    return plan.tier !== 'FREE' && priceOf(plan, 'monthly') === 0 && Number(plan.minimumBill.monthly) === 0;
  }

  function planCard(plan) {
    var custom = isCustom(plan);
    var free = plan.tier === 'FREE';
    var yearly = billing === 'yearly';
    var cycle = yearly ? 'yearly' : 'monthly';
    var card = el('article', 'plan' + (plan.isPopular ? ' popular' : ''));
    if (plan.isPopular) card.appendChild(el('span', 'badge', 'Most popular'));
    var bf = BEST_FOR[plan.tier];
    if (bf) card.appendChild(el('div', 'for', 'Best for: ' + bf));
    card.appendChild(el('h3', null, plan.name));
    card.appendChild(el('p', 'desc', plan.description || ''));

    var price = el('div', 'price');
    var alt = el('div', 'price-alt');
    if (custom) {
      price.appendChild(el('span', 'amt', 'Custom'));
      alt.textContent = 'Contact us for a tailored quote';
    } else if (free) {
      price.appendChild(el('span', 'amt', 'Free'));
      alt.textContent = 'No monthly minimum';
    } else {
      price.appendChild(el('span', 'cur', currency));
      price.appendChild(el('span', 'amt', money(priceOf(plan, cycle))));
      price.appendChild(el('span', 'per', '/active student/month'));
      alt.textContent = yearly
        ? money(plan.annualDiscountPercent) + '% off recurring charges with annual commitment'
        : 'Billed only for active students';
    }
    card.appendChild(price);
    card.appendChild(alt);

    var limits = el('div', 'limits');
    var minimum = el('div');
    minimum.appendChild(el('small', null, 'Minimum / month'));
    minimum.appendChild(el('b', null, free ? 'None' : currency + ' ' + money(plan.minimumBill[cycle])));
    limits.appendChild(minimum);
    var setup = el('div');
    setup.appendChild(el('small', null, 'Setup fee'));
    setup.appendChild(el('b', null, plan.setupFeeAmount > 0 ? currency + ' ' + money(plan.setupFeeAmount) : 'None'));
    limits.appendChild(setup);
    card.appendChild(limits);

    var ul = el('ul');
    var supportFee = yearly ? plan.supportFeeBasic * (1 - plan.annualDiscountPercent / 100) : plan.supportFeeBasic;
    var supportText = supportFee > 0 ? 'Basic support: ' + currency + ' ' + money(supportFee) + ' / month' : 'Basic support included';
    var facts = [
      money(plan.aiIncludedUnits) + ' AI requests included / month',
      money(plan.smsIncludedUnits) + ' SMS messages included / month',
      supportText
    ];
    if (yearly && plan.setupFeeWaivedOnAnnual && plan.setupFeeAmount > 0) facts.push('Setup fee waived on annual billing');
    facts.concat(plan.features || []).slice(0, 7).forEach(function (fact, index) {
      var li = el('li');
      li.appendChild(el('span', 'tick', '\u2713'));
      li.appendChild(el('span', null, index < facts.length ? fact : featureLabel(fact)));
      ul.appendChild(li);
    });
    card.appendChild(ul);

    var cta;
    if (custom) {
      cta = el('a', 'btn btn-ghost btn-block', 'Contact sales');
      cta.href = 'contact.html';
    } else {
      cta = el('button', 'btn btn-block ' + (plan.isPopular ? 'btn-primary' : 'btn-ghost'), free ? 'Choose Free plan' : 'Start 30-day trial');
      cta.type = 'button';
      cta.addEventListener('click', function () { openSignup(plan); });
    }
    card.appendChild(cta);
    return card;
  }

  function renderPlans() {
    var grid = $('#pricing-grid');
    if (!grid) return;
    grid.textContent = '';
    plans.forEach(function (p) { grid.appendChild(planCard(p)); });
  }

  function loadPricing() {
    if (!$('#pricing-grid')) return;
    /* Render defaults immediately, then replace them with Ops-managed pricing. */
    plans = normalisePlans(FALLBACK_RESPONSE);
    renderPlans();
    fetch(API + '/website/pricing').then(function (r) {
      if (!r.ok) throw new Error('pricing ' + r.status);
      return r.json();
    }).then(function (data) {
      if (!data.success || !data.plans || !data.plans.length) throw new Error('no plans');
      plans = normalisePlans(data);
      renderPlans();
    }).catch(function () {
      /* The fallback grid is already visible, so a network failure does not block comparison. */
    });
  }

  $$('.billing button').forEach(function (b) {
    b.addEventListener('click', function () {
      billing = b.id === 'bill-yearly' ? 'yearly' : 'monthly';
      $$('.billing button').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      renderPlans();
    });
  });

  /* ---------- savings calculator ---------- */
  var sS = $('#roi-students'), sT = $('#roi-teachers'), sA = $('#roi-admins');
  function calcROI() {
    if (!sS) return;
    var students = +sS.value, teachers = +sT.value, admins = +sA.value;
    $('#roi-students-val').textContent = money(students);
    $('#roi-teachers-val').textContent = teachers;
    $('#roi-admins-val').textContent = admins;
    var hours = Math.round(teachers * 5 * 4 + admins * 15 * 4 + Math.min(students / 100, 10) * 2);
    var rate = currency === 'USD' ? 3 : 75;
    var value = Math.round(hours * rate / 100) * 100;
    $('#roi-hours').textContent = money(hours);
    $('#roi-money').textContent = (currency === 'USD' ? '$' : 'ZMW ') + money(value);
  }
  [sS, sT, sA].forEach(function (s) { if (s) s.addEventListener('input', calcROI); });
  calcROI();

  /* ---------- forms ---------- */
  function showMsg(box, text, kind) {
    box.textContent = text;
    box.className = 'form-msg show ' + kind;
  }
  var EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  function clearInvalid(form) {
    $$('[aria-invalid="true"]', form).forEach(function (field) { field.removeAttribute('aria-invalid'); });
  }
  function flagInvalid(form, ids, messageBox, message) {
    clearInvalid(form);
    var first = null;
    ids.forEach(function (id) {
      var field = $('#' + id);
      if (field) { field.setAttribute('aria-invalid', 'true'); if (!first) first = field; }
    });
    showMsg(messageBox, message, 'err');
    if (first) first.focus();
  }
  $$('input, select, textarea').forEach(function (field) {
    field.addEventListener('input', function () { field.removeAttribute('aria-invalid'); });
    field.addEventListener('change', function () { field.removeAttribute('aria-invalid'); });
  });

  function post(path, body) {
    return fetch(API + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, data: j }; }); });
  }

  /* contact */
  var cf = $('#contact-form');
  if (cf) cf.addEventListener('submit', function (e) {
    e.preventDefault();
    var msg = $('#contact-msg');
    var fd = new FormData(cf);
    if (fd.get('website')) { showMsg(msg, 'Thank you! We will be in touch shortly.', 'ok'); cf.reset(); return; } /* honeypot */
    var name = (fd.get('name') || '').trim(), school = (fd.get('school') || '').trim(), email = (fd.get('email') || '').trim(), phone = (fd.get('phone') || '').trim();
    var missing = [];
    if (!name) missing.push('name');
    if (!school) missing.push('school');
    if (!phone) missing.push('phone');
    if (!email) missing.push('email');
    if (missing.length) return flagInvalid(cf, missing, msg, 'Please complete the required fields.');
    if (!EMAIL.test(email)) return flagInvalid(cf, ['email'], msg, 'Please enter a valid email address.');
    clearInvalid(cf);
    var btn = $('#contact-submit'), label = btn.textContent;
    btn.disabled = true; btn.textContent = 'Sending...';
    post('/website/contact', {
      name: name, email: email, phone: phone,
      school: (fd.get('school') || '').trim(),
      message: (fd.get('message') || '').trim() || 'Demo request from the website.',
      type: 'demo'
    }).then(function (res) {
      if (res.ok) { showMsg(msg, 'Thank you! We will contact you today.', 'ok'); cf.reset(); }
      else showMsg(msg, (res.data && res.data.error) || 'Something went wrong. Please try again or message us on WhatsApp.', 'err');
    }).catch(function () {
      showMsg(msg, 'Could not send. Please check your connection or message us on WhatsApp.', 'err');
    }).then(function () { btn.disabled = false; btn.textContent = label; });
  });

  /* signup */
  var modal = $('#signup-modal'), sf = $('#signup-form');
  function openSignup(plan) {
    selectedPlan = plan;
    $('#signup-plan').textContent = plan.name + ' plan';
    $('#signup-body').hidden = false;
    $('#signup-success').hidden = true;
    $('#signup-msg').className = 'form-msg';
    openModal(modal);
  }
  if (sf) sf.addEventListener('submit', function (e) {
    e.preventDefault();
    var msg = $('#signup-msg');
    var v = function (id) { return ($('#' + id).value || '').trim(); };
    var school = v('signup-school'), students = v('signup-students'), name = v('signup-name'), phone = v('signup-phone'), email = v('signup-email');
    var missing = [];
    if (!school) missing.push('signup-school');
    if (!students) missing.push('signup-students');
    if (!name) missing.push('signup-name');
    if (!phone) missing.push('signup-phone');
    if (!email) missing.push('signup-email');
    if (missing.length) return flagInvalid(sf, missing, msg, 'Please complete the required fields.');
    if (!EMAIL.test(email)) return flagInvalid(sf, ['signup-email'], msg, 'Please enter a valid email address.');
    clearInvalid(sf);
    var btn = $('#signup-submit'), label = btn.textContent;
    btn.disabled = true; btn.textContent = 'Sending...';
    post('/website/signup', {
      school: school, students: students, name: name, role: v('signup-role'), email: email, phone: phone, location: v('signup-location'),
      planId: selectedPlan.id, planName: selectedPlan.name, planTier: selectedPlan.tier,
      billingCycle: billing, paymentMethod: 'pay_later', amount: 0, currency: currency
    }).then(function (res) {
      if (res.ok && res.data && res.data.success) {
        $('#signup-body').hidden = true;
        $('#signup-success').hidden = false;
        $('#signup-ref').textContent = res.data.referenceId ? 'Reference: ' + res.data.referenceId : '';
        sf.reset();
      } else {
        showMsg(msg, (res.data && res.data.error) || 'Something went wrong. Please try again.', 'err');
      }
    }).catch(function () {
      showMsg(msg, 'Could not send. Please check your connection or message us on WhatsApp.', 'err');
    }).then(function () { btn.disabled = false; btn.textContent = label; });
  });

  /* ---------- cookie banner ---------- */
  var ck = $('#cookie'), KEY = 'sync_cookie_consent';
  function showCookieChoice() {
    if (!ck) return;
    ck.classList.add('show');
    document.body.classList.add('cookie-open');
  }
  try { if (ck && !localStorage.getItem(KEY)) setTimeout(showCookieChoice, 1200); } catch (e) { /* storage blocked */ }
  function setConsent(v) {
    try { localStorage.setItem(KEY, v); } catch (e) { /* ignore */ }
    if (ck) ck.classList.remove('show');
    document.body.classList.remove('cookie-open');
  }
  var acceptCookies = $('#cookie-accept'), declineCookies = $('#cookie-decline');
  if (acceptCookies) acceptCookies.addEventListener('click', function () { setConsent('accepted'); });
  if (declineCookies) declineCookies.addEventListener('click', function () { setConsent('declined'); });

  loadPricing();
})();
