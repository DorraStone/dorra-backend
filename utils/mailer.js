const { Resend } = require('resend');

const resend = new Resend(process.env.RESEND_API_KEY);

const FROM_ORDERS = process.env.RESEND_FROM_ORDERS || 'Dorra Jewelry <onboarding@resend.dev>';
const FROM_ADMIN  = process.env.RESEND_FROM_ADMIN  || 'Dorra Orders <onboarding@resend.dev>';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || process.env.GMAIL_USER;

// Hosted on GitHub (raw file URL) instead of embedded base64 — most email
// clients (Gmail included) block/strip inline base64 images, so it must be
// a real hosted image URL to actually display.
const LOGO_URL = process.env.LOGO_URL || 'https://raw.githubusercontent.com/DorraStone/dorra-backend/main/assets/dorra-logo-email.png?v=3';

function fmt(n) {
  return 'EGP ' + (n || 0).toLocaleString();
}

function fmtFinish(w) {
  if (!w) return '';
  if (w === 'gold') return 'Gold-toned wire';
  if (w === 'silver') return 'Silver-toned wire';
  return w;
}

// Internal stone ID "Crystal Quartz" is shown to customers as "Decorative Crystal".
const dn = s => String(s == null ? '' : s).replace(/Crystal Quartz/g, 'Decorative Crystal');
// "Crystal Quartz (Ruby Red), Crystal Quartz (Ruby Red), ..." is shown once
const uniq = s => [...new Set(String(s == null ? '' : s).split(',').map(t => t.trim()).filter(Boolean))].join(', ');

