import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { useMe } from '@/auth/session';
import { AuthScreen } from '@/screens/auth/AuthScreen';
import { BarangaySheet } from './BarangaySheet';
import { ProfileForm, Suspended } from './ProfileForm';

export default function ProfileScreen() {
  const { t } = useTranslation();
  const me = useMe();
  const navigate = useNavigate();
  const [picking, setPicking] = useState(false);
  const wasMissing = useRef(me?.missing.length ?? 0);

  // Any field can be the last one (the barangay and photo save on their own), so completion is watched here.
  const missing = me?.missing.length;
  useEffect(() => {
    if (missing === undefined) return;
    if (missing === 0 && wasMissing.current > 0) void navigate('/profile/done', { replace: true });
    wasMissing.current = missing;
  }, [missing, navigate]);

  if (me?.status === 'suspended') {
    return (
      <AuthScreen copy="profile" back="/" centered title={t('profile.suspendedTitle')}>
        <Suspended me={me} />
      </AuthScreen>
    );
  }
  if (!me) return <AuthScreen copy="profile" back="/" barTitle title={t('profile.title')} />;

  return (
    <ProfileForm me={me} onOpenBarangay={() => setPicking(true)}>
      {({ fields, save }) => (
        <AuthScreen copy="profile" back="/" barTitle title={t('profile.title')} footer={save}>
          {fields}
          <BarangaySheet me={me} open={picking} onOpenChange={setPicking} />
        </AuthScreen>
      )}
    </ProfileForm>
  );
}
