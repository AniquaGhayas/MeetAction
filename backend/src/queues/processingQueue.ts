import { Queue, Worker, Job } from 'bullmq';
import Redis from 'ioredis';
import { config } from '../config';
import { db } from '../db';
import { transcribeAudio } from '../services/speechToText';
import { extractActionItems } from '../services/llmExtraction';
import { getAudioFilePath, uploadToS3 } from '../services/storage';
import { TranscriptTurn } from '../types';

export interface ProcessingJob {
  meetingId: string;
}

const QUEUE_NAME = 'meetaction-processing';

function createRedisConnection(label: string): Redis {
  const isTls = config.redisUrl.startsWith('rediss://');
  const client = new Redis(config.redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    ...(isTls ? { tls: { rejectUnauthorized: false } } : {}),
  });

  client.on('connect', () => {
    console.log(`[Redis:${label}] Connected`);
  });
  client.on('error', (err) => {
    console.warn(`[Redis:${label}] Connection warning:`, err.message);
  });

  return client;
}

class ProcessingQueue {
  private bullQueue: Queue<ProcessingJob> | null = null;
  private bullWorker: Worker<ProcessingJob> | null = null;
  private queueConnection: Redis | null = null;
  private workerConnection: Redis | null = null;

  // In-memory fallback only when REDIS_URL is not configured
  private fallbackQueue: ProcessingJob[] = [];
  private isProcessingFallback = false;

  constructor() {
    if (config.redisUrl) {
      this.initBullMQ();
    } else {
      console.warn('[Queue] REDIS_URL not set; falling back to in-memory queue.');
    }
  }

  private initBullMQ(): void {
    try {
      this.queueConnection = createRedisConnection('Queue');
      this.workerConnection = createRedisConnection('Worker');

      this.bullQueue = new Queue<ProcessingJob>(QUEUE_NAME, {
        connection: this.queueConnection as any,
        defaultJobOptions: {
          attempts: 3,
          backoff: {
            type: 'exponential',
            delay: 2000,
          },
          removeOnComplete: 100,
          removeOnFail: 200,
        },
      });

      this.bullWorker = new Worker<ProcessingJob>(
        QUEUE_NAME,
        async (job: Job<ProcessingJob>) => {
          await this.runJob(job.data);
        },
        {
          connection: this.workerConnection as any,
          concurrency: 2,
        }
      );

      this.bullWorker.on('completed', (job) => {
        console.log(`[BullMQ] Job ${job.id} completed for meeting ${job.data.meetingId}`);
      });

      this.bullWorker.on('failed', async (job, err) => {
        console.error(`[BullMQ] Job ${job?.id} failed for meeting ${job?.data?.meetingId}:`, err.message);
        if (job?.data?.meetingId) {
          await db.updateMeeting(job.data.meetingId, { status: 'failed' }).catch(() => {});
        }
      });

      this.bullWorker.on('error', (err) => {
        console.warn('[BullMQ] Worker error:', err.message);
      });

      console.log(`[Queue] BullMQ persistent worker initialized on queue "${QUEUE_NAME}"`);
    } catch (err: any) {
      console.error('[Queue] Failed to initialize BullMQ, falling back to in-memory:', err.message);
      this.bullQueue = null;
      this.bullWorker = null;
    }
  }

  async enqueue(job: ProcessingJob): Promise<void> {
    if (this.bullQueue) {
      await this.bullQueue.add('process-meeting', job, {
        jobId: `meeting-${job.meetingId}-${Date.now()}`,
      });
      console.log(`[BullMQ] Enqueued persistent job for meeting: ${job.meetingId}`);
      return;
    }

    console.log(`[Queue] Enqueued in-memory job for meeting: ${job.meetingId}`);
    this.fallbackQueue.push(job);
    this.processFallbackNext();
  }

  async close(): Promise<void> {
    await this.bullWorker?.close();
    await this.bullQueue?.close();
    if (this.workerConnection) {
      await this.workerConnection.quit().catch(() => {});
    }
    if (this.queueConnection) {
      await this.queueConnection.quit().catch(() => {});
    }
  }

  private async processFallbackNext(): Promise<void> {
    if (this.isProcessingFallback || this.fallbackQueue.length === 0) {
      return;
    }

    this.isProcessingFallback = true;
    const job = this.fallbackQueue.shift()!;

    try {
      await this.runJob(job);
    } catch (err) {
      console.error(`[Queue] Failed processing job for meeting ${job.meetingId}:`, err);
      await db.updateMeeting(job.meetingId, { status: 'failed' }).catch(() => {});
    } finally {
      this.isProcessingFallback = false;
      if (this.fallbackQueue.length > 0) {
        setImmediate(() => this.processFallbackNext());
      }
    }
  }

