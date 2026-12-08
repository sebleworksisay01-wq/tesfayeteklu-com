/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * Cloud Firestore Data Service for TesfayeTech
 * Collections: projects, siteSettings, inquiries, adminData
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  limit,
  orderBy,
  serverTimestamp,
  Timestamp,
  onSnapshot,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  Project,
  Inquiry,
  UserProfile,
  DigitalProduct,
  PayPalPublicConfig,
  ProjectRequest,
  ProjectRequestStatus,
  ProjectRequestComment,
} from '../types';
import { CmsConfig, CustomPage, MediaItem, ContentRevision } from '../types/cms';
import { DEFAULT_CMS_CONFIG } from '../data/initialCmsData';
import { INITIAL_PROJECTS, INITIAL_INQUIRIES } from '../data/seedData';

// Collection identifiers for the Complete Dynamic CMS
export const COLLECTIONS = {
  PROJECTS: 'projects',
  PRODUCTS: 'products',
  ORDERS: 'orders',
  PAYPAL_CONFIG: 'paypalConfig',
  SERVICES: 'services',
  BLOG_POSTS: 'blogPosts',
  TESTIMONIALS: 'testimonials',
  CLIENTS: 'clients',
  TEAM_MEMBERS: 'teamMembers',
  MEDIA_LIBRARY: 'mediaLibrary',
  PAGES: 'pages',
  HOMEPAGE_SECTIONS: 'homepageSections',
  SITE_SETTINGS: 'siteSettings',
  WEBSITE_SETTINGS: 'websiteSettings',
  CONTENT_REVISIONS: 'contentRevisions',
  INQUIRIES: 'inquiries',
  PROJECT_REQUESTS: 'projectRequests',
  USERS: 'users',
  ADMIN_USERS: 'adminUsers',
  ADMIN_DATA: 'adminData',
} as const;

/**
 * Recursively strips undefined values so Firestore never encounters unsupported field values
 */
export function sanitizeForFirestore<T extends Record<string, unknown>>(data: T): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined) {
      continue;
    }
    if (value !== null && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Timestamp) && !(value instanceof Date)) {
      clean[key] = sanitizeForFirestore(value as Record<string, unknown>);
    } else {
      clean[key] = value;
    }
  }
  return clean;
}

/**
 * Normalizes a Firestore document into the application Project type
 */
function normalizeProjectDoc(id: string, data: Record<string, unknown>): Project {
  // Gracefully handle ISO strings, Firestore Timestamps, or date objects
  const formatTimestamp = (val: unknown): string => {
    if (!val) return new Date().toISOString();
    if (val instanceof Timestamp) return val.toDate().toISOString();
    if (typeof (val as { toDate?: () => Date }).toDate === 'function') {
      return (val as { toDate: () => Date }).toDate().toISOString();
    }
    return String(val);
  };

  const name = String(data.name || data.title || 'Untitled Solution');
  const shortDescription = String(data.shortDescription || data.description || '');
  const solutionType = (data.solutionType || data.category || 'Website Design') as Project['solutionType'];
  const industries = Array.isArray(data.industries)
    ? (data.industries as string[])
    : Array.isArray(data.businessArea)
    ? (data.businessArea as string[])
    : typeof data.businessArea === 'string'
    ? [data.businessArea]
    : ['Professional and Consulting Services'];

  const thumbnail = String(
    data.thumbnail ||
    data.imageUrl ||
    '/src/assets/images/web_app_dashboard_1793079158006.jpg'
  );

  const screenshots = Array.isArray(data.screenshots) && data.screenshots.length > 0
    ? (data.screenshots as string[])
    : Array.isArray(data.gallery) && data.gallery.length > 0
    ? (data.gallery as string[])
    : [thumbnail];

  return {
    id,
    slug: String(data.slug || id),
    name,
    title: name,
    shortDescription,
    description: shortDescription,
    solutionType,
    category: solutionType,
    subCategory: String(data.subCategory || 'Enterprise Solution'),
    industries,
    businessArea: industries,
    overview: String(data.overview || shortDescription),
    businessProblem: String(data.businessProblem || 'Operational friction and workflow bottlenecks.'),
    proposedSolution: String(data.proposedSolution || 'Custom engineered software architecture.'),
    targetUsers: Array.isArray(data.targetUsers) ? (data.targetUsers as string[]) : ['Operations Staff', 'Customers'],
    keyFeatures: Array.isArray(data.keyFeatures) ? (data.keyFeatures as string[]) : ['Cloud-hosted scalable architecture', 'Responsive interface'],
    technologies: Array.isArray(data.technologies) ? (data.technologies as string[]) : ['React', 'TypeScript', 'Node.js'],
    status: (data.status || 'Live Demo') as Project['status'],
    featured: Boolean(data.featured),
    published: data.published !== undefined ? Boolean(data.published) : true,
    thumbnail,
    imageUrl: thumbnail,
    imagePath: typeof data.imagePath === 'string' ? data.imagePath : undefined,
    screenshots,
    gallery: screenshots,
    sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : 0,
    demoUrl: typeof data.demoUrl === 'string' ? data.demoUrl : '',
    interactiveSimulator: data.interactiveSimulator as Project['interactiveSimulator'],
    createdAt: formatTimestamp(data.createdAt),
    updatedAt: formatTimestamp(data.updatedAt),
  };
}

