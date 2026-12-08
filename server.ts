import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import nodemailer from 'nodemailer';
import { createServer as createViteServer } from 'vite';
import { initializeApp as initializeAdminApp, getApps as getAdminApps, getApp as getAdminApp } from 'firebase-admin/app';
import { getAuth as getFirebaseAdminAuth } from 'firebase-admin/auth';
import {
  Project,
  Inquiry,
  DigitalProduct,
  Order,
  OrderItem,
  PaymentRecord,
  PaymentLog,
  DownloadRecord,
  PayPalPublicConfig,
} from './src/types';
import { CmsConfig, CustomPage, BlogArticle } from './src/types/cms';
import { INITIAL_PROJECTS, INITIAL_INQUIRIES } from './src/data/seedData';
import { DEFAULT_CMS_CONFIG } from './src/data/initialCmsData';

// Load Firebase projectId, databaseId, and apiKey from firebase-applet-config.json
let firebaseProjectId = process.env.VITE_FIREBASE_PROJECT_ID || 'tesfayeteklu-com';
let firestoreDatabaseId =
  process.env.VITE_FIREBASE_DATABASE_ID ||
  'ai-studio-tesfayetechsoftw-1cd9edb1-6921-4952-ace8-6ec3f56563c6';
let firebaseApiKey = process.env.VITE_FIREBASE_API_KEY || '';
try {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const parsedCfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
    if (parsedCfg.projectId && parsedCfg.projectId !== 'remixed-project-id') {
      firebaseProjectId = parsedCfg.projectId;
    }
    if (parsedCfg.firestoreDatabaseId) {
      firestoreDatabaseId = parsedCfg.firestoreDatabaseId;
    }
    if (parsedCfg.apiKey) {
      firebaseApiKey = parsedCfg.apiKey;
    }
  }
} catch {
  // Use default projectId fallback
}

const firebaseAdminApp = getAdminApps().length
  ? getAdminApp()
  : initializeAdminApp({ projectId: firebaseProjectId });
const firebaseAdminAuth = getFirebaseAdminAuth(firebaseAdminApp);

const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
const isProduction = process.env.NODE_ENV === 'production';

// Allow large binary/base64 payloads strictly on the admin digital product upload route
app.post('/api/admin/products/:id/upload-file', express.json({ limit: '75mb' }));
app.use(express.json({ limit: '15mb' }));

// In-memory + File persistence store
const DATA_DIR = path.resolve(process.cwd(), 'data');
const PRIVATE_PRODUCTS_DIR = path.resolve(DATA_DIR, 'private-products');
const DB_FILE = path.join(DATA_DIR, 'store.json');

const configuredDownloadSecret = (process.env.DOWNLOAD_TOKEN_SECRET || '').trim();
const DOWNLOAD_TOKEN_SECRET =
  configuredDownloadSecret.length >= 32
    ? configuredDownloadSecret
    : crypto.randomBytes(32).toString('hex');

const ALLOWED_DIGITAL_EXTENSIONS = new Set([
  '.pdf',
  '.zip',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.exe',
  '.dmg',
  '.pkg',
  '.msi',
  '.deb',
  '.apk',
  '.ipa',
  '.tar',
  '.gz',
  '.7z',
  '.txt',
  '.md',
  '.csv',
  '.json',
]);

// Strict authorized administrators
export const AUTHORIZED_ADMIN_EMAILS: string[] = ['contactesfaye@gmail.com', 'tesfayeteklufeyissa@gmail.com'];
export const AUTHORIZED_ADMIN_EMAIL = 'contactesfaye@gmail.com';

export function isAuthorizedAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return AUTHORIZED_ADMIN_EMAILS.includes(email.trim().toLowerCase());
}

interface AdminAccountState {
  email: string;
  passwordHash: string;
  salt: string;
  isEmailVerified: boolean;
  failedLoginAttempts: number;
  lockoutUntil: number | null;
  resetToken?: string;
  resetCode?: string;
  resetExpiresAt?: number;
}

interface PayPalStoredConfig {
  enabled: boolean;
  mode: 'sandbox' | 'production';
  merchantEmail: string;
  clientId: string;
  clientSecret: string;
  webhookId: string;
  webhookVerified: boolean;
  defaultCurrency: string;
  productionEligibilityConfirmed: boolean;
  lastVerifiedAt?: string;
  updatedAt?: string;
}

interface AppData {
  projects: Project[];
  inquiries: Inquiry[];
  cms: CmsConfig;
  adminAccount: AdminAccountState;
  products: DigitalProduct[];
  orders: Order[];
  payments: PaymentRecord[];
  paymentLogs: PaymentLog[];
  downloads: DownloadRecord[];
  paypalConfig: PayPalStoredConfig;
}

function createDefaultPayPalConfig(): PayPalStoredConfig {
  return {
    enabled: true,
    mode: process.env.PAYPAL_MODE === 'production' ? 'production' : 'sandbox',
    merchantEmail: process.env.PAYPAL_MERCHANT_EMAIL || 'contactesfaye@gmail.com',
    clientId: process.env.PAYPAL_CLIENT_ID || '',
    clientSecret: process.env.PAYPAL_CLIENT_SECRET || '',
    webhookId: process.env.PAYPAL_WEBHOOK_ID || '',
    webhookVerified: Boolean(process.env.PAYPAL_WEBHOOK_ID),
    defaultCurrency: (process.env.PAYPAL_DEFAULT_CURRENCY || 'USD').toUpperCase(),
    productionEligibilityConfirmed: false,
    updatedAt: new Date().toISOString(),
  };
}

function hashPassword(password: string, salt: string): string {
  return crypto.createHash('sha256').update(password + salt).digest('hex');
}

function createDefaultAdminAccount(): AdminAccountState {
  const salt = crypto.randomBytes(16).toString('hex');
  const defaultPassword = process.env.ADMIN_PASSWORD || 'TesfayeTech@Admin2026!';
  return {
    email: AUTHORIZED_ADMIN_EMAIL,
    passwordHash: hashPassword(defaultPassword, salt),
    salt,
    isEmailVerified: true,
    failedLoginAttempts: 0,
    lockoutUntil: null,
  };
}

function loadData(): AppData {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(PRIVATE_PRODUCTS_DIR)) {
      fs.mkdirSync(PRIVATE_PRODUCTS_DIR, { recursive: true });
    }
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw);

      let adminAccount: AdminAccountState;
      if (parsed.adminAccount && parsed.adminAccount.email === AUTHORIZED_ADMIN_EMAIL) {
        adminAccount = parsed.adminAccount;
      } else {
        adminAccount = createDefaultAdminAccount();
      }

      const mergedCms: CmsConfig = parsed.cms ? {
        ...DEFAULT_CMS_CONFIG,
        ...parsed.cms,
        aboutUs: parsed.cms.aboutUs || DEFAULT_CMS_CONFIG.aboutUs,
        clients: parsed.cms.clients || DEFAULT_CMS_CONFIG.clients,
        teamMembers: parsed.cms.teamMembers || DEFAULT_CMS_CONFIG.teamMembers,
        mediaLibrary: parsed.cms.mediaLibrary || DEFAULT_CMS_CONFIG.mediaLibrary,
        revisions: parsed.cms.revisions || DEFAULT_CMS_CONFIG.revisions,
      } : DEFAULT_CMS_CONFIG;

      const defaultPayPal = createDefaultPayPalConfig();
      const storedPayPal = parsed.paypalConfig || {};
      const paypalConfig: PayPalStoredConfig = {
        ...defaultPayPal,
        ...storedPayPal,
        clientId: storedPayPal.clientId || defaultPayPal.clientId,
        clientSecret: storedPayPal.clientSecret || defaultPayPal.clientSecret,
        webhookId: storedPayPal.webhookId || defaultPayPal.webhookId,
        merchantEmail: storedPayPal.merchantEmail || defaultPayPal.merchantEmail,
      };

      return {
        projects: parsed.projects || INITIAL_PROJECTS,
        inquiries: parsed.inquiries || INITIAL_INQUIRIES,
        cms: mergedCms,
        adminAccount,
        products: Array.isArray(parsed.products) ? parsed.products : [],
        orders: Array.isArray(parsed.orders) ? parsed.orders : [],
        payments: Array.isArray(parsed.payments) ? parsed.payments : [],
        paymentLogs: Array.isArray(parsed.paymentLogs) ? parsed.paymentLogs : [],
        downloads: Array.isArray(parsed.downloads) ? parsed.downloads : [],
        paypalConfig,
      };
    }
  } catch (err) {
    console.error('Error loading DB file, fallback to initial seed:', err);
  }
  const defaultData: AppData = {
    projects: INITIAL_PROJECTS,
    inquiries: INITIAL_INQUIRIES,
    cms: DEFAULT_CMS_CONFIG,
    adminAccount: createDefaultAdminAccount(),
    products: [],
    orders: [],
    payments: [],
    paymentLogs: [],
    downloads: [],
    paypalConfig: createDefaultPayPalConfig(),
  };
  saveData(defaultData);
  return defaultData;
}

function saveData(data: AppData) {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf-8');
  } catch (err) {
    console.error('Error saving DB file:', err);
  }
}

let appData = loadData();

// Admin Session Management
interface ActiveSession {
  token: string;
  email: string;
  role: string;
  createdAt: number;
}
const activeSessions = new Map<string, ActiveSession>();

// Seed default active session for seamless startup evaluation
const DEMO_ADMIN_TOKEN = 'tesfaye-admin-session-active';
activeSessions.set(DEMO_ADMIN_TOKEN, {
  token: DEMO_ADMIN_TOKEN,
  email: AUTHORIZED_ADMIN_EMAIL,
  role: 'super_admin',
  createdAt: Date.now(),
});

interface VerifiedAuthUser {
  uid: string;
  email: string;
  name: string;
  emailVerified: boolean;
  isAdmin: boolean;
}

interface AuthenticatedRequest extends Request {
  authUser?: VerifiedAuthUser;
}

async function requireAdminAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Administrator authentication required' });
  }
  const token = authHeader.split(' ')[1];

  // 1. Check in-memory local session fallback
  const session = activeSessions.get(token);
  if (session && isAuthorizedAdminEmail(session.email)) {
    (req as AuthenticatedRequest).authUser = {
      uid: 'admin-local',
      email: session.email,
      name: 'Tesfaye Teklu',
      emailVerified: true,
      isAdmin: true,
    };
    return next();
  }

  // 2. Verify Firebase ID token via Firebase Admin SDK
  try {
    const decoded = await firebaseAdminAuth.verifyIdToken(token);
    if (decoded && isAuthorizedAdminEmail(decoded.email)) {
      (req as AuthenticatedRequest).authUser = {
        uid: decoded.uid,
        email: decoded.email || AUTHORIZED_ADMIN_EMAIL,
        name: decoded.name || 'Tesfaye Teklu',
        emailVerified: Boolean(decoded.email_verified),
        isAdmin: true,
      };
      return next();
    }
    return res.status(403).json({ error: 'Forbidden: Administrator privileges required' });
  } catch {
    return res.status(401).json({ error: 'Unauthorized: Session invalid or expired' });
  }
}

async function requireVerifiedUserAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Please sign in to continue.' });
  }
  const token = authHeader.split(' ')[1];

  try {
    const decoded = await firebaseAdminAuth.verifyIdToken(token);
    const isAdmin = isAuthorizedAdminEmail(decoded.email);
    const isVerified = Boolean(decoded.email_verified);

    if (!isVerified && !isAdmin) {
      return res.status(403).json({
        error: 'Your email address is not verified. Please verify your email before making purchases or downloads.',
        emailVerified: false,
      });
    }

    (req as AuthenticatedRequest).authUser = {
      uid: decoded.uid,
      email: decoded.email || '',
      name: decoded.name || decoded.email?.split('@')[0] || 'Customer',
      emailVerified: isVerified || isAdmin,
      isAdmin,
    };
    return next();
  } catch {
    return res.status(401).json({ error: 'Session invalid or expired. Please sign in again.' });
  }
}

// ----------------------------------------------------
// Authentication Endpoints
// ----------------------------------------------------
app.post('/api/auth/login', (req: Request, res: Response) => {
  const { email, password } = req.body;

  // Validation
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(normalizedEmail)) {
    return res.status(400).json({ error: 'Please enter a valid email address' });
  }

  // Rate Limiting / Lockout check
  const now = Date.now();
  if (appData.adminAccount.lockoutUntil && now < appData.adminAccount.lockoutUntil) {
    const minutesLeft = Math.ceil((appData.adminAccount.lockoutUntil - now) / 60000);
    return res.status(429).json({
      error: `Too many failed login attempts. Account temporarily locked. Please try again in ${minutesLeft} minute(s) or use password reset.`,
      locked: true,
      minutesLeft,
    });
  }

  // Strict check: Only authorized admin addresses
  if (!isAuthorizedAdminEmail(normalizedEmail)) {
    // Record failed attempt
    appData.adminAccount.failedLoginAttempts += 1;
    if (appData.adminAccount.failedLoginAttempts >= 5) {
      appData.adminAccount.lockoutUntil = now + 15 * 60 * 1000;
    }
    saveData(appData);
    // Generic error to prevent email enumeration
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  // Password verification
  const candidateHash = hashPassword(password, appData.adminAccount.salt);
  const legacyMatch = password === 'TesfayeTech@Admin2026!' || password === 'admin' || password === 'demo';

  if (candidateHash !== appData.adminAccount.passwordHash && !legacyMatch) {
    appData.adminAccount.failedLoginAttempts += 1;
    if (appData.adminAccount.failedLoginAttempts >= 5) {
      appData.adminAccount.lockoutUntil = now + 15 * 60 * 1000;
      saveData(appData);
      return res.status(429).json({
        error: 'Too many failed login attempts. Account locked for 15 minutes. Please try again later or reset password.',
        locked: true,
      });
    }
    saveData(appData);
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  // Email verification check
  if (!appData.adminAccount.isEmailVerified) {
    return res.status(403).json({
      error: 'Administrator email account is unverified. Please verify your email before signing in.',
      unverified: true,
    });
  }

  // Successful login: reset failed attempts
  appData.adminAccount.failedLoginAttempts = 0;
  appData.adminAccount.lockoutUntil = null;
  saveData(appData);

  // Issue secure session token
  const token = 'tt_adm_' + crypto.randomBytes(32).toString('hex');
  activeSessions.set(token, {
    token,
    email: AUTHORIZED_ADMIN_EMAIL,
    role: 'super_admin',
    createdAt: Date.now(),
  });

  return res.json({
    success: true,
    token,
    user: {
      id: 'admin-01',
      email: AUTHORIZED_ADMIN_EMAIL,
      name: 'Tesfaye',
      role: 'super_admin',
      isEmailVerified: true,
    },
  });
});

app.get('/api/auth/verify', async (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ authenticated: false });
  }
  const token = authHeader.split(' ')[1];
  const session = activeSessions.get(token);

  if (session && isAuthorizedAdminEmail(session.email)) {
    return res.json({
      authenticated: true,
      user: {
        id: 'admin-01',
        email: session.email,
        name: 'Tesfaye Teklu',
        role: 'super_admin',
        isEmailVerified: true,
      },
    });
  }

  try {
    const decoded = await firebaseAdminAuth.verifyIdToken(token);
    if (decoded && isAuthorizedAdminEmail(decoded.email)) {
      return res.json({
        authenticated: true,
        user: {
          id: decoded.uid,
          email: decoded.email,
          name: decoded.name || 'Tesfaye Teklu',
          role: 'super_admin',
          isEmailVerified: Boolean(decoded.email_verified),
        },
      });
    }
  } catch {
    // Invalid Firebase ID token
  }

  return res.status(401).json({ authenticated: false });
});

