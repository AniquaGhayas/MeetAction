import { v4 as uuidv4 } from 'uuid';
import { config } from '../config';
import { ActionItem, TranscriptTurn, DestinationInfo } from '../types';

export interface ExtractedItemPayload {
  description: string;
  assignee: string;
  due_date: string;
  source_snippet: string;
  confidence?: number;
}

export async function extractActionItems(
  rawTranscript: string,
  turns: TranscriptTurn[],
  meetingId: string,
  preferredDestination: string = 'jira'
): Promise<{ items: ActionItem[]; updatedTurns: TranscriptTurn[] }> {
  console.log(`[LLM Service] Extracting action items for meeting ${meetingId}...`);

  let extractedRaw: ExtractedItemPayload[] = [];

  // Format transcript with speaker context when turns are available
  const formattedTranscript =
    turns.length > 0
      ? turns.map((t) => `[${t.timestamp}] ${t.speaker.name}: ${t.text}`).join('\n')
      : rawTranscript;

  // Try calling OpenAI if API key exists
  if (config.openaiApiKey) {
    try {
      console.log('[LLM Service] Using OpenAI for thorough structured extraction...');
      const prompt = `You are an expert executive assistant and technical project manager.
Analyze the following meeting transcript carefully and extract EVERY SINGLE action item, task, commitment, follow-up, deliverable, investigation, or next step — do NOT skip minor tasks or merge separate tasks together.

Return ONLY a valid JSON object with an "items" array matching this exact schema:
{
  "items": [
    {
      "description": "Clear, specific imperative action item (e.g., Update staging Redis eviction policy before load testing)",
      "assignee": "Exact person/speaker name responsible. Rules: (1) If the speaker says 'I will / I'll / I can / Let me...', assign that speaker's name. (2) If someone delegates ('Sarah, please...', 'Alex should...'), assign that named person. (3) Only use 'Unassigned' if truly no person can be inferred.",
      "due_date": "Mentioned deadline (e.g., 'Thursday 2 PM', 'Friday EOD', 'Oct 24, 2024', or 'Next Sprint' if unspecified)",
      "source_snippet": "Exact quote from the transcript supporting this task",
      "confidence": 95
    }
  ]
}

Transcript:
${formattedTranscript.slice(0, 45000)}`;

      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.openaiApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.1,
          response_format: { type: 'json_object' },
        }),
      });

      if (res.ok) {
        const data: any = await res.json();
        const content = data.choices?.[0]?.message?.content || '{}';
        const parsed = JSON.parse(content);
        const list = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed.items)
            ? parsed.items
            : Array.isArray(parsed.action_items)
              ? parsed.action_items
              : parsed.description
                ? [parsed]
                : [];
        if (list.length > 0) {
          extractedRaw = list.filter((it: any) => it && typeof it.description === 'string' && it.description.trim().length > 0);
        }
      } else {
        const errText = await res.text().catch(() => '');
        console.warn(`[LLM Service] OpenAI returned ${res.status}: ${errText}`);
      }
    } catch (err) {
      console.warn('[LLM Service] OpenAI call error, using semantic rule extractor:', err);
    }
  }

  // If no LLM results, use enhanced semantic rule extractor
  if (extractedRaw.length === 0) {
    extractedRaw = runSemanticRuleExtraction(turns, rawTranscript);
  }

  // Map into typed ActionItem objects and link back to turns
  const updatedTurns = turns.map((t) => ({ ...t }));
  const items: ActionItem[] = extractedRaw.map((raw, idx) => {
    const itemId = `item-${uuidv4().slice(0, 8)}`;

    // Find matching turn to link quote, badge, and fallback speaker
    const snippetLower = (raw.source_snippet || '').toLowerCase().trim();
    const matchedTurn = updatedTurns.find(
      (t) =>
        snippetLower.length > 5 &&
        (t.text.toLowerCase().includes(snippetLower.slice(0, 24)) ||
          snippetLower.includes(t.text.toLowerCase().slice(0, 24)))
    );

    let assigneeName = (raw.assignee || '').trim();
    if (!assigneeName || assigneeName.toLowerCase() === 'unassigned') {
      assigneeName =
        matchedTurn && !/^Speaker \d+$/i.test(matchedTurn.speaker.name)
          ? matchedTurn.speaker.name
          : matchedTurn?.speaker.name || 'Unassigned';
    }

    const initials =
      assigneeName
        .split(' ')
        .filter(Boolean)
        .map((n) => n[0])
        .join('')
        .slice(0, 2)
        .toUpperCase() || 'UN';

    const colorClasses = [
      'bg-secondary text-on-secondary',
      'bg-primary text-on-primary',
      'bg-surface-container-highest text-on-surface',
      'bg-secondary-fixed text-on-secondary-fixed',
    ];

    const destInfo: DestinationInfo =
      preferredDestination === 'trello'
        ? {
            icon: 'view_kanban',
            label: 'Trello: Board / Doing',
            colorClass: 'bg-primary-container text-on-primary-fixed',
          }
        : {
            icon: idx % 2 === 0 ? 'bug_report' : 'task_alt',
            label: idx % 2 === 0 ? 'Jira: Backend / Bug' : 'Jira: Core / Task',
            colorClass:
              idx % 2 === 0
                ? 'bg-secondary-container text-on-secondary-fixed'
                : 'bg-surface-container-high text-on-surface',
          };

    if (matchedTurn && !matchedTurn.actionItem) {
      matchedTurn.actionItem = {
        number: idx + 1,
        confidence: raw.confidence || 95,
        quote: raw.source_snippet,
      };
    }

    const now = new Date().toISOString();

    return {
      id: itemId,
      meetingId,
      description: raw.description.trim(),
      assigneeRaw: assigneeName,
      assignee: {
        name: assigneeName,
        initials,
        colorClass: colorClasses[idx % colorClasses.length],
      },
      dueDate: raw.due_date || 'Next Sprint',
      sourceSnippet: raw.source_snippet,
      timestamp: matchedTurn ? matchedTurn.timestamp : `0${Math.min(idx + 1, 9)}:00`,
      status: 'pending',
      included: true,
      excluded: false,
      confidence: raw.confidence || 95,
      destination: destInfo,
      createdAt: now,
      updatedAt: now,
    };
  });

  return { items, updatedTurns };
}

