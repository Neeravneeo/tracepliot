import { useEffect, type RefObject } from 'react';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';

export default function ScrollMotion({ wrapper, content }: {
  wrapper?: RefObject<HTMLElement | null>;
  content?: RefObject<HTMLDivElement | null>;
}) {
  useEffect(() => {
    wrapper?.current?.scrollTo({ top: 0, behavior: 'instant' });
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    let scroll: Lenis | undefined;
    function sync() {
      scroll?.destroy();
      if (preference.matches) return;
      scroll = new Lenis({
        wrapper: wrapper?.current ?? window,
        content: content?.current ?? document.documentElement,
        autoRaf: true,
        lerp: wrapper ? 0.17 : 0.095,
        anchors: !wrapper,
        allowNestedScroll: true,
        stopInertiaOnNavigate: true,
        prevent: el => el.matches('textarea,select,pre,[role="dialog"],[data-lenis-prevent]'),
      });
    }
    sync();
    preference.addEventListener('change', sync);
    return () => { preference.removeEventListener('change', sync); scroll?.destroy(); };
  }, [wrapper, content]);
  return null;
}