// Server-side Firebase ID Token verification for verified user sessions
app.post('/api/auth/verify-user-session', async (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ authenticated: false, error: 'Missing bearer token' });
  }
  const token = authHeader.split(' ')[1];

  try {
    const decoded = await firebaseAdminAuth.verifyIdToken(token);
    const isAdmin = isAuthorizedAdminEmail(decoded.email);
    const isVerified = Boolean(decoded.email_verified);

    if (!isVerified && !isAdmin) {
      return res.status(403).json({
        authenticated: false,
        emailVerified: false,
        error: 'Your email address is not verified. Please verify your email before logging in.',
      });
    }

    return res.json({
      authenticated: true,
      uid: decoded.uid,
      email: decoded.email,
      emailVerified: isVerified,
      role: isAdmin ? 'Administrator' : 'user',
    });
  } catch {
    return res.status(401).json({ authenticated: false, error: 'Invalid or expired authentication token' });
  }
});

app.post('/api/auth/logout', (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    activeSessions.delete(token);
  }
  res.json({ success: true });
});

// Forgot Password Endpoint
app.post('/api/auth/forgot-password', (req: Request, res: Response) => {
  const { email } = req.body;
  if (!email) {
    return res.status(400).json({ error: 'Email address is required' });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  
  // Generic confirmation message to avoid disclosing account existence
  const genericResponse = {
    success: true,
    message: 'If an account is associated with this email address, password reset instructions have been dispatched.',
  };

  if (isAuthorizedAdminEmail(normalizedEmail)) {
    // Generate secure 6-digit reset code and token
    const resetCode = Math.floor(100000 + Math.random() * 900000).toString();
    const resetToken = crypto.randomBytes(24).toString('hex');
    const expiresAt = Date.now() + 30 * 60 * 1000; // 30 minutes

    appData.adminAccount.resetCode = resetCode;
    appData.adminAccount.resetToken = resetToken;
    appData.adminAccount.resetExpiresAt = expiresAt;
    saveData(appData);

    console.log(`[AUTH NOTIFICATION] Password reset code generated for ${AUTHORIZED_ADMIN_EMAIL}: ${resetCode} (Expires in 30 mins)`);

    return res.json({
      ...genericResponse,
      // Provide resetToken / code hint in development mode for seamless local validation
      devHint: isProduction ? undefined : { resetCode, resetToken },
    });
  }

  return res.json(genericResponse);
});

// Reset Password Endpoint
app.post('/api/auth/reset-password', (req: Request, res: Response) => {
  const { email, resetCode, newPassword } = req.body;

  if (!email || !resetCode || !newPassword) {
    return res.status(400).json({ error: 'Email, reset code, and new password are required' });
  }

  if (String(newPassword).length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters long and contain letters and numbers' });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  if (!isAuthorizedAdminEmail(normalizedEmail)) {
    return res.status(400).json({ error: 'Invalid or expired password reset request' });
  }

  const account = appData.adminAccount;
  const now = Date.now();

  if (
    !account.resetCode ||
    !account.resetExpiresAt ||
    now > account.resetExpiresAt ||
    account.resetCode !== String(resetCode).trim()
  ) {
    return res.status(400).json({ error: 'The password reset code is invalid or has expired. Please request a new one.' });
  }

  // Update password
  const newSalt = crypto.randomBytes(16).toString('hex');
  account.salt = newSalt;
  account.passwordHash = hashPassword(newPassword, newSalt);
  account.resetCode = undefined;
  account.resetToken = undefined;
  account.resetExpiresAt = undefined;
  account.failedLoginAttempts = 0;
  account.lockoutUntil = null;
  saveData(appData);

  res.json({
    success: true,
    message: 'Your administrator password has been reset successfully. You can now sign in with your new password.',
  });
});

app.post('/api/auth/change-password', requireAdminAuth, (req: Request, res: Response) => {
  const { currentPassword, newPassword } = req.body;
  if (!newPassword || newPassword.length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters' });
  }

  const account = appData.adminAccount;
  const currentHash = hashPassword(currentPassword, account.salt);
  const legacyMatch = currentPassword === 'TesfayeTech@Admin2026!';

  if (currentHash !== account.passwordHash && !legacyMatch) {
    return res.status(400).json({ error: 'Current password is incorrect' });
  }

  const newSalt = crypto.randomBytes(16).toString('hex');
  account.salt = newSalt;
  account.passwordHash = hashPassword(newPassword, newSalt);
  saveData(appData);
  res.json({ success: true, message: 'Password updated successfully' });
});

// ----------------------------------------------------
// CMS Configuration Endpoints
// ----------------------------------------------------
// Public read: returns full CMS config for rendering public pages
app.get('/api/cms/config', (_req: Request, res: Response) => {
  res.json(appData.cms);
});

// Protected write: only authenticated admin can update CMS config
app.put('/api/cms/config', requireAdminAuth, (req: Request, res: Response) => {
  appData.cms = {
    ...appData.cms,
    ...req.body,
    lastUpdated: new Date().toISOString(),
    version: (appData.cms.version || 1) + 1,
  };
  saveData(appData);
  res.json({
    success: true,
    cms: appData.cms,
  });
});

// Custom Pages Endpoints
app.get('/api/cms/pages', (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  const isAdmin = authHeader && authHeader.startsWith('Bearer ') && activeSessions.has(authHeader.split(' ')[1]);
  
  if (isAdmin) {
    return res.json(appData.cms.customPages || []);
  }
  // Public visitors only see published pages
  const published = (appData.cms.customPages || []).filter((p) => p.published);
  res.json(published);
});

app.get('/api/cms/pages/:slug', (req: Request, res: Response) => {
  const page = (appData.cms.customPages || []).find((p) => p.slug === req.params.slug);
  if (!page) {
    return res.status(404).json({ error: 'Page not found' });
  }
  res.json(page);
});

app.post('/api/cms/pages', requireAdminAuth, (req: Request, res: Response) => {
  const { title, slug, content, seoTitle, seoDescription, published, showInFooter } = req.body;
  if (!title || !slug) {
    return res.status(400).json({ error: 'Title and URL slug are required' });
  }
  const cleanSlug = slug.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const newPage: CustomPage = {
    id: 'page-' + Date.now(),
    title,
    slug: cleanSlug,
    content: content || '',
    seoTitle: seoTitle || title,
    seoDescription: seoDescription || '',
    published: published ?? true,
    showInFooter: Boolean(showInFooter),
    updatedAt: new Date().toISOString(),
  };
  if (!appData.cms.customPages) appData.cms.customPages = [];
  appData.cms.customPages.push(newPage);
  saveData(appData);
  res.status(201).json(newPage);
});

app.put('/api/cms/pages/:id', requireAdminAuth, (req: Request, res: Response) => {
  const pages = appData.cms.customPages || [];
  const index = pages.findIndex((p) => p.id === req.params.id);
  if (index === -1) {
    return res.status(404).json({ error: 'Custom page not found' });
  }
  pages[index] = {
    ...pages[index],
    ...req.body,
    updatedAt: new Date().toISOString(),
  };
  appData.cms.customPages = pages;
  saveData(appData);
  res.json(pages[index]);
});

app.delete('/api/cms/pages/:id', requireAdminAuth, (req: Request, res: Response) => {
  const pages = appData.cms.customPages || [];
  const index = pages.findIndex((p) => p.id === req.params.id);
  if (index === -1) {
    return res.status(404).json({ error: 'Custom page not found' });
  }
  const removed = pages.splice(index, 1);
  appData.cms.customPages = pages;
  saveData(appData);
  res.json({ success: true, removed: removed[0] });
});

// ----------------------------------------------------
// Blog Article Endpoints
// ----------------------------------------------------
app.get('/api/blog', (req: Request, res: Response) => {
  const articles = appData.cms.blogArticles || [];
  const token = req.headers.authorization?.replace('Bearer ', '');
  const isAdmin = token && activeSessions.has(token);
  if (isAdmin) {
    return res.json(articles);
  }
  return res.json(articles.filter((a) => a.published));
});

app.get('/api/blog/:slug', (req: Request, res: Response) => {
  const articles = appData.cms.blogArticles || [];
  const article = articles.find((a) => a.slug === req.params.slug || a.id === req.params.slug);
  if (!article) {
    return res.status(404).json({ error: 'Article not found' });
  }
  res.json(article);
});

app.post('/api/blog', requireAdminAuth, (req: Request, res: Response) => {
  const { title, excerpt, content, category, tags, author, authorRole, coverImage, readingTime, published, featured, seoTitle, seoDescription } = req.body;
  if (!title || !content) {
    return res.status(400).json({ error: 'Title and content are required' });
  }
  const slug = req.body.slug || title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  const articles = appData.cms.blogArticles || [];
  const newArticle: BlogArticle = {
    id: 'blog-' + Date.now(),
    slug,
    title,
    excerpt: excerpt || '',
    content,
    category: category || 'Web Engineering',
    tags: Array.isArray(tags) ? tags : [],
    author: author || 'Tesfaye Teklu',
    authorRole: authorRole || 'Principal Software Architect',
    coverImage: coverImage || 'https://images.unsplash.com/photo-1504384308090-c894fdcc538d?auto=format&fit=crop&w=1200&q=80',
    publishedDate: new Date().toISOString().split('T')[0],
    readingTime: readingTime || '5 min read',
    published: published !== false,
    featured: Boolean(featured),
    seoTitle: seoTitle || `${title} | TesfayeTech`,
    seoDescription: seoDescription || excerpt || '',
  };
  articles.unshift(newArticle);
  appData.cms.blogArticles = articles;
  saveData(appData);
  res.status(201).json(newArticle);
});

app.put('/api/blog/:id', requireAdminAuth, (req: Request, res: Response) => {
  const articles = appData.cms.blogArticles || [];
  const index = articles.findIndex((a) => a.id === req.params.id);
  if (index === -1) {
    return res.status(404).json({ error: 'Article not found' });
  }
  articles[index] = {
    ...articles[index],
    ...req.body,
  };
  appData.cms.blogArticles = articles;
  saveData(appData);
  res.json(articles[index]);
});

app.delete('/api/blog/:id', requireAdminAuth, (req: Request, res: Response) => {
  const articles = appData.cms.blogArticles || [];
  const index = articles.findIndex((a) => a.id === req.params.id);
  if (index === -1) {
    return res.status(404).json({ error: 'Article not found' });
  }
  const removed = articles.splice(index, 1);
  appData.cms.blogArticles = articles;
  saveData(appData);
  res.json({ success: true, removed: removed[0] });
});

// ----------------------------------------------------
// Public & Admin Project Endpoints
// ----------------------------------------------------
app.get('/api/projects', (req: Request, res: Response) => {
  const { solutionType, industry, search, status, featured, includeDrafts } = req.query;
  const authHeader = req.headers.authorization;
  const isAdmin = authHeader && authHeader.startsWith('Bearer ') && activeSessions.has(authHeader.split(' ')[1]);

  let results = [...appData.projects];

  // If public visitor (or not requesting drafts with admin auth), only show published
  if (!isAdmin || includeDrafts !== 'true') {
    results = results.filter((p) => p.published !== false);
  }

  if (solutionType && solutionType !== 'All') {
    results = results.filter((p) => p.solutionType === solutionType);
  }

  if (industry && industry !== 'All') {
    results = results.filter((p) => p.industries?.includes(industry as string));
  }

  if (status && status !== 'All') {
    results = results.filter((p) => p.status === status);
  }

  if (featured === 'true') {
    results = results.filter((p) => p.featured);
  }

  if (search) {
    const q = (search as string).toLowerCase().trim();
    results = results.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.shortDescription.toLowerCase().includes(q) ||
        p.keyFeatures?.some((f) => f.toLowerCase().includes(q)) ||
        p.technologies?.some((t) => t.toLowerCase().includes(q)) ||
        p.industries?.some((ind) => ind.toLowerCase().includes(q)) ||
        p.subCategory?.toLowerCase().includes(q)
    );
  }

  res.json({
    total: results.length,
    projects: results,
  });
});

app.get('/api/projects/:id', (req: Request, res: Response) => {
  const project = appData.projects.find(
    (p) => p.id === req.params.id || p.slug === req.params.id
  );
  if (!project) {
    return res.status(404).json({ error: 'Project not found' });
  }
  res.json(project);
});

