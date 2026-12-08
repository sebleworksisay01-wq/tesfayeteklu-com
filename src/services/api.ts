/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * Unified API & Firebase Integration Layer for TesfayeTech
 * Combines Cloud Firestore, Firebase Storage, and Firebase Auth with local fallback.
 */

import {
  Project,
  Inquiry,
  SiteSettings,
  AdminUser,
  DigitalProduct,
  CartItem,
  OrderItem,
  Order,
  PaymentRecord,
  PaymentLog,
  DownloadRecord,
  PayPalPublicConfig,
  PayPalAdminConfig,
} from '../types';
import { CmsConfig, CustomPage } from '../types/cms';
import {
  getFirestoreProjects,
  createFirestoreProject,
  updateFirestoreProject,
  deleteFirestoreProject,
  getFirestoreSiteSettings,
  updateFirestoreSiteSettings,
  submitFirestoreInquiry,
  getFirestoreInquiries,
  updateFirestoreInquiry,
  deleteFirestoreInquiry,
  seedFirestoreInitialData,
  subscribeToFirestoreProjects,
  getFirestoreUsers,
  updateFirestoreUser,
  getFirestoreMediaItems,
  saveFirestoreMediaItem,
  deleteFirestoreMediaItem,
  restoreContentRevision,
  getFirestoreDigitalProducts,
  saveFirestoreDigitalProduct,
  deleteFirestoreDigitalProduct,
  syncFirestorePayPalPublicConfig,
  createFirestoreProjectRequest,
  getCustomerProjectRequests,
  getAllProjectRequestsAdmin,
  updateProjectRequestAdmin,
  deleteProjectRequestAdmin,
} from './firestoreService';
import {
  loginWithFirebase,
  setupInitialAdminAccount,
  sendAdminPasswordReset,
  sendUserPasswordReset,
  resendVerificationEmail,
  checkVerificationAndSignIn,
  logoutFromFirebase,
  subscribeToAuthState,
  mapFirebaseUserToAdmin,
  registerUserWithFirebase,
  handleEmailVerificationCode,
  getUserProfile,
  updateUserProfile,
  updateOwnProfile,
  changeOwnPassword,
  requestOwnEmailChange,
  getUserActivities,
  logUserActivity,
  validateStrongPassword,
  UnverifiedEmailError,
  AUTHORIZED_ADMIN_EMAIL,
  isAuthorizedAdminEmail,
} from './firebaseAuth';
import { auth } from '../lib/firebase';
import {
  uploadFileToStorage,
  uploadProfilePhoto,
  uploadProductCoverImage,
  uploadPrivateDigitalProductToStorage,
  validateDigitalProductFile,
  uploadProjectAttachment,
  validateProjectAttachmentFile,
  replaceStorageImage,
  deleteFileFromStorage,
  validateStorageFile,
  StorageUploadResult,
} from './firebaseStorage';
import { testConnection } from '../lib/firebase';

// Re-export services for direct component consumption
export {
  getFirestoreProjects,
  createFirestoreProject,
  updateFirestoreProject,
  deleteFirestoreProject,
  getFirestoreSiteSettings,
  updateFirestoreSiteSettings,
  submitFirestoreInquiry,
  getFirestoreInquiries,
  updateFirestoreInquiry,
  deleteFirestoreInquiry,
  seedFirestoreInitialData,
  subscribeToFirestoreProjects,
  getFirestoreUsers,
  updateFirestoreUser,
  getFirestoreMediaItems,
  saveFirestoreMediaItem,
  deleteFirestoreMediaItem,
  restoreContentRevision,
  createFirestoreProjectRequest,
  getCustomerProjectRequests,
  getAllProjectRequestsAdmin,
  updateProjectRequestAdmin,
  deleteProjectRequestAdmin,
  loginWithFirebase,
  setupInitialAdminAccount,
  sendAdminPasswordReset,
  sendUserPasswordReset,
  resendVerificationEmail,
  checkVerificationAndSignIn,
  logoutFromFirebase,
  subscribeToAuthState,
  mapFirebaseUserToAdmin,
  registerUserWithFirebase,
  handleEmailVerificationCode,
  getUserProfile,
  updateUserProfile,
  updateOwnProfile,
  changeOwnPassword,
  requestOwnEmailChange,
  getUserActivities,
  logUserActivity,
  validateStrongPassword,
  UnverifiedEmailError,
  AUTHORIZED_ADMIN_EMAIL,
  isAuthorizedAdminEmail,
  uploadFileToStorage,
  uploadProfilePhoto,
  uploadProductCoverImage,
  uploadPrivateDigitalProductToStorage,
  validateDigitalProductFile,
  uploadProjectAttachment,
  validateProjectAttachmentFile,
  replaceStorageImage,
  deleteFileFromStorage,
  validateStorageFile,
  testConnection,
};
export type { StorageUploadResult };