// ----------------------------------------------------
// 1. Projects Operations
// ----------------------------------------------------

/**
 * Fetches published projects for public visitors, or all projects for administrators
 */
export async function getFirestoreProjects(params?: {
  includeDrafts?: boolean;
  solutionType?: string;
  industry?: string;
  featured?: boolean;
}): Promise<Project[]> {
  try {
    const colRef = collection(db, COLLECTIONS.PROJECTS);
    let q = query(colRef);

    // If public visitor (or not requesting drafts), restrict to published items
    if (!params?.includeDrafts) {
      q = query(colRef, where('published', '==', true));
    }

    const snapshot = await getDocs(q);

    // If Firestore collection is empty, return initial seed data to prevent blank site
    if (snapshot.empty) {
      return INITIAL_PROJECTS.filter((p) => (params?.includeDrafts ? true : p.published));
    }

    let results = snapshot.docs.map((docSnap) =>
      normalizeProjectDoc(docSnap.id, docSnap.data())
    );

    // Client-side filtering for compound filters
    if (params?.solutionType && params.solutionType !== 'All') {
      results = results.filter((p) => p.solutionType === params.solutionType || p.category === params.solutionType);
    }
    if (params?.industry && params.industry !== 'All') {
      results = results.filter((p) => p.industries?.includes(params.industry!));
    }
    if (params?.featured) {
      results = results.filter((p) => p.featured);
    }

    return results;
  } catch (error) {
    console.warn('Falling back to local projects seed due to Firestore read notice:', error);
    return INITIAL_PROJECTS.filter((p) => (params?.includeDrafts ? true : p.published));
  }
}

/**
 * Subscribes to live project changes (for reactive public views & CMS)
 */
export function subscribeToFirestoreProjects(
  callback: (projects: Project[]) => void,
  includeDrafts = false
): () => void {
  const colRef = collection(db, COLLECTIONS.PROJECTS);
  const q = includeDrafts
    ? query(colRef)
    : query(colRef, where('published', '==', true));

  return onSnapshot(
    q,
    (snapshot) => {
      if (snapshot.empty) {
        callback(INITIAL_PROJECTS.filter((p) => (includeDrafts ? true : p.published)));
      } else {
        const projs = snapshot.docs.map((docSnap) => normalizeProjectDoc(docSnap.id, docSnap.data()));
        callback(projs);
      }
    },
    (err) => {
      console.warn('Projects snapshot fallback listener:', err);
      callback(INITIAL_PROJECTS.filter((p) => (includeDrafts ? true : p.published)));
    }
  );
}

/**
 * Creates a new project record in Firestore
 */
