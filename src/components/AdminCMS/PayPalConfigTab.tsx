import React, { useState, useEffect } from 'react';
import {
  CreditCard,
  ShieldCheck,
  Key,
  Save,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  Eye,
  EyeOff,
  AlertTriangle,
} from 'lucide-react';
import { PayPalAdminConfig } from '../../types';
import {
  fetchAdminPayPalConfig,
  updateAdminPayPalConfig,
  testAdminPayPalConnection,
} from '../../services/api';

interface PayPalConfigTabProps {
  onNotify: (msg: string) => void;
}

const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD'];

export const PayPalConfigTab: React.FC<PayPalConfigTabProps> = ({ onNotify }) => {
  const [config, setConfig] = useState<PayPalAdminConfig>({
    enabled: false,
    mode: 'sandbox',
    clientId: '',
    merchantEmail: 'contactesfaye@gmail.com',
    defaultCurrency: 'USD',
    configured: false,
    hasClientSecret: false,
    maskedClientSecret: '',
    webhookId: '',
    webhookVerified: false,
    productionEligibilityConfirmed: false,
    updatedAt: '',
  });
  const [clientSecretInput, setClientSecretInput] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [productionConfirmed, setProductionConfirmed] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{
    success: boolean;
    message: string;
    verifiedAt?: string;
  } | null>(null);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  const webhookUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/paypal/webhook`
      : 'https://tesfayeteklu.com/api/paypal/webhook';

  const loadConfig = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAdminPayPalConfig();
      setConfig(res);
      setProductionConfirmed(res.mode === 'production');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load PayPal configuration.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadConfig();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setTestResult(null);

    if (config.mode === 'production' && !productionConfirmed) {
      setError('Please confirm PayPal Production merchant account eligibility before activating Live Production mode.');
      return;
    }

    setSaving(true);
    try {
      const payload: Partial<PayPalAdminConfig> & { clientSecret?: string } = {
        enabled: config.enabled,
        mode: config.mode,
        clientId: config.clientId.trim(),
        merchantEmail: config.merchantEmail.trim(),
        defaultCurrency: config.defaultCurrency,
        webhookId: (config.webhookId || '').trim(),
        productionEligibilityConfirmed: productionConfirmed,
      };
      if (clientSecretInput.trim()) {
        payload.clientSecret = clientSecretInput.trim();
      }
      const updated = await updateAdminPayPalConfig(payload);
      setConfig(updated);
      setClientSecretInput('');
      onNotify('PayPal Orders API v2 settings saved securely.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save PayPal settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setError(null);
    setTestResult(null);
    try {
      const res = await testAdminPayPalConnection();
      setTestResult({
        success: true,
        message: res.message,
        verifiedAt: res.verifiedAt,
      });
      setConfig((prev) => ({ ...prev, lastVerifiedAt: res.verifiedAt }));
      onNotify(`PayPal ${res.mode} OAuth verified.`);
    } catch (err: unknown) {
      setTestResult({
        success: false,
        message: err instanceof Error ? err.message : 'PayPal OAuth verification failed.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleCopyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(webhookUrl);
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 2000);
    } catch {
      onNotify('Copy failed — please select and copy the Webhook URL manually.');
    }
  };

  if (loading) {
    return (
      <div className="p-10 text-center text-slate-400 text-xs">
        <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-blue-600" />
        Loading PayPal Orders API v2 configuration...
      </div>
    );
  }

  return (
    <div className="max-w-4xl space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
            PayPal Orders API v2 Settings
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Configure PayPal REST API credentials, Sandbox/Production environment, merchant account, and signed webhook verification.
          </p>
        </div>

        <button
          type="button"
          onClick={handleTestConnection}
          disabled={testing}
          className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white rounded-xl text-xs font-bold cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${testing ? 'animate-spin' : ''}`} />
          <span>{testing ? 'Verifying OAuth...' : 'Test PayPal OAuth Connection'}</span>
        </button>
      </div>

      {/* Merchant & Security Architecture Note */}
      <div className="p-4 rounded-2xl bg-blue-50 border border-blue-200 text-xs text-blue-950 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
        <div className="space-y-1 leading-relaxed">
          <div className="font-bold">Server-Side PayPal Client Secret Protection</div>
          <p className="text-blue-900">
            Your PayPal Client Secret is stored exclusively on the server and never sent back to browser code. Ensure the PayPal REST application in PayPal Developer Dashboard is linked to an eligible merchant account (<strong>{config.merchantEmail || 'contactesfaye@gmail.com'}</strong>).
          </p>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {testResult && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
            testResult.success
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {testResult.success ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          )}
          <div>
            <div className="font-bold">{testResult.message}</div>
            {testResult.verifiedAt && (
              <div className="text-2xs mt-0.5">
                Verified at {new Date(testResult.verifiedAt).toLocaleString()}
              </div>
            )}
          </div>
        </div>
      )}

      <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6 text-xs shadow-xs">
        {/* Enable & Environment */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between cursor-pointer">
            <div>
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                <CreditCard className="w-4 h-4 text-blue-600" />
                <span>Enable PayPal Checkout</span>
              </div>
              <div className="text-2xs text-slate-500 mt-0.5">
                Display official PayPal payment buttons on /checkout
              </div>
            </div>
            <input
              type="checkbox"
              checked={config.enabled}
              onChange={(e) => setConfig({ ...config, enabled: e.target.checked })}
              className="w-5 h-5 rounded border-slate-300 text-blue-600"
            />
          </label>

          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="font-bold text-slate-900">Payment Environment</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setConfig({ ...config, mode: 'sandbox' })}
                className={`py-2 px-3 rounded-xl font-bold border transition-colors cursor-pointer ${
                  config.mode === 'sandbox'
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                Sandbox (Testing)
              </button>
              <button
                type="button"
                onClick={() => setConfig({ ...config, mode: 'production' })}
                className={`py-2 px-3 rounded-xl font-bold border transition-colors cursor-pointer ${
                  config.mode === 'production'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                Production (Live)
              </button>
            </div>
          </div>
        </div>

        {config.mode === 'production' && (
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 space-y-2.5 text-amber-950">
            <div className="flex items-start gap-2 font-bold">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>Live Production Charges Active</span>
            </div>
            <p className="text-2xs text-amber-900 leading-relaxed">
              Before enabling Production mode, confirm your PayPal Business / Merchant account is approved for PayPal Checkout Orders API v2 in your PayPal Developer Dashboard and that Live Client ID &amp; Live Secret are entered below.
            </p>
            <label className="flex items-center gap-2 font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={productionConfirmed}
                onChange={(e) => setProductionConfirmed(e.target.checked)}
                className="w-4 h-4 rounded border-amber-400 text-amber-700"
              />
              <span>I confirm my PayPal merchant account and Live API credentials are verified for Production.</span>
            </label>
          </div>
        )}

        {/* Merchant Email & Currency */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block font-bold text-slate-700">PayPal Merchant Account Email</label>
            <input
              type="email"
              required
              value={config.merchantEmail}
              onChange={(e) => setConfig({ ...config, merchantEmail: e.target.value })}
              placeholder="contactesfaye@gmail.com"
              className="w-full px-3 py-2.5 border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block font-bold text-slate-700">Default Store Currency</label>
            <select
              value={config.defaultCurrency}
              onChange={(e) => setConfig({ ...config, defaultCurrency: e.target.value })}
              className="w-full px-3 py-2.5 border border-slate-300 rounded-xl bg-white"
            >
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Client ID & Write-Only Secret */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block font-bold text-slate-700">PayPal Client ID</label>
            <input
              type="text"
              value={config.clientId}
              onChange={(e) => setConfig({ ...config, clientId: e.target.value })}
              placeholder="Paste PayPal REST App Client ID"
              className="w-full px-3 py-2.5 border border-slate-300 rounded-xl font-mono focus:outline-none focus:border-blue-600"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="block font-bold text-slate-700">PayPal Client Secret (Write-Only)</label>
              {config.hasClientSecret && (
                <span className="text-2xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                  Secret saved ({config.maskedClientSecret || '••••••••'})
                </span>
              )}
            </div>
            <div className="relative">
              <Key className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type={showSecret ? 'text' : 'password'}
                value={clientSecretInput}
                onChange={(e) => setClientSecretInput(e.target.value)}
                placeholder={
                  config.hasClientSecret
                    ? 'Leave blank to keep existing secret'
                    : 'Enter PayPal Client Secret'
                }
                className="w-full pl-9 pr-10 py-2.5 border border-slate-300 rounded-xl font-mono focus:outline-none focus:border-blue-600"
              />
              <button
                type="button"
                onClick={() => setShowSecret(!showSecret)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>

        {/* Webhook Integration */}
        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
          <div className="font-bold text-slate-900">PayPal Signed Webhook Listener</div>
          <div className="space-y-1.5">
            <label className="block text-2xs font-bold uppercase tracking-wider text-slate-500">
              Webhook Endpoint URL (Register in PayPal Developer Dashboard)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={webhookUrl}
                className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono text-2xs text-slate-700"
              />
              <button
                type="button"
                onClick={handleCopyWebhook}
                className="inline-flex items-center gap-1 px-3 py-2 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl font-semibold text-slate-700 cursor-pointer"
              >
                {copiedWebhook ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedWebhook ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block font-bold text-slate-700">PayPal Webhook ID</label>
            <input
              type="text"
              value={config.webhookId || ''}
              onChange={(e) => setConfig({ ...config, webhookId: e.target.value })}
              placeholder="e.g. 8PT597110X687430LKGZ..."
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-mono focus:outline-none focus:border-blue-600"
            />
            <p className="text-2xs text-slate-500">
              Subscribe to events: <span className="font-mono">PAYMENT.CAPTURE.COMPLETED</span>, <span className="font-mono">PAYMENT.CAPTURE.DENIED</span>, <span className="font-mono">PAYMENT.CAPTURE.REFUNDED</span>. Unsigned webhooks are rejected.
            </p>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-2xs text-slate-500">
            {config.lastVerifiedAt
              ? `Last OAuth check: ${new Date(config.lastVerifiedAt).toLocaleString()}`
              : config.configured
              ? 'Credentials saved in server vault — click "Test PayPal OAuth Connection" to verify.'
              : 'Enter Client ID & Client Secret or set PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET environment variables.'}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white rounded-xl font-bold shadow-xs cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save PayPal Settings'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
