import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  Check,
  CheckCheck,
  Clock,
  Copy,
  CornerUpLeft,
  ExternalLink,
  Flag,
  Loader2,
  MapPin,
  MessageSquare,
  MoreVertical,
  Pencil,
  RefreshCw,
  Send,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { CategoryPlaceholder } from '../components/ItemCard.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { getUserInitials } from '../layouts/AuthenticatedLayout.jsx';
import { getApiErrorMessage } from '../services/api.js';
import { fetchItemById } from '../services/itemService.js';
import {
  blockConversationUser,
  clearConversationHistory,
  deleteConversationMessage,
  editConversationMessage,
  fetchConversationById,
  fetchConversationMessages,
  fetchConversations,
  markConversationRead,
  reportConversationAbuse,
  sendConversationMessage,
  sendFirstConversationMessage,
  unblockConversationUser,
} from '../services/platformService.js';
import {
  ITEM_STATUS_LABELS,
  ITEM_STATUS_STYLES,
  MAX_MESSAGE_LENGTH,
  MESSAGE_DELETE_FOR_EVERYONE_WINDOW_MS,
  MESSAGE_EDIT_WINDOW_MS,
  formatExpiryLabel,
  formatMessageTime,
  getDaysRemaining,
  isRequestCanceled,
} from '../utils/itemConstants.js';

const DELETED_TEXT = 'This message was deleted.';
const LONG_PRESS_MS = 480;

function createClientMessageId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '');
  }
  return `m-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function mergeMessages(existing, incoming) {
  const map = new Map();
  for (const m of existing) {
    map.set(m.id || m.clientMessageId, m);
  }
  for (const m of incoming) {
    if (m.clientMessageId) {
      for (const [key, val] of map.entries()) {
        if (val.isLocal && val.clientMessageId === m.clientMessageId) {
          map.delete(key);
        }
      }
    }
    map.set(m.id, m);
  }
  return Array.from(map.values()).sort((a, b) => {
    const t = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    if (t !== 0) return t;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });
}

function canEditMessage(msg, isMine, nowMs = Date.now()) {
  if (!msg || !isMine || msg.isLocal || msg.isDeletedForEveryone) return false;
  if ((msg.type || 'text') !== 'text' || msg.itemRef) return false;
  const createdMs = new Date(msg.createdAt).getTime();
  if (Number.isNaN(createdMs)) return false;
  return nowMs - createdMs <= MESSAGE_EDIT_WINDOW_MS;
}

function canDeleteForEveryone(msg, isMine, nowMs = Date.now()) {
  if (!msg || !isMine || msg.isLocal || msg.isDeletedForEveryone) return false;
  const createdMs = new Date(msg.createdAt).getTime();
  if (Number.isNaN(createdMs)) return false;
  return nowMs - createdMs <= MESSAGE_DELETE_FOR_EVERYONE_WINDOW_MS;
}

function UserAvatar({ name, sizeClass = 'h-10 w-10 text-xs' }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full border border-border-subtle bg-primary/10 font-semibold text-primary dark:bg-indigo-950/70 dark:text-indigo-300 ${sizeClass}`}
    >
      {getUserInitials(name)}
    </span>
  );
}

// Clean centered category icon without truncated label text inside compact thumbnails.
function ItemRefThumb({ itemRef, sizeClass = 'h-12 w-12' }) {
  const [failed, setFailed] = useState(false);
  if (itemRef?.imageUrl && !failed) {
    return (
      <img
        src={itemRef.imageUrl}
        alt={itemRef.title || 'Item'}
        loading="lazy"
        onError={() => setFailed(true)}
        className={`${sizeClass} shrink-0 rounded-lg border border-border-subtle object-cover`}
      />
    );
  }
  return (
    <div
      className={`${sizeClass} shrink-0 overflow-hidden rounded-lg border border-border-subtle`}
      aria-label={itemRef?.category || 'Item category'}
    >
      <CategoryPlaceholder
        category={itemRef?.category}
        showLabel={false}
        iconClassName="h-5 w-5 opacity-75"
      />
    </div>
  );
}

