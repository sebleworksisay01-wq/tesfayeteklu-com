/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Firebase Authentication & User Management Service for TesfayeTech
 * Designated administrators: contactesfaye@gmail.com, tesfayeteklufeyissa@gmail.com
 */

import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut as fbSignOut,
  sendPasswordResetEmail,
  sendEmailVerification,
  onAuthStateChanged,
  applyActionCode,
  updateProfile,
  updatePassword,
  reauthenticateWithCredential,
  EmailAuthProvider,
  verifyBeforeUpdateEmail,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  User,
  ActionCodeSettings,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  collection,
  query,
  orderBy,
  limit,
  getDocs,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { AdminUser, UserProfile, UserActivity } from '../types';
import { sanitizeForFirestore } from './firestoreService';

export const AUTHORIZED_ADMIN_EMAILS: string[] = [
  'contactesfaye@gmail.com',
  'tesfayeteklufeyissa@gmail.com',
];
export const AUTHORIZED_ADMIN_EMAIL = 'contactesfaye@gmail.com';

export function isAuthorizedAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return AUTHORIZED_ADMIN_EMAILS.includes(email.trim().toLowerCase());
}

export interface AppAuthState {
  user: User | null;
  profile: UserProfile | null;
  adminUser: AdminUser | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isEmailVerified: boolean;
  loading: boolean;
  error: string | null;
}

// Backward-compatible alias for existing imports
export type AdminAuthState = AppAuthState;

/**
 * Validates password complexity requirements
 */
export function validateStrongPassword(password: string): {
  valid: boolean;
  errors: string[];
  checks: {
    minLength: boolean;
    hasUppercase: boolean;
    hasLowercase: boolean;
    hasNumber: boolean;
  };
} {
  const checks = {
    minLength: password.length >= 8,
    hasUppercase: /[A-Z]/.test(password),
    hasLowercase: /[a-z]/.test(password),
    hasNumber: /[0-9]/.test(password),
  };

  const errors: string[] = [];
  if (!checks.minLength) errors.push('At least 8 characters');
  if (!checks.hasUppercase) errors.push('At least one uppercase letter');
  if (!checks.hasLowercase) errors.push('At least one lowercase letter');
  if (!checks.hasNumber) errors.push('At least one number');

  return {
    valid: errors.length === 0,
    errors,
    checks,
  };
}

/**
 * Maps a Firebase Auth User to the internal AdminUser model if authorized
 */
export function mapFirebaseUserToAdmin(user: User | null): AdminUser | null {
  if (!user || !user.email) return null;
  const normalizedEmail = user.email.trim().toLowerCase();

  if (!isAuthorizedAdminEmail(normalizedEmail)) {
    return null;
  }

  return {
    id: user.uid,
    email: user.email,
    name: user.displayName || 'Tesfaye Teklu',
    role: 'super_admin',
  };
}

/**
 * Friendly error message parser for Firebase Auth error codes
 */
export function getFriendlyAuthErrorMessage(error: unknown): string {
  if (!(error instanceof Error)) return 'An unexpected authentication error occurred.';
  const code = (error as { code?: string }).code || '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please verify your credentials.';
    case 'auth/too-many-requests':
      return 'Too many attempts detected. Please wait a few minutes or reset your password.';
    case 'auth/user-disabled':
      return 'This user account has been disabled. Please contact system support.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/email-already-in-use':
      return 'An account with this email address already exists. Please sign in instead.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 8 characters with uppercase, lowercase, and numbers.';
    case 'auth/network-request-failed':
      return 'Network connection failed. Please verify your internet connection.';
    case 'auth/requires-recent-login':
      return 'For security, please confirm your current password or sign in again before making this change.';
    case 'auth/invalid-action-code':
      return 'This verification link is invalid or has already been used. Please request a new verification link.';
    case 'auth/expired-action-code':
      return 'Your verification link has expired. Please request a new verification link.';
    case 'auth/operation-not-allowed':
      return 'This authentication method is currently disabled. Please contact support.';
    default:
      return error.message || 'Authentication operation failed.';
  }
}

