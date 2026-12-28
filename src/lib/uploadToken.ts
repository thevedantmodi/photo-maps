// The token Framelog uploads with. It opens only the upload routes and can't publish.
import { safeEqual } from './adminSession';

const UPLOAD_PATHS = new Set(['/api/upload', '/api/upload/check', '/api/admin/process']);

export function isUploadToken(authorization: string | null): boolean {
  const token = process.env.UPLOAD_TOKEN;
  if (!token || !authorization?.startsWith('Bearer ')) return false;
  return safeEqual(authorization.slice('Bearer '.length), token);
}

export function tokenMayCall(method: string, pathname: string): boolean {
  return method === 'POST' && UPLOAD_PATHS.has(pathname.replace(/\/$/, ''));
}
