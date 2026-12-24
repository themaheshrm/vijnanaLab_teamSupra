import React, { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Droplet, RotateCcw } from 'lucide-react';
import { Button } from '../../components/ui';
import { cx } from '../../lib/cx';
import { usePrefersReducedMotion } from '../../lib/theme';
import { TitrationApparatus } from '../../labs/titration/TitrationApparatus';
import { formatMl } from '../../labs/titration/model';
import { HeroPhase, useHeroTitration } from './useHeroTitration';

export const TITRATION_LAB_PATH = '/subjects/chemistry/c1';

const STATUS: Record<HeroPhase, string> = {
  start: 'Open the tap and watch the flask.',
  close: 'Getting close. Go drop by drop.',
  endpoint: 'Pale pink. That is the end point.',
  past: 'Too dark. You passed the end point.',
};

/** Link styled like the shared Button (same sizes and variants). */
export const LinkButton: React.FC<{ to: string; variant: 'primary' | 'accent' | 'accent-soft' | 'secondary'; children: React.ReactNode; className?: string }> = ({
  to,
  variant,
  children,
  className,
}) => (
  <Link
    to={to}
    className={cx(
      'inline-flex min-h-12 items-center justify-center gap-2 rounded-md border px-5 text-lg font-medium whitespace-nowrap transition-[color,background-color,border-color,transform] duration-150 ease-out active:translate-y-px motion-reduce:active:translate-y-0',
      variant === 'primary' && 'border-primary bg-primary text-on-primary hover:border-primary-hover hover:bg-primary-hover',
      variant === 'accent' && 'border-accent bg-accent text-on-accent hover:border-accent-hover hover:bg-accent-hover',
      // Pink, but lighter than the flask: the flask stays the strongest colour on the page.
      variant === 'accent-soft' && 'border-accent bg-accent-soft text-accent-ink hover:bg-surface',
      variant === 'secondary' && 'border-line-strong bg-surface text-ink hover:bg-sunken',
      className
    )}
  >
    {children}
  </Link>
);