function ItemReferenceCard({ itemRef, compact = false, onRemove = null, isMine = false }) {
  if (!itemRef) return null;
  const isLost = itemRef.type === 'lost';
  const canOpenItem = Boolean(
    itemRef.isAvailable &&
      itemRef.itemId &&
      itemRef.status !== 'removed' &&
      itemRef.status !== 'expired'
  );

  return (
    <div
      className={`flex items-center gap-3 rounded-xl border p-2.5 text-left ${
        isMine
          ? 'border-white/25 bg-white/12 text-white'
          : 'border-border-subtle bg-bg-card text-text-primary'
      } ${compact ? 'w-full' : 'mb-2 max-w-xs'}`}
    >
      <ItemRefThumb itemRef={itemRef} sizeClass={compact ? 'h-11 w-11' : 'h-12 w-12'} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase ${
              isLost
                ? isMine
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                : isMine
                  ? 'bg-emerald-400 text-slate-950'
                  : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
            }`}
          >
            {isLost ? 'Lost' : 'Found'}
          </span>
          <span
            className={`rounded px-1.5 py-0.5 text-[9px] font-semibold ${
              isMine
                ? 'bg-white/20 text-white'
                : ITEM_STATUS_STYLES[itemRef.status] || ITEM_STATUS_STYLES.removed
            }`}
          >
            {ITEM_STATUS_LABELS[itemRef.status] || itemRef.status}
          </span>
        </div>
        <p className="mt-1 truncate text-xs font-semibold">{itemRef.title}</p>
        {itemRef.location && (
          <p
            className={`mt-0.5 flex items-center gap-1 truncate text-[10px] ${
              isMine ? 'text-white/80' : 'text-text-secondary'
            }`}
          >
            <MapPin className="h-3 w-3 shrink-0" />
            <span className="truncate">{itemRef.location}</span>
          </p>
        )}
        {!compact &&
          (canOpenItem ? (
            <Link
              to={`/app/items/${itemRef.itemId}`}
              className={`mt-1 inline-flex items-center gap-1 text-[10px] font-semibold hover:underline ${
                isMine ? 'text-white' : 'text-primary'
              }`}
            >
              View Item
              <ExternalLink className="h-2.5 w-2.5" />
            </Link>
          ) : (
            <span
              className={`mt-1 inline-block text-[10px] ${
                isMine ? 'text-white/70' : 'text-text-secondary'
              }`}
            >
              Item no longer available
            </span>
          ))}
      </div>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label="Remove item reference"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-text-secondary hover:bg-bg-muted hover:text-text-primary"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

// Message bubble supporting swipe-right reply, mobile long-press menu, and desktop 3-dot menu.
function MessageRow({
  msg,
  isMine,
  isHighlighted,
  isMenuOpen,
  onToggleMenu,
  onCloseMenu,
  onReply,
  onCopy,
  onEdit,
  onDelete,
  onJumpToReply,
  onRetry,
  onReport,
}) {
  const [swipeOffset, setSwipeOffset] = useState(0);
  const touchRef = useRef({
    active: false,
    horizontal: false,
    longPressFired: false,
    startX: 0,
    startY: 0,
    timer: null,
  });

  const isFailed = msg.sendStatus === 'failed';
  const isDeleted = Boolean(msg.isDeletedForEveryone);
  const canInteract = !msg.isLocal && Boolean(msg.id);
  const canReply = canInteract && !isDeleted;
  const allowEdit = canEditMessage(msg, isMine);
  const allowCopy = !isDeleted && Boolean(msg.text);

  const clearLongPress = () => {
    if (touchRef.current.timer) {
      window.clearTimeout(touchRef.current.timer);
      touchRef.current.timer = null;
    }
  };

  useEffect(() => () => clearLongPress(), []);

  const handleTouchStart = (e) => {
    if (!canInteract || e.touches.length !== 1) return;
    const t = e.touches[0];
    clearLongPress();
    touchRef.current = {
      active: true,
      horizontal: false,
      longPressFired: false,
      startX: t.clientX,
      startY: t.clientY,
      timer: window.setTimeout(() => {
        if (touchRef.current.active && !touchRef.current.horizontal) {
          touchRef.current.longPressFired = true;
          onToggleMenu(msg.id, true);
        }
      }, LONG_PRESS_MS),
    };
  };

  const handleTouchMove = (e) => {
    const state = touchRef.current;
    if (!state.active || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - state.startX;
    const dy = t.clientY - state.startY;

    // Any notable movement cancels long-press so vertical scrolling & swipes never conflict.
    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) {
      clearLongPress();
    }

    if (state.longPressFired) return;

    if (!state.horizontal) {
      if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
        state.active = false;
        return;
      }
      if (canReply && dx > 12 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        state.horizontal = true;
      } else {
        return;
      }
    }

    if (dx > 0) setSwipeOffset(Math.min(64, dx));
    else setSwipeOffset(0);
  };

  const handleTouchEnd = () => {
    clearLongPress();
    if (!touchRef.current.longPressFired && touchRef.current.horizontal && swipeOffset >= 44) {
      onReply(msg);
    }
    touchRef.current.active = false;
    touchRef.current.horizontal = false;
    touchRef.current.longPressFired = false;
    setSwipeOffset(0);
  };

  const actionControls = canInteract ? (
    <div className={`relative flex shrink-0 items-center gap-0.5 ${isMine ? 'flex-row-reverse' : 'flex-row'}`}>
      {canReply && (
        <button
          type="button"
          onClick={() => onReply(msg)}
          aria-label="Reply to message"
          title="Reply"
          className="hidden h-7 w-7 items-center justify-center rounded-full text-text-secondary opacity-0 transition-opacity hover:bg-bg-muted hover:text-text-primary focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary group-hover:opacity-100 group-focus-within:opacity-100 sm:inline-flex"
        >
          <CornerUpLeft className="h-3.5 w-3.5" />
        </button>
      )}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleMenu(msg.id);
        }}
        aria-label="Message actions"
        aria-haspopup="menu"
        aria-expanded={isMenuOpen}
        title="More actions"
        className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-text-secondary transition-opacity hover:bg-bg-muted hover:text-text-primary focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
          isMenuOpen ? 'bg-bg-muted opacity-100' : 'opacity-60 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100'
        }`}
      >
        <MoreVertical className="h-3.5 w-3.5" />
      </button>

      {isMenuOpen && (
        <div
          role="menu"
          onClick={(e) => e.stopPropagation()}
          className={`absolute top-8 z-30 w-40 overflow-hidden rounded-xl border border-border-subtle bg-bg-card py-1 shadow-lg ${
            isMine ? 'right-0' : 'left-0'
          }`}
        >
          {canReply && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onCloseMenu();
                onReply(msg);
              }}
              className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-text-primary hover:bg-bg-muted"
            >
              <CornerUpLeft className="h-3.5 w-3.5 text-text-secondary" />
              Reply
            </button>
          )}
          {allowCopy && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onCloseMenu();
                onCopy(msg.text);
              }}
              className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-text-primary hover:bg-bg-muted"
            >
              <Copy className="h-3.5 w-3.5 text-text-secondary" />
              Copy
            </button>
          )}
          {allowEdit && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onCloseMenu();
                onEdit(msg);
              }}
              className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-text-primary hover:bg-bg-muted"
            >
              <Pencil className="h-3.5 w-3.5 text-text-secondary" />
              Edit
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onCloseMenu();
              onDelete(msg);
            }}
            className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </button>
        </div>
      )}
    </div>
  ) : null;

  return (
    <div
      id={`msg-${msg.id || msg.clientMessageId}`}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      onContextMenu={(e) => {
        if (canInteract && window.matchMedia('(pointer: coarse)').matches) {
          e.preventDefault();
        }
      }}
      className={`group relative flex flex-col rounded-xl transition-colors ${
        isMine ? 'items-end' : 'items-start'
      } ${isHighlighted ? 'bg-amber-200/40 px-2 py-1 ring-2 ring-amber-400/70 dark:bg-amber-900/25' : ''}`}
    >
      {/* Swipe-reveal reply icon on touch devices */}
      {swipeOffset > 8 && (
        <span
          aria-hidden="true"
          style={{ opacity: Math.min(1, swipeOffset / 44) }}
          className="pointer-events-none absolute left-1 top-1/2 -translate-y-1/2 inline-flex h-7 w-7 items-center justify-center rounded-full bg-bg-muted text-primary shadow-xs"
        >
          <CornerUpLeft className="h-3.5 w-3.5" />
        </span>
      )}

      <div
        style={swipeOffset > 0 ? { transform: `translateX(${swipeOffset}px)` } : undefined}
        className={`flex max-w-full items-center gap-1.5 ${
          swipeOffset === 0 ? 'transition-transform duration-150' : ''
        } ${isMine ? 'flex-row-reverse' : 'flex-row'}`}
      >
        <div
          className={`max-w-[80vw] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed sm:max-w-[26rem] ${
            isDeleted
              ? 'border border-dashed border-border-subtle bg-bg-muted/60 italic text-text-secondary'
              : isMine
                ? isFailed
                  ? 'bg-rose-600 text-white'
                  : 'bg-primary text-white'
                : 'border border-border-subtle bg-bg-main text-text-primary'
          }`}
        >
          {/* Quoted reply block */}
          {!isDeleted && msg.replyTo && (
            msg.replyTo.available ? (
              <button
                type="button"
                onClick={() => onJumpToReply(msg.replyTo.messageId)}
                className={`mb-2 block w-full rounded-lg border-l-4 px-2.5 py-1.5 text-left text-xs transition-colors ${
                  isMine
                    ? 'border-white/70 bg-white/15 text-white hover:bg-white/25'
                    : 'border-primary bg-bg-muted/80 text-text-primary hover:bg-bg-muted'
                }`}
              >
                <p className={`truncate font-semibold ${isMine ? 'text-white' : 'text-primary dark:text-indigo-300'}`}>
                  {msg.replyTo.senderName}
                </p>
                {msg.replyTo.itemTitle && (
                  <p className={`truncate text-[10px] ${isMine ? 'text-white/85' : 'text-text-secondary'}`}>
                    Item: {msg.replyTo.itemTitle}
                  </p>
                )}
                <p className={`truncate text-[11px] ${isMine ? 'text-white/85' : 'text-text-secondary'}`}>
                  {msg.replyTo.previewText}
                  {msg.replyTo.isEdited ? ' (edited)' : ''}
                </p>
              </button>
            ) : (
              <div
                className={`mb-2 rounded-lg border-l-4 px-2.5 py-1.5 text-[11px] italic ${
                  isMine
                    ? 'border-white/50 bg-white/10 text-white/75'
                    : 'border-border-subtle bg-bg-muted text-text-secondary'
                }`}
              >
                {msg.replyTo.deletedForEveryone ? DELETED_TEXT : 'Original message no longer available.'}
              </div>
            )
          )}

          {!isDeleted && msg.itemRef && <ItemReferenceCard itemRef={msg.itemRef} isMine={isMine} />}
          <p className="whitespace-pre-wrap break-words">{isDeleted ? DELETED_TEXT : msg.text}</p>
        </div>

        {actionControls}
      </div>

      <div className="mt-1 flex items-center gap-1.5 px-1 text-[10px] text-text-secondary">
        <span>{formatMessageTime(msg.createdAt)}</span>
        {!isDeleted && msg.isEdited && <span className="italic">Edited</span>}
        {isMine && msg.sendStatus === 'sending' && <span>Sending...</span>}
        {isMine && !msg.isLocal && !isDeleted && (
          msg.readAt ? (
            <CheckCheck className="h-3 w-3 text-primary" aria-label="Read" />
          ) : (
            <Check className="h-3 w-3" aria-label="Sent" />
          )
        )}
        {!isMine && !msg.isLocal && !isDeleted && (
          <button
            type="button"
            onClick={() => onReport(msg)}
            className="opacity-0 transition-opacity hover:text-rose-600 focus-visible:opacity-100 group-hover:opacity-100"
          >
            Report
          </button>
        )}
        {isFailed && (
          <button
            type="button"
            onClick={() => onRetry(msg)}
            className="font-semibold text-rose-600 underline dark:text-rose-400"
          >
            Retry
          </button>
        )}
      </div>
    </div>
  );
}

