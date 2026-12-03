import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { useMe } from '@/auth/session';
import { AuthScreen } from '@/screens/auth/AuthScreen';
import { ProfileForm, Suspended } from './ProfileForm';

export default function ProfileScreen() {
  const { t } = useTranslation();
  const me = useMe();
  const navigate = useNavigate();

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
      onSaved={(user) => {
        if (user.missing.length === 0 && me.missing.length > 0)
          void navigate('/', { replace: true });
      }}
    >
      {({ fields, save }) => (
        <AuthScreen copy="profile" back="/" barTitle title={t('profile.title')} footer={save}>
          {fields}
        </AuthScreen>
      )}
    </ProfileForm>
  );
}
