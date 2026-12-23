import { useMemo } from 'react';
import { DEMO_IDENTITIES, useAuth } from '../AuthContext';
import { FEATURE_FLAGS } from '../../../lib/features';
import { Select } from '../../../components/ui/Select';

export function RoleSwitcher() {
  const envFlag = import.meta.env.VITE_DEMO_ROLE_SWITCHER;
  const enabled = envFlag !== undefined ? envFlag === 'true' : import.meta.env.DEV;

  const { user, demoKey, switchDemo } = useAuth();

  const visibleIdentities = useMemo(
    () =>
      DEMO_IDENTITIES.filter(
        (d) => FEATURE_FLAGS.lecturerFlow || d.user?.role !== 'LECTURER'
      ),
    []
  );

  const currentDemoKey = useMemo(() => {
    if (!user) return 'guest';
    const found = visibleIdentities.find((d) => d.key === demoKey);
    if (found?.user && found.user.role === user.role && found.user.plan === user.plan) {
      return demoKey;
    }
    const matched = visibleIdentities.find(
      (d) => d.user && d.user.role === user.role && d.user.plan === user.plan
    );
    return matched?.key ?? 'guest';
  }, [user, demoKey, visibleIdentities]);

  if (!enabled) {
    return null;
  }

  return (
    <div className="flex items-center gap-1.5 text-xs text-slate-500">
      <span className="hidden xl:inline">Role test:</span>
      <Select
        value={currentDemoKey}
        onChange={(e) => switchDemo(e.target.value)}
        className="h-8 py-1 text-xs"
        aria-label="Chọn role demo"
      >
        {visibleIdentities.map((d) => (
          <option key={d.key} value={d.key}>
            {d.label}
          </option>
        ))}
      </Select>
    </div>
  );
}
