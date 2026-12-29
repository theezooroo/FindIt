import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ImagePlus,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { getApiErrorMessage } from '../services/api.js';
import {
  createItemReport,
  requestUploadSignatures,
  updateItemReport,
  uploadFileToCloudinary,
} from '../services/itemService.js';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  ITEM_CATEGORIES,
  MAX_IMAGES_PER_ITEM,
  MAX_IMAGE_BYTES,
  formatDateInputValue,
} from '../utils/itemConstants.js';

function createIdempotencyKey() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function ReportItemModal({
  isOpen,
  mode = 'create',
  reportType = 'lost',
  initialItem = null,
  onClose,
  onSuccess,
}) {
  const isEdit = mode === 'edit' && Boolean(initialItem);
  const effectiveType = isEdit ? initialItem.type : reportType;
  const isFound = effectiveType === 'found';

  const [title, setTitle] = useState(initialItem?.title || '');
  const [category, setCategory] = useState(initialItem?.category || '');
  const [description, setDescription] = useState(initialItem?.description || '');
  const [location, setLocation] = useState(initialItem?.location || '');
  const [itemDate, setItemDate] = useState(
    isEdit ? formatDateInputValue(initialItem.itemDate) : formatDateInputValue(new Date())
  );
  const [color, setColor] = useState(initialItem?.color || '');
  const [brand, setBrand] = useState(initialItem?.brand || '');

  const [existingImages, setExistingImages] = useState(initialItem?.images || []);
  const [removedPublicIds, setRemovedPublicIds] = useState([]);
  // Each new image entry: { localId, file, previewUrl, progress, status, publicId, error }
  const [newImages, setNewImages] = useState([]);

  const [errorMessage, setErrorMessage] = useState('');
  const [isConflict, setIsConflict] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDirty, setIsDirty] = useState(false);

  const idempotencyKeyRef = useRef(createIdempotencyKey());
  const firstInputRef = useRef(null);
  const fileInputRef = useRef(null);
  const addPhotosBtnRef = useRef(null);
  const previewUrlsRef = useRef(new Set());
  const attemptCloseRef = useRef(null);

  const handleAttemptClose = () => {
    if (isSubmitting) return;
    if (isDirty) {
      const confirmed = window.confirm('Discard your unsaved changes?');
      if (!confirmed) return;
    }
    onClose();
  };
  attemptCloseRef.current = handleAttemptClose;

  // Body scroll lock, Escape handling and initial focus run ONLY when the modal opens/closes.
  useEffect(() => {
    if (!isOpen) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusTimer = window.setTimeout(() => firstInputRef.current?.focus(), 40);

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        attemptCloseRef.current?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  // Clean up all created object URLs on unmount to avoid memory leaks.
  useEffect(() => {
    const urls = previewUrlsRef.current;
    return () => {
      for (const url of urls) {
        URL.revokeObjectURL(url);
      }
      urls.clear();
    };
  }, []);

  if (!isOpen) {
    return null;
  }

  const totalImages = existingImages.length + newImages.length;

  const handleFileChange = (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length) return;

    setErrorMessage('');
    const availableSlots = MAX_IMAGES_PER_ITEM - totalImages;
    if (availableSlots <= 0) {
      setErrorMessage(`You can attach at most ${MAX_IMAGES_PER_ITEM} images per report.`);
      return;
    }

    const accepted = [];
    const rejected = [];

    for (const file of files) {
      if (accepted.length >= availableSlots) {
        rejected.push(`${file.name}: maximum ${MAX_IMAGES_PER_ITEM} images allowed`);
        continue;
      }

      if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.type)) {
        rejected.push(`${file.name}: unsupported format (use JPG, PNG or WebP)`);
        continue;
      }

      if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
        rejected.push(`${file.name}: exceeds 5 MB limit`);
        continue;
      }

      const previewUrl = URL.createObjectURL(file);
      previewUrlsRef.current.add(previewUrl);
      accepted.push({
        localId: createIdempotencyKey(),
        file,
        previewUrl,
        progress: 0,
        status: 'pending',
        publicId: null,
        error: '',
      });
    }

    if (accepted.length > 0) {
      setNewImages((prev) => [...prev, ...accepted]);
      setIsDirty(true);
    }

    if (rejected.length > 0) {
      setErrorMessage(rejected.join(' · '));
    }
  };

  const handleRemoveExistingImage = (publicId) => {
    setExistingImages((prev) => prev.filter((img) => img.publicId !== publicId));
    setRemovedPublicIds((prev) => [...new Set([...prev, publicId])]);
    setIsDirty(true);
  };

  const handleRemoveNewImage = (localId) => {
    setNewImages((prev) => {
      const target = prev.find((img) => img.localId === localId);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
        previewUrlsRef.current.delete(target.previewUrl);
      }
      return prev.filter((img) => img.localId !== localId);
    });
    setIsDirty(true);
  };

  const uploadPendingImages = async () => {
    const pending = newImages.filter((img) => !img.publicId);
    if (pending.length === 0) {
      return newImages.map((img) => ({ publicId: img.publicId, altText: title.trim().slice(0, 120) }));
    }

    let sigResponse;
    try {
      sigResponse = await requestUploadSignatures(pending.length);
    } catch (sigError) {
      const msg = getApiErrorMessage(
        sigError,
        'Unable to prepare image upload. Please wait a moment and try again.'
      );
      const wrapped = new Error(msg);
      wrapped.response = sigError?.response;
      wrapped.isAxiosError = sigError?.isAxiosError;
      throw wrapped;
    }
    const { uploadUrl, apiKey, signatures } = sigResponse.data;
    const updatedMap = new Map();

    for (let i = 0; i < pending.length; i += 1) {
      const entry = pending[i];
      const signatureData = signatures[i];

      setNewImages((prev) =>
        prev.map((img) =>
          img.localId === entry.localId ? { ...img, status: 'uploading', error: '', progress: 5 } : img
        )
      );

      try {
        const uploaded = await uploadFileToCloudinary({
          uploadUrl,
          apiKey,
          signatureData,
          file: entry.file,
          onProgress(pct) {
            setNewImages((prev) =>
              prev.map((img) => (img.localId === entry.localId ? { ...img, progress: pct } : img))
            );
          },
        });

        updatedMap.set(entry.localId, uploaded.publicId);
        setNewImages((prev) =>
          prev.map((img) =>
            img.localId === entry.localId
              ? { ...img, status: 'uploaded', progress: 100, publicId: uploaded.publicId, error: '' }
              : img
          )
        );
      } catch (uploadError) {
        setNewImages((prev) =>
          prev.map((img) =>
            img.localId === entry.localId
              ? { ...img, status: 'error', error: 'Upload failed — click Submit to retry.' }
              : img
          )
        );
        throw new Error(
          uploadError?.response?.data?.error?.message ||
            'One or more images failed to upload. Please retry submitting.'
        );
      }
    }

    return newImages.map((img) => ({
      publicId: img.publicId || updatedMap.get(img.localId),
      altText: title.trim().slice(0, 120),
    }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSubmitting) return;

    setErrorMessage('');
    setIsConflict(false);

    const trimmedTitle = title.trim();
    const trimmedDesc = description.trim();
    const trimmedLocation = location.trim();

    if (trimmedTitle.length < 2) {
      setErrorMessage('Title must be at least 2 characters long.');
      document.getElementById('report-title')?.focus();
      return;
    }
    if (!category) {
      setErrorMessage('Please choose a category.');
      document.getElementById('report-category')?.focus();
      return;
    }
    if (trimmedDesc.length < 5) {
      setErrorMessage('Description must be at least 5 characters long.');
      document.getElementById('report-description')?.focus();
      return;
    }
    if (trimmedLocation.length < 2) {
      setErrorMessage('Location must be at least 2 characters long.');
      document.getElementById('report-location')?.focus();
      return;
    }
    if (!itemDate) {
      setErrorMessage('Please provide the item date.');
      document.getElementById('report-date')?.focus();
      return;
    }
    if (isFound && totalImages < 1) {
      setErrorMessage('At least one image is required for a found item report.');
      addPhotosBtnRef.current?.focus();
      return;
    }
    if (totalImages > MAX_IMAGES_PER_ITEM) {
      setErrorMessage(`A maximum of ${MAX_IMAGES_PER_ITEM} images are allowed.`);
      return;
    }

    setIsSubmitting(true);

    try {
      const uploadedImages = await uploadPendingImages();

      if (isEdit) {
        const response = await updateItemReport(initialItem.id, {
          title: trimmedTitle,
          category,
          description: trimmedDesc,
          location: trimmedLocation,
          itemDate,
          color: color.trim(),
          brand: brand.trim(),
          addImages: uploadedImages,
          removeImagePublicIds: removedPublicIds,
        });
        setIsDirty(false);
        onSuccess(response.data?.item, 'Report updated successfully.');
      } else {
        const response = await createItemReport(
          {
            type: effectiveType,
            title: trimmedTitle,
            category,
            description: trimmedDesc,
            location: trimmedLocation,
            itemDate,
            color: color.trim(),
            brand: brand.trim(),
            images: uploadedImages,
          },
          idempotencyKeyRef.current
        );
        setIsDirty(false);
        onSuccess(response.data?.item, `${isFound ? 'Found' : 'Lost'} item reported successfully.`);
      }
    } catch (error) {
      const status = error?.response?.status;
      if (status === 409 && isEdit) {
        setIsConflict(true);
      }
      setErrorMessage(
        getApiErrorMessage(
          error,
          error?.isAxiosError
            ? 'Unable to save report. Please review your details and try again.'
            : error?.message || 'Unable to save report. Please review your details and try again.'
        )
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-0 backdrop-blur-[2px] sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) handleAttemptClose();
      }}
    >
      <div className="safe-bottom flex h-full w-full flex-col bg-bg-card sm:h-auto sm:max-h-[90vh] sm:max-w-2xl sm:rounded-2xl sm:border sm:border-border-subtle sm:shadow-xl">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-border-subtle px-5 py-4">
          <div>
            <h2 id="report-modal-title" className="text-lg font-semibold text-text-primary">
              {isEdit
                ? `Edit ${isFound ? 'Found' : 'Lost'} Report`
                : `Report ${isFound ? 'Found' : 'Lost'} Item`}
            </h2>
            <p className="text-xs text-text-secondary">
              {isFound
                ? 'Include at least one clear photo so the owner can identify it.'
                : 'Share clear details to help others recognize your missing item.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleAttemptClose}
            disabled={isSubmitting}
            aria-label="Close modal"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-text-secondary hover:bg-bg-muted hover:text-text-primary disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable form body */}
        <form
          id="report-item-form"
          onSubmit={handleSubmit}
          onChange={() => setIsDirty(true)}
          className="flex-1 space-y-4 overflow-y-auto px-5 py-5"
        >
          {errorMessage && (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs leading-relaxed text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
              {isConflict && (
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2.5 py-1 font-semibold text-rose-700 hover:bg-rose-100"
                >
                  <RefreshCw className="h-3 w-3" />
                  Reload
                </button>
              )}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="report-title" className="block text-sm font-medium text-text-primary">
                Title <span className="text-rose-500">*</span>
              </label>
              <input
                ref={firstInputRef}
                id="report-title"
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="e.g., Blue Sony wireless headphones"
                className="mt-1.5 h-11 w-full rounded-xl border border-border-subtle bg-bg-main px-3.5 text-sm text-text-primary focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>

            <div>
              <label
                htmlFor="report-category"
                className="block text-sm font-medium text-text-primary"
              >
                Category <span className="text-rose-500">*</span>
              </label>
              <select
                id="report-category"
                required
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                className="mt-1.5 h-11 w-full rounded-xl border border-border-subtle bg-bg-main px-3 text-sm text-text-primary focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                <option value="">Select category</option>
                {ITEM_CATEGORIES.map((cat) => (
                  <option key={cat.value} value={cat.value}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="report-date" className="block text-sm font-medium text-text-primary">
                Date {isFound ? 'found' : 'lost'} <span className="text-rose-500">*</span>
              </label>
              <input
                id="report-date"
                type="date"
                required
                max={formatDateInputValue(new Date())}
                value={itemDate}
                onChange={(event) => setItemDate(event.target.value)}
                className="mt-1.5 h-11 w-full rounded-xl border border-border-subtle bg-bg-main px-3 text-sm text-text-primary focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="report-location"
                className="block text-sm font-medium text-text-primary"
              >
                Campus location <span className="text-rose-500">*</span>
              </label>
              <input
                id="report-location"
                type="text"
                required
                minLength={2}
                maxLength={150}
                value={location}
                onChange={(event) => setLocation(event.target.value)}
                placeholder="e.g., Central Library 2nd floor stairs"
                className="mt-1.5 h-11 w-full rounded-xl border border-border-subtle bg-bg-main px-3.5 text-sm text-text-primary focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>

            <div>
              <label htmlFor="report-color" className="block text-sm font-medium text-text-primary">
                Color <span className="text-xs font-normal text-text-secondary">(optional)</span>
              </label>
              <input
                id="report-color"
                type="text"
                maxLength={50}
                value={color}
                onChange={(event) => setColor(event.target.value)}
                placeholder="e.g., Black, Navy Blue"
                className="mt-1.5 h-11 w-full rounded-xl border border-border-subtle bg-bg-main px-3.5 text-sm text-text-primary focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>

            <div>
              <label htmlFor="report-brand" className="block text-sm font-medium text-text-primary">
                Brand <span className="text-xs font-normal text-text-secondary">(optional)</span>
              </label>
              <input
                id="report-brand"
                type="text"
                maxLength={80}
                value={brand}
                onChange={(event) => setBrand(event.target.value)}
                placeholder="e.g., Sony, Apple, Casio"
                className="mt-1.5 h-11 w-full rounded-xl border border-border-subtle bg-bg-main px-3.5 text-sm text-text-primary focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="report-description"
                className="block text-sm font-medium text-text-primary"
              >
                Public description <span className="text-rose-500">*</span>
              </label>
              <textarea
                id="report-description"
                required
                minLength={5}
                maxLength={2000}
                rows={3}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Describe visible features so the right person can recognize it. Avoid posting private ID numbers or contact info publicly."
                className="mt-1.5 w-full rounded-xl border border-border-subtle bg-bg-main p-3.5 text-sm text-text-primary focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
              <p className="mt-1 text-[11px] leading-relaxed text-text-secondary">
                Interested users will contact you via private messaging. Open reports stay active for 30 days and can be renewed anytime.
              </p>
            </div>
          </div>

          {/* Images section */}
          <div className="space-y-3 border-t border-border-subtle pt-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-text-primary">
                    Photos{isFound && <span className="ml-0.5 text-rose-500">*</span>}
                  </span>
                  <span className="rounded-md bg-bg-muted px-2 py-0.5 text-xs font-medium text-text-secondary">
                    {totalImages}/{MAX_IMAGES_PER_ITEM} photos
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-text-secondary">
                  {isFound
                    ? 'Upload at least 1 photo and up to 5 photos.'
                    : 'Optional — upload up to 5 photos.'}
                </p>
              </div>
              <button
                ref={addPhotosBtnRef}
                type="button"
                disabled={totalImages >= MAX_IMAGES_PER_ITEM || isSubmitting}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-main px-3 text-xs font-semibold text-text-primary hover:bg-bg-muted disabled:cursor-not-allowed disabled:opacity-50"
              >
                <ImagePlus className="h-4 w-4" />
                Add photos
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={handleFileChange}
                className="hidden"
              />
            </div>

            <div className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-[11px] leading-relaxed text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Cover confidential details before photographing ID or bank cards. Uploaded image
                URLs are hosted on Cloudinary and accessible to anyone with the direct link. Allowed:
                JPG, PNG, WebP (max 5 MB each).
              </span>
            </div>

            {(existingImages.length > 0 || newImages.length > 0) && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {existingImages.map((img) => (
                  <div
                    key={img.publicId}
                    className="relative overflow-hidden rounded-xl border border-border-subtle bg-bg-muted"
                  >
                    <img
                      src={img.url}
                      alt={img.altText || 'Item photo'}
                      className="aspect-[4/3] w-full object-cover"
                    />
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => handleRemoveExistingImage(img.publicId)}
                      aria-label="Remove existing photo"
                      className="absolute right-1.5 top-1.5 inline-flex h-7 w-7 items-center justify-center rounded-full bg-slate-900/75 text-white hover:bg-rose-600 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}

                {newImages.map((img) => (
                  <div
                    key={img.localId}
                    className="relative overflow-hidden rounded-xl border border-border-subtle bg-bg-muted"
                  >
                    <img
                      src={img.previewUrl}
                      alt={img.file.name}
                      className="aspect-[4/3] w-full object-cover"
                    />
                    {img.status === 'uploading' && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/60 text-xs font-semibold text-white">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span className="mt-1">{img.progress}%</span>
                      </div>
                    )}
                    {img.status === 'uploaded' && (
                      <span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                        <CheckCircle2 className="h-3 w-3" />
                        Ready
                      </span>
                    )}
                    {img.status === 'error' && (
                      <span className="absolute inset-x-1 bottom-1 rounded bg-rose-600/90 px-1.5 py-0.5 text-[10px] font-medium text-white">
                        Failed
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => handleRemoveNewImage(img.localId)}
                      aria-label={`Remove ${img.file.name}`}
                      className="absolute right-1.5 top-1.5 inline-flex h-7 w-7 items-center justify-center rounded-full bg-slate-900/75 text-white hover:bg-rose-600 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </form>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-end gap-2.5 border-t border-border-subtle px-5 py-4">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={handleAttemptClose}
            className="inline-flex h-11 items-center justify-center rounded-xl border border-border-subtle bg-bg-main px-5 text-sm font-medium text-text-primary hover:bg-bg-muted disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="report-item-form"
            disabled={isSubmitting}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-white hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {isSubmitting
              ? 'Saving...'
              : isEdit
                ? 'Save Changes'
                : `Submit ${isFound ? 'Found' : 'Lost'} Report`}
          </button>
        </div>
      </div>
    </div>
  );
}
