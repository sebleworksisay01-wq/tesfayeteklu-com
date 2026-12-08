/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * Firebase Cloud Storage Service for TesfayeTech
 * Handles secure file uploads, progress tracking, validation, replacement, and deletion
 */

import {
  ref,
  uploadBytesResumable,
  getDownloadURL,
  deleteObject,
  UploadTask,
  UploadTaskSnapshot,
} from 'firebase/storage';
import { storage } from '../lib/firebase';

export interface StorageUploadResult {
  downloadUrl: string;
  storagePath: string;
  fileName: string;
  fileSize: number;
  contentType: string;
}

export interface UploadProgressCallback {
  (progressPercent: number, snapshot: UploadTaskSnapshot): void;
}

// Allowed MIME types
export const ALLOWED_IMAGE_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/svg+xml',
];

export const ALLOWED_DOCUMENT_TYPES = [
  'application/pdf',
];

export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 Megabytes

/**
 * Validates a file before starting upload
 */
export function validateStorageFile(file: File, options?: { allowDocuments?: boolean }): { valid: boolean; error?: string } {
  if (!file) {
    return { valid: false, error: 'No file selected.' };
  }

  // Size limit check
  if (file.size > MAX_FILE_SIZE_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
    return {
      valid: false,
      error: `File size exceeds the 10 MB limit (${sizeMb} MB). Please select a smaller file.`,
    };
  }

  // MIME type check
  const allowed = options?.allowDocuments
    ? [...ALLOWED_IMAGE_TYPES, ...ALLOWED_DOCUMENT_TYPES]
    : ALLOWED_IMAGE_TYPES;

  if (!allowed.includes(file.type)) {
    return {
      valid: false,
      error: `Unsupported file type (${file.type || 'unknown'}). Allowed formats: JPG, PNG, WebP, SVG, GIF${options?.allowDocuments ? ', PDF' : ''}.`,
    };
  }

  return { valid: true };
}

export type StorageFolder = 'projects' | 'branding' | 'documents' | 'team' | 'clients' | 'blog' | 'profilePhotos';

/**
 * Generates a safe, collision-resistant storage path
 */
export function generateStoragePath(folder: StorageFolder, originalName: string, userId?: string): string {
  const cleanName = originalName.toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^-|-$/g, '') || 'file';
  const timestamp = Date.now();
  const randomSuffix = Math.random().toString(36).substring(2, 8);
  if (folder === 'profilePhotos' && userId) {
    return `profilePhotos/${userId}/${timestamp}_${randomSuffix}_${cleanName}`;
  }
  return `${folder}/${timestamp}_${randomSuffix}_${cleanName}`;
}

/**
 * Uploads a file to Firebase Cloud Storage with progress reporting
 */
export function uploadFileToStorage(
  file: File,
  folder: StorageFolder = 'projects',
  onProgress?: UploadProgressCallback,
  userId?: string
): Promise<StorageUploadResult> {
  return new Promise((resolve, reject) => {
    // 1. Validation
    const validation = validateStorageFile(file, { allowDocuments: folder === 'documents' });
    if (!validation.valid) {
      return reject(new Error(validation.error));
    }
    if (folder === 'profilePhotos' && file.size > 5 * 1024 * 1024) {
      return reject(new Error('Profile photo must be 5 MB or smaller.'));
    }

    // 2. Reference & Metadata
    const storagePath = generateStoragePath(folder, file.name, userId);
    const storageRef = ref(storage, storagePath);
    const metadata = {
      contentType: file.type,
      customMetadata: {
        originalName: file.name,
        uploadedAt: new Date().toISOString(),
      },
    };

    // 3. Upload Task
    const uploadTask: UploadTask = uploadBytesResumable(storageRef, file, metadata);

    uploadTask.on(
      'state_changed',
      (snapshot) => {
        const percent = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
        if (onProgress) {
          onProgress(percent, snapshot);
        }
      },
      (error) => {
        console.error('Firebase Storage upload failed:', error);
        reject(new Error(`Upload failed: ${error.message}`));
      },
      async () => {
        try {
          const downloadUrl = await getDownloadURL(uploadTask.snapshot.ref);
          resolve({
            downloadUrl,
            storagePath,
            fileName: file.name,
            fileSize: file.size,
            contentType: file.type,
          });
        } catch (err: unknown) {
          reject(new Error(`Failed to retrieve download URL: ${err instanceof Error ? err.message : String(err)}`));
        }
      }
    );
  });
}

