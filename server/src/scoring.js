/**
 * Pure scoring rules. Kept free of database and Express code so the event's
 * arithmetic can be tested directly.
 *
 * Rules
 *  - Each programme's score is the mean of its valid ratings, rounded to two
 *    decimals. Ratings from the programme's own department are recorded but
 *    excluded from the mean.
 *  - A department's score is the mean of its scored programmes' displayed
 *    (two-decimal) averages, rounded to two decimals. Unscored programmes are
 *    not included.
 *  - Departments without a scored programme are unranked. Equal displayed
 *    scores share a rank.
 */

export function round2(value) {
  // The tiny tolerance makes exact decimal halves such as 8.665 round up even
  // though binary floating point stores them slightly below the boundary.
  return Math.round((value + 1e-9) * 100) / 100;
}

function toCount(value) {
  return value === true || value === 1 ? 1 : 0;
}

export function computeResults({ programs, departments, votes, statuses = {}, scoreMax = 10 }) {
  const deptName = new Map(departments.map((department) => [department.id, department.name]));
  const votesByProgram = new Map(programs.map((program) => [program.id, []]));
  for (const vote of votes) {
    if (votesByProgram.has(vote.program_id)) votesByProgram.get(vote.program_id).push(vote);
  }

  const programResults = programs
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((program) => {
      const list = votesByProgram.get(program.id) || [];
      let countedVotes = 0;
      let sum = 0;
      for (const vote of list) {
        if (toCount(vote.counted) === 1) {
          countedVotes += 1;
          sum += Number(vote.rating);
        }
      }
      const totalVotes = list.length;
      const average = countedVotes > 0 ? round2(sum / countedVotes) : null;
      return {
        id: program.id,
        order: program.order,
        title: program.title,
        type: program.type || '',
        departmentId: program.departmentId,
        departmentName: deptName.get(program.departmentId) || '',
        status: statuses[program.id] || 'upcoming',
        average,
        countedVotes,
        totalVotes,
        excludedVotes: totalVotes - countedVotes,
      };
    });

  const departmentResults = departments.map((department, index) => {
    const ownPrograms = programResults.filter((program) => program.departmentId === department.id);
    const scored = ownPrograms.filter((program) => program.average !== null);
    const score =
      scored.length > 0
        ? round2(scored.reduce((total, program) => total + program.average, 0) / scored.length)
        : null;
    return {
      id: department.id,
      name: department.name,
      rank: null,
      score,
      programCount: ownPrograms.length,
      scoredProgramCount: scored.length,
      validVotes: ownPrograms.reduce((total, program) => total + program.countedVotes, 0),
      totalVotes: ownPrograms.reduce((total, program) => total + program.totalVotes, 0),
      excludedVotes: ownPrograms.reduce((total, program) => total + program.excludedVotes, 0),
      programs: ownPrograms,
      _order: index,
    };
  });

  const ranked = departmentResults
    .filter((department) => department.score !== null)
    .sort((a, b) => b.score - a.score || a._order - b._order);

  let previousScore = null;
  let previousRank = 0;
  ranked.forEach((department, index) => {
    if (previousScore === null || department.score !== previousScore) {
      previousRank = index + 1;
      previousScore = department.score;
    }
    department.rank = previousRank;
  });

  const unranked = departmentResults.filter((department) => department.score === null);
  const orderedDepartments = [...ranked, ...unranked].map(({ _order, ...department }) => department);

  const totals = {
    totalVotes: programResults.reduce((total, program) => total + program.totalVotes, 0),
    countedVotes: programResults.reduce((total, program) => total + program.countedVotes, 0),
    excludedVotes: programResults.reduce((total, program) => total + program.excludedVotes, 0),
    scoredPrograms: programResults.filter((program) => program.average !== null).length,
  };

  return {
    generatedAt: new Date().toISOString(),
    scoreMax,
    departments: orderedDepartments,
    programs: programResults,
    totals,
  };
}
