import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(__dirname, '..');
const { buildSync } = require(path.join(desktopDir, 'node_modules', 'esbuild'));

const outFile = path.join(os.tmpdir(), `eduflow_shift_times_test_${Date.now()}.cjs`);

buildSync({
  stdin: {
    contents: `
      import assert from 'node:assert/strict';
      import { analyzeTimetableConflicts, autoResolveConflicts } from './src/lib/conflictResolver.ts';
      import {
        DEFAULT_PARA_SLOTS,
        DEFAULT_SHIFT2_PARA_SLOTS,
        detectBreakMinutes,
        getGroupPairSlots,
      } from './src/lib/scheduleConfig.ts';

      const teachers = [
        { id: 't1', name: 'Aliyev A', phone: '', email: '', subjects: [], maxHoursPerWeek: 30, createdAt: '' },
      ];
      const groups = [
        { id: 'g1', name: '1-26', studentCount: 25, shift: 1, grade: 1, createdAt: '' },
        { id: 'g2', name: '2-26', studentCount: 25, shift: 2, grade: 1, createdAt: '' },
        { id: 'g3', name: '3-26', studentCount: 25, shift: 1, grade: 1, createdAt: '' },
      ];
      const subjects = [
        { id: 's1', name: 'Matematika', shortName: 'Mat', weeklyHours: 2, type: 'academic', color: '#000', createdAt: '' },
      ];
      const lessons = [
        { id: 'l1', subjectId: 's1', teacherIds: ['t1'], groupId: 'g1', weeklyHours: 2, createdAt: '' },
        { id: 'l2', subjectId: 's1', teacherIds: ['t1'], groupId: 'g2', weeklyHours: 2, createdAt: '' },
        { id: 'l3', subjectId: 's1', teacherIds: ['t1'], groupId: 'g3', weeklyHours: 2, createdAt: '' },
      ];

      // Break auto-detection matches actual 5-minute breaks from screenshot
      assert.equal(
        detectBreakMinutes([
          { start: '08:00', end: '09:20' },
          { start: '09:25', end: '10:45' },
          { start: '10:50', end: '12:10' },
          { start: '12:15', end: '13:35' },
        ]),
        5,
        'detectBreakMinutes must derive 5 min from actual slots'
      );

      // Priority: group override -> shift slots
      const customG2 = [
        { start: '13:00', end: '14:20' },
        { start: '14:30', end: '15:50' },
      ];
      assert.deepEqual(
        getGroupPairSlots(groups[1], { 1: DEFAULT_PARA_SLOTS, 2: DEFAULT_SHIFT2_PARA_SLOTS }, { g2: customG2 }),
        customG2,
        'Group custom override must win over shift slots'
      );
      assert.deepEqual(
        getGroupPairSlots(groups[1], { 1: DEFAULT_PARA_SLOTS, 2: DEFAULT_SHIFT2_PARA_SLOTS }, {}),
        DEFAULT_SHIFT2_PARA_SLOTS,
        'Shift 2 group must use shift 2 slots'
      );

      // Criterion 2: Same teacher Shift 1 para 1 (08:00-09:20) and Shift 2 para 1 (14:00-15:20) -> NO conflict
      const res2 = analyzeTimetableConflicts(
        [
          { id: 'e1', day: 0, slot: 0, lessonId: 'l1', roomId: '' },
          { id: 'e2', day: 0, slot: 0, lessonId: 'l2', roomId: '' },
        ],
        lessons, teachers, groups, [], subjects, [],
        { shiftPairSlots: { 1: DEFAULT_PARA_SLOTS, 2: DEFAULT_SHIFT2_PARA_SLOTS }, groupPairSlots: {} }
      );
      assert.equal(res2.criticalConflicts.length, 0, 'Shift 1 para 1 and Shift 2 para 1 must NOT conflict');

      // Criterion 3: Overlapping real times on DIFFERENT para numbers -> conflict IS reported
      // g1 4-para = 12:30-13:50, g2 custom 1-para = 13:00-14:20 (overlap 13:00-13:50)
      const res3 = analyzeTimetableConflicts(
        [
          { id: 'e1', day: 0, slot: 3, lessonId: 'l1', roomId: '' },
          { id: 'e2', day: 0, slot: 0, lessonId: 'l2', roomId: '' },
        ],
        lessons, teachers, groups, [], subjects, [],
        { shiftPairSlots: { 1: DEFAULT_PARA_SLOTS, 2: DEFAULT_SHIFT2_PARA_SLOTS }, groupPairSlots: { g2: customG2 } }
      );
      assert.equal(res3.criticalConflicts.length, 1, 'Overlapping intervals on different paras MUST conflict');
      assert.equal(res3.criticalConflicts[0].kind, 'teacher_overlap');

      // autoResolveConflicts must resolve Criterion 3 cross-para time overlap
      const fixed3 = autoResolveConflicts(
        [
          { id: 'e1', day: 0, slot: 3, lessonId: 'l1', roomId: '' },
          { id: 'e2', day: 0, slot: 0, lessonId: 'l2', roomId: '' },
        ],
        lessons, teachers, groups, [], subjects, [],
        { shiftPairSlots: { 1: DEFAULT_PARA_SLOTS, 2: DEFAULT_SHIFT2_PARA_SLOTS }, groupPairSlots: { g2: customG2 } }
      );
      assert.equal(fixed3.afterHard, 0, 'autoResolveConflicts must clear cross-para time overlap');

      // Group internal overlap remains by slot number
      const resG = analyzeTimetableConflicts(
        [
          { id: 'e1', day: 0, slot: 0, lessonId: 'l1', roomId: '' },
          { id: 'e2', day: 0, slot: 0, lessonId: 'l1', roomId: '' },
        ],
        lessons, teachers, groups, [], subjects, [],
        { shiftPairSlots: { 1: DEFAULT_PARA_SLOTS, 2: DEFAULT_SHIFT2_PARA_SLOTS }, groupPairSlots: {} }
      );
      assert.ok(resG.criticalConflicts.some((c) => c.kind === 'group_overlap'), 'Group overlap stays by slot number');

      // Touching boundary (12:30-13:50 and 13:50-15:10) -> NO conflict, NO gap
      const touchG2 = [{ start: '13:50', end: '15:10' }];
      const resTouch = analyzeTimetableConflicts(
        [
          { id: 'e1', day: 0, slot: 3, lessonId: 'l1', roomId: '' },
          { id: 'e2', day: 0, slot: 0, lessonId: 'l2', roomId: '' },
        ],
        lessons, teachers, groups, [], subjects, [],
        { shiftPairSlots: { 1: DEFAULT_PARA_SLOTS, 2: DEFAULT_SHIFT2_PARA_SLOTS }, groupPairSlots: { g2: touchG2 } }
      );
      assert.equal(resTouch.criticalConflicts.length, 0, 'Touching boundary 13:50 must NOT conflict');
      assert.equal(resTouch.teacherGapCount, 0, 'Touching boundary 13:50 must NOT count as a gap');

      // Shift 1 para 4 (12:30-13:50) -> Shift 2 para 1 (14:00-15:20): 10-min break -> NO conflict, NO gap
      const resAdj = analyzeTimetableConflicts(
        [
          { id: 'e1', day: 0, slot: 3, lessonId: 'l1', roomId: '' },
          { id: 'e2', day: 0, slot: 0, lessonId: 'l2', roomId: '' },
        ],
        lessons, teachers, groups, [], subjects, [],
        { shiftPairSlots: { 1: DEFAULT_PARA_SLOTS, 2: DEFAULT_SHIFT2_PARA_SLOTS }, groupPairSlots: {} }
      );
      assert.equal(resAdj.criticalConflicts.length, 0, 'Adjacent shift lessons must NOT conflict');
      assert.equal(resAdj.teacherGapCount, 0, '10-min shift transition must NOT count as a gap');

      console.log('ALL TS SHIFT TIMES & CONFLICT TESTS PASSED (8/8)');
    `,
    resolveDir: desktopDir,
    loader: 'ts',
  },
  bundle: true,
  platform: 'node',
  outfile: outFile,
});

try {
  require(outFile);
} finally {
  if (fs.existsSync(outFile)) fs.unlinkSync(outFile);
}
