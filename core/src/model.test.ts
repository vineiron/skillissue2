import { describe, expect, it } from 'vitest';
import { CORE_VERSION } from './model.js';
import type { DoctorFinding } from './model.js';

describe('core model', () => {
  it('exports a version', () => {
    expect(CORE_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('finding shape compiles and holds evidence', () => {
    const f: DoctorFinding = {
      type: 'baseline-unknown',
      severity: 'info',
      skill: 'example',
      evidence: 'first sight of this skill; snapshotting current state as baseline',
    };
    expect(f.evidence).not.toHaveLength(0);
  });
});
