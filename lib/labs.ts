/** Labs with a real, manipulable simulation. The rest are step-by-step guided walkthroughs. */
export const INTERACTIVE_LAB_IDS = new Set(['p1', 'p2', 'p3', 'p4', 'p5', 'c1', 'c3', 'cs1']);

export const labKindLabel = (labId: string) =>
  INTERACTIVE_LAB_IDS.has(labId) ? 'Interactive simulation' : 'Guided walkthrough';

/** CSS colour token for a subject's small marker (never a background). */
export const subjectMarker = (subjectId: string) =>
  ({
    physics: 'var(--subject-physics)',
    chemistry: 'var(--subject-chemistry)',
    biology: 'var(--subject-biology)',
    math: 'var(--subject-math)',
    cs: 'var(--subject-cs)',
  })[subjectId] ?? 'var(--muted)';
