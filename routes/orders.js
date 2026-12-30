const router  = require('express').Router();
const Order   = require('../models/Order');
const mailer  = require('../utils/mailer');
const Stock   = require('../models/Stock');

// ---- Limited small-batch pieces. Item name -> stock slug. A piece with no stock record counts as sold out (0).
const LIMITED = { 'Mi Amore': 'mi-amore' };

// ---- Delivery areas. To open a new area, add it to this one list (and to DELIVERY_AREAS at the top of the frontend App.jsx).
const OTHER_AREA = 'Other area in Cairo';
const DELIVERY_AREAS = ['Nasr City', 'Heliopolis', 'New Cairo (Tagamoa / 5th Settlement)', 'Madinaty', 'El Sherouk', 'El Rehab', 'Badr City', 'Maadi', 'Mokattam', 'Zamalek', 'Downtown Cairo', 'Shubra', '10th of Ramadan City', OTHER_AREA];
const RAMADAN_AREA = '10th of Ramadan City';
const shippingFor = a => (a === RAMADAN_AREA ? 50 : 70);
function applyShipping(body) {
  const want = shippingFor(body.customer && body.customer.area);
  const have = Number(body.shipping) || 0;
  if (have !== want) {
    const d = want - have;
    console.warn('Shipping mismatch, correcting by', d);
    body.shipping = want;
    body.total = (Number(body.total) || 0) + d;
    if (Number(body.dueOnDelivery) > 0) body.dueOnDelivery += d; else body.dueNow = (Number(body.dueNow) || 0) + d;
  }
}
function areaError(body) {
  const c = body && body.customer;
  if (!c || !DELIVERY_AREAS.includes(c.area)) return 'We currently deliver across Cairo. Choose your area at checkout.';
  if (c.area === OTHER_AREA && !String(c.areaOther || '').trim()) return 'Please type your area in Cairo.';
  return null;
}

// ---- Free Copper Care Kit: one kit is free when the JEWELRY (not tins, shipping or the kit) is over EGP 700.
const KIT_FREE_OVER = 700;
const KIT_PRICE = 150;
function applyKit(body) {
  const items = Array.isArray(body.items) ? body.items : [];
  const isKit = i => /care/i.test(String(i.type || ''));
  const jewelry = items.filter(i => !isKit(i)).reduce((n, i) => n + (Number(i.price) || 0) * (Number(i.qty) || 0), 0);
  const eligible = jewelry > KIT_FREE_OVER ? 1 : 0;
  // free kit units the browser claims vs what is allowed
  const claimed = items.filter(i => isKit(i) && Number(i.price) === 0).reduce((n, i) => n + (Number(i.qty) || 0), 0);
  let delta = 0;
  if (claimed > eligible) {
    // not allowed: charge the normal price for the extra free kits
    let extra = claimed - eligible;
    items.filter(i => isKit(i) && Number(i.price) === 0).forEach(i => {
      const k = Math.min(extra, Number(i.qty) || 0);
      if (k > 0) { extra -= k; i.price = KIT_PRICE; i.freeKit = false; delta += k * KIT_PRICE; }
    });
  } else if (claimed < eligible) {
    const kits = items.filter(isKit);
    if (kits.length) {
      const k = kits[0];
      if ((Number(k.qty) || 1) > 1) { k.qty -= 1; items.push({ ...k, qty: 1, price: 0, freeKit: true }); }
      else { k.price = 0; k.freeKit = true; }
      delta -= KIT_PRICE;
    } else {
      items.push({ name: 'Copper Care Kit', type: 'Care', qty: 1, price: 0, freeKit: true, stones: [], tins: 0, freeTin: 0 });
    }
  }
  if (delta !== 0) {
    console.warn('Care kit mismatch, correcting by', delta);
    body.total = (Number(body.total) || 0) + delta;
    if (Number(body.dueOnDelivery) > 0) body.dueOnDelivery += delta; else body.dueNow = (Number(body.dueNow) || 0) + delta;
  }
  body.careKitFree = eligible;
}

