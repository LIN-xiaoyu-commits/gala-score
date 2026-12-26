import { describe, expect, it } from 'vitest';
import { computeResults, round2 } from '../src/scoring.js';

const departments = [
  { id: 'a', name: '甲部' },
  { id: 'b', name: '乙部' },
  { id: 'c', name: '丙部' },
  { id: 'd', name: '丁部' },
];

const programs = [
  { id: 'a1', order: 1, title: '甲一', departmentId: 'a', type: '合唱' },
  { id: 'a2', order: 2, title: '甲二', departmentId: 'a', type: '独唱' },
  { id: 'b1', order: 3, title: '乙一', departmentId: 'b', type: '合唱' },
  { id: 'c1', order: 4, title: '丙一', departmentId: 'c', type: '合唱' },
  { id: 'a3', order: 5, title: '甲三', departmentId: 'a', type: '' },
];

function vote(programId, departmentId, rating) {
  const program = programs.find((item) => item.id === programId);
  return {
    program_id: programId,
    department_id: departmentId,
    rating,
    counted: departmentId === program.departmentId ? 0 : 1,
  };
}

describe('computeResults', () => {
  it('averages only votes from other departments and reports excluded votes', () => {
    const results = computeResults({
      programs: [{ ...programs[0] }],
      departments: [{ ...departments[0] }, { ...departments[1] }, { ...departments[2] }],
      votes: [
        vote('a1', 'b', 8),
        vote('a1', 'c', 10),
        vote('a1', 'a', 3), // same department, recorded but not counted
        vote('a1', 'a', 1),
      ],
    });

    const program = results.programs[0];
    expect(program.average).toBe(9);
    expect(program.countedVotes).toBe(2);
    expect(program.totalVotes).toBe(4);
    expect(program.excludedVotes).toBe(2);
    expect(results.departments[0]).toMatchObject({
      id: 'a',
      score: 9,
      validVotes: 2,
      totalVotes: 4,
      excludedVotes: 2,
      rank: 1,
    });
  });

  it('averages a department across all of its scored programmes', () => {
    const results = computeResults({
      programs,
      departments,
      votes: [
        vote('a1', 'b', 8),
        vote('a1', 'c', 10), // a1 = 9
        vote('a2', 'b', 7),
        vote('a2', 'c', 8), // a2 = 7.5
        vote('a3', 'a', 10), // a3 has only a same-department vote -> unscored
        vote('b1', 'a', 8),
        vote('b1', 'c', 9), // b1 = 8.5
        vote('c1', 'a', 9),
        vote('c1', 'b', 9), // c1 = 9
      ],
    });

    const a = results.departments.find((department) => department.id === 'a');
    expect(a.score).toBe(8.25);
    expect(a.scoredProgramCount).toBe(2);
    expect(a.programCount).toBe(3);
    expect(a.validVotes).toBe(4);
    expect(a.excludedVotes).toBe(1);
    expect(a.programs.find((program) => program.id === 'a3').average).toBeNull();
  });

  it('ranks equal displayed scores together and leaves unscored departments unranked', () => {
    const results = computeResults({
      programs,
      departments,
      votes: [
        vote('a1', 'b', 9),
        vote('a1', 'c', 8), // a1 = 8.5 -> 甲部 8.5
        vote('b1', 'a', 9),
        vote('b1', 'c', 9), // 乙部 9
        vote('c1', 'a', 9),
        vote('c1', 'b', 9), // 丙部 9
      ],
    });

    const ranked = results.departments.map((department) => ({
      id: department.id,
      score: department.score,
      rank: department.rank,
    }));
    expect(ranked).toEqual([
      { id: 'b', score: 9, rank: 1 },
      { id: 'c', score: 9, rank: 1 },
      { id: 'a', score: 8.5, rank: 3 },
      { id: 'd', score: null, rank: null },
    ]);
  });

  it('rounds programme averages to two decimals before averaging them per department', () => {
    const results = computeResults({
      programs,
      departments,
      votes: [
        vote('a1', 'b', 8),
        vote('a1', 'c', 8),
        vote('a1', 'b', 9), // 25 / 3 = 8.333... -> 8.33
        vote('a2', 'b', 9),
        vote('a2', 'c', 9),
        vote('a2', 'b', 9), // 9
      ],
    });
    const a = results.departments.find((department) => department.id === 'a');
    expect(results.programs.find((program) => program.id === 'a1').average).toBe(8.33);
    expect(a.score).toBe(8.67);
  });

  it('returns zeros and null scores when nobody has voted', () => {
    const results = computeResults({ programs, departments, votes: [] });
    expect(results.totals).toMatchObject({ totalVotes: 0, countedVotes: 0, excludedVotes: 0, scoredPrograms: 0 });
    for (const department of results.departments) {
      expect(department.score).toBeNull();
      expect(department.rank).toBeNull();
    }
    for (const program of results.programs) {
      expect(program.average).toBeNull();
      expect(program.countedVotes).toBe(0);
    }
  });

  it('ignores votes for programmes that are not part of the programme list', () => {
    const results = computeResults({
      programs: [{ ...programs[0] }],
      departments: [{ ...departments[0] }, { ...departments[1] }],
      votes: [
        vote('a1', 'b', 8),
        { program_id: 'ghost', department_id: 'b', rating: 10, counted: 1 },
      ],
    });
    expect(results.programs[0].average).toBe(8);
    expect(results.totals.totalVotes).toBe(1);
  });
});

describe('round2', () => {
  it('handles common decimal boundaries', () => {
    expect(round2(8.625)).toBe(8.63);
    expect(round2(8.333333)).toBe(8.33);
    expect(round2(1.005)).toBe(1.01);
  });
});