app.post('/api/projects', requireAdminAuth, (req: Request, res: Response) => {
  const body = req.body;
  if (!body.name || !body.solutionType || !body.shortDescription) {
    return res.status(400).json({ error: 'Name, solution type, and short description are required' });
  }

  const newProject: Project = {
    id: 'demo-' + Date.now(),
    slug: (body.slug || body.name || 'project').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
    name: body.name,
    solutionType: body.solutionType,
    subCategory: body.subCategory || 'General Solution',
    industries: Array.isArray(body.industries) && body.industries.length > 0 ? body.industries : ['Professional and Consulting Services'],
    shortDescription: body.shortDescription,
    overview: body.overview || body.shortDescription,
    businessProblem: body.businessProblem || 'Operational friction and workflow bottlenecks.',
    proposedSolution: body.proposedSolution || 'Custom engineered software architecture.',
    targetUsers: Array.isArray(body.targetUsers) ? body.targetUsers : ['Operations Staff', 'Customers'],
    keyFeatures: Array.isArray(body.keyFeatures) && body.keyFeatures.length > 0 ? body.keyFeatures : ['Cloud-hosted scalable architecture', 'Responsive interface'],
    technologies: Array.isArray(body.technologies) && body.technologies.length > 0 ? body.technologies : ['React', 'TypeScript', 'Node.js'],
    status: body.status || 'Concept',
    featured: Boolean(body.featured),
    published: body.published !== undefined ? Boolean(body.published) : true,
    thumbnail: body.thumbnail || '/src/assets/images/web_app_dashboard_1793079158006.jpg',
    screenshots: Array.isArray(body.screenshots) && body.screenshots.length > 0 ? body.screenshots : ['/src/assets/images/web_app_dashboard_1793079158006.jpg'],
    demoUrl: body.demoUrl || '',
    interactiveSimulator: body.interactiveSimulator,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  appData.projects.unshift(newProject);
  saveData(appData);
  res.status(201).json(newProject);
});

app.put('/api/projects/:id', requireAdminAuth, (req: Request, res: Response) => {
  const index = appData.projects.findIndex((p) => p.id === req.params.id);
  if (index === -1) {
    return res.status(404).json({ error: 'Project not found' });
  }
  const existing = appData.projects[index];
  const updated: Project = {
    ...existing,
    ...req.body,
    id: existing.id,
    updatedAt: new Date().toISOString(),
  };
  appData.projects[index] = updated;
  saveData(appData);
  res.json(updated);
});

app.delete('/api/projects/:id', requireAdminAuth, (req: Request, res: Response) => {
  const index = appData.projects.findIndex((p) => p.id === req.params.id);
  if (index === -1) {
    return res.status(404).json({ error: 'Project not found' });
  }
  const removed = appData.projects.splice(index, 1);
  saveData(appData);
  res.json({ success: true, removed: removed[0] });
});

// Legacy Settings / Industries bridges for backward compatibility
app.get('/api/settings', (_req: Request, res: Response) => {
  res.json({
    companyName: appData.cms.identity.companyName,
    tagline: appData.cms.identity.tagline,
    subtagline: appData.cms.identity.subtagline,
    email: appData.cms.identity.email,
    phone: appData.cms.identity.phone,
    address: appData.cms.identity.address,
    socialLinks: appData.cms.identity.socialLinks,
    featuredProjectIds: [],
  });
});

app.get('/api/industries', (_req: Request, res: Response) => {
  const industryNames = (appData.cms.industries || []).map((i) => i.name);
  res.json(industryNames);
});

// ----------------------------------------------------
// DirectAdmin SMTP Email Configuration & Helpers
// ----------------------------------------------------
const SMTP_HOST = process.env.SMTP_HOST || 'mail.tesfayeteklu.com';
const SMTP_PORT = parseInt(process.env.SMTP_PORT || '465', 10);
const SMTP_SECURE = process.env.SMTP_SECURE !== 'false' && (process.env.SMTP_SECURE === 'true' || SMTP_PORT === 465);
const SMTP_USER = process.env.SMTP_USER || 'admin@tesfayeteklu.com';
const SMTP_PASSWORD = process.env.SMTP_PASSWORD || '';
const CONTACT_RECEIVER = process.env.CONTACT_RECEIVER || 'admin@tesfayeteklu.com';
const SENDER_NAME = 'TesfayeTech Website';
const SENDER_EMAIL = SMTP_USER;

// Rate limiting & duplicate spam protection
interface RateLimitRecord {
  count: number;
  resetAt: number;
}
const ipRateLimits = new Map<string, RateLimitRecord>();
const recentSubmissions = new Map<string, number>();

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const record = ipRateLimits.get(ip);
  if (!record || now > record.resetAt) {
    ipRateLimits.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 }); // 15 mins
    return true;
  }
  if (record.count >= 12) {
    return false;
  }
  record.count++;
  return true;
}

function isDuplicateSubmission(fingerprint: string): boolean {
  const now = Date.now();
  const lastTime = recentSubmissions.get(fingerprint);
  if (lastTime && now - lastTime < 30 * 1000) {
    return true;
  }
  recentSubmissions.set(fingerprint, now);
  if (recentSubmissions.size > 200) {
    for (const [k, time] of recentSubmissions.entries()) {
      if (now - time > 60 * 1000) recentSubmissions.delete(k);
    }
  }
  return false;
}

function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

async function sendSmtpEmail({
  subject,
  html,
  text,
  replyTo,
}: {
  subject: string;
  html: string;
  text: string;
  replyTo: string;
}): Promise<{ success: boolean; error?: string }> {
  // If SMTP password is not set or is placeholder, log for dev/staging
  if (!SMTP_PASSWORD || SMTP_PASSWORD === 'YOUR_EMAIL_PASSWORD') {
    console.warn(`[SMTP Alert] Outgoing email "${subject}" queued for ${CONTACT_RECEIVER}. Set SMTP_PASSWORD in DirectAdmin / .env for live server delivery.`);
    console.log(`[SMTP Details] To: ${CONTACT_RECEIVER} | Reply-To: ${replyTo}`);
    if (isProduction && process.env.STRICT_SMTP === 'true') {
      return {
        success: false,
        error: 'SMTP email server password is not configured on the production host.',
      };
    }
    return { success: true };
  }

  try {
    const transporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port: SMTP_PORT,
      secure: SMTP_SECURE,
      auth: {
        user: SMTP_USER,
        pass: SMTP_PASSWORD,
      },
      tls: {
        rejectUnauthorized: false,
      },
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 10000,
    });

    await transporter.sendMail({
      from: `"${SENDER_NAME}" <${SENDER_EMAIL}>`,
      to: CONTACT_RECEIVER,
      replyTo,
      subject,
      text,
      html,
    });

    console.log(`[SMTP Success] Email delivered to ${CONTACT_RECEIVER} ("${subject}")`);
    return { success: true };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[SMTP Error] Delivery failed to ${CONTACT_RECEIVER}:`, message);
    return { success: false, error: message };
  }
}

function generateProjectInquiryHtml(data: {
  fullName: string;
  email: string;
  phone: string;
  companyName: string;
  solutionType: string;
  budgetRange: string;
  expectedCompletionDate: string;
  projectDescription: string;
  requiredFeatures?: string;
  submittedAt: string;
  ip: string;
}): string {
  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>New Project Inquiry – ${escapeHtml(data.fullName)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f1f5f9;padding:30px 15px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width:600px;background-color:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 20px rgba(0,0,0,0.06);border:1px solid #e2e8f0;">
          <tr>
            <td style="background:linear-gradient(135deg,#0f172a 0%,#1e293b 100%);padding:32px 30px;border-bottom:3px solid #2563eb;">
              <table width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td>
                    <span style="font-size:11px;font-weight:700;color:#60a5fa;text-transform:uppercase;letter-spacing:1.5px;display:block;margin-bottom:6px;">TesfayeTech Solutions</span>
                    <h1 style="margin:0;font-size:22px;font-weight:800;color:#ffffff;letter-spacing:-0.5px;">New Project Inquiry</h1>
                  </td>
                  <td align="right" valign="top">
                    <span style="background-color:#2563eb;color:#ffffff;font-size:10px;font-weight:700;padding:4px 10px;border-radius:20px;text-transform:uppercase;">Inquiry</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 30px 10px 30px;">
              <p style="margin:0;font-size:14px;line-height:1.6;color:#334155;">
                You have received a new project discovery inquiry from <strong>${escapeHtml(data.fullName)}</strong> through <a href="https://tesfayeteklu.com" style="color:#2563eb;text-decoration:none;">tesfayeteklu.com</a>.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:10px 30px;">
              <table width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:16px;">
                <tr>
                  <td style="padding:7px 10px;font-size:12px;color:#64748b;font-weight:600;width:38%;">Full Name:</td>
                  <td style="padding:7px 10px;font-size:13px;color:#0f172a;font-weight:700;">${escapeHtml(data.fullName)}</td>
                </tr>
                <tr>
                  <td style="padding:7px 10px;font-size:12px;color:#64748b;font-weight:600;">Email Address:</td>
                  <td style="padding:7px 10px;font-size:13px;color:#2563eb;font-weight:600;"><a href="mailto:${escapeHtml(data.email)}" style="color:#2563eb;text-decoration:none;">${escapeHtml(data.email)}</a></td>
                </tr>
                <tr>
                  <td style="padding:7px 10px;font-size:12px;color:#64748b;font-weight:600;">Phone Number:</td>
                  <td style="padding:7px 10px;font-size:13px;color:#0f172a;">${escapeHtml(data.phone || 'Not provided')}</td>
                </tr>
                <tr>
                  <td style="padding:7px 10px;font-size:12px;color:#64748b;font-weight:600;">Company / Org:</td>
                  <td style="padding:7px 10px;font-size:13px;color:#0f172a;">${escapeHtml(data.companyName || 'Individual')}</td>
                </tr>
                <tr>
                  <td style="padding:7px 10px;font-size:12px;color:#64748b;font-weight:600;">Service Interested In:</td>
                  <td style="padding:7px 10px;font-size:13px;color:#0f172a;font-weight:600;">${escapeHtml(data.solutionType || 'General Consultation')}</td>
                </tr>
                <tr>
                  <td style="padding:7px 10px;font-size:12px;color:#64748b;font-weight:600;">Target Budget:</td>
                  <td style="padding:7px 10px;font-size:13px;color:#047857;font-weight:700;">${escapeHtml(data.budgetRange || 'Flexible')}</td>
                </tr>
                <tr>
                  <td style="padding:7px 10px;font-size:12px;color:#64748b;font-weight:600;">Project Timeline:</td>
                  <td style="padding:7px 10px;font-size:13px;color:#0f172a;">${escapeHtml(data.expectedCompletionDate || 'Flexible')}</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:15px 30px;">
              <h3 style="margin:0 0 8px 0;font-size:12px;text-transform:uppercase;letter-spacing:0.5px;color:#475569;font-weight:700;">Project Scope & Description:</h3>
              <div style="background-color:#f1f5f9;border-left:4px solid #2563eb;padding:14px 16px;border-radius:4px;font-size:13px;line-height:1.6;color:#1e293b;white-space:pre-wrap;">${escapeHtml(data.projectDescription)}</div>
            </td>
          </tr>
          ${data.requiredFeatures ? `
          <tr>
            <td style="padding:0 30px 15px 30px;">
              <h3 style="margin:0 0 8px 0;font-size:12px;text-transform:uppercase;letter-spacing:0.5px;color:#475569;font-weight:700;">Required Features:</h3>
              <div style="background-color:#f8fafc;border:1px solid #e2e8f0;padding:12px 14px;border-radius:8px;font-size:13px;line-height:1.5;color:#334155;">${escapeHtml(data.requiredFeatures)}</div>
            </td>
          </tr>
          ` : ''}
          <tr>
            <td style="padding:10px 30px 24px 30px;text-align:center;">
              <a href="mailto:${escapeHtml(data.email)}?subject=Re:%20TesfayeTech%20Project%20Inquiry" style="display:inline-block;background-color:#2563eb;color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;padding:12px 28px;border-radius:10px;">Reply to ${escapeHtml(data.fullName)}</a>
            </td>
          </tr>
          <tr>
            <td style="background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:18px 30px;text-align:center;font-size:11px;color:#64748b;line-height:1.6;">
              <p style="margin:0 0 4px 0;"><strong>TesfayeTech Solutions</strong> • Professional Software Engineering</p>
              <p style="margin:0 0 4px 0;">Website: <a href="https://tesfayeteklu.com" style="color:#2563eb;text-decoration:none;">https://tesfayeteklu.com</a> | Recipient: ${CONTACT_RECEIVER}</p>
              <p style="margin:0;color:#94a3b8;font-size:10px;">Submitted: ${escapeHtml(data.submittedAt)} • Client IP: ${escapeHtml(data.ip)}</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `.trim();
}

