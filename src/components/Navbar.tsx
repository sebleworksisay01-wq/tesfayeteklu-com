import React, { useState, useRef, useEffect } from 'react';
import {
  Menu, X, User as UserIcon, Shield, ChevronDown,
  LogOut, LayoutDashboard, UserCheck, ShoppingCart,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { GlobalSiteIdentity, NavigationConfig } from '../types/cms';
import { UserProfile } from '../types';

export type NavTab =
  | 'home'
  | 'products'
  | 'checkout'
  | 'websites'
  | 'mobile'
  | 'webapps'
  | 'industries'
  | 'services'
  | 'about'
  | 'contact'
  | 'blog'
  | 'dashboard'
  | 'account'
  | 'login'
  | 'register';

interface NavbarProps {
  currentTab: string;
  onSelectTab: (tab: string) => void;
  onRequestProject: () => void;
  onOpenLogin: () => void;
  onOpenRegister?: () => void;
  onOpenDashboard?: () => void;
  onOpenAccount?: () => void;
  onOpenAdminCMS?: () => void;
  onLogout?: () => void;
  onOpenCart?: () => void;
  cartCount?: number;
  currentUser?: User | null;
  userProfile?: UserProfile | null;
  isAdmin?: boolean;
  identity?: GlobalSiteIdentity;
  navigation?: NavigationConfig;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentTab,
  onSelectTab,
  onRequestProject,
  onOpenLogin,
  onOpenRegister,
  onOpenDashboard,
  onOpenAccount,
  onOpenAdminCMS,
  onLogout,
  onOpenCart,
  cartCount = 0,
  currentUser,
  userProfile,
  isAdmin = false,
  identity,
  navigation,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setUserDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const handleNav = (tab: string) => {
    onSelectTab(tab);
    setMobileMenuOpen(false);
    setUserDropdownOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDashboardClick = () => {
    setMobileMenuOpen(false);
    setUserDropdownOpen(false);
    if (onOpenDashboard) onOpenDashboard();
    else if (onOpenAccount) onOpenAccount();
    else handleNav('dashboard');
  };

  // Top header navigation exclusions
  const REMOVED_HEADER_TABS = new Set(['websites', 'mobile', 'webapps', 'industries']);
  const REMOVED_HEADER_LABELS = [
    'website design',
    'mobile apps',
    'mobile application',
    'web applications',
    'web application',
    'industries',
  ];

  const baseItems = navigation?.items
    ? [...navigation.items]
    : [
        { id: 'nav-home', label: 'Home', tab: 'home', visible: true, order: 1 },
        { id: 'nav-products', label: 'Products', tab: 'products', visible: true, order: 2 },
        { id: 'nav-services', label: 'Services', tab: 'services', visible: true, order: 3 },
        { id: 'nav-about', label: 'About Us', tab: 'about', visible: true, order: 4 },
        { id: 'nav-blog', label: 'Blog', tab: 'blog', visible: true, order: 5 },
        { id: 'nav-contact', label: 'Contact', tab: 'contact', visible: true, order: 6 },
      ];

  // Ensure the Products menu always appears in main navigation even with older saved CMS nav lists
  if (!baseItems.some((item) => item.tab === 'products')) {
    baseItems.push({ id: 'nav-products', label: 'Products', tab: 'products', visible: true, order: 1.5 });
  }

  const navItems = baseItems
    .filter((item) => {
      if (item.visible === false) return false;
      if (REMOVED_HEADER_TABS.has(item.tab.toLowerCase())) return false;
      const lowerLabel = (item.label || '').trim().toLowerCase();
      if (REMOVED_HEADER_LABELS.some((removed) => lowerLabel === removed)) return false;
      return true;
    })
    .sort((a, b) => a.order - b.order);

  const companyName = identity?.companyName || 'TesfayeTech';
  const logoText = identity?.logoText || 'TesfayeTech';
  const ctaText = navigation?.ctaButtonText || 'Request a Project';

  // Only treat user as logged in if verified (or designated admin)
  const isVerifiedSignedIn = Boolean(currentUser && (currentUser.emailVerified || isAdmin));
  const userDisplayName =
    userProfile?.fullName ||
    currentUser?.displayName ||
    currentUser?.email?.split('@')[0] ||
    'User';
  const userEmail = userProfile?.email || currentUser?.email || '';
  const photoURL = userProfile?.photoURL || userProfile?.avatarUrl || currentUser?.photoURL || null;

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200">
      {/* Optional Top Announcement Bar configured in CMS */}
      {identity?.announcementBar?.enabled && identity.announcementBar.text && (
        <div className="bg-slate-900 text-white text-xs px-4 py-1.5 text-center flex items-center justify-center gap-2">
          <span>{identity.announcementBar.text}</span>
          {identity.announcementBar.linkText && (
            <button
              onClick={onRequestProject}
              className="text-blue-400 hover:text-blue-300 underline font-semibold ml-1 cursor-pointer"
            >
              {identity.announcementBar.linkText}
            </button>
          )}
        </div>
      )}

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-4 md:gap-8 h-18">
          {/* Zone 1: Brand Wordmark / Logo */}
          <button
            onClick={() => handleNav('home')}
            className="flex items-center gap-2 text-left group focus:outline-none shrink-0 cursor-pointer"
          >
            {identity?.logoUrl ? (
              <img
                src={identity.logoUrl}
                alt={companyName}
                referrerPolicy="no-referrer"
                className="h-8 w-auto object-contain"
              />
            ) : (
              <span className="text-xl font-extrabold tracking-tight text-slate-900 group-hover:text-blue-600 transition-colors whitespace-nowrap">
                {logoText.includes('Tech') ? (
                  <>
                    {logoText.replace('Tech', '')}
                    <span className="text-blue-600">Tech</span>
                  </>
                ) : (
                  logoText
                )}
              </span>
            )}
          </button>

          {/* Zone 2: Primary Navigation Links */}
          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-600">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => handleNav(item.tab)}
                className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 py-1 cursor-pointer ${
                  currentTab === item.tab ? 'text-blue-600 font-semibold' : ''
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Auth Links / Verified User Controls + Primary CTA */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {!isVerifiedSignedIn ? (
              /* Logged-out visitors: Display Login and Register */
              <div className="hidden sm:flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onOpenLogin}
                  className="px-3 py-2 text-xs sm:text-sm font-semibold text-slate-700 hover:text-blue-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Login
                </button>
                <button
                  type="button"
                  onClick={() => (onOpenRegister ? onOpenRegister() : handleNav('register'))}
                  className="px-3.5 py-2 text-xs sm:text-sm font-semibold text-blue-600 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Register
                </button>
              </div>
            ) : (
              /* Authenticated & verified users: Display Dashboard, Profile / Name, and Sign Out */
              <div className="hidden sm:flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleDashboardClick}
                  className={`px-3 py-2 text-xs sm:text-sm font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
                    currentTab === 'dashboard' || currentTab === 'account'
                      ? 'bg-blue-50 text-blue-700'
                      : 'text-slate-700 hover:text-blue-600 hover:bg-slate-50'
                  }`}
                >
                  <LayoutDashboard className="w-4 h-4" />
                  <span>Dashboard</span>
                </button>

                <div className="relative" ref={dropdownRef}>
                  <button
                    type="button"
                    onClick={() => setUserDropdownOpen(!userDropdownOpen)}
                    className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-medium transition-all cursor-pointer whitespace-nowrap shrink-0"
                    aria-expanded={userDropdownOpen}
                  >
                    {photoURL ? (
                      <img
                        src={photoURL}
                        alt={userDisplayName}
                        referrerPolicy="no-referrer"
                        className="w-6 h-6 rounded-full object-cover shrink-0"
                      />
                    ) : (
                      <div className="w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-2xs uppercase shrink-0">
                        {userDisplayName.charAt(0)}
                      </div>
                    )}
                    <span className="max-w-[110px] truncate font-semibold text-slate-900">
                      {userDisplayName}
                    </span>
                    <ChevronDown
                      className="w-3.5 h-3.5 text-slate-500 transition-transform duration-200"
                      style={{ transform: userDropdownOpen ? 'rotate(180deg)' : 'none' }}
                    />
                  </button>

                  {userDropdownOpen && (
                    <div className="absolute right-0 mt-2 w-60 bg-white border border-slate-200 rounded-2xl shadow-xl py-2 z-50">
                      <div className="px-4 py-3 border-b border-slate-100">
                        <p className="text-xs font-bold text-slate-900 truncate">{userDisplayName}</p>
                        <p className="text-2xs text-slate-500 truncate">{userEmail}</p>
                        <div className="mt-1.5 flex items-center gap-1.5 text-2xs font-medium text-emerald-700">
                          <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>Verified Account</span>
                        </div>
                      </div>

                      <div className="py-1">
                        <button
                          type="button"
                          onClick={handleDashboardClick}
                          className="w-full px-4 py-2 text-left text-xs text-slate-700 hover:bg-slate-50 hover:text-blue-600 flex items-center gap-2.5 transition-colors cursor-pointer"
                        >
                          <LayoutDashboard className="w-4 h-4 text-slate-400" />
                          <span>User Dashboard</span>
                        </button>

                        {isAdmin && onOpenAdminCMS && (
                          <button
                            type="button"
                            onClick={() => {
                              setUserDropdownOpen(false);
                              onOpenAdminCMS();
                            }}
                            className="w-full px-4 py-2 text-left text-xs font-semibold text-indigo-600 hover:bg-indigo-50/70 flex items-center gap-2.5 transition-colors cursor-pointer"
                          >
                            <Shield className="w-4 h-4 text-indigo-500" />
                            <span>Admin CMS</span>
                          </button>
                        )}
                      </div>

                      <div className="pt-1 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => {
                            setUserDropdownOpen(false);
                            onLogout?.();
                          }}
                          className="w-full px-4 py-2 text-left text-xs text-red-600 hover:bg-red-50 flex items-center gap-2.5 transition-colors cursor-pointer"
                        >
                          <LogOut className="w-4 h-4 text-red-500" />
                          <span>Sign Out</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onLogout?.()}
                  className="px-2.5 py-2 text-xs font-semibold text-slate-600 hover:text-red-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1"
                  title="Sign Out"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            )}

            {/* Cart Drawer Trigger */}
            {onOpenCart && (
              <button
                type="button"
                onClick={onOpenCart}
                className="relative p-2 text-slate-600 hover:text-blue-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer shrink-0"
                title="View Shopping Cart"
                aria-label="Open shopping cart"
              >
                <ShoppingCart className="w-4 h-4 sm:w-5 sm:h-5" />
                {cartCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 bg-blue-600 text-white text-[10px] font-bold rounded-full flex items-center justify-center tabular-nums">
                    {cartCount > 99 ? '99+' : cartCount}
                  </span>
                )}
              </button>
            )}

            {/* Primary CTA Button */}
            <button
              type="button"
              onClick={onRequestProject}
              className="px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-600 rounded-xl hover:bg-blue-700 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 shadow-xs cursor-pointer"
            >
              {ctaText}
            </button>

            {/* Mobile Hamburger toggle */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden p-2 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
              aria-label="Toggle Navigation Menu"
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Collapsible Navigation Menu */}
      {mobileMenuOpen && (
        <div className="lg:hidden bg-white border-b border-slate-200 px-4 pt-3 pb-6 space-y-2 shadow-lg">
          {/* Mobile Auth Section */}
          {!isVerifiedSignedIn ? (
            <div className="grid grid-cols-2 gap-2 pb-2 border-b border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenLogin();
                }}
                className="py-2.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold rounded-xl text-xs cursor-pointer"
              >
                Login
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  if (onOpenRegister) onOpenRegister();
                  else handleNav('register');
                }}
                className="py-2.5 px-3 bg-blue-50 border border-blue-200 text-blue-700 font-semibold rounded-xl text-xs cursor-pointer"
              >
                Register
              </button>
            </div>
          ) : (
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 mb-2">
              <div className="flex items-center gap-2.5">
                {photoURL ? (
                  <img
                    src={photoURL}
                    alt={userDisplayName}
                    referrerPolicy="no-referrer"
                    className="w-9 h-9 rounded-full object-cover shrink-0"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-xs shrink-0">
                    {userDisplayName.charAt(0)}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-slate-900 truncate">{userDisplayName}</div>
                  <div className="text-2xs text-slate-500 truncate">{userEmail}</div>
                </div>
              </div>
              <div className="mt-3 pt-2 border-t border-slate-200/60 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleDashboardClick}
                  className="py-2 px-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <LayoutDashboard className="w-3.5 h-3.5 text-blue-600" />
                  <span>Dashboard</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onLogout?.();
                  }}
                  className="py-2 px-2 bg-red-50 border border-red-200 rounded-lg text-xs font-semibold text-red-600 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5 text-red-500" />
                  <span>Sign Out</span>
                </button>
              </div>
              {isAdmin && onOpenAdminCMS && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenAdminCMS();
                  }}
                  className="mt-2 w-full py-2 px-2 bg-indigo-600 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Shield className="w-3.5 h-3.5 text-white" />
                  <span>Admin CMS</span>
                </button>
              )}
            </div>
          )}

          {/* Navigation Links */}
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => handleNav(item.tab)}
              className={`w-full text-left px-3 py-2.5 rounded-md text-sm font-medium cursor-pointer ${
                currentTab === item.tab
                  ? 'bg-blue-50 text-blue-600 font-semibold'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              {item.label}
            </button>
          ))}

          {/* CTA In Mobile */}
          <div className="pt-2 border-t border-slate-100">
            <button
              onClick={() => {
                setMobileMenuOpen(false);
                onRequestProject();
              }}
              className="w-full py-2.5 bg-blue-600 text-white font-semibold rounded-lg text-xs cursor-pointer shadow-xs"
            >
              {ctaText}
            </button>
          </div>
        </div>
      )}
    </header>
  );
};
