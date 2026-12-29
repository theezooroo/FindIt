import { Notification } from '../models/Notification.js';
import { isValidObjectId } from '../utils/validation.js';

export async function listNotifications(req, res, next) {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page || '1', 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit || '15', 10) || 15));
    const filter = { recipient: req.user.id };

    const [notifications, totalItems, unreadCount] = await Promise.all([
      Notification.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Notification.countDocuments(filter),
      Notification.countDocuments({ recipient: req.user.id, isRead: false }),
    ]);

    return res.status(200).json({
      success: true,
      message: 'Notifications retrieved successfully',
      data: {
        notifications: notifications.map((n) => ({
          id: String(n._id),
          type: n.type,
          title: n.title,
          message: n.message,
          relatedItem: n.relatedItem ? String(n.relatedItem) : null,
          relatedConversation: n.relatedConversation ? String(n.relatedConversation) : null,
          isRead: Boolean(n.isRead),
          createdAt: n.createdAt,
        })),
        unreadCount,
        pagination: {
          currentPage: page,
          pageSize: limit,
          totalItems,
          totalPages: Math.max(1, Math.ceil(totalItems / limit)),
          hasNextPage: page * limit < totalItems,
          hasPrevPage: page > 1,
        },
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function getUnreadCount(req, res, next) {
  try {
    const unreadCount = await Notification.countDocuments({
      recipient: req.user.id,
      isRead: false,
    });

    return res.status(200).json({
      success: true,
      message: 'Unread count retrieved',
      data: { unreadCount },
    });
  } catch (error) {
    return next(error);
  }
}

export async function markNotificationRead(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid notification ID' });
    }

    const updated = await Notification.findOneAndUpdate(
      { _id: id, recipient: req.user.id },
      { $set: { isRead: true } },
      { returnDocument: 'after' }
    ).lean();

    if (!updated) {
      return res.status(404).json({ success: false, message: 'Notification not found' });
    }

    return res.status(200).json({
      success: true,
      message: 'Notification marked as read',
      data: { id: String(updated._id), isRead: true },
    });
  } catch (error) {
    return next(error);
  }
}

export async function markAllNotificationsRead(req, res, next) {
  try {
    const result = await Notification.updateMany(
      { recipient: req.user.id, isRead: false },
      { $set: { isRead: true } }
    );

    return res.status(200).json({
      success: true,
      message: 'All notifications marked as read',
      data: { modifiedCount: result.modifiedCount || 0 },
    });
  } catch (error) {
    return next(error);
  }
}