export async function createFirestoreProject(project: Partial<Project>): Promise<Project> {
  const newId = project.id || 'proj-' + Date.now();
  const docRef = doc(db, COLLECTIONS.PROJECTS, newId);

  const cleanSlug = (project.slug || project.name || project.title || 'project')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  const payload: Record<string, unknown> = sanitizeForFirestore({
    slug: cleanSlug,
    name: project.name || project.title || 'Untitled Project',
    title: project.title || project.name || 'Untitled Project',
    shortDescription: project.shortDescription || project.description || '',
    description: project.description || project.shortDescription || '',
    solutionType: project.solutionType || project.category || 'Website Design',
    category: project.category || project.solutionType || 'Website Design',
    subCategory: project.subCategory || 'General Solution',
    industries: project.industries || ['Professional and Consulting Services'],
    businessArea: project.businessArea || project.industries || ['Professional and Consulting Services'],
    overview: project.overview || project.shortDescription || '',
    businessProblem: project.businessProblem || 'Operational friction and workflow bottlenecks.',
    proposedSolution: project.proposedSolution || 'Custom engineered software architecture.',
    targetUsers: project.targetUsers || ['Operations Staff', 'Customers'],
    keyFeatures: project.keyFeatures || ['Scalable Cloud Architecture', 'High-speed Response'],
    technologies: project.technologies || ['React', 'TypeScript', 'Firebase'],
    status: project.status || 'Live Demo',
    featured: Boolean(project.featured),
    published: project.published !== undefined ? Boolean(project.published) : true,
    thumbnail: project.thumbnail || project.imageUrl || '/src/assets/images/web_app_dashboard_1793079158006.jpg',
    imageUrl: project.imageUrl || project.thumbnail || '/src/assets/images/web_app_dashboard_1793079158006.jpg',
    imagePath: project.imagePath || null,
    screenshots: project.screenshots || project.gallery || [],
    gallery: project.gallery || project.screenshots || [],
    sortOrder: project.sortOrder ?? 0,
    demoUrl: project.demoUrl || '',
    interactiveSimulator: project.interactiveSimulator || null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await setDoc(docRef, payload);
    return normalizeProjectDoc(newId, {
      ...payload,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${COLLECTIONS.PROJECTS}/${newId}`);
  }
}

/**
 * Updates an existing project in Firestore
 */
export async function updateFirestoreProject(id: string, updates: Partial<Project>): Promise<Project> {
  const docRef = doc(db, COLLECTIONS.PROJECTS, id);
  const payload: Record<string, unknown> = sanitizeForFirestore({
    ...updates,
    updatedAt: serverTimestamp(),
  });

  // Keep dual aliases synchronized
  if (updates.name) payload.title = updates.name;
  if (updates.title) payload.name = updates.title;
  if (updates.shortDescription) payload.description = updates.shortDescription;
  if (updates.description) payload.shortDescription = updates.description;
  if (updates.solutionType) payload.category = updates.solutionType;
  if (updates.category) payload.solutionType = updates.category;
  if (updates.thumbnail) payload.imageUrl = updates.thumbnail;
  if (updates.imageUrl) payload.thumbnail = updates.imageUrl;
  if (updates.screenshots) payload.gallery = updates.screenshots;
  if (updates.gallery) payload.screenshots = updates.gallery;

  let snap;
  try {
    snap = await getDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${COLLECTIONS.PROJECTS}/${id}`);
  }

  if (snap.exists()) {
    try {
      await updateDoc(docRef, payload);
      const updatedSnap = await getDoc(docRef);
      return normalizeProjectDoc(id, updatedSnap.data() || snap.data());
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `${COLLECTIONS.PROJECTS}/${id}`);
    }
  }

  const seedProject = INITIAL_PROJECTS.find((p) => p.id === id);
  if (!seedProject) {
    throw new Error('Project not found.');
  }

  const materializedPayload = sanitizeForFirestore({
    ...seedProject,
    ...payload,
    id,
    createdAt: seedProject.createdAt || serverTimestamp(),
    updatedAt: serverTimestamp(),
  } as unknown as Record<string, unknown>);

  try {
    await setDoc(docRef, materializedPayload, { merge: true });
    const createdSnap = await getDoc(docRef);
    return normalizeProjectDoc(id, createdSnap.data() || materializedPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COLLECTIONS.PROJECTS}/${id}`);
  }
}

/**
 * Deletes a project from Firestore
 */
export async function deleteFirestoreProject(id: string): Promise<void> {
  const docRef = doc(db, COLLECTIONS.PROJECTS, id);
  try {
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COLLECTIONS.PROJECTS}/${id}`);
  }
}

// ----------------------------------------------------
// 2. Site Settings & CMS Configuration
// ----------------------------------------------------

const SETTINGS_DOC_ID = 'current';

/**
 * Fetches website settings & CMS configuration from Firestore
 */
export async function getFirestoreSiteSettings(): Promise<CmsConfig> {
  try {
    const docRef = doc(db, COLLECTIONS.SITE_SETTINGS, SETTINGS_DOC_ID);
    const snap = await getDoc(docRef);

    if (snap.exists()) {
      return snap.data() as CmsConfig;
    }

    // If not yet saved in Firestore, return default seed config
    return DEFAULT_CMS_CONFIG;
  } catch (error) {
    console.warn('Falling back to default CMS config:', error);
    return DEFAULT_CMS_CONFIG;
  }
}

/**
 * Updates website settings & CMS configuration in Firestore
 */
