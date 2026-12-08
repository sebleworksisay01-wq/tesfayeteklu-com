export type SolutionType = 
  | 'Website Design' 
  | 'Mobile Application Development' 
  | 'Web Application Development';

export type DemoStatus = 
  | 'Concept' 
  | 'Interactive Prototype' 
  | 'Live Demo' 
  | 'Production Project';

export interface Project {
  id: string;
  slug: string;
  name: string;
  solutionType: SolutionType;
  subCategory: string;
  industries: string[];
  shortDescription: string;
  overview: string;
  businessProblem: string;
  proposedSolution: string;
  targetUsers: string[] | string;
  keyFeatures: string[];
  technologies: string[];
  status: DemoStatus | string;
  featured: boolean;
  published: boolean;
  thumbnail: string;
  screenshots: string[];
  imageUrl?: string;
  imagePath?: string;
  gallery?: string[];
  title?: string;
  description?: string;
  category?: string;
  businessArea?: string | string[];
  sortOrder?: number;
  demoUrl?: string;
  interactiveSimulator?: 'clinic' | 'pos' | 'hrms' | 'hotel' | 'corporate' | 'ecommerce';
  client?: string;
  summary?: string;
  tags?: string[];
  features?: string[];
  industry?: string;
  completionDate?: string;
  problem?: string;
  solution?: string;
  sourceCodeUrl?: string;
  demoType?: string;
  createdAt: string;
  updatedAt: string;
}

export type InquiryStatus = 
  | 'New' 
  | 'Contacted' 
  | 'In Progress' 
  | 'Quoted' 
  | 'Won' 
  | 'Closed';

export interface Inquiry {
  id: string;
  fullName: string;
  companyName: string;
  email: string;
  phone: string;
  country: string;
  solutionType: SolutionType | string;
  industry: string;
  projectDescription: string;
  requiredFeatures: string;
  budgetRange: string;
  expectedCompletionDate: string;
  preferredContactMethod: 'Email' | 'Phone' | 'WhatsApp' | 'Video Call';
  status: InquiryStatus;
  internalNotes: { id: string; author: string; text: string; date: string }[];
  relatedProjectId?: string;
  clientName?: string;
  company?: string;
  projectType?: string;
  description?: string;
  timeline?: string;
  notes?: string;
  createdAt: string;
}

export interface SiteSettings {
  companyName: string;
  tagline: string;
  subtagline: string;
  email: string;
  phone: string;
  address: string;
  socialLinks: {
    linkedin: string;
    github: string;
    twitter: string;
  };
  featuredProjectIds: string[];
}

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: 'super_admin' | 'project_manager' | 'solutions_architect';
}

export interface UserProfile {
  id?: string;
  uid: string;
  fullName: string;
  displayName?: string;
  name?: string;
  email: string;
  phoneNumber?: string;
  photoURL?: string | null;
  avatarUrl?: string | null;
  role: 'Administrator' | 'User' | 'admin' | 'editor' | 'user' | string;
  emailVerified: boolean;
  status?: string;
  accountStatus: 'pending_verification' | 'active' | 'suspended';
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string;
}

export interface UserActivity {
  id: string;
  uid: string;
  action: string;
  description: string;
  timestamp: string;
}

export type PaymentStatus = 'Pending' | 'Paid' | 'Failed' | 'Cancelled' | 'Refunded';
export type OrderStatus = 'Created' | 'Processing' | 'Completed' | 'Cancelled' | 'Failed' | 'Refunded';

export interface DigitalProduct {
  id: string;
  productId: string;
  slug: string;
  name: string;
  sku: string;
  category: string;
  shortDescription: string;
  description: string;
  imagePath: string;
  imageUrl: string;
  filePath: string;
  fileName: string;
  fileSize: number;
  fileType?: string;
  price: number;
  currency: string;
  version: string;
  tags: string[];
  isPublished: boolean;
  isActive: boolean;
  isBuyEnabled: boolean;
  purchaseCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface CartItem {
  productId: string;
  quantity: number;
}

export interface OrderItem {
  productId: string;
  productName: string;
  sku?: string;
  imageUrl?: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  fileName?: string;
}

export interface Order {
  orderId: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  productId: string;
  productName: string;
  productImageUrl?: string;
  items: OrderItem[];
  quantity: number;
  unitPrice: number;
  totalAmount: number;
  currency: string;
  paypalOrderId: string;
  paypalCaptureId?: string;
  paypalRefundId?: string;
  paypalPayerEmail?: string;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  environment?: 'sandbox' | 'production';
  purchasedAt: string;
  updatedAt: string;
  refundedAt?: string;
}

export interface PaymentRecord {
  paymentId: string;
  orderId: string;
  userId: string;
  customerName?: string;
  customerEmail: string;
  provider: 'PayPal';
  environment: 'sandbox' | 'production';
  paypalOrderId: string;
  paypalCaptureId?: string;
  paypalRefundId?: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentLog {
  logId: string;
  orderId?: string;
  userId?: string;
  eventType: string;
  status: string;
  message: string;
  paypalOrderId?: string;
  paypalCaptureId?: string;
  actorEmail?: string;
  timestamp: string;
}

export interface DownloadRecord {
  downloadId: string;
  orderId: string;
  userId: string;
  productId: string;
  productName?: string;
  fileName?: string;
  downloadedAt: string;
}

export interface PayPalPublicConfig {
  enabled: boolean;
  mode: 'sandbox' | 'production';
  clientId: string;
  merchantEmail: string;
  defaultCurrency: string;
  configured: boolean;
}

export interface PayPalAdminConfig extends PayPalPublicConfig {
  hasClientSecret: boolean;
  maskedClientSecret: string;
  webhookId: string;
  webhookVerified: boolean;
  productionEligibilityConfirmed: boolean;
  lastVerifiedAt?: string;
  updatedAt?: string;
}

export type ProjectRequestStatus =
  | 'Pending'
  | 'Under Review'
  | 'Approved'
  | 'In Progress'
  | 'Completed'
  | 'Rejected';

export interface ProjectRequestComment {
  id: string;
  author: string;
  text: string;
  date: string;
}

export interface ProjectRequest {
  requestId: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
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
  status: ProjectRequestStatus;
  adminResponse?: string;
  adminComments?: ProjectRequestComment[];
  reviewedBy?: string;
  reviewedAt?: string;
  submittedAt: string;
  updatedAt: string;
}

