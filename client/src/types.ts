export type ProgramStatus = 'upcoming' | 'open' | 'closed';

export interface Department {
  id: string;
  name: string;
}

export interface EventInfo {
  name: string;
  year: string;
}

export interface PublicProgram {
  id: string;
  order: number;
  title: string;
  type: string;
  departmentId: string;
  departmentName: string;
  status: ProgramStatus;
}

export interface ProgramResult extends PublicProgram {
  average: number | null;
  countedVotes: number;
  totalVotes: number;
  excludedVotes: number;
}

export interface DepartmentResult {
  id: string;
  name: string;
  rank: number | null;
  score: number | null;
  programCount: number;
  scoredProgramCount: number;
  validVotes: number;
  totalVotes: number;
  excludedVotes: number;
  programs: ProgramResult[];
}

export interface ResultsTotals {
  totalVotes: number;
  countedVotes: number;
  excludedVotes: number;
  scoredPrograms: number;
}

export interface ResultsPayload {
  generatedAt: string;
  scoreMax: number;
  departments: DepartmentResult[];
  programs: ProgramResult[];
  totals: ResultsTotals;
}

export interface MyVote {
  programId: string;
  departmentId: string;
  departmentName: string;
  rating: number;
  counted: boolean;
  createdAt: string;
}

export interface PublicState {
  event: EventInfo;
  scoreMax: number;
  departments: Department[];
  programs: PublicProgram[];
  currentProgramId: string | null;
  votingOpen: boolean;
  resultsRevealed: boolean;
  allClosed: boolean;
  currentVoteCount: number;
  myVote: MyVote | null;
  results: ResultsPayload | null;
  publicUrl: string | null;
  realtime: boolean;
  serverTime: string;
}

export interface BallotRating {
  programId: string;
  rating: number;
  counted: boolean;
  createdAt: string;
}

export interface BallotSubmission {
  departmentId: string;
  departmentName: string;
  ratings: BallotRating[];
  createdAt: string;
}

export interface BallotState {
  event: EventInfo;
  scoreMax: number;
  departments: Department[];
  programs: PublicProgram[];
  myBallot: BallotSubmission | null;
  publicUrl: string | null;
  realtime: boolean;
  serverTime: string;
}

export interface BallotSubmissionPayload {
  departmentId: string;
  ratings: Array<{ programId: string; rating: number }>;
}

export interface AdminOverview {
  event: EventInfo;
  scoreMax: number;
  publicUrl: string | null;
  currentProgramId: string | null;
  votingOpen: boolean;
  resultsRevealed: boolean;
  allClosed: boolean;
  canReveal: boolean;
  revealBlockedReason: string | null;
  currentVoteCount: number;
  submissionCount: number;
  results: ResultsPayload;
  serverTime: string;
}

export interface AdminLoginResponse {
  token: string;
  expiresAt: number;
}

export interface CastVotePayload {
  programId: string;
  departmentId: string;
  rating: number;
}
