import { Router } from 'express';
import { AuthController } from './auth.controller.js';
import { validateBody } from '../../middlewares/validate.js';
import { requireAuth } from '../../middlewares/requireAuth.js';
import { rateLimit } from '../../middlewares/rateLimit.js';
import { env } from '../../config/env.js';
import {
  RegisterSchema,
  LoginSchema,
  ForgotPasswordSchema,
  ResetPasswordSchema,
  ChangePasswordSchema,
  UpdateProfileSchema,
} from '@devstudy/shared';

export const authRouter = Router();

authRouter.post(
  '/register',
  rateLimit({
    keyPrefix: 'auth_register',
    windowSeconds: 60,
    maxRequests: env.NODE_ENV === 'test' ? 100 : 10,
  }),
  validateBody(RegisterSchema),
  AuthController.register
);

authRouter.post(
  '/login',
  rateLimit({
    keyPrefix: 'auth_login',
    windowSeconds: 60,
    maxRequests: env.NODE_ENV === 'test' ? 200 : 15,
  }),
  validateBody(LoginSchema),
  AuthController.login
);

authRouter.post('/refresh', AuthController.refresh);
authRouter.post('/logout', AuthController.logout);

authRouter.post(
  '/forgot-password',
  rateLimit({
    keyPrefix: 'auth_forgot_pwd',
    windowSeconds: 60,
    maxRequests: env.NODE_ENV === 'test' ? 50 : 5,
  }),
  validateBody(ForgotPasswordSchema),
  AuthController.forgotPassword
);

authRouter.post(
  '/reset-password',
  rateLimit({
    keyPrefix: 'auth_reset_pwd',
    windowSeconds: 60,
    maxRequests: env.NODE_ENV === 'test' ? 50 : 5,
  }),
  validateBody(ResetPasswordSchema),
  AuthController.resetPassword
);

export const usersRouter = Router();

usersRouter.get('/me', requireAuth, AuthController.getMe);
usersRouter.patch('/me', requireAuth, validateBody(UpdateProfileSchema), AuthController.updateProfile);
usersRouter.post('/me/change-password', requireAuth, validateBody(ChangePasswordSchema), AuthController.changePassword);