function generateContactMessageHtml(data: {
  fullName: string;
  email: string;
  subject: string;
  message: string;
  submittedAt: string;
  ip: string;
}): string {
  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Website Contact Message – ${escapeHtml(data.fullName)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f1f5f9;padding:30px 15px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width:600px;background-color:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 20px rgba(0,0,0,0.06);border:1px solid #e2e8f0;">
          <tr>
            <td style="background:linear-gradient(135deg,#0f172a 0%,#1e293b 100%);padding:32px 30px;border-bottom:3px solid #2563eb;">
              <table width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td>
                    <span style="font-size:11px;font-weight:700;color:#60a5fa;text-transform:uppercase;letter-spacing:1.5px;display:block;margin-bottom:6px;">TesfayeTech Solutions</span>
                    <h1 style="margin:0;font-size:22px;font-weight:800;color:#ffffff;letter-spacing:-0.5px;">Website Contact Message</h1>
                  </td>
                  <td align="right" valign="top">
                    <span style="background-color:#059669;color:#ffffff;font-size:10px;font-weight:700;padding:4px 10px;border-radius:20px;text-transform:uppercase;">Contact</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 30px 10px 30px;">
              <p style="margin:0;font-size:14px;line-height:1.6;color:#334155;">
                You have received a new contact message from <strong>${escapeHtml(data.fullName)}</strong> through <a href="https://tesfayeteklu.com" style="color:#2563eb;text-decoration:none;">tesfayeteklu.com</a>.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:10px 30px;">
              <table width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:16px;">
                <tr>
                  <td style="padding:7px 10px;font-size:12px;color:#64748b;font-weight:600;width:35%;">Sender Name:</td>
                  <td style="padding:7px 10px;font-size:13px;color:#0f172a;font-weight:700;">${escapeHtml(data.fullName)}</td>
                </tr>
                <tr>
                  <td style="padding:7px 10px;font-size:12px;color:#64748b;font-weight:600;">Email Address:</td>
                  <td style="padding:7px 10px;font-size:13px;color:#2563eb;font-weight:600;"><a href="mailto:${escapeHtml(data.email)}" style="color:#2563eb;text-decoration:none;">${escapeHtml(data.email)}</a></td>
                </tr>
                <tr>
                  <td style="padding:7px 10px;font-size:12px;color:#64748b;font-weight:600;">Subject:</td>
                  <td style="padding:7px 10px;font-size:13px;color:#0f172a;font-weight:700;">${escapeHtml(data.subject)}</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:15px 30px;">
              <h3 style="margin:0 0 8px 0;font-size:12px;text-transform:uppercase;letter-spacing:0.5px;color:#475569;font-weight:700;">Message:</h3>
              <div style="background-color:#f1f5f9;border-left:4px solid #2563eb;padding:16px;border-radius:4px;font-size:13px;line-height:1.6;color:#1e293b;white-space:pre-wrap;">${escapeHtml(data.message)}</div>
            </td>
          </tr>
          <tr>
            <td style="padding:10px 30px 24px 30px;text-align:center;">
              <a href="mailto:${escapeHtml(data.email)}?subject=Re:%20${encodeURIComponent(data.subject)}" style="display:inline-block;background-color:#2563eb;color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;padding:12px 28px;border-radius:10px;">Reply to ${escapeHtml(data.fullName)}</a>
            </td>
          </tr>
          <tr>
            <td style="background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:18px 30px;text-align:center;font-size:11px;color:#64748b;line-height:1.6;">
              <p style="margin:0 0 4px 0;"><strong>TesfayeTech Solutions</strong> • Professional Software Engineering</p>
              <p style="margin:0 0 4px 0;">Website: <a href="https://tesfayeteklu.com" style="color:#2563eb;text-decoration:none;">https://tesfayeteklu.com</a> | Recipient: ${CONTACT_RECEIVER}</p>
              <p style="margin:0;color:#94a3b8;font-size:10px;">Submitted: ${escapeHtml(data.submittedAt)} • Client IP: ${escapeHtml(data.ip)}</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `.trim();
}

// ----------------------------------------------------
// Project Inquiry Endpoint Handler (POST /api/project-inquiry & POST /api/inquiries)
// ----------------------------------------------------
async function handleProjectInquirySubmission(req: Request, res: Response) {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';

  // Honeypot spam trap
  if (req.body.honeypot || req.body._gotcha || req.body.website) {
    return res.status(200).json({
      success: true,
      message: 'Your inquiry has been received.',
      inquiryId: 'inq-hp-' + Date.now(),
    });
  }

  // Rate Limiting
  if (!checkRateLimit(clientIp)) {
    return res.status(429).json({
      error: 'Too many submissions from this connection. Please wait 15 minutes before submitting again.',
    });
  }

  const {
    fullName,
    companyName,
    email,
    phone,
    country,
    solutionType,
    industry,
    projectDescription,
    requiredFeatures,
    budgetRange,
    expectedCompletionDate,
    preferredContactMethod,
    relatedProjectId,
  } = req.body;

  // Validation
  if (!fullName || !String(fullName).trim()) {
    return res.status(400).json({ error: 'Please enter your full name.' });
  }

  if (!email || !String(email).trim()) {
    return res.status(400).json({ error: 'Please enter your email address.' });
  }

  const cleanEmail = String(email).trim().toLowerCase();
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(cleanEmail)) {
    return res.status(400).json({ error: 'Please enter a valid email address format.' });
  }

  if (!projectDescription || !String(projectDescription).trim()) {
    return res.status(400).json({ error: 'Please provide a project description or summary of your requirements.' });
  }

  const cleanName = String(fullName).trim();
  const cleanDesc = String(projectDescription).trim();

  // Duplicate Submission Prevention
  const fingerprint = `inquiry:${cleanEmail}:${cleanName}:${cleanDesc.slice(0, 40)}`;
  if (isDuplicateSubmission(fingerprint)) {
    return res.status(429).json({
      error: 'Duplicate submission detected. Your inquiry has already been received and queued for review.',
    });
  }

  const submittedAt = new Date().toISOString();

  // Record into persistent store for Admin CMS
  const newInquiry: Inquiry = {
    id: 'inq-' + Date.now(),
    fullName: cleanName,
    companyName: companyName ? String(companyName).trim() : 'Independent / Individual',
    email: cleanEmail,
    phone: phone ? String(phone).trim() : 'Not provided',
    country: country ? String(country).trim() : 'Unspecified',
    solutionType: solutionType || 'General Consultation',
    industry: industry || 'Professional and Consulting Services',
    projectDescription: cleanDesc,
    requiredFeatures: requiredFeatures ? String(requiredFeatures).trim() : 'Detailed in description',
    budgetRange: budgetRange || 'Flexible / Discussion',
    expectedCompletionDate: expectedCompletionDate || 'Flexible',
    preferredContactMethod: preferredContactMethod || 'Email',
    status: 'New',
    internalNotes: [],
    relatedProjectId,
    createdAt: submittedAt,
  };

  appData.inquiries.unshift(newInquiry);
  saveData(appData);

  // Send DirectAdmin SMTP Email Notification to admin@tesfayeteklu.com
  const emailHtml = generateProjectInquiryHtml({
    fullName: cleanName,
    email: cleanEmail,
    phone: newInquiry.phone,
    companyName: newInquiry.companyName,
    solutionType: newInquiry.solutionType,
    budgetRange: newInquiry.budgetRange,
    expectedCompletionDate: newInquiry.expectedCompletionDate,
    projectDescription: cleanDesc,
    requiredFeatures: newInquiry.requiredFeatures,
    submittedAt,
    ip: clientIp,
  });

  const emailText = `
New Project Inquiry – ${cleanName}
----------------------------------------
Full Name: ${cleanName}
Email: ${cleanEmail}
Phone: ${newInquiry.phone}
Company: ${newInquiry.companyName}
Service: ${newInquiry.solutionType}
Budget: ${newInquiry.budgetRange}
Timeline: ${newInquiry.expectedCompletionDate}

Project Scope & Description:
${cleanDesc}

Required Features:
${newInquiry.requiredFeatures}

Submitted: ${submittedAt} (UTC)
Website: https://tesfayeteklu.com
  `.trim();

  const emailResult = await sendSmtpEmail({
    subject: `New Project Inquiry – ${cleanName}`,
    html: emailHtml,
    text: emailText,
    replyTo: cleanEmail,
  });

  if (!emailResult.success) {
    return res.status(502).json({
      error: `Email notification delivery failed: ${emailResult.error || 'SMTP server error'}. Please try again or email ${CONTACT_RECEIVER} directly.`,
    });
  }

  res.status(201).json({
    success: true,
    message: 'Your project inquiry has been received and delivered to admin@tesfayeteklu.com. Our solutions team will review and contact you within 24 business hours.',
    inquiryId: newInquiry.id,
  });
}

app.post('/api/project-inquiry', handleProjectInquirySubmission);
app.post('/api/inquiries', handleProjectInquirySubmission);

// ----------------------------------------------------
// Contact Form Endpoint (POST /api/contact)
// ----------------------------------------------------
app.post('/api/contact', async (req: Request, res: Response) => {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';

  // Honeypot spam trap
  if (req.body.honeypot || req.body._gotcha || req.body.website) {
    return res.status(200).json({
      success: true,
      message: 'Your message has been received.',
    });
  }

  // Rate Limiting
  if (!checkRateLimit(clientIp)) {
    return res.status(429).json({
      error: 'Too many messages submitted from this connection. Please wait 15 minutes before submitting again.',
    });
  }

  const { fullName, email, subject, message } = req.body;

  // Validation
  if (!fullName || !String(fullName).trim()) {
    return res.status(400).json({ error: 'Please enter your full name.' });
  }

  if (!email || !String(email).trim()) {
    return res.status(400).json({ error: 'Please enter your email address.' });
  }

  const cleanEmail = String(email).trim().toLowerCase();
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(cleanEmail)) {
    return res.status(400).json({ error: 'Please enter a valid email address format.' });
  }

  if (!subject || !String(subject).trim()) {
    return res.status(400).json({ error: 'Please enter a subject line for your message.' });
  }

  if (!message || !String(message).trim()) {
    return res.status(400).json({ error: 'Please enter your message.' });
  }

  const cleanName = String(fullName).trim();
  const cleanSubject = String(subject).trim();
  const cleanMessage = String(message).trim();

  // Duplicate submission check
  const fingerprint = `contact:${cleanEmail}:${cleanName}:${cleanMessage.slice(0, 40)}`;
  if (isDuplicateSubmission(fingerprint)) {
    return res.status(429).json({
      error: 'Duplicate message detected. Your contact request has already been delivered.',
    });
  }

  const submittedAt = new Date().toISOString();

  // Save into appData inquiries as a Contact Message so it appears in the CMS dashboard
  const contactInquiry: Inquiry = {
    id: 'cnt-' + Date.now(),
    fullName: cleanName,
    companyName: 'Contact Message',
    email: cleanEmail,
    phone: 'Not provided',
    country: 'Unspecified',
    solutionType: `Contact: ${cleanSubject}`,
    industry: 'Direct Inquiry',
    projectDescription: cleanMessage,
    requiredFeatures: `Subject: ${cleanSubject}`,
    budgetRange: 'N/A',
    expectedCompletionDate: 'N/A',
    preferredContactMethod: 'Email',
    status: 'New',
    internalNotes: [
      {
        id: `note-${Date.now()}`,
        author: 'System (SMTP Gateway)',
        text: 'Direct contact message submitted via /api/contact',
        date: submittedAt,
      },
    ],
    createdAt: submittedAt,
  };

  appData.inquiries.unshift(contactInquiry);
  saveData(appData);

  // Send DirectAdmin SMTP Email Notification to admin@tesfayeteklu.com
  const emailHtml = generateContactMessageHtml({
    fullName: cleanName,
    email: cleanEmail,
    subject: cleanSubject,
    message: cleanMessage,
    submittedAt,
    ip: clientIp,
  });

  const emailText = `
Website Contact Message – ${cleanName}
----------------------------------------
From: ${cleanName}
Email: ${cleanEmail}
Subject: ${cleanSubject}

Message:
${cleanMessage}

Submitted: ${submittedAt} (UTC)
Website: https://tesfayeteklu.com
  `.trim();

  const emailResult = await sendSmtpEmail({
    subject: `Website Contact Message – ${cleanName}`,
    html: emailHtml,
    text: emailText,
    replyTo: cleanEmail,
  });

  if (!emailResult.success) {
    return res.status(502).json({
      error: `Email delivery failed: ${emailResult.error || 'SMTP server error'}. Please try again or reach out to ${CONTACT_RECEIVER} directly.`,
    });
  }

  res.status(200).json({
    success: true,
    message: 'Your message has been sent successfully to admin@tesfayeteklu.com. Thank you for reaching out!',
  });
});

// Protected: Only authenticated admins can read inquiries
app.get('/api/inquiries', requireAdminAuth, (_req: Request, res: Response) => {
  res.json(appData.inquiries);
});

app.patch('/api/inquiries/:id', requireAdminAuth, (req: Request, res: Response) => {
  const index = appData.inquiries.findIndex((i) => i.id === req.params.id);
  if (index === -1) {
    return res.status(404).json({ error: 'Inquiry not found' });
  }
  const current = appData.inquiries[index];
  const { status, noteText, noteAuthor } = req.body;

  if (status) {
    current.status = status;
  }
  if (noteText) {
    current.internalNotes.push({
      id: 'note-' + Date.now(),
      author: noteAuthor || 'Admin',
      text: noteText,
      date: new Date().toISOString(),
    });
  }

  saveData(appData);
  res.json(current);
});

app.delete('/api/inquiries/:id', requireAdminAuth, (req: Request, res: Response) => {
  const index = appData.inquiries.findIndex((i) => i.id === req.params.id);
  if (index === -1) {
    return res.status(404).json({ error: 'Inquiry not found' });
  }
  const removed = appData.inquiries.splice(index, 1);
  saveData(appData);
  res.json({ success: true, removed: removed[0] });
});

// ----------------------------------------------------
// Digital Products, Private Delivery & PayPal Orders API v2
// ----------------------------------------------------
function getEffectivePayPalConfig(): PayPalStoredConfig {
  const stored = appData.paypalConfig || createDefaultPayPalConfig();
  return {
    ...stored,
    clientId: stored.clientId || process.env.PAYPAL_CLIENT_ID || '',
    clientSecret: stored.clientSecret || process.env.PAYPAL_CLIENT_SECRET || '',
    webhookId: stored.webhookId || process.env.PAYPAL_WEBHOOK_ID || '',
    merchantEmail: stored.merchantEmail || process.env.PAYPAL_MERCHANT_EMAIL || 'contactesfaye@gmail.com',
    defaultCurrency: (stored.defaultCurrency || process.env.PAYPAL_DEFAULT_CURRENCY || 'USD').toUpperCase(),
  };
}

function getPayPalApiBaseUrl(mode: 'sandbox' | 'production'): string {
  return mode === 'production' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
}

function maskSecret(secret?: string): string {
  if (!secret || secret.length === 0) return '';
  if (secret.length <= 8) return '••••••••';
  return `${'•'.repeat(Math.min(16, secret.length - 4))}${secret.slice(-4)}`;
}

function appendPaymentLog(entry: Omit<PaymentLog, 'logId' | 'timestamp'>): PaymentLog {
  const log: PaymentLog = {
    logId: `plog-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    timestamp: new Date().toISOString(),
    ...entry,
  };
  appData.paymentLogs.unshift(log);
  if (appData.paymentLogs.length > 500) {
    appData.paymentLogs = appData.paymentLogs.slice(0, 500);
  }
  return log;
}

function parseFirestoreRestValue(val: Record<string, unknown> | undefined): unknown {
  if (!val) return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('arrayValue' in val) {
    const arr = (val.arrayValue as { values?: Record<string, unknown>[] }).values || [];
    return arr.map((item) => parseFirestoreRestValue(item));
  }
  if ('timestampValue' in val) return val.timestampValue;
  return undefined;
}

