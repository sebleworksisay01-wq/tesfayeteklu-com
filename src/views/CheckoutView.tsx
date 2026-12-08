import React, { useState, useEffect, useRef } from 'react';
import { User } from 'firebase/auth';
import {
  CartItem,
  DigitalProduct,
  Order,
  OrderItem,
  PayPalPublicConfig,
  UserProfile,
} from '../types';
import {
  fetchOrderQuote,
  fetchPayPalPublicConfig,
  createPayPalCheckoutOrder,
  capturePayPalCheckoutOrder,
  cancelPayPalCheckoutOrder,
  authorizeProductDownload,
} from '../services/api';
import {
  ShieldCheck,
  Lock,
  AlertCircle,
  CheckCircle2,
  ArrowLeft,
  Download,
  ShoppingBag,
  Loader2,
  Ban,
} from 'lucide-react';

declare global {
  interface Window {
    paypal?: {
      Buttons: (options: {
        style?: Record<string, string | number | boolean>;
        createOrder: () => Promise<string>;
        onApprove: (data: { orderID: string }) => Promise<void>;
        onCancel?: (data: { orderID?: string }) => Promise<void> | void;
        onError?: (err: unknown) => void;
      }) => {
        render: (selectorOrEl: string | HTMLElement) => Promise<void>;
        close?: () => void;
      };
    };
  }
}

interface CheckoutViewProps {
  currentUser: User | null;
  userProfile: UserProfile | null;
  isEmailVerified: boolean;
  isAdmin: boolean;
  cartItems: CartItem[];
  products: DigitalProduct[];
  onClearCart: () => void;
  onNavigateProducts: () => void;
  onNavigateLogin: () => void;
  onNavigateRegister: () => void;
  onNavigateDashboard: () => void;
}

