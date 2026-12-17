import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { SubBar } from '@/components/shell/SubBar';
import { AddPoints } from './AddPoints';

export default function AddPointsScreen() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const amount = Number(params.get('amount'));
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[600px] flex-col lg:mx-0 lg:px-2">
      <SubBar title={t('cashIn.title')} fallback="/wallet" />
      <AddPoints amount={Number.isInteger(amount) && amount > 0 ? amount : 0} />
    </div>
  );
}
