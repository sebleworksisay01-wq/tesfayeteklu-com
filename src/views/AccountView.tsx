import React, { useState, useEffect, useRef } from 'react';
import {
  User as UserIcon, Shield, CheckCircle2, Mail, Calendar,
  LayoutDashboard, LogOut, FileText, ArrowRight, Save, RefreshCw,
  Key, Phone, Camera, Settings, Clock, AlertCircle, Eye, EyeOff,
  Trash2, Check, Lock, ShoppingBag, Download, Printer, X, Loader2,
  FolderKanban, Paperclip, MessageSquare, Plus,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { UserProfile, UserActivity, Order, DownloadRecord, ProjectRequest, ProjectRequestStatus } from '../types';
import { GlobalSiteIdentity } from '../types/cms';
import {
  updateOwnProfile,
  changeOwnPassword,
  requestOwnEmailChange,
  uploadProfilePhoto,
  getUserActivities,
  validateStrongPassword,
  sendUserPasswordReset,
  fetchMyOrdersAndDownloads,
  authorizeProductDownload,
  getCustomerProjectRequests,
} from '../services/api';

export type DashboardSection = 'overview' | 'project-requests' | 'purchases' | 'profile' | 'settings';

interface AccountViewProps {
  user: User;
  profile: UserProfile | null;
  isAdmin: boolean;
  identity?: GlobalSiteIdentity;
  initialSection?: DashboardSection;
  projectRefreshToken?: number;
  onLaunchAdminCMS: () => void;
  onRequestProject: () => void;
  onLogout: () => void;
  onProfileUpdated?: (updatedProfile: UserProfile) => void;
}

export const AccountView: React.FC<AccountViewProps> = ({
  user,
  profile,
  isAdmin,
  initialSection = 'overview',
  projectRefreshToken = 0,
  onLaunchAdminCMS,
  onRequestProject,
  onLogout,
  onProfileUpdated,
}) => {
  const [activeSection, setActiveSection] = useState<DashboardSection>(initialSection);

  useEffect(() => {
    setActiveSection(initialSection);
  }, [initialSection]);

  // Profile fields state
  const [fullName, setFullName] = useState(profile?.fullName || user.displayName || '');
  const [phoneNumber, setPhoneNumber] = useState(profile?.phoneNumber || '');
  const [photoURL, setPhotoURL] = useState<string | null>(
    profile?.photoURL || profile?.avatarUrl || user.photoURL || null
  );
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSuccess, setProfileSuccess] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Photo upload state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  // Change Password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showCurrentPwd, setShowCurrentPwd] = useState(false);
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // Change Email state
  const [emailChangeCurrentPwd, setEmailChangeCurrentPwd] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [changingEmail, setChangingEmail] = useState(false);
  const [emailSuccess, setEmailSuccess] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);

  // Password reset link helper
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [resetLoading, setResetLoading] = useState(false);

  // Recent Activity state
  const [activities, setActivities] = useState<UserActivity[]>([]);
  const [loadingActivities, setLoadingActivities] = useState(true);

  // My Purchases & Downloads state
  const [orders, setOrders] = useState<Order[]>([]);
  const [downloads, setDownloads] = useState<DownloadRecord[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);

  // My Project Requests state
  const [projectRequests, setProjectRequests] = useState<ProjectRequest[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [projectsError, setProjectsError] = useState<string | null>(null);
  const [selectedProjectRequest, setSelectedProjectRequest] = useState<ProjectRequest | null>(null);

  useEffect(() => {
    setFullName(profile?.fullName || user.displayName || '');
    setPhoneNumber(profile?.phoneNumber || '');
    setPhotoURL(profile?.photoURL || profile?.avatarUrl || user.photoURL || null);
  }, [profile, user]);

  const loadOrdersAndDownloads = async () => {
    setLoadingOrders(true);
    setOrdersError(null);
    try {
      const data = await fetchMyOrdersAndDownloads();
      setOrders(data.orders || []);
      setDownloads(data.downloads || []);
    } catch (err) {
      setOrdersError(err instanceof Error ? err.message : 'Unable to load purchase history.');
    } finally {
      setLoadingOrders(false);
    }
  };

  const loadProjectRequests = async () => {
    setLoadingProjects(true);
    setProjectsError(null);
    try {
      const data = await getCustomerProjectRequests(user.uid);
      setProjectRequests(data || []);
    } catch (err) {
      setProjectsError(err instanceof Error ? err.message : 'Unable to load your project requests.');
    } finally {
      setLoadingProjects(false);
    }
  };

  useEffect(() => {
    let active = true;
    const fetchActivities = async () => {
      setLoadingActivities(true);
      try {
        const items = await getUserActivities(user.uid);
        if (active) setActivities(items);
      } catch {
        // Fallback handled in UI
      } finally {
        if (active) setLoadingActivities(false);
      }
    };
    fetchActivities();
    loadOrdersAndDownloads();
    loadProjectRequests();
    return () => {
      active = false;
    };
  }, [user.uid, projectRefreshToken]);

  const refreshActivities = async () => {
    try {
      const items = await getUserActivities(user.uid);
      setActivities(items);
    } catch {
      // Ignore
    }
  };

  const handleDownloadPurchasedProduct = async (orderId: string, productId: string) => {
    const key = `${orderId}:${productId}`;
    setDownloadingKey(key);
    setOrdersError(null);
    try {
      const { downloadUrl } = await authorizeProductDownload(orderId, productId);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = '';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => loadOrdersAndDownloads(), 800);
    } catch (err) {
      setOrdersError(err instanceof Error ? err.message : 'Unable to authorize download.');
    } finally {
      setDownloadingKey(null);
    }
  };

  const displayName = profile?.fullName || fullName || user.displayName || user.email?.split('@')[0] || 'User';
  const email = user.email || profile?.email || '';
  const isVerified = Boolean(user.emailVerified);
  const roleLabel = isAdmin ? 'Administrator' : 'Standard User';

  const formatDate = (iso?: string) => {
    if (!iso) return 'Recently';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return 'Recently';
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  const formatDateTime = (iso?: string) => {
    if (!iso) return 'Just now';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  };

  const memberSince = formatDate(profile?.createdAt || user.metadata?.creationTime);
  const lastLogin = formatDateTime(profile?.lastLoginAt || user.metadata?.lastSignInTime);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setProfileSuccess(null);

    if (!fullName.trim() || fullName.trim().length < 2) {
      setProfileError('Full Name must be at least 2 characters.');
      return;
    }

    setSavingProfile(true);
    try {
      const updated = await updateOwnProfile(user.uid, {
        fullName: fullName.trim(),
        phoneNumber: phoneNumber.trim(),
        photoURL,
      });
      if (updated && onProfileUpdated) {
        onProfileUpdated(updated);
      } else if (onProfileUpdated && profile) {
        onProfileUpdated({
          ...profile,
          fullName: fullName.trim(),
          displayName: fullName.trim(),
          phoneNumber: phoneNumber.trim(),
          photoURL,
          updatedAt: new Date().toISOString(),
        });
      }
      setProfileSuccess('Your profile information has been updated.');
      await refreshActivities();
      setTimeout(() => setProfileSuccess(null), 4000);
    } catch (err: unknown) {
      setProfileError(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setProfileError(null);
    setProfileSuccess(null);
    setUploadingPhoto(true);
    setUploadProgress(0);

    try {
      const result = await uploadProfilePhoto(user.uid, file, (pct) => setUploadProgress(pct));
      setPhotoURL(result.downloadUrl);
      const updated = await updateOwnProfile(user.uid, {
        fullName: fullName.trim() || displayName,
        phoneNumber: phoneNumber.trim(),
        photoURL: result.downloadUrl,
      });
      if (updated && onProfileUpdated) {
        onProfileUpdated(updated);
      }
      setProfileSuccess('Profile photo uploaded and saved.');
      await refreshActivities();
    } catch (err: unknown) {
      setProfileError(err instanceof Error ? err.message : 'Failed to upload profile photo.');
    } finally {
      setUploadingPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemovePhoto = async () => {
    setProfileError(null);
    setProfileSuccess(null);
    setSavingProfile(true);
    try {
      setPhotoURL(null);
      const updated = await updateOwnProfile(user.uid, {
        fullName: fullName.trim() || displayName,
        phoneNumber: phoneNumber.trim(),
        photoURL: null,
      });
      if (updated && onProfileUpdated) {
        onProfileUpdated(updated);
      }
      setProfileSuccess('Profile photo removed.');
      await refreshActivities();
    } catch (err: unknown) {
      setProfileError(err instanceof Error ? err.message : 'Unable to remove profile photo.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (!currentPassword) {
      setPasswordError('Please enter your current password.');
      return;
    }

    const pwdCheck = validateStrongPassword(newPassword);
    if (!pwdCheck.valid) {
      setPasswordError(`Password requirements not met: ${pwdCheck.errors.join(', ')}.`);
      return;
    }

    if (newPassword !== confirmNewPassword) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }

    setChangingPassword(true);
    try {
      const res = await changeOwnPassword(currentPassword, newPassword);
      setPasswordSuccess(res.message);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      await refreshActivities();
    } catch (err: unknown) {
      setPasswordError(err instanceof Error ? err.message : 'Failed to update password.');
    } finally {
      setChangingPassword(false);
    }
  };

  const handleRequestEmailChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailError(null);
    setEmailSuccess(null);

    if (!newEmail.trim()) {
      setEmailError('Please enter a new email address.');
      return;
    }
    if (!emailChangeCurrentPwd) {
      setEmailError('Please enter your current password to confirm this request.');
      return;
    }

    setChangingEmail(true);
    try {
      const res = await requestOwnEmailChange(emailChangeCurrentPwd, newEmail);
      setEmailSuccess(res.message);
      setEmailChangeCurrentPwd('');
      setNewEmail('');
      await refreshActivities();
    } catch (err: unknown) {
      setEmailError(err instanceof Error ? err.message : 'Failed to initiate email change.');
    } finally {
      setChangingEmail(false);
    }
  };

  const handleSendPasswordReset = async () => {
    if (!email) return;
    setResetLoading(true);
    setResetMessage(null);
    try {
      const res = await sendUserPasswordReset(email);
      setResetMessage(res.message);
    } catch {
      setResetMessage('Unable to send password reset email right now.');
    } finally {
      setResetLoading(false);
    }
  };

  const newPwdValidation = validateStrongPassword(newPassword);

  const getProjectStatusColor = (status: ProjectRequestStatus | string) => {
    switch (status) {
      case 'Pending':
        return 'text-amber-700 bg-amber-50 border-amber-200';
      case 'Under Review':
        return 'text-blue-700 bg-blue-50 border-blue-200';
      case 'Approved':
        return 'text-emerald-700 bg-emerald-50 border-emerald-200';
      case 'In Progress':
        return 'text-indigo-700 bg-indigo-50 border-indigo-200';
      case 'Completed':
        return 'text-teal-700 bg-teal-50 border-teal-200';
      case 'Rejected':
        return 'text-red-700 bg-red-50 border-red-200';
      default:
        return 'text-slate-700 bg-slate-100 border-slate-200';
    }
  };

  const navItems: { id: DashboardSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'project-requests', label: 'Project Requests', icon: FolderKanban },
    { id: 'purchases', label: 'My Purchases', icon: ShoppingBag },
    { id: 'profile', label: 'My Profile', icon: UserIcon },
    { id: 'settings', label: 'Account Settings', icon: Settings },
  ];

  // Fallback derived activity items if subcollection is empty
  const displayedActivities: UserActivity[] =
    activities.length > 0
      ? activities
      : [
          {
            id: 'act-login',
            uid: user.uid,
            action: 'Active Session',
            description: `Signed in as ${email}`,
            timestamp: profile?.lastLoginAt || new Date().toISOString(),
          },
          {
            id: 'act-verified',
            uid: user.uid,
            action: isVerified ? 'Email Verified' : 'Verification Pending',
            description: isVerified
              ? 'Email address verified via Firebase Authentication'
              : 'Waiting for email address verification',
            timestamp: profile?.updatedAt || profile?.createdAt || new Date().toISOString(),
          },
          {
            id: 'act-created',
            uid: user.uid,
            action: 'Account Registered',
            description: 'Created TesfayeTech client account',
            timestamp: profile?.createdAt || new Date().toISOString(),
          },
        ];

  return (
    <div className="py-8 sm:py-12 bg-slate-50 flex-1">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

        {/* Top Header */}
        <div className="mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-semibold text-blue-600 uppercase tracking-wider mb-1">
              TesfayeTech Client Portal
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              Welcome back, {displayName}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Manage your verified profile, security settings, and account activity.
            </p>
          </div>

          <div className="flex items-center gap-2.5 self-start sm:self-auto">
            {isAdmin && (
              <button
                type="button"
                onClick={onLaunchAdminCMS}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition cursor-pointer whitespace-nowrap"
              >
                <Shield className="w-3.5 h-3.5 text-blue-400" />
                <span>Admin CMS</span>
              </button>
            )}
            <button
              type="button"
              onClick={onRequestProject}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition cursor-pointer whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Request Project</span>
            </button>
          </div>
        </div>

        {/* Hidden Photo File Input */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          onChange={handlePhotoSelected}
          className="hidden"
        />

        {/* Responsive Dashboard Shell: Sidebar + Main Content */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">

          {/* Left Sidebar Navigation (Desktop) & Horizontal Nav (Mobile/Tablet) */}
          <aside className="lg:col-span-3 space-y-4">
            {/* Compact User Card */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center gap-3.5">
              {photoURL ? (
                <img
                  src={photoURL}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold text-lg uppercase shrink-0">
                  {displayName.charAt(0)}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold text-slate-900 truncate">{displayName}</div>
                <div className="text-2xs text-slate-500 truncate">{email}</div>
                <div className="mt-1 flex items-center gap-1.5 text-2xs font-medium text-emerald-700">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>{isVerified ? 'Verified Account' : 'Pending Verification'}</span>
                </div>
              </div>
            </div>

            {/* Navigation Menu */}
            <nav
              aria-label="Dashboard Navigation"
              className="bg-white border border-slate-200 rounded-2xl p-2 flex lg:flex-col gap-1 overflow-x-auto"
            >
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveSection(item.id)}
                    className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-blue-50 text-blue-700'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-blue-600' : 'text-slate-400'}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}

              <div className="hidden lg:block my-1 border-t border-slate-100" />

              <button
                type="button"
                onClick={onLogout}
                className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-red-600 hover:bg-red-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-4 h-4 shrink-0 text-red-500" />
                <span>Sign Out</span>
              </button>
            </nav>
          </aside>

          {/* Main Dashboard Viewport */}
          <div className="lg:col-span-9 space-y-6">

            {/* ================================================================= */}
            {/* SECTION 1: DASHBOARD OVERVIEW                                     */}
            {/* ================================================================= */}
            {activeSection === 'overview' && (
              <div className="space-y-6">

                {/* Key Account Metrics Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="bg-white border border-slate-200 rounded-2xl p-5">
                    <div className="text-xs font-medium text-slate-500">Verification Status</div>
                    <div className="mt-2 flex items-center gap-2">
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                      <span className="text-base font-bold text-slate-900">
                        {isVerified ? 'Email Verified' : 'Pending'}
                      </span>
                    </div>
                    <div className="mt-1 text-2xs text-slate-500">
                      Status: {profile?.accountStatus === 'active' || isVerified ? 'Active' : 'Pending Verification'}
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-2xl p-5">
                    <div className="text-xs font-medium text-slate-500">Registration Date</div>
                    <div className="mt-2 flex items-center gap-2">
                      <Calendar className="w-5 h-5 text-blue-600 shrink-0" />
                      <span className="text-base font-bold text-slate-900 tabular-nums">
                        {memberSince}
                      </span>
                    </div>
                    <div className="mt-1 text-2xs text-slate-500">Account role: {roleLabel}</div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-2xl p-5">
                    <div className="text-xs font-medium text-slate-500">Last Sign-In</div>
                    <div className="mt-2 flex items-center gap-2">
                      <Clock className="w-5 h-5 text-slate-600 shrink-0" />
                      <span className="text-sm font-bold text-slate-900 tabular-nums truncate">
                        {lastLogin}
                      </span>
                    </div>
                    <div className="mt-1 text-2xs text-slate-500">Authenticated via Firebase</div>
                  </div>
                </div>

                {/* User Profile Summary Panel */}
                <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                    <div>
                      <h2 className="text-base font-bold text-slate-900">Profile Information</h2>
                      <p className="text-xs text-slate-500">Your verified contact details on file.</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveSection('profile')}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                    >
                      <span>Edit Profile</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-sm">
                    <div>
                      <div className="text-xs text-slate-500">Full Name</div>
                      <div className="font-semibold text-slate-900 mt-0.5">{displayName}</div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Email Address</div>
                      <div className="font-semibold text-slate-900 mt-0.5 break-all">{email}</div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Phone Number</div>
                      <div className="font-semibold text-slate-900 mt-0.5 tabular-nums">
                        {profile?.phoneNumber || 'Not provided'}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Account ID</div>
                      <div className="font-mono text-xs text-slate-600 mt-0.5 break-all">{user.uid}</div>
                    </div>
                  </div>
                </div>

                {/* Admin Callout if Administrator */}
                {isAdmin && (
                  <div className="bg-slate-900 text-white border border-slate-800 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="text-xs font-semibold text-blue-400 uppercase tracking-wider">
                        Administrator Access
                      </div>
                      <h3 className="text-base font-bold text-white">
                        TesfayeTech Content Management System
                      </h3>
                      <p className="text-xs text-slate-300">
                        Manage projects, inquiries, blog articles, SEO metadata, and registered users.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onLaunchAdminCMS}
                      className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-2 transition whitespace-nowrap cursor-pointer shrink-0"
                    >
                      <span>Open Admin CMS</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Recent Project Requests Preview Card */}
                <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                    <div>
                      <h2 className="text-base font-bold text-slate-900">Recent Project Requests</h2>
                      <p className="text-xs text-slate-500">
                        Track status updates and team responses for your submitted projects.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveSection('project-requests')}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                    >
                      <span>View All ({projectRequests.length})</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {loadingProjects ? (
                    <div className="py-4 text-xs text-slate-500 flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                      <span>Loading project requests...</span>
                    </div>
                  ) : projectRequests.length === 0 ? (
                    <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <p className="text-xs text-slate-500">
                        You have not submitted any project requests yet.
                      </p>
                      <button
                        type="button"
                        onClick={onRequestProject}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl cursor-pointer self-start"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Request a Project</span>
                      </button>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {projectRequests.slice(0, 3).map((req) => (
                        <div
                          key={req.requestId}
                          className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                                {req.projectTitle}
                              </span>
                              <span
                                className={`px-2 py-0.5 text-2xs font-bold border rounded-md ${getProjectStatusColor(
                                  req.status
                                )}`}
                              >
                                {req.status}
                              </span>
                            </div>
                            <div className="text-2xs text-slate-500 mt-0.5">
                              {req.serviceCategory} · Submitted {formatDate(req.submittedAt)}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSelectedProjectRequest(req)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer self-start sm:self-auto"
                          >
                            <span>Details</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Recent Account Activity */}
                <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                    <div>
                      <h2 className="text-base font-bold text-slate-900">Recent Account Activity</h2>
                      <p className="text-xs text-slate-500">
                        Security events, verification updates, and profile modifications.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={refreshActivities}
                      className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition cursor-pointer"
                      title="Refresh Activity"
                    >
                      <RefreshCw className={`w-4 h-4 ${loadingActivities ? 'animate-spin' : ''}`} />
                    </button>
                  </div>

                  {loadingActivities ? (
                    <div className="space-y-3 py-2">
                      {[1, 2, 3].map((i) => (
                        <div key={i} className="h-12 bg-slate-100 rounded-xl animate-pulse" />
                      ))}
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {displayedActivities.map((act) => (
                        <div
                          key={act.id}
                          className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div className="space-y-0.5">
                            <div className="text-xs sm:text-sm font-semibold text-slate-900">
                              {act.action}
                            </div>
                            <div className="text-xs text-slate-500">{act.description}</div>
                          </div>
                          <div className="text-xs text-slate-400 font-mono tabular-nums whitespace-nowrap">
                            {formatDateTime(act.timestamp)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ================================================================= */}
            {/* SECTION 1.25: MY PROJECT REQUESTS                                 */}
            {/* ================================================================= */}
            {activeSection === 'project-requests' && (
              <div className="space-y-6">
                <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                    <div>
                      <h2 className="text-base font-bold text-slate-900">My Project Requests</h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Review submitted specifications, track live status updates, and read responses from the TesfayeTech team.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 self-start sm:self-auto">
                      <button
                        type="button"
                        onClick={loadProjectRequests}
                        className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl transition cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${loadingProjects ? 'animate-spin' : ''}`} />
                        <span>Refresh</span>
                      </button>
                      <button
                        type="button"
                        onClick={onRequestProject}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl transition cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>New Project Request</span>
                      </button>
                    </div>
                  </div>

                  {projectsError && (
                    <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{projectsError}</span>
                    </div>
                  )}

                  {loadingProjects ? (
                    <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
                      <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
                      <span>Loading your project requests...</span>
                    </div>
                  ) : projectRequests.length === 0 ? (
                    <div className="py-12 text-center space-y-3">
                      <FolderKanban className="w-10 h-10 text-slate-300 mx-auto" />
                      <p className="text-sm font-bold text-slate-800">No Project Requests Yet</p>
                      <p className="text-xs text-slate-500 max-w-md mx-auto">
                        Submit a project proposal to collaborate with our software engineering team and track every milestone here.
                      </p>
                      <button
                        type="button"
                        onClick={onRequestProject}
                        className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Request a Project</span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3.5">
                      {projectRequests.map((req) => (
                        <div
                          key={req.requestId}
                          className="p-5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3 hover:border-slate-300 transition-colors"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-2xs font-bold text-slate-500">
                                  {req.requestId}
                                </span>
                                <span
                                  className={`px-2 py-0.5 text-2xs font-bold border rounded-md ${getProjectStatusColor(
                                    req.status
                                  )}`}
                                >
                                  {req.status}
                                </span>
                                {req.attachmentUrl && (
                                  <span className="inline-flex items-center gap-1 text-2xs text-slate-500">
                                    <Paperclip className="w-3 h-3 text-blue-600" />
                                    <span>{req.attachmentName || 'Attachment'}</span>
                                  </span>
                                )}
                              </div>
                              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                                {req.projectTitle}
                              </h3>
                              <p className="text-xs text-slate-600">
                                {req.serviceCategory} · Budget: <strong className="text-slate-800">{req.budget}</strong> · Submitted{' '}
                                <span className="tabular-nums">{formatDate(req.submittedAt)}</span>
                              </p>
                            </div>

                            <button
                              type="button"
                              onClick={() => setSelectedProjectRequest(req)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer self-start shrink-0"
                            >
                              <span>View Details</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {req.adminResponse && (
                            <div className="p-3 rounded-lg bg-blue-50/70 border border-blue-200/80 text-xs text-slate-700">
                              <span className="text-2xs font-bold uppercase tracking-wider text-blue-700 block mb-0.5">
                                Latest Team Response
                              </span>
                              <p className="line-clamp-2">{req.adminResponse}</p>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ================================================================= */}
            {/* SECTION 1.5: MY PURCHASES, DOWNLOADS & PRINTABLE RECEIPTS         */}
            {/* ================================================================= */}
            {activeSection === 'purchases' && (
              <div className="space-y-6">
                <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                    <div>
                      <h2 className="text-base font-bold text-slate-900">My Purchases &amp; Orders</h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Authorized digital product downloads, PayPal transaction references, and printable order receipts.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={loadOrdersAndDownloads}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg transition cursor-pointer self-start sm:self-auto"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loadingOrders ? 'animate-spin' : ''}`} />
                      <span>Refresh</span>
                    </button>
                  </div>

                  {ordersError && (
                    <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{ordersError}</span>
                    </div>
                  )}

                  {loadingOrders ? (
                    <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
                      <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
                      <span>Loading your digital product orders...</span>
                    </div>
                  ) : orders.length === 0 ? (
                    <div className="py-12 text-center space-y-2">
                      <ShoppingBag className="w-10 h-10 text-slate-300 mx-auto" />
                      <p className="text-sm font-bold text-slate-800">No Purchases Yet</p>
                      <p className="text-xs text-slate-500 max-w-md mx-auto">
                        Digital products you purchase through PayPal will appear here with instant download access and receipts.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {orders.map((order) => {
                        const statusColor =
                          order.paymentStatus === 'Paid'
                            ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                            : order.paymentStatus === 'Pending'
                              ? 'text-amber-700 bg-amber-50 border-amber-200'
                              : order.paymentStatus === 'Refunded'
                                ? 'text-indigo-700 bg-indigo-50 border-indigo-200'
                                : 'text-red-700 bg-red-50 border-red-200';

                        const formattedTotal = new Intl.NumberFormat('en-US', {
                          style: 'currency',
                          currency: order.currency || 'USD',
                        }).format(order.totalAmount || 0);

                        const orderItems =
                          order.items && order.items.length > 0
                            ? order.items
                            : [
                                {
                                  productId: order.productId,
                                  productName: order.productName,
                                  imageUrl: order.productImageUrl,
                                  quantity: order.quantity,
                                  unitPrice: order.unitPrice,
                                  lineTotal: order.totalAmount,
                                },
                              ];

                        return (
                          <div
                            key={order.orderId}
                            className="p-5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-4"
                          >
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200/70">
                              <div className="space-y-0.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono text-xs font-bold text-slate-900">
                                    {order.orderId}
                                  </span>
                                  <span className={`px-2 py-0.5 text-2xs font-bold border rounded-md ${statusColor}`}>
                                    {order.paymentStatus}
                                  </span>
                                </div>
                                <p className="text-xs text-slate-500">
                                  Purchased {formatDateTime(order.purchasedAt)}
                                  {order.paypalCaptureId && ` · PayPal Capture: ${order.paypalCaptureId}`}
                                </p>
                              </div>

                              <div className="flex items-center gap-3">
                                <span className="text-base font-extrabold text-slate-900 tabular-nums">
                                  {formattedTotal}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setReceiptOrder(order)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer"
                                >
                                  <Printer className="w-3.5 h-3.5" />
                                  <span>Receipt</span>
                                </button>
                              </div>
                            </div>

                            <div className="space-y-2.5">
                              {orderItems.map((item) => {
                                const dlKey = `${order.orderId}:${item.productId}`;
                                const isDownloading = downloadingKey === dlKey;
                                return (
                                  <div
                                    key={item.productId}
                                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3.5 rounded-lg border border-slate-200/80"
                                  >
                                    <div className="flex items-center gap-3 min-w-0">
                                      <img
                                        src={item.imageUrl || '/src/assets/images/web_app_dashboard_1793079158006.jpg'}
                                        alt={item.productName}
                                        referrerPolicy="no-referrer"
                                        className="w-11 h-11 rounded-lg object-cover border border-slate-100 shrink-0"
                                      />
                                      <div className="min-w-0">
                                        <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                                          {item.productName}
                                        </p>
                                        <p className="text-2xs text-slate-500 tabular-nums">
                                          Qty {item.quantity} ·{' '}
                                          {new Intl.NumberFormat('en-US', {
                                            style: 'currency',
                                            currency: order.currency || 'USD',
                                          }).format(item.lineTotal)}
                                        </p>
                                      </div>
                                    </div>

                                    {order.paymentStatus === 'Paid' ? (
                                      <button
                                        type="button"
                                        disabled={isDownloading}
                                        onClick={() => handleDownloadPurchasedProduct(order.orderId, item.productId)}
                                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg transition cursor-pointer disabled:opacity-60 whitespace-nowrap"
                                      >
                                        {isDownloading ? (
                                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                        ) : (
                                          <Download className="w-3.5 h-3.5" />
                                        )}
                                        <span>Download</span>
                                      </button>
                                    ) : (
                                      <span className="text-2xs font-semibold text-slate-500">
                                        Download locked ({order.paymentStatus})
                                      </span>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Download History */}
                <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                  <div className="pb-3 border-b border-slate-100">
                    <h3 className="text-sm font-bold text-slate-900">Download History</h3>
                    <p className="text-xs text-slate-500">Log of authorized digital product downloads from your account.</p>
                  </div>
                  {downloads.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4">No digital file downloads recorded yet.</p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {downloads.map((dl) => (
                        <div key={dl.downloadId} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 truncate">
                              {dl.productName || dl.fileName || dl.productId}
                            </p>
                            <p className="text-2xs text-slate-500 font-mono">
                              Order {dl.orderId} · {dl.fileName}
                            </p>
                          </div>
                          <span className="text-2xs text-slate-400 font-mono whitespace-nowrap">
                            {formatDateTime(dl.downloadedAt)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ================================================================= */}
            {/* SECTION 2: MY PROFILE                                             */}
            {/* ================================================================= */}
            {activeSection === 'profile' && (
              <div className="space-y-6">
                {(profileSuccess || profileError) && (
                  <div
                    className={`p-4 rounded-2xl border text-xs flex items-start gap-2.5 ${
                      profileSuccess
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-red-50 border-red-200 text-red-800'
                    }`}
                  >
                    {profileSuccess ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    )}
                    <span>{profileSuccess || profileError}</span>
                  </div>
                )}

                {/* Profile Photo Card */}
                <div className="bg-white border border-slate-200 rounded-2xl p-6">
                  <h2 className="text-base font-bold text-slate-900 mb-1">Profile Photo</h2>
                  <p className="text-xs text-slate-500 mb-5">
                    Upload a JPG, PNG, WebP, or GIF image (up to 5 MB).
                  </p>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-5">
                    {photoURL ? (
                      <img
                        src={photoURL}
                        alt={displayName}
                        referrerPolicy="no-referrer"
                        className="w-20 h-20 rounded-2xl object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-20 h-20 rounded-2xl bg-blue-600 text-white flex items-center justify-center font-bold text-3xl uppercase shrink-0">
                        {displayName.charAt(0)}
                      </div>
                    )}

                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={uploadingPhoto}
                          className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white text-xs font-semibold rounded-xl transition cursor-pointer"
                        >
                          {uploadingPhoto ? (
                            <>
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              <span>Uploading ({uploadProgress}%)</span>
                            </>
                          ) : (
                            <>
                              <Camera className="w-3.5 h-3.5" />
                              <span>{photoURL ? 'Change Photo' : 'Upload Photo'}</span>
                            </>
                          )}
                        </button>

                        {photoURL && (
                          <button
                            type="button"
                            onClick={handleRemovePhoto}
                            disabled={savingProfile || uploadingPhoto}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-200 hover:bg-red-50 hover:border-red-200 hover:text-red-600 text-slate-700 text-xs font-semibold rounded-xl transition cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Remove</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Personal Information Form */}
                <form
                  onSubmit={handleSaveProfile}
                  className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5"
                >
                  <div>
                    <h2 className="text-base font-bold text-slate-900">Personal Details</h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Update your full name and phone number.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-700">
                        Full Name
                      </label>
                      <div className="relative">
                        <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          required
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-700">
                        Phone Number
                      </label>
                      <div className="relative">
                        <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="tel"
                          value={phoneNumber}
                          onChange={(e) => setPhoneNumber(e.target.value)}
                          placeholder="+251 911 234 567"
                          className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700">
                      Current Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="email"
                        readOnly
                        value={email}
                        className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-600 cursor-not-allowed"
                      />
                    </div>
                    <p className="text-2xs text-slate-500">
                      Email changes require password reauthentication and verification of the new address below.
                    </p>
                  </div>

                  <div className="pt-1">
                    <button
                      type="submit"
                      disabled={savingProfile}
                      className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white text-xs sm:text-sm font-semibold rounded-xl transition cursor-pointer"
                    >
                      {savingProfile ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : (
                        <Save className="w-4 h-4" />
                      )}
                      <span>{savingProfile ? 'Saving Changes...' : 'Save Profile Changes'}</span>
                    </button>
                  </div>
                </form>

                {/* Update Email Address Card (Reauthentication + Verification Required) */}
                <form
                  onSubmit={handleRequestEmailChange}
                  className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
                >
                  <div>
                    <h2 className="text-base font-bold text-slate-900">Change Email Address</h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Confirm your current password to send a verification link to your new email address.
                    </p>
                  </div>

                  {emailError && (
                    <div className="p-3 bg-red-50 border border-red-200 text-red-800 text-xs rounded-xl flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                      <span>{emailError}</span>
                    </div>
                  )}
                  {emailSuccess && (
                    <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-xl flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{emailSuccess}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-700">
                        New Email Address
                      </label>
                      <input
                        type="email"
                        required
                        value={newEmail}
                        onChange={(e) => setNewEmail(e.target.value)}
                        placeholder="new-address@domain.com"
                        className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-700">
                        Current Password
                      </label>
                      <input
                        type="password"
                        required
                        value={emailChangeCurrentPwd}
                        onChange={(e) => setEmailChangeCurrentPwd(e.target.value)}
                        placeholder="Confirm current password"
                        className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={changingEmail}
                    className="inline-flex items-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white text-xs font-semibold rounded-xl transition cursor-pointer"
                  >
                    {changingEmail ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Mail className="w-3.5 h-3.5" />
                    )}
                    <span>{changingEmail ? 'Sending Verification...' : 'Verify & Update Email'}</span>
                  </button>
                </form>
              </div>
            )}

            {/* ================================================================= */}
            {/* SECTION 3: ACCOUNT SETTINGS                                       */}
            {/* ================================================================= */}
            {activeSection === 'settings' && (
              <div className="space-y-6">

                {/* Change Password Card */}
                <form
                  onSubmit={handleChangePassword}
                  className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5"
                >
                  <div>
                    <h2 className="text-base font-bold text-slate-900">Change Password</h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Enter your current password and choose a strong new password.
                    </p>
                  </div>

                  {passwordError && (
                    <div className="p-3 bg-red-50 border border-red-200 text-red-800 text-xs rounded-xl flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                      <span>{passwordError}</span>
                    </div>
                  )}

                  {passwordSuccess && (
                    <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-xl flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{passwordSuccess}</span>
                    </div>
                  )}

                  <div className="space-y-4 max-w-lg">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-700">
                        Current Password
                      </label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type={showCurrentPwd ? 'text' : 'password'}
                          required
                          autoComplete="current-password"
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          placeholder="Enter current password"
                          className="w-full pl-10 pr-11 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                        />
                        <button
                          type="button"
                          onClick={() => setShowCurrentPwd(!showCurrentPwd)}
                          className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          {showCurrentPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-700">
                        New Password
                      </label>
                      <div className="relative">
                        <Key className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type={showNewPwd ? 'text' : 'password'}
                          required
                          minLength={8}
                          autoComplete="new-password"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="Create strong new password"
                          className="w-full pl-10 pr-11 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPwd(!showNewPwd)}
                          className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          {showNewPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>

                      {newPassword && (
                        <div className="grid grid-cols-2 gap-1 pt-1 text-2xs">
                          <span className={`flex items-center gap-1 ${newPwdValidation.checks.minLength ? 'text-emerald-600' : 'text-slate-400'}`}>
                            <Check className="w-3 h-3" /> 8+ characters
                          </span>
                          <span className={`flex items-center gap-1 ${newPwdValidation.checks.hasUppercase ? 'text-emerald-600' : 'text-slate-400'}`}>
                            <Check className="w-3 h-3" /> Uppercase letter
                          </span>
                          <span className={`flex items-center gap-1 ${newPwdValidation.checks.hasLowercase ? 'text-emerald-600' : 'text-slate-400'}`}>
                            <Check className="w-3 h-3" /> Lowercase letter
                          </span>
                          <span className={`flex items-center gap-1 ${newPwdValidation.checks.hasNumber ? 'text-emerald-600' : 'text-slate-400'}`}>
                            <Check className="w-3 h-3" /> Number (0-9)
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-700">
                        Confirm New Password
                      </label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={confirmNewPassword}
                        onChange={(e) => setConfirmNewPassword(e.target.value)}
                        placeholder="Re-enter new password"
                        className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="submit"
                      disabled={changingPassword}
                      className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white text-xs sm:text-sm font-semibold rounded-xl transition cursor-pointer"
                    >
                      {changingPassword ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : (
                        <Key className="w-4 h-4" />
                      )}
                      <span>{changingPassword ? 'Updating Password...' : 'Update Password'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleSendPasswordReset}
                      disabled={resetLoading}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-xl transition cursor-pointer"
                    >
                      <span>{resetLoading ? 'Sending Email...' : 'Send Reset Email Instead'}</span>
                    </button>
                  </div>

                  {resetMessage && (
                    <p className="text-xs text-emerald-700 font-medium">{resetMessage}</p>
                  )}
                </form>

                {/* Quick Links to Profile & Photo Management + Secure Sign Out */}
                <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Profile &amp; Photo Settings</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Update your full name, phone number, email address, or profile photo.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveSection('profile')}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-xl transition cursor-pointer whitespace-nowrap"
                  >
                    Manage Profile &amp; Photo
                  </button>
                </div>

                <div className="bg-white border border-red-200 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Session Sign Out</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Securely sign out of your TesfayeTech session on this browser.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onLogout}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-xl transition cursor-pointer whitespace-nowrap"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out Securely</span>
                  </button>
                </div>
              </div>
            )}

          </div>
        </div>
      </div>

      {/* Printable Order Receipt Modal */}
      {receiptOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs overflow-y-auto print:bg-white print:p-0">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-xl w-full shadow-2xl p-6 sm:p-8 space-y-6 my-8 print:shadow-none print:border-0">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-blue-600">Official Order Receipt</p>
                <h2 className="text-xl font-extrabold text-slate-900 mt-0.5">TesfayeTech</h2>
                <p className="text-xs text-slate-500">tesfayeteklu.com · contactesfaye@gmail.com</p>
              </div>
              <button
                type="button"
                onClick={() => setReceiptOrder(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer print:hidden"
                aria-label="Close receipt"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs">
              <div>
                <span className="text-slate-500 block">Billed To</span>
                <span className="font-bold text-slate-900 block">{receiptOrder.customerName}</span>
                <span className="text-slate-600">{receiptOrder.customerEmail}</span>
              </div>
              <div className="text-right">
                <span className="text-slate-500 block">Order Reference</span>
                <span className="font-mono font-bold text-slate-900 block">{receiptOrder.orderId}</span>
                <span className="text-slate-600">{formatDateTime(receiptOrder.purchasedAt)}</span>
              </div>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Item</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Qty</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(receiptOrder.items || []).map((item) => (
                    <tr key={item.productId}>
                      <td className="py-2.5 px-3 font-semibold text-slate-900">{item.productName}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{item.quantity}</td>
                      <td className="py-2.5 px-3 text-right font-semibold tabular-nums">
                        {new Intl.NumberFormat('en-US', {
                          style: 'currency',
                          currency: receiptOrder.currency || 'USD',
                        }).format(item.lineTotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-200 text-sm">
              <div className="text-xs text-slate-500 space-y-0.5">
                <div>Payment Method: PayPal ({receiptOrder.paymentStatus})</div>
                {receiptOrder.paypalCaptureId && (
                  <div className="font-mono text-2xs">PayPal Capture ID: {receiptOrder.paypalCaptureId}</div>
                )}
              </div>
              <div className="text-right">
                <span className="text-xs text-slate-500 block">Total Amount</span>
                <span className="text-xl font-extrabold text-slate-900 tabular-nums">
                  {new Intl.NumberFormat('en-US', {
                    style: 'currency',
                    currency: receiptOrder.currency || 'USD',
                  }).format(receiptOrder.totalAmount)}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 print:hidden">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Receipt</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Project Request Detail Modal */}
      {selectedProjectRequest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full shadow-2xl overflow-hidden my-8">
            <div className="bg-slate-900 text-white px-6 py-4 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-2xs text-slate-300">
                    {selectedProjectRequest.requestId}
                  </span>
                  <span
                    className={`px-2 py-0.5 text-2xs font-bold border rounded-md ${getProjectStatusColor(
                      selectedProjectRequest.status
                    )}`}
                  >
                    {selectedProjectRequest.status}
                  </span>
                </div>
                <h2 className="text-lg font-bold mt-1 truncate">
                  {selectedProjectRequest.projectTitle}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProjectRequest(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
                aria-label="Close project details"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                  <span className="text-slate-500 block text-2xs">Service Category</span>
                  <span className="font-bold text-slate-900 mt-0.5 block">
                    {selectedProjectRequest.serviceCategory}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                  <span className="text-slate-500 block text-2xs">Expected Budget</span>
                  <span className="font-bold text-slate-900 mt-0.5 block">
                    {selectedProjectRequest.budget}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                  <span className="text-slate-500 block text-2xs">Submitted On</span>
                  <span className="font-bold text-slate-900 mt-0.5 block tabular-nums">
                    {formatDate(selectedProjectRequest.submittedAt)}
                  </span>
                </div>
              </div>

              {(selectedProjectRequest.preferredStartDate || selectedProjectRequest.expectedCompletionDate) && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                    <span className="text-slate-500 block text-2xs">Preferred Start Date</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {selectedProjectRequest.preferredStartDate
                        ? formatDate(selectedProjectRequest.preferredStartDate)
                        : 'Flexible'}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                    <span className="text-slate-500 block text-2xs">Expected Completion Date</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {selectedProjectRequest.expectedCompletionDate
                        ? formatDate(selectedProjectRequest.expectedCompletionDate)
                        : 'Flexible'}
                    </span>
                  </div>
                </div>
              )}

              <div>
                <span className="text-2xs font-bold uppercase tracking-wider text-slate-400 block mb-1">
                  Project Description
                </span>
                <p className="text-slate-700 leading-relaxed bg-slate-50 p-3.5 rounded-xl border border-slate-200/70 whitespace-pre-wrap">
                  {selectedProjectRequest.projectDescription}
                </p>
              </div>

              {selectedProjectRequest.additionalRequirements && (
                <div>
                  <span className="text-2xs font-bold uppercase tracking-wider text-slate-400 block mb-1">
                    Additional Requirements
                  </span>
                  <p className="text-slate-700 leading-relaxed bg-slate-50 p-3.5 rounded-xl border border-slate-200/70 whitespace-pre-wrap">
                    {selectedProjectRequest.additionalRequirements}
                  </p>
                </div>
              )}

              {selectedProjectRequest.attachmentUrl && (
                <div>
                  <span className="text-2xs font-bold uppercase tracking-wider text-slate-400 block mb-1">
                    Attached Specification
                  </span>
                  <a
                    href={selectedProjectRequest.attachmentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    download={selectedProjectRequest.attachmentName || 'attachment'}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold transition-colors"
                  >
                    <Download className="w-3.5 h-3.5 text-blue-600" />
                    <span>{selectedProjectRequest.attachmentName || 'Download Attachment'}</span>
                  </a>
                </div>
              )}

              {selectedProjectRequest.adminResponse && (
                <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-2xs font-bold uppercase tracking-wider text-blue-700 flex items-center gap-1.5">
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Administrator Response</span>
                    </span>
                    {selectedProjectRequest.reviewedAt && (
                      <span className="text-2xs text-blue-600 tabular-nums">
                        {formatDateTime(selectedProjectRequest.reviewedAt)}
                      </span>
                    )}
                  </div>
                  <p className="text-slate-800 leading-relaxed whitespace-pre-wrap">
                    {selectedProjectRequest.adminResponse}
                  </p>
                </div>
              )}

              {selectedProjectRequest.adminComments && selectedProjectRequest.adminComments.length > 0 && (
                <div className="space-y-2">
                  <span className="text-2xs font-bold uppercase tracking-wider text-slate-400 block">
                    Progress Updates &amp; Comments
                  </span>
                  <div className="space-y-2">
                    {selectedProjectRequest.adminComments.map((cmt) => (
                      <div
                        key={cmt.id}
                        className="p-3 rounded-xl bg-slate-50 border border-slate-200/70"
                      >
                        <div className="flex items-center justify-between text-2xs text-slate-500 mb-0.5">
                          <span className="font-semibold text-slate-800">{cmt.author}</span>
                          <span className="tabular-nums">{formatDateTime(cmt.date)}</span>
                        </div>
                        <p className="text-slate-700">{cmt.text}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end">
              <button
                type="button"
                onClick={() => setSelectedProjectRequest(null)}
                className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