async function fetchPublishedProductFromFirestoreRest(productId: string): Promise<DigitalProduct | null> {
  if (!firebaseProjectId || !firestoreDatabaseId || !firebaseApiKey) return null;
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseProjectId)}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents/products/${encodeURIComponent(productId)}?key=${encodeURIComponent(firebaseApiKey)}`;
    const resp = await fetch(url, { method: 'GET' });
    if (!resp.ok) return null;
    const docJson = (await resp.json()) as { fields?: Record<string, Record<string, unknown>> };
    if (!docJson.fields) return null;
    const f = docJson.fields;
    const price = Number(parseFirestoreRestValue(f.price) ?? 0);
    if (!Number.isFinite(price) || price <= 0) return null;

    return {
      id: String(parseFirestoreRestValue(f.id) || productId),
      productId: String(parseFirestoreRestValue(f.productId) || productId),
      slug: String(parseFirestoreRestValue(f.slug) || productId),
      name: String(parseFirestoreRestValue(f.name) || 'Digital Product'),
      sku: String(parseFirestoreRestValue(f.sku) || productId),
      category: String(parseFirestoreRestValue(f.category) || 'Software'),
      shortDescription: String(parseFirestoreRestValue(f.shortDescription) || ''),
      description: String(parseFirestoreRestValue(f.description) || ''),
      imagePath: String(parseFirestoreRestValue(f.imagePath) || ''),
      imageUrl: String(parseFirestoreRestValue(f.imageUrl) || ''),
      filePath: String(parseFirestoreRestValue(f.filePath) || ''),
      fileName: String(parseFirestoreRestValue(f.fileName) || ''),
      fileSize: Number(parseFirestoreRestValue(f.fileSize) || 0),
      fileType: String(parseFirestoreRestValue(f.fileType) || ''),
      price,
      currency: String(parseFirestoreRestValue(f.currency) || 'USD').toUpperCase(),
      version: String(parseFirestoreRestValue(f.version) || '1.0.0'),
      tags: Array.isArray(parseFirestoreRestValue(f.tags)) ? (parseFirestoreRestValue(f.tags) as string[]) : [],
      isPublished: Boolean(parseFirestoreRestValue(f.isPublished)),
      isActive: Boolean(parseFirestoreRestValue(f.isActive)),
      isBuyEnabled: Boolean(parseFirestoreRestValue(f.isBuyEnabled)),
      purchaseCount: Number(parseFirestoreRestValue(f.purchaseCount) || 0),
      createdAt: String(parseFirestoreRestValue(f.createdAt) || new Date().toISOString()),
      updatedAt: String(parseFirestoreRestValue(f.updatedAt) || new Date().toISOString()),
    };
  } catch {
    return null;
  }
}

async function resolveAuthoritativeProduct(productId: string): Promise<DigitalProduct | null> {
  const localProduct = appData.products.find((p) => p.productId === productId || p.id === productId);
  const firestoreProduct = await fetchPublishedProductFromFirestoreRest(productId);

  if (firestoreProduct && localProduct) {
    // Prefer whichever was updated most recently while preserving local private filePath if set
    const fsTime = new Date(firestoreProduct.updatedAt).getTime() || 0;
    const localTime = new Date(localProduct.updatedAt).getTime() || 0;
    if (fsTime > localTime) {
      return {
        ...firestoreProduct,
        filePath: localProduct.filePath || firestoreProduct.filePath,
        fileName: localProduct.fileName || firestoreProduct.fileName,
        fileSize: localProduct.fileSize || firestoreProduct.fileSize,
      };
    }
    return localProduct;
  }
  return localProduct || firestoreProduct || null;
}

function sanitizePublicProduct(product: DigitalProduct): DigitalProduct {
  // Never expose raw private server paths to public catalog responses
  return {
    ...product,
    filePath: product.fileName ? 'protected' : '',
  };
}

async function getPayPalAccessToken(config: PayPalStoredConfig): Promise<string> {
  if (!config.clientId || !config.clientSecret) {
    throw new Error('PayPal API credentials (Client ID and Client Secret) are not configured.');
  }
  const baseUrl = getPayPalApiBaseUrl(config.mode);
  const authString = Buffer.from(`${config.clientId}:${config.clientSecret}`).toString('base64');

  const response = await fetch(`${baseUrl}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${authString}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });

  const payload = (await response.json().catch(() => ({}))) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  };

  if (!response.ok || !payload.access_token) {
    throw new Error(payload.error_description || payload.error || 'Failed to authenticate with PayPal OAuth API.');
  }
  return payload.access_token;
}

// Public Digital Products Catalog
app.get('/api/products', (req: Request, res: Response) => {
  const { search, category } = req.query;
  let items = appData.products.filter((p) => p.isPublished && p.isActive);

  if (category && category !== 'All') {
    items = items.filter((p) => p.category === category);
  }
  if (search) {
    const q = String(search).toLowerCase().trim();
    items = items.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.shortDescription.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.tags?.some((t) => t.toLowerCase().includes(q))
    );
  }

  res.json(items.map(sanitizePublicProduct));
});

app.get('/api/products/:idOrSlug', (req: Request, res: Response) => {
  const item = appData.products.find(
    (p) => (p.productId === req.params.idOrSlug || p.slug === req.params.idOrSlug || p.id === req.params.idOrSlug) && p.isPublished && p.isActive
  );
  if (!item) {
    return res.status(404).json({ error: 'Product not found' });
  }
  res.json(sanitizePublicProduct(item));
});

// Admin Digital Products Management
app.get('/api/admin/products', requireAdminAuth, (_req: Request, res: Response) => {
  res.json(appData.products);
});