// ---- Dorra tins. Small black tin = rings, large copper-coloured tin = bracelets and necklaces.
// Every tin is EGP 75, except ONE free copper tin when a bracelet/necklace has a tin (never for a ring).
// Recomputed here so the browser can never set its own tin price.
const TIN_PRICE = 75;
const isGift = i => /bracelet|necklace/i.test(String(i.type || ''));
function applyTins(body) {
  const items = Array.isArray(body.items) ? body.items : [];
  items.forEach(i => {
    const q = Math.max(1, Math.floor(Number(i.qty) || 1));
    let t = Math.floor(Number(i.tins) || 0);
    if (!(t > 0) || /care/i.test(String(i.type || ''))) t = 0;
    i.tins = Math.min(t, q);
    i.tinKind = isGift(i) ? 'copper' : 'black';
    i.freeTin = 0;
  });
  const gifts = items.filter(isGift);
  const copper = gifts.reduce((n, i) => n + i.tins, 0);
  const black = items.filter(i => !isGift(i)).reduce((n, i) => n + i.tins, 0);
  const free = copper > 0 ? 1 : 0;
  if (free) {
    const chosen = gifts.find(i => i.tins > 0 && Number(i.freeTinClient) === 1) || gifts.find(i => i.tins > 0);
    chosen.freeTin = 1;
  }
  const fee = (black + Math.max(copper - free, 0)) * TIN_PRICE;
  const clientFee = Number(body.tinFee) || 0;
  const delta = fee - clientFee;
  if (delta !== 0) {
    console.warn('Tin fee mismatch, correcting by', delta);
    body.total = (Number(body.total) || 0) + delta;
    if (Number(body.dueOnDelivery) > 0) body.dueOnDelivery += delta; else body.dueNow = (Number(body.dueNow) || 0) + delta;
  }
  body.tinCount = copper + black; body.tinCopper = copper; body.tinBlack = black; body.tinFree = free; body.tinFee = fee;
}

