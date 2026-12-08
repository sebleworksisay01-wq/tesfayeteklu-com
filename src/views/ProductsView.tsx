import React, { useState, useMemo } from 'react';
import { DigitalProduct } from '../types';
import { DigitalProductCard } from '../components/DigitalProductCard';
import { DigitalProductDetailModal } from '../components/DigitalProductDetailModal';
import { Search, Package, ShieldCheck, Layers } from 'lucide-react';

interface ProductsViewProps {
  products: DigitalProduct[];
  loading: boolean;
  onBuyNow: (product: DigitalProduct, quantity?: number) => void;
  onAddToCart: (product: DigitalProduct, quantity?: number) => void;
  initialProductSlug?: string | null;
}

export const ProductsView: React.FC<ProductsViewProps> = ({
  products,
  loading,
  onBuyNow,
  onAddToCart,
  initialProductSlug,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedProduct, setSelectedProduct] = useState<DigitalProduct | null>(() => {
    if (!initialProductSlug) return null;
    return (
      products.find(
        (p) => p.slug === initialProductSlug || p.productId === initialProductSlug
      ) || null
    );
  });

  // Publicly display ONLY published and active products
  const publicProducts = useMemo(
    () => products.filter((p) => p.isPublished && p.isActive),
    [products]
  );

  const categories = useMemo(() => {
    const set = new Set<string>(['All']);
    publicProducts.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [publicProducts]);

  const filteredProducts = useMemo(() => {
    return publicProducts.filter((p) => {
      const matchesCat = selectedCategory === 'All' || p.category === selectedCategory;
      if (!matchesCat) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      return (
        p.name.toLowerCase().includes(q) ||
        p.shortDescription.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.tags?.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [publicProducts, selectedCategory, searchQuery]);

  return (
    <div className="bg-slate-50 min-h-screen">
      {/* Header Banner */}
      <section className="bg-slate-900 text-white py-14 sm:py-16 border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl space-y-3">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-400">
              <Package className="w-4 h-4" />
              <span>TesfayeTech Digital Store</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
              Digital Products &amp; Software Packages
            </h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              Production-ready software templates, documentation kits, enterprise tools, and developer assets with instant verified PayPal checkout and secure account downloads.
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-5 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                Verified PayPal Checkout
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-blue-400" />
                Instant Customer Dashboard Delivery
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Search & Category Controls */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
          {/* Search Box */}
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search products by name, category, or SKU..."
              className="w-full pl-10 pr-4 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </div>

          {/* Category Filter */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 md:pb-0">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  selectedCategory === cat
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Product Count */}
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span className="tabular-nums">
            Showing <strong className="text-slate-800">{filteredProducts.length}</strong> digital product
            {filteredProducts.length === 1 ? '' : 's'}
          </span>
        </div>

        {/* Catalog Grid */}
        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3 text-slate-500 text-xs">
            <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
            <p>Loading digital products catalog...</p>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-3">
            <Package className="w-10 h-10 text-slate-300 mx-auto" />
            <h3 className="text-base font-bold text-slate-900">
              {publicProducts.length === 0
                ? 'Digital Products Coming Soon'
                : 'No Matching Digital Products'}
            </h3>
            <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
              {publicProducts.length === 0
                ? 'Published digital products added by the administrator will appear here automatically.'
                : 'Try clearing your search terms or selecting another product category.'}
            </p>
            {(searchQuery || selectedCategory !== 'All') && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('All');
                }}
                className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                Reset Filters
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredProducts.map((product) => (
              <DigitalProductCard
                key={product.productId}
                product={product}
                onViewDetails={(p) => setSelectedProduct(p)}
                onBuyNow={(p) => onBuyNow(p, 1)}
                onAddToCart={(p) => onAddToCart(p, 1)}
              />
            ))}
          </div>
        )}
      </section>

      <DigitalProductDetailModal
        product={selectedProduct}
        onClose={() => setSelectedProduct(null)}
        onBuyNow={(p, qty) => {
          setSelectedProduct(null);
          onBuyNow(p, qty);
        }}
        onAddToCart={(p, qty) => {
          setSelectedProduct(null);
          onAddToCart(p, qty);
        }}
      />
    </div>
  );
};
