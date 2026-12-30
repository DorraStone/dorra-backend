const mongoose = require('mongoose');
const ExchangeSchema = new mongoose.Schema({
  ref: String,
  name: String,
  phone: String,
  address: String,
  details: String,
  photo: String,
  reason: String,
  status: { type: String, default: 'pending' },
  createdAt: { type: Date, default: Date.now }
});
module.exports = mongoose.model('Exchange', ExchangeSchema);