function runSemanticRuleExtraction(turns: TranscriptTurn[], rawText: string): ExtractedItemPayload[] {
  const results: ExtractedItemPayload[] = [];

  const commitmentRegexes = [
    /(?:^|\b)(?:I will|I'll|I can|let me|we need to|we should|we must|need to|have to|must|should|going to)\s+([^.?!;\n]+)/i,
    /(?:^|\b)(?:can you|could you|please|make sure to|make sure you|ensure|verify|own|take care of|handle)\s+([^.?!;\n]+)/i,
    /(?:^|\b)(?:will|to)\s+(fix|update|create|build|deploy|review|send|share|schedule|prepare|test|investigate|check|document|refactor|migrate|configure|set up)\s+([^.?!;\n]+)/i,
    /(?:action item|todo|task|follow[- ]?up)[:\-\s]+([^.?!;\n]+)/i,
  ];

  const datePatterns = [
    /(?:by|before|on|until)\s+(Thursday(?:\s+(?:at\s+)?\d+\s*(?:PM|AM))?)/i,
    /(?:by|before|on|until)\s+(Wednesday(?:\s+(?:at\s+)?(?:noon|\d+\s*(?:PM|AM)?))?)/i,
    /(?:by|before|on|until)\s+(Friday(?:\s+(?:EOD|\d+\s*(?:PM|AM)?))?)/i,
    /(?:by|before|on|until)\s+(Monday|Tuesday|Saturday|Sunday)/i,
    /(?:by|before|on|until)\s+(tomorrow(?:\s+\d+\s*(?:AM|PM)?)?|today|EOD|end of (?:day|week))/i,
    /(?:by|before|on|until)\s+(next\s+(?:Monday|Tuesday|Wednesday|Thursday|Friday|week|sprint))/i,
  ];

  const speakerNames = Array.from(
    new Set(turns.map((t) => t.speaker.name).filter((n) => n && !/^Speaker \d+$/i.test(n)))
  );

  const units =
    turns.length > 0
      ? turns
      : rawText
          .split(/\n+/)
          .filter((l) => l.trim().length > 0)
          .map((l, idx) => ({
            id: idx + 1,
            meetingId: '',
            speaker: { name: 'Unassigned', initials: 'UN' },
            timestamp: '00:00',
            text: l,
          }));

  for (const turn of units) {
    // Split multi-sentence turns so multiple tasks in one turn are all captured
    const sentences = turn.text.split(/(?<=[.?!])\s+|;\s+/).filter((s) => s.trim().length > 8);

    for (const sentence of sentences) {
      let matchedText: string | null = null;
      for (const regex of commitmentRegexes) {
        const match = sentence.match(regex);
        if (match) {
          matchedText = (match[2] ? `${match[1]} ${match[2]}` : match[1]).trim();
          break;
        }
      }

      if (!matchedText || matchedText.length < 8) continue;

      let foundDate = 'Next Sprint';
      for (const datePat of datePatterns) {
        const dMatch = sentence.match(datePat);
        if (dMatch) {
          foundDate = dMatch[1].trim();
          break;
        }
      }

      let assignee = turn.speaker.name || 'Unassigned';
      // Check if another person is explicitly named in the sentence (e.g. "Sarah, can you..." or "Assign to Marcus")
      const namedMatch = sentence.match(/\b([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})?)\b(?:,?\s+(?:can you|could you|will|should|needs to|please)|(?:'s)?\s+(?:action|task))/);
      if (namedMatch && namedMatch[1] && !/^(I|We|They|The|This|That|Please|Next|Monday|Tuesday|Wednesday|Thursday|Friday)$/.test(namedMatch[1])) {
        assignee = namedMatch[1];
      } else if (speakerNames.length > 0) {
        const nameRegex = new RegExp(
          `\\b(${speakerNames.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`,
          'i'
        );
        const addressed = sentence.match(nameRegex);
        if (
          addressed &&
          /\b(can you|could you|please|make sure|assign|for)\b/i.test(sentence)
        ) {
          assignee = addressed[1];
        }
      }

      let desc = matchedText.charAt(0).toUpperCase() + matchedText.slice(1);
      if (desc.length > 110) desc = desc.slice(0, 110) + '...';

      const key = desc.slice(0, 28).toLowerCase();
      if (!results.some((r) => r.description.toLowerCase().slice(0, 28) === key)) {
        results.push({
          description: desc,
          assignee,
          due_date: foundDate,
          source_snippet: sentence.trim(),
          confidence: 90,
        });
      }
    }
  }

  if (results.length === 0 && rawText.trim().length > 0) {
    results.push({
      description: 'Review and confirm meeting follow-ups',
      assignee: turns[0]?.speaker.name || 'Unassigned',
      due_date: 'Unspecified',
      source_snippet: rawText.slice(0, 140),
      confidence: 80,
    });
  }

  return results;
}