export async function updateFirestoreSiteSettings(
  config: Partial<CmsConfig>,
  revisionSummary?: string,
  authorEmail?: string
): Promise<CmsConfig> {
  const docRef = doc(db, COLLECTIONS.SITE_SETTINGS, SETTINGS_DOC_ID);
  const altDocRef = doc(db, COLLECTIONS.WEBSITE_SETTINGS, SETTINGS_DOC_ID);

  try {
    const current = await getFirestoreSiteSettings();
    const newVersion = (current.version || 1) + 1;
    const now = new Date().toISOString();

    // Create automatic revision snapshot
    const revisionItem: ContentRevision = {
      id: 'rev-' + Date.now(),
      version: newVersion,
      timestamp: now,
      authorEmail: authorEmail || 'tesfayeteklufeyissa@gmail.com',
      summary: revisionSummary || `Update version ${newVersion} published`,
      snapshot: { ...current, ...config },
    };

    const existingRevisions = Array.isArray(current.revisions) ? current.revisions : [];
    const updatedRevisions = [revisionItem, ...existingRevisions].slice(0, 20);

    const updated: CmsConfig = {
      ...current,
      ...config,
      revisions: updatedRevisions,
      version: newVersion,
      lastUpdated: now,
    };

    const cleanPayload = sanitizeForFirestore(updated as unknown as Record<string, unknown>);

    // Dual-write to both siteSettings and websiteSettings collections
    await setDoc(docRef, cleanPayload, { merge: true });
    setDoc(altDocRef, cleanPayload, { merge: true }).catch(() => {});

    // Also record standalone revision document in contentRevisions
    try {
      const revDocRef = doc(db, COLLECTIONS.CONTENT_REVISIONS, revisionItem.id);
      setDoc(revDocRef, sanitizeForFirestore(revisionItem as unknown as Record<string, unknown>)).catch(() => {});
    } catch {
      // Ignore
    }

    return updated;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COLLECTIONS.SITE_SETTINGS}/${SETTINGS_DOC_ID}`);
  }
}

/**
 * Fetches all registered users from Firestore `users` collection
 */
export async function getFirestoreUsers(): Promise<UserProfile[]> {
  try {
    const colRef = collection(db, COLLECTIONS.USERS);
    const snap = await getDocs(colRef);
    if (snap.empty) {
      return [];
    }
    return snap.docs.map((docSnap) => docSnap.data() as UserProfile);
  } catch (err) {
    console.warn('Notice reading users from Firestore:', err);
    return [];
  }
}

/**
 * Updates a user profile in Firestore
 */
export async function updateFirestoreUser(uid: string, data: Partial<UserProfile>): Promise<void> {
  const docRef = doc(db, COLLECTIONS.USERS, uid);
  try {
    const cleanData = sanitizeForFirestore({
      ...data,
      updatedAt: new Date().toISOString(),
    });
    await updateDoc(docRef, cleanData);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${COLLECTIONS.USERS}/${uid}`);
  }
}

/**
 * Fetches media items from Firestore
 */
export async function getFirestoreMediaItems(): Promise<MediaItem[]> {
  try {
    const colRef = collection(db, COLLECTIONS.MEDIA_LIBRARY);
    const snap = await getDocs(colRef);
    if (snap.empty) {
      const site = await getFirestoreSiteSettings();
      return site.mediaLibrary || [];
    }
    return snap.docs.map((d) => d.data() as MediaItem);
  } catch {
    const site = await getFirestoreSiteSettings();
    return site.mediaLibrary || [];
  }
}

/**
 * Saves a media item into Firestore
 */
export async function saveFirestoreMediaItem(item: MediaItem): Promise<void> {
  try {
    const docRef = doc(db, COLLECTIONS.MEDIA_LIBRARY, item.id);
    await setDoc(docRef, sanitizeForFirestore(item as unknown as Record<string, unknown>));

    // Also sync into siteSettings.mediaLibrary array
    const site = await getFirestoreSiteSettings();
    const currentList = Array.isArray(site.mediaLibrary) ? site.mediaLibrary : [];
    const existsIdx = currentList.findIndex((m) => m.id === item.id);
    let updatedList: MediaItem[];
    if (existsIdx >= 0) {
      updatedList = [...currentList];
      updatedList[existsIdx] = item;
    } else {
      updatedList = [item, ...currentList];
    }
    await updateFirestoreSiteSettings({ mediaLibrary: updatedList }, `Media added: ${item.name}`);
  } catch (err) {
    console.warn('Notice saving media item:', err);
  }
}

/**
 * Deletes a media item from Firestore
 */
export async function deleteFirestoreMediaItem(id: string): Promise<void> {
  try {
    const docRef = doc(db, COLLECTIONS.MEDIA_LIBRARY, id);
    await deleteDoc(docRef).catch(() => {});

    // Also remove from siteSettings.mediaLibrary array
    const site = await getFirestoreSiteSettings();
    const currentList = Array.isArray(site.mediaLibrary) ? site.mediaLibrary : [];
    const updatedList = currentList.filter((m) => m.id !== id);
    await updateFirestoreSiteSettings({ mediaLibrary: updatedList }, `Media deleted: ${id}`);
  } catch (err) {
    console.warn('Notice deleting media item:', err);
  }
}