/** Fine grid behind the apparatus only. Lines come from the theme. */
const GraphPaper: React.FC = () => {
  const id = useId().replace(/:/g, '');
  return (
    <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full">
      <defs>
        <pattern id={`${id}-m`} width="12" height="12" patternUnits="userSpaceOnUse">
          <path d="M 12 0 L 0 0 0 12" fill="none" stroke="var(--line)" strokeWidth="0.6" />
        </pattern>
        <pattern id={`${id}-M`} width="60" height="60" patternUnits="userSpaceOnUse">
          <rect width="60" height="60" fill={`url(#${id}-m)`} />
          <path d="M 60 0 L 0 0 0 60" fill="none" stroke="var(--line)" strokeWidth="1.2" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id}-M)`} />
    </svg>
  );
};

const INTRO_KEY = 'vl:home-intro';
/** When the liquid has filled the burette and the first drop leaves the tip. */
const FIRST_DROP_MS = 1100;

/** True while the element is on screen and the tab is visible. */
export function useOnScreen(ref: React.RefObject<Element | null>, margin = '0px') {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let seen = true;
    const update = () => setOn(seen && document.visibilityState === 'visible');
    const io = new IntersectionObserver(([e]) => {
      seen = e.isIntersecting;
      update();
    }, { rootMargin: margin });
    io.observe(el);
    document.addEventListener('visibilitychange', update);
    return () => {
      io.disconnect();
      document.removeEventListener('visibilitychange', update);
    };
  }, [ref, margin]);
  return on;
}

// Memoised so the drop reaching a station further down does not redraw the titration.
const HeroTitration = React.memo(function HeroTitration({ tipRef, figRef }: { tipRef?: React.Ref<SVGCircleElement>; figRef?: React.RefObject<HTMLElement | null> }) {
  const reduced = usePrefersReducedMotion();
  const ownFig = useRef<HTMLElement>(null);
  const fig = figRef ?? ownFig;
  const onScreen = useOnScreen(fig);
  const sim = useHeroTitration(reduced, !onScreen);
  const atEndPoint = sim.phase === 'endpoint';

  // Assemble once per visit. The headline and buttons never wait for it.
  const [intro] = useState(() => {
    if (typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    try {
      return !sessionStorage.getItem(INTRO_KEY);
    } catch {
      return true; // storage blocked: just play it
    }
  });
  const addDrop = sim.actions.addDrop;
  useEffect(() => {
    if (!intro) return;
    try {
      sessionStorage.setItem(INTRO_KEY, '1');
    } catch {
      /* ignore */
    }
    // The first drop is a real one: 0.05 mL goes into the flask and the burette reads it.
    const t = window.setTimeout(addDrop, FIRST_DROP_MS);
    return () => window.clearTimeout(t);
  }, [intro, addDrop]);

  const ctas = (
    <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
      {atEndPoint ? (
        <LinkButton to={TITRATION_LAB_PATH} variant="accent-soft">
          Record this in the full lab
        </LinkButton>
      ) : (
        <LinkButton to={TITRATION_LAB_PATH} variant="primary">
          Open the titration lab
        </LinkButton>
      )}
      <LinkButton to="/subjects" variant="secondary">
        See all labs
      </LinkButton>
    </div>
  );

  return (
    <section aria-labelledby="hero-title" className="border-b border-line">
      <div className="mx-auto grid max-w-[1360px] gap-x-12 gap-y-5 px-4 py-5 sm:px-6 lg:min-h-[calc(100svh-3.5rem)] lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:py-6">
        {/* On phones the apparatus sits between the headline and the copy; on desktop the copy is one column. */}
        <div className="contents lg:relative lg:z-20 lg:flex lg:flex-col lg:justify-center lg:gap-10">
          <h1 id="hero-title" className="vl-headline relative z-20 order-1 text-ink lg:order-none">
            Find the drop that turns it pink.
          </h1>
          <div className="relative z-20 order-3 flex flex-col gap-6 pt-1 lg:order-none lg:pt-0">
            <p className="max-w-[34rem] text-lg text-muted lg:text-xl">
              Vijnana Lab puts PU practicals in your browser. Use the apparatus, read the scales and record your own results.
            </p>
            {ctas}
          </div>
        </div>

        <figure
          ref={fig}
          aria-label="Live titration: sodium hydroxide from the burette into hydrochloric acid with phenolphthalein"
          className={cx(
            'order-2 -mx-4 flex flex-col overflow-hidden border-y border-line bg-surface lg:order-none',
            'sm:mx-0 sm:rounded-lg sm:border-x',
            'lg:h-[calc(100svh-3.5rem-3rem)] lg:max-h-[820px] lg:min-h-[560px]'
          )}
        >
          <div className="relative h-[420px] min-[480px]:h-[480px] lg:h-auto lg:flex-1">
            <GraphPaper />
            <div className="absolute inset-0">
              <TitrationApparatus
                level={sim.level}
                reading={sim.reading}
                flaskVolume={sim.flaskVolume}
                hasIndicator
                intensity={sim.intensity}
                colour={sim.colour}
                flash={sim.flash}
                opening={sim.opening}
                drops={sim.drops}
                canFlow={sim.canFlow}
                onOpeningChange={sim.actions.setOpening}
                ripples={sim.ripples}
                intro={intro}
                tipRef={tipRef}
              />
            </div>
          </div>

          <figcaption className="relative z-20 flex flex-col gap-3 border-t border-line bg-surface px-4 py-3">
            <div className="flex items-center gap-5">
              <div className="flex shrink-0 flex-col gap-0.5">
                <span className="flex items-center gap-2 text-sm text-muted">
                  <span aria-hidden="true" className="size-2 rounded-full bg-accent" />
                  NaOH added
                </span>
                <span className="flex items-baseline gap-1.5">
                  <span className="reading text-2xl font-medium leading-none text-ink">{formatMl(sim.reading)}</span>
                  <span className="reading text-base text-muted">mL</span>
                </span>
              </div>
              <p aria-live="polite" className="border-l border-line pl-5 text-base font-medium leading-snug text-ink sm:text-lg">
                {STATUS[sim.phase]}
              </p>
            </div>
            <div className="grid grid-cols-[1.15fr_1fr_0.85fr] gap-2 sm:flex">
              <Button variant="primary" onClick={sim.actions.toggleTap} disabled={!sim.canFlow} aria-pressed={sim.tapOpen} className="px-2 sm:px-4">
                {sim.tapOpen ? 'Close the tap' : 'Open the tap'}
              </Button>
              <Button variant="secondary" onClick={sim.actions.addDrop} disabled={!sim.canFlow} className="px-2 sm:px-4" icon={<Droplet size={16} aria-hidden="true" className="hidden min-[400px]:block" />}>
                Add a drop
              </Button>
              <Button variant="secondary" onClick={sim.actions.refill} className="px-2 sm:px-4" icon={<RotateCcw size={16} aria-hidden="true" className="hidden min-[400px]:block" />}>
                Refill
              </Button>
            </div>
          </figcaption>
        </figure>
      </div>
    </section>
  );
});

export default HeroTitration;