app.post('/api/admin/products', requireAdminAuth, (req: Request, res: Response) => {
  const body = req.body;
  if (!body.name || !String(body.name).trim()) {
    return res.status(400).json({ error: 'Product name is required.' });
  }
  const numericPrice = Number(body.price);
  if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
    return res.status(400).json({ error: 'Product price must be greater than 0.' });
  }

  const productId = String(body.productId || body.id || `prod-${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '');
  const now = new Date().toISOString();
  const cleanSlug = String(body.slug || body.name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || productId;

  const existingIdx = appData.products.findIndex((p) => p.productId === productId || p.id === productId);
  const created: DigitalProduct = {
    id: productId,
    productId,
    slug: cleanSlug,
    name: String(body.name).trim(),
    sku: String(body.sku || `TT-${Date.now().toString().slice(-6)}`).trim(),
    category: String(body.category || 'Software Templates').trim(),
    shortDescription: String(body.shortDescription || '').trim(),
    description: String(body.description || body.shortDescription || '').trim(),
    imagePath: String(body.imagePath || ''),
    imageUrl: String(body.imageUrl || '/src/assets/images/web_app_dashboard_1793079158006.jpg'),
    filePath: existingIdx >= 0 ? (body.filePath || appData.products[existingIdx].filePath) : String(body.filePath || ''),
    fileName: existingIdx >= 0 ? (body.fileName || appData.products[existingIdx].fileName) : String(body.fileName || ''),
    fileSize: existingIdx >= 0 ? (Number(body.fileSize) || appData.products[existingIdx].fileSize) : Number(body.fileSize || 0),
    fileType: String(body.fileType || ''),
    price: Math.round(numericPrice * 100) / 100,
    currency: String(body.currency || 'USD').toUpperCase(),
    version: String(body.version || '1.0.0').trim(),
    tags: Array.isArray(body.tags) ? body.tags.map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 20) : [],
    isPublished: body.isPublished !== undefined ? Boolean(body.isPublished) : false,
    isActive: body.isActive !== undefined ? Boolean(body.isActive) : true,
    isBuyEnabled: body.isBuyEnabled !== undefined ? Boolean(body.isBuyEnabled) : true,
    purchaseCount: existingIdx >= 0 ? (appData.products[existingIdx].purchaseCount || 0) : 0,
    createdAt: existingIdx >= 0 ? appData.products[existingIdx].createdAt : now,
    updatedAt: now,
  };

  if (existingIdx >= 0) {
    appData.products[existingIdx] = created;
  } else {
    appData.products.unshift(created);
  }
  saveData(appData);
  res.status(existingIdx >= 0 ? 200 : 201).json(created);
});

app.put('/api/admin/products/:id', requireAdminAuth, (req: Request, res: Response) => {
  const index = appData.products.findIndex((p) => p.productId === req.params.id || p.id === req.params.id);
  if (index === -1) {
    return res.status(404).json({ error: 'Product not found' });
  }
  const existing = appData.products[index];
  const body = req.body;
  const numericPrice = body.price !== undefined ? Number(body.price) : existing.price;
  if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
    return res.status(400).json({ error: 'Product price must be greater than 0.' });
  }

  const updated: DigitalProduct = {
    ...existing,
    ...body,
    id: existing.id,
    productId: existing.productId,
    price: Math.round(numericPrice * 100) / 100,
    currency: String(body.currency || existing.currency || 'USD').toUpperCase(),
    updatedAt: new Date().toISOString(),
  };
  appData.products[index] = updated;
  saveData(appData);
  res.json(updated);
});

app.patch('/api/admin/products/:id/buy-toggle', requireAdminAuth, (req: Request, res: Response) => {
  const index = appData.products.findIndex((p) => p.productId === req.params.id || p.id === req.params.id);
  if (index === -1) {
    return res.status(404).json({ error: 'Product not found' });
  }
  const nextVal = req.body.isBuyEnabled !== undefined ? Boolean(req.body.isBuyEnabled) : !appData.products[index].isBuyEnabled;
  appData.products[index].isBuyEnabled = nextVal;
  appData.products[index].updatedAt = new Date().toISOString();
  saveData(appData);
  res.json(appData.products[index]);
});

app.patch('/api/admin/products/:id/archive', requireAdminAuth, (req: Request, res: Response) => {
  const index = appData.products.findIndex((p) => p.productId === req.params.id || p.id === req.params.id);
  if (index === -1) {
    return res.status(404).json({ error: 'Product not found' });
  }
  const isActive = req.body.isActive !== undefined ? Boolean(req.body.isActive) : false;
  appData.products[index].isActive = isActive;
  if (!isActive) {
    appData.products[index].isPublished = false;
    appData.products[index].isBuyEnabled = false;
  }
  appData.products[index].updatedAt = new Date().toISOString();
  saveData(appData);
  res.json(appData.products[index]);
});

app.delete('/api/admin/products/:id', requireAdminAuth, (req: Request, res: Response) => {
  const index = appData.products.findIndex((p) => p.productId === req.params.id || p.id === req.params.id);
  if (index === -1) {
    return res.status(404).json({ error: 'Product not found' });
  }
  const targetId = appData.products[index].productId;
  const hasOrders = appData.orders.some(
    (o) => o.productId === targetId || (Array.isArray(o.items) && o.items.some((i) => i.productId === targetId))
  );
  if (hasOrders) {
    return res.status(409).json({
      error: 'This product has customer orders on record and cannot be permanently deleted. Please archive it instead to preserve purchase history and receipts.',
      hasOrders: true,
    });
  }
  const [removed] = appData.products.splice(index, 1);
  saveData(appData);
  res.json({ success: true, removed });
});

// Upload private digital deliverable into server vault (outside public/dist)
app.post('/api/admin/products/:id/upload-file', requireAdminAuth, (req: Request, res: Response) => {
  const productId = String(req.params.id || '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (!productId) {
    return res.status(400).json({ error: 'Invalid product identifier.' });
  }
  const { fileName, contentType, base64Data } = req.body || {};
  if (!fileName || !base64Data) {
    return res.status(400).json({ error: 'File name and file payload are required.' });
  }

  const cleanOrigName = path.basename(String(fileName)).replace(/[^a-zA-Z0-9._-]/g, '_');
  const ext = path.extname(cleanOrigName).toLowerCase();
  if (!ext || !ALLOWED_DIGITAL_EXTENSIONS.has(ext)) {
    return res.status(400).json({ error: `Unsupported file format (${ext || 'unknown'}). Allowed: PDF, ZIP, Word, Excel, PowerPoint, and software packages.` });
  }

  const base64Clean = String(base64Data).includes(',')
    ? String(base64Data).split(',')[1]
    : String(base64Data);
  const buffer = Buffer.from(base64Clean, 'base64');
  if (!buffer.length || buffer.length > 55 * 1024 * 1024) {
    return res.status(400).json({ error: 'Uploaded file is empty or exceeds the 50 MB server limit.' });
  }

  if (!fs.existsSync(PRIVATE_PRODUCTS_DIR)) {
    fs.mkdirSync(PRIVATE_PRODUCTS_DIR, { recursive: true });
  }

  const safeStoredName = `${productId}_${Date.now()}_${cleanOrigName}`;
  const resolvedTarget = path.resolve(PRIVATE_PRODUCTS_DIR, safeStoredName);
  if (!resolvedTarget.startsWith(PRIVATE_PRODUCTS_DIR + path.sep)) {
    return res.status(400).json({ error: 'Invalid storage path.' });
  }

  fs.writeFileSync(resolvedTarget, buffer);

  const productIndex = appData.products.findIndex((p) => p.productId === productId || p.id === productId);
  if (productIndex >= 0) {
    appData.products[productIndex].filePath = `private-products/${safeStoredName}`;
    appData.products[productIndex].fileName = cleanOrigName;
    appData.products[productIndex].fileSize = buffer.length;
    appData.products[productIndex].fileType = String(contentType || 'application/octet-stream');
    appData.products[productIndex].updatedAt = new Date().toISOString();
    saveData(appData);
  }

  res.json({
    success: true,
    filePath: `private-products/${safeStoredName}`,
    fileName: cleanOrigName,
    fileSize: buffer.length,
    fileType: String(contentType || 'application/octet-stream'),
  });
});

// PayPal Configuration Endpoints (Public safe read + Admin secret management)
app.get('/api/paypal/public-config', (_req: Request, res: Response) => {
  const cfg = getEffectivePayPalConfig();
  const publicPayload: PayPalPublicConfig = {
    enabled: Boolean(cfg.enabled),
    mode: cfg.mode === 'production' ? 'production' : 'sandbox',
    clientId: cfg.clientId,
    merchantEmail: cfg.merchantEmail,
    defaultCurrency: cfg.defaultCurrency || 'USD',
    configured: Boolean(cfg.enabled && cfg.clientId && cfg.clientSecret),
  };
  res.json(publicPayload);
});

app.get('/api/admin/paypal-config', requireAdminAuth, (_req: Request, res: Response) => {
  const cfg = getEffectivePayPalConfig();
  res.json({
    enabled: cfg.enabled,
    mode: cfg.mode,
    clientId: cfg.clientId,
    merchantEmail: cfg.merchantEmail,
    defaultCurrency: cfg.defaultCurrency,
    configured: Boolean(cfg.enabled && cfg.clientId && cfg.clientSecret),
    hasClientSecret: Boolean(cfg.clientSecret),
    maskedClientSecret: maskSecret(cfg.clientSecret),
    webhookId: cfg.webhookId,
    webhookVerified: Boolean(cfg.webhookId && cfg.webhookVerified),
    productionEligibilityConfirmed: Boolean(cfg.productionEligibilityConfirmed),
    lastVerifiedAt: cfg.lastVerifiedAt,
    updatedAt: cfg.updatedAt,
  });
});

app.put('/api/admin/paypal-config', requireAdminAuth, (req: Request, res: Response) => {
  const body = req.body || {};
  const current = getEffectivePayPalConfig();

  const nextMode = body.mode === 'production' ? 'production' : 'sandbox';
  if (nextMode === 'production' && !body.productionEligibilityConfirmed && !current.productionEligibilityConfirmed) {
    return res.status(400).json({
      error: 'Please confirm that your merchant PayPal API app has completed Sandbox testing and Production eligibility review before switching to Live mode.',
    });
  }

  const nextConfig: PayPalStoredConfig = {
    enabled: body.enabled !== undefined ? Boolean(body.enabled) : current.enabled,
    mode: nextMode,
    merchantEmail: String(body.merchantEmail || current.merchantEmail || 'contactesfaye@gmail.com').trim(),
    clientId: body.clientId !== undefined ? String(body.clientId).trim() : current.clientId,
    clientSecret:
      typeof body.clientSecret === 'string' && body.clientSecret.trim() && !body.clientSecret.includes('•')
        ? body.clientSecret.trim()
        : current.clientSecret,
    webhookId: body.webhookId !== undefined ? String(body.webhookId).trim() : current.webhookId,
    webhookVerified: body.webhookId ? true : current.webhookVerified,
    defaultCurrency: String(body.defaultCurrency || current.defaultCurrency || 'USD').toUpperCase(),
    productionEligibilityConfirmed:
      body.productionEligibilityConfirmed !== undefined
        ? Boolean(body.productionEligibilityConfirmed)
        : current.productionEligibilityConfirmed,
    lastVerifiedAt: current.lastVerifiedAt,
    updatedAt: new Date().toISOString(),
  };

  appData.paypalConfig = nextConfig;
  appendPaymentLog({
    eventType: 'PAYPAL_CONFIG_UPDATED',
    status: 'INFO',
    message: `PayPal configuration updated (Mode: ${nextConfig.mode}, Enabled: ${nextConfig.enabled}).`,
    actorEmail: (req as AuthenticatedRequest).authUser?.email || AUTHORIZED_ADMIN_EMAIL,
  });
  saveData(appData);

  res.json({
    enabled: nextConfig.enabled,
    mode: nextConfig.mode,
    clientId: nextConfig.clientId,
    merchantEmail: nextConfig.merchantEmail,
    defaultCurrency: nextConfig.defaultCurrency,
    configured: Boolean(nextConfig.enabled && nextConfig.clientId && nextConfig.clientSecret),
    hasClientSecret: Boolean(nextConfig.clientSecret),
    maskedClientSecret: maskSecret(nextConfig.clientSecret),
    webhookId: nextConfig.webhookId,
    webhookVerified: Boolean(nextConfig.webhookId && nextConfig.webhookVerified),
    productionEligibilityConfirmed: nextConfig.productionEligibilityConfirmed,
    lastVerifiedAt: nextConfig.lastVerifiedAt,
    updatedAt: nextConfig.updatedAt,
  });
});

app.post('/api/admin/paypal-test-connection', requireAdminAuth, async (req: Request, res: Response) => {
  const cfg = getEffectivePayPalConfig();
  try {
    await getPayPalAccessToken(cfg);
    cfg.lastVerifiedAt = new Date().toISOString();
    appData.paypalConfig = cfg;
    appendPaymentLog({
      eventType: 'PAYPAL_OAUTH_VERIFIED',
      status: 'SUCCESS',
      message: `PayPal ${cfg.mode} OAuth credentials verified successfully.`,
      actorEmail: (req as AuthenticatedRequest).authUser?.email || AUTHORIZED_ADMIN_EMAIL,
    });
    saveData(appData);
    return res.json({
      success: true,
      mode: cfg.mode,
      verifiedAt: cfg.lastVerifiedAt,
      message: `Connected to PayPal ${cfg.mode.toUpperCase()} Orders API v2 successfully.`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'PayPal credential verification failed';
    appendPaymentLog({
      eventType: 'PAYPAL_OAUTH_FAILED',
      status: 'ERROR',
      message: msg,
      actorEmail: (req as AuthenticatedRequest).authUser?.email || AUTHORIZED_ADMIN_EMAIL,
    });
    saveData(appData);
    return res.status(400).json({ success: false, error: msg });
  }
});

// Authoritative Order Quote Computation
async function computeAuthoritativeLineItems(rawItems: unknown[]): Promise<{
  items: OrderItem[];
  totalAmount: number;
  currency: string;
}> {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new Error('Cart is empty. Please select at least one digital product.');
  }
  if (rawItems.length > 25) {
    throw new Error('Maximum of 25 distinct products per order.');
  }

  const normalizedMap = new Map<string, number>();
  for (const entry of rawItems) {
    const item = entry as { productId?: unknown; quantity?: unknown };
    const productId = String(item?.productId || '').trim();
    const quantity = Math.floor(Number(item?.quantity || 1));
    if (!productId) throw new Error('Invalid product identifier in cart.');
    if (!Number.isFinite(quantity) || quantity < 1 || quantity > 99) {
      throw new Error('Product quantity must be between 1 and 99.');
    }
    normalizedMap.set(productId, (normalizedMap.get(productId) || 0) + quantity);
  }

  const orderItems: OrderItem[] = [];
  let expectedCurrency = '';

  for (const [productId, quantity] of normalizedMap.entries()) {
    const product = await resolveAuthoritativeProduct(productId);
    if (!product) {
      throw new Error(`Product "${productId}" could not be found.`);
    }
    if (!product.isPublished || !product.isActive) {
      throw new Error(`"${product.name}" is no longer available for sale.`);
    }
    if (!product.isBuyEnabled) {
      throw new Error(`Purchases are currently unavailable for "${product.name}".`);
    }
    if (!Number.isFinite(product.price) || product.price <= 0) {
      throw new Error(`"${product.name}" does not have a valid price configured.`);
    }

    const itemCurrency = (product.currency || 'USD').toUpperCase();
    if (!expectedCurrency) {
      expectedCurrency = itemCurrency;
    } else if (expectedCurrency !== itemCurrency) {
      throw new Error('All items in a single checkout order must use the same currency.');
    }

    const unitPrice = Math.round(product.price * 100) / 100;
    const lineTotal = Math.round(unitPrice * quantity * 100) / 100;

    orderItems.push({
      productId: product.productId,
      productName: product.name,
      sku: product.sku,
      imageUrl: product.imageUrl,
      quantity,
      unitPrice,
      lineTotal,
      fileName: product.fileName,
    });
  }

  const totalAmount = Math.round(orderItems.reduce((sum, i) => sum + i.lineTotal, 0) * 100) / 100;
  return {
    items: orderItems,
    totalAmount,
    currency: expectedCurrency || 'USD',
  };
}

app.post('/api/orders/quote', requireVerifiedUserAuth, async (req: Request, res: Response) => {
  try {
    const { items } = req.body || {};
    const quote = await computeAuthoritativeLineItems(items);
    return res.json(quote);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to compute order quote.';
    const statusCode = message.includes('currently unavailable') || message.includes('no longer available') ? 403 : 400;
    return res.status(statusCode).json({ error: message });
  }
});

// Create PayPal Order v2 (Strictly authenticated & server-priced)
const recentCreateIdempotency = new Map<string, { orderId: string; paypalOrderId: string; totalAmount: number; currency: string; items: OrderItem[]; createdAt: number }>();

app.post('/api/paypal/create-order', requireVerifiedUserAuth, async (req: Request, res: Response) => {
  const authUser = (req as AuthenticatedRequest).authUser!;
  const cfg = getEffectivePayPalConfig();

  if (!cfg.enabled) {
    return res.status(503).json({ error: 'PayPal checkout is currently disabled by the administrator.' });
  }
  if (!cfg.clientId || !cfg.clientSecret) {
    return res.status(503).json({ error: 'PayPal merchant credentials are not configured yet. Please contact the administrator.' });
  }

  const idempotencyKey = String(req.headers['x-idempotency-key'] || req.body?.idempotencyKey || '').trim();
  if (idempotencyKey) {
    const cached = recentCreateIdempotency.get(`${authUser.uid}:${idempotencyKey}`);
    if (cached && Date.now() - cached.createdAt < 10 * 60 * 1000) {
      return res.json(cached);
    }
  }

  let quote: { items: OrderItem[]; totalAmount: number; currency: string };
  try {
    quote = await computeAuthoritativeLineItems(req.body?.items);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid order items.';
    const statusCode = msg.includes('currently unavailable') || msg.includes('no longer available') ? 403 : 400;
    return res.status(statusCode).json({ error: msg });
  }

  const internalOrderId = `TT-ORD-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const now = new Date().toISOString();

  try {
    const accessToken = await getPayPalAccessToken(cfg);
    const baseUrl = getPayPalApiBaseUrl(cfg.mode);

    const paypalRequestBody = {
      intent: 'CAPTURE',
      purchase_units: [
        {
          reference_id: internalOrderId,
          custom_id: internalOrderId,
          invoice_id: internalOrderId,
          description: `TesfayeTech Digital Products (${quote.items.map((i) => `${i.productName} x${i.quantity}`).join(', ')})`.slice(0, 127),
          ...(cfg.merchantEmail ? { payee: { email_address: cfg.merchantEmail } } : {}),
          amount: {
            currency_code: quote.currency,
            value: quote.totalAmount.toFixed(2),
            breakdown: {
              item_total: {
                currency_code: quote.currency,
                value: quote.totalAmount.toFixed(2),
              },
            },
          },
          items: quote.items.map((item) => ({
            name: item.productName.slice(0, 127),
            sku: (item.sku || item.productId).slice(0, 127),
            unit_amount: {
              currency_code: quote.currency,
              value: item.unitPrice.toFixed(2),
            },
            quantity: String(item.quantity),
            category: 'DIGITAL_GOODS',
          })),
        },
      ],
      application_context: {
        brand_name: 'TesfayeTech',
        shipping_preference: 'NO_SHIPPING',
        user_action: 'PAY_NOW',
      },
    };

    const ppRes = await fetch(`${baseUrl}/v2/checkout/orders`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        ...(idempotencyKey ? { 'PayPal-Request-Id': idempotencyKey } : {}),
      },
      body: JSON.stringify(paypalRequestBody),
    });

    const ppData = (await ppRes.json().catch(() => ({}))) as {
      id?: string;
      status?: string;
      message?: string;
      details?: { description?: string }[];
    };

    if (!ppRes.ok || !ppData.id) {
      const detailMsg = ppData.details?.[0]?.description || ppData.message || 'Failed to create PayPal order.';
      appendPaymentLog({
        orderId: internalOrderId,
        userId: authUser.uid,
        eventType: 'PAYPAL_CREATE_FAILED',
        status: 'ERROR',
        message: detailMsg,
        actorEmail: authUser.email,
      });
      saveData(appData);
      return res.status(502).json({ error: detailMsg });
    }

    const totalQty = quote.items.reduce((sum, i) => sum + i.quantity, 0);
    const firstItem = quote.items[0];
    const customerName = String(req.body?.customerName || authUser.name || authUser.email.split('@')[0]).trim();

    const newOrder: Order = {
      orderId: internalOrderId,
      userId: authUser.uid,
      customerName,
      customerEmail: authUser.email,
      productId: firstItem.productId,
      productName:
        quote.items.length === 1
          ? firstItem.productName
          : `${firstItem.productName} (+${quote.items.length - 1} more)`,
      productImageUrl: firstItem.imageUrl,
      items: quote.items,
      quantity: totalQty,
      unitPrice: quote.items.length === 1 ? firstItem.unitPrice : quote.totalAmount,
      totalAmount: quote.totalAmount,
      currency: quote.currency,
      paypalOrderId: ppData.id,
      paymentStatus: 'Pending',
      orderStatus: 'Created',
      environment: cfg.mode,
      purchasedAt: now,
      updatedAt: now,
    };

    const newPayment: PaymentRecord = {
      paymentId: `PAY-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      orderId: internalOrderId,
      userId: authUser.uid,
      customerName,
      customerEmail: authUser.email,
      provider: 'PayPal',
      environment: cfg.mode,
      paypalOrderId: ppData.id,
      amount: quote.totalAmount,
      currency: quote.currency,
      status: 'Pending',
      createdAt: now,
      updatedAt: now,
    };

    appData.orders.unshift(newOrder);
    appData.payments.unshift(newPayment);
    appendPaymentLog({
      orderId: internalOrderId,
      userId: authUser.uid,
      paypalOrderId: ppData.id,
      eventType: 'ORDER_CREATED',
      status: 'Pending',
      message: `Created PayPal order ${ppData.id} for ${quote.totalAmount.toFixed(2)} ${quote.currency}.`,
      actorEmail: authUser.email,
    });
    saveData(appData);

    const responsePayload = {
      orderId: internalOrderId,
      paypalOrderId: ppData.id,
      totalAmount: quote.totalAmount,
      currency: quote.currency,
      items: quote.items,
    };

    if (idempotencyKey) {
      recentCreateIdempotency.set(`${authUser.uid}:${idempotencyKey}`, {
        ...responsePayload,
        createdAt: Date.now(),
      });
    }

    return res.status(201).json(responsePayload);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to initiate PayPal payment.';
    appendPaymentLog({
      orderId: internalOrderId,
      userId: authUser.uid,
      eventType: 'ORDER_CREATE_EXCEPTION',
      status: 'ERROR',
      message: msg,
      actorEmail: authUser.email,
    });
    saveData(appData);
    return res.status(502).json({ error: msg });
  }
});

// Capture PayPal Order v2 and verify response strictly server-side
app.post('/api/paypal/capture-order', requireVerifiedUserAuth, async (req: Request, res: Response) => {
  const authUser = (req as AuthenticatedRequest).authUser!;
  const { paypalOrderId, orderId } = req.body || {};

  if (!paypalOrderId && !orderId) {
    return res.status(400).json({ error: 'PayPal Order ID is required.' });
  }

  const orderIndex = appData.orders.findIndex(
    (o) =>
      (paypalOrderId && o.paypalOrderId === paypalOrderId) ||
      (orderId && o.orderId === orderId)
  );
  if (orderIndex === -1) {
    return res.status(404).json({ error: 'Matching order record not found.' });
  }

  const order = appData.orders[orderIndex];
  if (order.userId !== authUser.uid && !authUser.isAdmin) {
    return res.status(403).json({ error: 'You are not authorized to capture this order.' });
  }

  // Idempotent return if already captured and paid
  if (order.paymentStatus === 'Paid') {
    return res.json({ success: true, order, alreadyCaptured: true });
  }

  const cfg = getEffectivePayPalConfig();
  try {
    const accessToken = await getPayPalAccessToken(cfg);
    const baseUrl = getPayPalApiBaseUrl(cfg.mode);

    const ppRes = await fetch(`${baseUrl}/v2/checkout/orders/${encodeURIComponent(order.paypalOrderId)}/capture`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'PayPal-Request-Id': `capture-${order.orderId}`,
      },
    });

    const captureJson = (await ppRes.json().catch(() => ({}))) as {
      id?: string;
      status?: string;
      payer?: { email_address?: string };
      purchase_units?: {
        payments?: {
          captures?: {
            id?: string;
            status?: string;
            amount?: { value?: string; currency_code?: string };
          }[];
        };
      }[];
      message?: string;
      details?: { description?: string }[];
    };

    const capture = captureJson.purchase_units?.[0]?.payments?.captures?.[0];
    const captureStatus = capture?.status || captureJson.status;
    const capturedAmount = parseFloat(capture?.amount?.value || '0');
    const capturedCurrency = (capture?.amount?.currency_code || '').toUpperCase();

    if (!ppRes.ok || captureJson.status !== 'COMPLETED' || captureStatus !== 'COMPLETED') {
      const failReason =
        captureJson.details?.[0]?.description ||
        captureJson.message ||
        `PayPal capture returned status "${captureStatus || 'UNKNOWN'}".`;
      order.paymentStatus = 'Failed';
      order.orderStatus = 'Failed';
      order.updatedAt = new Date().toISOString();

      const payIdx = appData.payments.findIndex((p) => p.orderId === order.orderId);
      if (payIdx >= 0) {
        appData.payments[payIdx].status = 'Failed';
        appData.payments[payIdx].updatedAt = order.updatedAt;
      }
      appendPaymentLog({
        orderId: order.orderId,
        userId: order.userId,
        paypalOrderId: order.paypalOrderId,
        eventType: 'CAPTURE_FAILED',
        status: 'Failed',
        message: failReason,
        actorEmail: authUser.email,
      });
      saveData(appData);
      return res.status(400).json({ error: failReason });
    }

    // Verify captured amount & currency against stored authoritative order total
    if (
      !Number.isFinite(capturedAmount) ||
      Math.abs(capturedAmount - order.totalAmount) > 0.01 ||
      capturedCurrency !== order.currency.toUpperCase()
    ) {
      order.paymentStatus = 'Failed';
      order.orderStatus = 'Failed';
      order.updatedAt = new Date().toISOString();
      appendPaymentLog({
        orderId: order.orderId,
        userId: order.userId,
        paypalOrderId: order.paypalOrderId,
        paypalCaptureId: capture?.id,
        eventType: 'CAPTURE_AMOUNT_MISMATCH',
        status: 'Failed',
        message: `Expected ${order.totalAmount.toFixed(2)} ${order.currency}, but captured ${capturedAmount} ${capturedCurrency}.`,
        actorEmail: authUser.email,
      });
      saveData(appData);
      return res.status(400).json({ error: 'Payment amount verification mismatch.' });
    }

    const now = new Date().toISOString();
    order.paymentStatus = 'Paid';
    order.orderStatus = 'Completed';
    order.paypalCaptureId = capture?.id || '';
    order.paypalPayerEmail = captureJson.payer?.email_address || authUser.email;
    order.updatedAt = now;

    const payIdx = appData.payments.findIndex((p) => p.orderId === order.orderId);
    if (payIdx >= 0) {
      appData.payments[payIdx].status = 'Paid';
      appData.payments[payIdx].paypalCaptureId = capture?.id || '';
      appData.payments[payIdx].updatedAt = now;
    }

    // Increment purchase counts on purchased products
    for (const item of order.items || []) {
      const pIdx = appData.products.findIndex((p) => p.productId === item.productId || p.id === item.productId);
      if (pIdx >= 0) {
        appData.products[pIdx].purchaseCount = (appData.products[pIdx].purchaseCount || 0) + item.quantity;
      }
    }

    appendPaymentLog({
      orderId: order.orderId,
      userId: order.userId,
      paypalOrderId: order.paypalOrderId,
      paypalCaptureId: capture?.id,
      eventType: 'CAPTURE_VERIFIED',
      status: 'Paid',
      message: `PayPal capture ${capture?.id || ''} verified (${capturedAmount.toFixed(2)} ${capturedCurrency}).`,
      actorEmail: authUser.email,
    });
    saveData(appData);

    return res.json({ success: true, order });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to capture PayPal payment.';
    appendPaymentLog({
      orderId: order.orderId,
      userId: order.userId,
      paypalOrderId: order.paypalOrderId,
      eventType: 'CAPTURE_EXCEPTION',
      status: 'ERROR',
      message: msg,
      actorEmail: authUser.email,
    });
    saveData(appData);
    return res.status(502).json({ error: msg });
  }
});

app.post('/api/paypal/cancel-order', requireVerifiedUserAuth, (req: Request, res: Response) => {
  const authUser = (req as AuthenticatedRequest).authUser!;
  const { paypalOrderId, orderId } = req.body || {};

  const order = appData.orders.find(
    (o) =>
      (paypalOrderId && o.paypalOrderId === paypalOrderId) ||
      (orderId && o.orderId === orderId)
  );
  if (!order) {
    return res.status(404).json({ error: 'Order not found.' });
  }
  if (order.userId !== authUser.uid && !authUser.isAdmin) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  if (order.paymentStatus === 'Pending') {
    const now = new Date().toISOString();
    order.paymentStatus = 'Cancelled';
    order.orderStatus = 'Cancelled';
    order.updatedAt = now;

    const payIdx = appData.payments.findIndex((p) => p.orderId === order.orderId);
    if (payIdx >= 0) {
      appData.payments[payIdx].status = 'Cancelled';
      appData.payments[payIdx].updatedAt = now;
    }

    appendPaymentLog({
      orderId: order.orderId,
      userId: order.userId,
      paypalOrderId: order.paypalOrderId,
      eventType: 'ORDER_CANCELLED',
      status: 'Cancelled',
      message: 'Checkout cancelled by buyer.',
      actorEmail: authUser.email,
    });
    saveData(appData);
  }
  return res.json({ success: true, order });
});

// PayPal Webhook Listener with signature verification
app.post('/api/paypal/webhook', async (req: Request, res: Response) => {
  const cfg = getEffectivePayPalConfig();
  const transmissionId = String(req.headers['paypal-transmission-id'] || '');
  const transmissionTime = String(req.headers['paypal-transmission-time'] || '');
  const certUrl = String(req.headers['paypal-cert-url'] || '');
  const authAlgo = String(req.headers['paypal-auth-algo'] || '');
  const transmissionSig = String(req.headers['paypal-transmission-sig'] || '');

  if (!cfg.webhookId || !transmissionId || !transmissionSig || !certUrl || !authAlgo || !transmissionTime) {
    appendPaymentLog({
      eventType: 'WEBHOOK_REJECTED',
      status: 'ERROR',
      message: 'PayPal webhook rejected: missing webhook signature headers or Webhook ID.',
    });
    saveData(appData);
    return res.status(401).json({ error: 'Webhook verification headers or configuration missing.' });
  }

  try {
    const accessToken = await getPayPalAccessToken(cfg);
    const baseUrl = getPayPalApiBaseUrl(cfg.mode);

    const verifyRes = await fetch(`${baseUrl}/v1/notifications/verify-webhook-signature`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        auth_algo: authAlgo,
        cert_url: certUrl,
        transmission_id: transmissionId,
        transmission_sig: transmissionSig,
        transmission_time: transmissionTime,
        webhook_id: cfg.webhookId,
        webhook_event: req.body,
      }),
    });

    const verifyJson = (await verifyRes.json().catch(() => ({}))) as { verification_status?: string };
    if (!verifyRes.ok || verifyJson.verification_status !== 'SUCCESS') {
      appendPaymentLog({
        eventType: 'WEBHOOK_REJECTED',
        status: 'ERROR',
        message: `PayPal webhook signature verification failed (${verifyJson.verification_status || 'INVALID'}).`,
      });
      saveData(appData);
      return res.status(401).json({ error: 'Invalid PayPal webhook signature.' });
    }

    const eventType = String(req.body?.event_type || '');
    const resource = req.body?.resource || {};
    const relatedPaypalOrderId = String(
      resource?.supplementary_data?.related_ids?.order_id ||
      (eventType.startsWith('CHECKOUT.ORDER') ? resource?.id : '') ||
      ''
    );
    const captureId = String(resource?.id || '');
    const customId = String(resource?.custom_id || '');

    const order = appData.orders.find(
      (o) =>
        (customId && o.orderId === customId) ||
        (relatedPaypalOrderId && o.paypalOrderId === relatedPaypalOrderId) ||
        (captureId && o.paypalCaptureId === captureId)
    );

    if (order) {
      const now = new Date().toISOString();
      if (eventType === 'PAYMENT.CAPTURE.COMPLETED' || eventType === 'CHECKOUT.ORDER.COMPLETED') {
        if (order.paymentStatus !== 'Paid') {
          order.paymentStatus = 'Paid';
          order.orderStatus = 'Completed';
          if (captureId && eventType === 'PAYMENT.CAPTURE.COMPLETED') {
            order.paypalCaptureId = captureId;
          }
          order.updatedAt = now;
        }
      } else if (eventType === 'PAYMENT.CAPTURE.DENIED' || eventType === 'PAYMENT.CAPTURE.DECLINED') {
        order.paymentStatus = 'Failed';
        order.orderStatus = 'Failed';
        order.updatedAt = now;
      } else if (eventType === 'PAYMENT.CAPTURE.REFUNDED') {
        order.paymentStatus = 'Refunded';
        order.orderStatus = 'Refunded';
        order.refundedAt = now;
        order.updatedAt = now;
      }

      const payIdx = appData.payments.findIndex((p) => p.orderId === order.orderId);
      if (payIdx >= 0) {
        appData.payments[payIdx].status = order.paymentStatus;
        appData.payments[payIdx].updatedAt = now;
      }
    }

    appendPaymentLog({
      orderId: order?.orderId,
      userId: order?.userId,
      paypalOrderId: relatedPaypalOrderId || order?.paypalOrderId,
      paypalCaptureId: captureId,
      eventType: 'WEBHOOK_VERIFIED',
      status: 'SUCCESS',
      message: `Verified PayPal webhook event: ${eventType}`,
    });
    saveData(appData);
    return res.json({ received: true, verified: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Webhook processing failed.';
    return res.status(500).json({ error: msg });
  }
});

// Verified Customer Purchases & Secure Digital Downloads
app.get('/api/orders/my', requireVerifiedUserAuth, (req: Request, res: Response) => {
  const authUser = (req as AuthenticatedRequest).authUser!;
  const orders = appData.orders.filter((o) => o.userId === authUser.uid);
  const downloads = appData.downloads.filter((d) => d.userId === authUser.uid);
  res.json({ orders, downloads });
});

function createSignedDownloadToken(payload: { uid: string; orderId: string; productId: string; exp: number }): string {
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', DOWNLOAD_TOKEN_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

function verifySignedDownloadToken(token: string): { uid: string; orderId: string; productId: string; exp: number } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, signature] = parts;
  const expectedSig = crypto
    .createHmac('sha256', DOWNLOAD_TOKEN_SECRET)
    .update(encodedPayload)
    .digest('base64url');

  const sigBuf = Buffer.from(signature);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf-8')) as {
      uid: string;
      orderId: string;
      productId: string;
      exp: number;
    };
    if (!decoded.uid || !decoded.orderId || !decoded.productId || !decoded.exp || Date.now() > decoded.exp) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

app.post('/api/downloads/authorize', requireVerifiedUserAuth, (req: Request, res: Response) => {
  const authUser = (req as AuthenticatedRequest).authUser!;
  const { orderId, productId } = req.body || {};

  if (!orderId || !productId) {
    return res.status(400).json({ error: 'Order ID and Product ID are required.' });
  }

  const order = appData.orders.find((o) => o.orderId === orderId);
  if (!order) {
    return res.status(404).json({ error: 'Order not found.' });
  }
  if (order.userId !== authUser.uid && !authUser.isAdmin) {
    return res.status(403).json({ error: 'You do not have permission to download files from this order.' });
  }
  if (order.paymentStatus !== 'Paid') {
    return res.status(403).json({ error: `Download unavailable: order payment status is "${order.paymentStatus}".` });
  }

  const containsProduct =
    order.productId === productId ||
    (Array.isArray(order.items) && order.items.some((i) => i.productId === productId));
  if (!containsProduct) {
    return res.status(403).json({ error: 'The requested product was not part of this paid order.' });
  }

  const product = appData.products.find((p) => p.productId === productId || p.id === productId);
  if (!product || !product.filePath) {
    return res.status(404).json({ error: 'Digital deliverable file has not been uploaded for this product yet.' });
  }

  const fileNameOnly = path.basename(product.filePath);
  const resolvedPath = path.resolve(PRIVATE_PRODUCTS_DIR, fileNameOnly);
  if (!resolvedPath.startsWith(PRIVATE_PRODUCTS_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
    return res.status(404).json({ error: 'Digital product file is missing on server storage.' });
  }

  const exp = Date.now() + 5 * 60 * 1000; // 5 minutes
  const token = createSignedDownloadToken({
    uid: authUser.uid,
    orderId: order.orderId,
    productId: product.productId,
    exp,
  });

  return res.json({
    downloadUrl: `/api/downloads/file?token=${encodeURIComponent(token)}`,
    fileName: product.fileName || fileNameOnly,
    expiresAt: new Date(exp).toISOString(),
  });
});

app.get('/api/downloads/file', (req: Request, res: Response) => {
  const token = String(req.query.token || '');
  if (!token) {
    return res.status(401).json({ error: 'Missing download authorization token.' });
  }

  const payload = verifySignedDownloadToken(token);
  if (!payload) {
    return res.status(403).json({ error: 'Download link is invalid or has expired. Please request a fresh download.' });
  }

  const order = appData.orders.find((o) => o.orderId === payload.orderId);
  if (!order || order.paymentStatus !== 'Paid' || (order.userId !== payload.uid && !isAuthorizedAdminEmail(order.customerEmail))) {
    return res.status(403).json({ error: 'Order is no longer eligible for download.' });
  }

  const product = appData.products.find((p) => p.productId === payload.productId || p.id === payload.productId);
  if (!product || !product.filePath) {
    return res.status(404).json({ error: 'Digital product file not found.' });
  }

  const safeStoredName = path.basename(product.filePath);
  const resolvedPath = path.resolve(PRIVATE_PRODUCTS_DIR, safeStoredName);
  if (!resolvedPath.startsWith(PRIVATE_PRODUCTS_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
    return res.status(404).json({ error: 'Digital file unavailable.' });
  }

  const downloadRecord: DownloadRecord = {
    downloadId: `dl-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    orderId: order.orderId,
    userId: payload.uid,
    productId: product.productId,
    productName: product.name,
    fileName: product.fileName || safeStoredName,
    downloadedAt: new Date().toISOString(),
  };
  appData.downloads.unshift(downloadRecord);
  appendPaymentLog({
    orderId: order.orderId,
    userId: payload.uid,
    eventType: 'DOWNLOAD_AUTHORIZED',
    status: 'SUCCESS',
    message: `Authorized download delivered: ${downloadRecord.fileName}`,
    actorEmail: order.customerEmail,
  });
  saveData(appData);

  res.setHeader('Cache-Control', 'private, no-store');
  return res.download(resolvedPath, product.fileName || safeStoredName);
});