let adminToken: string | null = 
  typeof window !== 'undefined' 
    ? (localStorage.getItem('tesfaye_admin_token') || sessionStorage.getItem('tesfaye_admin_token'))
    : null;

export const setAuthToken = (token: string | null, rememberMe: boolean = true) => {
  adminToken = token;
  if (typeof window === 'undefined') return;
  if (token) {
    if (rememberMe) {
      localStorage.setItem('tesfaye_admin_token', token);
      sessionStorage.removeItem('tesfaye_admin_token');
    } else {
      sessionStorage.setItem('tesfaye_admin_token', token);
      localStorage.removeItem('tesfaye_admin_token');
    }
  } else {
    localStorage.removeItem('tesfaye_admin_token');
    sessionStorage.removeItem('tesfaye_admin_token');
  }
};

export const getAuthToken = () => {
  if (!adminToken && typeof window !== 'undefined') {
    adminToken = localStorage.getItem('tesfaye_admin_token') || sessionStorage.getItem('tesfaye_admin_token');
  }
  return adminToken;
};

const getHeaders = (isAuthRequired = false) => {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (isAuthRequired && token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
};

// ----------------------------------------------------
// CMS Configuration API (Firestore with Fallback)
// ----------------------------------------------------
export async function fetchCmsConfig(): Promise<CmsConfig> {
  try {
    return await getFirestoreSiteSettings();
  } catch (err) {
    console.warn('Falling back to local CMS API:', err);
    const res = await fetch('/api/cms/config');
    if (!res.ok) throw new Error('Failed to fetch CMS configuration');
    return res.json();
  }
}

export async function updateCmsConfig(config: Partial<CmsConfig>): Promise<{ success: boolean; cms: CmsConfig }> {
  try {
    const updated = await updateFirestoreSiteSettings(config);
    // Also sync to local backend for redundancy
    fetch('/api/cms/config', {
      method: 'PUT',
      headers: getHeaders(true),
      body: JSON.stringify(config),
    }).catch(() => {});
    return { success: true, cms: updated };
  } catch (err) {
    console.warn('Firestore CMS update fallback to local server:', err);
    const res = await fetch('/api/cms/config', {
      method: 'PUT',
      headers: getHeaders(true),
      body: JSON.stringify(config),
    });
    if (!res.ok) {
      const errorJson = await res.json().catch(() => ({ error: 'Failed to update CMS configuration' }));
      throw new Error(errorJson.error || 'Failed to update CMS configuration');
    }
    return res.json();
  }
}

export async function fetchCustomPages(): Promise<CustomPage[]> {
  try {
    const config = await getFirestoreSiteSettings();
    return config.customPages || [];
  } catch {
    const res = await fetch('/api/cms/pages', {
      headers: getHeaders(false),
    });
    if (!res.ok) throw new Error('Failed to fetch custom pages');
    return res.json();
  }
}

export async function createCustomPage(pageData: Partial<CustomPage>): Promise<CustomPage> {
  const res = await fetch('/api/cms/pages', {
    method: 'POST',
    headers: getHeaders(true),
    body: JSON.stringify(pageData),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to create custom page' }));
    throw new Error(err.error || 'Failed to create custom page');
  }
  return res.json();
}

export async function updateCustomPage(id: string, pageData: Partial<CustomPage>): Promise<CustomPage> {
  const res = await fetch(`/api/cms/pages/${id}`, {
    method: 'PUT',
    headers: getHeaders(true),
    body: JSON.stringify(pageData),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to update custom page' }));
    throw new Error(err.error || 'Failed to update custom page');
  }
  return res.json();
}

export async function deleteCustomPage(id: string): Promise<void> {
  const res = await fetch(`/api/cms/pages/${id}`, {
    method: 'DELETE',
    headers: getHeaders(true),
  });
  if (!res.ok) throw new Error('Failed to delete custom page');
}

// ----------------------------------------------------
// Projects & Demos API (Firestore with Fallback)
// ----------------------------------------------------
export async function fetchProjects(params?: {
  solutionType?: string;
  industry?: string;
  status?: string;
  search?: string;
  featured?: boolean;
  includeDrafts?: boolean;
}): Promise<Project[]> {
  try {
    const firestoreProjects = await getFirestoreProjects(params);
    if (params?.search) {
      const q = params.search.toLowerCase().trim();
      return firestoreProjects.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.shortDescription.toLowerCase().includes(q) ||
          p.keyFeatures?.some((f) => f.toLowerCase().includes(q)) ||
          p.technologies?.some((t) => t.toLowerCase().includes(q)) ||
          p.industries?.some((ind) => ind.toLowerCase().includes(q)) ||
          p.subCategory?.toLowerCase().includes(q)
      );
    }
    return firestoreProjects;
  } catch (err) {
    console.warn('Falling back to local API for projects:', err);
    const query = new URLSearchParams();
    if (params?.solutionType && params.solutionType !== 'All') query.set('solutionType', params.solutionType);
    if (params?.industry && params.industry !== 'All') query.set('industry', params.industry);
    if (params?.status && params.status !== 'All') query.set('status', params.status);
    if (params?.search) query.set('search', params.search);
    if (params?.featured) query.set('featured', 'true');
    if (params?.includeDrafts) query.set('includeDrafts', 'true');

    const res = await fetch(`/api/projects?${query.toString()}`, {
      headers: getHeaders(Boolean(params?.includeDrafts)),
    });
    if (!res.ok) throw new Error('Failed to fetch projects');
    const data = await res.json();
    return data.projects || [];
  }
}

export async function fetchProjectById(idOrSlug: string): Promise<Project> {
  const projs = await fetchProjects({ includeDrafts: true });
  const found = projs.find((p) => p.id === idOrSlug || p.slug === idOrSlug);
  if (found) return found;

  const res = await fetch(`/api/projects/${encodeURIComponent(idOrSlug)}`);
  if (!res.ok) throw new Error('Project not found');
  return res.json();
}

export async function createProject(projectData: Partial<Project>): Promise<Project> {
  try {
    const created = await createFirestoreProject(projectData);
    // Sync local server backup
    fetch('/api/projects', {
      method: 'POST',
      headers: getHeaders(true),
      body: JSON.stringify(created),
    }).catch(() => {});
    return created;
  } catch (err) {
    console.warn('Firestore createProject fallback:', err);
    const res = await fetch('/api/projects', {
      method: 'POST',
      headers: getHeaders(true),
      body: JSON.stringify(projectData),
    });
    if (!res.ok) {
      const errorJson = await res.json().catch(() => ({ error: 'Failed to create project' }));
      throw new Error(errorJson.error || 'Failed to create project');
    }
    return res.json();
  }
}

export async function updateProject(id: string, projectData: Partial<Project>): Promise<Project> {
  try {
    const updated = await updateFirestoreProject(id, projectData);
    // Sync local server backup
    fetch(`/api/projects/${id}`, {
      method: 'PUT',
      headers: getHeaders(true),
      body: JSON.stringify(updated),
    }).catch(() => {});
    return updated;
  } catch (err) {
    console.warn('Firestore updateProject fallback:', err);
    const res = await fetch(`/api/projects/${id}`, {
      method: 'PUT',
      headers: getHeaders(true),
      body: JSON.stringify(projectData),
    });
    if (!res.ok) {
      const errorJson = await res.json().catch(() => ({ error: 'Failed to update project' }));
      throw new Error(errorJson.error || 'Failed to update project');
    }
    return res.json();
  }
}

export async function deleteProject(id: string): Promise<void> {
  try {
    await deleteFirestoreProject(id);
    fetch(`/api/projects/${id}`, {
      method: 'DELETE',
      headers: getHeaders(true),
    }).catch(() => {});
  } catch (err) {
    console.warn('Firestore deleteProject fallback:', err);
    const res = await fetch(`/api/projects/${id}`, {
      method: 'DELETE',
      headers: getHeaders(true),
    });
    if (!res.ok) throw new Error('Failed to delete project');
  }
}

// ----------------------------------------------------
// Inquiries & Contact Forms API (DirectAdmin SMTP + Firestore)
// ----------------------------------------------------
export interface ContactMessagePayload {
  fullName: string;
  email: string;
  phone?: string;
  subject: string;
  message: string;
  honeypot?: string;
}

export async function submitContactMessage(payload: ContactMessagePayload): Promise<{ success: boolean; message: string }> {
  const res = await fetch('/api/contact', {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to send message. Please try again or email admin@tesfayeteklu.com.');
  }
  return data;
}

export async function submitInquiry(inquiryData: Record<string, unknown>): Promise<{ success: boolean; message: string; inquiryId?: string }> {
  // Clean undefined properties before sending
  const cleanData: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(inquiryData)) {
    if (value !== undefined) {
      cleanData[key] = value;
    }
  }

  // 1. Post to /api/project-inquiry to trigger DirectAdmin SMTP notification to admin@tesfayeteklu.com
  try {
    const res = await fetch('/api/project-inquiry', {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(cleanData),
    });
    const serverResult = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(serverResult.error || 'Failed to submit inquiry');
    }

    // Mirror to Firestore with identical ID for consistent CRM tracking
    try {
      await submitFirestoreInquiry(cleanData, serverResult.inquiryId);
    } catch (fsErr) {
      console.warn('Firestore mirror inquiry notice:', fsErr);
    }

    return serverResult;
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : String(err);
    console.warn('Direct server project-inquiry failed, attempting Firestore fallback:', errMsg);
    try {
      const fsRes = await submitFirestoreInquiry(cleanData);
      return {
        success: true,
        message: 'Your project inquiry has been recorded. Our solutions team will review and contact you shortly.',
        inquiryId: fsRes.inquiryId,
      };
    } catch {
      throw new Error(errMsg || 'Failed to submit project inquiry');
    }
  }
}

export async function fetchInquiries(): Promise<Inquiry[]> {
  let fsInquiries: Inquiry[] = [];
  let fsSucceeded = false;

  try {
    fsInquiries = await getFirestoreInquiries();
    fsSucceeded = true;
  } catch {
    fsSucceeded = false;
  }

  try {
    const res = await fetch('/api/inquiries', {
      headers: getHeaders(true),
    });
    if (res.ok) {
      const apiInquiries: Inquiry[] = await res.json();
      if (!fsSucceeded) return apiInquiries;
      // Merge Express-only records (such as /api/contact messages) without duplicating Firestore IDs
      const seenIds = new Set(fsInquiries.map((i) => i.id));
      const merged = [...fsInquiries];
      for (const item of apiInquiries) {
        if (!seenIds.has(item.id)) {
          seenIds.add(item.id);
          merged.push(item);
        }
      }
      return merged.sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    }
  } catch {
    // Ignore local Express fallback errors when Firestore succeeded
  }

  if (fsSucceeded) return fsInquiries;
  throw new Error('Failed to fetch inquiries');
}

export async function updateInquiry(
  id: string,
  payload: { status?: string; noteText?: string; noteAuthor?: string },
  fallbackInquiry?: Inquiry
): Promise<Inquiry> {
  try {
    const updated = await updateFirestoreInquiry(id, payload, fallbackInquiry);
    fetch(`/api/inquiries/${id}`, {
      method: 'PATCH',
      headers: getHeaders(true),
      body: JSON.stringify(payload),
    }).catch(() => {});
    return updated;
  } catch (fsErr) {
    const res = await fetch(`/api/inquiries/${id}`, {
      method: 'PATCH',
      headers: getHeaders(true),
      body: JSON.stringify(payload),
    });
    if (res.ok) return res.json();
    throw new Error(fsErr instanceof Error ? fsErr.message : 'Failed to update inquiry');
  }
}

export async function deleteInquiry(id: string): Promise<void> {
  try {
    await deleteFirestoreInquiry(id);
    fetch(`/api/inquiries/${id}`, {
      method: 'DELETE',
      headers: getHeaders(true),
    }).catch(() => {});
  } catch {
    const res = await fetch(`/api/inquiries/${id}`, {
      method: 'DELETE',
      headers: getHeaders(true),
    });
    if (!res.ok) throw new Error('Failed to delete inquiry');
  }
}

// ----------------------------------------------------
// Admin Authentication API (Firebase Auth + Fallback)
// ----------------------------------------------------
export async function loginAdmin(
  password: string, 
  email?: string, 
  rememberMe: boolean = true
): Promise<{ success: boolean; token: string; user: AdminUser }> {
  const targetEmail = (email || AUTHORIZED_ADMIN_EMAIL).trim();

  // 1. Primary: Attempt Firebase Authentication
  try {
    const fbRes = await loginWithFirebase(targetEmail, password);
    const token = await fbRes.user.getIdToken();
    setAuthToken(token, rememberMe);
    return {
      success: true,
      token,
      user: fbRes.adminUser || {
        id: fbRes.user.uid,
        email: fbRes.user.email || targetEmail,
        name: fbRes.profile?.fullName || 'User',
        role: (fbRes.isAdmin ? 'super_admin' : 'project_manager') as AdminUser['role'],
      },
    };
  } catch (fbErr: unknown) {
    const fbMessage = fbErr instanceof Error ? fbErr.message : String(fbErr);
    // If the error indicates email verification is required or account is disabled, do not mask it
    if (fbMessage.includes('verification required') || fbMessage.includes('disabled')) {
      throw new Error(fbMessage);
    }

    // 2. Fallback: Authenticate against local server endpoint
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ password, email: targetEmail }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Invalid email or password');
      }
      setAuthToken(data.token, rememberMe);
      return data;
    } catch {
      throw new Error(fbMessage || 'Invalid email or password');
    }
  }
}