/**
 * Get action code settings for email verification redirects
 */
export function getActionCodeSettings(): ActionCodeSettings {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://tesfayeteklu.com';
  return {
    url: `${origin}/login?verified=true`,
    handleCodeInApp: false,
  };
}

/**
 * Records a scoped account activity event in users/{uid}/activities/{activityId}
 */
export async function logUserActivity(
  uid: string,
  action: string,
  description: string
): Promise<void> {
  if (!uid || !auth.currentUser || auth.currentUser.uid !== uid) return;
  const actId = `act-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  try {
    await setDoc(doc(db, 'users', uid, 'activities', actId), {
      uid,
      action: action.slice(0, 100),
      description: description.slice(0, 300),
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.warn('Notice logging user activity:', err);
  }
}

/**
 * Fetches recent account activity for a verified user
 */
export async function getUserActivities(uid: string): Promise<UserActivity[]> {
  if (!uid || !auth.currentUser || auth.currentUser.uid !== uid) return [];
  const path = `users/${uid}/activities`;
  try {
    const q = query(
      collection(db, 'users', uid, 'activities'),
      orderBy('timestamp', 'desc'),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<UserActivity, 'id'>),
    }));
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
    return [];
  }
}

/**
 * Fetches user profile document from Firestore
 */
export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const userRef = doc(db, 'users', uid);
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    return null;
  } catch (err) {
    console.warn('Notice reading user profile from Firestore:', err);
    return null;
  }
}

/**
 * Updates allowed profile fields in Firestore (never changes role)
 */
export async function updateUserProfile(uid: string, data: Partial<UserProfile>): Promise<void> {
  const path = `users/${uid}`;
  try {
    const userRef = doc(db, 'users', uid);
    const { role: _ignoredRole, uid: _ignoredUid, createdAt: _ignoredCreated, ...safeUpdates } = data;
    const cleanData = sanitizeForFirestore({
      ...safeUpdates,
      updatedAt: new Date().toISOString(),
    });
    await updateDoc(userRef, cleanData);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

/**
 * Public User Registration:
 * - Validates fields and strong password
 * - Blocks public registration using administrator emails
 * - Creates Firebase Auth account
 * - Saves profile in Firestore `users/{uid}` with role='user', emailVerified=false, accountStatus='pending_verification'
 * - Dispatches Firebase email verification link
 * - Immediately signs out unverified account
 */
export async function registerUserWithFirebase(
  fullName: string,
  email: string,
  phoneNumber: string,
  password: string
): Promise<{ success: boolean; message: string; uid: string; email: string }> {
  const cleanName = fullName.trim();
  const normalizedEmail = email.trim().toLowerCase();
  const cleanPhone = phoneNumber.trim();

  if (!cleanName || cleanName.length < 2) {
    throw new Error('Please enter your full name (at least 2 characters).');
  }
  if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error('Please enter a valid email address.');
  }
  if (isAuthorizedAdminEmail(normalizedEmail)) {
    throw new Error('This email address cannot be registered through the public portal.');
  }
  if (!cleanPhone || cleanPhone.replace(/[^\d]/g, '').length < 7) {
    throw new Error('Please enter a valid phone number.');
  }

  const pwdValidation = validateStrongPassword(password);
  if (!pwdValidation.valid) {
    throw new Error(`Password requirements not met: ${pwdValidation.errors.join(', ')}.`);
  }

  let userCredential;
  try {
    userCredential = await createUserWithEmailAndPassword(auth, normalizedEmail, password);
  } catch (err) {
    throw new Error(getFriendlyAuthErrorMessage(err));
  }

  const user = userCredential.user;

  // Set Firebase Auth display name
  try {
    await updateProfile(user, { displayName: cleanName });
  } catch (err) {
    console.warn('Notice setting user displayName:', err);
  }

  // Always create public users with role='user', emailVerified=false, accountStatus='pending_verification'
  const now = new Date().toISOString();
  const profileDoc: UserProfile = {
    uid: user.uid,
    fullName: cleanName,
    displayName: cleanName,
    email: normalizedEmail,
    phoneNumber: cleanPhone,
    photoURL: null,
    role: 'user',
    emailVerified: false,
    accountStatus: 'pending_verification',
    createdAt: now,
    updatedAt: now,
    lastLoginAt: now,
  };

  try {
    await setDoc(
      doc(db, 'users', user.uid),
      sanitizeForFirestore(profileDoc as unknown as Record<string, unknown>)
    );
    await logUserActivity(
      user.uid,
      'Account Created',
      `Registered account for ${normalizedEmail} and sent verification email.`
    );
  } catch (err) {
    console.warn('Notice writing profile document to Firestore:', err);
  }

  // Send Firebase email verification link
  try {
    await sendEmailVerification(user, getActionCodeSettings());
  } catch (err) {
    console.warn('Notice dispatching verification link:', err);
  }

  // Sign out immediately so unverified users cannot access protected pages
  await fbSignOut(auth);

  return {
    success: true,
    email: normalizedEmail,
    message: `Registration successful! A verification email has been sent to ${normalizedEmail}. Please check your inbox and spam folder to verify your email before logging in.`,
    uid: user.uid,
  };
}

/**
 * Custom error class for unverified email logins
 */
export class UnverifiedEmailError extends Error {
  isUnverified: boolean;
  email: string;

  constructor(email: string) {
    super('Your email address is not verified. Please verify your email before logging in.');
    this.name = 'UnverifiedEmailError';
    this.isUnverified = true;
    this.email = email;
  }
}

/**
 * Authenticates user via Firebase Auth.
 * Mandatory email verification for public users:
 * 1. Authenticates email and password
 * 2. Refreshes Firebase user state via reload()
 * 3. Checks emailVerified; if false, immediately signs out and throws UnverifiedEmailError
 * 4. Refreshes ID token so Firestore rules verify email_verified == true
 * 5. Syncs emailVerified=true, accountStatus='active', lastLoginAt in Firestore (never trusting client role)
 */
export async function loginWithFirebase(
  email: string,
  password: string,
  rememberMe: boolean = true
): Promise<{ user: User; profile: UserProfile | null; adminUser: AdminUser | null; isAdmin: boolean }> {
  const normalizedEmail = email.trim().toLowerCase();
  const isTargetAdmin = isAuthorizedAdminEmail(normalizedEmail);

  try {
    await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
  } catch {
    // Fallback to default persistence if storage restricted
  }

  let userCredential;
  try {
    userCredential = await signInWithEmailAndPassword(auth, normalizedEmail, password);
  } catch (err) {
    throw new Error(getFriendlyAuthErrorMessage(err));
  }

  const fbUser = userCredential.user;

  // Refresh Firebase user authentication state before checking emailVerified
  try {
    await fbUser.reload();
  } catch {
    // Ignore transient network reload error
  }
  const refreshedUser = auth.currentUser || fbUser;

  // Mandatory verification check for all non-admin accounts
  if (!isTargetAdmin && !refreshedUser.emailVerified) {
    await fbSignOut(auth);
    throw new UnverifiedEmailError(normalizedEmail);
  }

  // Force token refresh so Firestore security rules immediately observe email_verified == true
  try {
    await refreshedUser.getIdToken(true);
  } catch {
    // Ignore token refresh issue
  }

  let profile = await getUserProfile(refreshedUser.uid);
  const now = new Date().toISOString();

  if (isTargetAdmin) {
    // Preserve existing admin record without downgrading role
    const adminProfile: UserProfile = {
      uid: refreshedUser.uid,
      fullName: profile?.fullName || refreshedUser.displayName || 'Tesfaye Teklu',
      displayName: profile?.displayName || refreshedUser.displayName || 'Tesfaye Teklu',
      email: normalizedEmail,
      phoneNumber: profile?.phoneNumber || '',
      photoURL: profile?.photoURL || refreshedUser.photoURL || null,
      role: profile?.role && (profile.role === 'Administrator' || profile.role === 'admin')
        ? profile.role
        : 'Administrator',
      emailVerified: Boolean(refreshedUser.emailVerified),
      accountStatus: 'active',
      createdAt: profile?.createdAt || now,
      updatedAt: now,
      lastLoginAt: now,
    };
    profile = adminProfile;

    try {
      await setDoc(
        doc(db, 'users', refreshedUser.uid),
        sanitizeForFirestore(adminProfile as unknown as Record<string, unknown>),
        { merge: true }
      );
      await setDoc(
        doc(db, 'admins', refreshedUser.uid),
        {
          uid: refreshedUser.uid,
          email: normalizedEmail,
          role: 'super_admin',
          updatedAt: now,
        },
        { merge: true }
      );
    } catch (err) {
      console.warn('Notice syncing admin profile to Firestore:', err);
    }
  } else {
    if (profile?.accountStatus === 'suspended') {
      await fbSignOut(auth);
      throw new Error('Your account has been suspended. Please contact support for assistance.');
    }

    if (!profile) {
      profile = {
        uid: refreshedUser.uid,
        fullName: refreshedUser.displayName || normalizedEmail.split('@')[0] || 'User',
        displayName: refreshedUser.displayName || normalizedEmail.split('@')[0] || 'User',
        email: refreshedUser.email || normalizedEmail,
        phoneNumber: '',
        photoURL: refreshedUser.photoURL || null,
        role: 'user',
        emailVerified: true,
        accountStatus: 'active',
        createdAt: now,
        updatedAt: now,
        lastLoginAt: now,
      };
      try {
        await setDoc(
          doc(db, 'users', refreshedUser.uid),
          sanitizeForFirestore(profile as unknown as Record<string, unknown>)
        );
      } catch (err) {
        console.warn('Notice creating verified user profile in Firestore:', err);
      }
    } else {
      const wasPending = !profile.emailVerified || profile.accountStatus === 'pending_verification';
      const syncedUpdates: Partial<UserProfile> = {
        email: refreshedUser.email || normalizedEmail,
        emailVerified: true,
        accountStatus: 'active',
        lastLoginAt: now,
        updatedAt: now,
      };
      try {
        await updateDoc(doc(db, 'users', refreshedUser.uid), sanitizeForFirestore(syncedUpdates as Record<string, unknown>));
        profile = { ...profile, ...syncedUpdates };
        if (wasPending) {
          await logUserActivity(refreshedUser.uid, 'Email Verified', 'Email address verified and account activated.');
        }
      } catch (err) {
        console.warn('Notice synchronizing verified status in Firestore:', err);
      }
    }

    await logUserActivity(refreshedUser.uid, 'Signed In', 'Authenticated into TesfayeTech User Dashboard.');
  }

  // Re-verify if existing Firestore doc had an elevated admin role
  const hasAdminRole =
    isTargetAdmin ||
    profile?.role === 'Administrator' ||
    profile?.role === 'admin' ||
    profile?.role === 'super_admin';

  const adminUser = hasAdminRole ? mapFirebaseUserToAdmin(refreshedUser) : null;

  return {
    user: refreshedUser,
    profile,
    adminUser,
    isAdmin: Boolean(adminUser),
  };
}

/**
 * Checks verification status on the verification-required screen by refreshing Firebase Auth state.
 * If verified, logs the user in and syncs Firestore; if not verified, keeps user signed out.
 */
export async function checkVerificationAndSignIn(
  email: string,
  password?: string,
  rememberMe: boolean = true
): Promise<{
  verified: boolean;
  message: string;
  authResult?: { user: User; profile: UserProfile | null; adminUser: AdminUser | null; isAdmin: boolean };
}> {
  const normalizedEmail = email.trim().toLowerCase();

  // Case 1: Active session exists (e.g., opened verification link in another tab)
  if (auth.currentUser && auth.currentUser.email?.toLowerCase() === normalizedEmail) {
    try {
      await auth.currentUser.reload();
    } catch {
      // Ignore
    }
    if (auth.currentUser.emailVerified) {
      if (password) {
        const res = await loginWithFirebase(normalizedEmail, password, rememberMe);
        return { verified: true, message: 'Email verified! Redirecting to your dashboard...', authResult: res };
      }
      await auth.currentUser.getIdToken(true);
      const profile = await getUserProfile(auth.currentUser.uid);
      const now = new Date().toISOString();
      if (profile) {
        await updateUserProfile(auth.currentUser.uid, {
          emailVerified: true,
          accountStatus: 'active',
          lastLoginAt: now,
        });
      }
      const refreshedProfile = await getUserProfile(auth.currentUser.uid);
      return {
        verified: true,
        message: 'Email verified! Redirecting to your dashboard...',
        authResult: {
          user: auth.currentUser,
          profile: refreshedProfile,
          adminUser: null,
          isAdmin: false,
        },
      };
    }
    await fbSignOut(auth);
    return {
      verified: false,
      message: 'Your email is not verified yet. Please click the verification link in your inbox or spam folder, then check again.',
    };
  }

  // Case 2: User was signed out after registration; sign in temporarily with in-memory credentials to check status
  if (password) {
    try {
      const res = await loginWithFirebase(normalizedEmail, password, rememberMe);
      return {
        verified: true,
        message: 'Email verified! Redirecting to your dashboard...',
        authResult: res,
      };
    } catch (err) {
      if (err instanceof UnverifiedEmailError) {
        return {
          verified: false,
          message: 'Your email is not verified yet. Please click the verification link sent to your inbox or spam folder, then try again.',
        };
      }
      throw err;
    }
  }

  return {
    verified: false,
    message: 'Please sign in with your email and password after clicking the verification link in your inbox.',
  };
}

/**
 * Handles Firebase action code for in-app email verification (mode=verifyEmail&oobCode=...)
 */
export async function handleEmailVerificationCode(
  oobCode: string
): Promise<{ success: boolean; message: string }> {
  if (!oobCode || !oobCode.trim()) {
    throw new Error('Verification code is missing.');
  }

  try {
    await applyActionCode(auth, oobCode.trim());

    if (auth.currentUser) {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      const uid = auth.currentUser.uid;
      try {
        await updateDoc(doc(db, 'users', uid), {
          emailVerified: true,
          accountStatus: 'active',
          updatedAt: new Date().toISOString(),
        });
        await logUserActivity(uid, 'Email Verified', 'Completed email address verification.');
      } catch {
        // Ignore if user needs fresh login
      }
    }

    return {
      success: true,
      message: 'Your email address has been verified successfully! You can now sign in to access your dashboard.',
    };
  } catch (err: unknown) {
    throw new Error(getFriendlyAuthErrorMessage(err));
  }
}

/**
 * Resend verification email to an unverified user.
 * Signs out immediately afterward so unverified accounts never remain signed in.
 */
export async function resendVerificationEmail(
  email?: string,
  password?: string
): Promise<{ success: boolean; message: string; alreadyVerified?: boolean }> {
  if (auth.currentUser) {
    try {
      await auth.currentUser.reload();
    } catch {
      // Ignore
    }
    if (auth.currentUser.emailVerified) {
      return {
        success: true,
        alreadyVerified: true,
        message: 'Your email address is already verified. You can sign in now.',
      };
    }
    await sendEmailVerification(auth.currentUser, getActionCodeSettings());
    const targetEmail = auth.currentUser.email || email || '';
    if (!isAuthorizedAdminEmail(targetEmail)) {
      await fbSignOut(auth);
    }
    return {
      success: true,
      message: `A fresh verification email has been sent to ${targetEmail}. Please check your inbox and spam folder.`,
    };
  }

  if (email && password) {
    const normalizedEmail = email.trim().toLowerCase();
    try {
      const cred = await signInWithEmailAndPassword(auth, normalizedEmail, password);
      await cred.user.reload();
      if (cred.user.emailVerified) {
        return {
          success: true,
          alreadyVerified: true,
          message: 'Your email address is already verified! You can sign in to your dashboard now.',
        };
      }
      await sendEmailVerification(cred.user, getActionCodeSettings());
      await fbSignOut(auth);
      return {
        success: true,
        message: `A fresh verification email has been sent to ${normalizedEmail}. Please check your inbox and spam folder.`,
      };
    } catch (err) {
      try {
        await fbSignOut(auth);
      } catch {
        // Ignore
      }
      throw new Error(getFriendlyAuthErrorMessage(err));
    }
  }

  throw new Error('Please enter your email and password on the login form to resend your verification email.');
}

/**
 * Updates the verified user's own profile (fullName, phoneNumber, photoURL)
 */
export async function updateOwnProfile(
  uid: string,
  updates: { fullName: string; phoneNumber: string; photoURL?: string | null }
): Promise<UserProfile | null> {
  const user = auth.currentUser;
  if (!user || user.uid !== uid) {
    throw new Error('Authentication session required. Please sign in again.');
  }
  if (!user.emailVerified && !isAuthorizedAdminEmail(user.email)) {
    throw new Error('Please verify your email address before updating your profile.');
  }

  const cleanName = updates.fullName.trim();
  const cleanPhone = updates.phoneNumber.trim();
  if (!cleanName || cleanName.length < 2) {
    throw new Error('Full Name must be at least 2 characters.');
  }

  // Update Firebase Auth profile
  await updateProfile(user, {
    displayName: cleanName,
    ...(updates.photoURL !== undefined ? { photoURL: updates.photoURL || '' } : {}),
  });

  // Update Firestore profile
  const firestorePayload: Partial<UserProfile> = {
    fullName: cleanName,
    displayName: cleanName,
    phoneNumber: cleanPhone,
    ...(updates.photoURL !== undefined ? { photoURL: updates.photoURL, avatarUrl: updates.photoURL } : {}),
  };

  await updateUserProfile(uid, firestorePayload);
  await logUserActivity(uid, 'Profile Updated', 'Updated personal profile information.');

  return getUserProfile(uid);
}

/**
 * Changes the authenticated user's password after reauthentication
 */
export async function changeOwnPassword(
  currentPassword: string,
  newPassword: string
): Promise<{ success: boolean; message: string }> {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('No active authenticated user found.');
  }
  if (!currentPassword) {
    throw new Error('Please enter your current password.');
  }

  const validation = validateStrongPassword(newPassword);
  if (!validation.valid) {
    throw new Error(`New password requirements not met: ${validation.errors.join(', ')}.`);
  }
  if (currentPassword === newPassword) {
    throw new Error('New password must be different from your current password.');
  }

  try {
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
    await updatePassword(user, newPassword);
    await logUserActivity(user.uid, 'Password Changed', 'Successfully updated account password.');
    return {
      success: true,
      message: 'Your password has been updated successfully.',
    };
  } catch (err) {
    throw new Error(getFriendlyAuthErrorMessage(err));
  }
}

/**
 * Requests an email address update via Firebase reauthentication + verification of new address
 */
export async function requestOwnEmailChange(
  currentPassword: string,
  newEmail: string
): Promise<{ success: boolean; message: string }> {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('No active authenticated user found.');
  }
  const normalizedNewEmail = newEmail.trim().toLowerCase();
  if (!normalizedNewEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedNewEmail)) {
    throw new Error('Please enter a valid new email address.');
  }
  if (normalizedNewEmail === user.email.toLowerCase()) {
    throw new Error('The new email address matches your current email address.');
  }
  if (isAuthorizedAdminEmail(normalizedNewEmail)) {
    throw new Error('Cannot change account email to a reserved administrator address.');
  }
  if (!currentPassword) {
    throw new Error('Please enter your current password to authorize this email change.');
  }

  try {
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
    await verifyBeforeUpdateEmail(user, normalizedNewEmail, getActionCodeSettings());
    await logUserActivity(
      user.uid,
      'Email Change Requested',
      `Dispatched verification link to ${normalizedNewEmail}.`
    );
    return {
      success: true,
      message: `A confirmation link has been sent to ${normalizedNewEmail}. Click the link in that inbox to finalize your email address update.`,
    };
  } catch (err) {
    throw new Error(getFriendlyAuthErrorMessage(err));
  }
}

/**
 * Initial Administrator Setup Procedure (Protected to designated administrator addresses only)
 */
export async function setupInitialAdminAccount(
  email: string,
  password: string
): Promise<{ success: boolean; message: string }> {
  const normalizedEmail = email.trim().toLowerCase();

  if (!isAuthorizedAdminEmail(normalizedEmail)) {
    throw new Error('Administrator self-registration is permanently disabled for unauthorized addresses.');
  }

  if (password.length < 8) {
    throw new Error('Administrator password must be at least 8 characters in length.');
  }

  const userCredential = await createUserWithEmailAndPassword(auth, normalizedEmail, password);
  const user = userCredential.user;

  try {
    await updateProfile(user, { displayName: 'Tesfaye Teklu' });
  } catch {
    // Ignore
  }

  const now = new Date().toISOString();
  const adminProfile: UserProfile = {
    uid: user.uid,
    fullName: 'Tesfaye Teklu',
    displayName: 'Tesfaye Teklu',
    email: normalizedEmail,
    role: 'Administrator',
    emailVerified: false,
    accountStatus: 'active',
    createdAt: now,
    updatedAt: now,
    lastLoginAt: now,
  };

  try {
    await setDoc(doc(db, 'users', user.uid), sanitizeForFirestore(adminProfile as unknown as Record<string, unknown>));
  } catch {
    // Ignore
  }

  await sendEmailVerification(user, getActionCodeSettings());
  await fbSignOut(auth);

  return {
    success: true,
    message: `Administrator account initialized. A verification email has been dispatched to ${normalizedEmail}. Please click the link in your inbox before signing in.`,
  };
}

/**
 * Dispatches a password reset email via Firebase Auth
 */
export async function sendUserPasswordReset(email: string): Promise<{ success: boolean; message: string }> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error('Please enter a valid email address.');
  }

  try {
    const actionCodeSettings: ActionCodeSettings = {
      url: `${window.location.origin}/login`,
      handleCodeInApp: false,
    };
    await sendPasswordResetEmail(auth, normalizedEmail, actionCodeSettings);
  } catch (err) {
    console.warn('Notice from Firebase password reset:', err);
  }

  return {
    success: true,
    message: `If an account is associated with ${normalizedEmail}, a password reset link has been dispatched to that inbox.`,
  };
}

// Backward-compatible alias
export const sendAdminPasswordReset = sendUserPasswordReset;

/**
 * Sign out the current user or administrator
 */
export async function logoutFromFirebase(): Promise<void> {
  await fbSignOut(auth);
}

/**
 * Subscribes to real-time Firebase Auth state changes.
 * Strictly blocks unverified non-admin users from being treated as authenticated.
 */
export function subscribeToAuthState(
  callback: (state: AppAuthState) => void
): () => void {
  return onAuthStateChanged(auth, async (user) => {
    if (!user) {
      callback({
        user: null,
        profile: null,
        adminUser: null,
        isAuthenticated: false,
        isAdmin: false,
        isEmailVerified: false,
        loading: false,
        error: null,
      });
      return;
    }

    // Refresh auth state when restoring session
    try {
      await user.reload();
    } catch {
      // Ignore offline reload error
    }

    const activeUser = auth.currentUser || user;
    const isVerified = Boolean(activeUser.emailVerified);
    const normalizedEmail = (activeUser.email || '').trim().toLowerCase();
    const isAdminAccount = isAuthorizedAdminEmail(normalizedEmail);

    // Non-admin unverified users MUST NOT be authenticated into protected routes
    if (!isVerified && !isAdminAccount) {
      callback({
        user: null,
        profile: null,
        adminUser: null,
        isAuthenticated: false,
        isAdmin: false,
        isEmailVerified: false,
        loading: false,
        error: 'Your email address is not verified. Please verify your email before logging in.',
      });
      return;
    }

    let profile: UserProfile | null = await getUserProfile(activeUser.uid);
    const hasAdminRole =
      isAdminAccount ||
      profile?.role === 'Administrator' ||
      profile?.role === 'admin' ||
      profile?.role === 'super_admin';

    const adminUser = hasAdminRole
      ? mapFirebaseUserToAdmin(activeUser) || {
          id: activeUser.uid,
          email: activeUser.email || normalizedEmail,
          name: activeUser.displayName || profile?.fullName || 'Tesfaye Teklu',
          role: 'super_admin' as const,
        }
      : null;

    if (hasAdminRole && !profile) {
      const now = new Date().toISOString();
      profile = {
        uid: activeUser.uid,
        fullName: activeUser.displayName || 'Tesfaye Teklu',
        displayName: activeUser.displayName || 'Tesfaye Teklu',
        email: normalizedEmail,
        role: 'Administrator',
        emailVerified: isVerified,
        accountStatus: 'active',
        createdAt: now,
        updatedAt: now,
        lastLoginAt: now,
      };
      try {
        await setDoc(
          doc(db, 'users', activeUser.uid),
          sanitizeForFirestore(profile as unknown as Record<string, unknown>),
          { merge: true }
        );
        await setDoc(
          doc(db, 'admins', activeUser.uid),
          {
            uid: activeUser.uid,
            email: normalizedEmail,
            role: 'super_admin',
            updatedAt: now,
          },
          { merge: true }
        );
      } catch {
        // Ignore
      }
    } else if (!hasAdminRole && isVerified) {
      // Ensure fresh ID token & sync verified status / updated email if needed
      if (!profile || !profile.emailVerified || profile.accountStatus === 'pending_verification' || profile.email !== normalizedEmail) {
        try {
          await activeUser.getIdToken(true);
          const now = new Date().toISOString();
          if (!profile) {
            profile = {
              uid: activeUser.uid,
              fullName: activeUser.displayName || normalizedEmail.split('@')[0] || 'User',
              displayName: activeUser.displayName || normalizedEmail.split('@')[0] || 'User',
              email: normalizedEmail,
              phoneNumber: '',
              photoURL: activeUser.photoURL || null,
              role: 'user',
              emailVerified: true,
              accountStatus: 'active',
              createdAt: now,
              updatedAt: now,
              lastLoginAt: now,
            };
            await setDoc(doc(db, 'users', activeUser.uid), sanitizeForFirestore(profile as unknown as Record<string, unknown>));
          } else {
            const syncPatch: Partial<UserProfile> = {
              email: normalizedEmail,
              emailVerified: true,
              accountStatus: profile.accountStatus === 'suspended' ? 'suspended' : 'active',
              updatedAt: now,
            };
            await updateDoc(doc(db, 'users', activeUser.uid), sanitizeForFirestore(syncPatch as Record<string, unknown>));
            profile = { ...profile, ...syncPatch };
          }
        } catch {
          // Ignore sync failure
        }
      }

      if (profile?.accountStatus === 'suspended') {
        await fbSignOut(auth);
        callback({
          user: null,
          profile: null,
          adminUser: null,
          isAuthenticated: false,
          isAdmin: false,
          isEmailVerified: false,
          loading: false,
          error: 'Your account has been suspended. Please contact support.',
        });
        return;
      }
    }

    callback({
      user: activeUser,
      profile,
      adminUser,
      isAuthenticated: true,
      isAdmin: Boolean(adminUser),
      isEmailVerified: isVerified,
      loading: false,
      error: null,
    });
  });
}