/**
 * Uploads a verified user's profile photo to /profilePhotos/{userId}/
 */
export function uploadProfilePhoto(
  userId: string,
  file: File,
  onProgress?: UploadProgressCallback
): Promise<StorageUploadResult> {
  return uploadFileToStorage(file, 'profilePhotos', onProgress, userId);
}

export const ALLOWED_DIGITAL_PRODUCT_EXTENSIONS = [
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
  '.apk',
  '.tar',
  '.gz',
  '.7z',
  '.rar',
  '.csv',
  '.txt',
];

export const MAX_DIGITAL_PRODUCT_SIZE_BYTES = 100 * 1024 * 1024; // 100 MB

export function validateDigitalProductFile(file: File): { valid: boolean; error?: string } {
  if (!file) {
    return { valid: false, error: 'No digital product file selected.' };
  }
  if (file.size > MAX_DIGITAL_PRODUCT_SIZE_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
    return {
      valid: false,
      error: `File size (${sizeMb} MB) exceeds the 100 MB digital product limit.`,
    };
  }
  const lowerName = file.name.toLowerCase();
  const hasAllowedExt = ALLOWED_DIGITAL_PRODUCT_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
  if (!hasAllowedExt) {
    return {
      valid: false,
      error: 'Unsupported digital file format. Allowed: PDF, ZIP, Word, Excel, PowerPoint, or software installer packages (.exe, .dmg, .apk, .msi, .tar.gz, .7z).',
    };
  }
  return { valid: true };
}

/**
 * Uploads a product cover image to /product-covers/ (public read for catalog display)
 */
export function uploadProductCoverImage(
  file: File,
  productId: string,
  onProgress?: UploadProgressCallback
): Promise<StorageUploadResult> {
  return new Promise((resolve, reject) => {
    const validation = validateStorageFile(file, { allowDocuments: false });
    if (!validation.valid) {
      return reject(new Error(validation.error));
    }
    if (file.size > 5 * 1024 * 1024) {
      return reject(new Error('Product cover image must be 5 MB or smaller.'));
    }

    const cleanName = file.name.toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^-|-$/g, '') || 'cover';
    const storagePath = `product-covers/${productId}/${Date.now()}_${cleanName}`;
    const storageRef = ref(storage, storagePath);
    const uploadTask = uploadBytesResumable(storageRef, file, {
      contentType: file.type,
      customMetadata: {
        originalName: file.name,
        uploadedAt: new Date().toISOString(),
      },
    });

    uploadTask.on(
      'state_changed',
      (snapshot) => {
        const percent = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
        if (onProgress) onProgress(percent, snapshot);
      },
      (error) => reject(new Error(`Cover upload failed: ${error.message}`)),
      async () => {
        try {
          const downloadUrl = await getDownloadURL(uploadTask.snapshot.ref);
          resolve({
            downloadUrl,
            storagePath,
            fileName: file.name,
            fileSize: file.size,
            contentType: file.type,
          });
        } catch (err: unknown) {
          reject(new Error(`Failed to get cover image URL: ${err instanceof Error ? err.message : String(err)}`));
        }
      }
    );
  });
}

/**
 * Uploads a private digital product deliverable to Firebase Storage (/digital-products/{productId}/)
 * Intentionally does NOT generate or store a permanent public download URL.
 */
export function uploadPrivateDigitalProductToStorage(
  file: File,
  productId: string,
  onProgress?: UploadProgressCallback
): Promise<{ storagePath: string; fileName: string; fileSize: number; contentType: string }> {
  return new Promise((resolve, reject) => {
    const validation = validateDigitalProductFile(file);
    if (!validation.valid) {
      return reject(new Error(validation.error));
    }

    const cleanName = file.name.toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^-|-$/g, '') || 'product-file';
    const storagePath = `digital-products/${productId}/${Date.now()}_${cleanName}`;
    const storageRef = ref(storage, storagePath);
    const uploadTask = uploadBytesResumable(storageRef, file, {
      contentType: file.type || 'application/octet-stream',
      customMetadata: {
        originalName: file.name,
        productId,
        uploadedAt: new Date().toISOString(),
      },
    });

    uploadTask.on(
      'state_changed',
      (snapshot) => {
        const percent = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
        if (onProgress) onProgress(percent, snapshot);
      },
      (error) => reject(new Error(`Digital file upload failed: ${error.message}`)),
      () => {
        resolve({
          storagePath,
          fileName: file.name,
          fileSize: file.size,
          contentType: file.type || 'application/octet-stream',
        });
      }
    );
  });
}

