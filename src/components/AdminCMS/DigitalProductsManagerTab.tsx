import React, { useState, useEffect } from 'react';
import {
  Package,
  Plus,
  Search,
  Edit,
  Trash2,
  Archive,
  ArchiveRestore,
  Upload,
  Eye,
  X,
  Save,
  CheckCircle2,
  AlertCircle,
  Lock,
  ShoppingBag,
  FileText,
  RefreshCw,
  Tag,
  Image as ImageIcon,
} from 'lucide-react';
import { DigitalProduct } from '../../types';
import {
  fetchAdminProducts,
  saveAdminProduct,
  toggleProductBuyButton,
  archiveAdminProduct,
  deleteAdminProduct,
  uploadProductCoverImage,
  uploadAdminProductPrivateFile,
} from '../../services/api';
import { DigitalProductDetailModal } from '../DigitalProductDetailModal';

interface DigitalProductsManagerTabProps {
  onNotify: (msg: string) => void;
  onProductsChanged?: () => void;
}

const DEFAULT_CATEGORIES = [
  'Software & Tools',
  'Enterprise Templates',
  'UI Kits & Design Systems',
  'Documentation & Guides',
  'Mobile App Source',
  'E-Books & Courses',
  'Other',
];

const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD'];

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const DigitalProductsManagerTab: React.FC<DigitalProductsManagerTabProps> = ({
  onNotify,
  onProductsChanged,
}) => {
  const [products, setProducts] = useState<DigitalProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Published' | 'Drafts' | 'Archived'>('All');

  // Editor modal state
  const [editing, setEditing] = useState<Partial<DigitalProduct> | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [tagInput, setTagInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Uploads inside editor
  const [coverUploading, setCoverUploading] = useState(false);
  const [coverProgress, setCoverProgress] = useState(0);
  const [privateUploading, setPrivateUploading] = useState(false);

  // Preview & inline confirm delete
  const [previewProduct, setPreviewProduct] = useState<DigitalProduct | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleteBlockedProduct, setDeleteBlockedProduct] = useState<DigitalProduct | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadProducts = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchAdminProducts();
      setProducts(list);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load digital products.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProducts();
  }, []);

  const categories = ['All', ...Array.from(new Set([...DEFAULT_CATEGORIES, ...products.map((p) => p.category).filter(Boolean)]))];

  const filteredProducts = products.filter((p) => {
    const q = searchQuery.toLowerCase().trim();
    const matchesSearch =
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      p.shortDescription.toLowerCase().includes(q) ||
      (p.tags || []).some((t) => t.toLowerCase().includes(q));

    const matchesCategory = categoryFilter === 'All' || p.category === categoryFilter;
    const matchesStatus =
      statusFilter === 'All' ||
      (statusFilter === 'Published' && p.isPublished && p.isActive) ||
      (statusFilter === 'Drafts' && !p.isPublished && p.isActive) ||
      (statusFilter === 'Archived' && !p.isActive);

    return matchesSearch && matchesCategory && matchesStatus;
  });

  const handleStartCreate = () => {
    const newId = `prod-${Date.now()}`;
    setEditing({
      id: newId,
      productId: newId,
      name: '',
      sku: `TT-${String(products.length + 101)}`,
      category: DEFAULT_CATEGORIES[0],
      shortDescription: '',
      description: '',
      imageUrl: '',
      imagePath: '',
      filePath: '',
      fileName: '',
      fileSize: 0,
      fileType: '',
      price: 29,
      currency: 'USD',
      version: '1.0.0',
      tags: [],
      isPublished: true,
      isActive: true,
      isBuyEnabled: true,
    });
    setIsNew(true);
    setTagInput('');
    setFormError(null);
  };

  const handleStartEdit = (product: DigitalProduct) => {
    setEditing({ ...product, tags: [...(product.tags || [])] });
    setIsNew(false);
    setTagInput('');
    setFormError(null);
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editing) return;
    setFormError(null);
    setCoverUploading(true);
    setCoverProgress(0);

    const pid = editing.productId || editing.id || `prod-${Date.now()}`;
    try {
      const result = await uploadProductCoverImage(file, pid, (pct) => setCoverProgress(pct));
      setEditing((prev) =>
        prev
          ? {
              ...prev,
              imageUrl: result.downloadUrl,
              imagePath: result.storagePath,
            }
          : prev
      );
      onNotify('Cover image uploaded.');
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Cover image upload failed.');
    } finally {
      setCoverUploading(false);
      e.target.value = '';
    }
  };

  const handlePrivateFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editing) return;
    setFormError(null);
    setPrivateUploading(true);

    const pid = editing.productId || editing.id || `prod-${Date.now()}`;
    try {
      const uploaded = await uploadAdminProductPrivateFile(pid, file);
      setEditing((prev) =>
        prev
          ? {
              ...prev,
              productId: pid,
              id: pid,
              filePath: uploaded.filePath,
              fileName: uploaded.fileName,
              fileSize: uploaded.fileSize,
              fileType: uploaded.fileType,
            }
          : prev
      );
      onNotify(`Private file "${uploaded.fileName}" stored in protected vault.`);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Digital file upload failed.');
    } finally {
      setPrivateUploading(false);
      e.target.value = '';
    }
  };

  const handleAddTag = () => {
    const clean = tagInput.trim();
    if (!clean || !editing) return;
    const current = editing.tags || [];
    if (!current.includes(clean)) {
      setEditing({ ...editing, tags: [...current, clean] });
    }
    setTagInput('');
  };

  const handleRemoveTag = (tag: string) => {
    if (!editing) return;
    setEditing({
      ...editing,
      tags: (editing.tags || []).filter((t) => t !== tag),
    });
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setFormError(null);

    if (!editing.name?.trim()) {
      setFormError('Product Name is required.');
      return;
    }
    if (!editing.sku?.trim()) {
      setFormError('Product Code / SKU is required.');
      return;
    }
    const numericPrice = Number(editing.price);
    if (!Number.isFinite(numericPrice) || numericPrice < 0) {
      setFormError('Please enter a valid non-negative price.');
      return;
    }

    setSaving(true);
    try {
      const saved = await saveAdminProduct({
        ...editing,
        price: Math.round(numericPrice * 100) / 100,
      });
      setProducts((prev) => {
        const exists = prev.some((p) => p.productId === saved.productId);
        return exists
          ? prev.map((p) => (p.productId === saved.productId ? saved : p))
          : [saved, ...prev];
      });
      setEditing(null);
      onNotify(isNew ? `Created digital product "${saved.name}".` : `Updated "${saved.name}".`);
      onProductsChanged?.();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Failed to save product.');
    } finally {
      setSaving(false);
    }
  };

  const handleBuyToggle = async (product: DigitalProduct) => {
    setBusyId(product.productId);
    setError(null);
    try {
      const updated = await toggleProductBuyButton(product.productId, !product.isBuyEnabled);
      setProducts((prev) => prev.map((p) => (p.productId === updated.productId ? updated : p)));
      onNotify(
        updated.isBuyEnabled
          ? `Purchases enabled for "${updated.name}".`
          : `Buy Now disabled for "${updated.name}".`
      );
      onProductsChanged?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to toggle Buy button.');
    } finally {
      setBusyId(null);
    }
  };

  const handleArchiveToggle = async (product: DigitalProduct) => {
    setBusyId(product.productId);
    setError(null);
    try {
      const updated = await archiveAdminProduct(product.productId, !product.isActive);
      setProducts((prev) => prev.map((p) => (p.productId === updated.productId ? updated : p)));
      onNotify(updated.isActive ? `Restored "${updated.name}".` : `Archived "${updated.name}".`);
      onProductsChanged?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update archive state.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteProduct = async (product: DigitalProduct) => {
    setBusyId(product.productId);
    setError(null);
    try {
      await deleteAdminProduct(product.productId);
      setProducts((prev) => prev.filter((p) => p.productId !== product.productId));
      setConfirmDeleteId(null);
      onNotify(`Deleted "${product.name}".`);
      onProductsChanged?.();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to delete product.';
      if (msg.toLowerCase().includes('order') || msg.toLowerCase().includes('archive')) {
        setDeleteBlockedProduct(product);
        setConfirmDeleteId(null);
      } else {
        setError(msg);
      }
    } finally {
      setBusyId(null);
    }
  };

  const publishedCount = products.filter((p) => p.isPublished && p.isActive).length;
  const buyEnabledCount = products.filter((p) => p.isPublished && p.isActive && p.isBuyEnabled).length;
  const archivedCount = products.filter((p) => !p.isActive).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
            Digital Products Catalog
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage downloadable software, templates, documentation, cover art, pricing, and PayPal Buy Now availability.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadProducts}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleStartCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Digital Product</span>
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-2xs font-bold uppercase tracking-wider text-slate-400">Total Products</div>
          <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-1">{products.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-2xs font-bold uppercase tracking-wider text-slate-400">Published Live</div>
          <div className="text-2xl font-extrabold text-emerald-700 tabular-nums mt-1">{publishedCount}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-2xs font-bold uppercase tracking-wider text-slate-400">Buy Now Enabled</div>
          <div className="text-2xl font-extrabold text-blue-600 tabular-nums mt-1">{buyEnabledCount}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-2xs font-bold uppercase tracking-wider text-slate-400">Archived</div>
          <div className="text-2xl font-extrabold text-slate-600 tabular-nums mt-1">{archivedCount}</div>
        </div>
      </div>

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

      {deleteBlockedProduct && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">
                Cannot permanently delete &ldquo;{deleteBlockedProduct.name}&rdquo;
              </p>
              <p className="text-amber-800 mt-0.5">
                Existing customer orders reference this product. Archive it instead to remove it from the public catalog while preserving customer receipts and download rights.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={async () => {
                const target = deleteBlockedProduct;
                setDeleteBlockedProduct(null);
                if (target.isActive) {
                  await handleArchiveToggle(target);
                }
              }}
              className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-semibold cursor-pointer"
            >
              Archive Product
            </button>
            <button
              type="button"
              onClick={() => setDeleteBlockedProduct(null)}
              className="px-2.5 py-1.5 bg-white border border-amber-300 text-amber-900 rounded-lg font-semibold cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Search & Filters */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search products by name, SKU, category, or tag..."
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-700"
        >
          {categories.map((c) => (
            <option key={c} value={c}>
              {c === 'All' ? 'All Categories' : c}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'All' | 'Published' | 'Drafts' | 'Archived')}
          className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-700"
        >
          <option value="All">All Statuses</option>
          <option value="Published">Published</option>
          <option value="Drafts">Drafts</option>
          <option value="Archived">Archived</option>
        </select>
      </div>

      {/* Product Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-2xs uppercase tracking-wider text-slate-500 font-bold">
              <tr>
                <th className="py-3 px-4">Product</th>
                <th className="py-3 px-4">Category &amp; Deliverable</th>
                <th className="py-3 px-4">Price</th>
                <th className="py-3 px-4">Visibility</th>
                <th className="py-3 px-4">Buy Now Button</th>
                <th className="py-3 px-4 text-right">Sales</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-blue-600" />
                    Loading digital products...
                  </td>
                </tr>
              ) : filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    <Package className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                    <p className="font-semibold text-slate-600">No digital products match your filters.</p>
                    <p className="text-2xs mt-1">Click &ldquo;Add Digital Product&rdquo; to publish software, templates, or guides.</p>
                  </td>
                </tr>
              ) : (
                filteredProducts.map((product) => (
                  <tr key={product.productId} className={`hover:bg-slate-50/70 transition-colors ${!product.isActive ? 'opacity-65' : ''}`}>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
                          {product.imageUrl ? (
                            <img
                              src={product.imageUrl}
                              alt={product.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Package className="w-5 h-5 text-slate-400" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 truncate max-w-[220px]">{product.name}</div>
                          <div className="text-2xs text-slate-500 font-mono">
                            SKU: {product.sku} &bull; v{product.version || '1.0.0'}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-700">{product.category}</div>
                      {product.fileName ? (
                        <div className="text-2xs text-emerald-700 flex items-center gap-1 mt-0.5">
                          <Lock className="w-3 h-3 shrink-0" />
                          <span className="truncate max-w-[180px]" title={product.fileName}>
                            {product.fileName} ({formatBytes(product.fileSize)})
                          </span>
                        </div>
                      ) : (
                        <div className="text-2xs text-amber-700 flex items-center gap-1 mt-0.5">
                          <AlertCircle className="w-3 h-3 shrink-0" />
                          <span>No private file uploaded</span>
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-4 font-bold text-slate-900 tabular-nums whitespace-nowrap">
                      {product.price.toFixed(2)} {product.currency}
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {!product.isActive ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-2xs font-semibold">
                          Archived
                        </span>
                      ) : product.isPublished ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-2xs font-semibold">
                          Published
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200 text-2xs font-semibold">
                          Draft
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <button
                        type="button"
                        disabled={busyId === product.productId}
                        onClick={() => handleBuyToggle(product)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-2xs font-semibold border transition-colors cursor-pointer ${
                          product.isBuyEnabled
                            ? 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
                            : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                        }`}
                        title="Toggle public Buy Now button independently"
                      >
                        <ShoppingBag className="w-3 h-3" />
                        <span>{product.isBuyEnabled ? 'Enabled' : 'Disabled'}</span>
                      </button>
                    </td>

                    <td className="py-3.5 px-4 text-right font-bold text-slate-800 tabular-nums">
                      {product.purchaseCount || 0}
                    </td>

                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      {confirmDeleteId === product.productId ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyId === product.productId}
                            onClick={() => handleDeleteProduct(product)}
                            className="px-2 py-1 bg-red-600 hover:bg-red-700 text-white rounded text-2xs font-bold cursor-pointer"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-2xs font-semibold cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setPreviewProduct(product)}
                            className="p-1.5 text-slate-500 hover:text-blue-600 rounded-lg hover:bg-blue-50 cursor-pointer"
                            title="Preview Product Card Details"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStartEdit(product)}
                            className="p-1.5 text-slate-500 hover:text-indigo-600 rounded-lg hover:bg-indigo-50 cursor-pointer"
                            title="Edit Product"
                          >
                            <Edit className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={busyId === product.productId}
                            onClick={() => handleArchiveToggle(product)}
                            className="p-1.5 text-slate-500 hover:text-amber-600 rounded-lg hover:bg-amber-50 cursor-pointer"
                            title={product.isActive ? 'Archive Product' : 'Restore Product'}
                          >
                            {product.isActive ? <Archive className="w-4 h-4" /> : <ArchiveRestore className="w-4 h-4" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(product.productId)}
                            className="p-1.5 text-slate-500 hover:text-red-600 rounded-lg hover:bg-red-50 cursor-pointer"
                            title="Delete Product"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Product Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-3xl shadow-2xl w-full max-w-3xl my-8 overflow-hidden">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Package className="w-5 h-5 text-blue-400" />
                <h3 className="text-sm font-bold">
                  {isNew ? 'Add New Digital Product' : `Edit Product: ${editing.name}`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="p-6 space-y-5 max-h-[82vh] overflow-y-auto text-xs">
              {formError && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-800 rounded-xl flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block font-bold text-slate-700">Product Name *</label>
                  <input
                    type="text"
                    required
                    value={editing.name || ''}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    placeholder="Enterprise ERP Billing Module"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block font-bold text-slate-700">Product Code / SKU *</label>
                  <input
                    type="text"
                    required
                    value={editing.sku || ''}
                    onChange={(e) => setEditing({ ...editing, sku: e.target.value })}
                    placeholder="TT-ERP-2026"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block font-bold text-slate-700">Product Category</label>
                  <input
                    type="text"
                    list="digital-product-categories"
                    value={editing.category || ''}
                    onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                  />
                  <datalist id="digital-product-categories">
                    {DEFAULT_CATEGORIES.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2 space-y-1.5">
                    <label className="block font-bold text-slate-700">Price *</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      value={editing.price ?? 0}
                      onChange={(e) => setEditing({ ...editing, price: Number(e.target.value) })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl tabular-nums focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block font-bold text-slate-700">Currency</label>
                    <select
                      value={editing.currency || 'USD'}
                      onChange={(e) => setEditing({ ...editing, currency: e.target.value })}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-xl bg-white"
                    >
                      {CURRENCIES.map((cur) => (
                        <option key={cur} value={cur}>
                          {cur}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block font-bold text-slate-700">Product Version</label>
                  <input
                    type="text"
                    value={editing.version || ''}
                    onChange={(e) => setEditing({ ...editing, version: e.target.value })}
                    placeholder="1.0.0"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block font-bold text-slate-700">Tags</label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={tagInput}
                      onChange={(e) => setTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddTag();
                        }
                      }}
                      placeholder="Add tag + Enter"
                      className="flex-1 px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                    />
                    <button
                      type="button"
                      onClick={handleAddTag}
                      className="px-3 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl font-semibold text-slate-700 cursor-pointer"
                    >
                      Add
                    </button>
                  </div>
                  {(editing.tags || []).length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {(editing.tags || []).map((t) => (
                        <span
                          key={t}
                          className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-100 text-slate-700 rounded-md text-2xs font-medium"
                        >
                          <Tag className="w-2.5 h-2.5" />
                          {t}
                          <button
                            type="button"
                            onClick={() => handleRemoveTag(t)}
                            className="text-slate-400 hover:text-red-600 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block font-bold text-slate-700">Short Description</label>
                <input
                  type="text"
                  maxLength={280}
                  value={editing.shortDescription || ''}
                  onChange={(e) => setEditing({ ...editing, shortDescription: e.target.value })}
                  placeholder="Concise summary displayed on product catalog cards..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block font-bold text-slate-700">Full Product Description</label>
                <textarea
                  rows={4}
                  value={editing.description || ''}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                  placeholder="Detailed specifications, included files, licensing terms, and deployment guide..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-none focus:border-blue-600"
                />
              </div>

              {/* Uploads Grid: Public Cover Image & Private Digital Deliverable */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                {/* Cover Image Upload */}
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800 flex items-center gap-1.5">
                      <ImageIcon className="w-4 h-4 text-blue-600" />
                      Product Cover Image
                    </span>
                    {coverUploading && (
                      <span className="text-2xs font-mono text-blue-600">{coverProgress}%</span>
                    )}
                  </div>

                  {editing.imageUrl && (
                    <img
                      src={editing.imageUrl}
                      alt="Cover preview"
                      className="w-full h-28 object-cover rounded-xl border border-slate-200 bg-white"
                    />
                  )}

                  <label className="flex items-center justify-center gap-2 px-3 py-2 bg-white border border-slate-300 hover:border-blue-500 rounded-xl font-semibold text-slate-700 cursor-pointer">
                    <Upload className="w-3.5 h-3.5 text-blue-600" />
                    <span>{coverUploading ? 'Uploading Cover...' : 'Upload Cover Image'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/svg+xml"
                      onChange={handleCoverUpload}
                      disabled={coverUploading}
                      className="hidden"
                    />
                  </label>

                  <input
                    type="url"
                    value={editing.imageUrl || ''}
                    onChange={(e) => setEditing({ ...editing, imageUrl: e.target.value })}
                    placeholder="Or paste cover image URL..."
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-2xs"
                  />
                </div>

                {/* Private Deliverable Upload */}
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800 flex items-center gap-1.5">
                      <Lock className="w-4 h-4 text-emerald-600" />
                      Private Digital Product File
                    </span>
                  </div>

                  <p className="text-2xs text-slate-500 leading-relaxed">
                    Stored privately in protected server &amp; Firebase vaults. Only verified buyers with Paid orders receive temporary authorized download links.
                  </p>

                  {editing.fileName ? (
                    <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-2xs text-emerald-900 flex items-center gap-2">
                      <FileText className="w-4 h-4 text-emerald-600 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="font-bold truncate">{editing.fileName}</div>
                        <div className="text-emerald-700">
                          {formatBytes(editing.fileSize)} &bull; Private delivery locked
                        </div>
                      </div>
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    </div>
                  ) : (
                    <div className="p-2.5 bg-white border border-dashed border-slate-300 rounded-xl text-2xs text-slate-500 text-center">
                      No digital deliverable uploaded yet.
                    </div>
                  )}

                  <label className="flex items-center justify-center gap-2 px-3 py-2 bg-white border border-slate-300 hover:border-emerald-600 rounded-xl font-semibold text-slate-700 cursor-pointer">
                    <Upload className="w-3.5 h-3.5 text-emerald-600" />
                    <span>{privateUploading ? 'Storing Private File...' : 'Upload Digital Product File'}</span>
                    <input
                      type="file"
                      accept=".pdf,.zip,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.exe,.dmg,.pkg,.msi,.apk,.tar,.gz,.7z,.rar,.csv,.txt"
                      onChange={handlePrivateFileUpload}
                      disabled={privateUploading}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {/* Status Switches */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-200">
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editing.isPublished)}
                    onChange={(e) => setEditing({ ...editing, isPublished: e.target.checked })}
                    className="w-4 h-4 rounded border-slate-300 text-blue-600"
                  />
                  <div>
                    <div className="font-bold text-slate-800">Published</div>
                    <div className="text-2xs text-slate-500">Visible on /products</div>
                  </div>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editing.isBuyEnabled)}
                    onChange={(e) => setEditing({ ...editing, isBuyEnabled: e.target.checked })}
                    className="w-4 h-4 rounded border-slate-300 text-blue-600"
                  />
                  <div>
                    <div className="font-bold text-slate-800">Buy Now Enabled</div>
                    <div className="text-2xs text-slate-500">Allow PayPal purchase</div>
                  </div>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editing.isActive !== false}
                    onChange={(e) => setEditing({ ...editing, isActive: e.target.checked })}
                    className="w-4 h-4 rounded border-slate-300 text-blue-600"
                  />
                  <div>
                    <div className="font-bold text-slate-800">Active (Not Archived)</div>
                    <div className="text-2xs text-slate-500">Uncheck to archive</div>
                  </div>
                </label>
              </div>

              <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || coverUploading || privateUploading}
                  className="inline-flex items-center gap-1.5 px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white rounded-xl font-bold cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>{saving ? 'Saving...' : 'Save Product'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Product Detail Preview Modal */}
      {previewProduct && (
        <DigitalProductDetailModal
          product={previewProduct}
          onClose={() => setPreviewProduct(null)}
          onAddToCart={() => {
            onNotify('Preview mode: Buy / Cart actions work for verified buyers on /products.');
            setPreviewProduct(null);
          }}
          onBuyNow={() => {
            onNotify('Preview mode: Checkout runs on /checkout.');
            setPreviewProduct(null);
          }}
        />
      )}
    </div>
  );
};
