import React, { useState, useEffect, useMemo } from 'react';
import {
  ShoppingCart,
  Search,
  RefreshCw,
  Download,
  AlertCircle,
  CheckCircle2,
  X,
  RotateCcw,
  FileText,
  Eye,
  Clock,
  ShieldAlert,
} from 'lucide-react';
import { Order, PaymentRecord, PaymentLog, DownloadRecord, PaymentStatus } from '../../types';
import {
  fetchAdminOrdersAndPayments,
  fetchAdminPaymentLogs,
  issueAdminOrderRefund,
} from '../../services/api';

interface OrdersPaymentsManagerTabProps {
  onNotify: (msg: string) => void;
}

const STATUS_BADGES: Record<PaymentStatus, string> = {
  Paid: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Pending: 'bg-amber-50 text-amber-700 border-amber-200',
  Failed: 'bg-red-50 text-red-700 border-red-200',
  Cancelled: 'bg-slate-100 text-slate-600 border-slate-200',
  Refunded: 'bg-indigo-50 text-indigo-700 border-indigo-200',
};

function csvEscape(value: string | number | undefined): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export const OrdersPaymentsManagerTab: React.FC<OrdersPaymentsManagerTabProps> = ({ onNotify }) => {
  const [orders, setOrders] = useState<Order[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [downloads, setDownloads] = useState<DownloadRecord[]>([]);
  const [paymentLogs, setPaymentLogs] = useState<PaymentLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<'orders' | 'logs'>('orders');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | PaymentStatus>('All');
  const [productFilter, setProductFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Drawer / inspection & refund
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [confirmRefundOrderId, setConfirmRefundOrderId] = useState<string | null>(null);
  const [refundNote, setRefundNote] = useState('');
  const [refunding, setRefunding] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [ordRes, logsRes] = await Promise.all([
        fetchAdminOrdersAndPayments(),
        fetchAdminPaymentLogs(),
      ]);
      setOrders(ordRes.orders || []);
      setPayments(ordRes.payments || []);
      setDownloads(ordRes.downloads || []);
      setPaymentLogs(logsRes || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load orders and payment records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const productOptions = useMemo(() => {
    const names = new Set<string>();
    for (const o of orders) {
      for (const item of o.items || []) {
        if (item.productName) names.add(item.productName);
      }
      if (o.productName) names.add(o.productName);
    }
    return ['All', ...Array.from(names)];
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return orders.filter((o) => {
      const itemNames = (o.items || []).map((i) => i.productName).join(' ');
      const matchesSearch =
        !q ||
        o.orderId.toLowerCase().includes(q) ||
        (o.customerName || '').toLowerCase().includes(q) ||
        (o.customerEmail || '').toLowerCase().includes(q) ||
        (o.paypalOrderId || '').toLowerCase().includes(q) ||
        (o.paypalCaptureId || '').toLowerCase().includes(q) ||
        itemNames.toLowerCase().includes(q);

      const matchesStatus = statusFilter === 'All' || o.paymentStatus === statusFilter;
      const matchesProduct =
        productFilter === 'All' ||
        o.productName === productFilter ||
        (o.items || []).some((i) => i.productName === productFilter);

      const orderDay = (o.purchasedAt || o.updatedAt || '').slice(0, 10);
      const matchesFrom = !dateFrom || (orderDay && orderDay >= dateFrom);
      const matchesTo = !dateTo || (orderDay && orderDay <= dateTo);

      return matchesSearch && matchesStatus && matchesProduct && matchesFrom && matchesTo;
    });
  }, [orders, searchQuery, statusFilter, productFilter, dateFrom, dateTo]);

  // Metrics & per-product summary
  const metrics = useMemo(() => {
    const paidOrders = orders.filter((o) => o.paymentStatus === 'Paid');
    const revenueByCurrency: Record<string, number> = {};
    const productStats: Record<string, { name: string; units: number; revenue: number; currency: string }> = {};

    for (const o of paidOrders) {
      const cur = o.currency || 'USD';
      revenueByCurrency[cur] = (revenueByCurrency[cur] || 0) + Number(o.totalAmount || 0);
      for (const item of o.items || []) {
        const key = item.productId || item.productName;
        if (!productStats[key]) {
          productStats[key] = { name: item.productName, units: 0, revenue: 0, currency: cur };
        }
        productStats[key].units += Number(item.quantity || 1);
        productStats[key].revenue += Number(item.lineTotal || item.unitPrice * item.quantity || 0);
      }
    }

    return {
      totalPaid: paidOrders.length,
      pendingOrOther: orders.length - paidOrders.length,
      totalDownloads: downloads.length,
      revenueDisplay:
        Object.keys(revenueByCurrency).length === 0
          ? '0.00 USD'
          : Object.entries(revenueByCurrency)
              .map(([cur, amt]) => `${amt.toFixed(2)} ${cur}`)
              .join(' + '),
      topProducts: Object.values(productStats).sort((a, b) => b.revenue - a.revenue).slice(0, 4),
    };
  }, [orders, downloads]);

  const handleExportCsv = () => {
    const headers = [
      'Order ID',
      'Date',
      'Customer Name',
      'Customer Email',
      'Products',
      'Quantity',
      'Total Amount',
      'Currency',
      'Payment Status',
      'Order Status',
      'PayPal Order ID',
      'PayPal Transaction ID',
    ];
    const rows = filteredOrders.map((o) => [
      csvEscape(o.orderId),
      csvEscape(o.purchasedAt || o.updatedAt),
      csvEscape(o.customerName),
      csvEscape(o.customerEmail),
      csvEscape((o.items || []).map((i) => `${i.productName} x${i.quantity}`).join(' | ') || o.productName),
      csvEscape(o.quantity),
      csvEscape(o.totalAmount.toFixed(2)),
      csvEscape(o.currency),
      csvEscape(o.paymentStatus),
      csvEscape(o.orderStatus),
      csvEscape(o.paypalOrderId),
      csvEscape(o.paypalCaptureId),
    ]);

    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `tesfayetech-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    onNotify(`Exported ${filteredOrders.length} orders to CSV.`);
  };

  const handleRefundOrder = async (orderId: string) => {
    setRefunding(true);
    setError(null);
    try {
      const res = await issueAdminOrderRefund(orderId, refundNote.trim() || undefined);
      setOrders((prev) => prev.map((o) => (o.orderId === orderId ? res.order : o)));
      if (selectedOrder?.orderId === orderId) {
        setSelectedOrder(res.order);
      }
      setConfirmRefundOrderId(null);
      setRefundNote('');
      onNotify(`Refund issued for order ${orderId}.`);
      loadAll();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Refund failed.');
    } finally {
      setRefunding(false);
    }
  };

  const selectedOrderDownloads = selectedOrder
    ? downloads.filter((d) => d.orderId === selectedOrder.orderId)
    : [];
  const selectedOrderPayments = selectedOrder
    ? payments.filter((p) => p.orderId === selectedOrder.orderId)
    : [];
  const selectedOrderLogs = selectedOrder
    ? paymentLogs.filter((l) => l.orderId === selectedOrder.orderId || l.paypalOrderId === selectedOrder.paypalOrderId)
    : [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
            Orders, Payments &amp; Audit Logs
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Track verified PayPal transactions, issue refunds, inspect download logs, and export sales reports.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadAll}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredOrders.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white rounded-xl text-xs font-bold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Revenue & Transaction KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-2xs font-bold uppercase tracking-wider text-slate-400">Net Paid Revenue</div>
          <div className="text-xl font-extrabold text-emerald-700 tabular-nums mt-1">{metrics.revenueDisplay}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-2xs font-bold uppercase tracking-wider text-slate-400">Paid Orders</div>
          <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-1">{metrics.totalPaid}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-2xs font-bold uppercase tracking-wider text-slate-400">Pending / Other</div>
          <div className="text-2xl font-extrabold text-amber-700 tabular-nums mt-1">{metrics.pendingOrOther}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-2xs font-bold uppercase tracking-wider text-slate-400">Authorized Downloads</div>
          <div className="text-2xl font-extrabold text-blue-600 tabular-nums mt-1">{metrics.totalDownloads}</div>
        </div>
      </div>

      {/* Top Product Revenue Breakdown */}
      {metrics.topProducts.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-2xs font-bold uppercase tracking-wider text-slate-400 mb-3">
            Sales Revenue Breakdown by Product
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {metrics.topProducts.map((tp) => (
              <div key={tp.name} className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                <div className="font-bold text-slate-800 text-xs truncate">{tp.name}</div>
                <div className="flex items-center justify-between mt-1.5 text-2xs">
                  <span className="text-slate-500 tabular-nums">{tp.units} sold</span>
                  <span className="font-extrabold text-slate-900 tabular-nums">
                    {tp.revenue.toFixed(2)} {tp.currency}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{error}</span>
          </span>
          <button type="button" onClick={() => setError(null)} className="text-red-600 hover:text-red-800 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Mode Switch Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setViewMode('orders')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
            viewMode === 'orders' ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-100'
          }`}
        >
          Orders &amp; Transactions ({filteredOrders.length})
        </button>
        <button
          type="button"
          onClick={() => setViewMode('logs')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
            viewMode === 'logs' ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-100'
          }`}
        >
          Payment Audit Logs ({paymentLogs.length})
        </button>
      </div>

      {viewMode === 'orders' ? (
        <>
          {/* Filters Bar */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
            <div className="md:col-span-4 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Order ID, customer, PayPal Transaction ID..."
                className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'All' | PaymentStatus)}
              className="md:col-span-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium"
            >
              <option value="All">All Statuses</option>
              <option value="Paid">Paid</option>
              <option value="Pending">Pending</option>
              <option value="Failed">Failed</option>
              <option value="Cancelled">Cancelled</option>
              <option value="Refunded">Refunded</option>
            </select>

            <select
              value={productFilter}
              onChange={(e) => setProductFilter(e.target.value)}
              className="md:col-span-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium"
            >
              {productOptions.map((pn) => (
                <option key={pn} value={pn}>
                  {pn === 'All' ? 'All Products' : pn}
                </option>
              ))}
            </select>

            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              title="Date From"
              className="md:col-span-2 px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs"
            />

            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              title="Date To"
              className="md:col-span-2 px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs"
            />
          </div>

          {/* Orders Table */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-2xs uppercase tracking-wider text-slate-500 font-bold">
                  <tr>
                    <th className="py-3 px-4">Order ID &amp; Date</th>
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-4">Items</th>
                    <th className="py-3 px-4">Amount</th>
                    <th className="py-3 px-4">PayPal ID</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-400">
                        Loading orders...
                      </td>
                    </tr>
                  ) : filteredOrders.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-slate-400">
                        <ShoppingCart className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                        No orders match your search or date filters.
                      </td>
                    </tr>
                  ) : (
                    filteredOrders.map((order) => (
                      <tr
                        key={order.orderId}
                        onClick={() => setSelectedOrder(order)}
                        className="hover:bg-slate-50 cursor-pointer transition-colors"
                      >
                        <td className="py-3.5 px-4">
                          <div className="font-mono font-bold text-slate-900">{order.orderId}</div>
                          <div className="text-2xs text-slate-500">
                            {new Date(order.purchasedAt || order.updatedAt).toLocaleString()}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-slate-800">{order.customerName}</div>
                          <div className="text-2xs text-slate-500">{order.customerEmail}</div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-medium text-slate-800 truncate max-w-[200px]">
                            {(order.items || []).map((i) => `${i.productName} x${i.quantity}`).join(', ') || order.productName}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-bold text-slate-900 tabular-nums whitespace-nowrap">
                          {order.totalAmount.toFixed(2)} {order.currency}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-2xs text-slate-600">
                          <div>{order.paypalOrderId || '—'}</div>
                          {order.paypalCaptureId && (
                            <div className="text-slate-400">CAP: {order.paypalCaptureId}</div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md border text-2xs font-bold ${
                              STATUS_BADGES[order.paymentStatus] || 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {order.paymentStatus}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => setSelectedOrder(order)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-blue-50 hover:text-blue-700 rounded-lg text-2xs font-semibold text-slate-700 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Inspect</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        /* Payment Audit Logs Table */
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-2xs uppercase tracking-wider text-slate-500 font-bold">
                <tr>
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">Event</th>
                  <th className="py-3 px-4">Order / PayPal ID</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Message</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paymentLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-slate-400">
                      <FileText className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                      No payment audit events recorded yet.
                    </td>
                  </tr>
                ) : (
                  paymentLogs.map((log) => (
                    <tr key={log.logId} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 text-2xs text-slate-500 whitespace-nowrap font-mono">
                        {new Date(log.timestamp).toLocaleString()}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-slate-800 whitespace-nowrap">
                        {log.eventType}
                      </td>
                      <td className="py-3 px-4 font-mono text-2xs text-slate-600">
                        <div>{log.orderId || '—'}</div>
                        {log.paypalOrderId && <div className="text-slate-400">{log.paypalOrderId}</div>}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded text-2xs font-bold ${
                            log.status.toLowerCase() === 'success' || log.status.toLowerCase() === 'paid'
                              ? 'bg-emerald-50 text-emerald-700'
                              : log.status.toLowerCase() === 'error' || log.status.toLowerCase() === 'failed'
                              ? 'bg-red-50 text-red-700'
                              : 'bg-blue-50 text-blue-700'
                          }`}
                        >
                          {log.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-700">{log.message}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Order Inspection & Refund Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-3xl shadow-2xl w-full max-w-2xl my-8 overflow-hidden">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <div className="text-2xs font-mono text-slate-400">ORDER AUDIT RECORD</div>
                <h3 className="text-sm font-bold">{selectedOrder.orderId}</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedOrder(null);
                  setConfirmRefundOrderId(null);
                }}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-50 p-4 rounded-2xl border border-slate-200">
                <div>
                  <div className="text-2xs text-slate-500">Customer</div>
                  <div className="font-bold text-slate-900">{selectedOrder.customerName}</div>
                  <div className="text-2xs text-slate-500">{selectedOrder.customerEmail}</div>
                </div>
                <div>
                  <div className="text-2xs text-slate-500">Total Verified</div>
                  <div className="font-extrabold text-slate-900 text-sm tabular-nums">
                    {selectedOrder.totalAmount.toFixed(2)} {selectedOrder.currency}
                  </div>
                  <div className="text-2xs text-slate-500">Order: {selectedOrder.orderStatus}</div>
                </div>
                <div>
                  <div className="text-2xs text-slate-500">Payment Status</div>
                  <span
                    className={`mt-0.5 inline-flex px-2 py-0.5 rounded border text-2xs font-bold ${
                      STATUS_BADGES[selectedOrder.paymentStatus] || 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {selectedOrder.paymentStatus}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-2xs font-mono bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div>
                  <span className="text-slate-400 block">PayPal Order ID</span>
                  <span className="text-slate-800 font-bold">{selectedOrder.paypalOrderId || '—'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">PayPal Capture / TX ID</span>
                  <span className="text-slate-800 font-bold">{selectedOrder.paypalCaptureId || '—'}</span>
                </div>
                {(selectedOrder.paypalRefundId || selectedOrderPayments.some((p) => p.paypalRefundId)) && (
                  <div className="sm:col-span-2 pt-2 border-t border-slate-200 text-indigo-700">
                    Refund ID: {selectedOrder.paypalRefundId || selectedOrderPayments.find((p) => p.paypalRefundId)?.paypalRefundId}
                  </div>
                )}
              </div>

              {/* Purchased Line Items */}
              <div>
                <h4 className="font-bold text-slate-800 mb-2">Line Items (Server-Priced)</h4>
                <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                  {(selectedOrder.items || []).map((item) => (
                    <div key={item.productId} className="p-3 flex items-center justify-between">
                      <div>
                        <div className="font-bold text-slate-900">{item.productName}</div>
                        <div className="text-2xs text-slate-500 font-mono">
                          SKU: {item.sku || item.productId} &bull; Qty: {item.quantity} &times; {item.unitPrice.toFixed(2)} {selectedOrder.currency}
                        </div>
                      </div>
                      <div className="font-bold text-slate-900 tabular-nums">
                        {item.lineTotal.toFixed(2)} {selectedOrder.currency}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Authorized Downloads Log */}
              <div>
                <h4 className="font-bold text-slate-800 mb-2 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-blue-600" />
                  <span>Buyer Download Activity ({selectedOrderDownloads.length})</span>
                </h4>
                {selectedOrderDownloads.length === 0 ? (
                  <p className="text-2xs text-slate-400 bg-slate-50 p-3 rounded-xl border border-slate-200">
                    No files downloaded for this order yet.
                  </p>
                ) : (
                  <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 text-2xs">
                    {selectedOrderDownloads.map((dl) => (
                      <div key={dl.downloadId} className="p-2.5 flex items-center justify-between">
                        <span className="font-medium text-slate-800">{dl.fileName}</span>
                        <span className="font-mono text-slate-500">{new Date(dl.downloadedAt).toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Related Audit Logs */}
              {selectedOrderLogs.length > 0 && (
                <div>
                  <h4 className="font-bold text-slate-800 mb-2">Payment Event Timeline</h4>
                  <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 text-2xs">
                    {selectedOrderLogs.map((log) => (
                      <div key={log.logId} className="p-2.5 flex items-start justify-between gap-2">
                        <div>
                          <span className="font-mono font-bold text-slate-800">{log.eventType}</span>
                          <p className="text-slate-600">{log.message}</p>
                        </div>
                        <span className="font-mono text-slate-400 shrink-0">
                          {new Date(log.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Refund Controls for Paid Orders */}
              {selectedOrder.paymentStatus === 'Paid' && (
                <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200 space-y-3">
                  {confirmRefundOrderId === selectedOrder.orderId ? (
                    <div className="space-y-3">
                      <div className="flex items-start gap-2 text-indigo-950 font-semibold">
                        <ShieldAlert className="w-4 h-4 text-indigo-700 shrink-0 mt-0.5" />
                        <span>
                          Confirm full PayPal refund of {selectedOrder.totalAmount.toFixed(2)} {selectedOrder.currency}? This revokes future download access for this order.
                        </span>
                      </div>
                      <input
                        type="text"
                        value={refundNote}
                        onChange={(e) => setRefundNote(e.target.value)}
                        placeholder="Optional internal refund note / customer reason..."
                        className="w-full px-3 py-2 bg-white border border-indigo-200 rounded-xl text-xs"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={refunding}
                          onClick={() => handleRefundOrder(selectedOrder.orderId)}
                          className="px-4 py-2 bg-indigo-700 hover:bg-indigo-800 disabled:bg-slate-400 text-white rounded-xl font-bold cursor-pointer"
                        >
                          {refunding ? 'Processing Refund...' : 'Confirm Refund via PayPal'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRefundOrderId(null)}
                          className="px-3 py-2 bg-white border border-slate-300 rounded-xl font-semibold text-slate-700 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="font-bold text-indigo-950">Issue PayPal Refund</div>
                        <div className="text-2xs text-indigo-800">
                          Refunds verified PayPal capture &amp; automatically revokes download access.
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setConfirmRefundOrderId(selectedOrder.orderId)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-indigo-300 hover:bg-indigo-100 text-indigo-800 rounded-xl font-bold cursor-pointer shrink-0"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Issue Refund</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {selectedOrder.paymentStatus === 'Refunded' && (
                <div className="p-3 rounded-xl bg-slate-100 border border-slate-200 flex items-center gap-2 text-slate-700 font-medium">
                  <CheckCircle2 className="w-4 h-4 text-indigo-600" />
                  <span>This order has been refunded and digital download authorization is revoked.</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