// POST /api/orders — save a new order
router.post('/', async (req, res) => {
  try {
    // Only deliver to the areas on the list: no order is created and nothing is taken otherwise.
    const aErr = areaError(req.body);
    if (aErr) return res.status(400).json({ error: aErr, code: 'AREA_NOT_ALLOWED' });
    // Pieces with swapped stones and bespoke pieces need a deposit: cash on delivery is not allowed for them.
    const phoneDigits = String((req.body.customer && req.body.customer.phone) || '').replace(/[\s\-().]/g, '');
    const phoneLocal = phoneDigits.startsWith('+20') ? '0' + phoneDigits.slice(3) : phoneDigits.startsWith('0020') ? '0' + phoneDigits.slice(4) : phoneDigits;
    if (!/^01[0125]\d{8}$/.test(phoneLocal)) return res.status(400).json({ error: 'Enter an Egyptian mobile number, like 010 1234 5678.', code: 'PHONE_INVALID' });
    if (req.body.customer) req.body.customer.phone = phoneLocal;
    if (String(req.body.promoCode || '').split(',').filter(x => x.trim()).length > 1) return res.status(400).json({ error: 'Only one promo code can be used per order.', code: 'PROMO_LIMIT' });
    // A thicker chain only comes in gold-toned.
    if ((req.body.items || []).some(i => String(i.chain || '') === 'Thicker' && /silver/i.test(String(i.wireColor || '')))) return res.status(400).json({ error: 'The thicker chain only comes in gold-toned. Please choose the fine chain for silver-toned.', code: 'CHAIN_FINISH' });
    const needsDeposit = (req.body.items || []).some(i => i.swapDeposit || i.isCustom);
    if (needsDeposit && String(req.body.payment || '') === 'full_cod') return res.status(400).json({ error: 'Pieces with swapped stones need a 40% deposit by InstaPay. Please choose an InstaPay option.', code: 'DEPOSIT_REQUIRED' });
    applyShipping(req.body);
    applyKit(req.body);
    // remember which piece the customer picked for the free tin before it is recomputed
    (Array.isArray(req.body.items) ? req.body.items : []).forEach(i => { i.freeTinClient = i.freeTin; });
    applyTins(req.body);
    (req.body.items || []).forEach(i => { delete i.freeTinClient; });
    // Limited small-batch pieces: take them from the stock first; refuse the order if there are not enough left.
    const taken = [];
    const want = {};
    (req.body.items || []).forEach(i => { const s = LIMITED[i.name]; if (s) want[s] = (want[s] || 0) + Math.max(1, Math.floor(Number(i.qty) || 1)); });
    for (const slug of Object.keys(want)) {
      const got = await Stock.findOneAndUpdate({ slug, remaining: { $gte: want[slug] } }, { $inc: { remaining: -want[slug] } }, { new: true });
      if (!got) {
        for (const t of taken) await Stock.updateOne({ slug: t.slug }, { $inc: { remaining: t.n } });
        return res.status(409).json({ error: 'Sorry, this piece has just sold out. DM us on Instagram for the next batch.', code: 'SOLD_OUT' });
      }
      taken.push({ slug, n: want[slug] });
    }
    const order = new Order(req.body);
    try { await order.save(); }
    catch (saveErr) { for (const t of taken) await Stock.updateOne({ slug: t.slug }, { $inc: { remaining: t.n } }); throw saveErr; }

    // Send confirmation email to customer
    try {
      await mailer.sendOrderConfirmation(order);
      order.emailSent = true;
      await order.save();
    } catch(emailErr) {
      console.error('Email failed:', emailErr.message);
      // Don't fail the order if email fails
    }

    // Notify Hania
    try {
      await mailer.sendAdminNotification(order);
    } catch(e) { console.error('Admin email failed:', e.message); }

    res.status(201).json({ success: true, ref: order.ref, id: order._id });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: 'Order reference already exists' });
    }
    console.error(err);
    res.status(500).json({ error: 'Failed to save order' });
  }
});

// GET /api/orders/stock — public: pieces left of each limited piece
router.get('/stock', async (req, res) => {
  try {
    const docs = await Stock.find({ slug: { $in: Object.values(LIMITED) } });
    const out = {};
    Object.values(LIMITED).forEach(s => { out[s] = 0; });
    docs.forEach(d => { out[d.slug] = d.remaining; });
    res.json(out);
  } catch (err) { res.status(500).json({ error: 'Failed to read stock' }); }
});

// PATCH /api/orders/stock/:slug — admin: set how many are available
router.patch('/stock/:slug', async (req, res) => {
  try {
    if (req.headers['x-admin-secret'] !== process.env.ADMIN_SECRET) return res.status(401).json({ error: 'Unauthorized' });
    if (!Object.values(LIMITED).includes(req.params.slug)) return res.status(404).json({ error: 'Unknown piece' });
    const n = Math.floor(Number(req.body && req.body.remaining));
    if (!(n >= 0) || n > 1000) return res.status(400).json({ error: 'Enter a number from 0 to 1000' });
    const d = await Stock.findOneAndUpdate({ slug: req.params.slug }, { remaining: n }, { upsert: true, new: true });
    res.json({ slug: d.slug, remaining: d.remaining });
  } catch (err) { res.status(500).json({ error: 'Failed to set stock' }); }
});

// GET /api/orders — admin: get all orders
router.get('/', async (req, res) => {
  try {
    if (req.headers['x-admin-secret'] !== process.env.ADMIN_SECRET) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    const orders = await Order.find().sort({ createdAt: -1 });
    res.json(orders);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch orders' });
  }
});

