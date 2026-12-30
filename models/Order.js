const mongoose = require('mongoose');

const itemSchema = new mongoose.Schema({
  name:       String,
  stone:      String,          // stones the customer chose, incl. swaps + shades
  stones:     [String],        // original design stones
  size:       String,
  chain:      String,          // Nour: Thicker or Fine
  length:     String,          // necklace length shown on the page
  wireColor:  String,          // gold / silver finish
  decoWires:  [String],        // bespoke decorative wires
  inspoImg:   String,          // customer's inspiration photo (data URL), bespoke only
  isCustom:   Boolean,
  customNote: String,          // full bespoke spec
  qty:        Number,
  price:      Number,
  type:       String,      // Ring / Bracelet / Necklace ...
  packaging:  String,          // how this piece is packed, as shown at checkout
  tins:       Number,      // Dorra tins to pack with this piece (free + paid)
  oldWire:    Boolean,     // piece shown in the earlier, finer wire photo: made in the new thicker wire
  tinKind:    String,      // 'black' (small, rings) or 'copper' (large, bracelets/necklaces)
  swapDeposit: Boolean,    // swapped-stone piece: 40% deposit
  freeKit:    Boolean,     // the automatic free Copper Care Kit (EGP 0)
  freeTin:    Number,      // 1 if one of those tins is the free one
}, { _id: false });

const orderSchema = new mongoose.Schema({
  ref:      { type: String, unique: true },
  status:   { type: String, default: 'pending' },
  adminStatus: String,
  customer: { name: String, phone: String, email: String, address: String, city: String, area: String, areaOther: String, notes: String },
  items:    [itemSchema],
  packaging: mongoose.Schema.Types.Mixed,
  shipping:  Number,
  subtotal:  Number,
  tinCount:  Number,      // total Dorra tins to pack
  tinCopper: Number,      // large copper-coloured tins to pack
  tinBlack:  Number,      // small black tins to pack
  tinFree:   Number,      // 1 if one is free (order has a bracelet/necklace)
  careKitFree: Number,    // 1 if the order got a free care kit
  tinFee:    Number,      // EGP charged for tins
  total:     Number,
  promoCode: String,
  discount:  Number,
  bfDiscount:   Number,   // Black Friday free-piece value
  bfFreeCount:  Number,
  mysteryGifts: Number,   // gifts to pack with this order
  payment:   String,
  instapayRef: String,
  instapayScreenshot: String,
  isCustom:  Boolean,
  deposit:   Number,
  balance:   Number,
  dueNow:    Number,
  dueOnDelivery: Number,
  emailSent: { type: Boolean, default: false },
  date:      String,
}, { timestamps: true, strict: false });

module.exports = mongoose.model('Order', orderSchema);
