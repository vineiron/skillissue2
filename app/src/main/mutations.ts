// Mutation service: the app-side wrapper around core's Mutator. Ensures the
// pinned CLI exists in the app-managed prefix, resolves the user's Node, runs
// the operation, and returns the honest disk-verified report (D8/§3.3).
import { join } from 'node:path';
import {
  addSkills,
  ensureCliInstalled,
  removeSkills,
  updateSkills,
  type MutationReport,
} from '@skillissue2/core';
import { probeEnvironment } from './env.js';
import type { MutationReportDto } from '../shared/ipc.js';

export class MutationService {
  private entry: string | null = null;

  constructor(private readonly userDataDir: string) {}

  private async prepare(): Promise<
    { ok: true; entry: string; nodePath: string } | { ok: false; reason: string }
  > {
    const env = await probeEnvironment();
    if (!env.ok || !env.nodePath) return { ok: false, reason: env.detail };
    if (!this.entry) {
      try {
        this.entry = await ensureCliInstalled(join(this.userDataDir, 'cli-prefix'), {
          ...(env.npmPath ? { npmPath: env.npmPath } : {}),
        });
      } catch (e) {
        return { ok: false, reason: `Could not install the pinned skills CLI: ${String(e)}` };
      }
    }
    return { ok: true, entry: this.entry, nodePath: env.nodePath };
  }

  async add(params: {
    projectDir: string;
    source: string;
    skills: string[];
    agents: string[];
  }): Promise<MutationReportDto> {
    const prep = await this.prepare();
    if (!prep.ok) return failure('add', prep.reason);
    const report = await addSkills({
      entry: prep.entry,
      nodePath: prep.nodePath,
      projectDir: params.projectDir,
      source: params.source,
      skills: params.skills,
      agents: params.agents,
      timeoutMs: 300_000,
    });
    return toDto(report);
  }

  async remove(params: {
    projectDir: string;
    skills: string[];
    agents: string[] | 'all';
    expectGonePaths: string[];
  }): Promise<MutationReportDto> {
    const prep = await this.prepare();
    if (!prep.ok) return failure('remove', prep.reason);
    const report = await removeSkills({
      entry: prep.entry,
      nodePath: prep.nodePath,
      projectDir: params.projectDir,
      skills: params.skills,
      agents: params.agents,
      expectGonePaths: params.expectGonePaths,
    });
    return toDto(report);
  }

  async update(params: { projectDir: string; skills: string[] }): Promise<MutationReportDto> {
    const prep = await this.prepare();
    if (!prep.ok) return failure('update', prep.reason);
    const report = await updateSkills({
      entry: prep.entry,
      nodePath: prep.nodePath,
      projectDir: params.projectDir,
      skills: params.skills,
      timeoutMs: 300_000,
    });
    return toDto(report);
  }
}

function toDto(report: MutationReport): MutationReportDto {
  return {
    op: report.op,
    ok: report.result.code === 0,
    verified: report.verified,
    notes: report.notes,
    outputTail: report.result.lines.slice(-25).map((l) => l.line),
  };
}

function failure(op: MutationReportDto['op'], reason: string): MutationReportDto {
  return { op, ok: false, verified: false, notes: [reason], outputTail: [] };
}