export const CheckoutView: React.FC<CheckoutViewProps> = ({
  currentUser,
  userProfile,
  isEmailVerified,
  isAdmin,
  cartItems,
  products,
  onClearCart,
  onNavigateProducts,
  onNavigateLogin,
  onNavigateRegister,
  onNavigateDashboard,
}) => {
  const [quoteLoading, setQuoteLoading] = useState(true);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoteItems, setQuoteItems] = useState<OrderItem[]>([]);
  const [totalAmount, setTotalAmount] = useState<number>(0);
  const [currency, setCurrency] = useState<string>('USD');

  const [paypalConfig, setPaypalConfig] = useState<PayPalPublicConfig | null>(null);
  const [sdkLoaded, setSdkLoaded] = useState(false);
  const [sdkError, setSdkError] = useState<string | null>(null);

  const [processingPayment, setProcessingPayment] = useState(false);
  const [paymentMessage, setPaymentMessage] = useState<{ type: 'error' | 'info'; text: string } | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);
  const [downloadingProductId, setDownloadingProductId] = useState<string | null>(null);

  const paypalContainerRef = useRef<HTMLDivElement | null>(null);
  const idempotencyKeyRef = useRef<string>(`chk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const isVerifiedAuthenticated = Boolean(currentUser && (isEmailVerified || currentUser.emailVerified || isAdmin));

  // Load PayPal public config + authoritative backend order quote
  useEffect(() => {
    let active = true;
    const init = async () => {
      if (!isVerifiedAuthenticated || cartItems.length === 0) {
        setQuoteLoading(false);
        return;
      }
      setQuoteLoading(true);
      setQuoteError(null);
      try {
        const [ppCfg, quoteRes] = await Promise.all([
          fetchPayPalPublicConfig(),
          fetchOrderQuote(cartItems),
        ]);
        if (!active) return;
        setPaypalConfig(ppCfg);
        setQuoteItems(quoteRes.items);
        setTotalAmount(quoteRes.totalAmount);
        setCurrency(quoteRes.currency);
      } catch (err) {
        if (!active) return;
        setQuoteError(err instanceof Error ? err.message : 'Unable to validate checkout items.');
      } finally {
        if (active) setQuoteLoading(false);
      }
    };
    init();
    return () => {
      active = false;
    };
  }, [isVerifiedAuthenticated, cartItems]);

  // Dynamically load official PayPal JS SDK when configured
  useEffect(() => {
    if (!paypalConfig?.enabled || !paypalConfig?.configured || !paypalConfig.clientId || !currency || confirmedOrder) {
      return;
    }

    const scriptId = 'tesfayetech-paypal-js-sdk';
    const expectedSrc = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(paypalConfig.clientId)}&currency=${encodeURIComponent(currency)}&intent=capture`;

    const existingScript = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (existingScript && existingScript.src === expectedSrc && window.paypal) {
      setSdkLoaded(true);
      setSdkError(null);
      return;
    }

    if (existingScript) {
      existingScript.remove();
      setSdkLoaded(false);
    }

    const script = document.createElement('script');
    script.id = scriptId;
    script.src = expectedSrc;
    script.async = true;
    script.onload = () => {
      setSdkLoaded(true);
      setSdkError(null);
    };
    script.onerror = () => {
      setSdkLoaded(false);
      setSdkError('Failed to load the PayPal Checkout SDK. Please verify the Client ID configured by the administrator.');
    };
    document.body.appendChild(script);
  }, [paypalConfig, currency, confirmedOrder]);

  // Render official PayPal Buttons into container
  useEffect(() => {
    if (!sdkLoaded || !window.paypal || !paypalContainerRef.current || confirmedOrder || quoteError || quoteItems.length === 0) {
      return;
    }

    const container = paypalContainerRef.current;
    container.innerHTML = '';

    let latestInternalOrderId = '';
    const buttonsInstance = window.paypal.Buttons({
      style: {
        layout: 'vertical',
        color: 'blue',
        shape: 'rect',
        label: 'paypal',
        height: 44,
      },
      createOrder: async () => {
        setPaymentMessage(null);
        const created = await createPayPalCheckoutOrder({
          items: cartItems,
          customerName: userProfile?.fullName || currentUser?.displayName || undefined,
          idempotencyKey: idempotencyKeyRef.current,
        });
        latestInternalOrderId = created.orderId;
        return created.paypalOrderId;
      },
      onApprove: async (data) => {
        setProcessingPayment(true);
        setPaymentMessage(null);
        try {
          const captured = await capturePayPalCheckoutOrder({
            paypalOrderId: data.orderID,
            orderId: latestInternalOrderId || undefined,
          });
          setConfirmedOrder(captured.order);
          onClearCart();
        } catch (err) {
          setPaymentMessage({
            type: 'error',
            text: err instanceof Error ? err.message : 'Payment capture failed. Please check your PayPal account or try again.',
          });
          idempotencyKeyRef.current = `chk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        } finally {
          setProcessingPayment(false);
        }
      },
      onCancel: async (data) => {
        if (data?.orderID || latestInternalOrderId) {
          await cancelPayPalCheckoutOrder({
            paypalOrderId: data?.orderID,
            orderId: latestInternalOrderId,
          });
        }
        idempotencyKeyRef.current = `chk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        setPaymentMessage({
          type: 'info',
          text: 'PayPal checkout was cancelled. No charge was completed.',
        });
      },
      onError: (err) => {
        console.error('PayPal SDK error:', err);
        setPaymentMessage({
          type: 'error',
          text: 'PayPal encountered an error processing checkout. Please refresh and try again.',
        });
      },
    });

    buttonsInstance.render(container).catch((err) => {
      console.error('Failed rendering PayPal buttons:', err);
      setSdkError('Unable to initialize PayPal payment buttons.');
    });

    return () => {
      try {
        buttonsInstance.close?.();
      } catch {
        // Ignore cleanup
      }
    };
  }, [sdkLoaded, confirmedOrder, quoteError, quoteItems, cartItems, userProfile, currentUser, onClearCart]);

  const handleAuthorizedDownload = async (orderId: string, productId: string) => {
    setDownloadingProductId(productId);
    try {
      const { downloadUrl } = await authorizeProductDownload(orderId, productId);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = '';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) {
      setPaymentMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to start download.',
      });
    } finally {
      setDownloadingProductId(null);
    }
  };

  const formatMoney = (val: number, curr = currency) =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency: curr }).format(val);

  // 1. Confirmed Order Receipt Screen
  if (confirmedOrder) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6">
          <div className="flex items-start gap-4 pb-6 border-b border-slate-100">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                Payment Confirmed
              </span>
              <h1 className="text-2xl font-extrabold text-slate-900 mt-0.5">
                Thank you for your purchase
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 mt-1">
                Order <strong className="font-mono text-slate-900">{confirmedOrder.orderId}</strong> has been verified via PayPal. Your digital files are ready for download below and saved in your User Dashboard.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs">
            <div>
              <span className="text-slate-500 block">PayPal Transaction ID</span>
              <span className="font-mono font-bold text-slate-900 break-all">
                {confirmedOrder.paypalCaptureId || confirmedOrder.paypalOrderId}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Total Paid</span>
              <span className="font-bold text-slate-900 text-sm tabular-nums">
                {formatMoney(confirmedOrder.totalAmount, confirmedOrder.currency)}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Date</span>
              <span className="font-semibold text-slate-900">
                {new Date(confirmedOrder.purchasedAt).toLocaleString()}
              </span>
            </div>
          </div>

          <div className="space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Your Digital Deliverables</h2>
            {(confirmedOrder.items || []).map((item) => (
              <div
                key={item.productId}
                className="p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={item.imageUrl || '/src/assets/images/web_app_dashboard_1793079158006.jpg'}
                    alt={item.productName}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-lg object-cover border border-slate-100 shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 truncate">{item.productName}</p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      Qty: {item.quantity} · {formatMoney(item.lineTotal, confirmedOrder.currency)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={downloadingProductId === item.productId}
                  onClick={() => handleAuthorizedDownload(confirmedOrder.orderId, item.productId)}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  {downloadingProductId === item.productId ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>Download Product</span>
                </button>
              </div>
            ))}
          </div>

          {paymentMessage && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
              {paymentMessage.text}
            </div>
          )}

          <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={onNavigateProducts}
              className="px-4 py-2 text-xs font-semibold text-slate-700 hover:text-slate-900 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Browse More Products</span>
            </button>
            <button
              type="button"
              onClick={onNavigateDashboard}
              className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl cursor-pointer"
            >
              View in My Purchases &amp; Receipts →
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 2. Authentication Gate for Unauthenticated / Unverified Users
  if (!isVerifiedAuthenticated) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-200 text-blue-600 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-extrabold text-slate-900">Sign In to Complete Purchase</h1>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            Only registered and email-verified TesfayeTech accounts can complete purchases and access protected digital product downloads. Your cart items will remain saved.
          </p>
          <div className="pt-2 flex flex-col sm:flex-row gap-2.5 justify-center">
            <button
              type="button"
              onClick={onNavigateLogin}
              className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold rounded-xl cursor-pointer"
            >
              Sign In &amp; Continue Checkout
            </button>
            <button
              type="button"
              onClick={onNavigateRegister}
              className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs sm:text-sm font-semibold rounded-xl cursor-pointer"
            >
              Create Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 3. Empty Cart View
  if (cartItems.length === 0) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
            <ShoppingBag className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">No Products Selected</h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Select a digital product from the catalog before proceeding to checkout.
          </p>
          <button
            type="button"
            onClick={onNavigateProducts}
            className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold rounded-xl cursor-pointer"
          >
            Explore Digital Products
          </button>
        </div>
      </div>
    );
  }

  // 4. Main PayPal Checkout Screen
  const previewRows: OrderItem[] = quoteItems.length > 0
    ? quoteItems
    : cartItems.reduce<OrderItem[]>((acc, ci) => {
        const prod = products.find((p) => p.productId === ci.productId || p.id === ci.productId);
        if (prod) {
          acc.push({
            productId: prod.productId,
            productName: prod.name,
            sku: prod.sku,
            imageUrl: prod.imageUrl,
            quantity: ci.quantity,
            unitPrice: prod.price,
            lineTotal: prod.price * ci.quantity,
          });
        }
        return acc;
      }, []);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <button
            type="button"
            onClick={onNavigateProducts}
            className="text-xs font-semibold text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 mb-2 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Digital Products</span>
          </button>
          <h1 className="text-2xl font-extrabold text-slate-900">Secure Checkout</h1>
        </div>
        <div className="hidden sm:flex items-center gap-2 text-xs font-semibold text-emerald-700">
          <ShieldCheck className="w-4 h-4" />
          <span>Verified Server Pricing &amp; PayPal v2</span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Order Summary */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <h2 className="text-sm font-bold text-slate-900 pb-3 border-b border-slate-100">
            Order Summary
          </h2>

          <div className="space-y-3">
            {previewRows.map((item) => (
              <div
                key={item.productId}
                className="flex items-center justify-between gap-3 py-2 border-b border-slate-100 last:border-b-0"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={item.imageUrl || '/src/assets/images/web_app_dashboard_1793079158006.jpg'}
                    alt={item.productName}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-lg object-cover border border-slate-100 shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 truncate">{item.productName}</p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      Qty {item.quantity} × {formatMoney(item.unitPrice)}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-bold text-slate-900 tabular-nums shrink-0">
                  {formatMoney(item.lineTotal)}
                </span>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-600">Total Amount Due</span>
            <span className="text-2xl font-extrabold text-slate-900 tabular-nums">
              {formatMoney(totalAmount)}
            </span>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1">
            <div>
              <strong>Buyer Account:</strong> {userProfile?.fullName || currentUser?.displayName || 'Customer'} ({currentUser?.email})
            </div>
            <div>
              Digital product downloads unlock immediately in your dashboard once PayPal verifies payment completion.
            </div>
          </div>
        </div>

        {/* PayPal Payment Panel */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h2 className="text-sm font-bold text-slate-900">PayPal Payment</h2>
            {paypalConfig?.mode && (
              <span className="text-2xs font-bold uppercase tracking-wider text-slate-500">
                {paypalConfig.mode === 'sandbox' ? 'Sandbox Mode' : 'Live Checkout'}
              </span>
            )}
          </div>

          {quoteLoading ? (
            <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
              <span>Verifying product availability and pricing...</span>
            </div>
          ) : quoteError ? (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs space-y-2">
              <div className="flex items-center gap-2 font-bold">
                <Ban className="w-4 h-4 shrink-0" />
                <span>Checkout Unavailable</span>
              </div>
              <p>{quoteError}</p>
            </div>
          ) : !paypalConfig?.enabled ? (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>PayPal Checkout is currently paused by the administrator. Please check back later.</span>
            </div>
          ) : !paypalConfig?.configured || !paypalConfig?.clientId ? (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 text-xs space-y-1.5">
              <p className="font-bold text-slate-900">PayPal Merchant Credentials Pending</p>
              <p>
                The administrator must configure a PayPal REST API Client ID and Secret in Admin CMS → PayPal Settings before live PayPal buttons appear.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {sdkError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                  {sdkError}
                </div>
              )}

              {paymentMessage && (
                <div
                  className={`p-3 rounded-xl border text-xs font-medium ${
                    paymentMessage.type === 'error'
                      ? 'bg-red-50 border-red-200 text-red-700'
                      : 'bg-blue-50 border-blue-200 text-blue-800'
                  }`}
                >
                  {paymentMessage.text}
                </div>
              )}

              {processingPayment && (
                <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-800 flex items-center gap-2 font-medium">
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>Verifying and capturing payment with PayPal...</span>
                </div>
              )}

              {!sdkLoaded && !sdkError && (
                <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                  <span>Loading official PayPal buttons...</span>
                </div>
              )}

              <div ref={paypalContainerRef} className="min-h-[54px]" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
