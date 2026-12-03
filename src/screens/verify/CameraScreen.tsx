import { useQuery } from '@tanstack/react-query';
import { Camera, Upload, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { useMe } from '@/auth/session';
import { StateBlock, stateButton, stateGhost, stateText } from '@/components/StateBlock';
import { prepareImage } from '@/lib/image/compress';
import { AuthScreen, PrimaryButton, secondaryButton } from '@/screens/auth/AuthScreen';
import { verificationQuery } from '@/screens/me/verification';
import { useVerifyFlow } from './flow';

type Step = 'explain' | 'live' | 'blocked' | 'check';

function stopStream(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => track.stop());
}

export default function CameraScreen() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const me = useMe();
  const shot = useParams().shot === 'selfie' ? 'selfie' : 'id';
  const { draft, update } = useVerifyFlow();
  const [step, setStep] = useState<Step>(shot === 'id' ? 'explain' : 'live');
  const [photo, setPhoto] = useState<{ file: File; url: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const capturing = useRef(false);
  const mounted = useRef(true);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const rejected = me?.verification?.status === 'rejected';
  const check = useQuery({ ...verificationQuery, enabled: rejected });
  const reason = check.data?.reject_reason;

  const [prevShot, setPrevShot] = useState(shot);
  if (prevShot !== shot) {
    setPrevShot(shot);
    setStep('live');
    setPhoto(null);
  }

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (step !== 'live' || !draft.agreed) return;
    let cancelled = false;
    navigator.mediaDevices
      .getUserMedia({
        video: { facingMode: shot === 'id' ? 'environment' : 'user', width: { ideal: 1920 } },
        audio: false,
      })
      .then((media) => {
        if (cancelled) return stopStream(media);
        stream.current = media;
        if (video.current) {
          video.current.srcObject = media;
          void video.current.play().catch(() => undefined);
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof DOMException && error.name === 'NotAllowedError') setStep('blocked');
        else void navigate('/verify/photos', { replace: true });
      });
    return () => {
      cancelled = true;
      stopStream(stream.current);
      stream.current = null;
    };
  }, [step, shot, attempt, navigate, draft.agreed]);

  useEffect(
    () => () => {
      if (photo) URL.revokeObjectURL(photo.url);
    },
    [photo],
  );

  const capture = useCallback(() => {
    const frame = video.current;
    if (!frame?.videoWidth || capturing.current) return;
    capturing.current = true;
    setFailed(false);
    const canvas = document.createElement('canvas');
    canvas.width = frame.videoWidth;
    canvas.height = frame.videoHeight;
    canvas.getContext('2d')?.drawImage(frame, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        const taken = blob
          ? prepareImage(new File([blob], `${shot}.jpg`, { type: 'image/jpeg' }), 'id')
          : Promise.reject(new Error('empty frame'));
        taken
          .then((file) => {
            if (!mounted.current) return;
            stopStream(stream.current);
            stream.current = null;
            setPhoto({ file, url: URL.createObjectURL(file) });
            setStep('check');
          })
          .catch(() => {
            if (mounted.current) setFailed(true);
          })
          .finally(() => {
            capturing.current = false;
          });
      },
      'image/jpeg',
      0.92,
    );
  }, [shot]);

  if (!draft.agreed) return <Navigate to="/verify" replace />;

  if (step === 'explain') {
    return (
      <AuthScreen copy="camera" back="/verify" barTitle title={t('verify.title')}>
        <StateBlock
          tone="pri"
          icon={<Camera size={28} aria-hidden="true" />}
          title={t('camera.allowTitle')}
          className="pt-16"
        >
          <p className={stateText}>{t('camera.allow')}</p>
          <button type="button" onClick={() => setStep('live')} className={stateButton}>
            {t('camera.continue')}
          </button>
          <Link to="/verify/photos" className={stateGhost}>
            {t('camera.uploadInstead')}
          </Link>
        </StateBlock>
      </AuthScreen>
    );
  }

  if (step === 'blocked') {
    return (
      <AuthScreen copy="camera" back="/verify" barTitle title={t('verify.title')}>
        <StateBlock
          tone="warn"
          icon={<Camera size={28} aria-hidden="true" />}
          title={t('camera.blockedTitle')}
          className="pt-16"
        >
          <p className={stateText}>{t('camera.blocked')}</p>
          <Link to="/verify/photos" className={stateButton}>
            {shot === 'id' ? t('camera.uploadId') : t('camera.uploadSelfie')}
          </Link>
          <button
            type="button"
            onClick={() => {
              setAttempt((count) => count + 1);
              setStep('live');
            }}
            className={stateGhost}
          >
            {t('camera.tryAgain')}
          </button>
        </StateBlock>
      </AuthScreen>
    );
  }

  if (step === 'check' && photo) {
    return (
      <AuthScreen
        copy="camera"
        back="/verify"
        barTitle
        title={t('camera.checkTitle')}
        footer={
          <div className="flex flex-col">
            <PrimaryButton
              type="button"
              onClick={() => {
                if (shot === 'id') {
                  update({ idImage: photo.file });
                  void navigate('/verify/camera/selfie');
                } else {
                  update({ selfie: photo.file });
                  void navigate('/verify/send');
                }
              }}
            >
              {t('camera.use')}
            </PrimaryButton>
            <button type="button" onClick={() => setStep('live')} className={secondaryButton}>
              {t('camera.retake')}
            </button>
          </div>
        }
      >
        <img
          src={photo.url}
          alt={t('camera.preview')}
          className="mb-3 w-full rounded-card bg-[#0C0A09] object-contain"
        />
        <p className="m-0 text-[0.875rem] text-muted">
          {shot === 'id' ? t('camera.checkId') : t('camera.checkSelfie')}
        </p>
      </AuthScreen>
    );
  }

  const tip =
    shot === 'id'
      ? reason === 'blurry'
        ? t('camera.tipGlare')
        : reason === 'expired'
          ? t('camera.tipExpired')
          : t('camera.fitId')
      : t('camera.fitFace');

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-[#0C0A09] text-[#FFFFFF]">
      <div className="flex min-h-14 items-center gap-1 px-2 pt-[env(safe-area-inset-top)]">
        <Link
          to="/verify"
          aria-label={t('camera.close')}
          className="grid size-11 place-items-center rounded-full"
        >
          <X size={22} aria-hidden="true" />
        </Link>
        <h1 className="m-0 text-[1rem] font-bold">
          {shot === 'id' ? t('camera.idTitle') : t('camera.selfieTitle')}
        </h1>
      </div>
      <div className="relative flex-1 overflow-hidden">
        <video
          ref={video}
          playsInline
          muted
          aria-label={shot === 'id' ? t('camera.viewId') : t('camera.viewSelfie')}
          className={`absolute inset-0 size-full object-cover ${shot === 'selfie' ? '-scale-x-100' : ''}`}
        />
        <p
          className={`absolute inset-x-4 top-6 z-10 m-0 text-center text-[1rem] font-semibold ${
            reason && shot === 'id' ? 'rounded-card bg-[#FEF3C7] px-3 py-2.5 text-[#92400E]' : ''
          }`}
        >
          {tip}
        </p>
        {shot === 'id' ? (
          <div
            aria-hidden="true"
            className="absolute inset-x-6 top-1/2 aspect-[1.586] -translate-y-1/2 rounded-[14px] border-3 border-[#FFFFFF] shadow-[0_0_0_999px_rgb(0_0_0/0.55)]"
          />
        ) : (
          <>
            <div
              aria-hidden="true"
              className="absolute top-1/2 left-1/2 h-[min(60%,22rem)] w-[min(62%,14rem)] -translate-x-1/2 -translate-y-1/2 rounded-[50%] border-3 border-[#FFFFFF] shadow-[0_0_0_999px_rgb(0_0_0/0.55)]"
            />
            <ul className="absolute inset-x-3 bottom-4 m-0 flex list-none flex-wrap justify-center gap-1.5 p-0">
              {[t('camera.tipLight'), t('camera.tipCap'), t('camera.tipAlone')].map((text) => (
                <li
                  key={text}
                  className="rounded-full bg-[#FFFFFF]/15 px-2.5 py-1.5 text-[0.8125rem] font-semibold"
                >
                  {text}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      {failed && (
        <p
          role="alert"
          className="m-0 bg-[#FEE2E2] px-4 py-2.5 text-center text-[0.9375rem] font-semibold text-[#991B1B]"
        >
          {t('camera.failed')}
        </p>
      )}
      <div className="relative flex min-h-28 items-center justify-center pb-[env(safe-area-inset-bottom)]">
        <button
          type="button"
          aria-label={t('camera.shutter')}
          onClick={capture}
          className="size-18 rounded-full border-4 border-[#FFFFFF] bg-[#FFFFFF]/30"
        />
        <Link
          to="/verify/photos"
          className="absolute right-3 inline-flex min-h-11 items-center gap-1.5 px-2 text-[0.875rem] font-bold"
        >
          <Upload size={16} aria-hidden="true" />
          {t('camera.upload')}
        </Link>
      </div>
    </div>
  );
}
