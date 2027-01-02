import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import StatusBadge from '../../components/StatusBadge';
import ConfirmationModal from '../../components/ConfirmationModal';
import { UserCog, Plus, Send, KeyRound, Loader2, X } from 'lucide-react';

function hasValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

function isTeacherOrStudent(user) {
  return user?.role === 'teacher' || user?.role === 'student';
}

function isActiveTeacherOrStudent(user) {
  return isTeacherOrStudent(user) && user?.isActive !== false;
}

export default function UsersManagement() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState('teacher');
  const [password, setPassword] = useState('');
  const [actionConfirm, setActionConfirm] = useState(null);
  const [bulkConfirmAction, setBulkConfirmAction] = useState(null);
  const [sendingAction, setSendingAction] = useState(null);
  const [bulkSending, setBulkSending] = useState(null);
  const [actionFeedback, setActionFeedback] = useState(null);
  const [roleFilter, setRoleFilter] = useState('all');

  const fetchUsers = async () => {
    try {
      setLoading(true);
      const res = await api.get('/users');
      if (res.data.success) setUsers(res.data.data);
    } catch (err) {
      setError('Failed to fetch user accounts.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const handleCreateUser = async (e) => {
    e.preventDefault();
    try {
      await api.post('/users', { email, fullName: name, name, role, ...(password ? { password } : {}) });
      setIsAddModalOpen(false);
      setEmail('');
      setName('');
      setPassword('');
      fetchUsers();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to create user.');
    }
  };

  const handleRoleChange = async (userId, newRole) => {
    try {
      await api.patch(`/users/${userId}/role`, { role: newRole });
      fetchUsers();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update role.');
    }
  };

  const handleToggleStatus = async (userId, currentStatus) => {
    try {
      await api.patch(`/users/${userId}/status`, { isActive: !currentStatus });
      fetchUsers();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to change status.');
    }
  };

  const handleSingleAction = async () => {
    const confirm = actionConfirm;
    if (!confirm?.user) return;
    const target = confirm.user;
    const actionType = confirm.type;
    setActionConfirm(null);
    if (!hasValidEmail(target.email) || !isActiveTeacherOrStudent(target)) return;
    setActionFeedback(null);
    try {
      setSendingAction({ userId: target.id, type: actionType });
      const endpoint =
        actionType === 'unique-password'
          ? `/admin/users/${target.id}/send-unique-password`
          : `/admin/users/${target.id}/send-password-reset-email`;
      const res = await api.post(endpoint);
      setActionFeedback({
        type: 'success',
        message:
          res.data?.message ||
          (actionType === 'unique-password'
            ? `A unique password was emailed to ${target.email}.`
            : `Password reset / setup email sent to ${target.email}.`),
      });
    } catch (err) {
      setActionFeedback({
        type: 'error',
        message:
          err.response?.data?.message ||
          (actionType === 'unique-password'
            ? 'Failed to send unique password email.'
            : 'Failed to send password reset email.'),
      });
    } finally {
      setSendingAction(null);
    }
  };

  const handleBulkAction = async () => {
    const actionType = bulkConfirmAction;
    if (!actionType) return;
    setBulkConfirmAction(null);
    setActionFeedback(null);
    try {
      setBulkSending(actionType);
      const endpoint =
        actionType === 'unique-password'
          ? '/admin/users/send-all-unique-passwords'
          : '/admin/users/send-all-password-reset-emails';
      const res = await api.post(endpoint);
      const summary = res.data?.summary || {};
      const sent = Number(summary.sent || 0);
      const skipped = Number(summary.skipped || 0);
      const failed = Number(summary.failed || 0);
      const totalEligible = Number(summary.totalEligible || 0);
      const label = actionType === 'unique-password' ? 'Unique password emails' : 'Reset link emails';
      const summaryText = `${label}: ${sent} sent, ${skipped} skipped (missing/invalid email), ${failed} failed out of ${totalEligible} eligible account(s).`;
      const allFailed = sent === 0 && failed > 0;
      const hasIssue = failed > 0 || skipped > 0;
      setActionFeedback({
        type: allFailed ? 'error' : hasIssue ? 'warning' : 'success',
        message: res.data?.message || summaryText,
      });
    } catch (err) {
      setActionFeedback({
        type: 'error',
        message:
          err.response?.data?.message ||
          (actionType === 'unique-password'
            ? 'Failed to send bulk unique passwords.'
            : 'Failed to send bulk password reset emails.'),
      });
    } finally {
      setBulkSending(null);
    }
  };

  const filteredUsers = users.filter((u) => {
    if (roleFilter === 'all') return true;
    if (roleFilter === 'teacher') return u.role === 'teacher';
    if (roleFilter === 'student') return u.role === 'student';
    if (roleFilter === 'admin') {
      return u.role === 'admin' || u.role === 'super_admin' || Boolean(u.isOwner);
    }
    if (roleFilter === 'accounts_admin') {
      return u.role === 'accounts_admin' || u.role === 'accounts_staff';
    }
    return true;
  });

  const actionBusy = Boolean(sendingAction) || Boolean(bulkSending);
  const hasEligibleBulkUsers = users.some(isActiveTeacherOrStudent);

  const feedbackToneClass =
    actionFeedback?.type === 'error'
      ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300'
      : actionFeedback?.type === 'warning'
        ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300'
        : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center space-x-2">
            <UserCog className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
            <span>User & Access Control</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Configure portal user credentials, security roles, and account access permissions
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter users by role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="text-xs px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300"
          >
            <option value="all">All roles</option>
            <option value="teacher">Teachers</option>
            <option value="student">Students</option>
            <option value="admin">Admins</option>
            <option value="accounts_admin">Accounts</option>
          </select>
          <button
            type="button"
            onClick={() => setBulkConfirmAction('reset-link')}
            disabled={actionBusy || loading || !hasEligibleBulkUsers}
            title={
              hasEligibleBulkUsers
                ? 'Send password reset links to all active Teacher and Student accounts'
                : 'No active Teacher or Student accounts available'
            }
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {bulkSending === 'reset-link' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            <span>{bulkSending === 'reset-link' ? 'Sending...' : 'Send All Users Reset Link'}</span>
          </button>
          <button
            type="button"
            onClick={() => setBulkConfirmAction('unique-password')}
            disabled={actionBusy || loading || !hasEligibleBulkUsers}
            title={
              hasEligibleBulkUsers
                ? 'Email a unique random password to all active Teacher and Student accounts'
                : 'No active Teacher or Student accounts available'
            }
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {bulkSending === 'unique-password' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <KeyRound className="w-3.5 h-3.5" />
            )}
            <span>{bulkSending === 'unique-password' ? 'Sending...' : 'Send All Users Unique Password'}</span>
          </button>
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="inline-flex items-center justify-center space-x-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 shadow-xs transition"
          >
            <Plus className="w-4 h-4" />
            <span>Add System User</span>
          </button>
        </div>
      </div>

      {error && <div className="p-3 rounded-xl bg-rose-50 text-xs text-rose-700">{error}</div>}

      {actionFeedback && (
        <div
          role={actionFeedback.type === 'error' ? 'alert' : 'status'}
          className={`p-3 rounded-xl text-xs border ${feedbackToneClass}`}
        >
          {actionFeedback.message}
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-800 uppercase tracking-wider">
              <tr>
                <th className="py-3 px-4">User</th>
                <th className="py-3 px-3">Role</th>
                <th className="py-3 px-3">Portal Access</th>
                <th className="py-3 px-3 text-center">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan="5" className="text-center py-8 text-slate-400">Loading user accounts...</td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan="5" className="text-center py-8 text-slate-400">No user accounts match this role filter.</td>
                </tr>
              ) : (
                filteredUsers.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition">
                    <td className="py-3 px-4">
                      <div className="flex items-center space-x-2.5">
                        <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center font-bold text-xs text-slate-700 dark:text-slate-300">
                          {u.name ? u.name[0].toUpperCase() : 'U'}
                        </div>
                        <div>
                          <p className="font-bold text-slate-900 dark:text-white leading-tight flex items-center space-x-1.5">
                            <span>{u.fullName || u.name || 'Unnamed User'}</span>
                            {u.isOwner && (
                              <span className="text-[10px] font-bold px-1.5 py-0.2 bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-400 rounded">
                                OWNER
                              </span>
                            )}
                          </p>
                          <span className="text-[11px] text-slate-400 font-mono">{u.email}</span>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      {u.isOwner || u.role === 'super_admin' || u.role === 'admin' ? (
                        <span className="font-bold text-indigo-600 dark:text-indigo-400">{u.isOwner || u.role === 'super_admin' ? 'Super Admin' : 'Admin'}</span>
                      ) : (
                        <select
                          aria-label="Assign role"
                          value={u.role}
                          onChange={(e) => handleRoleChange(u.id, e.target.value)}
                          className="text-xs p-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300"
                        >
                          <option value="accounts_admin">Accounts Admin</option>
                          <option value="accounts_staff">Accounts Staff</option>
                          <option value="teacher">Teacher</option>
                          <option value="student">Student</option>
                        </select>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex flex-wrap gap-1">
                        {(u.portalAccess || [u.role]).map((p, idx) => (
                          <span key={idx} className="px-1.5 py-0.5 rounded text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 capitalize">
                            {p.replace('_', ' ')}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-center">
                      <StatusBadge status={u.isActive !== false ? 'ACTIVE' : 'INACTIVE'} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        {isActiveTeacherOrStudent(u) && (
                          <>
                            <button
                              type="button"
                              onClick={() => setActionConfirm({ type: 'reset-link', user: u })}
                              disabled={!hasValidEmail(u.email) || actionBusy}
                              title={
                                !hasValidEmail(u.email)
                                  ? 'No registered email available'
                                  : 'Send password reset / setup email'
                              }
                              className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              {sendingAction?.userId === u.id && sendingAction?.type === 'reset-link' ? (
                                <>
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                  <span>Sending...</span>
                                </>
                              ) : (
                                <>
                                  <Send className="w-3 h-3" />
                                  <span>Send Reset Link</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => setActionConfirm({ type: 'unique-password', user: u })}
                              disabled={!hasValidEmail(u.email) || actionBusy}
                              title={
                                !hasValidEmail(u.email)
                                  ? 'No registered email available'
                                  : 'Generate and email a unique random password'
                              }
                              className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              {sendingAction?.userId === u.id && sendingAction?.type === 'unique-password' ? (
                                <>
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                  <span>Sending...</span>
                                </>
                              ) : (
                                <>
                                  <KeyRound className="w-3 h-3" />
                                  <span>Send Unique Password</span>
                                </>
                              )}
                            </button>
                          </>
                        )}
                        {!u.isOwner && (
                          <button
                            onClick={() => handleToggleStatus(u.id, u.isActive !== false)}
                            className={`text-xs font-semibold px-2.5 py-1 rounded transition ${
                              u.isActive !== false
                                ? 'text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                                : 'text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                            }`}
                          >
                            {u.isActive !== false ? 'Deactivate' : 'Activate'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add User Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs">
          <div className="relative max-h-[calc(100vh_-_2rem)] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl supports-[height:100dvh]:max-h-[calc(100dvh_-_2rem)] dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Add User Account
              </h3>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
                aria-label="Close dialog"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateUser} className="space-y-4 mt-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Rahul Sen"
                  className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Email Address *
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="user@school.edu"
                  className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  System Role
                </label>
                <select
                  aria-label="System role"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="accounts_admin">Accounts Admin</option>
                  <option value="accounts_staff">Accounts Staff</option>
                  <option value="teacher">Teacher</option>
                  <option value="student">Student</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Initial Password
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full text-xs p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 rounded-lg shadow-xs"
                >
                  Create User
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmationModal
        isOpen={Boolean(actionConfirm)}
        title={
          actionConfirm?.type === 'unique-password'
            ? 'Send unique password?'
            : 'Send password reset / setup email?'
        }
        message={
          actionConfirm?.user
            ? actionConfirm.type === 'unique-password'
              ? `Generate a unique random password for ${actionConfirm.user.fullName || actionConfirm.user.name || 'this account'} (${actionConfirm.user.email}) and email it to them? Their current password will be replaced only after the email is delivered.`
              : `Send a password reset / setup link to ${actionConfirm.user.fullName || actionConfirm.user.name || 'this account'} (${actionConfirm.user.email})? The link is valid for 1 hour and can be used once.`
            : ''
        }
        confirmText={actionConfirm?.type === 'unique-password' ? 'Send Unique Password' : 'Send Reset Email'}
        cancelText="Cancel"
        confirmVariant="primary"
        onConfirm={handleSingleAction}
        onClose={() => setActionConfirm(null)}
      />

      <ConfirmationModal
        isOpen={Boolean(bulkConfirmAction)}
        title={
          bulkConfirmAction === 'unique-password'
            ? 'Send unique passwords to all eligible users?'
            : 'Send reset links to all eligible users?'
        }
        message={
          bulkConfirmAction === 'unique-password'
            ? 'Generate a unique random password for every active Teacher and Student account with a valid email address and email each user their own password? Accounts without a valid email will be skipped.'
            : 'Send a password reset / setup link to every active Teacher and Student account with a valid email address? Accounts without a valid email will be skipped.'
        }
        confirmText={
          bulkConfirmAction === 'unique-password' ? 'Send All Unique Passwords' : 'Send All Reset Links'
        }
        cancelText="Cancel"
        confirmVariant="primary"
        onConfirm={handleBulkAction}
        onClose={() => setBulkConfirmAction(null)}
      />
    </div>
  );
}