export async function requestPasswordReset(email: string): Promise<{
  success: boolean;
  message: string;
  devHint?: { resetCode: string; resetToken: string };
}> {
  // First attempt Firebase Auth password reset email
  try {
    await sendAdminPasswordReset(email);
  } catch (err) {
    console.warn('Notice from Firebase password reset:', err);
  }

  // Also trigger local server reset for dev testing convenience
  const res = await fetch('/api/auth/forgot-password', {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ email }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to process password reset request');
  }
  return data;
}

export async function resetPasswordWithCode(
  email: string,
  resetCode: string,
  newPassword: string
): Promise<{ success: boolean; message: string }> {
  const res = await fetch('/api/auth/reset-password', {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ email, resetCode, newPassword }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to reset password');
  }
  return data;
}

export async function verifyAdmin(): Promise<{ authenticated: boolean; user?: AdminUser }> {
  // 1. Direct Firebase Auth inspection
  const currentFbUser = auth.currentUser;
  if (currentFbUser && isAuthorizedAdminEmail(currentFbUser.email)) {
    return {
      authenticated: true,
      user: mapFirebaseUserToAdmin(currentFbUser) || {
        id: currentFbUser.uid,
        email: currentFbUser.email!,
        name: currentFbUser.displayName || 'Tesfaye Teklu',
        role: 'super_admin',
      },
    };
  }

  const token = getAuthToken();
  if (!token) return { authenticated: false };

  // 2. Check backend session if running full-stack
  try {
    const res = await fetch('/api/auth/verify', {
      headers: getHeaders(true),
    });
    if (res.ok) {
      return res.json();
    }
  } catch {
    // Server offline or static deployment (e.g. DirectAdmin public_html)
  }

  // 3. Fallback: valid token stored from recent authenticated login
  return {
    authenticated: true,
    user: {
      id: currentFbUser?.uid || 'admin-primary',
      email: AUTHORIZED_ADMIN_EMAIL,
      name: 'Tesfaye Teklu',
      role: 'super_admin',
    },
  };
}

