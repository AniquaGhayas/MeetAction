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

const NON_PERSON_WORDS = new Set([
  'i', 'we', 'they', 'you', 'he', 'she', 'it', 'the', 'this', 'that', 'these', 'those',
  'please', 'next', 'today', 'tomorrow', 'tonight', 'monday', 'tuesday', 'wednesday',
  'thursday', 'friday', 'saturday', 'sunday', 'january', 'february', 'march', 'april',
  'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december',
  'jira', 'trello', 'sprint', 'backend', 'frontend', 'api', 'database', 'meeting',
  'team', 'everyone', 'someone', 'anyone', 'okay', 'ok', 'alright', 'yeah', 'yes',
  'no', 'so', 'well', 'also', 'then', 'first', 'second', 'action', 'item', 'task',
  'todo', 'follow', 'note', 'notes', 'summary', 'client', 'project', 'render', 'vercel',
]);

export async function extractActionItems(
  rawTranscript: string,
  turns: TranscriptTurn[],
  meetingId: string,
  preferredDestination: string = 'jira'
): Promise<{ items: ActionItem[]; updatedTurns: TranscriptTurn[] }> {
  console.log(`[LLM Service] Extracting action items for meeting ${meetingId}...`);

  let extractedRaw: ExtractedItemPayload[] = [];

  const formattedTranscript =
    turns.length > 0
      ? turns.map((t) => `[${t.timestamp}] ${t.speaker.name}: ${t.text}`).join('\n')
      : rawTranscript;

  const extractionPrompt = `You are a precise technical project manager.
Analyze the following meeting transcript (from spoken audio, video captions, a PDF/DOCX document, or notes) and extract ONLY genuine, actionable tasks, commitments, follow-ups, and deliverables that require work after the meeting.

STRICT FILTERING RULES:
- DO extract: clear future commitments ("I'll update...", "I will send..."), explicit delegations ("Marcus, can you test..."), required fixes/deliverables, and scheduled follow-up actions.
- DO NOT extract:
  1. Past completed work or status updates (e.g., "I already pushed that", "We fixed the bug yesterday").
  2. Greetings, small talk, or meeting-navigation phrases (e.g., "Thanks everyone", "Can you hear me?", "Let's move to the next slide").
  3. General opinions, facts, or problem descriptions without a commitment to act (e.g., "The dashboard looks clean", "Render sleeps after 15 minutes").
  4. Vague hypothetical ideas with no owner or decision ("Maybe someday we could rewrite it").
- Keep distinct tasks separate rather than merging unrelated tasks, and only include items with confidence >= 70.

Return ONLY a valid JSON object with an "items" array matching this exact schema:
{
  "items": [
    {
      "description": "Clear, concise imperative action item (e.g., Fix Trello board list selector)",
      "assignee": "Exact person/speaker name responsible. (1) If the speaker says 'I will / I'll / I can / Let me...', assign that speaker's name. (2) If someone delegates ('Sarah, please...'), assign that named person. (3) If a speaker introduced themselves ('This is Aniqua'), use their real name. (4) Only use 'Unassigned' if truly no person can be inferred.",
      "due_date": "Mentioned deadline (e.g., 'Thursday 2 PM', 'Friday EOD', 'Oct 24, 2024', or 'Next Sprint' if unspecified)",
      "source_snippet": "Exact quote from the transcript supporting this task",
      "confidence": 95
    }
  ]
}

Transcript:
${formattedTranscript.slice(0, 45000)}`;

  // 1. Try Google Gemini if API key exists (free tier, 1M context, native JSON schema)
  if (config.geminiApiKey) {
    const geminiModels = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.0-flash'];
    for (const model of geminiModels) {
      if (extractedRaw.length > 0) break;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          console.log(`[LLM Service] Calling Google Gemini (${model}, attempt ${attempt + 1}) for structured extraction...`);
          const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ parts: [{ text: extractionPrompt }] }],
                generationConfig: {
                  temperature: 0.1,
                  responseMimeType: 'application/json',
                  responseSchema: {
                    type: 'OBJECT',
                    properties: {
                      items: {
                        type: 'ARRAY',
                        items: {
                          type: 'OBJECT',
                          properties: {
                            description: { type: 'STRING' },
                            assignee: { type: 'STRING' },
                            due_date: { type: 'STRING' },
                            source_snippet: { type: 'STRING' },
                            confidence: { type: 'INTEGER' },
                          },
                          required: ['description', 'assignee', 'due_date', 'source_snippet'],
                        },
                      },
                    },
                    required: ['items'],
                  },
                },
              }),
            }
          );

          if (res.ok) {
            const data: any = await res.json();
            const content = data.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
            extractedRaw = parseLlmJson(content);
            if (extractedRaw.length > 0) {
              console.log(`[LLM Service] Gemini (${model}) extracted ${extractedRaw.length} action items.`);
            }
            break;
          } else {
            const errText = await res.text().catch(() => '');
            console.warn(`[LLM Service] Gemini (${model}) returned ${res.status}: ${errText}`);
            if (res.status === 503 && attempt === 0) {
              await new Promise((r) => setTimeout(r, 1200));
              continue;
            }
            break;
          }
        } catch (err) {
          console.warn(`[LLM Service] Gemini (${model}) call error:`, err);
          break;
        }
      }
    }
  }

  // 2. Try OpenAI if Gemini didn't produce results and OpenAI key exists
  if (extractedRaw.length === 0 && config.openaiApiKey) {
    try {
      console.log('[LLM Service] Calling OpenAI for structured extraction...');
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.openaiApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          messages: [{ role: 'user', content: extractionPrompt }],
          temperature: 0.1,
          response_format: { type: 'json_object' },
        }),
      });

      if (res.ok) {
        const data: any = await res.json();
        const content = data.choices?.[0]?.message?.content || '{}';
        extractedRaw = parseLlmJson(content);
      } else {
        const errText = await res.text().catch(() => '');
        console.warn(`[LLM Service] OpenAI returned ${res.status}: ${errText}`);
      }
    } catch (err) {
      console.warn('[LLM Service] OpenAI call error:', err);
    }
  }

  // 2. Try Anthropic Claude if OpenAI didn't produce results and Anthropic key exists
  if (extractedRaw.length === 0 && config.anthropicApiKey) {
    try {
      console.log('[LLM Service] Calling Anthropic Claude for structured extraction...');
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'x-api-key': config.anthropicApiKey,
          'anthropic-version': '2023-06-01',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          model: 'claude-3-5-haiku-latest',
          max_tokens: 4096,
          temperature: 0.1,
          messages: [{ role: 'user', content: extractionPrompt }],
        }),
      });

      if (res.ok) {
        const data: any = await res.json();
        const content = data.content?.[0]?.text || '{}';
        extractedRaw = parseLlmJson(content);
      } else {
        const errText = await res.text().catch(() => '');
        console.warn(`[LLM Service] Anthropic returned ${res.status}: ${errText}`);
      }
    } catch (err) {
      console.warn('[LLM Service] Anthropic call error:', err);
    }
  }

  // 3. Enhanced semantic rule extractor fallback (handles spoken audio, bullets, PDFs, and raw text)
  if (extractedRaw.length === 0) {
    console.log('[LLM Service] Running enhanced semantic rule extraction...');
    extractedRaw = runSemanticRuleExtraction(turns, rawTranscript);
  }

  // Map into typed ActionItem objects and link back to turns
  const updatedTurns = turns.map((t) => ({ ...t }));
  const items: ActionItem[] = extractedRaw.map((raw, idx) => {
    const itemId = `item-${uuidv4().slice(0, 8)}`;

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

function parseLlmJson(content: string): ExtractedItemPayload[] {
  try {
    const cleaned = content
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```$/i, '')
      .trim();
    const parsed = JSON.parse(cleaned);
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed.items)
        ? parsed.items
        : Array.isArray(parsed.action_items)
          ? parsed.action_items
          : parsed.description
            ? [parsed]
            : [];
    return list.filter(
      (it: any) =>
        it &&
        typeof it.description === 'string' &&
        it.description.trim().length > 0 &&
        (typeof it.confidence !== 'number' || it.confidence >= 70)
    );
  } catch {
    return [];
  }
}

function isValidPersonName(name: string): boolean {
  const clean = name.trim();
  if (clean.length < 2) return false;
  const firstWord = clean.split(/\s+/)[0].toLowerCase();
  return !NON_PERSON_WORDS.has(firstWord) && !NON_PERSON_WORDS.has(clean.toLowerCase());
}

function cleanTaskDescription(raw: string): string {
  let desc = raw
    .trim()
    .replace(/^[-*•\u2022\[\]\sxX0-9.)]+/, '')
    .replace(/^(?:um|uh|so|yeah|okay|ok|alright|basically|actually|also|then|and|please|to)\s+/i, '')
    .replace(/\s+(?:by|before|on|until)\s+(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|tomorrow|today|tonight|EOD|EOW|next\s+\w+|end\s+of\s+\w+).*$/i, '')
    .replace(/[,;:\s]+$/, '')
    .trim();

  if (!desc) return '';
  desc = desc.charAt(0).toUpperCase() + desc.slice(1);
  if (desc.length > 140) desc = desc.slice(0, 140) + '...';
  return desc;
}

export function runSemanticRuleExtraction(
  turns: TranscriptTurn[],
  rawText: string
): ExtractedItemPayload[] {
  const results: ExtractedItemPayload[] = [];

  // Infer real speaker names from self-introductions (e.g., "This is Aniqua" / "I'm Sarah")
  const speakerAliasMap = new Map<string, string>();
  for (const turn of turns) {
    const intro = turn.text.match(/\b(?:this is|i am|i'm|my name is)\s+([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})?)\b/);
    if (intro && isValidPersonName(intro[1]) && /^Speaker \d+$/i.test(turn.speaker.name)) {
      speakerAliasMap.set(turn.speaker.name, intro[1]);
    }
  }

  const resolvedSpeakerNames = Array.from(
    new Set(
      turns
        .map((t) => speakerAliasMap.get(t.speaker.name) || t.speaker.name)
        .filter((n) => n && !/^Speaker \d+$/i.test(n))
    )
  );

  const units =
    turns.length > 0
      ? turns
      : rawText
          .split(/\r?\n+/)
          .map((l) => l.trim())
          .filter((l) => l.length > 0)
          .map((l, idx) => {
            const spkMatch = l.match(/^([A-Za-z][A-Za-z0-9 .,'()-]{1,30}?)\s*:\s+(.+)$/);
            const candidateSpeaker = spkMatch ? spkMatch[1].trim() : '';
            const isSpeaker =
              spkMatch &&
              !/^(?:action item|todo|task|follow[- ]?up|deliverable|next step|note|notes|summary)$/i.test(
                candidateSpeaker
              );
            return {
              id: idx + 1,
              meetingId: '',
              speaker: {
                name: isSpeaker ? candidateSpeaker : 'Unassigned',
                initials: 'UN',
              },
              timestamp: '00:00',
              text: isSpeaker ? spkMatch![2].trim() : l,
            };
          });

  const actionVerbs =
    'fix|update|create|build|deploy|review|send|share|schedule|prepare|test|investigate|check|document|refactor|migrate|configure|set up|setup|write|draft|publish|verify|confirm|follow up|reach out|contact|coordinate|clean up|add|remove|implement|design|integrate|push|upload|record|analyze|finalize|complete|submit|assign|resolve|approve|sync|call|email|ping';

  const explicitMarkerRegex = /^(?:[-*•\u2022]|\[\s*\]|\d+[.)])?\s*(?:action item|todo|task|follow[- ]?up|deliverable|next step)\s*[:\-]\s*(.+)$/i;
  const bulletImperativeRegex = new RegExp(
    `^(?:[-*•\\u2022]|\\[\\s*\\]|\\d+[.)])\\s*((?:${actionVerbs})\\b.+)$`,
    'i'
  );
  const directCommitmentRegex = /(?:^|\b)(?:I will|I'll|I can|I'm going to|I am going to|let me|I'll make sure to|I will make sure to|we will|we'll|we need to|we should|we must|we have to|we're going to|let's|need to|have to|must|should|going to)\s+(.+)/i;
  const delegationRegex = /(?:^|\b)(?:can you|could you|would you|will you|please|make sure to|make sure you|ensure|verify|own|take care of|handle)\s+(.+)/i;
  const namedPersonTaskRegex = /\b([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})?)\b(?:,?\s+(?:can you|could you|would you|will|should|needs to|has to|must|is going to|please)\s+|:\s+)(.+)/;
  const imperativeClauseRegex = new RegExp(`^(?:${actionVerbs})\\b\\s+.{5,}`, 'i');

  const datePatterns = [
    /(?:by|before|on|until|due)\s+(Thursday(?:\s+(?:at\s+)?\d+\s*(?:PM|AM))?)/i,
    /(?:by|before|on|until|due)\s+(Wednesday(?:\s+(?:at\s+)?(?:noon|\d+\s*(?:PM|AM)?))?)/i,
    /(?:by|before|on|until|due)\s+(Friday(?:\s+(?:EOD|\d+\s*(?:PM|AM)?))?)/i,
    /(?:by|before|on|until|due)\s+(Monday|Tuesday|Saturday|Sunday)/i,
    /(?:by|before|on|until|due)\s+(tomorrow(?:\s+\d+\s*(?:AM|PM)?)?|today|tonight|EOD|EOW|end of (?:day|week|month))/i,
    /(?:by|before|on|until|due)\s+(next\s+(?:Monday|Tuesday|Wednesday|Thursday|Friday|week|sprint|month))/i,
    /(?:by|before|on|until|due)\s+((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2}(?:,?\s+\d{4})?)/i,
    /(?:by|before|on|until|due)\s+(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)/i,
  ];

  for (const turn of units) {
    // Split spoken run-on sentences and bulleted clauses
    const clauses = turn.text
      .split(/(?<=[.?!])\s+|;\s+|\s+(?=(?:and also|also|next,|and then)\s+)/i)
      .map((s) => s.trim())
      .filter((s) => s.length > 6);

    for (const clause of clauses) {
      // Skip non-actionable chatter, past-tense status updates, and meeting navigation phrases
      if (
        /\b(already|yesterday|last week|was fixed|was deployed|have already|can you hear|can you see my screen|move to the next|next slide|let's start|let's begin|let's wrap up|thank you|thanks everyone)\b/i.test(
          clause
        )
      ) {
        continue;
      }

      let matchedText: string | null = null;
      let explicitAssignee: string | null = null;
      let confidence = 88;

      const markerMatch = clause.match(explicitMarkerRegex);
      const bulletMatch = clause.match(bulletImperativeRegex);
      const namedMatch = clause.match(namedPersonTaskRegex);
      const commitMatch = clause.match(directCommitmentRegex);
      const delegMatch = clause.match(delegationRegex);

      if (markerMatch) {
        matchedText = markerMatch[1];
        confidence = 95;
      } else if (namedMatch && isValidPersonName(namedMatch[1])) {
        explicitAssignee = namedMatch[1].trim();
        matchedText = namedMatch[2];
        confidence = 92;
      } else if (commitMatch) {
        matchedText = commitMatch[1];
        confidence = 90;
      } else if (delegMatch) {
        matchedText = delegMatch[1];
        confidence = 89;
      } else if (bulletMatch) {
        matchedText = bulletMatch[1];
        confidence = 88;
      } else if (imperativeClauseRegex.test(clause)) {
        matchedText = clause;
        confidence = 84;
      }

      if (!matchedText) continue;

      const desc = cleanTaskDescription(matchedText);
      if (desc.length < 8) continue;

      // Extract due date if mentioned
      let foundDate = 'Next Sprint';
      for (const datePat of datePatterns) {
        const dMatch = clause.match(datePat);
        if (dMatch) {
          foundDate = dMatch[1].trim();
          break;
        }
      }

      // Resolve assignee: explicit name -> "Owner: Name" -> spoken name in clause -> turn speaker
      let assignee = explicitAssignee || speakerAliasMap.get(turn.speaker.name) || turn.speaker.name || 'Unassigned';

      const ownerTag = clause.match(/(?:assignee|owner|assigned to)\s*[:\-]?\s*([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})?)/i);
      if (ownerTag && isValidPersonName(ownerTag[1])) {
        assignee = ownerTag[1].trim();
      } else if (!explicitAssignee && resolvedSpeakerNames.length > 0) {
        const nameRegex = new RegExp(
          `\\b(${resolvedSpeakerNames.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`,
          'i'
        );
        const addressed = clause.match(nameRegex);
        if (addressed && /\b(can you|could you|please|make sure|assign|for)\b/i.test(clause)) {
          assignee = addressed[1];
        }
      }

      const key = desc.slice(0, 32).toLowerCase();
      if (!results.some((r) => r.description.toLowerCase().slice(0, 32) === key)) {
        results.push({
          description: desc,
          assignee,
          due_date: foundDate,
          source_snippet: clause,
          confidence,
        });
      }
    }
  }

  if (results.length === 0 && rawText.trim().length > 0) {
    results.push({
      description: 'Review and confirm meeting follow-ups',
      assignee: speakerAliasMap.get(turns[0]?.speaker.name || '') || turns[0]?.speaker.name || 'Unassigned',
      due_date: 'Unspecified',
      source_snippet: rawText.slice(0, 140),
      confidence: 80,
    });
  }

  return results;
}