/**
 * Restores a previous CMS configuration revision snapshot
 */
export async function restoreContentRevision(revisionId: string): Promise<CmsConfig> {
  const site = await getFirestoreSiteSettings();
  const revisions = Array.isArray(site.revisions) ? site.revisions : [];
  const target = revisions.find((r) => r.id === revisionId);

  if (!target || !target.snapshot) {
    throw new Error('Revision snapshot not found or corrupted.');
  }

  const restored = await updateFirestoreSiteSettings(
    target.snapshot,
    `Restored to revision v${target.version} (${new Date(target.timestamp).toLocaleString()})`
  );
  return restored;
}

// ----------------------------------------------------
// 3. Inquiries Operations
// ----------------------------------------------------

/**
 * Submits a new project inquiry or quote request
 */
function normalizeInquiryDoc(id: string, data: Record<string, unknown>): Inquiry {
  return {
    id,
    fullName: String(data.fullName || data.clientName || ''),
    companyName: String(data.companyName || data.company || 'Independent'),
    email: String(data.email || ''),
    phone: String(data.phone || 'Not provided'),
    country: String(data.country || 'Unspecified'),
    solutionType: String(data.solutionType || data.projectType || 'General Consultation'),
    industry: String(data.industry || 'Professional Services'),
    projectDescription: String(data.projectDescription || data.description || ''),
    requiredFeatures: String(data.requiredFeatures || ''),
    budgetRange: String(data.budgetRange || 'Flexible'),
    expectedCompletionDate: String(data.expectedCompletionDate || data.timeline || 'Flexible'),
    preferredContactMethod: (data.preferredContactMethod || 'Email') as Inquiry['preferredContactMethod'],
    status: (data.status || 'New') as Inquiry['status'],
    internalNotes: Array.isArray(data.internalNotes) ? data.internalNotes : [],
    relatedProjectId: typeof data.relatedProjectId === 'string' ? data.relatedProjectId : undefined,
    createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toDate().toISOString() : String(data.createdAt || new Date().toISOString()),
  };
}

/**
 * Submits a new project inquiry or quote request
 */
export async function submitFirestoreInquiry(
  inquiryData: Record<string, unknown>,
  customId?: string
): Promise<{ success: boolean; inquiryId: string }> {
  const newId = customId || (typeof inquiryData.id === 'string' && inquiryData.id) || 'inq-' + Date.now();
  const docRef = doc(db, COLLECTIONS.INQUIRIES, newId);

  const cleanData = sanitizeForFirestore(inquiryData);
  const payload = sanitizeForFirestore({
    ...cleanData,
    id: newId,
    status: cleanData.status || 'New',
    internalNotes: Array.isArray(cleanData.internalNotes) ? cleanData.internalNotes : [],
    createdAt: serverTimestamp(),
  });

  try {
    await setDoc(docRef, payload);
    return { success: true, inquiryId: newId };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${COLLECTIONS.INQUIRIES}/${newId}`);
  }
}

/**
 * Fetches inquiries for administrator view
 */
export async function getFirestoreInquiries(): Promise<Inquiry[]> {
  try {
    const colRef = collection(db, COLLECTIONS.INQUIRIES);
    const snap = await getDocs(colRef);

    if (snap.empty) {
      return INITIAL_INQUIRIES;
    }

    return snap.docs.map((d) => normalizeInquiryDoc(d.id, d.data()));
  } catch (error) {
    console.warn('Falling back to local inquiries seed:', error);
    return INITIAL_INQUIRIES;
  }
}

/**
 * Updates status or adds notes to an inquiry.
 * Materializes seed/fallback inquiries into Firestore if they do not exist in Firestore yet.
 */
export async function updateFirestoreInquiry(
  id: string,
  updates: { status?: string; noteText?: string; noteAuthor?: string },
  fallbackInquiry?: Inquiry
): Promise<Inquiry> {
  const docRef = doc(db, COLLECTIONS.INQUIRIES, id);
  let snap;
  try {
    snap = await getDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${COLLECTIONS.INQUIRIES}/${id}`);
  }

  const baseRecord: Record<string, unknown> | undefined = snap.exists()
    ? snap.data()
    : ((fallbackInquiry || INITIAL_INQUIRIES.find((item) => item.id === id)) as unknown as Record<string, unknown> | undefined);

  if (!baseRecord) {
    throw new Error('Inquiry not found');
  }

  const notes = Array.isArray(baseRecord.internalNotes) ? [...baseRecord.internalNotes] : [];
  if (updates.noteText) {
    notes.push({
      id: 'note-' + Date.now(),
      author: updates.noteAuthor || 'Admin',
      text: updates.noteText,
      date: new Date().toISOString(),
    });
  }

  if (snap.exists()) {
    const updatePayload: Record<string, unknown> = sanitizeForFirestore({
      internalNotes: notes,
      updatedAt: serverTimestamp(),
    });
    if (updates.status) updatePayload.status = updates.status;

    try {
      await updateDoc(docRef, updatePayload);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `${COLLECTIONS.INQUIRIES}/${id}`);
    }

    return normalizeInquiryDoc(id, {
      ...baseRecord,
      internalNotes: notes,
      status: updates.status || baseRecord.status,
    });
  }

  // Inquiry came from local seed data or Express memory store; materialize into Firestore cleanly
  const materializedPayload = sanitizeForFirestore({
    ...baseRecord,
    id,
    internalNotes: notes,
    status: updates.status || baseRecord.status || 'New',
    createdAt: baseRecord.createdAt || new Date().toISOString(),
    updatedAt: serverTimestamp(),
  });

  try {
    await setDoc(docRef, materializedPayload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COLLECTIONS.INQUIRIES}/${id}`);
  }

  return normalizeInquiryDoc(id, {
    ...baseRecord,
    internalNotes: notes,
    status: updates.status || baseRecord.status || 'New',
  });
}

/**
 * Deletes an inquiry
 */
export async function deleteFirestoreInquiry(id: string): Promise<void> {
  const docRef = doc(db, COLLECTIONS.INQUIRIES, id);
  try {
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COLLECTIONS.INQUIRIES}/${id}`);
  }
}

