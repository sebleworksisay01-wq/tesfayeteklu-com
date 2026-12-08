import React, { useState, useEffect } from 'react';
import {
  FolderKanban, Search, RefreshCw, CheckCircle2, AlertCircle,
  X, Download, Calendar, User as UserIcon, Mail, Phone, Building2,
  MessageSquare, Trash2, Send, Loader2, Paperclip, Clock,
} from 'lucide-react';
import { ProjectRequest, ProjectRequestStatus } from '../../types';
import {
  getAllProjectRequestsAdmin,
  updateProjectRequestAdmin,
  deleteProjectRequestAdmin,
} from '../../services/api';

interface ProjectRequestsManagerTabProps {
  onNotify?: (message: string) => void;
  reviewerEmail?: string;
}

const PROJECT_REQUEST_STATUSES: ProjectRequestStatus[] = [
  'Pending',
  'Under Review',
  'Approved',
  'In Progress',
  'Completed',
  'Rejected',
];

export const getProjectStatusBadgeClass = (status: ProjectRequestStatus | string) => {
  switch (status) {
    case 'Pending':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'Under Review':
      return 'bg-blue-50 text-blue-800 border-blue-200';
    case 'Approved':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'In Progress':
      return 'bg-indigo-50 text-indigo-800 border-indigo-200';
    case 'Completed':
      return 'bg-teal-50 text-teal-800 border-teal-200';
    case 'Rejected':
      return 'bg-red-50 text-red-800 border-red-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
};

export const ProjectRequestsManagerTab: React.FC<ProjectRequestsManagerTabProps> = ({
  onNotify,
  reviewerEmail,
}) => {
  const [requests, setRequests] = useState<ProjectRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');

  const [selectedRequest, setSelectedRequest] = useState<ProjectRequest | null>(null);
  const [draftStatus, setDraftStatus] = useState<ProjectRequestStatus>('Pending');
  const [draftResponse, setDraftResponse] = useState('');
  const [newComment, setNewComment] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadRequests = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getAllProjectRequestsAdmin();
      setRequests(data);
      if (selectedRequest) {
        const refreshed = data.find((r) => r.requestId === selectedRequest.requestId);
        if (refreshed) {
          setSelectedRequest(refreshed);
          setDraftStatus(refreshed.status);
          setDraftResponse(refreshed.adminResponse || '');
        }
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load project requests.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRequests();
  }, []);

  const handleSelectRequest = (req: ProjectRequest) => {
    setSelectedRequest(req);
    setDraftStatus(req.status);
    setDraftResponse(req.adminResponse || '');
    setNewComment('');
    setConfirmDeleteId(null);
  };

  const handleSaveUpdate = async () => {
    if (!selectedRequest) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await updateProjectRequestAdmin(selectedRequest.requestId, {
        status: draftStatus,
        adminResponse: draftResponse,
        newCommentText: newComment.trim() || undefined,
        reviewerEmail,
      });
      setRequests((prev) =>
        prev.map((r) => (r.requestId === updated.requestId ? updated : r))
      );
      setSelectedRequest(updated);
      setNewComment('');
      onNotify?.(`Updated project request ${updated.requestId} (${updated.status}).`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update project request.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (requestId: string) => {
    setSaving(true);
    setError(null);
    try {
      await deleteProjectRequestAdmin(requestId);
      setRequests((prev) => prev.filter((r) => r.requestId !== requestId));
      if (selectedRequest?.requestId === requestId) {
        setSelectedRequest(null);
      }
      setConfirmDeleteId(null);
      onNotify?.(`Deleted project request ${requestId}.`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete project request.');
    } finally {
      setSaving(false);
    }
  };

  const formatDate = (iso?: string) => {
    if (!iso) return 'Not specified';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  };

  const formatDateTime = (iso?: string) => {
    if (!iso) return 'Recently';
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

  const serviceCategories = Array.from(
    new Set(requests.map((r) => r.serviceCategory).filter(Boolean))
  );

  const filteredRequests = requests.filter((req) => {
    const q = searchQuery.toLowerCase().trim();
    const matchesSearch =
      !q ||
      req.requestId.toLowerCase().includes(q) ||
      req.projectTitle.toLowerCase().includes(q) ||
      req.customerName.toLowerCase().includes(q) ||
      req.customerEmail.toLowerCase().includes(q) ||
      req.serviceCategory.toLowerCase().includes(q);
    const matchesStatus = statusFilter === 'All' || req.status === statusFilter;
    const matchesCategory = categoryFilter === 'All' || req.serviceCategory === categoryFilter;
    return matchesSearch && matchesStatus && matchesCategory;
  });

  const pendingCount = requests.filter((r) => r.status === 'Pending').length;
  const activeCount = requests.filter((r) =>
    ['Under Review', 'Approved', 'In Progress'].includes(r.status)
  ).length;
  const completedCount = requests.filter((r) => r.status === 'Completed').length;

  return (
    <div className="space-y-5 max-w-6xl animate-in fade-in duration-150">
      {/* Header & Summary */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <FolderKanban className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Authenticated Project Requests ({requests.length})
              </h2>
              <p className="text-xs text-slate-500">
                Review verified customer project submissions, inspect uploaded attachments, and publish status updates.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder="Search requests..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg w-48 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 font-medium"
            >
              <option value="All">All Statuses</option>
              {PROJECT_REQUEST_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 font-medium max-w-[180px]"
            >
              <option value="All">All Services</option>
              {serviceCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={loadRequests}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Status Overview Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-100 text-xs">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
            <span className="text-slate-500 block text-2xs">Total Requests</span>
            <span className="text-lg font-extrabold text-slate-900 tabular-nums">{requests.length}</span>
          </div>
          <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/70">
            <span className="text-amber-800 block text-2xs">Pending Triage</span>
            <span className="text-lg font-extrabold text-amber-900 tabular-nums">{pendingCount}</span>
          </div>
          <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200/70">
            <span className="text-blue-800 block text-2xs">Active Scoping / Build</span>
            <span className="text-lg font-extrabold text-blue-900 tabular-nums">{activeCount}</span>
          </div>
          <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/70">
            <span className="text-emerald-800 block text-2xs">Completed</span>
            <span className="text-lg font-extrabold text-emerald-900 tabular-nums">{completedCount}</span>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl flex items-start gap-2.5 text-xs text-red-700">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {/* Master-Detail View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Table List */}
        <div
          className={`${
            selectedRequest ? 'lg:col-span-6' : 'lg:col-span-12'
          } bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs`}
        >
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
              <span>Loading project requests...</span>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase text-2xs tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Project &amp; Reference</th>
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-4">Service</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Submitted</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRequests.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-slate-400">
                        No project requests match the current filters.
                      </td>
                    </tr>
                  ) : (
                    filteredRequests.map((req) => (
                      <tr
                        key={req.requestId}
                        onClick={() => handleSelectRequest(req)}
                        className={`cursor-pointer transition-colors ${
                          selectedRequest?.requestId === req.requestId
                            ? 'bg-blue-50/70'
                            : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-slate-900 line-clamp-1">
                            {req.projectTitle}
                          </div>
                          <div className="text-2xs text-slate-500 font-mono mt-0.5 flex items-center gap-1.5">
                            <span>{req.requestId}</span>
                            {req.attachmentUrl && (
                              <Paperclip className="w-3 h-3 text-blue-600 inline" />
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-800">{req.customerName}</div>
                          <div className="text-2xs text-slate-500 truncate max-w-[160px]">
                            {req.customerEmail}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-slate-700 font-medium">
                          {req.serviceCategory}
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md border text-2xs font-bold whitespace-nowrap ${getProjectStatusBadgeClass(
                              req.status
                            )}`}
                          >
                            {req.status}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right text-slate-500 tabular-nums whitespace-nowrap">
                          {formatDate(req.submittedAt)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Selected Request Inspector & Response Editor */}
        {selectedRequest && (
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-5">
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-2xs text-slate-500">
                    {selectedRequest.requestId}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md border text-2xs font-bold ${getProjectStatusBadgeClass(
                      selectedRequest.status
                    )}`}
                  >
                    {selectedRequest.status}
                  </span>
                </div>
                <h3 className="text-base font-bold text-slate-900 mt-1">
                  {selectedRequest.projectTitle}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {selectedRequest.serviceCategory} · Submitted {formatDateTime(selectedRequest.submittedAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRequest(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer shrink-0"
                aria-label="Close detail panel"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Customer Card */}
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="flex items-center gap-2">
                <UserIcon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="font-semibold text-slate-900">{selectedRequest.customerName}</span>
              </div>
              <div className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="text-slate-700 truncate">{selectedRequest.customerEmail}</span>
              </div>
              {selectedRequest.customerPhone && (
                <div className="flex items-center gap-2">
                  <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="text-slate-700 tabular-nums">{selectedRequest.customerPhone}</span>
                </div>
              )}
              {selectedRequest.companyName && (
                <div className="flex items-center gap-2">
                  <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="text-slate-700">{selectedRequest.companyName}</span>
                </div>
              )}
            </div>

            {/* Timeline & Budget */}
            <div className="grid grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-2xs text-slate-400 block">Expected Budget</span>
                <span className="font-bold text-slate-800 mt-0.5 block">
                  {selectedRequest.budget}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-2xs text-slate-400 block">Preferred Start</span>
                <span className="font-bold text-slate-800 mt-0.5 block tabular-nums">
                  {formatDate(selectedRequest.preferredStartDate)}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-2xs text-slate-400 block">Target Completion</span>
                <span className="font-bold text-slate-800 mt-0.5 block tabular-nums">
                  {formatDate(selectedRequest.expectedCompletionDate)}
                </span>
              </div>
            </div>

            {/* Description & Additional Requirements */}
            <div className="space-y-3 text-xs">
              <div>
                <span className="text-2xs font-bold uppercase tracking-wider text-slate-400 block mb-1">
                  Project Description
                </span>
                <p className="text-slate-700 leading-relaxed bg-slate-50 p-3.5 rounded-xl border border-slate-200/70 whitespace-pre-wrap">
                  {selectedRequest.projectDescription}
                </p>
              </div>

              {selectedRequest.additionalRequirements && (
                <div>
                  <span className="text-2xs font-bold uppercase tracking-wider text-slate-400 block mb-1">
                    Additional Requirements
                  </span>
                  <p className="text-slate-700 leading-relaxed bg-slate-50 p-3 rounded-xl border border-slate-200/70 whitespace-pre-wrap">
                    {selectedRequest.additionalRequirements}
                  </p>
                </div>
              )}

              {selectedRequest.attachmentUrl && (
                <div>
                  <span className="text-2xs font-bold uppercase tracking-wider text-slate-400 block mb-1">
                    Customer Attachment
                  </span>
                  <a
                    href={selectedRequest.attachmentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    download={selectedRequest.attachmentName || 'attachment'}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 text-xs font-semibold transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{selectedRequest.attachmentName || 'Download Attachment'}</span>
                    {typeof selectedRequest.attachmentSize === 'number' && (
                      <span className="text-2xs text-blue-600 tabular-nums">
                        ({(selectedRequest.attachmentSize / 1024).toFixed(0)} KB)
                      </span>
                    )}
                  </a>
                </div>
              )}
            </div>

            {/* Status & Official Response Form */}
            <div className="pt-4 border-t border-slate-200 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1.5">
                  Update Project Status
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {PROJECT_REQUEST_STATUSES.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setDraftStatus(st)}
                      className={`px-2.5 py-1.5 rounded-lg text-2xs font-semibold border transition-colors cursor-pointer ${
                        draftStatus === st
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  Official Response to Customer (Visible in Customer Dashboard)
                </label>
                <textarea
                  rows={3}
                  maxLength={3000}
                  value={draftResponse}
                  onChange={(e) => setDraftResponse(e.target.value)}
                  placeholder="Provide project feedback, estimated milestones, quotation summary, or next steps..."
                  className="w-full px-3.5 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  Append Comment Entry (Optional)
                </label>
                <input
                  type="text"
                  maxLength={500}
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  placeholder="Add a timestamped status note or follow-up comment..."
                  className="w-full px-3.5 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              {selectedRequest.adminComments && selectedRequest.adminComments.length > 0 && (
                <div className="space-y-2">
                  <span className="text-2xs font-bold uppercase tracking-wider text-slate-400 block">
                    Comment Log ({selectedRequest.adminComments.length})
                  </span>
                  <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                    {selectedRequest.adminComments.map((cmt) => (
                      <div
                        key={cmt.id}
                        className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70 text-2xs"
                      >
                        <div className="flex items-center justify-between text-slate-500 mb-0.5">
                          <span className="font-semibold text-slate-800">{cmt.author}</span>
                          <span className="tabular-nums">{formatDateTime(cmt.date)}</span>
                        </div>
                        <p className="text-slate-700">{cmt.text}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                {confirmDeleteId === selectedRequest.requestId ? (
                  <div className="flex items-center gap-2">
                    <span className="text-2xs font-semibold text-red-700">Confirm delete?</span>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleDelete(selectedRequest.requestId)}
                      className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white text-2xs font-semibold rounded-lg cursor-pointer"
                    >
                      Yes, Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-2xs font-semibold rounded-lg cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(selectedRequest.requestId)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-red-600 hover:bg-red-50 rounded-lg text-xs font-semibold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveUpdate}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold rounded-xl shadow-xs transition-colors cursor-pointer"
                >
                  {saving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>{saving ? 'Saving Update...' : 'Save Status & Response'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