export async function logoutAdmin(): Promise<void> {
  try {
    await logoutFromFirebase();
  } catch {
    // Ignore
  }
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: getHeaders(true),
    });
  } finally {
    setAuthToken(null);
  }
}

export async function changeAdminPassword(currentPassword: string, newPassword: string): Promise<void> {
  const res = await fetch('/api/auth/change-password', {
    method: 'POST',
    headers: getHeaders(true),
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({ error: 'Failed to update password' }));
    throw new Error(data.error || 'Failed to update password');
  }
}

// ----------------------------------------------------
// System Backup & Reset API
// ----------------------------------------------------
export async function downloadBackup(): Promise<void> {
  const res = await fetch('/api/system/backup', {
    headers: getHeaders(true),
  });
  if (!res.ok) throw new Error('Failed to generate backup');
  const blob = await res.blob();
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `tesfayetech-backup-${Date.now()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export async function restoreBackup(backupData: any): Promise<void> {
  const res = await fetch('/api/system/restore', {
    method: 'POST',
    headers: getHeaders(true),
    body: JSON.stringify({ backupData }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to restore backup' }));
    throw new Error(err.error || 'Failed to restore backup');
  }
}

export async function resetSystemToDefaults(): Promise<void> {
  const res = await fetch('/api/system/reset', {
    method: 'POST',
    headers: getHeaders(true),
  });
  if (!res.ok) throw new Error('Failed to reset system');
}

// ----------------------------------------------------
// Digital Products, PayPal Checkout, Orders & Private Downloads
// ----------------------------------------------------
async function getFreshBearerHeaders(): Promise<Record<string, string>> {
  let token = '';
  if (auth.currentUser) {
    try {
      token = await auth.currentUser.getIdToken();
    } catch {
      token = getAuthToken() || '';
    }
  } else {
    token = getAuthToken() || '';
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

export async function fetchPublicProducts(params?: { search?: string; category?: string }): Promise<DigitalProduct[]> {
  try {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.category && params.category !== 'All') qs.set('category', params.category);
    const res = await fetch(`/api/products?${qs.toString()}`);
    if (res.ok) {
      const serverProducts = (await res.json()) as DigitalProduct[];
      if (serverProducts.length > 0) return serverProducts;
    }
  } catch {
    // Fallback to Firestore if backend offline
  }

  let fsProducts = await getFirestoreDigitalProducts(false);
  if (params?.category && params.category !== 'All') {
    fsProducts = fsProducts.filter((p) => p.category === params.category);
  }
  if (params?.search) {
    const q = params.search.toLowerCase().trim();
    fsProducts = fsProducts.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.shortDescription.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q)
    );
  }
  return fsProducts;
}

export async function fetchPublicProductByIdOrSlug(idOrSlug: string): Promise<DigitalProduct> {
  const res = await fetch(`/api/products/${encodeURIComponent(idOrSlug)}`);
  if (res.ok) {
    return res.json();
  }
  const all = await getFirestoreDigitalProducts(false);
  const found = all.find((p) => p.productId === idOrSlug || p.slug === idOrSlug || p.id === idOrSlug);
  if (!found) throw new Error('Digital product not found');
  return found;
}

export async function fetchAdminProducts(): Promise<DigitalProduct[]> {
  const headers = await getFreshBearerHeaders();
  const res = await fetch('/api/admin/products', { headers });
  if (res.ok) {
    return res.json();
  }
  return getFirestoreDigitalProducts(true);
}

export async function saveAdminProduct(productData: Partial<DigitalProduct>): Promise<DigitalProduct> {
  const headers = await getFreshBearerHeaders();
  const res = await fetch('/api/admin/products', {
    method: 'POST',
    headers,
    body: JSON.stringify(productData),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to save product.');
  }
  // Mirror metadata to Firestore
  await saveFirestoreDigitalProduct(data as DigitalProduct).catch(() => {});
  return data as DigitalProduct;
}

export async function toggleProductBuyButton(productId: string, isBuyEnabled: boolean): Promise<DigitalProduct> {
  const headers = await getFreshBearerHeaders();
  const res = await fetch(`/api/admin/products/${encodeURIComponent(productId)}/buy-toggle`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ isBuyEnabled }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to toggle Buy button.');
  }
  await saveFirestoreDigitalProduct(data as DigitalProduct).catch(() => {});
  return data as DigitalProduct;
}

export async function archiveAdminProduct(productId: string, isActive: boolean): Promise<DigitalProduct> {
  const headers = await getFreshBearerHeaders();
  const res = await fetch(`/api/admin/products/${encodeURIComponent(productId)}/archive`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ isActive }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to update product archive status.');
  }
  await saveFirestoreDigitalProduct(data as DigitalProduct).catch(() => {});
  return data as DigitalProduct;
}

export async function deleteAdminProduct(productId: string): Promise<void> {
  const headers = await getFreshBearerHeaders();
  const res = await fetch(`/api/admin/products/${encodeURIComponent(productId)}`, {
    method: 'DELETE',
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to delete product.');
  }
  await deleteFirestoreDigitalProduct(productId).catch(() => {});
}

export async function uploadAdminProductPrivateFile(
  productId: string,
  file: File
): Promise<{ filePath: string; fileName: string; fileSize: number; fileType: string }> {
  const validation = validateDigitalProductFile(file);
  if (!validation.valid) {
    throw new Error(validation.error || 'Invalid digital product file.');
  }

  const base64Data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });

  const headers = await getFreshBearerHeaders();
  const res = await fetch(`/api/admin/products/${encodeURIComponent(productId)}/upload-file`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      fileName: file.name,
      contentType: file.type || 'application/octet-stream',
      base64Data,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to upload private product file.');
  }

  // Secondary private backup to Firebase Storage (/digital-products/, no public URL exposed)
  uploadPrivateDigitalProductToStorage(file, productId).catch(() => {});

  return data as { filePath: string; fileName: string; fileSize: number; fileType: string };
}

export async function fetchPayPalPublicConfig(): Promise<PayPalPublicConfig> {
  const res = await fetch('/api/paypal/public-config');
  if (!res.ok) {
    throw new Error('Failed to load PayPal configuration.');
  }
  return res.json();
}

export async function fetchOrderQuote(
  items: CartItem[]
): Promise<{ items: OrderItem[]; totalAmount: number; currency: string }> {
  const headers = await getFreshBearerHeaders();
  const res = await fetch('/api/orders/quote', {
    method: 'POST',
    headers,
    body: JSON.stringify({ items }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Unable to verify product pricing.');
  }
  return data;
}

export async function createPayPalCheckoutOrder(payload: {
  items: CartItem[];
  customerName?: string;
  idempotencyKey?: string;
}): Promise<{
  orderId: string;
  paypalOrderId: string;
  totalAmount: number;
  currency: string;
  items: OrderItem[];
}> {
  const headers = await getFreshBearerHeaders();
  if (payload.idempotencyKey) {
    headers['x-idempotency-key'] = payload.idempotencyKey;
  }
  const res = await fetch('/api/paypal/create-order', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to initiate PayPal checkout.');
  }
  return data;
}

export async function capturePayPalCheckoutOrder(payload: {
  paypalOrderId: string;
  orderId?: string;
}): Promise<{ success: boolean; order: Order; alreadyCaptured?: boolean }> {
  const headers = await getFreshBearerHeaders();
  const res = await fetch('/api/paypal/capture-order', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to confirm PayPal payment.');
  }
  return data;
}

export async function cancelPayPalCheckoutOrder(payload: {
  paypalOrderId?: string;
  orderId?: string;
}): Promise<void> {
  const headers = await getFreshBearerHeaders();
  await fetch('/api/paypal/cancel-order', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  }).catch(() => {});
}

export async function fetchMyOrdersAndDownloads(): Promise<{
  orders: Order[];
  downloads: DownloadRecord[];
}> {
  const headers = await getFreshBearerHeaders();
  const res = await fetch('/api/orders/my', { headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to load your purchases.');
  }
  return data;
}

export async function authorizeProductDownload(
  orderId: string,
  productId: string
): Promise<{ downloadUrl: string; fileName: string; expiresAt: string }> {
  const headers = await getFreshBearerHeaders();
  const res = await fetch('/api/downloads/authorize', {
    method: 'POST',
    headers,
    body: JSON.stringify({ orderId, productId }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Download authorization denied.');
  }
  return data;
}

export async function fetchAdminOrdersAndPayments(): Promise<{
  orders: Order[];
  payments: PaymentRecord[];
  downloads: DownloadRecord[];
}> {
  const headers = await getFreshBearerHeaders();
  const res = await fetch('/api/admin/orders', { headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to load orders and payment records.');
  }
  return data;
}

export async function fetchAdminPaymentLogs(): Promise<PaymentLog[]> {
  const headers = await getFreshBearerHeaders();
  const res = await fetch('/api/admin/payment-logs', { headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to load payment audit logs.');
  }
  return data;
}

export async function issueAdminOrderRefund(
  orderId: string,
  note?: string
): Promise<{ success: boolean; order: Order }> {
  const headers = await getFreshBearerHeaders();
  const res = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}/refund`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ note }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to issue refund.');
  }
  return data;
}

export async function fetchAdminPayPalConfig(): Promise<PayPalAdminConfig> {
  const headers = await getFreshBearerHeaders();
  const res = await fetch('/api/admin/paypal-config', { headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to load PayPal administrator settings.');
  }
  return data;
}

export async function updateAdminPayPalConfig(
  payload: Partial<PayPalAdminConfig> & { clientSecret?: string }
): Promise<PayPalAdminConfig> {
  const headers = await getFreshBearerHeaders();
  const res = await fetch('/api/admin/paypal-config', {
    method: 'PUT',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to save PayPal settings.');
  }
  await syncFirestorePayPalPublicConfig({
    enabled: data.enabled,
    mode: data.mode,
    clientId: data.clientId,
    merchantEmail: data.merchantEmail,
    defaultCurrency: data.defaultCurrency,
    configured: data.configured,
  }).catch(() => {});
  return data;
}

export async function testAdminPayPalConnection(): Promise<{
  success: boolean;
  mode: string;
  verifiedAt: string;
  message: string;
}> {
  const headers = await getFreshBearerHeaders();
  const res = await fetch('/api/admin/paypal-test-connection', {
    method: 'POST',
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'PayPal connection test failed.');
  }
  return data;
}