// ----------------------------------------------------
// 4. Seeding Helper (One-Click Database Bootstrap)
// ----------------------------------------------------
export async function seedFirestoreInitialData(): Promise<{ projectsCount: number; settingsSaved: boolean }> {
  // 1. Seed site settings
  await setDoc(doc(db, COLLECTIONS.SITE_SETTINGS, SETTINGS_DOC_ID), DEFAULT_CMS_CONFIG);

  // 2. Seed projects
  let count = 0;
  for (const project of INITIAL_PROJECTS) {
    const docRef = doc(db, COLLECTIONS.PROJECTS, project.id);
    await setDoc(docRef, {
      ...project,
      title: project.name,
      description: project.shortDescription,
      category: project.solutionType,
      businessArea: project.industries,
      imageUrl: project.thumbnail,
      gallery: project.screenshots,
      sortOrder: count,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    count++;
  }

  return { projectsCount: count, settingsSaved: true };
}

// ----------------------------------------------------
// 5. Digital Products & Public PayPal Settings (Firestore)
// ----------------------------------------------------
function normalizeDigitalProductDoc(id: string, data: Record<string, unknown>): DigitalProduct {
  return {
    id,
    productId: String(data.productId || id),
    slug: String(data.slug || id),
    name: String(data.name || 'Digital Product'),
    sku: String(data.sku || id),
    category: String(data.category || 'Software'),
    shortDescription: String(data.shortDescription || ''),
    description: String(data.description || ''),
    imagePath: String(data.imagePath || ''),
    imageUrl: String(data.imageUrl || '/src/assets/images/web_app_dashboard_1793079158006.jpg'),
    filePath: String(data.filePath || ''),
    fileName: String(data.fileName || ''),
    fileSize: Number(data.fileSize || 0),
    fileType: String(data.fileType || ''),
    price: Number(data.price || 0),
    currency: String(data.currency || 'USD').toUpperCase(),
    version: String(data.version || '1.0.0'),
    tags: Array.isArray(data.tags) ? (data.tags as string[]) : [],
    isPublished: Boolean(data.isPublished),
    isActive: data.isActive !== undefined ? Boolean(data.isActive) : true,
    isBuyEnabled: data.isBuyEnabled !== undefined ? Boolean(data.isBuyEnabled) : true,
    purchaseCount: Number(data.purchaseCount || 0),
    createdAt: String(data.createdAt || new Date().toISOString()),
    updatedAt: String(data.updatedAt || new Date().toISOString()),
  };
}

export async function getFirestoreDigitalProducts(includeDrafts = false): Promise<DigitalProduct[]> {
  try {
    const colRef = collection(db, COLLECTIONS.PRODUCTS);
    const q = includeDrafts
      ? query(colRef)
      : query(colRef, where('isPublished', '==', true), where('isActive', '==', true));
    const snapshot = await getDocs(q);
    if (snapshot.empty) return [];
    return snapshot.docs.map((d) => normalizeDigitalProductDoc(d.id, d.data()));
  } catch (err) {
    console.warn('Digital products Firestore read fallback notice:', err);
    return [];
  }
}

export async function saveFirestoreDigitalProduct(product: DigitalProduct): Promise<DigitalProduct> {
  const docId = product.productId || product.id;
  const docRef = doc(db, COLLECTIONS.PRODUCTS, docId);
  const payload = sanitizeForFirestore({
    ...product,
    id: docId,
    productId: docId,
    updatedAt: new Date().toISOString(),
  } as unknown as Record<string, unknown>);
  try {
    await setDoc(docRef, payload, { merge: true });
  } catch (err) {
    console.warn('Firestore product sync notice:', err);
  }
  return product;
}

export async function deleteFirestoreDigitalProduct(productId: string): Promise<void> {
  const docRef = doc(db, COLLECTIONS.PRODUCTS, productId);
  try {
    await deleteDoc(docRef);
  } catch (err) {
    console.warn('Firestore product delete notice:', err);
  }
}

export async function syncFirestorePayPalPublicConfig(cfg: PayPalPublicConfig): Promise<void> {
  const docRef = doc(db, COLLECTIONS.PAYPAL_CONFIG, 'public');
  try {
    await setDoc(docRef, sanitizeForFirestore(cfg as unknown as Record<string, unknown>), { merge: true });
  } catch (err) {
    console.warn('Firestore PayPal public config sync notice:', err);
  }
}

// ----------------------------------------------------
// 6. Authenticated Customer Project Requests (Firestore)
// ----------------------------------------------------
function formatFirestoreTimestamp(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return String(val);
}

function normalizeProjectRequestDoc(id: string, data: Record<string, unknown>): ProjectRequest {
  return {
    requestId: String(data.requestId || id),
    userId: String(data.userId || ''),
    customerName: String(data.customerName || ''),
    customerEmail: String(data.customerEmail || ''),
    customerPhone: String(data.customerPhone || ''),
    companyName: typeof data.companyName === 'string' ? data.companyName : undefined,
    projectTitle: String(data.projectTitle || ''),
    serviceCategory: String(data.serviceCategory || 'Custom Solution'),
    projectDescription: String(data.projectDescription || ''),
    budget: String(data.budget || ''),
    preferredStartDate: typeof data.preferredStartDate === 'string' ? data.preferredStartDate : undefined,
    expectedCompletionDate: typeof data.expectedCompletionDate === 'string' ? data.expectedCompletionDate : undefined,
    additionalRequirements: typeof data.additionalRequirements === 'string' ? data.additionalRequirements : undefined,
    relatedProjectId: typeof data.relatedProjectId === 'string' ? data.relatedProjectId : undefined,
    attachmentUrl: typeof data.attachmentUrl === 'string' ? data.attachmentUrl : undefined,
    attachmentName: typeof data.attachmentName === 'string' ? data.attachmentName : undefined,
    attachmentPath: typeof data.attachmentPath === 'string' ? data.attachmentPath : undefined,
    attachmentSize: typeof data.attachmentSize === 'number' ? data.attachmentSize : undefined,
    attachmentType: typeof data.attachmentType === 'string' ? data.attachmentType : undefined,
    status: (data.status || 'Pending') as ProjectRequestStatus,
    adminResponse: typeof data.adminResponse === 'string' ? data.adminResponse : undefined,
    adminComments: Array.isArray(data.adminComments) ? (data.adminComments as ProjectRequestComment[]) : [],
    reviewedBy: typeof data.reviewedBy === 'string' ? data.reviewedBy : undefined,
    reviewedAt: data.reviewedAt ? formatFirestoreTimestamp(data.reviewedAt) : undefined,
    submittedAt: formatFirestoreTimestamp(data.submittedAt),
    updatedAt: formatFirestoreTimestamp(data.updatedAt),
  };
}

export interface CreateProjectRequestInput {
  requestId?: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  companyName?: string;
  projectTitle: string;
  serviceCategory: string;
  projectDescription: string;
  budget: string;
  preferredStartDate?: string;
  expectedCompletionDate?: string;
  additionalRequirements?: string;
  relatedProjectId?: string;
  attachmentUrl?: string;
  attachmentName?: string;
  attachmentPath?: string;
  attachmentSize?: number;
  attachmentType?: string;
}

export async function createFirestoreProjectRequest(
  input: CreateProjectRequestInput
): Promise<ProjectRequest> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Authentication required. Please register or sign in to submit a project request.');
  }
  const emailLower = (user.email || '').toLowerCase();
  const isDesignatedAdmin =
    emailLower === 'contactesfaye@gmail.com' || emailLower === 'tesfayeteklufeyissa@gmail.com';
  if (!user.emailVerified && !isDesignatedAdmin) {
    throw new Error('Email verification is required before submitting a project request.');
  }

  const requestId =
    input.requestId || `req-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const docRef = doc(db, COLLECTIONS.PROJECT_REQUESTS, requestId);

  const payload = sanitizeForFirestore({
    requestId,
    userId: user.uid,
    customerName: input.customerName.trim().slice(0, 120),
    customerEmail: input.customerEmail.trim().slice(0, 150),
    customerPhone: input.customerPhone?.trim().slice(0, 40) || undefined,
    companyName: input.companyName?.trim().slice(0, 150) || undefined,
    projectTitle: input.projectTitle.trim().slice(0, 200),
    serviceCategory: input.serviceCategory.trim().slice(0, 120),
    projectDescription: input.projectDescription.trim().slice(0, 5000),
    budget: input.budget.trim().slice(0, 80),
    preferredStartDate: input.preferredStartDate?.trim().slice(0, 64) || undefined,
    expectedCompletionDate: input.expectedCompletionDate?.trim().slice(0, 64) || undefined,
    additionalRequirements: input.additionalRequirements?.trim().slice(0, 3000) || undefined,
    relatedProjectId: input.relatedProjectId?.trim().slice(0, 128) || undefined,
    attachmentUrl: input.attachmentUrl || undefined,
    attachmentName: input.attachmentName?.slice(0, 256) || undefined,
    attachmentPath: input.attachmentPath?.slice(0, 512) || undefined,
    attachmentSize: typeof input.attachmentSize === 'number' ? input.attachmentSize : undefined,
    attachmentType: input.attachmentType?.slice(0, 150) || undefined,
    status: 'Pending' as ProjectRequestStatus,
    submittedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await setDoc(docRef, payload);
    const nowIso = new Date().toISOString();
    return normalizeProjectRequestDoc(requestId, {
      ...payload,
      submittedAt: nowIso,
      updatedAt: nowIso,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${COLLECTIONS.PROJECT_REQUESTS}/${requestId}`);
  }
}

