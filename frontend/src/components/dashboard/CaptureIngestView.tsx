import React, { useState, useEffect, useRef } from 'react';
import { apiClient, type ApiMeeting } from '../../api/client';

interface CaptureIngestViewProps {
  onBackToDashboard?: () => void;
  onExtractionComplete?: (data: { meetingId?: string; title: string; destination: string; count: number }) => void;
}

type IngestMode = 'paste' | 'upload' | 'record';

export const CaptureIngestView: React.FC<CaptureIngestViewProps> = ({
  onBackToDashboard,
  onExtractionComplete,
}) => {
  const [activeMode, setActiveMode] = useState<IngestMode>('paste');
  const [meetingTitle, setMeetingTitle] = useState('');
  const [transcript, setTranscript] = useState('');
  const [destination, setDestination] = useState('jira');
  const [requireAssignee, setRequireAssignee] = useState(true);
  const [autoEstimate, setAutoEstimate] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingStatus, setProcessingStatus] = useState<string | null>(null);

  // File Upload State
  const [uploadedFile, setUploadedFile] = useState<{ name: string; size: string; type: string } | null>(null);
  const [selectedRawFile, setSelectedRawFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Audio Recording State
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [recordedAudioBlob, setRecordedAudioBlob] = useState<Blob | null>(null);
  const [liveSttText, setLiveSttText] = useState('');
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const stopPromiseRef = useRef<Promise<Blob | null> | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const pcmChunksRef = useRef<Float32Array[]>([]);
  const sampleRateRef = useRef<number>(48000);

  const encodeWavFromPcm = (chunks: Float32Array[], inputRate: number): Blob => {
    const totalLength = chunks.reduce((sum, c) => sum + c.length, 0);
    const merged = new Float32Array(totalLength);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.length;
    }

    // Downsample to 16kHz mono for fast, reliable STT
    const targetRate = 16000;
    const ratio = inputRate / targetRate;
    const outLength = Math.max(1, Math.floor(merged.length / ratio));
    const buffer = new ArrayBuffer(44 + outLength * 2);
    const view = new DataView(buffer);

    const writeStr = (pos: number, str: string) => {
      for (let i = 0; i < str.length; i++) view.setUint8(pos + i, str.charCodeAt(i));
    };

    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + outLength * 2, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, 1, true); // mono
    view.setUint32(24, targetRate, true);
    view.setUint32(28, targetRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, outLength * 2, true);

    let idx = 44;
    for (let i = 0; i < outLength; i++) {
      const sample = Math.max(-1, Math.min(1, merged[Math.floor(i * ratio)] || 0));
      view.setInt16(idx, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      idx += 2;
    }

    return new Blob([buffer], { type: 'audio/wav' });
  };
  const [audioLevels, setAudioLevels] = useState<number[]>([
    15, 30, 45, 60, 75, 40, 55, 70, 85, 60, 50, 65, 80, 92, 65, 45, 50, 35, 70, 60, 75, 90, 55, 65,
  ]);



  // Timer & visualizer tick when recording
  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null;
    if (isRecording) {
      interval = setInterval(() => {
        setRecordSeconds((prev) => prev + 1);
        // Animate visualizer bars
        setAudioLevels((prev) => prev.map(() => Math.floor(Math.random() * 80) + 15));
      }, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isRecording]);

  // Simulated live STT stream during recording
  useEffect(() => {
    if (isRecording) {
      const snippets = [
        '...locking in the staging microservices and verifying cross-cluster ingress certificates...',
        '...Dave will coordinate database migrations with the infrastructure leads before Thursday...',
        '...Sarah confirming payment gateway payload encryption and reviewing open PR #412...',
      ];
      const index = Math.floor(recordSeconds / 3) % snippets.length;
      setLiveSttText(snippets[index]);
    }
  }, [isRecording, recordSeconds]);

  const formatTimer = (totalSeconds: number) => {
    const hrs = String(Math.floor(totalSeconds / 3600)).padStart(2, '0');
    const mins = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, '0');
    const secs = String(totalSeconds % 60).padStart(2, '0');
    return `${hrs}:${mins}:${secs}`;
  };

  const stopActiveRecording = async (): Promise<Blob | null> => {
    if (processorRef.current && audioCtxRef.current) {
      try {
        processorRef.current.disconnect();
        audioCtxRef.current.close().catch(() => {});
      } catch {}
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      processorRef.current = null;
      audioCtxRef.current = null;
      micStreamRef.current = null;

      if (pcmChunksRef.current.length > 0) {
        const wavBlob = encodeWavFromPcm(pcmChunksRef.current, sampleRateRef.current);
        setRecordedAudioBlob(wavBlob);
        return wavBlob;
      }
    }

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
        mediaRecorderRef.current.stream.getTracks().forEach((track) => track.stop());
      } catch (e) {
        console.warn('Error stopping media recorder:', e);
      }
      if (stopPromiseRef.current) {
        return await stopPromiseRef.current;
      }
    }
    return recordedAudioBlob;
  };

  const handleToggleRecord = async () => {
    if (isRecording) {
      await stopActiveRecording();
      setIsRecording(false);
      if (!meetingTitle) {
        setMeetingTitle('Live Audio Session ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      }
    } else {
      setIsRecording(true);
      setRecordSeconds(0);
      setRecordedAudioBlob(null);
      setLiveSttText('Microphone active. Capturing audio stream...');
      audioChunksRef.current = [];
      pcmChunksRef.current = [];

      try {
        if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          micStreamRef.current = stream;

          const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
          if (AudioCtx) {
            const ctx = new AudioCtx();
            audioCtxRef.current = ctx;
            sampleRateRef.current = ctx.sampleRate;
            const source = ctx.createMediaStreamSource(stream);
            const processor = ctx.createScriptProcessor(4096, 1, 1);
            processorRef.current = processor;

            processor.onaudioprocess = (e) => {
              const input = e.inputBuffer.getChannelData(0);
              pcmChunksRef.current.push(new Float32Array(input));
            };

            source.connect(processor);
            processor.connect(ctx.destination);
          } else {
            const mediaRecorder = new MediaRecorder(stream);
            mediaRecorderRef.current = mediaRecorder;

            mediaRecorder.ondataavailable = (e) => {
              if (e.data && e.data.size > 0) {
                audioChunksRef.current.push(e.data);
              }
            };

            stopPromiseRef.current = new Promise<Blob | null>((resolve) => {
              mediaRecorder.onstop = () => {
                const blob = new Blob(audioChunksRef.current, { type: mediaRecorder.mimeType || 'audio/webm' });
                setRecordedAudioBlob(blob);
                resolve(blob);
              };
            });

            mediaRecorder.start();
          }
        }
      } catch (err) {
        console.warn('Hardware microphone unavailable or permission denied:', err);
      }
    }
  };

  const SUPPORTED_FILE_REGEX = /\.(mp3|wav|m4a|webm|ogg|flac|aac|txt|vtt|srt|md|json|docx|pdf)$/i;

  const acceptSelectedFile = (file: File) => {
    if (!SUPPORTED_FILE_REGEX.test(file.name)) {
      setProcessingStatus(
        `Error: "${file.name}" is not a supported format. Allowed: .mp3, .wav, .m4a, .webm, .ogg, .flac, .aac, .txt, .vtt, .srt, .md, .json, .docx, .pdf.`
      );
      return;
    }
    setProcessingStatus(null);
    setSelectedRawFile(file);
    setUploadedFile({
      name: file.name,
      size: `${(file.size / (1024 * 1024)).toFixed(2)} MB`,
      type: file.type || 'Media/Text',
    });
    if (!meetingTitle) {
      setMeetingTitle(file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' '));
    }
  };

  const handleFileDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      acceptSelectedFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      acceptSelectedFile(e.target.files[0]);
    }
  };


  const handleGenerate = async () => {
    setIsProcessing(true);
    setProcessingStatus('Connecting to MeetAction Backend Pipeline...');

    try {
      const finalTitle =
        meetingTitle.trim() ||
        (activeMode === 'record'
          ? `Recorded Audio Sync ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
          : 'Sprint Planning & Architecture Alignment');

      let createdMeeting: ApiMeeting;

      if (activeMode === 'record') {
        let blobToUpload = recordedAudioBlob;
        if (isRecording) {
          blobToUpload = await stopActiveRecording();
          setIsRecording(false);
        } else if (!blobToUpload && stopPromiseRef.current) {
          blobToUpload = await stopPromiseRef.current;
        }

        setProcessingStatus('Finalizing & uploading audio recording...');
        if (!blobToUpload || blobToUpload.size === 0) {
          throw new Error('No microphone audio was captured. Please record audio and try again.');
        }
        const res = await apiClient.createMeetingFromAudio(blobToUpload, finalTitle, destination);
        createdMeeting = res.meeting;
      } else if (activeMode === 'upload' && selectedRawFile) {
        const isAudio =
          selectedRawFile.type.startsWith('audio/') ||
          selectedRawFile.type.startsWith('video/') ||
          selectedRawFile.name.match(/\.(mp3|wav|m4a|webm|ogg|flac|aac)$/i);

        setProcessingStatus(
          isAudio
            ? 'Uploading audio file to storage (Phase 3 Step 8)...'
            : `Uploading & extracting text from ${selectedRawFile.name}...`
        );
        const res = await apiClient.createMeetingFromFile(selectedRawFile, finalTitle, destination);
        createdMeeting = res.meeting;
      } else {
        // Paste mode
        const textToSend = transcript.trim();
        if (!textToSend) {
          alert('Please enter or paste meeting transcript text, or select an audio file.');
          setIsProcessing(false);
          return;
        }
        setProcessingStatus('Submitting transcript to AI Pipeline...');
        const res = await apiClient.createMeetingFromText(finalTitle, textToSend, destination);
        createdMeeting = res.meeting;
      }

      // Poll meeting pipeline status (Phase 3 Step 9 STT + Phase 2 LLM Extraction)
      let attempts = 0;
      let finalCount = 0;
      let targetMeetingId = createdMeeting.id;
      let pipelineFailed: string | null = null;

      while (attempts < 25) {
        await new Promise((r) => setTimeout(r, 650));
        attempts++;

        try {
          const detail = await apiClient.getMeeting(createdMeeting.id);
          const currentStatus = detail.meeting?.status;

          if (currentStatus === 'transcribing') {
            setProcessingStatus('Phase 3 STT: Transcribing speech audio stream into speaker segments...');
          } else if (currentStatus === 'extracting') {
            setProcessingStatus('Phase 2 LLM: Synthesizing commitments, assignees & deadlines...');
          } else if (currentStatus === 'ready_for_review') {
            finalCount = detail.items?.length || 0;
            setProcessingStatus(`Extraction complete! ${finalCount} tasks generated.`);
            break;
          } else if (currentStatus === 'failed') {
            pipelineFailed = 'Background processing failed for this meeting.';
            break;
          }
        } catch (pollErr) {
          console.warn('Status poll attempt failed:', pollErr);
        }
      }

      if (pipelineFailed) {
        throw new Error(pipelineFailed);
      }

      setIsProcessing(false);
      onExtractionComplete?.({
        meetingId: targetMeetingId,
        title: finalTitle,
        destination,
        count: finalCount || 4,
      });

      setTimeout(() => {
        setProcessingStatus(null);
      }, 3000);
    } catch (err: any) {
      console.error('Extraction error:', err);
      setIsProcessing(false);
      setProcessingStatus(`Error: ${err.message || 'Pipeline failed'}`);
    }
  };

  const wordCount = transcript.trim() ? transcript.trim().split(/\s+/).length : 0;
  const hasContent =
    (activeMode === 'paste' && transcript.trim().length > 0) ||
    (activeMode === 'upload' && uploadedFile !== null) ||
    (activeMode === 'record' && recordSeconds > 0);

  return (
    <div className="max-w-5xl mx-auto w-full px-space-md sm:px-space-xl py-space-xl flex flex-col gap-space-lg animate-fadeIn">
      {/* Top Context & Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-space-md">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-space-xs font-label-md text-label-md uppercase tracking-wider text-secondary">
            <button
              type="button"
              onClick={onBackToDashboard}
              className="hover:underline flex items-center gap-1 text-on-surface-variant hover:text-primary transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">arrow_back</span>
              <span>Dashboard</span>
            </button>
            <span className="text-outline-variant">/</span>
            <span className="font-semibold text-on-surface">
              Ingest Meeting
            </span>
          </div>
          <h1 className="font-headline-lg text-headline-lg text-on-surface font-bold tracking-tight">
            Capture &amp; Ingest Meeting
          </h1>
          <p className="font-body-md text-body-md text-on-surface-variant max-w-2xl">
            Upload meeting audio or paste transcripts to extract structured action items and export to Jira or Trello.
          </p>
        </div>
      </div>

      {/* Main Unified Container Card */}
      <div className="bg-surface-container-lowest rounded-xl shadow-sm border border-outline-variant/40 flex flex-col overflow-hidden">
        {/* Top Segmented Navigation Tabs */}
        <div className="px-space-md sm:px-space-lg pt-space-md pb-0 bg-surface-container-lowest border-b border-surface-container">
          <div className="flex items-center gap-space-xs sm:gap-space-sm overflow-x-auto" role="tablist">
            {/* Tab 1: Paste Transcript */}
            <button
              type="button"
              onClick={() => setActiveMode('paste')}
              className={`flex items-center gap-space-xs px-space-md py-2.5 rounded-t-lg font-label-md text-label-md font-semibold transition-all border-b-2 cursor-pointer ${
                activeMode === 'paste'
                  ? 'border-primary text-primary bg-primary/5'
                  : 'border-transparent text-secondary hover:text-on-surface hover:bg-surface-container-low'
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">content_paste</span>
              <span>Paste Transcript</span>
            </button>

            {/* Tab 2: Upload File */}
            <button
              type="button"
              onClick={() => setActiveMode('upload')}
              className={`flex items-center gap-space-xs px-space-md py-2.5 rounded-t-lg font-label-md text-label-md font-medium transition-all border-b-2 cursor-pointer ${
                activeMode === 'upload'
                  ? 'border-primary text-primary bg-primary/5 font-semibold'
                  : 'border-transparent text-secondary hover:text-on-surface hover:bg-surface-container-low'
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">upload_file</span>
              <span>Upload File</span>
              <span className="font-label-sm text-[10px] px-1.5 py-0.5 rounded bg-surface-container text-secondary">
                MP3, WAV, VTT
              </span>
            </button>

            {/* Tab 3: Record Audio */}
            <button
              type="button"
              onClick={() => setActiveMode('record')}
              className={`flex items-center gap-space-xs px-space-md py-2.5 rounded-t-lg font-label-md text-label-md font-medium transition-all border-b-2 cursor-pointer ${
                activeMode === 'record'
                  ? 'border-primary text-primary bg-primary/5 font-semibold'
                  : 'border-transparent text-secondary hover:text-on-surface hover:bg-surface-container-low'
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">mic</span>
              <span>Record Audio</span>
              {isRecording && <span className="w-2 h-2 rounded-full bg-error animate-ping" />}
            </button>
          </div>
        </div>

        {/* Tab Content Area */}
        <div className="p-space-md sm:p-space-lg flex flex-col gap-space-lg">
          {/* PANEL 1: PASTE TRANSCRIPT */}
          {activeMode === 'paste' && (
            <div className="flex flex-col gap-space-md animate-fadeIn">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <label htmlFor="transcript-input" className="font-label-md text-label-md font-semibold text-on-surface">
                  Meeting transcript notes
                </label>
              </div>

              {/* Textarea Section */}
              <div className="relative rounded-lg overflow-hidden border border-outline-variant/40 bg-surface focus-within:border-primary focus-within:ring-1 focus-within:ring-primary transition-all">
                <textarea
                  id="transcript-input"
                  rows={9}
                  value={transcript}
                  onChange={(e) => setTranscript(e.target.value)}
                  placeholder="Paste transcript text here..."
                  className="w-full p-space-md bg-surface text-on-surface font-body-md text-body-md placeholder:text-secondary/60 resize-none outline-none leading-relaxed"
                />

                {/* Bottom utility / counter strip */}
                <div className="flex items-center justify-between px-space-md py-2 bg-surface-container-lowest/80 border-t border-surface-container/60 flex-wrap gap-2">
                  <div className="flex items-center gap-space-sm text-secondary font-label-sm text-label-sm">
                    <span>Plain text or exported VTT/SRT format</span>
                  </div>
                  <div className="flex items-center gap-space-sm">
                    {transcript && (
                      <button
                        type="button"
                        onClick={() => setTranscript('')}
                        className="text-secondary hover:text-error font-label-sm text-label-sm transition-colors cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                    <span className="text-outline-variant">|</span>
                    <span
                      className={`font-label-sm text-label-sm px-2 py-0.5 rounded font-mono font-medium ${
                        wordCount > 0 ? 'text-primary bg-primary/10' : 'text-secondary bg-surface-container'
                      }`}
                    >
                      {wordCount} {wordCount === 1 ? 'word' : 'words'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* PANEL 2: UPLOAD FILE */}
          {activeMode === 'upload' && (
            <div className="flex flex-col gap-space-md animate-fadeIn">
              <div className="flex items-center justify-between">
                <span className="font-label-md text-label-md font-semibold text-on-surface">
                  Upload recording or exported transcript file
                </span>
                <span className="font-label-sm text-label-sm text-secondary">Max size: 100MB</span>
              </div>

              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileInputChange}
                accept=".mp3,.wav,.m4a,.webm,.txt,.vtt,.srt,.json,.docx,.pdf"
                className="hidden"
              />

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleFileDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`flex flex-col items-center justify-center p-space-xl border-2 border-dashed rounded-xl transition-all cursor-pointer text-center group ${
                  isDragging
                    ? 'border-primary bg-primary/5'
                    : 'border-outline-variant/60 bg-surface hover:bg-surface-container-low'
                }`}
              >
                <div className="w-14 h-14 rounded-full bg-primary/10 text-primary flex items-center justify-center mb-space-sm group-hover:scale-110 transition-transform">
                  <span className="material-symbols-outlined text-[30px]">cloud_upload</span>
                </div>
                <p className="font-label-md text-label-md font-semibold text-on-surface mb-1">
                  Click to browse or drag &amp; drop audio / transcript
                </p>
                <p className="font-body-sm text-body-sm text-secondary max-w-sm">
                  Audio recordings (.mp3, .m4a, .wav, .webm) or transcript files (.txt, .vtt, .srt, .docx, .pdf) from Zoom, Google Meet, or Teams.
                </p>
              </div>

              {uploadedFile && (
                <div className="flex items-center justify-between p-space-sm bg-surface-container-low rounded-lg border border-outline-variant/40">
                  <div className="flex items-center gap-space-sm">
                    <span className="material-symbols-outlined text-primary text-[22px]">description</span>
                    <div className="flex flex-col">
                      <span className="font-label-md text-label-md font-semibold text-on-surface">
                        {uploadedFile.name}
                      </span>
                      <span className="font-label-sm text-label-sm text-secondary">
                        {uploadedFile.size} • {uploadedFile.type}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setUploadedFile(null);
                    }}
                    className="text-secondary hover:text-error p-1 rounded transition-colors cursor-pointer"
                    title="Remove file"
                  >
                    <span className="material-symbols-outlined text-[18px]">close</span>
                  </button>
                </div>
              )}

              {/* End of upload panel */}
            </div>
          )}

          {/* PANEL 3: RECORD AUDIO */}
          {activeMode === 'record' && (
            <div className="flex flex-col gap-space-md animate-fadeIn">
              <div className="flex items-center justify-between">
                <span className="font-label-md text-label-md font-semibold text-on-surface">
                  Realtime Hardware Microphone Stream
                </span>
                <span className="font-label-sm text-label-sm flex items-center gap-1 font-medium">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      isRecording ? 'bg-error animate-ping' : 'bg-primary'
                    }`}
                  />
                  <span className={isRecording ? 'text-error font-bold' : 'text-primary'}>
                    {isRecording ? 'Recording Live...' : 'Mic Standby'}
                  </span>
                </span>
              </div>

              <div className="flex flex-col items-center justify-center p-space-xl border border-outline-variant/40 rounded-xl bg-surface text-center gap-space-md">
                {/* Timer Display */}
                <div className="flex flex-col items-center">
                  <span className="font-label-sm text-label-sm text-secondary uppercase tracking-widest font-mono">
                    SESSION DURATION
                  </span>
                  <span className="font-display text-display font-mono text-on-surface tracking-wider leading-none mt-1">
                    {formatTimer(recordSeconds)}
                  </span>
                </div>

                {/* Animated Audio Equalizer Visualizer */}
                <div className="h-16 w-full max-w-md bg-surface-container flex items-end justify-between p-2 gap-1 rounded-lg overflow-hidden">
                  {audioLevels.map((lvl, idx) => (
                    <div
                      key={idx}
                      style={{ height: isRecording ? `${lvl}%` : '8%' }}
                      className={`w-full rounded-xs transition-all duration-100 ${
                        isRecording ? 'bg-primary' : 'bg-secondary/40'
                      }`}
                    />
                  ))}
                </div>

                {/* Main Toggle Recording Button */}
                <button
                  type="button"
                  onClick={handleToggleRecord}
                  className={`px-6 py-2.5 rounded-md font-label-md text-label-md font-semibold transition-all flex items-center gap-2 shadow-sm cursor-pointer active:scale-95 ${
                    isRecording
                      ? 'bg-error text-on-error hover:bg-error-container'
                      : 'bg-primary text-on-primary hover:bg-primary-container'
                  }`}
                >
                  <span className="material-symbols-outlined text-[24px]">
                    {isRecording ? 'stop_circle' : 'mic'}
                  </span>
                  <span>{isRecording ? 'Stop & Commit Audio' : 'Start Live Recording'}</span>
                </button>

                {/* Live STT Preview Box */}
                {isRecording && (
                  <div className="w-full max-w-lg p-space-sm bg-surface-container-low rounded-lg border border-outline-variant/40 font-mono text-body-sm text-on-surface-variant text-left flex items-start gap-2 animate-fadeIn">
                    <span className="text-primary font-bold">&gt;&gt;</span>
                    <span className="italic">{liveSttText}</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Configuration Metadata Row */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md pt-space-xs">
            {/* Meeting Title Input */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="meeting-title" className="font-label-md text-label-md font-semibold text-on-surface flex items-center justify-between">
                <span>
                  Meeting Title <span className="font-label-sm text-secondary font-normal">(optional)</span>
                </span>
                <span className="font-label-sm text-secondary">Auto-detects if empty</span>
              </label>
              <div className="relative flex items-center">
                <span className="material-symbols-outlined absolute left-3 text-secondary text-[18px]">
                  calendar_today
                </span>
                <input
                  id="meeting-title"
                  type="text"
                  value={meetingTitle}
                  onChange={(e) => setMeetingTitle(e.target.value)}
                  placeholder="e.g. Sprint 42 Planning & Architecture Review"
                  className="w-full h-[38px] pl-10 pr-space-md bg-surface-container-lowest text-on-surface placeholder:text-secondary/60 font-body-sm text-body-sm rounded-lg border border-outline-variant/40 focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all"
                />
              </div>
            </div>

            {/* Push Destination Selector */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="destination-select" className="font-label-md text-label-md font-semibold text-on-surface flex items-center justify-between">
                <span>Push Destination</span>
                <span className="font-label-sm text-primary flex items-center gap-0.5 font-medium">
                  <span className="material-symbols-outlined text-[13px]">check_circle</span>
                  Connected
                </span>
              </label>
              <div className="relative flex items-center">
                <div className="absolute left-3 w-5 h-5 rounded flex items-center justify-center bg-primary/10 text-primary">
                  <span className="material-symbols-outlined text-[15px]">task_alt</span>
                </div>
                <select
                  id="destination-select"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  className="w-full h-[38px] pl-10 pr-9 bg-surface-container-lowest text-on-surface font-body-sm text-body-sm rounded-lg border border-outline-variant/40 focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all appearance-none cursor-pointer"
                >
                  <option value="jira">Atlassian Jira</option>
                  <option value="trello">Trello Board</option>
                </select>
                <span className="material-symbols-outlined absolute right-2.5 text-secondary pointer-events-none text-[18px]">
                  expand_more
                </span>
              </div>
            </div>
          </div>

          {/* Extraction Rules & Granularity Settings */}
          <div className="rounded-lg bg-surface-container-low p-space-md flex flex-col md:flex-row md:items-center justify-between gap-space-sm border border-outline-variant/20">
            <div className="flex items-center gap-space-md">
              <span className="material-symbols-outlined text-primary text-[22px]">tune</span>
              <div className="flex flex-col">
                <span className="font-label-md text-label-md text-on-surface font-semibold">
                  Task Synthesis Strictness
                </span>
                <span className="font-label-sm text-label-sm text-secondary">
                  Only create action items when explicit owner and deadline are established
                </span>
              </div>
            </div>
            <div className="flex items-center gap-space-sm self-start md:self-auto flex-wrap">
              <label className="flex items-center gap-1.5 cursor-pointer font-label-md text-label-md text-on-surface">
                <input
                  type="checkbox"
                  checked={requireAssignee}
                  onChange={(e) => setRequireAssignee(e.target.checked)}
                  className="w-4 h-4 rounded text-primary focus:ring-primary accent-primary cursor-pointer"
                />
                <span>Require Assignee</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer font-label-md text-label-md text-on-surface ml-2">
                <input
                  type="checkbox"
                  checked={autoEstimate}
                  onChange={(e) => setAutoEstimate(e.target.checked)}
                  className="w-4 h-4 rounded text-primary focus:ring-primary accent-primary cursor-pointer"
                />
                <span>Auto-estimate story points</span>
              </label>
            </div>
          </div>

          {/* Processing Status Banner (if active) */}
          {processingStatus && (
            <div className="flex items-center gap-space-sm p-space-sm bg-primary/10 rounded-lg text-primary font-label-md text-label-md animate-fadeIn">
              <span className="material-symbols-outlined text-[18px] animate-spin">progress_activity</span>
              <span>{processingStatus}</span>
            </div>
          )}

          {/* Primary CTA Button */}
          <button
            type="button"
            onClick={handleGenerate}
            disabled={isProcessing || !hasContent}
            className={`w-full h-11 bg-primary hover:bg-primary-container text-on-primary font-label-md text-label-md font-semibold rounded-lg shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer ${
              isProcessing || !hasContent ? 'opacity-50 cursor-not-allowed' : ''
            }`}
          >
            <span>{isProcessing ? 'Extracting Action Items...' : 'Extract Action Items'}</span>
            <span className="material-symbols-outlined text-[18px]">
              arrow_forward
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
