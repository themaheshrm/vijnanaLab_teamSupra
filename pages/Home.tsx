import React, { useEffect, useRef, useState } from 'react';
import './home/home.css';
import HeroTitration from './home/HeroTitration';
import { CircuitSection } from './home/CircuitSection';
import { VernierSection } from './home/VernierSection';
import { DropLayer, useDrop } from './home/Drop';
import { usePrefersReducedMotion } from '../lib/theme';

const Home: React.FC = () => {
  const reduced = usePrefersReducedMotion();
  const wrap = useRef<HTMLDivElement>(null);
  const drop = useRef<HTMLDivElement>(null);
  const tip = useRef<SVGCircleElement>(null);
  const heroFig = useRef<HTMLElement>(null);
  const key = useRef<SVGCircleElement>(null);
  const circuitFig = useRef<HTMLElement>(null);
  const vernier = useRef<SVGCircleElement>(null);
  const vernierFig = useRef<HTMLElement>(null);
  const stations = useRef([
    { port: tip, figure: heroFig },
    { port: key, figure: circuitFig },
    { port: vernier, figure: vernierFig },
  ]).current;
  // With reduced motion there is no drop: every section shows its final state.
  const reachedCount = useDrop(wrap, drop, stations, !reduced);

  // The sections below the hero are mounted once the hero has assembled, so building them does not
  // cost frames during the load sequence. Their space is held so the page does not jump.
  // Read during render: the hero's effect marks the intro as seen before this component's effects run.
  const [firstVisit] = useState(() => {
    try {
      return !sessionStorage.getItem('vl:home-intro');
    } catch {
      return true;
    }
  });
  const [below, setBelow] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setBelow(true), firstVisit && !reduced ? 1600 : 0);
    return () => window.clearTimeout(t);
  }, [firstVisit, reduced]);

  return (
    <div ref={wrap} className="relative">
      <HeroTitration tipRef={tip} figRef={heroFig} />
      {below ? (
        <>
          <CircuitSection closed={reachedCount >= 2} reduced={reduced} portRef={key} figRef={circuitFig} />
          <VernierSection closed={reachedCount >= 3} reduced={reduced} portRef={vernier} figRef={vernierFig} />
        </>
      ) : (
        <div aria-hidden="true" className="min-h-[200svh]" />
      )}
      {!reduced && <DropLayer ref={drop} />}
    </div>
  );
};

export default Home;