export default function MessagesPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const itemFilter = searchParams.get('item') || '';
  const urlConvId = searchParams.get('conversation') || '';
  const urlAttachItemId = searchParams.get('attachItem') || '';
  const urlNewChatItemId = searchParams.get('newChatItem') || '';

  const [conversations, setConversations] = useState([]);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState('');

  const [selectedId, setSelectedId] = useState(urlConvId || '');
  const [activeConv, setActiveConv] = useState(null);
  const [messages, setMessages] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [nextBefore, setNextBefore] = useState(null);
  const [threadLoading, setThreadLoading] = useState(false);
  const [olderLoading, setOlderLoading] = useState(false);
  const [threadError, setThreadError] = useState('');
  const [notice, setNotice] = useState('');
  const [highlightedMsgId, setHighlightedMsgId] = useState(null);
  const [openMenuId, setOpenMenuId] = useState(null);
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);

  // Temporary unsent composer state (never creates an empty persistent conversation).
  const [draftChat, setDraftChat] = useState(null);
  const [draftLoading, setDraftLoading] = useState(false);
  const [attachedItem, setAttachedItem] = useState(null);
  const [replyTarget, setReplyTarget] = useState(null);
  const [drafts, setDrafts] = useState({});
  const sendingFirstRef = useRef(false);

  // Action modals
  const [editTarget, setEditTarget] = useState(null);
  const [editText, setEditText] = useState('');
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [clearSubmitting, setClearSubmitting] = useState(false);
  const [reportModal, setReportModal] = useState(null);
  const [reportReason, setReportReason] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [blockBusy, setBlockBusy] = useState(false);

  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;
  const activeConvRef = useRef(activeConv);
  activeConvRef.current = activeConv;
  const rateLimitedUntilRef = useRef(0);
  const listRequestIdRef = useRef(0);
  const msgRequestIdRef = useRef(0);
  const listAbortRef = useRef(null);
  const msgAbortRef = useRef(null);
  const composerRef = useRef(null);
  const messagesContainerRef = useRef(null);
  const messagesEndRef = useRef(null);
  const scrollModeRef = useRef('auto');
  const isNearBottomRef = useRef(true);
  const pendingPrependRef = useRef(null);
  const prevMsgCountRef = useRef(0);
  const highlightTimerRef = useRef(null);

  useEffect(() => {
    const closeMenus = () => {
      setOpenMenuId(null);
      setHeaderMenuOpen(false);
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') closeMenus();
    };
    document.addEventListener('click', closeMenus);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('click', closeMenus);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  useEffect(() => {
    if (urlConvId && urlConvId !== selectedIdRef.current) {
      setSelectedId(urlConvId);
      setDraftChat(null);
    }
  }, [urlConvId]);

  // Load read-only item eligibility when opening a temporary composer via ?newChatItem=<itemId>.
  // Leaving without sending creates ZERO conversation rows, notifications, or unread counts.
  useEffect(() => {
    if (!urlNewChatItemId || urlConvId) {
      setDraftLoading(false);
      if (!urlNewChatItemId) setDraftChat(null);
      return undefined;
    }

    const controller = new AbortController();
    setDraftLoading(true);
    setThreadError('');
    setNotice('');
    setSelectedId('');
    setActiveConv(null);
    setMessages([]);
    setReplyTarget(null);

    fetchItemById(urlNewChatItemId, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        const it = res.data?.item;
        if (!it) {
          setDraftChat(null);
          setThreadError('Item report not found or unavailable.');
          return;
        }
        // If a unified conversation already exists with this reporter, open it normally.
        if (it.myConversationId) {
          setDraftChat(null);
          const next = new URLSearchParams(searchParams);
          next.delete('newChatItem');
          next.set('conversation', it.myConversationId);
          next.set('attachItem', it.id);
          setSearchParams(next, { replace: true });
          setSelectedId(it.myConversationId);
          return;
        }
        if (!it.canMessage) {
          setDraftChat(null);
          setAttachedItem(null);
          setThreadError(
            it.isBlocked
              ? 'Messaging is unavailable because one participant has blocked the other.'
              : it.status !== 'open'
                ? 'New conversations cannot be started from a resolved or expired report.'
                : 'You cannot start a conversation on this report.'
          );
          return;
        }

        setDraftChat({
          itemId: it.id,
          otherUser: {
            id: String(it.reportedBy?.id || ''),
            name: it.reportedBy?.name || 'FindIt User',
          },
          canSend: true,
        });
        setAttachedItem({
          itemId: it.id,
          title: it.title,
          type: it.type,
          category: it.category,
          location: it.location,
          status: it.status,
          imageUrl: it.images?.[0]?.url || null,
          isAvailable: true,
        });
        window.setTimeout(() => composerRef.current?.focus(), 40);
      })
      .catch((error) => {
        if (isRequestCanceled(error) || controller.signal.aborted) return;
        setDraftChat(null);
        setThreadError(getApiErrorMessage(error, 'Unable to prepare conversation.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setDraftLoading(false);
      });

    return () => controller.abort();
  }, [urlNewChatItemId, urlConvId]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!urlAttachItemId) return undefined;
    const controller = new AbortController();
    fetchItemById(urlAttachItemId, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        const it = res.data?.item;
        if (it && it.status !== 'expired') {
          setAttachedItem({
            itemId: it.id,
            title: it.title,
            type: it.type,
            category: it.category,
            location: it.location,
            status: it.status,
            imageUrl: it.images?.[0]?.url || null,
            isAvailable: true,
          });
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [urlAttachItemId]);

  const clearAttachItemParam = useCallback(() => {
    setAttachedItem(null);
    if (searchParams.has('attachItem')) {
      const next = new URLSearchParams(searchParams);
      next.delete('attachItem');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const loadConversations = useCallback(
    async ({ silent = false } = {}) => {
      if (silent && listAbortRef.current) return;
      if (Date.now() < rateLimitedUntilRef.current) {
        if (!silent) {
          setListLoading(false);
          setListError('Too many requests. Please wait a moment and retry.');
        }
        return;
      }

      if (listAbortRef.current) listAbortRef.current.abort();
      const controller = new AbortController();
      listAbortRef.current = controller;
      const requestId = listRequestIdRef.current + 1;
      listRequestIdRef.current = requestId;

      if (!silent) {
        setListLoading(true);
        setListError('');
      }

      try {
        const params = { limit: 40 };
        if (itemFilter) params.itemId = itemFilter;
        const res = await fetchConversations(params, controller.signal);
        if (controller.signal.aborted || listRequestIdRef.current !== requestId) return;

        const list = res.data?.conversations || [];
        setConversations(list);
        const currentSelected = selectedIdRef.current;
        if (currentSelected) {
          const match = list.find((c) => c.id === currentSelected);
          if (match) setActiveConv(match);
        }
      } catch (error) {
        if (
          isRequestCanceled(error) ||
          controller.signal.aborted ||
          listRequestIdRef.current !== requestId
        ) {
          return;
        }
        if (error?.response?.status === 429) {
          const retrySec = Number(error.response?.data?.retryAfterSeconds || 15);
          rateLimitedUntilRef.current = Date.now() + retrySec * 1000;
        }
        if (!silent) {
          setListError(getApiErrorMessage(error, 'Unable to load conversations.'));
        }
      } finally {
        if (listRequestIdRef.current === requestId) {
          listAbortRef.current = null;
          if (!silent) setListLoading(false);
        }
      }
    },
    [itemFilter]
  );

  const loadActiveThread = useCallback(async (convId, { silent = false } = {}) => {
    if (!convId) return;
    if (silent && msgAbortRef.current) return;
    if (Date.now() < rateLimitedUntilRef.current) {
      if (!silent) {
        setThreadLoading(false);
        setThreadError('Too many requests. Please wait a moment and retry.');
      }
      return;
    }

    if (msgAbortRef.current) msgAbortRef.current.abort();
    const controller = new AbortController();
    msgAbortRef.current = controller;
    const requestId = msgRequestIdRef.current + 1;
    msgRequestIdRef.current = requestId;

    if (!silent) {
      setThreadLoading(true);
      setThreadError('');
      scrollModeRef.current = 'auto';
      isNearBottomRef.current = true;
      prevMsgCountRef.current = 0;
    }

    try {
      const [convRes, msgRes] = await Promise.all([
        fetchConversationById(convId, controller.signal),
        fetchConversationMessages(convId, { limit: 30 }, controller.signal),
      ]);
      if (controller.signal.aborted || msgRequestIdRef.current !== requestId) return;

      const conv = convRes.data?.conversation || null;
      setActiveConv(conv);
      if (conv && conv.id !== convId) setSelectedId(conv.id);

      const incoming = msgRes.data?.messages || [];
      setMessages((prev) => {
        if (!silent) return incoming;
        // On silent poll, reconcile deletions/edits and drop messages hidden after another tab cleared chat.
        if (incoming.length === 0 && !msgRes.data?.hasMore) {
          return prev.filter((m) => m.isLocal);
        }
        const merged = mergeMessages(prev, incoming);
        if (conv?.hasClearedHistory && !msgRes.data?.hasMore) {
          const validIds = new Set(incoming.map((m) => m.id));
          return merged.filter((m) => m.isLocal || validIds.has(m.id));
        }
        // Only auto-scroll on incoming polled messages if the user is already near the bottom.
        if (merged.length > prev.length && isNearBottomRef.current) {
          scrollModeRef.current = 'smooth';
        }
        return merged;
      });
      if (!silent) {
        setHasMore(Boolean(msgRes.data?.hasMore));
        setNextBefore(msgRes.data?.nextBefore || null);
      }

      if (conv && conv.unreadCount > 0) {
        await markConversationRead(conv.id).catch(() => {});
        if (msgRequestIdRef.current === requestId) {
          setConversations((prev) =>
            prev.map((c) => (c.id === conv.id ? { ...c, unreadCount: 0 } : c))
          );
          setActiveConv((prev) =>
            prev && prev.id === conv.id ? { ...prev, unreadCount: 0 } : prev
          );
          window.dispatchEvent(new Event('findit:refresh-updates'));
        }
      }
    } catch (error) {
      if (
        isRequestCanceled(error) ||
        controller.signal.aborted ||
        msgRequestIdRef.current !== requestId
      ) {
        return;
      }
      if (error?.response?.status === 429) {
        const retrySec = Number(error.response?.data?.retryAfterSeconds || 15);
        rateLimitedUntilRef.current = Date.now() + retrySec * 1000;
      }
      if (!silent) {
        setThreadError(
          getApiErrorMessage(error, 'Conversation is unavailable or has expired.')
        );
        setActiveConv(null);
        setMessages([]);
      }
    } finally {
      if (msgRequestIdRef.current === requestId) {
        msgAbortRef.current = null;
        if (!silent) setThreadLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadConversations();
    const tick = () => {
      if (document.visibilityState === 'visible') {
        void loadConversations({ silent: true });
      }
    };
    const interval = window.setInterval(tick, 15_000);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('focus', tick);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('focus', tick);
      if (listAbortRef.current) {
        listAbortRef.current.abort();
        listAbortRef.current = null;
      }
    };
  }, [loadConversations]);

  useEffect(() => {
    if (!selectedId) {
      setActiveConv(null);
      setMessages([]);
      setReplyTarget(null);
      setThreadLoading(false);
      return undefined;
    }

    void loadActiveThread(selectedId);
    const tick = () => {
      if (document.visibilityState === 'visible') {
        void loadActiveThread(selectedId, { silent: true });
      }
    };
    const interval = window.setInterval(tick, 4_000);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('focus', tick);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('focus', tick);
      if (msgAbortRef.current) {
        msgAbortRef.current.abort();
        msgAbortRef.current = null;
      }
    };
  }, [selectedId, loadActiveThread]);

  const handleMessagesScroll = useCallback(() => {
    const el = messagesContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    isNearBottomRef.current = distanceFromBottom < 120;
  }, []);

  // Preserve exact scroll position when older messages are prepended; otherwise auto-scroll only when requested.
  useLayoutEffect(() => {
    const el = messagesContainerRef.current;
    if (!el || threadLoading) return;

    if (pendingPrependRef.current) {
      const { scrollHeight, scrollTop } = pendingPrependRef.current;
      el.scrollTop = el.scrollHeight - scrollHeight + scrollTop;
      pendingPrependRef.current = null;
      prevMsgCountRef.current = messages.length;
      return;
    }

    if (scrollModeRef.current && messages.length > 0) {
      const mode = scrollModeRef.current;
      scrollModeRef.current = null;
      if (mode === 'auto') {
        el.scrollTop = el.scrollHeight;
      } else {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
      }
      isNearBottomRef.current = true;
    }
    prevMsgCountRef.current = messages.length;
  }, [messages.length, selectedId, threadLoading]);

  const handleSelectConversation = (convId) => {
    setSelectedId(convId);
    setDraftChat(null);
    setReplyTarget(null);
    setOpenMenuId(null);
    setHeaderMenuOpen(false);
    setNotice('');
    setThreadError('');
    const next = new URLSearchParams(searchParams);
    next.delete('newChatItem');
    if (convId) next.set('conversation', convId);
    else next.delete('conversation');
    if (convId !== selectedIdRef.current) next.delete('attachItem');
    setSearchParams(next, { replace: true });
  };

  const handleStartReply = useCallback(
    (msg) => {
      if (!msg?.id || msg.isDeletedForEveryone) return;
      const isMine = String(msg.senderId) === String(user?.id);
      const senderName = isMine
        ? 'You'
        : activeConvRef.current?.otherUser?.name || 'FindIt User';
      setReplyTarget({
        messageId: msg.id,
        available: true,
        senderId: msg.senderId,
        senderName,
        type: msg.type,
        previewText: msg.text.length > 120 ? `${msg.text.slice(0, 117)}...` : msg.text,
        itemTitle: msg.itemRef?.title || null,
        isEdited: Boolean(msg.isEdited),
      });
      window.setTimeout(() => composerRef.current?.focus(), 20);
    },
    [user?.id]
  );

  const handleCopyText = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      setNotice('Message copied to clipboard.');
    } catch {
      setThreadError('Unable to copy message.');
    }
  };

  const handleOpenEdit = (msg) => {
    setEditTarget(msg);
    setEditText(msg.text || '');
    setThreadError('');
  };

  const handleSaveEdit = async (event) => {
    event.preventDefault();
    if (!editTarget || !activeConv || editSubmitting) return;
    const trimmed = editText.trim();
    if (!trimmed) {
      setThreadError('Message cannot be empty.');
      return;
    }
    if (trimmed.length > MAX_MESSAGE_LENGTH) {
      setThreadError(`Messages cannot exceed ${MAX_MESSAGE_LENGTH} characters.`);
      return;
    }

    setEditSubmitting(true);
    setThreadError('');
    try {
      const res = await editConversationMessage(activeConv.id, editTarget.id, { text: trimmed });
      const updated = res.data?.message;
      if (updated) {
        const preview = updated.text.length > 120 ? `${updated.text.slice(0, 117)}...` : updated.text;
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id === updated.id) return updated;
            if (m.replyTo?.messageId === updated.id && m.replyTo.available) {
              return { ...m, replyTo: { ...m.replyTo, previewText: preview, isEdited: true } };
            }
            return m;
          })
        );
      }
      setEditTarget(null);
      setEditText('');
      setNotice('Message edited.');
      void loadConversations({ silent: true });
    } catch (error) {
      setThreadError(getApiErrorMessage(error, 'Unable to edit message.'));
      setEditTarget(null);
    } finally {
      setEditSubmitting(false);
    }
  };

  const handleConfirmDelete = async (scope) => {
    if (!deleteTarget || !activeConv || deleteSubmitting) return;
    setDeleteSubmitting(true);
    setThreadError('');
    try {
      const res = await deleteConversationMessage(activeConv.id, deleteTarget.id, scope);
      const deletedId = deleteTarget.id;

      if (scope === 'me') {
        setMessages((prev) =>
          prev
            .filter((m) => m.id !== deletedId)
            .map((m) =>
              m.replyTo?.messageId === deletedId
                ? { ...m, replyTo: { ...m.replyTo, available: false, previewText: null, itemTitle: null } }
                : m
            )
        );
        if (replyTarget?.messageId === deletedId) setReplyTarget(null);
        setNotice('Message deleted for you.');
      } else {
        const updated = res.data?.message;
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id === deletedId) {
              return (
                updated || {
                  ...m,
                  type: 'text',
                  text: DELETED_TEXT,
                  itemRef: null,
                  replyTo: null,
                  isDeletedForEveryone: true,
                  isEdited: false,
                }
              );
            }
            if (m.replyTo?.messageId === deletedId) {
              return {
                ...m,
                replyTo: {
                  messageId: deletedId,
                  available: false,
                  deletedForEveryone: true,
                  previewText: DELETED_TEXT,
                  senderId: null,
                  senderName: null,
                  type: null,
                  itemTitle: null,
                  isEdited: false,
                },
              };
            }
            return m;
          })
        );
        if (replyTarget?.messageId === deletedId) setReplyTarget(null);
        setNotice('Message deleted for everyone.');
      }

      setDeleteTarget(null);
      void loadConversations({ silent: true });
      window.dispatchEvent(new Event('findit:refresh-updates'));
    } catch (error) {
      setThreadError(getApiErrorMessage(error, 'Unable to delete message.'));
      setDeleteTarget(null);
    } finally {
      setDeleteSubmitting(false);
    }
  };

  const handleConfirmClearChat = async () => {
    if (!activeConv || clearSubmitting) return;
    setClearSubmitting(true);
    setThreadError('');
    try {
      await clearConversationHistory(activeConv.id);
      setMessages([]);
      setHasMore(false);
      setNextBefore(null);
      setReplyTarget(null);
      setActiveConv((prev) =>
        prev ? { ...prev, lastMessageText: '', unreadCount: 0, hasClearedHistory: true } : prev
      );
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConv.id
            ? { ...c, lastMessageText: '', unreadCount: 0, hasClearedHistory: true }
            : c
        )
      );
      setClearModalOpen(false);
      setNotice('Chat history cleared for your account.');
      window.dispatchEvent(new Event('findit:refresh-updates'));
    } catch (error) {
      setThreadError(getApiErrorMessage(error, 'Unable to clear chat.'));
      setClearModalOpen(false);
    } finally {
      setClearSubmitting(false);
    }
  };

  const flashHighlight = (messageId) => {
    setHighlightedMsgId(messageId);
    if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = window.setTimeout(() => setHighlightedMsgId(null), 1800);
  };

  const scrollToMessageElement = (messageId) => {
    const el = document.getElementById(`msg-${messageId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      flashHighlight(messageId);
      return true;
    }
    return false;
  };

  const handleJumpToReply = async (targetMessageId) => {
    if (!targetMessageId) return;
    if (scrollToMessageElement(targetMessageId)) return;

    const targetConvId = activeConv?.id || selectedId;
    if (!targetConvId || !hasMore || !nextBefore) {
      setNotice('Original message no longer available.');
      return;
    }

    setOlderLoading(true);
    setNotice('');
    try {
      let cursor = nextBefore;
      let more = hasMore;
      let merged = messages;
      let found = false;

      for (let step = 0; step < 17 && more && cursor; step += 1) {
        const res = await fetchConversationMessages(targetConvId, {
          limit: 30,
          before: cursor,
        });
        const older = res.data?.messages || [];
        merged = mergeMessages(older, merged);
        more = Boolean(res.data?.hasMore);
        cursor = res.data?.nextBefore || null;
        if (merged.some((m) => m.id === targetMessageId)) {
          found = true;
          break;
        }
      }

      const container = messagesContainerRef.current;
      if (container) {
        pendingPrependRef.current = {
          scrollHeight: container.scrollHeight,
          scrollTop: container.scrollTop,
        };
      }
      scrollModeRef.current = null;
      setMessages(merged);
      setHasMore(more);
      setNextBefore(cursor);

      if (found) {
        window.setTimeout(() => scrollToMessageElement(targetMessageId), 60);
      } else {
        setNotice('Original message no longer available.');
      }
    } catch {
      setThreadError('Unable to locate the original message.');
    } finally {
      setOlderLoading(false);
    }
  };

  const handleLoadOlder = async () => {
    const targetId = activeConv?.id || selectedId;
    if (!targetId || !nextBefore || olderLoading) return;
    const container = messagesContainerRef.current;
    const snapshot = container
      ? { scrollHeight: container.scrollHeight, scrollTop: container.scrollTop }
      : null;

    setOlderLoading(true);
    try {
      const res = await fetchConversationMessages(targetId, {
        limit: 30,
        before: nextBefore,
      });
      const older = res.data?.messages || [];
      if (older.length > 0 && snapshot) {
        pendingPrependRef.current = snapshot;
      }
      scrollModeRef.current = null;
      setMessages((prev) => mergeMessages(older, prev));
      setHasMore(Boolean(res.data?.hasMore));
      setNextBefore(res.data?.nextBefore || null);
    } catch (error) {
      pendingPrependRef.current = null;
      setThreadError(getApiErrorMessage(error, 'Unable to load older messages.'));
    } finally {
      setOlderLoading(false);
    }
  };

  const sendText = async (
    textToSend,
    clientMessageId,
    itemRefToSend = null,
    replyToSend = null
  ) => {
    const targetId = activeConv?.id || selectedId;
    if (!targetId || !textToSend) return;

    const optimistic = {
      id: `local-${clientMessageId}`,
      conversationId: targetId,
      senderId: String(user?.id || ''),
      type: itemRefToSend ? 'item_reference' : 'text',
      text: textToSend,
      itemRef: itemRefToSend,
      replyTo: replyToSend,
      isEdited: false,
      isDeletedForEveryone: false,
      readAt: null,
      clientMessageId,
      createdAt: new Date().toISOString(),
      isLocal: true,
      sendStatus: 'sending',
    };

    scrollModeRef.current = 'smooth';
    setMessages((prev) => {
      const filtered = prev.filter((m) => m.clientMessageId !== clientMessageId);
      return [...filtered, optimistic];
    });

    try {
      const res = await sendConversationMessage(targetId, {
        text: textToSend,
        ...(itemRefToSend?.itemId ? { itemId: itemRefToSend.itemId } : {}),
        ...(replyToSend?.messageId ? { replyToMessageId: replyToSend.messageId } : {}),
        clientMessageId,
      });
      const saved = res.data?.message;
      const newExpiresAt = res.data?.expiresAt;
      if (saved) {
        setMessages((prev) => mergeMessages(prev, [saved]));
      }
      if (newExpiresAt) {
        setActiveConv((prev) =>
          prev
            ? {
                ...prev,
                expiresAt: newExpiresAt,
                lastMessageText: textToSend,
                lastMessageAt: new Date().toISOString(),
              }
            : prev
        );
      }
      void loadConversations({ silent: true });
      window.dispatchEvent(new Event('findit:refresh-updates'));
    } catch (error) {
      const msg = getApiErrorMessage(error, 'Failed to send.');
      setMessages((prev) =>
        prev.map((m) =>
          m.clientMessageId === clientMessageId
            ? { ...m, sendStatus: 'failed', sendError: msg }
            : m
        )
      );
      if (error?.response?.status === 403 || error?.response?.status === 409) {
        void loadActiveThread(targetId, { silent: true });
      }
    }
  };

  const sendFirstText = async (textToSend, clientMessageId, itemRefToSend) => {
    if (!draftChat?.itemId || !textToSend || sendingFirstRef.current) return;
    sendingFirstRef.current = true;
    const draftKey = `draft:${draftChat.itemId}`;
    setThreadError('');

    const optimistic = {
      id: `local-${clientMessageId}`,
      conversationId: draftKey,
      senderId: String(user?.id || ''),
      type: itemRefToSend ? 'item_reference' : 'text',
      text: textToSend,
      itemRef: itemRefToSend,
      replyTo: null,
      isEdited: false,
      isDeletedForEveryone: false,
      readAt: null,
      clientMessageId,
      createdAt: new Date().toISOString(),
      isLocal: true,
      sendStatus: 'sending',
    };
    scrollModeRef.current = 'smooth';
    setMessages([optimistic]);

    try {
      const res = await sendFirstConversationMessage({
        itemId: draftChat.itemId,
        text: textToSend,
        attachItem: Boolean(itemRefToSend?.itemId),
        clientMessageId,
      });
      const savedConv = res.data?.conversation;
      const savedMsg = res.data?.message;
      if (savedConv?.id) {
        setDraftChat(null);
        setAttachedItem(null);
        setActiveConv(savedConv);
        setSelectedId(savedConv.id);
        setDrafts((prev) => ({ ...prev, [draftKey]: '', [savedConv.id]: '' }));
        setMessages(savedMsg ? [savedMsg] : []);

        const next = new URLSearchParams(searchParams);
        next.delete('newChatItem');
        next.delete('attachItem');
        next.set('conversation', savedConv.id);
        setSearchParams(next, { replace: true });

        void loadConversations({ silent: true });
        window.dispatchEvent(new Event('findit:refresh-updates'));
      }
    } catch (error) {
      const msg = getApiErrorMessage(error, 'Unable to send message. Please try again.');
      setThreadError(msg);
      setMessages([]);
      setDrafts((prev) => ({ ...prev, [draftKey]: textToSend }));
      if (itemRefToSend) setAttachedItem(itemRefToSend);
    } finally {
      sendingFirstRef.current = false;
    }
  };

  const handleSubmitMessage = async (event) => {
    event.preventDefault();
    const isDraftMode = !activeConv && !selectedId && Boolean(draftChat);
    const targetKey = isDraftMode ? `draft:${draftChat.itemId}` : activeConv?.id || selectedId;
    if (!targetKey) return;
    if (!isDraftMode && !activeConv?.canSend) return;

    const textDraft = drafts[targetKey] || '';
    const trimmed = textDraft.trim();
    if (!trimmed) return;
    if (trimmed.length > MAX_MESSAGE_LENGTH) {
      setThreadError(`Messages cannot exceed ${MAX_MESSAGE_LENGTH} characters.`);
      return;
    }

    const refToAttach = attachedItem;
    const replyToAttach = replyTarget;
    setThreadError('');
    setDrafts((prev) => ({ ...prev, [targetKey]: '', [selectedId]: '' }));
    setReplyTarget(null);
    if (isDraftMode) {
      await sendFirstText(trimmed, createClientMessageId(), refToAttach);
      return;
    }
    if (refToAttach) clearAttachItemParam();
    await sendText(trimmed, createClientMessageId(), refToAttach, replyToAttach);
  };

  const handleToggleBlock = async () => {
    if (!activeConv || blockBusy) return;
    const blocking = !activeConv.isBlockedByMe;
    const confirmed = window.confirm(
      blocking
        ? `Block ${activeConv.otherUser?.name || 'this user'}? Neither of you will be able to send messages.`
        : `Unblock ${activeConv.otherUser?.name || 'this user'}?`
    );
    if (!confirmed) return;

    setBlockBusy(true);
    setNotice('');
    setThreadError('');
    try {
      if (blocking) {
        await blockConversationUser(activeConv.id);
        setNotice('User blocked.');
      } else {
        await unblockConversationUser(activeConv.id);
        setNotice('User unblocked.');
      }
      await loadActiveThread(activeConv.id, { silent: true });
      void loadConversations({ silent: true });
    } catch (error) {
      setThreadError(getApiErrorMessage(error, 'Action failed.'));
    } finally {
      setBlockBusy(false);
    }
  };

  const handleSubmitAbuseReport = async (event) => {
    event.preventDefault();
    if (!activeConv || reportSubmitting) return;
    const trimmed = reportReason.trim();
    if (trimmed.length < 5) {
      setThreadError('Please provide at least 5 characters describing the issue.');
      return;
    }

    setReportSubmitting(true);
    setThreadError('');
    try {
      await reportConversationAbuse(activeConv.id, {
        reason: trimmed,
        ...(reportModal?.messageId ? { messageId: reportModal.messageId } : {}),
      });
      setReportModal(null);
      setReportReason('');
      setNotice('Report submitted to administrators for review.');
    } catch (error) {
      setThreadError(getApiErrorMessage(error, 'Unable to submit abuse report.'));
    } finally {
      setReportSubmitting(false);
    }
  };

  const isDraftMode = !activeConv && !selectedId && Boolean(draftChat);
  const composerKey = isDraftMode ? `draft:${draftChat.itemId}` : activeConv?.id || selectedId;
  const currentDraft = drafts[composerKey] || '';
  const hasActivePane = Boolean(selectedId || draftChat || urlNewChatItemId);
  const expiryDays = useMemo(() => getDaysRemaining(activeConv?.expiresAt), [activeConv?.expiresAt]);
  const showExpiryWarning = activeConv && expiryDays !== null && expiryDays <= 3;

  // Auto-grow composer textarea up to 128px while letting message history flex smoothly.
  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextHeight = Math.min(Math.max(el.scrollHeight, 44), 128);
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = el.scrollHeight > 128 ? 'auto' : 'hidden';
  }, [currentDraft, composerKey]);
  const deleteCanEveryone = deleteTarget
    ? canDeleteForEveryone(deleteTarget, String(deleteTarget.senderId) === String(user?.id))
    : false;

  return (
    <div className="flex h-full min-h-0 flex-1 overflow-hidden bg-bg-card sm:rounded-2xl sm:border sm:border-border-subtle">
      {/* Left pane: unified inbox */}
      <aside
        className={`flex min-h-0 w-full shrink-0 flex-col overflow-hidden border-r border-border-subtle md:w-80 lg:w-96 ${
          hasActivePane ? 'hidden md:flex' : 'flex'
        }`}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-border-subtle px-4 py-3.5">
          <div>
            <h1 className="text-base font-bold text-text-primary">Messages</h1>
            {itemFilter && (
              <Link to="/app/messages" className="text-[11px] font-medium text-primary hover:underline">
                Show all conversations
              </Link>
            )}
          </div>
          <span className="text-[11px] text-text-secondary">10-day retention</span>
        </div>

        <div className="min-h-0 flex-1 divide-y divide-border-subtle overflow-y-auto overscroll-contain">
          {listLoading && (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-text-secondary">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              Loading conversations...
            </div>
          )}

          {!listLoading && listError && (
            <div className="space-y-2 p-4 text-xs text-rose-700 dark:text-rose-300">
              <p>{listError}</p>
              <button
                type="button"
                onClick={() => void loadConversations()}
                className="inline-flex items-center gap-1 font-semibold underline"
              >
                <RefreshCw className="h-3 w-3" />
                Retry
              </button>
            </div>
          )}

          {!listLoading && !listError && conversations.length === 0 && (
            <div className="px-6 py-14 text-center">
              <MessageSquare className="mx-auto h-8 w-8 text-text-secondary opacity-60" />
              <p className="mt-3 text-sm font-semibold text-text-primary">No conversations yet</p>
              <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                Open a Lost or Found report and click <strong>Contact Reporter</strong> to start a private conversation.
              </p>
            </div>
          )}

          {!listLoading &&
            conversations.map((conv) => {
              const isSelected = conv.id === (activeConv?.id || selectedId);
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => handleSelectConversation(conv.id)}
                  className={`flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-bg-muted ${
                    isSelected ? 'bg-primary/8 dark:bg-indigo-950/50' : ''
                  }`}
                >
                  <UserAvatar name={conv.otherUser?.name} sizeClass="h-11 w-11 text-xs" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-semibold text-text-primary">
                        {conv.otherUser?.name}
                      </p>
                      <span className="shrink-0 text-[10px] text-text-secondary">
                        {formatMessageTime(conv.lastMessageAt)}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <p className="truncate text-xs text-text-secondary">
                        {conv.lastMessageText || (conv.hasClearedHistory ? 'History cleared.' : 'No messages yet.')}
                      </p>
                      {conv.unreadCount > 0 && (
                        <span className="inline-flex min-w-[18px] shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-[10px] font-bold leading-[18px] text-white">
                          {conv.unreadCount > 99 ? '99+' : conv.unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
        </div>
      </aside>

      {/* Right pane: unified conversation thread or temporary draft composer */}
      <section className={`flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden ${hasActivePane ? 'flex' : 'hidden md:flex'}`}>
        {!hasActivePane ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
            <MessageSquare className="h-10 w-10 text-text-secondary opacity-50" />
            <p className="mt-3 text-sm font-semibold text-text-primary">Select a conversation</p>
            <p className="mt-1 max-w-xs text-xs text-text-secondary">
              Discuss multiple Lost and Found items with someone in a single private chat. Inactive conversations expire after 10 days.
            </p>
          </div>
        ) : threadLoading || draftLoading ? (
          <div className="flex flex-1 items-center justify-center gap-2 text-xs text-text-secondary">
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
            Loading conversation...
          </div>
        ) : !activeConv && !draftChat ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
            <AlertCircle className="h-8 w-8 text-rose-500" />
            <p className="text-sm font-medium text-text-primary">
              {threadError || 'Conversation not found or expired.'}
            </p>
            <button
              type="button"
              onClick={() => handleSelectConversation('')}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-subtle px-3 text-xs font-semibold"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to conversations
            </button>
          </div>
        ) : (
          <>
            <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border-subtle px-3 py-3 sm:px-5">
              <div className="flex min-w-0 items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => handleSelectConversation('')}
                  aria-label="Back to conversations"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-text-secondary hover:bg-bg-muted md:hidden"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>

                <UserAvatar
                  name={(activeConv || draftChat).otherUser?.name}
                  sizeClass="h-10 w-10 text-xs"
                />

                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-text-primary">
                    {(activeConv || draftChat).otherUser?.name}
                  </p>
                  <p className="truncate text-[11px] text-text-secondary">
                    {isDraftMode ? 'New message — not sent yet' : 'Private conversation'}
                  </p>
                </div>
              </div>

              {/* Conversation header menu (only once conversation is persisted) */}
              {!isDraftMode && (
              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpenMenuId(null);
                    setHeaderMenuOpen((v) => !v);
                  }}
                  aria-label="Conversation options"
                  aria-haspopup="menu"
                  aria-expanded={headerMenuOpen}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border-subtle bg-bg-main text-text-secondary hover:bg-bg-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <MoreVertical className="h-4 w-4" />
                </button>

                {headerMenuOpen && (
                  <div
                    role="menu"
                    onClick={(e) => e.stopPropagation()}
                    className="absolute right-0 top-11 z-30 w-48 overflow-hidden rounded-xl border border-border-subtle bg-bg-card py-1 shadow-lg"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        setClearModalOpen(true);
                      }}
                      className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-xs font-medium text-text-primary hover:bg-bg-muted"
                    >
                      <Trash2 className="h-3.5 w-3.5 text-text-secondary" />
                      Clear Chat
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      disabled={blockBusy}
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        void handleToggleBlock();
                      }}
                      className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-xs font-medium text-text-primary hover:bg-bg-muted disabled:opacity-50"
                    >
                      <Ban className="h-3.5 w-3.5 text-text-secondary" />
                      {activeConv.isBlockedByMe ? 'Unblock User' : 'Block User'}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        setReportModal({});
                      }}
                      className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-xs font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                    >
                      <Flag className="h-3.5 w-3.5" />
                      Report Abuse
                    </button>
                  </div>
                )}
              </div>
              )}
            </header>

            <div
              className={`flex shrink-0 items-center justify-between gap-2 border-b border-border-subtle px-4 py-2 text-[11px] ${
                showExpiryWarning
                  ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
                  : 'bg-bg-muted/40 text-text-secondary'
              }`}
            >
              <span className="flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 shrink-0" />
                {isDraftMode
                  ? 'Conversation starts once you send your first message.'
                  : formatExpiryLabel(activeConv.expiresAt, 'Chat auto-deletes')}
              </span>
              <span className="hidden sm:inline">Private chat (not end-to-end encrypted)</span>
            </div>

            {notice && (
              <div className="mx-4 mt-2 flex shrink-0 items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
                <span>{notice}</span>
                <button type="button" onClick={() => setNotice('')} aria-label="Dismiss notice">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            {threadError && (
              <div className="mx-4 mt-2 flex shrink-0 items-center justify-between rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
                <span>{threadError}</span>
                <button type="button" onClick={() => setThreadError('')} aria-label="Dismiss error">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Messages list (only independently scrollable region inside active chat) */}
            <div
              ref={messagesContainerRef}
              onScroll={handleMessagesScroll}
              className="min-h-0 flex-1 space-y-3 overflow-x-hidden overflow-y-auto overscroll-contain px-4 py-4"
            >
              {hasMore && (
                <div className="flex justify-center pb-1">
                  <button
                    type="button"
                    disabled={olderLoading}
                    onClick={() => void handleLoadOlder()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border-subtle bg-bg-main px-3.5 text-xs font-medium text-text-primary hover:bg-bg-muted disabled:opacity-50"
                  >
                    {olderLoading && <Loader2 className="h-3 w-3 animate-spin" />}
                    Load older messages
                  </button>
                </div>
              )}

              {messages.length === 0 ? (
                <div className="py-12 text-center text-xs text-text-secondary">
                  <p>
                    {isDraftMode
                      ? 'Send a message to start a private conversation and arrange a safe campus handover. Leaving without sending creates no chat.'
                      : activeConv?.hasClearedHistory
                        ? 'You cleared this chat. New messages will appear here.'
                        : 'Start the conversation to verify details and arrange a safe public campus collection.'}
                  </p>
                </div>
              ) : (
                messages.map((msg) => (
                  <MessageRow
                    key={msg.id || msg.clientMessageId}
                    msg={msg}
                    isMine={String(msg.senderId) === String(user?.id)}
                    isHighlighted={Boolean(msg.id && msg.id === highlightedMsgId)}
                    isMenuOpen={Boolean(msg.id && openMenuId === msg.id)}
                    onToggleMenu={(id, forceOpen = false) => {
                      setHeaderMenuOpen(false);
                      setOpenMenuId((prev) => (forceOpen ? id : prev === id ? null : id));
                    }}
                    onCloseMenu={() => setOpenMenuId(null)}
                    onReply={handleStartReply}
                    onCopy={(text) => void handleCopyText(text)}
                    onEdit={handleOpenEdit}
                    onDelete={(targetMsg) => setDeleteTarget(targetMsg)}
                    onJumpToReply={handleJumpToReply}
                    onRetry={(failedMsg) =>
                      void sendText(
                        failedMsg.text,
                        failedMsg.clientMessageId,
                        failedMsg.itemRef,
                        failedMsg.replyTo
                      )
                    }
                    onReport={(targetMsg) =>
                      setReportModal({ messageId: targetMsg.id, text: targetMsg.text })
                    }
                  />
                ))
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Composer */}
            <footer className="shrink-0 space-y-2 border-t border-border-subtle bg-bg-card px-3 py-3 sm:px-5">
              {(isDraftMode ? draftChat.canSend : activeConv.canSend) ? (
                <>
                  {!isDraftMode && replyTarget && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-border-subtle border-l-4 border-l-primary bg-bg-main px-3 py-2 text-xs">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-primary dark:text-indigo-300">
                          Replying to {replyTarget.senderName}
                        </p>
                        {replyTarget.itemTitle && (
                          <p className="truncate text-[10px] text-text-secondary">
                            Item: {replyTarget.itemTitle}
                          </p>
                        )}
                        <p className="truncate text-text-secondary">{replyTarget.previewText}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setReplyTarget(null)}
                        aria-label="Cancel reply"
                        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-text-secondary hover:bg-bg-muted hover:text-text-primary"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  )}

                  {attachedItem && (
                    <ItemReferenceCard itemRef={attachedItem} compact onRemove={clearAttachItemParam} />
                  )}

                  <form onSubmit={handleSubmitMessage} className="flex items-end gap-2">
                    <textarea
                      ref={composerRef}
                      rows={1}
                      maxLength={MAX_MESSAGE_LENGTH}
                      value={currentDraft}
                      onChange={(e) => {
                        setDrafts((prev) => ({ ...prev, [composerKey]: e.target.value }));
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          void handleSubmitMessage(e);
                        }
                      }}
                      placeholder={
                        attachedItem
                          ? `Write a message about "${attachedItem.title}"...`
                          : replyTarget
                            ? `Reply to ${replyTarget.senderName}...`
                            : 'Type a message...'
                      }
                      aria-label="Message text"
                      className="max-h-32 min-h-[44px] flex-1 resize-none overflow-y-hidden rounded-xl border border-border-subtle bg-bg-main px-3.5 py-2.5 text-sm leading-snug text-text-primary placeholder:text-text-secondary focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                    />
                    <button
                      type="submit"
                      disabled={!currentDraft.trim()}
                      aria-label="Send message"
                      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  </form>
                </>
              ) : (
                <p className="flex items-center justify-center gap-1.5 rounded-xl bg-bg-muted px-4 py-2.5 text-center text-xs text-text-secondary">
                  <ShieldAlert className="h-4 w-4 shrink-0" />
                  {activeConv?.isBlockedByMe
                    ? 'You blocked this user. Unblock to resume messaging.'
                    : activeConv?.isBlockingMe
                      ? 'Messaging is unavailable in this conversation.'
                      : 'Messaging is currently unavailable.'}
                </p>
              )}
              {(isDraftMode ? draftChat.canSend : activeConv?.canSend) && currentDraft.length > 850 && (
                <p className="text-right text-[10px] text-text-secondary">
                  {currentDraft.length}/{MAX_MESSAGE_LENGTH}
                </p>
              )}
            </footer>
          </>
        )}
      </section>

      {/* Edit message modal */}
      {editTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-msg-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget && !editSubmitting) setEditTarget(null);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-border-subtle bg-bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border-subtle px-5 py-4">
              <h2 id="edit-msg-title" className="text-base font-semibold text-text-primary">
                Edit Message
              </h2>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                aria-label="Close edit modal"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-text-secondary hover:bg-bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="space-y-4 px-5 py-4">
              <div>
                <textarea
                  rows={4}
                  required
                  maxLength={MAX_MESSAGE_LENGTH}
                  value={editText}
                  onChange={(e) => setEditText(e.target.value)}
                  aria-label="Edited message text"
                  className="w-full rounded-xl border border-border-subtle bg-bg-main p-3 text-sm text-text-primary focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
                <div className="mt-1 flex justify-between text-[11px] text-text-secondary">
                  <span>Messages can be edited within 15 minutes of sending.</span>
                  <span>{editText.length}/{MAX_MESSAGE_LENGTH}</span>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={editSubmitting}
                  onClick={() => setEditTarget(null)}
                  className="h-10 rounded-xl border border-border-subtle px-4 text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSubmitting || !editText.trim()}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-60"
                >
                  {editSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete message confirmation modal */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-msg-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deleteSubmitting) setDeleteTarget(null);
          }}
        >
          <div className="w-full max-w-sm rounded-2xl border border-border-subtle bg-bg-card p-5 shadow-xl">
            <h2 id="delete-msg-title" className="text-base font-semibold text-text-primary">
              Delete Message?
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-text-secondary">
              {deleteCanEveryone
                ? 'Choose whether to hide this message only for you, or delete it for everyone in this conversation.'
                : 'This will hide the message only from your view. The other participant will still see it.'}
            </p>
            <div className="mt-5 flex flex-col gap-2">
              {deleteCanEveryone && (
                <button
                  type="button"
                  disabled={deleteSubmitting}
                  onClick={() => void handleConfirmDelete('everyone')}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                >
                  {deleteSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  Delete for everyone
                </button>
              )}
              <button
                type="button"
                disabled={deleteSubmitting}
                onClick={() => void handleConfirmDelete('me')}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 text-sm font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
              >
                Delete for me
              </button>
              <button
                type="button"
                disabled={deleteSubmitting}
                onClick={() => setDeleteTarget(null)}
                className="h-10 rounded-xl border border-border-subtle px-4 text-sm font-medium text-text-primary hover:bg-bg-muted"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clear chat confirmation modal */}
      {clearModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-chat-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget && !clearSubmitting) setClearModalOpen(false);
          }}
        >
          <div className="w-full max-w-sm rounded-2xl border border-border-subtle bg-bg-card p-5 shadow-xl">
            <h2 id="clear-chat-title" className="text-base font-semibold text-text-primary">
              Clear Chat History?
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-text-secondary">
              This clears messages only for your account. The other participant will still see their history, and new messages will appear normally.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={clearSubmitting}
                onClick={() => setClearModalOpen(false)}
                className="h-10 rounded-xl border border-border-subtle px-4 text-sm font-medium text-text-primary hover:bg-bg-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={clearSubmitting}
                onClick={() => void handleConfirmClearChat()}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-rose-600 px-4 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {clearSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Clear Chat
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Abuse report modal */}
      {reportModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="abuse-report-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget && !reportSubmitting) setReportModal(null);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-border-subtle bg-bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border-subtle px-5 py-4">
              <h2 id="abuse-report-title" className="text-base font-semibold text-text-primary">
                Report Abuse
              </h2>
              <button
                type="button"
                onClick={() => setReportModal(null)}
                aria-label="Close report modal"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-text-secondary hover:bg-bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitAbuseReport} className="space-y-4 px-5 py-4">
              {reportModal.text && (
                <div className="rounded-xl border border-border-subtle bg-bg-main p-3 text-xs text-text-secondary">
                  <p className="font-semibold text-text-primary">Attached message excerpt:</p>
                  <p className="mt-1 line-clamp-4">{reportModal.text}</p>
                </div>
              )}
              <div>
                <label htmlFor="abuse-reason" className="block text-sm font-medium text-text-primary">
                  Reason <span className="text-rose-500">*</span>
                </label>
                <textarea
                  id="abuse-reason"
                  required
                  minLength={5}
                  maxLength={500}
                  rows={3}
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  placeholder="Briefly explain the harassment, scam, or inappropriate behavior..."
                  className="mt-1.5 w-full rounded-xl border border-border-subtle bg-bg-main p-3 text-sm text-text-primary"
                />
                <p className="mt-1 text-[11px] text-text-secondary">
                  Admins cannot browse your private chat. Only this report and any attached single-message excerpt are retained (30 days max).
                </p>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReportModal(null)}
                  className="h-10 rounded-xl border border-border-subtle px-4 text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={reportSubmitting}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-rose-600 px-4 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                >
                  {reportSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  Submit Report
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