/**
 * Deletes an asset from Firebase Cloud Storage by its storage path
 */
export async function deleteFileFromStorage(storagePath: string): Promise<void> {
  if (!storagePath) return;
  try {
    const fileRef = ref(storage, storagePath);
    await deleteObject(fileRef);
  } catch (error) {
    console.warn(`Notice while deleting storage file (${storagePath}):`, error);
  }
}

/**
 * Replaces an existing image asset:
 * 1. Uploads the new image
 * 2. Only deletes the previous storage object after new upload completes
 */
export async function replaceStorageImage(
  newFile: File,
  oldStoragePath?: string,
  folder: 'projects' | 'branding' = 'projects',
  onProgress?: UploadProgressCallback
): Promise<StorageUploadResult> {
  // 1. Upload new file first
  const result = await uploadFileToStorage(newFile, folder, onProgress);

  // 2. Clean up old asset safely in background
  if (oldStoragePath && oldStoragePath.startsWith(folder)) {
    deleteFileFromStorage(oldStoragePath).catch((err) => {
      console.warn('Could not remove previous asset from storage:', err);
    });
  }

  return result;
}

export const ALLOWED_PROJECT_ATTACHMENT_EXTENSIONS = [
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.zip',
  '.txt',
  '.csv',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
];

export const MAX_PROJECT_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB

export function validateProjectAttachmentFile(file: File): { valid: boolean; error?: string } {
  if (!file) {
    return { valid: false, error: 'No attachment selected.' };
  }
  if (file.size > MAX_PROJECT_ATTACHMENT_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
    return {
      valid: false,
      error: `Attachment size (${sizeMb} MB) exceeds the 10 MB limit.`,
    };
  }
  const lowerName = file.name.toLowerCase();
  const hasAllowedExt = ALLOWED_PROJECT_ATTACHMENT_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
  if (!hasAllowedExt) {
    return {
      valid: false,
      error: 'Unsupported attachment format. Allowed: PDF, Word, Excel, PowerPoint, ZIP, TXT, CSV, or PNG/JPG/WebP/GIF images.',
    };
  }
  return { valid: true };
}

/**
 * Uploads an authenticated user's project request attachment to /project-attachments/{userId}/
 */
export function uploadProjectAttachment(
  userId: string,
  requestId: string,
  file: File,
  onProgress?: UploadProgressCallback
): Promise<StorageUploadResult> {
  return new Promise((resolve, reject) => {
    const validation = validateProjectAttachmentFile(file);
    if (!validation.valid) {
      return reject(new Error(validation.error));
    }

    const cleanName = file.name.toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^-|-$/g, '') || 'attachment';
    const storagePath = `project-attachments/${userId}/${requestId}_${Date.now()}_${cleanName}`;
    const storageRef = ref(storage, storagePath);
    const contentType = file.type || 'application/octet-stream';

    const uploadTask = uploadBytesResumable(storageRef, file, {
      contentType,
      customMetadata: {
        originalName: file.name,
        requestId,
        userId,
        uploadedAt: new Date().toISOString(),
      },
    });

    uploadTask.on(
      'state_changed',
      (snapshot) => {
        const percent = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
        if (onProgress) onProgress(percent, snapshot);
      },
      (error) => reject(new Error(`Attachment upload failed: ${error.message}`)),
      async () => {
        try {
          const downloadUrl = await getDownloadURL(uploadTask.snapshot.ref);
          resolve({
            downloadUrl,
            storagePath,
            fileName: file.name,
            fileSize: file.size,
            contentType,
          });
        } catch (err: unknown) {
          reject(new Error(`Failed to get attachment URL: ${err instanceof Error ? err.message : String(err)}`));
        }
      }
    );
  });
}

