import { AbuseReport } from '../models/AbuseReport.js';
import { AuditLog } from '../models/AuditLog.js';
import { Item } from '../models/Item.js';
import { Message } from '../models/Message.js';
import { Session } from '../models/Session.js';
import { User } from '../models/User.js';
import { createNotification } from '../services/notificationService.js';
import {
  buildNonExpiredOpenFilter,
  computeResolvedExpiry,
  getEffectiveItemStatus,
} from '../utils/retention.js';
import { isValidObjectId } from '../utils/validation.js';

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function getAdminStats(_req, res, next) {
  try {
    const now = new Date();
    const openFilter = buildNonExpiredOpenFilter(now);

    const [
      totalUsers,
      openLostItems,
      openFoundItems,
      openReports,
      resolvedReports,
      expiredReports,
      openAbuseReports,
      byCategory,
      recentActivity,
    ] = await Promise.all([
      User.countDocuments(),
      Item.countDocuments({ ...openFilter, type: 'lost' }),
      Item.countDocuments({ ...openFilter, type: 'found' }),
      Item.countDocuments(openFilter),
      Item.countDocuments({ status: 'resolved' }),
      Item.countDocuments({
        $or: [
          { status: 'expired' },
          { status: 'open', expiresAt: { $lte: now } },
        ],
      }),
      AbuseReport.countDocuments({ status: 'open' }),
      Item.aggregate([
        { $group: { _id: '$category', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      AuditLog.find()
        .sort({ createdAt: -1 })
        .limit(8)
        .populate('admin', 'name')
        .lean(),
    ]);

    const totalReports = openReports + resolvedReports + expiredReports;

    return res.status(200).json({
      success: true,
      message: 'Administrator statistics retrieved successfully',
      data: {
        totals: {
          totalUsers,
          openLostItems,
          openFoundItems,
          openAbuseReports,
          openReports,
          resolvedReports,
          expiredReports,
          totalReports,
        },
        byCategory: byCategory.map((row) => ({ category: row._id, count: row.count })),
        recentAuditLogs: recentActivity.map((log) => ({
          id: String(log._id),
          adminName: log.admin?.name || 'Admin',
          action: log.action,
          targetType: log.targetType,
          targetId: String(log.targetId),
          previousState: log.previousState,
          newState: log.newState,
          reason: log.reason,
          createdAt: log.createdAt,
        })),
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function listUsers(req, res, next) {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page || '1', 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit || '15', 10) || 15));
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    const filter = {};

    if (q) {
      const safeRegex = { $regex: escapeRegex(q), $options: 'i' };
      filter.$or = [{ name: safeRegex }, { email: safeRegex }];
    }

    const [users, totalItems] = await Promise.all([
      User.find(filter, {
        name: 1,
        email: 1,
        role: 1,
        isEmailVerified: 1,
        isActive: 1,
        createdAt: 1,
      })
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      User.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      message: 'Users retrieved successfully',
      data: {
        users: users.map((u) => ({
          id: String(u._id),
          name: u.name,
          email: u.email,
          role: u.role,
          isEmailVerified: Boolean(u.isEmailVerified),
          isActive: Boolean(u.isActive),
          createdAt: u.createdAt,
        })),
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

export async function updateUserStatus(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid user ID' });
    }

    const { isActive, reason = '' } = req.validatedBody;
    if (id === req.user.id && !isActive) {
      return res.status(400).json({
        success: false,
        message: 'Administrators cannot suspend their own account.',
      });
    }

    const target = await User.findById(id).lean();
    if (!target) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    if (!isActive && target.role === 'admin') {
      const otherActiveAdmins = await User.countDocuments({
        _id: { $ne: target._id },
        role: 'admin',
        isActive: true,
      });
      if (otherActiveAdmins === 0) {
        return res.status(400).json({
          success: false,
          message: 'Cannot suspend the last active administrator account.',
        });
      }
    }

    const previousState = target.isActive ? 'active' : 'suspended';
    const newState = isActive ? 'active' : 'suspended';

    const update = isActive
      ? { $set: { isActive: true } }
      : { $set: { isActive: false }, $inc: { tokenVersion: 1 } };

    await User.updateOne({ _id: target._id }, update);

    if (!isActive) {
      await Session.updateMany(
        { user: target._id, revokedAt: null },
        { $set: { revokedAt: new Date(), revokeReason: 'admin_suspended' } }
      );
    }

    await AuditLog.create({
      admin: req.user.id,
      action: isActive ? 'user_reactivated' : 'user_suspended',
      targetType: 'user',
      targetId: target._id,
      previousState,
      newState,
      reason,
    });

    return res.status(200).json({
      success: true,
      message: isActive ? 'User account reactivated.' : 'User account suspended and sessions revoked.',
      data: { id: String(target._id), isActive },
    });
  } catch (error) {
    return next(error);
  }
}

export async function listAllItemsAdmin(req, res, next) {
  try {
    const now = new Date();
    const page = Math.max(1, Number.parseInt(req.query.page || '1', 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit || '15', 10) || 15));
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    const filter = {};
    if (q) {
      const safeRegex = { $regex: escapeRegex(q), $options: 'i' };
      filter.$or = [{ title: safeRegex }, { description: safeRegex }, { location: safeRegex }];
    }
    if (req.query.hidden === 'true') filter.isHidden = true;
    if (req.query.hidden === 'false') filter.isHidden = { $ne: true };

    const [items, totalItems] = await Promise.all([
      Item.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('reportedBy', 'name')
        .lean(),
      Item.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      message: 'Reports retrieved for moderation',
      data: {
        items: items.map((item) => ({
          id: String(item._id),
          title: item.title,
          type: item.type,
          category: item.category,
          location: item.location,
          status: getEffectiveItemStatus(item, now),
          isHidden: Boolean(item.isHidden),
          moderationReason: item.moderationReason || '',
          reportedBy: item.reportedBy
            ? { id: String(item.reportedBy._id), name: item.reportedBy.name }
            : null,
          expiresAt: item.expiresAt || null,
          createdAt: item.createdAt,
        })),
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

export async function moderateItem(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid item ID' });
    }

    const now = new Date();
    const { action, reason } = req.validatedBody;
    const item = await Item.findById(id);
    if (!item) {
      return res.status(404).json({ success: false, message: 'Item not found' });
    }

    const previousState = `status=${item.status},hidden=${Boolean(item.isHidden)}`;
    let auditAction = 'item_hidden';

    if (action === 'hide') {
      item.isHidden = true;
      item.moderationReason = reason;
      item.moderatedBy = req.user.id;
      item.moderatedAt = now;
      auditAction = 'item_hidden';
    } else if (action === 'unhide') {
      item.isHidden = false;
      item.moderationReason = '';
      item.moderatedBy = req.user.id;
      item.moderatedAt = now;
      auditAction = 'item_unhidden';
    } else if (action === 'resolve') {
      item.status = 'resolved';
      item.resolvedAt = now;
      item.expiresAt = computeResolvedExpiry(now);
      item.moderationReason = reason;
      item.moderatedBy = req.user.id;
      item.moderatedAt = now;
      auditAction = 'item_expired';
      await Message.updateMany(
        { 'itemRef.item': item._id },
        { $set: { 'itemRef.snapshot.status': 'resolved' } }
      );
    } else if (action === 'expire') {
      item.status = 'expired';
      item.expiresAt = now;
      item.moderationReason = reason;
      item.moderatedBy = req.user.id;
      item.moderatedAt = now;
      auditAction = 'item_expired';
      await Message.updateMany(
        { 'itemRef.item': item._id },
        { $set: { 'itemRef.snapshot.status': 'expired' } }
      );
    }

    await item.save();
    const newState = `status=${item.status},hidden=${Boolean(item.isHidden)}`;

    await Promise.all([
      AuditLog.create({
        admin: req.user.id,
        action: auditAction,
        targetType: 'item',
        targetId: item._id,
        previousState,
        newState,
        reason,
      }),
      createNotification({
        recipient: item.reportedBy,
        type: 'admin_action',
        title: `Moderation update on "${item.title}"`,
        message: `An administrator performed "${action}" on your report. Reason: ${reason}`,
        relatedItem: item._id,
      }),
    ]);

    return res.status(200).json({
      success: true,
      message: `Report moderation (${action}) applied.`,
      data: {
        id: String(item._id),
        status: item.status,
        isHidden: item.isHidden,
        moderationReason: item.moderationReason,
      },
    });
  } catch (error) {
    return next(error);
  }
}

// Administrators see ONLY explicitly reported abuse metadata and optional single reported excerpt.
// Unrestricted access to private conversations is intentionally prohibited.
export async function listAbuseReports(req, res, next) {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page || '1', 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit || '15', 10) || 15));
    const filter = {};
    if (['open', 'reviewed', 'dismissed'].includes(req.query.status)) {
      filter.status = req.query.status;
    }

    const [reports, totalItems] = await Promise.all([
      AbuseReport.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('reporter', 'name')
        .populate('reportedUser', 'name isActive')
        .populate('item', 'title type status')
        .lean(),
      AbuseReport.countDocuments(filter),
    ]);

    const now = new Date();
    return res.status(200).json({
      success: true,
      message: 'Abuse reports retrieved',
      data: {
        reports: reports.map((r) => ({
          id: String(r._id),
          reporter: r.reporter ? { id: String(r.reporter._id), name: r.reporter.name } : null,
          reportedUser: r.reportedUser
            ? {
                id: String(r.reportedUser._id),
                name: r.reportedUser.name,
                isActive: Boolean(r.reportedUser.isActive),
              }
            : null,
          item: r.item
            ? { id: String(r.item._id), title: r.item.title, type: r.item.type, status: r.item.status }
            : null,
          reason: r.reason,
          reportedMessageExcerpt:
            r.evidenceExpiresAt && new Date(r.evidenceExpiresAt) > now
              ? r.reportedMessageExcerpt || ''
              : '',
          evidenceExpiresAt: r.evidenceExpiresAt || null,
          status: r.status,
          resolutionNote: r.resolutionNote || '',
          createdAt: r.createdAt,
        })),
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

export async function reviewAbuseReport(req, res, next) {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid abuse report ID' });
    }

    const { status, resolutionNote } = req.validatedBody;
    const report = await AbuseReport.findById(id);
    if (!report) {
      return res.status(404).json({ success: false, message: 'Abuse report not found' });
    }

    const previousState = report.status;
    report.status = status;
    report.reviewedBy = req.user.id;
    report.resolutionNote = resolutionNote;
    report.resolvedAt = new Date();
    await report.save();

    await AuditLog.create({
      admin: req.user.id,
      action: 'abuse_report_reviewed',
      targetType: 'abuse_report',
      targetId: report._id,
      previousState,
      newState: status,
      reason: resolutionNote,
    });

    return res.status(200).json({
      success: true,
      message: `Abuse report marked as ${status}.`,
      data: { id: String(report._id), status: report.status },
    });
  } catch (error) {
    return next(error);
  }
}

export async function listAuditLogs(req, res, next) {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page || '1', 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit || '20', 10) || 20));

    const [logs, totalItems] = await Promise.all([
      AuditLog.find()
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('admin', 'name')
        .lean(),
      AuditLog.countDocuments(),
    ]);

    return res.status(200).json({
      success: true,
      message: 'Audit logs retrieved successfully',
      data: {
        logs: logs.map((l) => ({
          id: String(l._id),
          adminName: l.admin?.name || 'Admin',
          action: l.action,
          targetType: l.targetType,
          targetId: String(l.targetId),
          previousState: l.previousState,
          newState: l.newState,
          reason: l.reason,
          createdAt: l.createdAt,
        })),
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