  private async runJob(job: ProcessingJob): Promise<void> {
    const meeting = await db.getMeeting(job.meetingId);
    if (!meeting) {
      console.error(`[Queue] Meeting ${job.meetingId} not found in database.`);
      return;
    }

    console.log(`[Queue] Starting pipeline for meeting "${meeting.title}" (${meeting.sourceType})...`);

    let rawTranscript = meeting.rawTranscript || '';
    let turns = await db.getTurnsByMeetingId(meeting.id);

    // Phase 3: Audio handling
    if (meeting.sourceType === 'audio') {
      console.log(`[Queue] Phase 3: Processing audio file for meeting ${meeting.id}...`);
      await db.updateMeeting(meeting.id, { status: 'transcribing' });

      const audioFileName = meeting.audioFileUrl ? meeting.audioFileUrl.split('/').pop() || '' : '';
      const audioPath = getAudioFilePath(audioFileName);

      // Asynchronously backup audio to S3 if configured
      if (audioFileName) {
        uploadToS3(audioFileName)
          .then(async (s3Url) => {
            if (s3Url) {
              console.log(`[Queue] Audio successfully backed up to S3: ${s3Url}`);
              await db.updateMeeting(meeting.id, { audioFileUrl: s3Url });
            }
          })
          .catch((err) => console.warn('[Queue] S3 upload skipped/failed:', err.message));
      }

      const sttResult = await transcribeAudio(audioPath, meeting.id, {
        meetingTitle: meeting.title,
      });

      rawTranscript = sttResult.rawTranscript;
      turns = sttResult.turns;

      await db.updateMeeting(meeting.id, { rawTranscript });
      await db.saveTurns(meeting.id, turns);
    } else if (turns.length === 0 && rawTranscript) {
      turns = this.parseTextToTurns(rawTranscript, meeting.id);
      await db.saveTurns(meeting.id, turns);
    }

    // Phase 2: LLM Extraction
    console.log(`[Queue] Phase 2: Running LLM extraction on transcript...`);
    await db.updateMeeting(meeting.id, { status: 'extracting' });

    const extractionResult = await extractActionItems(
      rawTranscript,
      turns,
      meeting.id,
      meeting.destination || 'jira'
    );

    await db.saveActionItems(extractionResult.items);
    await db.saveTurns(meeting.id, extractionResult.updatedTurns);

    await db.updateMeeting(meeting.id, {
      status: 'ready_for_review',
      actionItemsCount: extractionResult.items.length,
    });

    console.log(
      `[Queue] Pipeline completed for meeting ${meeting.id}: generated ${extractionResult.items.length} action items. Status: ready_for_review.`
    );
  }

  private parseTextToTurns(text: string, meetingId: string): TranscriptTurn[] {
    const lines = text.split('\n').filter((l) => l.trim().length > 0);
    const turns: TranscriptTurn[] = [];
    const speakerColors = [
      'bg-secondary text-on-secondary',
      'bg-primary text-on-primary',
      'bg-surface-container-highest text-on-surface',
      'bg-secondary-fixed text-on-secondary-fixed',
    ];
    const speakerColorMap = new Map<string, string>();

    for (let i = 0; i < lines.length; i++) {
      let line = lines[i].trim();

      // Extract optional leading timestamp like [00:12], (01:23), 00:12:34 -
      let extractedTime: string | null = null;
      const timeMatch = line.match(/^[\[(]?(\d{1,2}:\d{2}(?::\d{2})?)[\])]?\s*[-–—:]?\s*(.+)$/);
      if (timeMatch) {
        extractedTime = timeMatch[1].slice(0, 5);
        line = timeMatch[2].trim();
      }

      // Match speaker prefixes: "Sarah Chen:", "Alex (PM):", "Dr. Patel - ..."
      const speakerMatch = line.match(/^([A-Za-z][A-Za-z0-9 .,'()-]{1,35}?)\s*:\s+(.+)$/);
      const speakerName = speakerMatch
        ? speakerMatch[1].replace(/\s*\([^)]*\)\s*$/, '').trim()
        : `Speaker ${(i % 3) + 1}`;
      const dialogue = speakerMatch ? speakerMatch[2].trim() : line;

      if (!speakerColorMap.has(speakerName)) {
        speakerColorMap.set(
          speakerName,
          speakerColors[speakerColorMap.size % speakerColors.length]
        );
      }

      const initials =
        speakerName
          .split(' ')
          .filter(Boolean)
          .map((p) => p[0])
          .join('')
          .slice(0, 2)
          .toUpperCase() || 'SP';
      const min = Math.floor(i * 1.5);
      const sec = Math.floor((i * 20) % 60);

      turns.push({
        id: i + 1,
        meetingId,
        speaker: {
          name: speakerName,
          initials,
          colorClass: speakerColorMap.get(speakerName),
        },
        timestamp: extractedTime || `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`,
        text: dialogue,
      });
    }

    return turns;
  }
}

export const processingQueue = new ProcessingQueue();
