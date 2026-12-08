import React, { useState, useEffect, useRef } from 'react';
import { User } from 'firebase/auth';
import { Project, UserProfile } from '../types';
import { ManagedService } from '../types/cms';
import {
  createFirestoreProjectRequest,
  uploadProjectAttachment,
  validateProjectAttachmentFile,
  logUserActivity,
} from '../services/api';
import {
  X, CheckCircle2, Send, AlertCircle, Upload, FileText,
  Trash2, Shield, ArrowRight, Loader2, Calendar, Paperclip,
} from 'lucide-react';

interface InquiryModalProps {
  isOpen: boolean;
  onClose: () => void;
  prefillProject?: Project | null;
  prefillService?: string;
  currentUser?: User | null;
  userProfile?: UserProfile | null;
  isEmailVerified?: boolean;
  isAdmin?: boolean;
  services?: ManagedService[];
  onRequireAuth?: () => void;
  onNavigateDashboard?: () => void;
  onSuccess?: () => void;
}

const DEFAULT_SERVICE_CATEGORIES = [
  'Website Design & Development',
  'Mobile Application Development',
  'Web Application / ERP / CRM',
  'Business Automation Systems',
  'Cloud Architecture & Migration',
  'UI/UX Product Design',
  'Custom Software Solution',
];

const BUDGET_OPTIONS = [
  '10,000 ETB - 50,000 ETB',
  '50,000 ETB - 100,000 ETB',
  '100,000 ETB - 250,000 ETB',
  '250,000+ ETB (Enterprise)',
  '$1,000 - $5,000 USD',
  '$5,000 - $15,000 USD',
  '$15,000+ USD (Enterprise)',
  'To Be Discussed',
];