function esc(v) {
  return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function orderRows(order, forAdmin) {
  return order.items.map(i => {
    // What the customer actually chose (includes swaps + shade, e.g. "Crystal Quartz (Light Blue)")
    const chosen = dn(uniq(i.stone ? String(i.stone) : (i.stones && i.stones.length ? i.stones.join(', ') : '')));
    const original = dn(uniq(i.stones && i.stones.length ? i.stones.join(', ') : ''));
    const rowStyle = 'font-size:12px;color:#3d2f1f;line-height:1.7';
    const lbl = t => `<span style="color:#7a6040">${t}:</span> `;
    const lines = [];
    const colourMode = /^Colour: /.test(chosen);
    const partMode = colourMode || (/ to /.test(chosen) && /: /.test(chosen));
    const crystalOnly = /^Crystals: [^;]*$/.test(chosen);
    if (crystalOnly) lines.push(`<div style="${rowStyle}">${lbl('Crystals')}<strong>${esc(chosen.replace(/^Crystals: /, ''))}</strong></div>`);
    else if (chosen) lines.push(`<div style="${rowStyle}">${lbl(colourMode ? 'Colour' : (partMode ? 'Stones changed' : 'Stones chosen'))}<strong>${esc(colourMode ? chosen.replace(/^Colour: /, '') : chosen)}</strong></div>`);
    if (!partMode && !crystalOnly && !i.isCustom && original && chosen && original !== chosen) lines.push(`<div style="font-size:11px;color:#9a8460;line-height:1.7">${lbl('Original design')}${esc(original)}</div>`);
    if (i.chain) lines.push(`<div style="${rowStyle}">${lbl('Chain')}<strong>${esc(i.chain)}</strong></div>`);
    if (i.wireColor && !/care/i.test(String(i.type || ''))) lines.push(`<div style="${rowStyle}">${lbl('Finish')}<strong>${esc(fmtFinish(i.wireColor))}</strong></div>`);
    if (i.length) lines.push(`<div style="${rowStyle}">${lbl('Length')}<strong>${esc(i.length)}</strong></div>`);
    if (i.size) lines.push(`<div style="${rowStyle}">${lbl('Size')}<strong>${esc(i.size)}</strong></div>`);
    if (i.decoWires && i.decoWires.length) lines.push(`<div style="${rowStyle}">${lbl('Decorative wire')}${esc(i.decoWires.map(w => String(w).replace('_', ' ')).join(', '))}</div>`);
    if (i.isCustom) lines.push(`<div style="${rowStyle}">${lbl('Inspiration photo')}<strong>${i.inspoImg ? (forAdmin ? 'YES - attached to this email' : 'Received - thank you') : 'None'}</strong></div>`);
    if (i.isCustom && i.customNote) lines.push(`<div style="font-size:11px;color:#b8913c;margin-top:3px;font-style:italic;line-height:1.6">${lbl('Full bespoke spec')}${esc(dn(i.customNote))}</div>`);

    if (/care/i.test(String(i.type || '')) && Number(i.price) === 0) lines.push(`<div style="${'font-size:12px;color:#3d2f1f;line-height:1.7'}"><span style="color:#7a6040">Free with orders over EGP 700</span></div>`);
    if (i.swapDeposit) lines.push(`<div style="font-size:12px;color:#7a6040;line-height:1.7">Swapped stones: 40% deposit by InstaPay, the rest on delivery.</div>`);
    if (i.oldWire) lines.push(`<div style="font-size:12px;color:#7a6040;line-height:1.7;font-style:italic">Made in our new, thicker wire. It will look different from the photo.</div>`);
    if (!/care/i.test(String(i.type || ''))) {
      if (i.packaging) {
        lines.push(`<div style="${rowStyle}">${lbl('Packaging')}<strong>${esc(i.packaging)}</strong></div>`);
      } else if (i.tins > 0) {
        const paid = i.tins - (i.freeTin || 0);
        const tinName = (i.tinKind === 'copper' || /bracelet|necklace/i.test(String(i.type || ''))) ? 'Large copper-coloured tin' : 'Small black tin';
        lines.push(`<div style="${rowStyle}">${lbl('Packaging')}<strong>${tinName}${i.tins > 1 ? ' x' + i.tins : ''}${i.freeTin ? (paid > 0 ? ' (1 free, ' + paid + ' at ' + fmt(75) + ' each)' : ' (free)') : ' (' + fmt(75) + ' each)'}</strong></div>`);
      } else if (/bracelet|necklace/i.test(String(i.type || ''))) {
        lines.push(`<div style="${rowStyle}">${lbl('Packaging')}<strong>Large copper-coloured tin</strong></div>`);
      } else {
        lines.push(`<div style="${rowStyle}">${lbl('Packaging')}<strong>Dust bag</strong></div>`);
      }
    }

    return `<tr>
      <td style="padding:8px 0;font-size:15px;color:#3d2f1f;vertical-align:top;border-bottom:1px solid rgba(26,18,10,.06)">
        <span style="color:#3d2f1f;font-weight:600">${esc(i.name)} x${i.qty}</span>
        ${i.isCustom ? ' <span style="color:#b8913c;font-size:10px;letter-spacing:.08em;text-transform:uppercase">&middot; Bespoke</span>' : ''}
        ${lines.join('')}
      </td>
      <td style="padding:8px 0;font-size:15px;color:#3d2f1f;text-align:right;vertical-align:top;white-space:nowrap;border-bottom:1px solid rgba(26,18,10,.06)">${Number(i.price) === 0 ? 'FREE' : fmt(i.price * i.qty)}</td>
    </tr>`;
  }).join('');
}

// Gmail and most mail apps block inline base64 pictures, so uploaded photos
// (inspiration photos and InstaPay proof) are sent as real attachments instead.
function dataUriToAttachment(uri, name) {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(uri || '');
  if (!match) return null;
  const ext = match[1].split('/')[1].replace('jpeg', 'jpg').replace('+xml', '');
  return { filename: `${name}.${ext}`, content: Buffer.from(match[2], 'base64') };
}

function orderAttachments(order) {
  const files = [];
  const proof = dataUriToAttachment(order.instapayScreenshot, `${order.ref}-payment-proof`);
  if (proof) files.push(proof);
  (order.items || []).forEach((i, idx) => {
    const a = dataUriToAttachment(i.inspoImg, `${order.ref}-inspiration-${idx + 1}`);
    if (a) files.push(a);
  });
  return files;
}

function promoRow(order) {
  let out = '';
  if (order.tinBlack > 0) {
    out += `<tr><td style="padding:6px 0;font-size:13px;color:#7a6040">Small black tin${order.tinBlack > 1 ? 's x' + order.tinBlack : ''}</td><td style="padding:6px 0;font-size:13px;color:#7a6040;text-align:right">${fmt(order.tinBlack * 75)}</td></tr>`;
  }
  if (order.tinCopper > 0) {
    const copperFee = Math.max(order.tinCopper - (order.tinFree || 0), 0) * 75;
    out += `<tr><td style="padding:6px 0;font-size:13px;color:#7a6040">Large copper-coloured tin${order.tinCopper > 1 ? 's x' + order.tinCopper : ''}${order.tinFree && copperFee > 0 ? ' (1 free)' : ''}</td><td style="padding:6px 0;font-size:13px;color:#7a6040;text-align:right">${copperFee > 0 ? fmt(copperFee) : 'Free'}</td></tr>`;
  }
  if (order.bfDiscount > 0) {
    out += `<tr><td style="padding:6px 0;font-size:13px;color:#b8913c">Black Friday - ${order.bfFreeCount > 1 ? order.bfFreeCount + ' pieces' : '1 piece'} on us</td><td style="padding:6px 0;font-size:13px;color:#b8913c;text-align:right">-${fmt(order.bfDiscount)}</td></tr>`;
  }
  if (order.promoCode || order.discount) {
    out += `<tr><td style="padding:6px 0;font-size:13px;color:#7a6040">Promo ${esc(order.promoCode || '')}</td><td style="padding:6px 0;font-size:13px;color:#7a6040;text-align:right">-${fmt(order.discount)}</td></tr>`;
  }
  if (order.mysteryGifts > 0) {
    out += `<tr><td style="padding:8px 0;font-size:14px;color:#062318;font-weight:600">&#127873; Mystery gift x${order.mysteryGifts} <span style="font-weight:400;color:#7a6040">(Black Friday - please pack ${order.mysteryGifts} gift${order.mysteryGifts > 1 ? 's' : ''})</span></td><td style="padding:8px 0;font-size:14px;color:#b8913c;text-align:right;font-weight:600">FREE</td></tr>`;
  }
  if (order.shipping > 0) {
    out += `<tr><td style="padding:6px 0;font-size:13px;color:#7a6040">Shipping</td><td style="padding:6px 0;font-size:13px;color:#7a6040;text-align:right">${fmt(order.shipping)}</td></tr>`;
  }
  return out;
}

function baseTemplate(content) {
  return `<!DOCTYPE html><html><head><meta charset="UTF-8">
  <meta name="color-scheme" content="light">
  <meta name="supported-color-schemes" content="light">
  <style>
    body,table,td{-webkit-text-size-adjust:none;}
    :root{color-scheme:light;supported-color-schemes:light;}
    /* Force our real colors back even when Gmail auto-applies its own dark theme
       (Gmail marks recolored elements with [data-ogsc] - we override specifically there) */
    [data-ogsc] .dorra-bg-dark, u + .body .dorra-bg-dark { background-color:#01271a !important; }
    [data-ogsc] .dorra-bg-light, u + .body .dorra-bg-light { background-color:#f5efe3 !important; }
    [data-ogsc] .dorra-text-light, u + .body .dorra-text-light { color:#f5efe3 !important; }
    [data-ogsc] .dorra-text-light-muted, u + .body .dorra-text-light-muted { color:rgba(245,239,227,0.7) !important; }
    [data-ogsc] .dorra-text-dark, u + .body .dorra-text-dark { color:#062318 !important; }
    [data-ogsc] .dorra-text-dark-body, u + .body .dorra-text-dark-body { color:#3d2f1f !important; }
    [data-ogsc] .dorra-text-dark-muted, u + .body .dorra-text-dark-muted { color:#7a6040 !important; }
    [data-ogsc] .dorra-panel, u + .body .dorra-panel { background-color:#ede3d0 !important; }
    [data-ogsc] .dorra-text-gold, u + .body .dorra-text-gold { color:#b8913c !important; }
  </style>
  </head>
  <body style="margin:0;padding:0;background-color:#01271a;font-family:'Helvetica Neue',Arial,sans-serif">
  <div style="display:none;max-height:0;overflow:hidden;">&nbsp;</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#01271a" class="dorra-bg-dark" style="background-color:#01271a;">
    <tr><td align="center">
    <table role="presentation" width="480" cellpadding="0" cellspacing="0" bgcolor="#01271a" class="dorra-bg-dark" style="background-color:#01271a;max-width:480px;">

      <tr><td align="center" bgcolor="#01271a" class="dorra-bg-dark" style="background-color:#01271a;padding:28px 24px 8px;">
        <img src="${LOGO_URL}" alt="Dorra" width="150" style="display:block;margin:0 auto;height:auto;max-width:150px"/>
      </td></tr>

      <tr><td align="center" bgcolor="#f5efe3" class="dorra-bg-light" style="background-color:#f5efe3;padding:24px;">
        ${content}
      </td></tr>

      <tr><td align="center" bgcolor="#01271a" class="dorra-bg-dark" style="background-color:#01271a;padding:16px 24px;border-top:1px solid rgba(184,145,60,0.15);">
        <p class="dorra-text-light-muted" style="font-size:10px;color:rgba(245,239,227,0.6);margin:0;letter-spacing:0.08em">
          dorrastonejewelry@gmail.com &nbsp;|&nbsp; @dorrastones
        </p>
      </td></tr>

    </table>
    </td></tr>
  </table>
  </body></html>`;
}

async function sendOrderConfirmation(order) {
  const html = baseTemplate(`
    <span class="dorra-text-gold" style="font-size:13px;letter-spacing:0.4em;text-transform:uppercase;color:#b8913c;display:block;margin-bottom:12px">Order Confirmed</span>
    <h2 class="dorra-text-dark" style="font-family:Georgia,serif;font-size:28px;font-weight:300;color:#062318;margin:0 0 8px">Thank you, ${order.customer.name.split(' ')[0]}.</h2>
    <p class="dorra-text-dark-muted" style="font-size:15px;color:#7a6040;line-height:1.85;margin:0 0 16px">Your order <strong class="dorra-text-dark" style="color:#062318">${order.ref}</strong> has been received. We will confirm by email within 24 hours and begin preparing your piece by hand in Egypt.</p>

    <table class="dorra-panel" width="100%" cellpadding="0" cellspacing="0" style="background:#ede3d0;padding:12px 16px;margin-bottom:16px;text-align:left">
      ${orderRows(order)}
      ${promoRow(order)}
      <tr>
        <td class="dorra-text-dark" style="padding-top:8px;border-top:1px solid rgba(26,18,10,.08);font-size:15px;font-weight:500;color:#062318">Total</td>
        <td class="dorra-text-dark" style="padding-top:8px;border-top:1px solid rgba(26,18,10,.08);font-size:15px;font-weight:500;color:#062318;text-align:right">${fmt(order.total)}</td>
      </tr>
    </table>

    ${order.dueNow > 0 && order.dueNow < order.total ? `
    <p class="dorra-text-gold" style="font-size:14px;color:#b8913c;margin-bottom:16px">Amount due now: ${fmt(order.dueNow)}  Remaining on delivery: ${fmt(order.dueOnDelivery)}</p>
    ` : ''}

    <div class="dorra-panel" style="background:#ede3d0;padding:14px 16px;margin-bottom:16px;text-align:left">
      <p class="dorra-text-dark-muted" style="font-size:11px;color:#7a6040;margin:0 0 4px;letter-spacing:0.12em;text-transform:uppercase">Delivery to</p>
      <p class="dorra-text-dark-body" style="font-size:13px;color:#3d2f1f;margin:0;line-height:1.7">${order.customer.address}, ${order.customer.city}</p>
    </div>

    ${order.customer.notes ? `<div class="dorra-panel" style="background:#ede3d0;padding:14px 16px;margin-bottom:16px;text-align:left"><p class="dorra-text-dark-muted" style="font-size:11px;color:#7a6040;margin:0 0 4px;letter-spacing:0.12em;text-transform:uppercase">Your note</p><p class="dorra-text-dark-body" style="font-size:13px;color:#3d2f1f;margin:0;line-height:1.7">${esc(order.customer.notes)}</p></div>` : ''}

    ${order.payment === 'full_cod' ?
      `<p class="dorra-text-dark-muted" style="font-size:12px;color:#7a6040;line-height:1.7">Payment method: <strong>Cash on Delivery</strong></p>` :
      order.instapayRef ?
      `<p class="dorra-text-dark-muted" style="font-size:12px;color:#7a6040;line-height:1.7">InstaPay reference <strong>${order.instapayRef}</strong> received. We will verify and confirm shortly.</p>` : ''
    }

    <p class="dorra-text-dark-muted" style="font-size:12px;color:#7a6040;line-height:1.8;margin-top:16px">
      If you have any questions, reply to this email or reach us on Instagram <strong>@dorrastones</strong>.
    </p>
  `);

  return resend.emails.send({
    from: FROM_ORDERS,
    to: order.customer.email,
    reply_to: ADMIN_EMAIL,
    subject: `Your Dorra order ${order.ref} is confirmed`,
    html,
  });
}

async function sendAdminNotification(order) {
  const html = baseTemplate(`
    <p class="dorra-text-dark" style="font-family:Georgia,serif;font-size:20px;font-weight:300;color:#062318;margin:0 0 12px;text-align:left">
      New Order: ${order.ref}
    </p>
    <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:16px;text-align:left">
      <tr><td class="dorra-text-dark-muted" style="font-size:12px;color:#7a6040;padding:4px 0;width:120px">Customer</td><td class="dorra-text-dark-body" style="font-size:12px;color:#3d2f1f">${order.customer.name}</td></tr>
      <tr><td class="dorra-text-dark-muted" style="font-size:12px;color:#7a6040;padding:4px 0">Phone</td><td class="dorra-text-dark-body" style="font-size:12px;color:#3d2f1f">${order.customer.phone}</td></tr>
      <tr><td class="dorra-text-dark-muted" style="font-size:12px;color:#7a6040;padding:4px 0">Email</td><td class="dorra-text-dark-body" style="font-size:12px;color:#3d2f1f">${order.customer.email}</td></tr>
      <tr><td class="dorra-text-gold" style="font-size:12px;color:#b8913c;padding:4px 0">Delivery area</td><td class="dorra-text-dark-body" style="font-size:12px;color:#3d2f1f"><strong>${esc((order.customer && order.customer.area) || '')}${order.customer && order.customer.areaOther ? ': ' + esc(order.customer.areaOther) : ''}</strong></td></tr>
      <tr><td class="dorra-text-dark-muted" style="font-size:12px;color:#7a6040;padding:4px 0">Phone</td><td class="dorra-text-dark-body" style="font-size:12px;color:#3d2f1f">${esc(data.phone)}</td></tr>
      <tr><td class="dorra-text-dark-muted" style="font-size:12px;color:#7a6040;padding:4px 0">Address</td><td class="dorra-text-dark-body" style="font-size:12px;color:#3d2f1f">${order.customer.address}, ${order.customer.city}</td></tr>
      <tr><td class="dorra-text-dark-muted" style="font-size:12px;color:#7a6040;padding:4px 0">Payment</td><td class="dorra-text-dark-body" style="font-size:12px;color:#3d2f1f">${order.payment}</td></tr>
      ${order.tinCount > 0 ? `<tr><td class="dorra-text-gold" style="font-size:12px;color:#b8913c;padding:4px 0;vertical-align:top">Pack tins</td><td class="dorra-text-dark-body" style="font-size:12px;color:#3d2f1f"><strong>${order.tinCount} tin${order.tinCount > 1 ? 's' : ''}</strong>${order.tinCopper ? ' - ' + order.tinCopper + ' large copper-coloured' : ''}${order.tinBlack ? ' - ' + order.tinBlack + ' small black' : ''} (${order.tinFee > 0 ? fmt(order.tinFee) + ' charged' : 'free'}):<br>${(order.items || []).filter(i => i.tins > 0).map(i => esc(i.name) + (i.size ? ' (' + esc(i.size) + ')' : '') + ' - ' + i.tins + ' ' + ((i.tinKind === 'copper' || /bracelet|necklace/i.test(String(i.type || ''))) ? 'large copper-coloured' : 'small black') + ' tin' + (i.tins > 1 ? 's' : '') + (i.freeTin ? ' (1 free)' : '')).join('<br>')}</td></tr>` : ''}
      <tr><td class="dorra-text-dark-muted" style="font-size:12px;color:#7a6040;padding:4px 0">Total</td><td class="dorra-text-dark" style="font-size:13px;color:#062318;font-weight:500">${fmt(order.total)}</td></tr>
      ${order.dueNow ? `<tr><td class="dorra-text-gold" style="font-size:12px;color:#b8913c;padding:4px 0">Due now</td><td class="dorra-text-gold" style="font-size:12px;color:#b8913c">${fmt(order.dueNow)}</td></tr>` : ''}
      ${order.instapayRef ? `<tr><td class="dorra-text-dark-muted" style="font-size:12px;color:#7a6040;padding:4px 0">InstaPay ref</td><td class="dorra-text-dark-body" style="font-size:12px;color:#3d2f1f">${order.instapayRef}</td></tr>` : ''}
    </table>
    ${order.instapayScreenshot ? `<p class="dorra-text-dark-muted" style="font-size:12px;color:#7a6040;margin:0 0 12px;text-align:left">Payment proof: <strong>attached to this email</strong></p>` : ''}
    <p style="font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:#b8913c;margin:8px 0 4px;text-align:left">Exact order</p><table width="100%" cellpadding="0" cellspacing="0" style="text-align:left">${orderRows(order, true)}${promoRow(order)}</table>
    ${order.customer.notes ? `<div style="margin-top:14px;padding:10px 12px;border:1px solid #b8913c;background:#fbf5e6;text-align:left"><div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#7a6040;margin-bottom:4px">Customer note</div><div style="font-size:14px;color:#3d2f1f;line-height:1.6"><strong>${esc(order.customer.notes)}</strong></div></div>` : ''}
  `);

  return resend.emails.send({
    from: FROM_ADMIN,
    to: ADMIN_EMAIL,
    reply_to: order.customer.email,
    attachments: orderAttachments(order),
    subject: `New order ${order.ref} — ${fmt(order.total)} — ${order.customer.name}${order.mysteryGifts > 0 ? ' — PACK ' + order.mysteryGifts + ' GIFT' + (order.mysteryGifts > 1 ? 'S' : '') : ''}`,
    html,
  });
}

async function sendStatusUpdate(order) {
  const messages = {
    confirmed: 'Your order has been confirmed and we are beginning your piece.',
    shipped:   'Your Dorra piece is on its way.',
    delivered: 'Your Dorra piece has been delivered. We hope you love it.',
  };
  const msg = messages[order.status];
  if (!msg) return;

  const html = baseTemplate(`
    <p class="dorra-text-dark" style="font-family:Georgia,serif;font-size:20px;font-weight:300;color:#062318;margin:0 0 10px">
      Order Update — ${order.ref}
    </p>
    <p class="dorra-text-dark-muted" style="font-size:13px;color:#7a6040;line-height:1.8">${msg}</p>
    <p class="dorra-text-dark-muted" style="font-size:12px;color:#7a6040;margin-top:16px">Questions? Reply here or DM <strong>@dorrastones</strong>.</p>
  `);

  return resend.emails.send({
    from: FROM_ORDERS,
    to: order.customer.email,
    reply_to: ADMIN_EMAIL,
    subject: `Your Dorra order ${order.ref} — ${order.status}`,
    html,
  });
}

async function sendReviewNotification(review) {
  const html = baseTemplate(`
    <p class="dorra-text-dark" style="font-family:Georgia,serif;font-size:20px;font-weight:300;color:#062318;margin:0 0 12px">
      New Review Pending Approval
    </p>
    <p class="dorra-text-dark-body" style="font-size:13px;color:#3d2f1f;line-height:1.8"><strong>${review.name}</strong>${review.piece ? ' — ' + review.piece : ''}</p>
    <p class="dorra-text-dark-muted" style="font-size:13px;color:#7a6040;line-height:1.8;font-style:italic">"${review.text}"</p>
    <p class="dorra-text-dark-muted" style="font-size:11px;color:#7a6040;margin-top:16px">Log in to your admin panel to approve or reject this review.</p>
  `);

  return resend.emails.send({
    from: FROM_ADMIN,
    to: ADMIN_EMAIL,
    subject: `New review — ${review.name} — pending approval`,
    html,
  });
}

async function sendRequestNotification(type, data) {
  const html = baseTemplate(`
    <p class="dorra-text-dark" style="font-family:Georgia,serif;font-size:20px;font-weight:300;color:#062318;margin:0 0 12px">
      New ${type} Request
    </p>
    <table width="100%" cellpadding="0" cellspacing="0" style="text-align:left">
      <tr><td class="dorra-text-dark-muted" style="font-size:12px;color:#7a6040;padding:4px 0;width:110px">Order Ref</td><td class="dorra-text-dark-body" style="font-size:12px;color:#3d2f1f">${data.ref || ''}</td></tr>
      <tr><td class="dorra-text-dark-muted" style="font-size:12px;color:#7a6040;padding:4px 0">Name</td><td class="dorra-text-dark-body" style="font-size:12px;color:#3d2f1f">${data.name || ''}</td></tr>
      <tr><td class="dorra-text-dark-muted" style="font-size:12px;color:#7a6040;padding:4px 0">Address</td><td class="dorra-text-dark-body" style="font-size:12px;color:#3d2f1f">${data.address || ''}</td></tr>
      <tr><td class="dorra-text-dark-muted" style="font-size:12px;color:#7a6040;padding:4px 0">Reason</td><td class="dorra-text-dark-body" style="font-size:12px;color:#3d2f1f">${data.reason || ''}</td></tr>
      ${data.details ? `<tr><td class="dorra-text-dark-muted" style="font-size:12px;color:#7a6040;padding:4px 0">Details</td><td class="dorra-text-dark-body" style="font-size:12px;color:#3d2f1f">${esc(data.details)}</td></tr>` : ''}
      ${data.photo ? `<tr><td class="dorra-text-dark-muted" style="font-size:12px;color:#7a6040;padding:4px 0">Photo</td><td class="dorra-text-dark-body" style="font-size:12px;color:#3d2f1f">attached to this email</td></tr>` : ''}
    </table>
  `);

  return resend.emails.send({
    from: FROM_ADMIN,
    to: ADMIN_EMAIL,
    subject: `New ${type} request${data.ref ? ' — ' + data.ref : ''}`,
    html,
    attachments: data.photo ? [dataUriToAttachment(data.photo, `${data.ref || 'exchange'}-photo`)].filter(Boolean) : undefined,
  });
}

// Batch/marketing message - sent individually to each recipient in a loop by the
// route handler (not a true bulk-send API call), reusing the same visual template
// as every other Dorra email so it looks consistent with order confirmations.
async function sendBatchMessage(to, name, subject, message) {
  const firstName = (name || '').split(' ')[0];
  const paragraphs = String(message)
    .split(/\n{2,}/)
    .map(p => `<p class="dorra-text-dark-body" style="font-size:15px;color:#3d2f1f;line-height:1.85;margin:0 0 14px">${p.replace(/\n/g, '<br>')}</p>`)
    .join('');

  const html = baseTemplate(`
    <span class="dorra-text-gold" style="font-size:13px;letter-spacing:0.4em;text-transform:uppercase;color:#b8913c;display:block;margin-bottom:12px">From Dorra</span>
    ${firstName ? `<h2 class="dorra-text-dark" style="font-family:Georgia,serif;font-size:24px;font-weight:300;color:#062318;margin:0 0 16px">Hi ${firstName},</h2>` : ''}
    ${paragraphs}
    <p class="dorra-text-dark-muted" style="font-size:12px;color:#7a6040;line-height:1.8;margin-top:20px">
      Reply to this email or reach us on Instagram <strong>@dorrastones</strong> any time.
    </p>
  `);

  return resend.emails.send({
    from: FROM_ADMIN,
    to,
    reply_to: ADMIN_EMAIL,
    subject,
    html,
  });
}

module.exports = { sendOrderConfirmation, sendAdminNotification, sendStatusUpdate, sendReviewNotification, sendRequestNotification, sendBatchMessage };
