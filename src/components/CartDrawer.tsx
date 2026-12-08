import React from 'react';
import { DigitalProduct, CartItem } from '../types';
import { X, Trash2, ShoppingBag, Plus, Minus, ArrowRight, Ban } from 'lucide-react';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  cartItems: CartItem[];
  products: DigitalProduct[];
  onUpdateQuantity: (productId: string, quantity: number) => void;
  onRemoveItem: (productId: string) => void;
  onClearCart: () => void;
  onCheckout: () => void;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({
  isOpen,
  onClose,
  cartItems,
  products,
  onUpdateQuantity,
  onRemoveItem,
  onClearCart,
  onCheckout,
}) => {
  if (!isOpen) return null;

  const resolvedRows = cartItems
    .map((ci) => {
      const product = products.find((p) => p.productId === ci.productId || p.id === ci.productId);
      return product ? { ...ci, product } : null;
    })
    .filter((r): r is { productId: string; quantity: number; product: DigitalProduct } => r !== null);

  const currency = resolvedRows[0]?.product.currency || 'USD';
  const subtotal = resolvedRows.reduce((sum, r) => sum + r.product.price * r.quantity, 0);
  const hasUnavailableItem = resolvedRows.some((r) => !r.product.isBuyEnabled || !r.product.isPublished || !r.product.isActive);

  const formatMoney = (amount: number, curr = currency) =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency: curr }).format(amount);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-xs">
      <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col border-l border-slate-200">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-5 h-5 text-blue-600" />
            <h2 className="text-base font-bold text-slate-900">Your Cart</h2>
            <span className="text-xs font-semibold text-slate-500 tabular-nums">
              ({resolvedRows.reduce((s, r) => s + r.quantity, 0)} items)
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-lg cursor-pointer"
            aria-label="Close Cart"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Cart Items */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {resolvedRows.length === 0 ? (
            <div className="text-center py-16 space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                <ShoppingBag className="w-6 h-6" />
              </div>
              <p className="text-sm font-semibold text-slate-800">Your cart is empty</p>
              <p className="text-xs text-slate-500 max-w-xs mx-auto">
                Browse the Digital Products catalog to add software templates, UI kits, or toolkits.
              </p>
            </div>
          ) : (
            resolvedRows.map(({ product, quantity }) => (
              <div
                key={product.productId}
                className="p-3.5 rounded-xl border border-slate-200 bg-white flex gap-3.5"
              >
                <img
                  src={product.imageUrl || '/src/assets/images/web_app_dashboard_1793079158006.jpg'}
                  alt={product.name}
                  referrerPolicy="no-referrer"
                  className="w-16 h-16 rounded-lg object-cover border border-slate-100 shrink-0"
                />
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900 line-clamp-1">
                      {product.name}
                    </h4>
                    <button
                      type="button"
                      onClick={() => onRemoveItem(product.productId)}
                      className="text-slate-400 hover:text-red-600 p-0.5 cursor-pointer"
                      aria-label={`Remove ${product.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <p className="text-xs text-slate-500 tabular-nums">
                    {formatMoney(product.price, product.currency)} each
                  </p>

                  {!product.isBuyEnabled && (
                    <p className="text-2xs font-semibold text-amber-700 inline-flex items-center gap-1">
                      <Ban className="w-3 h-3" />
                      Purchases currently unavailable
                    </p>
                  )}

                  <div className="flex items-center justify-between pt-1">
                    <div className="inline-flex items-center border border-slate-200 rounded-lg">
                      <button
                        type="button"
                        onClick={() => onUpdateQuantity(product.productId, Math.max(1, quantity - 1))}
                        className="p-1 text-slate-600 hover:bg-slate-100 cursor-pointer"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="px-2.5 text-xs font-bold text-slate-900 tabular-nums">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateQuantity(product.productId, Math.min(99, quantity + 1))}
                        className="p-1 text-slate-600 hover:bg-slate-100 cursor-pointer"
                        aria-label="Increase quantity"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                    <span className="text-xs sm:text-sm font-bold text-slate-900 tabular-nums">
                      {formatMoney(product.price * quantity, product.currency)}
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        {resolvedRows.length > 0 && (
          <div className="p-5 border-t border-slate-200 bg-slate-50 space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="font-semibold text-slate-600">Estimated Total</span>
              <span className="text-lg font-extrabold text-slate-900 tabular-nums">
                {formatMoney(subtotal)}
              </span>
            </div>
            <p className="text-2xs text-slate-500">
              Final total is verified securely on the server at checkout before PayPal authorization.
            </p>
            <button
              type="button"
              disabled={hasUnavailableItem}
              onClick={onCheckout}
              className="w-full py-3 px-4 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-bold text-xs sm:text-sm rounded-xl flex items-center justify-center gap-2 transition-colors shadow-sm cursor-pointer"
            >
              <span>Proceed to PayPal Checkout</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClearCart}
              className="w-full py-2 text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Clear Cart
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
