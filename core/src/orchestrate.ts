// Orchestration: one refresh pass over the whole fleet (§3.1 refresh model).
// Lives in core so it's testable headlessly; the Electron main process is a
// thin IPC shell around this. Scans are read-only; the only writes are the
// sidecar baselines/staleness cache (via their dedicated writers).
import { join } from 'node:path';
import { reconcileBaselines, type BaselineEvent } from './baseline.js';
import { runDoctor, type UpstreamStatus } from './doctor.js';
import type { DoctorFinding } from './model.js';
import { scanGlobal, scanProject, type GlobalScan, type ProjectScan } from './scanner.js';
import {
  loadBaselines,
  loadVersionedJson,
  saveBaselines,
  saveJsonAtomic,
  skillKey,
} from './sidecar.js';
import {
  checkUpstream,
  emptyStalenessCache,
  type StalenessCache,
  type StalenessItem,
} from './staleness.js';

export interface OrchestrateOptions {
  projectDirs: string[];
  home: string;
  /** Directory for baselines.json / staleness.json (app userData in prod, tmp in tests). */
  sidecarDir: string;
  staleness?: {
    enabled: boolean;
    token?: string;
    fetchImpl?: typeof fetch;
  };
  now?: () => Date;
}

export interface AppSnapshot {
  generatedAt: string;
  projects: ProjectScan[];
  global: GlobalScan;
  findings: DoctorFinding[];
  stalenessRan: boolean;
}

export async function collectSnapshot(opts: OrchestrateOptions): Promise<AppSnapshot> {
  const now = opts.now ?? (() => new Date());
  const baselinesFile = join(opts.sidecarDir, 'baselines.json');
  const stalenessFile = join(opts.sidecarDir, 'staleness.json');

  const baselines = await loadBaselines(baselinesFile);
  const cache =
    (await loadVersionedJson<StalenessCache>(stalenessFile, 1)) ?? emptyStalenessCache();

  const projects: ProjectScan[] = [];
  for (const dir of opts.projectDirs) {
    projects.push(await scanProject(dir));
  }
  const global = await scanGlobal({ home: opts.home });

  const events: Record<string, BaselineEvent> = {};
  let baselinesChanged = false;
  for (const p of projects) {
    const r = reconcileBaselines(p.root, p.skills, baselines, now);
    Object.assign(events, r.events);
    baselinesChanged ||= r.changed;
  }
  const rGlobal = reconcileBaselines('global', global.skills, baselines, now);
  Object.assign(events, rGlobal.events);
  baselinesChanged ||= rGlobal.changed;

  let upstream: Record<string, UpstreamStatus> | undefined;
  let stalenessRan = false;
  if (opts.staleness?.enabled) {
    const items: StalenessItem[] = [
      ...projects.flatMap((p) =>
        p.skills.map((skill) => ({ key: skillKey(p.root, skill), skill })),
      ),
      ...global.skills.map((skill) => ({ key: skillKey('global', skill), skill })),
    ];
    const stalenessOpts: Parameters<typeof checkUpstream>[1] = { cache, now };
    if (opts.staleness.token !== undefined) stalenessOpts.token = opts.staleness.token;
    if (opts.staleness.fetchImpl !== undefined) stalenessOpts.fetchImpl = opts.staleness.fetchImpl;
    const result = await checkUpstream(items, stalenessOpts);
    upstream = result.statuses;
    stalenessRan = true;
    if (result.cacheChanged) await saveJsonAtomic(stalenessFile, cache);
  }

  if (baselinesChanged) await saveBaselines(baselinesFile, baselines);

  const findings = runDoctor({
    projects,
    global,
    baselines,
    events,
    ...(upstream ? { upstream } : {}),
  });

  return {
    generatedAt: now().toISOString(),
    projects,
    global,
    findings,
    stalenessRan,
  };
}
