import mongoose from 'mongoose';

const cartItemSchema = new mongoose.Schema(
  {
    itemType: { type: String, enum: ['product', 'refurbished'], required: true },
    refId: { type: mongoose.Schema.Types.ObjectId, required: true },
    variant: { type: String, trim: true, maxlength: 80, default: '' },
    color: { type: String, trim: true, maxlength: 40, default: '' },
    qty: { type: Number, required: true, min: 1, max: 20, default: 1 },
    addedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const cartSchema = new mongoose.Schema(
  {
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true, unique: true },
    items: { type: [cartItemSchema], default: [] },
  },
  { timestamps: true }
);

export const Cart = mongoose.model('Cart', cartSchema);
