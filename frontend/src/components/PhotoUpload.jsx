import React, { useState, useCallback } from 'react';
import { Camera, X, Loader2, Image as ImageIcon, AlertCircle } from 'lucide-react';
import { validatePhotoFile, uploadProfilePhoto, createPreviewURL, revokePreviewURL } from '../services/photoService';
import api from '../services/api';

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

export default function PhotoUpload({
  currentPhotoUrl,
  currentPhotoPublicId,
  onPhotoUpdate,
  userId,
  role,
  disabled = false,
  className = '',
  showPreview = true,
  size = 'medium' // 'small', 'medium', 'large'
}) {
  const [previewUrl, setPreviewUrl] = useState(currentPhotoUrl || '');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState('');
  const fileInputRef = useState(null);

  const sizeClasses = {
    small: 'w-16 h-16',
    medium: 'w-24 h-24',
    large: 'w-32 h-32'
  };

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
      await api.put('/photo/me/photo', {
        photoUrl: result.downloadURL || '',
        photoPublicId: result.publicId,
        photoPath: result.path
      });

      // Use downloadURL if available, otherwise use the preview URL for display
      const displayUrl = result.downloadURL || previewUrl;
      setPreviewUrl(displayUrl);
      setError('');
      if (onPhotoUpdate) {
        onPhotoUpdate(displayUrl, result.publicId);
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
  }, [currentPhotoUrl, userId, role, onPhotoUpdate]);

  const handleRemovePhoto = useCallback(async () => {
    if (!window.confirm('Are you sure you want to remove this photo?')) return;

    try {
      await api.delete('/photo/me/photo', { data: { photoPath: currentPhotoPublicId } });
      setPreviewUrl('');
      setError('');
      if (onPhotoUpdate) {
        onPhotoUpdate('', '');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to remove photo');
    }
  }, [currentPhotoPublicId, onPhotoUpdate]);

  const triggerFileInput = useCallback(() => {
    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  }, []);

  const sizes = {
    small: { container: 'w-16 h-16', icon: 'w-6 h-6', button: 'p-1.5' },
    medium: { container: 'w-24 h-24', icon: 'w-8 h-8', button: 'p-2' },
    large: { container: 'w-32 h-32', icon: 'w-10 h-10', button: 'p-3' }
  };

  const s = sizes[size];

  return (
    <div className={`flex flex-col items-center space-y-3 ${className}`}>
      <div className="relative">
        <div className={`${s.container} rounded-2xl border-2 border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-800 relative flex items-center justify-center`}>
          {previewUrl ? (
            <img
              src={previewUrl}
              alt="Profile photo"
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="flex flex-col items-center justify-center text-slate-400">
              <ImageIcon className={`${s.icon} mb-1`} />
              <span className="text-xs">No photo</span>
            </div>
          )}

          {/* Upload Progress Overlay */}
          {isUploading && (
            <div className="absolute inset-0 bg-black/50 flex flex-col items-center justify-center rounded-2xl z-10">
              <div className="w-20 bg-slate-200 dark:bg-slate-700 rounded-full h-2">
                <div
                  className="bg-indigo-600 h-2 rounded-full transition-all duration-300"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
              <span className="text-white text-xs mt-2">{uploadProgress}%</span>
            </div>
          )}

          {/* Photo Actions Overlay */}
          {!isUploading && (
            <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity rounded-2xl">
              <div className="flex space-x-2">
                <button
                  onClick={triggerFileInput}
                  disabled={disabled || isUploading}
                  className={`${s.button} bg-white/90 dark:bg-slate-900/90 rounded-full shadow-lg hover:bg-white dark:hover:bg-slate-800 transition-all`}
                  title="Change photo"
                >
                  <Camera className="w-4 h-4 text-slate-700 dark:text-slate-300" />
                </button>
                {previewUrl && (
                  <button
                    onClick={handleRemovePhoto}
                    disabled={disabled || isUploading}
                    className={`${s.button} bg-white/90 dark:bg-slate-900/90 rounded-full shadow-lg hover:bg-red-50 dark:hover:bg-red-950/40 transition-all`}
                    title="Remove photo"
                  >
                    <X className="w-4 h-4 text-red-600 dark:text-red-400" />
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
      </div>

      {error && (
        <div className="w-full p-2 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-xs flex items-center gap-1">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {isUploading && (
        <div className="w-full text-center text-xs text-slate-500 dark:text-slate-400">
          Uploading... {uploadProgress}%
        </div>
      )}
    </div>
  );
}