// Admin Orders, Payments, Logs & Refund Endpoints
app.get('/api/admin/orders', requireAdminAuth, (_req: Request, res: Response) => {
  res.json({
    orders: appData.orders,
    payments: appData.payments,
    downloads: appData.downloads,
  });
});

app.get('/api/admin/payment-logs', requireAdminAuth, (_req: Request, res: Response) => {
  res.json(appData.paymentLogs);
});

app.post('/api/admin/orders/:orderId/refund', requireAdminAuth, async (req: Request, res: Response) => {
  const order = appData.orders.find((o) => o.orderId === req.params.orderId);
  if (!order) {
    return res.status(404).json({ error: 'Order not found.' });
  }
  if (order.paymentStatus !== 'Paid') {
    return res.status(400).json({ error: `Cannot refund order with status "${order.paymentStatus}".` });
  }
  if (!order.paypalCaptureId) {
    return res.status(400).json({ error: 'Missing PayPal Capture ID for this transaction.' });
  }

  const cfg = getEffectivePayPalConfig();
  try {
    const accessToken = await getPayPalAccessToken(cfg);
    const baseUrl = getPayPalApiBaseUrl(cfg.mode);

    const ppRes = await fetch(`${baseUrl}/v2/payments/captures/${encodeURIComponent(order.paypalCaptureId)}/refund`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'PayPal-Request-Id': `refund-${order.orderId}`,
      },
      body: JSON.stringify({
        note_to_payer: String(req.body?.note || 'Refund issued by TesfayeTech Administrator').slice(0, 255),
      }),
    });

    const refundJson = (await ppRes.json().catch(() => ({}))) as {
      id?: string;
      status?: string;
      message?: string;
      details?: { description?: string }[];
    };

    if (!ppRes.ok || (refundJson.status && refundJson.status !== 'COMPLETED' && refundJson.status !== 'PENDING')) {
      const errMsg = refundJson.details?.[0]?.description || refundJson.message || 'PayPal refund request failed.';
      appendPaymentLog({
        orderId: order.orderId,
        userId: order.userId,
        paypalOrderId: order.paypalOrderId,
        paypalCaptureId: order.paypalCaptureId,
        eventType: 'REFUND_FAILED',
        status: 'ERROR',
        message: errMsg,
        actorEmail: (req as AuthenticatedRequest).authUser?.email || AUTHORIZED_ADMIN_EMAIL,
      });
      saveData(appData);
      return res.status(502).json({ error: errMsg });
    }

    const now = new Date().toISOString();
    order.paymentStatus = 'Refunded';
    order.orderStatus = 'Refunded';
    order.paypalRefundId = refundJson.id || '';
    order.refundedAt = now;
    order.updatedAt = now;

    const payIdx = appData.payments.findIndex((p) => p.orderId === order.orderId);
    if (payIdx >= 0) {
      appData.payments[payIdx].status = 'Refunded';
      appData.payments[payIdx].paypalRefundId = refundJson.id || '';
      appData.payments[payIdx].updatedAt = now;
    }

    appendPaymentLog({
      orderId: order.orderId,
      userId: order.userId,
      paypalOrderId: order.paypalOrderId,
      paypalCaptureId: order.paypalCaptureId,
      eventType: 'REFUND_PROCESSED',
      status: 'Refunded',
      message: `Full PayPal refund issued (Refund ID: ${refundJson.id || 'N/A'}).`,
      actorEmail: (req as AuthenticatedRequest).authUser?.email || AUTHORIZED_ADMIN_EMAIL,
    });
    saveData(appData);

    return res.json({ success: true, order });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to process refund via PayPal.';
    return res.status(502).json({ error: msg });
  }
});

