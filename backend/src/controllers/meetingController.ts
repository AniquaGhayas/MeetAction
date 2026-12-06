import { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../db';
import { processingQueue } from '../queues/processingQueue';
import { getAudioFileUrl, getPresignedS3Url } from '../services/storage';
import { parseDocumentText } from '../utils/documentParser';
import { AuthRequest } from '../middleware/auth';
import { Meeting, SourceType } from '../types';

export const meetingController = {
  // POST /api/meetings
  async createMeeting(req: AuthRequest, res: Response) {
    try {
      const title = req.body.title || 'Untitled Meeting';
      const destination = req.body.destination || 'jira';
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ error: 'Authentication required' });
      }
      const file = req.file;

      let sourceType: SourceType = 'text';
      let audioFileUrl: string | undefined = undefined;
      let rawTranscript = req.body.transcript || '';

      if (file) {
        const isAudio =
          file.mimetype.startsWith('audio/') ||
          file.mimetype.startsWith('video/') ||
          file.originalname.match(/\.(mp3|wav|m4a|webm|ogg|flac|aac)$/i);

        if (isAudio) {
          sourceType = 'audio';
          audioFileUrl = getAudioFileUrl(file.filename);
        } else {
          sourceType = 'file';
          rawTranscript = await parseDocumentText(file.path, file.originalname);
          if (!rawTranscript.trim()) {
            return res.status(400).json({
              error: 'No readable text could be extracted from the uploaded document.',
            });
          }
        }
      }

      const meetingId = uuidv4();
      const now = new Date().toISOString();

      const newMeeting: Meeting = {
        id: meetingId,
        userId,
        title: title.trim(),
        sourceType,
        rawTranscript,
        audioFileUrl,
        status: 'queued',
        destination,
        duration: sourceType === 'audio' ? 'Audio' : 'Document',
        createdAt: now,
        updatedAt: now,
        actionItemsCount: 0,
      };

      await db.saveMeeting(newMeeting);

      // Start asynchronous pipeline in background
      await processingQueue.enqueue({ meetingId });

      return res.status(201).json({
        success: true,
        meeting: newMeeting,
      });
    } catch (err: any) {
      console.error('Error creating meeting:', err);
      return res.status(500).json({ error: 'Failed to create meeting', details: err.message });
    }
  },

  // GET /api/meetings
  async getAllMeetings(req: AuthRequest, res: Response) {
    try {
      const userId = req.user?.id;
      const meetings = await db.getAllMeetings(userId);
      return res.json({ success: true, meetings });
    } catch (err: any) {
      return res.status(500).json({ error: 'Failed to fetch meetings', details: err.message });
    }
  },

  // GET /api/meetings/:id
  async getMeetingById(req: Request, res: Response) {
    try {
      const meetingId = String(req.params.id);
      const meeting = await db.getMeeting(meetingId);
      if (!meeting) {
        return res.status(404).json({ error: 'Meeting not found' });
      }

      const turns = await db.getTurnsByMeetingId(meetingId);
      const items = await db.getActionItemsByMeetingId(meetingId);
      const signedMeeting = meeting.audioFileUrl
        ? { ...meeting, audioFileUrl: getPresignedS3Url(meeting.audioFileUrl) }
        : meeting;

      return res.json({
        success: true,
        meeting: signedMeeting,
        turns,
        items,
      });
    } catch (err: any) {
      return res.status(500).json({ error: 'Failed to fetch meeting', details: err.message });
    }
  },

  // GET /api/meetings/:id/items
  async getMeetingItems(req: Request, res: Response) {
    try {
      const meetingId = String(req.params.id);
      const items = await db.getActionItemsByMeetingId(meetingId);
      return res.json({ success: true, items });
    } catch (err: any) {
      return res.status(500).json({ error: 'Failed to fetch items', details: err.message });
    }
  },

  // DELETE /api/meetings/:id (only deletes from app DB; never touches Jira/Trello)
  async deleteMeeting(req: Request, res: Response) {
    try {
      const meetingId = String(req.params.id);
      const deleted = await db.deleteMeeting(meetingId);
      if (!deleted) {
        return res.status(404).json({ error: 'Meeting not found' });
      }
      return res.json({ success: true, message: 'Meeting deleted from MeetAction' });
    } catch (err: any) {
      return res.status(500).json({ error: 'Failed to delete meeting', details: err.message });
    }
  },

  // PATCH /api/meetings/:id/turns/:turnId
  async updateTurnSpeaker(req: Request, res: Response) {
    try {
      const meetingId = String(req.params.id);
      const turnId = parseInt(String(req.params.turnId), 10);
      const speakerName = String(req.body?.speakerName || '').trim();

      if (!speakerName || Number.isNaN(turnId)) {
        return res.status(400).json({ error: 'Valid turnId and speakerName are required' });
      }

      const updated = await db.updateTurnSpeaker(meetingId, turnId, speakerName);
      if (!updated) {
        return res.status(404).json({ error: 'Transcript turn not found' });
      }
      return res.json({ success: true, turn: updated });
    } catch (err: any) {
      return res.status(500).json({ error: 'Failed to update turn speaker', details: err.message });
    }
  },

  // GET /api/stats
  async getStats(req: AuthRequest, res: Response) {
    try {
      const meetings = await db.getAllMeetings(req.user?.id);
      let totalItems = 0;
      let totalTickets = 0;

      meetings.forEach((m) => {
        totalItems += m.actionItemsCount || 0;
        if (m.tickets) {
          totalTickets += m.tickets.length;
        }
      });

      return res.json({
        success: true,
        stats: {
          totalMeetings: meetings.length,
          totalActionItems: totalItems,
          totalTicketsCreated: totalTickets,
        },
      });
    } catch (err: any) {
      return res.status(500).json({ error: 'Failed to fetch stats', details: err.message });
    }
  },
};
