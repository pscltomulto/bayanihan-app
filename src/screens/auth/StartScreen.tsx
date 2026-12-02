import { useTranslation } from 'react-i18next';
import { Placeholder } from '@/screens/Placeholder';
import { AuthScreen } from './AuthScreen';

// Before you start (consent) is built in T10, once the API records consent (gap P5).
export default function StartScreen() {
  const { t } = useTranslation();
  return (
    <AuthScreen copy="start" title={t('start.title')}>
      <Placeholder />
    </AuthScreen>
  );
}