// PATCH /api/orders/:ref/status — admin: update order status
router.patch('/:ref/status', async (req, res) => {
  try {
    if (req.headers['x-admin-secret'] !== process.env.ADMIN_SECRET) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    const order = await Order.findOneAndUpdate(
      { ref: req.params.ref },
      { status: req.body.status },
      { new: true }
    );
    if (!order) return res.status(404).json({ error: 'Order not found' });

    // Email customer on status change
    if (['confirmed','shipped','delivered'].includes(req.body.status)) {
      try { await mailer.sendStatusUpdate(order); } catch(e) {}
    }
    res.json({ success: true, order });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update order' });
  }
});


// GET /api/orders/returns-list — admin
router.get('/returns-list', async (req, res) => {
  try {
    if (req.headers['x-admin-secret'] !== process.env.ADMIN_SECRET)
      return res.status(401).json({ error: 'Unauthorized' });
    const Return = require('../models/Return');
    const items = await Return.find().sort({ createdAt: -1 });
    res.json(items);
  } catch(err) { res.status(500).json({ error: err.message }); }
});

// GET /api/orders/exchanges-list — admin
router.get('/exchanges-list', async (req, res) => {
  try {
    if (req.headers['x-admin-secret'] !== process.env.ADMIN_SECRET)
      return res.status(401).json({ error: 'Unauthorized' });
    const Exchange = require('../models/Exchange');
    const items = await Exchange.find().sort({ createdAt: -1 });
    res.json(items);
  } catch(err) { res.status(500).json({ error: err.message }); }
});

// PATCH /api/orders/returns-list/:id — admin accept/deny
router.patch('/returns-list/:id', async (req, res) => {
  try {
    if (req.headers['x-admin-secret'] !== process.env.ADMIN_SECRET)
      return res.status(401).json({ error: 'Unauthorized' });
    const Return = require('../models/Return');
    const item = await Return.findByIdAndUpdate(req.params.id, { status: req.body.status }, { new: true });
    res.json({ success: true, item });
  } catch(err) { res.status(500).json({ error: err.message }); }
});

// PATCH /api/orders/exchanges-list/:id — admin accept/deny
router.patch('/exchanges-list/:id', async (req, res) => {
  try {
    if (req.headers['x-admin-secret'] !== process.env.ADMIN_SECRET)
      return res.status(401).json({ error: 'Unauthorized' });
    const Exchange = require('../models/Exchange');
    const item = await Exchange.findByIdAndUpdate(req.params.id, { status: req.body.status }, { new: true });
    res.json({ success: true, item });
  } catch(err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;

// POST /api/returns — submit a return request
router.post('/returns', async (req, res) => {
  try {
    const { ref, name, address, reason } = req.body;
    const phone = String(req.body.phone || '').slice(0, 40);
    const Return = require('../models/Return');
    const item = new Return({ ref, name, phone, address, reason });
    await item.save();
    const mailer = require('../utils/mailer');
    try { await mailer.sendRequestNotification('Return', { ref, name, phone, address, reason }); } catch(e) {}
    res.status(201).json({ success: true });
  } catch(err) {
    res.status(500).json({ error: 'Failed to submit return' });
  }
});

// POST /api/exchanges — submit an exchange request
router.post('/exchanges', async (req, res) => {
  try {
    const { ref, name, address, reason } = req.body;
    const phone = String(req.body.phone || '').slice(0, 40);
    const details = String(req.body.details || '').slice(0, 1000);
    const photo = typeof req.body.photo === 'string' && req.body.photo.startsWith('data:image/') ? req.body.photo : '';
    const Exchange = require('../models/Exchange');
    const item = new Exchange({ ref, name, phone, address, reason, details, photo });
    await item.save();
    const mailer = require('../utils/mailer');
    try { await mailer.sendRequestNotification('Exchange', { ref, name, phone, address, reason, details, photo }); } catch(e) {}
    res.status(201).json({ success: true });
  } catch(err) {
    res.status(500).json({ error: 'Failed to submit exchange' });
  }
});