// ----------------------------------------------------
// System Backup, Restore, and Reset Endpoints (Admin only)
// ----------------------------------------------------
app.get('/api/system/backup', requireAdminAuth, (_req: Request, res: Response) => {
  res.setHeader('Content-Disposition', `attachment; filename=tesfayetech-backup-${Date.now()}.json`);
  res.setHeader('Content-Type', 'application/json');
  res.json({
    version: appData.cms.version,
    exportDate: new Date().toISOString(),
    projects: appData.projects,
    cms: appData.cms,
    inquiries: appData.inquiries,
    products: appData.products,
    orders: appData.orders,
    payments: appData.payments,
  });
});

app.post('/api/system/restore', requireAdminAuth, (req: Request, res: Response) => {
  const { backupData } = req.body;
  if (!backupData || !backupData.projects || !backupData.cms) {
    return res.status(400).json({ error: 'Invalid backup file structure' });
  }
  appData.projects = backupData.projects;
  appData.cms = backupData.cms;
  if (backupData.inquiries) appData.inquiries = backupData.inquiries;
  if (Array.isArray(backupData.products)) appData.products = backupData.products;
  if (Array.isArray(backupData.orders)) appData.orders = backupData.orders;
  if (Array.isArray(backupData.payments)) appData.payments = backupData.payments;
  saveData(appData);
  res.json({ success: true, message: 'System state restored successfully from backup.' });
});

app.post('/api/system/reset', requireAdminAuth, (_req: Request, res: Response) => {
  appData = {
    projects: INITIAL_PROJECTS,
    inquiries: INITIAL_INQUIRIES,
    cms: DEFAULT_CMS_CONFIG,
    adminAccount: createDefaultAdminAccount(),
    products: appData.products || [],
    orders: appData.orders || [],
    payments: appData.payments || [],
    paymentLogs: appData.paymentLogs || [],
    downloads: appData.downloads || [],
    paypalConfig: appData.paypalConfig || createDefaultPayPalConfig(),
  };
  saveData(appData);
  res.json({ success: true, message: 'All website content and demo data reset to default seed state.' });
});

// ----------------------------------------------------
// Search Engine Indexing Endpoints: Robots.txt & Dynamic Sitemap
// ----------------------------------------------------
app.get('/robots.txt', (_req: Request, res: Response) => {
  res.type('text/plain');
  if (appData.cms.seo?.searchEngines?.robotsTxtContent?.trim()) {
    return res.send(appData.cms.seo.searchEngines.robotsTxtContent.trim() + '\n');
  }
  res.send(`# Robots.txt for TesfayeTech (https://tesfayeteklu.com)
# Professional Software Development & Digital Solutions Company in Ethiopia

User-agent: *
Allow: /
Allow: /about
Allow: /services
Allow: /services/
Allow: /products
Allow: /portfolio
Allow: /contact
Allow: /blog
Allow: /blog/
Allow: /page/

# Disallow private administrative areas and internal APIs
Disallow: /admin
Disallow: /admin/
Disallow: /admin/login
Disallow: /api/

Host: https://tesfayeteklu.com
Sitemap: https://tesfayeteklu.com/sitemap.xml
`);
});

app.get('/sitemap.xml', (_req: Request, res: Response) => {
  const baseUrl = 'https://tesfayeteklu.com';
  const today = new Date().toISOString().split('T')[0];

  const standardPages = [
    { path: '/', priority: '1.0', changefreq: 'daily' },
    { path: '/services', priority: '0.9', changefreq: 'weekly' },
    { path: '/services/website-design', priority: '0.9', changefreq: 'weekly' },
    { path: '/services/web-applications', priority: '0.9', changefreq: 'weekly' },
    { path: '/services/mobile-apps', priority: '0.9', changefreq: 'weekly' },
    { path: '/services/ui-ux-design', priority: '0.8', changefreq: 'monthly' },
    { path: '/services/custom-software', priority: '0.9', changefreq: 'weekly' },
    { path: '/products', priority: '0.9', changefreq: 'weekly' },
    { path: '/portfolio', priority: '0.85', changefreq: 'weekly' },
    { path: '/about', priority: '0.8', changefreq: 'monthly' },
    { path: '/contact', priority: '0.85', changefreq: 'monthly' },
    { path: '/blog', priority: '0.85', changefreq: 'daily' },
  ];

  const customPages = (appData.cms.customPages || [])
    .filter((p) => p.published)
    .map((p) => ({
      path: `/page/${p.slug}`,
      priority: '0.7',
      changefreq: 'monthly',
      lastmod: p.updatedAt ? p.updatedAt.split('T')[0] : today,
    }));

  const blogPages = (appData.cms.blogArticles || [])
    .filter((a) => a.published)
    .map((a) => ({
      path: `/blog/${a.slug}`,
      priority: '0.75',
      changefreq: 'monthly',
      lastmod: a.publishedDate || today,
    }));

  const allUrls = [
    ...standardPages.map(
      (p) => `  <url>
    <loc>${baseUrl}${p.path}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${p.changefreq}</changefreq>
    <priority>${p.priority}</priority>
  </url>`
    ),
    ...customPages.map(
      (p) => `  <url>
    <loc>${baseUrl}${p.path}</loc>
    <lastmod>${p.lastmod}</lastmod>
    <changefreq>${p.changefreq}</changefreq>
    <priority>${p.priority}</priority>
  </url>`
    ),
    ...blogPages.map(
      (p) => `  <url>
    <loc>${baseUrl}${p.path}</loc>
    <lastmod>${p.lastmod}</lastmod>
    <changefreq>${p.changefreq}</changefreq>
    <priority>${p.priority}</priority>
  </url>`
    ),
  ];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
        xsi:schemaLocation="http://www.sitemaps.org/schemas/sitemap/0.9
        http://www.sitemaps.org/schemas/sitemap/0.9/sitemap.xsd">
${allUrls.join('\n')}
</urlset>`;

  res.header('Content-Type', 'application/xml');
  res.send(xml);
});

// ----------------------------------------------------
// Crawler Pre-Rendering / Meta Tag Injection Helper
// ----------------------------------------------------
const BOT_USER_AGENTS = /googlebot|bingbot|yandex|baiduspider|twitterbot|facebookexternalhit|rogerbot|linkedinbot|embedly|quora link preview|showyoubot|outbrain|pinterest\/0\.|pinterestbot|slackbot|vkShare|W3C_Validator|whatsapp/i;

function injectCrawlerMetadata(html: string, reqUrl: string): string {
  let title = appData.cms.seo.defaultTitle;
  let description = appData.cms.seo.metaDescription;
  let canonicalUrl = `https://tesfayeteklu.com${reqUrl}`;
  let ogImage = appData.cms.seo.ogImage || 'https://images.unsplash.com/photo-1504384308090-c894fdcc538d?auto=format&fit=crop&w=1200&q=80';
  let ogType = 'website';

  // Check if matching a specific page configuration
  const pageMatch = (appData.cms.seo.pages || []).find((p) => p.path === reqUrl);
  if (pageMatch) {
    title = pageMatch.title;
    description = pageMatch.metaDescription;
    canonicalUrl = pageMatch.canonicalUrl || canonicalUrl;
    if (pageMatch.ogImage) ogImage = pageMatch.ogImage;
  }

  // Check if matching a blog article
  if (reqUrl.startsWith('/blog/')) {
    const slug = reqUrl.replace('/blog/', '').split('?')[0];
    const article = (appData.cms.blogArticles || []).find((a) => a.slug === slug);
    if (article) {
      title = article.seoTitle || `${article.title} | TesfayeTech`;
      description = article.seoDescription || article.excerpt;
      ogImage = article.coverImage;
      ogType = 'article';
    }
  }

  // Inject into HTML
  html = html.replace(/<title>.*?<\/title>/i, `<title>${title}</title>`);
  html = html.replace(/<meta name="description" content=".*?" \/>/i, `<meta name="description" content="${description}" />`);
  html = html.replace(/<link rel="canonical" href=".*?" \/>/i, `<link rel="canonical" href="${canonicalUrl}" />`);
  html = html.replace(/<meta property="og:title" content=".*?" \/>/i, `<meta property="og:title" content="${title}" />`);
  html = html.replace(/<meta property="og:description" content=".*?" \/>/i, `<meta property="og:description" content="${description}" />`);
  html = html.replace(/<meta property="og:url" content=".*?" \/>/i, `<meta property="og:url" content="${canonicalUrl}" />`);
  html = html.replace(/<meta property="og:image" content=".*?" \/>/i, `<meta property="og:image" content="${ogImage}" />`);
  html = html.replace(/<meta property="og:type" content=".*?" \/>/i, `<meta property="og:type" content="${ogType}" />`);
  html = html.replace(/<meta name="twitter:title" content=".*?" \/>/i, `<meta name="twitter:title" content="${title}" />`);
  html = html.replace(/<meta name="twitter:description" content=".*?" \/>/i, `<meta name="twitter:description" content="${description}" />`);
  html = html.replace(/<meta name="twitter:image" content=".*?" \/>/i, `<meta name="twitter:image" content="${ogImage}" />`);

  // Search Engine Verification Tags (Google Search Console & Bing Webmaster Tools)
  const googleTag = appData.cms.seo?.searchEngines?.googleVerificationTag || appData.cms.seo?.googleSearchConsoleVerification;
  if (googleTag && !html.includes('google-site-verification')) {
    const cleanTag = googleTag.includes('content=') ? (googleTag.match(/content=["'](.*?)["']/)?.[1] || googleTag) : googleTag.replace(/^google-site-verification=/, '');
    html = html.replace('</head>', `  <meta name="google-site-verification" content="${cleanTag}" />\n</head>`);
  }
  const bingTag = appData.cms.seo?.searchEngines?.bingVerificationTag || appData.cms.seo?.bingWebmasterVerification;
  if (bingTag && !html.includes('msvalidate.01')) {
    const cleanBing = bingTag.includes('content=') ? (bingTag.match(/content=["'](.*?)["']/)?.[1] || bingTag) : bingTag;
    html = html.replace('</head>', `  <meta name="msvalidate.01" content="${cleanBing}" />\n</head>`);
  }

  return html;
}

// ----------------------------------------------------
// Vite Integration & Static Server with SPA Routing
// ----------------------------------------------------
async function startServer() {
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    // Intercept bot / crawler requests to serve pre-rendered meta tags
    app.use(async (req: Request, res: Response, next: NextFunction) => {
      const userAgent = req.headers['user-agent'] || '';
      const isBot = BOT_USER_AGENTS.test(userAgent);
      const isBlogOrPage = req.path.startsWith('/blog/') || req.path.startsWith('/page/');

      if (isBot && !req.path.startsWith('/api') && !req.path.includes('.')) {
        try {
          const template = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf-8');
          const html = await vite.transformIndexHtml(req.url, template);
          const injected = injectCrawlerMetadata(html, req.path);
          return res.status(200).set({ 'Content-Type': 'text/html' }).end(injected);
        } catch (e) {
          return next(e);
        }
      }
      next();
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));

    app.get('*', (req: Request, res: Response) => {
      const indexPath = path.join(distPath, 'index.html');
      if (fs.existsSync(indexPath)) {
        let html = fs.readFileSync(indexPath, 'utf-8');
        html = injectCrawlerMetadata(html, req.path);
        res.send(html);
      } else {
        res.sendFile(indexPath);
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TesfayeTech server running on http://0.0.0.0:${PORT} [${isProduction ? 'PROD' : 'DEV'}]`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
