const mongoose = require('mongoose');
// Limited small-batch pieces (e.g. Mi Amore). "remaining" is set by Hania in the admin page and goes down by 1 per piece sold.
const stockSchema = new mongoose.Schema({
  slug:      { type: String, required: true, unique: true },
  remaining: { type: Number, default: 0, min: 0 },
}, { timestamps: true });
module.exports = mongoose.models.Stock || mongoose.model('Stock', stockSchema);
