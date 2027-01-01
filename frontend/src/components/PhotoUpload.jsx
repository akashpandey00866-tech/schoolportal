import React, { useState, useCallback, useRef } from 'react';
import { Camera, X, Loader2, Image as ImageIcon, AlertCircle } from 'lucide-react';
import { validatePhotoFile, uploadProfilePhoto, createPreviewURL, revokePreviewURL } from '../services/photoService';
import api from '../services/api';
import {
  Card,
  InlineError,
  Spinner,
  Badge,
} from './erp/ErpUI';

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

const sizeClasses = {
  small: 'w-16 h-16',
  medium: 'w-24 h-24',
  large: 'w-32 h-32',
};

export default function PhotoUpload({
  currentPhotoUrl,
  currentPhotoPublicId,
  onPhotoUpdate,
  userId,
  role,
  disabled = false,
  className = '',
  showPreview = true,
  size = 'medium', // 'small', 'medium', 'large'
}) {
  const [previewUrl, setPreviewUrl] = useState(currentPhotoUrl || '');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState('');
  const fileInputRef = useRef(null);

  React.useEffect(() => () => {
    if (previewUrl?.startsWith('blob:')) revokePreviewURL(previewUrl);
  }, [previewUrl]);

  // Managed records are saved by the parent form. Never change the
  // administrator's own account photo from a student or teacher form.
  const managed = ['student','teacher'].includes(role) && Boolean(onPhotoUpdate);
  const handleFileSelect = useCallback(async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    // Validate file
    const validation = validatePhotoFile(file);
    if (!validation.valid) {
      setError(validation.error);
      return;
    }

    setError('');
    setIsUploading(true);
    setUploadProgress(0);

    // Create preview
    const preview = createPreviewURL(file);
    setPreviewUrl(preview);

    try {
      // Get current user from auth context (we'll pass it via props or get from auth)
      const user = JSON.parse(localStorage.getItem('user') || '{}');
      const userIdForUpload = userId || user?.id;
      const roleForUpload = role || user?.role;

      if (!userIdForUpload || !roleForUpload) {
        throw new Error('User ID or role not available');
      }

      const result = await uploadProfilePhoto(file, userIdForUpload, roleForUpload, (progress) => {
        setUploadProgress(progress);
      });

      // Update backend with new photo URL
      // In emulator mode, downloadURL will be empty, so we send empty string
      // The backend will store the publicId/path and generate the URL on-the-fly when needed
      if (!managed) await api.put('/photo/me/photo', {
        photoUrl: result.downloadURL || '',
        photoPublicId: result.publicId,
        photoPath: result.path,
      });

      // Use downloadURL if available, otherwise use the preview URL for display
      const displayUrl = result.downloadURL || preview;
      setPreviewUrl(displayUrl);
      setError('');
      if (onPhotoUpdate) {
        onPhotoUpdate(result.downloadURL || '', result.publicId);
      }
    } catch (err) {
      console.error('[PhotoUpload] Upload failed:', err);
      setError(err.message || 'Failed to upload photo');
      setPreviewUrl(currentPhotoUrl || '');
    } finally {
      setIsUploading(false);
      setUploadProgress(0);
      // Clear file input
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  }, [currentPhotoUrl, userId, role, onPhotoUpdate, managed]);

  const handleRemovePhoto = useCallback(async () => {
    if (!window.confirm('Are you sure you want to remove this photo?')) return;

    try {
      // The backend derives and validates the owned path; never send a
      // client-selected Firebase Storage path for deletion.
      if (!managed) await api.delete('/photo/me/photo');
      setPreviewUrl('');
      setError('');
      if (onPhotoUpdate) {
        onPhotoUpdate('', '');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to remove photo');
    }
  }, [onPhotoUpdate, managed]);

  const triggerFileInput = useCallback(() => {
    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  }, []);

  const sizes = {
    small: { container: 'w-16 h-16', icon: 'w-6 h-6', button: 'p-1.5' },
    medium: { container: 'w-24 h-24', icon: 'w-8 h-8', button: 'p-2' },
    large: { container: 'w-32 h-32', icon: 'w-10 h-10', button: 'p-3' },
  };

  const s = sizes[size];

  return (
    <div className={`flex flex-col items-center space-y-3 ${className}`}>
      <Card className="relative" style={{ background: 'var(--e-surface)', borderColor: 'var(--e-rule)' }}>
        <div className={`${s.container} rounded-2xl border-2 overflow-hidden relative flex items-center justify-center`} style={{ borderColor: 'var(--e-rule)', background: 'var(--e-surface-2)' }}>
          {previewUrl ? (
            <img
              src={previewUrl}
              alt="Profile photo"
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="flex flex-col items-center justify-center" style={{ color: 'var(--e-ink-muted)' }}>
              <ImageIcon className={`${s.icon} mb-1`} />
              <span className="text-xs">No photo</span>
            </div>
          )}

          {/* Upload Progress Overlay */}
          {isUploading && (
            <div className="absolute inset-0 flex flex-col items-center justify-center rounded-2xl z-10" style={{ background: 'rgba(10, 20, 16, 0.7)', backdropFilter: 'blur(2px)' }}>
              <div className="w-20 h-2 rounded-full" style={{ background: 'var(--e-surface-2)' }}>
                <div
                  className="h-2 rounded-full transition-all duration-300"
                  style={{ background: 'var(--e-pine)', width: `${uploadProgress}%` }}
                />
              </div>
              <span className="text-white text-xs mt-2">{uploadProgress}%</span>
            </div>
          )}

          {/* Photo Actions Overlay */}
          {!isUploading && !disabled && (
            <div className="absolute inset-0 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity rounded-2xl" style={{ background: 'rgba(10, 20, 16, 0.5)' }}>
              <div className="flex space-x-2">
                <button
                  type="button"
                  onClick={triggerFileInput}
                  disabled={disabled || isUploading}
                  className={`${s.button} rounded-full shadow-lg transition-all`} style={{ background: 'var(--e-surface)', borderColor: 'var(--e-rule)' }}
                  title="Change photo"
                >
                  <Camera className="w-4 h-4" style={{ color: 'var(--e-pine)' }} />
                </button>
                {previewUrl && (
                  <button
                    type="button"
                    onClick={handleRemovePhoto}
                    disabled={disabled || isUploading}
                    className={`${s.button} rounded-full shadow-lg transition-all`} style={{ background: 'var(--e-surface)', borderColor: 'var(--e-rule)' }}
                    title="Remove photo"
                  >
                    <X className="w-4 h-4" style={{ color: 'var(--e-negative)' }} />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Hidden file input */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={handleFileSelect}
          className="hidden"
          disabled={disabled || isUploading}
        />
      </Card>

      {error && (
        <InlineError>{error}</InlineError>
      )}

      {isUploading && (
        <div className="w-full text-center text-xs" style={{ color: 'var(--e-ink-muted)' }}>
          Uploading... {uploadProgress}%
        </div>
      )}
    </div>
  );
}
