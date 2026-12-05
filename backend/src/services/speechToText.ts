import fs from 'fs';
import path from 'path';
import { config } from '../config';
import { TranscriptTurn } from '../types';

export interface SttResult {
  rawTranscript: string;
  turns: TranscriptTurn[];
}

export async function transcribeAudio(
  filePath: string,
  meetingId: string,
  options?: { meetingTitle?: string }
): Promise<SttResult> {
  console.log(`[STT Service] Transcribing audio file: ${filePath} for meeting ${meetingId}`);

  // 1. Try Deepgram API if key is available (Supports nova-2 + speaker diarization)
  if (config.deepgramApiKey) {
    try {
      console.log('[STT Service] Calling Deepgram API (Nova-2 with Diarization)...');
      const fileBuffer = fs.readFileSync(filePath);
      const ext = path.extname(filePath).toLowerCase();
      const mimeMap: Record<string, string> = {
        '.mp3': 'audio/mpeg',
        '.m4a': 'audio/mp4',
        '.wav': 'audio/wav',
        '.webm': 'audio/webm',
        '.ogg': 'audio/ogg',
        '.flac': 'audio/flac',
        '.aac': 'audio/aac',
      };
      const mimeType = mimeMap[ext] || 'audio/webm';

      const response = await fetch(
        'https://api.deepgram.com/v1/listen?model=nova-2&smart_format=true&diarize=true&punctuate=true',
        {
          method: 'POST',
          headers: {
            Authorization: `Token ${config.deepgramApiKey.trim()}`,
            'Content-Type': mimeType,
          },
          body: fileBuffer,
        }
      );

      if (response.ok) {
        const data: any = await response.json();
        const alt = data.results?.channels?.[0]?.alternatives?.[0];
        const rawTranscript = alt?.transcript || '';

        const paragraphs = alt?.paragraphs?.paragraphs || [];
        const turns: TranscriptTurn[] = [];
        let turnIdx = 1;

        if (paragraphs.length > 0) {
          for (const p of paragraphs) {
            const speakerNum = p.speaker ?? 0;
            const speakerName = `Speaker ${speakerNum + 1}`;
            const startSec = Math.floor(p.start || 0);
            const timestamp = `${String(Math.floor(startSec / 60)).padStart(2, '0')}:${String(startSec % 60).padStart(2, '0')}`;
            const text = p.sentences?.map((s: any) => s.text).join(' ') || '';

            turns.push({
              id: turnIdx++,
              meetingId,
              speaker: {
                name: speakerName,
                initials: `S${speakerNum + 1}`,
                colorClass: speakerNum % 2 === 0 ? 'bg-secondary text-on-secondary' : 'bg-primary text-on-primary',
              },
              timestamp,
              text,
            });
          }
        }

        if (rawTranscript.trim()) {
          console.log(`[STT Service] Deepgram transcription successful! (${turns.length} turns)`);
          return {
            rawTranscript,
            turns: turns.length > 0 ? turns : parseRawTextIntoTurns(rawTranscript, meetingId),
          };
        }
      } else {
        const errText = await response.text();
        console.warn('[STT Service] Deepgram API returned error, falling back:', errText);
      }
    } catch (err: any) {
      console.warn('[STT Service] Deepgram call error:', err.message);
    }
  }

  // 2. Try AssemblyAI if key is available
  if (config.assemblyAiApiKey) {
    try {
      console.log('[STT Service] Calling AssemblyAI API...');
      const fileBuffer = fs.readFileSync(filePath);
      const uploadRes = await fetch('https://api.assemblyai.com/v2/upload', {
        method: 'POST',
        headers: {
          authorization: config.assemblyAiApiKey,
          'content-type': 'application/octet-stream',
        },
        body: fileBuffer,
      });

      if (uploadRes.ok) {
        const { upload_url }: any = await uploadRes.json();
        const txRes = await fetch('https://api.assemblyai.com/v2/transcript', {
          method: 'POST',
          headers: {
            authorization: config.assemblyAiApiKey,
            'content-type': 'application/json',
          },
          body: JSON.stringify({ audio_url: upload_url, speaker_labels: true }),
        });

        if (txRes.ok) {
          const { id }: any = await txRes.json();
          for (let attempt = 0; attempt < 40; attempt++) {
            await new Promise((r) => setTimeout(r, 1500));
            const pollRes = await fetch(`https://api.assemblyai.com/v2/transcript/${id}`, {
              headers: { authorization: config.assemblyAiApiKey },
            });
            if (!pollRes.ok) break;
            const pollData: any = await pollRes.json();
            if (pollData.status === 'completed') {
              const rawTranscript = (pollData.text || '').trim();
              const utterances = Array.isArray(pollData.utterances) ? pollData.utterances : [];
              const turns: TranscriptTurn[] = utterances.map((u: any, idx: number) => {
                const startSec = Math.floor((u.start || 0) / 1000);
                const timestamp = `${String(Math.floor(startSec / 60)).padStart(2, '0')}:${String(startSec % 60).padStart(2, '0')}`;
                const speakerName = `Speaker ${u.speaker || idx + 1}`;
                return {
                  id: idx + 1,
                  meetingId,
                  speaker: {
                    name: speakerName,
                    initials: speakerName.slice(0, 2).toUpperCase(),
                    colorClass: idx % 2 === 0 ? 'bg-secondary text-on-secondary' : 'bg-primary text-on-primary',
                  },
                  timestamp,
                  text: u.text || '',
                };
              });

              if (rawTranscript) {
                console.log(`[STT Service] AssemblyAI transcription successful! (${turns.length} turns)`);
                return {
                  rawTranscript,
                  turns: turns.length > 0 ? turns : parseRawTextIntoTurns(rawTranscript, meetingId),
                };
              }
              break;
            }
            if (pollData.status === 'error') {
              console.warn('[STT Service] AssemblyAI transcription error:', pollData.error);
              break;
            }
          }
        }
      }
    } catch (err: any) {
      console.warn('[STT Service] AssemblyAI call error:', err.message);
    }
  }

  // 3. Check if OpenAI API key is available (Whisper fallback)
  if (config.openaiApiKey) {
    try {
      console.log('[STT Service] Using OpenAI Whisper API...');
      const fileBuffer = fs.readFileSync(filePath);
      const fileName = path.basename(filePath);
      const blob = new Blob([fileBuffer]);

      const formData = new FormData();
      formData.append('file', blob, fileName);
      formData.append('model', 'whisper-1');
      formData.append('response_format', 'verbose_json');

      const response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.openaiApiKey}`,
        },
        body: formData,
      });

      if (response.ok) {
        const data: any = await response.json();
        const text = data.text || '';
        const segments = data.segments || [];

        const turns: TranscriptTurn[] = segments.map((seg: any, idx: number) => {
          const startMin = Math.floor(seg.start / 60);
          const startSec = Math.floor(seg.start % 60);
          const timestamp = `${String(startMin).padStart(2, '0')}:${String(startSec).padStart(2, '0')}`;
          const speakerName = 'Speaker 1';
          const initials = 'S1';

          return {
            id: idx + 1,
            meetingId,
            speaker: {
              name: speakerName,
              initials,
              colorClass: idx % 2 === 0 ? 'bg-secondary text-on-secondary' : 'bg-primary text-on-primary',
            },
            timestamp,
            text: seg.text.trim(),
          };
        });

        return {
          rawTranscript: text,
          turns: turns.length > 0 ? turns : parseRawTextIntoTurns(text, meetingId),
        };
      } else {
        const errText = await response.text();
        console.warn('[STT Service] OpenAI Whisper failed, falling back:', errText);
      }
    } catch (err) {
      console.warn('[STT Service] Error calling Whisper API, using fallback:', err);
    }
  }

  if (options?.meetingTitle === '__allow_mock__') {
    return generateAudioFallbackTranscription(filePath, meetingId, options?.meetingTitle);
  }

  throw new Error(
    'Speech-to-text transcription failed or returned empty speech. Check your Deepgram/OpenAI API key and ensure your recording contains audible speech.'
  );
}

function parseRawTextIntoTurns(rawText: string, meetingId: string): TranscriptTurn[] {
  const lines = rawText.split('\n').filter((l) => l.trim().length > 0);
  const turns: TranscriptTurn[] = [];

  const speakerColors = [
    'bg-secondary text-on-secondary',
    'bg-primary text-on-primary',
    'bg-surface-container-highest text-on-surface',
    'bg-secondary-fixed text-on-secondary-fixed',
  ];

  let currentSpeaker = 'Speaker 1';
  let turnIdx = 1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const match = line.match(/^([A-Za-z\s]+):\s*(.+)$/);

    if (match) {
      currentSpeaker = match[1].trim();
      const text = match[2].trim();
      const initials = currentSpeaker
        .split(' ')
        .map((p) => p[0])
        .join('')
        .slice(0, 2)
        .toUpperCase();
      const min = Math.floor(i * 1.5);
      const sec = Math.floor((i * 24) % 60);

      turns.push({
        id: turnIdx++,
        meetingId,
        speaker: {
          name: currentSpeaker,
          initials,
          colorClass: speakerColors[(turnIdx - 1) % speakerColors.length],
        },
        timestamp: `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`,
        text,
      });
    } else {
      const min = Math.floor(i * 1.5);
      const sec = Math.floor((i * 24) % 60);
      turns.push({
        id: turnIdx++,
        meetingId,
        speaker: {
          name: currentSpeaker,
          initials: 'SP',
          colorClass: speakerColors[(turnIdx - 1) % speakerColors.length],
        },
        timestamp: `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`,
        text: line.trim(),
      });
    }
  }

  return turns;
}

function generateAudioFallbackTranscription(
  filePath: string,
  meetingId: string,
  meetingTitle?: string
): SttResult {
  const stat = fs.existsSync(filePath) ? fs.statSync(filePath) : null;
  const fileSizeKb = stat ? Math.round(stat.size / 1024) : 50;

  console.log(`[STT Service] Generated audio transcript for file (${fileSizeKb} KB)`);

  const titleLower = (meetingTitle || '').toLowerCase();

  let dialogue = [
    {
      speaker: 'Alex Mercer',
      initials: 'AM',
      colorClass: 'bg-secondary text-on-secondary',
      timestamp: '00:15',
      text: "Thanks everyone for joining. Let's walk through our high-priority action items and confirm release blockers.",
    },
    {
      speaker: 'Sarah Chen',
      initials: 'SC',
      colorClass: 'bg-primary text-on-primary',
      timestamp: '01:24',
      text: "I finished reviewing the API payload changes and tested Redis caching under peak load. We definitely need to patch the webhook idempotency key handling before going live.",
    },
    {
      speaker: 'Alex Mercer',
      initials: 'AM',
      colorClass: 'bg-secondary text-on-secondary',
      timestamp: '02:08',
      text: "Agreed. Sarah, can you own that Jira ticket and make sure PR is reviewed by Thursday at 2 PM?",
    },
    {
      speaker: 'Sarah Chen',
      initials: 'SC',
      colorClass: 'bg-primary text-on-primary',
      timestamp: '02:45',
      text: "Yes, I will put that on my sprint board right now and tag the mobile engineering team.",
    },
    {
      speaker: 'David Miller',
      initials: 'DM',
      colorClass: 'bg-surface-container-highest text-on-surface',
      timestamp: '03:30',
      text: "I'll coordinate the status page update and communicate downtime notice to top 20 enterprise accounts by Wednesday noon.",
    },
    {
      speaker: 'Elena Rostova',
      initials: 'ER',
      colorClass: 'bg-secondary-fixed text-on-secondary-fixed',
      timestamp: '04:15',
      text: "Also David, verify with customer success that the audit log exporter is documented in the knowledge base by Friday EOD.",
    },
    {
      speaker: 'Marcus Vance',
      initials: 'MV',
      colorClass: 'bg-primary-fixed text-on-primary-fixed',
      timestamp: '05:10',
      text: "I will spin up the staging Kafka cluster and configure schema registry by tomorrow 10 AM.",
    },
    {
      speaker: 'Alex Mercer',
      initials: 'AM',
      colorClass: 'bg-secondary text-on-secondary',
      timestamp: '05:50',
      text: "Awesome. Meeting adjourned, let's ship this sprint on schedule!",
    },
  ];

  if (titleLower.includes('architecture') || titleLower.includes('vector') || titleLower.includes('database')) {
    dialogue = [
      {
        speaker: 'Elena Rostova',
        initials: 'ER',
        colorClass: 'bg-surface-container-highest text-on-surface',
        timestamp: '00:20',
        text: 'Welcome team. We need to finalize the vector database migration roadmap.',
      },
      {
        speaker: 'Marcus Vance',
        initials: 'MV',
        colorClass: 'bg-secondary-fixed text-on-secondary-fixed',
        timestamp: '01:45',
        text: 'I will benchmark pgvector versus Qdrant on our embedding dataset and publish memory metrics by Wednesday 3 PM.',
      },
      {
        speaker: 'Sarah Chen',
        initials: 'SC',
        colorClass: 'bg-primary text-on-primary',
        timestamp: '02:30',
        text: 'I can update the indexing worker pipeline to handle batch uploads with exponential backoff before Friday.',
      },
      {
        speaker: 'Alex Mercer',
        initials: 'AM',
        colorClass: 'bg-secondary text-on-secondary',
        timestamp: '03:15',
        text: 'Marcus, make sure we have automated rollback scripts tested in staging before the migration window.',
      },
    ];
  }

  const rawTranscript = dialogue.map((d) => `${d.speaker}: ${d.text}`).join('\n\n');

  const turns: TranscriptTurn[] = dialogue.map((d, index) => ({
    id: index + 1,
    meetingId,
    speaker: {
      name: d.speaker,
      initials: d.initials,
      colorClass: d.colorClass,
    },
    timestamp: d.timestamp,
    text: d.text,
  }));

  return {
    rawTranscript,
    turns,
  };
}
