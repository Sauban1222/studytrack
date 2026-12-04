import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth, DecodedIdToken } from 'firebase-admin/auth';
import type { Request, Response, NextFunction } from 'express';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

const adminApp = getApps().length
  ? getApp()
  : initializeApp({
      projectId: firebaseConfig.projectId,
    });

export const adminAuth = getAuth(adminApp);

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

const rateWindowMs = 60_000;
const maxRequestsPerWindow = 45;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export async function requireAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication token is missing.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email_verified) {
      res.status(403).json({ error: 'Please verify your email address before continuing.' });
      return;
    }

    const now = Date.now();
    const bucket = rateBuckets.get(decoded.uid);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(decoded.uid, { count: 1, resetAt: now + rateWindowMs });
    } else if (bucket.count >= maxRequestsPerWindow) {
      res.status(429).json({ error: 'Rate limit exceeded. Please wait a minute before making more AI requests.' });
      return;
    } else {
      bucket.count += 1;
    }

    req.user = decoded;
    next();
  } catch (err) {
    console.error('Firebase token verification error:', err);
    res.status(401).json({ error: 'Invalid or expired authentication session.' });
  }
}
