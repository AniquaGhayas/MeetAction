export interface CollaboratorCandidate {
  id: string;
  name?: string;
  username?: string;
  email?: string;
}

const IGNORED_NAMES = new Set([
  '',
  'unassigned',
  'team lead',
  'current user',
  'speaker',
  'speaker 1',
  'speaker 2',
  'speaker 3',
  'speaker 4',
]);

function normalize(val?: string): string {
  return (val || '').trim().toLowerCase();
}

function tokenize(val: string): string[] {
  return val
    .toLowerCase()
    .split(/[\s._\-@]+/)
    .filter((t) => t.length >= 2);
}

/**
 * Match an extracted action item assignee (name and/or email) against
 * Jira project users or Trello board members. Returns null if no match.
 */
export function matchCollaborator<T extends CollaboratorCandidate>(
  assigneeName: string | undefined,
  assigneeEmail: string | undefined,
  candidates: T[]
): T | null {
  const cleanName = normalize(assigneeName);
  const cleanEmail = normalize(assigneeEmail);

  if ((!cleanName || IGNORED_NAMES.has(cleanName)) && !cleanEmail) {
    return null;
  }

  // If assigneeName itself looks like an email, treat it as email too
  const targetEmail = cleanEmail || (cleanName.includes('@') ? cleanName : '');
  const nameTokens = cleanName ? tokenize(cleanName) : [];

  let bestCandidate: T | null = null;
  let bestScore = 0;

  for (const c of candidates) {
    const cEmail = normalize(c.email);
    const cName = normalize(c.name);
    const cUser = normalize(c.username);
    const cEmailLocal = cEmail ? cEmail.split('@')[0] : '';

    let score = 0;

    // 1. Exact email match
    if (targetEmail && cEmail && targetEmail === cEmail) {
      score = 100;
    }
    // 2. Exact full name or username match
    else if (cleanName && (cleanName === cName || cleanName === cUser)) {
      score = 90;
    }
    // 3. Token matches against name, username, or email local-part
    else if (nameTokens.length > 0) {
      const candidateTokens = new Set([
        ...tokenize(cName),
        ...tokenize(cUser),
        ...tokenize(cEmailLocal),
      ]);

      const allMatch = nameTokens.every(
        (nt) =>
          candidateTokens.has(nt) ||
          (nt.length >= 3 && (cEmailLocal.includes(nt) || cName.includes(nt) || cUser.includes(nt)))
      );

      if (allMatch) {
        score = 80;
      } else {
        const firstToken = nameTokens[0];
        if (
          firstToken.length >= 3 &&
          (candidateTokens.has(firstToken) ||
            cEmailLocal.startsWith(firstToken) ||
            cName.startsWith(firstToken))
        ) {
          score = 65;
        }
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestCandidate = c;
    }
  }

  return bestScore >= 65 ? bestCandidate : null;
}
