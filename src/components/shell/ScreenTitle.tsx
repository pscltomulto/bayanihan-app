import { useScreenTitle } from './useScreen';

export function ScreenTitle({ title }: { title: string }) {
  useScreenTitle(title);
  return (
    <h1
      tabIndex={-1}
      className="m-0 flex min-h-14 items-center wrap-anywhere pt-[calc(0.5rem+env(safe-area-inset-top))] pr-14 pb-1 pl-4 text-title focus:outline-none lg:pt-[calc(0.75rem+env(safe-area-inset-top))] lg:pr-18 lg:pb-0 lg:pl-6"
    >
      {title}
    </h1>
  );
}
