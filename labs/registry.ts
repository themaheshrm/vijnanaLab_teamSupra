import { lazy } from 'react';
import type { ComponentType, LazyExoticComponent } from 'react';

/** Labs rebuilt on the hands-on engine (labs/engine). Others keep their current experiment stage. */
export const HANDS_ON_LABS: Record<string, LazyExoticComponent<ComponentType>> = {
  p4: lazy(() => import('./ohm/OhmLab')),
  c3: lazy(() => import('./ph/PhLab')),
};
