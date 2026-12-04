import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';
import { useMe } from '@/auth/session';
import { returnTo } from '@/lib/returnTo';
import { AuthScreen } from '@/screens/auth/AuthScreen';
import { BarangaySheet } from './BarangaySheet';
import { ProfileForm, Suspended } from './ProfileForm';

export default function ProfileScreen() {
  const { t } = useTranslation();
  const me = useMe();
  const navigate = useNavigate();
  const [picking, setPicking] = useState(false);
  const barangayButton = useRef<HTMLButtonElement | null>(null);
  const [search] = useSearchParams();
  const field = search.get('field');
  const back = returnTo(search);
  const wasMissing = useRef(me?.missing.length ?? 0);

  // Any field can be the last one (the barangay and photo save on their own), so completion is watched here.
  const missing = me?.missing.length;
  useEffect(() => {
    if (missing === undefined) return;
    if (missing === 0 && wasMissing.current > 0) {
      const next = back ? `?return=${encodeURIComponent(back)}` : '';
      void navigate(`/profile/done${next}`, { replace: true });
    }
    wasMissing.current = missing;
  }, [missing, navigate, back]);

  if (me?.status === 'suspended') {
    return (
      <AuthScreen copy="profile" back="/" centered title={t('profile.suspendedTitle')}>
        <Suspended me={me} />
      </AuthScreen>
    );
  }
  if (!me) return <AuthScreen copy="profile" back="/" barTitle title={t('profile.title')} />;

  return (
    <ProfileForm
      me={me}
      onOpenBarangay={(from) => {
        barangayButton.current = from;
        setPicking(true);
      }}
      focusField={field === 'display_name' || field === 'bio' ? field : undefined}
    >
      {({ fields, save }) => (
        <AuthScreen
          copy="profile"
          back={back ?? '/'}
          barTitle
          title={t('profile.title')}
          footer={save}
        >
          {fields}
          <BarangaySheet
            current={me.barangay?.key ?? null}
            open={picking}
            onOpenChange={setPicking}
            returnFocusTo={barangayButton}
          />
        </AuthScreen>
      )}
    </ProfileForm>
  );
}
