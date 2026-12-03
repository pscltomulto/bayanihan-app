import { CircleAlert, IdCard, Smile } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useNavigate } from 'react-router';
import { prepareImage } from '@/lib/image/compress';
import { AuthScreen, PrimaryButton, Spinner } from '@/screens/auth/AuthScreen';
import { canUseCamera } from './device';
import { useVerifyFlow, type VerifyDraft } from './flow';

function Picker({
  label,
  icon,
  file,
  busy,
  refused,
  capture,
  onPick,
}: {
  label: string;
  icon: ReactNode;
  file: File | null;
  busy: boolean;
  refused: boolean;
  capture?: 'user';
  onPick: (file: File) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="mb-3 rounded-card border-2 border-dashed border-line bg-card p-4 text-center">
      <span className="mx-auto mb-2 grid size-10 place-items-center rounded-full bg-pri-soft text-pri-ink">
        {icon}
      </span>
      <label className="grid cursor-pointer justify-items-center gap-1">
        <span className="font-bold text-fg">{label}</span>
        <span className="inline-flex min-h-11 items-center gap-2 text-[0.875rem] font-bold text-pri-ink">
          {busy && <Spinner />}
          {file ? `${t('verify.chosen')} · ${t('verify.change')}` : t('verify.choose')}
        </span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          aria-label={label}
          capture={capture}
          className="sr-only"
          onChange={(event) => {
            const picked = event.target.files?.[0];
            if (picked) onPick(picked);
          }}
        />
      </label>
      {refused && (
        <p
          role="alert"
          className="m-0 mt-1 flex items-start justify-center gap-1.5 text-[0.875rem] font-medium text-bad-ink"
        >
          <CircleAlert size={16} aria-hidden="true" className="mt-0.5 flex-none" />
          {t('verify.photoRefused')}
        </p>
      )}
    </div>
  );
}

// The upload path: on a desktop, or when the camera is blocked or not wanted.
export default function PhotosScreen() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { draft, update } = useVerifyFlow();
  const [busy, setBusy] = useState<keyof VerifyDraft | null>(null);
  const [refused, setRefused] = useState<keyof VerifyDraft | null>(null);

  if (!draft.agreed) return <Navigate to="/verify" replace />;

  async function pick(key: 'idImage' | 'selfie', file: File) {
    setBusy(key);
    setRefused(null);
    try {
      update({ [key]: await prepareImage(file, 'id') });
    } catch {
      setRefused(key);
    } finally {
      setBusy(null);
    }
  }

  return (
    <AuthScreen
      copy="verify"
      back="/verify"
      barTitle
      title={t('verify.title')}
      footer={
        <>
          <p className="m-0 mb-1 text-center text-[0.8125rem] text-muted lg:mt-3">
            {t('verify.uploadNote')}
          </p>
          <PrimaryButton
            type="button"
            disabled={!draft.idImage || !draft.selfie || busy !== null}
            onClick={() => void navigate('/verify/send')}
          >
            {t('verify.continue')}
          </PrimaryButton>
        </>
      }
    >
      <p className="m-0 mb-3 text-[0.9375rem] text-muted">{t('verify.uploadIntro')}</p>
      <Picker
        label={t('verify.idPhoto')}
        icon={<IdCard size={20} aria-hidden="true" />}
        file={draft.idImage}
        busy={busy === 'idImage'}
        refused={refused === 'idImage'}
        onPick={(file) => void pick('idImage', file)}
      />
      <Picker
        label={t('verify.selfie')}
        icon={<Smile size={20} aria-hidden="true" />}
        file={draft.selfie}
        busy={busy === 'selfie'}
        refused={refused === 'selfie'}
        // Decision 0003 #9.2: on phones the selfie comes from the front camera, never the gallery.
        capture={canUseCamera() ? 'user' : undefined}
        onPick={(file) => void pick('selfie', file)}
      />
    </AuthScreen>
  );
}
