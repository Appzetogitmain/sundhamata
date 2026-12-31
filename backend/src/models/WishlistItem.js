import mongoose from 'mongoose';

const wishlistItemSchema = new mongoose.Schema(
  {
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true },
    itemType: { type: String, enum: ['product', 'refurbished'], required: true },
    refId: { type: mongoose.Schema.Types.ObjectId, required: true },
    variant: { type: String, trim: true, maxlength: 80, default: '' },
    color: { type: String, trim: true, maxlength: 40, default: '' },
  },
  { timestamps: true }
);

wishlistItemSchema.index({ customerId: 1, itemType: 1, refId: 1, variant: 1 }, { unique: true });
wishlistItemSchema.index({ customerId: 1, createdAt: -1 });

export const WishlistItem = mongoose.model('WishlistItem', wishlistItemSchema);
