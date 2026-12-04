import { useSearchParams } from 'react-router';
import { AddPoints } from './wallet/AddPoints';
import { Placeholder } from './Placeholder';

export default function WalletScreen() {
  const [params] = useSearchParams();
  const add = Number(params.get('add'));
  if (Number.isInteger(add) && add > 0 && add <= 1_000_000) return <AddPoints amount={add} />;
  return <Placeholder />;
}
