import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { LoginSchema, type LoginInput } from '@devstudy/shared';
import { useAuth } from '../features/auth/AuthContext';
import { FEATURE_FLAGS } from '../lib/features';
import { getDefaultHomeForUser } from '../lib/navigation';
import { useToast } from '../lib/toast';
import { Button, Card, Field, Input } from '../components/ui';

export default function LoginPage() {
  const { login } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const loc = useLocation() as { state?: { redirect?: string } };
  const [serverError, setServerError] = useState('');
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({ resolver: zodResolver(LoginSchema) });

  const resolveRedirectAfterLogin = (role: string) => {
    const requested = loc.state?.redirect;
    if (!requested) return getDefaultHomeForUser({ role } as any);
    if (requested.startsWith('/admin') && role !== 'ADMIN' && role !== 'MODERATOR') {
      return getDefaultHomeForUser({ role } as any);
    }
    return requested;
  };

  const onSubmit = async (v: LoginInput) => {
    setServerError('');
    try {
      const loggedIn = await login(v.email, v.password);
      toast.push('Đăng nhập thành công');
      nav(resolveRedirectAfterLogin(loggedIn.role));
    } catch (err: any) {
      setServerError(err?.message || 'Email hoặc mật khẩu không đúng.');
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <Card className="p-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-secondary">
          Cổng xác thực chuẩn đào tạo CNTT · v2.4
        </p>
        <h1 className="mt-1 text-2xl font-bold">Đăng nhập</h1>
        <p className="mt-1 text-sm text-slate-600">
          {FEATURE_FLAGS.examsFlow
            ? 'Mở khoá 100% giáo trình, Sandbox C/C++/Python, bài test ACM và AI Review.'
            : 'Mở khoá 100% giáo trình, tải tài liệu, Sandbox C/C++/Python và AI Review.'}
        </p>
        <form onSubmit={handleSubmit(onSubmit)} className="mt-5 space-y-4">
          <Field label="Email sinh viên hoặc tài khoản">
            {/* eslint-disable-next-line react/jsx-props-no-spreading */}
            <Input type="email" placeholder="ban@edu.vn" {...register('email')} />
            {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>}
          </Field>
          <Field label="Mật khẩu">
            {/* eslint-disable-next-line react/jsx-props-no-spreading */}
            <Input type="password" placeholder="••••••••" {...register('password')} />
            {errors.password && (
              <p className="mt-1 text-xs text-red-600">{errors.password.message}</p>
            )}
          </Field>
          <div className="flex justify-end">
            <Link to="/forgot-password" className="text-xs text-primary hover:underline">
              Quên mật khẩu?
            </Link>
          </div>
          {serverError && <p className="text-sm text-red-600">{serverError}</p>}
          <Button type="submit" disabled={isSubmitting} className="w-full">
            {isSubmitting ? 'Đang đăng nhập…' : 'Đăng nhập vào hệ thống DevStudy Hub'}
          </Button>
        </form>
        <div className="mt-4 space-y-2">
          <Button
            variant="outline"
            className="w-full"
            onClick={() => {
              setServerError('');
              void login('huy.nd@edu.vn', 'password123')
                .then((loggedIn) => {
                  toast.push('Đã đăng nhập demo: STUDENT Free');
                  nav(resolveRedirectAfterLogin(loggedIn.role));
                })
                .catch((err: any) =>
                  setServerError(err?.message || 'Không thể đăng nhập tài khoản demo STUDENT Free.')
                );
            }}
          >
            Đăng nhập nhanh demo — STUDENT Free
          </Button>
          {FEATURE_FLAGS.lecturerFlow && (
            <Button
              variant="outline"
              className="w-full"
              onClick={() => {
                setServerError('');
                void login('bao.tq@hust.edu.vn', 'password123')
                  .then((loggedIn) => {
                    toast.push('Đã đăng nhập demo: LECTURER Premium');
                    nav(loc.state?.redirect ?? getDefaultHomeForUser(loggedIn));
                  })
                  .catch((err: any) =>
                    setServerError(
                      err?.message || 'Không thể đăng nhập tài khoản demo LECTURER Premium.'
                    )
                  );
              }}
            >
              Đăng nhập nhanh demo — LECTURER Premium
            </Button>
          )}
        </div>
        <p className="mt-4 text-center text-sm text-slate-500">
          Chưa có tài khoản?{' '}
          <Link to="/register" className="font-semibold text-primary">
            Đăng ký miễn phí
          </Link>
        </p>
        <p className="mt-2 text-center text-xs text-slate-400">
          Phiên đăng nhập sử dụng JWT in-memory kết hợp HttpOnly Refresh Token an toàn.
        </p>
      </Card>
    </div>
  );
}
