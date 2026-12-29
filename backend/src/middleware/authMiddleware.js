import { Session } from '../models/Session.js';
import { User } from '../models/User.js';
import { verifyAccessToken } from '../utils/tokens.js';

export async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required',
      });
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required',
      });
    }

    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch {
      return res.status(401).json({
        success: false,
        message: 'Invalid or expired access token',
      });
    }

    const [user, session] = await Promise.all([
      User.findById(payload.sub).lean(),
      Session.findOne({
        _id: payload.sid,
        user: payload.sub,
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      }).lean(),
    ]);

    if (!user || !user.isActive || !user.isEmailVerified) {
      return res.status(401).json({
        success: false,
        message: 'Account is unavailable or unverified',
      });
    }

    // Check both session revocation and tokenVersion so password resets revoke access immediately.
    if (!session || Number(payload.tv) !== Number(user.tokenVersion || 0)) {
      return res.status(401).json({
        success: false,
        message: 'Session has expired or been revoked',
      });
    }

    req.user = {
      id: String(user._id),
      name: user.name,
      email: user.email,
      role: user.role,
      isEmailVerified: user.isEmailVerified,
      createdAt: user.createdAt,
    };
    req.authSessionId = String(session._id);

    return next();
  } catch (error) {
    return next(error);
  }
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required',
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: 'You do not have permission to perform this action',
      });
    }

    return next();
  };
}
