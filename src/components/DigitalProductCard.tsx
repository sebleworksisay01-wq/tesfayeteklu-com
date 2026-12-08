import React, { useState } from 'react';
import { DigitalProduct } from '../types';
import { Package, ShoppingBag, ShoppingCart, ArrowRight, Ban, CheckCircle2 } from 'lucide-react';

interface DigitalProductCardProps {
  product: DigitalProduct;
  onViewDetails: (product: DigitalProduct) => void;
  onBuyNow: (product: DigitalProduct) => void;
  onAddToCart: (product: DigitalProduct) => void;
}

export const DigitalProductCard: React.FC<DigitalProductCardProps> = ({
  product,
  onViewDetails,
  onBuyNow,
  onAddToCart,
}) => {
  const [imgError, setImgError] = useState(false);

  const formattedPrice = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: product.currency || 'USD',
  }).format(product.price || 0);

  return (
    <article className="group bg-white rounded-xl border border-slate-200 hover:border-slate-300 hover:shadow-md transition-all flex flex-col overflow-hidden">
      {/* Cover Image */}
      <div
        onClick={() => onViewDetails(product)}
        className="relative aspect-16/10 bg-slate-100 overflow-hidden border-b border-slate-100 cursor-pointer"
      >
        {!imgError && product.imageUrl ? (
          <img
            src={product.imageUrl}
            alt={product.name}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover object-center group-hover:scale-102 transition-transform duration-300"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-6 bg-linear-to-br from-slate-100 to-slate-200 text-slate-500">
            <Package className="w-8 h-8 mb-2 text-slate-400" />
            <span className="text-xs font-semibold text-center line-clamp-1">{product.name}</span>
          </div>
        )}
      </div>

      {/* Content */}
      <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
        <div className="space-y-2.5">
          {/* Unboxed Clean Metadata */}
          <div className="flex items-center flex-wrap gap-x-2 gap-y-1 text-xs text-slate-500">
            <span className="font-semibold text-slate-800">{product.category}</span>
            {product.version && (
              <>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span>v{product.version}</span>
              </>
            )}
            <span aria-hidden="true" className="text-slate-300">·</span>
            {product.isBuyEnabled ? (
              <span className="text-emerald-700 font-semibold inline-flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3 shrink-0" />
                Available
              </span>
            ) : (
              <span className="text-amber-700 font-semibold inline-flex items-center gap-1">
                <Ban className="w-3 h-3 shrink-0" />
                Unavailable
              </span>
            )}
          </div>

          <h3
            onClick={() => onViewDetails(product)}
            className="text-base font-bold text-slate-900 group-hover:text-blue-600 cursor-pointer transition-colors leading-snug line-clamp-1"
          >
            {product.name}
          </h3>

          <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
            {product.shortDescription || product.description}
          </p>

          <div className="pt-1 flex items-baseline justify-between">
            <span className="text-lg font-extrabold text-slate-900 tabular-nums">{formattedPrice}</span>
            {product.sku && (
              <span className="text-2xs font-mono text-slate-400">SKU: {product.sku}</span>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="pt-3 border-t border-slate-100 space-y-2.5">
          {product.isBuyEnabled ? (
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onViewDetails(product)}
                className="text-xs font-semibold text-slate-700 hover:text-blue-600 inline-flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>Details</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onAddToCart(product)}
                  title="Add to Cart"
                  className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-lg inline-flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <ShoppingCart className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
                <button
                  type="button"
                  onClick={() => onBuyNow(product)}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer shadow-xs"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  <span>Buy Now</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onViewDetails(product)}
                className="text-xs font-semibold text-slate-700 hover:text-blue-600 inline-flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>Details</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <span className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
                Purchases currently unavailable
              </span>
            </div>
          )}
        </div>
      </div>
    </article>
  );
};
