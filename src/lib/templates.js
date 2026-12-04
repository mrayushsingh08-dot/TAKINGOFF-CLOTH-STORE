'use strict';
const fs = require('fs');
const path = require('path');
const config = require('../config');
const { toWhatsAppNumber } = require('../services/phone');

const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function safeUrl(url) {
  return /^https?:\/\//i.test(url) ? url : '';
}

const ICONS = {
  phone: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/></svg>',
  mail: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
  pin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>',
  clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
};

function buildVars() {
  const s = config.shop;
  const wa = toWhatsAppNumber(s.whatsapp, s.countryCode);
  const telDigits = s.phone.replace(/[^\d+]/g, '');

  const contactItems = [];
  if (s.address) contactItems.push(`<li>${ICONS.pin}<span>${escapeHtml(s.address)}</span></li>`);
  if (s.phone) contactItems.push(`<li>${ICONS.phone}<a href="tel:${escapeHtml(telDigits)}">${escapeHtml(s.phone)}</a></li>`);
  if (s.email) contactItems.push(`<li>${ICONS.mail}<a href="mailto:${escapeHtml(s.email)}">${escapeHtml(s.email)}</a></li>`);
  if (s.hours) contactItems.push(`<li>${ICONS.clock}<span>${escapeHtml(s.hours)}</span></li>`);

  const social = [];
  if (safeUrl(s.instagram)) social.push(`<a href="${escapeHtml(s.instagram)}" target="_blank" rel="noopener noreferrer">Instagram</a>`);
  if (safeUrl(s.facebook)) social.push(`<a href="${escapeHtml(s.facebook)}" target="_blank" rel="noopener noreferrer">Facebook</a>`);
  if (wa) social.push(`<a href="https://wa.me/${wa}" target="_blank" rel="noopener noreferrer">WhatsApp</a>`);

  return {
    escaped: {
      shopName: s.name,
      shopInitial: (s.name.match(/[\p{L}\p{N}]/u) || ['S'])[0].toUpperCase(),
      tagline: s.tagline,
      heroTitle: s.heroTitle,
      heroSubtitle: s.heroSubtitle,
      heroImage: s.heroImage,
      year: String(new Date().getFullYear()),
    },
    raw: {
      contactList: contactItems.join(''),
      socialLinks: social.join(''),
      whatsappButton: wa
        ? `<a class="btn btn-dark" href="https://wa.me/${wa}" target="_blank" rel="noopener noreferrer">Chat on WhatsApp</a>`
        : '',
      callButton: s.phone ? `<a class="btn btn-outline" href="tel:${escapeHtml(telDigits)}">Call us</a>` : '',
    },
  };
}

let cachedVars = null;

async function include(html, partialsDir) {
  const matches = [...html.matchAll(/\{\{>\s*([\w-]+)\s*\}\}/g)];
  for (const m of matches) {
    const partial = await fs.promises.readFile(path.join(partialsDir, `${m[1]}.html`), 'utf8');
    html = html.replace(m[0], partial);
  }
  return html;
}

/** Renders an HTML page: includes {{> partial}} files and replaces {{var}} / {{{rawVar}}}. */
async function renderPage(file, partialsDir) {
  if (!cachedVars) cachedVars = buildVars();
  let html = await fs.promises.readFile(file, 'utf8');
  html = await include(html, partialsDir);
  html = html.replace(/\{\{\{(\w+)\}\}\}/g, (m, key) => (key in cachedVars.raw ? cachedVars.raw[key] : m));
  html = html.replace(/\{\{(\w+)\}\}/g, (m, key) => (key in cachedVars.escaped ? escapeHtml(cachedVars.escaped[key]) : m));
  return html;
}

module.exports = { renderPage, escapeHtml };