export async function getCustomerProjectRequests(userId: string): Promise<ProjectRequest[]> {
  if (!userId) return [];
  try {
    const colRef = collection(db, COLLECTIONS.PROJECT_REQUESTS);
    const q = query(colRef, where('userId', '==', userId), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => normalizeProjectRequestDoc(d.id, d.data()))
      .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COLLECTIONS.PROJECT_REQUESTS);
  }
}

export async function getAllProjectRequestsAdmin(): Promise<ProjectRequest[]> {
  try {
    const colRef = collection(db, COLLECTIONS.PROJECT_REQUESTS);
    const q = query(colRef, limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => normalizeProjectRequestDoc(d.id, d.data()))
      .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, COLLECTIONS.PROJECT_REQUESTS);
  }
}

export async function updateProjectRequestAdmin(
  requestId: string,
  updates: {
    status?: ProjectRequestStatus;
    adminResponse?: string;
    newCommentText?: string;
    reviewerEmail?: string;
  }
): Promise<ProjectRequest> {
  const docRef = doc(db, COLLECTIONS.PROJECT_REQUESTS, requestId);
  let snap;
  try {
    snap = await getDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${COLLECTIONS.PROJECT_REQUESTS}/${requestId}`);
  }

  if (!snap.exists()) {
    throw new Error('Project request not found.');
  }

  const existing = snap.data();
  const existingComments: ProjectRequestComment[] = Array.isArray(existing.adminComments)
    ? existing.adminComments
    : [];

  const nextComments = updates.newCommentText?.trim()
    ? [
        ...existingComments,
        {
          id: `cmt-${Date.now()}`,
          author: updates.reviewerEmail || 'Administrator',
          text: updates.newCommentText.trim(),
          date: new Date().toISOString(),
        },
      ].slice(-50)
    : existingComments;

  const payload = sanitizeForFirestore({
    status: updates.status || existing.status,
    adminResponse:
      updates.adminResponse !== undefined ? updates.adminResponse.trim().slice(0, 3000) : existing.adminResponse,
    adminComments: nextComments.length > 0 ? nextComments : undefined,
    reviewedBy: updates.reviewerEmail || auth.currentUser?.email || 'Administrator',
    reviewedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await updateDoc(docRef, payload);
    const updatedSnap = await getDoc(docRef);
    return normalizeProjectRequestDoc(requestId, updatedSnap.data() || existing);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${COLLECTIONS.PROJECT_REQUESTS}/${requestId}`);
  }
}

export async function deleteProjectRequestAdmin(requestId: string): Promise<void> {
  const docRef = doc(db, COLLECTIONS.PROJECT_REQUESTS, requestId);
  try {
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${COLLECTIONS.PROJECT_REQUESTS}/${requestId}`);
  }
}


