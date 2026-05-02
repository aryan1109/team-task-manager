import dotenv from 'dotenv';

dotenv.config();

const isProduction = process.env.NODE_ENV === 'production';
const isTest = process.env.NODE_ENV === 'test' || process.env.npm_lifecycle_event === 'test';

if (!process.env.JWT_SECRET && !isTest) {
  throw new Error('JWT_SECRET is required. Set a strong JWT_SECRET environment variable before starting the app.');
}

export const config = {
  port: Number(process.env.PORT || 3000),
  databaseUrl: process.env.DATABASE_URL || '',
  jwtSecret: process.env.JWT_SECRET,
  adminInviteCode: process.env.ADMIN_INVITE_CODE || '',
  isProduction,
  isTest,
  seedAdminEmail: process.env.SEED_ADMIN_EMAIL || '',
  seedAdminPassword: process.env.SEED_ADMIN_PASSWORD || '',
  seedMemberEmail: process.env.SEED_MEMBER_EMAIL || '',
  seedMemberPassword: process.env.SEED_MEMBER_PASSWORD || ''
};