export const InquiryModal: React.FC<InquiryModalProps> = ({
  isOpen,
  onClose,
  prefillProject,
  prefillService,
  currentUser,
  userProfile,
  isEmailVerified = false,
  isAdmin = false,
  services = [],
  onRequireAuth,
  onNavigateDashboard,
  onSuccess,
}) => {
  const [projectTitle, setProjectTitle] = useState('');
  const [serviceCategory, setServiceCategory] = useState(DEFAULT_SERVICE_CATEGORIES[0]);
  const [projectDescription, setProjectDescription] = useState('');
  const [budget, setBudget] = useState(BUDGET_OPTIONS[0]);
  const [preferredStartDate, setPreferredStartDate] = useState('');
  const [expectedCompletionDate, setExpectedCompletionDate] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [additionalRequirements, setAdditionalRequirements] = useState('');

  // Attachment state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successData, setSuccessData] = useState<{ requestId: string; projectTitle: string } | null>(null);

  const isAuthorizedForSubmission = Boolean(
    currentUser && (isEmailVerified || currentUser.emailVerified || isAdmin)
  );

  // Build dynamic service category options combining CMS services + defaults
  const serviceCategoryOptions = React.useMemo(() => {
    const publishedTitles = services
      .filter((s) => s.published !== false && s.title?.trim())
      .map((s) => s.title.trim());
    const merged = [...publishedTitles, ...DEFAULT_SERVICE_CATEGORIES];
    if (prefillService?.trim()) {
      merged.unshift(prefillService.trim());
    }
    if (prefillProject?.solutionType?.trim()) {
      merged.unshift(prefillProject.solutionType.trim());
    }
    return Array.from(new Set(merged));
  }, [services, prefillService, prefillProject]);

  // Auto-populate user contact fields & prefill service/project context when opened
  useEffect(() => {
    if (!isOpen) return;
    setError(null);

    if (currentUser) {
      setCustomerName(
        userProfile?.fullName || currentUser.displayName || currentUser.email?.split('@')[0] || ''
      );
      setCustomerEmail(userProfile?.email || currentUser.email || '');
      setCustomerPhone(userProfile?.phoneNumber || '');
    }

    if (prefillProject) {
      setProjectTitle(`Custom Solution: ${prefillProject.name}`);
      setServiceCategory(prefillProject.solutionType || serviceCategoryOptions[0]);
      setProjectDescription(
        `We would like to request a customized solution similar to "${prefillProject.name}" tailored for our organization.`
      );
      if (prefillProject.keyFeatures?.length) {
        setAdditionalRequirements(`Key capabilities of interest: ${prefillProject.keyFeatures.slice(0, 4).join(', ')}`);
      }
    } else if (prefillService) {
      setProjectTitle(`${prefillService} Project`);
      setServiceCategory(prefillService);
      setProjectDescription(
        `Requesting project scoping, technical discovery, and proposal for ${prefillService}.`
      );
    } else {
      setProjectTitle('');
      setProjectDescription('');
      setAdditionalRequirements('');
      if (serviceCategoryOptions.length > 0) {
        setServiceCategory(serviceCategoryOptions[0]);
      }
    }
  }, [isOpen, prefillProject, prefillService, currentUser, userProfile, serviceCategoryOptions]);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    const validation = validateProjectAttachmentFile(file);
    if (!validation.valid) {
      setError(validation.error || 'Invalid attachment selected.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setSelectedFile(file);
  };

  const handleRemoveFile = () => {
    setSelectedFile(null);
    setUploadProgress(0);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleResetAndClose = () => {
    setSuccessData(null);
    setError(null);
    setSelectedFile(null);
    setUploadProgress(0);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!isAuthorizedForSubmission || !currentUser) {
      setError('Please register or sign in with a verified email address to request a project.');
      return;
    }

    if (!projectTitle.trim() || projectTitle.trim().length < 2) {
      setError('Please enter a descriptive Project Title.');
      return;
    }
    if (!serviceCategory.trim()) {
      setError('Please select a Service Category.');
      return;
    }
    if (!projectDescription.trim() || projectDescription.trim().length < 10) {
      setError('Please provide a Project Description (at least 10 characters).');
      return;
    }
    if (!customerName.trim()) {
      setError('Please provide a Contact Person name.');
      return;
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!customerEmail.trim() || !emailRegex.test(customerEmail.trim())) {
      setError('Please provide a valid Email Address.');
      return;
    }
    if (
      preferredStartDate &&
      expectedCompletionDate &&
      new Date(expectedCompletionDate) < new Date(preferredStartDate)
    ) {
      setError('Expected Completion Date cannot be earlier than Preferred Start Date.');
      return;
    }

    setLoading(true);
    setUploadProgress(0);

    try {
      const requestId = `req-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      let attachmentMeta: {
        attachmentUrl?: string;
        attachmentName?: string;
        attachmentPath?: string;
        attachmentSize?: number;
        attachmentType?: string;
      } = {};

      if (selectedFile) {
        const uploaded = await uploadProjectAttachment(
          currentUser.uid,
          requestId,
          selectedFile,
          (pct) => setUploadProgress(pct)
        );
        attachmentMeta = {
          attachmentUrl: uploaded.downloadUrl,
          attachmentName: uploaded.fileName,
          attachmentPath: uploaded.storagePath,
          attachmentSize: uploaded.fileSize,
          attachmentType: uploaded.contentType,
        };
      }

      const created = await createFirestoreProjectRequest({
        requestId,
        customerName: customerName.trim(),
        customerEmail: customerEmail.trim(),
        customerPhone: customerPhone.trim(),
        companyName: companyName.trim(),
        projectTitle: projectTitle.trim(),
        serviceCategory: serviceCategory.trim(),
        projectDescription: projectDescription.trim(),
        budget,
        preferredStartDate,
        expectedCompletionDate,
        additionalRequirements: additionalRequirements.trim(),
        relatedProjectId: prefillProject?.id,
        ...attachmentMeta,
      });

      // Non-blocking email alert & activity logging
      logUserActivity(
        currentUser.uid,
        'Project Request Submitted',
        `Submitted project request "${created.projectTitle}" (${created.requestId})`
      ).catch(() => {});

      fetch('/api/project-inquiry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: customerName.trim(),
          companyName: companyName.trim(),
          email: customerEmail.trim(),
          phone: customerPhone.trim(),
          solutionType: serviceCategory.trim(),
          projectDescription: `[${created.requestId}] ${projectTitle.trim()} — ${projectDescription.trim()}`,
          requiredFeatures: additionalRequirements.trim(),
          budgetRange: budget,
          expectedCompletionDate,
          preferredContactMethod: 'Email',
        }),
      }).catch(() => {});

      setSuccessData({
        requestId: created.requestId,
        projectTitle: created.projectTitle,
      });
      setSelectedFile(null);
      setUploadProgress(0);
      if (onSuccess) onSuccess();
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to submit your project request. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden my-8">
        {/* Modal Header */}
        <div className="bg-slate-900 text-white px-6 py-5 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <span className="text-xs font-semibold uppercase tracking-wider text-blue-400">
              TesfayeTech Client Portal
            </span>
            <h2 className="text-lg sm:text-xl font-bold tracking-tight mt-0.5 truncate">
              {prefillProject
                ? `Request Customization: ${prefillProject.name}`
                : prefillService
                  ? `Request Project: ${prefillService}`
                  : 'Request a Project'}
            </h2>
          </div>
          <button
            type="button"
            onClick={handleResetAndClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 md:p-8 max-h-[78vh] overflow-y-auto">
          {!isAuthorizedForSubmission ? (
            /* Defense-in-depth auth gate if rendered without verified session */
            <div className="py-8 text-center space-y-4">
              <div className="w-14 h-14 bg-blue-50 border border-blue-200 text-blue-600 rounded-2xl flex items-center justify-center mx-auto">
                <Shield className="w-7 h-7" />
              </div>
              <h3 className="text-xl font-bold text-slate-900">Account Sign-In Required</h3>
              <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
                Please register or sign in to request a project. Verified accounts let you track request status updates and receive responses directly in your dashboard.
              </p>
              <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    handleResetAndClose();
                    onRequireAuth?.();
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold rounded-xl cursor-pointer"
                >
                  <span>Sign In or Register</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleResetAndClose}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs sm:text-sm font-semibold rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : successData ? (
            /* Submission Confirmation State */
            <div className="text-center py-8 space-y-4">
              <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <h3 className="text-2xl font-bold text-slate-900">Project Request Submitted</h3>
              <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
                Your request for <strong className="text-slate-900">{successData.projectTitle}</strong> has been saved to your account with status <strong className="text-amber-700">Pending</strong>. Our engineering team will review it shortly.
              </p>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600 max-w-sm mx-auto font-mono">
                Request Reference: <strong className="text-slate-900">{successData.requestId}</strong>
              </div>
              <div className="pt-4 flex flex-wrap items-center justify-center gap-3">
                {onNavigateDashboard && (
                  <button
                    type="button"
                    onClick={() => {
                      handleResetAndClose();
                      onNavigateDashboard();
                    }}
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                  >
                    <span>Track in My Dashboard</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleResetAndClose}
                  className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            /* Authenticated Project Request Form */
            <form onSubmit={handleSubmit} className="space-y-5">
              {error && (
                <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl flex items-start gap-2.5 text-xs text-red-700">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-600 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {/* Project Title & Service Category */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Project Title <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={200}
                    placeholder="e.g. Enterprise Client Portal Redesign"
                    value={projectTitle}
                    onChange={(e) => setProjectTitle(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Service Category <span className="text-red-500">*</span>
                  </label>
                  <select
                    required
                    value={serviceCategory}
                    onChange={(e) => setServiceCategory(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  >
                    {serviceCategoryOptions.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Project Description */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Project Description <span className="text-red-500">*</span>
                </label>
                <textarea
                  required
                  rows={3}
                  maxLength={5000}
                  placeholder="Describe your objectives, target users, core workflows, and desired outcomes..."
                  value={projectDescription}
                  onChange={(e) => setProjectDescription(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              {/* Expected Budget & Dates */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Expected Budget <span className="text-red-500">*</span>
                  </label>
                  <select
                    required
                    value={budget}
                    onChange={(e) => setBudget(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  >
                    {BUDGET_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-slate-400" />
                      <span>Preferred Start Date</span>
                    </span>
                  </label>
                  <input
                    type="date"
                    value={preferredStartDate}
                    onChange={(e) => setPreferredStartDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Expected Completion
                  </label>
                  <input
                    type="date"
                    value={expectedCompletionDate}
                    onChange={(e) => setExpectedCompletionDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                  />
                </div>
              </div>

              {/* Contact Person, Phone, Email */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-4">
                <div className="text-2xs font-bold uppercase tracking-wider text-slate-500">
                  Verified Contact Details
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Contact Person <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Full Name"
                      className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Phone Number
                    </label>
                    <input
                      type="tel"
                      maxLength={40}
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="+251 911 234 567"
                      className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 tabular-nums"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Email Address <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="email"
                      required
                      maxLength={150}
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      placeholder="name@company.com"
                      className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Company / Organization (Optional)
                    </label>
                    <input
                      type="text"
                      maxLength={150}
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="e.g. Horizon Logistics"
                      className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                  </div>
                </div>
              </div>

              {/* Additional Requirements */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Additional Requirements (Optional)
                </label>
                <textarea
                  rows={2}
                  maxLength={3000}
                  placeholder="Integrations, hosting preferences, compliance rules, or third-party APIs..."
                  value={additionalRequirements}
                  onChange={(e) => setAdditionalRequirements(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              {/* Optional Attachment Upload */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Attachment Upload (Optional · Max 10 MB)
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip,.txt,.csv,.png,.jpg,.jpeg,.webp,.gif"
                  onChange={handleFileChange}
                  className="hidden"
                />
                {!selectedFile ? (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full p-4 border border-dashed border-slate-300 hover:border-blue-500 hover:bg-blue-50/40 rounded-xl text-left flex items-center justify-between gap-3 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                        <Upload className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-800">
                          Attach specification brief, wireframe, or RFP
                        </div>
                        <div className="text-2xs text-slate-500 truncate">
                          PDF, Word, Excel, PowerPoint, ZIP, TXT, CSV, or Images
                        </div>
                      </div>
                    </div>
                    <span className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-2xs font-semibold text-slate-700 shrink-0">
                      Browse File
                    </span>
                  </button>
                ) : (
                  <div className="p-3.5 rounded-xl border border-blue-200 bg-blue-50/60 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Paperclip className="w-4 h-4 text-blue-600 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {selectedFile.name}
                        </div>
                        <div className="text-2xs text-slate-500 tabular-nums">
                          {(selectedFile.size / 1024).toFixed(0)} KB
                          {loading && uploadProgress > 0 && ` · Uploading ${uploadProgress}%`}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={handleRemoveFile}
                      className="p-1.5 text-slate-500 hover:text-red-600 rounded-lg hover:bg-white transition-colors cursor-pointer disabled:opacity-50"
                      title="Remove file"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              {/* Submit Actions */}
              <div className="pt-4 flex items-center justify-end gap-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={handleResetAndClose}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 active:scale-[0.98] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold rounded-xl shadow-sm flex items-center gap-2 transition-all cursor-pointer"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>
                        {selectedFile && uploadProgress < 100
                          ? `Uploading Attachment (${uploadProgress}%)...`
                          : 'Submitting Request...'}
                      </span>
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4" />
                      <span>Submit Project Request</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
