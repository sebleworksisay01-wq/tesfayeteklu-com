import React, { useState, useEffect } from 'react';
import { DigitalProduct } from '../types';
import {
  X,
  Package,
  ShoppingBag,
  ShoppingCart,
  ShieldCheck,
  FileCode2,
  Ban,
  Plus,
  Minus,
} from 'lucide-react';

interface DigitalProductDetailModalProps {
  product: DigitalProduct | null;
  onClose: () => void;
  onBuyNow: (product: DigitalProduct, quantity: number) => void;
  onAddToCart: (product: DigitalProduct, quantity: number) => void;
}

export const DigitalProductDetailModal: React.FC<DigitalProductDetailModalProps> = ({
  product,
  onClose,
  onBuyNow,
  onAddToCart,
}) => {
  const [quantity, setQuantity] = useState(1);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setQuantity(1);
    setImgError(false);
  }, [product?.productId]);

  if (!product) return null;

  const formattedPrice = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: product.currency || 'USD',
  }).format(product.price || 0);

  const formattedTotal = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: product.currency || 'USD',
  }).format((product.price || 0) * quantity);

  const formatBytes = (bytes?: number) => {
    if (!bytes || bytes <= 0) return 'Digital download';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 max-w-3xl w-full shadow-2xl overflow-hidden my-8">
        {/* Top Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <span className="font-semibold text-slate-900">{product.category}</span>
            <span className="text-slate-300">·</span>
            <span className="font-mono">SKU: {product.sku}</span>
            {product.version && (
              <>
                <span className="text-slate-300">·</span>
                <span>v{product.version}</span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer"
            aria-label="Close product details"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12">
          {/* Left Image */}
          <div className="md:col-span-5 bg-slate-100 border-b md:border-b-0 md:border-r border-slate-100 flex items-center justify-center min-h-[240px]">
            {!imgError && product.imageUrl ? (
              <img
                src={product.imageUrl}
                alt={product.name}
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="w-full h-full object-cover max-h-[360px]"
              />
            ) : (
              <div className="p-8 text-center text-slate-400">
                <Package className="w-12 h-12 mx-auto mb-2" />
                <p className="text-xs font-medium">{product.name}</p>
              </div>
            )}
          </div>

          {/* Right Info */}
          <div className="md:col-span-7 p-6 space-y-5">
            <div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 leading-tight">
                {product.name}
              </h2>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                {product.shortDescription}
              </p>
            </div>

            {/* Deliverable Info */}
            <div className="grid grid-cols-2 gap-3 p-3.5 bg-slate-50 rounded-xl border border-slate-200/80 text-xs">
              <div className="flex items-center gap-2 text-slate-700">
                <FileCode2 className="w-4 h-4 text-blue-600 shrink-0" />
                <div className="min-w-0">
                  <div className="text-2xs text-slate-500">Package</div>
                  <div className="font-semibold truncate">{product.fileName || 'Digital License'}</div>
                </div>
              </div>
              <div className="flex items-center gap-2 text-slate-700">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <div className="min-w-0">
                  <div className="text-2xs text-slate-500">Delivery</div>
                  <div className="font-semibold truncate">{formatBytes(product.fileSize)}</div>
                </div>
              </div>
            </div>

            {product.description && product.description !== product.shortDescription && (
              <div className="space-y-1.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Product Description
                </h3>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line max-h-40 overflow-y-auto pr-1">
                  {product.description}
                </p>
              </div>
            )}

            {product.tags && product.tags.length > 0 && (
              <div className="text-xs text-slate-500">
                <span className="font-semibold text-slate-700">Includes: </span>
                {product.tags.join(' · ')}
              </div>
            )}

            {/* Pricing + Actions */}
            <div className="pt-4 border-t border-slate-100 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-2xs uppercase tracking-wider text-slate-500 font-semibold block">
                    Unit Price
                  </span>
                  <span className="text-2xl font-extrabold text-slate-900 tabular-nums">
                    {formattedPrice}
                  </span>
                </div>

                {product.isBuyEnabled && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-500 font-medium">Qty:</span>
                    <div className="inline-flex items-center border border-slate-200 rounded-lg bg-white">
                      <button
                        type="button"
                        onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                        className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-l-lg cursor-pointer"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="px-3 text-xs font-bold text-slate-900 tabular-nums">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => setQuantity((q) => Math.min(99, q + 1))}
                        className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-r-lg cursor-pointer"
                        aria-label="Increase quantity"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {product.isBuyEnabled ? (
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <button
                    type="button"
                    onClick={() => onAddToCart(product, quantity)}
                    className="flex-1 py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs sm:text-sm font-bold rounded-xl inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <ShoppingCart className="w-4 h-4" />
                    <span>Add to Cart</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onBuyNow(product, quantity)}
                    className="flex-1 py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold rounded-xl inline-flex items-center justify-center gap-2 transition-colors shadow-sm cursor-pointer"
                  >
                    <ShoppingBag className="w-4 h-4" />
                    <span>Buy Now ({formattedTotal})</span>
                  </button>
                </div>
              ) : (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex items-center gap-2.5 text-amber-800 text-xs font-semibold">
                  <Ban className="w-4 h-4 shrink-0" />
                  <span>Purchases currently unavailable for this product. Please check back later or contact TesfayeTech.</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
